import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import { CreateVoucherDto } from './dto/create-voucher.dto';
import { PaySessionDto } from './dto/pay-session.dto';
import { PaymentActorDto } from './dto/payment-actor.dto';
import { PreviewPaymentDto } from './dto/preview-payment.dto';
import { SplitPreviewDto } from './dto/split-preview.dto';
import { UpdateVoucherDto } from './dto/update-voucher.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(@Inject(PaymentsService) private readonly paymentsService: PaymentsService) {}

  @Get('methods')
  listPaymentMethods() {
    return this.paymentsService.listPaymentMethods();
  }

  @Get('vouchers')
  listVouchers() {
    return this.paymentsService.listVouchers();
  }

  @Get('vouchers/manage')
  listManagedVouchers(@Query() query: PaymentActorDto) {
    return this.paymentsService.listManagedVouchers(query);
  }

  @Post('vouchers')
  createVoucher(@Body() body: CreateVoucherDto) {
    return this.paymentsService.createVoucher(body);
  }

  @Patch('vouchers/:id')
  updateVoucher(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateVoucherDto) {
    return this.paymentsService.updateVoucher(id, body);
  }

  @Get('table-sessions/:sessionId')
  getSessionPayment(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.paymentsService.getSessionPayment(sessionId);
  }

  @Post('table-sessions/:sessionId/preview')
  previewSessionPayment(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() body: PreviewPaymentDto,
  ) {
    return this.paymentsService.previewSessionPayment(sessionId, body);
  }

  @Post('table-sessions/:sessionId/split-preview')
  previewSessionSplit(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() body: SplitPreviewDto,
  ) {
    return this.paymentsService.previewSessionSplit(sessionId, body);
  }

  @Post('table-sessions/:sessionId/pay')
  paySession(@Param('sessionId', ParseIntPipe) sessionId: number, @Body() body: PaySessionDto) {
    return this.paymentsService.paySession(sessionId, body);
  }
}
