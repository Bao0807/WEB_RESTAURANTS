import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

import { KitchenActorDto } from './kitchen-actor.dto';

export class PriorityOverrideDto extends KitchenActorDto {
  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  priorityBoost?: number;

  @ApiProperty({ example: 'Ban VIP can ra mon truoc.' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  reason!: string;
}
