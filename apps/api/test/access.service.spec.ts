import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { AccessService } from '../src/access/access.service';

describe('AccessService', () => {
  it('blocks a non-admin actor from admin actions', async () => {
    const prisma = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 3,
          username: 'waiter',
          isActive: true,
          role: {
            code: UserRole.WAITER
          }
        })
      }
    };
    const service = new AccessService(prisma as any);

    await expect(service.requireAdmin({ actorUsername: 'waiter' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires an actor for protected actions', async () => {
    const prisma = {
      employee: {
        findUnique: vi.fn()
      }
    };
    const service = new AccessService(prisma as any);

    await expect(service.requireAdmin({})).rejects.toBeInstanceOf(BadRequestException);
  });
});
