'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchFieldsFromApi } from '@/lib/api/client';
import { db, getCachedFieldsMeta, replaceCachedFields } from '@/lib/db/database';
import { LatLon, translateFieldsToLocation } from '@/lib/geo/field-translation';
import { requestTilePrecache } from '@/lib/pwa/register-sw';
import { Field } from '@/types/domain';

export interface UseFieldsResult {
  originalFields: Field[];
  activeFields: Field[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
  translationAnchor: LatLon | null;
  refreshFields: () => Promise<void>;
  enableTranslationAt: (anchor: LatLon) => void;
  disableTranslation: () => void;
}

export function useFields(isOnline: boolean): UseFieldsResult {
  const [originalFields, setOriginalFields] = useState<Field[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [translationAnchor, setTranslationAnchor] = useState<LatLon | null>(null);

  const loadFromCache = useCallback(async (): Promise<Field[]> => {
    const [cached, meta] = await Promise.all([
      db.fields.orderBy('id').toArray(),
      getCachedFieldsMeta(),
    ]);
    setOriginalFields(cached);
    setLastUpdatedAt(meta.updatedAt);
    return cached;
  }, []);

  const refreshFields = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    setIsRefreshing(true);
    setError(null);
    try {
      const response = await fetchFieldsFromApi();
      const mapped: Field[] = response.features.map((f) => ({
        id: f.properties.id,
        nombre: f.properties.nombre,
        cultivo: f.properties.cultivo,
        updatedAt: f.properties.updatedAt,
        geometry: f.geometry,
      }));

      await replaceCachedFields(mapped, response.version);
      setOriginalFields(mapped);
      setLastUpdatedAt(new Date().toISOString());
      requestTilePrecache(mapped);
    } catch (err) {
      const cached = await db.fields.orderBy('id').toArray();
      if (cached.length === 0) {
        setError(
          err instanceof Error
            ? `No se pudieron descargar los lotes: ${err.message}`
            : 'No se pudieron descargar los lotes del servidor.',
        );
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      setIsLoading(true);
      try {
        await loadFromCache();
      } finally {
        if (active) setIsLoading(false);
      }
      if (active && isOnline) {
        await refreshFields();
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [isOnline, loadFromCache, refreshFields]);

  const activeFields = useMemo(() => {
    if (!translationAnchor) return originalFields;
    return translateFieldsToLocation(originalFields, translationAnchor);
  }, [originalFields, translationAnchor]);

  const enableTranslationAt = useCallback((anchor: LatLon) => {
    setTranslationAnchor(anchor);
  }, []);

  const disableTranslation = useCallback(() => {
    setTranslationAnchor(null);
  }, []);

  return {
    originalFields,
    activeFields,
    isLoading,
    isRefreshing,
    error,
    lastUpdatedAt,
    translationAnchor,
    refreshFields,
    enableTranslationAt,
    disableTranslation,
  };
}
