import React, { useState } from 'react';
import { Lang } from '../types';
import { CATEGORIES } from '../constants';
import { generateProductAIImage, assembleProductPrompt } from '../utils/aiProductImagePrompt';

interface AIImageStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  onSelectImageForVisualizer?: (imageUrl: string) => void;
}

export const AIImageStudioModal: React.FC<AIImageStudioModalProps> = ({
  isOpen,
  onClose,
  lang,
  onSelectImageForVisualizer
}) => {
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [weight, setWeight] = useState('');
  const [color, setColor] = useState('');
  const [material, setMaterial] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAr = lang === 'ar';

  if (!isOpen) return null;

  const currentPromptPreview = assembleProductPrompt({
    productName: productName.trim(),
    category: category,
    productDescription: description.trim(),
    weight: weight.trim(),
    color: color.trim(),
    material: material.trim()
  });

  const handleGenerate = async () => {
    if (!productName.trim()) {
      setErrorMsg(isAr ? 'يرجى إدخال اسم المنتج أو وصف الفكرة لتوليد الصورة' : 'Lütfen ürün adını veya fikri girin');
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const imgUrl = await generateProductAIImage({
        productName: productName.trim(),
        category: category || (isAr ? 'مطبعة ريكلام العلاء' : 'Alaa Reklam'),
        productDescription: description.trim(),
        weight: weight.trim(),
        color: color.trim(),
        material: material.trim()
      });

      setGeneratedImage(imgUrl);
    } catch (err: any) {
      console.error("AI Image Generation error:", err);
      setErrorMsg(err.message || (isAr ? 'حدث خطأ أثناء الاتصال بخدمة التوليد' : 'Görsel oluşturma hatası'));
    } finally {
      setIsGenerating(false);
    }
  };

  const sampleIdeas = isAr ? [
    'لوحة أكرليك مضيئة ثلاثية الأبعاد للمطاعم',
    'علبة كرتون مقوى فاخرة للحلويات والشكولاتة',
    'كرت فيزيت فاخر أسود ذهبي مع بصمة حرارية',
    'كيس تسوق ورقي صديق للبيئة للملابس',
    'رول أب إعلاني للمعارض والفعاليات',
    'فلاير بروشور مطوي للمراكز الطبية'
  ] : [
    'Restoranlar için 3D Işıklı Akrilik Tabela',
    'Lüks Tatlı ve Çikolata Kutusu',
    'Altın Yaldızlı Siyah Lüks Kartvizit',
    'Giyim Mağazası Çevre Dostu Kağıt Poşet',
    'Fuar ve Etkinlik Roll-up Banner',
    'Sağlık Merkezi Katlamalı Broşür'
  ];

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in font-sans">
      <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-start">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white p-4 sm:p-5 flex items-center justify-between border-b border-orange-500 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center text-white text-xl font-black shadow-inner">
              <i className="fas fa-magic animate-bounce"></i>
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <span>{isAr ? 'استوديو توليد صور المطبوعات بالذكاء الاصطناعي 🎨' : 'AI Ürün Görseli Oluşturucu 🎨'}</span>
              </h3>
              <p className="text-xs text-amber-100 font-medium mt-0.5">
                {isAr ? 'توليد مسودات صور احترافية للمطبوعات واللوحات الإعلانية بخلفية استوديو بيضاء' : 'Baskı ve reklam ürünleri için yüksek kaliteli AI taslak görselleri üretin'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-black/20 hover:bg-black/40 text-white flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <i className="fas fa-times text-sm"></i>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 custom-scrollbar">
          
          {/* Inputs */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-black text-slate-800 mb-1.5">
                {isAr ? 'اسم المنتج أو الفكرة المطلوب تصويرها *' : 'Ürün veya Fikir Adı *'}
              </label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder={isAr ? 'مثال: لوحة محلات مضيئة / كروت فيزيت فاخرة / علب تغليف...' : 'Örn: Işıklı Tabela / Lüks Kartvizit / Ambalaj Kutusu...'}
                className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-3.5 outline-none text-xs font-extrabold text-slate-900 transition"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-black text-slate-800 mb-1.5">
                  {isAr ? 'الوزن والسمك (الجرام)' : 'Ağırlık & Kalınlık'}
                </label>
                <input
                  type="text"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder={isAr ? 'مثال: 700 غرام / 350 GSM' : 'Örn: 700 gr / 350 GSM'}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl py-2 px-3 outline-none text-xs font-bold text-slate-800 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-800 mb-1.5">
                  {isAr ? 'اللون ونوع الفويل' : 'Renk & Yaldız'}
                </label>
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder={isAr ? 'مثال: ختم ذهبي فويل / أسود ملكي' : 'Örn: Altın yaldız / Siyah'}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl py-2 px-3 outline-none text-xs font-bold text-slate-800 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-800 mb-1.5">
                  {isAr ? 'نوع الخامة' : 'Malzeme Türü'}
                </label>
                <input
                  type="text"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  placeholder={isAr ? 'مثال: ورق مقوى / أكرليك / معدن' : 'Örn: Kuşe / Akrilik / Metal'}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl py-2 px-3 outline-none text-xs font-bold text-slate-800 transition"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black text-slate-800 mb-1.5">
                  {isAr ? 'قسم المطبوعات' : 'Kategori'}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-3.5 outline-none text-xs font-bold text-slate-800 transition cursor-pointer"
                >
                  <option value="">{isAr ? '-- اختر القسم --' : '-- Kategori Seçin --'}</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat.id} value={isAr ? cat.nameAr : cat.nameTr}>
                      {isAr ? cat.nameAr : cat.nameTr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-800 mb-1.5">
                  {isAr ? 'تفاصيل إضافية (اختياري)' : 'Ek Detaylar (İsteğe Bağlı)'}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isAr ? 'مثال: إضاءة خلفية دافئة، عرض على طاولة مكتبية...' : 'Örn: Sıcak aydınlatma, masa üstü sunum...'}
                  className="w-full bg-slate-50 border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-3.5 outline-none text-xs font-bold text-slate-800 transition"
                />
              </div>
            </div>

            {/* Live Prompt Assembly Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">
                {isAr ? '🤖 البرومبت المجمّع تلقائياً للذكاء الاصطناعي (Prompt):' : '🤖 Otomatik Derlenen AI Prompt:'}
              </span>
              <p className="text-[11px] font-semibold text-slate-700 leading-relaxed font-mono">
                "{currentPromptPreview}"
              </p>
            </div>

            {/* Quick Sample Ideas */}
            <div>
              <span className="text-[11px] font-black text-slate-500 block mb-1.5">
                {isAr ? 'أفكار سريعة للتجربة:' : 'Hızlı Deneme Fikirleri:'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {sampleIdeas.map((idea, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setProductName(idea)}
                    className="text-[10px] font-bold bg-orange-50 hover:bg-orange-100 text-orange-900 border border-orange-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                  >
                    ✨ {idea}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Button */}
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="w-full py-3 bg-gradient-to-r from-orange-500 via-orange-600 to-amber-600 hover:from-orange-600 hover:to-amber-700 disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-98"
            >
              {isGenerating ? (
                <>
                  <i className="fas fa-circle-notch fa-spin text-sm"></i>
                  <span>{isAr ? 'جاري رسم وتجسيم الصورة بالذكاء الاصطناعي...' : 'AI Görsel Üretiliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-sparkles text-sm"></i>
                  <span>{isAr ? 'توليد الصورة الآن ✨' : 'Görseli Oluştur ✨'}</span>
                </>
              )}
            </button>
          </div>

          {/* Error Alert */}
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-3 text-xs text-red-700 font-bold flex items-center gap-2">
              <i className="fas fa-exclamation-circle text-red-500 text-sm"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Generated Result Output */}
          {generatedImage && (
            <div className="bg-slate-50 border-2 border-orange-200 rounded-3xl p-4 text-center space-y-4 animate-scale-up">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-black text-[11px] border border-emerald-300">
                <i className="fas fa-check-circle text-emerald-600"></i>
                <span>{isAr ? 'تم توليد مسودة الصورة بنجاح 🎉' : 'Görsel Başarıyla Oluşturuldu 🎉'}</span>
              </div>

              <div className="max-w-xs mx-auto rounded-2xl overflow-hidden border border-slate-200 shadow-md bg-white">
                <img
                  src={generatedImage}
                  alt={productName || 'Generated product'}
                  className="w-full h-auto object-cover" loading="lazy" decoding="async"  width={400} height={400}/>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <a
                  href={generatedImage}
                  download={`alaa-ai-${Date.now()}.png`}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-xs"
                >
                  <i className="fas fa-download text-xs"></i>
                  <span>{isAr ? 'تحميل الصورة' : 'İndir'}</span>
                </a>

                {onSelectImageForVisualizer && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectImageForVisualizer(generatedImage);
                      onClose();
                    }}
                    className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <i className="fas fa-magic text-xs"></i>
                    <span>{isAr ? 'تركيب الشعار عليها 🖼️' : 'Logonuzu Ekleyin 🖼️'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 p-3 px-6 text-center text-[11px] text-slate-500 font-medium shrink-0">
          {isAr
            ? 'يمكنك حفظ ورسم مسودات لمنتجاتك لطلب تصميم ومطبوعات مماثلة لها عبر المتجر'
            : 'Oluşturulan AI görselleri baskı ve tasarım taleplerinizde ilham kaynağı olarak kullanılabilir.'}
        </div>

      </div>
    </div>
  );
};
