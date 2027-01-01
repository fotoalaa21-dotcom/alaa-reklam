import express from "express";
import fs from "fs";
import path from "path";
import { FieldValue as AdminFieldValue } from "firebase-admin/firestore";
import { GoogleGenAI } from "@google/genai";
import type { ServerContext } from "../context";
import {
  isStaffUploadPrivileged,
  validateBase64DataUriUpload,
  sanitizeHttpsAttachmentUrl,
} from "../../utils/serverSecurity";
import { MAX_ATTACHMENT_BYTES } from "../../utils/uploadAndCheckoutValidation";
import {
  PRODUCT_EXACT_PHOTOS_BY_ID,
  PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID,
  isPlaceholderImage,
} from "../../utils/productImageHelper";

export function registerMediaRoutes(app: express.Express, ctx: ServerContext) {
  const {
    adminDb,
    adminAuth,
    safeAdminDb,
    getSecret,
    getCloudinaryClient,
    requireRoles,
    resolveUserRoleWithDbFallback,
    trackAndAlertSuperAdminFingerprint,
    serverCatalogCache,
    sheetsExportCache,
    loadDiskCatalogSnapshot,
    saveDiskCatalogSnapshot,
    getOrHydrateSharedCatalogProducts,
    CLOUDINARY_CATALOG_MAP_PATH,
    trackServerFirestoreOp,
  } = ctx;

  // =========================================================================
  // ⚡ CLOUDINARY MEDIA OPTIMIZATION ENGINE & UPLOAD ENDPOINTS
  // =========================================================================
  app.get("/api/cloudinary/config", async (req, res) => {
    const client = await getCloudinaryClient();
    const cloudName = (await getSecret('CLOUDINARY_CLOUD_NAME')) || (await getSecret('VITE_CLOUDINARY_CLOUD_NAME')) || null;
    res.json({
      configured: !!client,
      cloudName: cloudName
    });
  });

  // 🛡️ Middleware: Enforces that the request has a valid Bearer token for any logged-in user
  const requireAuthUser = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
      return res.status(401).json({ error: "غير مصرح. يرجى تسجيل الدخول أولاً." });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const userRole = (await resolveUserRoleWithDbFallback(decoded)) || 'customer';
      trackAndAlertSuperAdminFingerprint(req, decoded, userRole);
      (req as any).user = {
        ...decoded,
        role: userRole,
        admin: userRole === 'super_admin' || decoded.admin === true
      };
      next();
    } catch {
      return res.status(401).json({ error: "رمز المصادقة غير صالح أو منتهي." });
    }
  };

  // 🛡️ Per-User Upload Rate Limiter (Max 10 files per hour per user, bounded map + periodic cleanup)
  const userHourlyUploadMap = new Map<string, { count: number; windowStart: number }>();
  const UPLOAD_WINDOW_MS = 60 * 60 * 1000; // 1 hour
  const MAX_UPLOADS_PER_HOUR = 10;
  setInterval(() => {
    const cutoff = Date.now() - UPLOAD_WINDOW_MS;
    for (const [k, v] of userHourlyUploadMap.entries()) {
      if (v.windowStart < cutoff) {
        userHourlyUploadMap.delete(k);
      }
    }
  }, 15 * 60 * 1000).unref();

  // 📁📦 SECURE PROJECT IMAGES INVENTORY & ARCHIVER ENDPOINTS (Admin Only)
  const PROJECT_IMAGE_DIRS = [
    { key: 'public/assets/catalog', abs: path.resolve(process.cwd(), 'public', 'assets', 'catalog') },
    { key: 'public/assets/brand', abs: path.resolve(process.cwd(), 'public', 'assets', 'brand') },
    { key: 'public/assets/products', abs: path.resolve(process.cwd(), 'public', 'assets', 'products') },
    { key: 'public/assets/portfolio', abs: path.resolve(process.cwd(), 'public', 'assets', 'portfolio') },
    { key: 'src/assets/images', abs: path.resolve(process.cwd(), 'src', 'assets', 'images') },
  ];
  const ALLOWED_PROJECT_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  const IMAGE_MIME_BY_EXT: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };

  function resolveAllowedProjectImage(rawRelPath: unknown): { resolvedPath: string; baseKey: string; mimeType: string } | null {
    if (typeof rawRelPath !== 'string') return null;
    const cleaned = rawRelPath.trim().replace(/\\/g, '/');
    if (!cleaned || cleaned.includes('\0') || cleaned.startsWith('/') || cleaned.includes('..')) {
      return null;
    }
    const candidate = path.resolve(process.cwd(), cleaned);
    const ext = path.extname(candidate).toLowerCase();
    if (!ALLOWED_PROJECT_IMAGE_EXTS.has(ext)) return null;

    const matchedBase = PROJECT_IMAGE_DIRS.find(
      (dir) => candidate.startsWith(dir.abs + path.sep)
    );
    if (!matchedBase) return null;

    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile()) return null;
    } catch {
      return null;
    }

    return {
      resolvedPath: candidate,
      baseKey: matchedBase.key,
      mimeType: IMAGE_MIME_BY_EXT[ext] || 'image/jpeg',
    };
  }

  let cachedProjectImageCorpus: { text: string; builtAt: number } | null = null;
  function buildCodeReferenceCorpus(forceRefresh = false): string {
    const now = Date.now();
    if (!forceRefresh && cachedProjectImageCorpus && (now - cachedProjectImageCorpus.builtAt) < 30_000) {
      return cachedProjectImageCorpus.text;
    }
    const chunks: string[] = [];
    const rootFiles = ['index.html', 'server.ts', 'App.tsx', 'constants.ts', 'firebaseService.ts', 'adminFirebaseService.ts'];
    for (const f of rootFiles) {
      const full = path.resolve(process.cwd(), f);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          chunks.push(fs.readFileSync(full, 'utf8'));
        }
      } catch {
        // ignore unreadable file
      }
    }
    const IGNORED_CORPUS_FILES = new Set([
      'projectImagesSyncState.json',
      'cloudinaryCatalogUrls.json',
    ]);
    const scanCodeDir = (dirAbs: string) => {
      try {
        if (!fs.existsSync(dirAbs)) return;
        for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
          const full = path.join(dirAbs, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'assets' || entry.name === 'node_modules' || entry.name === 'dist') continue;
            scanCodeDir(full);
          } else if (/\.(ts|tsx|js|jsx|html|json|css)$/i.test(entry.name)) {
            if (IGNORED_CORPUS_FILES.has(entry.name)) continue;
            try {
              chunks.push(fs.readFileSync(full, 'utf8'));
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // ignore
      }
    };
    scanCodeDir(path.resolve(process.cwd(), 'components'));
    scanCodeDir(path.resolve(process.cwd(), 'utils'));
    scanCodeDir(path.resolve(process.cwd(), 'src'));

    const text = chunks.join('\n');
    cachedProjectImageCorpus = { text, builtAt: now };
    return text;
  }

  const PROJECT_IMAGES_SYNC_STATE_PATH = path.join(process.cwd(), "utils", "projectImagesSyncState.json");

  function readCloudinaryCatalogMapRaw(): Record<string, string> {
    try {
      if (fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"));
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // non-fatal
    }
    return {};
  }

  function readProjectImagesSyncState(): {
    driveLinks: Record<string, string>;
    cloudinaryLinks: Record<string, string>;
    prompts: Record<string, string>;
    driveRootFolderUrl: string | null;
    lastDriveEmail: string | null;
    updatedAt: string | null;
  } {
    let persisted: any = {};
    try {
      if (fs.existsSync(PROJECT_IMAGES_SYNC_STATE_PATH)) {
        persisted = JSON.parse(fs.readFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, "utf8")) || {};
      }
    } catch {
      persisted = {};
    }

    const mergedCloudinary: Record<string, string> = {};
    // Pre-populate from utils/cloudinaryCatalogUrls.json so already-hosted catalog images are recognized immediately
    try {
      const catalogMap = readCloudinaryCatalogMapRaw();
      for (const [publicPath, cdnUrl] of Object.entries(catalogMap)) {
        if (typeof publicPath === "string" && typeof cdnUrl === "string" && cdnUrl.startsWith("https://")) {
          const relKey = publicPath.startsWith("/assets/")
            ? `public${publicPath}`
            : publicPath.replace(/^\/+/, "");
          mergedCloudinary[relKey] = cdnUrl;
        }
      }
    } catch {
      // non-fatal
    }

    if (persisted.cloudinaryLinks && typeof persisted.cloudinaryLinks === "object") {
      for (const [k, v] of Object.entries(persisted.cloudinaryLinks)) {
        if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
          mergedCloudinary[k] = v;
        }
      }
    }

    const driveLinks: Record<string, string> = {};
    if (persisted.driveLinks && typeof persisted.driveLinks === "object") {
      for (const [k, v] of Object.entries(persisted.driveLinks)) {
        if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
          driveLinks[k] = v;
        }
      }
    }

    const prompts: Record<string, string> = {};
    if (persisted.prompts && typeof persisted.prompts === "object") {
      for (const [k, v] of Object.entries(persisted.prompts)) {
        if (typeof k === "string" && typeof v === "string") {
          prompts[k] = v.slice(0, 4000);
        }
      }
    }

    return {
      driveLinks,
      cloudinaryLinks: mergedCloudinary,
      prompts,
      driveRootFolderUrl: typeof persisted.driveRootFolderUrl === "string" ? persisted.driveRootFolderUrl : null,
      lastDriveEmail: typeof persisted.lastDriveEmail === "string" ? persisted.lastDriveEmail : null,
      updatedAt: typeof persisted.updatedAt === "string" ? persisted.updatedAt : null,
    };
  }

  function validateAllowedProjectRelPath(rawRelPath: unknown): { relPath: string; resolvedPath: string; baseKey: string; mimeType: string; ext: string } | null {
    if (typeof rawRelPath !== 'string') return null;
    const cleaned = rawRelPath.trim().replace(/\\/g, '/');
    if (!cleaned || cleaned.includes('\0') || cleaned.startsWith('/') || cleaned.includes('..')) {
      return null;
    }
    const candidate = path.resolve(process.cwd(), cleaned);
    const ext = path.extname(candidate).toLowerCase();
    if (!ALLOWED_PROJECT_IMAGE_EXTS.has(ext)) return null;

    const matchedBase = PROJECT_IMAGE_DIRS.find(
      (dir) => candidate.startsWith(dir.abs + path.sep)
    );
    if (!matchedBase) return null;

    const relNorm = path.relative(process.cwd(), candidate).replace(/\\/g, '/');
    return {
      relPath: relNorm,
      resolvedPath: candidate,
      baseKey: matchedBase.key,
      mimeType: IMAGE_MIME_BY_EXT[ext] || 'image/jpeg',
      ext,
    };
  }

  function classifyImageGroup(relPath: string, used: boolean): { group: string; groupLabelAr: string; groupLabelTr: string } {
    if (!used) {
      return {
        group: 'unused_archive',
        groupLabelAr: 'صور غير مستخدمة (مسودات وأرشيف قديم)',
        groupLabelTr: 'Kullanılmayan Görseller (Eski Arşiv)',
      };
    }
    if (relPath.startsWith('public/assets/catalog/signage/') || relPath.startsWith('public/assets/catalog/services/')) {
      return { group: 'catalog_signage', groupLabelAr: 'المظلة 1: اللوحات الإعلانية والطباعة الكبرى', groupLabelTr: 'Şemsiye 1: Tabela & Dış Mekan' };
    }
    if (relPath.startsWith('public/assets/catalog/display/') || relPath.startsWith('public/assets/products/')) {
      return { group: 'catalog_display', groupLabelAr: 'المظلة 2: ستاندات العرض والرايات الإعلانية', groupLabelTr: 'Şemsiye 2: Bayrak & Stand' };
    }
    if (
      relPath.startsWith('public/assets/catalog/print/') ||
      relPath.startsWith('public/assets/catalog/cards/') ||
      relPath.startsWith('public/assets/catalog/labels/')
    ) {
      return { group: 'catalog_print', groupLabelAr: 'المظلة 3: المطبوعات الورقية والشركات', groupLabelTr: 'Şemsiye 3: Matbaa & Kurumsal' };
    }
    if (relPath.startsWith('public/assets/catalog/packaging/')) {
      return { group: 'catalog_packaging', groupLabelAr: 'المظلة 4: التغليف والعلب وحلول المطاعم', groupLabelTr: 'Şemsiye 4: Ambalaj & Kutu' };
    }
    if (
      relPath.startsWith('public/assets/catalog/promo/') ||
      relPath.startsWith('public/assets/catalog/textile/') ||
      relPath.startsWith('public/assets/catalog/gifts/')
    ) {
      return { group: 'catalog_promo', groupLabelAr: 'المظلة 5: الهدايا الدعائية والملابس والحراري', groupLabelTr: 'Şemsiye 5: Promosyon & Tekstil' };
    }
    if (
      relPath.startsWith('public/assets/catalog/wood/') ||
      relPath.startsWith('public/assets/catalog/wedding/') ||
      relPath.startsWith('public/assets/catalog/resin/')
    ) {
      return { group: 'catalog_laser', groupLabelAr: 'المظلة 6: منتجات الليزر والمناسبات والإيبوكسي', groupLabelTr: 'Şemsiye 6: Lazer & Epoksi' };
    }
    if (relPath.startsWith('public/assets/catalog/digital/')) {
      return { group: 'catalog_digital', groupLabelAr: 'المظلة 7: الوكالة الرقمية والتصميم والتسويق', groupLabelTr: 'Şemsiye 7: Dijital Ajans' };
    }
    if (relPath.startsWith('public/assets/catalog/photo/')) {
      return { group: 'catalog_photo', groupLabelAr: 'المظلة 8: التصوير الفوتوغرافي والإنتاج المرئي', groupLabelTr: 'Şemsiye 8: Fotoğraf & Video' };
    }
    if (relPath.startsWith('public/assets/catalog/')) {
      return { group: 'catalog_general', groupLabelAr: 'بطاقات واجهة الأقسام والكتالوج', groupLabelTr: 'Kategori Vitrin Görselleri' };
    }
    if (relPath.startsWith('public/assets/brand/')) {
      return { group: 'brand_logos', groupLabelAr: 'الشعارات والهوية البصرية', groupLabelTr: 'Logolar & Marka Kimliği' };
    }
    if (relPath.startsWith('public/assets/portfolio/')) {
      return { group: 'portfolio_showcase', groupLabelAr: 'معرض الأعمال (بعض أعمالنا)', groupLabelTr: 'Portfolyo (Çalışmalarımız)' };
    }
    return { group: 'site_and_portfolio', groupLabelAr: 'صور الموقع (من نحن / قبل وبعد)', groupLabelTr: 'Site & Karşılaştırma Görselleri' };
  }

  function scanProjectImagesInventory(forceCorpusRefresh = false) {
    const corpus = buildCodeReferenceCorpus(forceCorpusRefresh);
    const syncState = readProjectImagesSyncState();
    const byRelPath = new Map<
      string,
      {
        filename: string;
        relativePath: string;
        publicUrl: string | null;
        cloudUrl: string | null;
        storageLocation: 'local' | 'cloudinary' | 'both';
        used: boolean;
        group: string;
        groupLabelAr: string;
        groupLabelTr: string;
        sizeBytes: number;
        mimeType: string;
        canSafeDelete: boolean;
      }
    >();
    const seenCloudUrlsNoQuery = new Set<string>();

    // Collect live catalog URLs from serverCatalogCache or disk snapshot so custom product uploads are recognized as used
    const liveProducts: any[] =
      (Array.isArray(serverCatalogCache.products) && serverCatalogCache.products.length > 0
        ? serverCatalogCache.products
        : loadDiskCatalogSnapshot()?.products) || [];
    const liveCatalogUrlsNoQuery = new Set<string>();
    const liveProductImgUrls: Array<{ url: string; prod: any; slideIndex: number }> = [];
    for (const p of liveProducts) {
      if (!p || typeof p !== 'object') continue;
      const imgs: string[] = [];
      if (typeof p.image === 'string' && p.image.trim()) imgs.push(p.image.trim());
      if (Array.isArray(p.images)) {
        for (const im of p.images) {
          if (typeof im === 'string' && im.trim() && !imgs.includes(im.trim())) imgs.push(im.trim());
        }
      }
      imgs.forEach((rawUrl, idx) => {
        const clean = rawUrl.split('?')[0].trim();
        if (!clean || clean.startsWith('data:')) return;
        liveCatalogUrlsNoQuery.add(clean);
        liveProductImgUrls.push({ url: clean, prod: p, slideIndex: idx });
      });
      if (Array.isArray(p.variants)) {
        for (const v of p.variants) {
          if (v && typeof v.image === 'string' && v.image.trim()) {
            const clean = v.image.trim().split('?')[0];
            if (clean && !clean.startsWith('data:')) {
              liveCatalogUrlsNoQuery.add(clean);
              liveProductImgUrls.push({ url: clean, prod: p, slideIndex: 2 });
            }
          }
        }
      }
    }

    const walkImages = (dirAbs: string, baseKey: string) => {
      if (!fs.existsSync(dirAbs)) return;
      for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        const full = path.join(dirAbs, entry.name);
        if (entry.isDirectory()) {
          walkImages(full, baseKey);
        } else {
          const ext = path.extname(entry.name).toLowerCase();
          if (!ALLOWED_PROJECT_IMAGE_EXTS.has(ext)) continue;
          const relPath = path.relative(process.cwd(), full).replace(/\\/g, '/');
          let sizeBytes = 0;
          try {
            sizeBytes = fs.statSync(full).size;
          } catch {
            continue;
          }
          const cloudUrlRaw = syncState.cloudinaryLinks[relPath] || null;
          const cloudUrl = cloudUrlRaw ? toOptimizedCloudinaryUrl(cloudUrlRaw) : null;
          if (cloudUrl) seenCloudUrlsNoQuery.add(cloudUrl.split('?')[0]);
          const publicUrl = relPath.startsWith('public/') ? `/${relPath.slice('public/'.length)}` : null;
          const used =
            corpus.includes(entry.name) ||
            relPath.startsWith('public/assets/catalog/') ||
            relPath.startsWith('public/assets/brand/') ||
            relPath.startsWith('public/assets/portfolio/') ||
            (publicUrl ? liveCatalogUrlsNoQuery.has(publicUrl) : false) ||
            (cloudUrl ? liveCatalogUrlsNoQuery.has(cloudUrl.split('?')[0]) : false);
          const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(relPath, used);
          byRelPath.set(relPath, {
            filename: entry.name,
            relativePath: relPath,
            publicUrl,
            cloudUrl,
            storageLocation: cloudUrl ? 'both' : 'local',
            used,
            group,
            groupLabelAr,
            groupLabelTr,
            sizeBytes,
            mimeType: IMAGE_MIME_BY_EXT[ext] || 'image/jpeg',
            canSafeDelete: !used && baseKey === 'src/assets/images',
          });
        }
      }
    };

    for (const dir of PROJECT_IMAGE_DIRS) {
      walkImages(dir.abs, dir.key);
    }

    // Include ALL Cloudinary-hosted project & catalog images so the archiver displays the full cloud catalog
    // and accurately tracks every cloud image awaiting Google Drive backup.
    for (const [rawRelKey, rawCloudUrl] of Object.entries(syncState.cloudinaryLinks)) {
      if (typeof rawRelKey !== 'string' || typeof rawCloudUrl !== 'string' || !rawCloudUrl.startsWith('https://')) {
        continue;
      }
      const validated = validateAllowedProjectRelPath(rawRelKey);
      if (!validated) continue;
      const cloudUrl = toOptimizedCloudinaryUrl(rawCloudUrl);
      const cloudNoQuery = cloudUrl.split('?')[0];
      seenCloudUrlsNoQuery.add(cloudNoQuery);

      const existing = byRelPath.get(validated.relPath);
      if (existing) {
        existing.cloudUrl = existing.cloudUrl || cloudUrl;
        existing.storageLocation = 'both';
        continue;
      }

      const fname = path.basename(validated.relPath);
      const pubEquiv = validated.relPath.startsWith('public/') ? `/${validated.relPath.slice('public/'.length)}` : '';
      const used =
        validated.relPath.startsWith('public/assets/catalog/') ||
        validated.relPath.startsWith('public/assets/brand/') ||
        validated.relPath.startsWith('public/assets/portfolio/') ||
        validated.relPath.startsWith('public/assets/products/') ||
        corpus.includes(fname) ||
        liveCatalogUrlsNoQuery.has(cloudNoQuery) ||
        (pubEquiv ? liveCatalogUrlsNoQuery.has(pubEquiv) : false);
      const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(validated.relPath, used);

      byRelPath.set(validated.relPath, {
        filename: fname,
        relativePath: validated.relPath,
        publicUrl: null,
        cloudUrl,
        storageLocation: 'cloudinary',
        used,
        group,
        groupLabelAr,
        groupLabelTr,
        sizeBytes: 0,
        mimeType: validated.mimeType,
        canSafeDelete: false,
      });
    }

    // Also ensure any live catalog product image URL not yet represented in local disk or cloudinaryLinks appears clearly
    for (const entry of liveProductImgUrls) {
      const clean = entry.url;
      if (seenCloudUrlsNoQuery.has(clean)) continue;
      if (clean.startsWith('/assets/')) {
        const validated = validateAllowedProjectRelPath(`public${clean}`);
        if (!validated || byRelPath.has(validated.relPath)) continue;
        const cloudUrlRaw = syncState.cloudinaryLinks[validated.relPath] || null;
        const cloudUrl = cloudUrlRaw ? toOptimizedCloudinaryUrl(cloudUrlRaw) : null;
        if (cloudUrl) seenCloudUrlsNoQuery.add(cloudUrl.split('?')[0]);
        const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(validated.relPath, true);
        byRelPath.set(validated.relPath, {
          filename: path.basename(validated.relPath),
          relativePath: validated.relPath,
          publicUrl: null,
          cloudUrl,
          storageLocation: cloudUrl ? 'cloudinary' : 'local',
          used: true,
          group,
          groupLabelAr,
          groupLabelTr,
          sizeBytes: 0,
          mimeType: validated.mimeType,
          canSafeDelete: false,
        });
      } else if (clean.startsWith('https://res.cloudinary.com/')) {
        seenCloudUrlsNoQuery.add(clean);
        const slugRaw = path.basename(clean).split('.')[0] || `prod_${entry.prod?.id || 'item'}`;
        const safeName = slugRaw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'item';
        const ext = path.extname(clean).toLowerCase();
        const finalExt = ALLOWED_PROJECT_IMAGE_EXTS.has(ext) ? ext : '.jpg';
        const synthRelPath = `public/assets/catalog/${safeName}${finalExt}`;
        if (byRelPath.has(synthRelPath)) continue;
        const { group, groupLabelAr, groupLabelTr } = classifyImageGroup(synthRelPath, true);
        byRelPath.set(synthRelPath, {
          filename: `${safeName}${finalExt}`,
          relativePath: synthRelPath,
          publicUrl: null,
          cloudUrl: toOptimizedCloudinaryUrl(clean),
          storageLocation: 'cloudinary',
          used: true,
          group,
          groupLabelAr,
          groupLabelTr,
          sizeBytes: 0,
          mimeType: IMAGE_MIME_BY_EXT[finalExt] || 'image/jpeg',
          canSafeDelete: false,
        });
      }
    }

    const GROUP_SORT_ORDER: Record<string, number> = {
      catalog_signage: 1,
      catalog_display: 2,
      catalog_print: 3,
      catalog_packaging: 4,
      catalog_promo: 5,
      catalog_laser: 6,
      catalog_digital: 7,
      catalog_photo: 8,
      catalog_general: 9,
      product_samples: 10,
      portfolio_showcase: 11,
      brand_logos: 12,
      site_and_portfolio: 13,
      unused_archive: 99,
    };

    const images = Array.from(byRelPath.values());
    images.sort((a, b) => {
      if (a.used !== b.used) return a.used ? -1 : 1;
      const ga = GROUP_SORT_ORDER[a.group] ?? 50;
      const gb = GROUP_SORT_ORDER[b.group] ?? 50;
      if (ga !== gb) return ga - gb;
      if (a.group !== b.group) return a.group.localeCompare(b.group);
      return a.filename.localeCompare(b.filename);
    });

    let usedCount = 0;
    let unusedCount = 0;
    let totalBytes = 0;
    let usedBytes = 0;
    let unusedBytes = 0;

    for (const img of images) {
      totalBytes += img.sizeBytes;
      if (img.used) {
        usedCount += 1;
        usedBytes += img.sizeBytes;
      } else {
        unusedCount += 1;
        unusedBytes += img.sizeBytes;
      }
    }

    return {
      summary: {
        total: images.length,
        usedCount,
        unusedCount,
        totalBytes,
        usedBytes,
        unusedBytes,
      },
      images,
    };
  }

  app.get("/api/admin/project-images/inventory", requireRoles(['super_admin', 'content_manager', 'sales']), (req, res) => {
    try {
      const refresh = String(req.query.refresh || '') === '1';
      const data = scanProjectImagesInventory(refresh);
      return res.json({ success: true, ...data });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Inventory scan failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر فحص صور المشروع حالياً." });
    }
  });

  app.get("/api/admin/project-images/file", requireRoles(['super_admin', 'content_manager', 'sales']), (req, res) => {
    const resolved = resolveAllowedProjectImage(req.query.path);
    if (!resolved) {
      return res.status(404).json({ error: "الملف غير موجود أو غير مسموح بالوصول إليه." });
    }
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(resolved.resolvedPath);
  });

  let firestoreDriveSyncCache: {
    driveLinks: Record<string, string>;
    driveRootFolderUrl: string | null;
    lastDriveEmail: string | null;
    fetchedAt: number;
  } | null = null;

  app.get("/api/admin/project-images/sync-state", requireRoles(['super_admin', 'content_manager', 'sales']), async (_req, res) => {
    try {
      const localState = readProjectImagesSyncState();
      const now = Date.now();
      if (!firestoreDriveSyncCache || now - firestoreDriveSyncCache.fetchedAt > 5 * 60 * 1000) {
        try {
          const snap = await safeAdminDb(() => adminDb.collection("settings").doc("project_images_sync_state").get());
          if (snap && snap.exists) {
            const d = snap.data() || {};
            const cloudLinks: Record<string, string> = {};
            if (d.driveLinks && typeof d.driveLinks === "object") {
              for (const [k, v] of Object.entries(d.driveLinks)) {
                if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
                  cloudLinks[k] = v;
                }
              }
            }
            firestoreDriveSyncCache = {
              driveLinks: cloudLinks,
              driveRootFolderUrl: typeof d.driveRootFolderUrl === "string" ? d.driveRootFolderUrl : null,
              lastDriveEmail: typeof d.lastDriveEmail === "string" ? d.lastDriveEmail : null,
              fetchedAt: now,
            };
          } else {
            firestoreDriveSyncCache = { driveLinks: {}, driveRootFolderUrl: null, lastDriveEmail: null, fetchedAt: now };
          }
        } catch {
          // non-fatal fallback to local disk state
        }
      }

      if (firestoreDriveSyncCache) {
        let addedFromCloud = 0;
        for (const [k, v] of Object.entries(firestoreDriveSyncCache.driveLinks)) {
          if (!localState.driveLinks[k]) {
            localState.driveLinks[k] = v;
            addedFromCloud += 1;
          }
        }
        if (!localState.driveRootFolderUrl && firestoreDriveSyncCache.driveRootFolderUrl) {
          localState.driveRootFolderUrl = firestoreDriveSyncCache.driveRootFolderUrl;
        }
        if (!localState.lastDriveEmail && firestoreDriveSyncCache.lastDriveEmail) {
          localState.lastDriveEmail = firestoreDriveSyncCache.lastDriveEmail;
        }
        if (addedFromCloud > 0) {
          try {
            fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(localState, null, 2), "utf8");
          } catch {
            // non-fatal
          }
        }
      }

      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.json({ success: true, ...localState });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Failed to read sync state:", err?.message || err);
      return res.status(500).json({ error: "تعذر قراءة سجل المزامنة المحفوظ." });
    }
  });

  function toOptimizedCloudinaryUrl(rawUrl: string): string {
    if (!rawUrl || !rawUrl.startsWith("https://")) return rawUrl;
    if (rawUrl.includes("/image/upload/")) {
      // Upgrade any legacy f_auto URLs strictly to f_webp so browsers never negotiate/save .jxl
      if (/\/image\/upload\/f_auto(?=[,/])/.test(rawUrl)) {
        return rawUrl.replace(/\/image\/upload\/f_auto(?=[,/])/g, "/image/upload/f_webp");
      }
      if (!/\/image\/upload\/[^/]*f_[a-z0-9]+/i.test(rawUrl)) {
        return rawUrl.replace("/image/upload/", "/image/upload/f_webp,q_auto/");
      }
    }
    return rawUrl;
  }

  function resolveProjectImageCloudinaryFolder(relPath: string): string {
    if (relPath.startsWith("public/assets/catalog/print/")) return "alaa_reklam/catalog/print";
    if (relPath.startsWith("public/assets/catalog/packaging/")) return "alaa_reklam/catalog/packaging";
    if (relPath.startsWith("public/assets/catalog/display/")) return "alaa_reklam/catalog/display";
    if (relPath.startsWith("public/assets/catalog/signage/")) return "alaa_reklam/catalog/signage";
    if (relPath.startsWith("public/assets/catalog/")) return "alaa_reklam/catalog/categories";
    if (relPath.startsWith("public/assets/brand/")) return "alaa_reklam/brand";
    if (relPath.startsWith("public/assets/products/")) return "alaa_reklam/catalog/display";
    return "alaa_reklam/site_assets";
  }

  function isCatalogPublicAssetPath(relPath: string): boolean {
    return (
      relPath.startsWith("public/assets/catalog/") ||
      relPath.startsWith("public/assets/products/") ||
      relPath.startsWith("public/assets/brand/")
    );
  }

  function readCloudinaryCatalogMap(): Record<string, string> {
    try {
      if (fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"));
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // non-fatal
    }
    return {};
  }

  async function syncCloudinaryLinksToCatalogAndFirestore(
    overrides: Record<string, string> = {},
    options: { clearLegacyPlaceholders?: boolean } = {}
  ): Promise<{ updatedProducts: number }> {
    const catalogMap: Record<string, string> = { ...readCloudinaryCatalogMap() };
    const overrideByCleanKey = new Map<string, string>();
    const overrideByFilename = new Map<string, string>();
    for (const [k, v] of Object.entries(overrides)) {
      if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
        const cleanKey = k.split("?")[0].trim();
        const optUrl = toOptimizedCloudinaryUrl(v);
        catalogMap[cleanKey] = optUrl;
        overrideByCleanKey.set(cleanKey, optUrl);
        const baseName = path.basename(cleanKey).toLowerCase();
        if (baseName) overrideByFilename.set(baseName, optUrl);
      }
    }

    const resolveToCdn = (raw?: string | null): string | null => {
      if (!raw || typeof raw !== "string") return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith("https://res.cloudinary.com/")) {
        // If an explicit override exists for this exact filename (e.g. after image replacement),
        // upgrade the old Cloudinary URL to the freshly uploaded version URL!
        const cleanUrlPath = trimmed.split("?")[0];
        const baseName = path.basename(cleanUrlPath).toLowerCase();
        if (baseName && overrideByFilename.has(baseName)) {
          return overrideByFilename.get(baseName)!;
        }
        return toOptimizedCloudinaryUrl(trimmed);
      }
      const cleanKey = trimmed.split("?")[0].trim();
      if (overrideByCleanKey.has(cleanKey)) {
        return overrideByCleanKey.get(cleanKey)!;
      }
      if (catalogMap[cleanKey] && catalogMap[cleanKey].startsWith("https://")) {
        return toOptimizedCloudinaryUrl(catalogMap[cleanKey]);
      }
      return null;
    };

    const diskSnap = loadDiskCatalogSnapshot();
    const productsList: any[] =
      (serverCatalogCache.products && serverCatalogCache.products.length > 0
        ? serverCatalogCache.products
        : diskSnap?.products) || [];
    if (productsList.length === 0) return { updatedProducts: 0 };

    const modifiedDocs: Array<{ id: string; image: string; images: string[]; variants?: any[] }> = [];
    const clearLegacy = options.clearLegacyPlaceholders === true;

    for (const p of productsList) {
      if (!p || typeof p !== "object" || !p.id) continue;
      const idKey = String(p.id || "").trim().toUpperCase();
      const skuKey = String(p.sku || "").trim().toUpperCase();
      const primarySku = skuKey.split("/")[0]?.trim() || "";

      const origImage = typeof p.image === "string" ? p.image : "";
      const origImages = Array.isArray(p.images) ? [...p.images] : [];
      const origVariants = Array.isArray(p.variants) ? p.variants : undefined;

      let nextImage = origImage;
      let changed = false;

      if (nextImage && isPlaceholderImage(nextImage)) {
        if (clearLegacy) {
          nextImage = "";
          changed = true;
        }
      } else if (nextImage) {
        const cdn = resolveToCdn(nextImage);
        if (cdn && cdn !== nextImage) {
          nextImage = cdn;
          changed = true;
        } else if (
          clearLegacy &&
          nextImage.startsWith("/assets/catalog/") &&
          !fs.existsSync(path.join(process.cwd(), "public", nextImage.split("?")[0]))
        ) {
          // Clear dead local-only paths that vanished from disk and were never uploaded to Cloudinary
          nextImage = "";
          changed = true;
        }
      }

      if (!nextImage) {
        const exactLocal =
          PRODUCT_EXACT_PHOTOS_BY_ID[idKey] ||
          PRODUCT_EXACT_PHOTOS_BY_ID[skuKey] ||
          PRODUCT_EXACT_PHOTOS_BY_ID[primarySku] ||
          null;
        const exactCdn = resolveToCdn(exactLocal);
        if (exactCdn) {
          nextImage = exactCdn;
          changed = true;
        }
      }

      // Upgrade & clean gallery images[]
      const nextImages: string[] = [];
      const seenImg = new Set<string>();
      const pushImg = (u?: string | null) => {
        if (!u || typeof u !== "string") return;
        const trimmed = u.trim();
        if (!trimmed || isPlaceholderImage(trimmed)) return;
        const resolved = resolveToCdn(trimmed) || trimmed;
        if (!seenImg.has(resolved)) {
          seenImg.add(resolved);
          nextImages.push(resolved);
        }
      };

      if (nextImage && !isPlaceholderImage(nextImage)) {
        pushImg(nextImage);
      }
      for (const im of origImages) {
        pushImg(im);
      }
      const houseLocal =
        PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[idKey] ||
        PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[skuKey] ||
        PRODUCT_ALAA_HOUSE_PHOTOS_BY_ID[primarySku] ||
        null;
      const houseCdn = resolveToCdn(houseLocal);
      if (houseCdn) {
        pushImg(houseCdn);
      }

      if (
        nextImages.length !== origImages.length ||
        nextImages.some((u, idx) => u !== origImages[idx])
      ) {
        changed = true;
      }

      // Upgrade variants[].image
      let nextVariants = origVariants;
      let varChanged = false;
      if (Array.isArray(origVariants) && origVariants.length > 0) {
        nextVariants = origVariants.map((v) => {
          if (!v || typeof v !== "object") return v;
          const vIdKey = String(v.id || "").trim().toUpperCase();
          const vSkuKey = String(v.sku || "").trim().toUpperCase();
          const curVImg = typeof v.image === "string" ? v.image : "";
          let nextVImg = curVImg;
          if (nextVImg && isPlaceholderImage(nextVImg)) {
            if (clearLegacy) nextVImg = "";
          } else if (nextVImg) {
            const vCdn = resolveToCdn(nextVImg);
            if (vCdn) nextVImg = vCdn;
          }
          if (!nextVImg) {
            const exactVarLocal =
              PRODUCT_EXACT_PHOTOS_BY_ID[vIdKey] ||
              PRODUCT_EXACT_PHOTOS_BY_ID[vSkuKey] ||
              null;
            const exactVarCdn = resolveToCdn(exactVarLocal);
            if (exactVarCdn) nextVImg = exactVarCdn;
          }
          if (nextVImg !== curVImg) {
            varChanged = true;
            return { ...v, image: nextVImg };
          }
          return v;
        });
        if (varChanged) {
          changed = true;
        }
      }

      if (changed) {
        p.image = nextImage;
        p.images = nextImages;
        if (varChanged && nextVariants) p.variants = nextVariants;
        modifiedDocs.push({
          id: String(p.id),
          image: nextImage,
          images: nextImages,
          ...(varChanged && nextVariants ? { variants: nextVariants } : {}),
        });
      }
    }

    if (modifiedDocs.length > 0) {
      ctx.setServerCatalogCache({
        products: productsList,
        updatedAt: Date.now(),
        source: "cloudinary_sync",
      });
      saveDiskCatalogSnapshot(productsList);

      // Persist updated Cloudinary URLs to Firestore in chunked batches of 200
      try {
        const CHUNK = 200;
        for (let i = 0; i < modifiedDocs.length; i += CHUNK) {
          const slice = modifiedDocs.slice(i, i + CHUNK);
          const batch = adminDb.batch();
          for (const docItem of slice) {
            const ref = adminDb.collection("products").doc(docItem.id);
            const payload: Record<string, any> = {
              image: docItem.image,
              images: docItem.images,
            };
            if (docItem.variants) payload.variants = docItem.variants;
            batch.set(ref, payload, { merge: true });
          }
          await safeAdminDb(() => batch.commit());
        }
      } catch (fsErr: any) {
        console.warn("⚠️ [CloudinarySync] Firestore product batch update warning:", fsErr?.message || fsErr);
      }
    }

    return { updatedProducts: modifiedDocs.length };
  }

  async function runStartupCatalogCloudinaryReconciliation(): Promise<void> {
    try {
      const cloudinaryClient = await getCloudinaryClient();
      const catalogMap = readCloudinaryCatalogMap();
      const syncState = readProjectImagesSyncState();

      // Walk public/assets/catalog and public/assets/products for any catalog image not yet uploaded to Cloudinary
      const walkDir = (dirAbs: string, baseRel: string): Array<{ abs: string; rel: string; pubKey: string }> => {
        const out: Array<{ abs: string; rel: string; pubKey: string }> = [];
        if (!fs.existsSync(dirAbs)) return out;
        for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
          const fullAbs = path.join(dirAbs, entry.name);
          const rel = `${baseRel}/${entry.name}`;
          if (entry.isDirectory()) {
            out.push(...walkDir(fullAbs, rel));
          } else if (/\.(jpg|jpeg|png|webp)$/i.test(entry.name)) {
            out.push({ abs: fullAbs, rel, pubKey: "/" + rel.slice("public/".length) });
          }
        }
        return out;
      };

      const allFiles = [
        ...walkDir(path.join(process.cwd(), "public", "assets", "catalog"), "public/assets/catalog"),
        ...walkDir(path.join(process.cwd(), "public", "assets", "products"), "public/assets/products"),
      ];

      let mapDirty = false;
      const toUpload: Array<{ abs: string; rel: string; pubKey: string }> = [];

      for (const item of allFiles) {
        const existing = catalogMap[item.pubKey] || syncState.cloudinaryLinks[item.rel];
        if (existing && existing.startsWith("https://")) {
          const opt = toOptimizedCloudinaryUrl(existing);
          if (catalogMap[item.pubKey] !== opt) {
            catalogMap[item.pubKey] = opt;
            mapDirty = true;
          }
          if (syncState.cloudinaryLinks[item.rel] !== opt) {
            syncState.cloudinaryLinks[item.rel] = opt;
            mapDirty = true;
          }
        } else {
          toUpload.push(item);
        }
      }

      let uploadedCount = 0;
      if (cloudinaryClient && toUpload.length > 0) {
        console.log(`☁️ [StartupCloudinarySync] Uploading ${toUpload.length} missing catalog images to Cloudinary...`);
        const CONCURRENCY = 2;
        for (let i = 0; i < toUpload.length; i += CONCURRENCY) {
          const slice = toUpload.slice(i, i + CONCURRENCY);
          await Promise.all(
            slice.map(async (item) => {
              try {
                const ext = path.extname(item.abs);
                const safeStem = path.basename(item.abs, ext).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
                const folder = resolveProjectImageCloudinaryFolder(item.rel);
                const up = await cloudinaryClient.uploader.upload(item.abs, {
                  folder,
                  public_id: safeStem,
                  overwrite: true,
                  invalidate: true,
                  resource_type: "image",
                  timeout: 30000,
                  tags: ["alaa_reklam", "used_in_project", "catalog"],
                });
                const optUrl = toOptimizedCloudinaryUrl(String(up?.secure_url || ""));
                if (optUrl.startsWith("https://")) {
                  catalogMap[item.pubKey] = optUrl;
                  syncState.cloudinaryLinks[item.rel] = optUrl;
                  uploadedCount += 1;
                  mapDirty = true;
                }
              } catch (upErr: any) {
                console.warn(`⚠️ [StartupCloudinarySync] Upload skipped for ${item.rel}:`, upErr?.message || upErr);
              }
            })
          );
        }
      }

      if (mapDirty) {
        syncState.updatedAt = new Date().toISOString();
        fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
        fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(syncState, null, 2), "utf8");
      }

      const { updatedProducts } = await syncCloudinaryLinksToCatalogAndFirestore(catalogMap, {
        clearLegacyPlaceholders: true,
      });

      // One-time upgrade for any Firestore product docs still storing legacy /image/upload/f_auto -> f_webp.
      // Guarded by a persistent disk sentinel so server restarts consume 0 Firestore reads once migrated.
      let upgradedWebpDocs = 0;
      const WEBP_UPGRADE_SENTINEL_PATH = path.join(process.cwd(), "server", "data", ".webp_firestore_upgraded_v1.json");
      const shouldRunWebpUpgrade = uploadedCount > 0 || !fs.existsSync(WEBP_UPGRADE_SENTINEL_PATH);
      if (shouldRunWebpUpgrade && Date.now() >= ctx.getFirestoreQuotaCooldownUntil()) {
        try {
          const snap = await safeAdminDb(() => adminDb.collection("products").get());
          if (snap) {
            trackServerFirestoreOp?.("media:webp-upgrade-products-all", "read", Math.max(1, snap.size));
            if (!snap.empty) {
              const toFix: Array<{ id: string; image: string; images: string[]; variants?: any[] }> = [];
              snap.docs.forEach((docSnap) => {
                const d = docSnap.data() || {};
                let docDirty = false;
                const fixUrl = (u: any): any => {
                  if (typeof u === "string" && /\/image\/upload\/f_auto(?=[,/])/.test(u)) {
                    docDirty = true;
                    return u.replace(/\/image\/upload\/f_auto(?=[,/])/g, "/image/upload/f_webp");
                  }
                  return u;
                };
                const nextImg = fixUrl(d.image);
                const nextImgs = Array.isArray(d.images) ? d.images.map(fixUrl) : d.images;
                let nextVars = d.variants;
                if (Array.isArray(d.variants)) {
                  nextVars = d.variants.map((v: any) => {
                    if (v && typeof v === "object" && typeof v.image === "string") {
                      const fixedV = fixUrl(v.image);
                      return fixedV !== v.image ? { ...v, image: fixedV } : v;
                    }
                    return v;
                  });
                }
                if (docDirty) {
                  toFix.push({
                    id: docSnap.id,
                    image: typeof nextImg === "string" ? nextImg : "",
                    images: Array.isArray(nextImgs) ? nextImgs : [],
                    ...(Array.isArray(nextVars) ? { variants: nextVars } : {}),
                  });
                }
              });

              if (toFix.length > 0) {
                const CHUNK = 200;
                for (let i = 0; i < toFix.length; i += CHUNK) {
                  const batch = adminDb.batch();
                  for (const item of toFix.slice(i, i + CHUNK)) {
                    const payload: Record<string, any> = {
                      image: item.image,
                      images: item.images,
                    };
                    if (item.variants) payload.variants = item.variants;
                    batch.set(adminDb.collection("products").doc(item.id), payload, { merge: true });
                  }
                  await safeAdminDb(() => batch.commit());
                  trackServerFirestoreOp?.("media:webp-upgrade-products-all", "write", toFix.slice(i, i + CHUNK).length);
                }
                upgradedWebpDocs = toFix.length;
              }
            }
            try {
              const sentinelDir = path.dirname(WEBP_UPGRADE_SENTINEL_PATH);
              if (!fs.existsSync(sentinelDir)) fs.mkdirSync(sentinelDir, { recursive: true });
              fs.writeFileSync(
                WEBP_UPGRADE_SENTINEL_PATH,
                JSON.stringify({ completedAt: new Date().toISOString(), upgradedWebpDocs }, null, 2),
                "utf8"
              );
            } catch (_) {}
          }
        } catch (webpErr: any) {
          console.warn("⚠️ [StartupCloudinarySync] Firestore f_webp upgrade warning:", webpErr?.message || webpErr);
        }
      }

      // Sync YAG2 & YAG3 two die-cut models (Kemer Kesim + Yağ Bidonu Kesim) once Cloudinary URLs are live
      try {
        const oilCardModelSpecs = [
          {
            sku: "YAG2",
            fallbackPrice: 1090,
            kemerAssetKey: "/assets/catalog/print/prod_oil_card_yag2_kemer.jpg",
            bidonAssetKey: "/assets/catalog/print/prod_oil_card_yag2_bidon.jpg",
            sentinelName: ".synced_yag2_models_v2.json",
          },
          {
            sku: "YAG3",
            fallbackPrice: 1550,
            kemerAssetKey: "/assets/catalog/print/prod_oil_card_yag3_kemer.jpg",
            bidonAssetKey: "/assets/catalog/print/prod_oil_card_yag3_bidon.jpg",
            sentinelName: ".synced_yag3_models_v1.json",
          },
        ];

        const diskSnap = loadDiskCatalogSnapshot();
        const activeList: any[] =
          serverCatalogCache.products && serverCatalogCache.products.length > 0
            ? [...serverCatalogCache.products]
            : diskSnap?.products
            ? [...diskSnap.products]
            : [];
        let listUpdated = false;

        for (const spec of oilCardModelSpecs) {
          const kemerUrl = toOptimizedCloudinaryUrl(catalogMap[spec.kemerAssetKey] || "");
          const bidonUrl = toOptimizedCloudinaryUrl(catalogMap[spec.bidonAssetKey] || "");
          if (!kemerUrl.startsWith("https://") || !bidonUrl.startsWith("https://")) continue;

          const sentinelPath = path.join(process.cwd(), "server", "data", spec.sentinelName);
          const idx = activeList.findIndex(
            (item: any) =>
              String(item?.id || "").trim().toUpperCase() === spec.sku ||
              String(item?.sku || "").trim().toUpperCase() === spec.sku
          );
          const curItem = idx >= 0 ? activeList[idx] : null;
          if (!curItem) continue;

          const kemerId = `${spec.sku}-KEMER`;
          const bidonId = `${spec.sku}-BIDON`;
          const alreadySynced =
            fs.existsSync(sentinelPath) &&
            curItem.productType === "parent" &&
            Array.isArray(curItem.variants) &&
            curItem.variants.length === 2 &&
            curItem.variants[0]?.id === kemerId &&
            curItem.variants[1]?.id === bidonId &&
            curItem.variants[0]?.image === kemerUrl &&
            curItem.variants[1]?.image === bidonUrl;

          if (alreadySynced) continue;

          const basePrice = Number(curItem.price) > 0 ? Number(curItem.price) : spec.fallbackPrice;
          const baseCostTRY = Number(curItem.costPriceTRY) > 0 ? Number(curItem.costPriceTRY) : undefined;
          const baseCost = Number(curItem.costPrice) > 0 ? Number(curItem.costPrice) : undefined;
          const modelVariants = [
            {
              id: kemerId,
              sku: kemerId,
              nameAr: "موديل 1: قصّة القوس (Kemer Kesim)",
              nameTr: "Model 1: Kemer Kesim (Büyük Delikli)",
              nameEn: "Model 1: Arch Cut (Kemer Kesim)",
              ebat: "5x8 cm",
              unitNote: "1000 Adet",
              price: basePrice,
              ...(baseCostTRY !== undefined ? { costPriceTRY: baseCostTRY } : {}),
              ...(baseCost !== undefined ? { costPrice: baseCost } : {}),
              pricingMode: "unit",
              image: kemerUrl,
            },
            {
              id: bidonId,
              sku: bidonId,
              nameAr: "موديل 2: قصّة عبوة الزيت (Yağ Bidonu)",
              nameTr: "Model 2: Yağ Bidonu Kesim (Özel Kesim)",
              nameEn: "Model 2: Oil Bottle Cut (Yağ Bidonu)",
              ebat: "5x8 cm",
              unitNote: "1000 Adet",
              price: basePrice,
              ...(baseCostTRY !== undefined ? { costPriceTRY: baseCostTRY } : {}),
              ...(baseCost !== undefined ? { costPrice: baseCost } : {}),
              pricingMode: "unit",
              image: bidonUrl,
            },
          ];

          activeList[idx] = {
            ...curItem,
            productType: "parent",
            image: kemerUrl,
            images: [kemerUrl, bidonUrl],
            variants: modelVariants,
          };
          listUpdated = true;

          await safeAdminDb(() =>
            adminDb
              .collection("products")
              .doc(String(curItem.id || spec.sku))
              .set(
                {
                  productType: "parent",
                  image: kemerUrl,
                  images: [kemerUrl, bidonUrl],
                  variants: modelVariants,
                },
                { merge: true }
              )
          );
          fs.writeFileSync(
            sentinelPath,
            JSON.stringify({ syncedAt: new Date().toISOString(), sku: spec.sku, kemerUrl, bidonUrl }, null, 2),
            "utf8"
          );
          console.log(`✅ [StartupCloudinarySync] ${spec.sku} synced with 2 die-cut model variants (Kemer + Yağ Bidonu).`);
        }

        // Sync YAG4 (350gr) & YAG5 (700gr) — 10 shared 6x10 cm die-cut models once Cloudinary URLs are live
        const yag6x10Templates = [
          {
            code: "M1",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m01.jpg",
            nameAr: "موديل 1: قصّة القوس المفتاحي",
            nameTr: "Model 1: Anahtar Kemer Kesim",
            nameEn: "Model 1: Keyhole Arch Cut",
          },
          {
            code: "M2",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m02.jpg",
            nameAr: "موديل 2: قصّة الكتف الدائري",
            nameTr: "Model 2: Omuzlu Kemer Kesim",
            nameEn: "Model 2: Shoulder Arch Cut",
          },
          {
            code: "M3",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m03.jpg",
            nameAr: "موديل 3: قصّة القبة المنحنية",
            nameTr: "Model 3: Oval Kubbe Kesim",
            nameEn: "Model 3: Rounded Dome Cut",
          },
          {
            code: "M4",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m04.jpg",
            nameAr: "موديل 4: قصّة الحلقة الدائرية",
            nameTr: "Model 4: Halka Başlı Kare Kesim",
            nameEn: "Model 4: Top Ring Square Cut",
          },
          {
            code: "M5",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m05.jpg",
            nameAr: "موديل 5: قصّة الخطاف المفتوح",
            nameTr: "Model 5: Açık Kanca (C) Kesim",
            nameEn: "Model 5: Open C-Hook Cut",
          },
          {
            code: "M6",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m06.jpg",
            nameAr: "موديل 6: قصّة عبوة الزيت",
            nameTr: "Model 6: Yağ Bidonu Kesim",
            nameEn: "Model 6: Oil Bottle Cut",
          },
          {
            code: "M7",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m07.jpg",
            nameAr: "موديل 7: قصّة أفقية 10×6",
            nameTr: "Model 7: Yatay 10x6 Köşe Askılı",
            nameEn: "Model 7: Horizontal 10x6 Cut",
          },
          {
            code: "M8",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m08.jpg",
            nameAr: "موديل 8: قصّة القوس الانسيابي",
            nameTr: "Model 8: Düz Kemer Kesim",
            nameEn: "Model 8: Smooth Arch Cut",
          },
          {
            code: "M9",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m09.jpg",
            nameAr: "موديل 9: قصّة المفتاح الكلاسيكي",
            nameTr: "Model 9: Klasik Anahtar Delikli",
            nameEn: "Model 9: Classic Keyhole Cut",
          },
          {
            code: "M10",
            assetKey: "/assets/catalog/print/prod_oil_card_6x10_m10.jpg",
            nameAr: "موديل 10: قصّة الكبسولة البيضاوية",
            nameTr: "Model 10: Kapsül Oval Kesim",
            nameEn: "Model 10: Vertical Capsule Cut",
          },
        ];

        const resolved6x10Models = yag6x10Templates.map((tpl) => ({
          ...tpl,
          url: toOptimizedCloudinaryUrl(catalogMap[tpl.assetKey] || ""),
        }));
        const all6x10Ready = resolved6x10Models.every((m) => m.url.startsWith("https://"));

        if (all6x10Ready) {
          const all6x10Urls = resolved6x10Models.map((m) => m.url);
          const yag45Targets = [
            { sku: "YAG4", fallbackPrice: 1850, sentinelName: ".synced_yag4_models_v1.json" },
            { sku: "YAG5", fallbackPrice: 2550, sentinelName: ".synced_yag5_models_v1.json" },
          ];

          for (const target of yag45Targets) {
            const sentinelPath = path.join(process.cwd(), "server", "data", target.sentinelName);
            const idx = activeList.findIndex(
              (item: any) =>
                String(item?.id || "").trim().toUpperCase() === target.sku ||
                String(item?.sku || "").trim().toUpperCase() === target.sku
            );
            const curItem = idx >= 0 ? activeList[idx] : null;
            if (!curItem) continue;

            const alreadySynced =
              fs.existsSync(sentinelPath) &&
              curItem.productType === "parent" &&
              Array.isArray(curItem.variants) &&
              curItem.variants.length === resolved6x10Models.length &&
              resolved6x10Models.every(
                (tpl, i) =>
                  curItem.variants[i]?.id === `${target.sku}-${tpl.code}` &&
                  curItem.variants[i]?.image === tpl.url
              );

            if (alreadySynced) continue;

            const basePrice = Number(curItem.price) > 0 ? Number(curItem.price) : target.fallbackPrice;
            const baseCostTRY = Number(curItem.costPriceTRY) > 0 ? Number(curItem.costPriceTRY) : undefined;
            const baseCost = Number(curItem.costPrice) > 0 ? Number(curItem.costPrice) : undefined;
            const modelVariants = resolved6x10Models.map((tpl) => {
              const varId = `${target.sku}-${tpl.code}`;
              return {
                id: varId,
                sku: varId,
                nameAr: tpl.nameAr,
                nameTr: tpl.nameTr,
                nameEn: tpl.nameEn,
                ebat: curItem.ebat || "6x10 cm",
                unitNote: curItem.unitNote || "1000 Adet",
                price: basePrice,
                ...(baseCostTRY !== undefined ? { costPriceTRY: baseCostTRY } : {}),
                ...(baseCost !== undefined ? { costPrice: baseCost } : {}),
                pricingMode: "unit",
                image: tpl.url,
              };
            });

            activeList[idx] = {
              ...curItem,
              productType: "parent",
              image: all6x10Urls[0],
              images: all6x10Urls,
              variants: modelVariants,
            };
            listUpdated = true;

            await safeAdminDb(() =>
              adminDb
                .collection("products")
                .doc(String(curItem.id || target.sku))
                .set(
                  {
                    productType: "parent",
                    image: all6x10Urls[0],
                    images: all6x10Urls,
                    variants: modelVariants,
                  },
                  { merge: true }
                )
            );
            fs.writeFileSync(
              sentinelPath,
              JSON.stringify({ syncedAt: new Date().toISOString(), sku: target.sku, urls: all6x10Urls }, null, 2),
              "utf8"
            );
            console.log(`✅ [StartupCloudinarySync] ${target.sku} synced with 10 die-cut model variants.`);
          }
        }

        if (listUpdated) {
          ctx.setServerCatalogCache({
            products: activeList,
            updatedAt: Date.now(),
            source: "oil_card_models_sync",
          });
          saveDiskCatalogSnapshot(activeList);
          sheetsExportCache.delete("products");
        }
      } catch (oilSyncErr: any) {
        console.warn("⚠️ [StartupCloudinarySync] Oil card models sync warning:", oilSyncErr?.message || oilSyncErr);
      }

      if (uploadedCount > 0 || updatedProducts > 0 || upgradedWebpDocs > 0) {
        console.log(
          `✅ [StartupCloudinarySync] Complete: uploaded=${uploadedCount}, syncedProducts=${updatedProducts}, upgradedWebpDocs=${upgradedWebpDocs}, totalMapped=${Object.keys(catalogMap).length}`
        );
      }
    } catch (err: any) {
      console.warn("⚠️ [StartupCloudinarySync] Non-fatal error:", err?.message || err);
    }
  }

  app.post("/api/admin/project-images/sync-state", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const body = req.body || {};
      const current = readProjectImagesSyncState();
      const newDriveEntries: Record<string, string> = {};

      if (body.driveLinks && typeof body.driveLinks === "object") {
        for (const [k, v] of Object.entries(body.driveLinks)) {
          if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
            current.driveLinks[k] = v;
            newDriveEntries[k] = v;
          }
        }
      }

      const newCatalogCdnEntries: Record<string, string> = {};
      if (body.cloudinaryLinks && typeof body.cloudinaryLinks === "object") {
        for (const [k, v] of Object.entries(body.cloudinaryLinks)) {
          if (typeof k === "string" && typeof v === "string" && v.startsWith("https://")) {
            const optUrl = toOptimizedCloudinaryUrl(v);
            current.cloudinaryLinks[k] = optUrl;
            if (isCatalogPublicAssetPath(k)) {
              const publicKey = "/" + k.slice("public/".length);
              newCatalogCdnEntries[publicKey] = optUrl;
            }
          }
        }
      }

      if (body.prompts && typeof body.prompts === "object") {
        for (const [k, v] of Object.entries(body.prompts)) {
          if (typeof k === "string" && typeof v === "string") {
            const trimmed = v.trim().slice(0, 4000);
            if (trimmed) {
              current.prompts[k] = trimmed;
            } else {
              delete current.prompts[k];
            }
          }
        }
      }

      if (typeof body.driveRootFolderUrl === "string" && body.driveRootFolderUrl.startsWith("https://")) {
        current.driveRootFolderUrl = body.driveRootFolderUrl;
      }
      if (typeof body.lastDriveEmail === "string" && body.lastDriveEmail.includes("@")) {
        current.lastDriveEmail = body.lastDriveEmail.trim();
      }
      current.updatedAt = new Date().toISOString();

      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      // Persist Drive sync registry to Firestore so Drive status survives restarts even before re-signing in
      if (Object.keys(newDriveEntries).length > 0 || body.driveRootFolderUrl || body.lastDriveEmail) {
        try {
          firestoreDriveSyncCache = {
            driveLinks: { ...current.driveLinks },
            driveRootFolderUrl: current.driveRootFolderUrl,
            lastDriveEmail: current.lastDriveEmail,
            fetchedAt: Date.now(),
          };
          await safeAdminDb(() =>
            adminDb.collection("settings").doc("project_images_sync_state").set(
              {
                driveLinks: current.driveLinks,
                driveRootFolderUrl: current.driveRootFolderUrl || null,
                lastDriveEmail: current.lastDriveEmail || null,
                updatedAt: current.updatedAt,
              },
              { merge: true }
            )
          );
        } catch (fsErr: any) {
          console.warn("⚠️ [ProjectImages] Firestore Drive sync-state mirror warning:", fsErr?.message || fsErr);
        }
      }

      if (Object.keys(newCatalogCdnEntries).length > 0) {
        try {
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          Object.assign(catalogMap, newCatalogCdnEntries);
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          await syncCloudinaryLinksToCatalogAndFirestore(newCatalogCdnEntries);
        } catch (catalogErr: any) {
          console.warn("⚠️ [ProjectImages] Could not update cloudinaryCatalogUrls.json:", catalogErr?.message);
        }
      }

      return res.json({ success: true, ...current });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Failed to persist sync state:", err?.message || err);
      return res.status(500).json({ error: "تعذر حفظ سجل المزامنة." });
    }
  });

  // Scan user's real Cloudinary account (server-side) to discover already-uploaded images and prevent duplicates
  app.post("/api/admin/project-images/scan-cloudinary", requireRoles(['super_admin', 'content_manager']), async (_req, res) => {
    try {
      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(400).json({ error: "إعدادات Cloudinary غير مفعّلة في الخزنة السحابية بعد." });
      }

      const inventory = scanProjectImagesInventory(false);
      const normalizeStem = (s: string) =>
        s
          .toLowerCase()
          .replace(/\.[^.]+$/, "")
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "");

      const usedByExactStem = new Map<string, string>();
      const usedByNormalizedStem = new Map<string, string>();
      for (const img of inventory.images) {
        if (!img.used) continue;
        const stem = img.filename.replace(/\.[^.]+$/, "").toLowerCase();
        usedByExactStem.set(stem, img.relativePath);
        const norm = normalizeStem(img.filename);
        if (norm && !usedByNormalizedStem.has(norm)) {
          usedByNormalizedStem.set(norm, img.relativePath);
        }
      }

      const discovered: Record<string, string> = {};
      let nextCursor: string | undefined = undefined;
      let totalScanned = 0;

      for (let page = 0; page < 15; page += 1) {
        const result: any = await cloudinaryClient.api.resources({
          type: "upload",
          resource_type: "image",
          max_results: 500,
          ...(nextCursor ? { next_cursor: nextCursor } : {}),
        });
        const resources = Array.isArray(result?.resources) ? result.resources : [];
        totalScanned += resources.length;

        for (const r of resources) {
          const pubId = String(r?.public_id || "");
          const displayName = String(r?.display_name || "");
          const origFilename = String(r?.filename || "");
          const rawSecureUrl = String(r?.secure_url || "");
          if (!rawSecureUrl.startsWith("https://")) continue;

          const secureUrl = toOptimizedCloudinaryUrl(rawSecureUrl);
          const candidateNames = [
            pubId.split("/").pop() || "",
            displayName,
            origFilename,
          ]
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);

          let matchedPath: string | undefined;
          for (const cand of candidateNames) {
            const noExt = cand.replace(/\.[^.]+$/, "");
            matchedPath =
              usedByExactStem.get(noExt) ||
              usedByExactStem.get(noExt.replace(/_[a-z0-9]{6}$/, "")) ||
              usedByNormalizedStem.get(normalizeStem(noExt)) ||
              usedByNormalizedStem.get(normalizeStem(noExt.replace(/_[a-z0-9]{6}$/, "")));
            if (matchedPath) break;
          }

          if (matchedPath) {
            // Prefer exact deterministic match inside alaa_reklam/ over older duplicates
            if (!discovered[matchedPath] || pubId.startsWith("alaa_reklam/")) {
              discovered[matchedPath] = secureUrl;
            }
          }
        }

        nextCursor = result?.next_cursor;
        if (!nextCursor) break;
      }

      const current = readProjectImagesSyncState();
      const newlyFound: Record<string, string> = {};
      const newCatalogCdnEntries: Record<string, string> = {};
      for (const [relPath, url] of Object.entries(discovered)) {
        if (!current.cloudinaryLinks[relPath]) {
          newlyFound[relPath] = url;
        }
        current.cloudinaryLinks[relPath] = url;
        if (isCatalogPublicAssetPath(relPath)) {
          const publicKey = "/" + relPath.slice("public/".length);
          newCatalogCdnEntries[publicKey] = url;
        }
      }

      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      if (Object.keys(newCatalogCdnEntries).length > 0) {
        try {
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          Object.assign(catalogMap, newCatalogCdnEntries);
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          await syncCloudinaryLinksToCatalogAndFirestore(newCatalogCdnEntries);
        } catch {
          // non-fatal
        }
      }

      return res.json({
        success: true,
        totalScanned,
        matchedTotal: Object.keys(discovered).length,
        newlyDiscovered: Object.keys(newlyFound).length,
        ...current,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Cloudinary scan failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر فحص ملفات Cloudinary حالياً." });
    }
  });

  // Fast server-side direct upload of a single verified project image to Cloudinary (eliminates browser base64 roundtrip)
  app.post("/api/admin/project-images/upload-cloudinary-item", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const { relativePath, group } = req.body || {};
      const resolved = resolveAllowedProjectImage(relativePath);
      if (!resolved) {
        return res.status(400).json({ error: "مسار الصورة غير صالح أو غير موجود." });
      }
      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(400).json({ error: "إعدادات Cloudinary غير مفعّلة حالياً على الخادم." });
      }

      const relStr = String(relativePath).trim().replace(/\\/g, "/");
      const ext = path.extname(resolved.resolvedPath);
      const safeStem = path.basename(resolved.resolvedPath, ext).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
      const uploadFolder = resolveProjectImageCloudinaryFolder(relStr);
      const safeGroupTag = String(group || "site_assets").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30);

      const up = await cloudinaryClient.uploader.upload(resolved.resolvedPath, {
        folder: uploadFolder,
        public_id: safeStem,
        overwrite: true,
        invalidate: true,
        resource_type: "image",
        tags: ["alaa_reklam", "used_in_project", safeGroupTag],
      });

      const optimizedUrl = toOptimizedCloudinaryUrl(String(up?.secure_url || ""));
      if (!optimizedUrl.startsWith("https://")) {
        return res.status(502).json({ error: "لم يُرجع Cloudinary رابطاً صالحاً للصورة." });
      }

      const current = readProjectImagesSyncState();
      current.cloudinaryLinks[relStr] = optimizedUrl;
      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      let syncedProducts = 0;
      if (isCatalogPublicAssetPath(relStr)) {
        try {
          const publicKey = "/" + relStr.slice("public/".length);
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          catalogMap[publicKey] = optimizedUrl;
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          const syncRes = await syncCloudinaryLinksToCatalogAndFirestore({ [publicKey]: optimizedUrl });
          syncedProducts = syncRes.updatedProducts;

          // Quota protection: NEVER run a full adminDb.collection("products").get() per uploaded image
          // (uploading 50+ images would scan the entire catalog 50+ times and exhaust the 50k daily read quota).
          // Hydrate the shared 24h RAM cache once only if completely empty, then re-run in-memory sync.
          if (syncedProducts === 0 && serverCatalogCache.products.length === 0) {
            try {
              const hydrated = await getOrHydrateSharedCatalogProducts(false);
              if (hydrated.length > 0) {
                const retryRes = await syncCloudinaryLinksToCatalogAndFirestore({ [publicKey]: optimizedUrl });
                syncedProducts += retryRes.updatedProducts;
              }
            } catch {
              // non-fatal
            }
          }
        } catch {
          // non-fatal
        }
      }

      return res.json({
        success: true,
        relativePath: relStr,
        url: optimizedUrl,
        syncedProducts,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Direct Cloudinary item upload failed:", err?.message || err);
      return res.status(500).json({ error: err?.message || "تعذر رفع الصورة إلى Cloudinary." });
    }
  });

  // Reverse-engineer an exact, photo-accurate generation prompt directly from the actual image pixels via Gemini Vision
  app.post("/api/admin/project-images/extract-prompt", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const { relativePath, contextLabel, lang } = req.body || {};
      const resolved = resolveAllowedProjectImage(relativePath);
      const validated = resolved ? null : validateAllowedProjectRelPath(relativePath);
      const syncState = readProjectImagesSyncState();
      const cloudCdnUrl = validated ? syncState.cloudinaryLinks[validated.relPath] : undefined;

      if (!resolved && !cloudCdnUrl) {
        return res.status(400).json({ error: "مسار الصورة غير صالح أو غير موجود." });
      }
      const apiKey = (await getSecret("GEMINI_API_KEY")) || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({ error: "مفتاح Gemini غير مهيأ على الخادم حالياً." });
      }

      let imgBuffer: Buffer;
      let imgMimeType: string;
      if (resolved) {
        imgBuffer = fs.readFileSync(resolved.resolvedPath);
        imgMimeType = resolved.mimeType;
      } else {
        let parsedCloudUrl: URL;
        try {
          parsedCloudUrl = new URL(String(cloudCdnUrl));
        } catch {
          return res.status(400).json({ error: "رابط Cloudinary غير صالح." });
        }
        if (parsedCloudUrl.protocol !== "https:" || parsedCloudUrl.hostname !== "res.cloudinary.com") {
          return res.status(400).json({ error: "مصدر الصورة السحابية غير مسموح به." });
        }
        const cdnResp = await fetch(parsedCloudUrl.toString(), {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        if (!cdnResp.ok) {
          return res.status(502).json({ error: "تعذر تحميل الصورة من Cloudinary للتحليل البصري." });
        }
        const arrBuf = await cdnResp.arrayBuffer();
        imgBuffer = Buffer.from(arrBuf);
        imgMimeType = validated?.mimeType || "image/jpeg";
      }

      if (!imgBuffer.length || imgBuffer.length > 10 * 1024 * 1024) {
        return res.status(400).json({ error: "حجم الصورة غير صالح للتحليل البصري." });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });

      const isTr = lang === "tr";
      const safeContext = typeof contextLabel === "string" ? contextLabel.trim().slice(0, 300) : "";

      const instructionText = isTr
        ? `Bu görseli dikkatle incele ve bu görselin birebir aynısını veya geliştirilmiş versiyonunu yapay zeka ile yeniden üretmek için kullanılabilecek çok net, profesyonel bir Görsel Üretim Promptu (Image Generation Prompt) yaz.
Ürünün türünü, malzemesini, rengini, üzerindeki logo veya metin yerleşimini, kamera açısını, arka planı, ışıklandırmayı ve stüdyo/gerçek ortam detaylarını net şekilde belirt.
${safeContext ? `Ek ürün/konum bilgisi: ${safeContext}` : ""}
Sadece hazır kopyalanabilir prompt metnini döndür (başlık veya gereksiz giriş yazma).`
        : `افحص هذه الصورة الحقيقية بدقة عالية واكتب برومبت (Prompt) احترافي ودقيق جداً مخصص لهذه الصورة بالذات بحيث يمكن نسخه مباشرة في أدوات توليد الصور بالذكاء الاصطناعي لإعادة إنتاج نفس الصورة أو تعديلها بدقة.
اذكر بدقة ما يظهر في الصورة فعلياً:
- نوع المنتج أو المشهد ومقاسه/شكله التقريبي
- الخامة والملمس والتشطيب (ورق مطفي/لامع، كرتون، فويل ذهبي، أكريليك، قماش، حديد، إلخ)
- الألوان الدقيقة والشعار أو النصوص الظاهرة وموضعها (مثل ALAA REKLAM MATBAA إن وجد)
- زاوية التصوير، الخلفية، الإضاءة الاستوديو أو الواقعية، والعناصر المحيطة.
${safeContext ? `معلومات إضافية عن مكان الصورة في المتجر: ${safeContext}` : ""}
اكتب البرومبت بالعربية بشكل منظم وواضح (3 إلى 5 سطور مركّزة)، وأضف في السطر الأخير نسخة إنجليزية مختصرة جاهزة للنسخ تحت عنوان [English Prompt:]. لا تكتب مقدمات أو شرح زائد.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: imgMimeType,
                data: imgBuffer.toString("base64"),
              },
            },
            { text: instructionText },
          ],
        },
      });

      const extractedPrompt = String(response.text || "").trim().slice(0, 4000);
      if (!extractedPrompt) {
        return res.status(502).json({ error: "لم يتمكن المحرك من استخراج برومبت واضح لهذه الصورة." });
      }

      const relStr = String(relativePath).trim().replace(/\\/g, "/");
      const current = readProjectImagesSyncState();
      current.prompts[relStr] = extractedPrompt;
      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      return res.json({
        success: true,
        relativePath: relStr,
        prompt: extractedPrompt,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Extract prompt failed:", err?.message || err);
      return res.status(500).json({ error: err?.message || "تعذر تحليل الصورة واستخراج البرومبت حالياً." });
    }
  });

  // Replace an existing project image safely (re-encoded & compressed via sharp, confined strictly to allowed dirs & cloud-first)
  app.post("/api/admin/project-images/replace", requireRoles(['super_admin', 'content_manager']), async (req, res) => {
    try {
      const { relativePath, imageBase64, syncToCloudinary } = req.body || {};
      const resolved = resolveAllowedProjectImage(relativePath);
      const validated = resolved ? null : validateAllowedProjectRelPath(relativePath);
      const syncState = readProjectImagesSyncState();
      const isKnownCloudAsset = Boolean(validated && syncState.cloudinaryLinks[validated.relPath]);

      if (!resolved && !isKnownCloudAsset) {
        return res.status(400).json({ error: "مسار الصورة غير صالح أو غير مسموح بتعديله." });
      }
      if (typeof imageBase64 !== "string") {
        return res.status(400).json({ error: "بيانات الصورة الجديدة مطلوبة." });
      }
      const match = imageBase64.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match) {
        return res.status(400).json({ error: "صيغة الصورة غير مدعومة (يدعم JPG, PNG, WebP فقط)." });
      }
      const rawBuf = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
      if (rawBuf.length === 0 || rawBuf.length > 15 * 1024 * 1024) {
        return res.status(400).json({ error: "حجم الصورة يتجاوز الحد الأقصى المسموح (15 MB)." });
      }

      const targetFilePath = resolved ? resolved.resolvedPath : validated!.resolvedPath;
      const relStr = resolved
        ? String(relativePath).trim().replace(/\\/g, "/")
        : validated!.relPath;
      const ext = path.extname(targetFilePath).toLowerCase();

      const sharpModule = await import("sharp");
      const sharpFn = sharpModule.default || (sharpModule as any);
      let pipeline = sharpFn(rawBuf)
        .rotate()
        .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true });

      if (ext === ".png") {
        pipeline = pipeline.png({ compressionLevel: 8, quality: 85 });
      } else if (ext === ".webp") {
        pipeline = pipeline.webp({ quality: 82 });
      } else {
        pipeline = pipeline.jpeg({ quality: 82, progressive: true, mozjpeg: true });
      }

      const outBuf: Buffer = await pipeline.toBuffer();

      // Only write to local disk if this asset lives on local disk (brand files, etc.); cloud-only assets stay cloud-first!
      if (resolved) {
        fs.writeFileSync(resolved.resolvedPath, outBuf);
      }

      let cloudinaryUrl: string | null = null;
      let syncedProducts = 0;

      // Clear stale Drive link so the newly replaced image queues under "بانتظار Drive" for backup
      try {
        const st = readProjectImagesSyncState();
        if (st.driveLinks[relStr]) {
          delete st.driveLinks[relStr];
          st.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(st, null, 2), "utf8");
        }
      } catch {
        // non-fatal
      }
      if (firestoreDriveSyncCache?.driveLinks?.[relStr]) {
        delete firestoreDriveSyncCache.driveLinks[relStr];
      }
      try {
        const syncDocRef = adminDb.collection("settings").doc("project_images_sync_state");
        await safeAdminDb(() =>
          syncDocRef.set(
            {
              driveLinks: { [relStr]: AdminFieldValue.delete() },
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          )
        );
      } catch {
        // non-fatal
      }

      if (syncToCloudinary !== false || isKnownCloudAsset) {
        try {
          const cloudinaryClient = await getCloudinaryClient();
          if (cloudinaryClient) {
            const safeStem = path.basename(targetFilePath, ext);
            const targetFolder = resolveProjectImageCloudinaryFolder(relStr);
            const uploadMime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
            const dataUri = `data:${uploadMime};base64,${outBuf.toString("base64")}`;
            const up = await cloudinaryClient.uploader.upload(dataUri, {
              folder: targetFolder,
              public_id: safeStem,
              overwrite: true,
              invalidate: true,
              resource_type: "image",
            });
            if (up?.secure_url) {
              cloudinaryUrl = toOptimizedCloudinaryUrl(up.secure_url);
              const current = readProjectImagesSyncState();
              current.cloudinaryLinks[relStr] = cloudinaryUrl;
              current.updatedAt = new Date().toISOString();
              fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

              if (isCatalogPublicAssetPath(relStr)) {
                try {
                  const publicKey = "/" + relStr.slice("public/".length);
                  const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
                    ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
                    : {};
                  catalogMap[publicKey] = cloudinaryUrl;
                  fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
                  const syncRes = await syncCloudinaryLinksToCatalogAndFirestore({ [publicKey]: cloudinaryUrl });
                  syncedProducts = syncRes.updatedProducts;
                } catch {
                  // non-fatal
                }
              }
            }
          }
        } catch (cloudErr: any) {
          console.warn("⚠️ [ProjectImages] Replace Cloudinary sync skipped:", cloudErr?.message);
        }
      }

      return res.json({
        success: true,
        sizeBytes: outBuf.length,
        cloudinaryUrl,
        syncedProducts,
        pendingDrive: true,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Replace image failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر حفظ الصورة البديلة. تأكد من سلامة ملف الصورة." });
    }
  });

  // Save a staff-uploaded product image directly into local Studio Catalog (public/assets/catalog/<subfolder>/<studioStem>.jpg)
  // standardized to 1200x1200 HD JPEG, intentionally queued for manual Cloudinary & Google Drive sync via Brand Studio Archiver.
  app.post(
    "/api/admin/project-images/save-catalog-upload",
    requireRoles(['super_admin', 'content_manager', 'sales']),
    async (req, res) => {
      try {
        const { image, catalogSubfolder, studioFilenameStem, productId, slideIndex } = req.body || {};

        const uploadValidation = validateBase64DataUriUpload(image, 12 * 1024 * 1024);
        if (!uploadValidation.valid) {
          return res.status(400).json({ error: uploadValidation.error || "بيانات الصورة غير صالحة." });
        }
        if (uploadValidation.mime === 'application/pdf') {
          return res.status(400).json({ error: "صور الكتالوج يجب أن تكون بصيغة JPG أو PNG أو WebP فقط." });
        }

        const ALLOWED_CATALOG_SUBFOLDERS = new Set([
          'cards',
          'digital',
          'display',
          'gifts',
          'labels',
          'packaging',
          'photo',
          'print',
          'promo',
          'resin',
          'signage',
          'textile',
          'wedding',
          'wood',
        ]);
        const safeSubfolder = typeof catalogSubfolder === 'string' ? catalogSubfolder.trim().toLowerCase() : '';
        if (!ALLOWED_CATALOG_SUBFOLDERS.has(safeSubfolder)) {
          return res.status(400).json({ error: "مجلد الكتالوج غير صالح." });
        }

        const safeStem = typeof studioFilenameStem === 'string'
          ? studioFilenameStem
              .trim()
              .toLowerCase()
              .replace(/\.[^.]+$/, '')
              .replace(/[^a-z0-9_-]/g, '_')
              .replace(/_+/g, '_')
              .replace(/^_+|_+$/g, '')
              .slice(0, 90)
          : '';
        if (!safeStem || !/^[a-z0-9][a-z0-9_-]{1,89}$/.test(safeStem)) {
          return res.status(400).json({ error: "اسم ملف الاستوديو غير صالح." });
        }

        const commaIdx = String(image).indexOf(',');
        const rawBuf = Buffer.from(String(image).slice(commaIdx + 1).replace(/\s+/g, ''), 'base64');
        if (!rawBuf.length || rawBuf.length > 12 * 1024 * 1024) {
          return res.status(400).json({ error: "حجم الصورة غير صالح (الحد الأقصى 12 ميغابايت)." });
        }

        const catalogBaseDir = path.resolve(process.cwd(), 'public', 'assets', 'catalog');
        const targetDir = path.resolve(catalogBaseDir, safeSubfolder);
        const studioFilename = `${safeStem}.jpg`;
        const resolvedTarget = path.resolve(targetDir, studioFilename);
        if (!resolvedTarget.startsWith(catalogBaseDir + path.sep)) {
          return res.status(400).json({ error: "مسار الحفظ غير مسموح." });
        }

        const sharpModule = await import("sharp");
        const sharpFn = sharpModule.default || (sharpModule as any);
        const outBuf: Buffer = await sharpFn(rawBuf)
          .rotate()
          .resize({ width: 1200, height: 1200, fit: "cover", position: "centre" })
          .jpeg({ quality: 88, progressive: true, mozjpeg: true })
          .toBuffer();

        const cleanPublicPath = `/assets/catalog/${safeSubfolder}/${studioFilename}`;
        const relativePath = `public${cleanPublicPath}`;

        // ☁️ Upload IMMEDIATELY to Cloudinary CDN (cloud-first — avoid leaving duplicate local copies on disk).
        // Only fall back to writing locally if Cloudinary is unavailable so the repository stays clean.
        let uploadedCloudinaryUrl: string | null = null;
        try {
          const cloudinaryClient = await getCloudinaryClient();
          if (cloudinaryClient) {
            const targetFolder = resolveProjectImageCloudinaryFolder(relativePath);
            const dataUri = `data:image/jpeg;base64,${outBuf.toString("base64")}`;
            const up = await cloudinaryClient.uploader.upload(dataUri, {
              folder: targetFolder,
              public_id: safeStem,
              overwrite: true,
              invalidate: true,
              resource_type: "image",
              tags: ["alaa_reklam", "used_in_project", "catalog"],
            });
            if (up?.secure_url) {
              uploadedCloudinaryUrl = toOptimizedCloudinaryUrl(String(up.secure_url));
            }
          }
        } catch (cloudErr: any) {
          console.warn("⚠️ [ProjectImages] Direct Cloudinary upload on save-catalog-upload warning:", cloudErr?.message || cloudErr);
        }

        if (!uploadedCloudinaryUrl) {
          fs.mkdirSync(targetDir, { recursive: true });
          fs.writeFileSync(resolvedTarget, outBuf);
          cachedProjectImageCorpus = null;
        } else if (fs.existsSync(resolvedTarget)) {
          try { fs.unlinkSync(resolvedTarget); } catch {}
        }

        // Update local sync state: record Cloudinary URL immediately, clear Drive link so it waits for Drive backup
        try {
          const currentState = readProjectImagesSyncState();
          if (uploadedCloudinaryUrl) {
            currentState.cloudinaryLinks[relativePath] = uploadedCloudinaryUrl;
          } else if (currentState.cloudinaryLinks[relativePath]) {
            delete currentState.cloudinaryLinks[relativePath];
          }
          if (currentState.driveLinks[relativePath]) {
            delete currentState.driveLinks[relativePath];
          }
          currentState.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(currentState, null, 2), "utf8");
        } catch {
          // non-fatal
        }

        // Update cloudinaryCatalogUrls.json with the fresh Cloudinary URL (or remove stale entry if Cloudinary wasn't reachable)
        try {
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8")) || {}
            : {};
          if (uploadedCloudinaryUrl) {
            catalogMap[cleanPublicPath] = uploadedCloudinaryUrl;
          } else if (catalogMap[cleanPublicPath]) {
            delete catalogMap[cleanPublicPath];
          }
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
        } catch {
          // non-fatal
        }

        // Clear stale Drive link from in-memory cloud cache and Firestore sync doc so it appears in "بانتظار Drive"
        if (firestoreDriveSyncCache?.driveLinks?.[relativePath]) {
          delete firestoreDriveSyncCache.driveLinks[relativePath];
        }
        try {
          const syncDocRef = adminDb.collection("settings").doc("project_images_sync_state");
          await safeAdminDb(() =>
            syncDocRef.set(
              {
                driveLinks: { [relativePath]: AdminFieldValue.delete() },
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            )
          );
        } catch {
          // non-fatal
        }

        const effectiveImageUrl = uploadedCloudinaryUrl || `${cleanPublicPath}?v=${Date.now()}`;

        // Immediately persist updated image URL in serverCatalogCache + disk snapshot so F5 refresh ALWAYS shows it!
        if (typeof productId === 'string' && productId.trim()) {
          const baseList =
            Array.isArray(serverCatalogCache.products) && serverCatalogCache.products.length > 0
              ? serverCatalogCache.products
              : loadDiskCatalogSnapshot()?.products || [];
          const pidUpper = productId.trim().toUpperCase();
          const matchProd = baseList.find(
            (p: any) =>
              p &&
              (String(p.id || '').trim().toUpperCase() === pidUpper ||
                String(p.sku || '').split('/')[0]?.trim().toUpperCase() === pidUpper)
          );
          if (matchProd) {
            const sIdx = Number.isFinite(Number(slideIndex)) ? Number(slideIndex) : 0;
            const stemName = studioFilename.toLowerCase();
            const isSameImage = (u: string) => {
              if (!u) return false;
              const clean = u.split('?')[0].trim();
              return clean === cleanPublicPath || path.basename(clean).toLowerCase() === stemName;
            };
            const prevImgs = Array.isArray(matchProd.images) ? [...matchProd.images] : matchProd.image ? [matchProd.image] : [];
            if (sIdx === 0) {
              matchProd.image = effectiveImageUrl;
              const rest = prevImgs.filter((u: string) => u && !isSameImage(u));
              matchProd.images = [effectiveImageUrl, ...rest];
            } else {
              const filtered = prevImgs.filter((u: string) => u && !isSameImage(u));
              filtered.splice(Math.min(sIdx, filtered.length), 0, effectiveImageUrl);
              matchProd.images = filtered;
              if (!matchProd.image) matchProd.image = effectiveImageUrl;
            }
            ctx.setServerCatalogCache({
              products: baseList,
              updatedAt: Date.now(),
              source: 'admin_image_upload',
            });
            saveDiskCatalogSnapshot(baseList);
          }
        }

        return res.json({
          success: true,
          publicUrl: effectiveImageUrl,
          cloudinaryUrl: uploadedCloudinaryUrl,
          uploadedToCloudinary: Boolean(uploadedCloudinaryUrl),
          pendingDrive: true,
          cleanPublicPath,
          relativePath,
          studioFilename,
          catalogSubfolder: safeSubfolder,
          sizeBytes: outBuf.length,
        });
      } catch (err: any) {
        console.error("❌ [ProjectImages] Save catalog upload failed:", err?.message || err);
        return res.status(500).json({ error: err?.message || "تعذر حفظ الصورة في مجلد الاستوديو والكتالوج." });
      }
    }
  );

  // Delete a single explicitly confirmed project image (local disk OR cloud registry entry)
  app.post("/api/admin/project-images/delete-file", requireRoles(['super_admin']), (req, res) => {
    try {
      const { relativePath, confirmDelete } = req.body || {};
      if (confirmDelete !== true) {
        return res.status(400).json({ error: "يجب تأكيد الحذف صراحةً قبل إزالة الملف." });
      }
      const resolved = resolveAllowedProjectImage(relativePath);
      const validated = resolved ? null : validateAllowedProjectRelPath(relativePath);
      const current = readProjectImagesSyncState();
      const relStr = validated ? validated.relPath : String(relativePath || "").trim().replace(/\\/g, "/");
      const existsInCloudRegistry = Boolean(current.cloudinaryLinks[relStr] || current.driveLinks[relStr]);

      if (!resolved && (!validated || !existsInCloudRegistry)) {
        return res.status(404).json({ error: "الملف غير موجود أو غير مسموح بحذفه." });
      }

      let freedBytes = 0;
      if (resolved) {
        const stat = fs.statSync(resolved.resolvedPath);
        freedBytes = stat.size;
        fs.unlinkSync(resolved.resolvedPath);
        cachedProjectImageCorpus = null;
      }

      // Remove deleted path from sync state cleanly
      try {
        delete current.driveLinks[relStr];
        delete current.cloudinaryLinks[relStr];
        delete current.prompts[relStr];
        current.updatedAt = new Date().toISOString();
        fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");
      } catch {
        // non-fatal
      }

      return res.json({
        success: true,
        deletedPath: relStr,
        freedBytes,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Single file delete failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر حذف الصورة حالياً." });
    }
  });

  app.post("/api/admin/project-images/delete-unused", requireRoles(['super_admin']), (req, res) => {
    try {
      const { paths, confirmBackupDone } = req.body || {};
      if (confirmBackupDone !== true) {
        return res.status(400).json({ error: "يجب تأكيد حفظ نسخة احتياطية قبل حذف الصور غير المستخدمة." });
      }
      if (!Array.isArray(paths) || paths.length === 0 || paths.length > 500) {
        return res.status(400).json({ error: "قائمة المسارات غير صالحة." });
      }

      const freshCorpus = buildCodeReferenceCorpus(true);
      let deletedCount = 0;
      let skippedUsedCount = 0;
      let freedBytes = 0;

      for (const rawPath of paths) {
        const resolved = resolveAllowedProjectImage(rawPath);
        if (!resolved || resolved.baseKey !== 'src/assets/images') {
          skippedUsedCount += 1;
          continue;
        }
        const filename = path.basename(resolved.resolvedPath);
        if (freshCorpus.includes(filename)) {
          skippedUsedCount += 1;
          continue;
        }
        try {
          const stat = fs.statSync(resolved.resolvedPath);
          fs.unlinkSync(resolved.resolvedPath);
          deletedCount += 1;
          freedBytes += stat.size;
        } catch {
          skippedUsedCount += 1;
        }
      }

      cachedProjectImageCorpus = null;
      return res.json({
        success: true,
        deletedCount,
        skippedUsedCount,
        freedBytes,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Delete unused failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر حذف الصور غير المستخدمة." });
    }
  });

  // Remove ONLY unused archive images from Cloudinary (keeps all live/used website images on Cloudinary and all Drive backups intact)
  app.post("/api/admin/project-images/cleanup-unused-cloudinary", requireRoles(['super_admin']), async (req, res) => {
    try {
      const { confirmCleanup } = req.body || {};
      if (confirmCleanup !== true) {
        return res.status(400).json({ error: "يرجى تأكيد حذف الصور غير المستخدمة من Cloudinary." });
      }
      const cloudinaryClient = await getCloudinaryClient();
      if (!cloudinaryClient) {
        return res.status(400).json({ error: "إعدادات Cloudinary غير مفعّلة حالياً على الخادم." });
      }

      const inventory = scanProjectImagesInventory(true);
      const current = readProjectImagesSyncState();
      const unusedOnCloud: Array<{ relativePath: string; publicId: string }> = [];

      for (const img of inventory.images) {
        if (img.used) continue;
        const url = current.cloudinaryLinks[img.relativePath];
        if (!url) continue;
        // Extract Cloudinary public_id safely from URL (handles /upload/f_auto,q_auto/v123/folder/name.jpg)
        const m = url.match(/\/image\/upload\/(?:(?:[a-z]+_[^/]+,?)+\/)?(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i);
        if (m && m[1]) {
          unusedOnCloud.push({ relativePath: img.relativePath, publicId: m[1] });
        }
      }

      let removedFromCloud = 0;
      const chunkSize = 80;
      for (let i = 0; i < unusedOnCloud.length; i += chunkSize) {
        const batch = unusedOnCloud.slice(i, i + chunkSize);
        const ids = batch.map((b) => b.publicId);
        try {
          await cloudinaryClient.api.delete_resources(ids, {
            resource_type: "image",
            type: "upload",
            invalidate: true,
          });
          removedFromCloud += batch.length;
        } catch (batchErr: any) {
          console.warn("⚠️ [ProjectImages] Cloudinary batch delete warning:", batchErr?.message || batchErr);
        }
        for (const item of batch) {
          delete current.cloudinaryLinks[item.relativePath];
        }
      }

      // Also drop any stale unused keys from persisted cloudinaryLinks & cloudinaryCatalogUrls.json
      const usedPathSet = new Set(inventory.images.filter((i) => i.used).map((i) => i.relativePath));
      for (const key of Object.keys(current.cloudinaryLinks)) {
        if (!usedPathSet.has(key)) {
          delete current.cloudinaryLinks[key];
        }
      }

      try {
        if (fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)) {
          const catalogMap = JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8")) || {};
          let pruned = false;
          for (const pubKey of Object.keys(catalogMap)) {
            const relKey = pubKey.startsWith("/assets/") ? `public${pubKey}` : pubKey.replace(/^\/+/, "");
            if (!usedPathSet.has(relKey)) {
              delete catalogMap[pubKey];
              pruned = true;
            }
          }
          if (pruned) {
            fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");
          }
        }
      } catch {
        // non-fatal
      }

      current.updatedAt = new Date().toISOString();
      fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(current, null, 2), "utf8");

      return res.json({
        success: true,
        removedFromCloud,
        remainingLiveOnCloud: Object.keys(current.cloudinaryLinks).length,
        cloudinaryLinks: current.cloudinaryLinks,
      });
    } catch (err: any) {
      console.error("❌ [ProjectImages] Cleanup unused Cloudinary failed:", err?.message || err);
      return res.status(500).json({ error: "تعذر إزالة الصور غير المستخدمة من Cloudinary." });
    }
  });

  // 🚀 HIGH-SPEED CLOUDINARY DIRECT STREAMING/BASE64 UPLOAD ENDPOINT
  app.post("/api/cloudinary/upload", requireAuthUser, async (req, res) => {
    try {
      const user = (req as any).user;
      const dbResolvedRole = await resolveUserRoleWithDbFallback(user);
      const isAdminOrStaff =
        isStaffUploadPrivileged(user) ||
        Boolean(dbResolvedRole && dbResolvedRole !== 'viewer' && dbResolvedRole !== 'customer');
      const effectiveHourlyLimit = isAdminOrStaff ? 500 : MAX_UPLOADS_PER_HOUR;
      const userKey = String(user?.uid || req.ip || 'anonymous');
      const now = Date.now();
      let uploadState = userHourlyUploadMap.get(userKey);
      if (!uploadState || (now - uploadState.windowStart) > UPLOAD_WINDOW_MS) {
        if (!uploadState && userHourlyUploadMap.size >= 10000) {
          const oldestKey = userHourlyUploadMap.keys().next().value;
          if (oldestKey) userHourlyUploadMap.delete(oldestKey);
        }
        uploadState = { count: 0, windowStart: now };
      }
      if (uploadState.count >= effectiveHourlyLimit) {
        return res.status(429).json({
          error: `تم تجاوز الحد المسموح به لرفع الملفات (${effectiveHourlyLimit} ملف في الساعة). يرجى الانتظار والمحاولة لاحقاً.`
        });
      }
      uploadState.count += 1;
      userHourlyUploadMap.set(userKey, uploadState);

      const client = await getCloudinaryClient();
      if (!client) {
        return res.status(503).json({
          error: "خدمة رفع الملفات غير مهيأة حالياً على الخادم.",
          code: "CLOUDINARY_NOT_CONFIGURED"
        });
      }

      const {
        image,
        folder = "products",
        filename,
        tags = [],
        overwrite = false,
        catalogSubfolder,
        studioFilenameStem,
      } = req.body;
      if (!image || typeof image !== 'string') {
        return res.status(400).json({ error: "بيانات الملف مطلوبة بصيغة صالحة." });
      }

      // Check folders and roles (strictly allowlisted; customers and viewers cannot write to staff folders)
      const allowedCustomerFolders = ['design_requests', 'order_files', 'reviews', 'avatars'];
      const allowedStaffFolders = [
        'catalog',
        'products',
        'portfolio',
        'banners',
        'categories',
        'site_assets',
        'design_proofs',
        'design_requests',
        'order_files',
        'reviews',
        'avatars',
        'receipts'
      ];
      const allowedCatalogSubfolders = [
        'cards',
        'digital',
        'display',
        'gifts',
        'labels',
        'packaging',
        'photo',
        'print',
        'promo',
        'resin',
        'signage',
        'textile',
        'wedding',
        'wood',
      ];

      const cleanFolder = String(folder || '').trim();
      if (!isAdminOrStaff) {
        if (!allowedCustomerFolders.includes(cleanFolder)) {
          return res.status(403).json({ error: "غير مصرح: لا يملك الزوار أو العملاء صلاحية الرفع لهذا المجلد الإداري." });
        }
        // Reject remote URLs for non-staff to prevent remote asset ingestion
        if (!image.startsWith('data:')) {
          return res.status(400).json({ error: "يُسمح فقط برفع الملفات المباشرة (Base64 data URI) ولا يُسمح بالروابط الخارجية." });
        }
      } else {
        if (!allowedStaffFolders.includes(cleanFolder)) {
          return res.status(400).json({ error: "اسم المجلد غير مسموح به." });
        }
      }

      // Validate tags: max 5 tags, each string <= 30 alphanumeric/dash/underscore chars
      let sanitizedTags: string[] = [];
      if (tags !== undefined && tags !== null) {
        if (!Array.isArray(tags) || tags.length > 5) {
          return res.status(400).json({ error: "الحد الأقصى للوسوم (tags) هو 5 وسوم." });
        }
        for (const tag of tags) {
          if (typeof tag !== 'string' || !/^[a-zA-Z0-9_-]{1,30}$/.test(tag)) {
            return res.status(400).json({ error: "صيغة الوسوم غير صالحة (بحد أقصى 30 حرفاً، أحرف وأرقام فقط)." });
          }
          sanitizedTags.push(tag);
        }
      }

      // Validate base64 file size (max 8MB unified), strict MIME allowlist, and matching Magic Bytes
      let isRawPrintFileUpload = /\.(pdf|ai|cdr|svg)$/i.test(String(filename || studioFilenameStem || ''));
      if (image.startsWith('data:')) {
        const uploadValidation = validateBase64DataUriUpload(
          image,
          MAX_ATTACHMENT_BYTES,
          String(filename || studioFilenameStem || '')
        );
        if (!uploadValidation.valid) {
          return res.status(400).json({ error: uploadValidation.error || "محتوى الملف غير صالح." });
        }
        isRawPrintFileUpload = Boolean(uploadValidation.isRawPrintFile);
      } else if (!sanitizeHttpsAttachmentUrl(image)) {
        return res.status(400).json({ error: "صيغة الملف أو الرابط غير صالحة." });
      } else if (/\.(pdf|ai|cdr|svg)(\?|$)/i.test(image)) {
        isRawPrintFileUpload = true;
      }

      const cleanSubfolder = String(catalogSubfolder || '').trim().toLowerCase();
      const validCatalogSubfolder =
        isAdminOrStaff && allowedCatalogSubfolders.includes(cleanSubfolder) ? cleanSubfolder : null;

      const rawStemCandidate = String(studioFilenameStem || filename || '')
        .replace(/\.[^/.]+$/, "")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 80);

      const uploadFolder = validCatalogSubfolder
        ? `alaa_reklam/catalog/${validCatalogSubfolder}`
        : `alaa_reklam/${cleanFolder}`;
      const allowDeterministicOverwrite = Boolean(
        isAdminOrStaff && (Boolean(validCatalogSubfolder) || overwrite === true) && rawStemCandidate
      );
      const uploadOptions: any = {
        folder: uploadFolder,
        resource_type: isRawPrintFileUpload ? "raw" : "auto",
        use_filename: true,
        unique_filename: !allowDeterministicOverwrite,
        overwrite: allowDeterministicOverwrite,
        ...(allowDeterministicOverwrite ? { invalidate: true } : {}),
      };

      if (rawStemCandidate) {
        uploadOptions.public_id = rawStemCandidate;
      }
      if (sanitizedTags.length > 0) {
        uploadOptions.tags = sanitizedTags;
      }

      console.log(`☁️ [Cloudinary] Uploading file '${rawStemCandidate}' (${isRawPrintFileUpload ? 'raw print' : 'image'}) to folder '${uploadFolder}'...`);
      const result = await client.uploader.upload(image, uploadOptions);

      // Build ultra-optimized URL with strict WebP format (80% quality) for images only;
      // NEVER rewrite raw print-file URLs (PDF, AI, CDR, SVG) with f_webp.
      let optimizedUrl = result.secure_url;
      if (!isRawPrintFileUpload && result.resource_type === "image" && optimizedUrl && optimizedUrl.includes("/upload/")) {
        const isProductCatalogAsset = Boolean(validCatalogSubfolder) || cleanFolder === "products" || cleanFolder === "catalog";
        const transformSegment = isProductCatalogAsset
          ? "/upload/f_webp,q_80,w_1200,h_1200,c_pad,b_auto/"
          : "/upload/f_webp,q_80/";
        optimizedUrl = optimizedUrl.replace("/upload/", transformSegment);
      }

      let syncedCatalogPublicPath: string | null = null;
      let syncedStudioFilename: string | null = null;

      // Sync standardized studio design metadata directly into Cloudinary map & sync state (cloud-only, no local disk duplicate)
      if (validCatalogSubfolder && rawStemCandidate && image.startsWith("data:")) {
        try {
          syncedStudioFilename = `${rawStemCandidate}.jpg`;
          syncedCatalogPublicPath = `/assets/catalog/${validCatalogSubfolder}/${syncedStudioFilename}`;
          const syncedCatalogRelativePath = `public${syncedCatalogPublicPath}`;

          // Update utils/cloudinaryCatalogUrls.json
          const catalogMap = fs.existsSync(CLOUDINARY_CATALOG_MAP_PATH)
            ? JSON.parse(fs.readFileSync(CLOUDINARY_CATALOG_MAP_PATH, "utf8"))
            : {};
          catalogMap[syncedCatalogPublicPath] = optimizedUrl;
          fs.writeFileSync(CLOUDINARY_CATALOG_MAP_PATH, JSON.stringify(catalogMap, null, 2), "utf8");

          // Update utils/projectImagesSyncState.json
          const currentSyncState = readProjectImagesSyncState();
          currentSyncState.cloudinaryLinks[syncedCatalogRelativePath] = optimizedUrl;
          currentSyncState.updatedAt = new Date().toISOString();
          fs.writeFileSync(PROJECT_IMAGES_SYNC_STATE_PATH, JSON.stringify(currentSyncState, null, 2), "utf8");

          cachedProjectImageCorpus = null;
          console.log(`🎨 [BrandStudioSync] Synced studio asset '${syncedCatalogPublicPath}' -> ${optimizedUrl}`);
        } catch (syncErr: any) {
          console.warn("⚠️ [BrandStudioSync] Non-fatal catalog sync warning:", syncErr?.message || syncErr);
        }
      }

      console.log(`✅ [Cloudinary] Upload successful! Result URL: ${optimizedUrl}`);

      return res.json({
        success: true,
        url: optimizedUrl,
        rawUrl: result.secure_url,
        publicId: result.public_id,
        studioFilename: syncedStudioFilename || (rawStemCandidate ? `${rawStemCandidate}.jpg` : undefined),
        catalogPublicPath: syncedCatalogPublicPath || undefined,
        format: result.format,
        width: result.width,
        height: result.height,
        bytes: result.bytes
      });
    } catch (err: any) {
      console.error("❌ [Cloudinary] Upload error:", err);
      return res.status(500).json({
        error: "فشل رفع الملف. يرجى التحقق من صيغة وحجم الملف والمحاولة مرة أخرى."
      });
    }
  });


  ctx.PROJECT_IMAGES_SYNC_STATE_PATH = PROJECT_IMAGES_SYNC_STATE_PATH;
  ctx.readProjectImagesSyncState = readProjectImagesSyncState;
  ctx.runStartupCatalogCloudinaryReconciliation = runStartupCatalogCloudinaryReconciliation;
}
