import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { Field } from '@/types/domain';
import { detectField } from './field-detection';
import { MATERIAL_TEST_POINTS } from './test-points';

const lotesGeoJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../../../data/lotes.geojson'), 'utf-8'),
) as {
  features: Array<{
    properties: { id: number; nombre: string; cultivo: string };
    geometry: Field['geometry'];
  }>;
};

const FIELDS: Field[] = lotesGeoJson.features.map((feature) => ({
  id: feature.properties.id,
  nombre: feature.properties.nombre,
  cultivo: feature.properties.cultivo,
  geometry: feature.geometry,
}));

describe('detectField — Puntos de prueba de la sección Material', () => {
  it('Punto 1: Centro de La Loma 1 (±10 m) -> asigna La Loma 1', () => {
    const p = MATERIAL_TEST_POINTS[0];
    const result = detectField(
      { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy },
      FIELDS,
    );

    expect(result.status).toBe('confident');
    expect(result.assignedField?.id).toBe(1);
    expect(result.assignedField?.nombre).toBe('La Loma 1');
  });

  it('Punto 2: Borde La Loma 1 / La Loma 2 (±30 m) -> no asigna solo, ambos lotes son candidatos', () => {
    const p = MATERIAL_TEST_POINTS[1];
    const result = detectField(
      { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy },
      FIELDS,
    );

    expect(result.status).toBe('ambiguous');
    expect(result.assignedField).toBeNull();
    const candidateNames = result.candidates.map((c) => c.field.nombre);
    expect(candidateNames).toContain('La Loma 1');
    expect(candidateNames).toContain('La Loma 2');
    expect(candidateNames).toHaveLength(2);
  });

  it('Punto 3: Centro de Callejón (±10 m) -> asigna Callejón', () => {
    const p = MATERIAL_TEST_POINTS[2];
    const result = detectField(
      { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy },
      FIELDS,
    );

    expect(result.status).toBe('confident');
    expect(result.assignedField?.id).toBe(4);
    expect(result.assignedField?.nombre).toBe('Callejón');
  });

  it('Punto 4: Centro de Callejón con GPS malo (±100 m) -> no asigna solo, alcanza a La Loma 2', () => {
    const p = MATERIAL_TEST_POINTS[3];
    const result = detectField(
      { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy },
      FIELDS,
    );

    expect(result.status).toBe('ambiguous');
    expect(result.assignedField).toBeNull();
    const candidateNames = result.candidates.map((c) => c.field.nombre);
    expect(candidateNames).toContain('Callejón');
    expect(candidateNames).toContain('La Loma 2');
  });

  it('Punto 5: Entre lotes, en el camino (±10 m) -> fuera de todo lote', () => {
    const p = MATERIAL_TEST_POINTS[4];
    const result = detectField(
      { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy },
      FIELDS,
    );

    expect(result.status).toBe('outside');
    expect(result.assignedField).toBeNull();
    expect(result.candidates).toHaveLength(0);
  });

  it('Centro de Callejón con precisión intermedia (±45 m): no llega a La Loma 2 pero excede los 30 m al borde -> uncertain (no asigna a ciegas)', () => {
    const result = detectField(
      { latitude: -27.206, longitude: -61.17, accuracy: 45 },
      FIELDS,
    );

    expect(result.status).toBe('uncertain');
    expect(result.assignedField).toBeNull();
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].field.nombre).toBe('Callejón');
  });

  it('Precisión extremadamente mala (±200 m) en el centro de La Loma 1 -> no asigna automáticamente', () => {
    const result = detectField(
      { latitude: -27.2064, longitude: -61.185, accuracy: 200 },
      FIELDS,
    );

    expect(result.status).toBe('uncertain');
    expect(result.assignedField).toBeNull();
  });

  it('Sin ubicación disponible -> no-location', () => {
    const result = detectField(null, FIELDS);
    expect(result.status).toBe('no-location');
    expect(result.assignedField).toBeNull();
  });
});
