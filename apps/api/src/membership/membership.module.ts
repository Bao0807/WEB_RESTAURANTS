import { Module } from '@nestjs/common';

import { AccessModule } from '../access/access.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';

@Module({
  imports: [AccessModule, RealtimeModule],
  controllers: [MembershipController],
  providers: [MembershipService],
  exports: [MembershipService],
})
export class MembershipModule {}
