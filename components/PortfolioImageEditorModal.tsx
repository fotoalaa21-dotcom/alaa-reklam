import React, { useState, useEffect } from 'react';
import { Lang } from '../types';
import {
  DEFAULT_IMAGE_TRANSFORM,
  PortfolioAspectPreset,
  PortfolioImageTransform,
  PortfolioRotation,
  getEditorPreviewStyle,
  normalizeRotation,
  renderTransformedImageToFile,
} from '../utils/portfolioImageTransform';

export interface PortfolioImageEditorResult {
  file?: File;
  transform: PortfolioImageTransform;
  corsFallbackUsed: boolean;
}

interface PortfolioImageEditorModalProps {
  isOpen: boolean;
  lang: Lang;
  imageSource: string | File;
  title?: string;
  initialTransform?: Partial<PortfolioImageTransform>;
  isSaving?: boolean;
  onClose: () => void;
  onApply: (result: PortfolioImageEditorResult) => Promise<void> | void;
}

const ASPECT_PRESETS: Array<{ id: PortfolioAspectPreset; labelAr: string; labelTr: string; ratioClass?: string }> = [
  { id: 'original', labelAr: 'الأصلي', labelTr: 'Orijinal' },
  { id: '4:3', labelAr: 'أفقي 4:3', labelTr: 'Yatay 4:3', ratioClass: 'aspect-[4/3]' },
  { id: '3:4', labelAr: 'طولي 3:4', labelTr: 'Dikey 3:4', ratioClass: 'aspect-[3/4]' },
  { id: '1:1', labelAr: 'مربع 1:1', labelTr: 'Kare 1:1', ratioClass: 'aspect-square' },
  { id: '16:9', labelAr: 'عريض 16:9', labelTr: 'Geniş 16:9', ratioClass: 'aspect-[16/9]' },
];

export const PortfolioImageEditorModal: React.FC<PortfolioImageEditorModalProps> = ({
  isOpen,
  lang,
  imageSource,
  title,
  initialTransform,
  isSaving = false,
  onClose,
  onApply,
}) => {
  const isAr = lang === 'ar';
  const [transform, setTransform] = useState<PortfolioImageTransform>(DEFAULT_IMAGE_TRANSFORM);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTransform({
      rotation: normalizeRotation(initialTransform?.rotation),
      flipX: Boolean(initialTransform?.flipX),
      flipY: Boolean(initialTransform?.flipY),
      aspect: initialTransform?.aspect || 'original',
      brightness: typeof initialTransform?.brightness === 'number' ? initialTransform.brightness : 100,
      contrast: typeof initialTransform?.contrast === 'number' ? initialTransform.contrast : 100,
    });
  }, [isOpen, initialTransform]);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof imageSource === 'string') {
      setPreviewUrl(imageSource);
      return;
    }
    const objUrl = URL.createObjectURL(imageSource);
    setPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [isOpen, imageSource]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !processing && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, processing, isSaving, onClose]);

  if (!isOpen) return null;

  const busy = processing || isSaving;
  const activeAspect = ASPECT_PRESETS.find((p) => p.id === transform.aspect) || ASPECT_PRESETS[0];

  const handleRotate = (delta: 90 | -90) => {
    setTransform((prev) => ({
      ...prev,
      rotation: normalizeRotation(prev.rotation + delta) as PortfolioRotation,
    }));
  };

  const handleReset = () => {
    setTransform({ ...DEFAULT_IMAGE_TRANSFORM });
  };

  const handleSave = async () => {
    if (busy) return;
    setProcessing(true);
    try {
      const file = await renderTransformedImageToFile(
        imageSource,
        transform,
        `portfolio_edit_${Date.now()}`
      );
      await onApply({ file, transform, corsFallbackUsed: false });
    } catch (err: any) {
      if (err?.code === 'CORS_BLOCKED') {
        // External URL blocked CORS canvas reads — apply non-destructive transform metadata fallback
        await onApply({ file: undefined, transform, corsFallbackUsed: true });
      } else {
        throw err;
      }
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={() => !busy && onClose()}
    >
      <div
        className="bg-slate-900 text-white rounded-3xl max-w-3xl w-full border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-start animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <i className="fas fa-crop-simple text-amber-400"></i>
              <span>{isAr ? 'تعديل الصورة (تدوير / قلب / قص)' : 'Görsel Düzenle (Döndür / Çevir / Kırp)'}</span>
            </h3>
            {title && (
              <p className="text-[11px] text-slate-400 truncate mt-0.5">{title}</p>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Kapat'}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center text-xs cursor-pointer disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {/* Canvas Preview Stage */}
        <div className="relative bg-slate-950 flex-1 min-h-[260px] max-h-[48vh] flex items-center justify-center p-4 overflow-hidden select-none">
          <div
            className={`relative flex items-center justify-center overflow-hidden rounded-xl border border-slate-700/70 bg-slate-900/60 transition-all duration-200 ${
              activeAspect.ratioClass
                ? `${activeAspect.ratioClass} h-full max-h-[42vh] max-w-full`
                : 'max-h-[42vh] max-w-full w-auto h-auto'
            }`}
          >
            {previewUrl && (
              <img
                src={previewUrl}
                alt={title || 'Edit preview'}
                className={`transition-transform duration-200 ${
                  activeAspect.ratioClass ? 'w-full h-full object-cover' : 'max-h-[42vh] max-w-full object-contain'
                }`}
                style={getEditorPreviewStyle(transform)}
              />
            )}
          </div>

          {/* Compact orientation status badge */}
          <div className="absolute bottom-3 start-3 flex items-center gap-1.5 text-[10px] font-bold text-slate-200 bg-slate-900/85 border border-slate-700/80 px-2.5 py-1 rounded-lg">
            <bdi dir="ltr">{transform.rotation}°</bdi>
            {transform.flipX && <span>· {isAr ? 'معكوس أفقي' : 'Yatay Ayna'}</span>}
            {transform.flipY && <span>· {isAr ? 'مقلوب عمودي' : 'Dikey Ayna'}</span>}
          </div>
        </div>

        {/* Controls Panel */}
        <div className="p-4 sm:p-5 bg-slate-900 border-t border-slate-800 space-y-4 overflow-y-auto">
          {/* Rotate & Flip Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRotate(-90)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <i className="fas fa-rotate-left text-amber-400"></i>
                <span>{isAr ? 'تدوير يسار' : 'Sola Döndür'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => handleRotate(90)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <i className="fas fa-rotate-right text-amber-400"></i>
                <span>{isAr ? 'تدوير يمين' : 'Sağa Döndür'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => setTransform((prev) => ({ ...prev, flipX: !prev.flipX }))}
                className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  transform.flipX
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                }`}
              >
                <i className="fas fa-arrows-left-right"></i>
                <span>{isAr ? 'قلب أفقي' : 'Yatay Çevir'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => setTransform((prev) => ({ ...prev, flipY: !prev.flipY }))}
                className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  transform.flipY
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                }`}
              >
                <i className="fas fa-arrows-up-down"></i>
                <span>{isAr ? 'قلب عمودي' : 'Dikey Çevir'}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleReset}
              className="px-3 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <i className="fas fa-undo"></i>
              <span>{isAr ? 'إعادة ضبط' : 'Sıfırla'}</span>
            </button>
          </div>

          {/* Aspect Ratio Framing */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-400 block">
              {isAr ? 'قص وإطار الصورة' : 'Kırpma Oranı'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {ASPECT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setTransform((prev) => ({ ...prev, aspect: preset.id }))}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                    transform.aspect === preset.id
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {isAr ? preset.labelAr : preset.labelTr}
                </button>
              ))}
            </div>
          </div>

          {/* Brightness & Contrast Polish Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <label className="space-y-1 block">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span>{isAr ? 'الإضاءة' : 'Parlaklık'}</span>
                <bdi dir="ltr" className="font-mono text-amber-400">{transform.brightness}%</bdi>
              </div>
              <input
                type="range"
                min={70}
                max={130}
                value={transform.brightness}
                onChange={(e) => setTransform((prev) => ({ ...prev, brightness: Number(e.target.value) }))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </label>

            <label className="space-y-1 block">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span>{isAr ? 'التباين والوضوح' : 'Kontrast'}</span>
                <bdi dir="ltr" className="font-mono text-amber-400">{transform.contrast}%</bdi>
              </div>
              <input
                type="range"
                min={70}
                max={130}
                value={transform.contrast}
                onChange={(e) => setTransform((prev) => ({ ...prev, contrast: Number(e.target.value) }))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </label>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {isAr ? 'إلغاء' : 'İptal'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleSave}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-50"
            >
              {busy ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>{isAr ? 'جاري تطبيق التعديل...' : 'Uygulanıyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-check"></i>
                  <span>{isAr ? 'حفظ التعديل على الصورة' : 'Değişiklikleri Kaydet'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
