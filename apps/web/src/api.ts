import {
  OrderItemStatus,
  OrderStatus,
  PaymentSplitStrategy,
  PaymentStatus,
  MembershipTier,
  ReservationStatus,
  InventoryMovementType,
  PrintJobType,
  PrintJobStatus,
  TableSessionStatus,
  TableStatus,
  UserRole,
  VoucherType,
  AuditAction,
  type DemoUser,
} from '@restaurant/shared';

const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';
export const realtimeBaseUrl = apiBaseUrl.replace(/\/api\/?$/, '/realtime');

export type DemoLoginResponse = {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: DemoUser;
};

export type HealthResponse = {
  status: string;
  service: string;
  stage: string;
  timestamp: string;
};

async function readJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();

  if (!text.trim()) {
    return null as T;
  }

  return JSON.parse(text) as T;
}

function getErrorMessage(payload: { message?: string | string[] } | null, fallback: string) {
  if (Array.isArray(payload?.message)) {
    return payload.message.join(', ');
  }

  return payload?.message ?? fallback;
}

export async function demoLogin(role: UserRole): Promise<DemoLoginResponse> {
  const response = await fetch(`${apiBaseUrl}/auth/demo-login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role }),
  });

  if (!response.ok) {
    const payload = await readJsonResponse<{ message?: string | string[] } | null>(response).catch(
      () => null,
    );
    throw new Error(getErrorMessage(payload, 'Không thể đăng nhập demo.'));
  }

  return readJsonResponse<DemoLoginResponse>(response);
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl}/health`);

  if (!response.ok) {
    const payload = await readJsonResponse<{ message?: string | string[] } | null>(response).catch(
      () => null,
    );
    throw new Error(getErrorMessage(payload, 'API healthcheck không sẵn sàng.'));
  }

  return readJsonResponse<HealthResponse>(response);
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const payload = await readJsonResponse<{ message?: string | string[] } | null>(response).catch(
      () => null,
    );
    throw new Error(getErrorMessage(payload, `API request failed: ${response.status}`));
  }

  return readJsonResponse<T>(response);
}

export type DiningTable = {
  id: number;
  number: string;
  capacity: number;
  area: string | null;
  status: TableStatus;
  openSession: TableSession | null;
};

export type TableSession = {
  id: number;
  status: TableSessionStatus;
  guestCount: number | null;
  isVip: boolean;
  openedAt: string;
  displayName?: string;
  tables: Array<{
    tableId: number;
    table: DiningTable;
  }>;
  orders?: Order[];
};

export type Category = {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  stations?: Array<{
    station: Station;
  }>;
};

export type Station = {
  id: number;
  code: string;
  name: string;
  sortOrder: number;
};

export type Modifier = {
  id: number;
  code: string;
  name: string;
  price: string;
  isActive: boolean;
};

export type MenuItem = {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  price: string;
  estimatedCookTime: number;
  isAvailable: boolean;
  isActive: boolean;
  categoryId: number;
  category: Category;
  modifiers: Array<{
    modifier: Modifier;
  }>;
  ingredients?: Array<{
    ingredient: Ingredient;
    quantity: string;
  }>;
  availabilityWindows?: MenuAvailabilityWindow[];
};

export type MenuAvailabilityWindow = {
  id: number;
  menuItemId: number;
  dayOfWeek: number | null;
  startTime: string;
  endTime: string;
  label: string | null;
  isActive: boolean;
  menuItem?: MenuItem;
};

export type Ingredient = {
  id: number;
  code: string;
  name: string;
  unit: string;
  currentStock: string;
  lowStockThreshold: string;
  menuItems?: Array<{
    menuItem: MenuItem;
    quantity: string;
  }>;
  suggestedMenuItems?: MenuItem[];
};

export type OrderItem = {
  id: number;
  orderId: number;
  menuItemId: number;
  stationId: number | null;
  status: OrderItemStatus;
  quantity: number;
  unitPrice: string;
  note: string | null;
  priorityScore: number;
  estimatedCookTime: number;
  queuedAt: string | null;
  startedCookingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  voidReason: string | null;
  menuItem: MenuItem;
  station?: Station | null;
  modifiers: Array<{
    modifier: Modifier;
    price: string;
  }>;
};

export type Order = {
  id: number;
  code: string;
  status: OrderStatus;
  tableSessionId: number;
  sentAt: string | null;
  createdAt: string;
  items: OrderItem[];
  tableSession: TableSession;
};

export type KitchenQueueItem = OrderItem & {
  order: Order;
  tableDisplayName: string;
  waitMinutes: number;
  effectivePriorityScore: number;
  estimatedReadyAt: string | null;
};

export type PaymentMethod = {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
};

export type Voucher = {
  id: number;
  code: string;
  name: string;
  type: VoucherType;
  value: string;
  minOrderAmount: string;
  usageLimit: number | null;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type BillItem = {
  id: number;
  orderId: number;
  menuItemId: number;
  name: string;
  status: OrderItemStatus;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  modifiers: Array<{
    name: string;
    price: string;
  }>;
};

export type PaymentPreview = {
  tableSessionId: number;
  tableDisplayName: string;
  sessionStatus: TableSessionStatus;
  customer: Customer | null;
  items: BillItem[];
  subtotalAmount: string;
  manualDiscountAmount: string;
  voucherDiscountAmount: string;
  discountAmount: string;
  taxableAmount: string;
  vatPercent: string;
  vatAmount: string;
  serviceChargePercent: string;
  serviceChargeAmount: string;
  totalAmount: string;
  voucher: Pick<Voucher, 'id' | 'code' | 'name' | 'type' | 'value'> | null;
  formula: string;
};

export type SplitBreakdown = {
  label: string;
  strategy: PaymentSplitStrategy;
  paymentMethodId: number | null;
  subtotalAmount: string;
  discountAmount: string;
  vatAmount: string;
  serviceChargeAmount: string;
  totalAmount: string;
  orderItemIds: number[];
};

export type Customer = {
  id: number;
  displayName: string | null;
  phone: string | null;
  email: string | null;
  isMember: boolean;
  membershipTier: MembershipTier;
  loyaltyPoints: number;
};

export type Reservation = {
  id: number;
  code: string;
  status: ReservationStatus;
  customerId: number;
  tableId: number | null;
  tableSessionId: number | null;
  partySize: number;
  requestedAt: string;
  seatedAt: string | null;
  cancelledAt: string | null;
  noShowAt: string | null;
  depositAmount: string;
  depositPaid: boolean;
  notes: string | null;
  customer: Customer;
  table: DiningTable | null;
  tableSession: TableSession | null;
  createdAt: string;
  updatedAt: string;
};

export type InventoryMovement = {
  id: number;
  ingredientId: number;
  type: InventoryMovementType;
  quantity: string;
  unitCost: string | null;
  reference: string | null;
  reason: string | null;
  ingredient: Ingredient;
  actor: Employee | null;
  createdAt: string;
};

export type InventoryForecastRow = {
  id: number;
  code: string;
  name: string;
  unit: string;
  currentStock: string;
  lowStockThreshold: string;
  sevenDayUsage: string;
  avgDailyUsage: string;
  daysRemaining: string | null;
  reorderSuggested: boolean;
};

export type PrintJob = {
  id: number;
  code: string;
  type: PrintJobType;
  status: PrintJobStatus;
  target: string;
  payload: Record<string, unknown>;
  error: string | null;
  printedAt: string | null;
  createdById: number | null;
  createdBy: Employee | null;
  createdAt: string;
  updatedAt: string;
};

export type Invoice = {
  id: number;
  invoiceNumber: string;
  paymentId: number;
  paymentSplitId: number | null;
  issuedAt: string;
};

export type Rating = {
  id: number;
  paymentId: number;
  foodScore: number;
  serviceScore: number;
  comment: string | null;
};

export type PaymentSplit = {
  id: number;
  label: string;
  strategy: PaymentSplitStrategy;
  status: PaymentStatus;
  subtotalAmount: string;
  discountAmount: string;
  vatAmount: string;
  serviceChargeAmount: string;
  totalAmount: string;
  paymentMethodId: number | null;
  paidAt: string | null;
  paymentMethod: PaymentMethod | null;
  invoice: Invoice | null;
  items: Array<{
    orderItemId: number;
    allocatedQuantity: number;
    amount: string;
    orderItem: OrderItem;
  }>;
};

export type Payment = {
  id: number;
  code: string;
  tableSessionId: number;
  status: PaymentStatus;
  subtotalAmount: string;
  discountAmount: string;
  manualDiscountReason: string | null;
  vatPercent: string;
  vatAmount: string;
  serviceChargePercent: string;
  serviceChargeAmount: string;
  totalAmount: string;
  paymentMethodId: number | null;
  paidAt: string | null;
  tableSession: TableSession;
  paymentMethod: PaymentMethod | null;
  vouchers: Array<{
    discountAmount: string;
    voucher: Voucher;
  }>;
  splits: PaymentSplit[];
  rating: Rating | null;
  invoices: Invoice[];
};

export type Role = {
  id: number;
  code: UserRole;
  name: string;
};

export type Employee = {
  id: number;
  username: string;
  displayName: string;
  phone: string | null;
  isActive: boolean;
  roleId: number;
  role: Role;
  createdAt: string;
  updatedAt: string;
};

export type AuditLog = {
  id: number;
  action: AuditAction;
  entityType: string;
  entityId: string;
  actorId: number;
  reason: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
  actor: Pick<Employee, 'id' | 'username' | 'displayName' | 'role'>;
};

export type RevenueBucket = {
  label: string;
  totalAmount: string;
  paymentCount: number;
  discountAmount: string;
};

export type RevenueReport = {
  range: {
    from: string;
    to: string;
  };
  totals: {
    totalRevenue: string;
    paymentCount: number;
    averageCheck: string;
    discountAmount: string;
    voucherDiscountAmount: string;
    manualDiscountAmount: string;
    vatAmount: string;
    serviceChargeAmount: string;
    averageFoodScore: number;
    averageServiceScore: number;
  };
  byDate: RevenueBucket[];
  byPaymentMethod: RevenueBucket[];
};

export type MenuReportRow = {
  menuItemId: number;
  sku: string;
  name: string;
  categoryName: string;
  quantitySold: number;
  revenueAmount: string;
};

export type MenuPerformanceReport = {
  totals: {
    activeMenuItemCount: number;
    soldQuantity: number;
    menuRevenueAmount: string;
  };
  topSelling: MenuReportRow[];
  slowMoving: MenuReportRow[];
};

export type VoucherPerformanceRow = {
  id: number;
  code: string;
  name: string;
  type: VoucherType;
  value: string;
  usageLimit: number | null;
  usedCount: number;
  redemptionCount: number;
  discountAmount: string;
  attributedRevenueAmount: string;
  isActive: boolean;
};

export type VoucherPerformanceReport = {
  totals: {
    voucherCount: number;
    redemptionCount: number;
    discountAmount: string;
    attributedRevenueAmount: string;
  };
  rows: VoucherPerformanceRow[];
};

export type VoidReport = {
  totals: {
    voidCount: number;
    estimatedLossAmount: string;
    auditedVoidCount: number;
  };
  byActor: Array<{
    label: string;
    count: number;
    amount: string;
  }>;
  byMenuItem: Array<{
    label: string;
    count: number;
    amount: string;
  }>;
  recent: Array<{
    id: number;
    menuItemName: string;
    quantity: number;
    estimatedLossAmount: string;
    reason: string | null;
    voidedAt: string | null;
    tableDisplayName: string;
    actor: Pick<Employee, 'id' | 'username' | 'displayName' | 'role'> | null;
  }>;
};

export type ManagementDashboardReport = {
  generatedAt: string;
  range: {
    from: string;
    to: string;
  };
  metrics: {
    revenueAmount: string;
    paymentCount: number;
    averageCheck: string;
    openSessionCount: number;
    activeEmployeeCount: number;
    inactiveEmployeeCount: number;
    lowStockCount: number;
    auditCount: number;
    voidCount: number;
    estimatedVoidLossAmount: string;
    voucherDiscountAmount: string;
    manualDiscountAmount: string;
  };
  revenue: RevenueReport;
  menuItems: MenuPerformanceReport;
  vouchers: VoucherPerformanceReport;
  voids: VoidReport;
  employees: {
    activeCount: number;
    inactiveCount: number;
    byRole: Array<{
      role: UserRole;
      activeCount: number;
      inactiveCount: number;
    }>;
  };
};

export const listTables = () => apiRequest<DiningTable[]>('/tables');

export const createTable = (payload: { number: string; capacity: number; area?: string }) =>
  apiRequest<DiningTable>('/tables', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const openTableSession = (payload: {
  tableIds: number[];
  guestCount?: number;
  isVip?: boolean;
}) =>
  apiRequest<TableSession>('/table-sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const transferTable = (
  sessionId: number,
  payload: { fromTableId: number; toTableId: number; reason?: string },
) =>
  apiRequest<TableSession>(`/table-sessions/${sessionId}/transfer`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const unmergeTable = (sessionId: number, payload: { tableId: number; reason?: string }) =>
  apiRequest<TableSession>(`/table-sessions/${sessionId}/unmerge`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const listCategories = () => apiRequest<Category[]>('/menu/categories');
export const listStations = () => apiRequest<Station[]>('/menu/stations');
export const listModifiers = () => apiRequest<Modifier[]>('/menu/modifiers');
export const listMenuItems = () => apiRequest<MenuItem[]>('/menu/items');
export const listAvailableMenuItems = () => apiRequest<MenuItem[]>('/menu/items/available-now');

export const createModifier = (payload: { code: string; name: string; price: number }) =>
  apiRequest<Modifier>('/menu/modifiers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const createMenuItem = (payload: {
  sku: string;
  name: string;
  price: number;
  categoryId: number;
  estimatedCookTime?: number;
  modifierIds?: number[];
}) =>
  apiRequest<MenuItem>('/menu/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateMenuItem = (
  id: number,
  payload: Partial<{
    name: string;
    price: number;
    categoryId: number;
    estimatedCookTime: number;
    isAvailable: boolean;
    isActive: boolean;
    modifierIds: number[];
  }>,
) =>
  apiRequest<MenuItem>(`/menu/items/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const listMenuTimeWindows = (actorUsername: string) =>
  apiRequest<MenuAvailabilityWindow[]>(`/menu/time-windows?${actorQuery(actorUsername)}`);

export const upsertMenuTimeWindow = (
  menuItemId: number,
  payload: {
    actorUsername: string;
    id?: number;
    dayOfWeek?: number;
    startTime: string;
    endTime: string;
    label?: string;
    isActive?: boolean;
    reason?: string;
  },
) =>
  apiRequest<MenuAvailabilityWindow>(`/menu/items/${menuItemId}/time-windows`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const deleteMenuTimeWindow = (id: number, payload: { actorUsername: string }) =>
  apiRequest<MenuAvailabilityWindow>(`/menu/time-windows/${id}`, {
    method: 'DELETE',
    body: JSON.stringify(payload),
  });

export const listIngredients = () => apiRequest<Ingredient[]>('/inventory/ingredients');
export const listLowStock = () => apiRequest<Ingredient[]>('/inventory/low-stock');

export const createIngredient = (payload: {
  code: string;
  name: string;
  unit: string;
  currentStock: number;
  lowStockThreshold: number;
}) =>
  apiRequest<Ingredient>('/inventory/ingredients', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateIngredient = (
  id: number,
  payload: Partial<{
    name: string;
    unit: string;
    currentStock: number;
    lowStockThreshold: number;
  }>,
) =>
  apiRequest<Ingredient>(`/inventory/ingredients/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const upsertRecipeIngredient = (
  menuItemId: number,
  payload: { ingredientId: number; quantity: number },
) =>
  apiRequest(`/inventory/menu-items/${menuItemId}/ingredients`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const listInventoryMovements = (actorUsername: string, ingredientId?: number) => {
  const query = new URLSearchParams({ actorUsername });
  if (ingredientId) {
    query.set('ingredientId', String(ingredientId));
  }

  return apiRequest<InventoryMovement[]>(`/inventory/movements?${query.toString()}`);
};

export const createInventoryMovement = (payload: {
  actorUsername: string;
  ingredientId: number;
  type: InventoryMovementType;
  quantity: number;
  unitCost?: number;
  reference?: string;
  reason?: string;
}) =>
  apiRequest<InventoryMovement>('/inventory/movements', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const getInventoryForecast = (actorUsername: string) =>
  apiRequest<InventoryForecastRow[]>(`/inventory/forecast?${actorQuery(actorUsername)}`);

export const listSessionOrders = (sessionId: number) =>
  apiRequest<Order[]>(`/table-sessions/${sessionId}/orders`);

export const createOrder = (payload: { tableSessionId: number }) =>
  apiRequest<Order>('/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const deleteOrder = (orderId: number) =>
  apiRequest<{ id: number; code: string; tableSessionId: number; deleted: boolean }>(
    `/orders/${orderId}`,
    {
      method: 'DELETE',
    },
  );

export const addOrderItem = (
  orderId: number,
  payload: { menuItemId: number; quantity: number; modifierIds?: number[]; note?: string },
) =>
  apiRequest<Order>(`/orders/${orderId}/items`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateOrderItem = (
  orderId: number,
  itemId: number,
  payload: { menuItemId: number; quantity: number; modifierIds?: number[]; note?: string },
) =>
  apiRequest<Order>(`/orders/${orderId}/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const deleteOrderItem = (orderId: number, itemId: number) =>
  apiRequest<Order>(`/orders/${orderId}/items/${itemId}`, {
    method: 'DELETE',
  });

export const sendOrder = (orderId: number, payload: { holdItems?: boolean } = {}) =>
  apiRequest<Order>(`/orders/${orderId}/send`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const listKitchenQueue = (stationId?: number) =>
  apiRequest<KitchenQueueItem[]>(`/kitchen/queue${stationId ? `?stationId=${stationId}` : ''}`);

export const fireOrderItem = (id: number) =>
  apiRequest<KitchenQueueItem>(`/kitchen/order-items/${id}/fire`, {
    method: 'POST',
  });

export const startOrderItem = (id: number) =>
  apiRequest<KitchenQueueItem>(`/kitchen/order-items/${id}/start`, {
    method: 'POST',
  });

export const markOrderItemReady = (id: number) =>
  apiRequest<KitchenQueueItem>(`/kitchen/order-items/${id}/ready`, {
    method: 'POST',
  });

export const serveOrderItem = (id: number) =>
  apiRequest<KitchenQueueItem>(`/kitchen/order-items/${id}/served`, {
    method: 'POST',
  });

export const voidOrderItem = (
  id: number,
  payload: { actorUsername?: string; employeeId?: number; reason: string },
) =>
  apiRequest<KitchenQueueItem>(`/kitchen/order-items/${id}/void`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const overrideOrderItemPriority = (
  id: number,
  payload: { actorUsername?: string; employeeId?: number; priorityBoost?: number; reason: string },
) =>
  apiRequest<KitchenQueueItem>(`/kitchen/order-items/${id}/priority`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const setKitchenMenuItemAvailability = (
  id: number,
  payload: { isAvailable: boolean; actorUsername?: string; employeeId?: number; reason?: string },
) =>
  apiRequest<MenuItem>(`/kitchen/menu-items/${id}/availability`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const listPaymentMethods = () => apiRequest<PaymentMethod[]>('/payments/methods');
export const listVouchers = () => apiRequest<Voucher[]>('/payments/vouchers');
export const listManagedVouchers = (actorUsername: string) =>
  apiRequest<Voucher[]>(`/payments/vouchers/manage?${actorQuery(actorUsername)}`);
export const createVoucher = (payload: {
  actorUsername: string;
  code: string;
  name: string;
  type: VoucherType;
  value: number;
  minOrderAmount?: number;
  usageLimit?: number;
  startsAt?: string;
  endsAt?: string;
  isActive?: boolean;
}) =>
  apiRequest<Voucher>('/payments/vouchers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const updateVoucher = (
  id: number,
  payload: Partial<{
    actorUsername: string;
    code: string;
    name: string;
    type: VoucherType;
    value: number;
    minOrderAmount: number;
    usageLimit: number;
    startsAt: string;
    endsAt: string;
    isActive: boolean;
  }>,
) =>
  apiRequest<Voucher>(`/payments/vouchers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
export const getSessionPayment = (sessionId: number) =>
  apiRequest<Payment | null>(`/payments/table-sessions/${sessionId}`);

export const previewPayment = (
  sessionId: number,
  payload: { voucherCode?: string; manualDiscountAmount?: number; manualDiscountReason?: string },
) =>
  apiRequest<PaymentPreview>(`/payments/table-sessions/${sessionId}/preview`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const previewPaymentSplit = (
  sessionId: number,
  payload: {
    voucherCode?: string;
    manualDiscountAmount?: number;
    manualDiscountReason?: string;
    split: {
      strategy: PaymentSplitStrategy;
      parts?: number;
      paymentMethodIds?: number[];
      groups?: Array<{ label?: string; paymentMethodId?: number; orderItemIds: number[] }>;
    };
  },
) =>
  apiRequest<{ preview: PaymentPreview; splits: SplitBreakdown[] }>(
    `/payments/table-sessions/${sessionId}/split-preview`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );

export const paySession = (
  sessionId: number,
  payload: {
    paymentMethodId: number;
    actorUsername?: string;
    employeeId?: number;
    voucherCode?: string;
    manualDiscountAmount?: number;
    manualDiscountReason?: string;
    customer?: {
      displayName?: string;
      phone?: string;
      email?: string;
      isMember?: boolean;
    };
    rating?: {
      foodScore: number;
      serviceScore: number;
      comment?: string;
    };
    split?: {
      strategy: PaymentSplitStrategy;
      parts?: number;
      paymentMethodIds?: number[];
      groups?: Array<{ label?: string; paymentMethodId?: number; orderItemIds: number[] }>;
    };
  },
) =>
  apiRequest<Payment>(`/payments/table-sessions/${sessionId}/pay`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

const actorQuery = (actorUsername: string) => `actorUsername=${encodeURIComponent(actorUsername)}`;

export const listEmployeeRoles = (actorUsername: string) =>
  apiRequest<Role[]>(`/employees/roles?${actorQuery(actorUsername)}`);

export const listEmployees = (actorUsername: string) =>
  apiRequest<Employee[]>(`/employees?${actorQuery(actorUsername)}`);

export const createEmployeeAccount = (payload: {
  actorUsername: string;
  username: string;
  displayName: string;
  phone?: string;
  role: UserRole;
  password: string;
  reason?: string;
}) =>
  apiRequest<Employee>('/employees', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateEmployeeAccount = (
  id: number,
  payload: {
    actorUsername: string;
    username?: string;
    displayName?: string;
    phone?: string;
    role?: UserRole;
    password?: string;
    isActive?: boolean;
    reason?: string;
  },
) =>
  apiRequest<Employee>(`/employees/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const setEmployeeAccountStatus = (
  id: number,
  payload: { actorUsername: string; isActive: boolean; reason: string; referenceCode?: string },
) =>
  apiRequest<Employee>(`/employees/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const listAuditLogs = (
  actorUsername: string,
  params: Partial<{ action: AuditAction; entityType: string; take: number }> = {},
) => {
  const query = new URLSearchParams({
    actorUsername,
  });

  if (params.action) {
    query.set('action', params.action);
  }
  if (params.entityType) {
    query.set('entityType', params.entityType);
  }
  if (params.take) {
    query.set('take', String(params.take));
  }

  return apiRequest<AuditLog[]>(`/audit-logs?${query.toString()}`);
};

export const getManagementDashboard = (actorUsername: string) =>
  apiRequest<ManagementDashboardReport>(`/reports/dashboard?${actorQuery(actorUsername)}`);

export const listReservations = (actorUsername: string, status?: ReservationStatus) => {
  const query = new URLSearchParams({ actorUsername });
  if (status) {
    query.set('status', status);
  }

  return apiRequest<Reservation[]>(`/reservations?${query.toString()}`);
};

export const createReservation = (payload: {
  actorUsername: string;
  customerId?: number;
  customerName?: string;
  phone?: string;
  email?: string;
  tableId?: number;
  partySize: number;
  requestedAt: string;
  depositAmount?: number;
  depositPaid?: boolean;
  notes?: string;
}) =>
  apiRequest<Reservation>('/reservations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateReservationStatus = (
  id: number,
  payload: { actorUsername: string; status: ReservationStatus; reason?: string },
) =>
  apiRequest<Reservation>(`/reservations/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const seatReservation = (
  id: number,
  payload: { actorUsername: string; tableId?: number; guestCount?: number },
) =>
  apiRequest<Reservation>(`/reservations/${id}/seat`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const markReservationNoShows = (payload: { actorUsername: string; graceMinutes?: number }) =>
  apiRequest<{ count: number; reservations: Reservation[] }>('/reservations/mark-no-shows', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const listMembershipCustomers = (actorUsername: string) =>
  apiRequest<Customer[]>(`/membership/customers?${actorQuery(actorUsername)}`);

export const updateMembershipTier = (
  id: number,
  payload: { actorUsername: string; tier: MembershipTier; loyaltyPoints?: number; reason?: string },
) =>
  apiRequest<Customer>(`/membership/customers/${id}/tier`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const listPrintJobs = (actorUsername: string, status?: PrintJobStatus) => {
  const query = new URLSearchParams({ actorUsername });
  if (status) {
    query.set('status', status);
  }

  return apiRequest<PrintJob[]>(`/print/jobs?${query.toString()}`);
};

export const createPrintJob = (payload: {
  actorUsername: string;
  type: PrintJobType;
  target: string;
  payload: Record<string, unknown>;
  reason?: string;
}) =>
  apiRequest<PrintJob>('/print/jobs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const markPrintJobPrinted = (id: number, payload: { actorUsername: string }) =>
  apiRequest<PrintJob>(`/print/jobs/${id}/mark-printed`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const failPrintJob = (id: number, payload: { actorUsername: string; error: string }) =>
  apiRequest<PrintJob>(`/print/jobs/${id}/fail`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
