import React, { useState } from 'react';
import { Lang } from '../types';
import { CONTACT_INFO } from '../constants';

interface WhatsAppWidgetProps {
  lang: Lang;
}

const WhatsAppWidget: React.FC<WhatsAppWidgetProps> = ({ lang }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState('');

  const isAr = lang === 'ar';
  const cleanPhone = String(CONTACT_INFO.whatsapp || '').replace(/\+/g, '');

  const buildWaUrl = (text: string) =>
    `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;

  const quickChips = [
    { ar: 'الاستفسار عن طباعة الكروت والمطبوعات', tr: 'Kartvizit ve Basılı Ürünler' },
    { ar: 'طلب تصميم ولوحات إعلانية', tr: 'Tabela ve Reklam Tasarımı' },
    { ar: 'متابعة حالة طلب أو شحنة', tr: 'Sipariş Durumu Takibi' },
  ];

  return (
    <div className="hidden md:flex fixed bottom-6 right-6 z-50 flex-col items-end gap-3 font-sans">
      {/* Chat Window */}
      {isOpen && (
        <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl w-80 overflow-hidden border border-zinc-200/90 animate-fade-in mb-1 text-start">
          {/* Header */}
          <div className="bg-zinc-900 p-4 text-white flex items-center gap-3 border-b border-zinc-800">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center text-white shrink-0">
              <i className="fab fa-whatsapp text-xl"></i>
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-white truncate">
                {isAr ? 'الدعم المباشر — واتساب' : 'WhatsApp Canlı Destek'}
              </h3>
              <p className="text-xs text-zinc-300 mt-0.5">
                {isAr ? 'رد مباشر من فريق علاء ريكلام' : 'Genellikle birkaç dakika içinde yanıt verir'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
              className="ms-auto w-10 h-10 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
            >
              <i className="fas fa-times text-sm"></i>
            </button>
          </div>

          {/* Body */}
          <div className="bg-zinc-50 h-60 p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div className="bg-white p-3.5 rounded-2xl border border-zinc-200/80 shadow-2xs text-xs text-zinc-700 leading-relaxed">
              {isAr
                ? 'مرحباً بك في علاء ريكلام. يمكنك مراسلتنا مباشرة عبر واتساب لأي استفسار أو طلب طباعة مخصص.'
                : 'Alaa Reklam\'a hoş geldiniz. Her türlü soru veya özel baskı talebi için WhatsApp\'tan bize ulaşabilirsiniz.'}
            </div>

            {/* Quick Inquiry Links */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-zinc-500 px-1">
                {isAr ? 'اختر استفساراً سريعاً:' : 'Hızlı konu seçin:'}
              </p>
              {quickChips.map((chip, idx) => {
                const txt = isAr ? chip.ar : chip.tr;
                return (
                  <a
                    key={idx}
                    href={buildWaUrl(txt)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsOpen(false)}
                    className="w-full min-h-[40px] text-start bg-white hover:bg-emerald-50/70 text-zinc-800 hover:text-emerald-800 text-xs font-semibold px-3 py-2.5 rounded-xl border border-zinc-200/80 hover:border-emerald-200 transition active:scale-[0.98] cursor-pointer flex items-center justify-between gap-2 no-underline"
                  >
                    <span className="truncate">{txt}</span>
                    <i className="fas fa-chevron-left rtl:rotate-0 ltr:rotate-180 text-[11px] text-emerald-600 shrink-0"></i>
                  </a>
                );
              })}
            </div>
          </div>

          {/* Input Area */}
          <div className="p-3 bg-white border-t border-zinc-100 flex gap-2 items-center">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={isAr ? 'اكتب رسالتك للواتساب...' : 'WhatsApp mesajınız...'}
              className="flex-1 min-h-[40px] bg-zinc-100 border border-zinc-200/70 rounded-xl px-3.5 py-2 text-xs focus:bg-white focus:border-emerald-500 outline-none text-zinc-800 font-medium"
            />
            <a
              href={message.trim() ? buildWaUrl(message.trim()) : buildWaUrl(isAr ? 'مرحباً، لدي استفسار' : 'Merhaba, bir sorum var')}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setMessage('');
                setIsOpen(false);
              }}
              aria-label={isAr ? 'إرسال عبر واتساب' : 'WhatsApp ile gönder'}
              className="w-10 h-10 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center transition shadow-xs shrink-0 cursor-pointer active:scale-95 no-underline"
            >
              <i className={`fas fa-paper-plane text-xs ${isAr ? 'rotate-180' : ''}`}></i>
            </a>
          </div>
        </div>
      )}

      {/* Floating Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isAr ? 'تواصل مباشر عبر الواتساب' : 'WhatsApp Destek'}
        className={`${
          isOpen
            ? 'w-12 h-12 bg-zinc-800 hover:bg-zinc-900'
            : 'w-14 h-14 bg-emerald-600 hover:bg-emerald-700 shadow-lg shadow-emerald-600/25'
        } text-white rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-all duration-200 z-50 cursor-pointer border-2 border-white`}
        title={isAr ? 'تواصل مباشر عبر الواتساب' : 'WhatsApp Destek'}
      >
        <i className={isOpen ? 'fas fa-times text-lg' : 'fab fa-whatsapp text-2xl'}></i>
      </button>
    </div>
  );
};

export default React.memo(WhatsAppWidget);
