import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, Prisma, UserRole } from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { AccessService } from '../access/access.service';
import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateCategoryDto } from './dto/create-category.dto';
import { CreateMenuItemDto } from './dto/create-menu-item.dto';
import { CreateModifierDto } from './dto/create-modifier.dto';
import { UpdateMenuItemDto } from './dto/update-menu-item.dto';
import { UpsertMenuAvailabilityWindowDto } from './dto/upsert-menu-availability-window.dto';

const menuItemInclude = {
  category: {
    include: {
      stations: {
        include: {
          station: true,
        },
      },
    },
  },
  modifiers: {
    include: {
      modifier: true,
    },
  },
  ingredients: {
    include: {
      ingredient: true,
    },
  },
  availabilityWindows: {
    orderBy: [{ dayOfWeek: 'asc' as const }, { startTime: 'asc' as const }],
  },
} satisfies Prisma.MenuItemInclude;

type AuditRecord = Prisma.AuditLogGetPayload<object>;
type MenuAvailabilityWindowRecord = Prisma.MenuAvailabilityWindowGetPayload<object>;

const menuScheduleActorRoles = [UserRole.ADMIN, UserRole.KITCHEN];
const menuTimeZone = 'Asia/Saigon';
const weekdayIndex: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

@Injectable()
export class MenuService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway,
  ) {}

  listCategories() {
    return this.prisma.category.findMany({
      orderBy: {
        name: 'asc',
      },
      include: {
        stations: {
          include: {
            station: true,
          },
        },
      },
    });
  }

  createCategory(input: CreateCategoryDto) {
    return this.prisma.category.create({
      data: {
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        description: input.description?.trim() || null,
      },
    });
  }

  listStations() {
    return this.prisma.station.findMany({
      orderBy: {
        sortOrder: 'asc',
      },
    });
  }

  listModifiers() {
    return this.prisma.modifier.findMany({
      orderBy: {
        name: 'asc',
      },
    });
  }

  createModifier(input: CreateModifierDto) {
    return this.prisma.modifier.create({
      data: {
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        price: input.price,
      },
    });
  }

  listMenuItems() {
    return this.prisma.menuItem.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: menuItemInclude,
    });
  }

  listAvailableNow() {
    const { dayOfWeek, time } = this.currentLocalMenuTime();

    return this.prisma.menuItem.findMany({
      where: {
        isActive: true,
        isAvailable: true,
        OR: [
          {
            availabilityWindows: {
              none: {
                isActive: true,
              },
            },
          },
          {
            availabilityWindows: {
              some: {
                isActive: true,
                startTime: {
                  lte: time,
                },
                endTime: {
                  gte: time,
                },
                OR: [{ dayOfWeek: null }, { dayOfWeek }],
              },
            },
          },
        ],
      },
      orderBy: [{ categoryId: 'asc' }, { name: 'asc' }],
      include: menuItemInclude,
    });
  }

  async createMenuItem(input: CreateMenuItemDto) {
    await this.ensureCategoryExists(input.categoryId);
    await this.ensureModifiersExist(input.modifierIds ?? []);

    return this.prisma.menuItem.create({
      data: {
        sku: input.sku.trim().toUpperCase(),
        name: input.name.trim(),
        description: input.description?.trim() || null,
        price: input.price,
        categoryId: input.categoryId,
        estimatedCookTime: input.estimatedCookTime ?? 10,
        isAvailable: input.isAvailable ?? true,
        modifiers: input.modifierIds?.length
          ? {
              create: input.modifierIds.map((modifierId) => ({ modifierId })),
            }
          : undefined,
      },
      include: menuItemInclude,
    });
  }

  async updateMenuItem(id: number, input: UpdateMenuItemDto) {
    const existing = await this.prisma.menuItem.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Menu item not found.');
    }

    if (input.categoryId) {
      await this.ensureCategoryExists(input.categoryId);
    }
    if (input.modifierIds) {
      await this.ensureModifiersExist(input.modifierIds);
    }

    return this.prisma.$transaction(async (tx) => {
      if (input.modifierIds) {
        await tx.menuItemModifier.deleteMany({
          where: {
            menuItemId: id,
          },
        });
        if (input.modifierIds.length) {
          await tx.menuItemModifier.createMany({
            data: input.modifierIds.map((modifierId) => ({ menuItemId: id, modifierId })),
          });
        }
      }

      return tx.menuItem.update({
        where: { id },
        data: {
          name: input.name?.trim(),
          description:
            input.description === undefined ? undefined : input.description?.trim() || null,
          price: input.price,
          categoryId: input.categoryId,
          estimatedCookTime: input.estimatedCookTime,
          isAvailable: input.isAvailable,
          isActive: input.isActive,
        },
        include: menuItemInclude,
      });
    });
  }

  async listTimeWindows(input: AdminActorDto) {
    await this.access.requireRoles(input, menuScheduleActorRoles);

    return this.prisma.menuAvailabilityWindow.findMany({
      include: {
        menuItem: {
          include: {
            category: true,
          },
        },
      },
      orderBy: [{ menuItem: { name: 'asc' } }, { dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  async upsertTimeWindow(menuItemId: number, input: UpsertMenuAvailabilityWindowDto) {
    const actor = await this.access.requireRoles(input, menuScheduleActorRoles);
    this.ensureTimeOrder(input.startTime, input.endTime);

    const result = await this.prisma.$transaction(async (tx) => {
      const menuItem = await tx.menuItem.findUnique({
        where: { id: menuItemId },
      });

      if (!menuItem) {
        throw new NotFoundException('Menu item not found.');
      }

      const existing = input.id
        ? await tx.menuAvailabilityWindow.findFirst({
            where: {
              id: input.id,
              menuItemId,
            },
          })
        : null;
      if (input.id && !existing) {
        throw new NotFoundException('Menu availability window not found.');
      }

      const data = {
        dayOfWeek: input.dayOfWeek ?? null,
        startTime: input.startTime,
        endTime: input.endTime,
        label: input.label?.trim() || null,
        isActive: input.isActive ?? true,
      };
      const window = existing
        ? await tx.menuAvailabilityWindow.update({
            where: { id: existing.id },
            data,
          })
        : await tx.menuAvailabilityWindow.create({
            data: {
              ...data,
              menuItemId,
            },
          });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.MENU_TIME_WINDOW_UPDATED,
          entityType: 'MenuAvailabilityWindow',
          entityId: String(window.id),
          actorId: actor.id,
          reason: input.reason?.trim() || 'Updated menu availability window.',
          before: existing ? this.timeWindowSnapshot(existing) : undefined,
          after: this.timeWindowSnapshot(window),
        },
      });

      return { audit, window };
    });

    this.emitAudit(result.audit);

    return result.window;
  }

  async deleteTimeWindow(id: number, input: AdminActorDto) {
    const actor = await this.access.requireRoles(input, menuScheduleActorRoles);

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.menuAvailabilityWindow.findUnique({
        where: { id },
      });

      if (!existing) {
        throw new NotFoundException('Menu availability window not found.');
      }

      const deleted = await tx.menuAvailabilityWindow.delete({
        where: { id },
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.MENU_TIME_WINDOW_UPDATED,
          entityType: 'MenuAvailabilityWindow',
          entityId: String(id),
          actorId: actor.id,
          reason: 'Deleted menu availability window.',
          before: this.timeWindowSnapshot(existing),
          after: this.timeWindowSnapshot(deleted),
        },
      });

      return { audit, deleted };
    });

    this.emitAudit(result.audit);

    return result.deleted;
  }

  private async ensureCategoryExists(categoryId: number) {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });

    if (!category) {
      throw new BadRequestException('Category does not exist.');
    }
  }

  private async ensureModifiersExist(modifierIds: number[]) {
    const uniqueIds = [...new Set(modifierIds)];
    if (!uniqueIds.length) {
      return;
    }

    const count = await this.prisma.modifier.count({
      where: {
        id: {
          in: uniqueIds,
        },
      },
    });

    if (count !== uniqueIds.length) {
      throw new BadRequestException('One or more modifiers do not exist.');
    }
  }

  private currentLocalMenuTime() {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: menuTimeZone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((entry) => entry.type === type)?.value;

    return {
      dayOfWeek: weekdayIndex[part('weekday') ?? 'Sun'] ?? 0,
      time: `${part('hour') ?? '00'}:${part('minute') ?? '00'}`,
    };
  }

  private ensureTimeOrder(startTime: string, endTime: string) {
    if (startTime >= endTime) {
      throw new BadRequestException('Menu availability startTime must be earlier than endTime.');
    }
  }

  private timeWindowSnapshot(window: MenuAvailabilityWindowRecord): Prisma.InputJsonValue {
    return {
      id: window.id,
      menuItemId: window.menuItemId,
      dayOfWeek: window.dayOfWeek,
      startTime: window.startTime,
      endTime: window.endTime,
      label: window.label,
      isActive: window.isActive,
    };
  }

  private emitAudit(audit: AuditRecord) {
    this.realtime.emitEvent(RealtimeEvent.AuditCreated, {
      id: audit.id,
      action: audit.action,
      entityType: audit.entityType,
      entityId: audit.entityId,
      actorId: audit.actorId,
      reason: audit.reason,
      createdAt: audit.createdAt,
    });
  }
}
