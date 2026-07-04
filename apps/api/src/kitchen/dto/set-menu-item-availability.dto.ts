import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

import { KitchenActorDto } from './kitchen-actor.dto';

export class SetMenuItemAvailabilityDto extends KitchenActorDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isAvailable!: boolean;

  @ApiPropertyOptional({ example: 'Het nguyen lieu trong ca.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
