import { doc, setDoc } from "firebase/firestore";
import { db, auth } from "../firebase";

export interface UserIpLocationInfo {
  detectedIp: string;
  detectedCity: string;
  detectedRegion: string;
  detectedCountry: string;
  detectedPostal: string;
  locationLastDetectedAt: string;
}

const IP_CHECK_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * 🌐 autoDetectAndSaveUserIp
 * يقوم بتحديد موقع العميل التلقائي عبر الـ IP بدون أي نوافذ أو إزعاج للعميل على الشاشة،
 * وحفظ البيانات مباشرة في ملف العميل بقاعدة البيانات Firestore (مع منع الكتابة المتكررة لمدة 24 ساعة).
 */
export async function autoDetectAndSaveUserIp(userId: string): Promise<UserIpLocationInfo | null> {
  if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) return null;

  const cacheKey = `alaa_ip_tracker_${userId}`;
  let cached: { ip?: string; city?: string; ts?: number; info?: UserIpLocationInfo } | null = null;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(cacheKey);
      if (raw) cached = JSON.parse(raw);
    }
  } catch (_) {}

  if (cached && typeof cached.ts === 'number' && Date.now() - cached.ts < IP_CHECK_TTL_MS) {
    return cached.info || null;
  }

  const persistIfChanged = async (locationData: UserIpLocationInfo) => {
    const unchanged =
      cached &&
      cached.ip === locationData.detectedIp &&
      cached.city === locationData.detectedCity;

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            ip: locationData.detectedIp,
            city: locationData.detectedCity,
            ts: Date.now(),
            info: locationData,
          })
        );
      }
    } catch (_) {}

    if (unchanged) {
      return locationData;
    }

    const userRef = doc(db, "users", userId);
    await setDoc(userRef, locationData, { merge: true });
    return locationData;
  };

  try {
    // إرسال طلب خلفي مجاني لتحديد موقع العميل عبر الـ IP
    const response = await fetch('https://ipapi.co/json/', {
      headers: { 'Accept': 'application/json' }
    });

    if (!response.ok) {
      // تجربة مصدر بديل مجاني وسريع في حال تعذر الأول
      const altResp = await fetch('https://ip-api.com/json/');
      if (altResp.ok) {
        const altData = await altResp.json();
        if (altData && altData.query) {
          const locationData: UserIpLocationInfo = {
            detectedIp: altData.query || '',
            detectedCity: altData.city || '',
            detectedRegion: altData.regionName || altData.region || '',
            detectedCountry: altData.country || '',
            detectedPostal: altData.zip || '',
            locationLastDetectedAt: new Date().toISOString()
          };
          return await persistIfChanged(locationData);
        }
      }
      return null;
    }

    const data = await response.json();

    if (data && (data.ip || data.city)) {
      const locationData: UserIpLocationInfo = {
        detectedIp: data.ip || '',
        detectedCity: data.city || '',
        detectedRegion: data.region || '',
        detectedCountry: data.country_name || data.country || '',
        detectedPostal: data.postal || '',
        locationLastDetectedAt: new Date().toISOString()
      };

      return await persistIfChanged(locationData);
    }
  } catch (err) {
    // دالة صامتة تماماً بدون أي رسائل أخطاء على شاشة المستخدم
    console.warn("Silent IP auto-tracker process skipped:", err);
  }

  return null;
}
