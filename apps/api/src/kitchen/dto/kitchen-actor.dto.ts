import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

export class KitchenActorDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  employeeId?: number;

  @ApiPropertyOptional({ example: 'admin' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  actorUsername?: string;
}
