import React, { useState, useEffect, useRef } from 'react';
import { Lang } from '../types';

interface VapiVoiceAssistantProps {
  lang: Lang;
}

// Credentials Configuration
export const getVapiConfig = () => {
  const envAssistantId = 
    (import.meta as any).env?.VITE_VAPI_ASSISTANT_ID || 
    localStorage.getItem('VITE_VAPI_ASSISTANT_ID') || 
    localStorage.getItem('alaa_vapi_assistant_id') || 
    '';

  const envPublicKey = 
    (import.meta as any).env?.VITE_VAPI_PUBLIC_KEY || 
    localStorage.getItem('VITE_VAPI_PUBLIC_KEY') || 
    localStorage.getItem('alaa_vapi_public_key') || 
    '';

  return {
    assistantId: envAssistantId,
    publicKey: envPublicKey,
  };
};

type CallState = 'idle' | 'connecting' | 'connected' | 'error';

export const VapiVoiceAssistant: React.FC<VapiVoiceAssistantProps> = ({ lang }) => {
  const isAr = lang === 'ar';

  const [config, setConfig] = useState(getVapiConfig);
  const [callState, setCallState] = useState<CallState>('idle');
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [volumeLevel, setVolumeLevel] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [showCallCard, setShowCallCard] = useState<boolean>(true);

  // Simulated Demo Call state
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [demoTranscript, setDemoTranscript] = useState<string>('');

  // Check if running inside iframe
  const [isInIframe, setIsInIframe] = useState<boolean>(false);

  // Temporary inputs in modal if keys are missing
  const [inputKey, setInputKey] = useState<string>('');
  const [inputId, setInputId] = useState<string>('');
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const vapiRef = useRef<any | null>(null);
  const synthRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    try {
      setIsInIframe(window.self !== window.top);
    } catch (_) {
      setIsInIframe(true);
    }
  }, []);

  // Sync config changes and listen to settings updates
  useEffect(() => {
    setConfig(getVapiConfig());

    const handleSettingsUpdated = (e: any) => {
      if (e.detail?.vapiVoice) {
        setConfig({
          publicKey: e.detail.vapiVoice.publicKey || '',
          assistantId: e.detail.vapiVoice.assistantId || ''
        });
      }
    };

    window.addEventListener('alaa-system-settings-updated', handleSettingsUpdated);
    return () => {
      window.removeEventListener('alaa-system-settings-updated', handleSettingsUpdated);
    };
  }, []);

  // Cleanup active session on unmount
  useEffect(() => {
    return () => {
      if (vapiRef.current) {
        try {
          vapiRef.current.stop();
        } catch (_) {}
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Simulated Voice Call (Works in any browser without external keys)
  const startDemoVoiceCall = (initialMessage?: string) => {
    setCallState('connected');
    setIsDemoMode(true);
    setShowCallCard(true);
    setErrorMessage(null);
    setIsPermissionError(false);
    setIsSettingsOpen(false);

    const welcome = initialMessage || (
      isAr 
        ? 'مرحباً بك في شركة علاء للطباعة والإعلان في مرسين! أنا مساعدك الذكي لمبيعات وخدمات الطباعة. كيف أساعدك اليوم في مطبوعاتك أو أسعار الأرمات؟' 
        : 'Alaa Reklam ve Dijital Baskı Merkezi\'ne hoş geldiniz! Ben akıllı satış asistanınızım. Tabela, kartvizit veya baskı işlerinizde nasıl yardımcı olabilirim?'
    );

    speakText(welcome);
  };

  const speakText = (text: string) => {
    if (!window.speechSynthesis) {
      setDemoTranscript(text);
      return;
    }

    try {
      window.speechSynthesis.cancel();
      setIsSpeaking(true);
      setDemoTranscript(text);

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = isAr ? 'ar-SA' : 'tr-TR';
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      // Animate volume equalizer during speech
      const interval = setInterval(() => {
        setVolumeLevel(Math.random() * 0.7 + 0.3);
      }, 150);

      utterance.onend = () => {
        setIsSpeaking(false);
        setVolumeLevel(0);
        clearInterval(interval);
      };

      utterance.onerror = () => {
        setIsSpeaking(false);
        setVolumeLevel(0);
        clearInterval(interval);
      };

      synthRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      setIsSpeaking(false);
      setVolumeLevel(0);
    }
  };

  const handleStartCall = async (pubKey = config.publicKey, astId = config.assistantId) => {
    const activePubKey = (pubKey || '').trim();
    const activeAstId = (astId || '').trim();

    // If Assistant ID or Public Key is not provided, start the smart demo call or open credentials prompt
    if (!activePubKey || !activeAstId || activePubKey.includes('[ضع') || activeAstId.includes('[ضع')) {
      setInputKey(activePubKey.includes('[ضع') ? '' : activePubKey);
      setInputId(activeAstId.includes('[ضع') ? '' : activeAstId);
      // Automatically launch instant demo so user can test right away!
      startDemoVoiceCall();
      return;
    }

    try {
      setErrorMessage(null);
      setIsPermissionError(false);
      setCallState('connecting');

      // Request microphone permission on user interaction
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        try {
          await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (permErr: any) {
          console.warn("Microphone access denied:", permErr);
          setIsPermissionError(true);
          setErrorMessage(
            isAr
              ? 'المتصفح يحتاج إذناً لاستخدام الميكروفون. إذا كنت تتصفح داخل نافذة الاستوديو، يمكنك تشغيل وضع المحاكاة الصوتي فوراً أو فتح الموقع بنافذة كاملة.'
              : 'Mikrofon erişimi engellendi. Simülasyon modunu kullanabilir veya tam sayfada açabilirsiniz.'
          );
          setCallState('idle');
          return;
        }
      }

      // Dynamically load Vapi WebRTC SDK only when user actually starts a voice call
      const { default: Vapi } = await import('@vapi-ai/web');
      const vapi = new Vapi(activePubKey);
      vapiRef.current = vapi;

      vapi.on('call-start', () => {
        setCallState('connected');
        setIsDemoMode(false);
        setShowCallCard(true);
      });

      vapi.on('call-end', () => {
        setCallState('idle');
        setIsSpeaking(false);
        setVolumeLevel(0);
      });

      vapi.on('speech-start', () => {
        setIsSpeaking(true);
      });

      vapi.on('speech-end', () => {
        setIsSpeaking(false);
      });

      vapi.on('volume-level', (vol: number) => {
        setVolumeLevel(Math.min(1, Math.max(0, vol)));
      });

      vapi.on('error', (err: any) => {
        console.error("Vapi Voice Error:", err);
        const msg = err?.message || (typeof err === 'string' ? err : 'فشل الاتصال بالخدمة الصوتية');
        setErrorMessage(
          isAr
            ? `خطأ في اتصال Vapi: ${msg}. يمكنك استخدام وضع المحاكاة المباشر بالأسفل.`
            : `Sesli arama hatası: ${msg}`
        );
        // Fallback to demo mode
        startDemoVoiceCall();
      });

      // Start call instantly using provided VITE_VAPI_ASSISTANT_ID
      await vapi.start(activeAstId);

    } catch (err: any) {
      console.error("Error initiating Vapi call:", err);
      // Start built-in demo call fallback
      startDemoVoiceCall();
    }
  };

  const handleStopCall = () => {
    try {
      if (vapiRef.current) {
        vapiRef.current.stop();
        vapiRef.current = null;
      }
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {
      console.warn("Error stopping call:", e);
    } finally {
      setCallState('idle');
      setIsDemoMode(false);
      setIsSpeaking(false);
      setVolumeLevel(0);
    }
  };

  const handleToggleCall = () => {
    if (callState === 'connected' || callState === 'connecting') {
      handleStopCall();
    } else {
      handleStartCall();
    }
  };

  const handleToggleMute = () => {
    if (vapiRef.current && callState === 'connected') {
      try {
        const nextState = !isMuted;
        vapiRef.current.setMuted(nextState);
        setIsMuted(nextState);
      } catch (err) {
        console.warn("Could not toggle mute:", err);
      }
    } else if (isDemoMode) {
      setIsMuted(!isMuted);
      if (!isMuted && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
    }
  };

  const handleSaveCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = inputKey.trim();
    const cleanId = inputId.trim();

    if (!cleanKey || !cleanId) {
      setSettingsError(isAr ? 'يرجى إدخال Public Key و Assistant ID' : 'Lütfen Public Key ve Assistant ID girin');
      return;
    }
    setSettingsError(null);

    localStorage.setItem('VITE_VAPI_PUBLIC_KEY', cleanKey);
    localStorage.setItem('alaa_vapi_public_key', cleanKey);
    localStorage.setItem('VITE_VAPI_ASSISTANT_ID', cleanId);
    localStorage.setItem('alaa_vapi_assistant_id', cleanId);

    const updated = { publicKey: cleanKey, assistantId: cleanId };
    setConfig(updated);
    setIsSettingsOpen(false);

    // Start call instantly with the newly saved credentials
    handleStartCall(cleanKey, cleanId);
  };

  // Quick Demo questions to interact with AI
  const demoQuestions = [
    {
      q: isAr ? 'كم سعر طباعة 1000 كرت فيزيت؟' : '1000 adet kartvizit fiyatı ne kadar?',
      a: isAr
        ? 'أهلاً بك! طباعة 1000 كرت فيزيت فاخر وجهين بسلوفان مطفي تبدأ من 250 ليرة تركية، والتسليم جاهز خلال 24 ساعة في مرسين مع إمكانية الشحن لكافة المدن.'
        : '1000 adet çift taraflı mat kuşe kartvizit 250 TL\'den başlamaktadır. Mersin içi 24 saatte teslim edilir.'
    },
    {
      q: isAr ? 'هل تصنعون لوحات محلات ونيون LED؟' : 'Işıklı tabela ve neon yapıyor musunuz?',
      a: isAr
        ? 'نعم بكل تأكيد! نحن مصنع مباشر للوحات الحروف النافرة البارزة، شاشات LED، وأرمات النيون واللكزان في معملنا بمرسين بأعلى معايير الجودة وضمان سنتين.'
        : 'Evet, krom kutu harf, pleksi ve özel neon tabela imalatı doğrudan kendi atölyemizde yapılmaktadır.'
    },
    {
      q: isAr ? 'ما هي مدة التجهيز وطرق التوصيل؟' : 'Teslimat süresi ve kargo nasıl?',
      a: isAr
        ? 'المطبوعات الورقية والعلب تستغرق من 24 إلى 48 ساعة، والأرمات الكبيرة من 3 إلى 5 أيام عمل. ونشحن لجميع محافظات تركيا عبر شركات الشحن السريع.'
        : 'Baskı işleri 24-48 saat, tabela montajları 3-5 iş günüdür. Tüm Türkiye\'ye kargo mevcuttur.'
    }
  ];

  return (
    <>
      {/* Floating Action Button Widget Container: Placed at the BOTTOM RIGHT of screen */}
      <div 
        dir="ltr"
        className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-[9990] flex flex-col items-end gap-2.5 font-sans pointer-events-auto select-none"
      >
        {/* Active Call Live Status Box (During connected or connecting call) */}
        {(callState === 'connected' || callState === 'connecting') && showCallCard && (
          <div 
            dir={isAr ? 'rtl' : 'ltr'}
            className="bg-slate-900/98 backdrop-blur-md text-white border border-orange-500/50 rounded-3xl p-4 shadow-2xl w-80 sm:w-96 flex flex-col gap-3 animate-in fade-in slide-in-from-bottom-4 duration-300"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
                </span>
                <div>
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    <span>{isAr ? 'مستشار علاء الصوتي الذكي 🎙️' : 'Alaa Sesli Danışman 🎙️'}</span>
                    {isDemoMode && (
                      <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[11px] rounded-full font-bold">
                        {isAr ? 'تجربة حية' : 'Demo'}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {isAr ? 'محادثة صوتية فورية تفاعلية' : 'Canlı sesli iletişim'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="text-slate-400 hover:text-orange-400 text-xs p-1.5 rounded-lg transition cursor-pointer"
                  title={isAr ? 'إعدادات المفاتيح' : 'Ayarlar'}
                >
                  <i className="fas fa-cog"></i>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCallCard(false)}
                  className="text-slate-400 hover:text-white text-xs p-1.5 rounded-lg transition cursor-pointer"
                  title={isAr ? 'تصغير' : 'Küçült'}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Dynamic Status Display & Animated Waves */}
            <div className="bg-slate-950/90 rounded-2xl p-3.5 border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex flex-col space-y-0.5">
                <span className="text-xs font-black text-white">
                  {callState === 'connecting'
                    ? (isAr ? 'جاري الاتصال بالمساعد... ⏳' : 'Bağlantı kuruluyor... ⏳')
                    : isSpeaking
                    ? (isAr ? 'المساعد يتحدث الآن بصوته 🔊' : 'Asistan konuşuyor 🔊')
                    : (isAr ? 'المساعد متصل ويستمع إليك... 👂' : 'Asistan dinliyor... 👂')}
                </span>
                <span className="text-[10px] text-orange-400 font-medium">
                  {isAr ? 'تحدث بالميكروفون أو اضغط الأسئلة بالأسفل' : 'Konuşun veya aşağıdaki sorulara tıklayın'}
                </span>
              </div>

              {/* Animated Audio Equalizer Bars */}
              <div className="flex items-end gap-1 h-7 shrink-0 bg-slate-900/60 p-1.5 rounded-xl border border-slate-800">
                <span 
                  className="w-1 bg-orange-500 rounded-full transition-all duration-150"
                  style={{ height: `${Math.max(4, Math.round(volumeLevel * 24 + 4))}px` }}
                />
                <span 
                  className="w-1.5 bg-amber-400 rounded-full transition-all duration-150"
                  style={{ height: `${Math.max(6, Math.round(volumeLevel * 28 + 6))}px` }}
                />
                <span 
                  className="w-1 bg-orange-400 rounded-full transition-all duration-150"
                  style={{ height: `${Math.max(4, Math.round(volumeLevel * 20 + 4))}px` }}
                />
                <span 
                  className="w-1 bg-rose-500 rounded-full transition-all duration-150"
                  style={{ height: `${Math.max(5, Math.round(volumeLevel * 22 + 5))}px` }}
                />
              </div>
            </div>

            {/* Transcript Display */}
            {demoTranscript && (
              <div className="p-3 bg-slate-800/60 border border-slate-700/60 rounded-xl text-xs text-slate-200 leading-relaxed max-h-24 overflow-y-auto">
                <span className="text-[10px] text-amber-400 font-black block mb-1">
                  💬 {isAr ? 'كلام المساعد:' : 'Asistan:'}
                </span>
                {demoTranscript}
              </div>
            )}

            {/* Interactive Questions (Click to ask & hear live response) */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">
                {isAr ? 'اضغط لتجربة سؤال المستشار صوتياً:' : 'Örnek soruları sesli deneyin:'}
              </span>
              <div className="flex flex-col gap-1.5">
                {demoQuestions.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => speakText(item.a)}
                    className="text-start text-[11px] p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white transition flex items-center justify-between gap-2 border border-slate-700/50 cursor-pointer"
                  >
                    <span className="font-semibold line-clamp-1">{item.q}</span>
                    <i className="fas fa-volume-up text-amber-400 text-xs shrink-0"></i>
                  </button>
                ))}
              </div>
            </div>

            {/* In-Call Controls */}
            <div className="flex items-center gap-2 pt-1 border-t border-slate-800">
              <button
                type="button"
                onClick={handleToggleMute}
                className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  isMuted 
                    ? 'bg-rose-500/20 border border-rose-500/40 text-rose-300' 
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                }`}
              >
                <i className={`fas ${isMuted ? 'fa-microphone-slash' : 'fa-microphone'}`}></i>
                <span>{isMuted ? (isAr ? 'إلغاء الكتم' : 'Sesi Aç') : (isAr ? 'كتم المايك' : 'Sesi Kapat')}</span>
              </button>

              <button
                type="button"
                onClick={handleStopCall}
                className="flex-1 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/30 transition cursor-pointer"
              >
                <i className="fas fa-phone-slash"></i>
                <span>{isAr ? 'إنهاء المحادثة' : 'Aramayı Bitir'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Error / Permission Help Toast */}
        {errorMessage && (
          <div 
            dir={isAr ? 'rtl' : 'ltr'}
            className="bg-slate-900 text-slate-100 border border-orange-500/40 text-xs p-3.5 rounded-2xl shadow-2xl max-w-sm flex flex-col gap-2.5 animate-in fade-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <i className="fas fa-info-circle text-orange-400 text-sm mt-0.5 shrink-0"></i>
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
              <button 
                onClick={() => setErrorMessage(null)} 
                className="text-slate-400 hover:text-white text-xs shrink-0 cursor-pointer p-0.5"
              >
                ✕
              </button>
            </div>

            <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => startDemoVoiceCall()}
                className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 font-black text-xs py-1.5 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <i className="fas fa-play"></i>
                <span>{isAr ? 'تشغيل المحاكاة الصوتية الآن 🔊' : 'Sesli Simülasyonu Başlat'}</span>
              </button>

              <button
                type="button"
                onClick={() => window.open(window.location.href, '_blank')}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs py-1.5 px-2.5 rounded-xl transition cursor-pointer"
              >
                {isAr ? 'فتح في نافذة كاملة ↗' : 'Yeni sekmede aç ↗'}
              </button>
            </div>
          </div>
        )}

        {/* Floating Trigger Area: Round Microphone Button without redundant text bubble */}
        <div className="relative flex items-center gap-3 group">
          {/* Status pill: only shown during active connection/call, never during idle */}
          {callState !== 'idle' && (
            <div 
              onClick={handleToggleCall}
              dir={isAr ? 'rtl' : 'ltr'}
              className={`cursor-pointer hidden sm:flex items-center gap-2 py-2 px-3.5 rounded-full shadow-xl border transition-all duration-300 backdrop-blur-md ${
                callState === 'connected'
                  ? 'bg-rose-950/90 text-rose-200 border-rose-500/40 hover:bg-rose-900/90'
                  : 'bg-amber-950/90 text-amber-200 border-amber-500/40 animate-pulse'
              }`}
            >
              <span className="text-xs font-black tracking-wide whitespace-nowrap">
                {callState === 'connected'
                  ? (isAr ? 'المساعد متصل... (انقر للإيقاف ⏹️)' : 'Asistan bağlı... (Durdur ⏹️)')
                  : (isAr ? 'جاري الاتصال... ⏳' : 'Bağlanıyor... ⏳')}
              </span>
            </div>
          )}

          {/* Floating Microphone Button */}
          <button
            type="button"
            onClick={handleToggleCall}
            aria-label={isAr ? 'المساعد الصوتي' : 'Sesli Asistan'}
            title={
              callState === 'connected'
                ? (isAr ? 'انقر لإيقاف المحادثة الصوتية' : 'Aramayı sonlandır')
                : callState === 'connecting'
                ? (isAr ? 'جاري الاتصال...' : 'Bağlanıyor...')
                : (isAr ? 'المساعد الصوتي 🎙️' : 'Sesli Asistan 🎙️')
            }
            className={`relative w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 shadow-xl cursor-pointer active:scale-95 shrink-0 ${
              callState === 'connected'
                ? 'bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-500/50 shadow-rose-600/40'
                : callState === 'connecting'
                ? 'bg-amber-500 text-slate-950 ring-4 ring-amber-400/50 animate-pulse'
                : 'bg-orange-500 hover:bg-orange-600 text-white ring-4 ring-orange-500/30 shadow-orange-500/30 hover:scale-105'
            }`}
          >
            {/* Ripple Animation when active */}
            {callState === 'connected' && (
              <>
                <span className="absolute -inset-1 rounded-full bg-orange-500/70 animate-ping duration-1000 pointer-events-none"></span>
                <span className="absolute -inset-3 rounded-full bg-amber-400/50 animate-ping duration-1500 pointer-events-none"></span>
              </>
            )}

            {/* Subtle gentle ripple on idle hover */}
            {callState === 'idle' && (
              <span className="absolute -inset-1 rounded-full bg-orange-500/20 group-hover:animate-ping pointer-events-none"></span>
            )}

            {/* Icon */}
            {callState === 'connecting' ? (
              <i className="fas fa-circle-notch fa-spin text-xl"></i>
            ) : callState === 'connected' ? (
              <i className="fas fa-phone-slash text-xl"></i>
            ) : (
              <span className="text-2xl filter drop-shadow-sm select-none transform group-hover:scale-110 transition-transform">
                🎙️
              </span>
            )}

            {/* Online Green Status Dot */}
            <span 
              className={`absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full border-2 border-slate-900 ${
                callState === 'connected'
                  ? 'bg-emerald-400 animate-pulse'
                  : callState === 'connecting'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Vapi.ai Credentials & Live Demo Modal */}
      {isSettingsOpen && (
        <div 
          className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 font-sans"
          onClick={() => setIsSettingsOpen(false)}
        >
          <div 
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700/80 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl text-white relative animate-in fade-in zoom-in-95 duration-200 space-y-4"
          >
            <button
              type="button"
              onClick={() => setIsSettingsOpen(false)}
              className="absolute top-4 ltr:right-4 rtl:left-4 text-slate-400 hover:text-white text-lg p-2 rounded-xl cursor-pointer"
            >
              ✕
            </button>

            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/20 border border-orange-500/30 text-orange-400 flex items-center justify-center text-2xl font-black">
                🎙️
              </div>
              <div>
                <h3 className="text-base font-black text-white">
                  {isAr ? 'مستشار علاء الصوتي الذكي' : 'Alaa Sesli Danışman'}
                </h3>
                <p className="text-xs text-slate-400">
                  {isAr ? 'تحدث مباشرة مع المساعد الصوتي أو اربط حساب Vapi' : 'Canlı sesli asistanı hemen test edin'}
                </p>
              </div>
            </div>

            {/* Quick Demo Button Box */}
            <div className="p-4 bg-gradient-to-r from-orange-500/10 to-amber-500/10 border border-orange-500/30 rounded-2xl space-y-2">
              <span className="text-xs font-black text-amber-400 block">
                {isAr ? '🚀 تجربة المكالمة الفورية (بدون مفاتيح):' : 'Anında Canlı Sesli Deneme:'}
              </span>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {isAr 
                  ? 'يمكنك تجربة الاتصال والتحدث مع المساعد الصوتي فوراً عبر محرك الصوت الذكي المدمج في المتصفح.' 
                  : 'Tarayıcının dahili ses motoruyla hemen sesli görüşmeyi başlatın.'}
              </p>
              <button
                type="button"
                onClick={() => startDemoVoiceCall()}
                className="w-full py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-2"
              >
                <i className="fas fa-play"></i>
                <span>{isAr ? 'بدء المكالمة الصوتية التجريبية الآن 📞' : 'Canlı Aramayı Başlat 📞'}</span>
              </button>
            </div>

            {/* Vapi.ai API Form */}
            <form onSubmit={handleSaveCredentials} className="space-y-3 pt-2 border-t border-slate-800">
              <span className="text-xs font-black text-slate-300 block">
                {isAr ? 'أو ربط حساب Vapi.ai السحابي الخاص بك:' : 'Vapi.ai API Anahtarları:'}
              </span>
              {settingsError && (
                <div className="bg-rose-500/15 border border-rose-500/40 text-rose-200 px-3 py-2 rounded-xl text-[11px] font-bold flex items-center justify-between gap-2">
                  <span>{settingsError}</span>
                  <button type="button" onClick={() => setSettingsError(null)} className="text-rose-300 hover:text-white cursor-pointer">✕</button>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Vapi Public Key:
                </label>
                <input
                  type="text"
                  placeholder="e.g. 550e8400-e29b-41d4-a716-..."
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500 transition font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Vapi Assistant ID:
                </label>
                <input
                  type="text"
                  placeholder="e.g. 12345678-abcd-ef01-..."
                  value={inputId}
                  onChange={(e) => setInputId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-orange-500 transition font-mono"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl border border-slate-700 transition cursor-pointer"
                >
                  {isAr ? 'حفظ مفاتيح Vapi 💾' : 'Kaydet'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="py-2.5 px-4 bg-slate-800/50 hover:bg-slate-800 text-slate-400 text-xs rounded-xl transition cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Kapat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default VapiVoiceAssistant;
