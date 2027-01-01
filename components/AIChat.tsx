import React, { useState, useEffect, useRef } from 'react';
import { Lang, ChatMessage, Product } from '../types';
import { PRODUCTS_DB, CONTACT_INFO } from '../constants';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { extractBudgetFromText, recommendProductsByBudget } from '../utils/budgetRecommender';

interface AIChatProps {
  lang: Lang;
  setPage?: (page: string) => void;
  initialQuery?: string;
  onConsumedInitialQuery?: () => void;
  onAddToCart?: (product: Product) => void;
  onAddToFavorites?: (productId: string) => void;
  onSelectProduct?: (productId: string) => void;
}

export const AIChat: React.FC<AIChatProps> = ({
  lang,
  setPage,
  initialQuery,
  onConsumedInitialQuery,
  onAddToCart,
  onAddToFavorites,
  onSelectProduct
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const initialGreeting = lang === 'ar'
    ? 'مرحباً بك! 👋 أنا الأستاذ علاء، مستشار المبيعات الذكي. كيف يمكنني مساعدتك اليوم؟ (هل تبحث عن منتج معين، تريد تقديم طلب، أم لديك استفسار عن الأسعار والتصاميم؟)'
    : 'Merhaba! 👋 Ben Alaa Bey, Akıllı Satış Danışmanı. Bugün size nasıl yardımcı olabilirim? (Özel bir ürün mü arıyorsunuz, sipariş vermek mi istersiniz, yoksa fiyatlar ve tasarımlar hakkında sorunuz mu var?)';

  const initialOptions = lang === 'ar' ? [
    { text: '🛒 اقتراح باقة افتتاح متجر جديد', query: 'أريد باقة المنتجات والمطبوعات واللوحات الموصى بها لافتتاح متجر جديد.' },
    { text: '🏗️ لوحات واجهات المحلات (أرمات 3D)', query: 'أريد تفاصيل وتكلفة تركيب لوحة حروف بارزة مضيئة 3D لواجهة المحل.' },
    { text: '📦 أكياس ورقية وعلب بمقاس مخصص', query: 'أحتاج أسعار وتفاصيل تصنيع علب كرتون وأكياس ورقية فاخرة بشعارنا.' },
    { text: '💳 كروت فيزيت وهوية تجارية كاملة', query: 'ما هي أسعار كروت الفيزيت والبروشورات وتصميم الهوية البصرية للشركات؟' }
  ] : [
    { text: '🛒 Yeni Mağaza Açılış Paketi', query: 'Yeni bir mağaza açılışı için gerekli tabela, matbaa ve promosyon ürün tavsiyeleri istiyorum.' },
    { text: '🏗️ Mağaza Tabela (3D LED Kutu Harf)', query: 'Mağaza dış cephe 3D LED ışıklı tabela tasarımı ve fiyat teklifi istiyorum.' },
    { text: '📦 Özel Ölçü Karton Kutu & Çanta', query: 'Markalı karton çanta ve özel üretim ürün kutuları fiyatlarını almak istiyorum.' },
    { text: '💳 Kartvizit & Kurumsal Baskılar', query: 'Kartvizit, broşür ve kurumsal kimlik tasarımı paketlerinizin fiyatları nedir?' }
  ];

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      text: initialGreeting,
      sender: 'ai',
      timestamp: new Date(),
      options: initialOptions
    }
  ]);

  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const lastHandledInitialRef = useRef<string>('');
  useEffect(() => {
    const cleanQ = (initialQuery || '').trim();
    if (cleanQ && cleanQ !== lastHandledInitialRef.current) {
      lastHandledInitialRef.current = cleanQ;
      const userMsg: ChatMessage = {
        id: `init_${Date.now()}`,
        text: cleanQ,
        sender: 'user',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, userMsg]);
      generateAIResponse(cleanQ);
      onConsumedInitialQuery?.();
    }
  }, [initialQuery]);

  const handleAddToCartClick = (prod: Product) => {
    if (onAddToCart) {
      onAddToCart(prod);
    } else {
      window.dispatchEvent(new CustomEvent('alaa-add-to-cart', { detail: { product: prod, quantity: 1 } }));
    }
    showToast(lang === 'ar' ? `تمت إضافة "${prod.nameAr}" إلى سلة المشتريات` : `"${prod.nameTr}" sepete eklendi`);
  };

  const handleAddToFavClick = (prodId: string, prodName: string) => {
    if (onAddToFavorites) {
      onAddToFavorites(prodId);
    } else {
      window.dispatchEvent(new CustomEvent('alaa-add-to-favorite', { detail: { productId: prodId } }));
    }
    showToast(lang === 'ar' ? `تمت إضافة "${prodName}" إلى قائمة المفضلة` : `"${prodName}" favorilere eklendi`);
  };

  const parseMessageProducts = (text: string): { cleanText: string; products: Product[] } => {
    const productTagRegex = /\[PRODUCT:\s*([A-Za-z0-9_-]+)\]/g;
    const foundIds: string[] = [];
    let match: RegExpExecArray | null;

    while ((match = productTagRegex.exec(text)) !== null) {
      if (match[1]) foundIds.push(match[1]);
    }

    const cleanText = text.replace(productTagRegex, '').trim();
    const matchedProducts: Product[] = [];

    foundIds.forEach(id => {
      const prod = PRODUCTS_DB.find(p => p.id === id || p.id.toLowerCase() === id.toLowerCase());
      if (prod && !matchedProducts.some(p => p.id === prod.id)) {
        matchedProducts.push(prod);
      }
    });

    return { cleanText, products: matchedProducts };
  };

  const parseAIResponsePayload = (rawInput: string, userQuery: string) => {
    let rawText = rawInput;
    let parsedOptions: { text: string; query: string }[] | undefined = undefined;

    const optionsMatch = rawText.match(/\[OPTIONS\]([\s\S]*?)\[\/OPTIONS\]/);
    if (optionsMatch) {
      rawText = rawText.replace(/\[OPTIONS\][\s\S]*?\[\/OPTIONS\]/, '').trim();
      const optionsBlock = optionsMatch[1];
      parsedOptions = optionsBlock
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && line.includes('|'))
        .map(line => {
          const parts = line.split('|');
          return {
            text: parts[0]?.trim() || '',
            query: parts[1]?.trim() || ''
          };
        }).filter(opt => opt.text && opt.query);
    }

    if (!parsedOptions || parsedOptions.length === 0) {
      const qLower = userQuery.toLowerCase();
      if (qLower.includes('لوحة') || qLower.includes('أرمة') || qLower.includes('tabela')) {
        parsedOptions = [
          { text: lang === 'ar' ? '✨ حروف بارزة 3D LED' : '✨ 3D Işıklı Kutu Harf', query: 'أريد معرفة عروض وأسعار حروف بارزة 3D مضيئة ليد' },
          { text: lang === 'ar' ? '📐 طلب معاينة وقياس مجاني' : '📐 Ücretsiz Keşif & Ölçüm', query: 'كيف يمكن ترتيب زيارة أو قياس موقع اللوحة في مرسين؟' }
        ];
      } else {
        parsedOptions = [
          { text: lang === 'ar' ? '📞 اتصال هاتفي مباشر' : '📞 Doğrudan Müşteri Hattı', query: 'أريد الاتصال هاتفياً مع إدارة الشركة.' },
          { text: lang === 'ar' ? '📦 تصفح أقسام المتجر' : '📦 Mağaza Kategorileri', query: 'ما هي الأقسام المتوفرة في الكتالوج؟' }
        ];
      }
    }

    return { cleanText: rawText, parsedOptions };
  };

  const buildLocalSimulatorReply = (userQuery: string): { text: string; options: { text: string; query: string }[] } | null => {
    const q = userQuery.trim();
    const qLower = q.toLowerCase();
    const detectedBudget = extractBudgetFromText(q);
    const isFollowUpOrBudgetIntent =
      Boolean(detectedBudget) ||
      qLower.includes('متابعة بخصوص منتج') ||
      qLower.includes('ميزاني') ||
      qLower.includes('أرخص') ||
      qLower.includes('ارخص') ||
      qLower.includes('بديل') ||
      qLower.includes('ما عجبني') ||
      qLower.includes('ماعجبني') ||
      qLower.includes('أعلى من') ||
      qLower.includes('bütçe') ||
      qLower.includes('alternatif') ||
      qLower.includes('beğenmedim');

    if (!isFollowUpOrBudgetIntent) return null;

    if (qLower.includes('حفظ طلبي وميزانيتي للإدارة') || qLower.includes('تأكيد إرسال الملاحظة للإدارة')) {
      fetch('/api/contact-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: lang === 'ar' ? 'عميل عبر مستشار المبيعات' : 'Satış Danışmanı Ziyaretçisi',
          subject: lang === 'ar' ? 'ملاحظة وميزانية عميل عبر مستشار المبيعات' : 'Satış Danışmanı Bütçe & Geri Bildirim',
          message: `سياق المحادثة:\n${messages.slice(-4).map((m) => `${m.sender === 'user' ? 'العميل' : 'مستشار المبيعات'}: ${m.text}`).join('\n')}`,
        }),
      }).catch(() => {});

      return {
        text: lang === 'ar'
          ? 'تكرم عينك، وصل طلبك وميزانيتك لفريقنا! 😉 رح يظبّطولك أحلى عرض قريب ويردّوا عليك بسرعة.'
          : 'Talebiniz ve bütçeniz satış ekibimize iletildi! Uzmanımız en uygun teklifle size dönüş yapacaktır.',
        options: [
          { text: lang === 'ar' ? '🛍️ شوف خيارات تانية بحدود 500 TL' : '🛍️ 500 TL Altı Ürünler', query: 'اقترح لي منتجات بميزانية 500 TL' },
        ],
      };
    }

    const matchedSource = PRODUCTS_DB.find((p) => q.includes(p.nameAr) || (p.nameTr && q.includes(p.nameTr)));
    const rec = recommendProductsByBudget({
      maxBudget: detectedBudget,
      sourceProductId: matchedSource?.id,
      queryText: q,
      limit: 3,
    });

    const picks = rec.exactMatches.length > 0 ? rec.exactMatches : rec.closestAbove;
    const productTags = picks.map((p) => `[PRODUCT: ${p.id}]`).join(' ');

    const textAr = detectedBudget
      ? picks.length > 0
        ? `يا هلا وغلا! على راسي، الميزانية (${detectedBudget} TL) ومنطلعلك منها شغل يبيّض الوش 😉\nشوف هالخيارات الحلوة القريبة من ميزانيتك:\n\n${productTags}\n\nإذا لسه بدك توفّر أكتر، فينا نعدّل الخامة أو المقاس ونطلّعه بسعر أريح — وإذا عجبك واحد، ضيفه للسلة وخلّي الباقي علينا!`
        : `يا هلا فيك! ما تقلق أبداً، السعر مو مشكلة 😉 إذا الميزانية (${detectedBudget} TL) أقل من الجاهز، منقدر نزغّر المقاس شوي أو نبدّل الخامة لبديل اقتصادي وبيطلع شغل مرتّب كتير. شو رأيك نبعث طلبك لفريقنا يظبّطولك عرض خاص؟`
      : `أهلين فيك يا غالي 👋 قلّي بس شو اللي ببالك أو قدّيش ميزانيتك، وبظبّطلك أحلى بديل (سواء بتعديل الخامة أو المقاس) بدون ما تضغط حالك:\n${picks.length > 0 ? `\nهي شوية خيارات قريبة ممكن تعجبك:\n${productTags}` : ''}\n\nاكتبلي الميزانية اللي بتريحك وبنبدأ فوراً 😊`;

    const textTr = detectedBudget
      ? picks.length > 0
        ? `Selam! ${detectedBudget} TL bütçene göre en güzel alternatifleri hemen çıkardım:\n\n${productTags}\n\nDaha ekonomik olsun dersen ölçü veya malzemeyi değiştirip daha uygun yapabiliriz. Beğendiğini sepete ekleyebilirsin!`
        : `Hiç dert etme! ${detectedBudget} TL altında hazır ürün olmasa da ölçü veya malzemeyi değiştirerek bütçene uygun özel üretim yapabiliriz. İstersen ekibimize iletip özel teklif hazırlatalım?`
      : `Selam! Aklındakini veya bütçeni yaz, sana en uygun ve ekonomik seçeneği hemen önereyim.\n${picks.length > 0 ? `\nAlternatif öneriler:\n${productTags}` : ''}`;

    return {
      text: lang === 'ar' ? textAr : textTr,
      options: lang === 'ar'
        ? [
            { text: '💡 اقترح خامة أو مقاس أوفر', query: 'اقترح لي بديل أوفر بتغيير الخامة أو المقاس' },
            { text: '💰 خيارات بحدود 500 TL', query: 'اقترح لي منتجات بميزانية 500 TL' },
            { text: '📩 ابعت طلبي للإدارة يظبّطولي عرض', query: 'حفظ طلبي وميزانيتي للإدارة' },
          ]
        : [
            { text: '💡 Daha ekonomik ölçü/malzeme', query: 'Daha ekonomik malzeme veya ölçü alternatifi öner' },
            { text: '💰 500 TL civarı öneriler', query: 'Bütçem 500 TL ürün öner' },
            { text: '📩 Talebimi ekibe ilet', query: 'حفظ طلبي وميزانيتي للإدارة' },
          ],
    };
  };

  const generateAIResponse = async (userQuery: string) => {
    const localReply = buildLocalSimulatorReply(userQuery);
    if (localReply) {
      setMessages(prev => [...prev, {
        id: `local_${Date.now()}`,
        text: localReply.text,
        sender: 'ai',
        timestamp: new Date(),
        options: localReply.options,
      }]);
      return;
    }

    setIsTyping(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 28000);
    const streamMsgId = `ai_${Date.now()}`;
    let streamBubbleCreated = false;

    try {
      const productsCatalog = PRODUCTS_DB.map(p => 
        `ID: ${p.id} | الاسم: ${p.nameAr} / ${p.nameTr} | السعر: ${p.price || 'حسب المقاس'} TL`
      ).join('\n');

      const requestPayload = JSON.stringify({
        prompt: userQuery,
        mode: 'chat',
        lang,
        productsCatalog
      });

      let fullRawText = '';

      const streamRes = await fetch("/api/ai-chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestPayload,
        signal: controller.signal
      });

      const contentType = streamRes.headers.get("content-type") || "";
      if (streamRes.ok && streamRes.body && contentType.includes("text/event-stream")) {
        const reader = streamRes.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let sseBuffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const lines = sseBuffer.split("\n");
          sseBuffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const evt = JSON.parse(jsonStr);
              if (typeof evt?.delta === "string" && evt.delta.length > 0) {
                fullRawText += evt.delta;
                // Hide partial [OPTIONS]... block while streaming so raw markup never flashes
                const displayWhileStreaming = fullRawText.replace(/\[OPTIONS\][\s\S]*$/, '').trim();
                if (!streamBubbleCreated) {
                  streamBubbleCreated = true;
                  setIsTyping(false);
                  setMessages(prev => [...prev, {
                    id: streamMsgId,
                    text: displayWhileStreaming,
                    sender: 'ai',
                    timestamp: new Date()
                  }]);
                } else {
                  setMessages(prev => prev.map(m =>
                    m.id === streamMsgId ? { ...m, text: displayWhileStreaming } : m
                  ));
                }
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } else {
        // Fallback to standard JSON endpoint if SSE is unavailable
        const res = await fetch("/api/ai-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestPayload,
          signal: controller.signal
        });
        const data = await res.json();
        fullRawText = data.text || '';
      }

      const { cleanText, parsedOptions } = parseAIResponsePayload(fullRawText, userQuery);

      if (streamBubbleCreated) {
        setMessages(prev => prev.map(m =>
          m.id === streamMsgId
            ? { ...m, text: cleanText, options: parsedOptions }
            : m
        ));
      } else {
        setMessages(prev => [...prev, {
          id: streamMsgId,
          text: cleanText,
          sender: 'ai',
          timestamp: new Date(),
          options: parsedOptions
        }]);
      }

    } catch (error) {
      console.error("AI Error:", error);
      const fallbackMsg = {
        id: Date.now().toString(),
        text: lang === 'ar' 
          ? 'حدث خطأ مؤقت أثناء معالجة الطلب. يمكنك إعادة المحاولة أو التواصل مع قسم الدعم الفني المباشر داخل حسابك.' 
          : 'Geçici bir hata oluştu. Lütfen tekrar deneyin veya müşteri paneli canlı destek üzerinden bizimle iletişime geçin.',
        sender: 'ai' as const,
        timestamp: new Date(),
        options: [
          { text: lang === 'ar' ? 'إعادة المحاولة' : 'Tekrar Dene', query: userQuery },
          { text: lang === 'ar' ? 'الدعم الفني المباشر' : 'Canlı Destek', query: 'أريد التواصل مع خدمة العملاء.' }
        ]
      };
      if (streamBubbleCreated) {
        setMessages(prev => prev.map(m => m.id === streamMsgId ? fallbackMsg : m));
      } else {
        setMessages(prev => [...prev, fallbackMsg]);
      }
    } finally {
      clearTimeout(timeoutId);
      setIsTyping(false);
    }
  };

  const handleSuggestionClick = (queryText: string) => {
    if (isTyping) return;
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      text: queryText,
      sender: 'user',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, userMsg]);
    generateAIResponse(queryText);
  };

  const handleSend = () => {
    if (!input.trim() || isTyping) return;
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      text: input,
      sender: 'user',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    generateAIResponse(userMsg.text);
  };

  return (
    <div
      className="container mx-auto px-2 sm:px-4 py-4 md:py-6 max-w-4xl min-h-[480px] flex flex-col animate-fade-in font-sans"
      style={{ height: 'calc(100dvh - var(--header-height, 148px) - 24px)' }}
    >
      
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[10000] bg-slate-900/95 text-white px-5 py-3 rounded-2xl shadow-2xl border border-orange-500/40 text-xs font-extrabold flex items-center gap-2.5 animate-slide-up"
          style={{ top: '16px' }}
        >
          <i className="fas fa-check-circle text-emerald-400 text-sm"></i>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Agentic UI Agent Header Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 rounded-t-3xl p-4 sm:p-5 text-white flex items-center justify-between shadow-2xl shrink-0 border-b border-orange-500/30">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 sm:w-14 sm:h-14 bg-gradient-to-tr from-orange-600 to-orange-500 rounded-2xl flex items-center justify-center border-2 border-orange-400/40 relative shrink-0 shadow-lg shadow-orange-500/30 ring-2 ring-orange-500/50">
            <i className="fas fa-robot text-xl sm:text-2xl text-white"></i>
            <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-slate-900"></span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                {lang === 'ar' ? 'المساعد علاء - Agentic AI' : 'Alaa AI Agent Assistant'}
              </h1>
              <Badge variant="amber" className="text-[10px] px-2 py-0.5">
                Agent Active
              </Badge>
            </div>
            <p className="text-orange-200/90 text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 mt-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              {lang === 'ar' ? 'مستشار المبيعات التفاعلي | شركة العلاء بمرسين' : 'Canlı Etkileşimli Satış Asistanı | Alaa Reklam'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem('alaa_active_dashboard_tab', 'support');
              } catch (_) {}
              window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'support' }));
              if (setPage) {
                setPage('profile');
              } else {
                window.location.hash = '#/profile';
              }
            }}
            className="bg-orange-600 hover:bg-orange-700 active:scale-95 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition shadow-sm cursor-pointer"
          >
            <i className="fas fa-headset text-sm"></i>
            <span className="hidden sm:inline">{lang === 'ar' ? 'الدعم الفني' : 'Canlı Destek'}</span>
          </button>
          <a
            href={`tel:${CONTACT_INFO.phone}`}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 active:scale-95 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition shadow-sm cursor-pointer"
          >
            <i className="fas fa-phone-alt text-xs"></i>
            <span className="hidden sm:inline">{lang === 'ar' ? 'اتصال' : 'Arayın'}</span>
          </a>
        </div>
      </div>

      {/* Agentic Messages Stream */}
      <div className="flex-1 bg-slate-50 dark:bg-slate-950 border-x border-slate-200/80 dark:border-slate-800 p-3 sm:p-5 overflow-y-auto custom-scrollbar space-y-4 relative">
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#f97316_1px,transparent_1px)] [background-size:16px_16px]"></div>

        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          const parsed = !isUser ? parseMessageProducts(msg.text) : { cleanText: msg.text, products: [] };

          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start items-start gap-2.5'} relative z-10`}>
              {/* Agent Avatar */}
              {!isUser && (
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-extrabold flex items-center justify-center text-xs shrink-0 shadow-md shadow-orange-500/20 border border-orange-400/30 mt-1">
                  علاء
                </div>
              )}

              {/* Message Bubble */}
              <div className={`max-w-[88%] sm:max-w-[78%] rounded-2xl p-4 shadow-sm text-xs sm:text-sm leading-relaxed ${
                isUser 
                  ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-tr-none shadow-orange-500/10 font-medium' 
                  : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-tl-none border border-slate-200/90 dark:border-slate-800 border-l-4 border-l-orange-500'
              }`}>
                {/* Agent Reasoning Badge */}
                {!isUser && (
                  <div className="text-[10px] font-bold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/50 px-2 py-0.5 rounded-md inline-flex items-center gap-1.5 mb-2 border border-orange-200/60 dark:border-orange-800/40">
                    <i className="fas fa-brain text-orange-500"></i>
                    <span>{lang === 'ar' ? 'مساعد علاء الذكي - تحليل وتوجيه الطلب' : 'Alaa AI Agent - Catalog Reasoning'}</span>
                  </div>
                )}

                {/* Text Content */}
                <p className="whitespace-pre-wrap font-medium">{parsed.cleanText}</p>

                {/* Embedded Interactive Product Cards */}
                {parsed.products.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <span className="text-[10px] font-black text-orange-600 dark:text-orange-400 uppercase flex items-center gap-1">
                      <i className="fas fa-store"></i>
                      {lang === 'ar' ? 'المنتجات الموصى بها لمشروعك:' : 'Tavsiye Edilen Ürünler:'}
                    </span>
                    <div className="grid grid-cols-1 gap-2">
                      {parsed.products.map((prod) => {
                        const prodName = lang === 'ar' ? prod.nameAr : prod.nameTr;
                        const prodDesc = lang === 'ar' ? prod.descAr : prod.descTr;
                        return (
                          <div key={prod.id} className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-2.5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
                            <button
                              type="button"
                              onClick={() => onSelectProduct?.(prod.id)}
                              className="flex items-center gap-2.5 w-full sm:w-auto text-start cursor-pointer hover:opacity-85 transition"
                            >
                              <img
                                src={getProductDefaultImage(prod)}
                                alt={prodName}
                                className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0" loading="lazy" decoding="async"  width={48} height={48}/>
                              <div>
                                <h4 className="font-extrabold text-slate-900 dark:text-white text-xs line-clamp-1">{prodName}</h4>
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">{prodDesc}</p>
                                <span className="text-[10px] font-black text-orange-600 bg-orange-50 dark:bg-orange-950/60 px-1.5 py-0.5 rounded mt-0.5 inline-block border border-orange-200/50">
                                  {prod.price ? <span dir="ltr" className="inline-block">{prod.price} TL</span> : (lang === 'ar' ? 'حسب القياس' : 'Ölçüye göre')}
                                </span>
                              </div>
                            </button>

                            {/* Action Buttons */}
                            <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-slate-700">
                              <Button
                                size="sm"
                                onClick={() => handleAddToCartClick(prod)}
                                className="text-[11px] h-8 px-3"
                              >
                                <i className="fas fa-cart-plus text-[10px]"></i>
                                <span>{lang === 'ar' ? 'إضافة للسلة' : 'Sepete Ekle'}</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleAddToFavClick(prod.id, prodName)}
                                className="text-[11px] h-8 px-2.5 text-rose-600 border-rose-200 hover:bg-rose-50"
                              >
                                <i className="fas fa-heart"></i>
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Agentic Prompt Chips */}
                {!isUser && msg.options && msg.options.length > 0 && (
                  <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] text-orange-600 dark:text-orange-400 font-black uppercase flex items-center gap-1">
                      <i className="fas fa-sparkles"></i>
                      {lang === 'ar' ? 'الخيارات الموصى بها بنقرة واحدة:' : 'Hızlı yanıt için öneriler:'}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {msg.options.map((opt, oIdx) => (
                        <button
                          key={oIdx}
                          onClick={() => handleSuggestionClick(opt.query)}
                          disabled={isTyping}
                          className="agentic-prompt-chip w-full text-start bg-gradient-to-r from-orange-50/80 via-amber-50/60 to-orange-50/80 hover:from-orange-500 hover:to-amber-500 text-slate-800 hover:text-white dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-orange-500 disabled:opacity-50 text-xs font-black px-3.5 py-2.5 rounded-xl border border-orange-200/80 dark:border-slate-700 transition-all shadow-xs flex items-center justify-between cursor-pointer group"
                        >
                          <span className="truncate pe-1">{opt.text}</span>
                          <i className="fas fa-arrow-left text-[10px] opacity-60 group-hover:opacity-100 group-hover:-translate-x-1 transition-transform"></i>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Timestamp */}
                <div className="flex items-center justify-end gap-1 mt-2 text-[10px] opacity-70">
                  <span>{msg.timestamp.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Animated Thinking Indicator */}
        {isTyping && (
          <div className="flex justify-start items-start gap-2.5 relative z-10">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-extrabold flex items-center justify-center text-xs shrink-0 shadow-md border border-orange-400/30">
              علاء
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl rounded-tl-none p-3.5 border border-slate-200/90 dark:border-slate-800 flex gap-2 shadow-xs items-center">
              <span className="text-xs text-orange-600 dark:text-orange-400 font-black animate-pulse flex items-center gap-1.5">
                <i className="fas fa-brain animate-spin text-orange-500"></i>
                {lang === 'ar' ? 'الأستاذ علاء يبحث في الكتالوج والتصاميم...' : 'Alaa AI Agent katalogda arıyor...'}
              </span>
              <div className="w-2 h-2 bg-orange-500 rounded-full animate-bounce"></div>
              <div className="w-2 h-2 bg-amber-500 rounded-full animate-bounce animation-delay-200"></div>
              <div className="w-2 h-2 bg-orange-600 rounded-full animate-bounce animation-delay-400"></div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Agentic Animated Input Box */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-0 rounded-b-3xl p-3 sm:p-4 shadow-2xl shrink-0">
        
        {/* Quick Suggestion Pills above Input */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 custom-scrollbar text-[11px] font-bold text-slate-600 dark:text-slate-300">
          <span className="text-[10px] text-orange-600 uppercase shrink-0 font-extrabold">{lang === 'ar' ? 'سريع:' : 'Hızlı:'}</span>
          <button
            onClick={() => handleSuggestionClick(lang === 'ar' ? 'أريد أسعار حروف بارزة مضيئة 3D لواجهة المحل' : '3D LED tabela fiyatları')}
            className="bg-orange-50 dark:bg-slate-800 hover:bg-orange-100 text-orange-700 dark:text-orange-300 px-2.5 py-1 rounded-lg shrink-0 border border-orange-200/60 dark:border-slate-700 cursor-pointer"
          >
            {lang === 'ar' ? 'لوحات 3D LED' : '3D LED Tabela'}
          </button>
          <button
            onClick={() => handleSuggestionClick(lang === 'ar' ? 'أحتاج طباعة علب كرتون وأكياس ورقية فاخرة بشعارنا' : 'Özel basım karton çanta')}
            className="bg-orange-50 dark:bg-slate-800 hover:bg-orange-100 text-orange-700 dark:text-orange-300 px-2.5 py-1 rounded-lg shrink-0 border border-orange-200/60 dark:border-slate-700 cursor-pointer"
          >
            {lang === 'ar' ? 'علب وأكياس مخصصة' : 'Özel Ambalaj'}
          </button>
          <button
            onClick={() => handleSuggestionClick(lang === 'ar' ? 'اقترح لي منتجات بميزانية 500 TL' : 'Bütçem 500 TL ürün öner')}
            className="bg-orange-50 dark:bg-slate-800 hover:bg-orange-100 text-orange-700 dark:text-orange-300 px-2.5 py-1 rounded-lg shrink-0 border border-orange-200/60 dark:border-slate-700 cursor-pointer"
          >
            {lang === 'ar' ? '💰 اقتراح حسب ميزانيتي' : '💰 Bütçeme Göre Öner'}
          </button>
          <button
            onClick={() => handleSuggestionClick(lang === 'ar' ? 'ما هي أسعار كروت الفيزيت والبروشورات؟' : 'Kartvizit ve broşür fiyatları')}
            className="bg-orange-50 dark:bg-slate-800 hover:bg-orange-100 text-orange-700 dark:text-orange-300 px-2.5 py-1 rounded-lg shrink-0 border border-orange-200/60 dark:border-slate-700 cursor-pointer"
          >
            {lang === 'ar' ? 'كروت فيزيت' : 'Kartvizit'}
          </button>
        </div>

        {/* Outer Glow Container */}
        <div className="agentic-input-container">
          <div className="flex gap-2 items-center bg-white dark:bg-slate-900 rounded-2xl p-1.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSend()}
              placeholder={lang === 'ar' ? 'اسأل الأستاذ علاء مباشرة وسيجيبك فوراً...' : 'Alaa Bey\'e yazın, anında cevaplasın...'}
              className="flex-1 bg-transparent px-3 py-2 focus:outline-none text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              disabled={isTyping}
            />
            <Button
              onClick={handleSend}
              disabled={!input.trim() || isTyping}
              size="icon"
              className="w-10 h-10 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white shrink-0 shadow-md shadow-orange-500/20 active:scale-95"
            >
              <i className={`fas fa-paper-plane text-sm ${lang === 'ar' ? 'transform rotate-180' : ''}`}></i>
            </Button>
          </div>
        </div>

        <div className="flex justify-between items-center mt-2 text-[10px] text-slate-400 px-1 font-semibold">
          <span className="flex items-center gap-1">
            <i className="fas fa-bolt text-orange-500"></i>
            {lang === 'ar' ? 'استشارة مبيعات وتقييم فورية' : 'Anında Satış Danışmanlığı'}
          </span>
          <span className="flex items-center gap-1">
            <i className="fas fa-shield-alt text-emerald-500"></i>
            {lang === 'ar' ? 'شركة العلاء للدعاية والإعلان بمرسين' : 'Alaa Reklam Mersin'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default React.memo(AIChat);
