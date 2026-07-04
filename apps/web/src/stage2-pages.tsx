import {
  ArrowUp,
  Ban,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Hourglass,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Timer,
  Utensils,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import {
  OrderItemStatus,
  RealtimeEvent,
  UserRole,
  formatVnd,
  type DemoUser,
} from '@restaurant/shared';

import {
  fireOrderItem,
  listKitchenQueue,
  listMenuItems,
  listStations,
  markOrderItemReady,
  overrideOrderItemPriority,
  realtimeBaseUrl,
  serveOrderItem,
  setKitchenMenuItemAvailability,
  startOrderItem,
  voidOrderItem,
  type KitchenQueueItem,
  type MenuItem,
  type Station,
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

const kitchenStatuses = [
  OrderItemStatus.HOLD,
  OrderItemStatus.QUEUED,
  OrderItemStatus.COOKING,
  OrderItemStatus.READY,
] as const;

// Demo: 10_000ms per estimated minute (so 5-min dish = 50s real)
const autoCookMinuteMs = 10_000;
const autoServeDelayMs = 8_000;
const autoStepIntervalMs = 2_000;

const autoStatusOrder: Record<(typeof kitchenStatuses)[number], number> = {
  HOLD: 0,
  QUEUED: 1,
  COOKING: 2,
  READY: 3,
};

// ─── Countdown hook ───────────────────────────────────────────────────────────

function useLiveClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Returns remaining cook seconds for a COOKING item (can be negative = overdue) */
function cookRemainingMs(item: KitchenQueueItem, nowMs: number): number {
  if (!item.startedCookingAt) return item.estimatedCookTime * autoCookMinuteMs;
  const startedAt = new Date(item.startedCookingAt).getTime();
  const totalMs = Math.max(5_000, item.estimatedCookTime * autoCookMinuteMs);
  return totalMs - (nowMs - startedAt);
}

/** Estimated wait in ms for items ahead in queue */
function estimatedQueueWaitMs(
  queuedItems: KitchenQueueItem[],
  cookingItem: KitchenQueueItem | null,
  nowMs: number,
): (item: KitchenQueueItem) => number {
  // Sort pending by queuedAt ascending (FIFO)
  const sorted = [...queuedItems].sort((a, b) => {
    const at = new Date(a.queuedAt ?? a.order.createdAt).getTime();
    const bt = new Date(b.queuedAt ?? b.order.createdAt).getTime();
    return at - bt;
  });

  return (item: KitchenQueueItem) => {
    const idx = sorted.findIndex((q) => q.id === item.id);
    if (idx < 0) return 0;

    let wait = 0;

    // Add current cooking item remaining time
    if (cookingItem) {
      wait += Math.max(0, cookRemainingMs(cookingItem, nowMs));
    }

    // Add all items ahead in the queue
    for (let i = 0; i < idx; i++) {
      wait += Math.max(5_000, sorted[i].estimatedCookTime * autoCookMinuteMs);
    }

    return wait;
  };
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '0s';
  const totalSec = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  if (minutes > 0) return `${minutes}p ${seconds}s`;
  return `${seconds}s`;
}

// ─── Main KitchenPage ─────────────────────────────────────────────────────────

export function KitchenPage({ user }: { user: DemoUser }) {
  const [queue, setQueue] = useState<LoadState<KitchenQueueItem[]>>(emptyState([]));
  const [stations, setStations] = useState<Station[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<number | null>(null);
  const [socketState, setSocketState] = useState<'online' | 'offline' | 'connecting'>('connecting');
  const [message, setMessage] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [voidReasons, setVoidReasons] = useState<Record<number, string>>({});
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoStatus, setAutoStatus] = useState('Tự động đang chạy');
  const nowMs = useLiveClock();

  const canVoid = user.role === UserRole.ADMIN || user.role === UserRole.CASHIER;
  const canBoostPriority = user.role === UserRole.ADMIN;
  const canToggleAvailability = user.role === UserRole.ADMIN;

  const reload = useCallback(async () => {
    setQueue((current) => ({ ...current, loading: true, error: null }));
    try {
      const [nextQueue, nextStations, nextMenuItems] = await Promise.all([
        listKitchenQueue(selectedStationId ?? undefined),
        listStations(),
        listMenuItems(),
      ]);
      setQueue({ data: nextQueue, loading: false, error: null });
      setStations(nextStations);
      setMenuItems(nextMenuItems);
    } catch (error) {
      setQueue({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được hàng bếp.',
      });
    }
  }, [selectedStationId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const socket = io(realtimeBaseUrl);
    const refresh = () => void reload();

    socket.on('connect', () => setSocketState('online'));
    socket.on('disconnect', () => setSocketState('offline'));
    socket.on('connect_error', () => setSocketState('offline'));
    socket.on(RealtimeEvent.OrderSent, refresh);
    socket.on(RealtimeEvent.OrderItemStatusChanged, refresh);
    socket.on(RealtimeEvent.MenuItemAvailabilityChanged, refresh);

    return () => {
      socket.disconnect();
    };
  }, [reload]);

  // Derived views
  const holdItems = useMemo(
    () => queue.data.filter((item) => item.status === OrderItemStatus.HOLD),
    [queue.data],
  );
  const pendingItems = useMemo(
    () =>
      queue.data
        .filter((item) => item.status === OrderItemStatus.QUEUED)
        .sort((a, b) => {
          const at = new Date(a.queuedAt ?? a.order.createdAt).getTime();
          const bt = new Date(b.queuedAt ?? b.order.createdAt).getTime();
          return at - bt; // FIFO
        }),
    [queue.data],
  );
  const cookingItem = useMemo(
    () => queue.data.find((item) => item.status === OrderItemStatus.COOKING) ?? null,
    [queue.data],
  );
  const readyItems = useMemo(
    () => queue.data.filter((item) => item.status === OrderItemStatus.READY),
    [queue.data],
  );
  const unavailableItems = menuItems.filter((item) => !item.isAvailable && item.isActive);

  const getWaitMs = useMemo(
    () => estimatedQueueWaitMs(pendingItems, cookingItem, nowMs),
    [pendingItems, cookingItem, nowMs],
  );

  const cookRemMs = cookingItem ? cookRemainingMs(cookingItem, nowMs) : 0;

  const runAction = useCallback(
    async (key: string, action: () => Promise<unknown>, success: string) => {
      setBusyKey(key);
      setMessage(null);
      try {
        await action();
        setMessage(success);
        await reload();
        return true;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Thao tác bếp thất bại.');
        return false;
      } finally {
        setBusyKey(null);
      }
    },
    [reload],
  );

  const runAutoStep = useCallback(async () => {
    if (autoBusy || busyKey || !queue.data.length) return;

    const now = Date.now();
    const sortedQueue = [...queue.data].sort((left, right) => {
      const leftOrder = autoStatusOrder[left.status as (typeof kitchenStatuses)[number]] ?? 99;
      const rightOrder = autoStatusOrder[right.status as (typeof kitchenStatuses)[number]] ?? 99;
      const statusDiff = leftOrder - rightOrder;
      const leftQueuedAt = new Date(left.queuedAt ?? left.order.createdAt).getTime();
      const rightQueuedAt = new Date(right.queuedAt ?? right.order.createdAt).getTime();
      return statusDiff || leftQueuedAt - rightQueuedAt;
    });

    for (const item of sortedQueue) {
      if (item.status === OrderItemStatus.HOLD) {
        setAutoBusy(true);
        const ok = await runAction(
          `auto-${item.id}`,
          () => fireOrderItem(item.id),
          `Tự động fire ${item.menuItem.name}.`,
        );
        setAutoStatus(ok ? `Đã fire ${item.menuItem.name}` : 'Tự động tạm dừng vì lỗi');
        setAutoBusy(false);
        return;
      }

      // Only start cooking if no item is currently COOKING (single cook slot)
      const hasActiveCook = queue.data.some((q) => q.status === OrderItemStatus.COOKING);
      if (item.status === OrderItemStatus.QUEUED && !hasActiveCook) {
        setAutoBusy(true);
        const ok = await runAction(
          `auto-${item.id}`,
          () => startOrderItem(item.id),
          `Tự động bắt đầu nấu ${item.menuItem.name}.`,
        );
        setAutoStatus(ok ? `🍳 Đang nấu ${item.menuItem.name}` : 'Tự động tạm dừng vì lỗi');
        setAutoBusy(false);
        return;
      }

      if (item.status === OrderItemStatus.COOKING && item.startedCookingAt) {
        const startedAt = new Date(item.startedCookingAt).getTime();
        const readyDelayMs = Math.max(5_000, item.estimatedCookTime * autoCookMinuteMs);

        if (now - startedAt >= readyDelayMs) {
          setAutoBusy(true);
          const ok = await runAction(
            `auto-${item.id}`,
            () => markOrderItemReady(item.id),
            `✅ ${item.menuItem.name} sẵn sàng phục vụ.`,
          );
          setAutoStatus(ok ? `${item.menuItem.name} sẵn sàng!` : 'Tự động tạm dừng vì lỗi');
          setAutoBusy(false);
          return;
        }
      }

      if (item.status === OrderItemStatus.READY && item.readyAt) {
        const readyAt = new Date(item.readyAt).getTime();

        if (now - readyAt >= autoServeDelayMs) {
          setAutoBusy(true);
          const ok = await runAction(
            `auto-${item.id}`,
            () => serveOrderItem(item.id),
            `Đã phục vụ ${item.menuItem.name}.`,
          );
          setAutoStatus(ok ? `Đã phục vụ ${item.menuItem.name}` : 'Tự động tạm dừng vì lỗi');
          setAutoBusy(false);
          return;
        }
      }
    }

    setAutoStatus('⏳ Đang chờ mốc thời gian tiếp theo');
  }, [autoBusy, busyKey, queue.data, runAction]);

  useEffect(() => {
    setAutoStatus('Tự động đang chạy');
    void runAutoStep();
    const timer = window.setInterval(() => void runAutoStep(), autoStepIntervalMs);
    return () => window.clearInterval(timer);
  }, [runAutoStep]);

  async function handleVoidItem(item: KitchenQueueItem) {
    const reason = voidReasons[item.id]?.trim();
    if (!reason) {
      setMessage('Nhập lý do void món trước khi xác nhận.');
      return;
    }
    await runAction(
      `void-${item.id}`,
      () => voidOrderItem(item.id, { actorUsername: user.username, reason }),
      `Đã void ${item.menuItem.name}.`,
    );
    setVoidReasons((current) => ({ ...current, [item.id]: '' }));
  }

  async function handleToggleAvailability(item: MenuItem) {
    await runAction(
      `availability-${item.id}`,
      () =>
        setKitchenMenuItemAvailability(item.id, {
          actorUsername: user.username,
          isAvailable: !item.isAvailable,
          reason: item.isAvailable ? '86 tu man hinh bep.' : 'Mo ban lai tu man hinh bep.',
        }),
      item.isAvailable ? `Đã 86'd ${item.name}.` : `Đã mở bán lại ${item.name}.`,
    );
  }

  return (
    <section className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow">
            <ChefHat aria-hidden="true" size={20} />
          </span>
          <div>
            <h2 className="font-bold text-ink">Bếp realtime</h2>
            <p className="text-xs text-slate-500">
              {autoBusy ? '⚙️ Đang xử lý...' : autoStatus}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${
              socketState === 'online'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            <Radio aria-hidden="true" size={12} />
            {socketState === 'online' ? 'Realtime' : 'Offline'}
          </span>
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-medium hover:bg-stone-100"
          >
            <RefreshCw aria-hidden="true" size={12} />
            Tải lại
          </button>
        </div>
      </div>

      {message ? (
        <div className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm text-slate-700">
          {message}
        </div>
      ) : null}

      <StationFilter
        stations={stations}
        selectedStationId={selectedStationId}
        onChange={setSelectedStationId}
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        {/* ── Kitchen Queue Board ── */}
        <div className="space-y-4">
          {/* HOLD items */}
          {holdItems.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-200 text-slate-600">
                  <Flame aria-hidden="true" size={14} />
                </span>
                <p className="font-semibold text-slate-700">HOLD — Chờ fire</p>
                <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-600 shadow-sm">
                  {holdItems.length}
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {holdItems.map((item) => (
                  <HoldCard
                    key={item.id}
                    item={item}
                    busyKey={busyKey}
                    canVoid={canVoid}
                    canBoostPriority={canBoostPriority}
                    voidReason={voidReasons[item.id] ?? ''}
                    onVoidReasonChange={(reason) =>
                      setVoidReasons((current) => ({ ...current, [item.id]: reason }))
                    }
                    onFire={() =>
                      runAction(
                        `fire-${item.id}`,
                        () => fireOrderItem(item.id),
                        `Đã fire ${item.menuItem.name}.`,
                      )
                    }
                    onVoid={() => void handleVoidItem(item)}
                    onPriority={() =>
                      runAction(
                        `priority-${item.id}`,
                        () =>
                          overrideOrderItemPriority(item.id, {
                            actorUsername: user.username,
                            priorityBoost: 10,
                            reason: 'Uu tien tu man hinh bep.',
                          }),
                        `Đã tăng ưu tiên ${item.menuItem.name}.`,
                      )
                    }
                  />
                ))}
              </div>
            </div>
          ) : null}

          {/* COOK SLOT — single active item */}
          <div
            className="rounded-xl border-2 p-4"
            style={{
              borderColor: cookingItem ? '#3b82f6' : '#e2e8f0',
              background: cookingItem
                ? 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)'
                : '#f8fafc',
            }}
          >
            <div className="mb-3 flex items-center gap-2">
              <span
                className="grid h-7 w-7 place-items-center rounded-lg text-white"
                style={{
                  background: cookingItem
                    ? 'linear-gradient(135deg, #3b82f6, #1d4ed8)'
                    : '#94a3b8',
                }}
              >
                <Timer aria-hidden="true" size={14} />
              </span>
              <p className="font-bold text-slate-800">🍳 ĐANG NẤU — Cook slot</p>
              <span className="ml-auto text-xs text-slate-500">tối đa 1 đơn</span>
            </div>

            {cookingItem ? (
              <CookSlotCard
                item={cookingItem}
                remainingMs={cookRemMs}
                busyKey={busyKey}
                canVoid={canVoid}
                canBoostPriority={canBoostPriority}
                voidReason={voidReasons[cookingItem.id] ?? ''}
                onVoidReasonChange={(reason) =>
                  setVoidReasons((current) => ({ ...current, [cookingItem.id]: reason }))
                }
                onReady={() =>
                  runAction(
                    `ready-${cookingItem.id}`,
                    () => markOrderItemReady(cookingItem.id),
                    `${cookingItem.menuItem.name} đã sẵn sàng.`,
                  )
                }
                onVoid={() => void handleVoidItem(cookingItem)}
                onPriority={() =>
                  runAction(
                    `priority-${cookingItem.id}`,
                    () =>
                      overrideOrderItemPriority(cookingItem.id, {
                        actorUsername: user.username,
                        priorityBoost: 10,
                        reason: 'Uu tien tu man hinh bep.',
                      }),
                    `Đã tăng ưu tiên ${cookingItem.menuItem.name}.`,
                  )
                }
              />
            ) : (
              <div className="flex items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-white/60 py-8 text-center">
                <div className="mx-auto text-center">
                  <p className="text-sm font-medium text-slate-400">Chưa có món đang nấu</p>
                  <p className="mt-1 text-xs text-slate-300">
                    {pendingItems.length > 0
                      ? `Sẽ tự động bắt đầu ${pendingItems[0].menuItem.name}...`
                      : 'Hàng đợi trống'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* PENDING QUEUE */}
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="mb-3 flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-200 text-amber-700">
                <Hourglass aria-hidden="true" size={14} />
              </span>
              <p className="font-bold text-amber-800">PENDING — Hàng đợi bếp</p>
              <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-bold text-amber-700 shadow-sm">
                {pendingItems.length}
              </span>
            </div>

            {pendingItems.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {pendingItems.map((item, idx) => (
                  <PendingQueueCard
                    key={item.id}
                    item={item}
                    position={idx + 1}
                    waitMs={getWaitMs(item)}
                    busyKey={busyKey}
                    canVoid={canVoid}
                    canBoostPriority={canBoostPriority}
                    voidReason={voidReasons[item.id] ?? ''}
                    onVoidReasonChange={(reason) =>
                      setVoidReasons((current) => ({ ...current, [item.id]: reason }))
                    }
                    onVoid={() => void handleVoidItem(item)}
                    onPriority={() =>
                      runAction(
                        `priority-${item.id}`,
                        () =>
                          overrideOrderItemPriority(item.id, {
                            actorUsername: user.username,
                            priorityBoost: 10,
                            reason: 'Uu tien tu man hinh bep.',
                          }),
                        `Đã tăng ưu tiên ${item.menuItem.name}.`,
                      )
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-sm text-amber-600/60">
                Hàng đợi trống · Sẽ nhận đơn mới khi có order gửi bếp
              </p>
            )}
          </div>

          {/* READY items */}
          {readyItems.length > 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-200 text-emerald-700">
                  <BellRing aria-hidden="true" size={14} />
                </span>
                <p className="font-bold text-emerald-800">✅ SẴN SÀNG — Chờ phục vụ</p>
                <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-bold text-emerald-700 shadow-sm">
                  {readyItems.length}
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {readyItems.map((item) => (
                  <ReadyCard
                    key={item.id}
                    item={item}
                    busyKey={busyKey}
                    canVoid={canVoid}
                    onServed={() =>
                      runAction(
                        `served-${item.id}`,
                        () => serveOrderItem(item.id),
                        `Đã phục vụ ${item.menuItem.name}.`,
                      )
                    }
                    onVoid={() => void handleVoidItem(item)}
                    voidReason={voidReasons[item.id] ?? ''}
                    onVoidReasonChange={(reason) =>
                      setVoidReasons((current) => ({ ...current, [item.id]: reason }))
                    }
                  />
                ))}
              </div>
            </div>
          ) : null}

          {!queue.loading && !queue.data.length ? (
            <p className="rounded-xl border border-line bg-white p-6 text-center text-sm text-slate-500">
              Không có món trong hàng đợi bếp.
            </p>
          ) : null}
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="rounded-xl border border-line bg-white">
            <div className="border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-stone-100 text-slate-600">
                  <Utensils aria-hidden="true" size={16} />
                </span>
                <p className="font-semibold">86'd món</p>
              </div>
            </div>
            <div className="space-y-2 p-4">
              {unavailableItems.length ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  {unavailableItems.length} món đang tạm hết
                </div>
              ) : null}
              <div className="grid max-h-[560px] gap-2 overflow-auto pr-1">
                {menuItems.map((item) => (
                  <MenuAvailabilityRow
                    key={item.id}
                    item={item}
                    canToggle={canToggleAvailability}
                    busy={busyKey === `availability-${item.id}`}
                    onToggle={() => void handleToggleAvailability(item)}
                  />
                ))}
              </div>
              {!menuItems.length ? (
                <p className="text-sm text-slate-500">Chưa có dữ liệu thực đơn.</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-line bg-white p-4">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-basil">
                <ShieldAlert aria-hidden="true" size={18} />
              </span>
              <div>
                <p className="font-semibold">Quyền thao tác</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  {user.displayName} · {user.role}. Void cần Nhân viên/Quản lý, ưu tiên và 86'd
                  cần Quản lý.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

// ─── CookSlotCard (đang nấu — duy nhất) ──────────────────────────────────────

function CookSlotCard({
  item,
  remainingMs,
  busyKey,
  canVoid,
  canBoostPriority,
  voidReason,
  onVoidReasonChange,
  onReady,
  onVoid,
  onPriority,
}: {
  item: KitchenQueueItem;
  remainingMs: number;
  busyKey: string | null;
  canVoid: boolean;
  canBoostPriority: boolean;
  voidReason: string;
  onVoidReasonChange: (reason: string) => void;
  onReady: () => void;
  onVoid: () => void;
  onPriority: () => void;
}) {
  const busy =
    busyKey === `auto-${item.id}` ||
    busyKey === `ready-${item.id}` ||
    busyKey === `void-${item.id}` ||
    busyKey === `priority-${item.id}`;

  const modifiers = item.modifiers.map((m) => m.modifier.name).join(', ');
  const isOverdue = remainingMs <= 0;
  const totalMs = Math.max(5_000, item.estimatedCookTime * autoCookMinuteMs);
  const progressPct = Math.min(100, Math.max(0, ((totalMs - remainingMs) / totalMs) * 100));

  return (
    <div className="overflow-hidden rounded-xl border border-blue-300 bg-white shadow-md">
      {/* Progress bar */}
      <div className="h-1.5 bg-blue-100">
        <div
          className={`h-full transition-all duration-500 ${isOverdue ? 'bg-emerald-500' : 'bg-blue-500'}`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-500">
              Bàn {item.tableDisplayName}
            </p>
            <h3 className="mt-1 text-lg font-bold text-ink leading-tight">{item.menuItem.name}</h3>
            {modifiers ? <p className="text-sm text-slate-500">{modifiers}</p> : null}
            {item.note ? <p className="text-sm text-blue-600">📝 {item.note}</p> : null}
          </div>
          <span className="rounded-lg bg-blue-100 px-2 py-1 text-sm font-bold text-blue-700">
            x{item.quantity}
          </span>
        </div>

        {/* Countdown timer */}
        <div
          className={`mb-4 flex items-center justify-between rounded-xl px-4 py-3 ${
            isOverdue ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <Clock aria-hidden="true" size={16} />
            <span className="text-sm font-medium">
              {isOverdue ? 'Đã hoàn thành · Chờ báo sẵn' : 'Còn lại'}
            </span>
          </div>
          <span className="text-2xl font-black tabular-nums">
            {isOverdue ? '✓' : formatDuration(remainingMs)}
          </span>
        </div>

        {/* Actions */}
        <div className="grid gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onReady}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
              isOverdue
                ? 'bg-emerald-500 hover:bg-emerald-600'
                : 'bg-blue-500 hover:bg-blue-600'
            }`}
          >
            <CheckCircle2 aria-hidden="true" size={16} />
            {isOverdue ? 'Báo sẵn sàng!' : 'Đánh dấu sẵn sàng'}
          </button>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              disabled={!canBoostPriority || busy}
              onClick={onPriority}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-medium hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUp aria-hidden="true" size={14} />
              Ưu tiên
            </button>
            {canVoid ? (
              <div className="flex gap-2">
                <input
                  value={voidReason}
                  onChange={(e) => onVoidReasonChange(e.target.value)}
                  disabled={busy}
                  placeholder="Lý do void"
                  className="h-9 w-32 rounded-xl border border-line px-2 text-xs disabled:bg-stone-100"
                />
                <button
                  type="button"
                  disabled={busy || !voidReason.trim()}
                  onClick={onVoid}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-tomato/40 px-3 text-xs font-medium text-tomato hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Ban aria-hidden="true" size={14} />
                  Void
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── PendingQueueCard (chờ vào bếp) ──────────────────────────────────────────

function PendingQueueCard({
  item,
  position,
  waitMs,
  busyKey,
  canVoid,
  canBoostPriority,
  voidReason,
  onVoidReasonChange,
  onVoid,
  onPriority,
}: {
  item: KitchenQueueItem;
  position: number;
  waitMs: number;
  busyKey: string | null;
  canVoid: boolean;
  canBoostPriority: boolean;
  voidReason: string;
  onVoidReasonChange: (reason: string) => void;
  onVoid: () => void;
  onPriority: () => void;
}) {
  const busy =
    busyKey === `auto-${item.id}` ||
    busyKey === `void-${item.id}` ||
    busyKey === `priority-${item.id}`;
  const modifiers = item.modifiers.map((m) => m.modifier.name).join(', ');

  return (
    <article className="rounded-xl border border-amber-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-black text-amber-700">
            {position}
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
              Bàn {item.tableDisplayName}
            </p>
          </div>
        </div>
        <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">
          x{item.quantity}
        </span>
      </div>
      <h3 className="font-bold text-ink">{item.menuItem.name}</h3>
      {modifiers ? <p className="mt-0.5 text-xs text-slate-500">{modifiers}</p> : null}
      {item.note ? <p className="mt-0.5 text-xs text-amber-600">📝 {item.note}</p> : null}

      {/* Wait estimate */}
      <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5">
        <Hourglass aria-hidden="true" size={12} className="text-amber-500 shrink-0" />
        <span className="text-xs font-medium text-amber-700">
          Chờ ~{formatDuration(waitMs)}
        </span>
        <span className="ml-auto text-xs text-amber-500">
          {item.estimatedCookTime}p nấu
        </span>
      </div>

      {/* Mini actions */}
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={!canBoostPriority || busy}
          onClick={onPriority}
          className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-line text-xs font-medium hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowUp aria-hidden="true" size={12} />
          Ưu tiên
        </button>
        {canVoid ? (
          <div className="col-span-2 grid grid-cols-[1fr_auto] gap-1.5">
            <input
              value={voidReason}
              onChange={(e) => onVoidReasonChange(e.target.value)}
              disabled={busy}
              placeholder="Lý do void"
              className="h-8 rounded-lg border border-line px-2 text-xs disabled:bg-stone-100"
            />
            <button
              type="button"
              disabled={busy || !voidReason.trim()}
              onClick={onVoid}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-tomato/40 px-2 text-xs text-tomato hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Ban aria-hidden="true" size={12} />
              Void
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

// ─── HoldCard ─────────────────────────────────────────────────────────────────

function HoldCard({
  item,
  busyKey,
  canVoid,
  canBoostPriority,
  voidReason,
  onVoidReasonChange,
  onFire,
  onVoid,
  onPriority,
}: {
  item: KitchenQueueItem;
  busyKey: string | null;
  canVoid: boolean;
  canBoostPriority: boolean;
  voidReason: string;
  onVoidReasonChange: (reason: string) => void;
  onFire: () => void;
  onVoid: () => void;
  onPriority: () => void;
}) {
  const busy =
    busyKey === `auto-${item.id}` ||
    busyKey === `fire-${item.id}` ||
    busyKey === `void-${item.id}` ||
    busyKey === `priority-${item.id}`;
  const modifiers = item.modifiers.map((m) => m.modifier.name).join(', ');

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Bàn {item.tableDisplayName}
        </p>
        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
          x{item.quantity}
        </span>
      </div>
      <h3 className="font-bold text-ink">{item.menuItem.name}</h3>
      {modifiers ? <p className="mt-0.5 text-xs text-slate-500">{modifiers}</p> : null}

      <div className="mt-3 grid gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={onFire}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 text-sm font-bold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Flame aria-hidden="true" size={14} />
          Fire
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!canBoostPriority || busy}
            onClick={onPriority}
            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-line text-xs hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUp aria-hidden="true" size={12} />
            Ưu tiên
          </button>
          {canVoid ? (
            <div className="col-span-2 grid grid-cols-[1fr_auto] gap-1.5">
              <input
                value={voidReason}
                onChange={(e) => onVoidReasonChange(e.target.value)}
                disabled={busy}
                placeholder="Lý do void"
                className="h-8 rounded-lg border border-line px-2 text-xs disabled:bg-stone-100"
              />
              <button
                type="button"
                disabled={busy || !voidReason.trim()}
                onClick={onVoid}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-tomato/40 px-2 text-xs text-tomato hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Ban aria-hidden="true" size={12} />
                Void
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

// ─── ReadyCard ────────────────────────────────────────────────────────────────

function ReadyCard({
  item,
  busyKey,
  canVoid,
  voidReason,
  onVoidReasonChange,
  onServed,
  onVoid,
}: {
  item: KitchenQueueItem;
  busyKey: string | null;
  canVoid: boolean;
  voidReason: string;
  onVoidReasonChange: (reason: string) => void;
  onServed: () => void;
  onVoid: () => void;
}) {
  const busy = busyKey === `auto-${item.id}` || busyKey === `served-${item.id}` || busyKey === `void-${item.id}`;
  const modifiers = item.modifiers.map((m) => m.modifier.name).join(', ');

  return (
    <article className="rounded-xl border border-emerald-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">
          Bàn {item.tableDisplayName}
        </p>
        <span className="rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
          x{item.quantity}
        </span>
      </div>
      <h3 className="font-bold text-ink">{item.menuItem.name}</h3>
      {modifiers ? <p className="mt-0.5 text-xs text-slate-500">{modifiers}</p> : null}
      <div className="mt-3 grid gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={onServed}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <BellRing aria-hidden="true" size={14} />
          Đã phục vụ
        </button>
        {canVoid ? (
          <div className="grid grid-cols-[1fr_auto] gap-1.5">
            <input
              value={voidReason}
              onChange={(e) => onVoidReasonChange(e.target.value)}
              disabled={busy}
              placeholder="Lý do void"
              className="h-8 rounded-lg border border-line px-2 text-xs disabled:bg-stone-100"
            />
            <button
              type="button"
              disabled={busy || !voidReason.trim()}
              onClick={onVoid}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-tomato/40 px-2 text-xs text-tomato hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Ban aria-hidden="true" size={12} />
              Void
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

// ─── Utility components ───────────────────────────────────────────────────────

function ModuleError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div className="rounded-xl border border-tomato/30 bg-red-50 px-3 py-2 text-sm text-tomato">
      {error}
    </div>
  );
}

function StationFilter({
  stations,
  selectedStationId,
  onChange,
}: {
  stations: Station[];
  selectedStationId: number | null;
  onChange: (stationId: number | null) => void;
}) {
  if (!stations.length) return null;

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => onChange(null)}
        className={`h-8 rounded-full border px-4 text-xs font-semibold transition ${
          selectedStationId === null
            ? 'border-basil bg-emerald-50 text-basil'
            : 'border-line bg-white text-slate-600 hover:bg-stone-100'
        }`}
      >
        Tất cả
      </button>
      {stations.map((station) => (
        <button
          key={station.id}
          type="button"
          onClick={() => onChange(station.id)}
          className={`h-8 rounded-full border px-4 text-xs font-semibold transition ${
            selectedStationId === station.id
              ? 'border-basil bg-emerald-50 text-basil'
              : 'border-line bg-white text-slate-600 hover:bg-stone-100'
          }`}
        >
          {station.name}
        </button>
      ))}
    </div>
  );
}

function MenuAvailabilityRow({
  item,
  canToggle,
  busy,
  onToggle,
}: {
  item: MenuItem;
  canToggle: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <article className="rounded-xl border border-line p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{item.name}</p>
          <p className="text-sm text-slate-500">
            {item.category?.name ?? 'Chưa phân loại'} · {formatVnd(item.price)}
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-1 text-xs font-medium ${
            item.isAvailable ? 'bg-emerald-50 text-basil' : 'bg-amber-50 text-saffron'
          }`}
        >
          {item.isAvailable ? 'Đang bán' : "86'd"}
        </span>
      </div>
      <button
        type="button"
        disabled={!canToggle || busy}
        onClick={onToggle}
        className="mt-3 inline-flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-line text-xs font-medium hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {item.isAvailable ? (
          <>
            <Ban aria-hidden="true" size={13} />
            86'd tạm hết
          </>
        ) : (
          <>
            <RotateCcw aria-hidden="true" size={13} />
            Mở bán lại
          </>
        )}
      </button>
    </article>
  );
}
