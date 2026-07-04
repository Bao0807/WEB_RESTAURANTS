import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

import { PaymentActorDto } from './payment-actor.dto';
import { PaymentCustomerDto } from './payment-customer.dto';
import { PaymentRatingDto } from './payment-rating.dto';
import { PaymentSplitDto } from './payment-split.dto';

export class PaySessionDto extends PaymentActorDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  paymentMethodId!: number;

  @ApiPropertyOptional({ example: 'WELCOME10' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  voucherCode?: string;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  manualDiscountAmount?: number;

  @ApiPropertyOptional({ example: 'Khach VIP than quen.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  manualDiscountReason?: string;

  @ApiPropertyOptional({ type: PaymentCustomerDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentCustomerDto)
  customer?: PaymentCustomerDto;

  @ApiPropertyOptional({ type: PaymentRatingDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentRatingDto)
  rating?: PaymentRatingDto;

  @ApiPropertyOptional({ type: PaymentSplitDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentSplitDto)
  split?: PaymentSplitDto;
}
