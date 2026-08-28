import React, { useState, useEffect } from 'react';
import { User, Lang } from '../types';
import { saveUserToFirestore, uploadFileToStorage } from '../firebaseService';
import { ALL_COUNTRIES, getCountryByPhoneOrCode, CityData, DistrictData } from '../locations_data';
import { InternationalPhoneInput } from './InternationalPhoneInput';

interface CompleteProfileModalProps {
  currentUser: User;
  setCurrentUser: (u: User | null) => void;
  lang: Lang;
}

export const CompleteProfileModal: React.FC<CompleteProfileModalProps> = ({
  currentUser,
  setCurrentUser,
  lang,
}) => {
  const [name, setName] = useState(currentUser.name || '');
  const [lastName, setLastName] = useState(currentUser.lastName || '');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');

  // Resolve active country from phone or user profile
  const initialCountry = getCountryByPhoneOrCode(currentUser.phone || '+90');
  const [countryCode, setCountryCode] = useState<string>(initialCountry.code);

  const activeCountry = ALL_COUNTRIES.find(c => c.code === countryCode) || getCountryByPhoneOrCode(phone || '+90');

  const [city, setCity] = useState(currentUser.city || '');
  const [region, setRegion] = useState(currentUser.region || '');
  const [district, setDistrict] = useState(currentUser.district || '');
  const [address, setAddress] = useState(currentUser.address || '');
  const [industry, setIndustry] = useState(currentUser.industry || '');
  const [invoiceType, setInvoiceType] = useState<'individual' | 'commercial'>(
    currentUser.invoiceType || 'individual'
  );
  const [photoUrl, setPhotoUrl] = useState(currentUser.photoUrl || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Available districts based on selected city
  const [selectedCityObj, setSelectedCityObj] = useState<CityData | null>(null);

  // Auto update country if phone changes prefix
  useEffect(() => {
    if (phone) {
      const detected = getCountryByPhoneOrCode(phone);
      if (detected.code !== countryCode) {
        setCountryCode(detected.code);
      }
    }
  }, [phone]);

  // Sync city object on load or city change
  useEffect(() => {
    if (city) {
      const found = activeCountry.cities.find(
        (c) =>
          c.tr.toLowerCase() === city.toLowerCase() ||
          c.ar === city ||
          c.tr === city
      );
      if (found) {
        setSelectedCityObj(found);
      } else {
        setSelectedCityObj(null);
      }
    } else {
      setSelectedCityObj(null);
    }
  }, [city, countryCode]);

  const handleCityChange = (newCityName: string) => {
    setCity(newCityName);
    const found = activeCountry.cities.find(
      (c) =>
        c.tr.toLowerCase() === newCityName.toLowerCase() ||
        c.ar === newCityName ||
        c.tr === newCityName
    );

    if (found) {
      setSelectedCityObj(found);
      // Auto populate region if empty or default
      const regionName = lang === 'ar' ? `ولاية ${found.ar}` : `${found.tr} Bölgesi`;
      setRegion(regionName);

      // Default to first district if available and district is empty
      if (found.districts.length > 0 && !district) {
        const defaultDist = found.districts[0].tr;
        setDistrict(defaultDist);
        if (!address) {
          setAddress(`${defaultDist}, ${found.tr}`);
        }
      }
    } else {
      setSelectedCityObj(null);
    }
  };

  const handleDistrictChange = (newDistrictName: string) => {
    setDistrict(newDistrictName);
    if (city && (!address || address.trim() === '' || address === city || address === district)) {
      setAddress(`${newDistrictName}, ${city}`);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      setError('');
      try {
        const fileExtension = file.name.split('.').pop() || '';
        const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          const r = Math.random() * 16 | 0;
          const v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });
        const uniqueFileName = `${uuid}.${fileExtension}`;
        
        const downloadUrl = await uploadFileToStorage(file, `users/${currentUser.id}`, uniqueFileName);
        setPhotoUrl(downloadUrl);
      } catch (err: any) {
        console.error("Storage upload failed:", err);
        setError(
          lang === 'ar'
            ? 'فشل رفع الصورة الشخصية'
            : 'Profil resmi yüklenemedi'
        );
      } finally {
        setLoading(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (
      !name.trim() ||
      !lastName.trim() ||
      !email.trim() ||
      !phone.trim() ||
      !city.trim() ||
      !region.trim() ||
      !district.trim() ||
      !address.trim() ||
      !industry.trim()
    ) {
      setError(
        lang === 'ar'
          ? 'يرجى ملء جميع الحقول المطلوبة'
          : 'Lütfen tüm zorunlu alanları doldurun'
      );
      return;
    }

    setLoading(true);
    try {
      const updatedUser: User = {
        ...currentUser,
        name: name.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        city: city.trim(),
        region: region.trim(),
        district: district.trim(),
        address: address.trim(),
        industry: industry.trim(),
        invoiceType,
        photoUrl,
        isNewUser: false,
      };

      await saveUserToFirestore(updatedUser);
      
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      
      try {
        const cachedUsersRaw = localStorage.getItem('alaa_users');
        if (cachedUsersRaw) {
          const cachedUsers = JSON.parse(cachedUsersRaw) as User[];
          const updatedList = cachedUsers.map((u) =>
            u.id === currentUser.id ? updatedUser : u
          );
          localStorage.setItem('alaa_users', JSON.stringify(updatedList));
        }
      } catch (e) {
        console.error(e);
      }

      setCurrentUser(updatedUser);
      window.dispatchEvent(new Event('alaa-user-changed'));
    } catch (err: any) {
      console.error(err);
      setError(
        lang === 'ar'
          ? 'فشل في حفظ البيانات. يرجى المحاولة مرة أخرى.'
          : 'Bilgiler kaydedilemedi. Lütfen tekrar deneyin.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md z-[999999] flex items-center justify-center p-3 md:p-6">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-5 md:p-8 border border-slate-100 max-h-[88vh] overflow-y-auto my-auto animate-fade-in custom-scrollbar text-start">
        <div className="text-center mb-6">
          <span className="inline-block bg-orange-100 text-orange-600 text-xs font-black px-3 py-1 rounded-full mb-2 uppercase tracking-wider">
            {lang === 'ar' ? 'إجراء مطلوب ⚠️' : 'İşlem Gerekli ⚠️'}
          </span>
          <h2 className="text-xl md:text-2xl font-black text-slate-850">
            {lang === 'ar' ? 'إكمال ملفك الشخصي' : 'Profilinizi Tamamlayın'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {lang === 'ar'
              ? 'مرحباً بك في شركة العلاء! يرجى ملء بياناتك الشخصية وعنوان الشحن الخاص بك لإكمال عملية التسجيل وتفعيل حسابك.'
              : 'Alâ Company\'e hoş geldiniz! Kayıt işlemini tamamlamak ve hesabınızı etkinleştirmek için lütfen kişisel ve teslimat bilgilerinizi doldurun.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 bg-red-50 border border-red-100 text-red-600 text-xs font-bold p-3.5 rounded-xl flex items-center gap-2">
            <i className="fas fa-exclamation-circle text-sm"></i>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Profile Picture Upload Section */}
          <div className="flex flex-col items-center justify-center gap-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-100">
            <div className="relative w-20 h-20 rounded-full border-2 border-orange-500 overflow-hidden bg-slate-200 flex items-center justify-center group shadow-md">
              {photoUrl ? (
                <img src={photoUrl} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                <i className="far fa-user text-3xl text-slate-400"></i>
              )}
              <label className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition duration-300 cursor-pointer">
                <i className="fas fa-camera text-white text-base"></i>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
            <span className="text-[10px] font-bold text-slate-500">
              {lang === 'ar' ? 'اضغط لتغيير الصورة الشخصية' : 'Profil resmini değiştirmek için tıklayın'}
            </span>
          </div>

          {/* Personal Info Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Name */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'الاسم الأول *' : 'Ad *'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'ar' ? 'أدخل اسمك الأول' : 'Adınızı girin'}
                className="w-full bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300"
              />
            </div>

            {/* Surname */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'اسم العائلة *' : 'Soyad *'}
              </label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder={lang === 'ar' ? 'أدخل اسم العائلة' : 'Soyadınızı girin'}
                className="w-full bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300"
              />
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'البريد الإلكتروني *' : 'E-posta *'}
              </label>
              <input
                type="email"
                required
                disabled={!!currentUser.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@domain.com"
                className="w-full bg-slate-50/70 border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300 disabled:opacity-75 disabled:cursor-not-allowed"
              />
            </div>

            {/* Mobile / Phone */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'رقم الهاتف المحمول *' : 'Cep Telefonu *'}
              </label>
              <InternationalPhoneInput
                value={phone}
                onChange={setPhone}
                lang={lang}
                required
              />
            </div>

            {/* Industry */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'قطاع العمل / الصناعة *' : 'Sektör *'}
              </label>
              <input
                type="text"
                required
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: الطباعة الرقمية / الإعلان' : 'Örn: Dijital Baskı / Reklam'}
                className="w-full bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300"
              />
            </div>

            {/* Invoice Type */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'نوع الفاتورة *' : 'Fatura Türü *'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setInvoiceType('individual')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition duration-300 cursor-pointer flex items-center justify-center gap-1.5 ${
                    invoiceType === 'individual'
                      ? 'border-orange-500 bg-orange-50 text-orange-600'
                      : 'border-slate-200 bg-white text-slate-650 hover:bg-slate-50'
                  }`}
                >
                  <i className="far fa-user text-xs"></i>
                  <span>{lang === 'ar' ? 'شخصي' : 'Bireysel'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceType('commercial')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition duration-300 cursor-pointer flex items-center justify-center gap-1.5 ${
                    invoiceType === 'commercial'
                      ? 'border-orange-500 bg-orange-50 text-orange-600'
                      : 'border-slate-200 bg-white text-slate-650 hover:bg-slate-50'
                  }`}
                >
                  <i className="fas fa-building text-xs"></i>
                  <span>{lang === 'ar' ? 'تجاري / شركة' : 'Kurumsal'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Dedicated Address Block - Stacked Vertically 100% Under Each Other */}
          <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200/80 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2">
              <i className="fas fa-map-marked-alt text-orange-500 text-sm"></i>
              <h3 className="text-xs font-black text-slate-800">
                {lang === 'ar' ? 'تفاصيل عنوان الشحن والتوصيل' : 'Teslimat ve Adres Bilgileri'}
              </h3>
            </div>

            {/* 0. الدولة / البلد * (Country) */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? '🌍 الدولة / البلد *' : '🌍 Ülke *'}
              </label>
              <select
                value={countryCode}
                onChange={(e) => {
                  setCountryCode(e.target.value);
                  setCity('');
                  setSelectedCityObj(null);
                }}
                className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs font-bold text-slate-800 transition-all duration-300 cursor-pointer"
              >
                {ALL_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {lang === 'ar' ? c.nameAr : c.nameTr} ({c.phoneCode})
                  </option>
                ))}
              </select>
            </div>

            {/* 1. المدينة * (City) */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? `${activeCountry.cityLabelAr} *` : `${activeCountry.cityLabelTr} *`}
              </label>
              <select
                required
                value={city}
                onChange={(e) => handleCityChange(e.target.value)}
                className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs font-semibold text-slate-800 transition-all duration-300 cursor-pointer"
              >
                <option value="">{lang === 'ar' ? `-- اختر ${activeCountry.cityLabelAr} --` : `-- ${activeCountry.cityLabelTr} Seçin --`}</option>
                {activeCountry.cities.map((c) => (
                  <option key={c.tr} value={c.tr}>
                    {lang === 'ar' ? `${c.ar} (${c.tr})` : `${c.tr} (${c.ar})`}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. الولاية / المنطقة * (State / Region) */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'الولاية / المنطقة *' : 'Bölge / Eyalet *'}
              </label>
              <input
                type="text"
                required
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: ولاية إسطنبول / مرمرة' : 'Örn: İstanbul Bölgesi'}
                className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300"
              />
            </div>

            {/* 3. البلدية / المقاطعة * (District / Municipality) */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'البلدية / المقاطعة *' : 'İlçe *'}
              </label>
              {selectedCityObj && selectedCityObj.districts.length > 0 ? (
                <select
                  required
                  value={district}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                  className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs font-semibold text-slate-800 transition-all duration-300 cursor-pointer"
                >
                  <option value="">{lang === 'ar' ? '-- اختر المقاطعة / البلدية --' : '-- İlçe Seçin --'}</option>
                  {selectedCityObj.districts.map((d) => (
                    <option key={d.tr} value={d.tr}>
                      {lang === 'ar' ? `${d.tr} (${d.ar})` : `${d.tr}`}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                  placeholder={lang === 'ar' ? 'أدخل اسم المقاطعة / البلدية' : 'İlçe adını girin'}
                  className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300"
                />
              )}
            </div>

            {/* 4. العنوان التفصيلي بالكامل (للشحن) * (Detailed Full Shipping Address) */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                {lang === 'ar' ? 'العنوان التفصيلي بالكامل (للشحن) *' : 'Detaylı Adres (Teslimat Adresi) *'}
              </label>
              <textarea
                required
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'اكتب اسم المحلة، الشارع، رقم البناء، رقم الشقة أو اسم المعلم القريب'
                    : 'Mahalle, cadde, sokak, bina ve kapı no bilgilerini eksiksiz girin'
                }
                className="w-full bg-white border border-slate-200 focus:border-orange-500 rounded-xl py-2.5 px-4 outline-none text-xs transition-all duration-300 resize-none"
              />
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 text-white font-black text-xs md:text-sm py-3.5 rounded-xl transition-all duration-350 shadow-md hover:shadow-lg hover:scale-[1.01] flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            {loading ? (
              <>
                <i className="fas fa-circle-notch animate-spin"></i>
                <span>{lang === 'ar' ? 'جاري الحفظ والتفعيل...' : 'Kaydediliyor...'}</span>
              </>
            ) : (
              <>
                <i className="fas fa-check"></i>
                <span>{lang === 'ar' ? 'حفظ الحساب وتفعيل العضوية 🚀' : 'Profili Kaydet ve Aktifleştir 🚀'}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
