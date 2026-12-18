import { authFetch } from './authFetch';
import cloudinaryCatalogUrls from './cloudinaryCatalogUrls.json';
import { compressImageToWebP, compressBase64ToWebP } from './imageCompressor';

const CLOUDINARY_CATALOG_FALLBACK_MAP: Record<string, string> = cloudinaryCatalogUrls as Record<string, string>;

export interface ImageOptimizationOptions {
  width?: number;
  height?: number;
  quality?: string | number;
  crop?: 'fill' | 'scale' | 'fit' | 'limit' | 'pad' | 'thumb';
  format?: 'auto' | 'webp' | 'avif' | 'png' | 'jpg';
  dpr?: number;
}

/**
 * ⚡ Generates an ultra-fast, optimized, responsive image URL with strict
 * WebP format and automatic quality compression (f_webp,q_auto).
 */
export function getOptimizedImageUrl(
  rawUrl?: string | null,
  options: ImageOptimizationOptions = {}
): string {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return 'https://placehold.co/600x400/f8fafc/18181b?text=Alaa+Reklam';
  }

  let url = rawUrl.trim();

  if (
    url.startsWith('/assets/catalog/') ||
    url.startsWith('/assets/portfolio/') ||
    url.startsWith('/assets/products/')
  ) {
    const cleanKey = url.split('?')[0].trim();
    const mapped = CLOUDINARY_CATALOG_FALLBACK_MAP[cleanKey];
    if (mapped && mapped.startsWith('https://')) {
      url = mapped;
    }
  }

  // 🛡️ Always enforce HTTPS for all image assets
  if (url.startsWith('http://')) {
    url = url.replace('http://', 'https://');
  }

  // 1. ☁️ Cloudinary URLs
  if (url.includes('res.cloudinary.com')) {
    const uploadIndex = url.indexOf('/upload/');
    if (uploadIndex !== -1) {
      const prefix = url.substring(0, uploadIndex + 8); // includes '/upload/'
      let remainder = url.substring(uploadIndex + 8);

      const transforms: string[] = [];

      // Format & Quality (strictly enforce WebP instead of f_auto so browsers never save .jxl)
      const format = !options.format || options.format === 'auto' ? 'webp' : options.format;
      const quality = options.quality || 'auto';
      transforms.push(`f_${format}`);
      transforms.push(`q_${quality}`);

      // Width & Height
      if (options.width) {
        transforms.push(`w_${options.width}`);
      }
      if (options.height) {
        transforms.push(`h_${options.height}`);
      }

      // Crop Mode
      if (options.crop) {
        transforms.push(`c_${options.crop}`);
      } else if (options.width || options.height) {
        transforms.push('c_limit');
      }

      // DPR (Device Pixel Ratio)
      if (options.dpr && options.dpr > 1) {
        transforms.push(`dpr_${options.dpr}`);
      }

      const transformString = transforms.join(',');

      // If the URL already has some transformation segment, avoid duplication
      if (/^([a-z]_[a-zA-Z0-9_,-]+\/)/.test(remainder)) {
        remainder = remainder.replace(/^([a-z]_[a-zA-Z0-9_,-]+\/)/, '');
      }

      return `${prefix}${transformString}/${remainder}`;
    }
  }

  // 2. 📸 Unsplash Images
  if (url.includes('images.unsplash.com')) {
    try {
      const urlObj = new URL(url);
      urlObj.searchParams.set('auto', 'format');
      urlObj.searchParams.set('fit', 'crop');
      if (!urlObj.searchParams.has('q')) {
        urlObj.searchParams.set('q', '80');
      }
      if (options.width) {
        urlObj.searchParams.set('w', String(options.width));
      }
      if (options.height) {
        urlObj.searchParams.set('h', String(options.height));
      }
      return urlObj.toString();
    } catch (_) {
      return url;
    }
  }

  // Return sanitized HTTPS URL
  return url;
}

/**
 * ⚡ Generates a responsive `srcSet` string (e.g. 320w, 520w, 800w) for Cloudinary and Unsplash images
 * with strict WebP format delivery (never JXL). Returns undefined for inline SVGs or local assets.
 */
export function getResponsiveImageSrcSet(
  rawUrl?: string | null,
  widths: number[] = [320, 520, 800],
  baseOptions: Omit<ImageOptimizationOptions, 'width'> = {}
): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return undefined;
  if (!trimmed.includes('res.cloudinary.com') && !trimmed.includes('images.unsplash.com')) {
    return undefined;
  }
  const resolvedFormat = !baseOptions.format || baseOptions.format === 'auto' ? 'webp' : baseOptions.format;
  return widths
    .map((w) => `${getOptimizedImageUrl(trimmed, { ...baseOptions, width: w, format: resolvedFormat, quality: baseOptions.quality || 'auto' })} ${w}w`)
    .join(', ');
}

/**
 * 🎯 Normalizes any Cloudinary or Unsplash product image URL to our unified
 * 1200×1200 px (1:1 Square Studio HD) catalog standard.
 */
export function normalizeProductStudioImageUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let url = rawUrl.trim();
  if (!url) return '';
  if (url.startsWith('http://')) {
    url = url.replace('http://', 'https://');
  }
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    const uploadIdx = url.indexOf('/upload/');
    const prefix = url.substring(0, uploadIdx + 8);
    let remainder = url.substring(uploadIdx + 8);
    if (/^([a-z]_[a-zA-Z0-9_:,-]+\/)/.test(remainder)) {
      remainder = remainder.replace(/^([a-z]_[a-zA-Z0-9_:,-]+\/)/, '');
    }
    return `${prefix}f_webp,q_80,w_1200,h_1200,c_pad,b_auto/${remainder}`;
  }
  return url;
}

/**
 * 🎨 Smart Client-Side Studio Image Standardizer (1200×1200 px, 1:1 Square HD)
 * Automatically converts ANY uploaded product image (small, large, wide, or tall)
 * into our unified 1200×1200 studio catalog standard without stretching or cutting off the product:
 * - Nearly square images (0.90–1.11 aspect) fill the 1200×1200 frame cleanly.
 * - Rectangular images (wide cards, tall stands/banners) sample the image's corner studio background
 *   (or warm travertine stone #F5F3EF) and center the product harmoniously at 1200×1200 HD.
 * - Upsamples small images and downsamples huge images with high-precision bicubic smoothing and micro-clarity.
 */
export async function standardizeProductStudioImage(
  fileOrData: File | string,
  targetSize = 1200
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    if (typeof fileOrData === 'string') return fileOrData;
  }

  const dataUrl: string =
    typeof fileOrData === 'string'
      ? fileOrData
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = (err) => reject(err);
          reader.readAsDataURL(fileOrData);
        });

  if (!dataUrl.startsWith('data:image/') || dataUrl.startsWith('data:image/svg+xml')) {
    return dataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          resolve(dataUrl);
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        const aspect = srcW / srcH;

        // Sample corner pixels to detect uniform studio background color
        let bgHex = '#F5F3EF'; // signature light travertine studio stone fallback
        let cornerVariance = 0;
        try {
          const sampleCanvas = document.createElement('canvas');
          sampleCanvas.width = 32;
          sampleCanvas.height = 32;
          const sCtx = sampleCanvas.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(img, 0, 0, 32, 32);
            const pts = [
              sCtx.getImageData(1, 1, 1, 1).data,
              sCtx.getImageData(30, 1, 1, 1).data,
              sCtx.getImageData(1, 30, 1, 1).data,
              sCtx.getImageData(30, 30, 1, 1).data,
            ];
            const avgR = Math.round((pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4);
            const avgG = Math.round((pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4);
            const avgB = Math.round((pts[0][2] + pts[1][2] + pts[2][2] + pts[3][2]) / 4);
            for (const p of pts) {
              cornerVariance += Math.abs(p[0] - avgR) + Math.abs(p[1] - avgG) + Math.abs(p[2] - avgB);
            }
            cornerVariance /= 4;
            bgHex = `rgb(${avgR}, ${avgG}, ${avgB})`;
          }
        } catch (_) {}

        if (aspect >= 0.91 && aspect <= 1.1) {
          // Image is already 1:1 (or nearly 1:1): center-crop & scale cleanly to 1200×1200 HD
          const scale = Math.max(targetSize / srcW, targetSize / srcH);
          const drawW = Math.round(srcW * scale);
          const drawH = Math.round(srcH * scale);
          const dx = Math.round((targetSize - drawW) / 2);
          const dy = Math.round((targetSize - drawH) / 2);

          ctx.fillStyle = bgHex;
          ctx.fillRect(0, 0, targetSize, targetSize);
          try {
            ctx.filter = 'contrast(1.03) saturate(1.02)';
          } catch (_) {}
          ctx.drawImage(img, dx, dy, drawW, drawH);
          try {
            ctx.filter = 'none';
          } catch (_) {}
        } else {
          // Rectangular image (wide or tall): never stretch or chop off edges!
          // Fill 1200×1200 studio canvas with sampled studio background (or soft ambient studio blur if textured)
          ctx.fillStyle = bgHex;
          ctx.fillRect(0, 0, targetSize, targetSize);

          if (cornerVariance > 38) {
            // Textured/complex photo background: render a soft studio ambient backdrop behind the fitted image
            try {
              const coverScale = Math.max(targetSize / srcW, targetSize / srcH) * 1.12;
              const bw = Math.round(srcW * coverScale);
              const bh = Math.round(srcH * coverScale);
              ctx.save();
              ctx.filter = 'blur(36px) brightness(1.04) saturate(0.92)';
              ctx.globalAlpha = 0.88;
              ctx.drawImage(img, Math.round((targetSize - bw) / 2), Math.round((targetSize - bh) / 2), bw, bh);
              ctx.restore();
            } catch (_) {}
          }

          // Fit full product inside 1200×1200 with clean studio breathing room
          const fitScale = Math.min(targetSize / srcW, targetSize / srcH);
          const drawW = Math.round(srcW * fitScale);
          const drawH = Math.round(srcH * fitScale);
          const dx = Math.round((targetSize - drawW) / 2);
          const dy = Math.round((targetSize - drawH) / 2);

          try {
            ctx.filter = 'contrast(1.03) saturate(1.02)';
          } catch (_) {}
          ctx.drawImage(img, dx, dy, drawW, drawH);
          try {
            ctx.filter = 'none';
          } catch (_) {}
        }

        const webpDataUrl = canvas.toDataURL('image/webp', 0.80);
        const standardizedDataUrl =
          webpDataUrl && webpDataUrl.startsWith('data:image/webp')
            ? webpDataUrl
            : canvas.toDataURL('image/jpeg', 0.80);
        resolve(standardizedDataUrl || dataUrl);
      } catch (_) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export interface ProductStudioNamingContext {
  productId?: string | null;
  sku?: string | null;
  categoryId?: number | null;
  subCategoryAr?: string | null;
  nameAr?: string | null;
  nameTr?: string | null;
  /** 0 = Slide 1 (Main Customer Specimen), 1 = Slide 2 (ALAA REKLAM MATBAA House Specimen), 2+ = Additional Gallery Slides */
  slideIndex?: number;
}

export interface ProductStudioAssetIdentity {
  catalogSubfolder:
    | 'cards'
    | 'digital'
    | 'display'
    | 'gifts'
    | 'labels'
    | 'packaging'
    | 'photo'
    | 'print'
    | 'promo'
    | 'resin'
    | 'signage'
    | 'textile'
    | 'wedding'
    | 'wood';
  brandStudioSection: 'print_paper' | 'display_flags' | 'catalog';
  studioFilenameStem: string;
  studioFilename: string;
  downloadName: string;
  catalogPublicPath: string;
  catalogRelativePath: string;
  cleanSkuUpper: string;
  slideIndex: number;
}

/**
 * 🏷️ Generates our official standardized ALAA REKLAM MATBAA Studio Catalog filename & directory path
 * (ignoring whatever temporary filename was on the user's computer), matching our exact design system:
 * - Slide 1 (Main Customer Specimen): `prod_<section>_<sku>.jpg`
 * - Slide 2 (Official ALAA REKLAM MATBAA House Specimen): `alaa_<section>_<sku>.jpg`
 * - Slide 3+ (Additional Gallery Views): `prod_<section>_<sku>_s<N>.jpg`
 */
export function buildProductStudioAssetIdentity(
  ctx: ProductStudioNamingContext = {}
): ProductStudioAssetIdentity {
  const slideIndex = typeof ctx.slideIndex === 'number' && ctx.slideIndex >= 0 ? ctx.slideIndex : 0;
  const rawSku = String(ctx.sku || '').split('/')[0]?.trim() || '';
  const rawId = String(ctx.productId || '').trim();
  const baseCode = rawId || rawSku || `ITEM_${Date.now()}`;
  const cleanSkuUpper = baseCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '_');

  const cleanSkuSlug = baseCode
    .toLowerCase()
    .replace(/^hash[-_]/, '')
    .replace(/^#/, 'sku_')
    .replace(/-series$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'item';

  const catId = Number(ctx.categoryId || 0);
  const subCatAr = String(ctx.subCategoryAr || '').toLowerCase();

  let catalogSubfolder: ProductStudioAssetIdentity['catalogSubfolder'] = 'print';
  let prefix = 'print';
  let brandStudioSection: ProductStudioAssetIdentity['brandStudioSection'] = 'print_paper';

  if (
    catId === 9 ||
    subCatAr.includes('بطاقات العمل') ||
    subCatAr.includes('كروت شخصية') ||
    cleanSkuUpper.startsWith('KRT') ||
    cleanSkuUpper.includes('KART')
  ) {
    catalogSubfolder = 'cards';
    prefix = 'card';
    brandStudioSection = 'print_paper';
  } else if (
    catId === 11 ||
    subCatAr.includes('ملصقات') ||
    subCatAr.includes('ستيكرات ورقية')
  ) {
    catalogSubfolder = 'labels';
    prefix = 'label';
    brandStudioSection = 'print_paper';
  } else if ([10, 12, 13, 33, 34, 35, 36, 37, 38, 39, 40, 41].includes(catId)) {
    catalogSubfolder = 'print';
    prefix = 'print';
    brandStudioSection = 'print_paper';
  } else if (
    [5, 6, 29, 30, 31, 32].includes(catId) ||
    subCatAr.includes('ستاند') ||
    subCatAr.includes('أعلام') ||
    subCatAr.includes('رايات')
  ) {
    catalogSubfolder = 'display';
    prefix = 'disp';
    brandStudioSection = 'display_flags';
  } else if (
    [14, 15, 16, 42, 43].includes(catId) ||
    subCatAr.includes('علب') ||
    subCatAr.includes('أكياس') ||
    subCatAr.includes('تغليف') ||
    subCatAr.includes('مطاعم')
  ) {
    catalogSubfolder = 'packaging';
    prefix = 'pkg';
    brandStudioSection = 'catalog';
  } else if (
    catId === 1 ||
    catId === 23 ||
    catId === 27 ||
    subCatAr.includes('التسويق الرقمي') ||
    subCatAr.includes('التصميم الغرافيكي') ||
    subCatAr.includes('الخدمات البرمجية') ||
    subCatAr.includes('الوكالة الرقمية')
  ) {
    catalogSubfolder = 'digital';
    prefix = 'digital';
    brandStudioSection = 'catalog';
  } else if (
    [2, 3, 4, 7, 8, 28, 44].includes(catId) ||
    subCatAr.includes('آرمات') ||
    subCatAr.includes('لوحات') ||
    subCatAr.includes('فينيل') ||
    subCatAr.includes('فلكس')
  ) {
    catalogSubfolder = 'signage';
    prefix = 'signage';
    brandStudioSection = 'catalog';
  } else if (catId === 17 || subCatAr.includes('زي العمل') || subCatAr.includes('ملابس')) {
    catalogSubfolder = 'textile';
    prefix = 'tex';
    brandStudioSection = 'catalog';
  } else if (catId === 18 || subCatAr.includes('هدايا ترويجية')) {
    catalogSubfolder = 'promo';
    prefix = 'promo';
    brandStudioSection = 'catalog';
  } else if (catId === 19 || subCatAr.includes('طباعة حرارية') || subCatAr.includes('أكواب')) {
    catalogSubfolder = 'gifts';
    prefix = 'sub';
    brandStudioSection = 'catalog';
  } else if (catId === 20 || subCatAr.includes('خشب') || subCatAr.includes('ليزر')) {
    catalogSubfolder = 'wood';
    prefix = 'wood';
    brandStudioSection = 'catalog';
  } else if (catId === 21 || subCatAr.includes('أفراح') || subCatAr.includes('زفاف')) {
    catalogSubfolder = 'wedding';
    prefix = 'wedding';
    brandStudioSection = 'catalog';
  } else if (catId === 22 || subCatAr.includes('ريزين') || subCatAr.includes('إيبوكسي')) {
    catalogSubfolder = 'resin';
    prefix = 'resin';
    brandStudioSection = 'catalog';
  } else if (
    catId === 24 ||
    subCatAr.includes('التصوير الفوتوغرافي') ||
    subCatAr.includes('الإنتاج المرئي') ||
    subCatAr.includes('الألبومات')
  ) {
    catalogSubfolder = 'photo';
    prefix = 'photo';
    brandStudioSection = 'catalog';
  }

  let studioFilenameStem: string;
  let downloadName: string;
  if (slideIndex === 0) {
    studioFilenameStem = `prod_${prefix}_${cleanSkuSlug}`;
    downloadName = `ALAA_Catalog_${cleanSkuUpper}_Slide1.jpg`;
  } else if (slideIndex === 1) {
    studioFilenameStem = `alaa_${prefix}_${cleanSkuSlug}`;
    downloadName = `ALAA_House_${cleanSkuUpper}_Slide2.jpg`;
  } else {
    studioFilenameStem = `prod_${prefix}_${cleanSkuSlug}_s${slideIndex + 1}`;
    downloadName = `ALAA_Catalog_${cleanSkuUpper}_Slide${slideIndex + 1}.jpg`;
  }

  const studioFilename = `${studioFilenameStem}.jpg`;
  const catalogPublicPath = `/assets/catalog/${catalogSubfolder}/${studioFilename}`;
  const catalogRelativePath = `public/assets/catalog/${catalogSubfolder}/${studioFilename}`;

  return {
    catalogSubfolder,
    brandStudioSection,
    studioFilenameStem,
    studioFilename,
    downloadName,
    catalogPublicPath,
    catalogRelativePath,
    cleanSkuUpper,
    slideIndex,
  };
}

export interface StudioCatalogUploadResult {
  url: string;
  cloudinaryUrl: string | null;
  uploadedToCloudinary: boolean;
  pendingDrive: boolean;
  cleanPublicPath: string;
  relativePath: string;
  studioFilename: string;
  catalogSubfolder: ProductStudioAssetIdentity['catalogSubfolder'];
  identity: ProductStudioAssetIdentity;
}

/**
 * 🎨 Official ALAA REKLAM Studio Catalog Pipeline:
 * 1. Standardizes ANY uploaded photo to 1200×1200 px (1:1 Square Studio HD).
 * 2. Renames it to the official studio filename (`prod_<section>_<sku>.jpg` / `alaa_<section>_<sku>.jpg`).
 * 3. Saves it locally into `public/assets/catalog/<section>/<studioFilename>` AND uploads it IMMEDIATELY to Cloudinary CDN
 *    so the product image persists permanently across page refreshes & server restarts.
 * 4. Intentionally leaves it queued under "بانتظار Drive" in Brand Studio Archiver for manual Google Drive archival.
 */
export async function uploadProductStudioImage(
  fileOrData: File | string,
  productContext: ProductStudioNamingContext
): Promise<StudioCatalogUploadResult> {
  const identity = buildProductStudioAssetIdentity(productContext);
  const imageBase64 = await standardizeProductStudioImage(fileOrData, 1200);

  const response = await authFetch('/api/admin/project-images/save-catalog-upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      image: imageBase64,
      catalogSubfolder: identity.catalogSubfolder,
      studioFilenameStem: identity.studioFilenameStem,
      productId: productContext.productId || identity.cleanSkuUpper,
      slideIndex: identity.slideIndex,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.success || !data?.publicUrl) {
    throw new Error(
      data?.error || 'تعذر حفظ ورفع الصورة إلى السحابة. تأكد من تسجيل الدخول بحساب المدير.'
    );
  }

  const uploadedToCloudinary = Boolean(data.uploadedToCloudinary || (typeof data.cloudinaryUrl === 'string' && data.cloudinaryUrl.startsWith('https://')));

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('alaa:brand-studio-asset-synced', {
        detail: {
          url: data.publicUrl,
          cloudinaryUrl: data.cloudinaryUrl || null,
          uploadedToCloudinary,
          cleanPublicPath: data.cleanPublicPath || identity.catalogPublicPath,
          relativePath: data.relativePath || identity.catalogRelativePath,
          studioIdentity: identity,
          pendingCloudAndDrive: !uploadedToCloudinary,
          pendingDrive: true,
        },
      })
    );
  }

  return {
    url: data.publicUrl,
    cloudinaryUrl: data.cloudinaryUrl || null,
    uploadedToCloudinary,
    pendingDrive: true,
    cleanPublicPath: data.cleanPublicPath || identity.catalogPublicPath,
    relativePath: data.relativePath || identity.catalogRelativePath,
    studioFilename: data.studioFilename || identity.studioFilename,
    catalogSubfolder: identity.catalogSubfolder,
    identity,
  };
}

/**
 * 📤 Uploads an image file or base64 data to Cloudinary via secure server API.
 * For product/catalog folders ('products', 'catalog') or when `productContext` is provided:
 * 1. Automatically standardizes the image to our 1200×1200 px (1:1 Square Studio HD) catalog standard.
 * 2. Replaces the user's raw local filename with our official studio naming convention (`prod_<section>_<sku>.jpg` / `alaa_<section>_<sku>.jpg`).
 * 3. Synchronizes the uploaded design directly into Brand & Catalog Studio (`استوديو الهوية البصرية والكتالوج`) and Drive/Cloudinary Archiver.
 */
export async function uploadToCloudinary(
  fileOrData: File | string,
  options: {
    folder?: string;
    filename?: string;
    tags?: string[];
    overwrite?: boolean;
    standardizeStudioSquare?: boolean;
    productContext?: ProductStudioNamingContext;
  } = {}
): Promise<string> {
  const isProductOrCatalog =
    Boolean(options.productContext) ||
    options.folder === 'products' ||
    options.folder === 'catalog' ||
    !options.folder;

  const studioIdentity = options.productContext
    ? buildProductStudioAssetIdentity(options.productContext)
    : isProductOrCatalog && (options.folder === 'products' || options.folder === 'catalog')
    ? buildProductStudioAssetIdentity({
        productId: options.filename ? options.filename.replace(/\.[^/.]+$/, '') : `STUDIO_${Date.now()}`,
        slideIndex: 0,
      })
    : null;

  const folder = studioIdentity ? 'catalog' : options.folder || 'general';
  const filename = studioIdentity
    ? studioIdentity.studioFilename
    : options.filename || (typeof fileOrData === 'object' ? fileOrData.name : `image_${Date.now()}`);
  const lowerName = String(filename || '').toLowerCase();
  const isRawPrintExt = /\.(pdf|ai|cdr|svg)$/i.test(lowerName);
  const isRawPrintMime =
    typeof fileOrData === 'object' &&
    Boolean(
      fileOrData.type &&
        /pdf|postscript|illustrator|corel|cdr|svg/i.test(fileOrData.type)
    );
  const isRawPrintFile = isRawPrintExt || isRawPrintMime;

  const shouldStandardizeProductSquare =
    !isRawPrintFile &&
    (options.standardizeStudioSquare ?? (Boolean(studioIdentity) || folder === 'products' || folder === 'catalog'));

  try {
    let imageBase64: string;

    if (shouldStandardizeProductSquare) {
      imageBase64 = await standardizeProductStudioImage(fileOrData, 1200);
    } else if (typeof fileOrData === 'string') {
      if (!isRawPrintFile && fileOrData.startsWith('data:image/') && !fileOrData.startsWith('data:image/svg+xml')) {
        imageBase64 = await compressBase64ToWebP(fileOrData, 1920, 0.80);
      } else {
        imageBase64 = fileOrData;
      }
    } else {
      // Convert raster images (PNG/JPG/WebP) immediately to lightweight .webp @ 80% quality before cloud upload;
      // keep raw print artwork files (AI, CDR, PDF, SVG) untouched at 100% print fidelity.
      const isRasterImageFile =
        !isRawPrintFile &&
        fileOrData.type.startsWith('image/') &&
        fileOrData.type !== 'image/svg+xml';

      const preparedFile = isRasterImageFile
        ? await compressImageToWebP(fileOrData, { maxWidth: 1920, maxHeight: 1920, quality: 0.80, outputFormat: 'image/webp' })
        : fileOrData;

      imageBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          let resStr = String(reader.result || '');
          // Ensure .ai / .cdr files carry a valid MIME prefix even if the OS left it blank
          if (lowerName.endsWith('.cdr') && (resStr.startsWith('data:;base64,') || resStr.startsWith('data:application/octet-stream;base64,'))) {
            resStr = resStr.replace(/^data:[^;]*;base64,/, 'data:application/cdr;base64,');
          } else if (lowerName.endsWith('.ai') && (resStr.startsWith('data:;base64,') || resStr.startsWith('data:application/octet-stream;base64,'))) {
            resStr = resStr.replace(/^data:[^;]*;base64,/, 'data:application/postscript;base64,');
          } else if (lowerName.endsWith('.svg') && (resStr.startsWith('data:;base64,') || resStr.startsWith('data:application/octet-stream;base64,'))) {
            resStr = resStr.replace(/^data:[^;]*;base64,/, 'data:image/svg+xml;base64,');
          }
          resolve(resStr);
        };
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(preparedFile);
      });
    }

    console.log(
      `☁️ [MediaOptimizer] Initiating Cloudinary upload for '${filename}' in folder '${folder}' (Studio 1200x1200: ${shouldStandardizeProductSquare})...`
    );

    const response = await authFetch('/api/cloudinary/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        image: imageBase64,
        folder,
        filename,
        tags: options.tags || ['alaa_reklam', folder],
        overwrite: studioIdentity ? true : Boolean(options.overwrite),
        ...(studioIdentity
          ? {
              catalogSubfolder: studioIdentity.catalogSubfolder,
              studioFilenameStem: studioIdentity.studioFilenameStem,
              catalogPublicPath: studioIdentity.catalogPublicPath,
              productId: options.productContext?.productId || studioIdentity.cleanSkuUpper,
              productNameAr: options.productContext?.nameAr || '',
              productNameTr: options.productContext?.nameTr || '',
              slideIndex: studioIdentity.slideIndex,
            }
          : {}),
      }),
    });

    if (response.ok) {
      const data = await response.json();
      if (data.url) {
        console.log('✅ [MediaOptimizer] Cloudinary upload successful:', data.url, 'Studio file:', data.studioFilename || filename);
        if (typeof window !== 'undefined' && studioIdentity) {
          window.dispatchEvent(
            new CustomEvent('alaa:brand-studio-asset-synced', {
              detail: {
                url: data.url,
                studioIdentity,
                catalogPublicPath: data.catalogPublicPath || studioIdentity.catalogPublicPath,
              },
            })
          );
        }
        return data.url;
      }
    }
    const errData = await response.json().catch(() => ({}));
    console.error('❌ [MediaOptimizer] Cloudinary server upload responded with error:', response.status, errData);
    throw new Error(errData?.error || 'فشل رفع الملف إلى خادم Cloudinary. يرجى التأكد من صيغة وحجم الملف.');
  } catch (err: any) {
    console.error('❌ [MediaOptimizer] Cloudinary upload failed:', err);
    throw new Error(err?.message || 'فشل رفع الملف إلى خادم السحابة Cloudinary. يرجى مراجعة إعدادات الخادم.');
  }
}
