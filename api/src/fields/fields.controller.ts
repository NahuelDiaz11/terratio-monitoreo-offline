import { Controller, Get, Header, Param, ParseIntPipe } from '@nestjs/common';
import { FieldsService } from './fields.service';

@Controller('fields')
export class FieldsController {
  constructor(private readonly fieldsService: FieldsService) {}

  @Get()
  @Header('Cache-Control', 'no-cache')
  findAll() {
    return this.fieldsService.findAllGeoJson();
  }

  @Get(':id/monitoring-records')
  findMonitoringRecords(@Param('id', ParseIntPipe) id: number) {
    return this.fieldsService.findMonitoringRecords(id);
  }
}
