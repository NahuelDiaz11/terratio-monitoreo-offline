import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { Field } from '@/types/domain';
import {
  getFieldsCenter,
  haversineMeters,
  translateFieldsToLocation,
} from './field-translation';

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

describe('translateFieldsToLocation', () => {
  it('centra los 5 lotes alrededor de la ubicación destino y preserva el ancho de 60 m de Callejón', () => {
    // Ejemplo: Buenos Aires (latitud distinta a Charata, Chaco)
    const target = { latitude: -34.603722, longitude: -58.381592 };
    const translated = translateFieldsToLocation(FIELDS, target);

    const newCenter = getFieldsCenter(translated);
    expect(haversineMeters(newCenter, target)).toBeLessThan(2);

    // Ancho original vs trasladado de Callejón (id 4)
    const origCallejon = FIELDS.find((f) => f.id === 4)!;
    const movedCallejon = translated.find((f) => f.id === 4)!;

    const origWidth = haversineMeters(
      { latitude: origCallejon.geometry.coordinates[0][0][1], longitude: origCallejon.geometry.coordinates[0][0][0] },
      { latitude: origCallejon.geometry.coordinates[0][1][1], longitude: origCallejon.geometry.coordinates[0][1][0] },
    );
    const movedWidth = haversineMeters(
      { latitude: movedCallejon.geometry.coordinates[0][0][1], longitude: movedCallejon.geometry.coordinates[0][0][0] },
      { latitude: movedCallejon.geometry.coordinates[0][1][1], longitude: movedCallejon.geometry.coordinates[0][1][0] },
    );

    expect(origWidth).toBeCloseTo(60, 0);
    expect(Math.abs(movedWidth - origWidth)).toBeLessThan(1.5);
  });

  it('mantiene el borde compartido entre La Loma 1 y La Loma 2 tras el traslado', () => {
    const target = { latitude: -54.8019, longitude: -68.303 }; // Ushuaia (latitud extrema)
    const translated = translateFieldsToLocation(FIELDS, target);

    const loma1 = translated.find((f) => f.id === 1)!;
    const loma2 = translated.find((f) => f.id === 2)!;

    // Borde este de La Loma 1 (vértice 1) == borde oeste de La Loma 2 (vértice 0)
    expect(loma1.geometry.coordinates[0][1][0]).toBe(loma2.geometry.coordinates[0][0][0]);
    expect(loma1.geometry.coordinates[0][1][1]).toBe(loma2.geometry.coordinates[0][0][1]);
  });
});
