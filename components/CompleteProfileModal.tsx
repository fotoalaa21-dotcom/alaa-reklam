import React, { useState, useEffect } from 'react';
import { User, Lang } from '../types';
import { saveUserToFirestore } from '../firebaseService';
import UnifiedAddressForm, { UnifiedAddressData } from './UnifiedAddressForm';

interface CompleteProfileModalProps {
  currentUser: User;
  setCurrentUser: (u: User | null) => void;
  lang: Lang;
  onClose?: () => void;
}

export const CompleteProfileModal: React.FC<CompleteProfileModalProps> = ({
  currentUser,
  setCurrentUser,
  lang = 'ar',
  onClose,
}) => {
  const isAr = lang === 'ar';
  const isTr = lang === 'tr';

  const [addressData, setAddressData] = useState<UnifiedAddressData>({
    fullName: currentUser.name || currentUser.displayName || '',
    phone: currentUser.phone || '',
    email: currentUser.email || '',
    city: currentUser.city || '',
    district: currentUser.district || '',
    neighborhood: currentUser.neighborhood || '',
    street: currentUser.street || '',
    buildingNo: currentUser.buildingNo || '',
    doorNo: currentUser.doorNo || '',
    fullAddress: currentUser.address || '',
  });

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!onClose) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    if (!addressData.fullName.trim()) {
      setError(isAr ? 'يرجى كتابة الاسم الكامل' : isTr ? 'Lütfen ad ve soyadınızı giriniz' : 'Please enter your full name');
      return;
    }

    if (!addressData.phone.trim()) {
      setError(isAr ? 'يرجى إدخال رقم الهاتف المحمول' : isTr ? 'Lütfen cep telefonunuzu giriniz' : 'Please enter your phone number');
      return;
    }

    if (!addressData.city.trim() || !addressData.district.trim()) {
      setError(isAr ? 'يرجى اختيار المدينة والمقاطعة' : isTr ? 'Lütfen il ve ilçenizi seçiniz' : 'Please select city and district');
      return;
    }

    if (!addressData.fullAddress.trim()) {
      setError(isAr ? 'يرجى كتابة العنوان التفصيلي للشحن' : isTr ? 'Lütfen detaylı teslimat adresini giriniz' : 'Please enter detailed shipping address');
      return;
    }



    setLoading(true);
    try {
      const updatedUser: User = {
        ...currentUser,
        name: addressData.fullName.trim(),
        phone: addressData.phone.trim(),
        email: (currentUser.email || addressData.email || '').toLowerCase().trim(),
        city: addressData.city.trim(),
        district: addressData.district.trim(),
        neighborhood: addressData.neighborhood.trim(),
        street: addressData.street?.trim() || '',
        buildingNo: addressData.buildingNo?.trim() || '',
        doorNo: addressData.doorNo?.trim() || '',
        address: addressData.fullAddress.trim(),
        isNewUser: false
      };

      await saveUserToFirestore(updatedUser);
      setCurrentUser(updatedUser);
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));

      setSuccessMessage(isAr ? 'تم حفظ بياناتك بنجاح!' : isTr ? 'Profiliniz başarıyla kaydedildi!' : 'Profile saved successfully!');
      setTimeout(() => {
        if (onClose) onClose();
      }, 700);
    } catch (err: any) {
      console.error("Error completing profile:", err);
      setError(isAr ? 'حدث خطأ أثناء حفظ البيانات، يرجى المحاولة ثانية' : isTr ? 'Kaydedilirken bir hata oluştu' : 'An error occurred while saving');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'الملف الشخصي وعنوان التوصيل' : isTr ? 'Profil ve Teslimat Adresi' : 'Profile & Shipping Address'}
      className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[9999] flex items-center justify-center p-3 sm:p-4 animate-fade-in font-sans"
    >
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl p-5 sm:p-7 max-w-xl w-full my-4 space-y-5 max-h-[92vh] overflow-y-auto text-start relative">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 border border-orange-200/70 text-orange-600 flex items-center justify-center shrink-0 mt-0.5">
              <i className="fas fa-id-card text-base"></i>
            </div>
            <div className="space-y-0.5">
              <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                {isAr ? 'الملف الشخصي وعنوان التوصيل' : isTr ? 'Profil ve Teslimat Adresi' : 'Profile & Shipping Address'}
              </h2>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                {isAr ? 'أكمل بياناتك وعنوان الشحن بدقة لضمان سرعة تجهيز وتوصيل طلباتك.' : isTr ? 'Siparişlerinizin hızlı teslimatı için lütfen adresinizi doldurun.' : 'Fill your details and shipping address accurately for faster delivery.'}
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
              className="text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
              title={isAr ? 'إغلاق' : 'Kapat'}
            >
              <i className="fas fa-times text-sm"></i>
            </button>
          )}
        </div>

        {/* Feedback Alerts */}
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold rounded-xl flex items-center gap-2 animate-fade-in">
            <i className="fas fa-exclamation-circle text-rose-600"></i>
            <span>{error}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl flex items-center gap-2 animate-fade-in">
            <i className="fas fa-check-circle text-emerald-600"></i>
            <span>{successMessage}</span>
          </div>
        )}

        {/* Unified Address Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <UnifiedAddressForm
            values={addressData}
            onChange={setAddressData}
            lang={lang}
            showEmail={true}
            isEmailReadOnly={true}
          />

          {/* Primary Save Action */}
          <div className="pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white font-extrabold text-sm py-3.5 px-6 rounded-xl shadow-md shadow-orange-600/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <i className="fas fa-spinner fa-spin text-sm"></i>
                  <span>{isAr ? 'جاري الحفظ...' : isTr ? 'Kaydediliyor...' : 'Saving...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-check-circle text-sm"></i>
                  <span>{isAr ? 'حفظ وتفعيل الحساب' : isTr ? 'Hesabı Kaydet ve Aktifleştir' : 'Save & Activate Account'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CompleteProfileModal;
