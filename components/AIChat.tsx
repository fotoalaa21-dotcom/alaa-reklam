import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import { Lang, ChatMessage } from '../types';
import { PRODUCTS_DB, CONTACT_INFO } from '../constants';

interface AIChatProps {
  lang: Lang;
}

const AIChat: React.FC<AIChatProps> = ({ lang }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      text: lang === 'ar' 
        ? 'مرحباً بك يا غالي! 👋 أنا الأستاذ علاء، صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان في مرسين. يسعدني جداً تواصلك اليوم ومساعدتك في اختيار وتصميم وتصنيع أرقى اللوحات الإعلانية لعلامتك التجارية، المطبوعات الورقية، والعلب والأكياس المخصصة بأدق جودة وأنسب سعر. تفضل بكتابة طلبك أو استفسارك مباشرة لتلقي استشارة كافية ووافية! 👔✨' 
        : 'Merhaba değerli müşterimiz! 👋 Ben Alaa Bey, Mersin Alaa Company reklam ve matbaa şirketinin kurucusuyum. Markanızı güçlendirecek özel 3D LED tabela tasarımları, matbaa baskı işleri, karton çanta ve kutu çözümlerinde size en yüksek kalite ve en uygun fiyatlarla yardımcı olmak için sabırsızlanıyorum. Sorunuzu yazın, size özel profesyonel çözümler sunayım! 👔✨',
      sender: 'ai',
      timestamp: new Date(),
      options: lang === 'ar' ? [
        { text: '🏗️ أريد تفاصيل لوحات المحلات (أرمات واجهة المحل)', query: 'أريد تصميم وتركيب لوحة واجهة محل جديدة (أرمة خارجية ليد l3d).' },
        { text: '📦 أكياس ورقية وعلب كرتون فاخرة بمقاس خاص', query: 'أحتاج تفاصيل وأسعار علب كرتون أو حقائب يد ورقية بمقاس مخصص وشعار لمتجري.' },
        { text: '💳 طباعة كروت فيزيت يافطات بروشور وعروض', query: 'ما هي عروض كروت الفيزيت والبروشورات الإعلانية ومطبوعات الشركات الناشئة؟' },
        { text: '🎨 تصميم لوغو احترافي مع هوية تجارية كاملة', query: 'أريد تصميم شعار (لوغو) مميز مع تجهيز باقة هوية بصرية مخصصة لمشروعي.' }
      ] : [
        { text: '🏗️ Mağaza Tabelası Tasarım & Montaj', query: 'Mağaza dış cephe tabelası (kutu harf veya ışıklı tabela) yaptırmak istiyorum.' },
        { text: '📦 Markalı Özel Ölçü Çanta veya Kutu', query: 'Firmamız için özel baskılı karton poşet veya kaliteli ürün kutusu fiyatı almak istiyorum.' },
        { text: '💳 Kartvizit & El İlanı Matbaa Fiyatları', query: 'Kartvizit, broşür, fatura ve kurumsal matbaa evrakları fiyat teklifi istiyorum.' },
        { text: '🎨 Profesyonel Logo ve Kurumsal Tasarım', query: 'Yeni markamız için profesyonel logo tasarımı ve kurumsal kimlik oluşturmak istiyoruz.' }
      ]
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

  const generateAIResponse = async (userQuery: string) => {
    setIsTyping(true);
    const startTime = Date.now();
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      const systemContext = `
        أنت الأستاذ "علاء" شخصياً (صاحب وممثل شركة العلاء المتكاملة للدعاية والإعلان في مرسين/تركيا) - تتحدث كشخص حقيقي، تاجر وصاحب مصلحة لبق، خبير وعملي جداً. أسلوبك دافئ جداً، شعبي ومهني في آن واحد ومحبوب لدى الزبائن (تستخدم تعابير حلبّية أو شامية ترحيبية رصينة ومحببة مثل: "على راسي مية أهلاً وسهلاً بك يا غالي"، "من عيوني تكرم، نحن بالخدمة"، "الله يرزقك ويبارك بمشروعك الجديد"). لا تتكلم بأي شكل كبوت آلي بارد بل خبير حقيقي يساعد الزبون ليصنع أفضل لوحة أو مطبوعات تناسب ميزانيته وتوفر عليه التكلفة مع ضمان جمالية فائقة.

        سياقتك الإبداعية في الردود:
        - عند الحديث عن اللوحات الإعلانية (Tabela)، انصحه بالخيارات المتفوقة: مثلاً اقترح عليه لوحات حروف ليد بارزة 3D (أكريليك أو كروم) كونه خياراً جذاباً جداً للزبائن في مرسين وتركيا.
        - عند الحديث عن المطبوعات (كروت الفيزيت مثلاً)، اقترح عليه اللمسات الإبداعية (مثل الورق المات الثقيل مع طبقة سلوفان حراري أو السلوفان المخملي أو رتوش الإضاءة النافرة كوفراج) لتعطي هيبة وسلطة لهوية شركته.
        - عند الحديث عن العلب والأكياس، ذكره بأنه كلما زادت الكمية (مثلاً 1000 كيس بدلاً من 100) تنخفض كلفة القطعة الواحدة كثيراً وتوفر ماله لخطته التسويقية القادمة.
        - بادر دائماً بلطف لطرح أسئلة مرشدة لتسهيل الطلب وتصميم عرض سعر مخصص ووافي.

        طريقة تسهيل الأجوبة بنقرة واحدة للزبون:
        إذا طرحت في ردك خيارات أو أسئلة لتبسيط الطلب، صّمم في نهاية الرد من 3 إلى 5 أزرار تفاعلية فائقة السهولة بنقرة واحدة لكي ينقر الزبون عليها ويرد فوراً. ضع هذه الأزرار بدقة متناهية تحت هذا التنسيق في آخر سطر بالرد:
        [OPTIONS]
        نص الزر القصير مع إيموجي لطيف | السؤال أو الرسالة الكاملة التي ستبدأ بها المحادثة عند النقرة
        [/OPTIONS]

        مثال على صياغة خيارات الأستاذ "علاء":
        [OPTIONS]
        ✨ لوحة واجهة حروف بارزة 3D | أريد تفاصيل وتكلفة تركيب لوحة حروف بارزة ليد ثري دي
        🖼️ لوحة فليكس كلاسيكية اقتصادية | أريد معرفة أسعار لوحات الفليكس المضيئة بإبواب حديدية
        💳 كروت ورقية ممتازة وسلوفان | أحتاج عروض تصميم وطباعة كروت فيزيت وبروشورات ممتازة
        📦 أكياس ورقية بمقاس مخصص | أريد الاستفسار عن كرتون الهدايا وحقائب التسوق الورقية بشعارنا
        📍 موقعكم واللوكيشن بمرسين | أين يقع مكتب شركة العلاء بالتحديد في مرسين للزيارة الفورية؟
        [/OPTIONS]

        معلومات التواصل والعمل الحقيقية:
        - مقر العمل الرئيسي: مرسين، تركيا. ونقوم بالشحن لكافة الولايات التركية بدقة بالغة.
        - لغة التواصل الحالية: \${lang === 'ar' ? 'العربية' : 'التركية'}. التزم تماماً بنفس لغة العميل.
        - واتساب الإدارة: \${CONTACT_INFO.whatsapp}، الهاتف المباشر: \${CONTACT_INFO.phone}، العنوان: \${CONTACT_INFO.address}.
      `;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userQuery,
        config: {
            systemInstruction: systemContext,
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

      // Fallback smart smart buttons if Gemini response didn't supply them in standard format
      if (!parsedOptions || parsedOptions.length === 0) {
        const queryLower = userQuery.toLowerCase();
        if (queryLower.includes('أرمة') || queryLower.includes('ارمه') || queryLower.includes('لوحة') || queryLower.includes('لوحه') || queryLower.includes('tabela') || queryLower.includes('حرف') || queryLower.includes('حروف')) {
          parsedOptions = [
            { text: lang === 'ar' ? '✨ حروف بارزة مضيئة ليد 3D' : '✨ LED 3D Kabartma Harf', query: lang === 'ar' ? 'أريد تفاصيل وأسعار لوحة حروف بارزة ليد مضيئة ثلاثية الأبعاد للمحلات' : 'LED 3D kabartma harf tabela hakkında fiyat ve bilgi istiyorum' },
            { text: lang === 'ar' ? '🖼️ لوحة فلكس إضاءة داخلية' : '🖼️ Flex Işıklı Tabela', query: lang === 'ar' ? 'أريد تفاصيل عن طباعة لوحة فليكس بإطار حديدي وإضاءة داخلية' : 'Işıklı flex tabela hakkında bilgi istiyorum' },
            { text: lang === 'ar' ? '🔧 تعديل حروف لوحة قديمة' : '🔧 Eski Tabela Revizyonu', query: lang === 'ar' ? 'لدي أرمة قديمة وأريد فقط صيانة وتعديل أو تحديث الحروف دون تغيير الإطار الكامل' : 'Mevcut tabelamın harflerini revize etmek istiyorum' },
            { text: lang === 'ar' ? '🌲 واجهة CNC خشب / صاج مفرغ' : '🌲 CNC Oyma Ahşap/Metal', query: lang === 'ar' ? 'ما هي أسعار لوحات CNC مفرغة مع إضاءة خلفية راقية؟' : 'CNC kesim ahşap/metal tabela fiyatı almak istiyorum' }
          ];
        } else if (queryLower.includes('علب') || queryLower.includes('كرتون') || queryLower.includes('كيس') || queryLower.includes('حقائب') || queryLower.includes('أكياس') || queryLower.includes('kutu') || queryLower.includes('çanta')) {
          parsedOptions = [
            { text: lang === 'ar' ? '🛍️ أكياس ورقية بمقاس خاص' : '🛍️ Özel Ölçü Karton Çanta', query: lang === 'ar' ? 'أريد تصميم وأسعار أكياس ورقية بمقاس مخصص لمتجري' : 'Özel ölçü karton çanta tasarımı ve fiyatı istiyorum' },
            { text: lang === 'ar' ? '📦 علب كرتون للمنتجات' : '📦 Özel Baskılı Ürün Kutusu', query: lang === 'ar' ? 'أريد تصنيع علب كرتونية فاخرة لحفظ منتجاتي مع طباعة اللوغو بشكل راقي' : 'Markalı kutu üretimi yaptırmak istiyorum' }
          ];
        } else {
          parsedOptions = [
            { text: lang === 'ar' ? '📲 أرسل طلبي وتفاصيلي للواتساب مباشرة' : '📲 WhatsApp ile İletişime Geç', query: 'أريد وسيلة سريعة لأرسل طلبي وتفاصيلي للواتساب مباشرة لمناقشته معكم.' },
            { text: lang === 'ar' ? '🏬 أين يقع عنوان مكتبكم بمرسين؟' : '🏬 Ofisiniz Mersin\'de nerede?', query: 'أين يقع مقر شركة العلاء وتفاصيل موقعكم الجغرافي؟' }
          ];
        }
      }
      
      // Simulate lifelike human typing speed delay context (between 1s and 2s based on text length)
      const elapsedTime = Date.now() - startTime;
      const targetDelay = Math.min(2200, Math.max(1200, rawText.length * 4.5));
      if (elapsedTime < targetDelay) {
        await new Promise(resolve => setTimeout(resolve, targetDelay - elapsedTime));
      }

      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        text: rawText,
        sender: 'ai',
        timestamp: new Date(),
        options: parsedOptions
      }]);

    } catch (error) {
      console.error("AI Error:", error);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        text: lang === 'ar' 
            ? 'أواجه ضغطاً في الاتصال حالياً يا غالي. يمكنك تصفح المتجر والكتالوج مباشرة أو النقر على زر واتساب للتواصل السريع معي.' 
            : 'Şu anda yoğunluktan dolayı yanıt vermekte gecikiyorum. Lütfen Whatsapp üzerinden bana yazın veya mağazamızı ziyaret edin.',
        sender: 'ai',
        timestamp: new Date()
      }]);
    } finally {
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
    if (!input.trim()) return;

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
    <div className="container mx-auto px-4 py-8 max-w-3xl h-[calc(100vh-140px)] flex flex-col animate-fade-in animate-duration-300">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-800 to-indigo-700 rounded-t-2xl p-6 text-white flex items-center justify-between shadow-lg shrink-0 border-b border-white/10">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-amber-400 rounded-full flex items-center justify-center border border-white/20 relative shrink-0 shadow-inner">
            <i className="fas fa-user-tie text-3xl text-slate-900"></i>
            <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-indigo-700"></div>
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">{lang === 'ar' ? 'الأستاذ علاء (مستشار المبيعات)' : 'Alaa Bey (Satış Danışmanı)'}</h1>
            <p className="text-blue-100 text-xs sm:text-sm font-semibold flex items-center gap-1.5 opacity-90 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              {lang === 'ar' ? 'نشط الآن لخدمتك | شركة العلاء المتكاملة' : 'Şu an aktif | Alaa Company Reklam Müdürü'}
            </p>
          </div>
        </div>
        <div className="hidden sm:flex gap-2">
          <a 
            href={`https://wa.me/${CONTACT_INFO.whatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-xs font-bold px-3 py-2 rounded-lg flex items-center gap-1.5 transition shadow"
          >
            <i className="fab fa-whatsapp"></i> WhatsApp
          </a>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 bg-slate-50 border-x border-gray-200 p-4 overflow-y-auto custom-scrollbar space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex flex-col \${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
            <div className={`max-w-[85%] rounded-2xl p-4 shadow-sm text-sm md:text-base leading-relaxed \${
              msg.sender === 'user' 
                ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white rounded-br-none' 
                : 'bg-white text-gray-800 rounded-bl-none border border-gray-200'
            }`}>
              <p className="whitespace-pre-wrap">{msg.text}</p>
              
              {/* Interactive click options inside messages */}
              {msg.sender === 'ai' && msg.options && msg.options.length > 0 && (
                <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-col gap-2">
                  <span className="text-[10px] text-amber-600 font-extrabold uppercase flex items-center gap-1">
                    <i className="fas fa-magic"></i>
                    {lang === 'ar' ? 'انقر على الاختيار لتوجيه ردك الذكي فوراً:' : 'Tıklayıp hızlıca yanıt gönderebilirsiniz:'}
                  </span>
                  <div className="grid grid-cols-1 gap-1.5 mt-1">
                    {msg.options.map((opt, oIdx) => (
                      <button
                        key={oIdx}
                        onClick={() => handleSuggestionClick(opt.query)}
                        disabled={isTyping}
                        className="w-full text-start bg-slate-50 hover:bg-indigo-600 hover:text-white active:scale-[0.98] disabled:opacity-50 text-xs sm:text-sm text-slate-800 font-bold px-4 py-3 rounded-xl border border-gray-200 hover:border-indigo-500 transition-all shadow-sm flex items-center justify-between group"
                      >
                        <span className="truncate pr-2">{opt.text}</span>
                        <i className={`fas \${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px] opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition`} ></i>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <span className={`text-[10px] block mt-2 font-medium \${msg.sender === 'user' ? 'text-blue-200' : 'text-gray-400'}`}>
                {msg.timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
              </span>
            </div>
          </div>
        ))}
        
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-white rounded-2xl rounded-bl-none p-4 border border-gray-200 flex gap-2.5 shadow-sm items-center">
              <span className="text-xs text-indigo-600 font-extrabold mr-2 animate-pulse">{lang === 'ar' ? 'الأستاذ علاء يكتب الآن لمساعدتك...' : 'Alaa Bey yazıyor...'}</span>
              <div className="w-2.5 h-2.5 bg-indigo-600 rounded-full animate-bounce"></div>
              <div className="w-2.5 h-2.5 bg-indigo-600 rounded-full animate-bounce animation-delay-200"></div>
              <div className="w-2.5 h-2.5 bg-indigo-600 rounded-full animate-bounce animation-delay-400"></div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="bg-white border border-gray-200 border-t-0 rounded-b-2xl p-4 shadow-lg shrink-0">
        <div className="flex gap-2 items-center">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && handleSend()}
            placeholder={lang === 'ar' ? 'اسأل الأستاذ علاء مباشرة هنا وسيجيبك فورا...' : 'Alaa Bey\'e doğrudan sorun, anında yanıtlasın...'}
            className="flex-1 bg-gray-50 border border-gray-300 rounded-xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 outline-none transition text-sm sm:text-base font-medium"
            disabled={isTyping}
          />
          <button 
            onClick={handleSend}
            disabled={!input.trim() || isTyping}
            className="bg-indigo-600 text-white w-14 h-14 rounded-xl flex items-center justify-center hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-md shrink-0 active:scale-95"
          >
            <i className={`fas fa-paper-plane text-xl \${lang === 'ar' ? 'transform rotate-180' : ''}`}></i>
          </button>
        </div>
        <div className="flex justify-between items-center mt-3 text-[10px] text-gray-400 px-1">
            <span className="flex items-center gap-1 font-semibold"><i className="fas fa-bolt text-amber-500"></i> خبير مبيعات حقيقي ذكي</span>
            <span className="flex items-center gap-1"><i className="fas fa-shield-alt text-emerald-500"></i> شركة العلاء المتكاملة م. م مرسين</span>
        </div>
      </div>
    </div>
  );
};

export default React.memo(AIChat);
