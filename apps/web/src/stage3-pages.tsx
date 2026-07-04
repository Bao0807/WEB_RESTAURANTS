import {
  CheckCircle2,
  Clock,
  CreditCard,
  Percent,
  Power,
  Printer,
  ReceiptText,
  RefreshCw,
  SplitSquareHorizontal,
  Star,
  Table2,
  TicketPercent,
  UserPlus,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  OrderItemStatus,
  PaymentSplitStrategy,
  UserRole,
  VoucherType,
  formatVnd,
  type DemoUser,
} from '@restaurant/shared';

import {
  createVoucher,
  getSessionPayment,
  listManagedVouchers,
  listPaymentMethods,
  listTables,
  listVouchers,
  paySession,
  previewPayment,
  previewPaymentSplit,
  updateVoucher,
  type DiningTable,
  type Payment,
  type PaymentMethod,
  type PaymentPreview,
  type SplitBreakdown,
  type TableSession,
  type Voucher,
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

type SplitMode = 'NONE' | 'EQUALLY' | 'BY_ITEM';

const initialVoucherForm = {
  code: '',
  name: '',
  type: VoucherType.PERCENT,
  value: '10',
  minOrderAmount: '0',
  usageLimit: '',
  isActive: true,
};

type PaymentTableStatus = 'EMPTY' | 'WAITING' | 'COOKING' | 'READY';

const paymentTableMeta: Record<
  PaymentTableStatus,
  { label: string; className: string; dotClassName: string }
> = {
  EMPTY: {
    label: 'Bàn trống',
    className: 'border-slate-200 bg-stone-50 text-slate-500',
    dotClassName: 'bg-slate-300',
  },
  WAITING: {
    label: 'Có bill',
    className: 'border-amber-200 bg-amber-50 text-slate-800',
    dotClassName: 'bg-saffron',
  },
  COOKING: {
    label: 'Đang nấu',
    className: 'border-rose-200 bg-rose-50 text-slate-800',
    dotClassName: 'bg-tomato',
  },
  READY: {
    label: 'Sẵn sàng',
    className: 'border-emerald-200 bg-emerald-50 text-slate-800',
    dotClassName: 'bg-basil',
  },
};

function useLiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);

    return () => window.clearInterval(timer);
  }, []);

  return now;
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

function getPaymentTableStatus(table: DiningTable): PaymentTableStatus {
  if (!table.openSession) {
    return 'EMPTY';
  }

  const items = getPaymentItems(table);
  if (!items.length) {
    return 'EMPTY';
  }

  if (items.some((item) => item.status === OrderItemStatus.COOKING)) {
    return 'COOKING';
  }
  if (items.some((item) => [OrderItemStatus.READY, OrderItemStatus.SERVED].includes(item.status))) {
    return 'READY';
  }

  return 'WAITING';
}

function getPaymentItems(table: DiningTable) {
  return table.openSession?.orders?.flatMap((order) => order.items ?? []) ?? [];
}

export function PaymentsPage({ user }: { user: DemoUser }) {
  const now = useLiveClock();
  const [tables, setTables] = useState<LoadState<DiningTable[]>>(emptyState([]));
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [managedVouchers, setManagedVouchers] = useState<Voucher[]>([]);
  const [voucherForm, setVoucherForm] = useState(initialVoucherForm);
  const [voucherMessage, setVoucherMessage] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [paymentMethodId, setPaymentMethodId] = useState<number | null>(null);
  const [voucherCode, setVoucherCode] = useState('');
  const [manualDiscountAmount, setManualDiscountAmount] = useState('');
  const [manualDiscountReason, setManualDiscountReason] = useState('');
  const [customer, setCustomer] = useState({
    displayName: '',
    phone: '',
    email: '',
    isMember: false,
  });
  const [rating, setRating] = useState({
    foodScore: 5,
    serviceScore: 5,
    comment: '',
  });
  const [splitMode, setSplitMode] = useState<SplitMode>('NONE');
  const [splitParts, setSplitParts] = useState(2);
  const [splitMethodIds, setSplitMethodIds] = useState<number[]>([]);
  const [firstGroupItemIds, setFirstGroupItemIds] = useState<number[]>([]);
  const [preview, setPreview] = useState<LoadState<PaymentPreview | null>>(emptyState(null));
  const [splitPreview, setSplitPreview] = useState<SplitBreakdown[]>([]);
  const [paidPayment, setPaidPayment] = useState<Payment | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const canCheckout = user.role === UserRole.CASHIER;
  const canManageVouchers = user.role === UserRole.ADMIN;

  const sessions = useMemo(() => uniqueOpenSessions(tables.data), [tables.data]);
  const selectedTable =
    tables.data.find((table) => table.openSession?.id === selectedSessionId) ?? null;
  const defaultPaymentMethodId = paymentMethodId ?? paymentMethods[0]?.id ?? null;

  const previewInput = useMemo(
    () => ({
      voucherCode: voucherCode.trim() || undefined,
      manualDiscountAmount: amountValue(manualDiscountAmount),
      manualDiscountReason: manualDiscountReason.trim() || undefined,
    }),
    [manualDiscountAmount, manualDiscountReason, voucherCode],
  );

  const reloadBase = useCallback(async () => {
    setTables((current) => ({ ...current, loading: true, error: null }));
    try {
      const [nextTables, nextMethods, nextVouchers, nextManagedVouchers] = await Promise.all([
        listTables(),
        listPaymentMethods(),
        listVouchers(),
        canManageVouchers ? listManagedVouchers(user.username) : Promise.resolve([]),
      ]);
      setTables({ data: nextTables, loading: false, error: null });
      setPaymentMethods(nextMethods);
      setVouchers(nextVouchers);
      setManagedVouchers(nextManagedVouchers);
      setPaymentMethodId((current) => current ?? nextMethods[0]?.id ?? null);
    } catch (error) {
      setTables({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được dữ liệu thanh toán.',
      });
    }
  }, [canManageVouchers, user.username]);

  const reloadPreview = useCallback(async () => {
    if (!selectedSessionId) {
      setPreview(emptyState(null));
      setSplitPreview([]);
      return;
    }

    setPreview((current) => ({ ...current, loading: true, error: null }));
    try {
      const nextPreview = await previewPayment(selectedSessionId, previewInput);
      setPreview({ data: nextPreview, loading: false, error: null });

      if (splitMode === 'NONE') {
        setSplitPreview([]);
      } else {
        const splitPayload = buildSplitPayload(
          splitMode,
          splitParts,
          splitMethodIds,
          nextPreview,
          firstGroupItemIds,
          defaultPaymentMethodId,
        );
        const nextSplit = await previewPaymentSplit(selectedSessionId, {
          ...previewInput,
          split: splitPayload,
        });
        setSplitPreview(nextSplit.splits);
      }

      const payment = await getSessionPayment(selectedSessionId);
      setPaidPayment(payment?.status === 'PAID' ? payment : null);
    } catch (error) {
      setPreview({
        data: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Không tính được hóa đơn.',
      });
      setSplitPreview([]);
    }
  }, [
    defaultPaymentMethodId,
    firstGroupItemIds,
    previewInput,
    selectedSessionId,
    splitMethodIds,
    splitMode,
    splitParts,
  ]);

  useEffect(() => {
    void reloadBase();
  }, [reloadBase]);

  useEffect(() => {
    if (!sessions.length) {
      setSelectedSessionId(null);
      return;
    }

    if (!selectedSessionId || !sessions.some((session) => session.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [selectedSessionId, sessions]);

  useEffect(() => {
    void reloadPreview();
  }, [reloadPreview]);

  useEffect(() => {
    setSplitMethodIds((current) =>
      Array.from(
        { length: splitMode === 'EQUALLY' ? splitParts : 2 },
        (_, index) => current[index] ?? defaultPaymentMethodId ?? 0,
      ),
    );
  }, [defaultPaymentMethodId, splitMode, splitParts]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSessionId || !defaultPaymentMethodId || !preview.data) {
      return;
    }

    setMessage(null);
    try {
      const split =
        splitMode === 'NONE'
          ? undefined
          : buildSplitPayload(
              splitMode,
              splitParts,
              splitMethodIds,
              preview.data,
              firstGroupItemIds,
              defaultPaymentMethodId,
            );
      const payment = await paySession(selectedSessionId, {
        paymentMethodId: defaultPaymentMethodId,
        actorUsername: user.username,
        ...previewInput,
        customer: {
          displayName: customer.displayName.trim() || undefined,
          phone: customer.phone.trim() || undefined,
          email: customer.email.trim() || undefined,
          isMember: customer.isMember,
        },
        rating: {
          foodScore: rating.foodScore,
          serviceScore: rating.serviceScore,
          comment: rating.comment.trim() || undefined,
        },
        split,
      });
      setPaidPayment(payment);
      setMessage('Đã thanh toán và đóng phiên bàn.');
      await reloadBase();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Thanh toán thất bại.');
    }
  }

  async function handleVoucherSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVoucherMessage(null);

    try {
      await createVoucher({
        actorUsername: user.username,
        code: voucherForm.code,
        name: voucherForm.name,
        type: voucherForm.type,
        value: Number(voucherForm.value),
        minOrderAmount: amountValue(voucherForm.minOrderAmount),
        usageLimit: voucherForm.usageLimit.trim() ? Number(voucherForm.usageLimit) : undefined,
        isActive: voucherForm.isActive,
      });
      setVoucherForm(initialVoucherForm);
      setVoucherMessage('Đã tạo voucher.');
      await reloadBase();
    } catch (error) {
      setVoucherMessage(error instanceof Error ? error.message : 'Không tạo được voucher.');
    }
  }

  async function handleToggleVoucher(voucher: Voucher) {
    setVoucherMessage(null);

    try {
      await updateVoucher(voucher.id, {
        actorUsername: user.username,
        isActive: !voucher.isActive,
      });
      setVoucherMessage(voucher.isActive ? 'Đã tắt voucher.' : 'Đã bật voucher.');
      await reloadBase();
    } catch (error) {
      setVoucherMessage(error instanceof Error ? error.message : 'Không cập nhật được voucher.');
    }
  }

  return (
    <section className="grid gap-4 xl:grid-cols-[0.9fr_1.4fr]">
      <aside className="space-y-4">
        <Panel title="Sơ đồ bàn thanh toán" icon={Table2}>
          <ModuleError error={tables.error} />
          <div className="grid grid-cols-2 gap-2">
            {tables.data.map((table) => (
              <PaymentTableCard
                key={table.id}
                table={table}
                selected={table.openSession?.id === selectedSessionId}
                onSelect={() => {
                  if (!table.openSession) {
                    return;
                  }
                  setSelectedSessionId(table.openSession.id);
                  setPaidPayment(null);
                  setFirstGroupItemIds([]);
                }}
              />
            ))}
          </div>
          {!sessions.length ? (
            <p className="text-sm text-slate-500">Chưa có phiên bàn mở.</p>
          ) : null}
          <button
            type="button"
            onClick={() => void reloadPreview()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-line text-sm font-medium hover:bg-stone-100"
          >
            <RefreshCw aria-hidden="true" size={16} />
            Tính lại
          </button>
        </Panel>
        <Panel title="Voucher" icon={TicketPercent}>
          <select
            value={voucherCode}
            onChange={(event) => setVoucherCode(event.target.value)}
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
          >
            <option value="">Không áp dụng</option>
            {vouchers.map((voucher) => (
              <option key={voucher.id} value={voucher.code}>
                {voucher.code} ·{' '}
                {voucher.type === 'PERCENT' ? `${voucher.value}%` : money(voucher.value)}
              </option>
            ))}
          </select>
        </Panel>
        {canManageVouchers ? (
          <Panel title="Quản lý voucher" icon={TicketPercent}>
            <form onSubmit={(event) => void handleVoucherSubmit(event)} className="grid gap-2">
              <input
                value={voucherForm.code}
                onChange={(event) =>
                  setVoucherForm((current) => ({ ...current, code: event.target.value }))
                }
                className="h-10 rounded-md border border-line px-3 text-sm"
                placeholder="Mã voucher"
                required
              />
              <input
                value={voucherForm.name}
                onChange={(event) =>
                  setVoucherForm((current) => ({ ...current, name: event.target.value }))
                }
                className="h-10 rounded-md border border-line px-3 text-sm"
                placeholder="Tên voucher"
                required
              />
              <div className="grid grid-cols-[1fr_0.8fr] gap-2">
                <select
                  value={voucherForm.type}
                  onChange={(event) =>
                    setVoucherForm((current) => ({
                      ...current,
                      type: event.target.value as VoucherType,
                    }))
                  }
                  className="h-10 rounded-md border border-line px-3 text-sm"
                >
                  <option value={VoucherType.PERCENT}>%</option>
                  <option value={VoucherType.FIXED_AMOUNT}>VND</option>
                </select>
                <input
                  value={voucherForm.value}
                  onChange={(event) =>
                    setVoucherForm((current) => ({ ...current, value: event.target.value }))
                  }
                  type="number"
                  min={0}
                  className="h-10 rounded-md border border-line px-3 text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={voucherForm.minOrderAmount}
                  onChange={(event) =>
                    setVoucherForm((current) => ({
                      ...current,
                      minOrderAmount: event.target.value,
                    }))
                  }
                  type="number"
                  min={0}
                  className="h-10 rounded-md border border-line px-3 text-sm"
                  placeholder="Đơn tối thiểu"
                />
                <input
                  value={voucherForm.usageLimit}
                  onChange={(event) =>
                    setVoucherForm((current) => ({ ...current, usageLimit: event.target.value }))
                  }
                  type="number"
                  min={1}
                  className="h-10 rounded-md border border-line px-3 text-sm"
                  placeholder="Lượt dùng"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={voucherForm.isActive}
                  onChange={(event) =>
                    setVoucherForm((current) => ({ ...current, isActive: event.target.checked }))
                  }
                />
                Đang bật
              </label>
              <button className="h-10 rounded-md bg-basil text-sm font-semibold text-white">
                Tạo voucher
              </button>
            </form>
            {voucherMessage ? <p className="text-sm text-slate-600">{voucherMessage}</p> : null}
            <div className="grid gap-2">
              {managedVouchers.slice(0, 6).map((voucher) => (
                <div
                  key={voucher.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-md border border-line p-2 text-sm"
                >
                  <div>
                    <p className="font-semibold">{voucher.code}</p>
                    <p className="text-slate-500">
                      {voucher.type === VoucherType.PERCENT
                        ? `${voucher.value}%`
                        : money(voucher.value)}{' '}
                      · dùng {voucher.usedCount}/{voucher.usageLimit ?? '∞'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleVoucher(voucher)}
                    className={`grid h-9 w-9 place-items-center rounded-md border ${
                      voucher.isActive ? 'border-basil text-basil' : 'border-line text-slate-400'
                    }`}
                    aria-label={voucher.isActive ? 'Tắt voucher' : 'Bật voucher'}
                    title={voucher.isActive ? 'Tắt voucher' : 'Bật voucher'}
                  >
                    <Power aria-hidden="true" size={16} />
                  </button>
                </div>
              ))}
              {!managedVouchers.length ? (
                <p className="text-sm text-slate-500">Chưa có voucher.</p>
              ) : null}
            </div>
          </Panel>
        ) : null}
        <Panel title="Giảm giá tay" icon={Percent}>
          <input
            value={manualDiscountAmount}
            onChange={(event) => setManualDiscountAmount(event.target.value)}
            type="number"
            min={0}
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
            placeholder="Số tiền"
          />
          <input
            value={manualDiscountReason}
            onChange={(event) => setManualDiscountReason(event.target.value)}
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
            placeholder="Lý do audit"
          />
        </Panel>
        <Panel title="Khách hàng" icon={UserPlus}>
          <input
            value={customer.displayName}
            onChange={(event) =>
              setCustomer((current) => ({ ...current, displayName: event.target.value }))
            }
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
            placeholder="Tên khách"
          />
          <input
            value={customer.phone}
            onChange={(event) =>
              setCustomer((current) => ({ ...current, phone: event.target.value }))
            }
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
            placeholder="Số điện thoại"
          />
          <input
            value={customer.email}
            onChange={(event) =>
              setCustomer((current) => ({ ...current, email: event.target.value }))
            }
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
            placeholder="Email"
          />
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={customer.isMember}
              onChange={(event) =>
                setCustomer((current) => ({ ...current, isMember: event.target.checked }))
              }
            />
            Thành viên
          </label>
        </Panel>
      </aside>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-md border border-line bg-white">
          <Header title="Checkout" icon={ReceiptText} />
          <div className="grid gap-4 p-4 lg:grid-cols-[1fr_320px]">
            <div className="space-y-3">
              <ModuleError error={preview.error} />
              {message ? (
                <div className="rounded-md border border-line bg-stone-50 px-3 py-2 text-sm text-slate-700">
                  {message}
                </div>
              ) : null}
              <div className="overflow-hidden rounded-2xl border border-line bg-stone-50">
                <div className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-white">
                  <div>
                    <p className="text-sm font-semibold">
                      {selectedTable ? `Bill bàn ${selectedTable.number}` : 'Bill'}
                    </p>
                    <p className="text-xs text-stone-300">
                      {preview.data?.items.length ?? 0} món ·{' '}
                      {preview.data ? money(preview.data.subtotalAmount) : money(0)} tạm tính
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-stone-300">
                      <Clock aria-hidden="true" size={13} />
                      {formatLiveDateTime(now)}
                    </p>
                  </div>
                  <span className="rounded-full bg-saffron px-3 py-1 text-xs font-bold text-white">
                    {preview.data?.sessionStatus ?? 'OPEN'}
                  </span>
                </div>
                <div className="grid gap-2 p-3">
                  <div className="flex justify-between border-b border-dashed border-line pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    <span>Món ăn</span>
                    <span>Thành tiền</span>
                  </div>
                  {preview.data?.items.map((item) => (
                    <label
                      key={item.id}
                      className="grid gap-3 rounded-xl border border-line bg-white p-3 text-sm md:grid-cols-[1fr_auto]"
                    >
                      <span className="min-w-0">
                        <span className="flex items-start gap-2">
                          {splitMode === 'BY_ITEM' ? (
                            <input
                              type="checkbox"
                              checked={firstGroupItemIds.includes(item.id)}
                              onChange={(event) =>
                                setFirstGroupItemIds((current) =>
                                  event.target.checked
                                    ? [...current, item.id]
                                    : current.filter((id) => id !== item.id),
                                )
                              }
                              className="mt-1"
                            />
                          ) : null}
                          <span>
                            <span className="block font-semibold">{item.name}</span>
                            <span className="block text-xs text-slate-500">
                              x{item.quantity} · {money(item.unitPrice)}
                              {item.modifiers.length
                                ? ` · ${item.modifiers.map((modifier) => modifier.name).join(', ')}`
                                : ''}
                            </span>
                          </span>
                        </span>
                      </span>
                      <span className="text-right font-semibold">{money(item.lineTotal)}</span>
                    </label>
                  ))}
                  {!preview.data?.items.length ? (
                    <p className="rounded-xl border border-line bg-white px-3 py-4 text-sm text-slate-500">
                      Chưa có món tính tiền.
                    </p>
                  ) : null}
                </div>
              </div>
              <SplitControls
                mode={splitMode}
                onModeChange={setSplitMode}
                splitParts={splitParts}
                onSplitPartsChange={setSplitParts}
                paymentMethods={paymentMethods}
                methodIds={splitMethodIds}
                onMethodIdsChange={setSplitMethodIds}
                splitPreview={splitPreview}
              />
            </div>
            <div className="space-y-3">
              <Summary preview={preview.data} />
              <Panel title="Phương thức" icon={CreditCard}>
                <select
                  value={defaultPaymentMethodId ?? ''}
                  onChange={(event) => setPaymentMethodId(Number(event.target.value))}
                  className="h-10 w-full rounded-md border border-line px-3 text-sm"
                >
                  {paymentMethods.map((method) => (
                    <option key={method.id} value={method.id}>
                      {method.name}
                    </option>
                  ))}
                </select>
              </Panel>
              <Panel title="Đánh giá" icon={Star}>
                <ScoreInput
                  label="Món ăn"
                  value={rating.foodScore}
                  onChange={(value) => setRating((current) => ({ ...current, foodScore: value }))}
                />
                <ScoreInput
                  label="Dịch vụ"
                  value={rating.serviceScore}
                  onChange={(value) =>
                    setRating((current) => ({ ...current, serviceScore: value }))
                  }
                />
                <input
                  value={rating.comment}
                  onChange={(event) =>
                    setRating((current) => ({ ...current, comment: event.target.value }))
                  }
                  className="h-10 w-full rounded-md border border-line px-3 text-sm"
                  placeholder="Ghi chú"
                />
              </Panel>
              <button
                type="submit"
                disabled={!canCheckout || !preview.data?.items.length || !defaultPaymentMethodId}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-basil px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                <CheckCircle2 aria-hidden="true" size={18} />
                Thanh toán
              </button>
            </div>
          </div>
        </div>
        {paidPayment ? <InvoicePanel payment={paidPayment} /> : null}
      </form>
    </section>
  );
}

function PaymentTableCard({
  table,
  selected,
  onSelect,
}: {
  table: DiningTable;
  selected: boolean;
  onSelect: () => void;
}) {
  const status = getPaymentTableStatus(table);
  const meta = paymentTableMeta[status];
  const itemCount =
    table.openSession?.orders?.reduce((total, order) => total + (order.items?.length ?? 0), 0) ?? 0;
  const hasBill = itemCount > 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!hasBill}
      className={`min-h-28 rounded-md border p-3 text-left transition hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-70 ${
        selected ? 'ring-2 ring-basil' : ''
      } ${meta.className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-semibold">Bàn {table.number}</p>
          <p className="text-xs text-slate-500">{table.area ?? 'Chưa phân khu'}</p>
        </div>
        <span className={`mt-1 h-2.5 w-2.5 rounded-full ${meta.dotClassName}`} aria-hidden="true" />
      </div>
      <p className="mt-3 text-sm font-semibold">{meta.label}</p>
      <p className="text-xs text-slate-500">
        {hasBill
          ? `${table.openSession?.orders?.length ?? 0} order · ${itemCount} món`
          : 'Không có bill'}
      </p>
    </button>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Table2;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-md border border-line bg-white">
      <Header title={title} icon={Icon} />
      <div className="grid gap-3 p-4">{children}</div>
    </section>
  );
}

function Header({ title, icon: Icon }: { title: string; icon: typeof Table2 }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3">
      <span className="grid h-9 w-9 place-items-center rounded-md bg-stone-100 text-basil">
        <Icon aria-hidden="true" size={19} />
      </span>
      <h2 className="font-semibold">{title}</h2>
    </div>
  );
}

function Summary({ preview }: { preview: PaymentPreview | null }) {
  const rows = [
    ['Tạm tính', preview?.subtotalAmount],
    ['Giảm giá', preview?.discountAmount],
    [`Phí phục vụ ${preview?.serviceChargePercent ?? 0}%`, preview?.serviceChargeAmount],
    [`VAT ${preview?.vatPercent ?? 0}%`, preview?.vatAmount],
  ];

  return (
    <section className="rounded-md border border-line bg-white p-4">
      <p className="text-sm font-semibold text-slate-500">Phải thu</p>
      <p className="mt-1 text-3xl font-semibold text-ink">{money(preview?.totalAmount ?? 0)}</p>
      {preview?.voucher ? (
        <p className="mt-2 inline-flex rounded-md bg-emerald-50 px-2 py-1 text-sm font-medium text-basil">
          Voucher {preview.voucher.code}
        </p>
      ) : null}
      <div className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 text-slate-600">
            <span>{label}</span>
            <span>{money(value ?? 0)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function SplitControls({
  mode,
  onModeChange,
  splitParts,
  onSplitPartsChange,
  paymentMethods,
  methodIds,
  onMethodIdsChange,
  splitPreview,
}: {
  mode: SplitMode;
  onModeChange: (mode: SplitMode) => void;
  splitParts: number;
  onSplitPartsChange: (parts: number) => void;
  paymentMethods: PaymentMethod[];
  methodIds: number[];
  onMethodIdsChange: (ids: number[]) => void;
  splitPreview: SplitBreakdown[];
}) {
  return (
    <section className="rounded-md border border-line bg-white">
      <Header title="Split bill" icon={SplitSquareHorizontal} />
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2">
          {(['NONE', 'EQUALLY', 'BY_ITEM'] as SplitMode[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onModeChange(value)}
              className={`h-9 rounded-md border text-sm font-medium ${
                mode === value ? 'border-basil bg-emerald-50 text-basil' : 'border-line bg-white'
              }`}
            >
              {value === 'NONE' ? 'Một bill' : value === 'EQUALLY' ? 'Chia đều' : 'Theo món'}
            </button>
          ))}
        </div>
        {mode === 'EQUALLY' ? (
          <input
            type="number"
            min={2}
            max={12}
            value={splitParts}
            onChange={(event) => onSplitPartsChange(Number(event.target.value))}
            className="h-10 w-full rounded-md border border-line px-3 text-sm"
          />
        ) : null}
        {mode !== 'NONE' ? (
          <div className="grid gap-2">
            {Array.from({ length: mode === 'EQUALLY' ? splitParts : 2 }, (_, index) => (
              <select
                key={index}
                value={methodIds[index] ?? ''}
                onChange={(event) =>
                  onMethodIdsChange(
                    Array.from({ length: mode === 'EQUALLY' ? splitParts : 2 }, (_, nextIndex) =>
                      nextIndex === index ? Number(event.target.value) : methodIds[nextIndex],
                    ),
                  )
                }
                className="h-9 rounded-md border border-line px-2 text-sm"
              >
                {paymentMethods.map((method) => (
                  <option key={method.id} value={method.id}>
                    Phần {index + 1} · {method.name}
                  </option>
                ))}
              </select>
            ))}
          </div>
        ) : null}
        {splitPreview.length ? (
          <div className="space-y-2">
            {splitPreview.map((split) => (
              <div
                key={split.label}
                className="flex justify-between rounded-md bg-stone-100 px-3 py-2 text-sm"
              >
                <span>{split.label}</span>
                <span className="font-semibold">{money(split.totalAmount)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ScoreInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid grid-cols-[80px_1fr] items-center gap-2 text-sm">
      <span>{label}</span>
      <input
        type="range"
        min={1}
        max={5}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function InvoicePanel({ payment }: { payment: Payment }) {
  return (
    <section className="rounded-md border border-line bg-white">
      <Header title="Hóa đơn" icon={ReceiptText} />
      <div className="p-4">
        <div className="print:bg-white" id="invoice-print-area">
          <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
            <div>
              <img
                src="/brand/CAS_logo_horizontal.svg"
                alt="CAS Core Advanced Solutions"
                className="h-10 w-auto"
              />
              <h3 className="text-xl font-semibold">
                {payment.invoices[0]?.invoiceNumber ?? payment.code}
              </h3>
              <p className="text-sm text-slate-500">Bàn {displaySession(payment.tableSession)}</p>
            </div>
            <p className="text-right text-lg font-semibold">{money(payment.totalAmount)}</p>
          </div>
          <div className="mt-3 grid gap-2 text-sm">
            <div className="flex justify-between">
              <span>Tạm tính</span>
              <span>{money(payment.subtotalAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>Giảm giá</span>
              <span>{money(payment.discountAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>Phí phục vụ</span>
              <span>{money(payment.serviceChargeAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>VAT</span>
              <span>{money(payment.vatAmount)}</span>
            </div>
          </div>
          {payment.splits.length ? (
            <div className="mt-4 grid gap-2">
              {payment.splits.map((split) => (
                <div
                  key={split.id}
                  className="flex justify-between rounded-md bg-stone-100 px-3 py-2 text-sm"
                >
                  <span>
                    {split.label} · {split.paymentMethod?.name ?? payment.paymentMethod?.name}
                  </span>
                  <span className="font-semibold">{money(split.totalAmount)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-stone-100"
        >
          <Printer aria-hidden="true" size={16} />
          In
        </button>
      </div>
    </section>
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

function buildSplitPayload(
  mode: SplitMode,
  splitParts: number,
  methodIds: number[],
  preview: PaymentPreview,
  firstGroupItemIds: number[],
  fallbackMethodId: number | null,
) {
  if (mode === 'EQUALLY') {
    return {
      strategy: PaymentSplitStrategy.EQUALLY,
      parts: splitParts,
      paymentMethodIds: methodIds.map((methodId) => methodId || fallbackMethodId || 0),
    };
  }

  const firstIds = firstGroupItemIds.length
    ? firstGroupItemIds
    : preview.items.slice(0, 1).map((item) => item.id);
  const firstSet = new Set(firstIds);
  const secondIds = preview.items.filter((item) => !firstSet.has(item.id)).map((item) => item.id);

  return {
    strategy: PaymentSplitStrategy.BY_ITEM,
    groups: [
      {
        label: 'Khách 1',
        paymentMethodId: methodIds[0] || fallbackMethodId || undefined,
        orderItemIds: firstIds,
      },
      {
        label: 'Khách 2',
        paymentMethodId: methodIds[1] || fallbackMethodId || undefined,
        orderItemIds: secondIds,
      },
    ].filter((group) => group.orderItemIds.length),
  };
}

function uniqueOpenSessions(tables: DiningTable[]) {
  const sessions = new Map<number, TableSession>();

  for (const table of tables) {
    if (table.openSession && getPaymentItems(table).length) {
      sessions.set(table.openSession.id, table.openSession);
    }
  }

  return [...sessions.values()].sort((left, right) => left.id - right.id);
}

function displaySession(session: TableSession) {
  return (
    session.displayName ??
    session.tables
      ?.map((entry) => entry.table.number)
      .sort((left, right) => left.localeCompare(right, 'vi', { numeric: true }))
      .join('+') ??
    `#${session.id}`
  );
}

function amountValue(value: string) {
  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function money(value: string | number) {
  return formatVnd(Number(value));
}
