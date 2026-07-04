import { Body, Controller, Get, Inject, Param, ParseIntPipe, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { ListCustomersDto } from './dto/list-customers.dto';
import { UpdateMembershipTierDto } from './dto/update-membership-tier.dto';
import { MembershipService } from './membership.service';

@ApiTags('membership')
@Controller('membership')
export class MembershipController {
  constructor(@Inject(MembershipService) private readonly membershipService: MembershipService) {}

  @Get('customers')
  listCustomers(@Query() query: ListCustomersDto) {
    return this.membershipService.listCustomers(query);
  }

  @Patch('customers/:id/tier')
  updateTier(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateMembershipTierDto) {
    return this.membershipService.updateTier(id, body);
  }
}
