import {
  OrderItemStatus,
  OrderStatus,
  PaymentStatus,
  Prisma,
  TableSessionStatus,
  UserRole,
  VoucherType,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { ReportsService } from '../src/reports/reports.service';

const paidAt = new Date('2026-07-04T10:00:00.000Z');
const range = {
  from: '2026-07-01T00:00:00.000Z',
  to: '2026-07-31T23:59:59.999Z',
};

describe('ReportsService', () => {
  it('builds a management dashboard from paid, voucher, menu, and void data', async () => {
    const payment = {
      id: 1,
      status: PaymentStatus.PAID,
      paidAt,
      createdAt: paidAt,
      totalAmount: new Prisma.Decimal(149500),
      subtotalAmount: new Prisma.Decimal(130000),
      discountAmount: new Prisma.Decimal(13000),
      vatAmount: new Prisma.Decimal(11700),
      serviceChargeAmount: new Prisma.Decimal(5850),
      paymentMethod: {
        name: 'Tiền mặt',
      },
      vouchers: [
        {
          discountAmount: new Prisma.Decimal(13000),
        },
      ],
      rating: {
        foodScore: 5,
        serviceScore: 4,
      },
    };
    const soldItem = {
      id: 101,
      menuItemId: 7,
      quantity: 2,
      status: OrderItemStatus.SERVED,
      unitPrice: new Prisma.Decimal(65000),
      menuItem: {
        id: 7,
        sku: 'FRIED_RICE',
        name: 'Cơm chiên',
        category: {
          name: 'Món chính',
        },
      },
    };
    const voidItem = {
      id: 102,
      menuItemId: 8,
      quantity: 1,
      status: OrderItemStatus.VOID,
      unitPrice: new Prisma.Decimal(85000),
      voidReason: 'Khách hủy',
      voidedAt: paidAt,
      menuItem: {
        id: 8,
        name: 'Gỏi bò',
      },
      voidedBy: {
        id: 2,
        username: 'cashier',
        displayName: 'Thu ngân',
        role: {
          code: UserRole.CASHIER,
        },
      },
      order: {
        status: OrderStatus.SENT,
        tableSession: {
          status: TableSessionStatus.OPEN,
          tables: [
            {
              table: {
                number: '01',
              },
            },
          ],
        },
      },
    };
    const prisma = {
      payment: {
        findMany: vi.fn().mockResolvedValue([payment]),
      },
      menuItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 7,
            sku: 'FRIED_RICE',
            name: 'Cơm chiên',
            category: {
              name: 'Món chính',
            },
          },
          {
            id: 8,
            sku: 'BEEF_SALAD',
            name: 'Gỏi bò',
            category: {
              name: 'Khai vị',
            },
          },
        ]),
      },
      orderItem: {
        findMany: vi.fn().mockResolvedValueOnce([soldItem]).mockResolvedValueOnce([voidItem]),
      },
      voucher: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 3,
            code: 'WELCOME10',
            name: 'Giảm 10%',
            type: VoucherType.PERCENT,
            value: new Prisma.Decimal(10),
            usageLimit: 100,
            usedCount: 1,
            isActive: true,
            paymentVouchers: [
              {
                discountAmount: new Prisma.Decimal(13000),
                payment,
              },
            ],
          },
        ]),
      },
      tableSession: {
        count: vi.fn().mockResolvedValue(1),
      },
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            isActive: true,
            role: {
              code: UserRole.ADMIN,
            },
          },
          {
            isActive: false,
            role: {
              code: UserRole.WAITER,
            },
          },
        ]),
      },
      auditLog: {
        count: vi.fn().mockResolvedValue(2),
      },
      ingredient: {
        findMany: vi.fn().mockResolvedValue([
          {
            currentStock: new Prisma.Decimal(2),
            lowStockThreshold: new Prisma.Decimal(5),
          },
          {
            currentStock: new Prisma.Decimal(8),
            lowStockThreshold: new Prisma.Decimal(5),
          },
        ]),
      },
    };
    const access = {
      requireRoles: vi.fn().mockResolvedValue({ id: 1 }),
    };
    const service = new ReportsService(prisma as any, access as any);

    const dashboard = await service.getDashboard({
      actorUsername: 'admin',
      ...range,
    });

    expect(dashboard.metrics.revenueAmount).toBe('149500');
    expect(dashboard.metrics.voucherDiscountAmount).toBe('13000');
    expect(dashboard.metrics.estimatedVoidLossAmount).toBe('85000');
    expect(dashboard.menuItems.topSelling[0]).toEqual(
      expect.objectContaining({
        name: 'Cơm chiên',
        quantitySold: 2,
        revenueAmount: '130000',
      }),
    );
    expect(dashboard.employees.activeCount).toBe(1);
    expect(access.requireRoles).toHaveBeenCalledWith(
      expect.objectContaining({ actorUsername: 'admin' }),
      [UserRole.ADMIN, UserRole.CASHIER],
    );
  });
});
