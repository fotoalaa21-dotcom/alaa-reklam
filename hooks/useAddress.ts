import { useState, useCallback } from 'react';

export interface LocationCoordinates {
  latitude: number;
  longitude: number;
}

export interface AddressDetails {
  city: string;
  district: string;
  neighborhood: string;
  street: string;
  buildingNo: string;
  doorNo: string;
  fullAddress: string;
}

export function useAddress() {
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [coords, setCoords] = useState<LocationCoordinates | null>(null);

  const getCurrentLocation = useCallback((onSuccess?: (coords: LocationCoordinates) => void) => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser');
      return;
    }

    setIsLocating(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const newCoords = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setCoords(newCoords);
        if (onSuccess) onSuccess(newCoords);
      },
      (error) => {
        setIsLocating(false);
        setLocationError(error.message || 'Failed to retrieve location');
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  }, []);

  const formatDetailedAddress = useCallback((details: AddressDetails): string => {
    const parts = [
      details.fullAddress?.trim(),
      details.neighborhood ? `Mahalle/Semt: ${details.neighborhood}` : '',
      details.street ? `Sokak/Cadde: ${details.street}` : '',
      details.buildingNo ? `Bina No: ${details.buildingNo}` : '',
      details.doorNo ? `Daire No: ${details.doorNo}` : '',
      details.district ? `İlçe: ${details.district}` : '',
      details.city ? `Şehir: ${details.city}` : '',
    ].filter(Boolean);

    return parts.join(' | ');
  }, []);

  return {
    isLocating,
    locationError,
    coords,
    getCurrentLocation,
    formatDetailedAddress,
  };
}
