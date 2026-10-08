/**
 * Client-side Automatic Image Compressor & WebP Converter
 * Converts images to next-gen WebP format with controlled quality and dimensions.
 * Reduces payload size by up to 80% while retaining high visual fidelity.
 */

export interface ImageCompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0.1 to 1.0 (default 0.82)
  outputFormat?: 'image/webp' | 'image/jpeg' | 'image/png';
  maxSizeMB?: number;
}

/**
 * Compresses an image File and returns a lightweight WebP File.
 */
export async function compressImageToWebP(
  file: File,
  options: ImageCompressionOptions = {}
): Promise<File> {
  // If not an image or SVG, return as is
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return file;
  }

  const {
    maxWidth = 1920,
    maxHeight = 1920,
    quality = 0.82,
    outputFormat = 'image/webp'
  } = options;

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);

    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;

      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // Calculate aspect-ratio preserved dimensions
        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          resolve(file); // Fallback to original
          return;
        }

        // Use high quality image smoothing
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Convert to Blob with WebP compression
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }

            // Determine optimal output extension
            const originalNameWithoutExt = file.name.replace(/\.[^/.]+$/, '');
            const newExtension = outputFormat === 'image/webp' ? '.webp' : '.jpg';
            const compressedFileName = `${originalNameWithoutExt}${newExtension}`;

            // If compressed is somehow larger than original, prefer original
            if (blob.size >= file.size && file.type === outputFormat) {
              resolve(file);
              return;
            }

            const compressedFile = new File([blob], compressedFileName, {
              type: outputFormat,
              lastModified: Date.now()
            });

            resolve(compressedFile);
          },
          outputFormat,
          quality
        );
      };

      img.onerror = () => resolve(file);
    };

    reader.onerror = () => resolve(file);
  });
}

/**
 * Compresses Base64 image string to WebP base64.
 */
export async function compressBase64ToWebP(
  base64Data: string,
  maxWidth = 1600,
  quality = 0.82
): Promise<string> {
  if (!base64Data.startsWith('data:image/') || base64Data.startsWith('data:image/svg+xml')) {
    return base64Data;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Data;

    img.onload = () => {
      let width = img.width;
      let height = img.height;

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        resolve(base64Data);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      const webpData = canvas.toDataURL('image/webp', quality);
      resolve(webpData.length < base64Data.length ? webpData : base64Data);
    };

    img.onerror = () => resolve(base64Data);
  });
}

/**
 * Optimizes external image URLs (e.g. Unsplash, Cloudinary) to request WebP & optimized dimensions automatically
 */
export function getOptimizedImageUrl(url: string | undefined, width = 600, quality = 80): string {
  if (!url) return '';
  if (url.startsWith('data:')) return url;

  // Unsplash Auto WebP & Resize
  if (url.includes('images.unsplash.com')) {
    const urlObj = new URL(url);
    urlObj.searchParams.set('auto', 'format');
    urlObj.searchParams.set('fit', 'crop');
    urlObj.searchParams.set('fm', 'webp');
    urlObj.searchParams.set('w', String(width));
    urlObj.searchParams.set('q', String(quality));
    return urlObj.toString();
  }

  return url;
}
