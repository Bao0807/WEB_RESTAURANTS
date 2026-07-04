import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsString, Min } from 'class-validator';

export class CreateIngredientDto {
  @ApiProperty({ example: 'CHICKEN' })
  @IsString()
  code!: string;

  @ApiProperty({ example: 'Thịt gà' })
  @IsString()
  name!: string;

  @ApiProperty({ example: 'kg' })
  @IsString()
  unit!: string;

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0)
  currentStock!: number;

  @ApiProperty({ example: 2 })
  @IsNumber()
  @Min(0)
  lowStockThreshold!: number;
}

