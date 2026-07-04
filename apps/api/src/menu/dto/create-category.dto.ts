import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'MAINS' })
  @IsString()
  code!: string;

  @ApiProperty({ example: 'Món chính' })
  @IsString()
  name!: string;

  @ApiPropertyOptional({ example: 'Các món chính phục vụ theo bàn' })
  @IsOptional()
  @IsString()
  description?: string;
}

