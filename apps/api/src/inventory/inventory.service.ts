import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, InventoryMovementType, Prisma, UserRole } from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { AccessService } from '../access/access.service';
import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateInventoryMovementDto } from './dto/create-inventory-movement.dto';
import { CreateIngredientDto } from './dto/create-ingredient.dto';
import { ListInventoryMovementsDto } from './dto/list-inventory-movements.dto';
import { UpdateIngredientDto } from './dto/update-ingredient.dto';
import { UpsertMenuItemIngredientDto } from './dto/upsert-menu-item-ingredient.dto';

type IngredientRecord = Prisma.IngredientGetPayload<object>;
type AuditRecord = Prisma.AuditLogGetPayload<object>;

const inventoryActorRoles = [UserRole.ADMIN, UserRole.KITCHEN];
const usageMovementTypes = [InventoryMovementType.EXPORT, InventoryMovementType.WASTE];

@Injectable()
export class InventoryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway,
  ) {}

  listIngredients() {
    return this.prisma.ingredient.findMany({
      orderBy: {
        name: 'asc',
      },
      include: {
        menuItems: {
          include: {
            menuItem: true,
          },
        },
      },
    });
  }

  createIngredient(input: CreateIngredientDto) {
    return this.prisma.ingredient.create({
      data: {
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        unit: input.unit.trim(),
        currentStock: input.currentStock,
        lowStockThreshold: input.lowStockThreshold,
      },
    });
  }

  async updateIngredient(id: number, input: UpdateIngredientDto) {
    const existing = await this.prisma.ingredient.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Ingredient not found.');
    }

    return this.prisma.ingredient.update({
      where: { id },
      data: {
        name: input.name?.trim(),
        unit: input.unit?.trim(),
        currentStock: input.currentStock,
        lowStockThreshold: input.lowStockThreshold,
      },
      include: {
        menuItems: {
          include: {
            menuItem: true,
          },
        },
      },
    });
  }

  async upsertRecipeIngredient(menuItemId: number, input: UpsertMenuItemIngredientDto) {
    const [menuItem, ingredient] = await Promise.all([
      this.prisma.menuItem.findUnique({
        where: { id: menuItemId },
      }),
      this.prisma.ingredient.findUnique({
        where: { id: input.ingredientId },
      }),
    ]);

    if (!menuItem || !ingredient) {
      throw new BadRequestException('Menu item or ingredient does not exist.');
    }

    return this.prisma.menuItemIngredient.upsert({
      where: {
        menuItemId_ingredientId: {
          menuItemId,
          ingredientId: input.ingredientId,
        },
      },
      create: {
        menuItemId,
        ingredientId: input.ingredientId,
        quantity: input.quantity,
      },
      update: {
        quantity: input.quantity,
      },
      include: {
        menuItem: true,
        ingredient: true,
      },
    });
  }

  async getLowStock() {
    const ingredients = await this.prisma.ingredient.findMany({
      include: {
        menuItems: {
          include: {
            menuItem: true,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    return ingredients
      .filter((ingredient) =>
        ingredient.currentStock.lessThanOrEqualTo(ingredient.lowStockThreshold),
      )
      .map((ingredient) => ({
        ...ingredient,
        suggestedMenuItems: ingredient.menuItems.map((recipe) => recipe.menuItem),
      }));
  }

  async listMovements(input: ListInventoryMovementsDto) {
    await this.access.requireRoles(input, inventoryActorRoles);

    return this.prisma.inventoryMovement.findMany({
      where: {
        ingredientId: input.ingredientId,
      },
      include: {
        ingredient: true,
        actor: {
          include: {
            role: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });
  }

  async createMovement(input: CreateInventoryMovementDto) {
    const actor = await this.access.requireRoles(input, inventoryActorRoles);
    const quantity = this.decimal(input.quantity);
    if (quantity.lt(0)) {
      throw new BadRequestException('Movement quantity cannot be negative.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const ingredient = await tx.ingredient.findUnique({
        where: { id: input.ingredientId },
      });

      if (!ingredient) {
        throw new NotFoundException('Ingredient not found.');
      }

      const nextStock = this.nextStock(ingredient.currentStock, input.type, quantity);
      const updatedIngredient = await tx.ingredient.update({
        where: { id: ingredient.id },
        data: {
          currentStock: nextStock,
        },
      });
      const movement = await tx.inventoryMovement.create({
        data: {
          ingredientId: input.ingredientId,
          type: input.type,
          quantity,
          unitCost: input.unitCost,
          reference: input.reference?.trim() || null,
          reason: input.reason?.trim() || null,
          actorId: actor.id,
        },
        include: {
          ingredient: true,
          actor: {
            include: {
              role: true,
            },
          },
        },
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.INVENTORY_MOVEMENT_CREATED,
          entityType: 'InventoryMovement',
          entityId: String(movement.id),
          actorId: actor.id,
          reason: input.reason?.trim() || `Inventory ${input.type.toLowerCase()} movement.`,
          before: this.ingredientSnapshot(ingredient),
          after: {
            ...this.ingredientSnapshot(updatedIngredient),
            movement: {
              id: movement.id,
              type: movement.type,
              quantity: movement.quantity.toString(),
              reference: movement.reference,
            },
          },
        },
      });

      return { audit, movement };
    });

    this.emitAudit(result.audit);

    return result.movement;
  }

  async getForecast(input: AdminActorDto) {
    await this.access.requireRoles(input, inventoryActorRoles);

    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const ingredients = await this.prisma.ingredient.findMany({
      include: {
        movements: {
          where: {
            createdAt: {
              gte: since,
            },
            type: {
              in: usageMovementTypes,
            },
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    return ingredients.map((ingredient) => {
      const sevenDayUsage = ingredient.movements.reduce(
        (total, movement) => total.plus(movement.quantity),
        new Prisma.Decimal(0),
      );
      const avgDailyUsage = sevenDayUsage.div(7);
      const daysRemaining = avgDailyUsage.gt(0) ? ingredient.currentStock.div(avgDailyUsage) : null;
      const reorderSuggested =
        ingredient.currentStock.lessThanOrEqualTo(ingredient.lowStockThreshold) ||
        (daysRemaining ? daysRemaining.lessThanOrEqualTo(3) : false);

      return {
        id: ingredient.id,
        code: ingredient.code,
        name: ingredient.name,
        unit: ingredient.unit,
        currentStock: ingredient.currentStock,
        lowStockThreshold: ingredient.lowStockThreshold,
        sevenDayUsage,
        avgDailyUsage: avgDailyUsage.toDecimalPlaces(3),
        daysRemaining: daysRemaining?.toDecimalPlaces(1) ?? null,
        reorderSuggested,
      };
    });
  }

  private nextStock(
    currentStock: Prisma.Decimal,
    type: InventoryMovementType,
    quantity: Prisma.Decimal,
  ) {
    if (type === InventoryMovementType.IMPORT) {
      return currentStock.plus(quantity);
    }
    if (type === InventoryMovementType.ADJUSTMENT) {
      return quantity;
    }

    const nextStock = currentStock.minus(quantity);
    if (nextStock.lt(0)) {
      throw new BadRequestException('Inventory movement would make stock negative.');
    }

    return nextStock;
  }

  private decimal(value: Prisma.Decimal.Value) {
    return new Prisma.Decimal(value);
  }

  private ingredientSnapshot(ingredient: IngredientRecord): Prisma.InputJsonObject {
    return {
      id: ingredient.id,
      code: ingredient.code,
      name: ingredient.name,
      currentStock: ingredient.currentStock.toString(),
      lowStockThreshold: ingredient.lowStockThreshold.toString(),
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
