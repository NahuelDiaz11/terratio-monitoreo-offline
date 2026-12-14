import { Module } from '@nestjs/common';
import { FieldsModule } from './fields/fields.module';
import { HealthController } from './health.controller';
import { MonitoringModule } from './monitoring/monitoring.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [PrismaModule, FieldsModule, MonitoringModule],
  controllers: [HealthController],
})
export class AppModule {}
