import {
  Body,
  Controller,
  HttpStatus,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { CreateMonitoringRecordDto } from './dto/create-monitoring-record.dto';
import { MAX_PHOTO_SIZE_BYTES } from './monitoring.constants';
import { MonitoringService } from './monitoring.service';

@Controller('monitoring-records')
export class MonitoringController {
  constructor(private readonly monitoringService: MonitoringService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_PHOTO_SIZE_BYTES,
      },
    }),
  )
  async create(
    @Body() dto: CreateMonitoringRecordDto,
    @UploadedFile() photo: Express.Multer.File | undefined,
    @Res() res: Response,
  ) {
    const { record, created } = await this.monitoringService.createIdempotent(dto, photo);
    return res
      .status(created ? HttpStatus.CREATED : HttpStatus.OK)
      .json({
        ...record,
        deduplicated: !created,
      });
  }
}
