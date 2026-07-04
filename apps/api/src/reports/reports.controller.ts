import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { ReportQueryDto } from './dto/report-query.dto';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  getDashboard(@Query() query: ReportQueryDto) {
    return this.reportsService.getDashboard(query);
  }

  @Get('revenue')
  getRevenue(@Query() query: ReportQueryDto) {
    return this.reportsService.getRevenue(query);
  }

  @Get('menu-items')
  getMenuItems(@Query() query: ReportQueryDto) {
    return this.reportsService.getMenuItems(query);
  }

  @Get('vouchers')
  getVouchers(@Query() query: ReportQueryDto) {
    return this.reportsService.getVouchers(query);
  }

  @Get('voids')
  getVoids(@Query() query: ReportQueryDto) {
    return this.reportsService.getVoids(query);
  }
}
