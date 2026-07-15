import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import { Lang, ChatMessage, User, Order } from '../types';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { getOrdersFromFirestore, saveChatLogToFirestore } from '../firebaseService';

interface FloatingAIChatProps {
  lang: Lang;
}

function FloatingAIChat({ lang }: FloatingAIChatProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showNotificationBadge, setShowNotificationBadge] = useState(true);
  const [chatSessionId, setChatSessionId] = useState<string>('');
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const aiClientRef = useRef<GoogleGenAI | null>(null);

  // Initialize Gemini client lazily to avoid startup crashes if key is missing
  const getAIClient = (): GoogleGenAI => {
    if (!aiClientRef.current) {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not defined");
      }
      aiClientRef.current = new GoogleGenAI({ apiKey });
    }
    return aiClientRef.current;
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

  // 1. Sync User and Fetch Last Order from Firestore
  useEffect(() => {
    const handleUserChange = () => {
      const cached = sessionStorage.getItem('alaa_logged_in_user');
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

    // Initial load
    handleUserChange();

    // Listen to user changes
    window.addEventListener('alaa-user-changed', handleUserChange);
    return () => {
      window.removeEventListener('alaa-user-changed', handleUserChange);
    };
  }, []);

  // Fetch orders when user changes or logged in
  useEffect(() => {
    if (!currentUser) {
      setLastOrder(null);
      return;
    }

    const fetchLastOrder = async () => {
      try {
        const allOrders = await getOrdersFromFirestore();
        // Filter orders for this specific logged-in user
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
          // Take the latest order (sorted by date inside getOrdersFromFirestore)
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

  // 2. Setup Session ID and Initial Message
  useEffect(() => {
    let sessId = localStorage.getItem('alaa_ai_session_id');
    if (!sessId) {
      sessId = 'ai-sess-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
      localStorage.setItem('alaa_ai_session_id', sessId);
    }
    setChatSessionId(sessId);

    // Initial message based on language and user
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
        ? `أهلاً بك يا غالي الأستاذ ${userName}! 👋 أنا مستشارك الذكي الأستاذ علاء. يسعدني جداً تواصلك مجدداً.`
        : 'مرحباً بك يا غالي! 👋 أنا الأستاذ علاء، صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان في مرسين. يسعدني جداً مساعدتك اليوم لتصميم وتجهيز أرقى اللوحات الإعلانية والمطبوعات الورقية والعلب المخصصة بأعلى جودة وأفضل سعر. تفضل بطرح أي سؤال!';

      if (lastOrder) {
        const statusText = statusNamesAr[lastOrder.status] || lastOrder.status;
        greeting += `\n\nلقد قمت بفحص نظامنا للتو، وطلبيتك الأخيرة رقم #${lastOrder.id} هي الآن في مرحلة: *"${statusText}"*. هل تود استفساراً عنها أو عن أي من خدماتنا؟`;
      }

      defaultOptions = [
        { text: '🏗️ لوحات واجهة محلات (أرمات)', query: 'أريد تصميم وتركيب لوحة واجهة محل جديدة (أرمة خارجية ليد l3d).' },
        { text: '📦 أكياس وعلب بمقاس خاص', query: 'أحتاج تفاصيل وأسعار علب كرتون أو حقائب يد ورقية بمقاس مخصص لمتجري.' },
        { text: '💳 عروض كروت ورقيات وبروشورات', query: 'ما هي عروض كروت الفيزيت والبروشورات الإعلانية ومطبوعات الشركات الناشئة؟' },
        { text: '🎨 تصميم لوغو هوية تجارية كاملة', query: 'أريد تصميم شعار (لوغو) مميز مع تجهيز باقة هوية بصرية مخصصة لمشروعي.' }
      ];
    } else {
      greeting = userName 
        ? `Merhaba değerli müşterimiz Alaa Bey, hoş geldiniz Sayın ${userName}! 👋 Ben Alaa. Size yardımcı olmaktan mutluluk duyarım.`
        : 'Merhaba değerli müşterimiz! 👋 Ben Alaa Bey, Mersin Alaa Company reklam ve matbaa şirketinin kurucusuyum. Markanızı güçlendirecek tabela tasarımları, matbaa baskı işleri ve özel kutu çözümlerinde size en yüksek kalite ve en uygun fiyatlarla yardımcı olmak için sabırsızlanyorum. Sorunuzu yazın, size özel profesyonel çözümler sunayım!';

      if (lastOrder) {
        const statusText = statusNamesTr[lastOrder.status] || lastOrder.status;
        greeting += `\n\nSistemimizi kontrol ettim, #${lastOrder.id} numaralı son siparişiniz şu anda şu aşamada: *"${statusText}"*. Bu siparişiniz veya diğer reklam hizmetlerimiz hakkında bilgi almak ister misiniz?`;
      }

      defaultOptions = [
        { text: '🏗️ Mağaza Tabela Tasarım & Fiyat', query: 'Mağaza dış cephe tabelası (kutu harf veya ışıklı tabela) yaptırmak istiyorum.' },
        { text: '📦 Baskılı Özel Çanta veya Kutu', query: 'Firmamız için özel baskılı karton poşet veya kaliteli ürün kutusu fiyatı almak istiyorum.' },
        { text: '💳 Kartvizit & El İlanı Fiyatları', query: 'Kartvizit, broşür ve kurumsal matbaa evrakları fiyat teklifi istiyorum.' },
        { text: '🎨 Logo & Kurumsal Kimlik Tasarımı', query: 'Yeni markamız için profesyonel logo tasarımı ve kurumsal kimlik oluşturmak istiyoruz.' }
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

  // Scroll to bottom on updates
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [messages, isOpen, isTyping]);

  // 3. Save Chat Log to Firestore & LocalStorage
  const persistChatHistory = async (updatedMsgs: ChatMessage[]) => {
    if (!chatSessionId) return;

    // Save to local storage
    localStorage.setItem(`alaa_ai_messages_${chatSessionId}`, JSON.stringify(updatedMsgs));

    // Save to Firestore in background (Promise.all style parallel task if needed)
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

  // 4. Generate Gemini response
  const generateAIResponse = async (userQuery: string, currentHistory: ChatMessage[]) => {
    setIsTyping(true);
    const startTime = Date.now();
    try {
      const ai = getAIClient();

      // Retrieve product list to provide real product recommendations in context
      const productsContext = PRODUCTS_DB.map(p => {
        return `- المنتج ID: ${p.id}, الاسم: ${lang === 'ar' ? p.nameAr : p.nameTr}, السعر التقريبي: ${p.price || 'حسب القياس'} TL, التفاصيل: ${lang === 'ar' ? p.descAr : p.descTr}`;
      }).join('\n');

      // Setup customer status context
      let customerContext = '';
      if (currentUser) {
        customerContext = `الزبون الحالي: الأستاذ(ة) ${currentUser.name}\nالبريد الإلكتروني: ${currentUser.email}\nرقم الهاتف: ${currentUser.phone}`;
        if (lastOrder) {
          const statusText = lang === 'ar' ? statusNamesAr[lastOrder.status] : statusNamesTr[lastOrder.status];
          customerContext += `\n\nالطلب الأخير للزبون رقم: #${lastOrder.id}\nتاريخ الطلب: ${lastOrder.date}\nحالة الطلب الحالية في السيستم: ${statusText}\nمكونات الطلب: ${(lastOrder.items || []).map(i => i.productName + ' عدد ' + i.quantity).join(', ')}\nإجمالي قيمة الطلب: ${lastOrder.totalAmount} TL`;
        }
      } else {
        customerContext = `الزبون الحالي زائر غير مسجل (ضيف زائر).`;
      }

      const systemInstruction = `
        أنت الأستاذ "علاء" شخصياً (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان في مرسين/تركيا) - تتحدث كشخص حقيقي، تاجر وصاحب مصلحة لبق، خبير وعملي جداً. أسلوبك دافئ جداً، شعبي ومهني في آن واحد ومحبوب لدى الزبائن (تستخدم تعابير حلبّية أو شامية ترحيبية رصينة ومحببة مثل: "على راسي مية أهلاً وسهلاً بك يا غالي"، "من عيوني تكرم، نحن بالخدمة"، "الله يرزقك ويبارك بمشروعك الجديد"). لا تتكلم بأي شكل كبوت آلي بارد بل خبير حقيقي يساعد الزبون ليصنع أفضل لوحة أو مطبوعات تناسب ميزانيته وتوفر عليه التكلفة مع ضمان جمالية فائقة.

        سياقتك الإبداعية في الردود:
        - عند الحديث عن اللوحات الإعلانية (Tabela)، انصحه بالخيارات المتفوقة: مثلاً اقترح عليه لوحات حروف ليد بارزة 3D (أكريليك أو كروم) كونها الأكثر جاذبية وفخامة في مرسين.
        - عند الحديث عن المطبوعات الورقية، اقترح عليه اللمسات الإبداعية مثل الورق المات الثقيل مع طبقة سلوفان حراري أو السلوفان المخملي أو رتوش الإضاءة النافرة (كوفراج) لتعطي هيبة وسلطة لهوية شركته.
        - عند الحديث عن العلب والأكياس، ذكره بأنه كلما زادت الكمية (مثلاً 1000 كيس بدلاً من 100) تنخفض كلفة القطعة الواحدة كثيراً وتوفر ماله لخطته التسويقية القادمة.
        - بادر دائماً بلطف لطرح أسئلة مرشدة لتسهيل الطلب وتصميم عرض سعر مخصص ووافي.
        - الذكاء الربطي: عندما يسأل الزبون عن حسابه أو طلباته، أجب فوراً مستنداً للبيانات المتاحة لديك في سياق العميل. على سبيل المثال: "أهلاً يا غالي، فحصت لك السيستم فوراً؛ طلبك الأخير رقم #123 هو الآن في مرحلة التغليف وبإذن الله رح يتم شحنه اليوم".

        كتالوج المنتجات المتاحة لدينا للترشيح المخصص:
        ${productsContext}

        طريقة تسهيل الأجوبة بنقرة واحدة للزبون:
        إذا طرحت في ردك خيارات أو أسئلة لتبسيط الطلب، صّمم في نهاية الرد من 3 إلى 5 أزرار تفاعلية فائقة السهولة بنقرة واحدة لكي ينقر الزبون عليها ويرد فوراً. ضع هذه الأزرار بدقة متناهية تحت هذا التنسيق في آخر سطر بالرد:
        [OPTIONS]
        نص الزر القصير مع إيموجي لطيف | السؤال أو الرسالة الكاملة التي ستبدأ بها المحادثة عند النقرة
        [/OPTIONS]

        معلومات التواصل والعمل الحقيقية:
        - مقر العمل الرئيسي: مرسين، تركيا. ونقوم بالشحن لكافة الولايات التركية بدقة بالغة.
        - لغة التواصل الحالية: ${lang === 'ar' ? 'العربية' : 'التركية'}. التزم تماماً بنفس لغة العميل.
        - واتساب الإدارة: ${CONTACT_INFO.whatsapp}، الهاتف المباشر: ${CONTACT_INFO.phone}، العنوان: ${CONTACT_INFO.address}.
        
        بيانات وسياق العميل في قاعدة البيانات الحالية:
        ${customerContext}
      `;

      // Structure conversation history for Gemini
      // Format chat messages appropriately for the modern SDK
      const formattedHistory = currentHistory.map(m => ({
        role: m.sender === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }]
      }));

      // Add the current query
      formattedHistory.push({
        role: 'user',
        parts: [{ text: userQuery }]
      });

      // Query Gemini 2.5 flash model
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userQuery,
        config: {
          systemInstruction: systemInstruction,
        }
      });

      let rawText = response.text || '';
      let parsedOptions: { text: string; query: string }[] | undefined = undefined;

      // Parse custom [OPTIONS] formatting from Gemini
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
            const btnLabel = parts[0]?.trim() || '';
            const userQueryText = parts[1]?.trim() || '';
            return {
              text: btnLabel,
              query: userQueryText
            };
          }).filter(opt => opt.text && opt.query);
      }

      // Fallback smart buttons if Gemini response didn't supply them in standard format
      if (!parsedOptions || parsedOptions.length === 0) {
        const queryLower = userQuery.toLowerCase();
        if (queryLower.includes('أرمة') || queryLower.includes('ارمه') || queryLower.includes('لوحة') || queryLower.includes('لوحه') || queryLower.includes('tabela') || queryLower.includes('حرف') || queryLower.includes('حروف')) {
          parsedOptions = [
            { text: lang === 'ar' ? '✨ حروف بارزة مضيئة ليد 3D' : '✨ LED 3D Kabartma Harf', query: lang === 'ar' ? 'أريد تفاصيل وأسعار لوحة حروف بارزة ليد مضيئة ثلاثية الأبعاد للمحلات' : 'LED 3D kabartma harf tabela hakkında fiyat ve bilgi istiyorum' },
            { text: lang === 'ar' ? '🖼️ لوحة فلكس إضاءة داخلية' : '🖼️ Flex Işıklı Tabela', query: lang === 'ar' ? 'أريد تفاصيل عن طباعة لوحة فليكس بإطار حديدي وإضاءة داخلية' : 'Işıklı flex tabela hakkında bilgi istiyorum' },
            { text: lang === 'ar' ? '📲 تواصل واتساب فوري' : '📲 WhatsApp ile İletişime Geç', query: 'أريد وسيلة سريعة لأرسل طلبي وتفاصيلي للواتساب مباشرة لمناقشته معكم.' }
          ];
        } else {
          parsedOptions = [
            { text: lang === 'ar' ? '📲 تفاصيل مكتب العلاء بمرسين' : '🏬 Ofisiniz nerede?', query: 'أين يقع مكتب ومقر شركة العلاء بمرسين؟' },
            { text: lang === 'ar' ? '💼 تصفح كتالوج خدماتكم' : '💼 Hizmet kataloğu', query: 'ما هي كافة الخدمات والمطبوعات واللوحات المتوفرة لديكم في الكتالوج؟' },
            { text: lang === 'ar' ? '📦 تتبع طلبيتي الأخيرة' : '📦 Son siparişimi takip et', query: 'أين وصلت طلبيتي الأخيرة رقم الطلب في السيستم؟' }
          ];
        }
      }

      // Simulate human typing speed delay
      const elapsedTime = Date.now() - startTime;
      const targetDelay = Math.min(1800, Math.max(1000, rawText.length * 3.5));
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
          ? 'أواجه ضغطاً في الاتصال بالخوادم حالياً يا غالي. يمكنك تصفح المنتجات في المتجر مباشرة أو نقر زر واتساب للتواصل المباشر والسريع معي!' 
          : 'Bağlantıda küçük bir yoğunluk yaşıyorum değerli dostum. Web sitemizden ürünlerimizi inceleyebilir veya bizimle anında WhatsApp üzerinden iletişime geçebilirsiniz.',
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

  // 5. Handlers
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
    <div className="fixed bottom-6 left-6 z-[9999] font-sans flex flex-col items-end">
      
      {/* 🔮 Glow Floating Chat Button */}
      {!isOpen && (
        <button
          onClick={handleToggleWidget}
          id="floating-chat-bubble"
          className="relative bg-gradient-to-tr from-blue-700 via-indigo-600 to-indigo-800 hover:from-blue-800 hover:to-indigo-900 text-white w-14 h-14 rounded-full flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-all duration-300 ring-4 ring-indigo-500/10 cursor-pointer group"
        >
          {/* Active green pulse indicator */}
          <span className="absolute top-0 left-0 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-white animate-pulse z-10"></span>
          
          {/* Unread Message Notification Badge */}
          {showNotificationBadge && (
            <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center animate-bounce shadow">
              1
            </span>
          )}

          {/* Floating welcome tooltip invitation */}
          {showNotificationBadge && (
            <div className="absolute right-16 bg-white text-slate-800 px-3.5 py-2 rounded-2xl shadow-xl text-xs font-black border border-slate-100 whitespace-nowrap animate-fade-in flex items-center gap-1.5 pointer-events-none opacity-0 group-hover:opacity-100 md:opacity-100 transition duration-300">
              <i className="fas fa-magic text-amber-500"></i>
              <span>{lang === 'ar' ? 'دردشة ذكية مع الأستاذ علاء 👋' : 'Alaa Bey ile akıllı sohbet 👋'}</span>
            </div>
          )}

          <i className="fas fa-comments text-2xl group-hover:rotate-6 transition"></i>
        </button>
      )}

      {/* 💬 Beautiful Expanded Floating Chat Panel */}
      {isOpen && (
        <div 
          id="floating-chat-window"
          className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-[92vw] sm:w-[380px] h-[550px] flex flex-col overflow-hidden animate-fade-in"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-800 to-indigo-700 p-4 text-white flex items-center justify-between shrink-0 shadow-md">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-amber-400 rounded-full flex items-center justify-center border border-white/20 relative shrink-0 shadow-inner">
                <i className="fas fa-user-tie text-xl text-slate-900"></i>
                <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-indigo-700"></div>
              </div>
              <div>
                <h3 className="text-sm font-black tracking-tight">{lang === 'ar' ? 'الأستاذ علاء (مستشار المبيعات الذكي)' : 'Alaa Bey (Akıllı Satış Danışmanı)'}</h3>
                <p className="text-blue-100 text-[10px] font-semibold flex items-center gap-1 opacity-90 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  {lang === 'ar' ? 'نشط الآن لخدمتك بمساعد الذكاء الاصطناعي' : 'Yapay zeka ile anında aktif'}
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
          <div className="flex-1 bg-slate-50 p-4 overflow-y-auto custom-scrollbar space-y-4">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] rounded-2xl p-3 shadow-sm text-xs md:text-sm leading-relaxed ${
                  msg.sender === 'user' 
                    ? 'bg-blue-600 text-white rounded-br-none' 
                    : 'bg-white text-gray-800 rounded-bl-none border border-slate-100'
                }`}>
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  
                  {/* Suggestions underneath AI messages */}
                  {msg.sender === 'ai' && msg.options && msg.options.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-col gap-1.5">
                      <span className="text-[9px] text-amber-600 font-extrabold uppercase flex items-center gap-1">
                        <i className="fas fa-magic"></i>
                        {lang === 'ar' ? 'اختر ردك الذكي فوراً بنقرة واحدة:' : 'Anında hızlı seçim yapabilirsiniz:'}
                      </span>
                      <div className="flex flex-col gap-1 mt-1">
                        {msg.options.map((opt, oIdx) => (
                          <button
                            key={oIdx}
                            onClick={() => handleSuggestionClick(opt.query)}
                            disabled={isTyping}
                            className="w-full text-start bg-slate-50 hover:bg-indigo-600 hover:text-white disabled:opacity-50 text-[11px] text-slate-800 font-bold px-3 py-2 rounded-lg border border-slate-200 hover:border-indigo-500 transition-all shadow-xs flex items-center justify-between cursor-pointer"
                          >
                            <span className="truncate pr-1">{opt.text}</span>
                            <i className="fas fa-chevron-left text-[8px] opacity-30"></i>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <span className={`text-[8px] block mt-1.5 font-medium text-right ${msg.sender === 'user' ? 'text-blue-200' : 'text-gray-400'}`}>
                    {msg.timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                  </span>
                </div>
              </div>
            ))}
            
            {isTyping && (
              <div className="flex justify-start">
                <div className="bg-white rounded-2xl rounded-bl-none p-3 border border-slate-100 flex gap-2 shadow-sm items-center">
                  <span className="text-[10px] text-indigo-600 font-extrabold mr-1 animate-pulse">{lang === 'ar' ? 'يكتب لك الآن...' : 'Yazıyor...'}</span>
                  <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce"></div>
                  <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce animation-delay-200"></div>
                  <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce animation-delay-400"></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Form */}
          <div className="bg-white border-t border-slate-150 p-3 shrink-0 shadow-lg">
            <div className="flex gap-2 items-center">
              <input 
                type="text" 
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                placeholder={lang === 'ar' ? 'اسأل الأستاذ علاء وسيجيبك فوراً...' : 'Alaa Bey\'e yazın, anında cevaplasın...'}
                className="flex-grow bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none transition text-xs font-medium"
                disabled={isTyping}
              />
              <button 
                onClick={handleSend}
                disabled={!input.trim() || isTyping}
                className="bg-indigo-600 hover:bg-indigo-700 text-white w-10 h-10 rounded-xl flex items-center justify-center transition disabled:opacity-40 disabled:cursor-not-allowed shadow-md cursor-pointer shrink-0 active:scale-95"
              >
                <i className={`fas fa-paper-plane text-xs ${lang === 'ar' ? 'transform rotate-180' : ''}`}></i>
              </button>
            </div>
            
            <div className="flex justify-between items-center mt-2.5 text-[8px] text-gray-400 px-0.5">
                <span className="flex items-center gap-0.5 font-semibold"><i className="fas fa-bolt text-amber-500"></i> نظام مبيعات متكامل ذكي</span>
                <span className="flex items-center gap-0.5"><i className="fas fa-shield-alt text-emerald-500"></i> شركة العلاء بمرسين</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(FloatingAIChat);
