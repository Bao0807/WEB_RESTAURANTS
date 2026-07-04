import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  AuditAction,
  OrderItemStatus,
  OrderStatus,
  Prisma,
  TableSessionStatus,
  UserRole
} from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { KitchenActorDto } from './dto/kitchen-actor.dto';
import { PriorityOverrideDto } from './dto/priority-override.dto';
import { SetMenuItemAvailabilityDto } from './dto/set-menu-item-availability.dto';
import { VoidOrderItemDto } from './dto/void-order-item.dto';

const queueStatuses: OrderItemStatus[] = [
  OrderItemStatus.HOLD,
  OrderItemStatus.QUEUED,
  OrderItemStatus.COOKING,
  OrderItemStatus.READY
];

const kitchenItemInclude = {
  order: {
    include: {
      tableSession: {
        include: {
          tables: {
            include: {
              table: true
            },
            orderBy: {
              table: {
                number: 'asc' as const
              }
            }
          }
        }
      }
    }
  },
  menuItem: true,
  station: true,
  modifiers: {
    include: {
      modifier: true
    }
  },
  voidedBy: {
    include: {
      role: true
    }
  }
} satisfies Prisma.OrderItemInclude;

type KitchenOrderItem = Prisma.OrderItemGetPayload<{ include: typeof kitchenItemInclude }>;
type KitchenActor = Prisma.EmployeeGetPayload<{ include: { role: true } }>;
type KitchenAudit = Prisma.AuditLogGetPayload<object>;

type DecoratedKitchenOrderItem = KitchenOrderItem & {
  tableDisplayName: string;
  waitMinutes: number;
  effectivePriorityScore: number;
  estimatedReadyAt: string | null;
};

@Injectable()
export class KitchenService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway
  ) {}

  async listQueue(stationId?: number) {
    const items = await this.prisma.orderItem.findMany({
      where: {
        stationId,
        status: {
          in: queueStatuses
        },
        order: {
          status: OrderStatus.SENT,
          tableSession: {
            status: TableSessionStatus.OPEN
          }
        }
      },
      include: kitchenItemInclude,
      orderBy: [{ priorityScore: 'desc' }, { queuedAt: 'asc' }, { createdAt: 'asc' }]
    });

    return this.sortQueue(items.map((item) => this.decorateItem(item)));
  }

  fireOrderItem(id: number) {
    return this.transitionOrderItem(id, [OrderItemStatus.HOLD], OrderItemStatus.QUEUED);
  }

  startOrderItem(id: number) {
    return this.transitionOrderItem(id, [OrderItemStatus.QUEUED], OrderItemStatus.COOKING);
  }

  markOrderItemReady(id: number) {
    return this.transitionOrderItem(id, [OrderItemStatus.COOKING], OrderItemStatus.READY);
  }

  serveOrderItem(id: number) {
    return this.transitionOrderItem(id, [OrderItemStatus.READY], OrderItemStatus.SERVED);
  }

  async voidOrderItem(id: number, input: VoidOrderItemDto) {
    const reason = input.reason.trim();
    const result = await this.prisma.$transaction(async (tx) => {
      const actor = await this.resolveActor(tx, input, [UserRole.ADMIN, UserRole.CASHIER]);
      const existing = await this.findKitchenItem(tx, id);
      this.assertKitchenOrder(existing);

      if (!queueStatuses.includes(existing.status)) {
        throw new BadRequestException('Only active kitchen items can be voided.');
      }

      const updated = await tx.orderItem.update({
        where: { id },
        data: {
          status: OrderItemStatus.VOID,
          voidReason: reason,
          voidedById: actor.id,
          voidedAt: new Date(),
          version: {
            increment: 1
          }
        },
        include: kitchenItemInclude
      });

      await this.createQueueLog(tx, existing, OrderItemStatus.VOID, updated.priorityScore);
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.VOID_ORDER_ITEM,
          entityType: 'OrderItem',
          entityId: String(id),
          actorId: actor.id,
          reason,
          before: this.orderItemAuditSnapshot(existing),
          after: this.orderItemAuditSnapshot(updated)
        }
      });

      return {
        audit,
        fromStatus: existing.status,
        item: updated
      };
    });

    this.emitStatusChanged(result.item, result.fromStatus);
    this.emitAudit(result.audit);

    return this.decorateItem(result.item);
  }

  async overridePriority(id: number, input: PriorityOverrideDto) {
    const reason = input.reason.trim();
    const priorityBoost = input.priorityBoost ?? 10;
    const result = await this.prisma.$transaction(async (tx) => {
      const actor = await this.resolveActor(tx, input, [UserRole.ADMIN]);
      const existing = await this.findKitchenItem(tx, id);
      this.assertKitchenOrder(existing);

      if (!queueStatuses.includes(existing.status)) {
        throw new BadRequestException('Only active kitchen items can receive a priority override.');
      }

      const updated = await tx.orderItem.update({
        where: { id },
        data: {
          priorityScore: {
            increment: priorityBoost
          },
          version: {
            increment: 1
          }
        },
        include: kitchenItemInclude
      });

      await this.createQueueLog(tx, existing, existing.status, updated.priorityScore);
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.PRIORITY_OVERRIDE,
          entityType: 'OrderItem',
          entityId: String(id),
          actorId: actor.id,
          reason,
          before: this.orderItemAuditSnapshot(existing),
          after: this.orderItemAuditSnapshot(updated)
        }
      });

      return {
        audit,
        item: updated
      };
    });

    this.realtime.emitEvent(RealtimeEvent.OrderItemStatusChanged, this.statusPayload(result.item, result.item.status));
    this.emitAudit(result.audit);

    return this.decorateItem(result.item);
  }

  async setMenuItemAvailability(id: number, input: SetMenuItemAvailabilityDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const actor = await this.resolveActor(tx, input, [UserRole.ADMIN, UserRole.KITCHEN]);
      const existing = await tx.menuItem.findUnique({
        where: { id }
      });

      if (!existing) {
        throw new NotFoundException('Menu item not found.');
      }

      const updated = await tx.menuItem.update({
        where: { id },
        data: {
          isAvailable: input.isAvailable
        }
      });
      const reason =
        input.reason?.trim() ||
        (input.isAvailable ? 'Menu item is available again.' : "Menu item was 86'd from kitchen.");
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.MENU_ITEM_AVAILABILITY_CHANGED,
          entityType: 'MenuItem',
          entityId: String(id),
          actorId: actor.id,
          reason,
          before: this.menuItemAuditSnapshot(existing),
          after: this.menuItemAuditSnapshot(updated)
        }
      });

      return {
        audit,
        item: updated
      };
    });

    this.realtime.emitEvent(RealtimeEvent.MenuItemAvailabilityChanged, {
      menuItemId: result.item.id,
      name: result.item.name,
      isAvailable: result.item.isAvailable,
      updatedAt: result.item.updatedAt
    });
    this.emitAudit(result.audit);

    return result.item;
  }

  private async transitionOrderItem(
    id: number,
    fromStatuses: OrderItemStatus[],
    toStatus: OrderItemStatus
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await this.findKitchenItem(tx, id);
      this.assertKitchenOrder(existing);

      if (!fromStatuses.includes(existing.status)) {
        throw new BadRequestException(`Item status must be ${fromStatuses.join(' or ')} before moving to ${toStatus}.`);
      }

      const updated = await tx.orderItem.update({
        where: { id },
        data: this.statusUpdateData(toStatus),
        include: kitchenItemInclude
      });

      await this.createQueueLog(tx, existing, toStatus, updated.priorityScore);

      return {
        fromStatus: existing.status,
        item: updated
      };
    });

    this.emitStatusChanged(result.item, result.fromStatus);

    return this.decorateItem(result.item);
  }

  private async findKitchenItem(tx: Prisma.TransactionClient, id: number) {
    const item = await tx.orderItem.findUnique({
      where: { id },
      include: kitchenItemInclude
    });

    if (!item) {
      throw new NotFoundException('Order item not found.');
    }

    return item;
  }

  private assertKitchenOrder(item: KitchenOrderItem) {
    if (item.order.status !== OrderStatus.SENT) {
      throw new BadRequestException('Only sent orders can enter the kitchen workflow.');
    }
    if (item.order.tableSession.status !== TableSessionStatus.OPEN) {
      throw new BadRequestException('Kitchen items require an open table session.');
    }
  }

  private async resolveActor(tx: Prisma.TransactionClient, input: KitchenActorDto, allowedRoles: UserRole[]) {
    const actor = await this.findActor(tx, input);

    if (!actor) {
      throw new BadRequestException('A valid employee actor is required for this kitchen action.');
    }
    if (!actor.isActive) {
      throw new ForbiddenException('Inactive employees cannot perform this kitchen action.');
    }
    if (!allowedRoles.includes(actor.role.code)) {
      throw new ForbiddenException('Employee role is not allowed to perform this kitchen action.');
    }

    return actor;
  }

  private findActor(tx: Prisma.TransactionClient, input: KitchenActorDto): Promise<KitchenActor | null> {
    if (input.employeeId) {
      return tx.employee.findUnique({
        where: { id: input.employeeId },
        include: { role: true }
      });
    }

    const username = input.actorUsername?.trim();
    if (!username) {
      return Promise.resolve(null);
    }

    return tx.employee.findUnique({
      where: { username },
      include: { role: true }
    });
  }

  private statusUpdateData(toStatus: OrderItemStatus): Prisma.OrderItemUpdateInput {
    const now = new Date();
    const data: Prisma.OrderItemUpdateInput = {
      status: toStatus,
      version: {
        increment: 1
      }
    };

    if (toStatus === OrderItemStatus.QUEUED) {
      data.queuedAt = now;
    }
    if (toStatus === OrderItemStatus.COOKING) {
      data.startedCookingAt = now;
    }
    if (toStatus === OrderItemStatus.READY) {
      data.readyAt = now;
    }
    if (toStatus === OrderItemStatus.SERVED) {
      data.servedAt = now;
    }

    return data;
  }

  private createQueueLog(
    tx: Prisma.TransactionClient,
    item: Pick<KitchenOrderItem, 'id' | 'stationId' | 'status' | 'priorityScore'>,
    toStatus: OrderItemStatus,
    priorityScore: number
  ) {
    if (!item.stationId) {
      return Promise.resolve(null);
    }

    return tx.kitchenQueueLog.create({
      data: {
        orderItemId: item.id,
        stationId: item.stationId,
        fromStatus: item.status,
        toStatus,
        priorityScore
      }
    });
  }

  private sortQueue(items: DecoratedKitchenOrderItem[]) {
    return items.sort((left, right) => {
      const stationDelta = (left.station?.sortOrder ?? 999) - (right.station?.sortOrder ?? 999);
      if (stationDelta) {
        return stationDelta;
      }

      const priorityDelta = right.effectivePriorityScore - left.effectivePriorityScore;
      if (priorityDelta) {
        return priorityDelta;
      }

      return this.timestamp(left.queuedAt ?? left.createdAt) - this.timestamp(right.queuedAt ?? right.createdAt);
    });
  }

  private decorateItem(item: KitchenOrderItem): DecoratedKitchenOrderItem {
    const waitStart = item.queuedAt ?? item.createdAt;
    const waitMinutes =
      item.status === OrderItemStatus.HOLD ? 0 : Math.max(0, Math.floor((Date.now() - waitStart.getTime()) / 60000));
    const estimatedReadyAt = item.startedCookingAt
      ? new Date(item.startedCookingAt.getTime() + item.estimatedCookTime * 60000).toISOString()
      : null;

    return {
      ...item,
      tableDisplayName: this.tableDisplayName(item),
      waitMinutes,
      effectivePriorityScore: item.priorityScore + waitMinutes,
      estimatedReadyAt
    };
  }

  private tableDisplayName(item: KitchenOrderItem) {
    return item.order.tableSession.tables
      .map((entry) => entry.table.number)
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      .join('+');
  }

  private timestamp(value: Date) {
    return value.getTime();
  }

  private emitStatusChanged(item: KitchenOrderItem, fromStatus: OrderItemStatus) {
    this.realtime.emitEvent(RealtimeEvent.OrderItemStatusChanged, this.statusPayload(item, fromStatus));
  }

  private statusPayload(item: KitchenOrderItem, fromStatus: OrderItemStatus) {
    return {
      orderItemId: item.id,
      orderId: item.orderId,
      tableSessionId: item.order.tableSessionId,
      tableDisplayName: this.tableDisplayName(item),
      menuItemId: item.menuItemId,
      menuItemName: item.menuItem.name,
      stationId: item.stationId,
      fromStatus,
      status: item.status,
      priorityScore: item.priorityScore,
      updatedAt: item.updatedAt
    };
  }

  private emitAudit(audit: KitchenAudit) {
    this.realtime.emitEvent(RealtimeEvent.AuditCreated, {
      id: audit.id,
      action: audit.action,
      entityType: audit.entityType,
      entityId: audit.entityId,
      actorId: audit.actorId,
      reason: audit.reason,
      createdAt: audit.createdAt
    });
  }

  private orderItemAuditSnapshot(item: KitchenOrderItem): Prisma.InputJsonValue {
    return {
      id: item.id,
      orderId: item.orderId,
      status: item.status,
      priorityScore: item.priorityScore,
      voidReason: item.voidReason,
      voidedById: item.voidedById,
      voidedAt: item.voidedAt?.toISOString() ?? null
    };
  }

  private menuItemAuditSnapshot(item: { id: number; isAvailable: boolean; isActive: boolean; updatedAt: Date }) {
    return {
      id: item.id,
      isAvailable: item.isAvailable,
      isActive: item.isActive,
      updatedAt: item.updatedAt.toISOString()
    };
  }
}
