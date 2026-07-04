import { ForbiddenException } from '@nestjs/common';
import {
  AuditAction,
  OrderItemStatus,
  OrderStatus,
  TableSessionStatus,
  UserRole
} from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';
import { describe, expect, it, vi } from 'vitest';

import { KitchenService } from '../src/kitchen/kitchen.service';

const now = new Date('2026-07-04T10:00:00.000Z');

function createKitchenItem(status = OrderItemStatus.HOLD) {
  return {
    id: 42,
    orderId: 10,
    menuItemId: 7,
    stationId: 3,
    status,
    quantity: 2,
    unitPrice: '65000',
    note: null,
    priorityScore: 0,
    estimatedCookTime: 12,
    queuedAt: status === OrderItemStatus.HOLD ? null : now,
    startedCookingAt: null,
    readyAt: null,
    servedAt: null,
    voidReason: null,
    voidedById: null,
    voidedAt: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
    order: {
      id: 10,
      code: 'ORD-DEMO',
      status: OrderStatus.SENT,
      tableSessionId: 5,
      tableSession: {
        id: 5,
        status: TableSessionStatus.OPEN,
        tables: [
          {
            table: {
              number: '01'
            }
          }
        ]
      }
    },
    menuItem: {
      id: 7,
      name: 'Cơm chiên'
    },
    station: {
      id: 3,
      name: 'Món chính',
      sortOrder: 20
    },
    modifiers: [],
    voidedBy: null
  };
}

describe('KitchenService', () => {
  it('fires a held item into the queued kitchen flow and emits realtime', async () => {
    const existing = createKitchenItem(OrderItemStatus.HOLD);
    const updated = {
      ...existing,
      status: OrderItemStatus.QUEUED,
      queuedAt: now,
      updatedAt: now
    };
    const tx = {
      orderItem: {
        findUnique: vi.fn().mockResolvedValue(existing),
        update: vi.fn().mockResolvedValue(updated)
      },
      kitchenQueueLog: {
        create: vi.fn().mockResolvedValue({})
      }
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const realtime = {
      emitEvent: vi.fn()
    };
    const service = new KitchenService(prisma as any, realtime as any);

    const result = await service.fireOrderItem(42);

    expect(result.status).toBe(OrderItemStatus.QUEUED);
    expect(tx.orderItem.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 42 },
        data: expect.objectContaining({
          status: OrderItemStatus.QUEUED,
          queuedAt: expect.any(Date)
        })
      })
    );
    expect(tx.kitchenQueueLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fromStatus: OrderItemStatus.HOLD,
          toStatus: OrderItemStatus.QUEUED
        })
      })
    );
    expect(realtime.emitEvent).toHaveBeenCalledWith(
      RealtimeEvent.OrderItemStatusChanged,
      expect.objectContaining({
        orderItemId: 42,
        fromStatus: OrderItemStatus.HOLD,
        status: OrderItemStatus.QUEUED
      })
    );
  });

  it('blocks void when the actor role is not cashier or admin', async () => {
    const tx = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 3,
          username: 'waiter',
          isActive: true,
          role: {
            code: UserRole.WAITER
          }
        })
      },
      orderItem: {
        findUnique: vi.fn().mockResolvedValue(createKitchenItem(OrderItemStatus.QUEUED)),
        update: vi.fn()
      }
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const service = new KitchenService(prisma as any, { emitEvent: vi.fn() } as any);

    await expect(
      service.voidOrderItem(42, {
        actorUsername: 'waiter',
        reason: 'Khach huy mon'
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.orderItem.update).not.toHaveBeenCalled();
  });

  it('audits and broadcasts menu item availability changes', async () => {
    const menuItem = {
      id: 7,
      name: 'Cơm chiên',
      isAvailable: true,
      isActive: true,
      updatedAt: now
    };
    const updatedMenuItem = {
      ...menuItem,
      isAvailable: false
    };
    const audit = {
      id: 99,
      action: AuditAction.MENU_ITEM_AVAILABILITY_CHANGED,
      entityType: 'MenuItem',
      entityId: '7',
      actorId: 4,
      reason: "86'd from test",
      before: null,
      after: null,
      createdAt: now
    };
    const tx = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 4,
          username: 'kitchen',
          isActive: true,
          role: {
            code: UserRole.KITCHEN
          }
        })
      },
      menuItem: {
        findUnique: vi.fn().mockResolvedValue(menuItem),
        update: vi.fn().mockResolvedValue(updatedMenuItem)
      },
      auditLog: {
        create: vi.fn().mockResolvedValue(audit)
      }
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx))
    };
    const realtime = {
      emitEvent: vi.fn()
    };
    const service = new KitchenService(prisma as any, realtime as any);

    const result = await service.setMenuItemAvailability(7, {
      actorUsername: 'kitchen',
      isAvailable: false,
      reason: "86'd from test"
    });

    expect(result.isAvailable).toBe(false);
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: AuditAction.MENU_ITEM_AVAILABILITY_CHANGED,
          actorId: 4
        })
      })
    );
    expect(realtime.emitEvent).toHaveBeenCalledWith(
      RealtimeEvent.MenuItemAvailabilityChanged,
      expect.objectContaining({
        menuItemId: 7,
        isAvailable: false
      })
    );
    expect(realtime.emitEvent).toHaveBeenCalledWith(
      RealtimeEvent.AuditCreated,
      expect.objectContaining({
        action: AuditAction.MENU_ITEM_AVAILABILITY_CHANGED
      })
    );
  });
});
