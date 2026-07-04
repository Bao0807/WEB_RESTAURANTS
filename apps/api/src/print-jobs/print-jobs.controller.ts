import { Body, Controller, Get, Inject, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { CreatePrintJobDto } from './dto/create-print-job.dto';
import { FailPrintJobDto } from './dto/fail-print-job.dto';
import { ListPrintJobsDto } from './dto/list-print-jobs.dto';
import { PrintJobsService } from './print-jobs.service';

@ApiTags('print-jobs')
@Controller('print')
export class PrintJobsController {
  constructor(@Inject(PrintJobsService) private readonly printJobsService: PrintJobsService) {}

  @Get('jobs')
  listJobs(@Query() query: ListPrintJobsDto) {
    return this.printJobsService.listJobs(query);
  }

  @Post('jobs')
  createJob(@Body() body: CreatePrintJobDto) {
    return this.printJobsService.createJob(body);
  }

  @Post('jobs/:id/mark-printed')
  markPrinted(@Param('id', ParseIntPipe) id: number, @Body() body: AdminActorDto) {
    return this.printJobsService.markPrinted(id, body);
  }

  @Post('jobs/:id/fail')
  failJob(@Param('id', ParseIntPipe) id: number, @Body() body: FailPrintJobDto) {
    return this.printJobsService.failJob(id, body);
  }
}
