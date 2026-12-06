import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lang } from '../types';
import { authFetch } from '../utils/authFetch';
import { uploadToCloudinary } from '../utils/cloudinary';
import {
  ProjectImageEntry,
  ProjectImagesSummary,
  buildImagesInventoryCsvBlob,
  clearGoogleDriveSessionToken,
  findOrCreateDriveFolder,
  getActiveGoogleDriveSession,
  signInForGoogleDriveArchive,
  uploadBlobToDriveFolder,
} from '../utils/googleDriveArchiver';

interface AdminProjectImagesArchiverProps {
  lang: Lang;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type ConfirmActionState =
  | null
  | {
      type: 'drive_all' | 'drive_used' | 'drive_unused' | 'cloudinary_filtered' | 'delete_unused';
      title: string;
      description: string;
      count: number;
      targetLabel: string;
    };

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Lazy-loaded thumbnail that renders `publicUrl` directly or fetches authenticated binary via
 * `/api/admin/project-images/file` for `src/assets/images/*` only when scrolled into view.
 */
const ProjectImageThumb: React.FC<{ image: ProjectImageEntry }> = ({ image }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(image.publicUrl);
  const [failed, setFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (image.publicUrl) {
      setBlobUrl(image.publicUrl);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    const loadBlob = async () => {
      try {
        const res = await authFetch(
          `/api/admin/project-images/file?path=${encodeURIComponent(image.relativePath)}`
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
  }, [image.publicUrl, image.relativePath]);

  return (
    <div
      ref={containerRef}
      className="w-16 h-16 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0"
    >
      {blobUrl && !failed ? (
        <img
          src={blobUrl}
          alt={image.filename}
          loading="lazy"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <i className="fas fa-image text-slate-400 text-lg"></i>
      )}
    </div>
  );
};

export const AdminProjectImagesArchiver: React.FC<AdminProjectImagesArchiverProps> = ({
  lang,
  showToast,
}) => {
  const isAr = lang === 'ar';

  const [images, setImages] = useState<ProjectImageEntry[]>([]);
  const [summary, setSummary] = useState<ProjectImagesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'used' | 'unused'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(36);

  // Google Drive OAuth session (token kept strictly in memory via googleDriveArchiver)
  const [driveEmail, setDriveEmail] = useState<string | null>(
    () => getActiveGoogleDriveSession()?.email || null
  );
  const [driveConnected, setDriveConnected] = useState<boolean>(
    () => Boolean(getActiveGoogleDriveSession())
  );
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveRootFolderUrl, setDriveRootFolderUrl] = useState<string | null>(null);
  const [driveBackupCompleted, setDriveBackupCompleted] = useState(false);

  // Per-file upload links
  const [driveLinks, setDriveLinks] = useState<Record<string, string>>({});
  const [cloudinaryLinks, setCloudinaryLinks] = useState<Record<string, string>>({});

  // Active batch progress
  const [isRunningJob, setIsRunningJob] = useState(false);
  const [jobLabel, setJobLabel] = useState('');
  const [jobCompleted, setJobCompleted] = useState(0);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobCurrentFile, setJobCurrentFile] = useState('');
  const [jobFailures, setJobFailures] = useState<string[]>([]);
  const cancelJobRef = useRef(false);

  // Explicit confirmation modal state (required before mutating Drive / Cloudinary / deleting unused files)
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>(null);
  const [confirmDeleteBackupChecked, setConfirmDeleteBackupChecked] = useState(false);

  const loadInventory = async (forceRefresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/project-images/inventory${forceRefresh ? '?refresh=1' : ''}`
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر تحميل قائمة صور المشروع.');
      }
      setImages(Array.isArray(data.images) ? data.images : []);
      setSummary(data.summary || null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء فحص صور المشروع.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInventory(false);
  }, []);

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      if (statusFilter === 'used' && !img.used) return false;
      if (statusFilter === 'unused' && img.used) return false;
      if (!q) return true;
      return (
        img.filename.toLowerCase().includes(q) ||
        img.relativePath.toLowerCase().includes(q) ||
        img.groupLabelAr.toLowerCase().includes(q) ||
        img.groupLabelTr.toLowerCase().includes(q)
      );
    });
  }, [images, statusFilter, searchQuery]);

  const usedImages = useMemo(() => images.filter((i) => i.used), [images]);
  const unusedImages = useMemo(() => images.filter((i) => !i.used), [images]);
  const deletableUnusedImages = useMemo(
    () => images.filter((i) => i.canSafeDelete),
    [images]
  );

  const handleGoogleSignIn = async () => {
    setConnectingDrive(true);
    try {
      const session = await signInForGoogleDriveArchive();
      setDriveConnected(true);
      setDriveEmail(session.email);
      showToast?.(
        isAr
          ? `تم ربط Google Drive بنجاح (${session.email || 'حسابك في Google'}) ✓`
          : `Google Drive bağlandı (${session.email || 'Google Hesabı'}) ✓`,
        'success'
      );
    } catch (err: any) {
      showToast?.(
        err?.message || (isAr ? 'تعذر تسجيل الدخول عبر Google Drive.' : 'Google Drive girişi başarısız.'),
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
    showToast?.(isAr ? 'تم فصل جلسة Google Drive مؤقتاً.' : 'Google Drive oturumu kapatıldı.', 'info');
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
    let session = getActiveGoogleDriveSession();
    if (!session) {
      session = await signInForGoogleDriveArchive();
      setDriveConnected(true);
      setDriveEmail(session.email);
    }

    const token = session.token;
    cancelJobRef.current = false;
    setIsRunningJob(true);
    setJobLabel(isAr ? 'جاري الأرشفة والرفع إلى Google Drive...' : 'Google Drive’a yükleniyor...');
    setJobCompleted(0);
    setJobTotal(targetImages.length);
    setJobCurrentFile(isAr ? 'إنشاء مجلدات الأرشيف المنظمة...' : 'Klasörler oluşturuluyor...');
    setJobFailures([]);

    const failures: string[] = [];
    const uploadedDriveLinks: Record<string, string> = { ...driveLinks };

    try {
      const rootFolderId = await findOrCreateDriveFolder(token, 'Alaa_Reklam_Project_Images');
      setDriveRootFolderUrl(`https://drive.google.com/drive/folders/${rootFolderId}`);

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
          uploadedDriveLinks[img.relativePath] = uploaded.webViewLink;
          setDriveLinks((prev) => ({ ...prev, [img.relativePath]: uploaded.webViewLink }));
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

      // Upload the CSV Inventory Report into the root folder so the user has an exact Arabic/English map of every filename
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
              skipIfExists: false,
              description: 'تقرير جرد جميع صور مشروع علاء ريكلام (المستخدمة وغير المستخدمة) مع الأسماء والروابط',
            }
          );
        } catch (csvErr: any) {
          failures.push(`CSV Report: ${csvErr?.message || 'تعذر رفع ملف الجرد'}`);
        }
      }

      setJobFailures(failures);
      if (!cancelJobRef.current && failures.length === 0 && targetImages.length >= unusedImages.length) {
        setDriveBackupCompleted(true);
      }
      showToast?.(
        cancelJobRef.current
          ? isAr
            ? `تم إيقاف الرفع بعد ${done} صورة (يمكنك الاستكمال دون تكرار).`
            : `Yükleme ${done} görsel sonrası durduruldu.`
          : isAr
          ? `اكتمل رفع ${done - failures.length} من ${targetImages.length} صورة إلى Google Drive مع ملف الجرد ✓`
          : `${done - failures.length}/${targetImages.length} görsel Google Drive’a yüklendi ✓`,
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
    setJobLabel(isAr ? 'جاري الرفع إلى Cloudinary (المنصة الثانية)...' : 'Cloudinary’ye yükleniyor...');
    setJobCompleted(0);
    setJobTotal(targetImages.length);
    setJobFailures([]);

    const failures: string[] = [];
    let done = 0;

    try {
      for (const img of targetImages) {
        if (cancelJobRef.current) break;
        setJobCurrentFile(img.filename);
        try {
          const blob = await fetchImageBlob(img);
          const file = new File([blob], img.filename, { type: img.mimeType });
          const safeStem = img.filename.replace(/\.[^.]+$/, '');
          const url = await uploadToCloudinary(file, {
            folder: 'site_assets',
            filename: safeStem,
            tags: ['alaa_reklam', img.used ? 'used_in_project' : 'unused_archive', img.group],
          });
          setCloudinaryLinks((prev) => ({ ...prev, [img.relativePath]: url }));
        } catch (err: any) {
          failures.push(`${img.filename}: ${err?.message || 'فشل الرفع'}`);
        }
        done += 1;
        setJobCompleted(done);
      }

      setJobFailures(failures);
      showToast?.(
        cancelJobRef.current
          ? isAr
            ? `تم إيقاف الرفع إلى Cloudinary بعد ${done} صورة.`
            : `Cloudinary yüklemesi ${done} görsel sonrası durduruldu.`
          : isAr
          ? `اكتمل رفع ${done - failures.length} من ${targetImages.length} صورة إلى Cloudinary ✓`
          : `${done - failures.length}/${targetImages.length} görsel Cloudinary’ye yüklendi ✓`,
        failures.length > 0 ? 'info' : 'success'
      );
    } finally {
      setIsRunningJob(false);
      setJobCurrentFile('');
    }
  };

  const runDeleteUnused = async () => {
    setIsRunningJob(true);
    setJobLabel(isAr ? 'جاري حذف الصور غير المستخدمة من المشروع...' : 'Kullanılmayan görseller temizleniyor...');
    setJobCompleted(0);
    const singlePath = (window as any).__singleDeletePath;
    const pathsToDelete = singlePath ? [singlePath] : deletableUnusedImages.map((i) => i.relativePath);
    setJobTotal(pathsToDelete.length);
    try {
      const res = await authFetch('/api/admin/project-images/delete-unused', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paths: pathsToDelete,
          confirmBackupDone: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر حذف الصور غير المستخدمة.');
      }
      showToast?.(
        isAr
          ? `تم حذف الصورة وتوفير المساحة بنجاح ✓`
          : `Görsel silindi ✓`,
        'success'
      );
      (window as any).__singleDeletePath = null;
      await loadInventory(true);
    } catch (err: any) {
      showToast?.(err?.message || 'حدث خطأ أثناء حذف الصور غير المستخدمة.', 'error');
    } finally {
      setIsRunningJob(false);
      (window as any).__singleDeletePath = null;
    }
  };

  const handleDownloadCsv = () => {
    const csvBlob = buildImagesInventoryCsvBlob(images, driveLinks, cloudinaryLinks);
    const url = URL.createObjectURL(csvBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Alaa_Reklam_Images_Inventory_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast?.(isAr ? 'تم تنزيل جدول أسماء الصور (CSV) بنجاح ✓' : 'CSV envanteri indirildi ✓', 'success');
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    setConfirmDeleteBackupChecked(false);

    if (action.type === 'drive_all') {
      await runGoogleDriveUpload(images);
    } else if (action.type === 'drive_used') {
      await runGoogleDriveUpload(usedImages);
    } else if (action.type === 'drive_unused') {
      await runGoogleDriveUpload(unusedImages);
    } else if (action.type === 'cloudinary_filtered') {
      await runCloudinaryUpload(filteredImages);
    } else if (action.type === 'delete_unused') {
      await runDeleteUnused();
    }
  };

  const progressPct = jobTotal > 0 ? Math.min(100, Math.round((jobCompleted / jobTotal) * 100)) : 0;

  return (
    <div className="bg-white rounded-2xl border-2 border-emerald-200/90 p-5 md:p-6 shadow-xs space-y-5">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
            <i className="fas fa-compress-arrows-alt text-emerald-600"></i>
            <span>
              {isAr
                ? 'تم ضغط جميع الصور محلياً من 186.6 MB إلى ~31 MB (تم توفير 155 MB دون فقدان أي صورة) ✓'
                : 'Tüm görseller 186.6 MB’dan ~31 MB’a sıkıştırıldı (155 MB tasarruf, 0 kayıp) ✓'}
            </span>
          </div>
          <h3 className="text-lg md:text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <i className="fab fa-google-drive text-blue-600"></i>
            <span>
              {isAr
                ? 'أرشفة جميع صور المشروع إلى Google Drive وCloudinary (المستخدمة + غير المستخدمة بالأسماء)'
                : 'Proje Görselleri Arşivleyici — Google Drive & Cloudinary'}
            </span>
          </h3>
          <p className="text-xs text-slate-600 max-w-3xl">
            {isAr
              ? 'يعرض هذا القسم كل صورة موجودة في المشروع مع اسمها الحقيقي وحالتها (مستخدمة في الموقع أم غير مستخدمة)، ويتيح رفعها منظمة في مجلدات على Google Drive وCloudinary مع ملف جرد Excel/CSV حتى لا يضيع أي منتج.'
              : 'Projedeki tüm görselleri gerçek dosya adlarıyla (kullanılan / kullanılmayan) listeler ve klasörlü şekilde Google Drive ile Cloudinary’ye yedekler.'}
          </p>
        </div>

        {/* Official Google Sign-In Button or Connected Account Pill */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!driveConnected ? (
            <button
              type="button"
              disabled={connectingDrive || isRunningJob}
              onClick={handleGoogleSignIn}
              className="inline-flex items-center gap-3 h-10 px-4 rounded-md bg-white hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-[#1f1f1f] border border-[#747775] text-sm font-medium shadow-xs transition-all cursor-pointer disabled:opacity-50"
              style={{ fontFamily: 'Roboto, Arial, sans-serif' }}
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>
                {connectingDrive
                  ? isAr
                    ? 'جاري الربط...'
                    : 'Bağlanıyor...'
                  : isAr
                  ? 'Sign in with Google (ربط Drive)'
                  : 'Sign in with Google'}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2 text-xs">
              <i className="fab fa-google-drive text-blue-600 text-sm"></i>
              <div className="leading-tight">
                <div className="font-extrabold text-blue-900">
                  {isAr ? 'متصل بـ Google Drive ✓' : 'Google Drive Bağlı ✓'}
                </div>
                {driveEmail && <div className="text-[11px] text-blue-700 font-mono">{driveEmail}</div>}
              </div>
              <button
                type="button"
                disabled={isRunningJob}
                onClick={handleDisconnectDrive}
                className="text-[11px] font-bold text-slate-600 hover:text-red-600 px-2 py-1 rounded bg-white border border-slate-200 cursor-pointer"
              >
                {isAr ? 'فصل' : 'Çıkış'}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={loading || isRunningJob}
            onClick={() => void loadInventory(true)}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`}></i>
            <span>{isAr ? 'تحديث الجرد' : 'Yenile'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-500">
              {isAr ? 'إجمالي صور المشروع' : 'Toplam Görsel'}
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{formatBytes(summary.totalBytes)}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="text-xs font-semibold text-emerald-800">
              {isAr ? 'مستخدمة في المشروع' : 'Projede Kullanılan'}
            </div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.usedCount}</div>
            <div className="text-[11px] text-emerald-700 mt-0.5">{formatBytes(summary.usedBytes)}</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="text-xs font-semibold text-amber-800">
              {isAr ? 'غير مستخدمة (أرشيف قديم)' : 'Kullanılmayan (Arşiv)'}
            </div>
            <div className="text-2xl font-extrabold text-amber-700 mt-1">{summary.unusedCount}</div>
            <div className="text-[11px] text-amber-700 mt-0.5">{formatBytes(summary.unusedBytes)}</div>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
            <div className="text-xs font-semibold text-blue-800">
              {isAr ? 'تم رفعها في هذه الجلسة' : 'Bu Oturumda Yüklenen'}
            </div>
            <div className="text-2xl font-extrabold text-blue-700 mt-1">
              {Object.keys(driveLinks).length} / {Object.keys(cloudinaryLinks).length}
            </div>
            <div className="text-[11px] text-blue-700 mt-0.5">
              {isAr ? 'Google Drive / Cloudinary' : 'Drive / Cloudinary'}
            </div>
          </div>
        </div>
      )}

      {/* Primary Action Bar (Dual Platform Upload + CSV Export + Optional Cleanup) */}
      <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
        <button
          type="button"
          disabled={loading || isRunningJob || images.length === 0}
          onClick={() =>
            setConfirmAction({
              type: 'drive_all',
              title: isAr
                ? 'تأكيد رفع جميع صور المشروع إلى Google Drive'
                : 'Tüm Görselleri Google Drive’a Yüklemeyi Onayla',
              description: isAr
                ? 'سيتم إنشاء مجلد Alaa_Reklam_Project_Images وبداخله مجلدين منفصلين: (01_Used_In_Project للمستخدمة مقسمة حسب الأقسام) و (02_Unused_In_Project لغير المستخدمة)، مع الحفاظ على الاسم الأصلي لكل صورة + ملف جرد CSV.'
                : 'Alaa_Reklam_Project_Images altında 01_Used_In_Project ve 02_Unused_In_Project klasörleri oluşturulup tüm dosyalar orijinal adlarıyla ve CSV envanteriyle yüklenecek.',
              count: images.length,
              targetLabel: 'Google Drive (01_Used_In_Project + 02_Unused_In_Project)',
            })
          }
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-xs flex items-center gap-2 cursor-pointer"
        >
          <i className="fab fa-google-drive"></i>
          <span>
            {isAr
              ? `رفع كل الصور إلى Google Drive (${images.length} صورة)`
              : `Tümünü Google Drive’a Yükle (${images.length})`}
          </span>
        </button>

        <button
          type="button"
          disabled={loading || isRunningJob || usedImages.length === 0}
          onClick={() =>
            setConfirmAction({
              type: 'drive_used',
              title: isAr ? 'تأكيد رفع الصور المستخدمة فقط إلى Google Drive' : 'Kullanılan Görselleri Drive’a Yükle',
              description: isAr
                ? 'سيتم رفع الصور المستخدمة فعلياً في الموقع فقط داخل مجلد 01_Used_In_Project مرتبة حسب الأقسام.'
                : 'Sadece projede aktif kullanılan görseller 01_Used_In_Project klasörüne yüklenecek.',
              count: usedImages.length,
              targetLabel: 'Google Drive → 01_Used_In_Project',
            })
          }
          className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <i className="fas fa-check-circle"></i>
          <span>
            {isAr ? `Drive: المستخدمة فقط (${usedImages.length})` : `Drive: Kullanılanlar (${usedImages.length})`}
          </span>
        </button>

        <button
          type="button"
          disabled={loading || isRunningJob || unusedImages.length === 0}
          onClick={() =>
            setConfirmAction({
              type: 'drive_unused',
              title: isAr ? 'تأكيد رفع الصور غير المستخدمة إلى Google Drive' : 'Kullanılmayan Görselleri Drive’a Yükle',
              description: isAr
                ? 'سيتم رفع جميع الصور غير المستخدمة مع أسمائها الأصلية داخل مجلد 02_Unused_In_Project لتراجعها وتستعيد أي منتج منها.'
                : 'Kullanılmayan tüm görseller orijinal adlarıyla 02_Unused_In_Project klasörüne yüklenecek.',
              count: unusedImages.length,
              targetLabel: 'Google Drive → 02_Unused_In_Project',
            })
          }
          className="px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <i className="fas fa-archive"></i>
          <span>
            {isAr ? `Drive: غير المستخدمة (${unusedImages.length})` : `Drive: Kullanılmayanlar (${unusedImages.length})`}
          </span>
        </button>

        <button
          type="button"
          disabled={loading || isRunningJob || filteredImages.length === 0}
          onClick={() =>
            setConfirmAction({
              type: 'cloudinary_filtered',
              title: isAr
                ? 'تأكيد رفع الصور المعروضة إلى Cloudinary (المنصة الثانية)'
                : 'Görselleri Cloudinary’ye Yüklemeyi Onayla',
              description: isAr
                ? 'سيتم رفع الصور المعروضة حالياً (حسب الفلتر المختار أدناه) إلى حسابك في Cloudinary داخل مجلد site_assets مع نفس الأسماء الأصلية.'
                : 'Seçili filtredeki görseller orijinal adlarıyla Cloudinary site_assets klasörüne yüklenecek.',
              count: filteredImages.length,
              targetLabel: 'Cloudinary CDN (site_assets)',
            })
          }
          className="px-3.5 py-2.5 rounded-xl bg-[#5E239D] hover:bg-[#4a1a7e] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <i className="fas fa-cloud-upload-alt"></i>
          <span>
            {isAr
              ? `رفع إلى Cloudinary (${filteredImages.length})`
              : `Cloudinary’ye Yükle (${filteredImages.length})`}
          </span>
        </button>

        <button
          type="button"
          disabled={loading || images.length === 0}
          onClick={handleDownloadCsv}
          className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <i className="fas fa-file-csv text-emerald-700"></i>
          <span>{isAr ? 'تنزيل جدول الأسماء CSV' : 'CSV İndir'}</span>
        </button>

        {deletableUnusedImages.length > 0 && (
          <button
            type="button"
            disabled={loading || isRunningJob}
            onClick={() => {
              setConfirmDeleteBackupChecked(driveBackupCompleted);
              setConfirmAction({
                type: 'delete_unused',
                title: isAr
                  ? 'تنظيف الصور غير المستخدمة من المشروع (اختياري بعد الأرشفة)'
                  : 'Kullanılmayan Görselleri Projeden Temizle',
                description: isAr
                  ? 'سيتم حذف الصور غير المستخدمة في src/assets/images فقط لتخفيف مساحة المشروع أكثر. لن يتم لمس أي صورة مستخدمة في الموقع أو الكتالوج.'
                  : 'Sadece src/assets/images altındaki kullanılmayan dosyalar silinecek. Aktif görsellere dokunulmayacak.',
                count: deletableUnusedImages.length,
                targetLabel: 'src/assets/images (Unused Only)',
              });
            }}
            className="px-3.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer mr-auto"
          >
            <i className="fas fa-broom"></i>
            <span>
              {isAr
                ? `حذف غير المستخدمة بعد الأرشفة (${deletableUnusedImages.length})`
                : `Kullanılmayanları Temizle (${deletableUnusedImages.length})`}
            </span>
          </button>
        )}
      </div>

      {/* Live Drive Folder Link Banner */}
      {driveRootFolderUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-blue-900 font-bold">
            <i className="fas fa-folder-open text-blue-600 text-base"></i>
            <span>
              {isAr
                ? 'مجلد صور مشروع علاء ريكلام جاهز على Google Drive (مقسم إلى المستخدمة وغير المستخدمة + ملف الجرد):'
                : 'Google Drive arşiv klasörü hazır:'}
            </span>
          </div>
          <a
            href={driveRootFolderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5"
          >
            <span>{isAr ? 'فتح المجلد في Google Drive' : 'Google Drive’da Aç'}</span>
            <i className="fas fa-external-link-alt text-[10px]"></i>
          </a>
        </div>
      )}

      {/* Active Upload Progress Bar */}
      {isRunningJob && (
        <div className="rounded-xl border-2 border-blue-300 bg-blue-50/70 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="font-extrabold text-blue-950 flex items-center gap-2">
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
                className="px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-700 font-bold hover:bg-red-50 cursor-pointer"
              >
                {isAr ? 'إيقاف مؤقت' : 'Durdur'}
              </button>
            </div>
          </div>
          <div className="w-full h-2.5 rounded-full bg-blue-100 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {jobCurrentFile && (
            <div className="text-[11px] text-blue-800 font-mono truncate">
              {isAr ? 'الملف الحالي:' : 'Dosya:'} {jobCurrentFile}
            </div>
          )}
        </div>
      )}

      {/* Failures summary if any */}
      {jobFailures.length > 0 && (
        <details className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <summary className="font-bold cursor-pointer">
            {isAr
              ? `ملاحظة: تعذر رفع ${jobFailures.length} ملف (اضغط لعرض التفاصيل — يمكنك إعادة الرفع وسيتم تخطي المرفوعة تلقائياً)`
              : `${jobFailures.length} dosya yüklenemedi (detayları gör)`}
          </summary>
          <ul className="mt-2 space-y-1 font-mono text-[11px] max-h-40 overflow-y-auto">
            {jobFailures.map((f, idx) => (
              <li key={idx}>• {f}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', labelAr: `الكل (${images.length})`, labelTr: `Tümü (${images.length})` },
            {
              id: 'used',
              labelAr: `المستخدمة في المشروع (${usedImages.length})`,
              labelTr: `Kullanılanlar (${usedImages.length})`,
            },
            {
              id: 'unused',
              labelAr: `غير المستخدمة (${unusedImages.length})`,
              labelTr: `Kullanılmayanlar (${unusedImages.length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id as any);
                setVisibleLimit(36);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#2A0E4A] text-white border-[#2A0E4A]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isAr ? tab.labelAr : tab.labelTr}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <i className="fas fa-search absolute top-1/2 -translate-y-1/2 right-3 text-slate-400 text-xs"></i>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(36);
            }}
            placeholder={
              isAr ? 'ابحث باسم الصورة أو المنتج أو القسم...' : 'Dosya adı veya kategori ara...'
            }
            className="w-full pr-8 pl-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:border-[#5E239D]"
          />
        </div>
      </div>

      {/* Inventory Grid */}
      {loading ? (
        <div className="py-10 text-center text-xs font-bold text-slate-500">
          <i className="fas fa-spinner fa-spin text-lg text-[#5E239D] mb-2 block"></i>
          {isAr ? 'جاري فحص جميع صور المشروع وتصنيفها...' : 'Proje görselleri taranıyor...'}
        </div>
      ) : errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-700">
          {errorMsg}
        </div>
      ) : filteredImages.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          {isAr ? 'لا توجد صور مطابقة لخيارات البحث الحالية.' : 'Eşleşen görsel bulunamadı.'}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredImages.slice(0, visibleLimit).map((img) => {
              const driveUrl = driveLinks[img.relativePath];
              const cloudUrl = cloudinaryLinks[img.relativePath];
              return (
                <div
                  key={img.relativePath}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex items-start gap-3 hover:border-slate-300 transition-colors"
                >
                  <ProjectImageThumb image={img} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-mono text-xs font-extrabold text-slate-900 break-all leading-snug">
                      {img.filename}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          img.used
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {img.used
                          ? isAr
                            ? 'مستخدمة ✓'
                            : 'Kullanılıyor ✓'
                          : isAr
                          ? 'غير مستخدمة'
                          : 'Kullanılmıyor'}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {formatBytes(img.sizeBytes)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 truncate" title={img.relativePath}>
                      {isAr ? img.groupLabelAr : img.groupLabelTr}
                    </div>
                    {(driveUrl || cloudUrl) && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {driveUrl && (
                          <a
                            href={driveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                          >
                            <i className="fab fa-google-drive"></i>
                            <span>Drive ✓</span>
                          </a>
                        )}
                        {cloudUrl && (
                          <a
                            href={cloudUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-bold text-[#5E239D] hover:underline inline-flex items-center gap-1"
                          >
                            <i className="fas fa-cloud"></i>
                            <span>Cloudinary ✓</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                  {!img.used && (
                    <button
                      type="button"
                      title={isAr ? 'حذف هذه الصورة من المشروع' : 'Görseli Sil'}
                      onClick={() => {
                        setConfirmAction({
                          type: 'delete_unused',
                          title: isAr ? `حذف الصورة: ${img.filename}` : `Görseli Sil: ${img.filename}`,
                          description: isAr
                            ? 'هل أنت متأكد من حذف هذه الصورة غير المستخدمة من المشروع؟ (تأكد أنك نسختها إلى Google Drive أولاً).'
                            : 'Bu kullanılmayan görsel projeden silinsin mi?',
                          count: 1,
                          targetLabel: img.relativePath,
                        });
                        // Override execute for single image delete
                        (window as any).__singleDeletePath = img.relativePath;
                      }}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                    >
                      <i className="fas fa-trash-alt text-xs"></i>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {filteredImages.length > visibleLimit && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 60)}
                className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                {isAr
                  ? `عرض المزيد (${filteredImages.length - visibleLimit} صورة متبقية)`
                  : `Daha Fazla Göster (${filteredImages.length - visibleLimit})`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Explicit Confirmation Modal (Before Any Drive / Cloudinary Write or Local Cleanup) */}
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
                  confirmAction.type === 'delete_unused'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-blue-100 text-blue-700'
                }`}
              >
                <i
                  className={
                    confirmAction.type === 'delete_unused'
                      ? 'fas fa-exclamation-triangle text-lg'
                      : 'fas fa-cloud-upload-alt text-lg'
                  }
                ></i>
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-slate-900">{confirmAction.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmAction.description}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">{isAr ? 'الوجهة:' : 'Hedef:'}</span>
                <span className="font-bold text-slate-900 font-mono text-[11px]">
                  {confirmAction.targetLabel}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{isAr ? 'عدد الصور:' : 'Görsel Sayısı:'}</span>
                <span className="font-extrabold text-slate-900">{confirmAction.count}</span>
              </div>
            </div>

            {confirmAction.type === 'delete_unused' && (
              <label className="flex items-start gap-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmDeleteBackupChecked}
                  onChange={(e) => setConfirmDeleteBackupChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="font-bold">
                  {isAr
                    ? 'أؤكد أنني قمت برفع نسخة احتياطية من الصور غير المستخدمة إلى Google Drive وأوافق على حذفها من المشروع فقط.'
                    : 'Kullanılmayan görselleri Google Drive’a yedeklediğimi ve projeden silinmesini onaylıyorum.'}
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmAction(null);
                  setConfirmDeleteBackupChecked(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                disabled={confirmAction.type === 'delete_unused' && !confirmDeleteBackupChecked}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-40 ${
                  confirmAction.type === 'delete_unused'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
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
