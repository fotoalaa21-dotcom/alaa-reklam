
import React, { useState } from 'react';
import { Lang } from '../types';
import { CONTACT_INFO } from '../constants';

interface WhatsAppWidgetProps {
  lang: Lang;
}

const WhatsAppWidget: React.FC<WhatsAppWidgetProps> = ({ lang }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState('');

  const toggleOpen = () => setIsOpen(!isOpen);

  const handleSend = () => {
    if (!message.trim()) return;
    
    const url = `https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
    setMessage('');
    setIsOpen(false);
  };

  return (
    <div className="hidden md:flex fixed bottom-6 right-6 z-50 flex-col items-end gap-4">
      {/* Chat Window */}
      {isOpen && (
        <div className="bg-white rounded-2xl shadow-2xl w-80 overflow-hidden border border-gray-100 animate-fade-in mb-2">
          {/* Header */}
          <div className="bg-[#075e54] p-4 text-white flex items-center gap-3">
            <div className="relative">
                <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-[#075e54] font-bold text-xl">
                    A
                </div>
                <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 rounded-full border-2 border-[#075e54]"></div>
            </div>
            <div>
              <h3 className="font-bold text-sm">{lang === 'ar' ? 'خدمة عملاء العلاء' : 'Alaa Müşteri Hizmetleri'}</h3>
              <p className="text-[10px] text-green-100 opacity-90">
                {lang === 'ar' ? 'يرد عادةً خلال دقائق' : 'Genellikle birkaç dakika içinde yanıt verir'}
              </p>
            </div>
            <button onClick={toggleOpen} className="mr-auto text-white/80 hover:text-white">
                <i className="fas fa-times"></i>
            </button>
          </div>

          {/* Body */}
          <div className="bg-[#e5ddd5] h-64 p-4 overflow-y-auto bg-opacity-50 bg-[url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')]">
            <div className="bg-white p-3 rounded-tr-xl rounded-bl-xl rounded-br-xl shadow-sm max-w-[85%] text-sm text-gray-800 mb-2">
              {lang === 'ar' 
                ? 'مرحباً بك في شركة العلاء! 👋 كيف يمكننا مساعدتك اليوم في خدمات الطباعة والإعلان؟' 
                : 'Alaa Company\'ye hoş geldiniz! 👋 Baskı ve reklam hizmetlerinde size nasıl yardımcı olabiliriz?'}
              <span className="block text-[10px] text-gray-400 text-end mt-1">
                {new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
              </span>
            </div>
          </div>

          {/* Input Area */}
          <div className="p-3 bg-white flex gap-2 items-center">
            <input 
              type="text" 
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSend()}
              placeholder={lang === 'ar' ? 'اكتب رسالتك هنا...' : 'Mesajınızı yazın...'}
              className="flex-1 bg-gray-100 border-0 rounded-full px-4 py-2 text-sm focus:ring-2 focus:ring-[#128c7e] outline-none"
            />
            <button 
              onClick={handleSend}
              className="w-10 h-10 bg-[#128c7e] text-white rounded-full flex items-center justify-center hover:bg-[#075e54] transition shadow-md"
            >
              <i className={`fas ${lang === 'ar' ? 'fa-paper-plane' : 'fa-paper-plane'} transform ${lang === 'ar' ? 'rotate-180' : ''}`}></i>
            </button>
          </div>
        </div>
      )}

      {/* Floating Button */}
      <button 
        onClick={toggleOpen}
        className={`${isOpen ? 'w-12 h-12 bg-gray-500' : 'w-14 h-14 bg-[#25d366] animate-bounce-slow'} text-white rounded-full shadow-lg flex items-center justify-center text-3xl hover:scale-110 transition duration-300 z-50`}
      >
        <i className={`fab ${isOpen ? 'fa-times' : 'fa-whatsapp'}`}></i>
      </button>
    </div>
  );
};

export default React.memo(WhatsAppWidget);
