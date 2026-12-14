import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMonitoringRecordDto } from './create-monitoring-record.dto';

describe('CreateMonitoringRecordDto (validación de payload)', () => {
  const validPayload = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    fieldId: '1',
    pest: 'Pulgón',
    count: '25',
    observation: 'Hojas inferiores',
  };

  it('acepta valores numéricos enviados como strings desde multipart/form-data', async () => {
    const dto = plainToInstance(CreateMonitoringRecordDto, validPayload);
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.fieldId).toBe(1);
    expect(dto.count).toBe(25);
  });

  it('acepta los límites exactos de conteo: 0 y 50', async () => {
    const dtoZero = plainToInstance(CreateMonitoringRecordDto, { ...validPayload, count: '0' });
    const dtoFifty = plainToInstance(CreateMonitoringRecordDto, { ...validPayload, count: 50 });

    expect(await validate(dtoZero)).toHaveLength(0);
    expect(await validate(dtoFifty)).toHaveLength(0);
  });

  it('rechaza conteos fuera de [0, 50] o string vacío', async () => {
    for (const badCount of [-1, 51, '', 'abc', 12.5]) {
      const dto = plainToInstance(CreateMonitoringRecordDto, {
        ...validPayload,
        count: badCount,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'count')).toBe(true);
    }
  });

  it('rechaza plagas fuera de la lista fija', async () => {
    const dto = plainToInstance(CreateMonitoringRecordDto, {
      ...validPayload,
      pest: 'Langosta',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'pest')).toBe(true);
  });

  it('rechaza IDs que no sean UUID v4', async () => {
    const dto = plainToInstance(CreateMonitoringRecordDto, {
      ...validPayload,
      id: 'no-es-uuid',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'id')).toBe(true);
  });
});
