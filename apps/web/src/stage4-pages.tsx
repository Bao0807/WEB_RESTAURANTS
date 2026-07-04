import {
  Activity,
  BarChart3,
  Edit3,
  History,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  UserPlus,
  Users,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AuditAction, UserRole, formatVnd, type DemoUser } from '@restaurant/shared';

import {
  createEmployeeAccount,
  getManagementDashboard,
  listAuditLogs,
  listEmployeeRoles,
  listEmployees,
  setEmployeeAccountStatus,
  updateEmployeeAccount,
  type AuditLog,
  type Employee,
  type ManagementDashboardReport,
  type MenuReportRow,
  type Role,
  type RevenueBucket,
  type VoucherPerformanceRow,
} from './api';

type LoadState<T> = {
  data: T;
  loading: boolean;
  error: string | null;
};

type EmployeeFormState = {
  username: string;
  displayName: string;
  phone: string;
  role: UserRole;
  password: string;
  reason: string;
};

const emptyState = <T,>(data: T): LoadState<T> => ({
  data,
  loading: false,
  error: null,
});

const roleLabels: Record<UserRole, string> = {
  ADMIN: 'Quản lý',
  CASHIER: 'Nhân viên',
  WAITER: 'Phục vụ',
  KITCHEN: 'Đầu bếp',
};

const reportViewerRoles = [UserRole.ADMIN, UserRole.CASHIER] as const;

function canViewReports(role: UserRole) {
  return (reportViewerRoles as readonly UserRole[]).includes(role);
}

const actionLabels: Record<AuditAction, string> = {
  VOID_ORDER_ITEM: 'Void món',
  MANUAL_DISCOUNT: 'Giảm giá tay',
  REOPEN_SESSION: 'Mở lại phiên',
  PRIORITY_OVERRIDE: 'Ưu tiên bếp',
  MENU_ITEM_AVAILABILITY_CHANGED: "86'd món",
  TABLE_TRANSFER: 'Chuyển bàn',
  TABLE_UNMERGE: 'Tách bàn',
  EMPLOYEE_CREATED: 'Tạo nhân viên',
  EMPLOYEE_UPDATED: 'Sửa nhân viên',
  EMPLOYEE_STATUS_CHANGED: 'Đổi trạng thái',
  RESERVATION_CREATED: 'Tao dat ban',
  RESERVATION_STATUS_CHANGED: 'Doi trang thai dat ban',
  MEMBERSHIP_TIER_CHANGED: 'Doi hang thanh vien',
  INVENTORY_MOVEMENT_CREATED: 'Tao phieu kho',
  PRINT_JOB_CREATED: 'Tao lenh in',
  MENU_TIME_WINDOW_UPDATED: 'Cap nhat khung gio mon',
};

const initialEmployeeForm: EmployeeFormState = {
  username: '',
  displayName: '',
  phone: '',
  role: UserRole.WAITER,
  password: '123456',
  reason: '',
};

export function ReportsPage({ user }: { user: DemoUser }) {
  const [report, setReport] = useState<LoadState<ManagementDashboardReport | null>>(
    emptyState(null),
  );

  const reload = useCallback(async () => {
    if (!canViewReports(user.role)) {
      return;
    }

    setReport((current) => ({ ...current, loading: true, error: null }));
    try {
      setReport({ data: await getManagementDashboard(user.username), loading: false, error: null });
    } catch (error) {
      setReport({
        data: null,
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được báo cáo.',
      });
    }
  }, [user.role, user.username]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!canViewReports(user.role)) {
    return <AccessDenied title="Báo cáo vận hành" />;
  }

  const dashboard = report.data;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Báo cáo vận hành</h2>
          <p className="text-sm text-slate-500">
            {dashboard ? rangeLabel(dashboard.range.from, dashboard.range.to) : 'Đang tải dữ liệu'}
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
      <ModuleError error={report.error} />
      {dashboard ? (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Doanh thu"
              value={money(dashboard.metrics.revenueAmount)}
              hint={`${dashboard.metrics.paymentCount} bill đã thanh toán`}
            />
            <MetricCard
              label="Trung bình bill"
              value={money(dashboard.metrics.averageCheck)}
              hint="Sau VAT và phí phục vụ"
            />
            <MetricCard
              label="Void/thất thoát"
              value={money(dashboard.metrics.estimatedVoidLossAmount)}
              hint={`${dashboard.metrics.voidCount} món void`}
            />
            <MetricCard
              label="Nhân viên active"
              value={String(dashboard.metrics.activeEmployeeCount)}
              hint={`${dashboard.metrics.inactiveEmployeeCount} tài khoản inactive`}
            />
            <MetricCard
              label="Giảm giá tay"
              value={money(dashboard.metrics.manualDiscountAmount)}
              hint="Có audit lý do"
            />
            <MetricCard
              label="Voucher"
              value={money(dashboard.metrics.voucherDiscountAmount)}
              hint="Giảm qua mã ưu đãi"
            />
            <MetricCard
              label="Phiên bàn mở"
              value={String(dashboard.metrics.openSessionCount)}
              hint="Đang vận hành"
            />
            <MetricCard
              label="Audit log"
              value={String(dashboard.metrics.auditCount)}
              hint="Trong kỳ báo cáo"
            />
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
            <Panel title="Doanh thu theo ngày" icon={BarChart3}>
              <RevenueLineChart buckets={dashboard.revenue.byDate} />
              <BucketBars buckets={dashboard.revenue.byDate} />
            </Panel>
            <Panel title="Phương thức thanh toán" icon={Activity}>
              <BucketBars buckets={dashboard.revenue.byPaymentMethod} />
            </Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Món bán chạy" icon={BarChart3}>
              <MenuRanking rows={dashboard.menuItems.topSelling} />
            </Panel>
            <Panel title="Món bán chậm" icon={Activity}>
              <MenuRanking rows={dashboard.menuItems.slowMoving} />
            </Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
            <Panel title="Hiệu quả voucher" icon={Activity}>
              <VoucherTable rows={dashboard.vouchers.rows} />
            </Panel>
            <Panel title="Void và thất thoát" icon={ShieldAlert}>
              <VoidSummary report={dashboard} />
            </Panel>
          </div>
        </>
      ) : null}
    </section>
  );
}

export function AdminPage({ user }: { user: DemoUser }) {
  const [employees, setEmployees] = useState<LoadState<Employee[]>>(emptyState([]));
  const [roles, setRoles] = useState<Role[]>([]);
  const [logs, setLogs] = useState<LoadState<AuditLog[]>>(emptyState([]));
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(initialEmployeeForm);
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const editingEmployee = useMemo(
    () => employees.data.find((employee) => employee.id === editingId) ?? null,
    [editingId, employees.data],
  );

  const reloadEmployees = useCallback(async () => {
    if (user.role !== UserRole.ADMIN) {
      return;
    }

    setEmployees((current) => ({ ...current, loading: true, error: null }));
    try {
      const [nextEmployees, nextRoles] = await Promise.all([
        listEmployees(user.username),
        listEmployeeRoles(user.username),
      ]);
      setEmployees({ data: nextEmployees, loading: false, error: null });
      setRoles(nextRoles);
    } catch (error) {
      setEmployees({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được nhân viên.',
      });
    }
  }, [user.role, user.username]);

  const reloadLogs = useCallback(async () => {
    if (user.role !== UserRole.ADMIN) {
      return;
    }

    setLogs((current) => ({ ...current, loading: true, error: null }));
    try {
      setLogs({
        data: await listAuditLogs(user.username, {
          action: actionFilter ? (actionFilter as AuditAction) : undefined,
          entityType: entityFilter.trim() || undefined,
          take: 80,
        }),
        loading: false,
        error: null,
      });
    } catch (error) {
      setLogs({
        data: [],
        loading: false,
        error: error instanceof Error ? error.message : 'Không tải được audit log.',
      });
    }
  }, [actionFilter, entityFilter, user.role, user.username]);

  useEffect(() => {
    void reloadEmployees();
  }, [reloadEmployees]);

  useEffect(() => {
    void reloadLogs();
  }, [reloadLogs]);

  useEffect(() => {
    if (!editingEmployee) {
      return;
    }

    setForm({
      username: editingEmployee.username,
      displayName: editingEmployee.displayName,
      phone: editingEmployee.phone ?? '',
      role: editingEmployee.role.code,
      password: '',
      reason: 'Cập nhật từ màn quản trị',
    });
  }, [editingEmployee]);

  if (user.role !== UserRole.ADMIN) {
    return <AccessDenied title="Quản trị" />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    try {
      if (editingId) {
        await updateEmployeeAccount(editingId, {
          actorUsername: user.username,
          username: form.username,
          displayName: form.displayName,
          phone: form.phone,
          role: form.role,
          password: form.password || undefined,
          reason: form.reason || 'Cập nhật nhân viên',
        });
        setMessage('Đã cập nhật nhân viên.');
      } else {
        await createEmployeeAccount({
          actorUsername: user.username,
          username: form.username,
          displayName: form.displayName,
          phone: form.phone || undefined,
          role: form.role,
          password: form.password || '123456',
          reason: form.reason || 'Tạo nhân viên từ màn quản trị',
        });
        setMessage('Đã tạo nhân viên.');
      }

      resetForm();
      await Promise.all([reloadEmployees(), reloadLogs()]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Thao tác nhân viên thất bại.');
    }
  }

  async function toggleStatus(employee: Employee) {
    setMessage(null);
    try {
      await setEmployeeAccountStatus(employee.id, {
        actorUsername: user.username,
        isActive: !employee.isActive,
        reason: employee.isActive ? 'Khóa tài khoản từ màn quản trị' : 'Kích hoạt lại tài khoản',
      });
      await Promise.all([reloadEmployees(), reloadLogs()]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không đổi được trạng thái nhân viên.');
    }
  }

  function resetForm() {
    setEditingId(null);
    setForm(initialEmployeeForm);
  }

  return (
    <section className="grid gap-4 xl:grid-cols-[0.9fr_1.4fr]">
      <aside className="space-y-4">
        <form onSubmit={handleSubmit} className="rounded-md border border-line bg-white">
          <Header title={editingId ? 'Sửa nhân viên' : 'Tạo nhân viên'} icon={UserPlus} />
          <div className="grid gap-3 p-4">
            <input
              value={form.username}
              onChange={(event) =>
                setForm((current) => ({ ...current, username: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Username"
            />
            <input
              value={form.displayName}
              onChange={(event) =>
                setForm((current) => ({ ...current, displayName: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Tên hiển thị"
            />
            <input
              value={form.phone}
              onChange={(event) =>
                setForm((current) => ({ ...current, phone: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Số điện thoại"
            />
            <select
              value={form.role}
              onChange={(event) =>
                setForm((current) => ({ ...current, role: event.target.value as UserRole }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
            >
              {(roles.length ? roles.map((role) => role.code) : Object.values(UserRole)).map(
                (role) => (
                  <option key={role} value={role}>
                    {roleLabels[role]}
                  </option>
                ),
              )}
            </select>
            <input
              value={form.password}
              onChange={(event) =>
                setForm((current) => ({ ...current, password: event.target.value }))
              }
              type="password"
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder={editingId ? 'Mật khẩu mới nếu cần' : 'Mật khẩu'}
            />
            <input
              value={form.reason}
              onChange={(event) =>
                setForm((current) => ({ ...current, reason: event.target.value }))
              }
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Lý do audit"
            />
            <div className="grid grid-cols-2 gap-2">
              <button className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-basil px-3 text-sm font-semibold text-white">
                <ShieldCheck aria-hidden="true" size={16} />
                {editingId ? 'Lưu' : 'Tạo'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="h-10 rounded-md border border-line bg-white text-sm font-medium hover:bg-stone-100"
              >
                Làm mới
              </button>
            </div>
          </div>
        </form>
        {message ? (
          <div className="rounded-md border border-line bg-white px-3 py-2 text-sm text-slate-700">
            {message}
          </div>
        ) : null}
      </aside>
      <div className="space-y-4">
        <Panel title="Nhân viên" icon={Users}>
          <ModuleError error={employees.error} />
          <div className="overflow-hidden rounded-md border border-line">
            <div className="grid grid-cols-[1.1fr_0.8fr_0.7fr_96px] bg-stone-100 px-3 py-2 text-sm font-semibold text-slate-600">
              <span>Nhân viên</span>
              <span>Vai trò</span>
              <span>Trạng thái</span>
              <span className="text-right">Thao tác</span>
            </div>
            {employees.data.map((employee) => (
              <div
                key={employee.id}
                className="grid grid-cols-[1.1fr_0.8fr_0.7fr_96px] items-center border-t border-line px-3 py-2 text-sm"
              >
                <div>
                  <p className="font-medium">{employee.displayName}</p>
                  <p className="text-xs text-slate-500">
                    {employee.username} {employee.phone ? `· ${employee.phone}` : ''}
                  </p>
                </div>
                <span>{roleLabels[employee.role.code]}</span>
                <span className={employee.isActive ? 'text-basil' : 'text-slate-500'}>
                  {employee.isActive ? 'Active' : 'Inactive'}
                </span>
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setEditingId(employee.id)}
                    className="grid h-8 w-8 place-items-center rounded-md border border-line hover:bg-stone-100"
                    aria-label="Sửa nhân viên"
                  >
                    <Edit3 aria-hidden="true" size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleStatus(employee)}
                    className="grid h-8 w-8 place-items-center rounded-md border border-line hover:bg-stone-100"
                    aria-label="Đổi trạng thái"
                  >
                    {employee.isActive ? (
                      <ToggleRight aria-hidden="true" size={17} />
                    ) : (
                      <ToggleLeft aria-hidden="true" size={17} />
                    )}
                  </button>
                </div>
              </div>
            ))}
            {!employees.data.length ? (
              <p className="border-t border-line px-3 py-4 text-sm text-slate-500">
                Chưa có nhân viên.
              </p>
            ) : null}
          </div>
        </Panel>
        <Panel title="Audit log" icon={History}>
          <div className="grid gap-2 md:grid-cols-[220px_1fr_auto]">
            <select
              value={actionFilter}
              onChange={(event) => setActionFilter(event.target.value)}
              className="h-10 rounded-md border border-line px-3 text-sm"
            >
              <option value="">Tất cả action</option>
              {Object.values(AuditAction).map((action) => (
                <option key={action} value={action}>
                  {actionLabels[action]}
                </option>
              ))}
            </select>
            <input
              value={entityFilter}
              onChange={(event) => setEntityFilter(event.target.value)}
              className="h-10 rounded-md border border-line px-3 text-sm"
              placeholder="Entity type"
            />
            <button
              type="button"
              onClick={() => void reloadLogs()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-stone-100"
            >
              <Search aria-hidden="true" size={16} />
              Lọc
            </button>
          </div>
          <ModuleError error={logs.error} />
          <div className="divide-y divide-line rounded-md border border-line">
            {logs.data.map((log) => (
              <article key={log.id} className="p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{actionLabels[log.action] ?? log.action}</p>
                    <p className="text-slate-500">
                      {log.entityType} #{log.entityId} · {log.actor.displayName} ·{' '}
                      {dateTime(log.createdAt)}
                    </p>
                  </div>
                  <span className="rounded-md bg-stone-100 px-2 py-1 text-xs text-slate-600">
                    {roleLabels[log.actor.role.code]}
                  </span>
                </div>
                {log.reason ? <p className="mt-2 text-slate-700">{log.reason}</p> : null}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-basil">
                    Before / after
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-stone-100 p-3 text-xs text-slate-700">
                    {JSON.stringify({ before: log.before, after: log.after }, null, 2)}
                  </pre>
                </details>
              </article>
            ))}
            {!logs.data.length ? (
              <p className="p-4 text-sm text-slate-500">Chưa có audit log phù hợp.</p>
            ) : null}
          </div>
        </Panel>
      </div>
    </section>
  );
}

function AccessDenied({ title }: { title: string }) {
  return (
    <section className="rounded-md border border-line bg-white">
      <Header title={title} icon={ShieldAlert} />
      <div className="grid min-h-80 place-items-center p-6 text-center">
        <div>
          <p className="text-lg font-semibold text-slate-700">Tài khoản không đủ quyền</p>
          <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">
            Đăng nhập vai trò Quản lý để xem báo cáo, audit và quản trị nhân viên.
          </p>
        </div>
      </div>
    </section>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Activity;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-md border border-line bg-white">
      <Header title={title} icon={Icon} />
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

function Header({ title, icon: Icon }: { title: string; icon: typeof Activity }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3">
      <span className="grid h-9 w-9 place-items-center rounded-md bg-stone-100 text-basil">
        <Icon aria-hidden="true" size={19} />
      </span>
      <h2 className="font-semibold">{title}</h2>
    </div>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="rounded-md border border-line bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
      <p className="mt-2 text-sm text-slate-500">{hint}</p>
    </article>
  );
}

function BucketBars({ buckets }: { buckets: RevenueBucket[] }) {
  const max = Math.max(...buckets.map((bucket) => Number(bucket.totalAmount)), 1);

  if (!buckets.length) {
    return <p className="text-sm text-slate-500">Chưa có dữ liệu trong kỳ.</p>;
  }

  return (
    <div className="space-y-3">
      {buckets.map((bucket) => (
        <div key={bucket.label} className="space-y-1">
          <div className="flex justify-between gap-3 text-sm">
            <span className="font-medium">{bucket.label}</span>
            <span>{money(bucket.totalAmount)}</span>
          </div>
          <div className="h-2 rounded-full bg-stone-100">
            <div
              className="h-2 rounded-full bg-basil"
              style={{ width: `${Math.max(6, (Number(bucket.totalAmount) / max) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-slate-500">
            {bucket.paymentCount} bill · giảm {money(bucket.discountAmount)}
          </p>
        </div>
      ))}
    </div>
  );
}

function MenuRanking({ rows }: { rows: MenuReportRow[] }) {
  if (!rows.length) {
    return <p className="text-sm text-slate-500">Chưa có dữ liệu món.</p>;
  }

  const maxQuantity = Math.max(...rows.map((row) => row.quantitySold), 1);

  return (
    <div className="divide-y divide-line rounded-md border border-line">
      {rows.map((row) => (
        <div key={row.menuItemId} className="grid grid-cols-[1fr_auto] gap-3 px-3 py-2 text-sm">
          <div>
            <p className="font-medium">{row.name}</p>
            <p className="text-xs text-slate-500">
              {row.categoryName} · {row.sku}
            </p>
            <div className="mt-2 h-2 rounded-full bg-stone-100">
              <div
                className="h-2 rounded-full bg-basil"
                style={{ width: `${Math.max(8, (row.quantitySold / maxQuantity) * 100)}%` }}
              />
            </div>
          </div>
          <div className="text-right">
            <p className="font-semibold">{row.quantitySold}</p>
            <p className="text-xs text-slate-500">{money(row.revenueAmount)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function RevenueLineChart({ buckets }: { buckets: RevenueBucket[] }) {
  if (!buckets.length) {
    return null;
  }

  const width = 640;
  const height = 180;
  const padding = 28;
  const values = buckets.map((bucket) => Number(bucket.totalAmount));
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => {
    const x =
      buckets.length === 1
        ? width / 2
        : padding + (index / (buckets.length - 1)) * (width - padding * 2);
    const y = height - padding - (value / max) * (height - padding * 2);

    return { x, y, value, label: buckets[index].label };
  });
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  const areaPath = `${path} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${
    height - padding
  } Z`;

  return (
    <div className="mb-4 rounded-md border border-line bg-stone-50 p-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full" role="img" aria-label="Biểu đồ doanh thu">
        <path d={areaPath} fill="rgba(47, 125, 87, 0.12)" />
        <path d={path} fill="none" stroke="#2f7d57" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((point) => (
          <g key={point.label}>
            <circle cx={point.x} cy={point.y} r="5" fill="#2f7d57" />
            <text x={point.x} y={height - 8} textAnchor="middle" className="fill-slate-500 text-[18px]">
              {point.label.slice(0, 5)}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-4">
        {buckets.slice(-4).map((bucket) => (
          <div key={bucket.label} className="rounded-md bg-white px-2 py-1">
            <p className="font-medium">{bucket.label}</p>
            <p>{money(bucket.totalAmount)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function VoucherTable({ rows }: { rows: VoucherPerformanceRow[] }) {
  if (!rows.length) {
    return <p className="text-sm text-slate-500">Chưa có voucher.</p>;
  }

  return (
    <div className="overflow-hidden rounded-md border border-line">
      <div className="grid grid-cols-[1fr_96px_112px] bg-stone-100 px-3 py-2 text-sm font-semibold text-slate-600">
        <span>Mã</span>
        <span className="text-right">Lượt</span>
        <span className="text-right">Giảm</span>
      </div>
      {rows.map((row) => (
        <div
          key={row.id}
          className="grid grid-cols-[1fr_96px_112px] border-t border-line px-3 py-2 text-sm"
        >
          <div>
            <p className="font-medium">{row.code}</p>
            <p className="text-xs text-slate-500">{row.name}</p>
          </div>
          <span className="text-right">{row.redemptionCount}</span>
          <span className="text-right font-medium">{money(row.discountAmount)}</span>
        </div>
      ))}
    </div>
  );
}

function VoidSummary({ report }: { report: ManagementDashboardReport }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <MetricCard
          label="Món void"
          value={String(report.voids.totals.voidCount)}
          hint={`${report.voids.totals.auditedVoidCount} có actor/lý do`}
        />
        <MetricCard
          label="Ước tính mất"
          value={money(report.voids.totals.estimatedLossAmount)}
          hint="Theo snapshot giá món"
        />
      </div>
      <div className="divide-y divide-line rounded-md border border-line">
        {report.voids.recent.slice(0, 5).map((item) => (
          <div key={item.id} className="px-3 py-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="font-medium">{item.menuItemName}</span>
              <span>{money(item.estimatedLossAmount)}</span>
            </div>
            <p className="text-xs text-slate-500">
              Bàn {item.tableDisplayName || '-'} · {item.actor?.displayName ?? 'Unknown'} ·{' '}
              {item.reason ?? 'Không có lý do'}
            </p>
          </div>
        ))}
        {!report.voids.recent.length ? (
          <p className="p-3 text-sm text-slate-500">Chưa có món void.</p>
        ) : null}
      </div>
    </div>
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

function money(value: string | number) {
  return formatVnd(Number(value));
}

function dateTime(value: string) {
  return new Date(value).toLocaleString('vi-VN', {
    timeZone: 'Asia/Saigon',
    hour12: false,
  });
}

function rangeLabel(from: string, to: string) {
  return `${dateOnly(from)} - ${dateOnly(to)}`;
}

function dateOnly(value: string) {
  return new Date(value).toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Saigon',
  });
}
