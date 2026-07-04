import {
  Activity,
  ArrowLeft,
  ChefHat,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Edit3,
  Minus,
  Package,
  PauseCircle,
  Plus,
  Printer,
  RefreshCw,
  Shuffle,
  ShieldCheck,
  ShoppingCart,
  Star,
  Table2,
  Trash2,
  Utensils,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  OrderItemStatus,
  OrderStatus,
  RealtimeEvent,
  ReservationStatus,
  TableStatus,
  UserRole,
  formatVnd,
  type DemoUser,
} from '@restaurant/shared';

import {
  addOrderItem,
  createIngredient,
  createMenuItem,
  createModifier,
  createOrder,
  createTable,
  deleteOrder,
  deleteOrderItem,
  listCategories,
  listIngredients,
  listKitchenQueue,
  listLowStock,
  listMenuItems,
  listModifiers,
  listReservations,
  listSessionOrders,
  listTables,
  openTableSession,
  realtimeBaseUrl,
  sendOrder,
  seatReservation,
  transferTable,
  unmergeTable,
  updateIngredient,
  updateMenuItem,
  updateOrderItem,
  upsertRecipeIngredient,
  type Category,
  type DiningTable,
  type Ingredient,
  type KitchenQueueItem,
  type MenuItem,
  type Modifier,
  type Order,
  type Reservation,
  type TableSession,
} from './api';

type LoadState<T> = {
  data: T;
  loading: boolean;
  error: string | null;
};

const emptyState = <T,>(data: T): LoadState<T> => ({
  data,
  loading: false,
  error: null,
});

function money(value: string | number) {
  return formatVnd(Number(value));
}

function toNumber(value: FormDataEntryValue | null, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function useRestaurantData() {
  const [tables, setTables] = useState<LoadState<DiningTable[]>>(emptyState([]));
  const [menuItems, setMenuItems] = useState<LoadState<MenuItem[]>>(emptyState([]));
  const [ingredients, setIngredients] = useState<LoadState<Ingredient[]>>(emptyState([]));

  async function reload() {
    setTables((current) => ({ ...current, loading: true, error: null }));
    setMenuItems((current) => ({ ...current, loading: true, error: null }));
    setIngredients((current) => ({ ...current, loading: true, error: null }));

    const [tablesResult, menuResult, ingredientResult] = await Promise.allSettled([
      listTables(),
      listMenuItems(),
      listIngredients(),
    ]);

    setTables({
      data: tablesResult.status === 'fulfilled' ? tablesResult.value : [],
      loading: false,
      error: tablesResult.status === 'rejected' ? tablesResult.reason.message : null,
    });
    setMenuItems({
      data: menuResult.status === 'fulfilled' ? menuResult.value : [],
      loading: false,
      error: menuResult.status === 'rejected' ? menuResult.reason.message : null,
    });
    setIngredients({
      data: ingredientResult.status === 'fulfilled' ? ingredientResult.value : [],
      loading: false,
      error: ingredientResult.status === 'rejected' ? ingredientResult.reason.message : null,
    });
  }

  useEffect(() => {
    void reload();
  }, []);

  return {
    tables,
    menuItems,
    ingredients,
    reload,
  };
}

function ModuleError({ error }: { error: string | null }) {
  if (!error) {
    return null;
  }

  return (
    <div className="rounded-md border border-tomato/30 bg-red-50 px-3 py-2 text-sm text-tomato">
      {error}
    </div>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  action,
}: {
  icon: typeof Table2;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-md bg-stone-100 text-basil">
          <Icon aria-hidden="true" size={19} />
        </span>
        <h2 className="font-semibold">{title}</h2>
      </div>
      {action}
    </div>
  );
}

type TableOperationalStatus = 'EMPTY' | 'RESERVED' | 'WAITING' | 'COOKING' | 'READY';
type OrderWorkflowStep = 'TABLES' | 'MENU' | 'REVIEW' | 'DONE';

const tableStatusMeta: Record<
  TableOperationalStatus,
  { label: string; hint: string; className: string; dotClassName: string }
> = {
  EMPTY: {
    label: 'Bàn trống',
    hint: 'Sẵn sàng nhận khách',
    className: 'border-emerald-200 bg-emerald-50',
    dotClassName: 'bg-basil',
  },
  RESERVED: {
    label: 'Đặt trước',
    hint: 'Có lịch giữ bàn',
    className: 'border-blue-200 bg-blue-50',
    dotClassName: 'bg-blue-600',
  },
  WAITING: {
    label: 'Đang đợi',
    hint: 'Order mới hoặc chờ bếp nhận',
    className: 'border-amber-200 bg-amber-50',
    dotClassName: 'bg-saffron',
  },
  COOKING: {
    label: 'Đang nấu',
    hint: 'Bếp đang xử lý',
    className: 'border-rose-200 bg-rose-50',
    dotClassName: 'bg-tomato',
  },
  READY: {
    label: 'Đã xong',
    hint: 'Có món sẵn sàng/phục vụ',
    className: 'border-sky-200 bg-sky-50',
    dotClassName: 'bg-sky-600',
  },
};

const dishImages: Record<string, string> = {
  FRIED_RICE:
    'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=640&q=80',
  BEEF_SALAD:
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=640&q=80',
  ICED_TEA:
    'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=640&q=80',
  CHICKEN_RICE:
    'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?auto=format&fit=crop&w=640&q=80',
  SEAFOOD_NOODLE:
    'https://images.unsplash.com/photo-1552611052-33e04de081de?auto=format&fit=crop&w=640&q=80',
  PORK_RIBS:
    'https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=640&q=80',
  SPRING_ROLLS:
    'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=640&q=80',
  VEG_SOUP:
    'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=640&q=80',
  LEMON_TEA:
    'https://images.unsplash.com/photo-1497534446932-c925b458314e?auto=format&fit=crop&w=640&q=80',
  FLAN: 'https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=640&q=80',
};

function activeReservationForTable(reservations: Reservation[], tableId: number) {
  const now = Date.now();

  return reservations
    .filter(
      (reservation) =>
        reservation.tableId === tableId &&
        [ReservationStatus.REQUESTED, ReservationStatus.CONFIRMED].includes(reservation.status) &&
        new Date(reservation.requestedAt).getTime() >= now - 60 * 60 * 1000,
    )
    .sort(
      (left, right) => new Date(left.requestedAt).getTime() - new Date(right.requestedAt).getTime(),
    )[0];
}

function getSessionItems(session?: TableSession | null) {
  return session?.orders?.flatMap((order) => order.items ?? []) ?? [];
}

function getTableOperationalStatus(
  table: DiningTable,
  reservation?: Reservation,
): TableOperationalStatus {
  if (!table.openSession) {
    return reservation || table.status === TableStatus.RESERVED ? 'RESERVED' : 'EMPTY';
  }

  const items = getSessionItems(table.openSession);
  if (!items.length) {
    return reservation || table.status === TableStatus.RESERVED ? 'RESERVED' : 'EMPTY';
  }

  if (items.some((item) => item.status === OrderItemStatus.COOKING)) {
    return 'COOKING';
  }
  if (
    items.some((item) =>
      [OrderItemStatus.DRAFT, OrderItemStatus.HOLD, OrderItemStatus.QUEUED].includes(item.status),
    )
  ) {
    return 'WAITING';
  }
  if (items.some((item) => [OrderItemStatus.READY, OrderItemStatus.SERVED].includes(item.status))) {
    return 'READY';
  }

  return 'WAITING';
}

function isItemDeleteLocked(order: Order, item: Order['items'][number]) {
  return order.status !== OrderStatus.PENDING || item.status !== OrderItemStatus.DRAFT;
}

function menuStockLabel(item: MenuItem) {
  const quantities = item.ingredients
    ?.map((entry) => {
      const stock = Number(entry.ingredient.currentStock);
      const quantity = Number(entry.quantity);

      return quantity > 0 ? Math.floor(stock / quantity) : Number.POSITIVE_INFINITY;
    })
    .filter((value) => Number.isFinite(value));

  if (!quantities?.length) {
    return 'Sẵn sàng';
  }

  const stock = Math.max(0, Math.min(...quantities));

  return `${stock} phần`;
}

function dishImage(item: MenuItem) {
  return dishImages[item.sku] ?? dishImages.FRIED_RICE;
}

function isBestseller(item: MenuItem) {
  return ['FRIED_RICE', 'BEEF_SALAD', 'CHICKEN_RICE', 'PORK_RIBS'].includes(item.sku);
}

function formatReservationTime(value: string) {
  return new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Saigon',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatLiveDateTime(value: Date) {
  return value.toLocaleString('vi-VN', {
    timeZone: 'Asia/Saigon',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function useLiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);

    return () => window.clearInterval(timer);
  }, []);

  return now;
}

// ─── Kitchen wait-time helpers ────────────────────────────────────────────────

// Demo scale: 10_000 ms per estimated minute
const DEMO_MINUTE_MS = 10_000;

function kitchenCookRemainingMs(item: KitchenQueueItem, nowMs: number): number {
  if (!item.startedCookingAt) return item.estimatedCookTime * DEMO_MINUTE_MS;
  const startedAt = new Date(item.startedCookingAt).getTime();
  const totalMs = Math.max(5_000, item.estimatedCookTime * DEMO_MINUTE_MS);
  return Math.max(0, totalMs - (nowMs - startedAt));
}

/**
 * Estimate total wait in seconds for all items submitted in a new order:
 * = remaining cook time of current COOKING item
 * + sum of estimated cook time of all QUEUED items
 */
function estimateTotalWaitMs(kitchenQueue: KitchenQueueItem[]): number {
  const nowMs = Date.now();
  const cookingItem = kitchenQueue.find(
    (item) => item.status === OrderItemStatus.COOKING,
  );
  const queuedItems = kitchenQueue.filter(
    (item) => item.status === OrderItemStatus.QUEUED,
  );

  let total = 0;
  if (cookingItem) {
    total += kitchenCookRemainingMs(cookingItem, nowMs);
  }
  for (const qi of queuedItems) {
    total += Math.max(5_000, qi.estimatedCookTime * DEMO_MINUTE_MS);
  }
  return total;
}

function formatWaitDuration(ms: number): string {
  if (ms <= 0) return 'dưới 1 giây';
  const totalSec = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  if (minutes > 0) return `${minutes} phút ${seconds} giây`;
  return `${seconds} giây`;
}

/** Live remaining cook time for a table (for OrderTableCard countdown) */
function useTableCookingCountdown(table: DiningTable): number | null {
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    const items = getSessionItems(table.openSession);
    const cookingItem = items.find((item) => item.status === OrderItemStatus.COOKING);

    if (!cookingItem?.startedCookingAt) {
      setRemainingSec(null);
      return;
    }

    function tick() {
      if (!cookingItem?.startedCookingAt) return;
      const nowMs = Date.now();
      const startedAt = new Date(cookingItem.startedCookingAt).getTime();
      const totalMs = Math.max(5_000, cookingItem.estimatedCookTime * DEMO_MINUTE_MS);
      const rem = Math.max(0, totalMs - (nowMs - startedAt));
      setRemainingSec(Math.ceil(rem / 1000));
    }

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [table]);

  return remainingSec;
}

function orderSubtotal(order: Order | null) {
  return (
    order?.items.reduce((total, item) => total + Number(item.unitPrice) * item.quantity, 0) ?? 0
  );
}

const orderItemStatusLabels: Record<OrderItemStatus, string> = {
  DRAFT: 'Đang chọn',
  HOLD: 'Giữ món',
  QUEUED: 'Chờ bếp',
  COOKING: 'Đang nấu',
  READY: 'Đã xong',
  SERVED: 'Đã phục vụ',
  VOID: 'Đã hủy',
};

function countOrderItemsByStatus(tables: DiningTable[]) {
  const counts = Object.values(OrderItemStatus).reduce(
    (result, status) => ({ ...result, [status]: 0 }),
    {} as Record<OrderItemStatus, number>,
  );

  for (const table of tables) {
    for (const item of getSessionItems(table.openSession)) {
      counts[item.status] += item.quantity;
    }
  }

  return counts;
}

function menuStockValue(item: MenuItem) {
  const quantities = item.ingredients
    ?.map((entry) => {
      const stock = Number(entry.ingredient.currentStock);
      const quantity = Number(entry.quantity);

      return quantity > 0 ? Math.floor(stock / quantity) : Number.POSITIVE_INFINITY;
    })
    .filter((value) => Number.isFinite(value));

  return quantities?.length ? Math.max(0, Math.min(...quantities)) : null;
}

export function Stage1Dashboard({ user }: { user: DemoUser }) {
  const { tables, menuItems, ingredients, reload } = useRestaurantData();
  const navigate = useNavigate();
  const now = useLiveClock();
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const openSessions = uniqueOpenSessions(tables.data);
  const selectedTable =
    tables.data.find((table) => table.id === selectedTableId) ??
    tables.data.find((table) => table.openSession) ??
    tables.data[0] ??
    null;
  const tableStatusCounts = tables.data.reduce(
    (result, table) => {
      if (table.status === TableStatus.INACTIVE) {
        result.inactive += 1;
        return result;
      }

      const status = getTableOperationalStatus(table);
      if (status === 'EMPTY') {
        result.empty += 1;
      } else if (status === 'RESERVED') {
        result.reserved += 1;
      } else {
        result.serving += 1;
      }

      return result;
    },
    { empty: 0, serving: 0, reserved: 0, inactive: 0 },
  );
  const availableTableCount = tableStatusCounts.empty;
  const availableMenuCount = menuItems.data.filter(
    (item) => item.isAvailable && item.isActive,
  ).length;
  const unavailableMenuCount = menuItems.data.filter(
    (item) => !item.isAvailable && item.isActive,
  ).length;
  const lowStockCount = ingredients.data.filter(
    (ingredient) => Number(ingredient.currentStock) <= Number(ingredient.lowStockThreshold),
  ).length;
  const isManager = user.role === UserRole.ADMIN;
  const orderItemStatusCounts = countOrderItemsByStatus(tables.data);
  const activeKitchenCount =
    orderItemStatusCounts.HOLD +
    orderItemStatusCounts.QUEUED +
    orderItemStatusCounts.COOKING +
    orderItemStatusCounts.READY;

  const metrics = [
    { label: 'Bàn mở', value: String(openSessions.length), hint: 'đang phục vụ' },
    { label: 'Bàn trống', value: String(availableTableCount), hint: 'sẵn sàng nhận khách' },
    {
      label: 'Món bán',
      value: String(availableMenuCount),
      hint: `${unavailableMenuCount} món tạm hết`,
    },
    { label: 'Tồn thấp', value: String(lowStockCount), hint: 'cần kiểm kho' },
  ];
  const quickActions = isManager
    ? [
        { to: '/tables', label: 'Bàn', hint: 'Mở, ghép, chuyển', icon: Table2 },
        { to: '/menu', label: 'Thực đơn', hint: 'Món, giá, modifier', icon: Utensils },
        { to: '/inventory', label: 'Kho', hint: 'Tồn và công thức', icon: Package },
        { to: '/kitchen', label: 'Bếp', hint: 'Queue và 86 món', icon: ChefHat },
        { to: '/admin', label: 'Nhân sự', hint: 'Tài khoản và quyền', icon: ShieldCheck },
      ]
    : [
        { to: '/orders', label: 'Order', hint: 'Tạo món gọi thêm', icon: ClipboardList },
        { to: '/payments', label: 'Thanh toán', hint: 'Checkout và split bill', icon: CreditCard },
        { to: '/reports', label: 'Báo cáo', hint: 'Xem nhanh ca làm', icon: Activity },
      ];
  const roleLabel = isManager ? 'Quản lý' : 'Nhân viên';

  const visibleMenuItems = menuItems.data
    .filter((item) => item.isAvailable && item.isActive)
    .slice(0, 8);
  const stockRows = menuItems.data
    .filter((item) => item.isActive)
    .map((item) => ({ item, stock: menuStockValue(item) }))
    .sort((left, right) => (left.stock ?? 9999) - (right.stock ?? 9999))
    .slice(0, 8);

  const tableStatusSummary = [
    { label: 'Trống', value: tableStatusCounts.empty, className: 'bg-emerald-50 text-basil' },
    { label: 'Phục vụ', value: tableStatusCounts.serving, className: 'bg-amber-50 text-saffron' },
    {
      label: 'Đặt trước',
      value: tableStatusCounts.reserved,
      className: 'bg-blue-50 text-blue-700',
    },
    { label: 'Ngưng', value: tableStatusCounts.inactive, className: 'bg-stone-100 text-slate-600' },
  ];

  async function handleDeleteDraftItem(order: Order, item: Order['items'][number]) {
    if (isItemDeleteLocked(order, item)) {
      return;
    }

    await deleteOrderItem(order.id, item.id);
    await reload();
  }

  function handleSelectDashboardTable(table: DiningTable) {
    setSelectedTableId(table.id);

    if (!isManager) {
      navigate(`/orders?tableId=${table.id}&autoOpen=1`);
    }
  }

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Tổng quan ca</h2>
          <p className="text-sm text-slate-500">
            {user.displayName} · {roleLabel}
          </p>
        </div>
        <div className="hidden items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-sm text-slate-600 md:inline-flex">
          <Clock aria-hidden="true" size={16} />
          {formatLiveDateTime(now)}
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium hover:bg-stone-100"
        >
          <RefreshCw aria-hidden="true" size={16} />
          Tải lại
        </button>
      </div>
      <ModuleError error={tables.error ?? menuItems.error ?? ingredients.error} />
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        {quickActions.map((action) => {
          const Icon = action.icon;

          return (
            <Link
              key={action.to}
              to={action.to}
              className="group flex min-h-20 items-center gap-3 rounded-md border border-line bg-white p-3 hover:border-basil hover:bg-emerald-50"
            >
              <span className="grid h-10 w-10 place-items-center rounded-md bg-stone-100 text-basil group-hover:bg-white">
                <Icon aria-hidden="true" size={19} />
              </span>
              <span>
                <span className="block font-semibold">{action.label}</span>
                <span className="block text-sm text-slate-500">{action.hint}</span>
              </span>
            </Link>
          );
        })}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <article key={metric.label} className="rounded-md border border-line bg-white p-4">
            <p className="text-sm text-slate-500">{metric.label}</p>
            <p className="mt-2 text-3xl font-semibold">{metric.value}</p>
            <p className="mt-2 text-sm text-slate-500">{metric.hint}</p>
          </article>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <section className="rounded-md border border-line bg-white">
          <SectionHeader icon={ChefHat} title="Tình trạng bếp realtime" />
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              OrderItemStatus.QUEUED,
              OrderItemStatus.COOKING,
              OrderItemStatus.READY,
              OrderItemStatus.HOLD,
            ].map((status) => (
              <article key={status} className="rounded-md border border-line bg-stone-50 p-3">
                <p className="text-sm text-slate-500">{orderItemStatusLabels[status]}</p>
                <p className="mt-2 text-2xl font-semibold">{orderItemStatusCounts[status]}</p>
              </article>
            ))}
          </div>
          <div className="border-t border-line px-4 py-3 text-sm text-slate-600">
            {activeKitchenCount} món đang nằm trong luồng bếp. Món đã vào bếp sẽ khóa xóa trực tiếp.
          </div>
        </section>
        <section className="rounded-md border border-line bg-white">
          <SectionHeader icon={Package} title="Tình trạng món và số lượng" />
          <div className="grid max-h-72 gap-2 overflow-auto p-4 md:grid-cols-2">
            {stockRows.map(({ item, stock }) => (
              <div
                key={item.id}
                className="grid grid-cols-[1fr_auto] gap-3 rounded-md border border-line px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {item.category?.name ?? 'Món'} · {item.isAvailable ? 'đang bán' : 'tạm hết'}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2 py-1 text-xs font-semibold ${
                    stock !== null && stock <= 10
                      ? 'bg-amber-50 text-saffron'
                      : 'bg-emerald-50 text-basil'
                  }`}
                >
                  {stock === null ? 'Sẵn sàng' : `${stock} phần`}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <section className="rounded-md border border-line bg-white">
          <SectionHeader icon={Table2} title="Sơ đồ bàn thao tác nhanh" />
          <div className="flex flex-wrap gap-2 border-b border-line px-4 py-3">
            {tableStatusSummary.map((status) => (
              <span
                key={status.label}
                className={`rounded-md px-2 py-1 text-xs font-semibold ${status.className}`}
              >
                {status.label}: {status.value}
              </span>
            ))}
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {tables.data.map((table) => (
              <OrderTableCard
                key={table.id}
                table={table}
                selected={table.id === selectedTable?.id}
                onSelect={() => handleSelectDashboardTable(table)}
              />
            ))}
          </div>
        </section>
        <section className="rounded-md border border-line bg-white">
          <SectionHeader icon={Edit3} title="Tùy chỉnh bàn" />
          <div className="space-y-3 p-4">
            {selectedTable ? (
              <>
                <div>
                  <p className="text-xl font-semibold">Bàn {selectedTable.number}</p>
                  <p className="text-sm text-slate-500">
                    {selectedTable.area ?? 'Chưa phân khu'} · {selectedTable.capacity} khách
                  </p>
                </div>
                {isManager ? (
                  <Link
                    to="/tables"
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white"
                  >
                    <Table2 aria-hidden="true" size={16} />
                    Quản lý bàn
                  </Link>
                ) : (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-basil">
                    Click bàn trên sơ đồ sẽ mở ngay màn order của bàn đó. Thanh toán nằm trong menu
                    nhân viên.
                  </div>
                )}
                {isManager ? (
                  <div className="rounded-md border border-line bg-stone-50 p-3 text-sm text-slate-600">
                    Trạng thái: {selectedTable.status} ·{' '}
                    {selectedTable.openSession ? 'đang có phiên bàn mở' : 'không có phiên mở'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedTable.openSession?.orders?.flatMap((order) =>
                      order.items.map((item) => {
                        const locked = isItemDeleteLocked(order, item);

                        return (
                          <div
                            key={`${order.id}-${item.id}`}
                            className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-md border border-line p-2 text-sm"
                          >
                            <div>
                              <p className="font-medium">{item.menuItem.name}</p>
                              <p className="text-xs text-slate-500">
                                x{item.quantity} · {orderItemStatusLabels[item.status]}
                                {locked ? ' · khóa xóa khi đã vào bếp' : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => void handleDeleteDraftItem(order, item)}
                              className="grid h-9 w-9 place-items-center rounded-md border border-line text-slate-700 disabled:cursor-not-allowed disabled:text-slate-300"
                              aria-label="Xóa món"
                              title={locked ? 'Không thể xóa món đang nấu/đã gửi bếp' : 'Xóa món'}
                            >
                              <Trash2 aria-hidden="true" size={16} />
                            </button>
                          </div>
                        );
                      }),
                    )}
                    {!selectedTable.openSession?.orders?.some((order) => order.items.length) ? (
                      <p className="rounded-md border border-line p-3 text-sm text-slate-500">
                        Bàn chưa có món. Click bàn trên sơ đồ để order ngay.
                      </p>
                    ) : null}
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">Chưa có dữ liệu bàn.</p>
            )}
          </div>
        </section>
      </div>
      <section className="rounded-md border border-line bg-white">
        <SectionHeader icon={Utensils} title="Món có thể bán" />
        <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleMenuItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3 rounded-md border border-line p-2"
            >
              <img
                src={dishImage(item)}
                alt={item.name}
                className="h-16 w-16 rounded-md object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item.name}</p>
                <p className="text-sm text-slate-500">
                  {money(item.price)} · còn {menuStockLabel(item)}
                </p>
              </div>
            </div>
          ))}
          {!menuItems.data.length ? (
            <p className="px-4 py-6 text-sm text-slate-500">Chưa có dữ liệu thực đơn.</p>
          ) : null}
        </div>
      </section>
    </section>
  );
}

export function TablesPage() {
  const [tables, setTables] = useState<LoadState<DiningTable[]>>(emptyState([]));
  const [selectedTableIds, setSelectedTableIds] = useState<number[]>([]);
  const [guestCount, setGuestCount] = useState(2);
  const [message, setMessage] = useState<string | null>(null);

  async function reload() {
    setTables((current) => ({ ...current, loading: true, error: null }));
    try {
      setTables({ data: await listTables(), loading: false, error: null });
    } catch (error) {
      setTables({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được bàn.',
      });
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleCreateTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await createTable({
      number: String(form.get('number') ?? ''),
      capacity: toNumber(form.get('capacity'), 4),
      area: String(form.get('area') ?? ''),
    });
    event.currentTarget.reset();
    setMessage('Đã tạo bàn mới.');
    await reload();
  }

  async function handleOpenSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTableIds.length) {
      setMessage('Chọn ít nhất một bàn trống.');
      return;
    }
    await openTableSession({
      tableIds: selectedTableIds,
      guestCount,
    });
    setSelectedTableIds([]);
    setMessage('Đã mở phiên bàn.');
    await reload();
  }

  const availableTables = tables.data.filter((table) => table.status === TableStatus.AVAILABLE);

  return (
    <section className="grid gap-4 xl:grid-cols-[1.5fr_0.9fr]">
      <div className="rounded-md border border-line bg-white">
        <SectionHeader
          icon={Table2}
          title="Sơ đồ bàn"
          action={
            <button
              type="button"
              onClick={() => void reload()}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm"
            >
              <RefreshCw aria-hidden="true" size={16} />
              Tải lại
            </button>
          }
        />
        <div className="space-y-3 p-4">
          <ModuleError error={tables.error} />
          {message ? <p className="text-sm text-basil">{message}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {tables.data.map((table) => (
              <TableTile
                key={table.id}
                table={table}
                allTables={tables.data}
                onChanged={reload}
                selected={selectedTableIds.includes(table.id)}
                onToggle={() =>
                  setSelectedTableIds((current) =>
                    current.includes(table.id)
                      ? current.filter((id) => id !== table.id)
                      : [...current, table.id],
                  )
                }
              />
            ))}
          </div>
        </div>
      </div>
      <aside className="space-y-4">
        <form onSubmit={handleOpenSession} className="rounded-md border border-line bg-white">
          <SectionHeader icon={Plus} title="Mở phiên bàn" />
          <div className="space-y-3 p-4">
            <label className="block text-sm font-medium">Số khách</label>
            <input
              type="number"
              min={1}
              value={guestCount}
              onChange={(event) => setGuestCount(Number(event.target.value))}
              className="h-10 w-full rounded-md border border-line px-3 text-sm"
            />
            <p className="text-sm text-slate-500">
              Đã chọn: {selectedTableIds.length ? selectedTableIds.join(', ') : 'chưa chọn bàn'}
            </p>
            <button className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white">
              <Plus aria-hidden="true" size={16} />
              Mở phiên
            </button>
          </div>
        </form>
        <form onSubmit={handleCreateTable} className="rounded-md border border-line bg-white">
          <SectionHeader icon={Edit3} title="Thêm bàn" />
          <div className="grid gap-3 p-4">
            <input
              name="number"
              placeholder="Số bàn"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="capacity"
              type="number"
              min={1}
              defaultValue={4}
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="area"
              placeholder="Khu vực"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <button className="h-10 rounded-md border border-line bg-white text-sm font-semibold hover:bg-stone-100">
              Tạo bàn
            </button>
          </div>
        </form>
        <div className="rounded-md border border-line bg-white p-4 text-sm text-slate-600">
          Bàn trống có thể chọn để ghép bàn. Bàn đang phục vụ có thao tác chuyển bàn hoặc tách khỏi
          nhóm ghép. Còn trống: {availableTables.length}
        </div>
      </aside>
    </section>
  );
}

function TableTile({
  table,
  allTables,
  selected,
  onToggle,
  onChanged,
}: {
  table: DiningTable;
  allTables: DiningTable[];
  selected: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void>;
}) {
  const [targetId, setTargetId] = useState('');
  const isAvailable = table.status === TableStatus.AVAILABLE;
  const session = table.openSession;
  const movableTargets = allTables.filter(
    (target) => target.status === TableStatus.AVAILABLE && target.id !== table.id,
  );

  async function handleTransfer() {
    if (!session || !targetId) {
      return;
    }
    await transferTable(session.id, {
      fromTableId: table.id,
      toTableId: Number(targetId),
      reason: 'Chuyển bàn từ màn GĐ1',
    });
    setTargetId('');
    await onChanged();
  }

  async function handleUnmerge() {
    if (!session) {
      return;
    }
    await unmergeTable(session.id, {
      tableId: table.id,
      reason: 'Tách bàn từ màn GĐ1',
    });
    await onChanged();
  }

  return (
    <article
      className={`rounded-md border p-3 ${selected ? 'border-basil bg-emerald-50' : 'border-line bg-white'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">Bàn {table.number}</p>
          <p className="text-sm text-slate-500">
            {table.area ?? 'Chưa phân khu'} · {table.capacity} khách
          </p>
        </div>
        <span
          className={`rounded-md px-2 py-1 text-xs font-medium ${isAvailable ? 'bg-emerald-50 text-basil' : 'bg-amber-50 text-saffron'}`}
        >
          {isAvailable ? 'Trống' : 'Đang phục vụ'}
        </span>
      </div>
      {isAvailable ? (
        <button
          type="button"
          onClick={onToggle}
          className="mt-3 h-9 w-full rounded-md border border-line text-sm font-medium hover:bg-stone-100"
        >
          {selected ? 'Bỏ chọn' : 'Chọn ghép/mở'}
        </button>
      ) : null}
      {session ? (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          <p className="text-sm text-slate-600">
            Phiên #{session.id} · {displaySession(session)}
          </p>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select
              value={targetId}
              onChange={(event) => setTargetId(event.target.value)}
              className="h-9 rounded-md border border-line px-2 text-sm"
            >
              <option value="">Chuyển tới</option>
              {movableTargets.map((target) => (
                <option key={target.id} value={target.id}>
                  Bàn {target.number}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleTransfer()}
              className="grid h-9 w-9 place-items-center rounded-md border border-line"
              aria-label="Chuyển bàn"
            >
              <Shuffle aria-hidden="true" size={16} />
            </button>
          </div>
          {(session.tables?.length ?? 0) > 1 ? (
            <button
              type="button"
              onClick={() => void handleUnmerge()}
              className="h-9 w-full rounded-md border border-line text-sm hover:bg-stone-100"
            >
              Tách khỏi nhóm
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function MenuPage() {
  const [items, setItems] = useState<LoadState<MenuItem[]>>(emptyState([]));
  const [categories, setCategories] = useState<Category[]>([]);
  const [modifiers, setModifiers] = useState<Modifier[]>([]);
  const [selectedModifierIds, setSelectedModifierIds] = useState<number[]>([]);

  async function reload() {
    setItems((current) => ({ ...current, loading: true, error: null }));
    try {
      const [nextItems, nextCategories, nextModifiers] = await Promise.all([
        listMenuItems(),
        listCategories(),
        listModifiers(),
      ]);
      setItems({ data: nextItems, loading: false, error: null });
      setCategories(nextCategories);
      setModifiers(nextModifiers);
    } catch (error) {
      setItems({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được menu.',
      });
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleCreateItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await createMenuItem({
      sku: String(form.get('sku') ?? ''),
      name: String(form.get('name') ?? ''),
      price: toNumber(form.get('price')),
      categoryId: toNumber(form.get('categoryId')),
      estimatedCookTime: toNumber(form.get('estimatedCookTime'), 10),
      modifierIds: selectedModifierIds,
    });
    event.currentTarget.reset();
    setSelectedModifierIds([]);
    await reload();
  }

  async function handleCreateModifier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await createModifier({
      code: String(form.get('code') ?? ''),
      name: String(form.get('name') ?? ''),
      price: toNumber(form.get('price')),
    });
    event.currentTarget.reset();
    await reload();
  }

  return (
    <section className="grid gap-4 xl:grid-cols-[1.4fr_0.9fr]">
      <div className="rounded-md border border-line bg-white">
        <SectionHeader icon={Utensils} title="Thực đơn" />
        <div className="space-y-3 p-4">
          <ModuleError error={items.error} />
          <div className="grid gap-3 md:grid-cols-2">
            {items.data.map((item) => (
              <article key={item.id} className="rounded-md border border-line p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{item.name}</p>
                    <p className="text-sm text-slate-500">
                      {item.category?.name ?? 'Chưa phân loại'}
                    </p>
                  </div>
                  <p className="font-semibold">{money(item.price)}</p>
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  {item.estimatedCookTime} phút ·{' '}
                  {item.modifiers.map((entry) => entry.modifier.name).join(', ') ||
                    'Không modifier'}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void updateMenuItem(item.id, { isAvailable: !item.isAvailable }).then(reload)
                  }
                  className={`mt-3 h-9 rounded-md px-3 text-sm font-medium ${
                    item.isAvailable ? 'bg-emerald-50 text-basil' : 'bg-stone-200 text-slate-600'
                  }`}
                >
                  {item.isAvailable ? 'Đang bán' : 'Tạm hết'}
                </button>
              </article>
            ))}
          </div>
        </div>
      </div>
      <aside className="space-y-4">
        <form onSubmit={handleCreateItem} className="rounded-md border border-line bg-white">
          <SectionHeader icon={Plus} title="Thêm món" />
          <div className="grid gap-3 p-4">
            <input
              name="sku"
              placeholder="SKU"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="name"
              placeholder="Tên món"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="price"
              type="number"
              placeholder="Giá"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="estimatedCookTime"
              type="number"
              defaultValue={10}
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <select name="categoryId" className="h-10 rounded-md border border-line px-3 text-sm">
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <ModifierChecklist
              modifiers={modifiers}
              selectedIds={selectedModifierIds}
              onChange={setSelectedModifierIds}
            />
            <button className="h-10 rounded-md bg-basil text-sm font-semibold text-white">
              Tạo món
            </button>
          </div>
        </form>
        <form onSubmit={handleCreateModifier} className="rounded-md border border-line bg-white">
          <SectionHeader icon={Edit3} title="Thêm modifier" />
          <div className="grid gap-3 p-4">
            <input
              name="code"
              placeholder="Mã"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="name"
              placeholder="Tên modifier"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="price"
              type="number"
              placeholder="Giá cộng"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <button className="h-10 rounded-md border border-line bg-white text-sm font-semibold hover:bg-stone-100">
              Tạo modifier
            </button>
          </div>
        </form>
      </aside>
    </section>
  );
}

export function InventoryPage() {
  const [ingredients, setIngredients] = useState<LoadState<Ingredient[]>>(emptyState([]));
  const [lowStock, setLowStock] = useState<Ingredient[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

  async function reload() {
    setIngredients((current) => ({ ...current, loading: true, error: null }));
    try {
      const [nextIngredients, nextLowStock, nextItems] = await Promise.all([
        listIngredients(),
        listLowStock(),
        listMenuItems(),
      ]);
      setIngredients({ data: nextIngredients, loading: false, error: null });
      setLowStock(nextLowStock);
      setMenuItems(nextItems);
    } catch (error) {
      setIngredients({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được kho.',
      });
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleCreateIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await createIngredient({
      code: String(form.get('code') ?? ''),
      name: String(form.get('name') ?? ''),
      unit: String(form.get('unit') ?? ''),
      currentStock: toNumber(form.get('currentStock')),
      lowStockThreshold: toNumber(form.get('lowStockThreshold')),
    });
    event.currentTarget.reset();
    await reload();
  }

  async function handleRecipe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await upsertRecipeIngredient(toNumber(form.get('menuItemId')), {
      ingredientId: toNumber(form.get('ingredientId')),
      quantity: toNumber(form.get('quantity'), 0.1),
    });
    event.currentTarget.reset();
    await reload();
  }

  return (
    <section className="grid gap-4 xl:grid-cols-[1.4fr_0.9fr]">
      <div className="rounded-md border border-line bg-white">
        <SectionHeader icon={Package} title="Kho nguyên liệu" />
        <div className="space-y-3 p-4">
          <ModuleError error={ingredients.error} />
          {lowStock.length ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-saffron">
              {lowStock.length} nguyên liệu dưới ngưỡng; kiểm tra món liên quan trước khi 86'd ở
              GĐ2.
            </div>
          ) : null}
          <div className="grid gap-3 md:grid-cols-2">
            {ingredients.data.map((ingredient) => (
              <IngredientTile key={ingredient.id} ingredient={ingredient} onChanged={reload} />
            ))}
          </div>
        </div>
      </div>
      <aside className="space-y-4">
        <form onSubmit={handleCreateIngredient} className="rounded-md border border-line bg-white">
          <SectionHeader icon={Plus} title="Thêm nguyên liệu" />
          <div className="grid gap-3 p-4">
            <input
              name="code"
              placeholder="Mã"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="name"
              placeholder="Tên"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="unit"
              placeholder="Đơn vị"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="currentStock"
              type="number"
              step="0.001"
              placeholder="Tồn kho"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <input
              name="lowStockThreshold"
              type="number"
              step="0.001"
              placeholder="Ngưỡng thấp"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <button className="h-10 rounded-md bg-basil text-sm font-semibold text-white">
              Tạo nguyên liệu
            </button>
          </div>
        </form>
        <form onSubmit={handleRecipe} className="rounded-md border border-line bg-white">
          <SectionHeader icon={Edit3} title="Gắn công thức" />
          <div className="grid gap-3 p-4">
            <select name="menuItemId" className="h-10 rounded-md border border-line px-3 text-sm">
              {menuItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select name="ingredientId" className="h-10 rounded-md border border-line px-3 text-sm">
              {ingredients.data.map((ingredient) => (
                <option key={ingredient.id} value={ingredient.id}>
                  {ingredient.name}
                </option>
              ))}
            </select>
            <input
              name="quantity"
              type="number"
              step="0.001"
              placeholder="Định lượng"
              className="h-10 rounded-md border border-line px-3 text-sm"
            />
            <button className="h-10 rounded-md border border-line bg-white text-sm font-semibold hover:bg-stone-100">
              Lưu công thức
            </button>
          </div>
        </form>
      </aside>
    </section>
  );
}

function IngredientTile({
  ingredient,
  onChanged,
}: {
  ingredient: Ingredient;
  onChanged: () => Promise<void>;
}) {
  const [stock, setStock] = useState(String(ingredient.currentStock));
  const low = Number(ingredient.currentStock) <= Number(ingredient.lowStockThreshold);

  async function saveStock() {
    await updateIngredient(ingredient.id, {
      currentStock: Number(stock),
    });
    await onChanged();
  }

  return (
    <article className="rounded-md border border-line p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{ingredient.name}</p>
          <p className="text-sm text-slate-500">
            {ingredient.code} · {ingredient.unit}
          </p>
        </div>
        <span
          className={`rounded-md px-2 py-1 text-xs ${low ? 'bg-amber-50 text-saffron' : 'bg-emerald-50 text-basil'}`}
        >
          {low ? 'Thấp' : 'Ổn'}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <input
          value={stock}
          onChange={(event) => setStock(event.target.value)}
          type="number"
          step="0.001"
          className="h-9 rounded-md border border-line px-2 text-sm"
        />
        <button
          type="button"
          onClick={() => void saveStock()}
          className="h-9 rounded-md border border-line px-3 text-sm"
        >
          Lưu
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Ngưỡng thấp: {ingredient.lowStockThreshold}</p>
    </article>
  );
}

export function OrdersPage({ user }: { user: DemoUser }) {
  const [searchParams] = useSearchParams();
  const now = useLiveClock();
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [orders, setOrders] = useState<LoadState<Order[]>>(emptyState([]));
  const [step, setStep] = useState<OrderWorkflowStep>('TABLES');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [guestCount, setGuestCount] = useState(2);
  const [sendAsHold, setSendAsHold] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [handledQuickTableId, setHandledQuickTableId] = useState<number | null>(null);
  const [kitchenWaitMs, setKitchenWaitMs] = useState<number | null>(null);
  const requestedTableId = Number(searchParams.get('tableId')) || null;
  const shouldAutoOpenTable = searchParams.get('autoOpen') === '1';

  const selectedTable = tables.find((table) => table.id === selectedTableId) ?? null;
  const selectedReservation = selectedTable
    ? activeReservationForTable(reservations, selectedTable.id)
    : undefined;
  const selectedOrder =
    orders.data.find((order) => order.id === selectedOrderId) ??
    orders.data.find((order) => order.status === OrderStatus.PENDING) ??
    orders.data[0] ??
    null;
  const pendingOrder = orders.data.find((order) => order.status === OrderStatus.PENDING) ?? null;
  const activeOrder = pendingOrder ?? selectedOrder;
  const availableMenuItems = menuItems.filter((item) => item.isAvailable && item.isActive);

  const reloadBase = useCallback(async () => {
    const [nextTables, nextMenuItems, nextReservations] = await Promise.all([
      listTables(),
      listMenuItems(),
      listReservations(user.username),
    ]);

    setTables(nextTables);
    setMenuItems(nextMenuItems);
    setReservations(nextReservations);
  }, [user.username]);

  const reloadOrders = useCallback(
    async (sessionId = selectedSessionId) => {
      if (!sessionId) {
        setOrders(emptyState([]));
        return;
      }

      setOrders((current) => ({ ...current, loading: true, error: null }));
      try {
        const nextOrders = await listSessionOrders(sessionId);
        setOrders({ data: nextOrders, loading: false, error: null });
        setSelectedOrderId((current) =>
          current && nextOrders.some((order) => order.id === current)
            ? current
            : (nextOrders.find((order) => order.status === OrderStatus.PENDING)?.id ??
              nextOrders[0]?.id ??
              null),
        );
      } catch (error) {
        setOrders({
          data: [],
          loading: false,
          error: error instanceof Error ? error.message : 'Không tải được order.',
        });
      }
    },
    [selectedSessionId],
  );

  useEffect(() => {
    void reloadBase().catch(() => {
      setTables([]);
      setMenuItems([]);
      setReservations([]);
    });
  }, [reloadBase]);

  useEffect(() => {
    const socket = io(realtimeBaseUrl);
    const refresh = () => {
      void reloadBase();
      void reloadOrders();
    };

    socket.on(RealtimeEvent.TableUpdated, refresh);
    socket.on(RealtimeEvent.OrderSent, refresh);
    socket.on(RealtimeEvent.OrderItemStatusChanged, refresh);
    socket.on(RealtimeEvent.MenuItemAvailabilityChanged, refresh);

    return () => {
      socket.disconnect();
    };
  }, [reloadBase, reloadOrders]);

  useEffect(() => {
    void reloadOrders();
  }, [reloadOrders]);

  const selectTable = useCallback(
    async (table: DiningTable, options: { autoOpenEmpty?: boolean } = {}) => {
      setSelectedTableId(table.id);
      setMessage(null);

      if (table.openSession) {
        setSelectedSessionId(table.openSession.id);
        setStep('MENU');
        await reloadOrders(table.openSession.id);
        return;
      }

      const reservation = activeReservationForTable(reservations, table.id);
      if (options.autoOpenEmpty && !reservation) {
        const session = await openTableSession({
          tableIds: [table.id],
          guestCount,
        });
        setSelectedSessionId(session.id);
        setStep('MENU');
        await Promise.all([reloadBase(), reloadOrders(session.id)]);
        return;
      }

      setSelectedSessionId(null);
      setOrders(emptyState([]));
      setStep('TABLES');
    },
    [guestCount, reloadBase, reloadOrders, reservations],
  );

  useEffect(() => {
    if (!requestedTableId || handledQuickTableId === requestedTableId || !tables.length) {
      return;
    }

    const table = tables.find((entry) => entry.id === requestedTableId);
    if (!table) {
      return;
    }

    setHandledQuickTableId(requestedTableId);
    void selectTable(table, { autoOpenEmpty: shouldAutoOpenTable });
  }, [handledQuickTableId, requestedTableId, selectTable, shouldAutoOpenTable, tables]);

  async function handleOpenTable() {
    if (!selectedTable) {
      return;
    }

    setMessage(null);
    const session = await openTableSession({
      tableIds: [selectedTable.id],
      guestCount,
    });
    setSelectedSessionId(session.id);
    setStep('MENU');
    await Promise.all([reloadBase(), reloadOrders(session.id)]);
  }

  async function handleSeatReservation() {
    if (!selectedReservation || !selectedTable) {
      return;
    }

    const reservation = await seatReservation(selectedReservation.id, {
      actorUsername: user.username,
      tableId: selectedTable.id,
      guestCount: selectedReservation.partySize,
    });
    setSelectedSessionId(reservation.tableSessionId);
    setStep('MENU');
    await Promise.all([reloadBase(), reloadOrders(reservation.tableSessionId ?? undefined)]);
  }

  async function ensurePendingOrder() {
    if (!selectedSessionId) {
      throw new Error('Chọn bàn trước khi thêm món.');
    }
    if (pendingOrder) {
      return pendingOrder;
    }

    const order = await createOrder({ tableSessionId: selectedSessionId });
    setSelectedOrderId(order.id);
    await reloadOrders(selectedSessionId);

    return order;
  }

  async function handleAddMenuItem(menuItem: MenuItem, quantity: number, modifierIds: number[]) {
    setMessage(null);
    try {
      const order = await ensurePendingOrder();
      await addOrderItem(order.id, {
        menuItemId: menuItem.id,
        quantity,
        modifierIds,
      });
      setMessage(`Đã thêm ${menuItem.name}.`);
      setStep('REVIEW');
      await reloadOrders(order.tableSessionId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thêm được món.');
    }
  }

  async function changeItemQuantity(item: Order['items'][number], quantity: number) {
    if (!activeOrder || activeOrder.status !== OrderStatus.PENDING || quantity < 1) {
      return;
    }
    await updateOrderItem(activeOrder.id, item.id, {
      menuItemId: item.menuItemId,
      quantity,
      modifierIds: item.modifiers.map((entry) => entry.modifier.id),
      note: item.note ?? '',
    });
    await reloadOrders(activeOrder.tableSessionId);
  }

  async function handleDeleteItem(item: Order['items'][number]) {
    if (!activeOrder || isItemDeleteLocked(activeOrder, item)) {
      return;
    }

    await deleteOrderItem(activeOrder.id, item.id);
    await reloadOrders(activeOrder.tableSessionId);
  }

  async function handleDeleteOrder() {
    if (!activeOrder || activeOrder.status !== OrderStatus.PENDING) {
      return;
    }

    await deleteOrder(activeOrder.id);
    setMessage(`Đã xóa đơn ${activeOrder.code}.`);
    setSelectedOrderId(null);
    setStep('MENU');
    await Promise.all([reloadBase(), reloadOrders(activeOrder.tableSessionId)]);
  }

  async function handlePrintTemporaryAndSend() {
    if (!activeOrder || activeOrder.status !== OrderStatus.PENDING || !activeOrder.items.length) {
      return;
    }

    // Snapshot kitchen queue BEFORE sending to compute wait time for the customer
    const kitchenSnapshot = await listKitchenQueue().catch(() => []);
    const waitMs = estimateTotalWaitMs(kitchenSnapshot);

    await sendOrder(activeOrder.id, { holdItems: sendAsHold });
    setSendAsHold(false);
    setStep('DONE');
    setKitchenWaitMs(waitMs);

    const waitText =
      waitMs > 0
        ? `Khách chờ khoảng ~${formatWaitDuration(waitMs)}.`
        : 'Order đã vào hàng đợi bếp.';
    setMessage(`✅ Đã in tạm và gửi bếp · ${waitText}`);
    window.print();
    await Promise.all([reloadBase(), reloadOrders(activeOrder.tableSessionId)]);
  }

  async function handleCreateFollowUpOrder() {
    if (!selectedSessionId) {
      return;
    }

    const order = await createOrder({ tableSessionId: selectedSessionId });
    setSelectedOrderId(order.id);
    setStep('MENU');
    await reloadOrders(selectedSessionId);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Order theo bàn</h2>
          <p className="text-sm text-slate-500">
            Chọn bàn, chọn món, kiểm tra order rồi in tạm để đẩy món vào hàng đợi bếp.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-sm text-slate-600">
          <Clock aria-hidden="true" size={16} />
          {formatLiveDateTime(now)}
        </div>
        {step !== 'TABLES' ? (
          <button
            type="button"
            onClick={() => setStep('TABLES')}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-medium hover:bg-stone-100"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            Quay lại sơ đồ bàn
          </button>
        ) : null}
      </div>
      {message ? (
        <div className="rounded-md border border-line bg-white px-3 py-2 text-sm text-slate-700">
          {message}
        </div>
      ) : null}

      {step === 'TABLES' ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
          <section className="rounded-md border border-line bg-white">
            <SectionHeader
              icon={Table2}
              title="Sơ đồ bàn"
              action={
                <button
                  type="button"
                  onClick={() => void reloadBase()}
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm"
                >
                  <RefreshCw aria-hidden="true" size={16} />
                  Tải lại
                </button>
              }
            />
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
              {tables.map((table) => {
                const reservation = activeReservationForTable(reservations, table.id);

                return (
                  <OrderTableCard
                    key={table.id}
                    table={table}
                    reservation={reservation}
                    selected={table.id === selectedTableId}
                    onSelect={() => void selectTable(table, { autoOpenEmpty: true })}
                  />
                );
              })}
            </div>
          </section>
          <aside className="rounded-md border border-line bg-white">
            <SectionHeader icon={ClipboardList} title="Bàn đang chọn" />
            <div className="space-y-3 p-4">
              {selectedTable ? (
                <>
                  <div>
                    <p className="text-2xl font-semibold">Bàn {selectedTable.number}</p>
                    <p className="text-sm text-slate-500">
                      {selectedTable.area ?? 'Chưa phân khu'} · {selectedTable.capacity} khách
                    </p>
                  </div>
                  {selectedReservation ? (
                    <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700">
                      Đặt trước {formatReservationTime(selectedReservation.requestedAt)} ·{' '}
                      {selectedReservation.partySize} khách
                    </div>
                  ) : null}
                  {selectedTable.openSession ? (
                    <button
                      type="button"
                      onClick={() => void selectTable(selectedTable)}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white"
                    >
                      <Utensils aria-hidden="true" size={16} />
                      Vào chọn món
                    </button>
                  ) : selectedReservation ? (
                    <button
                      type="button"
                      onClick={() => void handleSeatReservation()}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white"
                    >
                      <Users aria-hidden="true" size={16} />
                      Nhận khách & order
                    </button>
                  ) : (
                    <>
                      <label className="text-sm font-medium">Số khách</label>
                      <input
                        type="number"
                        min={1}
                        value={guestCount}
                        onChange={(event) => setGuestCount(Number(event.target.value))}
                        className="h-10 w-full rounded-md border border-line px-3 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleOpenTable()}
                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white"
                      >
                        <Plus aria-hidden="true" size={16} />
                        Mở bàn & order
                      </button>
                    </>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">Chọn một bàn trên sơ đồ để bắt đầu order.</p>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      {step !== 'TABLES' ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <section className="rounded-md border border-line bg-white">
            <SectionHeader
              icon={Utensils}
              title={selectedTable ? `Menu bàn ${selectedTable.number}` : 'Menu'}
              action={
                <button
                  type="button"
                  onClick={() => setStep('REVIEW')}
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm"
                >
                  <ShoppingCart aria-hidden="true" size={16} />
                  Xem order
                </button>
              }
            />
            <div className="grid gap-4 p-4 md:grid-cols-2 2xl:grid-cols-3">
              {availableMenuItems.map((item) => (
                <DishCard key={item.id} item={item} onAdd={handleAddMenuItem} />
              ))}
              {!availableMenuItems.length ? (
                <p className="text-sm text-slate-500">Chưa có món đang bán.</p>
              ) : null}
            </div>
          </section>
          <OrderReviewPanel
            order={activeOrder}
            loading={orders.loading}
            error={orders.error}
            sendAsHold={sendAsHold}
            onSendAsHoldChange={setSendAsHold}
            onQuantityChange={changeItemQuantity}
            onDelete={handleDeleteItem}
            onDeleteOrder={() => void handleDeleteOrder()}
            onBackToTables={() => setStep('TABLES')}
            onPrintTemporary={() => void handlePrintTemporaryAndSend()}
            onCreateFollowUp={() => void handleCreateFollowUpOrder()}
            completed={step === 'DONE'}
          />
        </div>
      ) : null}
    </section>
  );
}

function OrderTableCard({
  table,
  reservation,
  selected,
  onSelect,
}: {
  table: DiningTable;
  reservation?: Reservation;
  selected: boolean;
  onSelect: () => void;
}) {
  const status = getTableOperationalStatus(table, reservation);
  const meta = tableStatusMeta[status];
  const itemCount = getSessionItems(table.openSession).length;
  const cookingCountdownSec = useTableCookingCountdown(table);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`min-h-36 rounded-2xl border-2 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
        selected ? 'ring-2 ring-basil ring-offset-2' : ''
      } ${meta.className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-3xl font-bold leading-none">Bàn {table.number}</p>
          <p className="mt-2 flex items-center gap-1 text-sm text-slate-600">
            <Users aria-hidden="true" size={14} />
            {table.area ?? 'Chưa phân khu'} · {table.capacity} khách
          </p>
        </div>
        <span
          className={`mt-1 h-3 w-3 rounded-full ${
            status === 'WAITING' || status === 'COOKING' ? 'animate-pulse' : ''
          } ${meta.dotClassName}`}
          aria-hidden="true"
        />
      </div>
      <div className="mt-4">
        <span className="inline-flex items-center rounded-full bg-white/70 px-3 py-1 text-sm font-semibold text-slate-700">
          {meta.label}
        </span>
        <p className="mt-2 text-sm text-slate-600">
          {reservation ? formatReservationTime(reservation.requestedAt) : meta.hint}
        </p>
      </div>
      {table.openSession && itemCount > 0 ? (
        <p className="mt-3 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-slate-600">
          {table.openSession.orders?.length ?? 0} order · {itemCount} món
        </p>
      ) : null}
      {/* Cooking countdown badge */}
      {status === 'COOKING' && cookingCountdownSec !== null ? (
        <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
          <Clock aria-hidden="true" size={11} />
          Còn {cookingCountdownSec}s
        </div>
      ) : null}
    </button>
  );
}

function DishCard({
  item,
  onAdd,
}: {
  item: MenuItem;
  onAdd: (item: MenuItem, quantity: number, modifierIds: number[]) => void;
}) {
  const [customizing, setCustomizing] = useState(false);
  const modifiers = item.modifiers.map((entry) => entry.modifier);

  return (
    <>
      <article className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
        <button
          type="button"
          onClick={() => setCustomizing(true)}
          className="block w-full text-left"
        >
          <div className="relative aspect-[4/3] bg-stone-100">
            <img src={dishImage(item)} alt={item.name} className="h-full w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent" />
            {isBestseller(item) ? (
              <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-saffron px-2 py-1 text-xs font-bold text-white shadow-sm">
                <Star aria-hidden="true" size={13} fill="currentColor" />
                Bestseller
              </span>
            ) : null}
            <span className="absolute bottom-3 right-3 rounded-full bg-white px-3 py-1 text-sm font-bold text-ink shadow-sm">
              {money(item.price)}
            </span>
          </div>
          <div className="space-y-3 p-3">
            <div>
              <p className="font-semibold">{item.name}</p>
              <p className="line-clamp-2 text-sm text-slate-500">
                {item.description ?? item.category?.name ?? 'Món nhà hàng'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-slate-600">
              <span className="rounded-full bg-stone-100 px-2 py-1">
                Còn {menuStockLabel(item)}
              </span>
              <span className="rounded-full bg-stone-100 px-2 py-1">
                {item.estimatedCookTime} phút
              </span>
              {modifiers.length ? (
                <span className="rounded-full bg-emerald-50 px-2 py-1 text-basil">
                  {modifiers.length} topping
                </span>
              ) : null}
            </div>
          </div>
        </button>
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => setCustomizing(true)}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-basil px-3 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <ShoppingCart aria-hidden="true" size={16} />
            Chọn món
          </button>
        </div>
      </article>
      {customizing ? (
        <DishCustomizer
          item={item}
          modifiers={modifiers}
          onClose={() => setCustomizing(false)}
          onAdd={(quantity, modifierIds) => {
            onAdd(item, quantity, modifierIds);
            setCustomizing(false);
          }}
        />
      ) : null}
    </>
  );
}

function DishCustomizer({
  item,
  modifiers,
  onClose,
  onAdd,
}: {
  item: MenuItem;
  modifiers: Modifier[];
  onClose: () => void;
  onAdd: (quantity: number, modifierIds: number[]) => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const selectedModifiers = modifiers.filter((modifier) => selectedIds.includes(modifier.id));
  const lineTotal =
    (Number(item.price) +
      selectedModifiers.reduce((sum, modifier) => sum + Number(modifier.price), 0)) *
    quantity;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative h-52 shrink-0 bg-stone-100">
          <img src={dishImage(item)} alt={item.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/45 text-white"
            aria-label="Đóng"
          >
            <X aria-hidden="true" size={18} />
          </button>
          {isBestseller(item) ? (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-saffron px-3 py-1 text-xs font-bold uppercase text-white">
              <Star aria-hidden="true" size={12} fill="currentColor" />
              Bestseller
            </span>
          ) : null}
        </div>
        <div className="flex-1 space-y-4 overflow-auto p-4">
          <div>
            <h3 className="text-xl font-semibold">{item.name}</h3>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              {item.description ?? item.category?.name ?? 'Món nhà hàng'}
            </p>
            <p className="mt-2 text-2xl font-bold text-saffron">{money(item.price)}</p>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-slate-700">Topping</p>
            <ModifierChecklist
              modifiers={modifiers}
              selectedIds={selectedIds}
              onChange={setSelectedIds}
            />
          </div>
        </div>
        <div className="shrink-0 border-t border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="inline-flex items-center overflow-hidden rounded-xl bg-stone-100">
              <button
                type="button"
                onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                className="grid h-11 w-11 place-items-center text-slate-700 disabled:text-slate-300"
                disabled={quantity <= 1}
                aria-label="Giảm số lượng"
              >
                <Minus aria-hidden="true" size={17} />
              </button>
              <span className="min-w-10 text-center font-bold">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((current) => current + 1)}
                className="grid h-11 w-11 place-items-center text-slate-700"
                aria-label="Tăng số lượng"
              >
                <Plus aria-hidden="true" size={17} />
              </button>
            </div>
            <p className="text-lg font-bold">{money(lineTotal)}</p>
          </div>
          <button
            type="button"
            onClick={() => onAdd(quantity, selectedIds)}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-basil px-4 text-sm font-bold text-white hover:bg-emerald-800"
          >
            <ShoppingCart aria-hidden="true" size={18} />
            Thêm vào order · {money(lineTotal)}
          </button>
        </div>
      </div>
    </div>
  );
}

function OrderReviewPanel({
  order,
  loading,
  error,
  sendAsHold,
  completed,
  onSendAsHoldChange,
  onQuantityChange,
  onDelete,
  onDeleteOrder,
  onBackToTables,
  onPrintTemporary,
  onCreateFollowUp,
}: {
  order: Order | null;
  loading: boolean;
  error: string | null;
  sendAsHold: boolean;
  completed: boolean;
  onSendAsHoldChange: (value: boolean) => void;
  onQuantityChange: (item: Order['items'][number], quantity: number) => void;
  onDelete: (item: Order['items'][number]) => void;
  onDeleteOrder: () => void;
  onBackToTables: () => void;
  onPrintTemporary: () => void;
  onCreateFollowUp: () => void;
}) {
  const canSend = Boolean(order && order.status === OrderStatus.PENDING && order.items.length);

  return (
    <aside className="rounded-md border border-line bg-white">
      <SectionHeader
        icon={completed ? CheckCircle2 : ClipboardList}
        title={completed ? 'Hoàn thành order' : 'Kiểm tra order'}
      />
      <div className="space-y-3 p-4">
        <ModuleError error={error} />
        {loading ? <p className="text-sm text-slate-500">Đang tải order...</p> : null}
        {order ? (
          <>
            <div className="rounded-md bg-stone-100 p-3">
              <p className="text-sm text-slate-500">{order.code}</p>
              <p className="text-xl font-semibold">{money(orderSubtotal(order))}</p>
              <p className="text-xs text-slate-500">
                {order.items.length} món · {order.status}
              </p>
            </div>
            <div className="grid gap-2">
              {order.items.map((item) => {
                const locked = isItemDeleteLocked(order, item);

                return (
                  <article key={item.id} className="rounded-md border border-line p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">{item.menuItem.name}</p>
                        <p className="text-sm text-slate-500">
                          {item.modifiers.map((entry) => entry.modifier.name).join(', ') ||
                            'Không topping'}
                        </p>
                      </div>
                      <p className="font-semibold">
                        {money(Number(item.unitPrice) * item.quantity)}
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={order.status !== OrderStatus.PENDING || item.quantity <= 1}
                        onClick={() => onQuantityChange(item, item.quantity - 1)}
                        className="grid h-8 w-8 place-items-center rounded-md border border-line disabled:opacity-40"
                      >
                        <Minus aria-hidden="true" size={14} />
                      </button>
                      <span className="min-w-8 text-center text-sm font-semibold">
                        x{item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={order.status !== OrderStatus.PENDING}
                        onClick={() => onQuantityChange(item, item.quantity + 1)}
                        className="grid h-8 w-8 place-items-center rounded-md border border-line disabled:opacity-40"
                      >
                        <Plus aria-hidden="true" size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => onDelete(item)}
                        title={
                          locked ? 'Món đã vào bếp hoặc đang nấu nên không thể xóa.' : 'Xóa món'
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-line px-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 aria-hidden="true" size={14} />
                        Xóa
                      </button>
                      <span className="rounded-md bg-stone-100 px-2 py-1 text-xs text-slate-600">
                        {item.status}
                      </span>
                    </div>
                  </article>
                );
              })}
              {!order.items.length ? (
                <p className="rounded-md border border-line p-3 text-sm text-slate-500">
                  Chưa có món trong order.
                </p>
              ) : null}
            </div>
            {completed ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-basil">
                Order đã được gửi vào hàng đợi bếp. Nếu khách gọi thêm, tạo order mới cho cùng bàn.
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-slate-500">Chọn món để tạo order mới.</p>
        )}
        <div className="grid gap-2">
          <button
            type="button"
            onClick={onBackToTables}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-stone-100"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            Quay lại
          </button>
          <button
            type="button"
            disabled={!order || order.status !== OrderStatus.PENDING}
            onClick={onDeleteOrder}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-tomato/30 px-3 text-sm font-medium text-tomato hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 aria-hidden="true" size={16} />
            Xóa đơn
          </button>
          <label className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-line px-3 text-sm">
            <input
              type="checkbox"
              checked={sendAsHold}
              onChange={(event) => onSendAsHoldChange(event.target.checked)}
              disabled={!canSend}
            />
            <PauseCircle aria-hidden="true" size={16} />
            Giữ món HOLD
          </label>
          <button
            type="button"
            disabled={!canSend}
            onClick={onPrintTemporary}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            <Printer aria-hidden="true" size={16} />
            In tạm & gửi bếp
          </button>
          {order?.status === OrderStatus.SENT ? (
            <button
              type="button"
              onClick={onCreateFollowUp}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-stone-100"
            >
              <Plus aria-hidden="true" size={16} />
              Tạo order gọi thêm
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

function ModifierChecklist({
  modifiers,
  selectedIds,
  onChange,
}: {
  modifiers: Modifier[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  if (!modifiers.length) {
    return <p className="text-sm text-slate-500">Không có modifier.</p>;
  }

  return (
    <div className="grid gap-2">
      {modifiers.map((modifier) => {
        const selected = selectedIds.includes(modifier.id);

        return (
          <label
            key={modifier.id}
            className={`flex items-center justify-between rounded-xl border-2 px-3 py-2 text-sm transition ${
              selected
                ? 'border-saffron bg-orange-50 text-orange-700'
                : 'border-stone-100 bg-stone-50 text-slate-700 hover:border-line'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={selected}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selectedIds, modifier.id]
                      : selectedIds.filter((id) => id !== modifier.id),
                  )
                }
                className="h-4 w-4 accent-orange-500"
              />
              {modifier.name}
            </span>
            <span className={selected ? 'font-semibold text-orange-700' : 'text-slate-500'}>
              +{money(modifier.price)}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function uniqueOpenSessions(tables: DiningTable[]) {
  const sessions = new Map<number, TableSession>();

  for (const table of tables) {
    if (table.openSession && getSessionItems(table.openSession).length) {
      sessions.set(table.openSession.id, table.openSession);
    }
  }

  return [...sessions.values()].sort((a, b) => a.id - b.id);
}

function displaySession(session: TableSession) {
  return (
    session.displayName ??
    session.tables
      ?.map((entry) => entry.table.number)
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      .join('+') ??
    `#${session.id}`
  );
}
