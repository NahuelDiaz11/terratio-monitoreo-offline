import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient, Prisma } from '@prisma/client';

interface GeoJsonFeature {
  type: 'Feature';
  properties: {
    id: number;
    nombre: string;
    cultivo: string;
  };
  geometry: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

const prisma = new PrismaClient();

async function main() {
  const candidates = [
    process.env.FIELDS_GEOJSON_PATH,
    path.resolve(__dirname, '../../data/lotes.geojson'),
    path.resolve(process.cwd(), 'data/lotes.geojson'),
    path.resolve(process.cwd(), '../data/lotes.geojson'),
  ].filter(Boolean) as string[];

  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    throw new Error(`No se encontró lotes.geojson en ninguna de las rutas: ${candidates.join(', ')}`);
  }

  const raw = fs.readFileSync(filePath, 'utf-8');
  const collection = JSON.parse(raw) as GeoJsonFeatureCollection;

  for (const feature of collection.features) {
    const { id, nombre, cultivo } = feature.properties;
    await prisma.field.upsert({
      where: { id },
      update: {
        nombre,
        cultivo,
        geometry: feature.geometry as unknown as Prisma.InputJsonValue,
      },
      create: {
        id,
        nombre,
        cultivo,
        geometry: feature.geometry as unknown as Prisma.InputJsonValue,
      },
    });
  }

  console.log(`Seed completado: ${collection.features.length} lotes sincronizados desde ${filePath}`);
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
