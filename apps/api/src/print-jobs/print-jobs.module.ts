import { Module } from '@nestjs/common';

import { AccessModule } from '../access/access.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { PrintJobsController } from './print-jobs.controller';
import { PrintJobsService } from './print-jobs.service';

@Module({
  imports: [AccessModule, RealtimeModule],
  controllers: [PrintJobsController],
  providers: [PrintJobsService],
  exports: [PrintJobsService],
})
export class PrintJobsModule {}
