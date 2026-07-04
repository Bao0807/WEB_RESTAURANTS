import { Module } from '@nestjs/common';

import { RealtimeModule } from '../realtime/realtime.module';
import { KitchenController } from './kitchen.controller';
import { KitchenService } from './kitchen.service';

@Module({
  imports: [RealtimeModule],
  controllers: [KitchenController],
  providers: [KitchenService],
  exports: [KitchenService]
})
export class KitchenModule {}
