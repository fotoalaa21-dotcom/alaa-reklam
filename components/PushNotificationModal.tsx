import React, { useState, useEffect } from 'react';
import { Lang, User } from '../types';

interface PushNotificationModalProps {
  lang: Lang;
  currentUser: User | null;
  onPermissionGranted?: () => void;
}

export const PushNotificationModal: React.FC<PushNotificationModalProps> = ({
  lang,
  currentUser,
  onPermissionGranted
}) => {
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (currentUser) {
      const askedBefore = localStorage.getItem(`alaa_push_prompt_asked_${currentUser.id}`);
      if (!askedBefore && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        const timer = setTimeout(() => {
          setShowModal(true);
        }, 2000);
        return () => clearTimeout(timer);
      }
    }
  }, [currentUser]);

  const handleYes = async () => {
    if (currentUser) {
      localStorage.setItem(`alaa_push_prompt_asked_${currentUser.id}`, 'true');
    }
    setShowModal(false);
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted' && onPermissionGranted) {
          onPermissionGranted();
        }
      } catch (err) {
        console.error("Error requesting notification permission:", err);
      }
    }
  };

  const handleNo = () => {
    if (currentUser) {
      localStorage.setItem(`alaa_push_prompt_asked_${currentUser.id}`, 'true');
    }
    setShowModal(false);
  };

  if (!showModal) return null;

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-orange-100 text-center space-y-4 animate-scaleUp">
        <div className="w-16 h-16 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center text-3xl mx-auto shadow-inner">
          🔔
        </div>
        <div className="space-y-1">
          <h3 className="font-black text-slate-800 text-base">
            {lang === 'ar' ? 'تفعيل الإشعارات الفورية 🚀' : 'Anlık Bildirimleri Açın 🚀'}
          </h3>
          <p className="text-xs text-slate-600 font-medium leading-relaxed px-2">
            {lang === 'ar'
              ? 'هل ترغب في تلقي إشعارات فورية حول حالة طلبك وتحديثات التصميم والخصومات الحصرية؟'
              : 'Siparişinizin durumu, tasarım önizlemeleri ve indirimler hakkında anlık bildirim almak ister misiniz?'}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={handleNo}
            className="w-1/2 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
          >
            {lang === 'ar' ? 'ليس الآن' : 'Şimdi Değil'}
          </button>
          <button
            onClick={handleYes}
            className="w-1/2 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs shadow-lg shadow-orange-500/20 transition cursor-pointer active:scale-95"
          >
            {lang === 'ar' ? 'نعم، ارسل لي ✔️' : 'Evet, Aç ✔️'}
          </button>
        </div>
      </div>
    </div>
  );
};
