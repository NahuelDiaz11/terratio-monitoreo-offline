import {
  FieldHistoryResponse,
  FieldsResponse,
  LocalMonitoringRecord,
  RemoteMonitoringRecord,
} from '@/types/domain';

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    return '/api-proxy';
  }
  return 'http://127.0.0.1:3010';
}

export class ApiHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly isValidationError: boolean,
  ) {
    super(message);
    this.name = 'ApiHttpError';
  }
}

export async function fetchFieldsFromApi(
  fetchImpl: typeof fetch = fetch,
): Promise<FieldsResponse> {
  const url = `${getApiBaseUrl()}/fields`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Error al obtener lotes (${res.status}) desde ${url}`,
      res.status >= 400 && res.status < 500,
    );
  }

  return (await res.json()) as FieldsResponse;
}

export async function fetchFieldHistoryFromApi(
  fieldId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<FieldHistoryResponse> {
  const res = await fetchImpl(`${getApiBaseUrl()}/fields/${fieldId}/monitoring-records`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Error al consultar historial del lote (${res.status})`,
      res.status >= 400 && res.status < 500,
    );
  }

  return (await res.json()) as FieldHistoryResponse;
}

export async function postMonitoringRecordToApi(
  record: LocalMonitoringRecord,
  fetchImpl: typeof fetch = fetch,
): Promise<RemoteMonitoringRecord & { deduplicated?: boolean }> {
  const url = `${getApiBaseUrl()}/monitoring-records`;
  let response: Response;

  if (record.photoData && record.photoMimeType) {
    const formData = new FormData();
    formData.append('id', record.id);
    formData.append('fieldId', String(record.fieldId));
    formData.append('pest', record.pest);
    formData.append('count', String(record.count));
    formData.append('recordedAt', record.recordedAt);
    if (record.observation) {
      formData.append('observation', record.observation);
    }
    if (record.latitude !== undefined) {
      formData.append('latitude', String(record.latitude));
    }
    if (record.longitude !== undefined) {
      formData.append('longitude', String(record.longitude));
    }
    if (record.accuracy !== undefined) {
      formData.append('accuracy', String(record.accuracy));
    }

    const blob = new Blob([record.photoData], { type: record.photoMimeType });
    formData.append('photo', blob, record.photoFileName || `${record.id}.jpg`);

    response = await fetchImpl(url, {
      method: 'POST',
      body: formData,
    });
  } else {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        id: record.id,
        fieldId: record.fieldId,
        pest: record.pest,
        count: record.count,
        observation: record.observation,
        latitude: record.latitude,
        longitude: record.longitude,
        accuracy: record.accuracy,
        recordedAt: record.recordedAt,
      }),
    });
  }

  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) {
        message = body.message.join('. ');
      } else if (typeof body.message === 'string') {
        message = body.message;
      }
    } catch {
      // keep default HTTP message
    }
    const isClientValidation = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
    throw new ApiHttpError(response.status, message, isClientValidation);
  }

  return (await response.json()) as RemoteMonitoringRecord & { deduplicated?: boolean };
}

export function resolveUploadUrl(photoUrl: string | null | undefined): string | null {
  if (!photoUrl) return null;
  if (photoUrl.startsWith('http://') || photoUrl.startsWith('https://')) {
    return photoUrl;
  }
  return `${getApiBaseUrl()}${photoUrl.startsWith('/') ? '' : '/'}${photoUrl}`;
}
