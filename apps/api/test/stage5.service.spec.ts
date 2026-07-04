import { BadRequestException } from '@nestjs/common';
import {
  InventoryMovementType,
  MembershipTier,
  Prisma,
  PrintJobStatus,
  ReservationStatus,
  UserRole,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { InventoryService } from '../src/inventory/inventory.service';
import { MembershipService } from '../src/membership/membership.service';
import { MenuService } from '../src/menu/menu.service';
import { PrintJobsService } from '../src/print-jobs/print-jobs.service';
import { ReservationsService } from '../src/reservations/reservations.service';

const audit = {
  id: 1,
  action: 'RESERVATION_STATUS_CHANGED',
  entityType: 'Reservation',
  entityId: '1',
  actorId: 1,
  reason: 'test',
  createdAt: new Date('2026-07-04T10:00:00.000Z'),
};

describe('Stage 5 services', () => {
  it('filters available menu items by Asia/Saigon menu time', async () => {
    const prisma = {
      menuItem: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const service = new MenuService(prisma as any, {} as any, {} as any);

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-04T18:30:00.000Z'));
    try {
      await service.listAvailableNow();
    } finally {
      vi.useRealTimers();
    }

    const query = prisma.menuItem.findMany.mock.calls[0][0] as any;
    const windowFilter = query.where.OR[1].availabilityWindows.some;

    expect(windowFilter.startTime).toEqual({ lte: '01:30' });
    expect(windowFilter.endTime).toEqual({ gte: '01:30' });
    expect(windowFilter.OR).toEqual([{ dayOfWeek: null }, { dayOfWeek: 0 }]);
  });

  it('marks overdue reservations as no-show and emits audit events', async () => {
    const reservation = reservationRecord(ReservationStatus.CONFIRMED);
    const tx = {
      reservation: {
        findMany: vi.fn().mockResolvedValue([reservation]),
        update: vi.fn().mockResolvedValue({
          ...reservation,
          status: ReservationStatus.NO_SHOW,
          noShowAt: new Date('2026-07-04T10:30:00.000Z'),
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue(audit),
      },
    };
    const prisma = {
      $transaction: vi.fn((callback) => callback(tx)),
    };
    const realtime = {
      emitEvent: vi.fn(),
    };
    const service = new ReservationsService(
      prisma as any,
      {
        requireRoles: vi.fn().mockResolvedValue({ id: 1, role: { code: UserRole.ADMIN } }),
      } as any,
      realtime as any,
    );

    const result = await service.markNoShows({ actorUsername: 'admin', graceMinutes: 20 });

    expect(result.count).toBe(1);
    expect(tx.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ReservationStatus.NO_SHOW }),
      }),
    );
    expect(realtime.emitEvent).toHaveBeenCalledWith(
      'audit.created',
      expect.objectContaining({ entityType: 'Reservation' }),
    );
  });

  it('updates membership tier and member flag together', async () => {
    const existing = customerRecord(MembershipTier.STANDARD, false, 0);
    const updated = customerRecord(MembershipTier.GOLD, true, 200);
    const tx = {
      customer: {
        update: vi.fn().mockResolvedValue(updated),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({
          ...audit,
          action: 'MEMBERSHIP_TIER_CHANGED',
          entityType: 'Customer',
        }),
      },
    };
    const prisma = {
      customer: {
        findUnique: vi.fn().mockResolvedValue(existing),
      },
      $transaction: vi.fn((callback) => callback(tx)),
    };
    const service = new MembershipService(
      prisma as any,
      {
        requireRoles: vi.fn().mockResolvedValue({ id: 1, role: { code: UserRole.ADMIN } }),
      } as any,
      { emitEvent: vi.fn() } as any,
    );

    await service.updateTier(1, {
      actorUsername: 'admin',
      tier: MembershipTier.GOLD,
      loyaltyPoints: 200,
    });

    expect(tx.customer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          membershipTier: MembershipTier.GOLD,
          isMember: true,
          loyaltyPoints: 200,
        }),
      }),
    );
  });

  it('does not allow inventory movements to make stock negative', async () => {
    const tx = {
      ingredient: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          code: 'BEEF',
          name: 'Beef',
          currentStock: new Prisma.Decimal(1),
          lowStockThreshold: new Prisma.Decimal(1),
        }),
        update: vi.fn(),
      },
      inventoryMovement: {
        create: vi.fn(),
      },
      auditLog: {
        create: vi.fn(),
      },
    };
    const service = new InventoryService(
      {
        $transaction: vi.fn((callback) => callback(tx)),
      } as any,
      {
        requireRoles: vi.fn().mockResolvedValue({ id: 1, role: { code: UserRole.KITCHEN } }),
      } as any,
      { emitEvent: vi.fn() } as any,
    );

    await expect(
      service.createMovement({
        actorUsername: 'kitchen',
        ingredientId: 1,
        type: InventoryMovementType.EXPORT,
        quantity: 2,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.ingredient.update).not.toHaveBeenCalled();
  });

  it('marks queued print jobs as printed', async () => {
    const prisma = {
      printJob: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          status: PrintJobStatus.QUEUED,
        }),
        update: vi.fn().mockResolvedValue({
          id: 1,
          status: PrintJobStatus.PRINTED,
          printedAt: new Date('2026-07-04T10:00:00.000Z'),
        }),
      },
    };
    const service = new PrintJobsService(
      prisma as any,
      {
        requireRoles: vi.fn().mockResolvedValue({ id: 1, role: { code: UserRole.ADMIN } }),
      } as any,
      { emitEvent: vi.fn() } as any,
    );

    await service.markPrinted(1, { actorUsername: 'admin' });

    expect(prisma.printJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: PrintJobStatus.PRINTED }),
      }),
    );
  });
});

function reservationRecord(status: ReservationStatus) {
  return {
    id: 1,
    code: 'RSV-TEST',
    status,
    customerId: 1,
    tableId: null,
    tableSessionId: null,
    partySize: 2,
    requestedAt: new Date('2026-07-04T09:00:00.000Z'),
    seatedAt: null,
    cancelledAt: null,
    noShowAt: null,
    depositAmount: new Prisma.Decimal(0),
    depositPaid: false,
    notes: null,
    customer: customerRecord(MembershipTier.STANDARD, false, 0),
    table: null,
    tableSession: null,
    createdAt: new Date('2026-07-04T08:00:00.000Z'),
    updatedAt: new Date('2026-07-04T08:00:00.000Z'),
  };
}

function customerRecord(tier: MembershipTier, isMember: boolean, loyaltyPoints: number) {
  return {
    id: 1,
    displayName: 'Demo customer',
    phone: '0909123456',
    email: null,
    isMember,
    membershipTier: tier,
    loyaltyPoints,
    createdAt: new Date('2026-07-04T08:00:00.000Z'),
    updatedAt: new Date('2026-07-04T08:00:00.000Z'),
  };
}
