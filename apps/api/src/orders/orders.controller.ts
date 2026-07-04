import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { CreateOrderDto } from './dto/create-order.dto';
import { SendOrderDto } from './dto/send-order.dto';
import { UpsertOrderItemDto } from './dto/upsert-order-item.dto';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller()
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly ordersService: OrdersService) {}

  @Get('table-sessions/:sessionId/orders')
  listSessionOrders(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.ordersService.listSessionOrders(sessionId);
  }

  @Post('orders')
  createOrder(@Body() body: CreateOrderDto) {
    return this.ordersService.createOrder(body);
  }

  @Get('orders/:id')
  getOrder(@Param('id', ParseIntPipe) id: number) {
    return this.ordersService.getOrder(id);
  }

  @Delete('orders/:id')
  deleteOrder(@Param('id', ParseIntPipe) id: number) {
    return this.ordersService.deleteOrder(id);
  }

  @Post('orders/:id/items')
  addItem(@Param('id', ParseIntPipe) id: number, @Body() body: UpsertOrderItemDto) {
    return this.ordersService.addItem(id, body);
  }

  @Patch('orders/:id/items/:itemId')
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() body: UpsertOrderItemDto
  ) {
    return this.ordersService.updateItem(id, itemId, body);
  }

  @Delete('orders/:id/items/:itemId')
  deleteItem(@Param('id', ParseIntPipe) id: number, @Param('itemId', ParseIntPipe) itemId: number) {
    return this.ordersService.deleteItem(id, itemId);
  }

  @Post('orders/:id/send')
  sendOrder(@Param('id', ParseIntPipe) id: number, @Body() body: SendOrderDto) {
    return this.ordersService.sendOrder(id, body);
  }
}
