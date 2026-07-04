import { ApiProperty } from '@nestjs/swagger';
import { ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

import { PaymentSplitDto } from './payment-split.dto';
import { PreviewPaymentDto } from './preview-payment.dto';

export class SplitPreviewDto extends PreviewPaymentDto {
  @ApiProperty({ type: PaymentSplitDto })
  @ValidateNested()
  @Type(() => PaymentSplitDto)
  split!: PaymentSplitDto;
}
