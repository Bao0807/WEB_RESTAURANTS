import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TableSessionStatus, TableStatus, TableTransferAction } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CreateTableDto } from './dto/create-table.dto';
import { OpenTableSessionDto } from './dto/open-table-session.dto';
import { TransferTableDto } from './dto/transfer-table.dto';
import { UnmergeTableDto } from './dto/unmerge-table.dto';

const sessionInclude = {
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
  orders: {
    include: {
      items: {
        include: {
          menuItem: true,
          modifiers: {
            include: {
              modifier: true,
            },
          },
        },
      },
    },
    orderBy: {
      createdAt: 'desc' as const,
    },
  },
};

@Injectable()
export class TablesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listTables() {
    const tables = await this.prisma.diningTable.findMany({
      orderBy: [{ area: 'asc' }, { number: 'asc' }],
      include: {
        sessions: {
          where: {
            tableSession: {
              status: TableSessionStatus.OPEN,
            },
          },
          include: {
            tableSession: {
              include: {
                tables: {
                  include: {
                    table: true,
                  },
                  orderBy: {
                    table: {
                      number: 'asc',
                    },
                  },
                },
                orders: {
                  include: {
                    items: {
                      include: {
                        menuItem: true,
                        modifiers: {
                          include: {
                            modifier: true,
                          },
                        },
                      },
                    },
                  },
                  orderBy: {
                    createdAt: 'desc',
                  },
                },
              },
            },
          },
        },
      },
    });

    return tables.map((table) => ({
      ...table,
      openSession: table.sessions.at(0)?.tableSession ?? null,
      sessions: undefined,
    }));
  }

  createTable(input: CreateTableDto) {
    return this.prisma.diningTable.create({
      data: {
        number: input.number.trim(),
        capacity: input.capacity,
        area: input.area?.trim() || null,
      },
    });
  }

  async getSession(id: number) {
    const session = await this.prisma.tableSession.findUnique({
      where: { id },
      include: sessionInclude,
    });

    if (!session) {
      throw new NotFoundException('Table session not found.');
    }

    return this.withDisplayName(session);
  }

  async openSession(input: OpenTableSessionDto) {
    const uniqueTableIds = [...new Set(input.tableIds)];

    return this.prisma.$transaction(async (tx) => {
      const tables = await tx.diningTable.findMany({
        where: {
          id: {
            in: uniqueTableIds,
          },
        },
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

      if (tables.length !== uniqueTableIds.length) {
        throw new BadRequestException('One or more tables do not exist.');
      }

      const occupied = tables.filter(
        (table) => table.status !== TableStatus.AVAILABLE || table.sessions.length,
      );
      if (occupied.length) {
        throw new BadRequestException(
          `Table ${occupied.map((table) => table.number).join(', ')} is not available.`,
        );
      }

      const session = await tx.tableSession.create({
        data: {
          guestCount: input.guestCount,
          isVip: input.isVip ?? false,
          tables: {
            create: uniqueTableIds.map((tableId) => ({ tableId })),
          },
        },
        include: sessionInclude,
      });

      await tx.diningTable.updateMany({
        where: {
          id: {
            in: uniqueTableIds,
          },
        },
        data: {
          status: TableStatus.OCCUPIED,
        },
      });

      return this.withDisplayName(session);
    });
  }

  async transferTable(sessionId: number, input: TransferTableDto) {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.tableSession.findUnique({
        where: { id: sessionId },
        include: {
          tables: true,
        },
      });

      if (!session || session.status !== TableSessionStatus.OPEN) {
        throw new BadRequestException('Only open sessions can transfer tables.');
      }

      if (!session.tables.some((entry) => entry.tableId === input.fromTableId)) {
        throw new BadRequestException('Source table is not part of this session.');
      }

      const target = await tx.diningTable.findUnique({
        where: { id: input.toTableId },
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

      if (!target || target.status !== TableStatus.AVAILABLE || target.sessions.length) {
        throw new BadRequestException('Target table is not available.');
      }

      await tx.sessionTable.delete({
        where: {
          tableSessionId_tableId: {
            tableSessionId: sessionId,
            tableId: input.fromTableId,
          },
        },
      });
      await tx.sessionTable.create({
        data: {
          tableSessionId: sessionId,
          tableId: input.toTableId,
        },
      });
      await tx.diningTable.update({
        where: { id: input.fromTableId },
        data: { status: TableStatus.AVAILABLE },
      });
      await tx.diningTable.update({
        where: { id: input.toTableId },
        data: { status: TableStatus.OCCUPIED },
      });

      const actorId = input.employeeId ?? (await this.resolveActorId(tx));
      if (actorId) {
        await tx.tableTransferLog.create({
          data: {
            tableSessionId: sessionId,
            fromTableId: input.fromTableId,
            toTableId: input.toTableId,
            action: TableTransferAction.TRANSFER,
            reason: input.reason,
            employeeId: actorId,
          },
        });
      }

      const updated = await tx.tableSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: sessionInclude,
      });

      return this.withDisplayName(updated);
    });
  }

  async unmergeTable(sessionId: number, input: UnmergeTableDto) {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.tableSession.findUnique({
        where: { id: sessionId },
        include: {
          tables: true,
        },
      });

      if (!session || session.status !== TableSessionStatus.OPEN) {
        throw new BadRequestException('Only open sessions can be unmerged.');
      }

      if (session.tables.length <= 1) {
        throw new BadRequestException('A single-table session cannot be unmerged.');
      }

      if (!session.tables.some((entry) => entry.tableId === input.tableId)) {
        throw new BadRequestException('Table is not part of this session.');
      }

      await tx.sessionTable.delete({
        where: {
          tableSessionId_tableId: {
            tableSessionId: sessionId,
            tableId: input.tableId,
          },
        },
      });
      await tx.diningTable.update({
        where: { id: input.tableId },
        data: { status: TableStatus.AVAILABLE },
      });

      const actorId = input.employeeId ?? (await this.resolveActorId(tx));
      if (actorId) {
        await tx.tableTransferLog.create({
          data: {
            tableSessionId: sessionId,
            fromTableId: input.tableId,
            action: TableTransferAction.UNMERGE,
            reason: input.reason,
            employeeId: actorId,
          },
        });
      }

      const updated = await tx.tableSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: sessionInclude,
      });

      return this.withDisplayName(updated);
    });
  }

  private async resolveActorId(tx: Pick<PrismaService, 'employee'>) {
    const employee = await tx.employee.findFirst({
      orderBy: {
        id: 'asc',
      },
    });

    return employee?.id ?? null;
  }

  private withDisplayName<T extends { tables: Array<{ table: { number: string } }> }>(session: T) {
    return {
      ...session,
      displayName: session.tables
        .map((entry) => entry.table.number)
        .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
        .join('+'),
    };
  }
}
