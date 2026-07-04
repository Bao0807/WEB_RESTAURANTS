import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class PreviewPaymentDto {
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
}
