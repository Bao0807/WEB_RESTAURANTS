import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DemoUser, UserRole } from '@restaurant/shared';

import { DemoLoginDto } from './dto/demo-login.dto';

const demoUsers: DemoUser[] = [
  {
    id: 'demo-admin',
    username: 'admin',
    displayName: 'Quản lý demo',
    role: UserRole.ADMIN,
  },
  {
    id: 'demo-cashier',
    username: 'cashier',
    displayName: 'Nhân viên demo',
    role: UserRole.CASHIER,
  },
  {
    id: 'demo-waiter',
    username: 'waiter',
    displayName: 'Phục vụ demo',
    role: UserRole.WAITER,
  },
  {
    id: 'demo-kitchen',
    username: 'kitchen',
    displayName: 'Bếp demo',
    role: UserRole.KITCHEN,
  },
];

@Injectable()
export class AuthService {
  constructor(@Inject(JwtService) private readonly jwtService: JwtService) {}

  getDemoUsers() {
    return demoUsers;
  }

  demoLogin(input: DemoLoginDto) {
    const selected =
      demoUsers.find((user) => input.username && user.username === input.username) ??
      demoUsers.find((user) => user.role === (input.role ?? UserRole.CASHIER));

    if (!selected) {
      throw new NotFoundException('Demo user not found for the requested role.');
    }

    const accessToken = this.jwtService.sign({
      sub: selected.id,
      username: selected.username,
      role: selected.role,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: '8h',
      user: selected,
    };
  }
}
