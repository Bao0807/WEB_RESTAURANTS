import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReservationStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class UpdateReservationStatusDto extends AdminActorDto {
  @ApiProperty({ enum: ReservationStatus })
  @IsEnum(ReservationStatus)
  status!: ReservationStatus;

  @ApiPropertyOptional({ example: 'Guest confirmed by phone.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
