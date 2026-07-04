import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PaymentRatingDto {
  @ApiProperty({ example: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  foodScore!: number;

  @ApiProperty({ example: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  serviceScore!: number;

  @ApiPropertyOptional({ example: 'Phuc vu tot.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}
