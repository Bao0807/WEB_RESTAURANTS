import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional } from 'class-validator';

export class CreateOrderDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  tableSessionId!: number;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  createdById?: number;
}

