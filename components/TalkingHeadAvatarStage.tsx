import React, { useEffect, useRef, useState } from 'react';
import { TalkingHead } from '@met4citizen/talkinghead';
import {
  applyAvatarAppearanceAndFacePhoto,
  AvatarBodyShape,
  AvatarFaceShape,
  AvatarHairStyle,
  AvatarOutfitStyle,
} from '../utils/avatarFaceMapper';

export interface TalkingHeadAvatarStageProps {
  avatarUrl: string;
  body: 'M' | 'F';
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
  employeeName: string;
  isSpeaking: boolean;
  speechText?: string;
  speechNonce?: number;
  isAr: boolean;
  onUploadFacePhoto?: (file: File) => void;
  onUploadOutfitPhoto?: (file: File) => void;
  onApplyAttachedRealPhoto?: () => void;
  onOpenCharacterStudio?: () => void;
}

// Convert Arabic / Turkish / English text into an Oculus Viseme timeline for real TalkingHead lip-sync
function buildOculusVisemesFromText(text: string): {
  visemes: string[];
  vtimes: number[];
  vdurations: number[];
  totalMs: number;
} {
  const clean = String(text || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .slice(0, 420);

  const visemes: string[] = [];
  const vtimes: number[] = [];
  const vdurations: number[] = [];
  let cursorMs = 60;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i].toLowerCase();
    if (ch === ' ') {
      cursorMs += 65;
      continue;
    }

    let v = 'aa';
    let dur = 75;

    if ('بمpbm'.includes(ch)) {
      v = 'PP';
      dur = 70;
    } else if ('فfv'.includes(ch)) {
      v = 'FF';
      dur = 70;
    } else if ('ثذظ'.includes(ch)) {
      v = 'TH';
      dur = 75;
    } else if ('تدثطضtd'.includes(ch)) {
      v = 'DD';
      dur = 65;
    } else if ('كقخغعحهkgcqğ'.includes(ch)) {
      v = 'kk';
      dur = 75;
    } else if ('شجچçşj'.includes(ch)) {
      v = 'CH';
      dur = 80;
    } else if ('سصزsz'.includes(ch)) {
      v = 'SS';
      dur = 75;
    } else if ('نلnl'.includes(ch)) {
      v = 'nn';
      dur = 65;
    } else if ('رr'.includes(ch)) {
      v = 'RR';
      dur = 65;
    } else if ('وؤouöü'.includes(ch)) {
      v = ch === 'u' || ch === 'ü' ? 'U' : 'O';
      dur = 105;
    } else if ('يئىieı'.includes(ch)) {
      v = ch === 'e' ? 'E' : 'I';
      dur = 90;
    } else if ('اأإآةa'.includes(ch)) {
      v = 'aa';
      dur = 105;
    } else {
      v = i % 2 === 0 ? 'E' : 'aa';
      dur = 70;
    }

    visemes.push(v);
    vtimes.push(cursorMs);
    vdurations.push(dur);
    cursorMs += Math.round(dur * 0.85);
  }

  return { visemes, vtimes, vdurations, totalMs: Math.max(800, cursorMs + 250) };
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const TalkingHeadAvatarStage: React.FC<TalkingHeadAvatarStageProps> = ({
  avatarUrl,
  body,
  shirtColor,
  hairColor,
  skinTone,
  facePhotoUrl,
  outfitPhotoUrl,
  fullPhotoUrl,
  faceZoom,
  faceOffsetY,
  faceShape,
  hairStyle,
  outfitStyle,
  bodyShape,
  lipColor,
  showGlasses,
  showEarrings,
  employeeName,
  isSpeaking,
  speechText,
  speechNonce = 0,
  isAr,
  onUploadFacePhoto,
  onApplyAttachedRealPhoto,
  onOpenCharacterStudio,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<TalkingHead | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'head' | 'upper' | 'full'>('upper');
  const [mood, setMood] = useState<'neutral' | 'happy' | 'love'>('happy');
  const [expanded, setExpanded] = useState(false);
  const [displayMode, setDisplayMode] = useState<'3d' | 'photo'>('3d');
  const [photoFraming, setPhotoFraming] = useState<'full' | 'upper' | 'face'>('full');

  const activePortraitSrc = fullPhotoUrl || facePhotoUrl || '';

  // If user clears the face/full photo while in photo mode, switch cleanly back to 3D mode
  useEffect(() => {
    if (!activePortraitSrc && displayMode === 'photo') {
      setDisplayMode('3d');
    }
  }, [activePortraitSrc, displayMode]);

  // Initialize official @met4citizen/talkinghead instance with BALANCED Studio Lighting (fixes blown-out white!)
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    let disposed = false;

    const isSw = detectSoftwareWebGL();
    try {
      const head = new TalkingHead(node, {
        lipsyncModules: [],
        cameraView: 'upper',
        cameraRotateEnable: true,
        cameraPanEnable: false,
        cameraZoomEnable: true,
        modelPixelRatio: isSw ? 1 : Math.min(window.devicePixelRatio || 1, 1.75),
        modelFPS: isSw ? 16 : 30,
        // Balanced Three.js r187 PBR lighting (prevents overexposed pure-white skin/shirts!)
        lightAmbientColor: 0xfff8f0,
        lightAmbientIntensity: 0.45,
        lightDirectColor: 0xfff3e2,
        lightDirectIntensity: 1.45,
        lightDirectPhi: 0.85,
        lightDirectTheta: 1.45,
        lightSpotColor: 0xc7d2fe,
        lightSpotIntensity: 0.35,
        avatarMood: 'happy',
        avatarIdleEyeContact: 0.78,
        avatarIdleHeadMove: 0.55,
        avatarSpeakingEyeContact: 0.92,
        avatarSpeakingHeadMove: 0.72,
      });
      // Ensure natural filmic exposure on TalkingHead renderer
      if ((head as any).renderer) {
        (head as any).renderer.toneMappingExposure = 0.98;
      }
      headRef.current = head;
    } catch (err: any) {
      if (!disposed) setLoadError(err?.message || 'WebGL init error');
    }

    return () => {
      disposed = true;
      if (headRef.current) {
        try {
          headRef.current.dispose();
        } catch (_) {}
        headRef.current = null;
      }
      if (node) {
        node.innerHTML = '';
      }
    };
  }, []);

  // Load or switch the real GLB avatar + apply natural skin, real outfit texture, and uploaded real face photo!
  useEffect(() => {
    const head = headRef.current;
    if (!head || !avatarUrl) return;
    let cancelled = false;

    setLoading(true);
    setLoadError(null);

    const isAvatarSdkMale = avatarUrl.includes('avatarsdk.glb');
    const avatarConfig: Record<string, any> = {
      url: avatarUrl,
      body,
      avatarMood: mood,
      baseline: isAvatarSdkMale
        ? { headRotateX: -0.04, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 }
        : { headRotateX: 0.0, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 },
    };

    if (isAvatarSdkMale) {
      avatarConfig.retarget = {
        Neck: { z: -0.01, rx: -0.15 },
        Neck1: { z: -0.01, rx: -0.15 },
        Neck2: { z: -0.01, rx: -0.15 },
        LeftShoulder: { rz: -0.3 },
        RightShoulder: { rz: 0.3 },
        scaleToEyesLevel: 1.0,
        origin: { y: -0.1 },
      };
    }

    const applyStyling = async () => {
      const targetRoot = (head as any).armature || (head as any).scene;
      if (!targetRoot) return;
      await applyAvatarAppearanceAndFacePhoto(targetRoot, {
        shirtColor,
        hairColor,
        skinTone,
        facePhotoUrl,
        outfitPhotoUrl,
        fullPhotoUrl,
        faceZoom,
        faceOffsetY,
        faceShape,
        hairStyle,
        outfitStyle,
        bodyShape,
        lipColor,
        showGlasses,
        showEarrings,
        isFemale: body === 'F' || avatarUrl.includes('brunette.glb'),
        maxAnisotropy: 4,
      });
    };

    head
      .showAvatar(avatarConfig, null, null)
      .then(async () => {
        if (cancelled) return;
        await applyStyling();
        if (cancelled) return;
        setLoading(false);
        try {
          head.setView(viewMode);
          head.setMood(mood);
          head.lookAtCamera(3500);
        } catch (_) {}
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (avatarUrl !== '/avatars/brunette.glb' && avatarUrl !== '/avatars/avatarsdk.glb') {
          head
            .showAvatar({ url: body === 'F' ? '/avatars/brunette.glb' : '/avatars/avatarsdk.glb', body, avatarMood: 'happy' })
            .then(async () => {
              if (cancelled) return;
              await applyStyling();
              if (!cancelled) setLoading(false);
            })
            .catch(() => {
              if (!cancelled) {
                setLoading(false);
                setLoadError(err?.message || 'Failed to load avatar');
              }
            });
        } else {
          setLoading(false);
          setLoadError(err?.message || 'Failed to load avatar');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    avatarUrl,
    body,
    shirtColor,
    hairColor,
    skinTone,
    facePhotoUrl,
    outfitPhotoUrl,
    fullPhotoUrl,
    faceZoom,
    faceOffsetY,
    faceShape,
    hairStyle,
    outfitStyle,
    bodyShape,
    lipColor,
    showGlasses,
    showEarrings,
  ]);

  // Sync camera view mode changes
  useEffect(() => {
    const head = headRef.current;
    if (!head || loading) return;
    try {
      head.setView(viewMode);
    } catch (_) {}
  }, [viewMode, loading]);

  // Sync mood changes
  useEffect(() => {
    const head = headRef.current;
    if (!head || loading) return;
    try {
      head.setMood(mood);
    } catch (_) {}
  }, [mood, loading]);

  // Trigger real TalkingHead Oculus Viseme lip-sync & gestures when the employee speaks!
  useEffect(() => {
    const head = headRef.current;
    if (!head || loading) return;

    if (!isSpeaking) {
      try {
        head.stopSpeaking();
      } catch (_) {}
      return;
    }

    const textToSync = speechText?.trim() || employeeName || 'أهلاً بك في شركة علاء ريكلام';
    const { visemes, vtimes, vdurations, totalMs } = buildOculusVisemesFromText(textToSync);

    try {
      const ctx = head.audioCtx || new (window.AudioContext || (window as any).webkitAudioContext)();
      const sampleRate = ctx.sampleRate || 22050;
      const frameCount = Math.max(sampleRate, Math.ceil((totalMs / 1000) * sampleRate));
      const silentBuffer = ctx.createBuffer(1, frameCount, sampleRate);

      head.lookAtCamera(Math.min(8000, totalMs));
      head.playGesture('handup', 2.2);
      head.speakAudio({
        audio: silentBuffer,
        visemes,
        vtimes,
        vdurations,
      });
    } catch (_) {}
  }, [isSpeaking, speechText, speechNonce, loading, employeeName]);

  const handleGesture = (gestureName: string) => {
    const head = headRef.current;
    if (!head || loading) return;
    try {
      head.lookAtCamera(3000);
      head.playGesture(gestureName, 2.5);
    } catch (_) {}
  };

  return (
    <div
      className={`relative w-full bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 border-b border-slate-800 overflow-hidden transition-all ${
        expanded ? 'h-80' : 'h-56'
      }`}
    >
      {/* Official TalkingHead 3D Canvas Container */}
      <div
        ref={containerRef}
        className={`w-full h-full cursor-grab active:cursor-grabbing ${
          displayMode === 'photo' && activePortraitSrc ? 'invisible' : 'visible'
        }`}
      />

      {/* High-Definition Real Person Stage View (Real Face + Real Outfit) when Photo mode is active */}
      {displayMode === 'photo' && activePortraitSrc && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-slate-900 via-slate-950 to-black px-3 pt-8 pb-8">
          <div
            className={`relative w-full h-full max-w-[290px] rounded-2xl overflow-hidden border-2 shadow-2xl transition-all duration-300 bg-slate-950 flex items-center justify-center ${
              isSpeaking ? 'border-orange-400 scale-[1.02]' : 'border-emerald-400/80 scale-100'
            }`}
          >
            <img
              src={photoFraming === 'face' && facePhotoUrl ? facePhotoUrl : activePortraitSrc}
              alt={employeeName}
              className={
                photoFraming === 'face'
                  ? 'w-36 h-36 rounded-2xl object-cover object-center border-2 border-orange-400/70 shadow-xl'
                  : photoFraming === 'upper'
                  ? 'w-full h-full object-cover object-[50%_18%]'
                  : 'w-full h-full object-contain object-center bg-slate-950'
              }
            />
            {isSpeaking && (
              <div className="absolute bottom-2 inset-x-3 py-1 px-2.5 rounded-xl bg-orange-600/95 text-white text-[10px] font-black text-center shadow-lg">
                🔊 {isAr ? 'يتحدث معك الآن بالصوت الحي...' : 'Şu an konuşuyor...'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {loading && displayMode === '3d' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white gap-1.5 pointer-events-none">
          <i className="fas fa-spinner fa-spin text-orange-400 text-lg" />
          <span className="text-[10px] font-bold text-slate-200">
            {isAr ? 'جاري تجهيز الوجه واللبس الحقيقي على المجسم 3D...' : 'TalkingHead 3D yükleniyor...'}
          </span>
        </div>
      )}

      {/* Error Fallback */}
      {loadError && !loading && displayMode === '3d' && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-amber-300 text-[11px] px-4 text-center">
          {loadError}
        </div>
      )}

      {/* Top Row: Status + 1-Click Real Face & Outfit + Upload + Expand */}
      <div className="pointer-events-none absolute top-2 inset-x-2 flex items-center justify-between gap-1">
        <span className="px-2 py-0.5 rounded-md bg-slate-950/90 border border-slate-700 text-[9px] font-black text-emerald-300 truncate">
          {isSpeaking
            ? isAr
              ? '🔊 يتحدث (Lip-Sync)'
              : '🔊 Konuşuyor'
            : facePhotoUrl && outfitPhotoUrl
            ? isAr
              ? '📸 الوجه واللبس الحقيقي ✓'
              : '📸 Gerçek Yüz & Kıyafet ✓'
            : facePhotoUrl
            ? isAr
              ? '📸 وجه حقيقي مدمج ✓'
              : '📸 Gerçek Yüz ✓'
            : isAr
            ? 'TalkingHead 3D حي'
            : 'Canlı 3D'}
        </span>

        <div className="pointer-events-auto flex items-center gap-1 shrink-0">
          {onApplyAttachedRealPhoto && (
            <button
              type="button"
              onClick={onApplyAttachedRealPhoto}
              className="h-6 px-2 rounded-md bg-emerald-600 hover:bg-emerald-500 border border-emerald-300/60 text-white text-[9px] font-black flex items-center gap-1 cursor-pointer transition"
              title={isAr ? 'تطبيق الوجه الحقيقي والفستان الحقيقي من الصورة المرفقة فوراً' : 'Gerçek Yüz ve Elbiseyi Uygula'}
            >
              <i className="fas fa-wand-magic-sparkles" />
              <span>{isAr ? 'الوجه واللبس الحقيقي' : 'Gerçek Görünüm'}</span>
            </button>
          )}
          {onOpenCharacterStudio && (
            <button
              type="button"
              onClick={onOpenCharacterStudio}
              className="h-6 px-2 rounded-md bg-rose-600 hover:bg-rose-500 border border-rose-400/60 text-white text-[9px] font-black flex items-center gap-1 cursor-pointer transition"
              title={isAr ? 'فتح استوديو تعديل الوجه واللبس والشعر والجسم' : 'Karakter ve Yüz Düzenleyiciyi Aç'}
            >
              <i className="fas fa-sliders" />
              <span>{isAr ? 'تعديل 3D' : '3D Ayar'}</span>
            </button>
          )}
          {onUploadFacePhoto && (
            <label
              className="h-6 px-2 rounded-md bg-orange-600 hover:bg-orange-500 border border-orange-400/60 text-white text-[9px] font-black flex items-center gap-1 cursor-pointer transition"
              title={isAr ? 'ارفع أي صورة ليتم استخراج الوجه واللبس الحقيقي منها تلقائياً' : 'Fotoğraf yükle (Yüz + Kıyafet)'}
            >
              <i className="fas fa-camera" />
              <span>{isAr ? 'رفع صورة' : 'Foto Ekle'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadFacePhoto(f);
                  e.target.value = '';
                }}
              />
            </label>
          )}
          <button
            onClick={() => setExpanded((e) => !e)}
            className="h-6 w-6 rounded-md bg-slate-950/90 hover:bg-orange-600 border border-slate-700 text-white text-[10px] flex items-center justify-center transition"
            title={isAr ? 'تكبير / تصغير نافذة الشخصية' : 'Büyüt / Küçült'}
          >
            <i className={`fas ${expanded ? 'fa-compress-alt' : 'fa-expand-alt'}`} />
          </button>
        </div>
      </div>

      {/* Bottom Compact Interactive Controls (3D/Photo Toggle + Camera View + Mood/Gestures) */}
      <div className="pointer-events-none absolute bottom-1.5 inset-x-2 flex items-center justify-between gap-1">
        <div className="pointer-events-auto flex items-center gap-1">
          {activePortraitSrc && (
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/90 border border-slate-700 p-0.5 text-[9px] font-black">
              <button
                onClick={() => setDisplayMode('3d')}
                className={`px-1.5 py-0.5 rounded transition ${
                  displayMode === '3d' ? 'bg-purple-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {isAr ? '🧍‍♀️ مجسم 3D' : '🧍‍♀️ 3D'}
              </button>
              <button
                onClick={() => setDisplayMode('photo')}
                className={`px-1.5 py-0.5 rounded transition ${
                  displayMode === 'photo' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {isAr ? '📸 حقيقي كامل' : '📸 Gerçek Foto'}
              </button>
            </div>
          )}

          {displayMode === '3d' ? (
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/90 border border-slate-700 p-0.5 text-[9px] font-bold">
              {(
                [
                  { id: 'head', labelAr: 'وجه', labelTr: 'Yüz' },
                  { id: 'upper', labelAr: 'نصفي', labelTr: 'Üst' },
                  { id: 'full', labelAr: 'كامل باللبس', labelTr: 'Tam' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  onClick={() => setViewMode(v.id)}
                  className={`px-1.5 py-0.5 rounded transition ${
                    viewMode === v.id ? 'bg-orange-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {isAr ? v.labelAr : v.labelTr}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/90 border border-slate-700 p-0.5 text-[9px] font-bold">
              {(
                [
                  { id: 'full', labelAr: 'كامل باللبس', labelTr: 'Tam Boy' },
                  { id: 'upper', labelAr: 'نصفي', labelTr: 'Yarım' },
                  { id: 'face', labelAr: 'الوجه', labelTr: 'Yüz' },
                ] as const
              ).map((pf) => (
                <button
                  key={pf.id}
                  onClick={() => setPhotoFraming(pf.id)}
                  className={`px-1.5 py-0.5 rounded transition ${
                    photoFraming === pf.id ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {isAr ? pf.labelAr : pf.labelTr}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Mood + Gesture Controls */}
        {displayMode === '3d' && (
          <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg bg-slate-950/90 border border-slate-700 p-0.5 text-[10px]">
            <button
              onClick={() => setMood('happy')}
              className={`px-1.5 py-0.5 rounded ${mood === 'happy' ? 'bg-emerald-600 text-white' : 'hover:bg-slate-800'}`}
              title={isAr ? 'مبتسم' : 'Mutlu'}
            >
              😊
            </button>
            <button
              onClick={() => setMood('neutral')}
              className={`px-1.5 py-0.5 rounded ${mood === 'neutral' ? 'bg-sky-600 text-white' : 'hover:bg-slate-800'}`}
              title={isAr ? 'رسمي' : 'Resmi'}
            >
              😐
            </button>
            <button
              onClick={() => handleGesture('handup')}
              className="px-1.5 py-0.5 rounded hover:bg-slate-800"
              title={isAr ? 'تحية باليد' : 'El Salla'}
            >
              👋
            </button>
            <button
              onClick={() => handleGesture('thumbup')}
              className="px-1.5 py-0.5 rounded hover:bg-slate-800"
              title={isAr ? 'موافق 👍' : 'Onay 👍'}
            >
              👍
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default TalkingHeadAvatarStage;
