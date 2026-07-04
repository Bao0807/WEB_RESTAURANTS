import { BadRequestException } from '@nestjs/common';
import { OrderItemStatus, OrderStatus, Prisma, TableSessionStatus } from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';
import { describe, expect, it, vi } from 'vitest';

import { OrdersService } from '../src/orders/orders.service';

function createTransactionMock(orderStatus = OrderStatus.PENDING) {
  const tx = {
    order: {
      findUnique: vi.fn().mockResolvedValue({
        id: 10,
        status: orderStatus,
        tableSession: {
          status: TableSessionStatus.OPEN
        }
      }),
      update: vi.fn().mockResolvedValue({}),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 10, items: [] })
    },
    menuItem: {
      findUnique: vi.fn().mockResolvedValue({
        id: 2,
        price: new Prisma.Decimal(65000),
        estimatedCookTime: 12,
        isActive: true,
        isAvailable: true,
        category: {
          stations: [{ stationId: 1 }]
        },
        modifiers: [{ modifierId: 7 }]
      })
    },
    modifier: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 7,
          price: new Prisma.Decimal(10000)
        }
      ])
    },
    orderItem: {
      create: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn()
    },
    orderItemModifier: {
      deleteMany: vi.fn(),
      createMany: vi.fn()
    }
  };

  return tx;
}

describe('OrdersService', () => {
  it('snapshots menu item and modifier prices when adding an item', async () => {
    const tx = createTransactionMock();
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const service = new OrdersService(prisma as any, { emitEvent: vi.fn() } as any);

    await service.addItem(10, {
      menuItemId: 2,
      quantity: 1,
      modifierIds: [7],
      note: 'Ít cay'
    });

    expect(tx.orderItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          unitPrice: new Prisma.Decimal(75000),
          modifiers: {
            create: [
              {
                modifierId: 7,
                price: new Prisma.Decimal(10000)
              }
            ]
          }
        })
      })
    );
  });

  it('rejects edits after an order is sent', async () => {
    const tx = createTransactionMock(OrderStatus.SENT);
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const service = new OrdersService(prisma as any, { emitEvent: vi.fn() } as any);

    await expect(
      service.addItem(10, {
        menuItemId: 2,
        quantity: 1
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('emits realtime events when sending an order to the kitchen', async () => {
    const sentAt = new Date('2026-07-04T10:00:00.000Z');
    const tx = createTransactionMock();
    tx.orderItem.count.mockResolvedValue(1);
    tx.order.findUniqueOrThrow.mockResolvedValue({
      id: 10,
      code: 'ORD-DEMO',
      status: OrderStatus.SENT,
      tableSessionId: 5,
      sentAt,
      tableSession: {
        tables: [
          {
            table: {
              number: '01'
            }
          }
        ]
      },
      items: [
        {
          id: 99,
          orderId: 10,
          menuItemId: 2,
          stationId: 1,
          status: OrderItemStatus.QUEUED,
          priorityScore: 0,
          updatedAt: sentAt,
          menuItem: {
            name: 'Cơm chiên'
          }
        }
      ]
    });
    const realtime = {
      emitEvent: vi.fn()
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const service = new OrdersService(prisma as any, realtime as any);

    await service.sendOrder(10, {});

    expect(realtime.emitEvent).toHaveBeenCalledWith(
      RealtimeEvent.OrderSent,
      expect.objectContaining({
        orderId: 10,
        tableDisplayName: '01'
      })
    );
    expect(realtime.emitEvent).toHaveBeenCalledWith(
      RealtimeEvent.OrderItemStatusChanged,
      expect.objectContaining({
        orderItemId: 99,
        status: OrderItemStatus.QUEUED
      })
    );
  });
});
