'use client';

import { useCallback, useEffect, useState } from 'react';
import { GeoPosition } from '@/types/domain';

export interface SimulatedPositionInput {
  latitude: number;
  longitude: number;
  accuracy: number;
  label?: string;
}

export interface UseGeolocationResult {
  realPosition: GeoPosition | null;
  simulatedPosition: GeoPosition | null;
  effectivePosition: GeoPosition | null;
  gpsError: string | null;
  isWatchingGps: boolean;
  setSimulatedPosition: (input: SimulatedPositionInput) => void;
  clearSimulatedPosition: () => void;
  requestSingleGpsFix: () => Promise<GeoPosition | null>;
}

export function useGeolocation(): UseGeolocationResult {
  const [realPosition, setRealPosition] = useState<GeoPosition | null>(null);
  const [simulatedPosition, setSimulatedPositionState] = useState<GeoPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isWatchingGps, setIsWatchingGps] = useState(false);

  const handleSuccess = useCallback((pos: GeolocationPosition) => {
    setGpsError(null);
    setRealPosition({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy),
      timestamp: pos.timestamp,
      isSimulated: false,
    });
  }, []);

  const handleError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setGpsError('Permiso de ubicación denegado. Podés habilitarlo o usar ubicación simulada.');
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setGpsError('Señal GPS no disponible en este momento.');
    } else if (err.code === err.TIMEOUT) {
      setGpsError('Tiempo de espera agotado buscando señal GPS.');
    } else {
      setGpsError('No se pudo obtener la ubicación del dispositivo.');
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Este navegador no soporta geolocalización.');
      return;
    }

    setIsWatchingGps(true);
    const watchId = navigator.geolocation.watchPosition(handleSuccess, handleError, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 3000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
      setIsWatchingGps(false);
    };
  }, [handleError, handleSuccess]);

  const requestSingleGpsFix = useCallback(async (): Promise<GeoPosition | null> => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      return null;
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next: GeoPosition = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            timestamp: pos.timestamp,
            isSimulated: false,
          };
          setGpsError(null);
          setRealPosition(next);
          resolve(next);
        },
        (err) => {
          handleError(err);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    });
  }, [handleError]);

  const setSimulatedPosition = useCallback((input: SimulatedPositionInput) => {
    setSimulatedPositionState({
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: Math.max(0, input.accuracy),
      timestamp: Date.now(),
      isSimulated: true,
      label: input.label,
    });
  }, []);

  const clearSimulatedPosition = useCallback(() => {
    setSimulatedPositionState(null);
  }, []);

  const effectivePosition = simulatedPosition ?? realPosition;

  return {
    realPosition,
    simulatedPosition,
    effectivePosition,
    gpsError,
    isWatchingGps,
    setSimulatedPosition,
    clearSimulatedPosition,
    requestSingleGpsFix,
  };
}
