import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AdminActorDto } from './dto/admin-actor.dto';

export type ResolvedActor = Prisma.EmployeeGetPayload<{ include: { role: true } }>;

@Injectable()
export class AccessService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  requireAdmin(input: AdminActorDto) {
    return this.requireRoles(input, [UserRole.ADMIN]);
  }

  async requireRoles(input: AdminActorDto, allowedRoles: UserRole[]) {
    const actor = await this.resolveActor(input);

    if (!actor) {
      throw new BadRequestException('A valid employee actor is required for this action.');
    }
    if (!actor.isActive) {
      throw new ForbiddenException('Inactive employees cannot perform this action.');
    }
    if (!allowedRoles.includes(actor.role.code)) {
      throw new ForbiddenException('Employee role is not allowed to perform this action.');
    }

    return actor;
  }

  private resolveActor(input: AdminActorDto) {
    if (input.employeeId !== undefined) {
      return this.prisma.employee.findUnique({
        where: { id: input.employeeId },
        include: { role: true }
      });
    }

    const username = input.actorUsername?.trim();
    if (!username) {
      return Promise.resolve(null);
    }

    return this.prisma.employee.findUnique({
      where: { username },
      include: { role: true }
    });
  }
}
