import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, MembershipTier, Prisma, UserRole } from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ListCustomersDto } from './dto/list-customers.dto';
import { UpdateMembershipTierDto } from './dto/update-membership-tier.dto';

type CustomerRecord = Prisma.CustomerGetPayload<object>;
type AuditRecord = Prisma.AuditLogGetPayload<object>;

const membershipActorRoles = [UserRole.ADMIN, UserRole.CASHIER];

@Injectable()
export class MembershipService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway,
  ) {}

  async listCustomers(input: ListCustomersDto) {
    await this.access.requireRoles(input, membershipActorRoles);

    return this.prisma.customer.findMany({
      orderBy: [{ isMember: 'desc' }, { membershipTier: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
    });
  }

  async updateTier(id: number, input: UpdateMembershipTierDto) {
    const actor = await this.access.requireRoles(input, membershipActorRoles);
    const existing = await this.prisma.customer.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Customer not found.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.update({
        where: { id },
        data: {
          membershipTier: input.tier,
          isMember: input.tier !== MembershipTier.STANDARD,
          loyaltyPoints: input.loyaltyPoints,
        },
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.MEMBERSHIP_TIER_CHANGED,
          entityType: 'Customer',
          entityId: String(id),
          actorId: actor.id,
          reason: input.reason?.trim() || `Membership tier changed to ${input.tier}.`,
          before: this.customerSnapshot(existing),
          after: this.customerSnapshot(customer),
        },
      });

      return { audit, customer };
    });

    this.emitAudit(updated.audit);

    return updated.customer;
  }

  private customerSnapshot(customer: CustomerRecord): Prisma.InputJsonValue {
    return {
      id: customer.id,
      displayName: customer.displayName,
      phone: customer.phone,
      email: customer.email,
      isMember: customer.isMember,
      membershipTier: customer.membershipTier,
      loyaltyPoints: customer.loyaltyPoints,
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
