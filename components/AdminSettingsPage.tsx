import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { isFirestoreQuotaError, isFirestoreQuotaExhaustedNow, warnFirestoreQuotaOnce } from '../firebaseService';
import { db, auth } from '../firebase';
import { cleanUndefined } from '../firebaseService';
import { authFetch } from '../utils/authFetch';
import { formatTimeLatin } from '../utils/localeFormat';
import { Lang } from '../types';
import firebaseConfigFallback from '../firebase-applet-config.json';

interface AdminSettingsPageProps {
  lang: Lang;
  showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export interface EnvApiKeysSettings {
  // 1. Google Gemini AI
  GEMINI_API_KEY: string;

  // 2. Resend Email API
  RESEND_API_KEY: string;

  // 3. Cloudinary Media
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_API_SECRET: string;
  VITE_CLOUDINARY_CLOUD_NAME: string;
  VITE_CLOUDINARY_API_KEY: string;

  // 4. SaaS Master Secret
  SAAS_SECRET_KEY: string;

  // 5. Analytics & Pixel
  VITE_GA_MEASUREMENT_ID: string;
  VITE_FB_PIXEL_ID: string;

  // 6. Google Maps Platform
  VITE_GOOGLE_MAPS_PLATFORM_API_KEY: string;

  // 7. WhatsApp Business Cloud API
  WHATSAPP_BUSINESS_TOKEN: string;
  WHATSAPP_PHONE_NUMBER_ID: string;
  WHATSAPP_BUSINESS_ACCOUNT_ID: string;

  // 8. Firebase Client Config
  VITE_FIREBASE_API_KEY: string;
  VITE_FIREBASE_AUTH_DOMAIN: string;
  VITE_FIREBASE_PROJECT_ID: string;
  VITE_FIREBASE_STORAGE_BUCKET: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID: string;
  VITE_FIREBASE_APP_ID: string;
  VITE_FIREBASE_MEASUREMENT_ID: string;

  // 8. Vapi.ai Voice Assistant
  VITE_VAPI_PUBLIC_KEY: string;
  VITE_VAPI_ASSISTANT_ID: string;

  // Metadata
  lastUpdated?: string;
  updatedBy?: string;
}

export interface VerificationResult {
  status: 'idle' | 'checking' | 'active' | 'inactive' | 'error';
  latency?: number;
  message?: string;
  isLiveTested?: boolean;
}

export const SETTINGS_COLLECTION = 'settings';
export const PUBLIC_KEYS_DOC_ID = 'public_keys';

const getInitialEnvKeys = (): EnvApiKeysSettings => {
  const env = (import.meta as any).env || {};
  return {
    GEMINI_API_KEY: '',
    RESEND_API_KEY: '',
    CLOUDINARY_CLOUD_NAME: env.CLOUDINARY_CLOUD_NAME || env.VITE_CLOUDINARY_CLOUD_NAME || localStorage.getItem('alaa_cloudinary_cloud_name') || '',
    CLOUDINARY_API_KEY: env.CLOUDINARY_API_KEY || env.VITE_CLOUDINARY_API_KEY || localStorage.getItem('alaa_cloudinary_api_key') || '',
    CLOUDINARY_API_SECRET: '',
    VITE_CLOUDINARY_CLOUD_NAME: env.VITE_CLOUDINARY_CLOUD_NAME || env.CLOUDINARY_CLOUD_NAME || '',
    VITE_CLOUDINARY_API_KEY: env.VITE_CLOUDINARY_API_KEY || env.CLOUDINARY_API_KEY || '',
    SAAS_SECRET_KEY: '',
    VITE_GA_MEASUREMENT_ID: env.VITE_GA_MEASUREMENT_ID || firebaseConfigFallback.measurementId || 'G-LBQTBMWCYB',
    VITE_FB_PIXEL_ID: env.VITE_FB_PIXEL_ID || localStorage.getItem('alaa_fb_pixel_id') || '747737368239632',
    VITE_GOOGLE_MAPS_PLATFORM_API_KEY: env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY || localStorage.getItem('alaa_maps_api_key') || '',
    WHATSAPP_BUSINESS_TOKEN: '',
    WHATSAPP_PHONE_NUMBER_ID: env.WHATSAPP_PHONE_NUMBER_ID || env.VITE_WHATSAPP_PHONE_NUMBER_ID || localStorage.getItem('alaa_whatsapp_phone_id') || '',
    WHATSAPP_BUSINESS_ACCOUNT_ID: env.WHATSAPP_BUSINESS_ACCOUNT_ID || localStorage.getItem('alaa_whatsapp_waba_id') || '',
    VITE_FIREBASE_API_KEY: firebaseConfigFallback.apiKey || env.VITE_FIREBASE_API_KEY || '',
    VITE_FIREBASE_AUTH_DOMAIN: firebaseConfigFallback.authDomain || env.VITE_FIREBASE_AUTH_DOMAIN || 'alaa-reklam.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: firebaseConfigFallback.projectId || env.VITE_FIREBASE_PROJECT_ID || 'alaa-reklam',
    VITE_FIREBASE_STORAGE_BUCKET: firebaseConfigFallback.storageBucket || env.VITE_FIREBASE_STORAGE_BUCKET || 'alaa-reklam.firebasestorage.app',
    VITE_FIREBASE_MESSAGING_SENDER_ID: firebaseConfigFallback.messagingSenderId || env.VITE_FIREBASE_MESSAGING_SENDER_ID || '483590776479',
    VITE_FIREBASE_APP_ID: firebaseConfigFallback.appId || env.VITE_FIREBASE_APP_ID || '',
    VITE_FIREBASE_MEASUREMENT_ID: firebaseConfigFallback.measurementId || env.VITE_FIREBASE_MEASUREMENT_ID || 'G-LBQTBMWCYB',
    VITE_VAPI_PUBLIC_KEY: env.VITE_VAPI_PUBLIC_KEY || localStorage.getItem('alaa_vapi_public_key') || '',
    VITE_VAPI_ASSISTANT_ID: env.VITE_VAPI_ASSISTANT_ID || localStorage.getItem('alaa_vapi_assistant_id') || '',
  };
};

export const AdminSettingsPage: React.FC<AdminSettingsPageProps> = ({ lang, showToast }) => {
  const isAr = lang === 'ar';

  const [formData, setFormData] = useState<EnvApiKeysSettings>(getInitialEnvKeys);
  const [secretsStatus, setSecretsStatus] = useState<Record<string, { configured: boolean; last4: string }>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Verification state map
  const [verificationMap, setVerificationMap] = useState<Record<string, VerificationResult>>({});
  const [isVerifyingAll, setIsVerifyingAll] = useState<boolean>(false);

  const fetchSecretsStatus = async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/secrets-status', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.secrets) {
          setSecretsStatus(data.secrets);
        }
      }
    } catch (err) {
      console.warn("Could not fetch secrets status:", err);
    }
  };

  // 1. Load public settings from Firestore collection "settings", doc "public_keys"
  // and load secrets status from /api/admin/secrets-status
  useEffect(() => {
    let isCancelled = false;
    let unsubscribe: (() => void) | undefined;

    const loadSettings = async () => {
      try {
        setLoading(true);
        await fetchSecretsStatus();

        const docRef = doc(db, SETTINGS_COLLECTION, PUBLIC_KEYS_DOC_ID);
        const snap = await getDoc(docRef);

        if (snap.exists()) {
          const remoteData = snap.data() as Partial<EnvApiKeysSettings>;
          setFormData(prev => ({
            ...prev,
            ...remoteData,
            // Secrets never come from Firestore public document
            GEMINI_API_KEY: '',
            RESEND_API_KEY: '',
            CLOUDINARY_API_SECRET: '',
            SAAS_SECRET_KEY: ''
          }));
          if (remoteData.lastUpdated) {
            setLastSavedAt(formatTimeLatin(remoteData.lastUpdated, lang));
          }
        }
      } catch (err) {
        console.warn("Could not load settings from Firestore settings/public_keys:", err);
      } finally {
        setLoading(false);
      }

      if (isCancelled || isFirestoreQuotaExhaustedNow()) return;
      try {
        const docRef = doc(db, SETTINGS_COLLECTION, PUBLIC_KEYS_DOC_ID);
        unsubscribe = onSnapshot(docRef, (docSnap) => {
          if (isCancelled) return;
          if (docSnap.exists()) {
            const remoteData = docSnap.data() as Partial<EnvApiKeysSettings>;
            setFormData(prev => ({
              ...prev,
              ...remoteData,
              GEMINI_API_KEY: prev.GEMINI_API_KEY,
              RESEND_API_KEY: prev.RESEND_API_KEY,
              CLOUDINARY_API_SECRET: prev.CLOUDINARY_API_SECRET,
              SAAS_SECRET_KEY: prev.SAAS_SECRET_KEY
            }));
            if (remoteData.lastUpdated) {
              setLastSavedAt(formatTimeLatin(remoteData.lastUpdated, lang));
            }
          }
        }, (err) => {
          if (isFirestoreQuotaError(err)) {
            warnFirestoreQuotaOnce('admin-settings-public-keys');
          } else {
            console.warn("Settings realtime listener warning:", err);
          }
        });
      } catch (err) {
        console.warn("Could not attach settings realtime listener:", err);
      }
    };

    loadSettings();

    return () => {
      isCancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [isAr]);

  const isKeySecret = (k: keyof EnvApiKeysSettings) => {
    return ['GEMINI_API_KEY', 'RESEND_API_KEY', 'CLOUDINARY_API_SECRET', 'SAAS_SECRET_KEY', 'WHATSAPP_BUSINESS_TOKEN'].includes(k);
  };

  // Initial passive status check for visual cues
  useEffect(() => {
    const initialMap: Record<string, VerificationResult> = {};
    const keysToCheck: (keyof EnvApiKeysSettings)[] = [
      'VITE_FIREBASE_API_KEY',
      'VITE_GOOGLE_MAPS_PLATFORM_API_KEY',
      'WHATSAPP_BUSINESS_TOKEN',
      'VITE_VAPI_PUBLIC_KEY',
      'RESEND_API_KEY',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'SAAS_SECRET_KEY',
      'GEMINI_API_KEY',
      'VITE_FB_PIXEL_ID',
      'VITE_GA_MEASUREMENT_ID'
    ];

    keysToCheck.forEach(k => {
      const val = formData[k];
      const isSec = isKeySecret(k);
      const isConfiguredOnServer = secretsStatus[k]?.configured;
      if ((val && typeof val === 'string' && val.trim().length > 0) || (isSec && isConfiguredOnServer)) {
        initialMap[k] = { status: 'active', message: isAr ? 'الخدمة مهيأة وتعمل ✅' : 'Hizmet Hazır' };
      } else {
        initialMap[k] = { status: 'inactive', message: isAr ? 'الخدمة متوقفة أو غير مهيأة ❌' : 'Hizmet Devre Dışı' };
      }
    });

    setVerificationMap(prev => {
      const next: Record<string, VerificationResult> = { ...initialMap };
      Object.keys(prev).forEach((k) => {
        if (prev[k]?.status === 'checking' || prev[k]?.isLiveTested) {
          next[k] = prev[k];
        }
      });
      return next;
    });
  }, [formData, secretsStatus, isAr]);

  const handleChange = (key: keyof EnvApiKeysSettings, val: string) => {
    setFormData(prev => ({
      ...prev,
      [key]: val
    }));
    // Live update status bulb (preserving server-encrypted secret status when left blank)
    if (val.trim() || (isKeySecret(key) && secretsStatus[key]?.configured)) {
      setVerificationMap(prev => ({
        ...prev,
        [key]: { status: 'active', message: isAr ? 'مهيأ وجاهز' : 'Hazır' }
      }));
    } else {
      setVerificationMap(prev => ({
        ...prev,
        [key]: { status: 'inactive', message: isAr ? 'فارغ / متوقف' : 'Boş' }
      }));
    }
  };

  const toggleVisibility = (key: string) => {
    setVisibleKeys(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const copyValue = (val: string, label: string, keyName?: keyof EnvApiKeysSettings) => {
    if (keyName && isKeySecret(keyName) && !val && secretsStatus[keyName]?.configured) {
      showToast(isAr ? '🔒 المفتاح مشفر ومخفي بالسيرفر لحماية أمان الموقع' : '🔒 Anahtar sunucuda gizli', 'info');
      return;
    }
    if (!val) {
      showToast(isAr ? 'القيمة فارغة' : 'Değer boş', 'info');
      return;
    }
    navigator.clipboard.writeText(val);
    showToast(
      isAr ? `📋 تم نسخ ${label} إلى الحافظة بنجاح!` : `📋 ${label} kopyalandı!`,
      'success'
    );
  };

  // Live Ping / Verification Function
  const handleVerifyService = async (service: string, keyName: keyof EnvApiKeysSettings) => {
    const val = (formData[keyName] as string) || '';
    const isSec = isKeySecret(keyName);
    const isConfigured = secretsStatus[keyName]?.configured;

    if (!val && (!isSec || !isConfigured)) {
      setVerificationMap(prev => ({
        ...prev,
        [keyName]: {
          status: 'inactive',
          message: isAr ? 'الخدمة متوقفة: المفتاح فارغ ❌' : 'Hizmet durdu ❌'
        }
      }));
      showToast(isAr ? '⚠️ الحقل فارغ! أدخل المفتاح أولاً' : 'Lütfen anahtar girin', 'error');
      return;
    }

    setVerificationMap(prev => ({
      ...prev,
      [keyName]: { status: 'checking', message: isAr ? 'جاري فحص الاتصال...' : 'Kontrol ediliyor...' }
    }));

    try {
      const resp = await authFetch('/api/verify-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service,
          key: val || '',
          extra: {
            cloudName: formData.CLOUDINARY_CLOUD_NAME,
            apiSecret: formData.CLOUDINARY_API_SECRET
          }
        })
      });

      const data = await resp.json();
      if (data.success) {
        setVerificationMap(prev => ({
          ...prev,
          [keyName]: {
            status: 'active',
            latency: data.latency,
            isLiveTested: true,
            message: data.message || (isAr ? 'الخدمة نشطة وشغالة بنجاح ✅' : 'Hizmet Aktif ✅')
          }
        }));
        showToast(data.message || (isAr ? '🟢 الخدمة شغالة ومتصلة بنجاح!' : 'Servis Aktif!'), 'success');
      } else {
        setVerificationMap(prev => ({
          ...prev,
          [keyName]: {
            status: 'inactive',
            latency: data.latency,
            isLiveTested: true,
            message: data.message || (isAr ? 'الخدمة متوقفة أو المفتاح مرفوض ❌' : 'Bağlantı Başarısız ❌')
          }
        }));
        showToast(data.message || (isAr ? '🔴 الخدمة متوقفة' : 'Hata'), 'error');
      }
    } catch (err: any) {
      setVerificationMap(prev => ({
        ...prev,
        [keyName]: {
          status: 'inactive',
          message: err.message || (isAr ? 'فشل الاتصال' : 'Ağ Hatası')
        }
      }));
      showToast(isAr ? '🔴 تعذر الاتصال بالخدمة' : 'Bağlantı Hatası', 'error');
    }
  };

  // Ping All Services in Batch
  const handleVerifyAll = async () => {
    setIsVerifyingAll(true);
    showToast(isAr ? '⚡ جاري اختبار وفحص جميع الخدمات...' : 'Tüm servisler test ediliyor...', 'info');

    const tests = [
      { service: 'firebase', key: 'VITE_FIREBASE_API_KEY' },
      { service: 'google_maps', key: 'VITE_GOOGLE_MAPS_PLATFORM_API_KEY' },
      { service: 'whatsapp', key: 'WHATSAPP_BUSINESS_TOKEN' },
      { service: 'vapi', key: 'VITE_VAPI_PUBLIC_KEY' },
      { service: 'resend', key: 'RESEND_API_KEY' },
      { service: 'cloudinary', key: 'CLOUDINARY_API_KEY' },
      { service: 'saas', key: 'SAAS_SECRET_KEY' },
      { service: 'gemini', key: 'GEMINI_API_KEY' },
      { service: 'pixel', key: 'VITE_FB_PIXEL_ID' },
      { service: 'analytics', key: 'VITE_GA_MEASUREMENT_ID' }
    ];

    let activeCount = 0;
    for (const t of tests) {
      const k = t.key as keyof EnvApiKeysSettings;
      const val = formData[k] as string;
      const isSec = isKeySecret(k);
      const isConfigured = secretsStatus[k]?.configured;

      if (!val && (!isSec || !isConfigured)) {
        setVerificationMap(prev => ({
          ...prev,
          [k]: { status: 'inactive', message: isAr ? 'الخدمة متوقفة (فارغ) ❌' : 'Devre Dışı ❌' }
        }));
        continue;
      }

      setVerificationMap(prev => ({
        ...prev,
        [k]: { status: 'checking' }
      }));

      try {
        const resp = await authFetch('/api/verify-keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service: t.service,
            key: val || '',
            extra: { cloudName: formData.CLOUDINARY_CLOUD_NAME, apiSecret: formData.CLOUDINARY_API_SECRET }
          })
        });
        const data = await resp.json();
        if (data.success) {
          activeCount++;
          setVerificationMap(prev => ({
            ...prev,
            [k]: { status: 'active', latency: data.latency, message: data.message || 'نشط ✅' }
          }));
        } else {
          setVerificationMap(prev => ({
            ...prev,
            [k]: { status: 'inactive', latency: data.latency, message: data.message || 'متوقف ❌' }
          }));
        }
      } catch (err: any) {
        setVerificationMap(prev => ({
          ...prev,
          [k]: { status: 'inactive', message: err.message }
        }));
      }
    }

    setIsVerifyingAll(false);
    showToast(
      isAr 
        ? `🟢 اكتمل الفحص: ${activeCount} خدمة شغالة من أصل ${tests.length}`
        : `Test bitti: ${activeCount} / ${tests.length} aktif.`,
      'success'
    );
  };

  // Save to Firestore & Server API
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      const token = await auth.currentUser?.getIdToken();

      // 1. Save any provided non-empty secret keys via POST /api/admin/secrets
      const secretsPayload: Record<string, string> = {};
      const secretFields: (keyof EnvApiKeysSettings)[] = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY',
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
        'SAAS_SECRET_KEY',
        'WHATSAPP_BUSINESS_TOKEN'
      ];

      for (const sf of secretFields) {
        const val = formData[sf];
        if (typeof val === 'string' && val.trim().length > 0) {
          secretsPayload[sf] = val.trim();
        }
      }

      if (Object.keys(secretsPayload).length > 0) {
        if (!token) {
          throw new Error('يرجى تسجيل الدخول كمسؤول لحفظ المفاتيح السرية');
        }
        const secretRes = await fetch('/api/admin/secrets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(secretsPayload)
        });

        if (!secretRes.ok) {
          const errData = await secretRes.json().catch(() => ({}));
          throw new Error(errData.error || 'فشل حفظ المفاتيح السرية في السيرفر');
        }
      }

      // 2. Save public keys to Firestore settings/public_keys
      const now = new Date().toISOString();
      const publicDocRef = doc(db, SETTINGS_COLLECTION, PUBLIC_KEYS_DOC_ID);
      const publicPayload = cleanUndefined({
        VITE_GOOGLE_MAPS_PLATFORM_API_KEY: formData.VITE_GOOGLE_MAPS_PLATFORM_API_KEY,
        WHATSAPP_PHONE_NUMBER_ID: formData.WHATSAPP_PHONE_NUMBER_ID,
        WHATSAPP_BUSINESS_ACCOUNT_ID: formData.WHATSAPP_BUSINESS_ACCOUNT_ID,
        VITE_VAPI_PUBLIC_KEY: formData.VITE_VAPI_PUBLIC_KEY,
        VITE_VAPI_ASSISTANT_ID: formData.VITE_VAPI_ASSISTANT_ID,
        VITE_GA_MEASUREMENT_ID: formData.VITE_GA_MEASUREMENT_ID,
        VITE_FB_PIXEL_ID: formData.VITE_FB_PIXEL_ID,
        CLOUDINARY_CLOUD_NAME: formData.CLOUDINARY_CLOUD_NAME,
        CLOUDINARY_API_KEY: formData.CLOUDINARY_API_KEY,
        VITE_CLOUDINARY_CLOUD_NAME: formData.VITE_CLOUDINARY_CLOUD_NAME || formData.CLOUDINARY_CLOUD_NAME,
        VITE_CLOUDINARY_API_KEY: formData.VITE_CLOUDINARY_API_KEY || formData.CLOUDINARY_API_KEY,
        VITE_FIREBASE_API_KEY: formData.VITE_FIREBASE_API_KEY,
        VITE_FIREBASE_AUTH_DOMAIN: formData.VITE_FIREBASE_AUTH_DOMAIN,
        VITE_FIREBASE_PROJECT_ID: formData.VITE_FIREBASE_PROJECT_ID,
        VITE_FIREBASE_STORAGE_BUCKET: formData.VITE_FIREBASE_STORAGE_BUCKET,
        VITE_FIREBASE_MESSAGING_SENDER_ID: formData.VITE_FIREBASE_MESSAGING_SENDER_ID,
        VITE_FIREBASE_APP_ID: formData.VITE_FIREBASE_APP_ID,
        VITE_FIREBASE_MEASUREMENT_ID: formData.VITE_FIREBASE_MEASUREMENT_ID,
        lastUpdated: now,
        updatedBy: auth.currentUser?.email || 'admin'
      });

      await setDoc(publicDocRef, publicPayload, { merge: true });

      // 3. Clear sensitive keys from localStorage and store only safe public keys
      try {
        localStorage.removeItem('alaa_gemini_api_key');
        localStorage.removeItem('alaa_resend_api_key');
        localStorage.removeItem('alaa_cloudinary_api_secret');
        localStorage.removeItem('alaa_saas_secret_key');
        localStorage.removeItem('SAAS_SECRET_KEY');
        localStorage.removeItem('alaa_settings_api_keys');

        if (publicPayload.VITE_VAPI_PUBLIC_KEY) {
          localStorage.setItem('VITE_VAPI_PUBLIC_KEY', publicPayload.VITE_VAPI_PUBLIC_KEY);
          localStorage.setItem('alaa_vapi_public_key', publicPayload.VITE_VAPI_PUBLIC_KEY);
        }
        if (publicPayload.VITE_VAPI_ASSISTANT_ID) {
          localStorage.setItem('VITE_VAPI_ASSISTANT_ID', publicPayload.VITE_VAPI_ASSISTANT_ID);
          localStorage.setItem('alaa_vapi_assistant_id', publicPayload.VITE_VAPI_ASSISTANT_ID);
        }
        if (publicPayload.VITE_GOOGLE_MAPS_PLATFORM_API_KEY) {
          localStorage.setItem('alaa_maps_api_key', publicPayload.VITE_GOOGLE_MAPS_PLATFORM_API_KEY);
          localStorage.setItem('VITE_GOOGLE_MAPS_PLATFORM_API_KEY', publicPayload.VITE_GOOGLE_MAPS_PLATFORM_API_KEY);
        }
        if (publicPayload.VITE_FB_PIXEL_ID) {
          localStorage.setItem('alaa_fb_pixel_id', publicPayload.VITE_FB_PIXEL_ID);
        }

        window.dispatchEvent(new CustomEvent('alaa-system-settings-updated', { detail: publicPayload }));
      } catch (_) {}

      // Reset secret fields back to empty string
      setFormData(prev => ({
        ...prev,
        GEMINI_API_KEY: '',
        RESEND_API_KEY: '',
        CLOUDINARY_API_SECRET: '',
        SAAS_SECRET_KEY: ''
      }));

      // Refresh secrets status
      await fetchSecretsStatus();

      const timeStr = formatTimeLatin(now, lang);
      setLastSavedAt(timeStr);

      showToast(
        isAr 
          ? `💾 تم حفظ المفاتيح العامة والسرية بأمان في خادم السيرفر وقاعدة البيانات!` 
          : `💾 Tüm API anahtarları kaydedildi!`,
        'success'
      );
    } catch (err: any) {
      console.error("Error saving settings:", err);
      showToast(isAr ? `⚠️ تعذر الحفظ: ${err.message || ''}` : 'Kaydedilemedi', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Counts of Active vs Inactive
  const activeCount = Object.values(verificationMap).filter(v => v.status === 'active').length;
  const inactiveCount = Object.values(verificationMap).filter(v => v.status === 'inactive' || v.status === 'error').length;

  if (loading) {
    return (
      <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-xs space-y-3">
        <i className="fas fa-spinner fa-spin text-3xl text-amber-500"></i>
        <p className="text-xs font-black text-slate-700">
          {isAr ? 'جاري تحميل لوحة الإعدادات...' : 'Yükleniyor...'}
        </p>
      </div>
    );
  }

  // Modern Card Component with Direct Link & Status Bulb
  const renderServiceCard = ({
    title,
    serviceKey,
    websiteUrl,
    websiteName,
    icon,
    iconBg,
    mainKey,
    serviceId,
    children
  }: {
    title: string;
    serviceKey: string;
    websiteUrl?: string;
    websiteName?: string;
    icon: string;
    iconBg: string;
    mainKey: keyof EnvApiKeysSettings;
    serviceId?: string;
    children: React.ReactNode;
  }) => {
    const currentVerification = verificationMap[mainKey] || { status: 'idle' };
    const isActive = currentVerification.status === 'active';
    const isChecking = currentVerification.status === 'checking';

    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs hover:border-slate-300 transition overflow-hidden">
        {/* Card Header with Bulb & Official Website Link */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl ${iconBg} flex items-center justify-center text-sm font-black shrink-0`}>
              <i className={icon}></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                {/* 🟢 Live LED Indicator Bulb */}
                <div 
                  className={`w-3 h-3 rounded-full shrink-0 transition-all duration-300 ${
                    isChecking 
                      ? 'bg-amber-400 animate-ping' 
                      : isActive 
                      ? 'bg-emerald-500 shadow-[0_0_10px_#10b981]' 
                      : 'bg-rose-500 shadow-[0_0_10px_#f43f5e]'
                  }`}
                  title={isActive ? (isAr ? 'الخدمة شغالة 🟢' : 'Aktif 🟢') : (isAr ? 'الخدمة متوقفة 🔴' : 'Devre Dışı 🔴')}
                />
                <h3 className="text-xs font-black text-slate-900">{title}</h3>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={`text-[10px] font-bold ${isActive ? 'text-emerald-700' : isChecking ? 'text-amber-700' : 'text-rose-600'}`}>
                  {isChecking 
                    ? (isAr ? 'جاري الفحص...' : 'Kontrol...') 
                    : isActive 
                    ? (isAr ? 'الخدمة شغالة ومتصلة ✅' : 'Çalışıyor ✅') 
                    : (isAr ? 'الخدمة متوقفة ❌' : 'Çalışmıyor ❌')}
                </span>
                {currentVerification.latency && (
                  <span className="text-[11px] font-mono text-slate-400">({currentVerification.latency}ms)</span>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons: Ping & Official Website Link */}
          <div className="flex items-center gap-2 shrink-0">
            {serviceId && (
              <button
                type="button"
                disabled={isChecking}
                onClick={() => handleVerifyService(serviceId, mainKey)}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer border border-slate-200 active:scale-95"
                title={isAr ? 'فحص الاتصال الفوري' : 'Test Et'}
              >
                <i className={`fas ${isChecking ? 'fa-spinner fa-spin text-amber-500' : 'fa-bolt text-amber-500'}`}></i>
                <span>{isAr ? 'فحص الاتصال' : 'Ping'}</span>
              </button>
            )}

            {websiteUrl && (
              <a
                href={websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 border border-blue-200/80 cursor-pointer shadow-2xs active:scale-95"
                title={isAr ? `الانتقال إلى موقع ${websiteName || ''} الرسمي لجلب المفتاح` : 'Resmi Web Sitesine Git'}
              >
                <i className="fas fa-external-link-alt text-[10px]"></i>
                <span>{websiteName || (isAr ? 'موقع الخدمة' : 'Siteye Git')}</span>
              </a>
            )}
          </div>
        </div>

        {/* Card Body */}
        <div className="p-4 sm:p-5 space-y-3.5">
          {children}
        </div>
      </div>
    );
  };

  // Modern Input Field inside Card
  const renderInputRow = (
    keyName: keyof EnvApiKeysSettings,
    label: string,
    placeholder: string,
    isSecret = true
  ) => {
    const val = (formData[keyName] as string) || '';
    const isVisible = !isSecret || !!visibleKeys[keyName];
    const isSec = isKeySecret(keyName);
    const serverInfo = secretsStatus[keyName];

    // Format placeholder if secret is configured on server
    let computedPlaceholder = placeholder;
    if (isSec && serverInfo?.configured) {
      computedPlaceholder = isAr ? `محفوظ ••••${serverInfo.last4}` : `Kaydedildi ••••${serverInfo.last4}`;
    }

    const isRowActive = isSec
      ? Boolean(serverInfo?.configured || val.trim())
      : Boolean(val.trim());

    return (
      <div className="space-y-1 text-start">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-black text-slate-700 flex items-center gap-1.5 flex-wrap">
            <span
              className={`w-2 h-2 rounded-full shrink-0 transition-all ${
                isRowActive
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]'
                  : 'bg-slate-300'
              }`}
              title={isRowActive ? (isAr ? 'مفعّل ونشط' : 'Aktif') : (isAr ? 'غير مضبوط' : 'Ayarlı değil')}
            />
            <span>{label}</span>
            <span className="text-[10px] font-mono text-slate-400 font-semibold">`{keyName}`</span>
            {isSec && serverInfo?.configured && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-black">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981] animate-pulse" />
                <span>{isAr ? `نشط (••••${serverInfo.last4})` : `Aktif (••••${serverInfo.last4})`}</span>
              </span>
            )}
          </label>
          <div className="flex items-center gap-1">
            {isSecret && (
              <button
                type="button"
                onClick={() => toggleVisibility(keyName)}
                className="text-slate-400 hover:text-slate-700 p-1 text-[11px] cursor-pointer"
                title={isVisible ? 'إخفاء' : 'إظهار'}
              >
                <i className={`fas ${isVisible ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            )}
            <button
              type="button"
              onClick={() => copyValue(val, label, keyName)}
              className="text-amber-600 hover:text-amber-700 p-1 text-[11px] cursor-pointer"
              title="نسخ"
            >
              <i className="fas fa-copy"></i>
            </button>
          </div>
        </div>

        <div className="relative">
          <input
            type={isVisible ? 'text' : 'password'}
            value={val}
            onChange={(e) => handleChange(keyName, e.target.value)}
            placeholder={computedPlaceholder}
            className={`w-full bg-slate-50 hover:bg-white focus:bg-white border rounded-xl px-3 py-2 text-xs font-mono text-slate-900 transition focus:outline-hidden focus:ring-2 ${
              isRowActive
                ? 'border-emerald-300/90 focus:border-emerald-500 focus:ring-emerald-500/20'
                : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
            }`}
          />
        </div>
        {isSec && serverInfo?.configured && !val && (
          <p className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1.5 mt-0.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981] shrink-0" />
            <span>{isAr ? 'نشط ومشفر بالسيرفر. اتركه فارغاً لعدم التغيير.' : 'Sunucuda aktif ve şifreli. Değiştirmek istemiyorsanız boş bırakın.'}</span>
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 font-sans text-start">

      {/* 🌟 Clean, Modern, Sleek Header (بدون نصوص طويلة مزعجة) */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 border border-slate-800 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 text-[10px] font-black border border-amber-500/30">
                API Management Hub
              </span>
              {lastSavedAt && (
                <span className="text-[10px] text-slate-400 font-mono">
                  {isAr ? `تم الحفظ: ${lastSavedAt}` : `Kaydedildi: ${lastSavedAt}`}
                </span>
              )}
            </div>

            <h1 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
              <i className="fas fa-key text-amber-400"></i>
              <span>{isAr ? 'إدارة مفاتيح API ومراقبة حالة الخدمات' : 'API & Servis Durumu Yönetimi'}</span>
            </h1>
          </div>

          {/* Quick Stats & Top Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Indicator Pills */}
            <div className="flex items-center gap-2 bg-slate-800 px-3 py-2 rounded-xl border border-slate-700 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]"></span>
                <span className="font-black text-emerald-400">{activeCount}</span>
                <span className="text-[10px] text-slate-400">{isAr ? 'شغالة' : 'Aktif'}</span>
              </div>
              <span className="text-slate-600">|</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]"></span>
                <span className="font-black text-rose-400">{inactiveCount}</span>
                <span className="text-[10px] text-slate-400">{isAr ? 'متوقفة' : 'Devre Dışı'}</span>
              </div>
            </div>

            {/* Test All Services Button */}
            <button
              type="button"
              disabled={isVerifyingAll}
              onClick={handleVerifyAll}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-white rounded-xl text-xs font-black transition flex items-center gap-2 border border-slate-700 cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
            >
              <i className={`fas ${isVerifyingAll ? 'fa-spinner fa-spin' : 'fa-bolt text-amber-400'}`}></i>
              <span>{isVerifyingAll ? (isAr ? 'جاري الفحص...' : 'Test...') : (isAr ? 'فحص الكل ⚡' : 'Tümünü Test Et ⚡')}</span>
            </button>

            {/* Save to Firestore Button */}
            <button
              type="button"
              disabled={isSaving}
              onClick={(e) => handleSubmit(e as any)}
              className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 rounded-xl text-xs font-black transition flex items-center gap-2 shadow-md shadow-amber-500/20 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
              <span>{isSaving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : (isAr ? 'حفظ التغييرات 💾' : 'Kaydet 💾')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modern Responsive Cards Grid */}
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {/* 1. SAAS MASTER SECURITY KEY */}
          {renderServiceCard({
            title: isAr ? 'مفتاح الربط الموحد (SAAS Master Key)' : 'SaaS Master Key',
            serviceKey: 'saas',
            websiteUrl: 'https://alaa-reklam.com',
            websiteName: isAr ? 'منظومة علاء' : 'Sistem',
            icon: 'fas fa-shield-alt text-amber-600',
            iconBg: 'bg-amber-100 text-amber-700',
            mainKey: 'SAAS_SECRET_KEY',
            serviceId: 'saas',
            children: (
              <div className="space-y-3">
                {renderInputRow('SAAS_SECRET_KEY', isAr ? 'شفرة الأمان السحابية الموحدة' : 'SaaS Secret Key', '••••••••', true)}
                <div className="flex items-center justify-between text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <span>{isAr ? 'يتم تمرير هذا المفتاح للمواقع الفرعية لمزامنة الطلبات والأسعار.' : 'Alt sitelerle senkronizasyon anahtarı.'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const newKey = `alaa_saas_${Math.random().toString(36).substring(2, 9)}_${Date.now().toString().slice(-4)}`;
                      handleChange('SAAS_SECRET_KEY', newKey);
                      showToast(isAr ? 'تم توليد مفتاح سري جديد' : 'Yeni anahtar üretildi', 'info');
                    }}
                    className="text-amber-700 font-bold hover:underline shrink-0 cursor-pointer"
                  >
                    {isAr ? 'توليد كود جديد' : 'Yeni Üret'}
                  </button>
                </div>
              </div>
            )
          })}

          {/* 2. CLOUDINARY MEDIA CDN */}
          {renderServiceCard({
            title: isAr ? 'سحابة تسريع الصور (Cloudinary)' : 'Cloudinary Media CDN',
            serviceKey: 'cloudinary',
            websiteUrl: 'https://cloudinary.com/console',
            websiteName: 'Cloudinary Console ↗',
            icon: 'fas fa-cloud-upload-alt text-teal-600',
            iconBg: 'bg-teal-100 text-teal-700',
            mainKey: 'CLOUDINARY_API_KEY',
            serviceId: 'cloudinary',
            children: (
              <div className="space-y-3">
                {renderInputRow('CLOUDINARY_CLOUD_NAME', isAr ? 'اسم السحابة (Cloud Name)' : 'Cloud Name', 'e.g. alaa-reklam', false)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {renderInputRow('CLOUDINARY_API_KEY', isAr ? 'مفتاح الـ API' : 'API Key', '123456789...', true)}
                  {renderInputRow('CLOUDINARY_API_SECRET', isAr ? 'المفتاح السري (API Secret)' : 'API Secret', '••••••••••••', true)}
                </div>
              </div>
            )
          })}

          {/* 3. GOOGLE MAPS PLATFORM */}
          {renderServiceCard({
            title: isAr ? 'خرائط جوجل (Google Maps Platform)' : 'Google Maps Platform',
            serviceKey: 'maps',
            websiteUrl: 'https://console.cloud.google.com/google/maps-apis/credentials',
            websiteName: 'Google Maps Console ↗',
            icon: 'fas fa-map-marked-alt text-blue-600',
            iconBg: 'bg-blue-100 text-blue-700',
            mainKey: 'VITE_GOOGLE_MAPS_PLATFORM_API_KEY',
            serviceId: 'google_maps',
            children: (
              <div className="space-y-3">
                {renderInputRow('VITE_GOOGLE_MAPS_PLATFORM_API_KEY', isAr ? 'مفتاح خرائط جوجل (Maps API Key)' : 'Google Maps API Key', 'AIzaSy...', true)}
              </div>
            )
          })}

          {/* 4. WHATSAPP BUSINESS CLOUD API */}
          {renderServiceCard({
            title: isAr ? 'تكامل واتساب للأعمال (WhatsApp Cloud API)' : 'WhatsApp Business Cloud API',
            serviceKey: 'whatsapp',
            websiteUrl: 'https://developers.facebook.com/apps',
            websiteName: 'Meta Developer Portal ↗',
            icon: 'fab fa-whatsapp text-emerald-600',
            iconBg: 'bg-emerald-100 text-emerald-700',
            mainKey: 'WHATSAPP_BUSINESS_TOKEN',
            serviceId: 'whatsapp',
            children: (
              <div className="space-y-3">
                {renderInputRow('WHATSAPP_BUSINESS_TOKEN', isAr ? 'رمز الوصول السحابي (Cloud Token)' : 'WhatsApp Cloud Token', 'EAAB...', true)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {renderInputRow('WHATSAPP_PHONE_NUMBER_ID', isAr ? 'معرف رقم الهاتف (Phone ID)' : 'Phone Number ID', '10654321...', false)}
                  {renderInputRow('WHATSAPP_BUSINESS_ACCOUNT_ID', isAr ? 'معرف حساب الأعمال (WABA ID)' : 'WhatsApp Business Account ID', '10987654...', false)}
                </div>
              </div>
            )
          })}

          {/* 4. VAPI.AI VOICE AGENT */}
          {renderServiceCard({
            title: isAr ? 'المساعد الصوتي بالذكاء الاصطناعي (Vapi.ai)' : 'Vapi.ai Voice Agent',
            serviceKey: 'vapi',
            websiteUrl: 'https://dashboard.vapi.ai',
            websiteName: 'Vapi Dashboard ↗',
            icon: 'fas fa-microphone-alt text-orange-600',
            iconBg: 'bg-orange-100 text-orange-700',
            mainKey: 'VITE_VAPI_PUBLIC_KEY',
            serviceId: 'vapi',
            children: (
              <div className="space-y-3">
                {renderInputRow('VITE_VAPI_PUBLIC_KEY', isAr ? 'المفتاح العام (Public Key)' : 'Vapi Public Key', 'e.g. 550e8400-...', true)}
                {renderInputRow('VITE_VAPI_ASSISTANT_ID', isAr ? 'معرف المساعد (Assistant ID)' : 'Assistant ID', 'e.g. 12345678-...', true)}
              </div>
            )
          })}

          {/* 5. RESEND EMAIL DELIVERY */}
          {renderServiceCard({
            title: isAr ? 'سيرفر إرسال الإيميلات (Resend API)' : 'Resend Email API',
            serviceKey: 'resend',
            websiteUrl: 'https://resend.com/api-keys',
            websiteName: 'Resend API Keys ↗',
            icon: 'fas fa-envelope-open-text text-indigo-600',
            iconBg: 'bg-indigo-100 text-indigo-700',
            mainKey: 'RESEND_API_KEY',
            serviceId: 'resend',
            children: (
              <div className="space-y-3">
                {renderInputRow('RESEND_API_KEY', isAr ? 'مفتاح Resend API السري' : 'Resend API Key', 're_123456789_...', true)}
              </div>
            )
          })}

          {/* 6. GOOGLE GEMINI AI */}
          {renderServiceCard({
            title: isAr ? 'الذكاء الاصطناعي (Google Gemini AI)' : 'Google Gemini AI',
            serviceKey: 'gemini',
            websiteUrl: 'https://aistudio.google.com/app/apikey',
            websiteName: 'Google AI Studio ↗',
            icon: 'fas fa-brain text-purple-600',
            iconBg: 'bg-purple-100 text-purple-700',
            mainKey: 'GEMINI_API_KEY',
            serviceId: 'gemini',
            children: (
              <div className="space-y-3">
                {renderInputRow('GEMINI_API_KEY', isAr ? 'مفتاح Gemini API Key' : 'Gemini API Key', 'AIzaSy...', true)}
              </div>
            )
          })}

          {/* 7. MARKETING & TRACKING (PIXEL & GA4) */}
          {renderServiceCard({
            title: isAr ? 'التسويق وتتبع الحملات (Pixel & GA4)' : 'Meta Pixel & GA4',
            serviceKey: 'marketing',
            websiteUrl: 'https://business.facebook.com/events_manager2',
            websiteName: 'Meta Events Manager ↗',
            icon: 'fas fa-chart-line text-rose-600',
            iconBg: 'bg-rose-100 text-rose-700',
            mainKey: 'VITE_FB_PIXEL_ID',
            serviceId: 'pixel',
            children: (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {renderInputRow('VITE_FB_PIXEL_ID', isAr ? 'بكسل فيسبوك (Pixel ID)' : 'Meta Pixel ID', '747737368239632', false)}
                  {renderInputRow('VITE_GA_MEASUREMENT_ID', isAr ? 'معرف تحليلات جوجل (GA4)' : 'GA4 ID', 'G-LBQTBMWCYB', false)}
                </div>
              </div>
            )
          })}

          {/* 8. GOOGLE FIREBASE CORE */}
          {renderServiceCard({
            title: isAr ? 'قاعدة بيانات جوجل (Google Firebase)' : 'Google Firebase',
            serviceKey: 'firebase',
            websiteUrl: 'https://console.firebase.google.com/project/alaa-reklam',
            websiteName: 'Firebase Console ↗',
            icon: 'fas fa-fire text-amber-500',
            iconBg: 'bg-amber-100 text-amber-700',
            mainKey: 'VITE_FIREBASE_API_KEY',
            serviceId: 'firebase',
            children: (
              <div className="space-y-3">
                {renderInputRow('VITE_FIREBASE_API_KEY', isAr ? 'مفتاح الواجهة (Firebase API Key)' : 'Firebase API Key', 'AIzaSy...', true)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {renderInputRow('VITE_FIREBASE_PROJECT_ID', isAr ? 'معرف المشروع' : 'Project ID', 'alaa-reklam', false)}
                  {renderInputRow('VITE_FIREBASE_AUTH_DOMAIN', isAr ? 'دومين المصادقة' : 'Auth Domain', 'alaa-reklam.firebaseapp.com', false)}
                </div>
              </div>
            )
          })}

        </div>

        {/* Clean Sticky Save Bar */}
        <div className="sticky bottom-4 z-30 bg-white/95 backdrop-blur-md rounded-2xl p-4 border border-slate-200 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-700 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]"></span>
            <span>{isAr ? 'يتم حفظ المفاتيح العامة في settings/public_keys والمفاتيح السرية مشفرة بالكامل في السيرفر.' : 'Genel anahtarlar settings/public_keys, gizli anahtarlar sunucuda saklanır.'}</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={isVerifyingAll}
              onClick={handleVerifyAll}
              className="flex-1 sm:flex-initial px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border border-slate-200"
            >
              <i className="fas fa-bolt text-amber-500"></i>
              <span>{isAr ? 'فحص الكل' : 'Ping'}</span>
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 sm:flex-initial px-6 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
              <span>{isSaving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : (isAr ? 'حفظ التغييرات 💾' : 'Değişiklikleri Kaydet 💾')}</span>
            </button>
          </div>
        </div>
      </form>

    </div>
  );
};

export default AdminSettingsPage;
