import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateMenuItemDto {
  @ApiProperty({ example: 'FRIED_RICE_SPECIAL' })
  @IsString()
  sku!: string;

  @ApiProperty({ example: 'Cơm chiên đặc biệt' })
  @IsString()
  name!: string;

  @ApiProperty({ example: 75000 })
  @IsNumber()
  @Min(0)
  price!: number;

  @ApiProperty({ example: 2 })
  @IsInt()
  categoryId!: number;

  @ApiPropertyOptional({ example: 'Món cơm chiên phục vụ nhanh' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  estimatedCookTime?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ example: [1, 2] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  modifierIds?: number[];
}

