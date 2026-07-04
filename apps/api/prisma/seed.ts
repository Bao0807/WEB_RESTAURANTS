import {
  InventoryMovementType,
  MembershipTier,
  PrismaClient,
  PrintJobStatus,
  PrintJobType,
  ReservationStatus,
  TableSessionStatus,
  TableStatus,
  UserRole,
  VoucherType,
} from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const roleNames: Record<UserRole, string> = {
  ADMIN: 'Quản lý',
  CASHIER: 'Nhân viên',
  WAITER: 'Phục vụ',
  KITCHEN: 'Đầu bếp',
};

async function resetOperationalData() {
  await prisma.$transaction([
    prisma.invoice.deleteMany(),
    prisma.rating.deleteMany(),
    prisma.paymentSplitItem.deleteMany(),
    prisma.paymentSplit.deleteMany(),
    prisma.paymentVoucher.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.kitchenQueueLog.deleteMany(),
    prisma.orderItemModifier.deleteMany(),
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.tableTransferLog.deleteMany(),
    prisma.sessionTable.deleteMany(),
    prisma.reservation.deleteMany(),
    prisma.tableSession.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.printJob.deleteMany(),
    prisma.inventoryMovement.deleteMany(),
  ]);

  await prisma.diningTable.updateMany({
    data: { status: TableStatus.AVAILABLE },
  });
}

async function main() {
  await resetOperationalData();

  const roles = await Promise.all(
    Object.values(UserRole).map((code) =>
      prisma.role.upsert({
        where: { code },
        update: { name: roleNames[code] },
        create: { code, name: roleNames[code] },
      }),
    ),
  );

  const roleByCode = new Map(roles.map((role) => [role.code, role]));
  const passwordHash = await bcrypt.hash('123456', 10);

  await Promise.all([
    prisma.employee.upsert({
      where: { username: 'admin' },
      update: {
        displayName: 'Quản lý demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.ADMIN)!.id,
      },
      create: {
        username: 'admin',
        displayName: 'Quản lý demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.ADMIN)!.id,
      },
    }),
    prisma.employee.upsert({
      where: { username: 'cashier' },
      update: {
        displayName: 'Nhân viên demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.CASHIER)!.id,
      },
      create: {
        username: 'cashier',
        displayName: 'Nhân viên demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.CASHIER)!.id,
      },
    }),
    prisma.employee.upsert({
      where: { username: 'waiter' },
      update: {
        displayName: 'Phục vụ demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.WAITER)!.id,
      },
      create: {
        username: 'waiter',
        displayName: 'Phục vụ demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.WAITER)!.id,
      },
    }),
    prisma.employee.upsert({
      where: { username: 'kitchen' },
      update: {
        displayName: 'Đầu bếp demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.KITCHEN)!.id,
      },
      create: {
        username: 'kitchen',
        displayName: 'Đầu bếp demo',
        passwordHash,
        roleId: roleByCode.get(UserRole.KITCHEN)!.id,
      },
    }),
  ]);

  const stations = await Promise.all([
    prisma.station.upsert({
      where: { code: 'APPETIZER' },
      update: {},
      create: { code: 'APPETIZER', name: 'Khai vị', sortOrder: 10 },
    }),
    prisma.station.upsert({
      where: { code: 'MAIN' },
      update: {},
      create: { code: 'MAIN', name: 'Món chính', sortOrder: 20 },
    }),
    prisma.station.upsert({
      where: { code: 'DRINK' },
      update: {},
      create: { code: 'DRINK', name: 'Đồ uống', sortOrder: 30 },
    }),
    prisma.station.upsert({
      where: { code: 'DESSERT' },
      update: {},
      create: { code: 'DESSERT', name: 'Tráng miệng', sortOrder: 40 },
    }),
  ]);

  const stationByCode = new Map(stations.map((station) => [station.code, station]));

  const categories = await Promise.all([
    prisma.category.upsert({
      where: { code: 'STARTERS' },
      update: {},
      create: { code: 'STARTERS', name: 'Khai vị' },
    }),
    prisma.category.upsert({
      where: { code: 'MAINS' },
      update: {},
      create: { code: 'MAINS', name: 'Món chính' },
    }),
    prisma.category.upsert({
      where: { code: 'DRINKS' },
      update: {},
      create: { code: 'DRINKS', name: 'Đồ uống' },
    }),
    prisma.category.upsert({
      where: { code: 'DESSERTS' },
      update: {},
      create: { code: 'DESSERTS', name: 'Tráng miệng' },
    }),
  ]);

  const categoryByCode = new Map(categories.map((category) => [category.code, category]));
  const categoryStations = [
    ['STARTERS', 'APPETIZER'],
    ['MAINS', 'MAIN'],
    ['DRINKS', 'DRINK'],
    ['DESSERTS', 'DESSERT'],
  ] as const;

  for (const [categoryCode, stationCode] of categoryStations) {
    const categoryId = categoryByCode.get(categoryCode)!.id;
    const stationId = stationByCode.get(stationCode)!.id;
    await prisma.categoryStation.upsert({
      where: {
        categoryId_stationId: { categoryId, stationId },
      },
      update: {},
      create: { categoryId, stationId },
    });
  }

  const modifiers = await Promise.all([
    prisma.modifier.upsert({
      where: { code: 'ADD_EGG' },
      update: {},
      create: { code: 'ADD_EGG', name: 'Thêm trứng', price: '10000' },
    }),
    prisma.modifier.upsert({
      where: { code: 'LARGE_SIZE' },
      update: {},
      create: { code: 'LARGE_SIZE', name: 'Size lớn', price: '15000' },
    }),
    prisma.modifier.upsert({
      where: { code: 'EXTRA_CHEESE' },
      update: {},
      create: { code: 'EXTRA_CHEESE', name: 'Thêm phô mai', price: '12000' },
    }),
  ]);

  const ingredientSeeds = [
    { code: 'RICE', name: 'Gạo', unit: 'kg', currentStock: '50', lowStockThreshold: '10' },
    { code: 'BEEF', name: 'Thịt bò', unit: 'kg', currentStock: '20', lowStockThreshold: '5' },
    { code: 'EGG', name: 'Trứng', unit: 'quả', currentStock: '120', lowStockThreshold: '30' },
    { code: 'CHICKEN', name: 'Gà', unit: 'kg', currentStock: '24', lowStockThreshold: '6' },
    { code: 'PORK', name: 'Thịt heo', unit: 'kg', currentStock: '18', lowStockThreshold: '5' },
    { code: 'SHRIMP', name: 'Tôm', unit: 'kg', currentStock: '12', lowStockThreshold: '3' },
    { code: 'NOODLE', name: 'Mì', unit: 'kg', currentStock: '30', lowStockThreshold: '6' },
    { code: 'VEGETABLE', name: 'Rau', unit: 'kg', currentStock: '16', lowStockThreshold: '4' },
  ];

  const ingredients = await Promise.all(
    ingredientSeeds.map((ingredient) =>
      prisma.ingredient.upsert({
        where: { code: ingredient.code },
        update: {
          name: ingredient.name,
          unit: ingredient.unit,
          currentStock: ingredient.currentStock,
          lowStockThreshold: ingredient.lowStockThreshold,
        },
        create: ingredient,
      }),
    ),
  );
  const ingredientByCode = new Map(ingredients.map((ingredient) => [ingredient.code, ingredient]));

  const mainCategoryId = categoryByCode.get('MAINS')!.id;
  const starterCategoryId = categoryByCode.get('STARTERS')!.id;
  const drinkCategoryId = categoryByCode.get('DRINKS')!.id;
  const dessertCategoryId = categoryByCode.get('DESSERTS')!.id;

  const menuSeeds = [
    {
      sku: 'FRIED_RICE',
      name: 'Cơm chiên nhà hàng',
      description: 'Cơm chiên trứng, rau củ và nước tương bếp.',
      price: '65000',
      estimatedCookTime: 1,
      categoryId: mainCategoryId,
    },
    {
      sku: 'BEEF_SALAD',
      name: 'Gỏi bò khai vị',
      description: 'Bò áp chảo, rau thơm, nước mắm chua ngọt.',
      price: '85000',
      estimatedCookTime: 1,
      categoryId: starterCategoryId,
    },
    {
      sku: 'ICED_TEA',
      name: 'Trà đá',
      description: 'Trà lạnh phục vụ nhanh.',
      price: '10000',
      estimatedCookTime: 1,
      categoryId: drinkCategoryId,
    },
    {
      sku: 'CHICKEN_RICE',
      name: 'Cơm gà xối mỡ',
      description: 'Gà da giòn, cơm thơm, đồ chua.',
      price: '78000',
      estimatedCookTime: 2,
      categoryId: mainCategoryId,
    },
    {
      sku: 'SEAFOOD_NOODLE',
      name: 'Mì hải sản',
      description: 'Mì xào tôm, rau và sốt bếp.',
      price: '92000',
      estimatedCookTime: 2,
      categoryId: mainCategoryId,
    },
    {
      sku: 'PORK_RIBS',
      name: 'Sườn nướng mật ong',
      description: 'Sườn nướng, sốt mật ong, rau ăn kèm.',
      price: '115000',
      estimatedCookTime: 3,
      categoryId: mainCategoryId,
    },
    {
      sku: 'SPRING_ROLLS',
      name: 'Chả giò hải sản',
      description: 'Chả giò giòn, nhân tôm thịt.',
      price: '69000',
      estimatedCookTime: 1,
      categoryId: starterCategoryId,
    },
    {
      sku: 'VEG_SOUP',
      name: 'Canh rau củ',
      description: 'Canh rau củ nhẹ, dùng kèm món chính.',
      price: '45000',
      estimatedCookTime: 1,
      categoryId: starterCategoryId,
    },
    {
      sku: 'LEMON_TEA',
      name: 'Trà chanh',
      description: 'Trà chanh tươi, ít ngọt.',
      price: '28000',
      estimatedCookTime: 1,
      categoryId: drinkCategoryId,
    },
    {
      sku: 'FLAN',
      name: 'Bánh flan',
      description: 'Flan caramel dùng lạnh.',
      price: '32000',
      estimatedCookTime: 1,
      categoryId: dessertCategoryId,
    },
  ];

  const menuItems = await Promise.all(
    menuSeeds.map((item) =>
      prisma.menuItem.upsert({
        where: { sku: item.sku },
        update: {
          name: item.name,
          description: item.description,
          price: item.price,
          estimatedCookTime: item.estimatedCookTime,
          categoryId: item.categoryId,
          isAvailable: true,
          isActive: true,
        },
        create: item,
      }),
    ),
  );
  const menuItemBySku = new Map(menuItems.map((item) => [item.sku, item]));

  for (const menuItem of menuItems) {
    for (const modifier of modifiers) {
      await prisma.menuItemModifier.upsert({
        where: {
          menuItemId_modifierId: {
            menuItemId: menuItem.id,
            modifierId: modifier.id,
          },
        },
        update: {},
        create: {
          menuItemId: menuItem.id,
          modifierId: modifier.id,
        },
      });
    }
  }

  const recipeSeeds = [
    ['FRIED_RICE', 'RICE', '0.2'],
    ['FRIED_RICE', 'EGG', '1'],
    ['BEEF_SALAD', 'BEEF', '0.15'],
    ['BEEF_SALAD', 'VEGETABLE', '0.12'],
    ['CHICKEN_RICE', 'RICE', '0.2'],
    ['CHICKEN_RICE', 'CHICKEN', '0.22'],
    ['SEAFOOD_NOODLE', 'NOODLE', '0.18'],
    ['SEAFOOD_NOODLE', 'SHRIMP', '0.16'],
    ['PORK_RIBS', 'PORK', '0.28'],
    ['SPRING_ROLLS', 'SHRIMP', '0.08'],
    ['SPRING_ROLLS', 'PORK', '0.08'],
    ['VEG_SOUP', 'VEGETABLE', '0.25'],
  ] as const;

  for (const [sku, ingredientCode, quantity] of recipeSeeds) {
    const menuItem = menuItemBySku.get(sku)!;
    const ingredient = ingredientByCode.get(ingredientCode)!;
    await prisma.menuItemIngredient.upsert({
      where: {
        menuItemId_ingredientId: {
          menuItemId: menuItem.id,
          ingredientId: ingredient.id,
        },
      },
      update: { quantity },
      create: {
        menuItemId: menuItem.id,
        ingredientId: ingredient.id,
        quantity,
      },
    });
  }

  await prisma.menuAvailabilityWindow.deleteMany({
    where: {
      menuItemId: {
        in: menuItems.map((item) => item.id),
      },
    },
  });

  await prisma.menuAvailabilityWindow.createMany({
    data: menuItems.map((item) => ({
      menuItemId: item.id,
      dayOfWeek: null,
      startTime: ['ICED_TEA', 'LEMON_TEA'].includes(item.sku) ? '08:00' : '10:00',
      endTime: ['ICED_TEA', 'LEMON_TEA'].includes(item.sku) ? '23:00' : '22:00',
      label: 'Demo service window',
    })),
  });

  await Promise.all(
    Array.from({ length: 8 }, (_, index) => {
      const number = String(index + 1).padStart(2, '0');

      return prisma.diningTable.upsert({
        where: { number },
        update: {},
        create: {
          number,
          capacity: index < 4 ? 4 : 6,
          area: index < 4 ? 'Tầng trệt' : 'Lầu 1',
          status: TableStatus.AVAILABLE,
        },
      });
    }),
  );

  await Promise.all([
    prisma.paymentMethod.upsert({
      where: { code: 'CASH' },
      update: {},
      create: { code: 'CASH', name: 'Tiền mặt' },
    }),
    prisma.paymentMethod.upsert({
      where: { code: 'BANK_TRANSFER' },
      update: {},
      create: { code: 'BANK_TRANSFER', name: 'Chuyển khoản' },
    }),
    prisma.paymentMethod.upsert({
      where: { code: 'CARD' },
      update: {},
      create: { code: 'CARD', name: 'Thẻ' },
    }),
    prisma.paymentMethod.upsert({
      where: { code: 'EWALLET' },
      update: {},
      create: { code: 'EWALLET', name: 'Ví điện tử' },
    }),
  ]);

  await Promise.all([
    prisma.voucher.upsert({
      where: { code: 'WELCOME10' },
      update: {
        name: 'Giảm 10% demo',
        type: VoucherType.PERCENT,
        value: '10',
        minOrderAmount: '100000',
        isActive: true,
      },
      create: {
        code: 'WELCOME10',
        name: 'Giảm 10% demo',
        type: VoucherType.PERCENT,
        value: '10',
        minOrderAmount: '100000',
        usageLimit: 100,
      },
    }),
    prisma.voucher.upsert({
      where: { code: 'VIP50K' },
      update: {
        name: 'Giảm 50K khách VIP',
        type: VoucherType.FIXED_AMOUNT,
        value: '50000',
        minOrderAmount: '300000',
        isActive: true,
      },
      create: {
        code: 'VIP50K',
        name: 'Giảm 50K khách VIP',
        type: VoucherType.FIXED_AMOUNT,
        value: '50000',
        minOrderAmount: '300000',
        usageLimit: 50,
      },
    }),
  ]);

  const demoCustomer = await prisma.customer.upsert({
    where: { phone: '0909123456' },
    update: {
      displayName: 'Khách thành viên demo',
      isMember: true,
      loyaltyPoints: 120,
      membershipTier: MembershipTier.GOLD,
    },
    create: {
      displayName: 'Khách thành viên demo',
      phone: '0909123456',
      email: 'member.demo@example.com',
      isMember: true,
      membershipTier: MembershipTier.GOLD,
      loyaltyPoints: 120,
    },
  });

  const reservationTable = await prisma.diningTable.findFirst({
    where: {
      status: TableStatus.AVAILABLE,
      sessions: {
        none: {
          tableSession: {
            status: TableSessionStatus.OPEN,
          },
        },
      },
    },
    orderBy: [{ area: 'asc' }, { number: 'asc' }],
  });

  await prisma.reservation.upsert({
    where: { code: 'RSV-DEMO-001' },
    update: {
      status: ReservationStatus.CONFIRMED,
      customerId: demoCustomer.id,
      tableId: reservationTable?.id,
      partySize: 4,
      requestedAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      depositAmount: '200000',
      depositPaid: true,
      notes: 'Demo reservation with deposit.',
    },
    create: {
      code: 'RSV-DEMO-001',
      status: ReservationStatus.CONFIRMED,
      customerId: demoCustomer.id,
      tableId: reservationTable?.id,
      partySize: 4,
      requestedAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      depositAmount: '200000',
      depositPaid: true,
      notes: 'Demo reservation with deposit.',
    },
  });

  await prisma.inventoryMovement.deleteMany({
    where: { reference: 'SEED-STAGE5' },
  });

  await prisma.inventoryMovement.createMany({
    data: [
      {
        ingredientId: ingredients[0].id,
        type: InventoryMovementType.IMPORT,
        quantity: '10',
        unitCost: '18000',
        reference: 'SEED-STAGE5',
        reason: 'Demo import movement',
      },
      {
        ingredientId: ingredients[1].id,
        type: InventoryMovementType.WASTE,
        quantity: '0.5',
        reference: 'SEED-STAGE5',
        reason: 'Demo waste movement',
      },
    ],
  });

  await prisma.printJob.upsert({
    where: { code: 'PRN-DEMO-001' },
    update: {
      type: PrintJobType.RESERVATION,
      status: PrintJobStatus.QUEUED,
      target: 'mock-front-desk',
      payload: {
        reservationCode: 'RSV-DEMO-001',
        customerName: demoCustomer.displayName,
        depositPaid: true,
      },
    },
    create: {
      code: 'PRN-DEMO-001',
      type: PrintJobType.RESERVATION,
      status: PrintJobStatus.QUEUED,
      target: 'mock-front-desk',
      payload: {
        reservationCode: 'RSV-DEMO-001',
        customerName: demoCustomer.displayName,
        depositPaid: true,
      },
    },
  });

  await Promise.all([
    prisma.restaurantSetting.upsert({
      where: { key: 'vat_percent' },
      update: { value: '10' },
      create: { key: 'vat_percent', value: '10' },
    }),
    prisma.restaurantSetting.upsert({
      where: { key: 'service_charge_percent' },
      update: { value: '5' },
      create: { key: 'service_charge_percent', value: '5' },
    }),
  ]);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
