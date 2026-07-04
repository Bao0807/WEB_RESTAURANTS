import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

import { KitchenActorDto } from './kitchen-actor.dto';

export class VoidOrderItemDto extends KitchenActorDto {
  @ApiProperty({ example: 'Khach huy mon truoc khi bep hoan thanh.' })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  reason!: string;
}
