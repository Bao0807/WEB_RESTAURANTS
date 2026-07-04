import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min
} from 'class-validator';

import { AdminActorDto } from '../../access/dto/admin-actor.dto';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpsertMenuAvailabilityWindowDto extends AdminActorDto {
  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id?: number;

  @ApiPropertyOptional({ example: 5, description: '0 is Sunday, 6 is Saturday. Empty means every day.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number;

  @ApiProperty({ example: '10:00' })
  @IsString()
  @Matches(timePattern)
  startTime!: string;

  @ApiProperty({ example: '22:00' })
  @IsString()
  @Matches(timePattern)
  endTime!: string;

  @ApiPropertyOptional({ example: 'Dinner only' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: 'Updated seasonal menu window.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
