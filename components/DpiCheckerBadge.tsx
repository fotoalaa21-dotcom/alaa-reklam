import React, { useState, useEffect } from 'react';
import { Lang } from '../types';

interface DpiCheckerBadgeProps {
  file: File | null;
  fileName?: string;
  lang: Lang;
}

export interface DpiCheckResult {
  type: 'vector' | 'high_dpi' | 'medium_dpi' | 'low_dpi' | 'psd_source' | 'unknown';
  width?: number;
  height?: number;
  megapixels?: number;
  estimatedDpi?: number;
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  badgeClass: string;
  iconClass: string;
}

export function analyzePrintFile(file: File | null, fileNameStr?: string): Promise<DpiCheckResult> {
  return new Promise((resolve) => {
    const name = file ? file.name : (fileNameStr || '');
    const ext = name.split('.').pop()?.toLowerCase() || '';

    // 1. Vector formats (PDF, AI, CDR, EPS, SVG)
    if (['pdf', 'ai', 'cdr', 'eps', 'svg'].includes(ext)) {
      resolve({
        type: 'vector',
        titleAr: '✨ ملف فكتور متجهات ممتاز (جاهز للطباعة بدقة فائقة 100%)',
        titleTr: '✨ Vektörel Baskı Dosyası (100% Yüksek Çözünürlük)',
        descAr: 'الملف بصيغة Vector، يضمن دقة حادة بدون تشويش مهما كان حجم الطباعة كبيراً.',
        descTr: 'Vektör formatında dosya. Baskı boyutundan bağımsız olarak kristal netliğinde çıktı sağlar.',
        badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-900',
        iconClass: 'fas fa-vector-square text-emerald-600'
      });
      return;
    }

    // 2. Source formats (PSD, TIFF, CR2, NEF)
    if (['psd', 'psb', 'raw', 'cr2', 'nef'].includes(ext)) {
      resolve({
        type: 'psd_source',
        titleAr: '🎨 ملف سورس احترافي مفتوح (PSD / Source)',
        titleTr: '🎨 Profesyonel Kaynak Dosyası (PSD)',
        descAr: 'تم استلام الملف بصيغة التصميم الأصلية، سيقوم القسم الفني بفحصه وتجهيزه للطباعة.',
        descTr: 'Kaynak tasarım dosyası alındı. Teknik ekibimiz baskı öncesi kontrol sağlayacaktır.',
        badgeClass: 'bg-blue-50 border-blue-300 text-blue-900',
        iconClass: 'fas fa-layer-group text-blue-600'
      });
      return;
    }

    // 3. Image formats (PNG, JPG, JPEG, WEBP, BMP)
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const mp = (w * h) / 1000000;

          if (w >= 2000 || h >= 2000 || mp >= 3) {
            resolve({
              type: 'high_dpi',
              width: w,
              height: h,
              megapixels: parseFloat(mp.toFixed(1)),
              titleAr: `✅ دقة فائقة ممتازة للطباعة (${w} × ${h}px - ${mp.toFixed(1)} Megapixels)`,
              titleTr: `✅ Yüksek Baskı Çözünürlüğü (${w} × ${h}px - ${mp.toFixed(1)} MP)`,
              descAr: 'الصورة تتمتع بدقة عالية جداً (300+ DPI)، ومناسبة تماماً للطباعة الاحترافية بدقة ممتازة.',
              descTr: 'Görsel çözünürlüğü yüksek (300+ DPI). Kaliteli baskı üretimi için uygundur.',
              badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-900',
              iconClass: 'fas fa-[#128c7e] text-[#128c7e]'
            });
          } else if (w >= 1000 || h >= 1000 || mp >= 0.8) {
            resolve({
              type: 'medium_dpi',
              width: w,
              height: h,
              megapixels: parseFloat(mp.toFixed(1)),
              titleAr: `⚠️ دقة متوسطة للطباعة (${w} × ${h}px - ~150-200 DPI)`,
              titleTr: `⚠️ Orta Çözünürlük (${w} × ${h}px - ~150-200 DPI)`,
              descAr: 'الدقة مقبولة للمقاسات الصغيرة والوسط، أما للوحات الضخمة ينصح بملف PDF/AI أو صورة بدقة أعلى.',
              descTr: 'Küçük ve orta ebatlar için uygun. Çok büyük panolar için PDF/AI önerilir.',
              badgeClass: 'bg-amber-50 border-amber-300 text-amber-900',
              iconClass: 'fas fa-exclamation-triangle text-amber-600'
            });
          } else {
            resolve({
              type: 'low_dpi',
              width: w,
              height: h,
              megapixels: parseFloat(mp.toFixed(2)),
              titleAr: `🔴 تنبيه: دقة منخفضة (${w} × ${h}px - أقل من 150 DPI)`,
              titleTr: `🔴 Ulaşan Görsel Düşük Çözünürlüklü (${w} × ${h}px)`,
              descAr: 'أبعاد الصورة صغيرة، قد يظهر تشويش أو ضبابية عند الطباعة بحجم كبير. نوصي بتزويدنا بملف متجهات PDF/AI.',
              descTr: 'Görsel boyutu küçük. Büyük baskılarda piksellenme oluşabilir. Vektörel PDF/AI önerilir.',
              badgeClass: 'bg-rose-50 border-rose-300 text-rose-900',
              iconClass: 'fas fa-exclamation-circle text-rose-600'
            });
          }
        };
        img.onerror = () => {
          resolve({
            type: 'unknown',
            titleAr: '📄 تم استلام ملف الطباعة بنجاح',
            titleTr: '📄 Baskı dosyası başarıyla alındı',
            descAr: 'سيقوم الفنيون بفحص الملف والتأكد من مطابقة الألوان والأبعاد.',
            descTr: 'Teknik ekibimiz dosya ebatlarını kontrol edecektir.',
            badgeClass: 'bg-slate-50 border-slate-200 text-slate-800',
            iconClass: 'fas fa-[#128c7e] text-[#128c7e]'
          });
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
      return;
    }

    // Default Fallback
    resolve({
      type: 'unknown',
      titleAr: '📄 تم استلام ملف الطباعة بنجاح',
      titleTr: '📄 Baskı dosyası yüklendi',
      descAr: 'سيتم مراجعة الملف وتجهيزه للطباعة المباشرة من قبل قسم الإنتاج.',
      descTr: 'Dosya üretim departmanımız tarafından incelenecektir.',
      badgeClass: 'bg-slate-50 border-slate-200 text-slate-800',
      iconClass: 'fas fa-file-invoice text-blue-600'
    });
  });
}

const DpiCheckerBadge: React.FC<DpiCheckerBadgeProps> = ({ file, fileName, lang }) => {
  const [result, setResult] = useState<DpiCheckResult | null>(null);

  useEffect(() => {
    if (!file && !fileName) {
      setResult(null);
      return;
    }
    analyzePrintFile(file, fileName).then((res) => setResult(res));
  }, [file, fileName]);

  if (!result) return null;

  const isAr = lang === 'ar';

  return (
    <div className={`mt-2 p-3 rounded-xl border text-start transition-all animate-fade-in shadow-xs ${result.badgeClass}`}>
      <div className="flex items-center gap-2">
        <i className={`${result.iconClass} text-base shrink-0`}></i>
        <span className="text-xs font-black">
          {isAr ? result.titleAr : result.titleTr}
        </span>
      </div>
      <p className="text-[11px] mt-1 leading-relaxed opacity-90 font-medium">
        {isAr ? result.descAr : result.descTr}
      </p>
    </div>
  );
};

export default DpiCheckerBadge;
