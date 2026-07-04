import { Body, Controller, Get, Inject, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { CreateTableDto } from './dto/create-table.dto';
import { OpenTableSessionDto } from './dto/open-table-session.dto';
import { TransferTableDto } from './dto/transfer-table.dto';
import { UnmergeTableDto } from './dto/unmerge-table.dto';
import { TablesService } from './tables.service';

@ApiTags('tables')
@Controller()
export class TablesController {
  constructor(@Inject(TablesService) private readonly tablesService: TablesService) {}

  @Get('tables')
  listTables() {
    return this.tablesService.listTables();
  }

  @Post('tables')
  createTable(@Body() body: CreateTableDto) {
    return this.tablesService.createTable(body);
  }

  @Get('table-sessions/:id')
  getSession(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.getSession(id);
  }

  @Post('table-sessions')
  openSession(@Body() body: OpenTableSessionDto) {
    return this.tablesService.openSession(body);
  }

  @Post('table-sessions/:id/transfer')
  transferTable(@Param('id', ParseIntPipe) id: number, @Body() body: TransferTableDto) {
    return this.tablesService.transferTable(id, body);
  }

  @Post('table-sessions/:id/unmerge')
  unmergeTable(@Param('id', ParseIntPipe) id: number, @Body() body: UnmergeTableDto) {
    return this.tablesService.unmergeTable(id, body);
  }
}

