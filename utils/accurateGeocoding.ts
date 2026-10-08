/**
 * 📍 accurateGeocoding.ts
 * خدمة تحديد المواقع الجغرافية الفائقة الدقة
 * تستخدم خادم Reverse Geocoding المدعوم بـ Google Maps Geocoding API ومفاتيح Firestore
 */

export interface AccurateAddressResult {
  success: boolean;
  source: 'google_maps' | 'nominatim';
  hasGoogleKey?: boolean;
  googleStatus?: string;
  googleError?: string;
  rejectionReason?: string;
  formattedAddress: string;
  street: string;
  streetNumber: string;
  streetWithNo: string;
  neighborhood: string;
  district: string;
  city: string;
  postalCode: string;
  country: string;
}

export function getClientGoogleMapsKey(): string {
  try {
    return (
      (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_API_KEY ||
      (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
      localStorage.getItem('alaa_maps_api_key') ||
      localStorage.getItem('VITE_GOOGLE_MAPS_PLATFORM_API_KEY') ||
      (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
      ''
    );
  } catch (_) {
    return '';
  }
}

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number
): Promise<AccurateAddressResult> {
  const clientKey = getClientGoogleMapsKey();

  // 1. Direct in-browser Google Maps Geocoder if Google Maps SDK is loaded
  if (typeof window !== 'undefined' && (window as any).google?.maps?.Geocoder) {
    try {
      const geocoder = new (window as any).google.maps.Geocoder();
      const googleRes = await new Promise<any>((resolve) => {
        geocoder.geocode({ location: { lat, lng } }, (results: any, status: any) => {
          if (status === 'OK' && results && results.length > 0) {
            resolve({ results, status });
          } else {
            console.warn('[Client Geocoder] Status:', status);
            resolve({ results: null, status });
          }
        });
      });

      if (googleRes.results && googleRes.results.length > 0) {
        const best = googleRes.results.find((r: any) =>
          r.types?.includes("street_address") ||
          r.types?.includes("premise") ||
          r.types?.includes("subpremise")
        ) || googleRes.results[0];

        let streetNumber = "";
        let route = "";
        let neighborhood = "";
        let district = "";
        let city = "";
        let postalCode = "";
        let country = "Türkiye";

        for (const c of best.address_components || []) {
          if (c.types.includes("street_number")) streetNumber = c.long_name;
          if (c.types.includes("route")) route = c.long_name;
          if (c.types.includes("neighborhood") || c.types.includes("sublocality") || c.types.includes("sublocality_level_1")) {
            if (!neighborhood) neighborhood = c.long_name;
          }
          if (c.types.includes("administrative_area_level_2") || c.types.includes("locality")) {
            if (!district) district = c.long_name;
          }
          if (c.types.includes("administrative_area_level_1")) {
            city = c.long_name;
          }
          if (c.types.includes("postal_code")) postalCode = c.long_name;
          if (c.types.includes("country")) country = c.long_name;
        }

        // Secondary sweep across all results
        if (!route || !streetNumber || !neighborhood || !district) {
          for (const r of googleRes.results) {
            for (const c of r.address_components || []) {
              if (c.types.includes("street_number") && !streetNumber) streetNumber = c.long_name;
              if (c.types.includes("route") && !route) route = c.long_name;
              if ((c.types.includes("neighborhood") || c.types.includes("sublocality") || c.types.includes("sublocality_level_1")) && !neighborhood) neighborhood = c.long_name;
              if ((c.types.includes("administrative_area_level_2") || c.types.includes("locality")) && !district) district = c.long_name;
              if (c.types.includes("postal_code") && !postalCode) postalCode = c.long_name;
            }
          }
        }

        const streetWithNo = route && streetNumber ? `${route} No: ${streetNumber}` : route;
        const cleanN = neighborhood.toLowerCase().includes('mah') ? neighborhood : (neighborhood ? `${neighborhood} Mah.` : '');
        const formattedAddress = `${cleanN ? cleanN + ', ' : ''}${streetWithNo ? streetWithNo + ', ' : ''}${district || ''}/${city || 'Mersin'}`;

        return {
          success: true,
          source: 'google_maps',
          hasGoogleKey: true,
          formattedAddress: best.formatted_address || formattedAddress,
          street: route,
          streetNumber,
          streetWithNo,
          neighborhood,
          district,
          city,
          postalCode,
          country
        };
      }
    } catch (clientGeoErr) {
      console.warn("[Client Google Geocoder Error]:", clientGeoErr);
    }
  }

  // 2. Server-side proxy reverse geocode (uses server secret keys & public keys)
  try {
    const resp = await fetch('/api/reverse-geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat, lng, key: clientKey })
    });

    if (resp.ok) {
      const data = await resp.json();
      if (data.success) {
        return {
          success: true,
          source: data.source || 'nominatim',
          hasGoogleKey: data.hasGoogleKey,
          googleStatus: data.googleStatus,
          googleError: data.googleError,
          rejectionReason: data.rejectionReason,
          formattedAddress: data.formattedAddress || '',
          street: data.street || '',
          streetNumber: data.streetNumber || '',
          streetWithNo: data.streetWithNo || data.street || '',
          neighborhood: data.neighborhood || '',
          district: data.district || '',
          city: data.city || 'Mersin',
          postalCode: data.postalCode || '',
          country: data.country || 'Türkiye'
        };
      }
    }
  } catch (err) {
    console.warn("Server reverse geocoding error, falling back to direct OSM:", err);
  }

  // 3. Direct client fallback to Nominatim
  try {
    const osmResp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=tr,en`,
      { headers: { 'User-Agent': 'AlaaReklamApp/1.0' } }
    );
    const osmData = await osmResp.json();
    const addr = osmData?.address || {};

    return {
      success: true,
      source: 'nominatim',
      hasGoogleKey: Boolean(clientKey),
      rejectionReason: 'Google Maps key unavailable or restricted, used OpenStreetMap',
      formattedAddress: osmData?.display_name || '',
      street: addr.road || addr.street || '',
      streetNumber: addr.house_number || '',
      streetWithNo: addr.road ? `${addr.road} ${addr.house_number ? 'No: ' + addr.house_number : ''}`.trim() : '',
      neighborhood: addr.suburb || addr.neighbourhood || addr.quarter || '',
      district: addr.town || addr.county || addr.district || '',
      city: addr.province || addr.state || addr.city || 'Mersin',
      postalCode: addr.postcode || '',
      country: addr.country || 'Türkiye'
    };
  } catch (e: any) {
    return {
      success: false,
      source: 'nominatim',
      rejectionReason: e?.message || 'Network timeout',
      formattedAddress: `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      street: '',
      streetNumber: '',
      streetWithNo: '',
      neighborhood: '',
      district: '',
      city: 'Mersin',
      postalCode: '',
      country: 'Türkiye'
    };
  }
}
