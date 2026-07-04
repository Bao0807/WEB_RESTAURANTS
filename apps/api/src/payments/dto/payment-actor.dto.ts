import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

export class PaymentActorDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  employeeId?: number;

  @ApiPropertyOptional({ example: 'cashier' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  actorUsername?: string;
}
