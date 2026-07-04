import { Inject, Injectable } from '@nestjs/common';
import {
  OrderItemStatus,
  OrderStatus,
  PaymentStatus,
  Prisma,
  TableSessionStatus,
  UserRole,
} from '@prisma/client';

import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportQueryDto } from './dto/report-query.dto';

const zero = new Prisma.Decimal(0);
const dayMs = 24 * 60 * 60 * 1000;
const dashboardViewerRoles = [UserRole.ADMIN, UserRole.CASHIER];

type ReportRange = {
  from: Date;
  to: Date;
};

type AmountBucket = {
  label: string;
  totalAmount: Prisma.Decimal;
  paymentCount: number;
  discountAmount: Prisma.Decimal;
};

@Injectable()
export class ReportsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService,
  ) {}

  async getDashboard(input: ReportQueryDto) {
    await this.access.requireRoles(input, dashboardViewerRoles);
    const range = this.resolveRange(input);
    const [
      revenue,
      menuItems,
      vouchers,
      voids,
      openSessionCount,
      employeeStats,
      auditCount,
      lowStockCount,
    ] = await Promise.all([
      this.buildRevenueReport(range),
      this.buildMenuReport(range),
      this.buildVoucherReport(range),
      this.buildVoidReport(range),
      this.prisma.tableSession.count({
        where: {
          status: TableSessionStatus.OPEN,
        },
      }),
      this.buildEmployeeStats(),
      this.prisma.auditLog.count({
        where: {
          createdAt: this.createdAtFilter(range),
        },
      }),
      this.countLowStockIngredients(),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      range: this.serializeRange(range),
      metrics: {
        revenueAmount: revenue.totals.totalRevenue,
        paymentCount: revenue.totals.paymentCount,
        averageCheck: revenue.totals.averageCheck,
        openSessionCount,
        activeEmployeeCount: employeeStats.activeCount,
        inactiveEmployeeCount: employeeStats.inactiveCount,
        lowStockCount,
        auditCount,
        voidCount: voids.totals.voidCount,
        estimatedVoidLossAmount: voids.totals.estimatedLossAmount,
        voucherDiscountAmount: vouchers.totals.discountAmount,
        manualDiscountAmount: revenue.totals.manualDiscountAmount,
      },
      revenue,
      menuItems,
      vouchers,
      voids,
      employees: employeeStats,
    };
  }

  async getRevenue(input: ReportQueryDto) {
    await this.access.requireAdmin(input);

    return this.buildRevenueReport(this.resolveRange(input));
  }

  async getMenuItems(input: ReportQueryDto) {
    await this.access.requireAdmin(input);

    return this.buildMenuReport(this.resolveRange(input));
  }

  async getVouchers(input: ReportQueryDto) {
    await this.access.requireAdmin(input);

    return this.buildVoucherReport(this.resolveRange(input));
  }

  async getVoids(input: ReportQueryDto) {
    await this.access.requireAdmin(input);

    return this.buildVoidReport(this.resolveRange(input));
  }

  private async buildRevenueReport(range: ReportRange) {
    const payments = await this.prisma.payment.findMany({
      where: {
        status: PaymentStatus.PAID,
        paidAt: this.createdAtFilter(range),
      },
      include: {
        paymentMethod: true,
        vouchers: true,
        rating: true,
      },
      orderBy: {
        paidAt: 'asc',
      },
    });
    const totalRevenue = payments.reduce((sum, payment) => sum.plus(payment.totalAmount), zero);
    const discountAmount = payments.reduce(
      (sum, payment) => sum.plus(payment.discountAmount),
      zero,
    );
    const vatAmount = payments.reduce((sum, payment) => sum.plus(payment.vatAmount), zero);
    const serviceChargeAmount = payments.reduce(
      (sum, payment) => sum.plus(payment.serviceChargeAmount),
      zero,
    );
    const voucherDiscountAmount = payments.reduce(
      (sum, payment) =>
        sum.plus(
          payment.vouchers.reduce(
            (voucherSum, voucher) => voucherSum.plus(voucher.discountAmount),
            zero,
          ),
        ),
      zero,
    );
    const manualDiscountAmount = payments.reduce((sum, payment) => {
      const voucherAmount = payment.vouchers.reduce(
        (voucherSum, voucher) => voucherSum.plus(voucher.discountAmount),
        zero,
      );
      const manualAmount = payment.discountAmount.minus(voucherAmount);

      return sum.plus(manualAmount.gt(0) ? manualAmount : zero);
    }, zero);
    const ratingPayments = payments.filter((payment) => payment.rating);
    const averageFoodScore = this.average(
      ratingPayments.map((payment) => payment.rating?.foodScore ?? 0),
    );
    const averageServiceScore = this.average(
      ratingPayments.map((payment) => payment.rating?.serviceScore ?? 0),
    );
    const byDate = this.bucketPayments(
      payments.map((payment) => ({
        label: this.localDateKey(payment.paidAt ?? payment.createdAt),
        totalAmount: payment.totalAmount,
        discountAmount: payment.discountAmount,
      })),
    );
    const byPaymentMethod = this.bucketPayments(
      payments.map((payment) => ({
        label: payment.paymentMethod?.name ?? 'Unknown',
        totalAmount: payment.totalAmount,
        discountAmount: payment.discountAmount,
      })),
    );

    return {
      range: this.serializeRange(range),
      totals: {
        totalRevenue: this.money(totalRevenue),
        paymentCount: payments.length,
        averageCheck: this.money(payments.length ? totalRevenue.div(payments.length) : zero),
        discountAmount: this.money(discountAmount),
        voucherDiscountAmount: this.money(voucherDiscountAmount),
        manualDiscountAmount: this.money(manualDiscountAmount),
        vatAmount: this.money(vatAmount),
        serviceChargeAmount: this.money(serviceChargeAmount),
        averageFoodScore,
        averageServiceScore,
      },
      byDate,
      byPaymentMethod,
    };
  }

  private async buildMenuReport(range: ReportRange) {
    const [activeMenuItems, soldItems] = await Promise.all([
      this.prisma.menuItem.findMany({
        where: {
          isActive: true,
        },
        include: {
          category: true,
        },
        orderBy: {
          name: 'asc',
        },
      }),
      this.prisma.orderItem.findMany({
        where: {
          status: {
            not: OrderItemStatus.VOID,
          },
          order: {
            status: {
              not: OrderStatus.CANCELLED,
            },
            tableSession: {
              payment: {
                is: {
                  status: PaymentStatus.PAID,
                  paidAt: this.createdAtFilter(range),
                },
              },
            },
          },
        },
        include: {
          menuItem: {
            include: {
              category: true,
            },
          },
        },
      }),
    ]);
    const stats = new Map<
      number,
      {
        menuItemId: number;
        sku: string;
        name: string;
        categoryName: string;
        quantitySold: number;
        revenueAmount: Prisma.Decimal;
      }
    >();

    for (const item of activeMenuItems) {
      stats.set(item.id, {
        menuItemId: item.id,
        sku: item.sku,
        name: item.name,
        categoryName: item.category.name,
        quantitySold: 0,
        revenueAmount: zero,
      });
    }

    for (const item of soldItems) {
      const current = stats.get(item.menuItemId) ?? {
        menuItemId: item.menuItemId,
        sku: item.menuItem.sku,
        name: item.menuItem.name,
        categoryName: item.menuItem.category.name,
        quantitySold: 0,
        revenueAmount: zero,
      };

      current.quantitySold += item.quantity;
      current.revenueAmount = current.revenueAmount.plus(item.unitPrice.mul(item.quantity));
      stats.set(item.menuItemId, current);
    }

    const ranked = [...stats.values()].map((item) => ({
      ...item,
      revenueAmount: this.money(item.revenueAmount),
    }));
    const topSelling = [...ranked]
      .sort(
        (left, right) =>
          right.quantitySold - left.quantitySold ||
          Number(right.revenueAmount) - Number(left.revenueAmount),
      )
      .slice(0, 10);
    const slowMoving = [...ranked]
      .sort(
        (left, right) =>
          left.quantitySold - right.quantitySold ||
          Number(left.revenueAmount) - Number(right.revenueAmount),
      )
      .slice(0, 10);
    const totalRevenue = soldItems.reduce(
      (sum, item) => sum.plus(item.unitPrice.mul(item.quantity)),
      zero,
    );

    return {
      range: this.serializeRange(range),
      totals: {
        activeMenuItemCount: activeMenuItems.length,
        soldQuantity: soldItems.reduce((sum, item) => sum + item.quantity, 0),
        menuRevenueAmount: this.money(totalRevenue),
      },
      topSelling,
      slowMoving,
    };
  }

  private async buildVoucherReport(range: ReportRange) {
    const vouchers = await this.prisma.voucher.findMany({
      include: {
        paymentVouchers: {
          where: {
            payment: {
              status: PaymentStatus.PAID,
              paidAt: this.createdAtFilter(range),
            },
          },
          include: {
            payment: true,
          },
        },
      },
      orderBy: {
        code: 'asc',
      },
    });
    const rows = vouchers.map((voucher) => {
      const discountAmount = voucher.paymentVouchers.reduce(
        (sum, entry) => sum.plus(entry.discountAmount),
        zero,
      );
      const attributedRevenueAmount = voucher.paymentVouchers.reduce(
        (sum, entry) => sum.plus(entry.payment.totalAmount),
        zero,
      );

      return {
        id: voucher.id,
        code: voucher.code,
        name: voucher.name,
        type: voucher.type,
        value: this.money(voucher.value),
        usageLimit: voucher.usageLimit,
        usedCount: voucher.usedCount,
        redemptionCount: voucher.paymentVouchers.length,
        discountAmount: this.money(discountAmount),
        attributedRevenueAmount: this.money(attributedRevenueAmount),
        isActive: voucher.isActive,
      };
    });
    const discountAmount = rows.reduce((sum, row) => sum.plus(row.discountAmount), zero);
    const attributedRevenueAmount = rows.reduce(
      (sum, row) => sum.plus(row.attributedRevenueAmount),
      zero,
    );

    return {
      range: this.serializeRange(range),
      totals: {
        voucherCount: rows.length,
        redemptionCount: rows.reduce((sum, row) => sum + row.redemptionCount, 0),
        discountAmount: this.money(discountAmount),
        attributedRevenueAmount: this.money(attributedRevenueAmount),
      },
      rows,
    };
  }

  private async buildVoidReport(range: ReportRange) {
    const items = await this.prisma.orderItem.findMany({
      where: {
        status: OrderItemStatus.VOID,
        voidedAt: this.createdAtFilter(range),
      },
      include: {
        menuItem: true,
        voidedBy: {
          include: {
            role: true,
          },
        },
        order: {
          include: {
            tableSession: {
              include: {
                tables: {
                  include: {
                    table: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: {
        voidedAt: 'desc',
      },
    });
    const records = items.map((item) => ({
      id: item.id,
      menuItemId: item.menuItemId,
      menuItemName: item.menuItem.name,
      quantity: item.quantity,
      estimatedLossAmount: this.money(item.unitPrice.mul(item.quantity)),
      reason: item.voidReason,
      voidedAt: item.voidedAt,
      actor: item.voidedBy
        ? {
            id: item.voidedBy.id,
            username: item.voidedBy.username,
            displayName: item.voidedBy.displayName,
            role: item.voidedBy.role,
          }
        : null,
      tableDisplayName: this.tableDisplayName(item.order.tableSession.tables),
    }));
    const byActor = this.bucketStrings(
      records.map((record) => ({
        label: record.actor?.displayName ?? 'Unknown',
        amount: record.estimatedLossAmount,
      })),
    );
    const byMenuItem = this.bucketStrings(
      records.map((record) => ({
        label: record.menuItemName,
        amount: record.estimatedLossAmount,
      })),
    );
    const estimatedLossAmount = records.reduce(
      (sum, record) => sum.plus(record.estimatedLossAmount),
      zero,
    );

    return {
      range: this.serializeRange(range),
      totals: {
        voidCount: records.length,
        estimatedLossAmount: this.money(estimatedLossAmount),
        auditedVoidCount: records.filter((record) => record.reason && record.actor).length,
      },
      byActor,
      byMenuItem,
      recent: records.slice(0, 25),
    };
  }

  private async buildEmployeeStats() {
    const employees = await this.prisma.employee.findMany({
      include: {
        role: true,
      },
    });
    const byRole = new Map<string, { role: string; activeCount: number; inactiveCount: number }>();

    for (const employee of employees) {
      const current = byRole.get(employee.role.code) ?? {
        role: employee.role.code,
        activeCount: 0,
        inactiveCount: 0,
      };

      if (employee.isActive) {
        current.activeCount += 1;
      } else {
        current.inactiveCount += 1;
      }
      byRole.set(employee.role.code, current);
    }

    return {
      activeCount: employees.filter((employee) => employee.isActive).length,
      inactiveCount: employees.filter((employee) => !employee.isActive).length,
      byRole: [...byRole.values()],
    };
  }

  private async countLowStockIngredients() {
    const ingredients = await this.prisma.ingredient.findMany({
      select: {
        currentStock: true,
        lowStockThreshold: true,
      },
    });

    return ingredients.filter((ingredient) =>
      ingredient.currentStock.lte(ingredient.lowStockThreshold),
    ).length;
  }

  private bucketPayments(
    entries: Array<{ label: string; totalAmount: Prisma.Decimal; discountAmount: Prisma.Decimal }>,
  ) {
    const buckets = new Map<string, AmountBucket>();

    for (const entry of entries) {
      const current = buckets.get(entry.label) ?? {
        label: entry.label,
        totalAmount: zero,
        paymentCount: 0,
        discountAmount: zero,
      };

      current.totalAmount = current.totalAmount.plus(entry.totalAmount);
      current.discountAmount = current.discountAmount.plus(entry.discountAmount);
      current.paymentCount += 1;
      buckets.set(entry.label, current);
    }

    return [...buckets.values()].map((bucket) => ({
      label: bucket.label,
      totalAmount: this.money(bucket.totalAmount),
      paymentCount: bucket.paymentCount,
      discountAmount: this.money(bucket.discountAmount),
    }));
  }

  private bucketStrings(entries: Array<{ label: string; amount: string }>) {
    const buckets = new Map<string, { label: string; count: number; amount: Prisma.Decimal }>();

    for (const entry of entries) {
      const current = buckets.get(entry.label) ?? {
        label: entry.label,
        count: 0,
        amount: zero,
      };

      current.count += 1;
      current.amount = current.amount.plus(entry.amount);
      buckets.set(entry.label, current);
    }

    return [...buckets.values()]
      .map((bucket) => ({
        label: bucket.label,
        count: bucket.count,
        amount: this.money(bucket.amount),
      }))
      .sort(
        (left, right) => right.count - left.count || Number(right.amount) - Number(left.amount),
      );
  }

  private resolveRange(input: ReportQueryDto): ReportRange {
    const to = input.to ? new Date(input.to) : new Date();
    const from = input.from ? new Date(input.from) : new Date(to.getTime() - 30 * dayMs);

    return { from, to };
  }

  private createdAtFilter(range: ReportRange) {
    return {
      gte: range.from,
      lte: range.to,
    };
  }

  private serializeRange(range: ReportRange) {
    return {
      from: range.from.toISOString(),
      to: range.to.toISOString(),
    };
  }

  private average(values: number[]) {
    if (!values.length) {
      return 0;
    }

    return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
  }

  private money(value: Prisma.Decimal.Value) {
    return new Prisma.Decimal(value).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toString();
  }

  private localDateKey(date: Date) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Saigon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }

  private tableDisplayName(tables: Array<{ table: { number: string } }>) {
    return tables
      .map((entry) => entry.table.number)
      .sort((left, right) => left.localeCompare(right, 'vi', { numeric: true }))
      .join('+');
  }
}
