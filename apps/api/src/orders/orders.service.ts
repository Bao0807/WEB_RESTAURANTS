import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { OrderItemStatus, OrderStatus, Prisma, TableSessionStatus } from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateOrderDto } from './dto/create-order.dto';
import { SendOrderDto } from './dto/send-order.dto';
import { UpsertOrderItemDto } from './dto/upsert-order-item.dto';

const orderInclude = {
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
  },
  createdBy: {
    include: {
      role: true
    }
  },
  items: {
    include: {
      menuItem: true,
      station: true,
      modifiers: {
        include: {
          modifier: true
        }
      }
    },
    orderBy: {
      createdAt: 'asc' as const
    }
  }
};

@Injectable()
export class OrdersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway
  ) {}

  listSessionOrders(sessionId: number) {
    return this.prisma.order.findMany({
      where: {
        tableSessionId: sessionId
      },
      include: orderInclude,
      orderBy: {
        createdAt: 'desc'
      }
    });
  }

  async getOrder(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: orderInclude
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    return order;
  }

  async createOrder(input: CreateOrderDto) {
    const session = await this.prisma.tableSession.findUnique({
      where: { id: input.tableSessionId }
    });

    if (!session || session.status !== TableSessionStatus.OPEN) {
      throw new BadRequestException('Orders can only be created in an open table session.');
    }

    return this.prisma.order.create({
      data: {
        code: this.createOrderCode(),
        tableSessionId: input.tableSessionId,
        createdById: input.createdById
      },
      include: orderInclude
    });
  }

  async deleteOrder(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: orderInclude
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException('Only pending orders can be deleted. Sent orders are locked by kitchen flow.');
    }
    if (order.tableSession.status !== TableSessionStatus.OPEN) {
      throw new BadRequestException('Cannot delete orders in a closed table session.');
    }

    await this.prisma.order.delete({
      where: { id }
    });

    this.realtime.emitEvent(RealtimeEvent.TableUpdated, {
      tableSessionId: order.tableSessionId,
      tableDisplayName: this.tableDisplayName(order),
      deletedOrderId: order.id,
      updatedAt: new Date()
    });

    return {
      id: order.id,
      code: order.code,
      tableSessionId: order.tableSessionId,
      deleted: true
    };
  }

  async addItem(orderId: number, input: UpsertOrderItemDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.getPendingOrder(tx, orderId);
      const snapshot = await this.buildItemSnapshot(tx, input);

      await tx.orderItem.create({
        data: {
          orderId: order.id,
          menuItemId: snapshot.menuItem.id,
          stationId: snapshot.stationId,
          quantity: input.quantity,
          unitPrice: snapshot.unitPrice,
          note: input.note?.trim() || null,
          estimatedCookTime: snapshot.menuItem.estimatedCookTime,
          modifiers: snapshot.modifiers.length
            ? {
                create: snapshot.modifiers.map((modifier) => ({
                  modifierId: modifier.id,
                  price: modifier.price
                }))
              }
            : undefined
        }
      });

      await tx.order.update({
        where: { id: orderId },
        data: {
          version: {
            increment: 1
          }
        }
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude
      });
    });
  }

  async updateItem(orderId: number, itemId: number, input: UpsertOrderItemDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.getPendingOrder(tx, orderId);
      const existing = await tx.orderItem.findUnique({
        where: { id: itemId }
      });

      if (!existing || existing.orderId !== orderId) {
        throw new NotFoundException('Order item not found.');
      }

      const snapshot = await this.buildItemSnapshot(tx, input);

      await tx.orderItemModifier.deleteMany({
        where: {
          orderItemId: itemId
        }
      });
      if (snapshot.modifiers.length) {
        await tx.orderItemModifier.createMany({
          data: snapshot.modifiers.map((modifier) => ({
            orderItemId: itemId,
            modifierId: modifier.id,
            price: modifier.price
          }))
        });
      }

      await tx.orderItem.update({
        where: { id: itemId },
        data: {
          menuItemId: snapshot.menuItem.id,
          stationId: snapshot.stationId,
          quantity: input.quantity,
          unitPrice: snapshot.unitPrice,
          note: input.note?.trim() || null,
          estimatedCookTime: snapshot.menuItem.estimatedCookTime,
          version: {
            increment: 1
          }
        }
      });

      await tx.order.update({
        where: { id: orderId },
        data: {
          version: {
            increment: 1
          }
        }
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude
      });
    });
  }

  async deleteItem(orderId: number, itemId: number) {
    return this.prisma.$transaction(async (tx) => {
      await this.getPendingOrder(tx, orderId);
      const existing = await tx.orderItem.findUnique({
        where: { id: itemId }
      });

      if (!existing || existing.orderId !== orderId) {
        throw new NotFoundException('Order item not found.');
      }

      await tx.orderItem.delete({
        where: { id: itemId }
      });
      await tx.order.update({
        where: { id: orderId },
        data: {
          version: {
            increment: 1
          }
        }
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude
      });
    });
  }

  async sendOrder(orderId: number, input: SendOrderDto) {
    const order = await this.prisma.$transaction(async (tx) => {
      const order = await this.getPendingOrder(tx, orderId);
      const itemCount = await tx.orderItem.count({
        where: {
          orderId
        }
      });

      if (!itemCount) {
        throw new BadRequestException('Cannot send an empty order to the kitchen.');
      }

      const nextStatus = input.holdItems ? OrderItemStatus.HOLD : OrderItemStatus.QUEUED;
      await tx.order.update({
        where: {
          id: order.id
        },
        data: {
          status: OrderStatus.SENT,
          sentAt: new Date(),
          version: {
            increment: 1
          }
        }
      });
      await tx.orderItem.updateMany({
        where: {
          orderId,
          status: OrderItemStatus.DRAFT
        },
        data: {
          status: nextStatus,
          queuedAt: nextStatus === OrderItemStatus.QUEUED ? new Date() : null
        }
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude
      });
    });

    this.emitOrderSent(order);

    return order;
  }

  private async getPendingOrder(tx: Prisma.TransactionClient, orderId: number) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        tableSession: true
      }
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException('Sent orders are locked. Create a new order for additional items.');
    }
    if (order.tableSession.status !== TableSessionStatus.OPEN) {
      throw new BadRequestException('Cannot modify orders in a closed table session.');
    }

    return order;
  }

  private async buildItemSnapshot(tx: Prisma.TransactionClient, input: UpsertOrderItemDto) {
    const menuItem = await tx.menuItem.findUnique({
      where: {
        id: input.menuItemId
      },
      include: {
        category: {
          include: {
            stations: {
              include: {
                station: true
              },
              orderBy: {
                station: {
                  sortOrder: 'asc'
                }
              }
            }
          }
        },
        modifiers: true
      }
    });

    if (!menuItem || !menuItem.isActive || !menuItem.isAvailable) {
      throw new BadRequestException('Menu item is not available for ordering.');
    }

    const modifierIds = [...new Set(input.modifierIds ?? [])];
    const allowedModifierIds = new Set(menuItem.modifiers.map((modifier) => modifier.modifierId));
    const invalidModifierIds = modifierIds.filter((modifierId) => !allowedModifierIds.has(modifierId));

    if (invalidModifierIds.length) {
      throw new BadRequestException('One or more modifiers are not available for this menu item.');
    }

    const modifiers = modifierIds.length
      ? await tx.modifier.findMany({
          where: {
            id: {
              in: modifierIds
            },
            isActive: true
          }
        })
      : [];

    if (modifiers.length !== modifierIds.length) {
      throw new BadRequestException('One or more modifiers are inactive or missing.');
    }

    const modifierTotal = modifiers.reduce((total, modifier) => total.plus(modifier.price), new Prisma.Decimal(0));
    const unitPrice = menuItem.price.plus(modifierTotal);
    const stationId = menuItem.category.stations[0]?.stationId ?? null;

    return {
      menuItem,
      modifiers,
      unitPrice,
      stationId
    };
  }

  private createOrderCode() {
    return `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 999)
      .toString()
      .padStart(3, '0')}`;
  }

  private emitOrderSent(order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>) {
    this.realtime.emitEvent(RealtimeEvent.OrderSent, {
      orderId: order.id,
      code: order.code,
      tableSessionId: order.tableSessionId,
      tableDisplayName: this.tableDisplayName(order),
      status: order.status,
      sentAt: order.sentAt
    });

    for (const item of order.items) {
      this.realtime.emitEvent(RealtimeEvent.OrderItemStatusChanged, {
        orderItemId: item.id,
        orderId: order.id,
        tableSessionId: order.tableSessionId,
        tableDisplayName: this.tableDisplayName(order),
        menuItemId: item.menuItemId,
        menuItemName: item.menuItem.name,
        stationId: item.stationId,
        fromStatus: OrderItemStatus.DRAFT,
        status: item.status,
        priorityScore: item.priorityScore,
        updatedAt: item.updatedAt
      });
    }
  }

  private tableDisplayName(order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>) {
    return order.tableSession.tables
      .map((entry) => entry.table.number)
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      .join('+');
  }
}
