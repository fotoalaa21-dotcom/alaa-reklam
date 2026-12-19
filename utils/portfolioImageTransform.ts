import React from 'react';
import { PortfolioItem } from '../types';

export type PortfolioRotation = 0 | 90 | 180 | 270;
export type PortfolioAspectPreset = 'original' | '4:3' | '3:4' | '1:1' | '16:9';

export interface PortfolioImageTransform {
  rotation: PortfolioRotation;
  flipX: boolean;
  flipY: boolean;
  aspect: PortfolioAspectPreset;
  brightness: number; // 70..130, default 100
  contrast: number; // 70..130, default 100
}

export const DEFAULT_IMAGE_TRANSFORM: PortfolioImageTransform = {
  rotation: 0,
  flipX: false,
  flipY: false,
  aspect: 'original',
  brightness: 100,
  contrast: 100,
};

export function normalizeRotation(deg?: number): PortfolioRotation {
  const safe = ((Math.round((deg || 0) / 90) * 90) % 360 + 360) % 360;
  if (safe === 90 || safe === 180 || safe === 270) return safe;
  return 0;
}

export function hasActiveImageTransform(t: Partial<PortfolioImageTransform>): boolean {
  return Boolean(
    normalizeRotation(t.rotation) !== 0 ||
      t.flipX ||
      t.flipY ||
      (t.aspect && t.aspect !== 'original') ||
      (typeof t.brightness === 'number' && t.brightness !== 100) ||
      (typeof t.contrast === 'number' && t.contrast !== 100)
  );
}

/**
 * Returns CSS transform style for non-destructive fallback rendering
 * (used when an external image URL blocks CORS canvas export or for live editor preview).
 */
export function getPortfolioImageTransformStyle(
  item?: Pick<PortfolioItem, 'imageRotation' | 'imageFlipX' | 'imageFlipY'> | null
): React.CSSProperties | undefined {
  if (!item) return undefined;
  const rot = normalizeRotation(item.imageRotation);
  const flipX = Boolean(item.imageFlipX);
  const flipY = Boolean(item.imageFlipY);
  if (rot === 0 && !flipX && !flipY) return undefined;
  const parts: string[] = [];
  if (flipX || flipY) {
    parts.push(`scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`);
  }
  if (rot !== 0) {
    parts.push(`rotate(${rot}deg)`);
  }
  return { transform: parts.join(' ') };
}

/**
 * Returns CSS transform + filter style for the interactive Image Editor preview.
 */
export function getEditorPreviewStyle(transform: PortfolioImageTransform): React.CSSProperties {
  const parts: string[] = [];
  if (transform.flipX || transform.flipY) {
    parts.push(`scale(${transform.flipX ? -1 : 1}, ${transform.flipY ? -1 : 1})`);
  }
  if (transform.rotation !== 0) {
    parts.push(`rotate(${transform.rotation}deg)`);
  }
  const style: React.CSSProperties = {};
  if (parts.length > 0) {
    style.transform = parts.join(' ');
  }
  if (transform.brightness !== 100 || transform.contrast !== 100) {
    style.filter = `brightness(${transform.brightness}%) contrast(${transform.contrast}%)`;
  }
  return style;
}

function getAspectRatioValue(aspect: PortfolioAspectPreset): number | null {
  switch (aspect) {
    case '4:3':
      return 4 / 3;
    case '3:4':
      return 3 / 4;
    case '1:1':
      return 1;
    case '16:9':
      return 16 / 9;
    default:
      return null;
  }
}

function loadImageElement(src: string, useCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for editing'));
    img.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Physically renders rotation, horizontal/vertical flip, optional aspect crop,
 * and optional brightness/contrast adjustments onto an HTML5 canvas, returning a crisp File.
 * Throws `{ code: 'CORS_BLOCKED' }` if the remote image server denies cross-origin canvas reads.
 */
export async function renderTransformedImageToFile(
  source: File | string,
  transform: PortfolioImageTransform,
  filenameBase = `portfolio_${Date.now()}`,
  maxDimension = 1920
): Promise<File> {
  const isFile = typeof source !== 'string';
  const srcUrl = isFile ? await fileToDataUrl(source) : source.trim();
  const isRemoteHttp = /^https?:\/\//i.test(srcUrl);

  // Add cache-buster on remote URLs so cached non-CORS browser entries don't taint canvas
  let loadUrl = srcUrl;
  if (!isFile && isRemoteHttp) {
    try {
      const u = new URL(srcUrl);
      u.searchParams.set('_edit_cb', String(Date.now()));
      loadUrl = u.toString();
    } catch {
      loadUrl = srcUrl;
    }
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageElement(loadUrl, isRemoteHttp);
  } catch (err) {
    const corsError: any = new Error('Could not load image with CORS access');
    corsError.code = 'CORS_BLOCKED';
    throw corsError;
  }

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) {
    throw new Error('Invalid image dimensions');
  }

  const rot = normalizeRotation(transform.rotation);
  const swapDims = rot === 90 || rot === 270;

  // Step 1: Draw full rotated + flipped + color-adjusted image
  const stageW = swapDims ? natH : natW;
  const stageH = swapDims ? natW : natH;

  const stageCanvas = document.createElement('canvas');
  stageCanvas.width = stageW;
  stageCanvas.height = stageH;
  const stageCtx = stageCanvas.getContext('2d');
  if (!stageCtx) {
    throw new Error('Canvas 2D context unavailable');
  }

  if (transform.brightness !== 100 || transform.contrast !== 100) {
    stageCtx.filter = `brightness(${transform.brightness}%) contrast(${transform.contrast}%)`;
  }

  stageCtx.save();
  stageCtx.translate(stageW / 2, stageH / 2);
  // Apply flip first then rotate (matches CSS transform order in getEditorPreviewStyle)
  stageCtx.scale(transform.flipX ? -1 : 1, transform.flipY ? -1 : 1);
  stageCtx.rotate((rot * Math.PI) / 180);
  stageCtx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
  stageCtx.restore();

  // Step 2: Compute centered crop rectangle if an aspect preset is selected
  let cropX = 0;
  let cropY = 0;
  let cropW = stageW;
  let cropH = stageH;
  const targetRatio = getAspectRatioValue(transform.aspect);
  if (targetRatio !== null) {
    const currentRatio = stageW / stageH;
    if (currentRatio > targetRatio) {
      cropW = Math.round(stageH * targetRatio);
      cropX = Math.round((stageW - cropW) / 2);
    } else if (currentRatio < targetRatio) {
      cropH = Math.round(stageW / targetRatio);
      cropY = Math.round((stageH - cropH) / 2);
    }
  }

  // Step 3: Scale down to maxDimension while preserving crisp detail
  let outW = cropW;
  let outH = cropH;
  if (outW > maxDimension || outH > maxDimension) {
    if (outW >= outH) {
      outH = Math.round((outH * maxDimension) / outW);
      outW = maxDimension;
    } else {
      outW = Math.round((outW * maxDimension) / outH);
      outH = maxDimension;
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(1, outW);
  outCanvas.height = Math.max(1, outH);
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Output canvas context unavailable');
  }

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(stageCanvas, cropX, cropY, cropW, cropH, 0, 0, outCanvas.width, outCanvas.height);

  // Step 4: Export blob (will throw SecurityError if canvas was tainted)
  let blob: Blob | null = null;
  try {
    blob = await new Promise<Blob | null>((resolve) => {
      outCanvas.toBlob((b) => resolve(b), 'image/webp', 0.9);
    });
    if (!blob) {
      blob = await new Promise<Blob | null>((resolve) => {
        outCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92);
      });
    }
  } catch {
    const corsError: any = new Error('Canvas tainted by cross-origin image');
    corsError.code = 'CORS_BLOCKED';
    throw corsError;
  }

  if (!blob) {
    throw new Error('Failed to encode edited image');
  }

  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const cleanName = filenameBase.replace(/[^a-zA-Z0-9_-]/g, '_') || `portfolio_${Date.now()}`;
  return new File([blob], `${cleanName}.${ext}`, { type: blob.type || 'image/jpeg' });
}

/**
 * Generates a quick clean Arabic/Turkish title suggestion from an uploaded filename.
 */
export function suggestTitleFromFilename(filename: string, index?: number): string {
  const withoutExt = String(filename || '').replace(/\.[^/.]+$/, '');
  const cleaned = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\b(img|dsc|photo|whatsapp|image|screenshot|pxl|copy)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 3 && !/^\d+$/.test(cleaned)) {
    return cleaned.slice(0, 60);
  }
  return typeof index === 'number' ? `عمل منفذ #${index + 1}` : 'عمل منفذ';
}
