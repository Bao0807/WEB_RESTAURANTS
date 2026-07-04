import {
  Body,
  Controller,
  Delete,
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
import { CreateCategoryDto } from './dto/create-category.dto';
import { CreateMenuItemDto } from './dto/create-menu-item.dto';
import { CreateModifierDto } from './dto/create-modifier.dto';
import { UpdateMenuItemDto } from './dto/update-menu-item.dto';
import { UpsertMenuAvailabilityWindowDto } from './dto/upsert-menu-availability-window.dto';
import { MenuService } from './menu.service';

@ApiTags('menu')
@Controller('menu')
export class MenuController {
  constructor(@Inject(MenuService) private readonly menuService: MenuService) {}

  @Get('categories')
  listCategories() {
    return this.menuService.listCategories();
  }

  @Post('categories')
  createCategory(@Body() body: CreateCategoryDto) {
    return this.menuService.createCategory(body);
  }

  @Get('stations')
  listStations() {
    return this.menuService.listStations();
  }

  @Get('modifiers')
  listModifiers() {
    return this.menuService.listModifiers();
  }

  @Post('modifiers')
  createModifier(@Body() body: CreateModifierDto) {
    return this.menuService.createModifier(body);
  }

  @Get('items')
  listMenuItems() {
    return this.menuService.listMenuItems();
  }

  @Get('items/available-now')
  listAvailableNow() {
    return this.menuService.listAvailableNow();
  }

  @Post('items')
  createMenuItem(@Body() body: CreateMenuItemDto) {
    return this.menuService.createMenuItem(body);
  }

  @Patch('items/:id')
  updateMenuItem(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateMenuItemDto) {
    return this.menuService.updateMenuItem(id, body);
  }

  @Get('time-windows')
  listTimeWindows(@Query() query: AdminActorDto) {
    return this.menuService.listTimeWindows(query);
  }

  @Post('items/:id/time-windows')
  upsertTimeWindow(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpsertMenuAvailabilityWindowDto,
  ) {
    return this.menuService.upsertTimeWindow(id, body);
  }

  @Delete('time-windows/:id')
  deleteTimeWindow(@Param('id', ParseIntPipe) id: number, @Body() body: AdminActorDto) {
    return this.menuService.deleteTimeWindow(id, body);
  }
}
