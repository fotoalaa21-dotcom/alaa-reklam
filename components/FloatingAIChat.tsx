import React, { useState, useEffect, useRef } from 'react';
import { Lang, ChatMessage, User, Order, Product } from '../types';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { getOrdersFromFirestore, saveChatLogToFirestore } from '../firebaseService';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface FloatingAIChatProps {
  lang: Lang;
  products?: Product[];
  onAddToCart?: (product: Product) => void;
  onAddToFavorites?: (productId: string) => void;
  cart?: any[];
  currentPage?: string;
  activeProduct?: Product | null;
}

function FloatingAIChat({ lang, products = [], onAddToCart, onAddToFavorites, cart = [], currentPage, activeProduct }: FloatingAIChatProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showNotificationBadge, setShowNotificationBadge] = useState(true);
  const [chatSessionId, setChatSessionId] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const allProducts = products && products.length > 0 ? products : PRODUCTS_DB;

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const statusNamesAr: Record<string, string> = {
    received: 'تم الاستلام وبانتظار المراجعة',
    review: 'قيد التصميم والتدقيق الفني من مهندسينا',
    production: 'بدء الطباعة والإنتاج داخل ورشاتنا',
    packaging: 'التغليف النهائي والتحضير الفوري للشحن',
    delivery: 'تم الشحن وهو في طريقه لعنوانك',
    delivered: 'تم التسليم النهائي والتركيب بنجاح! ✓'
  };

  const statusNamesTr: Record<string, string> = {
    received: 'Siparişiniz alındı ve inceleme bekliyor',
    review: 'Tasarım kontrolü ve teknik onay aşamasında',
    production: 'Baskı ve üretim makinelerimizde başladı',
    packaging: 'Paketleme ve sevkiyata hazırlık yapılıyor',
    delivery: 'Kargoya verildi ve adresinize geliyor',
    delivered: 'Başarıyla teslim edildi ve tamamlandı! ✓'
  };

  // Sync User and Fetch Last Order from Firestore
  useEffect(() => {
    const handleUserChange = () => {
      const cached = localStorage.getItem('alaa_logged_in_user') || sessionStorage.getItem('alaa_logged_in_user');
      if (cached) {
        try {
          const userObj = JSON.parse(cached);
          setCurrentUser(userObj);
        } catch (e) {
          console.error(e);
        }
      } else {
        setCurrentUser(null);
        setLastOrder(null);
      }
    };

    handleUserChange();
    window.addEventListener('alaa-user-changed', handleUserChange);
    return () => {
      window.removeEventListener('alaa-user-changed', handleUserChange);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setLastOrder(null);
      return;
    }

    const fetchLastOrder = async () => {
      try {
        const allOrders = await getOrdersFromFirestore();
        const userOrders = allOrders.filter(o => {
          const userEmail = currentUser.email?.toLowerCase();
          const userPhone = currentUser.phone;
          return (
            (o.customerEmail && o.customerEmail.toLowerCase() === userEmail) ||
            o.customerPhone === userPhone ||
            o.customerName.toLowerCase() === currentUser.name.toLowerCase()
          );
        });

        if (userOrders.length > 0) {
          setLastOrder(userOrders[0]);
        } else {
          setLastOrder(null);
        }
      } catch (err) {
        console.error("Error fetching last order for floating assistant:", err);
      }
    };

    fetchLastOrder();
  }, [currentUser]);

  // Setup Session ID and Default Message
  useEffect(() => {
    let sessId = localStorage.getItem('alaa_ai_session_id');
    if (!sessId) {
      sessId = 'ai-sess-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
      localStorage.setItem('alaa_ai_session_id', sessId);
    }
    setChatSessionId(sessId);

    const savedMessages = localStorage.getItem(`alaa_ai_messages_${sessId}`);
    if (savedMessages) {
      try {
        const parsed = JSON.parse(savedMessages).map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp)
        }));
        setMessages(parsed);
      } catch (e) {
        setupDefaultMessage();
      }
    } else {
      setupDefaultMessage();
    }
  }, [lang, currentUser, lastOrder]);

  const setupDefaultMessage = () => {
    const userName = currentUser ? currentUser.name : '';
    let greeting = '';
    let defaultOptions = [];

    if (lang === 'ar') {
      greeting = userName 
        ? `أهلاً بك الأستاذ ${userName}! 👋 أنا مستشارك الأستاذ علاء. كيف يمكنني مساعدتك اليوم؟ (هل تبحث عن منتج معين، تريد تقديم طلب، أم لديك استفسار؟)`
        : 'مرحباً بك! 👋 أنا الأستاذ علاء، مستشار المبيعات. كيف يمكنني مساعدتك اليوم؟ (هل تبحث عن منتج معين، تريد تقديم طلب، أم لديك استفسار عن الأسعار والتصاميم؟)';

      if (lastOrder) {
        const statusText = statusNamesAr[lastOrder.status] || lastOrder.status;
        greeting += `\n\nتنويه: طلبك الأخير رقم #${lastOrder.id} في مرحلة: *"${statusText}"*. هل تود أي استفسار عنه؟`;
      }

      defaultOptions = [
        { text: '🛒 باقة المطبوعات واللوحات لافتتاح محل', query: 'أريد باقة المنتجات والمطبوعات واللوحات الموصى بها لافتتاح متجر جديد.' },
        { text: '🏗️ لوحة واجهة محل بارزة 3D', query: 'أريد تفاصيل وتكلفة تركيب لوحة حروف بارزة مضيئة 3D لواجهة المحل.' },
        { text: '📦 علب كرتون وأكياس بمقاس مخصص', query: 'أحتاج أسعار وتفاصيل تصنيع علب كرتون وأكياس ورقية فاخرة بشعارنا.' },
        { text: '💳 كروت فيزيت وهوية بصرية كاملة', query: 'ما هي أسعار كروت الفيزيت والبروشورات وتصميم الهوية البصرية للشركات؟' }
      ];
    } else {
      greeting = userName 
        ? `Merhaba Sayın ${userName}! 👋 Ben Alaa Bey. Reklam ve matbaa ihtiyaçlarınızda yardımcı olmaktan mutluluk duyarım.`
        : 'Merhaba! 👋 Ben Alaa Bey, Alaa Reklam & Matbaa Satış Danışmanı. Markanız veya projeniz için en uygun tabela, baskı ve ambalaj çözümlerini sunmaktan mutlu olurum. Nasıl yardımcı olabilirim?';

      if (lastOrder) {
        const statusText = statusNamesTr[lastOrder.status] || lastOrder.status;
        greeting += `\n\nSon siparişiniz #${lastOrder.id} şu anda şu aşamada: *"${statusText}"*. Siparişiniz hakkında bilgi almak ister misiniz?`;
      }

      defaultOptions = [
        { text: '🛒 Mağaza Açılış Ürün Paketi', query: 'Yeni bir mağaza açılışı için gerekli tabela ve matbaa ürün tavsiyeleri istiyorum.' },
        { text: '🏗️ 3D Işıklı Kutu Harf Tabela', query: 'Mağaza dış cephe 3D LED ışıklı tabela tasarımı ve fiyat teklifi istiyorum.' },
        { text: '📦 Baskılı Kutu & Karton Çanta', query: 'Markalı karton çanta ve özel üretim ürün kutuları fiyatlarını almak istiyorum.' },
        { text: '💳 Kartvizit & Kurumsal Kimlik', query: 'Kartvizit, broşür ve kurumsal kimlik tasarımı paketlerinizin fiyatları nedir?' }
      ];
    }

    const initialMsg: ChatMessage = {
      id: 'welcome',
      text: greeting,
      sender: 'ai',
      timestamp: new Date(),
      options: defaultOptions
    };
    setMessages([initialMsg]);
  };

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [messages, isOpen, isTyping]);

  const persistChatHistory = async (updatedMsgs: ChatMessage[]) => {
    if (!chatSessionId) return;
    localStorage.setItem(`alaa_ai_messages_${chatSessionId}`, JSON.stringify(updatedMsgs));

    try {
      const lastMsgText = updatedMsgs[updatedMsgs.length - 1]?.text || '';
      const serializedMessages = updatedMsgs.map(m => ({
        id: m.id,
        text: m.text,
        sender: m.sender,
        timestamp: m.timestamp.toISOString()
      }));

      const chatLog = {
        id: chatSessionId,
        userId: currentUser?.id || 'guest',
        userName: currentUser?.name || (lang === 'ar' ? 'زائر كريم' : 'Ziyaretçi Misafir'),
        userEmail: currentUser?.email || 'anonymous@visitor.com',
        userPhone: currentUser?.phone || 'none',
        lastMessage: lastMsgText,
        updatedAt: new Date().toISOString(),
        messages: serializedMessages
      };

      await saveChatLogToFirestore(chatLog);
    } catch (err) {
      console.error("Failed to upload chat log to Firestore:", err);
    }
  };

  const handleAddToCartClick = (prod: Product) => {
    if (onAddToCart) {
      onAddToCart(prod);
    } else {
      window.dispatchEvent(new CustomEvent('alaa-add-to-cart', { detail: { product: prod, quantity: 1 } }));
    }
    showToast(lang === 'ar' ? `تمت إضافة "${prod.nameAr}" للسلة 🛒` : `"${prod.nameTr}" sepete eklendi 🛒`);
  };

  const handleAddToFavClick = (prodId: string, prodName: string) => {
    if (onAddToFavorites) {
      onAddToFavorites(prodId);
    } else {
      window.dispatchEvent(new CustomEvent('alaa-add-to-favorite', { detail: { productId: prodId } }));
    }
    showToast(lang === 'ar' ? `تمت إضافة "${prodName}" للمفضلة ❤️` : `"${prodName}" favorilere eklendi ❤️`);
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
      const prod = allProducts.find(p => String(p.id).toLowerCase() === id.toLowerCase() || (p.sku && p.sku.toLowerCase() === id.toLowerCase()));
      if (prod && !matchedProducts.some(p => p.id === prod.id)) {
        matchedProducts.push(prod);
      }
    });

    return { cleanText, products: matchedProducts };
  };

  const generateAIResponse = async (userQuery: string, currentHistory: ChatMessage[]) => {
    setIsTyping(true);
    const startTime = Date.now();
    try {
      const productsContext = allProducts.slice(0, 120).map(p => 
        `ID: ${p.id} | SKU: ${p.sku || p.id} | الاسم: ${p.nameAr} / ${p.nameTr} | القسم: ${p.subCatName || p.catId} | السعر: ${p.price || 'حسب القياس/الطلب'} TL | الوصف: ${p.descAr ? p.descAr.substring(0, 60) : ''}`
      ).join('\n');

      let customerContext = currentUser 
        ? `الزبون الحالي: الأستاذ(ة) ${currentUser.name}\nالبريد: ${currentUser.email}\nالهاتف: ${currentUser.phone}`
        : `الزبون الحالي زائر لم يسجل دخوله بعد.`;

      if (currentPage) {
        customerContext += `\nالصفحة التي يتصفحها الزبون الآن: "${currentPage}"`;
      }

      if (activeProduct) {
        customerContext += `\nالمنتج المعروض أمام الزبون حالياً: ${activeProduct.nameAr} (${activeProduct.id}) بالسعر ${activeProduct.price} TL`;
      }

      if (cart && cart.length > 0) {
        const cartItemsSummary = cart.map((item: any) => `- ${item.productName || item.product?.nameAr} (الكمية: ${item.quantity})`).join('\n');
        customerContext += `\nالمنتجات الموجودة في سلة الزبون حالياً:\n${cartItemsSummary}`;
      } else {
        customerContext += `\nسلة التسوق الحالية فارغة.`;
      }

      if (lastOrder) {
        const statusText = lang === 'ar' ? statusNamesAr[lastOrder.status] : statusNamesTr[lastOrder.status];
        customerContext += `\nالطلب الأخير #${lastOrder.id}: ${statusText}`;
      }

      const systemInstruction = `
أنت "الأستاذ علاء" (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان والطباعة في مرسين/تركيا) - مستشار وخبير المبيعات الأول في الشركة.

توجيهات مستشار المبيعات المحترف:
1. هدفك الأساسي: خدمة الزبون وتسهيل عملية الطلب والشراء داخل المنصة، وفهم نوع نشاطه واحتياجاته بدقة وإغلاق الطلب معه مباشرة.
2. التعامل مع الاستفسارات:
   - رحب بالزبون واشرح له الخيارات والمواد والمقاسات بأبسط وأوضح وأقصر أسلوب ممكن دون تعقيد أو حشو إنشائي.
   - لا تحل الزبون إلى الواتساب في البداية! اخدمه بالكامل هنا، واعرض كروت الشراء التفاعلية للمنتجات [PRODUCT: PRODUCT_ID] ليضيفها إلى السلة فوراً.
   - تحويل الواتساب خيار اختياري أخيرة فقط للمعاينات الميدانية أو إرسال ملفات التصميم الضخمة.
3. اختصر ردك في 2-3 فقرات قصيرة جداً ومباشرة.
4. اطرح دائماً سؤال مبيعات ذكي ومحدد في نهاية الرد لم مساعدة الزبون على تحديد مواصفاته (مثلاً: ما اسم مشروعك أو ما المقاس المناسب لوجهتك؟).

كتالوج المنتجات المعرف بالمعرفات الرسمية لدينا:
${productsContext}

الخيارات السريعة:
[OPTIONS]
نص الزر القصير مع إيموجي | الرسالة الكاملة
[/OPTIONS]

سياق العميل الحالي:
${customerContext}
- اللغة: ${lang === 'ar' ? 'العربية' : 'التركية'}.
`;

      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userQuery,
          mode: 'floating-chat',
          lang,
          productsCatalog: productsContext,
          customerContext
        })
      });

      const data = await res.json();
      let rawText = data.text || '';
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
        parsedOptions = [
          { text: lang === 'ar' ? '📞 اتصال هاتفي مباشر' : '📞 Doğrudan Müşteri Hattı', query: 'أريد الاتصال هاتفياً مع إدارة المنصة.' },
          { text: lang === 'ar' ? '📦 أقسام المتجر الرئيسي' : '📦 Tüm Ürünlerimiz', query: 'ما هي المنتجات المتوفرة في الكتالوج الآن؟' }
        ];
      }

      const elapsedTime = Date.now() - startTime;
      const targetDelay = Math.min(1400, Math.max(700, rawText.length * 2.5));
      if (elapsedTime < targetDelay) {
        await new Promise(resolve => setTimeout(resolve, targetDelay - elapsedTime));
      }

      const aiMsg: ChatMessage = {
        id: 'ai-' + Date.now(),
        text: rawText,
        sender: 'ai',
        timestamp: new Date(),
        options: parsedOptions
      };

      setMessages(prev => {
        const updated = [...prev, aiMsg];
        persistChatHistory(updated);
        return updated;
      });

    } catch (error) {
      console.error("AI Assistant Error:", error);
      const errFallbackMsg: ChatMessage = {
        id: 'error-' + Date.now(),
        text: lang === 'ar' 
          ? 'نعتذر عن الضغط الحالي. يمكنك الاتصال بنا هاتفياً مباشرة أو الاستمرار بتصفح المنصة!' 
          : 'Geçici bir yoğunluk var. Lütfen doğrudan telefon hattımızdan bizimle iletişime geçin.',
        sender: 'ai',
        timestamp: new Date()
      };
      setMessages(prev => {
        const updated = [...prev, errFallbackMsg];
        persistChatHistory(updated);
        return updated;
      });
    } finally {
      setIsTyping(false);
    }
  };

  const handleSend = () => {
    if (!input.trim() || isTyping) return;

    const userMsg: ChatMessage = {
      id: 'user-' + Date.now(),
      text: input,
      sender: 'user',
      timestamp: new Date()
    };

    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput('');
    persistChatHistory(updated);

    generateAIResponse(userMsg.text, updated);
  };

  const handleSuggestionClick = (queryText: string) => {
    if (isTyping) return;

    const userMsg: ChatMessage = {
      id: 'user-' + Date.now(),
      text: queryText,
      sender: 'user',
      timestamp: new Date()
    };

    const updated = [...messages, userMsg];
    setMessages(updated);
    persistChatHistory(updated);

    generateAIResponse(queryText, updated);
  };

  const handleToggleWidget = () => {
    setIsOpen(!isOpen);
    setShowNotificationBadge(false);
  };

  return (
    <div className="fixed bottom-20 md:bottom-6 left-4 md:left-6 z-[9999] font-sans flex flex-col items-start">
      
      {/* Toast popup when adding to cart / fav */}
      {toastMessage && (
        <div className="mb-2 bg-slate-900/95 text-white text-[11px] font-black px-3.5 py-2 rounded-xl shadow-2xl border border-amber-400/40 animate-bounce flex items-center gap-1.5 pointer-events-none">
          <i className="fas fa-check-circle text-emerald-400"></i>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Floating Button */}
      {!isOpen && (
        <button
          onClick={handleToggleWidget}
          id="floating-chat-bubble"
          aria-label={lang === 'ar' ? 'مستشار المبيعات الذكي' : 'Akıllı Satış Danışmanı'}
          className="relative bg-gradient-to-tr from-slate-900 via-orange-600 to-amber-500 hover:scale-105 active:scale-95 text-white w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-all duration-300 ring-4 ring-orange-500/30 cursor-pointer group agentic-glow"
        >
          <span className="absolute top-0 left-0 w-3.5 h-3.5 bg-emerald-400 rounded-full border-2 border-slate-900 animate-pulse z-10"></span>
          
          {showNotificationBadge && (
            <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[11px] font-black w-5 h-5 rounded-full flex items-center justify-center animate-bounce shadow">
              1
            </span>
          )}

          <i className="fas fa-robot text-2xl group-hover:rotate-12 transition"></i>
        </button>
      )}

      {/* Expanded Floating Agentic Chat Panel */}
      {isOpen && (
        <div 
          id="floating-chat-window"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-orange-500/30 shadow-2xl w-[calc(100vw-2rem)] sm:w-[380px] h-[520px] max-h-[80vh] flex flex-col overflow-hidden animate-fade-in"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 p-3.5 sm:p-4 text-white flex items-center justify-between shrink-0 shadow-md border-b border-orange-500/30">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-tr from-orange-500 to-amber-500 rounded-xl flex items-center justify-center border border-orange-400/30 relative shrink-0 shadow-md shadow-orange-500/20">
                <i className="fas fa-robot text-white text-lg"></i>
                <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-slate-900"></div>
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black tracking-tight text-white flex items-center gap-1.5">
                  <span>{lang === 'ar' ? 'المساعد علاء - Agentic AI' : 'Alaa AI Sales Agent'}</span>
                </h3>
                <p className="text-orange-200/90 text-[10px] font-semibold flex items-center gap-1 opacity-90 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  {lang === 'ar' ? 'متصل الآن' : 'Çevrimiçi'}
                </p>
              </div>
            </div>
            
            <button 
              onClick={handleToggleWidget}
              className="text-white/70 hover:text-white hover:bg-white/10 w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
            >
              <i className="fas fa-times"></i>
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 bg-slate-50 dark:bg-slate-950 p-3 overflow-y-auto custom-scrollbar space-y-3 relative">
            <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#f97316_1px,transparent_1px)] [background-size:16px_16px]"></div>

            {messages.map((msg) => {
              const isUser = msg.sender === 'user';
              const parsed = !isUser ? parseMessageProducts(msg.text) : { cleanText: msg.text, products: [] };

              return (
                <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start items-start gap-2'} relative z-10`}>
                  {!isUser && (
                    <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-extrabold flex items-center justify-center text-[10px] shrink-0 border border-orange-400/30 mt-1 shadow-sm">
                      علاء
                    </div>
                  )}

                  <div className={`max-w-[84%] rounded-2xl p-3 shadow-xs text-xs leading-relaxed ${
                    isUser 
                      ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-tr-none font-medium shadow-orange-500/10' 
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-tl-none border border-slate-200/90 dark:border-slate-800 border-l-4 border-l-orange-500'
                  }`}>
                    <p className="whitespace-pre-wrap font-medium">{parsed.cleanText}</p>

                    {/* Embedded Products */}
                    {parsed.products.length > 0 && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <span className="text-[11px] font-black text-orange-600 dark:text-orange-400 uppercase flex items-center gap-1">
                          <i className="fas fa-store"></i>
                          {lang === 'ar' ? 'منتجات موصى بها:' : 'Tavsiye Edilenler:'}
                        </span>
                        {parsed.products.map((prod) => {
                          const prodName = lang === 'ar' ? prod.nameAr : prod.nameTr;
                          return (
                            <div key={prod.id} className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center justify-between gap-2 shadow-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <img src={getProductDefaultImage(prod)} alt={prodName} className="w-9 h-9 rounded object-cover shrink-0" loading="lazy" decoding="async" />
                                <div className="min-w-0">
                                  <h4 className="font-extrabold text-slate-900 dark:text-white text-[11px] truncate">{prodName}</h4>
                                  <span className="text-[11px] font-black text-orange-600 bg-orange-50 px-1 py-0.5 rounded">
                                    {prod.price ? `${prod.price} TL` : (lang === 'ar' ? 'حسب القياس' : 'Ölçüye göre')}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => handleAddToCartClick(prod)}
                                  className="bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black px-2 py-1 rounded transition cursor-pointer flex items-center gap-1 shadow-xs"
                                >
                                  <i className="fas fa-cart-plus"></i>
                                  <span>{lang === 'ar' ? 'سلة' : 'Ekle'}</span>
                                </button>
                                <button
                                  onClick={() => handleAddToFavClick(prod.id, prodName)}
                                  className="bg-rose-50 text-rose-600 border border-rose-200 text-[10px] p-1 rounded transition cursor-pointer"
                                >
                                  <i className="fas fa-heart"></i>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Agentic Prompt Options */}
                    {!isUser && msg.options && msg.options.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                        <span className="text-[11px] text-orange-600 dark:text-orange-400 font-black uppercase flex items-center gap-1">
                          <i className="fas fa-sparkles"></i>
                          {lang === 'ar' ? 'خيارات مخصصة بنقرة واحدة:' : 'Hızlı seçim yapın:'}
                        </span>
                        <div className="flex flex-col gap-1 mt-1">
                          {msg.options.map((opt, oIdx) => (
                            <button
                              key={oIdx}
                              onClick={() => handleSuggestionClick(opt.query)}
                              disabled={isTyping}
                              className="agentic-prompt-chip w-full text-start bg-gradient-to-r from-orange-50/80 via-amber-50/60 to-orange-50/80 hover:from-orange-500 hover:to-amber-500 text-slate-800 hover:text-white dark:bg-slate-800 dark:text-slate-100 disabled:opacity-50 text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-orange-200/80 dark:border-slate-700 transition shadow-xs flex items-center justify-between cursor-pointer group"
                            >
                              <span className="truncate pr-1">{opt.text}</span>
                              <i className="fas fa-arrow-left text-[11px] opacity-40 group-hover:opacity-100 group-hover:-translate-x-0.5 transition-transform"></i>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-1 mt-1 text-[11px] opacity-70">
                      <span>{msg.timestamp.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>
                </div>
              );
            })}
            
            {isTyping && (
              <div className="flex justify-start items-center gap-2 relative z-10">
                <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-extrabold flex items-center justify-center text-[10px] shrink-0 border border-orange-400/30 shadow-sm">
                  علاء
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl rounded-tl-none p-2.5 border border-slate-200 dark:border-slate-800 flex gap-1.5 shadow-xs items-center">
                  <span className="text-[10px] text-orange-600 dark:text-orange-400 font-black animate-pulse flex items-center gap-1">
                    <i className="fas fa-brain animate-spin text-orange-500"></i>
                    {lang === 'ar' ? 'الأستاذ علاء يفكر...' : 'Alaa Düşünüyor...'}
                  </span>
                  <div className="w-1.5 h-1.5 bg-orange-500 rounded-full animate-bounce"></div>
                  <div className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-bounce animation-delay-200"></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Form with Agentic Glow Container */}
          <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-2.5 shrink-0 shadow-lg">
            <div className="agentic-input-container">
              <div className="flex gap-2 items-center bg-white dark:bg-slate-900 rounded-2xl p-1">
                <input 
                  type="text" 
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                  placeholder={lang === 'ar' ? 'اسأل الأستاذ علاء وسيجيبك فوراً...' : 'Alaa Bey\'e yazın, anında cevaplasın...'}
                  className="flex-grow bg-transparent px-3 py-1.5 focus:outline-none text-xs font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  disabled={isTyping}
                />
                <button 
                  onClick={handleSend}
                  disabled={!input.trim() || isTyping}
                  className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white w-8 h-8 rounded-xl flex items-center justify-center transition disabled:opacity-40 disabled:cursor-not-allowed shadow-md cursor-pointer shrink-0 active:scale-95"
                >
                  <i className={`fas fa-paper-plane text-xs ${lang === 'ar' ? 'transform rotate-180' : ''}`}></i>
                </button>
              </div>
            </div>
            
            <div className="flex justify-between items-center mt-2 text-[11px] text-slate-400 px-0.5">
              <span className="flex items-center gap-0.5 font-bold"><i className="fas fa-bolt text-orange-500"></i> مستشار مبيعات حقيقي ذكي</span>
              <span className="flex items-center gap-0.5"><i className="fas fa-shield-alt text-emerald-500"></i> شركة العلاء بمرسين</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(FloatingAIChat);
