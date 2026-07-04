import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentSplitStrategy } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator';
import { Type } from 'class-transformer';

export class PaymentSplitGroupDto {
  @ApiPropertyOptional({ example: 'Khach 1' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  paymentMethodId?: number;

  @ApiPropertyOptional({ example: [11, 12] })
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  orderItemIds!: number[];
}

export class PaymentSplitDto {
  @ApiPropertyOptional({ enum: PaymentSplitStrategy })
  @IsOptional()
  @IsEnum(PaymentSplitStrategy)
  strategy?: PaymentSplitStrategy;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(12)
  parts?: number;

  @ApiPropertyOptional({ example: [1, 2] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsInt({ each: true })
  paymentMethodIds?: number[];

  @ApiPropertyOptional({ type: [PaymentSplitGroupDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentSplitGroupDto)
  groups?: PaymentSplitGroupDto[];
}
