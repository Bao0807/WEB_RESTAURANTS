import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PrintJobType } from '@prisma/client';
import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

export class CreatePrintJobDto extends AdminActorDto {
  @ApiProperty({ enum: PrintJobType })
  @IsEnum(PrintJobType)
  type!: PrintJobType;

  @ApiProperty({ example: 'mock-kitchen-printer' })
  @IsString()
  @MaxLength(120)
  target!: string;

  @ApiProperty({ example: { title: 'Reservation', code: 'RSV-DEMO-001' } })
  @IsObject()
  payload!: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Print reservation confirmation.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
