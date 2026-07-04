import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { CreateInventoryMovementDto } from './dto/create-inventory-movement.dto';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { ListInventoryMovementsDto } from './dto/list-inventory-movements.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import { UpsertMenuItemIngredientDto } from './dto/upsert-menu-item-ingredient.dto';
import { InventoryService } from './inventory.service';

@ApiTags('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(@Inject(InventoryService) private readonly inventoryService: InventoryService) {}

  @Get('ingredients')
  listIngredients() {
    return this.inventoryService.listIngredients();
  }

  @Post('ingredients')
  createIngredient(@Body() body: CreateIngredientDto) {
    return this.inventoryService.createIngredient(body);
  }

  @Patch('ingredients/:id')
  updateIngredient(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateIngredientDto) {
    return this.inventoryService.updateIngredient(id, body);
  }

  @Post('menu-items/:menuItemId/ingredients')
  upsertRecipeIngredient(
    @Param('menuItemId', ParseIntPipe) menuItemId: number,
    @Body() body: UpsertMenuItemIngredientDto,
  ) {
    return this.inventoryService.upsertRecipeIngredient(menuItemId, body);
  }

  @Get('low-stock')
  getLowStock() {
    return this.inventoryService.getLowStock();
  }

  @Get('movements')
  listMovements(@Query() query: ListInventoryMovementsDto) {
    return this.inventoryService.listMovements(query);
  }

  @Post('movements')
  createMovement(@Body() body: CreateInventoryMovementDto) {
    return this.inventoryService.createMovement(body);
  }

  @Get('forecast')
  getForecast(@Query() query: AdminActorDto) {
    return this.inventoryService.getForecast(query);
  }
}
