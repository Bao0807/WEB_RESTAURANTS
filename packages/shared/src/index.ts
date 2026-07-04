export enum UserRole {
  ADMIN = 'ADMIN',
  CASHIER = 'CASHIER',
  WAITER = 'WAITER',
  KITCHEN = 'KITCHEN',
}

export enum TableStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  RESERVED = 'RESERVED',
  INACTIVE = 'INACTIVE',
}

export enum TableSessionStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

export enum OrderStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  CANCELLED = 'CANCELLED',
}

export enum OrderItemStatus {
  DRAFT = 'DRAFT',
  HOLD = 'HOLD',
  QUEUED = 'QUEUED',
  COOKING = 'COOKING',
  READY = 'READY',
  SERVED = 'SERVED',
  VOID = 'VOID',
}

export enum PaymentStatus {
  UNPAID = 'UNPAID',
  PAID = 'PAID',
}

export enum PaymentSplitStrategy {
  BY_ITEM = 'BY_ITEM',
  EQUALLY = 'EQUALLY',
}

export enum VoucherType {
  PERCENT = 'PERCENT',
  FIXED_AMOUNT = 'FIXED_AMOUNT',
}

export enum MembershipTier {
  STANDARD = 'STANDARD',
  SILVER = 'SILVER',
  GOLD = 'GOLD',
  PLATINUM = 'PLATINUM',
}

export enum ReservationStatus {
  REQUESTED = 'REQUESTED',
  CONFIRMED = 'CONFIRMED',
  SEATED = 'SEATED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
}

export enum InventoryMovementType {
  IMPORT = 'IMPORT',
  EXPORT = 'EXPORT',
  ADJUSTMENT = 'ADJUSTMENT',
  WASTE = 'WASTE',
}

export enum PrintJobType {
  KITCHEN_TICKET = 'KITCHEN_TICKET',
  INVOICE = 'INVOICE',
  RESERVATION = 'RESERVATION',
}

export enum PrintJobStatus {
  QUEUED = 'QUEUED',
  PRINTED = 'PRINTED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum AuditAction {
  VOID_ORDER_ITEM = 'VOID_ORDER_ITEM',
  MANUAL_DISCOUNT = 'MANUAL_DISCOUNT',
  REOPEN_SESSION = 'REOPEN_SESSION',
  PRIORITY_OVERRIDE = 'PRIORITY_OVERRIDE',
  MENU_ITEM_AVAILABILITY_CHANGED = 'MENU_ITEM_AVAILABILITY_CHANGED',
  TABLE_TRANSFER = 'TABLE_TRANSFER',
  TABLE_UNMERGE = 'TABLE_UNMERGE',
  EMPLOYEE_CREATED = 'EMPLOYEE_CREATED',
  EMPLOYEE_UPDATED = 'EMPLOYEE_UPDATED',
  EMPLOYEE_STATUS_CHANGED = 'EMPLOYEE_STATUS_CHANGED',
  RESERVATION_CREATED = 'RESERVATION_CREATED',
  RESERVATION_STATUS_CHANGED = 'RESERVATION_STATUS_CHANGED',
  MEMBERSHIP_TIER_CHANGED = 'MEMBERSHIP_TIER_CHANGED',
  INVENTORY_MOVEMENT_CREATED = 'INVENTORY_MOVEMENT_CREATED',
  PRINT_JOB_CREATED = 'PRINT_JOB_CREATED',
  MENU_TIME_WINDOW_UPDATED = 'MENU_TIME_WINDOW_UPDATED',
}

export const RealtimeEvent = {
  TableUpdated: 'table.updated',
  OrderSent: 'order.sent',
  OrderItemStatusChanged: 'orderItem.statusChanged',
  MenuItemAvailabilityChanged: 'menuItem.availabilityChanged',
  PaymentPaid: 'payment.paid',
  AuditCreated: 'audit.created',
} as const;

export type RealtimeEventName = (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

export type DemoUser = {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
};

export const formatVnd = (value: number | string): string => {
  const amount = typeof value === 'string' ? Number(value) : value;

  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
};
