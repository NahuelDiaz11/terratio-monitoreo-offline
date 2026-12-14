import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMonitoringRecordDto } from './dto/create-monitoring-record.dto';
import { MonitoringService } from './monitoring.service';

describe('MonitoringService (idempotencia y validaciones)', () => {
  const mockPrisma = {
    monitoringRecord: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    field: {
      findUnique: jest.fn(),
    },
  };

  let service: MonitoringService;

  const validDto: CreateMonitoringRecordDto = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    fieldId: 1,
    pest: 'Chinche',
    count: 12,
    observation: 'Sector norte',
    latitude: -27.2064,
    longitude: -61.185,
    accuracy: 10,
    recordedAt: '2026-12-10T12:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MonitoringService(mockPrisma as unknown as PrismaService);
  });

  it('crea un nuevo registro cuando el UUID no existe y el lote es válido', async () => {
    const saved = {
      ...validDto,
      photoUrl: null,
      recordedAt: new Date(validDto.recordedAt!),
      createdAt: new Date(),
    };
    mockPrisma.monitoringRecord.findUnique.mockResolvedValueOnce(null);
    mockPrisma.field.findUnique.mockResolvedValueOnce({ id: 1 });
    mockPrisma.monitoringRecord.create.mockResolvedValueOnce(saved);

    const result = await service.createIdempotent(validDto);

    expect(result.created).toBe(true);
    expect(result.record.id).toBe(validDto.id);
    expect(mockPrisma.monitoringRecord.create).toHaveBeenCalledTimes(1);
  });

  it('no duplica si llega dos veces el mismo UUID (retorna created=false y el registro existente)', async () => {
    const existing = {
      ...validDto,
      photoUrl: null,
      recordedAt: new Date(validDto.recordedAt!),
      createdAt: new Date(),
    };
    mockPrisma.monitoringRecord.findUnique.mockResolvedValueOnce(existing);

    const result = await service.createIdempotent(validDto);

    expect(result.created).toBe(false);
    expect(result.record).toEqual(existing);
    expect(mockPrisma.monitoringRecord.create).not.toHaveBeenCalled();
  });

  it('resuelve race conditions concurrentes capturando Prisma P2002 sin duplicar ni fallar', async () => {
    const winner = {
      ...validDto,
      photoUrl: null,
      recordedAt: new Date(validDto.recordedAt!),
      createdAt: new Date(),
    };
    const p2002Error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '5.22.0',
    });

    mockPrisma.monitoringRecord.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(winner);
    mockPrisma.field.findUnique.mockResolvedValueOnce({ id: 1 });
    mockPrisma.monitoringRecord.create.mockRejectedValueOnce(p2002Error);

    const result = await service.createIdempotent(validDto);

    expect(result.created).toBe(false);
    expect(result.record).toEqual(winner);
  });

  it('rechaza con BadRequestException si el lote no existe', async () => {
    mockPrisma.monitoringRecord.findUnique.mockResolvedValueOnce(null);
    mockPrisma.field.findUnique.mockResolvedValueOnce(null);

    await expect(service.createIdempotent({ ...validDto, fieldId: 999 })).rejects.toThrow(
      BadRequestException,
    );
    expect(mockPrisma.monitoringRecord.create).not.toHaveBeenCalled();
  });
});
