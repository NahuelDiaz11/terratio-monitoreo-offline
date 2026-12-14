import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_PEST_COUNT, MIN_PEST_COUNT, VALID_PESTS, PestType } from '../monitoring.constants';

function toStrictNumber({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    const parsed = Number(trimmed);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
}

function toOptionalTrimmedString({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export class CreateMonitoringRecordDto {
  @IsUUID('4', { message: 'El id debe ser un UUID v4 válido generado por el cliente.' })
  id!: string;

  @Transform(toStrictNumber)
  @IsInt({ message: 'fieldId debe ser un entero válido.' })
  @Min(1, { message: 'fieldId debe ser mayor a 0.' })
  fieldId!: number;

  @IsString()
  @IsIn(VALID_PESTS, {
    message: `La plaga debe ser una de: ${VALID_PESTS.join(', ')}.`,
  })
  pest!: PestType;

  @Transform(toStrictNumber)
  @IsInt({ message: 'El conteo debe ser un número entero.' })
  @Min(MIN_PEST_COUNT, { message: `El conteo mínimo es ${MIN_PEST_COUNT}.` })
  @Max(MAX_PEST_COUNT, { message: `El conteo máximo es ${MAX_PEST_COUNT}.` })
  count!: number;

  @IsOptional()
  @Transform(toOptionalTrimmedString)
  @IsString()
  @MaxLength(1000, { message: 'La observación no puede superar los 1000 caracteres.' })
  observation?: string;

  @IsOptional()
  @Transform(toStrictNumber)
  @IsNumber({}, { message: 'latitude debe ser un número.' })
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Transform(toStrictNumber)
  @IsNumber({}, { message: 'longitude debe ser un número.' })
  @Min(-180)
  @Max(180)
  longitude?: number;

  @IsOptional()
  @Transform(toStrictNumber)
  @IsNumber({}, { message: 'accuracy debe ser un número.' })
  @Min(0)
  accuracy?: number;

  @IsOptional()
  @Transform(toOptionalTrimmedString)
  @IsISO8601({}, { message: 'recordedAt debe tener formato ISO 8601.' })
  recordedAt?: string;
}
