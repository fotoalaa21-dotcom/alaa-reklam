import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import { authFetch } from '../utils/authFetch';

interface LaunchableSubsite {
  id: string;
  name: string;
  origin: string;
  slug: string;
}

interface SubsiteLaunchPanelProps {
  lang: 'ar' | 'tr' | string;
  variant: 'sidebar' | 'mobile';
  showEmptyState?: boolean;
  onManageSubsites?: () => void;
}

function isAllowedLaunchUrl(rawOrigin: string): URL | null {
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === 'https:') return parsed;
    if (
      import.meta.env.DEV &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export const SubsiteLaunchPanel: React.FC<SubsiteLaunchPanelProps> = ({
  lang,
  variant,
  showEmptyState = false,
  onManageSubsites,
}) => {
  const isAr = lang === 'ar';
  const [subsites, setSubsites] = useState<LaunchableSubsite[]>([]);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);

  useEffect(() => {
    return onAuthStateChanged(auth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!authUid) {
      setSubsites([]);
      setErrorMsg(null);
      setLoaded(true);
      return;
    }
    setLoaded(false);
    (async () => {
      try {
        const res = await authFetch('/api/subsites/launchable');
        if (!res.ok) {
          if (!cancelled) setSubsites([]);
          return;
        }
        const data = await res.json().catch(() => null);
        if (!cancelled && data?.success && Array.isArray(data.subsites)) {
          const valid = data.subsites.filter(
            (item: any): item is LaunchableSubsite =>
              item &&
              typeof item.id === 'string' &&
              typeof item.name === 'string' &&
              typeof item.origin === 'string' &&
              Boolean(isAllowedLaunchUrl(item.origin))
          );
          setSubsites(valid);
        }
      } catch {
        // Keep silent if launchable subsites cannot be loaded
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authUid]);

  if (!loaded && subsites.length === 0) return null;

  if (subsites.length === 0) {
    if (!showEmptyState) return null;
    return (
      <div className="bg-orange-50/70 border border-orange-200/80 rounded-xl p-2.5 text-start space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-orange-900 flex items-center gap-1.5">
            <i className="fas fa-arrow-up-right-from-square text-orange-500 text-[10px]"></i>
            <span>{isAr ? 'فتح لوحتي (المنصات)' : 'Panelim (Alt Siteler)'}</span>
          </span>
        </div>
        <p className="text-[10px] text-orange-800/85 leading-relaxed">
          {isAr
            ? 'لا توجد منصة فرعية مفعّلة بعد. أضف وفعّل موقعك الفرعي ليظهر زر الدخول المباشر هنا.'
            : 'Henüz aktif bağlı alt site yok. Doğrudan giriş için alt sitenizi ekleyin.'}
        </p>
        {onManageSubsites && (
          <button
            type="button"
            onClick={onManageSubsites}
            className="w-full py-1.5 px-2.5 rounded-lg bg-white hover:bg-orange-100/80 border border-orange-200 text-orange-700 text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
          >
            <i className="fas fa-network-wired text-[10px]"></i>
            <span>{isAr ? 'إدارة المواقع الفرعية' : 'Alt Siteleri Yönet'}</span>
          </button>
        )}
      </div>
    );
  }

  const handleLaunch = async (site: LaunchableSubsite) => {
    if (launchingId) return;
    setErrorMsg(null);
    setLaunchingId(site.id);
    try {
      const targetUrl = isAllowedLaunchUrl(site.origin);
      if (!targetUrl) {
        setErrorMsg(isAr ? 'رابط المنصة غير صالح.' : 'Platform bağlantısı geçersiz.');
        return;
      }

      const payload: { targetOrigin: string; slug?: string } = {
        targetOrigin: targetUrl.origin,
      };
      if (site.slug && site.slug.trim()) {
        payload.slug = site.slug.trim();
      }

      const res = await authFetch('/api/subsites/sso/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || typeof data.code !== 'string' || !data.code.trim()) {
        setErrorMsg(
          isAr
            ? 'تعذر إصدار رمز الدخول الموحّد. حاول مرة أخرى.'
            : 'Tek oturum açma kodu oluşturulamadı. Tekrar deneyin.'
        );
        return;
      }

      const launchUrl = new URL(targetUrl.origin);
      launchUrl.pathname = '/';
      launchUrl.search = '';
      launchUrl.searchParams.set('sso_code', data.code.trim());
      const resolvedSlug = typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : (site.slug || '').trim();
      if (resolvedSlug) {
        launchUrl.searchParams.set('slug', resolvedSlug);
      }

      if (launchUrl.origin !== targetUrl.origin) {
        setErrorMsg(isAr ? 'تم إيقاف التحويل غير المطابق.' : 'Geçersiz yönlendirme engellendi.');
        return;
      }

      window.location.assign(launchUrl.toString());
    } catch {
      setErrorMsg(
        isAr
          ? 'حدث خطأ أثناء الاتصال بالمنصة.'
          : 'Platforma bağlanırken bir hata oluştu.'
      );
    } finally {
      setLaunchingId(null);
    }
  };

  if (variant === 'mobile') {
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-black text-slate-500">
            {isAr ? 'منصاتي المرتبطة' : 'Bağlı Panellerim'}
          </h4>
        </div>
        <div className="grid grid-cols-1 gap-2">
          {subsites.map((site) => {
            const isBusy = launchingId === site.id;
            return (
              <button
                key={site.id}
                type="button"
                disabled={Boolean(launchingId)}
                onClick={() => handleLaunch(site)}
                className="w-full bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-300 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <div className="flex items-center gap-2 min-w-0 text-start">
                  <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center text-xs shrink-0">
                    <i className={`fas ${isBusy ? 'fa-spinner fa-spin' : 'fa-arrow-up-right-from-square'}`}></i>
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">{site.name}</div>
                    <div className="text-[10px] font-bold text-orange-600">
                      {isBusy
                        ? (isAr ? 'جارٍ فتح اللوحة...' : 'Panel açılıyor...')
                        : (isAr ? 'فتح لوحتي' : 'Panelimi Aç')}
                    </div>
                  </div>
                </div>
                <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-400 shrink-0`}></i>
              </button>
            );
          })}
        </div>
        {errorMsg && (
          <p className="text-[11px] font-bold text-rose-600 text-start">{errorMsg}</p>
        )}
      </div>
    );
  }

  return (
    <div>
      <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-wider px-2 mb-1">
        {isAr ? 'منصاتي المرتبطة' : 'Bağlı Panellerim'}
      </h4>
      <div className="space-y-1">
        {subsites.map((site) => {
          const isBusy = launchingId === site.id;
          return (
            <button
              key={site.id}
              type="button"
              disabled={Boolean(launchingId)}
              onClick={() => handleLaunch(site)}
              className="w-full p-2.5 rounded-xl flex items-center justify-between gap-2 text-xs transition cursor-pointer hover:bg-orange-50 text-slate-700 hover:text-orange-700 font-bold disabled:opacity-60"
            >
              <div className="flex items-center gap-2.5 min-w-0 text-start">
                <i className={`fas ${isBusy ? 'fa-spinner fa-spin' : 'fa-arrow-up-right-from-square'} text-sm w-5 text-center text-orange-500 shrink-0`}></i>
                <div className="min-w-0">
                  <div className="truncate leading-tight">{isAr ? 'فتح لوحتي' : 'Panelimi Aç'}</div>
                  <div className="text-[10px] text-slate-400 font-semibold truncate">{site.name}</div>
                </div>
              </div>
            </button>
          );
        })}
        {errorMsg && (
          <p className="text-[11px] font-bold text-rose-600 px-2 pt-1 text-start">{errorMsg}</p>
        )}
      </div>
    </div>
  );
};
