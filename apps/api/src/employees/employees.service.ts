import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { AuditAction, Prisma, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

import { AccessService } from '../access/access.service';
import { AdminActorDto } from '../access/dto/admin-actor.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { SetEmployeeStatusDto } from './dto/set-employee-status.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';

const employeeInclude = {
  role: true
} satisfies Prisma.EmployeeInclude;

type EmployeeRecord = Prisma.EmployeeGetPayload<{ include: typeof employeeInclude }>;

@Injectable()
export class EmployeesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccessService) private readonly access: AccessService
  ) {}

  async listRoles(input: AdminActorDto) {
    await this.access.requireAdmin(input);

    return this.prisma.role.findMany({
      orderBy: {
        id: 'asc'
      }
    });
  }

  async listEmployees(input: AdminActorDto) {
    await this.access.requireAdmin(input);

    const employees = await this.prisma.employee.findMany({
      include: employeeInclude,
      orderBy: [{ isActive: 'desc' }, { roleId: 'asc' }, { displayName: 'asc' }]
    });

    return employees.map((employee) => this.toPublicEmployee(employee));
  }

  async createEmployee(input: CreateEmployeeDto) {
    const actor = await this.access.requireAdmin(input);
    const username = this.normalizeUsername(input.username);
    const displayName = this.normalizeDisplayName(input.displayName);
    const role = await this.findRole(input.role);
    const existing = await this.prisma.employee.findUnique({
      where: { username }
    });

    if (existing) {
      throw new ConflictException('Employee username already exists.');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const employee = await this.prisma.$transaction(async (tx) => {
      const created = await tx.employee.create({
        data: {
          username,
          displayName,
          phone: input.phone?.trim() || null,
          passwordHash,
          roleId: role.id
        },
        include: employeeInclude
      });

      await tx.auditLog.create({
        data: {
          action: AuditAction.EMPLOYEE_CREATED,
          entityType: 'Employee',
          entityId: String(created.id),
          actorId: actor.id,
          reason: input.reason?.trim() || 'Created employee account.',
          after: this.employeeSnapshot(created)
        }
      });

      return created;
    });

    return this.toPublicEmployee(employee);
  }

  async updateEmployee(id: number, input: UpdateEmployeeDto) {
    const actor = await this.access.requireAdmin(input);
    const existing = await this.findEmployee(id);
    const nextRole = input.role ? await this.findRole(input.role) : existing.role;
    const nextIsActive = input.isActive ?? existing.isActive;
    const nextUsername = input.username ? this.normalizeUsername(input.username) : existing.username;
    const nextDisplayName =
      input.displayName === undefined ? undefined : this.normalizeDisplayName(input.displayName);

    await this.ensureUsernameAvailable(nextUsername, id);
    await this.ensureCanChangeAdmin(actor.id, existing, nextRole.code, nextIsActive);

    const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : undefined;
    const updated = await this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.update({
        where: { id },
        data: {
          username: nextUsername,
          displayName: nextDisplayName,
          phone: input.phone === undefined ? undefined : input.phone.trim() || null,
          roleId: nextRole.id,
          passwordHash,
          isActive: nextIsActive
        },
        include: employeeInclude
      });

      await tx.auditLog.create({
        data: {
          action: AuditAction.EMPLOYEE_UPDATED,
          entityType: 'Employee',
          entityId: String(id),
          actorId: actor.id,
          reason: input.reason?.trim() || 'Updated employee account.',
          before: this.employeeSnapshot(existing),
          after: this.employeeSnapshot(employee)
        }
      });

      return employee;
    });

    return this.toPublicEmployee(updated);
  }

  async setEmployeeStatus(id: number, input: SetEmployeeStatusDto) {
    const actor = await this.access.requireAdmin(input);
    const existing = await this.findEmployee(id);

    await this.ensureCanChangeAdmin(actor.id, existing, existing.role.code, input.isActive);

    const updated = await this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.update({
        where: { id },
        data: {
          isActive: input.isActive
        },
        include: employeeInclude
      });

      await tx.auditLog.create({
        data: {
          action: AuditAction.EMPLOYEE_STATUS_CHANGED,
          entityType: 'Employee',
          entityId: String(id),
          actorId: actor.id,
          reason: input.referenceCode ? `${input.reason.trim()} (${input.referenceCode.trim()})` : input.reason.trim(),
          before: this.employeeSnapshot(existing),
          after: this.employeeSnapshot(employee)
        }
      });

      return employee;
    });

    return this.toPublicEmployee(updated);
  }

  private async findEmployee(id: number) {
    const employee = await this.prisma.employee.findUnique({
      where: { id },
      include: employeeInclude
    });

    if (!employee) {
      throw new NotFoundException('Employee not found.');
    }

    return employee;
  }

  private async findRole(code: UserRole) {
    const role = await this.prisma.role.findUnique({
      where: { code }
    });

    if (!role) {
      throw new BadRequestException('Employee role does not exist. Run seed before managing employees.');
    }

    return role;
  }

  private async ensureUsernameAvailable(username: string, currentEmployeeId: number) {
    const existing = await this.prisma.employee.findUnique({
      where: { username }
    });

    if (existing && existing.id !== currentEmployeeId) {
      throw new ConflictException('Employee username already exists.');
    }
  }

  private async ensureCanChangeAdmin(
    actorId: number,
    existing: EmployeeRecord,
    nextRole: UserRole,
    nextIsActive: boolean
  ) {
    if (existing.id === actorId && (!nextIsActive || nextRole !== UserRole.ADMIN)) {
      throw new ForbiddenException('The acting admin cannot deactivate or demote their own account.');
    }

    const removesAdmin = existing.role.code === UserRole.ADMIN && (!nextIsActive || nextRole !== UserRole.ADMIN);
    if (!removesAdmin) {
      return;
    }

    const otherActiveAdmins = await this.prisma.employee.count({
      where: {
        id: {
          not: existing.id
        },
        isActive: true,
        role: {
          code: UserRole.ADMIN
        }
      }
    });

    if (!otherActiveAdmins) {
      throw new ForbiddenException('At least one active admin account must remain.');
    }
  }

  private normalizeUsername(username: string) {
    const normalized = username.trim().toLowerCase();

    if (!normalized) {
      throw new BadRequestException('Employee username is required.');
    }

    return normalized;
  }

  private normalizeDisplayName(displayName: string) {
    const normalized = displayName.trim();

    if (!normalized) {
      throw new BadRequestException('Employee display name is required.');
    }

    return normalized;
  }

  private toPublicEmployee(employee: EmployeeRecord) {
    const { passwordHash: _passwordHash, ...publicEmployee } = employee;

    return publicEmployee;
  }

  private employeeSnapshot(employee: EmployeeRecord): Prisma.InputJsonValue {
    return {
      id: employee.id,
      username: employee.username,
      displayName: employee.displayName,
      phone: employee.phone,
      isActive: employee.isActive,
      role: employee.role.code,
      createdAt: employee.createdAt.toISOString(),
      updatedAt: employee.updatedAt.toISOString()
    };
  }
}
