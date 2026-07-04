import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { PriorityOverrideDto } from './dto/priority-override.dto';
import { SetMenuItemAvailabilityDto } from './dto/set-menu-item-availability.dto';
import { VoidOrderItemDto } from './dto/void-order-item.dto';
import { KitchenService } from './kitchen.service';

@ApiTags('kitchen')
@Controller('kitchen')
export class KitchenController {
  constructor(@Inject(KitchenService) private readonly kitchenService: KitchenService) {}

  @Get('queue')
  listQueue(@Query('stationId') stationId?: string) {
    return this.kitchenService.listQueue(this.parseOptionalInt(stationId, 'stationId'));
  }

  @Post('order-items/:id/fire')
  fireOrderItem(@Param('id', ParseIntPipe) id: number) {
    return this.kitchenService.fireOrderItem(id);
  }

  @Post('order-items/:id/start')
  startOrderItem(@Param('id', ParseIntPipe) id: number) {
    return this.kitchenService.startOrderItem(id);
  }

  @Post('order-items/:id/ready')
  markOrderItemReady(@Param('id', ParseIntPipe) id: number) {
    return this.kitchenService.markOrderItemReady(id);
  }

  @Post('order-items/:id/served')
  serveOrderItem(@Param('id', ParseIntPipe) id: number) {
    return this.kitchenService.serveOrderItem(id);
  }

  @Post('order-items/:id/void')
  voidOrderItem(@Param('id', ParseIntPipe) id: number, @Body() body: VoidOrderItemDto) {
    return this.kitchenService.voidOrderItem(id, body);
  }

  @Post('order-items/:id/priority')
  overridePriority(@Param('id', ParseIntPipe) id: number, @Body() body: PriorityOverrideDto) {
    return this.kitchenService.overridePriority(id, body);
  }

  @Patch('menu-items/:id/availability')
  setMenuItemAvailability(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: SetMenuItemAvailabilityDto
  ) {
    return this.kitchenService.setMenuItemAvailability(id, body);
  }

  private parseOptionalInt(value: string | undefined, label: string) {
    if (!value) {
      return undefined;
    }

    const parsed = Number(value);
    if (!Number.isInteger(parsed)) {
      throw new BadRequestException(`${label} must be an integer.`);
    }

    return parsed;
  }
}
