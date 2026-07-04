import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto';

@Injectable()
export class AuditService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService
  ) {}

  async listLogs(input: ListAuditLogsDto) {
    await this.access.requireAdmin(input);

    const where: Prisma.AuditLogWhereInput = {
      action: input.action,
      entityType: input.entityType?.trim() || undefined,
      createdAt:
        input.from || input.to
          ? {
              gte: input.from ? new Date(input.from) : undefined,
              lte: input.to ? new Date(input.to) : undefined
            }
          : undefined
    };

    const logs = await this.prisma.auditLog.findMany({
      where,
      include: {
        actor: {
          include: {
            role: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: input.take ?? 50
    });

    return logs.map((log) => ({
      ...log,
      actor: {
        id: log.actor.id,
        username: log.actor.username,
        displayName: log.actor.displayName,
        role: log.actor.role
      }
    }));
  }
}
