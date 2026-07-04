import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, Min } from 'class-validator';

export class UpsertMenuItemIngredientDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  ingredientId!: number;

  @ApiProperty({ example: 0.25 })
  @IsNumber()
  @Min(0.001)
  quantity!: number;
}

