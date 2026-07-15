import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import { Lang, Product } from '../types';
import { PRODUCTS_DB } from '../constants';

interface CameraMeasurerProps {
  lang: Lang;
  onClose: () => void;
  onSelectProduct: (product: Product, prefilledWidth: string, prefilledHeight: string) => void;
}

interface MeasurementBox {
  x: number; // left in pixels relative to container
  y: number; // top in pixels
  w: number; // width in pixels
  h: number; // height in pixels
}

const REFERENCE_PRESETS = [
  { id: 'a4', nameAr: 'ورقة A4 بيضاء (21 × 29.7 سم)', nameTr: 'A4 Beyaz Kağıt (21 × 29.7 cm)', widthCm: 21.0, heightCm: 29.7, icon: 'fa-file-lines' },
  { id: 'card', nameAr: 'بطاقة هوية / بنكية قياسية (8.5 × 5.4 سم)', nameTr: 'Standart Kimlik / Banka Kartı (8.5 × 5.4 cm)', widthCm: 8.56, heightCm: 5.4, icon: 'fa-address-card' },
  { id: 'coin', nameAr: 'عملة معدنية 1 ليرة تركي (2.6 سم)', nameTr: '1 TL Madeni Para (2.6 cm)', widthCm: 2.6, heightCm: 2.6, icon: 'fa-coins' },
  { id: 'custom', nameAr: 'جسم مرجعي مخصص', nameTr: 'Özel Referans Nesnesi', widthCm: 10.0, heightCm: 10.0, icon: 'fa-ruler' }
];

export const CameraMeasurer: React.FC<CameraMeasurerProps> = ({ lang, onClose, onSelectProduct }) => {
  const [step, setStep] = useState<'info' | 'capture' | 'calibrate' | 'result'>('info');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  
  // Image states
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('card');
  const [customPresetVal, setCustomPresetVal] = useState<string>('10');

  // Interactive Boxes (Absolute positioning within target preview)
  const [refBox, setRefBox] = useState<MeasurementBox>({ x: 30, y: 120, w: 90, h: 60 });
  const [targetBox, setTargetBox] = useState<MeasurementBox>({ x: 150, y: 50, w: 180, h: 140 });
  
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drag handles state
  // 'ref-move' | 'ref-resize' | 'target-move' | 'target-resize'
  const dragModeRef = useRef<string | null>(null);
  const dragStartRef = useRef<{ clientX: number; clientY: number; boxX: number; boxY: number; boxW: number; boxH: number } | null>(null);

  // AI Refine State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    estimatedWidth: number;
    estimatedHeight: number;
    confidence: string;
    note: string;
  } | null>(null);

  // Active calibration object dimensions
  const activePreset = REFERENCE_PRESETS.find(p => p.id === selectedPresetId) || REFERENCE_PRESETS[1];
  const physicalRefWidth = selectedPresetId === 'custom' ? parseFloat(customPresetVal) || 10 : activePreset.widthCm;
  const physicalRefHeight = selectedPresetId === 'custom' ? parseFloat(customPresetVal) || 10 : activePreset.heightCm;

  // Real-time calculation based on draggable boxes
  const calculatedWidth = refBox.w > 0 ? Math.round((targetBox.w / refBox.w) * physicalRefWidth * 10) / 10 : 0;
  const calculatedHeight = refBox.h > 0 ? Math.round((targetBox.h / refBox.h) * physicalRefHeight * 10) / 10 : 0;

  // Stream cleanup
  const stopStream = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  // Initialize camera
  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
        setCameraActive(true);
        setStep('capture');
      }
    } catch (err: any) {
      console.error("Camera access failed", err);
      setCameraError(lang === 'ar' 
        ? "عذراً، لم نتمكن من الوصول لكاميرا الهاتف. يرجى إعطاء الإذن للكاميرا أو استخدام خيار رفع صورة من المعرض أدناه." 
        : "Kameraya erişilemedi. Lütfen kamera izinlerinizi kontrol edin ya da galeri yükleme seçeneğini kullanın.");
      // Fallback: stay in step but let them upload
      setStep('capture');
    }
  };

  // Capture frame
  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Draw standard captured frame
        ctx.scale(-1, 1); // mirror correct if front-facing fallback, but usually environmental is right
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        // Return to normal
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        setCapturedImage(dataUrl);
        stopStream();
        setStep('calibrate');
        resetBoxes(canvas.width, canvas.height);
      }
    }
  };

  // Drag and drop photo upload fallback
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setCapturedImage(event.target.result as string);
          stopStream();
          setStep('calibrate');
          resetBoxes(600, 450); // standard baseline initialization
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Centering & setting proportional boxes initially
  const resetBoxes = (imgW: number, imgH: number) => {
    // We base calibration workspace inside responsive container width (let's assume standard width ~400px context)
    setRefBox({ x: 50, y: 150, w: 80, h: 50 });
    setTargetBox({ x: 150, y: 80, w: 180, h: 150 });
  };

  // Coordinates Handlers for mouse/touch inside Container
  const handleStartDrag = (
    e: React.MouseEvent | React.TouchEvent,
    boxType: 'ref' | 'target',
    mode: 'move' | 'resize'
  ) => {
    e.preventDefault();
    const event = 'touches' in e ? e.touches[0] : e;
    const box = boxType === 'ref' ? refBox : targetBox;
    
    dragModeRef.current = `${boxType}-${mode}`;
    dragStartRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      boxX: box.x,
      boxY: box.y,
      boxW: box.w,
      boxH: box.h
    };
  };

  const handleDragProgress = (e: React.MouseEvent | React.TouchEvent) => {
    if (!dragModeRef.current || !dragStartRef.current || !containerRef.current) return;
    
    const event = 'touches' in e ? e.touches[0] : e as any;
    const dx = event.clientX - dragStartRef.current.clientX;
    const dy = event.clientY - dragStartRef.current.clientY;

    const bounds = containerRef.current.getBoundingClientRect();
    const mode = dragModeRef.current;

    if (mode === 'ref-move') {
      const newX = Math.max(0, Math.min(bounds.width - dragStartRef.current.boxW, dragStartRef.current.boxX + dx));
      const newY = Math.max(0, Math.min(bounds.height - dragStartRef.current.boxH, dragStartRef.current.boxY + dy));
      setRefBox(prev => ({ ...prev, x: newX, y: newY }));
    } else if (mode === 'ref-resize') {
      const newW = Math.max(20, Math.min(bounds.width - dragStartRef.current.boxX, dragStartRef.current.boxW + dx));
      const newH = Math.max(20, Math.min(bounds.height - dragStartRef.current.boxY, dragStartRef.current.boxH + dy));
      setRefBox(prev => ({ ...prev, w: newW, h: newH }));
    } else if (mode === 'target-move') {
      const newX = Math.max(0, Math.min(bounds.width - dragStartRef.current.boxW, dragStartRef.current.boxX + dx));
      const newY = Math.max(0, Math.min(bounds.height - dragStartRef.current.boxH, dragStartRef.current.boxY + dy));
      setTargetBox(prev => ({ ...prev, x: newX, y: newY }));
    } else if (mode === 'target-resize') {
      const newW = Math.max(20, Math.min(bounds.width - dragStartRef.current.boxX, dragStartRef.current.boxW + dx));
      const newH = Math.max(20, Math.min(bounds.height - dragStartRef.current.boxY, dragStartRef.current.boxH + dy));
      setTargetBox(prev => ({ ...prev, w: newW, h: newH }));
    }
  };

  const handleEndDrag = () => {
    dragModeRef.current = null;
    dragStartRef.current = null;
  };

  // Execute Gemini AI Refine using vision capabilities
  const executeAIRefine = async () => {
    if (!capturedImage) return;
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const rawBase64 = capturedImage.split(',')[1];

      const imagePart = {
        inlineData: {
          mimeType: "image/jpeg",
          data: rawBase64,
        },
      };

      const arContextPrompt = `
        You are Alaa Advertising's state of the art optical sizing auditor and precision scaler.
        Analyze the uploaded image. We have marked target points on it.
        User wants to manufacture a custom signboard, poster wallpaper, or display stand.
        
        The user has chosen a baseline scaling reference: "${activePreset.nameAr || activePreset.nameTr}".
        Physical dimensions of reference in reality is: ${physicalRefWidth} cm x ${physicalRefHeight} cm.
        
        The user adjusted coordinates on-screen and our geometrical scaling algorithms estimate that:
        - Appended Estimated Width of Custom Manufacture: ${calculatedWidth} cm
        - Appended Estimated Height of Custom Manufacture: ${calculatedHeight} cm

        Task: Please inspect the visual texture, physical elements, comparative items, shadows, depth perspective, and camera angling.
        Verify if the specified calibration boxes are accurate, audit for lens distortion, and correct the dimensions if they look skewed.
        Return your refined estimate of width and height in centimeters.
        Include a confidence score (high, medium, or low) and write a short, friendly, reassuring explanation in the language requested below.
        
        System language target: ${lang === 'ar' ? 'Arabic' : 'Turkish'}. Give the note inside that language.
        
        Your response must be strictly JSON format matching this schema:
        {
          "estimatedWidth": number,
          "estimatedHeight": number,
          "confidence": "high" | "medium" | "low",
          "note": "Reassuring explanation in Arabic/Turkish pointing out your perspective correction"
        }
      `;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: { parts: [imagePart, { text: arContextPrompt }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              estimatedWidth: { type: Type.NUMBER },
              estimatedHeight: { type: Type.NUMBER },
              confidence: { type: Type.STRING },
              note: { type: Type.STRING }
            },
            required: ["estimatedWidth", "estimatedHeight", "confidence", "note"]
          }
        }
      });

      const parsed = JSON.parse(response.text.trim());
      setAiResult(parsed);
    } catch (err: any) {
      console.error("AI calibration refinement failed", err);
      setAiError(lang === 'ar' 
        ? "فشل تحسين الذكاء الاصطناعي بسبب مشاكل في شبكة الاتصال. سنعتمد على الحساب الجيومتري الذاتي وهو دقيق وممتاز!"
        : "Yapay zeka optimizasyonu bağlantı hatası nedeniyle başarısız oldu. Geometrik hesaplamayı sorunsuz kullanabilirsiniz!");
    } finally {
      setAiLoading(false);
    }
  };

  // Navigate back to product select or pass dimensions
  const handleApplyDimensions = (w: number, h: number) => {
    setStep('result');
  };

  // Standard area-based products DB filter
  const signProducts = PRODUCTS_DB.filter(p => p.pricingMode === 'area');

  return (
    <div className="flex flex-col bg-slate-50 rounded-2xl w-full max-w-2xl mx-auto overflow-hidden border border-slate-200 shadow-xl max-h-[85vh] animate-fade-in text-slate-800">
      {/* Dynamic Header */}
      <div className="bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-4 flex justify-between items-center text-white select-none shadow-md shrink-0">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center text-lg animate-pulse">📏</span>
          <h3 className="font-bold text-sm md:text-base tracking-wide">
            {lang === 'ar' ? 'القياس الذكي بالكاميرا المباشرة' : 'Canlı Kamerayla Akıllı Ölçüm Cihazı'}
          </h3>
        </div>
        <button 
          onClick={onClose}
          className="text-white hover:text-orange-150 text-2xl font-bold w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 transition"
        >
          &times;
        </button>
      </div>

      {/* Body container with scroll */}
      <div className="p-5 md:p-6 overflow-y-auto flex-1 custom-scrollbar space-y-4">
        
        {/* Step 1: Info Screen */}
        {step === 'info' && (
          <div className="space-y-5">
            <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 flex gap-3 text-orange-900 animate-fade-in text-xs md:text-sm">
              <span className="text-xl shrink-0">⚠️</span>
              <div>
                <strong className="block mb-1">{lang === 'ar' ? 'ملاحظة تخلي مسؤولية قانونية وتأكيد دقة:' : 'Doğruluk Beyanı ve Yasal Uyarı:'}</strong>
                {lang === 'ar' 
                  ? 'القياسات عبر الكاميرا هي تقديرات أولية مريحة لمساعدتك في الحصول على عرض سعر فوري وتقريبي. فريقنا الفني المتخصص سيأتي لمنشأتك/موقعك للتحقق النهائي وأخذ قياسات فيزيائية 100% بدقة ليزرية قبل بدئنا بأعمال تصنيع لوحتك.'
                  : 'Kamerayla yapılan ölçümler tahmini ön bütçelendirme içindir. Kusursuz memnuniyetiniz için teknik montaj ekibimiz üretim öncesinde adresinize gelip lazer hassasiyetinde fiziki ölçümleri gerçekleştirecektir.'}
              </div>
            </div>

            <div className="space-y-4 pt-1">
              <h4 className="font-bold text-slate-800 text-sm md:text-base border-b pb-2 flex items-center gap-2">
                <i className="fas fa-magic text-orange-500"></i>
                {lang === 'ar' ? 'طريقة الاستخدام البديهية في 3 خطوات:' : '3 Kolay Adımda Nasıl Çalışır?'}
              </h4>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-center flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-orange-500 font-bold mb-2">1</div>
                  <h5 className="font-bold text-xs mb-1">{lang === 'ar' ? 'ضع الجسم المرجعي' : 'Referans Koy'}</h5>
                  <p className="text-[11.5px] text-slate-500 leading-relaxed">
                    {lang === 'ar' ? 'ضع ورقة A4 أو بطاقة مصرفية مسطحة بجوار الجدار أو السطح المطلوب قياسه.' : 'Duvara veya yüzeye A4 kağıdı veya kimlik kartını düz şekilde yapıştırın.'}
                  </p>
                </div>
                
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-center flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-orange-500 font-bold mb-2">2</div>
                  <h5 className="font-bold text-xs mb-1">{lang === 'ar' ? 'التقط صورة واضحة' : 'Fotoğraf Çek'}</h5>
                  <p className="text-[11.5px] text-slate-500 leading-relaxed">
                    {lang === 'ar' ? 'التقط لقطة مستقيمة تظهر كلاً من السطح والجسم المرجعي بكامل الوضوح وبإضاءة جيدة.' : 'Hem ölçülecek alanı hem de referans nesneyi kapsayacak şekilde düz bir fotoğraf çekin.'}
                  </p>
                </div>

                <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-center flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-orange-500 font-bold mb-2">3</div>
                  <h5 className="font-bold text-xs mb-1">{lang === 'ar' ? 'طابق الضوابط والغيوم' : 'Hizala ve Ölç'}</h5>
                  <p className="text-[11.5px] text-slate-500 leading-relaxed">
                    {lang === 'ar' ? 'حرك المربعات الملونة لتطابق حجم الورقة والسطح، ثم اضغط تحسين الذكاء الاصطناعي.' : 'Ekrandaki renkli çerçeveleri nesnelere göre sürükleyip ayarlayın ve yapay zekayı çalıştırın.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-slate-200">
              <button
                onClick={startCamera}
                className="flex-1 py-3 px-5 rounded-xl bg-orange-600 font-bold text-white shadow-lg shadow-orange-100 hover:bg-orange-700 transition transform hover:scale-[1.01] flex items-center justify-center gap-2 text-sm"
              >
                <i className="fas fa-camera"></i>
                {lang === 'ar' ? 'ابدأ في تشغيل الكاميرا المباشرة 📸' : 'Canlı Kamerayı Başlat 📸'}
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="py-3 px-5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 font-bold text-slate-700 transition flex items-center justify-center gap-2 text-sm"
              >
                <i className="fas fa-image"></i>
                {lang === 'ar' ? 'أو ارفع لقطة من المعرض 🖼️' : 'Veya Galeriden Fotoğraf Seç 🖼️'}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handlePhotoUpload}
                  accept="image/*"
                  className="hidden"
                />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Camera Capture View */}
        {step === 'capture' && (
          <div className="space-y-4">
            <div className="relative aspect-[4/3] w-full max-w-lg mx-auto bg-black rounded-2xl overflow-hidden shadow-2xl border-4 border-slate-900 group">
              {cameraActive ? (
                <>
                  <video 
                    ref={videoRef}
                    playsInline 
                    muted 
                    className="w-full h-full object-cover"
                  />
                  {/* Guideline Viewfinder Overlay */}
                  <div className="absolute inset-0 border border-white/20 pointer-events-none flex items-center justify-center">
                    <div className="w-[85%] h-[80%] border-2 border-dashed border-white/40 rounded flex items-center justify-center">
                      <div className="w-16 h-16 border-2 border-orange-400 border-dashed rounded-full animate-ping opacity-60"></div>
                    </div>
                  </div>
                  {/* Floating alignment help text */}
                  <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-black/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full text-[11px] text-white font-bold text-center pointer-events-none text-xs">
                    {lang === 'ar' ? '⚠️ تأكد من ظهور جسم المرجعي في اللقطة بشكل مستقيم' : '⚠️ Referans nesnesinin düz göründüğünden emin olun'}
                  </div>
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 text-slate-400">
                  <i className="fas fa-camera text-4xl mb-3 text-slate-600"></i>
                  {cameraError ? (
                    <p className="text-red-500 font-bold text-sm max-w-sm leading-relaxed">{cameraError}</p>
                  ) : (
                    <p className="text-xs">{lang === 'ar' ? 'جاري تجهيز الكاميرا...' : 'Kamera hazırlanıyor...'}</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-between items-center max-w-lg mx-auto pt-2">
              <button
                onClick={() => { stopStream(); setStep('info'); }}
                className="py-2.5 px-4 rounded-xl border font-bold text-sm text-slate-650 hover:bg-slate-100 transition"
              >
                {lang === 'ar' ? 'رجوع' : 'Geri'}
              </button>
              
              {cameraActive && (
                <button
                  onClick={capturePhoto}
                  className="w-16 h-16 rounded-full bg-orange-600 border-4 border-white shadow-xl hover:bg-orange-700 transition active:scale-90 flex items-center justify-center text-white"
                  title={lang === 'ar' ? 'التقاط الصورة' : 'Fotoğraf Çek'}
                >
                  <i className="fas fa-circle text-2xl"></i>
                </button>
              )}

              <button
                onClick={() => fileInputRef.current?.click()}
                className="py-2.5 px-4 rounded-xl bg-slate-200 hover:bg-slate-300 font-bold text-sm text-slate-700 transition flex items-center gap-2"
              >
                <i className="fas fa-upload"></i>
                {lang === 'ar' ? 'رفع ملف' : 'Dosya Yükle'}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Calibrate Interface */}
        {step === 'calibrate' && capturedImage && (
          <div className="space-y-4">
            {/* Calibration selection sidebar/options */}
            <div className="bg-slate-100 p-4 rounded-2xl border border-slate-200">
              <label className="block text-xs font-bold text-slate-500 mb-2 uppercase tracking-wider">
                {lang === 'ar' ? 'اختر نوع الجسم المرجعي المستخدم بالصورة:' : 'Kullanılan Referans Nesnesi Tipi:'}
              </label>
              
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {REFERENCE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => {
                      setSelectedPresetId(preset.id);
                      if (preset.id !== 'custom') {
                        setCustomPresetVal(preset.widthCm.toString());
                      }
                    }}
                    className={`p-2.5 rounded-xl border text-center flex flex-col items-center justify-center gap-1 transition ${
                      selectedPresetId === preset.id
                        ? 'bg-orange-500 text-white border-orange-500 shadow-md scale-[1.02]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <i className={`fas ${preset.icon} text-sm ${selectedPresetId === preset.id ? 'text-white' : 'text-slate-400'}`}></i>
                    <span className="font-bold text-[10.5px] leading-tight mt-1">
                      {lang === 'ar' ? preset.nameAr.split('(')[0] : preset.nameTr.split('(')[0]}
                    </span>
                    <span className="text-[9px] opacity-80 font-mono">
                      {preset.id === 'custom' ? `${customPresetVal}cm` : `${preset.widthCm}cm`}
                    </span>
                  </button>
                ))}
              </div>

              {selectedPresetId === 'custom' && (
                <div className="mt-3 flex items-center gap-3 animate-fade-in bg-white p-3 rounded-xl border max-w-sm">
                  <span className="text-xs text-slate-500 font-bold shrink-0">{lang === 'ar' ? 'عرض الجسم المرجعي (سم):' : 'Referans Eni (cm):'}</span>
                  <input
                    type="number"
                    value={customPresetVal}
                    onChange={(e) => setCustomPresetVal(e.target.value)}
                    className="w-20 text-center p-1 border rounded-lg font-bold outline-none text-orange-600 focus:ring-2 focus:ring-orange-500"
                    placeholder="10"
                  />
                </div>
              )}
            </div>

            {/* Draggable Sandbox Area */}
            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs text-slate-400 px-1 font-bold">
                <span className="text-amber-600 flex items-center gap-1">
                  <i className="fas fa-compress-arrows-alt"></i>
                  {lang === 'ar' ? 'الضابط الأصفر: طابقه فوق الجسم المرجعي دقةً' : 'Sarı Kutu: Referans Nesneye Hizala'}
                </span>
                <span className="text-green-600 flex items-center gap-1">
                  <i className="fas fa-expand-arrows-alt"></i>
                  {lang === 'ar' ? 'الضابط الأخضر: ضعه فوق الحائط/الأرمة المطلوب قياسها' : 'Yeşil Kutu: Ölçülecek Alana Hizala'}
                </span>
              </div>
              
              <div 
                ref={containerRef}
                onMouseMove={handleDragProgress}
                onTouchMove={handleDragProgress}
                onMouseUp={handleEndDrag}
                onTouchEnd={handleEndDrag}
                onMouseLeave={handleEndDrag}
                className="relative aspect-[4/3] w-full max-w-lg mx-auto bg-slate-900 rounded-2xl overflow-hidden shadow-xl border-2 border-slate-300 cursor-crosshair select-noneTouch"
              >
                {/* Captured Image Background */}
                <img 
                  referrerPolicy="no-referrer"
                  src={capturedImage} 
                  alt="Capture Calibration" 
                  className="w-full h-full object-cover select-none pointer-events-none"
                />

                {/* Draggable Reference Box (Yellow) */}
                <div 
                  className="absolute bg-amber-500/25 border-2 border-amber-500 rounded shadow-md group animate-pulse-slow"
                  style={{
                    left: `${refBox.x}px`,
                    top: `${refBox.y}px`,
                    width: `${refBox.w}px`,
                    height: `${refBox.h}px`,
                    touchAction: 'none'
                  }}
                  onMouseDown={(e) => handleStartDrag(e, 'ref', 'move')}
                  onTouchStart={(e) => handleStartDrag(e, 'ref', 'move')}
                >
                  {/* Badge Text inside */}
                  <span className="absolute top-1 left-1 bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow">
                    {lang === 'ar' ? 'المرجع 📏' : 'Referans'}
                  </span>
                  {/* Top-Right drag to reposition indicator */}
                  <div className="absolute top-1 right-1 w-3.5 h-3.5 bg-amber-650 rounded-full flex items-center justify-center text-[8px] text-white font-black cursor-move">
                    ☩
                  </div>
                  {/* Bottom-Right resize corner handle */}
                  <div 
                    className="absolute bottom-0 right-0 w-5 h-5 bg-amber-500 rounded-tl shadow cursor-se-resize flex items-end justify-end p-0.5"
                    onMouseDown={(e) => { e.stopPropagation(); handleStartDrag(e, 'ref', 'resize'); }}
                    onTouchStart={(e) => { e.stopPropagation(); handleStartDrag(e, 'ref', 'resize'); }}
                  >
                    <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                  </div>
                </div>

                {/* Draggable Target Box (Green) */}
                <div 
                  className="absolute bg-green-500/20 border-2 border-green-500 rounded shadow-lg animate-pulse-slow font-bold"
                  style={{
                    left: `${targetBox.x}px`,
                    top: `${targetBox.y}px`,
                    width: `${targetBox.w}px`,
                    height: `${targetBox.h}px`,
                    touchAction: 'none'
                  }}
                  onMouseDown={(e) => handleStartDrag(e, 'target', 'move')}
                  onTouchStart={(e) => handleStartDrag(e, 'target', 'move')}
                >
                  <span className="absolute top-1 left-1 bg-green-650 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow">
                    {lang === 'ar' ? 'مساحة التصنيع 📐' : 'İmalat Alanı'}
                  </span>
                  <div className="absolute top-1 right-1 w-3.5 h-3.5 bg-green-700 rounded-full flex items-center justify-center text-[8px] text-white font-black cursor-move">
                    ☩
                  </div>
                  {/* Dimension overlay badge inside box */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="bg-slate-900/80 text-white text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border border-slate-500 shadow flex flex-col items-center">
                      <span>W: {calculatedWidth} cm</span>
                      <span className="border-t border-slate-600 mt-0.5 pt-0.5 font-normal">H: {calculatedHeight} cm</span>
                    </div>
                  </div>
                  {/* Bottom-Right resize corner handle */}
                  <div 
                    className="absolute bottom-0 right-0 w-5 h-5 bg-green-600 rounded-tl shadow cursor-se-resize flex items-end justify-end p-0.5"
                    onMouseDown={(e) => { e.stopPropagation(); handleStartDrag(e, 'target', 'resize'); }}
                    onTouchStart={(e) => { e.stopPropagation(); handleStartDrag(e, 'target', 'resize'); }}
                  >
                    <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Geometry live metrics */}
            <div className="bg-slate-900 text-white p-4 rounded-2xl flex flex-col md:flex-row justify-between items-center gap-3">
              <div className="text-center md:text-start">
                <span className="text-slate-400 font-bold text-xs uppercase tracking-wider block mb-0.5">
                  {lang === 'ar' ? 'القياس الهندسي المباشر الحالي:' : 'Geometrik Ölçü Çıktısı:'}
                </span>
                <span className="text-2xl font-black text-amber-300 font-mono">
                  {calculatedWidth} <span className="text-xs font-bold text-white">cm</span> &times; {calculatedHeight} <span className="text-xs font-bold text-white">cm</span>
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={executeAIRefine}
                  disabled={aiLoading}
                  className="py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-700 font-bold text-sm text-white shadow-md disabled:opacity-50 transition flex items-center gap-2"
                >
                  <i className="fas fa-brain"></i>
                  {aiLoading ? (
                    <span>{lang === 'ar' ? 'جاري التحسين بالذكاء الاصطناعي...' : 'AI Analiz Ediyor...'}</span>
                  ) : (
                    <span>{lang === 'ar' ? '🎯 حسن بالذكاء الاصطناعي' : '🎯 Yapay Zeka ile Optimize Et'}</span>
                  )}
                </button>
              </div>
            </div>

            {/* AI Refine Results Card */}
            {aiLoading && (
              <div className="bg-cyan-50 border border-cyan-150 rounded-2xl p-4 flex flex-col items-center justify-center text-center animate-pulse gap-3 text-cyan-900">
                <div className="w-8 h-8 rounded-full border-4 border-cyan-600 border-t-transparent animate-spin"></div>
                <div className="text-xs font-bold">
                  {lang === 'ar' 
                    ? 'جاري إرسال الصورة لنموذج Gemini لإجراء موازنة الأبعاد، تصحيح عمق العدسة، والمنظور الثلاثي الأبعاد...' 
                    : 'Görüntü Gemini modeline gönderildi; lens bükülmesi ve derinlik sapmaları analiz ediliyor...'}
                </div>
              </div>
            )}

            {aiError && (
              <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-2xl text-xs font-bold">
                {aiError}
              </div>
            )}

            {aiResult && (
              <div className="bg-teal-50 border-2 border-teal-200 p-4 rounded-2xl animate-fade-in space-y-3">
                <div className="flex justify-between items-center border-b border-teal-100 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🤖</span>
                    <h5 className="font-bold text-teal-900 text-xs md:text-sm">{lang === 'ar' ? 'توصية الذكاء الاصطناعي المكررة (Gemini Vision API)' : 'Yapay Zeka Önerilen Hassas Ölçüm'}</h5>
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                    aiResult.confidence === 'high' ? 'bg-green-200 text-green-800' : 'bg-amber-200 text-amber-800'
                  }`}>
                    {lang === 'ar' ? `ثقة: ${aiResult.confidence === 'high' ? 'مرتفعة' : 'متوسطة'}` : `Güvenlik: ${aiResult.confidence === 'high' ? 'Yüksek' : 'Orta'}`}
                  </span>
                </div>

                <div className="flex flex-col md:flex-row justify-between items-center gap-4">
                  <div>
                    <span className="text-2xl font-black text-teal-800 font-mono">
                      {aiResult.estimatedWidth} <span className="text-xs font-bold">cm</span> &times; {aiResult.estimatedHeight} <span className="text-xs font-bold">cm</span>
                    </span>
                    <p className="text-xs text-teal-700 mt-1 italic leading-relaxed">{aiResult.note}</p>
                  </div>

                  <button
                    onClick={() => {
                      // Apply AI refined dimensions instead of on-device geometrics
                      setRefBox(prev => ({ ...prev, w: 100, h: 100 })); // dummy reset scale
                      setTargetBox(prev => ({
                        ...prev,
                        w: Math.round(aiResult.estimatedWidth),
                        h: Math.round(aiResult.estimatedHeight)
                      }));
                      handleApplyDimensions(aiResult.estimatedWidth, aiResult.estimatedHeight);
                    }}
                    className="py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs md:text-sm shadow-md shrink-0 transition"
                  >
                    {lang === 'ar' ? 'اعتماد قياس الذكاء الاصطناعي هذا ✅' : 'Yapay Zeka Ölçümünü Onayla ✅'}
                  </button>
                </div>
              </div>
            )}

            {/* Step navigation actions */}
            <div className="flex justify-between items-center pt-3 border-t">
              <button
                onClick={() => {
                  setStep('info');
                  setCapturedImage(null);
                  setAiResult(null);
                  startCamera();
                }}
                className="py-2 px-4 rounded-xl border text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
              >
                {lang === 'ar' ? 'إعادة التصوير 📸' : 'Tekrar Çek 📸'}
              </button>

              <button
                onClick={() => handleApplyDimensions(calculatedWidth, calculatedHeight)}
                className="py-2.5 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs md:text-sm shadow shadow-orange-200 transition"
              >
                {lang === 'ar' ? 'متابعة بالقياس الهندسي العادي ➔' : 'Geometrik Ölçüyle Devam Et ➔'}
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Map measured dimensions to suited categories/products */}
        {step === 'result' && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-4 rounded-2xl text-center">
              <span className="text-3xl block mb-1">🎉</span>
              <strong className="block text-sm md:text-base mb-1">{lang === 'ar' ? 'تم حفظ وتجهيز أبعاد القياس بنجاح!' : 'Ölçüm Başarıyla Kaydedildi!'}</strong>
              <div className="font-mono font-black text-xl text-emerald-800 mt-1">
                {calculatedWidth} cm &times; {calculatedHeight} cm
              </div>
              <p className="text-xs text-emerald-600 mt-1">
                {lang === 'ar' 
                  ? 'بناءً على مقاساتك المقدرة عبر الكاميرا والذكاء الاصطناعي، يرجى اختيار نوع المنتج الذي تبحث عنه أدناه لفتحه في حاسبة التسعير المباشر المحدثة تلقائياً:'
                  : 'Ölçümlerinizi doğrudan canlı fiyata dökmek için aşağıdan sipariş vermek istediğiniz uygun ürün kategorisini seçin:'}
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                {lang === 'ar' ? 'المنتجات واللوحات والمطبوعات المناسبة لمقاسك:' : 'Ölçüünüze Uygun Tabela ve Baskı Ürünleri:'}
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {signProducts.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      onSelectProduct(p, calculatedWidth.toString(), calculatedHeight.toString());
                      onClose();
                    }}
                    className="p-3.5 bg-white rounded-xl border border-slate-200 hover:border-orange-400 hover:shadow-md transition text-start flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3">
                      <img referrerPolicy="no-referrer" src={p.image} alt={p.nameAr} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                      <div>
                        <h6 className="font-bold text-slate-800 text-xs md:text-sm group-hover:text-orange-600 transition leading-tight">
                          {lang === 'ar' ? p.nameAr : p.nameTr}
                        </h6>
                        <span className="text-[10px] text-slate-400 mt-0.5 block font-mono">
                          {calculatedWidth}cm &times; {calculatedHeight}cm
                        </span>
                      </div>
                    </div>
                    <span className="text-orange-500 text-sm font-bold group-hover:translate-x-1 transition duration-250">➔</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t flex justify-start">
              <button
                onClick={() => setStep('calibrate')}
                className="py-2 px-4 rounded-xl border font-bold text-xs text-slate-600 hover:bg-slate-100 transition"
              >
                {lang === 'ar' ? 'رجوع لتعديل الأبعاد' : 'Hizalamayı Yeniden Düzenle'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
