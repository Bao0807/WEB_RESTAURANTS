import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UpsertOrderItemDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  menuItemId!: number;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional({ example: [1, 2] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  modifierIds?: number[];

  @ApiPropertyOptional({ example: 'Ít cay, không hành' })
  @IsOptional()
  @IsString()
  note?: string;
}

