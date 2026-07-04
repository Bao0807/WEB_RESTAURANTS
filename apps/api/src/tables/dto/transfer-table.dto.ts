import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class TransferTableDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  fromTableId!: number;

  @ApiProperty({ example: 3 })
  @IsInt()
  toTableId!: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  employeeId?: number;

  @ApiPropertyOptional({ example: 'Khách muốn đổi vị trí' })
  @IsOptional()
  @IsString()
  reason?: string;
}

