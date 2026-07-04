import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  OrderItemStatus,
  OrderStatus,
  PaymentSplitStrategy,
  PaymentStatus,
  Prisma,
  TableSessionStatus,
  TableStatus,
  UserRole,
  VoucherType,
} from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateVoucherDto } from './dto/create-voucher.dto';
import { PaySessionDto } from './dto/pay-session.dto';
import { PaymentActorDto } from './dto/payment-actor.dto';
import { PaymentCustomerDto } from './dto/payment-customer.dto';
import { PaymentSplitDto } from './dto/payment-split.dto';
import { PreviewPaymentDto } from './dto/preview-payment.dto';
import { SplitPreviewDto } from './dto/split-preview.dto';
import { UpdateVoucherDto } from './dto/update-voucher.dto';

const zero = new Prisma.Decimal(0);

const paymentInclude = {
  tableSession: {
    include: {
      customer: true,
      tables: {
        include: {
          table: true,
        },
        orderBy: {
          table: {
            number: 'asc' as const,
          },
        },
      },
      orders: {
        include: {
          items: {
            include: {
              menuItem: true,
              modifiers: {
                include: {
                  modifier: true,
                },
              },
            },
            orderBy: {
              createdAt: 'asc' as const,
            },
          },
        },
        orderBy: {
          createdAt: 'asc' as const,
        },
      },
    },
  },
  paymentMethod: true,
  vouchers: {
    include: {
      voucher: true,
    },
  },
  splits: {
    include: {
      paymentMethod: true,
      invoice: true,
      items: {
        include: {
          orderItem: {
            include: {
              menuItem: true,
              modifiers: {
                include: {
                  modifier: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      id: 'asc' as const,
    },
  },
  rating: true,
  invoices: {
    orderBy: {
      issuedAt: 'asc' as const,
    },
  },
} satisfies Prisma.PaymentInclude;

type PaymentActor = Prisma.EmployeeGetPayload<{ include: { role: true } }>;
type PaymentTx = Prisma.TransactionClient;
type BillSession = Prisma.TableSessionGetPayload<{
  include: {
    customer: true;
    tables: {
      include: {
        table: true;
      };
    };
    orders: {
      include: {
        items: {
          include: {
            menuItem: true;
            modifiers: {
              include: {
                modifier: true;
              };
            };
          };
        };
      };
    };
  };
}>;

type BillItem = {
  id: number;
  orderId: number;
  menuItemId: number;
  name: string;
  status: OrderItemStatus;
  quantity: number;
  unitPrice: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
  modifiers: Array<{
    name: string;
    price: Prisma.Decimal;
  }>;
};

type BillContext = {
  session: BillSession;
  tableIds: number[];
  tableDisplayName: string;
  items: BillItem[];
  subtotalAmount: Prisma.Decimal;
};

type PaymentPreview = {
  tableSessionId: number;
  tableIds: number[];
  tableDisplayName: string;
  sessionStatus: TableSessionStatus;
  customer: BillSession['customer'];
  items: BillItem[];
  subtotalAmount: Prisma.Decimal;
  manualDiscountAmount: Prisma.Decimal;
  voucherDiscountAmount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  vatPercent: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  serviceChargePercent: Prisma.Decimal;
  serviceChargeAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  voucher: {
    id: number;
    code: string;
    name: string;
    type: VoucherType;
    value: Prisma.Decimal;
  } | null;
  formula: string;
};

type SplitBreakdown = {
  label: string;
  strategy: PaymentSplitStrategy;
  paymentMethodId: number | null;
  subtotalAmount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  serviceChargeAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  orderItemIds: number[];
};

type PaymentWriteData = {
  status: PaymentStatus;
  subtotalAmount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  manualDiscountReason: string | null;
  vatPercent: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  serviceChargePercent: Prisma.Decimal;
  serviceChargeAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  paymentMethodId: number;
  paidAt: Date;
  closedById: number;
};

const paymentActorRoles: UserRole[] = [UserRole.ADMIN, UserRole.CASHIER];
const voucherManagerRoles: UserRole[] = [UserRole.ADMIN];

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway,
  ) {}

  listPaymentMethods() {
    return this.prisma.paymentMethod.findMany({
      where: {
        isActive: true,
      },
      orderBy: {
        id: 'asc',
      },
    });
  }

  listVouchers() {
    const now = new Date();

    return this.prisma.voucher.findMany({
      where: {
        isActive: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      orderBy: {
        code: 'asc',
      },
    });
  }

  listManagedVouchers(input: PaymentActorDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.resolveActor(tx, input, voucherManagerRoles, 'admin');

      return tx.voucher.findMany({
        orderBy: {
          code: 'asc',
        },
      });
    });
  }

  createVoucher(input: CreateVoucherDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.resolveActor(tx, input, voucherManagerRoles, 'admin');
      const startsAt = input.startsAt ? new Date(input.startsAt) : null;
      const endsAt = input.endsAt ? new Date(input.endsAt) : null;
      this.ensureVoucherDateRange(startsAt, endsAt);

      return tx.voucher.create({
        data: {
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          type: input.type,
          value: this.money(input.value),
          minOrderAmount: this.money(input.minOrderAmount ?? 0),
          usageLimit: input.usageLimit ?? null,
          startsAt,
          endsAt,
          isActive: input.isActive ?? true,
        },
      });
    });
  }

  updateVoucher(id: number, input: UpdateVoucherDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.resolveActor(tx, input, voucherManagerRoles, 'admin');
      const current = await tx.voucher.findUnique({
        where: {
          id,
        },
      });

      if (!current) {
        throw new NotFoundException('Voucher not found.');
      }

      const nextStartsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
      const nextEndsAt = input.endsAt ? new Date(input.endsAt) : current.endsAt;
      this.ensureVoucherDateRange(nextStartsAt, nextEndsAt);

      const data: Prisma.VoucherUpdateInput = {};
      if (input.code !== undefined) {
        data.code = input.code.trim().toUpperCase();
      }
      if (input.name !== undefined) {
        data.name = input.name.trim();
      }
      if (input.type !== undefined) {
        data.type = input.type;
      }
      if (input.value !== undefined) {
        data.value = this.money(input.value);
      }
      if (input.minOrderAmount !== undefined) {
        data.minOrderAmount = this.money(input.minOrderAmount);
      }
      if (input.usageLimit !== undefined) {
        data.usageLimit = input.usageLimit;
      }
      if (input.startsAt !== undefined) {
        data.startsAt = nextStartsAt;
      }
      if (input.endsAt !== undefined) {
        data.endsAt = nextEndsAt;
      }
      if (input.isActive !== undefined) {
        data.isActive = input.isActive;
      }

      return tx.voucher.update({
        where: {
          id,
        },
        data,
      });
    });
  }

  getSessionPayment(sessionId: number) {
    return this.prisma.payment.findUnique({
      where: {
        tableSessionId: sessionId,
      },
      include: paymentInclude,
    });
  }

  async previewSessionPayment(sessionId: number, input: PreviewPaymentDto) {
    return this.prisma.$transaction((tx) => this.calculatePreview(tx, sessionId, input));
  }

  async previewSessionSplit(sessionId: number, input: SplitPreviewDto) {
    return this.prisma.$transaction(async (tx) => {
      const preview = await this.calculatePreview(tx, sessionId, input);

      return {
        preview,
        splits: this.buildSplitBreakdown(preview, input.split),
      };
    });
  }

  async paySession(sessionId: number, input: PaySessionDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const actor = await this.resolveActor(tx, input);
      await this.ensurePaymentMethod(tx, input.paymentMethodId);
      await this.ensureSessionCanPay(tx, sessionId);
      this.ensureManualDiscountReason(input);

      const preview = await this.calculatePreview(tx, sessionId, input);
      if (!preview.items.length) {
        throw new BadRequestException('Cannot checkout an empty table session.');
      }

      const existing = await tx.payment.findUnique({
        where: {
          tableSessionId: sessionId,
        },
        include: {
          vouchers: true,
          splits: true,
          invoices: true,
        },
      });

      if (existing?.status === PaymentStatus.PAID) {
        throw new BadRequestException('This table session has already been paid.');
      }

      const customerId = input.customer ? await this.resolveCustomer(tx, input.customer) : null;
      const payment = existing
        ? await tx.payment.update({
            where: {
              id: existing.id,
            },
            data: this.paymentData(
              preview,
              input.paymentMethodId,
              actor.id,
              input.manualDiscountReason,
            ),
          })
        : await tx.payment.create({
            data: {
              code: this.createPaymentCode(),
              tableSessionId: sessionId,
              ...this.paymentData(
                preview,
                input.paymentMethodId,
                actor.id,
                input.manualDiscountReason,
              ),
            },
          });

      await tx.paymentVoucher.deleteMany({
        where: {
          paymentId: payment.id,
        },
      });
      if (preview.voucher) {
        await tx.paymentVoucher.create({
          data: {
            paymentId: payment.id,
            voucherId: preview.voucher.id,
            discountAmount: preview.voucherDiscountAmount,
          },
        });
        await tx.voucher.update({
          where: {
            id: preview.voucher.id,
          },
          data: {
            usedCount: {
              increment: 1,
            },
          },
        });
      }

      await tx.paymentSplitItem.deleteMany({
        where: {
          paymentSplit: {
            paymentId: payment.id,
          },
        },
      });
      await tx.invoice.deleteMany({
        where: {
          paymentId: payment.id,
        },
      });
      await tx.paymentSplit.deleteMany({
        where: {
          paymentId: payment.id,
        },
      });

      const splits = input.split
        ? await this.createSplits(tx, payment.id, preview, input.split)
        : [];
      await tx.invoice.create({
        data: {
          paymentId: payment.id,
          invoiceNumber: this.createInvoiceNumber(),
        },
      });
      for (const split of splits) {
        await tx.invoice.create({
          data: {
            paymentId: payment.id,
            paymentSplitId: split.id,
            invoiceNumber: this.createInvoiceNumber(),
          },
        });
      }

      if (input.rating) {
        await tx.rating.upsert({
          where: {
            paymentId: payment.id,
          },
          update: {
            foodScore: input.rating.foodScore,
            serviceScore: input.rating.serviceScore,
            comment: input.rating.comment?.trim() || null,
          },
          create: {
            paymentId: payment.id,
            foodScore: input.rating.foodScore,
            serviceScore: input.rating.serviceScore,
            comment: input.rating.comment?.trim() || null,
          },
        });
      }

      if (preview.manualDiscountAmount.gt(0)) {
        const auditData: Prisma.AuditLogUncheckedCreateInput = {
          action: AuditAction.MANUAL_DISCOUNT,
          entityType: 'Payment',
          entityId: String(payment.id),
          actorId: actor.id,
          reason: input.manualDiscountReason?.trim(),
          after: this.paymentAuditSnapshot(payment),
        };
        if (existing) {
          auditData.before = this.paymentAuditSnapshot(existing);
        }

        await tx.auditLog.create({
          data: auditData,
        });
      }

      await tx.tableSession.update({
        where: {
          id: sessionId,
        },
        data: {
          status: TableSessionStatus.CLOSED,
          closedAt: new Date(),
          customerId: customerId ?? undefined,
        },
      });
      await tx.diningTable.updateMany({
        where: {
          id: {
            in: preview.tableIds,
          },
        },
        data: {
          status: TableStatus.AVAILABLE,
        },
      });

      const detail = await tx.payment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
        include: paymentInclude,
      });

      return {
        actor,
        payment: detail,
      };
    });

    this.realtime.emitEvent(RealtimeEvent.PaymentPaid, {
      paymentId: result.payment.id,
      tableSessionId: result.payment.tableSessionId,
      totalAmount: result.payment.totalAmount,
      paidAt: result.payment.paidAt,
      closedById: result.actor.id,
    });

    return result.payment;
  }

  private async calculatePreview(
    tx: PaymentTx,
    sessionId: number,
    input: PreviewPaymentDto,
  ): Promise<PaymentPreview> {
    const context = await this.getBillContext(tx, sessionId);
    const settings = await this.getPaymentSettings(tx);
    const manualDiscountAmount = this.cap(
      this.money(input.manualDiscountAmount ?? 0),
      context.subtotalAmount,
    );
    const afterManualDiscount = this.max(context.subtotalAmount.minus(manualDiscountAmount), zero);
    const voucher = await this.calculateVoucher(tx, input.voucherCode, afterManualDiscount);
    const discountAmount = manualDiscountAmount.plus(voucher.discountAmount);
    const taxableAmount = this.max(context.subtotalAmount.minus(discountAmount), zero);
    const serviceChargeAmount = this.percent(taxableAmount, settings.serviceChargePercent);
    const vatAmount = this.percent(taxableAmount, settings.vatPercent);
    const totalAmount = taxableAmount.plus(serviceChargeAmount).plus(vatAmount);

    return {
      tableSessionId: sessionId,
      tableIds: context.tableIds,
      tableDisplayName: context.tableDisplayName,
      sessionStatus: context.session.status,
      customer: context.session.customer,
      items: context.items,
      subtotalAmount: context.subtotalAmount,
      manualDiscountAmount,
      voucherDiscountAmount: voucher.discountAmount,
      discountAmount,
      taxableAmount,
      vatPercent: settings.vatPercent,
      vatAmount,
      serviceChargePercent: settings.serviceChargePercent,
      serviceChargeAmount,
      totalAmount,
      voucher: voucher.voucher,
      formula: 'total = (subtotal - discounts) + service_charge + vat',
    };
  }

  private async getBillContext(tx: PaymentTx, sessionId: number): Promise<BillContext> {
    const session = await tx.tableSession.findUnique({
      where: {
        id: sessionId,
      },
      include: {
        customer: true,
        tables: {
          include: {
            table: true,
          },
          orderBy: {
            table: {
              number: 'asc',
            },
          },
        },
        orders: {
          where: {
            status: {
              not: OrderStatus.CANCELLED,
            },
          },
          include: {
            items: {
              where: {
                status: {
                  not: OrderItemStatus.VOID,
                },
              },
              include: {
                menuItem: true,
                modifiers: {
                  include: {
                    modifier: true,
                  },
                },
              },
              orderBy: {
                createdAt: 'asc',
              },
            },
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
      },
    });

    if (!session) {
      throw new NotFoundException('Table session not found.');
    }

    const items = session.orders.flatMap((order) =>
      order.items
        .filter((item) => item.status !== OrderItemStatus.VOID)
        .map((item) => ({
          id: item.id,
          orderId: order.id,
          menuItemId: item.menuItemId,
          name: item.menuItem.name,
          status: item.status,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: this.money(item.unitPrice.mul(item.quantity)),
          modifiers: item.modifiers.map((entry) => ({
            name: entry.modifier.name,
            price: entry.price,
          })),
        })),
    );
    const subtotalAmount = items.reduce((total, item) => total.plus(item.lineTotal), zero);
    const tableDisplayName = session.tables
      .map((entry) => entry.table.number)
      .sort((left, right) => left.localeCompare(right, 'vi', { numeric: true }))
      .join('+');

    return {
      session,
      tableIds: session.tables.map((entry) => entry.tableId),
      tableDisplayName,
      items,
      subtotalAmount,
    };
  }

  private async getPaymentSettings(tx: PaymentTx) {
    const settings = await tx.restaurantSetting.findMany({
      where: {
        key: {
          in: ['vat_percent', 'service_charge_percent'],
        },
      },
    });
    const settingMap = new Map(settings.map((setting) => [setting.key, setting.value]));

    return {
      vatPercent: this.decimal(settingMap.get('vat_percent') ?? 10),
      serviceChargePercent: this.decimal(settingMap.get('service_charge_percent') ?? 5),
    };
  }

  private async calculateVoucher(
    tx: PaymentTx,
    code: string | undefined,
    baseAmount: Prisma.Decimal,
  ) {
    const normalizedCode = code?.trim().toUpperCase();
    if (!normalizedCode) {
      return {
        voucher: null,
        discountAmount: zero,
      };
    }

    const voucher = await tx.voucher.findUnique({
      where: {
        code: normalizedCode,
      },
    });
    const now = new Date();

    if (!voucher || !voucher.isActive) {
      throw new BadRequestException('Voucher is not active or does not exist.');
    }
    if (voucher.startsAt && voucher.startsAt > now) {
      throw new BadRequestException('Voucher is not active yet.');
    }
    if (voucher.endsAt && voucher.endsAt < now) {
      throw new BadRequestException('Voucher has expired.');
    }
    if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) {
      throw new BadRequestException('Voucher usage limit has been reached.');
    }
    if (baseAmount.lt(voucher.minOrderAmount)) {
      throw new BadRequestException('Order amount does not meet voucher minimum.');
    }

    const rawDiscount =
      voucher.type === VoucherType.PERCENT
        ? this.percent(baseAmount, voucher.value)
        : this.money(voucher.value);

    return {
      voucher: {
        id: voucher.id,
        code: voucher.code,
        name: voucher.name,
        type: voucher.type,
        value: voucher.value,
      },
      discountAmount: this.cap(rawDiscount, baseAmount),
    };
  }

  private buildSplitBreakdown(preview: PaymentPreview, split: PaymentSplitDto): SplitBreakdown[] {
    if (split.strategy === PaymentSplitStrategy.EQUALLY) {
      const parts = split.parts ?? 2;
      const weights = Array.from({ length: parts }, () => new Prisma.Decimal(1));
      const subtotals = this.allocateAmount(preview.subtotalAmount, weights);
      const discounts = this.allocateAmount(preview.discountAmount, weights);
      const vats = this.allocateAmount(preview.vatAmount, weights);
      const services = this.allocateAmount(preview.serviceChargeAmount, weights);
      const totals = this.allocateAmount(preview.totalAmount, weights);

      return totals.map((totalAmount, index) => ({
        label: `Phần ${index + 1}`,
        strategy: PaymentSplitStrategy.EQUALLY,
        paymentMethodId: split.paymentMethodIds?.[index] ?? null,
        subtotalAmount: subtotals[index],
        discountAmount: discounts[index],
        vatAmount: vats[index],
        serviceChargeAmount: services[index],
        totalAmount,
        orderItemIds: [],
      }));
    }

    if (split.strategy === PaymentSplitStrategy.BY_ITEM) {
      return this.buildItemSplitBreakdown(preview, split);
    }

    throw new BadRequestException('Split strategy is required.');
  }

  private buildItemSplitBreakdown(
    preview: PaymentPreview,
    split: PaymentSplitDto,
  ): SplitBreakdown[] {
    const groups = split.groups ?? [];
    if (!groups.length) {
      throw new BadRequestException('At least one item split group is required.');
    }

    const billItemIds = new Set(preview.items.map((item) => item.id));
    const seenIds = new Set<number>();
    for (const group of groups) {
      for (const itemId of group.orderItemIds) {
        if (!billItemIds.has(itemId)) {
          throw new BadRequestException('Split contains an item that is not on the bill.');
        }
        if (seenIds.has(itemId)) {
          throw new BadRequestException('Each bill item can only be assigned to one split.');
        }
        seenIds.add(itemId);
      }
    }
    if (seenIds.size !== billItemIds.size) {
      throw new BadRequestException(
        'Every bill item must be assigned before paying by item split.',
      );
    }

    const weights = groups.map((group) =>
      group.orderItemIds.reduce((total, itemId) => {
        const item = preview.items.find((entry) => entry.id === itemId);

        return total.plus(item?.lineTotal ?? zero);
      }, zero),
    );
    const discounts = this.allocateAmount(preview.discountAmount, weights);
    const vats = this.allocateAmount(preview.vatAmount, weights);
    const services = this.allocateAmount(preview.serviceChargeAmount, weights);
    const totals = this.allocateAmount(preview.totalAmount, weights);

    return groups.map((group, index) => ({
      label: group.label?.trim() || `Nhóm ${index + 1}`,
      strategy: PaymentSplitStrategy.BY_ITEM,
      paymentMethodId: group.paymentMethodId ?? null,
      subtotalAmount: weights[index],
      discountAmount: discounts[index],
      vatAmount: vats[index],
      serviceChargeAmount: services[index],
      totalAmount: totals[index],
      orderItemIds: group.orderItemIds,
    }));
  }

  private async createSplits(
    tx: PaymentTx,
    paymentId: number,
    preview: PaymentPreview,
    split: PaymentSplitDto,
  ) {
    const breakdown = this.buildSplitBreakdown(preview, split);
    const createdSplits = [];

    for (const entry of breakdown) {
      if (entry.paymentMethodId) {
        await this.ensurePaymentMethod(tx, entry.paymentMethodId);
      }

      const created = await tx.paymentSplit.create({
        data: {
          paymentId,
          label: entry.label,
          strategy: entry.strategy,
          status: PaymentStatus.PAID,
          subtotalAmount: entry.subtotalAmount,
          discountAmount: entry.discountAmount,
          vatAmount: entry.vatAmount,
          serviceChargeAmount: entry.serviceChargeAmount,
          totalAmount: entry.totalAmount,
          paymentMethodId: entry.paymentMethodId,
          paidAt: new Date(),
        },
      });
      if (entry.orderItemIds.length) {
        await tx.paymentSplitItem.createMany({
          data: entry.orderItemIds.map((orderItemId) => {
            const item = preview.items.find((billItem) => billItem.id === orderItemId);

            return {
              paymentSplitId: created.id,
              orderItemId,
              allocatedQuantity: item?.quantity ?? 1,
              amount: item?.lineTotal ?? zero,
            };
          }),
        });
      }

      createdSplits.push(created);
    }

    return createdSplits;
  }

  private paymentData(
    preview: PaymentPreview,
    paymentMethodId: number,
    actorId: number,
    manualDiscountReason: string | undefined,
  ): PaymentWriteData {
    return {
      status: PaymentStatus.PAID,
      subtotalAmount: preview.subtotalAmount,
      discountAmount: preview.discountAmount,
      manualDiscountReason: preview.manualDiscountAmount.gt(0)
        ? (manualDiscountReason?.trim() ?? null)
        : null,
      vatPercent: preview.vatPercent,
      vatAmount: preview.vatAmount,
      serviceChargePercent: preview.serviceChargePercent,
      serviceChargeAmount: preview.serviceChargeAmount,
      totalAmount: preview.totalAmount,
      paymentMethodId,
      paidAt: new Date(),
      closedById: actorId,
    };
  }

  private async resolveActor(
    tx: PaymentTx,
    input: PaymentActorDto,
    allowedRoles = paymentActorRoles,
    actorLabel = 'cashier or admin',
  ): Promise<PaymentActor> {
    const actor = input.employeeId
      ? await tx.employee.findUnique({
          where: { id: input.employeeId },
          include: { role: true },
        })
      : input.actorUsername
        ? await tx.employee.findUnique({
            where: { username: input.actorUsername.trim() },
            include: { role: true },
          })
        : null;

    if (!actor) {
      throw new BadRequestException(`A valid ${actorLabel} actor is required.`);
    }
    if (!actor.isActive) {
      throw new ForbiddenException('Inactive employees cannot perform this action.');
    }
    if (!allowedRoles.includes(actor.role.code)) {
      throw new ForbiddenException(`Only ${actorLabel} can perform this action.`);
    }

    return actor;
  }

  private ensureVoucherDateRange(startsAt: Date | null, endsAt: Date | null) {
    if (startsAt && endsAt && startsAt > endsAt) {
      throw new BadRequestException('Voucher start date must be before end date.');
    }
  }

  private async resolveCustomer(tx: PaymentTx, input: PaymentCustomerDto) {
    const displayName = input.displayName?.trim() || null;
    const phone = input.phone?.trim() || null;
    const email = input.email?.trim() || null;

    if (!displayName && !phone && !email) {
      return null;
    }

    const data = {
      displayName,
      phone,
      email,
      isMember: input.isMember ?? false,
    };

    if (phone) {
      const customer = await tx.customer.upsert({
        where: { phone },
        update: data,
        create: data,
      });

      return customer.id;
    }
    if (email) {
      const customer = await tx.customer.upsert({
        where: { email },
        update: data,
        create: data,
      });

      return customer.id;
    }

    const customer = await tx.customer.create({
      data,
    });

    return customer.id;
  }

  private async ensurePaymentMethod(tx: PaymentTx, id: number) {
    const paymentMethod = await tx.paymentMethod.findUnique({
      where: {
        id,
      },
    });

    if (!paymentMethod || !paymentMethod.isActive) {
      throw new BadRequestException('Payment method is not active or does not exist.');
    }
  }

  private async ensureSessionCanPay(tx: PaymentTx, sessionId: number) {
    const session = await tx.tableSession.findUnique({
      where: {
        id: sessionId,
      },
    });

    if (!session) {
      throw new NotFoundException('Table session not found.');
    }
    if (session.status !== TableSessionStatus.OPEN) {
      throw new BadRequestException('Only open table sessions can be paid.');
    }
  }

  private ensureManualDiscountReason(input: PreviewPaymentDto) {
    if ((input.manualDiscountAmount ?? 0) > 0 && !input.manualDiscountReason?.trim()) {
      throw new BadRequestException('Manual discount requires a reason for audit.');
    }
  }

  private allocateAmount(total: Prisma.Decimal, weights: Prisma.Decimal[]) {
    const totalWeight = weights.reduce((sum, weight) => sum.plus(weight), zero);
    if (totalWeight.lte(0)) {
      return weights.map(() => zero);
    }

    const allocations: Prisma.Decimal[] = [];
    let remaining = total;

    weights.forEach((weight, index) => {
      if (index === weights.length - 1) {
        allocations.push(this.money(remaining));
        return;
      }

      const share = this.money(total.mul(weight).div(totalWeight));
      allocations.push(share);
      remaining = remaining.minus(share);
    });

    return allocations;
  }

  private money(value: Prisma.Decimal.Value) {
    return new Prisma.Decimal(value).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  }

  private decimal(value: Prisma.Decimal.Value) {
    return new Prisma.Decimal(value);
  }

  private percent(amount: Prisma.Decimal, percent: Prisma.Decimal) {
    return this.money(amount.mul(percent).div(100));
  }

  private cap(value: Prisma.Decimal, max: Prisma.Decimal) {
    if (value.lt(0)) {
      return zero;
    }

    return value.gt(max) ? max : value;
  }

  private max(left: Prisma.Decimal, right: Prisma.Decimal) {
    return left.gt(right) ? left : right;
  }

  private paymentAuditSnapshot(payment: {
    id: number;
    subtotalAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    manualDiscountReason: string | null;
  }): Prisma.InputJsonValue {
    return {
      id: payment.id,
      subtotalAmount: payment.subtotalAmount.toString(),
      discountAmount: payment.discountAmount.toString(),
      totalAmount: payment.totalAmount.toString(),
      manualDiscountReason: payment.manualDiscountReason,
    };
  }

  private createPaymentCode() {
    return `PAY-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 999)
      .toString()
      .padStart(3, '0')}`;
  }

  private createInvoiceNumber() {
    const date = new Date();
    const datePart = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(
      date.getUTCDate(),
    ).padStart(2, '0')}`;

    return `INV-${datePart}-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      Math.random() * 999,
    )
      .toString()
      .padStart(3, '0')}`;
  }
}
