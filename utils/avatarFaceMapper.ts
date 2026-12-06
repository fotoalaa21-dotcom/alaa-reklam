import * as THREE from 'three';

export interface SkinTonePreset {
  id: string;
  labelAr: string;
  labelTr: string;
  hex: string;
}

export const SKIN_TONE_PRESETS: SkinTonePreset[] = [
  { id: 'fair_porcelain', labelAr: 'فاتح ناعم (مثل الصورة)', labelTr: 'Porselen Açık Ten', hex: '#f5d6c3' },
  { id: 'fair', labelAr: 'فاتح طبيعي', labelTr: 'Açık Ten', hex: '#f2ceb6' },
  { id: 'olive', labelAr: 'حنطي دافئ', labelTr: 'Buğday Ten', hex: '#e5b894' },
  { id: 'tan', labelAr: 'أسمر متوسط', labelTr: 'Esmer Ten', hex: '#cf9b74' },
  { id: 'bronze', labelAr: 'برونزي', labelTr: 'Bronz Ten', hex: '#a87450' },
];

export const HAIR_COLOR_PRESETS: { id: string; labelAr: string; labelTr: string; hex: string }[] = [
  { id: 'jet_black', labelAr: 'أسود داكن لامع', labelTr: 'Gece Siyahı', hex: '#141110' },
  { id: 'espresso', labelAr: 'بني داكن', labelTr: 'Koyu Kahve', hex: '#2a1b12' },
  { id: 'chestnut', labelAr: 'كستنائي دافئ', labelTr: 'Kestane', hex: '#5c3317' },
  { id: 'blonde', labelAr: 'أشقر ذهبي', labelTr: 'Altın Sarısı', hex: '#c89d54' },
  { id: 'auburn', labelAr: 'خمري', labelTr: 'Kızıl Kahve', hex: '#6e2222' },
];

export const LIP_COLOR_PRESETS: { id: string; labelAr: string; labelTr: string; hex: string }[] = [
  { id: 'classic_red', labelAr: 'أحمر كلاسيكي (مثل الصورة)', labelTr: 'Klasik Kırmızı', hex: '#d91b26' },
  { id: 'rose_pink', labelAr: 'وردي ناعم', labelTr: 'Gül Kurusu', hex: '#d45776' },
  { id: 'natural_nude', labelAr: 'طبيعي هادئ', labelTr: 'Doğal Nude', hex: '#c47a6c' },
  { id: 'berry', labelAr: 'عنابي داكن', labelTr: 'Bordo', hex: '#8f1d35' },
];

export type AvatarHairStyle = 'bun' | 'down';
export type AvatarOutfitStyle = 'dress' | 'casual' | 'formal';
export type AvatarBodyShape = 'slim_feminine' | 'standard' | 'athletic';
export type AvatarFaceShape = 'oval_slim' | 'sculpted' | 'natural' | 'round';

export interface ProcessedAvatarPhotoResult {
  facePhotoUrl: string;
  outfitPhotoUrl?: string;
  fullPhotoUrl: string;
  sampledSkinHex: string;
  sampledOutfitHex?: string;
}

export function getDefaultSkinToneForEmployee(empId: string): string {
  if (empId === 'whatsapp_quote_specialist' || empId === 'customer_support_sales') {
    return '#f5d6c3';
  }
  let hash = 0;
  for (let i = 0; i < empId.length; i++) {
    hash = (hash * 31 + empId.charCodeAt(i)) >>> 0;
  }
  const naturalTones = ['#f2ceb6', '#e6b996', '#d9a47e', '#ecc4a6', '#cfa07a'];
  return naturalTones[hash % naturalTones.length];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

// Smart detector that extracts BOTH the exact leveled Face AND the real Outfit/Clothes fabric from any uploaded photo!
export function processUploadedAvatarPhoto(file: File): Promise<ProcessedAvatarPhotoResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        // 1. Save a high-definition full portrait data URL (for Full Real Photo View & reference)
        const maxFullDim = 680;
        const scaleFull = Math.min(1, maxFullDim / Math.max(img.width, img.height));
        const fullW = Math.max(64, Math.round(img.width * scaleFull));
        const fullH = Math.max(64, Math.round(img.height * scaleFull));
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = fullW;
        fullCanvas.height = fullH;
        const fCtx = fullCanvas.getContext('2d')!;
        fCtx.drawImage(img, 0, 0, fullW, fullH);
        const fullPhotoUrl = fullCanvas.toDataURL('image/jpeg', 0.88);

        // 2. Scan on 160x160 grid using contiguous skin-run tracker (stops right at chin before shoulder flare!)
        const scanW = 160;
        const scanH = 160;
        const scanCanvas = document.createElement('canvas');
        scanCanvas.width = scanW;
        scanCanvas.height = scanH;
        const sCtx = scanCanvas.getContext('2d')!;
        sCtx.drawImage(img, 0, 0, scanW, scanH);
        const sData = sCtx.getImageData(0, 0, scanW, scanH).data;

        const findBestSkinRun = (y: number, xMin: number, xMax: number) => {
          let bestStart = -1;
          let bestEnd = -1;
          let bestLen = 0;
          let curStart = -1;
          let gap = 0;
          for (let x = xMin; x <= xMax; x++) {
            const idx = (y * scanW + x) * 4;
            const r = sData[idx];
            const g = sData[idx + 1];
            const b = sData[idx + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const isSkin =
              lum >= 112 &&
              lum <= 246 &&
              r > g + 7 &&
              g >= b - 4 &&
              r - b >= 16 &&
              r - g < 78;
            const isRedLip = r > 140 && g < 72 && b < 72 && r - g > 75;
            if (isSkin || isRedLip) {
              if (curStart < 0) curStart = x;
              gap = 0;
              const len = x - curStart + 1;
              if (len > bestLen) {
                bestLen = len;
                bestStart = curStart;
                bestEnd = x;
              }
            } else if (curStart >= 0) {
              gap++;
              if (gap > 2) {
                curStart = -1;
                gap = 0;
              }
            }
          }
          if (bestLen < 4) return null;
          return {
            minX: bestStart,
            maxX: bestEnd,
            span: bestEnd - bestStart + 1,
            cx: (bestStart + bestEnd) * 0.5,
          };
        };

        const faceRows: { y: number; minX: number; maxX: number; span: number; cx: number }[] = [];
        let trackCx = -1;
        let avgSpan = 0;

        for (let y = 6; y < Math.floor(scanH * 0.58); y++) {
          const xMin =
            trackCx < 0
              ? Math.floor(scanW * 0.2)
              : Math.max(0, Math.floor(trackCx - scanW * 0.12));
          const xMax =
            trackCx < 0
              ? Math.floor(scanW * 0.8)
              : Math.min(scanW - 1, Math.ceil(trackCx + scanW * 0.12));
          const run = findBestSkinRun(y, xMin, xMax);
          if (!run) {
            if (faceRows.length >= 6) break;
            continue;
          }

          if (trackCx < 0) {
            // Check for dark hair or contrast above the forehead seed so curtains/walls are ignored
            let darkAbove = 0;
            for (let dy = 1; dy <= 5; dy++) {
              const py = Math.max(0, y - dy);
              const px = Math.round(run.cx);
              const i = (py * scanW + px) * 4;
              const lum = 0.299 * sData[i] + 0.587 * sData[i + 1] + 0.114 * sData[i + 2];
              if (lum < 85) darkAbove++;
            }
            if (darkAbove === 0 && y < Math.floor(scanH * 0.35)) continue;
            trackCx = run.cx;
            avgSpan = run.span;
            faceRows.push({ y, ...run });
          } else {
            // Stop immediately when shoulders flare wider than the face
            if (faceRows.length >= 7 && run.span > avgSpan * 1.42) {
              break;
            }
            if (faceRows.length >= 19) break;
            trackCx = 0.75 * trackCx + 0.25 * run.cx;
            avgSpan = (avgSpan * faceRows.length + run.span) / (faceRows.length + 1);
            faceRows.push({ y, ...run });
          }
        }

        let realFaceCx = img.width * 0.5;
        let realFaceCy = img.height * 0.32;
        let realFaceW = Math.min(img.width, img.height) * 0.42;
        let realFaceH = realFaceW;
        let headTiltRad = 0;
        let hasFullBodyOutfitBelow = false;

        if (faceRows.length >= 6) {
          const minY = faceRows[0].y;
          const maxY = faceRows[faceRows.length - 1].y;
          const meanCx = faceRows.reduce((s, r) => s + r.cx, 0) / faceRows.length;
          const maxFaceSpan = Math.max(...faceRows.map((r) => r.span));

          realFaceCx = (meanCx / scanW) * img.width;
          realFaceCy = (((minY + maxY) * 0.5) / scanH) * img.height;
          realFaceW = (maxFaceSpan / scanW) * img.width;
          realFaceH = ((maxY - minY + 1) / scanH) * img.height;

          // Estimate head tilt from top face rows vs bottom face rows so tilted heads are automatically leveled!
          const topCx =
            faceRows.slice(0, 4).reduce((s, r) => s + r.cx, 0) / Math.min(4, faceRows.length);
          const botCx =
            faceRows.slice(-4).reduce((s, r) => s + r.cx, 0) / Math.min(4, faceRows.length);
          const dxPx = ((topCx - botCx) / scanW) * img.width;
          const dyPx = Math.max(12, realFaceH * 0.75);
          headTiltRad = Math.max(-0.32, Math.min(0.32, Math.atan2(dxPx, dyPx)));

          // Check if image has torso/clothes below the chin
          const chinPxY = (maxY / scanH) * img.height;
          hasFullBodyOutfitBelow = chinPxY + realFaceH * 2.1 < img.height;
        }

        // 3. Render 256x256 Leveled & Centered Real Face Texture
        const faceSize = 256;
        const faceCanvas = document.createElement('canvas');
        faceCanvas.width = faceSize;
        faceCanvas.height = faceSize;
        const faceCtx = faceCanvas.getContext('2d')!;
        const cropSpan = Math.max(realFaceW, realFaceH) * 1.16;

        faceCtx.fillStyle = '#f5d6c3';
        faceCtx.fillRect(0, 0, faceSize, faceSize);
        faceCtx.save();
        faceCtx.translate(faceSize * 0.5, faceSize * 0.5);
        faceCtx.rotate(-headTiltRad);
        const scaleToFace = faceSize / Math.max(16, cropSpan);
        faceCtx.scale(scaleToFace, scaleToFace);
        faceCtx.drawImage(img, -realFaceCx, -realFaceCy);
        faceCtx.restore();

        const sampledSkinHex = sampleFaceSkinColorFromCanvas(faceCanvas, '#f5d6c3');
        const facePhotoUrl = faceCanvas.toDataURL('image/png');

        // 4. If the photo includes the person's torso/outfit below the face, extract the Real Outfit Texture!
        let outfitPhotoUrl: string | undefined;
        let sampledOutfitHex: string | undefined;

        if (hasFullBodyOutfitBelow) {
          const outSize = 256;
          const outCanvas = document.createElement('canvas');
          outCanvas.width = outSize;
          outCanvas.height = outSize;
          const outCtx = outCanvas.getContext('2d')!;

          const outfitTopY = realFaceCy + realFaceH * 1.15;
          const outfitBotY = Math.min(img.height * 0.76, realFaceCy + realFaceH * 3.85);
          const outfitH = Math.max(32, outfitBotY - outfitTopY);
          const outfitW = Math.min(img.width * 0.42, Math.max(28, realFaceW * 1.15));
          const outfitLeftX = Math.max(
            0,
            Math.min(img.width - outfitW, realFaceCx - outfitW * 0.45)
          );

          outCtx.drawImage(
            img,
            outfitLeftX,
            outfitTopY,
            outfitW,
            outfitH,
            0,
            0,
            outSize,
            outSize
          );

          sampledOutfitHex = sampleAverageCanvasColorHex(outCanvas, '#949599');
          outfitPhotoUrl = outCanvas.toDataURL('image/png');
        }

        resolve({
          facePhotoUrl,
          outfitPhotoUrl,
          fullPhotoUrl,
          sampledSkinHex,
          sampledOutfitHex,
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// Backward-compatible helper that returns just the facePhotoUrl
export async function processUploadedFacePhoto(file: File): Promise<string> {
  const res = await processUploadedAvatarPhoto(file);
  return res.facePhotoUrl;
}

// Dedicated outfit photo uploader: extracts a clean 256x256 fabric/clothes texture from any uploaded outfit photo
export function processUploadedOutfitPhoto(
  file: File
): Promise<{ outfitPhotoUrl: string; sampledOutfitHex: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read outfit image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid outfit image'));
      img.onload = () => {
        const outSize = 256;
        const canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d')!;
        // Crop center 55% of the image so background edges are excluded
        const sx = img.width * 0.225;
        const sy = img.height * 0.2;
        const sw = img.width * 0.55;
        const sh = img.height * 0.6;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outSize, outSize);
        const sampledOutfitHex = sampleAverageCanvasColorHex(canvas, '#949599');
        resolve({
          outfitPhotoUrl: canvas.toDataURL('image/png'),
          sampledOutfitHex,
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function sampleFaceSkinColorFromCanvas(
  canvas: HTMLCanvasElement,
  fallbackHex = '#f5d6c3'
): string {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallbackHex;
    const w = canvas.width;
    const h = canvas.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;

    for (let y = Math.floor(h * 0.22); y <= Math.floor(h * 0.78); y += 2) {
      for (let x = Math.floor(w * 0.25); x <= Math.floor(w * 0.75); x += 2) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum >= 130 && lum <= 246 && r > g + 6 && g >= b - 4 && r - b >= 15 && r - g < 70) {
          rSum += r;
          gSum += g;
          bSum += b;
          count++;
        }
      }
    }
    if (count < 10) return fallbackHex;
    return rgbToHex(
      Math.min(246, Math.max(175, rSum / count)),
      Math.min(220, Math.max(135, gSum / count)),
      Math.min(200, Math.max(112, bSum / count))
    );
  } catch {
    return fallbackHex;
  }
}

function sampleAverageCanvasColorHex(
  canvas: HTMLCanvasElement,
  fallbackHex = '#949599'
): string {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallbackHex;
    const w = canvas.width;
    const h = canvas.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let y = Math.floor(h * 0.2); y <= Math.floor(h * 0.8); y += 3) {
      for (let x = Math.floor(w * 0.2); x <= Math.floor(w * 0.8); x += 3) {
        const i = (y * w + x) * 4;
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        count++;
      }
    }
    if (count === 0) return fallbackHex;
    return rgbToHex(rSum / count, gSum / count, bSum / count);
  } catch {
    return fallbackHex;
  }
}

function sampleFaceSkinColor(img: HTMLImageElement, fallbackHex = '#f5d6c3'): string {
  try {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) return fallbackHex;
    ctx.drawImage(img, 0, 0, 64, 64);
    return sampleFaceSkinColorFromCanvas(c, fallbackHex);
  } catch {
    return fallbackHex;
  }
}

export interface CustomizeAvatarOptions {
  shirtColor: string;
  hairColor?: string;
  skinTone?: string;
  facePhotoUrl?: string;
  outfitPhotoUrl?: string;
  fullPhotoUrl?: string;
  faceZoom?: number;
  faceOffsetY?: number;
  faceShape?: AvatarFaceShape;
  hairStyle?: AvatarHairStyle;
  outfitStyle?: AvatarOutfitStyle;
  bodyShape?: AvatarBodyShape;
  lipColor?: string;
  showGlasses?: boolean;
  showEarrings?: boolean;
  isFemale?: boolean;
  maxAnisotropy?: number;
}

// CRITICAL: Clone mesh.geometry per avatar instance AND de-interleave POSITION, NORMAL, and UV from InterleavedBufferAttribute
// into standalone Float32 BufferAttributes without touching JOINTS_0 (skinIndex) or WEIGHTS_0!
function ensureStandaloneGeometry(mesh: THREE.Mesh): THREE.BufferGeometry | null {
  const srcGeom = mesh.geometry as THREE.BufferGeometry | undefined;
  if (!srcGeom) return null;

  if (!mesh.userData.hasStandaloneGeometry) {
    const newGeom = srcGeom.clone();
    const posAttr = srcGeom.attributes.position;
    if (posAttr) {
      const posArr = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        posArr[i * 3] = posAttr.getX(i);
        posArr[i * 3 + 1] = posAttr.getY(i);
        posArr[i * 3 + 2] = posAttr.getZ(i);
      }
      newGeom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      newGeom.userData.origPositions = new Float32Array(posArr);

      // Extract 'eyesClosed' morph delta safely via getX/getY/getZ so we can close eye holes when a real face photo is active
      const dict = (mesh as any).morphTargetDictionary as Record<string, number> | undefined;
      const morphPos = srcGeom.morphAttributes?.position;
      if (dict && morphPos && typeof dict.eyesClosed === 'number' && morphPos[dict.eyesClosed]) {
        const ecAttr = morphPos[dict.eyesClosed];
        const ecDelta = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          ecDelta[i * 3] = ecAttr.getX(i);
          ecDelta[i * 3 + 1] = ecAttr.getY(i);
          ecDelta[i * 3 + 2] = ecAttr.getZ(i);
        }
        newGeom.userData.eyesClosedDelta = ecDelta;
      }
      if (dict && !mesh.userData.origMorphDict) {
        mesh.userData.origMorphDict = { ...dict };
      }
    }

    const normAttr = srcGeom.attributes.normal;
    if (normAttr) {
      const normArr = new Float32Array(normAttr.count * 3);
      for (let i = 0; i < normAttr.count; i++) {
        normArr[i * 3] = normAttr.getX(i);
        normArr[i * 3 + 1] = normAttr.getY(i);
        normArr[i * 3 + 2] = normAttr.getZ(i);
      }
      newGeom.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
      newGeom.userData.origNormals = new Float32Array(normArr);
    }

    const uvAttr = srcGeom.attributes.uv;
    if (uvAttr) {
      const uvArr = new Float32Array(uvAttr.count * 2);
      for (let i = 0; i < uvAttr.count; i++) {
        uvArr[i * 2] = uvAttr.getX(i);
        uvArr[i * 2 + 1] = uvAttr.getY(i);
      }
      newGeom.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      newGeom.userData.origUVs = new Float32Array(uvArr);
    }

    mesh.geometry = newGeom;
    mesh.userData.hasStandaloneGeometry = true;
  }

  return mesh.geometry as THREE.BufferGeometry;
}

// Sculpt 3D face proportions AND when hasRealFacePhoto is true, close eye sockets into a smooth 3D facial surface
// with continuous Planar Frontal UVs so the real person's eyes, nose, and lips map with 100% geometric accuracy!
function applyFaceShapeAndPhotoUVGeometry(
  headMesh: THREE.Mesh,
  faceShape: AvatarFaceShape,
  hasRealFacePhoto: boolean
): void {
  const geom = ensureStandaloneGeometry(headMesh);
  if (!geom) return;
  const posAttr = geom.attributes.position as THREE.BufferAttribute | undefined;
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute | undefined;
  const origPos = geom.userData.origPositions as Float32Array | undefined;
  const origUVs = geom.userData.origUVs as Float32Array | undefined;
  const ecDelta = geom.userData.eyesClosedDelta as Float32Array | undefined;
  if (!posAttr || !origPos) return;

  const posArr = posAttr.array as Float32Array;
  const uvArr = uvAttr ? (uvAttr.array as Float32Array) : null;

  // Manage blink morph dictionary so TalkingHead doesn't double-blink closed eyelids when real face photo is active
  const origDict = headMesh.userData.origMorphDict as Record<string, number> | undefined;
  if (origDict) {
    if (hasRealFacePhoto) {
      const clonedDict = { ...origDict };
      const influences = (headMesh as any).morphTargetInfluences as number[] | undefined;
      for (const blinkKey of ['eyeBlinkLeft', 'eyeBlinkRight', 'eyesClosed']) {
        const bIdx = clonedDict[blinkKey];
        if (typeof bIdx === 'number' && influences && bIdx < influences.length) {
          influences[bIdx] = 0;
        }
        delete clonedDict[blinkKey];
      }
      (headMesh as any).morphTargetDictionary = clonedDict;
    } else {
      (headMesh as any).morphTargetDictionary = { ...origDict };
    }
  }

  for (let i = 0; i < posAttr.count; i++) {
    const idx = i * 3;
    let ox = origPos[idx];
    let oy = origPos[idx + 1];
    let oz = origPos[idx + 2];

    // If a real face photo is active, seal the open eye holes using the built-in eyesClosed morph delta
    if (hasRealFacePhoto && ecDelta) {
      ox += ecDelta[idx];
      oy += ecDelta[idx + 1];
      oz += ecDelta[idx + 2];
    }

    let nx = ox;
    const ny = oy;
    let nz = oz;

    if (faceShape !== 'natural' && oy >= 1.46 && oy <= 1.66 && oz > -0.04) {
      const jawW = Math.exp(-Math.pow((oy - 1.535) / 0.055, 2));
      const cheekW = Math.exp(-Math.pow((oy - 1.575) / 0.045, 2));

      if (faceShape === 'oval_slim') {
        nx *= 1 - 0.11 * jawW - 0.05 * cheekW;
        if (oy < 1.53) {
          nz *= 1 - 0.04 * jawW;
        }
      } else if (faceShape === 'sculpted') {
        nx *= 1 - 0.15 * jawW + 0.04 * cheekW;
      } else if (faceShape === 'round') {
        nx *= 1 + 0.1 * jawW + 0.08 * cheekW;
      }
    }

    posArr[idx] = nx;
    posArr[idx + 1] = ny;
    posArr[idx + 2] = nz;

    // Continuous Planar Frontal UVs when real face photo is active (zero seam triangles, 100% landmark alignment)
    if (uvArr && origUVs) {
      if (hasRealFacePhoto) {
        const u = Math.max(0.02, Math.min(0.98, 0.5 + ox / 0.175));
        const frontV = Math.max(0.02, Math.min(0.76, (1.743 - oy) / 0.311));
        const backFactor = Math.max(0, Math.min(1, (0.035 - oz) / 0.055));
        const v = frontV * (1 - backFactor) + 0.92 * backFactor;
        uvArr[i * 2] = u;
        uvArr[i * 2 + 1] = v;
      } else {
        uvArr[i * 2] = origUVs[i * 2];
        uvArr[i * 2 + 1] = origUVs[i * 2 + 1];
      }
    }
  }

  posAttr.needsUpdate = true;
  if (uvAttr) uvAttr.needsUpdate = true;
}

// Build 1024x1024 head texture:
// - When faceImg is present on Wolf3D_Head (with Planar Frontal UVs), maps the real face photo at 98% clarity
//   directly onto the frontal face oval while keeping the sleek pulled-back hair scalp and clean skin margins!
function buildEnhancedHeadTexture(
  baseMap: THREE.Texture | null | undefined,
  faceImg: HTMLImageElement | null,
  isWolf3DHead: boolean,
  options: {
    skinHex: string;
    hairHex: string;
    lipHex: string;
    hairStyle: AvatarHairStyle;
    isFemale: boolean;
    faceZoom: number;
    faceOffsetY: number;
    maxAnisotropy: number;
  }
): THREE.CanvasTexture {
  const texSize = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = texSize;
  canvas.height = texSize;
  const ctx = canvas.getContext('2d')!;

  const { skinHex, hairHex, lipHex, hairStyle, isFemale, faceZoom, faceOffsetY, maxAnisotropy } = options;

  // 1. Base skin layer
  if (isWolf3DHead && faceImg) {
    // Pure, even porcelain/natural skin tone base for planar frontal UV mapping (v > 0.80 is used by sides/neck/back)
    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, texSize, texSize);
  } else {
    const baseImage = baseMap?.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
    if (baseImage) {
      ctx.drawImage(baseImage as any, 0, 0, texSize, texSize);
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = skinHex;
      ctx.fillRect(0, 0, texSize, texSize);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = skinHex;
      ctx.fillRect(0, 0, texSize, texSize);
      ctx.restore();
    } else {
      ctx.fillStyle = skinHex;
      ctx.fillRect(0, 0, texSize, texSize);
    }
  }

  // 2. Project the REAL FACE PHOTOGRAPH with exact landmark alignment
  if (faceImg) {
    const zoom = Math.max(0.75, Math.min(1.65, faceZoom || 1.0));
    const offsetY = Math.max(-0.12, Math.min(0.12, faceOffsetY || 0.0));

    // With Planar Frontal UVs on Wolf3D_Head:
    // 3D Eyes are at v=0.370, 3D Nose at v=0.479, 3D Lips at v=0.576, 3D Chin at v=0.711
    const baseRect = isWolf3DHead
      ? {
          cx: 0.5 * texSize,
          cy: (0.436 + offsetY) * texSize,
          w: 0.76 * texSize * zoom,
          h: 0.557 * texSize * zoom,
        }
      : {
          cx: 0.5 * texSize,
          cy: (0.415 + offsetY) * texSize,
          w: 0.38 * texSize * zoom,
          h: 0.44 * texSize * zoom,
        };

    const patch = document.createElement('canvas');
    patch.width = texSize;
    patch.height = texSize;
    const pCtx = patch.getContext('2d')!;

    const drawX = Math.round(baseRect.cx - baseRect.w / 2);
    const drawY = Math.round(baseRect.cy - baseRect.h / 2);
    const drawW = Math.round(baseRect.w);
    const drawH = Math.round(baseRect.h);

    pCtx.drawImage(faceImg, drawX, drawY, drawW, drawH);

    // Smooth elliptical facial feathering:
    // - Keeps the entire real face (eyebrows, real eyes, nose, cheeks, real lips) at 98% crisp opacity
    // - Rejects background/hair pixels outside the cheek/jawline perimeter so cheeks stay 100% clean
    try {
      const safeX = Math.max(0, drawX);
      const safeY = Math.max(0, drawY);
      const safeW = Math.min(texSize - safeX, drawW);
      const safeH = Math.min(texSize - safeY, drawH);
      const imgData = pCtx.getImageData(safeX, safeY, safeW, safeH);
      const px = imgData.data;

      for (let py = 0; py < safeH; py++) {
        const ny = (safeY + py - baseRect.cy) / (baseRect.h * 0.5);
        for (let pxIdx = 0; pxIdx < safeW; pxIdx++) {
          const nx = (safeX + pxIdx - baseRect.cx) / (baseRect.w * 0.5);
          // Taper slightly narrower toward the lower jawline (ny > 0.2) to match human jaw contour
          const jawTaper = ny > 0.15 ? Math.max(0.62, 0.92 - (ny - 0.15) * 0.35) : 0.92;
          const distSq = (nx / jawTaper) * (nx / jawTaper) + (ny / 0.96) * (ny / 0.96);
          const i = (py * safeW + pxIdx) * 4;

          if (distSq >= 1.0) {
            px[i + 3] = 0;
            continue;
          }

          const r = px[i];
          const g = px[i + 1];
          const b = px[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          // Core facial features zone (eyebrows, eyes, nose, mouth, inner cheeks)
          const inCoreFeatures = Math.abs(nx) < 0.64 && ny >= -0.62 && ny <= 0.62;
          if (!inCoreFeatures && (lum < 102 || r < b)) {
            px[i + 3] = 0;
            continue;
          }

          const smoothEdge =
            distSq < 0.55 ? 1.0 : Math.pow(Math.max(0, (1 - distSq) / 0.45), 1.25);
          const alphaFactor = inCoreFeatures
            ? 0.98
            : 0.85 * Math.min(1, Math.max(0, (lum - 95) / 55));
          px[i + 3] = Math.round(255 * smoothEdge * alphaFactor);
        }
      }
      pCtx.putImageData(imgData, safeX, safeY);
      ctx.drawImage(patch, 0, 0);
    } catch {
      // Ignore cross-origin pixel read errors
    }
  }

  // 3. Sleek Pulled-Back Hairline & Center Part on Upper Scalp UV (v < 0.215)
  if (isWolf3DHead) {
    if (hairStyle === 'bun') {
      ctx.save();
      const scalpGrad = ctx.createLinearGradient(0, 0, 0, 0.22 * texSize);
      scalpGrad.addColorStop(0.0, hairHex);
      scalpGrad.addColorStop(0.76, hairHex);
      scalpGrad.addColorStop(0.92, 'rgba(20, 17, 16, 0.45)');
      scalpGrad.addColorStop(1.0, 'rgba(20, 17, 16, 0.0)');

      ctx.fillStyle = scalpGrad;
      ctx.beginPath();
      ctx.moveTo(0.12 * texSize, 0);
      ctx.lineTo(0.88 * texSize, 0);
      ctx.lineTo(0.88 * texSize, 0.235 * texSize);
      ctx.bezierCurveTo(
        0.74 * texSize,
        0.23 * texSize,
        0.64 * texSize,
        0.175 * texSize,
        0.502 * texSize,
        0.184 * texSize
      );
      ctx.bezierCurveTo(
        0.36 * texSize,
        0.175 * texSize,
        0.26 * texSize,
        0.23 * texSize,
        0.12 * texSize,
        0.235 * texSize
      );
      ctx.closePath();
      ctx.fill();

      // Center part line (فرق وسطي واضح)
      const partGrad = ctx.createLinearGradient(0, 0.04 * texSize, 0, 0.185 * texSize);
      partGrad.addColorStop(0.0, 'rgba(245, 214, 195, 0.25)');
      partGrad.addColorStop(0.5, 'rgba(245, 214, 195, 0.88)');
      partGrad.addColorStop(1.0, 'rgba(245, 214, 195, 0.96)');
      ctx.strokeStyle = partGrad;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(0.5 * texSize, 0.04 * texSize);
      ctx.lineTo(0.5 * texSize, 0.184 * texSize);
      ctx.stroke();
      ctx.restore();
    }

    // Only draw procedural eyebrows/eyeliner/lipstick when NO real face photo is active
    // (When faceImg IS active, we show the real photo's actual eyes, eyebrows, and red lips untouched!)
    if (isFemale && !faceImg) {
      ctx.save();
      ctx.fillStyle = hairHex === '#c89d54' ? '#5c4028' : '#1c1512';
      ctx.globalAlpha = 0.86;

      ctx.beginPath();
      ctx.moveTo(0.468 * texSize, 0.272 * texSize);
      ctx.quadraticCurveTo(0.412 * texSize, 0.25 * texSize, 0.362 * texSize, 0.268 * texSize);
      ctx.quadraticCurveTo(0.412 * texSize, 0.261 * texSize, 0.468 * texSize, 0.279 * texSize);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0.532 * texSize, 0.272 * texSize);
      ctx.quadraticCurveTo(0.588 * texSize, 0.25 * texSize, 0.638 * texSize, 0.268 * texSize);
      ctx.quadraticCurveTo(0.588 * texSize, 0.261 * texSize, 0.532 * texSize, 0.279 * texSize);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#141010';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.82;

      ctx.beginPath();
      ctx.moveTo(0.442 * texSize, 0.31 * texSize);
      ctx.quadraticCurveTo(0.411 * texSize, 0.296 * texSize, 0.376 * texSize, 0.307 * texSize);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0.558 * texSize, 0.31 * texSize);
      ctx.quadraticCurveTo(0.589 * texSize, 0.296 * texSize, 0.624 * texSize, 0.307 * texSize);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = lipHex || '#d91b26';
      ctx.globalAlpha = 0.92;

      ctx.beginPath();
      ctx.moveTo(0.442 * texSize, 0.486 * texSize);
      ctx.quadraticCurveTo(0.468 * texSize, 0.454 * texSize, 0.488 * texSize, 0.456 * texSize);
      ctx.lineTo(0.5 * texSize, 0.463 * texSize);
      ctx.lineTo(0.512 * texSize, 0.456 * texSize);
      ctx.quadraticCurveTo(0.532 * texSize, 0.454 * texSize, 0.558 * texSize, 0.486 * texSize);
      ctx.quadraticCurveTo(0.5 * texSize, 0.489 * texSize, 0.442 * texSize, 0.486 * texSize);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0.444 * texSize, 0.486 * texSize);
      ctx.quadraticCurveTo(0.5 * texSize, 0.489 * texSize, 0.556 * texSize, 0.486 * texSize);
      ctx.bezierCurveTo(
        0.544 * texSize,
        0.521 * texSize,
        0.456 * texSize,
        0.521 * texSize,
        0.444 * texSize,
        0.486 * texSize
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  return texture;
}

// Build a high-resolution 1024x1024 Planar Frontal Texture for Wolf3D_Outfit_Top and Wolf3D_Outfit_Bottom:
// - Maps the REAL OUTFIT PHOTOGRAPH (`outfitImg`, e.g. `/avatars/real_outfit_79.png` or uploaded dress/clothes)
//   directly onto the fitted spaghetti-strap mini-dress silhouette, while bare arms, shoulders, and legs stay smooth skin tone!
function buildRealOutfitAndSkinTexture(
  outfitImg: HTMLImageElement | null,
  skinHex: string,
  shirtHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const texSize = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = texSize;
  canvas.height = texSize;
  const ctx = canvas.getContext('2d')!;

  // 1. Fill background with smooth natural skin tone (for bare arms u < 0.14 or u > 0.86, shoulders, and lower legs v > 0.60)
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, texSize, texSize);

  // 2. Define exact 1024x1024 clipping path of the sleeveless spaghetti-strap mini-dress
  // Planar UV formulas on Wolf3D_Outfit_Top / Wolf3D_Outfit_Bottom:
  // u = 0.5 + ox / 0.38   (torso |ox| <= 0.136 -> u in [0.142 .. 0.858])
  // v = (1.50 - oy) / 1.30 (straps top oy=1.472 -> v=0.021, scoop neck oy=1.345 -> v=0.119, hem oy=0.722 -> v=0.598)
  const uLeft = Math.round(0.14 * texSize);
  const uRight = Math.round(0.86 * texSize);
  const vStrapTop = Math.round(0.02 * texSize);
  const vStrapBase = Math.round(0.095 * texSize);
  const vScoopCenter = Math.round(0.122 * texSize);
  const vHem = Math.round(0.598 * texSize);

  // Right-side strap (ox in [-0.092 .. -0.066] -> u in [0.258 .. 0.326])
  const rStrapL = Math.round(0.258 * texSize);
  const rStrapR = Math.round(0.326 * texSize);
  // Left-side strap (ox in [+0.066 .. +0.092] -> u in [0.674 .. 0.742])
  const lStrapL = Math.round(0.674 * texSize);
  const lStrapR = Math.round(0.742 * texSize);

  ctx.save();
  ctx.beginPath();
  // Start at outer right torso underarm
  ctx.moveTo(uLeft, vStrapBase + 14);
  ctx.lineTo(rStrapL, vStrapBase);
  ctx.lineTo(rStrapL, vStrapTop);
  ctx.lineTo(rStrapR, vStrapTop);
  ctx.lineTo(rStrapR, vStrapBase);
  // Smooth scoop neckline across chest
  ctx.quadraticCurveTo(0.5 * texSize, vScoopCenter + 16, lStrapL, vStrapBase);
  ctx.lineTo(lStrapL, vStrapTop);
  ctx.lineTo(lStrapR, vStrapTop);
  ctx.lineTo(lStrapR, vStrapBase);
  ctx.lineTo(uRight, vStrapBase + 14);
  // Down left side of dress to mini-skirt hem
  ctx.lineTo(uRight, vHem);
  // Gently curved mini-dress hem
  ctx.quadraticCurveTo(0.5 * texSize, vHem + 10, uLeft, vHem);
  ctx.closePath();
  ctx.clip();

  const dressW = uRight - uLeft;
  const dressH = vHem - vStrapTop;

  if (outfitImg) {
    // Draw the REAL OUTFIT PHOTOGRAPH (real grey ribbed fabric, folds, seams, and natural shading!)
    ctx.drawImage(outfitImg, uLeft, vStrapTop, dressW, dressH);

    // If user picked a custom dress color different from the photo's natural heather grey (#9ca3af / #949599), tint the real fabric!
    const normHex = (shirtHex || '#9ca3af').toLowerCase();
    if (normHex !== '#9ca3af' && normHex !== '#949599' && normHex !== '#9ea3a8') {
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = shirtHex;
      ctx.fillRect(uLeft, vStrapTop, dressW, dressH);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = shirtHex;
      ctx.fillRect(uLeft, vStrapTop, dressW, dressH);
      ctx.restore();
    }
  } else {
    // Procedural ribbed knit dress fallback
    ctx.fillStyle = shirtHex || '#9ca3af';
    ctx.fillRect(uLeft, vStrapTop, dressW, dressH);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    for (let x = uLeft; x < uRight; x += 6) {
      ctx.fillRect(x, vStrapTop, 2, dressH);
    }
  }

  // Subtle 3D cylindrical side-shading along left & right edges of the dress so it wraps naturally around the waist/hips
  const sideGrad = ctx.createLinearGradient(uLeft, 0, uRight, 0);
  sideGrad.addColorStop(0.0, 'rgba(15, 23, 42, 0.22)');
  sideGrad.addColorStop(0.18, 'rgba(15, 23, 42, 0.0)');
  sideGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  sideGrad.addColorStop(0.82, 'rgba(15, 23, 42, 0.0)');
  sideGrad.addColorStop(1.0, 'rgba(15, 23, 42, 0.22)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(uLeft, vStrapTop, dressW, dressH);

  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function applyHairStyleGeometry(hairMesh: THREE.Mesh, hairStyle: AvatarHairStyle): void {
  const geom = ensureStandaloneGeometry(hairMesh);
  if (!geom) return;
  const posAttr = geom.attributes.position as THREE.BufferAttribute | undefined;
  const orig = geom.userData.origPositions as Float32Array | undefined;
  if (!posAttr || !orig) return;

  const arr = posAttr.array as Float32Array;

  if (hairStyle !== 'bun') {
    arr.set(orig);
    posAttr.needsUpdate = true;
    geom.computeVertexNormals();
    return;
  }

  const headCenterY = 1.635;
  const headCenterZ = -0.018;
  const bunCenterX = 0.0;
  const bunCenterY = 1.615;
  const bunCenterZ = -0.092;

  for (let i = 0; i < posAttr.count; i++) {
    const idx = i * 3;
    const ox = orig[idx];
    const oy = orig[idx + 1];
    const oz = orig[idx + 2];

    if (oy < 1.595) {
      const t = Math.min(1, (1.595 - oy) / 0.22);
      const angle = Math.atan2(ox, oz - headCenterZ);
      const targetX = bunCenterX + Math.sin(angle) * 0.036 * (1 - 0.35 * t);
      const targetY = bunCenterY + Math.cos(t * Math.PI) * 0.032;
      const targetZ = bunCenterZ - Math.sin(t * Math.PI) * 0.028;

      const blend = Math.min(1, 0.72 + t * 0.28);
      arr[idx] = ox * (1 - blend) + targetX * blend;
      arr[idx + 1] = oy * (1 - blend) + targetY * blend;
      arr[idx + 2] = oz * (1 - blend) + targetZ * blend;
    } else {
      const dx = ox;
      let dy = oy - headCenterY;
      let dz = oz - headCenterZ;

      if (oz > 0.005) {
        dz = -Math.abs(dz) * 0.65 - 0.015;
        dy = Math.max(0.025, dy * 0.85);
      }

      const r = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
      const sleekRadius = Math.min(r, 0.082);
      const scale = sleekRadius / r;

      arr[idx] = dx * scale * 0.9;
      arr[idx + 1] = headCenterY + dy * scale * 0.94;
      arr[idx + 2] = headCenterZ + dz * scale;
    }
  }

  posAttr.needsUpdate = true;
  geom.computeVertexNormals();
}

function syncSilverHoopEarrings(root: THREE.Object3D, showEarrings: boolean): void {
  let headBone: THREE.Object3D | null = null;
  root.traverse((child: any) => {
    if (!headBone && child.isBone && (child.name === 'Head' || /head$/i.test(child.name || ''))) {
      headBone = child;
    }
  });
  if (!headBone) return;

  const existing = (headBone as THREE.Object3D).getObjectByName('AlaaSilverHoopEarrings');
  if (!showEarrings) {
    if (existing) existing.visible = false;
    return;
  }

  if (existing) {
    existing.visible = true;
    return;
  }

  const group = new THREE.Group();
  group.name = 'AlaaSilverHoopEarrings';

  const hoopGeo = new THREE.TorusGeometry(0.014, 0.0019, 12, 28);
  const silverMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f1f5f9'),
    metalness: 0.88,
    roughness: 0.18,
  });

  const leftHoop = new THREE.Mesh(hoopGeo, silverMat);
  leftHoop.position.set(0.084, 0.029, -0.004);
  leftHoop.rotation.y = Math.PI * 0.46;

  const rightHoop = new THREE.Mesh(hoopGeo, silverMat);
  rightHoop.position.set(-0.084, 0.029, -0.004);
  rightHoop.rotation.y = -Math.PI * 0.46;

  group.add(leftHoop, rightHoop);
  (headBone as THREE.Object3D).add(group);
}

// Sculpt feminine hourglass body proportions AND assign continuous Planar Frontal UVs for the 1024x1024 Real Outfit Texture
function applyBodySculptAndOutfitGeometry(
  mesh: THREE.Mesh,
  part: 'top' | 'bottom',
  outfitStyle: AvatarOutfitStyle,
  bodyShape: AvatarBodyShape
): void {
  const geom = ensureStandaloneGeometry(mesh);
  if (!geom) return;
  const posAttr = geom.attributes.position as THREE.BufferAttribute | undefined;
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute | undefined;
  const orig = geom.userData.origPositions as Float32Array | undefined;
  const origNorm = (geom.userData.origNormals as Float32Array | undefined) || null;
  const origUVs = (geom.userData.origUVs as Float32Array | undefined) || null;
  if (!posAttr || !orig) return;

  const arr = posAttr.array as Float32Array;
  const uvArr = uvAttr ? (uvAttr.array as Float32Array) : null;
  const isSlim = bodyShape === 'slim_feminine' || outfitStyle === 'dress';
  const isAthletic = bodyShape === 'athletic';
  const isDress = outfitStyle === 'dress';

  for (let i = 0; i < posAttr.count; i++) {
    const idx = i * 3;
    const ox = orig[idx];
    const oy = orig[idx + 1];
    const oz = orig[idx + 2];
    const absX = Math.abs(ox);

    let nx = ox;
    let ny = oy;
    let nz = oz;

    if (isSlim) {
      if (part === 'top') {
        if (absX < 0.155 && oy < 1.28) {
          const waistW = Math.exp(-Math.pow((oy - 1.155) / 0.085, 2));
          nx *= 1 - 0.19 * waistW;
          nz *= 1 - 0.13 * waistW;
        }
        if (absX < 0.135 && oy >= 1.24 && oy <= 1.38 && oz > 0) {
          const bustW = Math.exp(-Math.pow((oy - 1.305) / 0.048, 2));
          nz += 0.008 * bustW;
        }
        if (absX > 0.138 && origNorm) {
          const slimAmt = isDress ? 0.0058 : 0.0035;
          nx -= origNorm[idx] * slimAmt;
          ny -= origNorm[idx + 1] * slimAmt;
          nz -= origNorm[idx + 2] * slimAmt;
        }
      } else if (part === 'bottom') {
        if (oy > 1.05) {
          const waistW = Math.exp(-Math.pow((oy - 1.145) / 0.085, 2));
          nx *= 1 - 0.18 * waistW;
          nz *= 1 - 0.12 * waistW;
        }
        const hipW = Math.exp(-Math.pow((oy - 0.955) / 0.085, 2));
        nx *= 1 + 0.085 * hipW;
        if (oz < 0) {
          nz *= 1 + 0.065 * hipW;
        }

        if (isDress) {
          if (oy >= 0.715 && oy <= 0.91 && absX < 0.072) {
            const skirtBridge = Math.sin(((oy - 0.715) / 0.195) * Math.PI);
            nx *= 1 - 0.38 * skirtBridge;
          } else if (oy < 0.715 && origNorm) {
            const legSlim = 0.0055;
            nx -= origNorm[idx] * legSlim;
            nz -= origNorm[idx + 2] * legSlim;
          }
        }
      }
    } else if (isAthletic && part === 'top') {
      if (oy > 1.26) {
        nx *= 1.06;
        nz *= 1.04;
      }
    }

    arr[idx] = nx;
    arr[idx + 1] = ny;
    arr[idx + 2] = nz;

    if (uvArr && origUVs) {
      if (isDress) {
        const u = Math.max(0.01, Math.min(0.99, 0.5 + ox / 0.38));
        const v = Math.max(0.01, Math.min(0.99, (1.5 - oy) / 1.3));
        uvArr[i * 2] = u;
        uvArr[i * 2 + 1] = v;
      } else {
        uvArr[i * 2] = origUVs[i * 2];
        uvArr[i * 2 + 1] = origUVs[i * 2 + 1];
      }
    }
  }

  posAttr.needsUpdate = true;
  if (uvAttr) uvAttr.needsUpdate = true;
  geom.computeVertexNormals();
}

export async function applyAvatarAppearanceAndFacePhoto(
  root: THREE.Object3D,
  options: CustomizeAvatarOptions
): Promise<void> {
  const {
    shirtColor,
    hairColor,
    skinTone,
    facePhotoUrl,
    outfitPhotoUrl,
    faceZoom = 1.0,
    faceOffsetY = 0.0,
    maxAnisotropy = 4,
  } = options;

  let hasWolf3DHead = false;
  root.traverse((obj: any) => {
    if (obj.isMesh && String(obj.name || '').toLowerCase() === 'wolf3d_head') {
      hasWolf3DHead = true;
    }
  });

  const isFemale = options.isFemale ?? hasWolf3DHead;
  const faceShape: AvatarFaceShape = options.faceShape || (isFemale ? 'oval_slim' : 'natural');
  const hairStyle: AvatarHairStyle = options.hairStyle || (isFemale ? 'bun' : 'down');
  const outfitStyle: AvatarOutfitStyle = options.outfitStyle || (isFemale ? 'dress' : 'formal');
  const bodyShape: AvatarBodyShape = options.bodyShape || (isFemale ? 'slim_feminine' : 'standard');
  const lipColor = options.lipColor || '#d91b26';
  const showGlasses = Boolean(options.showGlasses);
  const showEarrings = options.showEarrings ?? isFemale;

  let loadedFaceImg: HTMLImageElement | null = null;
  if (facePhotoUrl && /^(data:image\/|https?:\/\/|blob:|\/)/i.test(facePhotoUrl.trim())) {
    try {
      loadedFaceImg = await loadHtmlImage(facePhotoUrl.trim());
    } catch {
      loadedFaceImg = null;
    }
  }

  // If outfitStyle is 'dress' on female avatar, default to `/avatars/real_outfit_79.png` if no custom outfitPhotoUrl is set
  const effectiveOutfitUrl =
    outfitPhotoUrl && /^(data:image\/|https?:\/\/|blob:|\/)/i.test(outfitPhotoUrl.trim())
      ? outfitPhotoUrl.trim()
      : hasWolf3DHead && outfitStyle === 'dress'
      ? '/avatars/real_outfit_79.png'
      : '';

  let loadedOutfitImg: HTMLImageElement | null = null;
  if (effectiveOutfitUrl) {
    try {
      loadedOutfitImg = await loadHtmlImage(effectiveOutfitUrl);
    } catch {
      loadedOutfitImg = null;
    }
  }

  const fallbackSkinHex = skinTone || (isFemale ? '#f5d6c3' : '#e5b894');
  const targetSkinHex = skinTone
    ? skinTone
    : loadedFaceImg
    ? sampleFaceSkinColor(loadedFaceImg, fallbackSkinHex)
    : fallbackSkinHex;

  const skinTintCol = new THREE.Color(targetSkinHex);
  const dressOrShirtCol = new THREE.Color(shirtColor || (isFemale ? '#9ca3af' : '#2563eb'));
  const pantsCol = new THREE.Color('#1e293b');
  const effectiveHairHex = hairColor || (isFemale ? '#141110' : '#1e293b');
  const hairCol = new THREE.Color(effectiveHairHex);

  if (hasWolf3DHead) {
    syncSilverHoopEarrings(root, showEarrings);
  }

  const sharedDressTexture =
    hasWolf3DHead && outfitStyle === 'dress'
      ? buildRealOutfitAndSkinTexture(
          loadedOutfitImg,
          targetSkinHex,
          shirtColor || '#9ca3af',
          maxAnisotropy
        )
      : null;

  root.traverse((obj: any) => {
    if (!obj.isMesh || !obj.material) return;

    const meshName = String(obj.name || '').toLowerCase();
    const origMat = obj.material;
    const matName = String(origMat.name || obj.name || '').toLowerCase();

    const isEye = matName.includes('eye') && !matName.includes('lash');
    const isTeeth = matName.includes('teeth');
    const isGlasses = matName.includes('glass') || meshName.includes('glasses');
    const isTop = matName.includes('outfit_top') || matName.includes('shirt') || meshName.includes('outfit_top');
    const isBottom = matName.includes('outfit_bottom') || meshName.includes('outfit_bottom');
    const isShoes = matName.includes('footwear') || matName.includes('shoe') || meshName.includes('shoe');
    const isHair = matName.includes('hair') || meshName.includes('hair');
    const isHead =
      (matName.includes('avatarhead') ||
        matName.includes('wolf3d_skin') ||
        meshName === 'avatarhead' ||
        meshName === 'wolf3d_head') &&
      !isEye &&
      !isTeeth;
    const isBodySkin =
      (matName.includes('avatarbody') ||
        matName.includes('wolf3d_body') ||
        meshName === 'avatarbody' ||
        meshName === 'wolf3d_body') &&
      !isTop &&
      !isBottom;

    if (isGlasses) {
      obj.visible = showGlasses;
      return;
    }

    // When a real face photo is active on Wolf3D_Head, hide the cartoon 3D eyeballs so the real photo's eyes appear 100% intact!
    if (isEye && hasWolf3DHead) {
      obj.visible = !loadedFaceImg;
      if (!obj.visible) return;
    }

    if (!obj.userData.baseMaterial) {
      obj.userData.baseMaterial = origMat.clone();
    }
    const mat = obj.userData.baseMaterial.clone();

    if (typeof mat.envMapIntensity === 'number') {
      mat.envMapIntensity = 0.42;
    }
    if ('specularIntensity' in mat && typeof mat.specularIntensity === 'number') {
      mat.specularIntensity = 0.16;
    }

    if (isTop) {
      if (hasWolf3DHead) {
        applyBodySculptAndOutfitGeometry(obj, 'top', outfitStyle, bodyShape);
      }
      if (hasWolf3DHead && outfitStyle === 'dress' && sharedDressTexture) {
        mat.map = sharedDressTexture;
        mat.normalMap = null;
        mat.vertexColors = false;
        if (mat.color) mat.color.set('#ffffff');
        if (typeof mat.roughness === 'number') mat.roughness = 0.72;
        if (typeof mat.metalness === 'number') mat.metalness = 0.02;
      } else if (loadedOutfitImg) {
        const topTex = new THREE.CanvasTexture(loadedOutfitImg as any);
        topTex.colorSpace = THREE.SRGBColorSpace;
        topTex.flipY = false;
        mat.map = topTex;
        mat.vertexColors = false;
        if (mat.color) mat.color.set('#ffffff');
      } else {
        mat.vertexColors = false;
        if (mat.color) mat.color.copy(dressOrShirtCol);
        if (typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.78);
      }
    } else if (isBottom) {
      if (hasWolf3DHead) {
        applyBodySculptAndOutfitGeometry(obj, 'bottom', outfitStyle, bodyShape);
      }
      if (hasWolf3DHead && outfitStyle === 'dress' && sharedDressTexture) {
        mat.map = sharedDressTexture;
        mat.normalMap = null;
        mat.vertexColors = false;
        if (mat.color) mat.color.set('#ffffff');
        if (typeof mat.roughness === 'number') mat.roughness = 0.72;
        if (typeof mat.metalness === 'number') mat.metalness = 0.02;
      } else {
        mat.vertexColors = false;
        if (mat.color) mat.color.lerp(pantsCol, 0.55);
        if (typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.82);
      }
    } else if (isShoes) {
      if (hasWolf3DHead && outfitStyle === 'dress' && mat.color) {
        mat.color.set('#d6bfa9');
      }
      if (typeof mat.roughness === 'number') {
        mat.roughness = Math.max(mat.roughness, 0.68);
      }
    } else if (isHair) {
      if (hasWolf3DHead) {
        applyHairStyleGeometry(obj, hairStyle);
      }
      mat.map = null;
      if (mat.color) {
        mat.color.copy(hairCol);
      }
      if (typeof mat.roughness === 'number') {
        mat.roughness = hairStyle === 'bun' ? 0.36 : 0.58;
      }
    } else if (isHead) {
      const isWolf3D = meshName.includes('wolf3d') || matName.includes('wolf3d');
      if (isWolf3D) {
        applyFaceShapeAndPhotoUVGeometry(obj, faceShape, Boolean(loadedFaceImg));
      }
      if (typeof mat.roughness === 'number') {
        mat.roughness = 0.64;
      }
      const texture = buildEnhancedHeadTexture(
        obj.userData.baseMaterial?.map || mat.map,
        loadedFaceImg,
        isWolf3D,
        {
          skinHex: targetSkinHex,
          hairHex: effectiveHairHex,
          lipHex: lipColor,
          hairStyle,
          isFemale,
          faceZoom,
          faceOffsetY,
          maxAnisotropy,
        }
      );
      mat.map = texture;
      mat.normalMap = loadedFaceImg && isWolf3D ? null : mat.normalMap;
      if (mat.color) {
        mat.color.set('#ffffff');
      }
    } else if (isBodySkin) {
      if (typeof mat.roughness === 'number') {
        mat.roughness = 0.68;
      }
      if (hasWolf3DHead && outfitStyle === 'dress') {
        mat.map = null;
        if (mat.color) mat.color.copy(skinTintCol);
      } else if (mat.color) {
        mat.color.set('#ffffff').lerp(skinTintCol, 0.58);
      }
    } else if (isEye) {
      if (typeof mat.envMapIntensity === 'number') {
        mat.envMapIntensity = 0.75;
      }
    }

    mat.needsUpdate = true;
    obj.material = mat;
  });
}
