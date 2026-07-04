import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  PackagePlus,
  Printer,
  RefreshCw,
  Save,
  Table2,
  UserRound,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  InventoryMovementType,
  MembershipTier,
  PrintJobStatus,
  PrintJobType,
  ReservationStatus,
  UserRole,
  formatVnd,
  type DemoUser,
} from '@restaurant/shared';

import {
  createInventoryMovement,
  createPrintJob,
  createReservation,
  deleteMenuTimeWindow,
  failPrintJob,
  getInventoryForecast,
  listAvailableMenuItems,
  listIngredients,
  listInventoryMovements,
  listMembershipCustomers,
  listMenuItems,
  listMenuTimeWindows,
  listPrintJobs,
  listReservations,
  listTables,
  markPrintJobPrinted,
  markReservationNoShows,
  seatReservation,
  updateMembershipTier,
  updateReservationStatus,
  upsertMenuTimeWindow,
  type Customer,
  type DiningTable,
  type Ingredient,
  type InventoryForecastRow,
  type InventoryMovement,
  type MenuAvailabilityWindow,
  type MenuItem,
  type PrintJob,
  type Reservation,
} from './api';

type ReservationForm = {
  customerName: string;
  phone: string;
  tableId: string;
  partySize: string;
  requestedAt: string;
  depositAmount: string;
  depositPaid: boolean;
  notes: string;
};

type WindowForm = {
  menuItemId: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  label: string;
  isActive: boolean;
};

type MovementForm = {
  ingredientId: string;
  type: InventoryMovementType;
  quantity: string;
  unitCost: string;
  reference: string;
  reason: string;
};

type PrintForm = {
  type: PrintJobType;
  target: string;
  payloadText: string;
};

const tierLabels: Record<MembershipTier, string> = {
  STANDARD: 'Standard',
  SILVER: 'Silver',
  GOLD: 'Gold',
  PLATINUM: 'Platinum',
};

const reservationLabels: Record<ReservationStatus, string> = {
  REQUESTED: 'Requested',
  CONFIRMED: 'Confirmed',
  SEATED: 'Seated',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
};

const movementLabels: Record<InventoryMovementType, string> = {
  IMPORT: 'Nhap',
  EXPORT: 'Xuat',
  ADJUSTMENT: 'Kiem ke',
  WASTE: 'Huy',
};

const printLabels: Record<PrintJobStatus, string> = {
  QUEUED: 'Queued',
  PRINTED: 'Printed',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

const dayLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const initialReservationForm = (): ReservationForm => ({
  customerName: 'Khach online demo',
  phone: `09${Math.floor(10000000 + Math.random() * 89999999)}`,
  tableId: '',
  partySize: '4',
  requestedAt: localDateTimeInput(Date.now() + 24 * 60 * 60 * 1000),
  depositAmount: '200000',
  depositPaid: true,
  notes: '',
});

const initialWindowForm: WindowForm = {
  menuItemId: '',
  dayOfWeek: '',
  startTime: '10:00',
  endTime: '22:00',
  label: 'Dinner window',
  isActive: true,
};

const initialMovementForm: MovementForm = {
  ingredientId: '',
  type: InventoryMovementType.IMPORT,
  quantity: '1',
  unitCost: '',
  reference: 'UI-STAGE5',
  reason: 'Stage 5 demo movement',
};

const initialPrintForm: PrintForm = {
  type: PrintJobType.RESERVATION,
  target: 'mock-front-desk',
  payloadText: '{ "title": "Reservation confirmation", "code": "RSV-DEMO" }',
};

export function ExtensionsPage({ user }: { user: DemoUser }) {
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [availableMenuItems, setAvailableMenuItems] = useState<MenuItem[]>([]);
  const [timeWindows, setTimeWindows] = useState<MenuAvailabilityWindow[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [forecast, setForecast] = useState<InventoryForecastRow[]>([]);
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [reservationForm, setReservationForm] = useState<ReservationForm>(initialReservationForm);
  const [membershipCustomerId, setMembershipCustomerId] = useState('');
  const [membershipTier, setMembershipTier] = useState<MembershipTier>(MembershipTier.GOLD);
  const [membershipPoints, setMembershipPoints] = useState('120');
  const [windowForm, setWindowForm] = useState<WindowForm>(initialWindowForm);
  const [movementForm, setMovementForm] = useState<MovementForm>(initialMovementForm);
  const [printForm, setPrintForm] = useState<PrintForm>(initialPrintForm);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canReserve = [UserRole.ADMIN, UserRole.CASHIER, UserRole.WAITER].includes(user.role);
  const canMembership = [UserRole.ADMIN, UserRole.CASHIER].includes(user.role);
  const canSchedule = [UserRole.ADMIN, UserRole.KITCHEN].includes(user.role);
  const canInventory = [UserRole.ADMIN, UserRole.KITCHEN].includes(user.role);
  const canPrint = [UserRole.ADMIN, UserRole.CASHIER, UserRole.KITCHEN].includes(user.role);

  const availableTables = useMemo(
    () => tables.filter((table) => table.status === 'AVAILABLE' && !table.openSession),
    [tables],
  );

  const selectedCustomer = useMemo(
    () => customers.find((customer) => customer.id === Number(membershipCustomerId)) ?? null,
    [customers, membershipCustomerId],
  );

  function reservationSeatTableId(reservation: Reservation) {
    const assignedTableId =
      reservation.table?.status === 'AVAILABLE' ? reservation.table.id : undefined;

    return assignedTableId ?? availableTables[0]?.id;
  }

  const reload = useCallback(async () => {
    const errors: string[] = [];
    setLoading(true);
    setError(null);

    await Promise.all([
      listTables()
        .then(setTables)
        .catch((loadError) => errors.push(errorMessage(loadError))),
      canReserve
        ? listReservations(user.username)
            .then(setReservations)
            .catch((loadError) => errors.push(errorMessage(loadError)))
        : Promise.resolve(),
      canMembership
        ? listMembershipCustomers(user.username)
            .then((nextCustomers) => {
              setCustomers(nextCustomers);
              if (!membershipCustomerId && nextCustomers[0]) {
                setMembershipCustomerId(String(nextCustomers[0].id));
                setMembershipTier(nextCustomers[0].membershipTier);
                setMembershipPoints(String(nextCustomers[0].loyaltyPoints));
              }
            })
            .catch((loadError) => errors.push(errorMessage(loadError)))
        : Promise.resolve(),
      listMenuItems()
        .then(setMenuItems)
        .catch((loadError) => errors.push(errorMessage(loadError))),
      listAvailableMenuItems()
        .then(setAvailableMenuItems)
        .catch((loadError) => errors.push(errorMessage(loadError))),
      canSchedule
        ? listMenuTimeWindows(user.username)
            .then(setTimeWindows)
            .catch((loadError) => errors.push(errorMessage(loadError)))
        : Promise.resolve(),
      listIngredients()
        .then(setIngredients)
        .catch((loadError) => errors.push(errorMessage(loadError))),
      canInventory
        ? Promise.all([
            listInventoryMovements(user.username).then(setMovements),
            getInventoryForecast(user.username).then(setForecast),
          ]).catch((loadError) => errors.push(errorMessage(loadError)))
        : Promise.resolve(),
      canPrint
        ? listPrintJobs(user.username)
            .then(setPrintJobs)
            .catch((loadError) => errors.push(errorMessage(loadError)))
        : Promise.resolve(),
    ]);

    if (errors.length) {
      setError(errors[0]);
    }
    setLoading(false);
  }, [
    canInventory,
    canMembership,
    canPrint,
    canReserve,
    canSchedule,
    membershipCustomerId,
    user.username,
  ]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!windowForm.menuItemId && menuItems[0]) {
      setWindowForm((current) => ({ ...current, menuItemId: String(menuItems[0].id) }));
    }
  }, [menuItems, windowForm.menuItemId]);

  useEffect(() => {
    if (!movementForm.ingredientId && ingredients[0]) {
      setMovementForm((current) => ({ ...current, ingredientId: String(ingredients[0].id) }));
    }
  }, [ingredients, movementForm.ingredientId]);

  useEffect(() => {
    if (!membershipCustomerId && customers[0]) {
      setMembershipCustomerId(String(customers[0].id));
    }
  }, [customers, membershipCustomerId]);

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    setMessage(null);
    setError(null);
    try {
      await action();
      setMessage(successMessage);
      await reload();
    } catch (actionError) {
      setError(errorMessage(actionError));
    }
  }

  async function handleCreateReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction(
      () =>
        createReservation({
          actorUsername: user.username,
          customerName: reservationForm.customerName,
          phone: reservationForm.phone || undefined,
          tableId: reservationForm.tableId ? Number(reservationForm.tableId) : undefined,
          partySize: Number(reservationForm.partySize),
          requestedAt: new Date(reservationForm.requestedAt).toISOString(),
          depositAmount: reservationForm.depositAmount
            ? Number(reservationForm.depositAmount)
            : undefined,
          depositPaid: reservationForm.depositPaid,
          notes: reservationForm.notes || undefined,
        }),
      'Đã tạo đặt bàn.',
    );
  }

  async function handleMembershipUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!membershipCustomerId) {
      setError('Chọn khách hàng trước khi cập nhật hạng.');
      return;
    }

    await runAction(
      () =>
        updateMembershipTier(Number(membershipCustomerId), {
          actorUsername: user.username,
          tier: membershipTier,
          loyaltyPoints: membershipPoints ? Number(membershipPoints) : undefined,
          reason: 'Stage 5 membership update',
        }),
      'Đã cập nhật hạng thành viên.',
    );
  }

  async function handleWindowSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!windowForm.menuItemId) {
      setError('Chọn món trước khi lưu khung giờ.');
      return;
    }

    await runAction(
      () =>
        upsertMenuTimeWindow(Number(windowForm.menuItemId), {
          actorUsername: user.username,
          dayOfWeek: windowForm.dayOfWeek === '' ? undefined : Number(windowForm.dayOfWeek),
          startTime: windowForm.startTime,
          endTime: windowForm.endTime,
          label: windowForm.label || undefined,
          isActive: windowForm.isActive,
          reason: 'Stage 5 menu time window update',
        }),
      'Đã lưu khung giờ món.',
    );
  }

  async function handleMovementSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!movementForm.ingredientId) {
      setError('Chọn nguyên liệu trước khi tạo phiếu kho.');
      return;
    }

    await runAction(
      () =>
        createInventoryMovement({
          actorUsername: user.username,
          ingredientId: Number(movementForm.ingredientId),
          type: movementForm.type,
          quantity: Number(movementForm.quantity),
          unitCost: movementForm.unitCost ? Number(movementForm.unitCost) : undefined,
          reference: movementForm.reference || undefined,
          reason: movementForm.reason || undefined,
        }),
      'Đã tạo phiếu kho.',
    );
  }

  async function handlePrintSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let parsedPayload: Record<string, unknown>;
    try {
      parsedPayload = JSON.parse(printForm.payloadText) as Record<string, unknown>;
    } catch {
      setError('Payload JSON không hợp lệ.');
      return;
    }

    await runAction(
      () =>
        createPrintJob({
          actorUsername: user.username,
          type: printForm.type,
          target: printForm.target,
          payload: parsedPayload,
          reason: 'Stage 5 mock print job',
        }),
      'Đã tạo lệnh in mock.',
    );
  }

  function syncCustomerDraft(customerId: string) {
    setMembershipCustomerId(customerId);
    const customer = customers.find((entry) => entry.id === Number(customerId));
    if (customer) {
      setMembershipTier(customer.membershipTier);
      setMembershipPoints(String(customer.loyaltyPoints));
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Mở rộng vận hành</h2>
          <p className="text-sm text-slate-500">
            {loading
              ? 'Đang tải dữ liệu'
              : `${reservations.length} đặt bàn · ${printJobs.length} lệnh in`}
          </p>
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
      <ModuleMessage message={message} />
      <ModuleError error={error} />
      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Panel title="Dat ban" icon={CalendarDays}>
          <form onSubmit={handleCreateReservation} className="grid gap-2 md:grid-cols-2">
            <input
              value={reservationForm.customerName}
              onChange={(event) =>
                setReservationForm((current) => ({ ...current, customerName: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Ten khach"
              disabled={!canReserve}
            />
            <input
              value={reservationForm.phone}
              onChange={(event) =>
                setReservationForm((current) => ({ ...current, phone: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="So dien thoai"
              disabled={!canReserve}
            />
            <select
              value={reservationForm.tableId}
              onChange={(event) =>
                setReservationForm((current) => ({ ...current, tableId: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canReserve}
            >
              <option value="">Chưa gán bàn</option>
              {availableTables.map((table) => (
                <option key={table.id} value={table.id}>
                  Ban {table.number}
                </option>
              ))}
            </select>
            <input
              value={reservationForm.partySize}
              onChange={(event) =>
                setReservationForm((current) => ({ ...current, partySize: event.target.value }))
              }
              type="number"
              min={1}
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canReserve}
            />
            <input
              value={reservationForm.requestedAt}
              onChange={(event) =>
                setReservationForm((current) => ({ ...current, requestedAt: event.target.value }))
              }
              type="datetime-local"
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canReserve}
            />
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input
                value={reservationForm.depositAmount}
                onChange={(event) =>
                  setReservationForm((current) => ({
                    ...current,
                    depositAmount: event.target.value,
                  }))
                }
                type="number"
                min={0}
                className="h-10 rounded-md border border-line px-3 text-sm"
                placeholder="Dat coc"
                disabled={!canReserve}
              />
              <label className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-3 text-sm">
                <input
                  checked={reservationForm.depositPaid}
                  onChange={(event) =>
                    setReservationForm((current) => ({
                      ...current,
                      depositPaid: event.target.checked,
                    }))
                  }
                  type="checkbox"
                  disabled={!canReserve}
                />
                Paid
              </label>
            </div>
            <button
              type="submit"
              disabled={!canReserve}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white disabled:bg-slate-300 md:col-span-2"
            >
              <CalendarDays aria-hidden="true" size={16} />
              Tạo đặt bàn
            </button>
          </form>
          <div className="divide-y divide-line rounded-md border border-line">
            {reservations.slice(0, 8).map((reservation) => (
              <article
                key={reservation.id}
                className="grid gap-3 p-3 text-sm md:grid-cols-[1fr_auto]"
              >
                <div>
                  <p className="font-semibold">
                    {reservation.code} ·{' '}
                    {reservation.customer.displayName ?? reservation.customer.phone ?? 'Guest'}
                  </p>
                  <p className="text-slate-500">
                    {reservationLabels[reservation.status]} · {dateTime(reservation.requestedAt)} ·{' '}
                    {reservation.partySize} khach
                  </p>
                  <p className="text-xs text-slate-500">
                    Coc {money(reservation.depositAmount)} ·{' '}
                    {reservation.depositPaid ? 'paid' : 'unpaid'}
                  </p>
                </div>
                <div className="flex flex-wrap justify-start gap-1 md:justify-end">
                  <IconButton
                    label="Seat"
                    icon={Table2}
                    disabled={
                      !canReserve ||
                      reservation.status === ReservationStatus.SEATED ||
                      !reservationSeatTableId(reservation)
                    }
                    onClick={() =>
                      void runAction(
                        () =>
                          seatReservation(reservation.id, {
                            actorUsername: user.username,
                            tableId: reservationSeatTableId(reservation),
                            guestCount: reservation.partySize,
                          }),
                        'Đã mở phiên bàn từ đặt bàn.',
                      )
                    }
                  />
                  <IconButton
                    label="Cancel"
                    icon={XCircle}
                    disabled={!canReserve || reservation.status === ReservationStatus.CANCELLED}
                    onClick={() =>
                      void runAction(
                        () =>
                          updateReservationStatus(reservation.id, {
                            actorUsername: user.username,
                            status: ReservationStatus.CANCELLED,
                            reason: 'Cancelled from Stage 5 screen',
                          }),
                        'Đã hủy đặt bàn.',
                      )
                    }
                  />
                </div>
              </article>
            ))}
            {!reservations.length ? <EmptyLine text="Chưa có đặt bàn." /> : null}
          </div>
          <button
            type="button"
            disabled={!canReserve}
            onClick={() =>
              void runAction(
                () => markReservationNoShows({ actorUsername: user.username, graceMinutes: 20 }),
                'Đã quét no-show.',
              )
            }
            className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-stone-100 disabled:text-slate-400"
          >
            <Clock3 aria-hidden="true" size={16} />
            Quet no-show
          </button>
        </Panel>

        <Panel title="Thanh vien" icon={UserRound}>
          <form onSubmit={handleMembershipUpdate} className="grid gap-2">
            <select
              value={membershipCustomerId}
              onChange={(event) => syncCustomerDraft(event.target.value)}
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canMembership}
            >
              <option value="">Chọn khách</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.displayName ??
                    customer.phone ??
                    customer.email ??
                    `Customer #${customer.id}`}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-[1fr_120px] gap-2">
              <select
                value={membershipTier}
                onChange={(event) => setMembershipTier(event.target.value as MembershipTier)}
                className="h-10 rounded-md border border-line px-3 text-sm"
                disabled={!canMembership}
              >
                {Object.values(MembershipTier).map((tier) => (
                  <option key={tier} value={tier}>
                    {tierLabels[tier]}
                  </option>
                ))}
              </select>
              <input
                value={membershipPoints}
                onChange={(event) => setMembershipPoints(event.target.value)}
                type="number"
                min={0}
                className="h-10 rounded-md border border-line px-3 text-sm"
                disabled={!canMembership}
              />
            </div>
            <button
              disabled={!canMembership || !membershipCustomerId}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white disabled:bg-slate-300"
            >
              <Save aria-hidden="true" size={16} />
              Lưu hạng
            </button>
          </form>
          {selectedCustomer ? (
            <div className="rounded-md border border-line bg-stone-50 p-3 text-sm">
              <p className="font-semibold">
                {selectedCustomer.displayName ?? selectedCustomer.phone}
              </p>
              <p className="text-slate-500">
                {tierLabels[selectedCustomer.membershipTier]} · {selectedCustomer.loyaltyPoints}{' '}
                diem
              </p>
            </div>
          ) : (
            <EmptyLine text="Chưa có khách thành viên." />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <Panel title="Menu theo gio" icon={Clock3}>
          <form onSubmit={handleWindowSubmit} className="grid gap-2 md:grid-cols-2">
            <select
              value={windowForm.menuItemId}
              onChange={(event) =>
                setWindowForm((current) => ({ ...current, menuItemId: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm md:col-span-2"
              disabled={!canSchedule}
            >
              {menuItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              value={windowForm.dayOfWeek}
              onChange={(event) =>
                setWindowForm((current) => ({ ...current, dayOfWeek: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canSchedule}
            >
              <option value="">Mỗi ngày</option>
              {dayLabels.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
            <input
              value={windowForm.label}
              onChange={(event) =>
                setWindowForm((current) => ({ ...current, label: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Nhan"
              disabled={!canSchedule}
            />
            <input
              value={windowForm.startTime}
              onChange={(event) =>
                setWindowForm((current) => ({ ...current, startTime: event.target.value }))
              }
              type="time"
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canSchedule}
            />
            <input
              value={windowForm.endTime}
              onChange={(event) =>
                setWindowForm((current) => ({ ...current, endTime: event.target.value }))
              }
              type="time"
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canSchedule}
            />
            <button
              disabled={!canSchedule}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white disabled:bg-slate-300 md:col-span-2"
            >
              <Save aria-hidden="true" size={16} />
              Lưu khung giờ
            </button>
          </form>
          <div className="grid gap-2">
            {timeWindows.slice(0, 8).map((window) => (
              <div
                key={window.id}
                className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-md border border-line px-3 py-2 text-sm"
              >
                <div>
                  <p className="font-medium">
                    {window.menuItem?.name ?? `Item #${window.menuItemId}`}
                  </p>
                  <p className="text-slate-500">
                    {window.dayOfWeek === null ? 'Mỗi ngày' : dayLabels[window.dayOfWeek]} ·{' '}
                    {window.startTime}-{window.endTime}
                  </p>
                </div>
                <IconButton
                  label="Xoa"
                  icon={XCircle}
                  disabled={!canSchedule}
                  onClick={() =>
                    void runAction(
                      () => deleteMenuTimeWindow(window.id, { actorUsername: user.username }),
                      'Đã xóa khung giờ.',
                    )
                  }
                />
              </div>
            ))}
            {!timeWindows.length ? <EmptyLine text="Chưa có khung giờ." /> : null}
          </div>
          <div className="rounded-md border border-line bg-stone-50 p-3 text-sm">
            <p className="font-semibold">Available now</p>
            <p className="text-slate-500">
              {availableMenuItems
                .slice(0, 4)
                .map((item) => item.name)
                .join(', ') || 'Khong co mon'}
            </p>
          </div>
        </Panel>

        <Panel title="Kho nang cao" icon={PackagePlus}>
          <form onSubmit={handleMovementSubmit} className="grid gap-2 md:grid-cols-2">
            <select
              value={movementForm.ingredientId}
              onChange={(event) =>
                setMovementForm((current) => ({ ...current, ingredientId: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canInventory}
            >
              {ingredients.map((ingredient) => (
                <option key={ingredient.id} value={ingredient.id}>
                  {ingredient.name}
                </option>
              ))}
            </select>
            <select
              value={movementForm.type}
              onChange={(event) =>
                setMovementForm((current) => ({
                  ...current,
                  type: event.target.value as InventoryMovementType,
                }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canInventory}
            >
              {Object.values(InventoryMovementType).map((type) => (
                <option key={type} value={type}>
                  {movementLabels[type]}
                </option>
              ))}
            </select>
            <input
              value={movementForm.quantity}
              onChange={(event) =>
                setMovementForm((current) => ({ ...current, quantity: event.target.value }))
              }
              type="number"
              min={0}
              step="0.001"
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Số lượng"
              disabled={!canInventory}
            />
            <input
              value={movementForm.unitCost}
              onChange={(event) =>
                setMovementForm((current) => ({ ...current, unitCost: event.target.value }))
              }
              type="number"
              min={0}
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Đơn giá"
              disabled={!canInventory}
            />
            <input
              value={movementForm.reference}
              onChange={(event) =>
                setMovementForm((current) => ({ ...current, reference: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm md:col-span-2"
              placeholder="Mã tham chiếu"
              disabled={!canInventory}
            />
            <button
              disabled={!canInventory}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white disabled:bg-slate-300 md:col-span-2"
            >
              <PackagePlus aria-hidden="true" size={16} />
              Tạo phiếu kho
            </button>
          </form>
          <div className="grid gap-2 md:grid-cols-2">
            {forecast.slice(0, 6).map((row) => (
              <div key={row.id} className="rounded-md border border-line p-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="font-semibold">{row.name}</span>
                  <span className={row.reorderSuggested ? 'text-tomato' : 'text-basil'}>
                    {row.daysRemaining ? `${row.daysRemaining} ngày` : 'Ổn định'}
                  </span>
                </div>
                <p className="text-slate-500">
                  Tồn {decimalText(row.currentStock)} {row.unit} · TB{' '}
                  {decimalText(row.avgDailyUsage)}/ngày
                </p>
              </div>
            ))}
            {!forecast.length ? <EmptyLine text="Chưa có forecast." /> : null}
          </div>
          <div className="divide-y divide-line rounded-md border border-line">
            {movements.slice(0, 5).map((movement) => (
              <div key={movement.id} className="grid grid-cols-[1fr_auto] gap-3 px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{movement.ingredient.name}</p>
                  <p className="text-xs text-slate-500">
                    {movementLabels[movement.type]} · {decimalText(movement.quantity)}{' '}
                    {movement.ingredient.unit}
                  </p>
                </div>
                <span className="text-xs text-slate-500">{dateOnly(movement.createdAt)}</span>
              </div>
            ))}
            {!movements.length ? <EmptyLine text="Chưa có phiếu kho." /> : null}
          </div>
        </Panel>
      </div>

      <Panel title="Lệnh in mock" icon={Printer}>
        <div className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
          <form onSubmit={handlePrintSubmit} className="grid gap-2">
            <select
              value={printForm.type}
              onChange={(event) =>
                setPrintForm((current) => ({
                  ...current,
                  type: event.target.value as PrintJobType,
                }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canPrint}
            >
              {Object.values(PrintJobType).map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <input
              value={printForm.target}
              onChange={(event) =>
                setPrintForm((current) => ({ ...current, target: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              disabled={!canPrint}
            />
            <textarea
              value={printForm.payloadText}
              onChange={(event) =>
                setPrintForm((current) => ({ ...current, payloadText: event.target.value }))
              }
              className="min-h-28 rounded-md border border-line p-3 font-mono text-sm"
              disabled={!canPrint}
            />
            <button
              disabled={!canPrint}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white disabled:bg-slate-300"
            >
              <Printer aria-hidden="true" size={16} />
              Tạo lệnh in
            </button>
          </form>
          <div className="divide-y divide-line rounded-md border border-line">
            {printJobs.slice(0, 8).map((job) => (
              <div key={job.id} className="grid gap-3 p-3 text-sm md:grid-cols-[1fr_auto]">
                <div>
                  <p className="font-semibold">{job.code}</p>
                  <p className="text-slate-500">
                    {job.type} · {job.target} · {printLabels[job.status]}
                  </p>
                  {job.error ? <p className="text-xs text-tomato">{job.error}</p> : null}
                </div>
                <div className="flex gap-1 md:justify-end">
                  <IconButton
                    label="Printed"
                    icon={CheckCircle2}
                    disabled={!canPrint || job.status !== PrintJobStatus.QUEUED}
                    onClick={() =>
                      void runAction(
                        () => markPrintJobPrinted(job.id, { actorUsername: user.username }),
                        'Đã đánh dấu printed.',
                      )
                    }
                  />
                  <IconButton
                    label="Fail"
                    icon={XCircle}
                    disabled={!canPrint || job.status !== PrintJobStatus.QUEUED}
                    onClick={() =>
                      void runAction(
                        () =>
                          failPrintJob(job.id, {
                            actorUsername: user.username,
                            error: 'Mock printer offline',
                          }),
                        'Đã đánh dấu failed.',
                      )
                    }
                  />
                </div>
              </div>
            ))}
            {!printJobs.length ? <EmptyLine text="Chưa có lệnh in." /> : null}
          </div>
        </div>
      </Panel>
    </section>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-md border border-line bg-white">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-md bg-stone-100 text-basil">
          <Icon aria-hidden="true" size={19} />
        </span>
        <h3 className="font-semibold">{title}</h3>
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

function IconButton({
  label,
  icon: Icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-md border border-line bg-white text-slate-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-slate-300"
    >
      <Icon aria-hidden="true" size={16} />
    </button>
  );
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

function ModuleMessage({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }

  return (
    <div className="rounded-md border border-basil/30 bg-emerald-50 px-3 py-2 text-sm text-basil">
      {message}
    </div>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="p-3 text-sm text-slate-500">{text}</p>;
}

function localDateTimeInput(timestamp: number) {
  const date = new Date(timestamp);
  date.setSeconds(0, 0);

  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function dateTime(value: string) {
  return new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Saigon',
    hour12: false,
  });
}

function dateOnly(value: string) {
  return new Date(value).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Saigon',
  });
}

function money(value: string | number) {
  return formatVnd(Number(value));
}

function decimalText(value: string | number) {
  return Number(value).toLocaleString('vi-VN', {
    maximumFractionDigits: 3,
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Thao tac that bai.';
}
