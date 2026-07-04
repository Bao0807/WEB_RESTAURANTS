import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    process.env.DATABASE_URL ??=
      'mysql://restaurant_app:restaurant_app_password@127.0.0.1:3306/restaurant_db';
    super();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
