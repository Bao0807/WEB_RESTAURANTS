import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, Prisma, PrintJobStatus, UserRole } from '@prisma/client';
import { RealtimeEvent } from '@restaurant/shared';

import { AccessService } from '../access/access.service';
import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreatePrintJobDto } from './dto/create-print-job.dto';
import { FailPrintJobDto } from './dto/fail-print-job.dto';
import { ListPrintJobsDto } from './dto/list-print-jobs.dto';

const printJobInclude = {
  createdBy: {
    include: {
      role: true,
    },
  },
} satisfies Prisma.PrintJobInclude;

type PrintJobRecord = Prisma.PrintJobGetPayload<{ include: typeof printJobInclude }>;
type AuditRecord = Prisma.AuditLogGetPayload<object>;

const printActorRoles = [UserRole.ADMIN, UserRole.CASHIER, UserRole.KITCHEN];

@Injectable()
export class PrintJobsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(RealtimeGateway) private readonly realtime: RealtimeGateway,
  ) {}

  async listJobs(input: ListPrintJobsDto) {
    await this.access.requireRoles(input, printActorRoles);

    return this.prisma.printJob.findMany({
      where: {
        status: input.status,
      },
      include: printJobInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  async createJob(input: CreatePrintJobDto) {
    const actor = await this.access.requireRoles(input, printActorRoles);

    const result = await this.prisma.$transaction(async (tx) => {
      const printJob = await tx.printJob.create({
        data: {
          code: this.createPrintCode(),
          type: input.type,
          status: PrintJobStatus.QUEUED,
          target: input.target.trim(),
          payload: input.payload as Prisma.InputJsonValue,
          createdById: actor.id,
        },
        include: printJobInclude,
      });
      const audit = await tx.auditLog.create({
        data: {
          action: AuditAction.PRINT_JOB_CREATED,
          entityType: 'PrintJob',
          entityId: String(printJob.id),
          actorId: actor.id,
          reason: input.reason?.trim() || 'Created mock print job.',
          after: this.printJobSnapshot(printJob),
        },
      });

      return { audit, printJob };
    });

    this.emitAudit(result.audit);

    return result.printJob;
  }

  async markPrinted(id: number, input: AdminActorDto) {
    await this.access.requireRoles(input, printActorRoles);
    await this.ensureQueued(id);

    return this.prisma.printJob.update({
      where: { id },
      data: {
        status: PrintJobStatus.PRINTED,
        printedAt: new Date(),
        error: null,
      },
      include: printJobInclude,
    });
  }

  async failJob(id: number, input: FailPrintJobDto) {
    await this.access.requireRoles(input, printActorRoles);
    await this.ensureQueued(id);

    return this.prisma.printJob.update({
      where: { id },
      data: {
        status: PrintJobStatus.FAILED,
        error: input.error.trim(),
      },
      include: printJobInclude,
    });
  }

  private async ensureQueued(id: number) {
    const printJob = await this.prisma.printJob.findUnique({
      where: { id },
    });

    if (!printJob) {
      throw new NotFoundException('Print job not found.');
    }
    if (printJob.status !== PrintJobStatus.QUEUED) {
      throw new BadRequestException('Only queued print jobs can change state.');
    }
  }

  private printJobSnapshot(printJob: PrintJobRecord): Prisma.InputJsonValue {
    return {
      id: printJob.id,
      code: printJob.code,
      type: printJob.type,
      status: printJob.status,
      target: printJob.target,
      createdById: printJob.createdById,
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

  private createPrintCode() {
    return `PRN-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 999)
      .toString()
      .padStart(3, '0')}`;
  }
}
