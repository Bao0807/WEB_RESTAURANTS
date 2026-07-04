import { Body, Controller, Get, Inject, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { SetEmployeeStatusDto } from './dto/set-employee-status.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { EmployeesService } from './employees.service';

@ApiTags('employees')
@Controller('employees')
export class EmployeesController {
  constructor(@Inject(EmployeesService) private readonly employeesService: EmployeesService) {}

  @Get('roles')
  listRoles(@Query() query: AdminActorDto) {
    return this.employeesService.listRoles(query);
  }

  @Get()
  listEmployees(@Query() query: AdminActorDto) {
    return this.employeesService.listEmployees(query);
  }

  @Post()
  createEmployee(@Body() body: CreateEmployeeDto) {
    return this.employeesService.createEmployee(body);
  }

  @Patch(':id')
  updateEmployee(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateEmployeeDto) {
    return this.employeesService.updateEmployee(id, body);
  }

  @Patch(':id/status')
  setEmployeeStatus(@Param('id', ParseIntPipe) id: number, @Body() body: SetEmployeeStatusDto) {
    return this.employeesService.setEmployeeStatus(id, body);
  }
}
