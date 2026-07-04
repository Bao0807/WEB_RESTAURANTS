import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  AuditAction,
  MembershipTier,
  Prisma,
  ReservationStatus,
  TableSessionStatus,
  TableStatus,
  UserRole,
} from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ListReservationsDto } from './dto/list-reservations.dto';
import { MarkNoShowsDto } from './dto/mark-no-shows.dto';
import { SeatReservationDto } from './dto/seat-reservation.dto';
import { UpdateReservationStatusDto } from './dto/update-reservation-status.dto';

const reservationInclude = {
  customer: true,
  table: true,
  tableSession: {
    include: {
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
    },
  },
} satisfies Prisma.ReservationInclude;

type ReservationRecord = Prisma.ReservationGetPayload<{ include: typeof reservationInclude }>;
type ReservationTx = Prisma.TransactionClient;
type AuditRecord = Prisma.AuditLogGetPayload<object>;

const reservationActorRoles = [UserRole.ADMIN, UserRole.CASHIER, UserRole.WAITER];
const seatableReservationStatuses: ReservationStatus[] = [
  ReservationStatus.REQUESTED,
  ReservationStatus.CONFIRMED,
];
const vipMembershipTiers: MembershipTier[] = [MembershipTier.GOLD, MembershipTier.PLATINUM];

@Injectable()
export class ReservationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway,
  ) {}

  async listReservations(input: ListReservationsDto) {
    await this.access.requireRoles(input, reservationActorRoles);

    return this.prisma.reservation.findMany({
      where: {
        status: input.status,
      },
      include: reservationInclude,
      orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
    });
  }

  async createReservation(input: CreateReservationDto) {
    const actor = await this.access.requireRoles(input, reservationActorRoles);
    const requestedAt = this.parseDate(input.requestedAt, 'requestedAt');

    const result = await this.prisma.$transaction(async (tx) => {
      if (input.tableId) {
        await this.ensureTableExists(tx, input.tableId);
      }

      const customerId = await this.resolveCustomer(tx, input);
      const reservation = await tx.reservation.create({
        data: {
          code: this.createReservationCode(),
          status: ReservationStatus.CONFIRMED,
          customerId,
          tableId: input.tableId,
          partySize: input.partySize,
          requestedAt,
          depositAmount: input.depositAmount ?? 0,
          depositPaid: input.depositPaid ?? false,
          notes: input.notes?.trim() || null,
        },
        include: reservationInclude,
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.RESERVATION_CREATED,
          entityType: 'Reservation',
          entityId: String(reservation.id),
          actorId: actor.id,
          reason: 'Created reservation.',
          after: this.reservationSnapshot(reservation),
        },
      });

      return { audit, reservation };
    });

    this.emitAudit(result.audit);

    return result.reservation;
  }

  async updateStatus(id: number, input: UpdateReservationStatusDto) {
    const actor = await this.access.requireRoles(input, reservationActorRoles);
    if (input.status === ReservationStatus.SEATED) {
      throw new BadRequestException('Use the seat reservation action to create a table session.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await this.findReservation(tx, id);
      if (existing.status === ReservationStatus.SEATED) {
        throw new BadRequestException('Seated reservations cannot be moved through this endpoint.');
      }

      const updated = await tx.reservation.update({
        where: { id },
        data: this.statusUpdateData(input.status),
        include: reservationInclude,
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.RESERVATION_STATUS_CHANGED,
          entityType: 'Reservation',
          entityId: String(id),
          actorId: actor.id,
          reason: input.reason?.trim() || `Reservation status changed to ${input.status}.`,
          before: this.reservationSnapshot(existing),
          after: this.reservationSnapshot(updated),
        },
      });

      return { audit, reservation: updated };
    });

    this.emitAudit(result.audit);

    return result.reservation;
  }

  async seatReservation(id: number, input: SeatReservationDto) {
    const actor = await this.access.requireRoles(input, reservationActorRoles);

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await this.findReservation(tx, id);
      if (!seatableReservationStatuses.includes(existing.status)) {
        throw new BadRequestException('Only requested or confirmed reservations can be seated.');
      }

      const tableId = input.tableId ?? existing.tableId;
      if (!tableId) {
        throw new BadRequestException('A table is required before seating a reservation.');
      }

      const table = await tx.diningTable.findUnique({
        where: { id: tableId },
        include: {
          sessions: {
            where: {
              tableSession: {
                status: TableSessionStatus.OPEN,
              },
            },
          },
        },
      });

      if (!table) {
        throw new NotFoundException('Dining table not found.');
      }
      if (table.status !== TableStatus.AVAILABLE || table.sessions.length) {
        throw new BadRequestException('Selected table is not available.');
      }

      const tableSession = await tx.tableSession.create({
        data: {
          guestCount: input.guestCount ?? existing.partySize,
          customerId: existing.customerId,
          isVip: vipMembershipTiers.includes(existing.customer.membershipTier),
          tables: {
            create: [{ tableId }],
          },
        },
      });

      await tx.diningTable.update({
        where: { id: tableId },
        data: { status: TableStatus.OCCUPIED },
      });

      const updated = await tx.reservation.update({
        where: { id },
        data: {
          status: ReservationStatus.SEATED,
          tableId,
          tableSessionId: tableSession.id,
          seatedAt: new Date(),
        },
        include: reservationInclude,
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.RESERVATION_STATUS_CHANGED,
          entityType: 'Reservation',
          entityId: String(id),
          actorId: actor.id,
          reason: 'Seated reservation and opened table session.',
          before: this.reservationSnapshot(existing),
          after: this.reservationSnapshot(updated),
        },
      });

      return { audit, reservation: updated, tableId };
    });

    this.realtime.emitEvent(RealtimeEvent.TableUpdated, {
      tableId: result.tableId,
      status: TableStatus.OCCUPIED,
    });
    this.emitAudit(result.audit);

    return result.reservation;
  }

  async markNoShows(input: MarkNoShowsDto) {
    const actor = await this.access.requireRoles(input, reservationActorRoles);
    const cutoff = new Date(Date.now() - (input.graceMinutes ?? 20) * 60 * 1000);

    const result = await this.prisma.$transaction(async (tx) => {
      const reservations = await tx.reservation.findMany({
        where: {
          status: {
            in: [ReservationStatus.REQUESTED, ReservationStatus.CONFIRMED],
          },
          requestedAt: {
            lt: cutoff,
          },
        },
        include: reservationInclude,
        orderBy: {
          requestedAt: 'asc',
        },
      });
      const updatedReservations: ReservationRecord[] = [];
      const audits: AuditRecord[] = [];

      for (const reservation of reservations) {
        const updated = await tx.reservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.NO_SHOW,
            noShowAt: new Date(),
          },
          include: reservationInclude,
        });
        const audit = await tx.auditLog.create({
          data: {
            action: AuditAction.RESERVATION_STATUS_CHANGED,
            entityType: 'Reservation',
            entityId: String(reservation.id),
            actorId: actor.id,
            reason: `Marked no-show after ${input.graceMinutes ?? 20} minutes grace.`,
            before: this.reservationSnapshot(reservation),
            after: this.reservationSnapshot(updated),
          },
        });

        updatedReservations.push(updated);
        audits.push(audit);
      }

      return {
        count: updatedReservations.length,
        reservations: updatedReservations,
        audits,
      };
    });

    result.audits.forEach((audit) => this.emitAudit(audit));

    return {
      count: result.count,
      reservations: result.reservations,
    };
  }

  private async findReservation(tx: ReservationTx, id: number) {
    const reservation = await tx.reservation.findUnique({
      where: { id },
      include: reservationInclude,
    });

    if (!reservation) {
      throw new NotFoundException('Reservation not found.');
    }

    return reservation;
  }

  private async resolveCustomer(tx: ReservationTx, input: CreateReservationDto) {
    if (input.customerId) {
      const customer = await tx.customer.findUnique({
        where: { id: input.customerId },
      });

      if (!customer) {
        throw new NotFoundException('Customer not found.');
      }

      return customer.id;
    }

    const displayName = input.customerName?.trim() || null;
    const phone = input.phone?.trim() || null;
    const email = input.email?.trim() || null;

    if (!displayName && !phone && !email) {
      throw new BadRequestException(
        'Reservation requires customer name, phone, email, or customerId.',
      );
    }

    const data = {
      displayName,
      phone,
      email,
      isMember: false,
    };

    if (phone) {
      const customer = await tx.customer.upsert({
        where: { phone },
        update: {
          displayName: displayName ?? undefined,
          email: email ?? undefined,
        },
        create: data,
      });

      return customer.id;
    }
    if (email) {
      const customer = await tx.customer.upsert({
        where: { email },
        update: {
          displayName: displayName ?? undefined,
          phone: phone ?? undefined,
        },
        create: data,
      });

      return customer.id;
    }

    const customer = await tx.customer.create({
      data,
    });

    return customer.id;
  }

  private async ensureTableExists(tx: ReservationTx, tableId: number) {
    const table = await tx.diningTable.findUnique({
      where: { id: tableId },
    });

    if (!table) {
      throw new NotFoundException('Dining table not found.');
    }
  }

  private parseDate(value: string, field: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`${field} is not a valid date.`);
    }

    return date;
  }

  private statusUpdateData(status: ReservationStatus): Prisma.ReservationUpdateInput {
    const now = new Date();

    if (status === ReservationStatus.CANCELLED) {
      return { status, cancelledAt: now };
    }
    if (status === ReservationStatus.NO_SHOW) {
      return { status, noShowAt: now };
    }

    return {
      status,
      cancelledAt: null,
      noShowAt: null,
    };
  }

  private reservationSnapshot(reservation: ReservationRecord): Prisma.InputJsonValue {
    return {
      id: reservation.id,
      code: reservation.code,
      status: reservation.status,
      customerId: reservation.customerId,
      tableId: reservation.tableId,
      tableSessionId: reservation.tableSessionId,
      partySize: reservation.partySize,
      requestedAt: reservation.requestedAt.toISOString(),
      seatedAt: reservation.seatedAt?.toISOString() ?? null,
      cancelledAt: reservation.cancelledAt?.toISOString() ?? null,
      noShowAt: reservation.noShowAt?.toISOString() ?? null,
      depositAmount: reservation.depositAmount.toString(),
      depositPaid: reservation.depositPaid,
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

  private createReservationCode() {
    const date = new Date();
    const datePart = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(
      date.getUTCDate(),
    ).padStart(2, '0')}`;

    return `RSV-${datePart}-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      Math.random() * 999,
    )
      .toString()
      .padStart(3, '0')}`;
  }
}
