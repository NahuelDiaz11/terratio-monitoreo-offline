import * as fs from 'fs/promises';
import * as path from 'path';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMonitoringRecordDto } from './dto/create-monitoring-record.dto';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

export interface CreateMonitoringResult {
  record: {
    id: string;
    fieldId: number;
    pest: string;
    count: number;
    observation: string | null;
    photoUrl: string | null;
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    recordedAt: Date;
    createdAt: Date;
  };
  created: boolean;
}

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);
  private readonly uploadsDir: string;

  constructor(private readonly prisma: PrismaService) {
    this.uploadsDir = process.env.UPLOADS_DIR
      ? path.resolve(process.env.UPLOADS_DIR)
      : path.resolve(process.cwd(), 'uploads');
  }

  async createIdempotent(
    dto: CreateMonitoringRecordDto,
    photo?: Express.Multer.File,
  ): Promise<CreateMonitoringResult> {
    // 1. Fast-path idempotency check: if this client-generated UUID already exists, return it without duplicating
    const existing = await this.prisma.monitoringRecord.findUnique({
      where: { id: dto.id },
    });
    if (existing) {
      this.logger.log(`Registro duplicado ignorado idempotentemente: ${dto.id}`);
      return { record: existing, created: false };
    }

    // 2. Validate that the referenced field exists in PostgreSQL
    const field = await this.prisma.field.findUnique({
      where: { id: dto.fieldId },
      select: { id: true },
    });
    if (!field) {
      throw new BadRequestException(`El lote con id ${dto.fieldId} no existe.`);
    }

    // 3. Validate and persist optional photo to local disk
    let photoUrl: string | null = null;
    let savedPhotoPath: string | null = null;
    if (photo) {
      const ext = MIME_TO_EXT[photo.mimetype.toLowerCase()];
      if (!ext) {
        throw new BadRequestException(
          `Formato de imagen no soportado (${photo.mimetype}). Use JPG, PNG o WebP.`,
        );
      }
      await fs.mkdir(this.uploadsDir, { recursive: true });
      const fileName = `${dto.id}${ext}`;
      savedPhotoPath = path.join(this.uploadsDir, fileName);
      await fs.writeFile(savedPhotoPath, photo.buffer);
      photoUrl = `/uploads/${fileName}`;
    }

    // 4. Insert record with DB-level PK guard against concurrent duplicate requests
    try {
      const createdRecord = await this.prisma.monitoringRecord.create({
        data: {
          id: dto.id,
          fieldId: dto.fieldId,
          pest: dto.pest,
          count: dto.count,
          observation: dto.observation ?? null,
          photoUrl,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          accuracy: dto.accuracy ?? null,
          recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : new Date(),
        },
      });
      return { record: createdRecord, created: true };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Concurrent request with the exact same UUID committed first
        const winner = await this.prisma.monitoringRecord.findUnique({
          where: { id: dto.id },
        });
        if (winner) {
          this.logger.log(`Race condition resuelta idempotentemente para id: ${dto.id}`);
          return { record: winner, created: false };
        }
      }

      // Clean up written photo if DB write failed for another reason
      if (savedPhotoPath) {
        await fs.unlink(savedPhotoPath).catch(() => undefined);
      }
      throw error;
    }
  }
}
