import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class CreateTableDto {
  @ApiProperty({ example: '09' })
  @IsString()
  number!: string;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  capacity!: number;

  @ApiPropertyOptional({ example: 'Tầng trệt' })
  @IsOptional()
  @IsString()
  area?: string;
}

