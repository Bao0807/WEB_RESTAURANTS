import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsString, Min } from 'class-validator';

export class CreateModifierDto {
  @ApiProperty({ example: 'ADD_EGG' })
  @IsString()
  code!: string;

  @ApiProperty({ example: 'Thêm trứng' })
  @IsString()
  name!: string;

  @ApiProperty({ example: 10000 })
  @IsNumber()
  @Min(0)
  price!: number;
}

