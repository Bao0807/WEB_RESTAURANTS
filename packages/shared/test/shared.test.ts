import { describe, expect, it } from 'vitest';

import { RealtimeEvent, UserRole, formatVnd } from '../src/index';

describe('shared contract', () => {
  it('keeps stable user role values', () => {
    expect(UserRole.ADMIN).toBe('ADMIN');
    expect(UserRole.CASHIER).toBe('CASHIER');
    expect(UserRole.WAITER).toBe('WAITER');
    expect(UserRole.KITCHEN).toBe('KITCHEN');
  });

  it('keeps realtime event names aligned with the implementation plan', () => {
    expect(RealtimeEvent.OrderItemStatusChanged).toBe('orderItem.statusChanged');
    expect(RealtimeEvent.MenuItemAvailabilityChanged).toBe('menuItem.availabilityChanged');
  });

  it('formats VND without decimals', () => {
    expect(formatVnd(125000)).toContain('125.000');
  });
});

