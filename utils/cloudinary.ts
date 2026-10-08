import { uploadFileToStorage, uploadBase64ToStorage } from '../firebaseService';
import { authFetch } from './authFetch';

export interface ImageOptimizationOptions {
  width?: number;
  height?: number;
  quality?: string | number;
  crop?: 'fill' | 'scale' | 'fit' | 'limit' | 'pad' | 'thumb';
  format?: 'auto' | 'webp' | 'avif' | 'png' | 'jpg';
  dpr?: number;
}

/**
 * ⚡ Generates an ultra-fast, optimized, responsive image URL with automatic
 * format (WebP/AVIF) and quality compression (f_auto,q_auto).
 */
export function getOptimizedImageUrl(
  rawUrl?: string | null,
  options: ImageOptimizationOptions = {}
): string {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return 'https://placehold.co/600x400/f8fafc/1e293b?text=Alaa+Reklam';
  }

  let url = rawUrl.trim();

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

      // Format & Quality
      const format = options.format || 'auto';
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
 * 📤 Uploads an image file or base64 data to Cloudinary via secure server API.
 * Automatically falls back to Firebase Storage if Cloudinary credentials are missing.
 */
export async function uploadToCloudinary(
  fileOrData: File | string,
  options: {
    folder?: string;
    filename?: string;
    tags?: string[];
  } = {}
): Promise<string> {
  const folder = options.folder || 'general';
  const filename = options.filename || (typeof fileOrData === 'object' ? fileOrData.name : `image_${Date.now()}`);

  try {
    let imageBase64: string;

    if (typeof fileOrData === 'string') {
      imageBase64 = fileOrData;
    } else {
      // Convert File to base64 data URL
      imageBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(fileOrData);
      });
    }

    console.log(`☁️ [MediaOptimizer] Initiating Cloudinary upload for '${filename}' in folder '${folder}'...`);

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
      }),
    });

    if (response.ok) {
      const data = await response.json();
      if (data.url) {
        console.log('✅ [MediaOptimizer] Cloudinary upload successful:', data.url);
        return data.url;
      }
    } else {
      const errData = await response.json().catch(() => ({}));
      console.warn('⚠️ [MediaOptimizer] Cloudinary server upload responded with:', response.status, errData);
      if (errData.code === 'CLOUDINARY_NOT_CONFIGURED') {
        console.info('ℹ️ [MediaOptimizer] Falling back to Firebase Storage...');
      }
    }
  } catch (err) {
    console.warn('⚠️ [MediaOptimizer] Cloudinary upload failed or unreachable, switching to fallback storage:', err);
  }

  // Fallback to Firebase Storage
  console.log('🔄 [MediaOptimizer] Storing image via Firebase Storage fallback...');
  if (typeof fileOrData === 'object') {
    return await uploadFileToStorage(fileOrData, `site_assets/${folder}`, filename);
  } else {
    return await uploadBase64ToStorage(fileOrData, `site_assets/${folder}`, filename);
  }
}
