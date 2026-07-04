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

import { CreateReservationDto } from './dto/create-reservation.dto';
import { ListReservationsDto } from './dto/list-reservations.dto';
import { MarkNoShowsDto } from './dto/mark-no-shows.dto';
import { SeatReservationDto } from './dto/seat-reservation.dto';
import { UpdateReservationStatusDto } from './dto/update-reservation-status.dto';
import { ReservationsService } from './reservations.service';

@ApiTags('reservations')
@Controller('reservations')
export class ReservationsController {
  constructor(
    @Inject(ReservationsService) private readonly reservationsService: ReservationsService,
  ) {}

  @Get()
  listReservations(@Query() query: ListReservationsDto) {
    return this.reservationsService.listReservations(query);
  }

  @Post()
  createReservation(@Body() body: CreateReservationDto) {
    return this.reservationsService.createReservation(body);
  }

  @Patch(':id/status')
  updateStatus(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateReservationStatusDto) {
    return this.reservationsService.updateStatus(id, body);
  }

  @Post(':id/seat')
  seatReservation(@Param('id', ParseIntPipe) id: number, @Body() body: SeatReservationDto) {
    return this.reservationsService.seatReservation(id, body);
  }

  @Post('mark-no-shows')
  markNoShows(@Body() body: MarkNoShowsDto) {
    return this.reservationsService.markNoShows(body);
  }
}
