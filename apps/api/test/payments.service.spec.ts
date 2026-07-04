import { BadRequestException } from '@nestjs/common';
import {
  OrderItemStatus,
  OrderStatus,
  PaymentStatus,
  PaymentSplitStrategy,
  Prisma,
  TableSessionStatus,
  TableStatus,
  UserRole,
  VoucherType
} from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';
import { describe, expect, it, vi } from 'vitest';

import { PaymentsService } from '../src/payments/payments.service';

const now = new Date('2026-07-04T10:00:00.000Z');

function createSession() {
  return {
    id: 5,
    status: TableSessionStatus.OPEN,
    customer: null,
    tables: [
      {
        tableId: 1,
        table: {
          number: '01'
        }
      }
    ],
    orders: [
      {
        id: 10,
        status: OrderStatus.SENT,
        items: [
          {
            id: 101,
            orderId: 10,
            menuItemId: 7,
            status: OrderItemStatus.SERVED,
            quantity: 2,
            unitPrice: new Prisma.Decimal(65000),
            createdAt: now,
            menuItem: {
              name: 'Cơm chiên'
            },
            modifiers: []
          },
          {
            id: 102,
            orderId: 10,
            menuItemId: 8,
            status: OrderItemStatus.VOID,
            quantity: 1,
            unitPrice: new Prisma.Decimal(10000),
            createdAt: now,
            menuItem: {
              name: 'Trà đá'
            },
            modifiers: []
          }
        ]
      }
    ]
  };
}

function createPreviewTx() {
  return {
    tableSession: {
      findUnique: vi.fn().mockResolvedValue(createSession())
    },
    restaurantSetting: {
      findMany: vi.fn().mockResolvedValue([
        { key: 'vat_percent', value: '10' },
        { key: 'service_charge_percent', value: '5' }
      ])
    },
    voucher: {
      findUnique: vi.fn().mockResolvedValue({
        id: 3,
        code: 'WELCOME10',
        name: 'Giảm 10%',
        type: VoucherType.PERCENT,
        value: new Prisma.Decimal(10),
        minOrderAmount: new Prisma.Decimal(0),
        usageLimit: 100,
        usedCount: 0,
        startsAt: null,
        endsAt: null,
        isActive: true
      })
    }
  };
}

describe('PaymentsService', () => {
  it('previews checkout totals while excluding VOID items', async () => {
    const tx = createPreviewTx();
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const service = new PaymentsService(prisma as any, { emitEvent: vi.fn() } as any);

    const preview = await service.previewSessionPayment(5, {
      voucherCode: 'WELCOME10'
    });

    expect(preview.items).toHaveLength(1);
    expect(preview.subtotalAmount.toString()).toBe('130000');
    expect(preview.voucherDiscountAmount.toString()).toBe('13000');
    expect(preview.serviceChargeAmount.toString()).toBe('5850');
    expect(preview.vatAmount.toString()).toBe('11700');
    expect(preview.totalAmount.toString()).toBe('134550');
  });

  it('requires every bill item to be assigned for BY_ITEM split preview', async () => {
    const tx = createPreviewTx();
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const service = new PaymentsService(prisma as any, { emitEvent: vi.fn() } as any);

    await expect(
      service.previewSessionSplit(5, {
        split: {
          strategy: PaymentSplitStrategy.BY_ITEM,
          groups: [
            {
              label: 'Khách 1',
              orderItemIds: []
            }
          ]
        }
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('pays a table session, closes it, releases tables, and emits realtime', async () => {
    const paidAt = new Date('2026-07-04T11:00:00.000Z');
    const payment = {
      id: 88,
      code: 'PAY-DEMO',
      tableSessionId: 5,
      status: PaymentStatus.PAID,
      subtotalAmount: new Prisma.Decimal(130000),
      discountAmount: new Prisma.Decimal(0),
      manualDiscountReason: null,
      vatPercent: new Prisma.Decimal(10),
      vatAmount: new Prisma.Decimal(13000),
      serviceChargePercent: new Prisma.Decimal(5),
      serviceChargeAmount: new Prisma.Decimal(6500),
      totalAmount: new Prisma.Decimal(149500),
      paymentMethodId: 1,
      paidAt,
      closedById: 2
    };
    const tx = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          username: 'cashier',
          isActive: true,
          role: {
            code: UserRole.CASHIER
          }
        })
      },
      paymentMethod: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          isActive: true
        })
      },
      tableSession: {
        findUnique: vi.fn().mockResolvedValueOnce({
          id: 5,
          status: TableSessionStatus.OPEN
        }).mockResolvedValueOnce(createSession()),
        update: vi.fn().mockResolvedValue({})
      },
      restaurantSetting: {
        findMany: vi.fn().mockResolvedValue([
          { key: 'vat_percent', value: '10' },
          { key: 'service_charge_percent', value: '5' }
        ])
      },
      payment: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(payment),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          ...payment,
          tableSession: {
            id: 5
          },
          paymentMethod: null,
          vouchers: [],
          splits: [],
          rating: null,
          invoices: []
        })
      },
      paymentVoucher: {
        deleteMany: vi.fn()
      },
      paymentSplitItem: {
        deleteMany: vi.fn()
      },
      invoice: {
        deleteMany: vi.fn(),
        create: vi.fn().mockResolvedValue({})
      },
      paymentSplit: {
        deleteMany: vi.fn()
      },
      diningTable: {
        updateMany: vi.fn().mockResolvedValue({})
      }
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const realtime = {
      emitEvent: vi.fn()
    };
    const service = new PaymentsService(prisma as any, realtime as any);

    await service.paySession(5, {
      paymentMethodId: 1,
      actorUsername: 'cashier'
    });

    expect(tx.tableSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5 },
        data: expect.objectContaining({
          status: TableSessionStatus.CLOSED
        })
      })
    );
    expect(tx.diningTable.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: {
            in: [1]
          }
        },
        data: {
          status: TableStatus.AVAILABLE
        }
      })
    );
    expect(realtime.emitEvent).toHaveBeenCalledWith(
      RealtimeEvent.PaymentPaid,
      expect.objectContaining({
        paymentId: 88,
        tableSessionId: 5
      })
    );
  });
});
