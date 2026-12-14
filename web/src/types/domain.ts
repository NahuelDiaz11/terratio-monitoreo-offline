export const PEST_OPTIONS = ['Chinche', 'Isoca', 'Trips', 'Arañuela', 'Pulgón'] as const;

export type PestType = (typeof PEST_OPTIONS)[number];

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface Field {
  id: number;
  nombre: string;
  cultivo: string;
  geometry: GeoJsonPolygon;
  updatedAt?: string;
}

export interface FieldsResponse {
  version: string;
  fetchedAt: string;
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: {
      id: number;
      nombre: string;
      cultivo: string;
      updatedAt?: string;
    };
    geometry: GeoJsonPolygon;
  }>;
}

export interface GeoPosition {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  isSimulated: boolean;
  label?: string;
}

export type DetectionStatus = 'confident' | 'ambiguous' | 'uncertain' | 'outside' | 'no-location';

export interface FieldCandidate {
  field: Field;
  isPointInside: boolean;
  distanceToBoundaryMeters: number;
  distanceToFieldMeters: number; // 0 if inside, >0 if outside
}

export interface FieldDetectionResult {
  status: DetectionStatus;
  assignedField: Field | null;
  candidates: FieldCandidate[];
  reason: string;
  effectiveAccuracyMeters: number;
}

export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'error';

export interface LocalMonitoringRecord {
  id: string; // Client-generated UUID v4 (idempotency key)
  fieldId: number;
  fieldName: string;
  pest: PestType;
  count: number;
  observation?: string;
  /** Stored as ArrayBuffer + mimeType for maximum iOS Safari IndexedDB reliability */
  photoData?: ArrayBuffer;
  photoMimeType?: string;
  photoFileName?: string;
  photoUrl?: string; // Filled once synced if server returns a URL
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  recordedAt: string; // ISO 8601
  syncStatus: SyncStatus;
  syncAttempts: number;
  lastError?: string;
  lastAttemptAt?: string;
  syncedAt?: string;
}

export interface RemoteMonitoringRecord {
  id: string;
  fieldId: number;
  pest: PestType;
  count: number;
  observation: string | null;
  photoUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  recordedAt: string;
  createdAt: string;
}

export interface FieldHistoryResponse {
  field: {
    id: number;
    nombre: string;
    cultivo: string;
  };
  records: RemoteMonitoringRecord[];
}
