import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lang, Product } from '../types';
import { authFetch } from '../utils/authFetch';
import { uploadToCloudinary } from '../utils/cloudinary';
import { syncProductsFromFirestore } from '../firebaseService';
import {
  ProjectImageEntry,
  ProjectImagesSummary,
  buildImagesInventoryCsvBlob,
  clearGoogleDriveSessionToken,
  findOrCreateDriveFolder,
  getActiveGoogleDriveSession,
  scanExistingDriveArchive,
  signInForGoogleDriveArchive,
  uploadBlobToDriveFolder,
} from '../utils/googleDriveArchiver';
import {
  BrandStudioAssetSeed,
  buildProjectImageMetaResolver,
} from '../utils/projectImagesCatalogMap';

interface AdminProjectImagesArchiverProps {
  lang: Lang;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  defaultPromptsByPath?: Record<string, string>;
  products?: Product[];
  brandStudioAssets?: BrandStudioAssetSeed[];
}

type ConfirmActionState =
  | null
  | {
      type:
        | 'drive_pending_all'
        | 'drive_pending_used'
        | 'drive_pending_unused'
        | 'cloudinary_pending_used'
        | 'cleanup_unused_cloudinary'
        | 'delete_unused_bulk'
        | 'delete_single';
      title: string;
      description: string;
      count: number;
      skippedAlreadySynced: number;
      targetLabel: string;
      singleImage?: ProjectImageEntry;
    };

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Lazy-loaded thumbnail that renders `publicUrl` directly (with cache-busting version when replaced)
 * or fetches authenticated binary via `/api/admin/project-images/file` for `src/assets/images/*`.
 */
const ProjectImageThumb: React.FC<{
  image: ProjectImageEntry;
  cacheVersion?: number;
  sizeClass?: string;
  onClick?: () => void;
}> = ({ image, cacheVersion = 0, sizeClass = 'w-16 h-16', onClick }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(
    image.publicUrl ? `${image.publicUrl}${cacheVersion ? `?v=${cacheVersion}` : ''}` : null
  );
  const [failed, setFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFailed(false);
    if (image.publicUrl) {
      setBlobUrl(`${image.publicUrl}${cacheVersion ? `?v=${cacheVersion}` : ''}`);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    const loadBlob = async () => {
      try {
        const res = await authFetch(
          `/api/admin/project-images/file?path=${encodeURIComponent(image.relativePath)}&v=${cacheVersion}`
        );
        if (!res.ok) {
          if (!cancelled) setFailed(true);
          return;
        }
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setBlobUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };

    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      void loadBlob();
      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void loadBlob();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image.publicUrl, image.relativePath, cacheVersion]);

  return (
    <div
      ref={containerRef}
      onClick={onClick}
      className={`${sizeClass} rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0 ${
        onClick ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''
      }`}
    >
      {blobUrl && !failed ? (
        <img
          src={blobUrl}
          alt={image.filename}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <i className="fas fa-image text-slate-400 text-base"></i>
      )}
    </div>
  );
};

export const AdminProjectImagesArchiver: React.FC<AdminProjectImagesArchiverProps> = ({
  lang,
  showToast,
  defaultPromptsByPath = {},
  products = [],
  brandStudioAssets = [],
}) => {
  const isAr = lang === 'ar';

  const [images, setImages] = useState<ProjectImageEntry[]>([]);
  const [summary, setSummary] = useState<ProjectImagesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<
    'all' | 'used' | 'portfolio' | 'unused' | 'pending_drive' | 'pending_cloudinary'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(36);

  // Cache-bust versions per replaced image so updated photos render immediately
  const [imageVersions, setImageVersions] = useState<Record<string, number>>({});

  // Google Drive OAuth session (access token kept strictly in memory per Google Workspace security rules)
  const [driveEmail, setDriveEmail] = useState<string | null>(
    () => getActiveGoogleDriveSession()?.email || null
  );
  const [lastDriveEmail, setLastDriveEmail] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(
    () => Boolean(getActiveGoogleDriveSession())
  );
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [scanningDrive, setScanningDrive] = useState(false);
  const [scanningCloudinary, setScanningCloudinary] = useState(false);
  const [uploadingSingleCloudPath, setUploadingSingleCloudPath] = useState<string | null>(null);
  const [extractingVisionPrompt, setExtractingVisionPrompt] = useState(false);
  const [driveRootFolderUrl, setDriveRootFolderUrl] = useState<string | null>(null);
  const autoCloudScanTriggeredRef = useRef(false);

  // Persisted per-file sync maps & prompts
  const [driveLinks, setDriveLinks] = useState<Record<string, string>>({});
  const [cloudinaryLinks, setCloudinaryLinks] = useState<Record<string, string>>({});
  const [savedPrompts, setSavedPrompts] = useState<Record<string, string>>({});

  // Per-image Edit / Replace / Prompt Modal state
  const [editingImage, setEditingImage] = useState<ProjectImageEntry | null>(null);
  const [editingPromptText, setEditingPromptText] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [replacementPreviewUrl, setReplacementPreviewUrl] = useState<string | null>(null);
  const [replacementSyncCloud, setReplacementSyncCloud] = useState(true);
  const [replacingImage, setReplacingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Active batch progress
  const [isRunningJob, setIsRunningJob] = useState(false);
  const [jobLabel, setJobLabel] = useState('');
  const [jobCompleted, setJobCompleted] = useState(0);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobCurrentFile, setJobCurrentFile] = useState('');
  const [jobFailures, setJobFailures] = useState<string[]>([]);
  const cancelJobRef = useRef(false);

  // Explicit confirmation modal state (required before any Drive / Cloudinary / delete mutation)
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>(null);
  const [confirmDangerChecked, setConfirmDangerChecked] = useState(false);

  const persistSyncState = async (payload: {
    driveLinks?: Record<string, string>;
    cloudinaryLinks?: Record<string, string>;
    prompts?: Record<string, string>;
    driveRootFolderUrl?: string | null;
    lastDriveEmail?: string | null;
  }) => {
    if (payload.driveLinks && Object.keys(payload.driveLinks).length > 0) {
      try {
        const prevRaw = localStorage.getItem('alaa_drive_links_cache_v1');
        const prevObj = prevRaw ? JSON.parse(prevRaw) : {};
        localStorage.setItem('alaa_drive_links_cache_v1', JSON.stringify({ ...prevObj, ...payload.driveLinks }));
      } catch {}
    }
    try {
      await authFetch('/api/admin/project-images/sync-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      // non-fatal
    }
  };

  const loadInventory = async (forceRefresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      try {
        const cachedRaw = localStorage.getItem('alaa_drive_links_cache_v1');
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed && typeof parsed === 'object') {
            setDriveLinks((prev) => ({ ...parsed, ...prev }));
          }
        }
      } catch {}

      const [invRes, syncRes] = await Promise.all([
        authFetch(`/api/admin/project-images/inventory${forceRefresh ? '?refresh=1' : ''}`, { cache: 'no-store' }),
        authFetch(`/api/admin/project-images/sync-state?_t=${Date.now()}`, { cache: 'no-store' }).catch(() => null),
      ]);

      const invData = await invRes.json();
      if (!invRes.ok || !invData?.success) {
        throw new Error(invData?.error || 'تعذر تحميل قائمة صور المشروع.');
      }
      setImages(Array.isArray(invData.images) ? invData.images : []);
      setSummary(invData.summary || null);

      if (syncRes && syncRes.ok) {
        const syncData = await syncRes.json().catch(() => null);
        if (syncData?.success) {
          if (syncData.driveLinks && typeof syncData.driveLinks === 'object') {
            setDriveLinks(() => {
              const authoritative = { ...syncData.driveLinks };
              try {
                localStorage.setItem('alaa_drive_links_cache_v1', JSON.stringify(authoritative));
              } catch {}
              return authoritative;
            });
          }
          if (syncData.cloudinaryLinks && typeof syncData.cloudinaryLinks === 'object') {
            setCloudinaryLinks({ ...syncData.cloudinaryLinks });
          }
          if (syncData.prompts && typeof syncData.prompts === 'object') {
            setSavedPrompts({ ...syncData.prompts });
          }
          if (syncData.driveRootFolderUrl) {
            setDriveRootFolderUrl((prev) => prev || syncData.driveRootFolderUrl);
          }
          if (syncData.lastDriveEmail) {
            setLastDriveEmail(syncData.lastDriveEmail);
          }
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء فحص صور المشروع.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInventory(false);
    const handleAssetSynced = () => {
      void loadInventory(true);
    };
    window.addEventListener('alaa:brand-studio-asset-synced', handleAssetSynced);
    return () => {
      window.removeEventListener('alaa:brand-studio-asset-synced', handleAssetSynced);
    };
  }, []);

  const usedImages = useMemo(() => images.filter((i) => i.used), [images]);
  const unusedImages = useMemo(() => images.filter((i) => !i.used), [images]);
  const deletableUnusedImages = useMemo(() => images.filter((i) => i.canSafeDelete), [images]);

  // Google Drive tracks ALL project images (split cleanly into Used + Unused Archive)
  const driveUsedSyncedCount = useMemo(
    () => usedImages.filter((i) => Boolean(driveLinks[i.relativePath])).length,
    [usedImages, driveLinks]
  );
  const driveUnusedSyncedCount = useMemo(
    () => unusedImages.filter((i) => Boolean(driveLinks[i.relativePath])).length,
    [unusedImages, driveLinks]
  );
  const driveSyncedCount = driveUsedSyncedCount + driveUnusedSyncedCount;

  const pendingDriveAll = useMemo(
    () => images.filter((i) => !driveLinks[i.relativePath]),
    [images, driveLinks]
  );
  const pendingDriveUsed = useMemo(
    () => usedImages.filter((i) => !driveLinks[i.relativePath]),
    [usedImages, driveLinks]
  );
  const pendingDriveUnused = useMemo(
    () => unusedImages.filter((i) => !driveLinks[i.relativePath]),
    [unusedImages, driveLinks]
  );

  // Cloudinary is STRICTLY for LIVE/USED website images (never wastes CDN space on unused archive files!)
  const cloudinaryUsedSyncedCount = useMemo(
    () => usedImages.filter((i) => Boolean(cloudinaryLinks[i.relativePath])).length,
    [usedImages, cloudinaryLinks]
  );
  const pendingCloudinaryUsed = useMemo(
    () => usedImages.filter((i) => !cloudinaryLinks[i.relativePath]),
    [usedImages, cloudinaryLinks]
  );
  const unusedOnCloudinary = useMemo(
    () => unusedImages.filter((i) => Boolean(cloudinaryLinks[i.relativePath])),
    [unusedImages, cloudinaryLinks]
  );

  // Keep parent Brand Studio header badge 100% in sync whenever Drive or Cloudinary uploads finish
  useEffect(() => {
    if (loading || images.length === 0) return;
    window.dispatchEvent(
      new CustomEvent('alaa:project-images-sync-counts', {
        detail: {
          cloudinary: pendingCloudinaryUsed.length,
          drive: pendingDriveAll.length,
        },
      })
    );
  }, [loading, images.length, pendingCloudinaryUsed.length, pendingDriveAll.length]);

  // Build O(1) resolver for each image's direct URL, where-used location, product page URL, and photo-accurate prompt
  const resolveImageMeta = useMemo(
    () =>
      buildProjectImageMetaResolver(
        products,
        brandStudioAssets,
        cloudinaryLinks,
        driveLinks
      ),
    [products, brandStudioAssets, cloudinaryLinks, driveLinks]
  );

  const getEffectivePrompt = (img: ProjectImageEntry): string => {
    const relPath = img.relativePath;
    if (savedPrompts[relPath]) return savedPrompts[relPath];
    const resolved = resolveImageMeta(img, lang);
    if (resolved.visualPromptAr) return resolved.visualPromptAr;
    return defaultPromptsByPath[relPath] || '';
  };

  const portfolioImages = useMemo(
    () =>
      images.filter(
        (img) =>
          img.group === 'portfolio_showcase' ||
          img.relativePath.includes('/portfolio/') ||
          img.filename.toLowerCase().startsWith('portfolio')
      ),
    [images]
  );

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      if (statusFilter === 'used' && !img.used) return false;
      if (
        statusFilter === 'portfolio' &&
        !(
          img.group === 'portfolio_showcase' ||
          img.relativePath.includes('/portfolio/') ||
          img.filename.toLowerCase().startsWith('portfolio')
        )
      ) {
        return false;
      }
      if (statusFilter === 'unused' && img.used) return false;
      if (statusFilter === 'pending_drive' && driveLinks[img.relativePath]) return false;
      if (statusFilter === 'pending_cloudinary' && (!img.used || cloudinaryLinks[img.relativePath])) {
        return false;
      }
      if (!q) return true;
      const meta = resolveImageMeta(img, lang);
      const promptText = (savedPrompts[img.relativePath] || meta.visualPromptAr || '').toLowerCase();
      return (
        img.filename.toLowerCase().includes(q) ||
        img.relativePath.toLowerCase().includes(q) ||
        img.groupLabelAr.toLowerCase().includes(q) ||
        img.groupLabelTr.toLowerCase().includes(q) ||
        (meta.productId && meta.productId.toLowerCase().includes(q)) ||
        (meta.productNameAr && meta.productNameAr.toLowerCase().includes(q)) ||
        (meta.productNameTr && meta.productNameTr.toLowerCase().includes(q)) ||
        meta.whereUsedAr.toLowerCase().includes(q) ||
        promptText.includes(q)
      );
    });
  }, [images, statusFilter, searchQuery, driveLinks, cloudinaryLinks, savedPrompts, resolveImageMeta, lang]);

  const unusedBackedUpToDrive = useMemo(
    () => unusedImages.length > 0 && pendingDriveUnused.length === 0,
    [unusedImages.length, pendingDriveUnused.length]
  );

  /**
   * Scans the user's real Cloudinary account (server-side) to discover any live images already uploaded
   * so the counter is 100% exact and zero duplicates are ever uploaded.
   */
  const handleScanCloudinary = async (silent = false) => {
    setScanningCloudinary(true);
    try {
      const res = await authFetch('/api/admin/project-images/scan-cloudinary', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر فحص Cloudinary.');
      }
      if (data.cloudinaryLinks && typeof data.cloudinaryLinks === 'object') {
        setCloudinaryLinks(data.cloudinaryLinks);
      }
      if (!silent || data.newlyDiscovered > 0) {
        showToast?.(
          isAr
            ? `تمت مطابقة Cloudinary ✓ (${data.matchedTotal} صورة مطابقة من صور الموقع · جديد مُكتشف: ${data.newlyDiscovered})`
            : `Cloudinary tarandı ✓ ${data.matchedTotal} görsel eşleştirildi (Yeni: ${data.newlyDiscovered})`,
          'success'
        );
      }
    } catch (err: any) {
      if (!silent) {
        showToast?.(
          err?.message || (isAr ? 'تعذر فحص ملفات Cloudinary.' : 'Cloudinary taranamadı.'),
          'error'
        );
      }
    } finally {
      setScanningCloudinary(false);
    }
  };

  // Automatically perform a silent Cloudinary scan once after inventory loads if some used images aren't matched yet
  useEffect(() => {
    if (!loading && usedImages.length > 0 && pendingCloudinaryUsed.length > 0 && !autoCloudScanTriggeredRef.current) {
      autoCloudScanTriggeredRef.current = true;
      void handleScanCloudinary(true);
    }
  }, [loading, usedImages.length, pendingCloudinaryUsed.length]);

  /**
   * Scans the existing Google Drive archive folder to discover all previously uploaded files.
   */
  const syncExistingFilesFromDrive = async (
    tokenOverride?: string,
    emailOverride?: string | null,
    silentIfEmpty = false
  ) => {
    const session = tokenOverride
      ? { token: tokenOverride, email: emailOverride ?? driveEmail }
      : getActiveGoogleDriveSession();
    if (!session) return;

    setScanningDrive(true);
    try {
      const scan = await scanExistingDriveArchive(session.token);
      if (scan.rootFolderUrl) {
        setDriveRootFolderUrl(scan.rootFolderUrl);
      }

      const discovered: Record<string, string> = {};
      for (const img of images) {
        const hit = scan.filesByName[img.filename];
        if (hit && !driveLinks[img.relativePath]) {
          discovered[img.relativePath] = hit;
        }
      }

      const discoveredCount = Object.keys(discovered).length;
      if (discoveredCount > 0) {
        setDriveLinks((prev) => ({ ...prev, ...discovered }));
      }

      if (discoveredCount > 0 || scan.rootFolderUrl || session.email) {
        await persistSyncState({
          ...(discoveredCount > 0 ? { driveLinks: discovered } : {}),
          ...(scan.rootFolderUrl ? { driveRootFolderUrl: scan.rootFolderUrl } : {}),
          ...(session.email ? { lastDriveEmail: session.email } : {}),
        });
      }

      if (discoveredCount > 0) {
        showToast?.(
          isAr
            ? `تم فحص Google Drive واكتشاف ${discoveredCount} صورة مرفوعة مسبقاً ✓ لن يتم تكرارها.`
            : `Google Drive tarandı: ${discoveredCount} görsel zaten mevcut ✓`,
          'success'
        );
      } else if (!silentIfEmpty) {
        showToast?.(
          isAr
            ? `تم التحقق من مجلد Drive (${scan.scannedCount} ملف محفوظ ومطابق في السجل) ✓`
            : `Google Drive güncel (${scan.scannedCount} dosya doğrulandı) ✓`,
          'info'
        );
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('انتهت جلسة Google Drive')) {
        setDriveConnected(false);
        setDriveEmail(null);
      }
      if (!silentIfEmpty) {
        showToast?.(
          err?.message || (isAr ? 'تعذر فحص ملفات Google Drive.' : 'Google Drive taranamadı.'),
          'error'
        );
      }
    } finally {
      setScanningDrive(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setConnectingDrive(true);
    try {
      const session = await signInForGoogleDriveArchive(lastDriveEmail);
      setDriveConnected(true);
      setDriveEmail(session.email);
      if (session.email) {
        setLastDriveEmail(session.email);
      }
      await persistSyncState({
        ...(session.email ? { lastDriveEmail: session.email } : {}),
      });
      showToast?.(
        isAr
          ? `تم ربط Google Drive (${session.email || 'حسابك'}) — جاري مطابقة المرفوع سابقاً...`
          : `Google Drive bağlandı — mevcut dosyalar taranıyor...`,
        'success'
      );
      await syncExistingFilesFromDrive(session.token, session.email, true);
    } catch (err: any) {
      showToast?.(
        err?.message ||
          (isAr ? 'تعذر تسجيل الدخول عبر Google Drive.' : 'Google Drive girişi başarısız.'),
        'error'
      );
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = () => {
    clearGoogleDriveSessionToken();
    setDriveConnected(false);
    setDriveEmail(null);
    showToast?.(
      isAr ? 'تم إنهاء جلسة Google Drive المؤقتة (السجل محفوظ).' : 'Google Drive oturumu kapatıldı.',
      'info'
    );
  };

  const fetchImageBlob = async (img: ProjectImageEntry): Promise<Blob> => {
    const res = await authFetch(
      `/api/admin/project-images/file?path=${encodeURIComponent(img.relativePath)}`
    );
    if (!res.ok) {
      throw new Error(`تعذر قراءة الملف ${img.filename} (${res.status})`);
    }
    return await res.blob();
  };

  const runGoogleDriveUpload = async (targetImages: ProjectImageEntry[]) => {
    if (targetImages.length === 0) {
      showToast?.(
        isAr ? 'جميع هذه الصور محفوظة مسبقاً على Google Drive ✓' : 'Tüm görseller zaten Drive’da ✓',
        'info'
      );
      return;
    }

    let session = getActiveGoogleDriveSession();
    if (!session) {
      session = await signInForGoogleDriveArchive(lastDriveEmail);
      setDriveConnected(true);
      setDriveEmail(session.email);
      if (session.email) setLastDriveEmail(session.email);
    }

    const token = session.token;
    cancelJobRef.current = false;
    setIsRunningJob(true);
    setJobLabel(isAr ? 'جاري رفع الصور الجديدة فقط إلى Google Drive...' : 'Yeni görseller Drive’a yükleniyor...');
    setJobCompleted(0);
    setJobTotal(targetImages.length);
    setJobCurrentFile(isAr ? 'التحقق من مجلدات الأرشيف...' : 'Klasörler kontrol ediliyor...');
    setJobFailures([]);

    const failures: string[] = [];
    const uploadedDriveLinks: Record<string, string> = { ...driveLinks };
    const newlyPersistedBatch: Record<string, string> = {};
    let skippedDupes = 0;
    let uploadedFresh = 0;
    let resolvedRootUrl = driveRootFolderUrl;

    try {
      const rootFolderId = await findOrCreateDriveFolder(token, 'Alaa_Reklam_Project_Images');
      resolvedRootUrl = `https://drive.google.com/drive/folders/${rootFolderId}`;
      setDriveRootFolderUrl(resolvedRootUrl);

      const usedRootId = await findOrCreateDriveFolder(token, '01_Used_In_Project', rootFolderId);
      const unusedRootId = await findOrCreateDriveFolder(token, '02_Unused_In_Project', rootFolderId);

      const subfolderCache = new Map<string, string>();
      const getTargetFolderId = async (img: ProjectImageEntry): Promise<string> => {
        if (!img.used) return unusedRootId;
        const cached = subfolderCache.get(img.group);
        if (cached) return cached;
        const id = await findOrCreateDriveFolder(token, img.group, usedRootId);
        subfolderCache.set(img.group, id);
        return id;
      };

      let done = 0;
      for (const img of targetImages) {
        if (cancelJobRef.current) break;
        setJobCurrentFile(img.filename);
        try {
          const folderId = await getTargetFolderId(img);
          const blob = await fetchImageBlob(img);
          const uploaded = await uploadBlobToDriveFolder(
            token,
            blob,
            img.filename,
            img.mimeType,
            folderId,
            {
              skipIfExists: true,
              description: `${img.used ? 'USED IN PROJECT' : 'UNUSED ARCHIVE'} | ${img.groupLabelAr} | ${img.relativePath}`,
            }
          );
          if (uploaded.skippedExisting) {
            skippedDupes += 1;
          } else {
            uploadedFresh += 1;
          }
          uploadedDriveLinks[img.relativePath] = uploaded.webViewLink;
          newlyPersistedBatch[img.relativePath] = uploaded.webViewLink;
          setDriveLinks((prev) => ({ ...prev, [img.relativePath]: uploaded.webViewLink }));

          if (Object.keys(newlyPersistedBatch).length >= 10) {
            const flush = { ...newlyPersistedBatch };
            for (const k of Object.keys(flush)) delete newlyPersistedBatch[k];
            await persistSyncState({
              driveLinks: flush,
              driveRootFolderUrl: resolvedRootUrl,
              lastDriveEmail: session.email || lastDriveEmail,
            });
          }
        } catch (err: any) {
          failures.push(`${img.filename}: ${err?.message || 'خطأ غير متوقع'}`);
          if (String(err?.message || '').includes('انتهت جلسة Google Drive')) {
            setDriveConnected(false);
            setDriveEmail(null);
            break;
          }
        }
        done += 1;
        setJobCompleted(done);
      }

      if (Object.keys(newlyPersistedBatch).length > 0 || resolvedRootUrl) {
        await persistSyncState({
          ...(Object.keys(newlyPersistedBatch).length > 0 ? { driveLinks: newlyPersistedBatch } : {}),
          driveRootFolderUrl: resolvedRootUrl,
          lastDriveEmail: session.email || lastDriveEmail,
        });
      }

      if (!cancelJobRef.current && getActiveGoogleDriveSession()) {
        setJobCurrentFile('00_Images_Inventory_Report.csv');
        try {
          const csvBlob = buildImagesInventoryCsvBlob(images, uploadedDriveLinks, cloudinaryLinks);
          const timestamp = new Date().toISOString().slice(0, 10);
          await uploadBlobToDriveFolder(
            token,
            csvBlob,
            `00_Images_Inventory_Report_${timestamp}.csv`,
            'text/csv',
            rootFolderId,
            {
              skipIfExists: true,
              description: 'تقرير جرد صور مشروع علاء ريكلام (المستخدمة وغير المستخدمة) مع الأسماء والروابط',
            }
          );
        } catch (csvErr: any) {
          failures.push(`CSV Report: ${csvErr?.message || 'تعذر رفع ملف الجرد'}`);
        }
      }

      setJobFailures(failures);
      showToast?.(
        cancelJobRef.current
          ? isAr
            ? `تم الإيقاف المؤقت بعد ${done} صورة وحفظ السجل (بدون تكرار عند الاستكمال).`
            : `Yükleme ${done} görsel sonrası durduruldu ve kaydedildi.`
          : isAr
          ? `اكتملت المزامنة مع Drive ✓ (جديد: ${uploadedFresh} · موجود مسبقاً: ${skippedDupes})`
          : `Google Drive tamamlandı ✓ (Yeni: ${uploadedFresh}, Mevcut: ${skippedDupes})`,
        failures.length > 0 ? 'info' : 'success'
      );
    } catch (err: any) {
      showToast?.(err?.message || 'تعذر الاتصال بـ Google Drive.', 'error');
    } finally {
      setIsRunningJob(false);
      setJobCurrentFile('');
    }
  };

  const runCloudinaryUpload = async (targetImages: ProjectImageEntry[]) => {
    cancelJobRef.current = false;
    setIsRunningJob(true);
    setJobLabel(isAr ? 'جاري مطابقة الموجود في Cloudinary لمنع التكرار...' : 'Cloudinary mevcut dosyalar kontrol ediliyor...');
    setJobCompleted(0);
    setJobTotal(targetImages.length);
    setJobFailures([]);

    // Step 1: Always scan Cloudinary first so already-uploaded files are skipped automatically
    let latestCloudLinks: Record<string, string> = { ...cloudinaryLinks };
    try {
      const scanRes = await authFetch('/api/admin/project-images/scan-cloudinary', {
        method: 'POST',
      });
      const scanData = await scanRes.json().catch(() => null);
      if (scanRes.ok && scanData?.success && scanData.cloudinaryLinks) {
        latestCloudLinks = { ...latestCloudLinks, ...scanData.cloudinaryLinks };
        setCloudinaryLinks(latestCloudLinks);
      }
    } catch {
      // Non-fatal; continue with deterministic overwrite=true which still prevents duplicates
    }

    const usedPendingOnly = targetImages.filter((i) => i.used && !latestCloudLinks[i.relativePath]);
    if (usedPendingOnly.length === 0) {
      setIsRunningJob(false);
      setJobCurrentFile('');
      showToast?.(
        isAr ? 'جميع صور الموقع مرفوعة مسبقاً على Cloudinary ✓ لا يوجد أي ملف مكرر.' : 'Tüm aktif görseller Cloudinary’de ✓',
        'info'
      );
      return;
    }

    setJobLabel(isAr ? 'جاري رفع صور الموقع الجديدة فقط إلى Cloudinary...' : 'Yeni aktif görseller Cloudinary’ye yükleniyor...');
    setJobTotal(usedPendingOnly.length);

    const failures: string[] = [];
    const newlyPersistedBatch: Record<string, string> = {};
    let done = 0;

    try {
      for (const img of usedPendingOnly) {
        if (cancelJobRef.current) break;
        setJobCurrentFile(img.filename);
        try {
          // Fast direct server-side disk -> Cloudinary upload (no browser base64 roundtrip)
          const directRes = await authFetch('/api/admin/project-images/upload-cloudinary-item', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              relativePath: img.relativePath,
              group: img.group,
            }),
          });
          const directData = await directRes.json().catch(() => null);
          if (directRes.ok && directData?.success && directData.url) {
            setCloudinaryLinks((prev) => ({ ...prev, [img.relativePath]: directData.url }));
          } else {
            // Fallback to client upload if needed
            const blob = await fetchImageBlob(img);
            const file = new File([blob], img.filename, { type: img.mimeType });
            const safeStem = img.filename.replace(/\.[^.]+$/, '');
            const safeGroupTag = String(img.group || 'catalog').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);
            const url = await uploadToCloudinary(file, {
              folder: img.relativePath.startsWith('public/assets/catalog/') ? 'catalog' : 'site_assets',
              filename: safeStem,
              tags: ['alaa_reklam', 'used_in_project', safeGroupTag],
              overwrite: true,
            });
            newlyPersistedBatch[img.relativePath] = url;
            setCloudinaryLinks((prev) => ({ ...prev, [img.relativePath]: url }));
          }

          if (Object.keys(newlyPersistedBatch).length >= 5) {
            const flush = { ...newlyPersistedBatch };
            for (const k of Object.keys(flush)) delete newlyPersistedBatch[k];
            await persistSyncState({ cloudinaryLinks: flush });
          }
        } catch (err: any) {
          failures.push(`${img.filename}: ${err?.message || 'فشل الرفع'}`);
        }
        done += 1;
        setJobCompleted(done);
      }

      if (Object.keys(newlyPersistedBatch).length > 0) {
        await persistSyncState({ cloudinaryLinks: newlyPersistedBatch });
      }

      setJobFailures(failures);
      showToast?.(
        cancelJobRef.current
          ? isAr
            ? `تم الإيقاف المؤقت بعد ${done} صورة وحفظ الروابط.`
            : `Cloudinary yüklemesi ${done} görsel sonrası durduruldu.`
          : isAr
          ? `تم رفع ${done - failures.length} صورة جديدة للموقع إلى Cloudinary وحفظها ✓`
          : `${done - failures.length} yeni görsel Cloudinary’ye yüklendi ✓`,
        failures.length > 0 ? 'info' : 'success'
      );
    } finally {
      setIsRunningJob(false);
      setJobCurrentFile('');
    }
  };

  const handleUploadSingleToCloudinary = async (img: ProjectImageEntry) => {
    setUploadingSingleCloudPath(img.relativePath);
    try {
      const res = await authFetch('/api/admin/project-images/upload-cloudinary-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          relativePath: img.relativePath,
          group: img.group,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data.url) {
        throw new Error(data?.error || 'تعذر رفع الصورة إلى Cloudinary.');
      }
      setCloudinaryLinks((prev) => ({ ...prev, [img.relativePath]: data.url }));
      showToast?.(
        isAr ? `تم رفع ${img.filename} إلى Cloudinary وحفظ الرابط ✓` : `${img.filename} Cloudinary’ye yüklendi ✓`,
        'success'
      );
    } catch (err: any) {
      showToast?.(err?.message || 'تعذر رفع الصورة إلى Cloudinary.', 'error');
    } finally {
      setUploadingSingleCloudPath(null);
    }
  };

  const runBulkDeleteUnused = async () => {
    setIsRunningJob(true);
    setJobLabel(isAr ? 'جاري تنظيف الصور غير المستخدمة...' : 'Kullanılmayan görseller temizleniyor...');
    setJobCompleted(0);
    const pathsToDelete = deletableUnusedImages.map((i) => i.relativePath);
    setJobTotal(pathsToDelete.length);
    try {
      const res = await authFetch('/api/admin/project-images/delete-unused', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: pathsToDelete, confirmBackupDone: true }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر حذف الصور غير المستخدمة.');
      }
      showToast?.(
        isAr ? `تم حذف ${data.deletedCount} صورة غير مستخدمة وتوفير ${formatBytes(data.freedBytes)} ✓` : 'Temizlendi ✓',
        'success'
      );
      await loadInventory(true);
    } catch (err: any) {
      showToast?.(err?.message || 'حدث خطأ أثناء الحذف.', 'error');
    } finally {
      setIsRunningJob(false);
    }
  };

  const runSingleDelete = async (img: ProjectImageEntry) => {
    setIsRunningJob(true);
    setJobLabel(isAr ? `جاري حذف ${img.filename}...` : `${img.filename} siliniyor...`);
    setJobCompleted(0);
    setJobTotal(1);
    try {
      const res = await authFetch('/api/admin/project-images/delete-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relativePath: img.relativePath, confirmDelete: true }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر حذف الصورة.');
      }
      if (editingImage?.relativePath === img.relativePath) {
        setEditingImage(null);
      }
      showToast?.(
        isAr ? `تم حذف ${img.filename} بنجاح ✓` : `${img.filename} silindi ✓`,
        'success'
      );
      await loadInventory(true);
    } catch (err: any) {
      showToast?.(err?.message || 'حدث خطأ أثناء حذف الصورة.', 'error');
    } finally {
      setIsRunningJob(false);
    }
  };

  const runCleanupUnusedCloudinary = async () => {
    setIsRunningJob(true);
    setJobLabel(
      isAr
        ? 'جاري إزالة الصور غير المستخدمة من Cloudinary فقط (مع بقائها في Drive)...'
        : 'Kullanılmayan arşiv görselleri yalnızca Cloudinary’den siliniyor...'
    );
    setJobCompleted(0);
    setJobTotal(unusedOnCloudinary.length || 1);
    setJobCurrentFile('Cloudinary');
    setJobFailures([]);
    try {
      const res = await authFetch('/api/admin/project-images/cleanup-unused-cloudinary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmCleanup: true }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر إزالة الصور غير المستخدمة من Cloudinary.');
      }
      if (data.cloudinaryLinks && typeof data.cloudinaryLinks === 'object') {
        setCloudinaryLinks(data.cloudinaryLinks);
      }
      setJobCompleted(unusedOnCloudinary.length || 1);
      showToast?.(
        isAr
          ? `تمت إزالة ${data.removedFromCloud} صورة أرشيف من Cloudinary ✓ وبقي ${data.remainingLiveOnCloud} صورة مستخدمة للموقع فقط (ونسخة Drive محفوظة كاملة).`
          : `${data.removedFromCloud} arşiv görseli Cloudinary’den temizlendi ✓`,
        'success'
      );
    } catch (err: any) {
      showToast?.(err?.message || 'حدث خطأ أثناء تنظيف Cloudinary.', 'error');
    } finally {
      setIsRunningJob(false);
      setJobCurrentFile('');
    }
  };

  // Open the unified Image Edit / Replace / Prompt modal for any image card
  const openImageControlModal = (img: ProjectImageEntry) => {
    setEditingImage(img);
    setEditingPromptText(getEffectivePrompt(img));
    setReplacementPreviewUrl(null);
    setReplacementSyncCloud(img.used);
  };

  const handleExtractPromptFromImageVision = async (targetImg: ProjectImageEntry) => {
    setExtractingVisionPrompt(true);
    try {
      const meta = resolveImageMeta(targetImg, lang);
      const contextLabel = [
        meta.roleBadgeAr,
        meta.whereUsedAr,
        meta.productId ? `Product ID: ${meta.productId}` : '',
        meta.productNameAr ? `Product Name: ${meta.productNameAr}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const res = await authFetch('/api/admin/project-images/extract-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          relativePath: targetImg.relativePath,
          contextLabel,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data.prompt) {
        throw new Error(data?.error || 'تعذر استخراج البرومبت من الصورة.');
      }
      setSavedPrompts((prev) => ({ ...prev, [targetImg.relativePath]: data.prompt }));
      if (editingImage?.relativePath === targetImg.relativePath) {
        setEditingPromptText(data.prompt);
      }
      showToast?.(
        isAr
          ? 'تم فحص الصورة نفسها بالذكاء الاصطناعي واستخراج البرومبت الدقيق وحفظه ✓'
          : 'Görsel analiz edildi ve özel prompt çıkarılıp kaydedildi ✓',
        'success'
      );
    } catch (err: any) {
      showToast?.(
        err?.message || (isAr ? 'تعذر تحليل الصورة بالذكاء الاصطناعي.' : 'Görsel analiz edilemedi.'),
        'error'
      );
    } finally {
      setExtractingVisionPrompt(false);
    }
  };

  const handleSavePrompt = async () => {
    if (!editingImage) return;
    setSavingPrompt(true);
    try {
      const key = editingImage.relativePath;
      const trimmed = editingPromptText.trim();
      setSavedPrompts((prev) => {
        const next = { ...prev };
        if (trimmed) next[key] = trimmed;
        else delete next[key];
        return next;
      });
      await persistSyncState({ prompts: { [key]: trimmed } });
      showToast?.(
        isAr ? 'تم حفظ البرومبت لهذه الصورة بنجاح ✓' : 'Prompt kaydedildi ✓',
        'success'
      );
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleCopyText = async (text: string, labelAr: string, labelTr: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text.trim());
      showToast?.(isAr ? `تم نسخ ${labelAr} ✓` : `${labelTr} kopyalandı ✓`, 'success');
    } catch {
      showToast?.(isAr ? 'تعذر النسخ التلقائي.' : 'Kopyalanamadı.', 'info');
    }
  };

  const handleCopyPrompt = async () => {
    await handleCopyText(editingPromptText, 'البرومبت', 'Prompt');
  };

  const handlePickReplacementFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      showToast?.(isAr ? 'يرجى اختيار صورة بصيغة JPG أو PNG أو WebP.' : 'JPG, PNG veya WebP seçin.', 'error');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast?.(isAr ? 'حجم الصورة يتجاوز 15 MB.' : 'Dosya 15 MB sınırını aşıyor.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReplacementPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplyReplacementImage = async () => {
    if (!editingImage || !replacementPreviewUrl) return;
    setReplacingImage(true);
    try {
      const res = await authFetch('/api/admin/project-images/replace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          relativePath: editingImage.relativePath,
          imageBase64: replacementPreviewUrl,
          syncToCloudinary: editingImage.used && replacementSyncCloud,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر استبدال الصورة.');
      }

      const relPath = editingImage.relativePath;
      setImageVersions((prev) => ({ ...prev, [relPath]: Date.now() }));
      setImages((prev) =>
        prev.map((item) =>
          item.relativePath === relPath ? { ...item, sizeBytes: data.sizeBytes || item.sizeBytes } : item
        )
      );
      if (data.cloudinaryUrl) {
        setCloudinaryLinks((prev) => ({ ...prev, [relPath]: data.cloudinaryUrl }));
      }
      if (data.pendingDrive) {
        setDriveLinks((prev) => {
          if (!prev[relPath]) return prev;
          const next = { ...prev };
          delete next[relPath];
          return next;
        });
      }
      setReplacementPreviewUrl(null);
      if (data.cloudinaryUrl || (data.syncedProducts && data.syncedProducts > 0)) {
        void syncProductsFromFirestore(true);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('alaa-products-updated'));
        }
      }
      showToast?.(
        isAr
          ? `✅ تم تحديث وضغط الصورة (${formatBytes(data.sizeBytes)})${data.cloudinaryUrl ? ' ورفعها مباشرة إلى Cloudinary وتحديث المتجر — جاهزة الآن للأرشفة على Google Drive ✓' : ' بنجاح ✓'}`
          : `✅ Görsel güncellendi (${formatBytes(data.sizeBytes)})${data.cloudinaryUrl ? ' ve Cloudinary ile senkronize edildi ✓' : ' ✓'}`,
        'success'
      );
    } catch (err: any) {
      showToast?.(err?.message || 'حدث خطأ أثناء استبدال الصورة.', 'error');
    } finally {
      setReplacingImage(false);
    }
  };

  const buildExtraCsvMetaMap = () => {
    const map: Record<
      string,
      {
        whereUsed?: string;
        productId?: string | null;
        productName?: string | null;
        productUrl?: string | null;
        imageDirectUrl?: string;
        prompt?: string;
      }
    > = {};
    for (const img of images) {
      const meta = resolveImageMeta(img, lang);
      map[img.relativePath] = {
        whereUsed: `${meta.roleBadgeAr} — ${meta.whereUsedAr}`,
        productId: meta.productId,
        productName: meta.productNameAr,
        productUrl: meta.productUrl || meta.whereUsedUrl,
        imageDirectUrl: meta.imageDirectUrl,
        prompt: getEffectivePrompt(img),
      };
    }
    return map;
  };

  const handleDownloadCsv = () => {
    const csvBlob = buildImagesInventoryCsvBlob(images, driveLinks, cloudinaryLinks, buildExtraCsvMetaMap());
    const url = URL.createObjectURL(csvBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Alaa_Reklam_Images_Inventory_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast?.(
      isAr
        ? 'تم تنزيل جدول الصور والروابط والمنتجات والبرومبتات (CSV) بنجاح ✓'
        : 'CSV indirildi ✓',
      'success'
    );
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    setConfirmDangerChecked(false);

    if (action.type === 'drive_pending_all') {
      await runGoogleDriveUpload(pendingDriveAll);
    } else if (action.type === 'drive_pending_used') {
      await runGoogleDriveUpload(pendingDriveUsed);
    } else if (action.type === 'drive_pending_unused') {
      await runGoogleDriveUpload(pendingDriveUnused);
    } else if (action.type === 'cloudinary_pending_used') {
      await runCloudinaryUpload(pendingCloudinaryUsed);
    } else if (action.type === 'cleanup_unused_cloudinary') {
      await runCleanupUnusedCloudinary();
    } else if (action.type === 'delete_unused_bulk') {
      await runBulkDeleteUnused();
    } else if (action.type === 'delete_single' && action.singleImage) {
      await runSingleDelete(action.singleImage);
    }
  };

  const progressPct = jobTotal > 0 ? Math.min(100, Math.round((jobCompleted / jobTotal) * 100)) : 0;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 space-y-5">
      {/* Header + Google Drive Connection Control */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span className="font-semibold text-slate-700">
              {isAr ? 'إدارة وأرشفة صور المشروع' : 'Görsel Yönetimi ve Arşiv'}
            </span>
            {summary && (
              <>
                <span aria-hidden="true">·</span>
                <span>{summary.total} {isAr ? 'صورة' : 'görsel'}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(summary.totalBytes)}</span>
              </>
            )}
          </div>
          <h3 className="text-lg font-extrabold text-slate-900 leading-snug">
            {isAr
              ? 'Google Drive (كل الصور مقسمة) + Cloudinary (صور الموقع فقط)'
              : 'Google Drive (Tam Arşiv) + Cloudinary (Yalnızca Aktif Site Görselleri)'}
          </h3>
          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            {isAr
              ? 'ارفع صور الموقع فقط إلى Cloudinary بدون إهدار المساحة، وأرشف كل الصور على Drive مقسمة للنوعين، مع التحكم بكل صورة (برومبت، تعديل/استبدال، أو حذف).'
              : 'Cloudinary’ye yalnızca sitede yayınlanan görselleri, Drive’a ise tüm arşivi klasörlü olarak yükleyin; her görsel için prompt, değiştirme ve silme kontrolü.'}
          </p>
        </div>

        {/* Google Drive Auth Control */}
        <div className="flex flex-col items-start lg:items-end gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {!driveConnected ? (
              <button
                type="button"
                disabled={connectingDrive || isRunningJob}
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-2.5 h-10 px-4 rounded-lg bg-white hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-[#1f1f1f] border border-[#747775] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>
                  {connectingDrive
                    ? isAr
                      ? 'جاري الاتصال...'
                      : 'Bağlanıyor...'
                    : lastDriveEmail
                    ? isAr
                      ? 'تفعيل جلسة Drive ومطابقة المرفوع'
                      : 'Drive Oturumunu Aç'
                    : isAr
                    ? 'ربط Google Drive ومطابقة المرفوع'
                    : 'Sign in with Google'}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs">
                <i className="fab fa-google-drive text-blue-600 text-sm"></i>
                <div className="leading-tight">
                  <div className="font-bold text-slate-900">
                    {isAr ? 'Google Drive متصل ✓' : 'Google Drive Bağlı ✓'}
                  </div>
                  {driveEmail && <div className="text-[11px] text-slate-500 font-mono">{driveEmail}</div>}
                </div>
                <button
                  type="button"
                  disabled={isRunningJob}
                  onClick={handleDisconnectDrive}
                  className="text-[11px] font-semibold text-slate-600 hover:text-red-600 px-2 py-1 rounded bg-white border border-slate-200 whitespace-nowrap cursor-pointer"
                >
                  {isAr ? 'فصل' : 'Çıkış'}
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={loading || isRunningJob}
              onClick={() => void loadInventory(true)}
              className="h-10 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`}></i>
              <span>{isAr ? 'تحديث' : 'Yenile'}</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
            {!driveConnected && lastDriveEmail && (
              <span>
                {isAr ? `الحساب المحفوظ: ${lastDriveEmail}` : `Kayıtlı hesap: ${lastDriveEmail}`}
              </span>
            )}
            {driveRootFolderUrl && (
              <a
                href={driveRootFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <span>{isAr ? 'فتح مجلد Drive' : 'Drive Klasörünü Aç'}</span>
                <i className="fas fa-external-link-alt text-[9px]"></i>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Exact 4-Column KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-semibold text-slate-500">
              {isAr ? 'إجمالي صور المشروع' : 'Toplam Görsel'}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total}</div>
            <div className="text-[11px] text-slate-500 mt-1">{formatBytes(summary.totalBytes)}</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-semibold text-slate-500">
              {isAr ? 'التقسيم (مستخدمة / أرشيف)' : 'Kullanılan / Arşiv'}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 flex items-baseline gap-1.5">
              <span className="text-emerald-700">{summary.usedCount}</span>
              <span className="text-sm font-normal text-slate-400">/</span>
              <span className="text-amber-600">{summary.unusedCount}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {formatBytes(summary.usedBytes)} · {formatBytes(summary.unusedBytes)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-semibold text-slate-500">
              {isAr ? 'Google Drive (الكل مقسّم)' : 'Google Drive (Tam Arşiv)'}
            </div>
            <div className="text-2xl font-extrabold text-blue-700 mt-1 flex items-baseline gap-1">
              <span>{driveSyncedCount}</span>
              <span className="text-xs font-semibold text-slate-400">/ {summary.total}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {isAr
                ? `مستخدمة ${driveUsedSyncedCount}/${usedImages.length} · أرشيف ${driveUnusedSyncedCount}/${unusedImages.length}`
                : `Aktif ${driveUsedSyncedCount}/${usedImages.length} · Arşiv ${driveUnusedSyncedCount}/${unusedImages.length}`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-semibold text-slate-500">
              {isAr ? 'Cloudinary (للموقع فقط)' : 'Cloudinary (Yalnızca Site)'}
            </div>
            <div className="text-2xl font-extrabold text-[#5E239D] mt-1 flex items-baseline gap-1">
              <span>{cloudinaryUsedSyncedCount}</span>
              <span className="text-xs font-semibold text-slate-400">/ {usedImages.length}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {pendingCloudinaryUsed.length === 0
                ? isAr
                  ? 'كل صور الموقع على السحابة ✓'
                  : 'Tüm site görselleri yüklü ✓'
                : isAr
                ? `متبقي للموقع: ${pendingCloudinaryUsed.length} صورة`
                : `Site için bekleyen: ${pendingCloudinaryUsed.length}`}
            </div>
          </div>
        </div>
      )}

      {/* Two Clear, Purpose-Built Sync Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Panel 1: Google Drive (All Images Split into Used + Unused) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <i className="fab fa-google-drive text-blue-600"></i>
              <span>{isAr ? 'Google Drive — حفظ الكل بالنوعين (بدون تكرار)' : 'Google Drive — Tam Arşiv'}</span>
            </div>
            <button
              type="button"
              disabled={scanningDrive || connectingDrive || isRunningJob || loading}
              onClick={() => {
                if (driveConnected) {
                  void syncExistingFilesFromDrive(undefined, undefined, false);
                } else {
                  void handleGoogleSignIn();
                }
              }}
              className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {scanningDrive
                ? isAr
                  ? 'جاري فحص Drive...'
                  : 'Taranıyor...'
                : isAr
                ? 'مطابقة الموجود في Drive'
                : 'Drive’daki Mevcutları Tara'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <button
              type="button"
              disabled={loading || isRunningJob || pendingDriveAll.length === 0}
              onClick={() =>
                setConfirmAction({
                  type: 'drive_pending_all',
                  title: isAr
                    ? 'رفع الصور الجديدة فقط إلى Google Drive'
                    : 'Yalnızca Yeni Görselleri Drive’a Yükle',
                  description: isAr
                    ? 'سيتم رفع الصور الجديدة فقط وتقسيمها تلقائياً إلى مجلد المستخدمة (01_Used_In_Project) ومجلد الأرشيف (02_Unused_In_Project)، مع تخطي أي صورة موجودة مسبقاً لمنع التكرار.'
                    : 'Yalnızca yeni görseller 01_Used_In_Project ve 02_Unused_In_Project klasörlerine tekrarsız aktarılacak.',
                  count: pendingDriveAll.length,
                  skippedAlreadySynced: driveSyncedCount,
                  targetLabel: 'Google Drive (01_Used + 02_Unused)',
                })
              }
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-emerald-600 disabled:opacity-90 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <i className={`fas ${pendingDriveAll.length === 0 ? 'fa-check' : 'fa-cloud-upload-alt'}`}></i>
              <span>
                {pendingDriveAll.length === 0
                  ? isAr
                    ? 'الكل محفوظ على Drive ✓'
                    : 'Tümü Drive’da ✓'
                  : isAr
                  ? `رفع الجديدة إلى Drive (${pendingDriveAll.length})`
                  : `Yenileri Drive’a Yükle (${pendingDriveAll.length})`}
              </span>
            </button>

            <button
              type="button"
              disabled={loading || isRunningJob || pendingDriveUsed.length === 0}
              onClick={() =>
                setConfirmAction({
                  type: 'drive_pending_used',
                  title: isAr ? 'رفع المستخدمة الجديدة فقط إلى Drive' : 'Yeni Kullanılanları Drive’a Yükle',
                  description: isAr
                    ? 'سيتم رفع صور الموقع الجديدة فقط داخل 01_Used_In_Project بدون تكرار.'
                    : 'Yalnızca yeni aktif görseller 01_Used_In_Project klasörüne yüklenecek.',
                  count: pendingDriveUsed.length,
                  skippedAlreadySynced: driveUsedSyncedCount,
                  targetLabel: 'Google Drive → 01_Used_In_Project',
                })
              }
              className="px-3 py-2 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-45 text-slate-700 border border-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAr ? `المستخدمة (${pendingDriveUsed.length})` : `Kullanılanlar (${pendingDriveUsed.length})`}
            </button>

            <button
              type="button"
              disabled={loading || isRunningJob || pendingDriveUnused.length === 0}
              onClick={() =>
                setConfirmAction({
                  type: 'drive_pending_unused',
                  title: isAr ? 'رفع غير المستخدمة الجديدة فقط إلى Drive' : 'Yeni Arşivleri Drive’a Yükle',
                  description: isAr
                    ? 'سيتم رفع الصور غير المستخدمة الجديدة فقط داخل 02_Unused_In_Project بدون تكرار.'
                    : 'Henüz yedeklenmemiş kullanılmayan görseller 02_Unused_In_Project klasörüne yüklenecek.',
                  count: pendingDriveUnused.length,
                  skippedAlreadySynced: driveUnusedSyncedCount,
                  targetLabel: 'Google Drive → 02_Unused_In_Project',
                })
              }
              className="px-3 py-2 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-45 text-slate-700 border border-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAr ? `غير المستخدمة (${pendingDriveUnused.length})` : `Arşiv (${pendingDriveUnused.length})`}
            </button>
          </div>
        </div>

        {/* Panel 2: Cloudinary (Live Website Images ONLY) + Export & Cleanup */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <i className="fas fa-cloud text-[#5E239D]"></i>
              <span>{isAr ? 'Cloudinary — صور الموقع المعروضة فقط' : 'Cloudinary — Yalnızca Site Görselleri'}</span>
            </div>
            <button
              type="button"
              disabled={scanningCloudinary || isRunningJob || loading}
              onClick={() => void handleScanCloudinary()}
              className="text-[11px] font-semibold text-[#5E239D] hover:underline whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {scanningCloudinary
                ? isAr
                  ? 'جاري فحص السحابة...'
                  : 'Taranıyor...'
                : isAr
                ? 'مطابقة الموجود في Cloudinary'
                : 'Cloudinary’dekileri Tara'}
            </button>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 sm:gap-2 tabular-nums">
            <button
              type="button"
              disabled={loading || isRunningJob || pendingCloudinaryUsed.length === 0}
              onClick={() =>
                setConfirmAction({
                  type: 'cloudinary_pending_used',
                  title: isAr
                    ? 'رفع صور الموقع الجديدة فقط إلى Cloudinary'
                    : 'Yalnızca Yeni Site Görsellerini Cloudinary’ye Yükle',
                  description: isAr
                    ? 'سيتم رفع الصور المستخدمة في الموقع غير الموجودة على Cloudinary فقط (لن يتم رفع أي صورة غير مستخدمة ولن يحدث أي تكرار).'
                    : 'Yalnızca sitede aktif kullanılan ve henüz Cloudinary’de olmayan görseller yüklenecektir.',
                  count: pendingCloudinaryUsed.length,
                  skippedAlreadySynced: cloudinaryUsedSyncedCount,
                  targetLabel: 'Cloudinary CDN (صور الموقع فقط)',
                })
              }
              className="px-3 py-2 rounded-lg bg-[#5E239D] hover:bg-[#4a1a7e] disabled:bg-emerald-600 disabled:opacity-90 text-white text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <i className={`fas ${pendingCloudinaryUsed.length === 0 ? 'fa-check' : 'fa-cloud-upload-alt'}`}></i>
              <span>
                {pendingCloudinaryUsed.length === 0
                  ? isAr
                    ? 'كل صور الموقع على Cloudinary ✓'
                    : 'Tüm Site Görselleri Yüklü ✓'
                  : isAr
                  ? `رفع صور الموقع الجديدة (${pendingCloudinaryUsed.length})`
                  : `Yeni Site Görsellerini Yükle (${pendingCloudinaryUsed.length})`}
              </span>
            </button>

            <button
              type="button"
              disabled={loading || images.length === 0}
              onClick={handleDownloadCsv}
              className="px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <i className="fas fa-file-csv text-emerald-700"></i>
              <span>{isAr ? 'تصدير CSV' : 'CSV İndir'}</span>
            </button>

            {unusedOnCloudinary.length > 0 && (
              <button
                type="button"
                disabled={loading || isRunningJob}
                onClick={() =>
                  setConfirmAction({
                    type: 'cleanup_unused_cloudinary',
                    title: isAr
                      ? 'إزالة صور الأرشيف غير المستخدمة من Cloudinary فقط'
                      : 'Kullanılmayan Arşivleri Cloudinary’den Kaldır',
                    description: isAr
                      ? 'سيتم حذف صور الأرشيف غير المستخدمة من سحابة Cloudinary فقط لتوفير المساحة، مع إبقاء كل صور الموقع المستخدمة على Cloudinary وإبقاء كامل الأرشيف محفوظاً في Google Drive.'
                      : 'Yalnızca sitede kullanılmayan görseller Cloudinary’den kaldırılacak; aktif görseller ve Drive yedeği korunacaktır.',
                    count: unusedOnCloudinary.length,
                    skippedAlreadySynced: 0,
                    targetLabel: 'Cloudinary CDN (إزالة الأرشيف غير المستخدم فقط)',
                  })
                }
                className="px-2.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <i className="fas fa-cloud-download-alt"></i>
                <span>
                  {isAr
                    ? `إزالة غير المستخدمة من Cloudinary (${unusedOnCloudinary.length})`
                    : `Arşivi Cloudinary’den Kaldır (${unusedOnCloudinary.length})`}
                </span>
              </button>
            )}

            {deletableUnusedImages.length > 0 && (
              <button
                type="button"
                disabled={loading || isRunningJob}
                onClick={() => {
                  setConfirmDangerChecked(unusedBackedUpToDrive);
                  setConfirmAction({
                    type: 'delete_unused_bulk',
                    title: isAr
                      ? 'تنظيف الصور غير المستخدمة من المشروع'
                      : 'Kullanılmayan Görselleri Temizle',
                    description: isAr
                      ? 'سيتم حذف الصور غير المستخدمة في src/assets/images فقط لتخفيف مساحة المشروع، دون لمس أي صورة معروضة في الموقع.'
                      : 'Yalnızca kullanılmayan eski görseller silinecek; aktif görsellere dokunulmayacak.',
                    count: deletableUnusedImages.length,
                    skippedAlreadySynced: 0,
                    targetLabel: 'src/assets/images (Unused Only)',
                  });
                }}
                className="px-2.5 py-2 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-red-200 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <i className="fas fa-broom"></i>
                <span>
                  {isAr
                    ? `تنظيف غير المستخدمة (${deletableUnusedImages.length})`
                    : `Temizle (${deletableUnusedImages.length})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Active Upload Progress Bar */}
      {isRunningJob && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2.5 tabular-nums">
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="font-bold text-slate-900 flex items-center gap-2">
              <i className="fas fa-spinner fa-spin text-blue-600"></i>
              <span>{jobLabel}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono font-bold text-blue-800">
                {jobCompleted} / {jobTotal} ({progressPct}%)
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelJobRef.current = true;
                }}
                className="px-2.5 py-1 rounded-md bg-white border border-red-200 text-red-700 font-semibold hover:bg-red-50 whitespace-nowrap cursor-pointer"
              >
                {isAr ? 'إيقاف مؤقت' : 'Durdur'}
              </button>
            </div>
          </div>
          <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {jobCurrentFile && (
            <div className="text-[11px] text-slate-600 font-mono truncate">
              {isAr ? 'الملف الحالي:' : 'Dosya:'} {jobCurrentFile}
            </div>
          )}
        </div>
      )}

      {/* Failures summary if any */}
      {jobFailures.length > 0 && (
        <details className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <summary className="font-bold cursor-pointer">
            {isAr
              ? `ملاحظة: تعذر رفع ${jobFailures.length} ملف (اضغط لعرض التفاصيل)`
              : `${jobFailures.length} dosya yüklenemedi`}
          </summary>
          <ul className="mt-2 space-y-1 font-mono text-[11px] max-h-40 overflow-y-auto">
            {jobFailures.map((f, idx) => (
              <li key={idx}>• {f}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Segmented Filter Bar + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto tabular-nums">
          {[
            { id: 'all', labelAr: 'الكل', labelTr: 'Tümü', count: images.length },
            { id: 'used', labelAr: 'المستخدمة بالموقع', labelTr: 'Aktif Site', count: usedImages.length },
            { id: 'portfolio', labelAr: 'بعض أعمالنا', labelTr: 'Portfolyo', count: portfolioImages.length },
            { id: 'unused', labelAr: 'أرشيف غير مستخدم', labelTr: 'Arşiv', count: unusedImages.length },
            { id: 'pending_drive', labelAr: 'بانتظار Drive', labelTr: 'Drive Bekleyen', count: pendingDriveAll.length },
            {
              id: 'pending_cloudinary',
              labelAr: 'بانتظار Cloudinary',
              labelTr: 'Cloudinary Bekleyen',
              count: pendingCloudinaryUsed.length,
            },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id as any);
                  setVisibleLimit(36);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{isAr ? tab.labelAr : tab.labelTr}</span>
                <span className={`font-mono text-[11px] ${active ? 'text-[#F55628] font-bold' : 'text-slate-400'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <i className="fas fa-search absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 text-xs"></i>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(36);
            }}
            placeholder={
              isAr ? 'ابحث باسم الصورة أو القسم أو البرومبت...' : 'Dosya, kategori veya prompt ara...'
            }
            className="w-full pe-8 ps-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>

      {/* Inventory Grid — Clean Cards with Prompt + Replace/Edit + Delete on EVERY Card */}
      {loading ? (
        <div className="py-10 text-center text-xs font-semibold text-slate-500">
          <i className="fas fa-spinner fa-spin text-lg text-slate-400 mb-2 block"></i>
          {isAr ? 'جاري فحص الصور ومطابقة سجل المزامنة...' : 'Görseller taranıyor...'}
        </div>
      ) : errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      ) : filteredImages.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          {isAr ? 'لا توجد صور مطابقة للفلتر الحالي.' : 'Eşleşen görsel bulunamadı.'}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredImages.slice(0, visibleLimit).map((img) => {
              const driveUrl = driveLinks[img.relativePath];
              const cloudUrl = cloudinaryLinks[img.relativePath];
              const meta = resolveImageMeta(img, lang);
              const promptText = getEffectivePrompt(img);
              const hasCustomPrompt = Boolean(savedPrompts[img.relativePath]);
              const isUploadingThisCloud = uploadingSingleCloudPath === img.relativePath;

              // Full openable URL for the image itself
              const fullImageLink =
                cloudUrl ||
                (img.publicUrl
                  ? typeof window !== 'undefined'
                    ? `${window.location.origin}${img.publicUrl}`
                    : img.publicUrl
                  : driveUrl || meta.localAssetUrl);

              // Full openable URL for the linked product or website section
              const targetPagePath = meta.productUrl || meta.whereUsedUrl;
              const fullProductOrPageLink =
                targetPagePath && typeof window !== 'undefined' && targetPagePath.startsWith('/')
                  ? `${window.location.origin}${targetPagePath}`
                  : targetPagePath;

              return (
                <div
                  key={img.relativePath}
                  className="rounded-xl border border-slate-200 bg-white flex flex-col justify-between hover:border-slate-300 transition-colors overflow-hidden shadow-2xs"
                >
                  {/* Card Top: Thumbnail + Filename + Role Badge + Status */}
                  <div className="p-3.5 flex items-start gap-3">
                    <ProjectImageThumb
                      image={img}
                      cacheVersion={imageVersions[img.relativePath] || 0}
                      sizeClass="w-20 h-20"
                      onClick={() => openImageControlModal(img)}
                    />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="font-mono text-xs font-bold text-slate-900 truncate" title={img.filename}>
                        {img.filename}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold ${
                            img.used
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isAr ? meta.roleBadgeAr : meta.roleBadgeTr}
                        </span>
                        <span className="font-mono text-slate-500">{formatBytes(img.sizeBytes)}</span>
                      </div>

                      {/* Sync Status Badges (Drive + Cloudinary) */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                        {driveUrl ? (
                          <a
                            href={driveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                          >
                            <i className="fab fa-google-drive"></i>
                            <span>Drive ✓</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">{isAr ? 'Drive: بانتظار' : 'Drive: -'}</span>
                        )}

                        <span aria-hidden="true" className="text-slate-300">·</span>

                        {!img.used ? (
                          <span className="text-slate-400">
                            {isAr ? 'أرشيف Drive فقط' : 'Sadece Drive'}
                          </span>
                        ) : cloudUrl ? (
                          <a
                            href={cloudUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#5E239D] hover:underline inline-flex items-center gap-1"
                          >
                            <i className="fas fa-cloud"></i>
                            <span>Cloudinary ✓</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={isUploadingThisCloud || isRunningJob}
                            onClick={() => void handleUploadSingleToCloudinary(img)}
                            className="font-bold text-[#F55628] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title={isAr ? 'رفع هذه الصورة فوراً إلى Cloudinary' : 'Hemen Cloudinary’ye yükle'}
                          >
                            <i className={`fas ${isUploadingThisCloud ? 'fa-spinner fa-spin' : 'fa-cloud-upload-alt'}`}></i>
                            <span>
                              {isUploadingThisCloud
                                ? isAr
                                  ? 'جاري الرفع...'
                                  : 'Yükleniyor...'
                                : isAr
                                ? 'رفع لـ Cloudinary الآن'
                                : 'Cloudinary’ye Yükle'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Exact Location & Direct Clickable Links Box (Image Link + Product Page Link) */}
                  <div className="mx-3.5 mb-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-[11px]">
                    {/* Where Used Description */}
                    <div className="text-slate-700 leading-snug">
                      <span className="font-bold text-slate-900 me-1">
                        <i className="fas fa-map-marker-alt text-[#F55628] me-1"></i>
                        {isAr ? 'مكانها بالموقع:' : 'Sitedeki Yeri:'}
                      </span>
                      <span>{isAr ? meta.whereUsedAr : meta.whereUsedTr}</span>
                    </div>

                    {/* Row 1: Direct Image URL (فتح رابط الصورة + نسخ رابط الصورة) */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <a
                        href={fullImageLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-[#5E239D] hover:underline inline-flex items-center gap-1.5 truncate"
                        title={fullImageLink}
                      >
                        <i className="fas fa-image text-[10px]"></i>
                        <span className="truncate">
                          {isAr
                            ? cloudUrl
                              ? 'رابط الصورة المباشر (Cloudinary CDN)'
                              : 'رابط الصورة المباشر'
                            : 'Doğrudan Görsel Linki'}
                        </span>
                        <i className="fas fa-external-link-alt text-[9px] shrink-0"></i>
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            fullImageLink,
                            'رابط الصورة',
                            'Görsel linki'
                          )
                        }
                        className="px-2 py-0.5 rounded bg-white hover:bg-purple-50 text-slate-700 hover:text-[#5E239D] border border-slate-200 text-[10px] font-semibold shrink-0 cursor-pointer inline-flex items-center gap-1"
                      >
                        <i className="fas fa-copy text-[9px]"></i>
                        <span>{isAr ? 'نسخ رابط الصورة' : 'Kopyala'}</span>
                      </button>
                    </div>

                    {/* Row 2: Direct Product Page URL (رابط المنتج التابع له الصورة + نسخ رابط المنتج) */}
                    {targetPagePath && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                        <a
                          href={targetPagePath}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-emerald-700 hover:underline inline-flex items-center gap-1.5 truncate"
                          title={`${meta.productNameAr || ''} (${targetPagePath})`}
                        >
                          <i className="fas fa-box-open text-[10px]"></i>
                          <span className="truncate">
                            {meta.productId
                              ? isAr
                                ? `رابط المنتج: [${meta.productId}] ${meta.productNameAr || ''}`
                                : `Ürün Linki: [${meta.productId}] ${meta.productNameTr || ''}`
                              : isAr
                              ? 'فتح الصفحة في الموقع'
                              : 'Sayfayı Aç'}
                          </span>
                          <i className="fas fa-external-link-alt text-[9px] shrink-0"></i>
                        </a>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              fullProductOrPageLink || targetPagePath,
                              'رابط المنتج',
                              'Ürün linki'
                            )
                          }
                          className="px-2 py-0.5 rounded bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 text-[10px] font-semibold shrink-0 cursor-pointer inline-flex items-center gap-1"
                        >
                          <i className="fas fa-copy text-[9px]"></i>
                          <span>{isAr ? 'نسخ رابط المنتج' : 'Kopyala'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Clean Action Card Footer (Copy Prompt + Full Prompt / Replace + Delete) */}
                  <div className="px-3 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(promptText, 'برومبت الصورة', 'Prompt')}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-purple-50 text-[#5E239D] border border-purple-200 text-[11px] font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        title={isAr ? 'نسخ البرومبت الخاص بهذه الصورة' : 'Promptu Kopyala'}
                      >
                        <i className="fas fa-copy text-[10px]"></i>
                        <span>{isAr ? 'نسخ البرومبت' : 'Prompt Kopyala'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openImageControlModal(img)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
                          hasCustomPrompt
                            ? 'bg-purple-50 text-[#5E239D] border-purple-300'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <i className="fas fa-pen text-[10px]"></i>
                        <span>{isAr ? 'تعديل / رفع بديل' : 'Düzenle / Değiştir'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      title={isAr ? 'حذف هذه الصورة' : 'Görseli Sil'}
                      onClick={() => {
                        setConfirmDangerChecked(false);
                        setConfirmAction({
                          type: 'delete_single',
                          title: isAr ? `حذف الصورة: ${img.filename}` : `Görseli Sil: ${img.filename}`,
                          description: img.used
                            ? isAr
                              ? 'تنبيه: هذه الصورة مستخدمة حالياً في الموقع. إذا حذفتها قد يظهر المنتج بدون صورة حتى ترفع بديلاً عنها.'
                              : 'Dikkat: Bu görsel sitede aktif olarak kullanılıyor.'
                            : isAr
                            ? 'هل أنت متأكد من حذف هذه الصورة غير المستخدمة من المشروع نهائياً؟'
                            : 'Bu kullanılmayan görsel projeden kalıcı olarak silinsin mi?',
                          count: 1,
                          skippedAlreadySynced: 0,
                          targetLabel: img.relativePath,
                          singleImage: img,
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 border border-slate-200 hover:border-red-200 text-[11px] font-semibold transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <i className="fas fa-trash-alt text-[10px]"></i>
                      <span>{isAr ? 'حذف' : 'Sil'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredImages.length > visibleLimit && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 60)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                {isAr
                  ? `عرض المزيد (${filteredImages.length - visibleLimit} متبقية)`
                  : `Daha Fazla Göster (${filteredImages.length - visibleLimit})`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Per-Image Control Modal: Prompt Editor + Vision Prompt Extractor + Direct Links + Replace/Upload Image */}
      {editingImage &&
        (() => {
          const modalMeta = resolveImageMeta(editingImage, lang);
          const modalCloudUrl = cloudinaryLinks[editingImage.relativePath];
          const modalDriveUrl = driveLinks[editingImage.relativePath];
          const modalFullImageLink =
            modalCloudUrl ||
            (editingImage.publicUrl
              ? typeof window !== 'undefined'
                ? `${window.location.origin}${editingImage.publicUrl}`
                : editingImage.publicUrl
              : modalDriveUrl || modalMeta.localAssetUrl);
          const modalTargetPage = modalMeta.productUrl || modalMeta.whereUsedUrl;
          const modalFullProductLink =
            modalTargetPage && typeof window !== 'undefined' && modalTargetPage.startsWith('/')
              ? `${window.location.origin}${modalTargetPage}`
              : modalTargetPage;

          return (
            <div
              className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 md:p-6 space-y-5">
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="min-w-0 space-y-1">
                    <div className="font-mono text-sm font-extrabold text-slate-900 break-all">
                      {editingImage.filename}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span className={editingImage.used ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                        {isAr ? modalMeta.roleBadgeAr : modalMeta.roleBadgeTr}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(editingImage.sizeBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{isAr ? modalMeta.whereUsedAr : modalMeta.whereUsedTr}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingImage(null);
                      setReplacementPreviewUrl(null);
                    }}
                    className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Close"
                  >
                    <i className="fas fa-times text-xs"></i>
                  </button>
                </div>

                {/* Direct Links Summary Box inside Modal (Image Link + Product Link) */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-slate-800 me-1.5">
                        {isAr ? 'رابط الصورة المباشر:' : 'Görsel Linki:'}
                      </span>
                      <a
                        href={modalFullImageLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] text-[#5E239D] hover:underline break-all"
                      >
                        {modalFullImageLink}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(modalFullImageLink, 'رابط الصورة', 'Görsel linki')}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-purple-50 text-[#5E239D] border border-purple-200 text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      <i className="fas fa-copy me-1"></i>
                      {isAr ? 'نسخ رابط الصورة' : 'Kopyala'}
                    </button>
                  </div>

                  {modalTargetPage && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-slate-800 me-1.5">
                          {modalMeta.productId
                            ? isAr
                              ? `المنتج التابع له [${modalMeta.productId}]:`
                              : `Bağlı Ürün [${modalMeta.productId}]:`
                            : isAr
                            ? 'صفحة الموقع:'
                            : 'Site Sayfası:'}
                        </span>
                        <a
                          href={modalTargetPage}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-emerald-700 hover:underline break-all"
                        >
                          {modalMeta.productNameAr
                            ? `${modalMeta.productNameAr} (${modalFullProductLink})`
                            : modalFullProductLink}
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            modalFullProductLink || modalTargetPage,
                            'رابط المنتج',
                            'Ürün linki'
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        <i className="fas fa-copy me-1"></i>
                        {isAr ? 'نسخ رابط المنتج' : 'Kopyala'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Image Preview & Upload Replacement Zone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700">
                      {isAr ? 'الصورة الحالية' : 'Mevcut Görsel'}
                    </div>
                    <ProjectImageThumb
                      image={editingImage}
                      cacheVersion={imageVersions[editingImage.relativePath] || 0}
                      sizeClass="w-full h-52"
                    />
                  </div>

                  <div className="space-y-3">
                    <div className="text-xs font-bold text-slate-700">
                      {isAr ? 'رفع صورة بديلة (تعديل الصورة)' : 'Yeni Görsel Yükle (Değiştir)'}
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePickReplacementFile}
                      className="hidden"
                    />

                    {replacementPreviewUrl ? (
                      <div className="space-y-2.5">
                        <div className="w-full h-40 rounded-xl border border-emerald-300 bg-slate-50 overflow-hidden">
                          <img
                            src={replacementPreviewUrl}
                            alt="Replacement preview"
                            className="w-full h-full object-contain"
                          />
                        </div>

                        {editingImage.used && (
                          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={replacementSyncCloud}
                              onChange={(e) => setReplacementSyncCloud(e.target.checked)}
                            />
                            <span>{isAr ? 'تحديثها على Cloudinary تلقائياً أيضاً' : 'Cloudinary’de de güncelle'}</span>
                          </label>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={replacingImage}
                            onClick={() => void handleApplyReplacementImage()}
                            className="flex-1 px-3.5 py-2 rounded-lg bg-[#F55628] hover:bg-[#e0481d] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            {replacingImage
                              ? isAr
                                ? 'جاري الضغط والحفظ...'
                                : 'Kaydediliyor...'
                              : isAr
                              ? 'اعتماد وحفظ الصورة الجديدة'
                              : 'Yeni Görseli Kaydet'}
                          </button>
                          <button
                            type="button"
                            disabled={replacingImage}
                            onClick={() => setReplacementPreviewUrl(null)}
                            className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            {isAr ? 'إلغاء' : 'İptal'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-52 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#F55628] hover:bg-orange-50/40 transition-colors flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer"
                      >
                        <i className="fas fa-cloud-upload-alt text-2xl text-slate-400"></i>
                        <span className="text-xs font-bold text-slate-700">
                          {isAr ? 'اضغط لاختيار صورة جديدة من جهازك' : 'Bilgisayardan yeni görsel seçin'}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {isAr
                            ? 'سيتم ضغطها تلقائياً (1024px) واستبدال نفس الملف بدون كسر الروابط'
                            : 'Otomatik sıkıştırılır ve mevcut dosya ile değiştirilir'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Prompt Manager Section */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-slate-900">
                      {isAr ? 'البرومبت الخاص بالصورة نفسها (جاهز للنسخ أو التعديل)' : 'Bu Görsele Ait Özel Üretim Promptu'}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={extractingVisionPrompt}
                        onClick={() => void handleExtractPromptFromImageVision(editingImage)}
                        className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-[#5E239D] border border-purple-200 text-[11px] font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                        title={
                          isAr
                            ? 'يفحص بيكسلات الصورة الحالية بالذكاء الاصطناعي ويكتب برومبت دقيق يصف كل ما فيها'
                            : 'Görseli yapay zeka ile analiz edip birebir prompt çıkarır'
                        }
                      >
                        <i className={`fas ${extractingVisionPrompt ? 'fa-spinner fa-spin' : 'fa-eye'}`}></i>
                        <span>
                          {extractingVisionPrompt
                            ? isAr
                              ? 'جاري قراءة الصورة...'
                              : 'Analiz ediliyor...'
                            : isAr
                            ? 'قراءة البرومبت من الصورة نفسها (AI Vision)'
                            : 'Görselden Prompt Çıkar (AI)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!editingPromptText.trim()}
                        onClick={() => void handleCopyPrompt()}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1"
                      >
                        <i className="fas fa-copy"></i>
                        <span>{isAr ? 'نسخ البرومبت' : 'Kopyala'}</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={5}
                    value={editingPromptText}
                    onChange={(e) => setEditingPromptText(e.target.value)}
                    placeholder={
                      isAr
                        ? 'البرومبت التفصيلي الخاص بهذه الصورة...'
                        : 'Bu görsele ait üretim promptunu yazın veya düzenleyin...'
                    }
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-slate-400 bg-slate-50/50"
                  />

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const target = editingImage;
                        setConfirmDangerChecked(false);
                        setConfirmAction({
                          type: 'delete_single',
                          title: isAr ? `حذف الصورة: ${target.filename}` : `Görseli Sil: ${target.filename}`,
                          description: target.used
                            ? isAr
                              ? 'تنبيه: هذه الصورة مستخدمة حالياً في الموقع. تأكد قبل الحذف.'
                              : 'Dikkat: Bu görsel sitede aktif kullanılıyor.'
                            : isAr
                            ? 'هل أنت متأكد من حذف هذه الصورة نهائياً؟'
                            : 'Bu görsel kalıcı olarak silinsin mi?',
                          count: 1,
                          skippedAlreadySynced: 0,
                          targetLabel: target.relativePath,
                          singleImage: target,
                        });
                      }}
                      className="px-3.5 py-2 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-red-200 text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                    >
                      <i className="fas fa-trash-alt"></i>
                      <span>{isAr ? 'حذف هذه الصورة' : 'Görseli Sil'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingImage(null);
                          setReplacementPreviewUrl(null);
                        }}
                        className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        {isAr ? 'إغلاق' : 'Kapat'}
                      </button>
                      <button
                        type="button"
                        disabled={savingPrompt}
                        onClick={() => void handleSavePrompt()}
                        className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        {savingPrompt
                          ? isAr
                            ? 'جاري الحفظ...'
                            : 'Kaydediliyor...'
                          : isAr
                          ? 'حفظ تعديل البرومبت'
                          : 'Promptu Kaydet'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Explicit Confirmation Modal (Before Any Drive / Cloudinary Write or Delete) */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmAction.type === 'delete_unused_bulk' || confirmAction.type === 'delete_single'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-slate-100 text-slate-800'
                }`}
              >
                <i
                  className={
                    confirmAction.type === 'delete_unused_bulk' || confirmAction.type === 'delete_single'
                      ? 'fas fa-exclamation-triangle text-base'
                      : 'fas fa-cloud-upload-alt text-base'
                  }
                ></i>
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-slate-900">{confirmAction.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{confirmAction.description}</p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5 tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{isAr ? 'الوجهة:' : 'Hedef:'}</span>
                <span className="font-semibold text-slate-900 font-mono text-[11px] truncate">
                  {confirmAction.targetLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">
                  {confirmAction.type === 'delete_unused_bulk' || confirmAction.type === 'delete_single'
                    ? isAr
                      ? 'عدد الملفات:'
                      : 'Dosya Sayısı:'
                    : isAr
                    ? 'الصور الجديدة للرفع:'
                    : 'Yüklenecek Yeni Görseller:'}
                </span>
                <span className="font-extrabold text-slate-900">{confirmAction.count}</span>
              </div>
              {confirmAction.skippedAlreadySynced > 0 && (
                <div className="flex justify-between gap-2 text-emerald-700">
                  <span>{isAr ? 'مرفوعة مسبقاً (سيتم تخطيها):' : 'Zaten yüklü (atlanacak):'}</span>
                  <span className="font-bold">{confirmAction.skippedAlreadySynced}</span>
                </div>
              )}
            </div>

            {(confirmAction.type === 'delete_unused_bulk' ||
              (confirmAction.type === 'delete_single' && confirmAction.singleImage?.used)) && (
              <label className="flex items-start gap-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmDangerChecked}
                  onChange={(e) => setConfirmDangerChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="font-semibold">
                  {confirmAction.type === 'delete_single'
                    ? isAr
                      ? 'أعلم أن هذه الصورة مستخدمة حالياً في الموقع وأؤكد رغبتي في حذفها.'
                      : 'Bu görselin sitede aktif kullanıldığını biliyorum ve silmeyi onaylıyorum.'
                    : isAr
                    ? 'أؤكد أنني أرشفت نسخة احتياطية على Google Drive وأوافق على حذف غير المستخدمة.'
                    : 'Drive’a yedeklediğimi ve kullanılmayanların silinmesini onaylıyorum.'}
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmAction(null);
                  setConfirmDangerChecked(false);
                }}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                disabled={
                  (confirmAction.type === 'delete_unused_bulk' ||
                    (confirmAction.type === 'delete_single' && confirmAction.singleImage?.used)) &&
                  !confirmDangerChecked
                }
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-40 ${
                  confirmAction.type === 'delete_unused_bulk' || confirmAction.type === 'delete_single'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {isAr ? 'تأكيد والبدء الآن' : 'Onayla ve Başlat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
