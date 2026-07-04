import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { EmployeesService } from '../src/employees/employees.service';

describe('EmployeesService', () => {
  it('rejects a blank username after trimming', async () => {
    const service = new EmployeesService(
      {
        employee: {
          findUnique: vi.fn()
        }
      } as any,
      {
        requireAdmin: vi.fn().mockResolvedValue({ id: 1 })
      } as any
    );

    await expect(
      service.createEmployee({
        actorUsername: 'admin',
        username: '   ',
        displayName: 'Nhân viên mới',
        role: UserRole.WAITER,
        password: '123456'
      })
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks an admin from deactivating their own account', async () => {
    const prisma = {
      employee: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          username: 'admin',
          displayName: 'Quản lý',
          phone: null,
          isActive: true,
          role: {
            id: 1,
            code: UserRole.ADMIN
          },
          createdAt: new Date('2026-07-04T10:00:00.000Z'),
          updatedAt: new Date('2026-07-04T10:00:00.000Z')
        }),
        count: vi.fn(),
        update: vi.fn()
      },
      $transaction: vi.fn()
    };
    const service = new EmployeesService(
      prisma as any,
      {
        requireAdmin: vi.fn().mockResolvedValue({ id: 1 })
      } as any
    );

    await expect(
      service.setEmployeeStatus(1, {
        actorUsername: 'admin',
        isActive: false,
        reason: 'Kiểm thử khóa tài khoản'
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
