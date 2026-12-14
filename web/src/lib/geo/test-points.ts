export interface TestPoint {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  expectedResult: string;
}

/**
 * Puntos de prueba exactos definidos en la sección 5 (Material) del enunciado.
 */
export const MATERIAL_TEST_POINTS: TestPoint[] = [
  {
    id: 1,
    name: 'Centro de La Loma 1',
    latitude: -27.2064,
    longitude: -61.185,
    accuracy: 10,
    expectedResult: 'La Loma 1',
  },
  {
    id: 2,
    name: 'Borde La Loma 1 / La Loma 2',
    latitude: -27.2064,
    longitude: -61.1799,
    accuracy: 30,
    expectedResult: 'No asigna solo: los dos lotes son posibles',
  },
  {
    id: 3,
    name: 'Centro de Callejón',
    latitude: -27.206,
    longitude: -61.17,
    accuracy: 10,
    expectedResult: 'Callejón',
  },
  {
    id: 4,
    name: 'Centro de Callejón, GPS malo',
    latitude: -27.206,
    longitude: -61.17,
    accuracy: 100,
    expectedResult: 'No asigna solo: la precisión alcanza a La Loma 2',
  },
  {
    id: 5,
    name: 'Entre lotes, en el camino',
    latitude: -27.2104,
    longitude: -61.175,
    accuracy: 10,
    expectedResult: 'Fuera de todo lote',
  },
];
