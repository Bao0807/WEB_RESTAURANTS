import { Module } from '@nestjs/common';

import { AccessModule } from '../access/access.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [AccessModule, RealtimeModule],
  controllers: [MenuController],
  providers: [MenuService],
  exports: [MenuService],
})
export class MenuModule {}
