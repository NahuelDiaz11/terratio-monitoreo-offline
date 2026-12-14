import * as crypto from 'crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FieldsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllGeoJson() {
    const fields = await this.prisma.field.findMany({
      orderBy: { id: 'asc' },
    });

    const features = fields.map((field) => ({
      type: 'Feature' as const,
      properties: {
        id: field.id,
        nombre: field.nombre,
        cultivo: field.cultivo,
        updatedAt: field.updatedAt.toISOString(),
      },
      geometry: field.geometry,
    }));

    const versionHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(features))
      .digest('hex')
      .slice(0, 16);

    return {
      version: versionHash,
      fetchedAt: new Date().toISOString(),
      type: 'FeatureCollection' as const,
      features,
    };
  }

  async findMonitoringRecords(fieldId: number) {
    const field = await this.prisma.field.findUnique({
      where: { id: fieldId },
      select: { id: true, nombre: true, cultivo: true },
    });

    if (!field) {
      throw new NotFoundException(`El lote con id ${fieldId} no existe.`);
    }

    const records = await this.prisma.monitoringRecord.findMany({
      where: { fieldId },
      orderBy: [{ recordedAt: 'desc' }, { createdAt: 'desc' }],
    });

    return {
      field,
      records,
    };
  }
}
