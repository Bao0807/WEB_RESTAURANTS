import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class UnmergeTableDto {
  @ApiProperty({ example: 2 })
  @IsInt()
  tableId!: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  employeeId?: number;

  @ApiPropertyOptional({ example: 'Tách bàn ghép theo yêu cầu khách' })
  @IsOptional()
  @IsString()
  reason?: string;
}

