import {
  Activity,
  Bell,
  ChefHat,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Package,
  ShieldCheck,
  Sparkles,
  Table2,
  Utensils,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Route,
  BrowserRouter as Router,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { UserRole, type DemoUser } from '@restaurant/shared';
import type { ReactNode } from 'react';

import { demoLogin, getHealth, type HealthResponse } from './api';
import { InventoryPage, MenuPage, OrdersPage, Stage1Dashboard, TablesPage } from './stage1-pages';
import { KitchenPage } from './stage2-pages';
import { PaymentsPage } from './stage3-pages';
import { AdminPage, ReportsPage } from './stage4-pages';
import { ExtensionsPage } from './stage5-pages';

// ─── Splash Screen ────────────────────────────────────────────────────────────

function SplashScreen({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<'enter' | 'hold' | 'exit'>('enter');
  const doneRef = useRef(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase('hold'), 600);
    const t2 = window.setTimeout(() => setPhase('exit'), 2000);
    const t3 = window.setTimeout(() => {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone();
      }
    }, 2700);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [onDone]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center"
      style={{
        background: 'linear-gradient(135deg, #0a0f1e 0%, #0d2340 40%, #0a1628 100%)',
        opacity: phase === 'exit' ? 0 : 1,
        transition: phase === 'exit' ? 'opacity 0.7s cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
        pointerEvents: phase === 'exit' ? 'none' : 'all',
      }}
    >
      {/* Ambient glow rings */}
      <div
        style={{
          position: 'absolute',
          width: 600,
          height: 600,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16,185,129,0.08) 0%, transparent 70%)',
          transform: `scale(${phase === 'enter' ? 0.6 : 1.1})`,
          transition: 'transform 1.8s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 400,
          height: 400,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(16,185,129,0.12) 0%, transparent 65%)',
          transform: `scale(${phase === 'enter' ? 0.5 : 1})`,
          transition: 'transform 1.4s 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />

      {/* Logo container */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 24,
          transform: `translateY(${phase === 'enter' ? 32 : 0}px) scale(${phase === 'enter' ? 0.88 : 1})`,
          opacity: phase === 'enter' ? 0 : 1,
          transition: 'transform 0.8s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.6s ease',
        }}
      >
        {/* App icon */}
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: 24,
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.12)',
            backdropFilter: 'blur(20px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 60px rgba(16,185,129,0.25), 0 20px 60px rgba(0,0,0,0.4)',
          }}
        >
          <img
            src="/brand/CAS_app_icon_navy.svg"
            alt="CAS"
            style={{ width: 64, height: 64, borderRadius: 12 }}
          />
        </div>

        {/* Brand logo */}
        <img
          src="/brand/CAS_logo_horizontal_white_transparent.svg"
          alt="CAS Core Advanced Solutions"
          style={{ height: 36, width: 'auto', opacity: 0.95 }}
        />

        {/* Tagline */}
        <div style={{ textAlign: 'center' }}>
          <p
            style={{
              color: 'rgba(255,255,255,0.9)',
              fontSize: 20,
              fontWeight: 600,
              letterSpacing: '-0.02em',
              margin: 0,
            }}
          >
            Vận hành nhà hàng
          </p>
          <p
            style={{
              color: 'rgba(255,255,255,0.45)',
              fontSize: 14,
              marginTop: 6,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
            }}
          >
            Bán hàng · Bếp · Thanh toán
          </p>
        </div>
      </div>

      {/* Bottom loading bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 48,
          width: 120,
          height: 2,
          borderRadius: 2,
          background: 'rgba(255,255,255,0.1)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            borderRadius: 2,
            background: 'linear-gradient(90deg, #10b981, #34d399)',
            width: phase === 'enter' ? '0%' : phase === 'hold' ? '70%' : '100%',
            transition:
              phase === 'hold'
                ? 'width 1.3s cubic-bezier(0.4, 0, 0.6, 1)'
                : phase === 'exit'
                  ? 'width 0.5s ease'
                  : 'none',
          }}
        />
      </div>
    </div>
  );
}

type AuthState = {
  user: DemoUser;
  accessToken: string;
};

const managerRole = UserRole.ADMIN;
const employeeRole = UserRole.CASHIER;
const loginRoles = [employeeRole, managerRole] as const;

const navItems = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard, roles: [employeeRole, managerRole] },
  { to: '/orders', label: 'Order', icon: ClipboardList, roles: [employeeRole] },
  { to: '/payments', label: 'Thanh toán', icon: CreditCard, roles: [employeeRole] },
  { to: '/reports', label: 'Báo cáo', icon: Activity, roles: [employeeRole, managerRole] },
  { to: '/tables', label: 'Bàn', icon: Table2, roles: [managerRole] },
  { to: '/menu', label: 'Thực đơn', icon: Utensils, roles: [managerRole] },
  { to: '/inventory', label: 'Kho', icon: Package, roles: [managerRole] },
  { to: '/kitchen', label: 'Bếp', icon: ChefHat, roles: [managerRole] },
  { to: '/admin', label: 'Nhân sự', icon: ShieldCheck, roles: [managerRole] },
  { to: '/extensions', label: 'Mở rộng', icon: Sparkles, roles: [managerRole] },
];

const roleLabels: Record<UserRole, string> = {
  ADMIN: 'Quản lý',
  CASHIER: 'Nhân viên',
  WAITER: 'Phục vụ',
  KITCHEN: 'Đầu bếp',
};

const roleSummaries: Record<(typeof loginRoles)[number], string> = {
  CASHIER: 'Order, tổng quan, báo cáo và thanh toán ca làm.',
  ADMIN: 'Toàn quyền cấu hình bàn, món, kho, voucher, bếp và nhân sự.',
};

function usePageTitle() {
  const location = useLocation();
  const current = navItems.find((item) => item.to === location.pathname);

  return current?.label ?? 'Tổng quan';
}

function canAccessRoute(role: UserRole, path: string) {
  const item = navItems.find((navItem) => navItem.to === path);

  return item ? (item.roles as readonly UserRole[]).includes(role) : true;
}

function RouteGate({
  role,
  path,
  children,
}: {
  role: UserRole;
  path: string;
  children: ReactNode;
}) {
  if (!canAccessRoute(role, path)) {
    return <Navigate to="/" replace />;
  }

  return children;
}

function LoginPage({ onLogin }: { onLogin: (auth: AuthState) => void }) {
  const navigate = useNavigate();
  const [role, setRole] = useState<(typeof loginRoles)[number]>(employeeRole);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await demoLogin(role);
      onLogin({
        user: response.user,
        accessToken: response.accessToken,
      });
      navigate('/');
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-stone-100 text-ink">
      <div className="grid min-h-screen lg:grid-cols-[1.1fr_0.9fr]">
        <section className="flex flex-col justify-between bg-ink p-6 text-white sm:p-10">
          <div className="flex items-center gap-3">
            <div>
              <img
                src="/brand/CAS_logo_horizontal_white_transparent.svg"
                alt="CAS Core Advanced Solutions"
                className="h-12 w-auto"
              />
              <p className="font-semibold">Vận hành nhà hàng</p>
            </div>
          </div>
          <div className="max-w-2xl py-14">
            <p className="mb-4 inline-flex items-center gap-2 rounded-md border border-white/20 px-3 py-1 text-sm text-stone-200">
              <Bell aria-hidden="true" size={16} />
              Bán hàng, bếp và thanh toán realtime
            </p>
            <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">
              Một màn hình rõ việc cho từng ca
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-stone-300">
              Nhân viên tập trung vào order, tổng quan, báo cáo và thanh toán. Quản lý mở thêm các
              khu vực cấu hình bàn, thực đơn, kho, voucher, bếp và nhân sự.
            </p>
          </div>
          <div className="grid gap-3 text-sm text-stone-300 sm:grid-cols-3">
            <span>API /api</span>
            <span>Swagger /api/docs</span>
            <span>Socket /realtime</span>
          </div>
        </section>
        <section className="flex items-center justify-center p-6">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-md border border-line bg-white p-6 shadow-sm"
          >
            <div className="mb-6">
              <h2 className="text-2xl font-semibold text-ink">Đăng nhập vận hành</h2>
              <p className="mt-2 text-sm text-slate-600">
                Chọn đúng cổng vào để giao diện chỉ hiện các việc cần làm trong ca.
              </p>
            </div>
            <label className="mb-2 block text-sm font-medium text-slate-700" htmlFor="role">
              Cổng vào
            </label>
            <select
              id="role"
              value={role}
              onChange={(event) => setRole(event.target.value as (typeof loginRoles)[number])}
              className="mb-5 h-11 w-full rounded-md border border-line bg-white px-3 text-sm outline-none ring-basil/20 focus:ring-4"
            >
              {loginRoles.map((roleValue) => (
                <option key={roleValue} value={roleValue}>
                  {roleLabels[roleValue]}
                </option>
              ))}
            </select>
            <div className="mb-5 rounded-md border border-line bg-stone-50 px-3 py-2 text-sm text-slate-600">
              {roleSummaries[role]}
            </div>
            {error ? (
              <div className="mb-4 rounded-md border border-tomato/30 bg-red-50 px-3 py-2 text-sm text-tomato">
                {error}
              </div>
            ) : null}
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-basil px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              <ShieldCheck aria-hidden="true" size={18} />
              {submitting ? 'Đang đăng nhập' : 'Đăng nhập'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

function AppShell({ auth, onLogout }: { auth: AuthState; onLogout: () => void }) {
  const pageTitle = usePageTitle();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const visibleNavItems = navItems.filter((item) => canAccessRoute(auth.user.role, item.to));

  useEffect(() => {
    let active = true;

    getHealth()
      .then((response) => {
        if (active) {
          setHealth(response);
        }
      })
      .catch(() => {
        if (active) {
          setHealth(null);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-stone-100 text-ink lg:flex">
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-72 border-r border-line bg-white transition lg:sticky lg:top-0 lg:h-screen lg:flex-none lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          <Link to="/" className="flex h-16 items-center gap-3 border-b border-line px-4">
            <img
              src="/brand/CAS_app_icon_navy.svg"
              alt="CAS"
              className="h-10 w-10 shrink-0 rounded-md"
            />
            <div>
              <p className="font-semibold">CAS Restaurant</p>
              <p className="text-xs text-slate-500">Giao diện theo vai trò</p>
            </div>
          </Link>
          <nav className="flex-1 space-y-1 p-3">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium ${
                      isActive
                        ? 'bg-emerald-50 text-basil'
                        : 'text-slate-600 hover:bg-stone-100 hover:text-ink'
                    }`
                  }
                >
                  <Icon aria-hidden="true" size={18} />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>
          <div className="border-t border-line p-4">
            <div className="mb-3 rounded-md bg-stone-100 p-3">
              <p className="text-sm font-semibold">{auth.user.displayName}</p>
              <p className="text-xs text-slate-500">{roleLabels[auth.user.role]}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-line bg-white text-sm font-medium text-slate-700 hover:bg-stone-100"
            >
              <LogOut aria-hidden="true" size={17} />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-md border border-line bg-white text-slate-700 lg:hidden"
              aria-label="Mở điều hướng"
            >
              <MenuIcon aria-hidden="true" size={20} />
            </button>
            <h1 className="text-xl font-semibold">{pageTitle}</h1>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-sm">
            <span
              className={`h-2.5 w-2.5 rounded-full ${health ? 'bg-basil' : 'bg-saffron'}`}
              aria-hidden="true"
            />
            <span className="hidden text-slate-600 sm:inline">
              API {health?.status === 'ok' ? 'sẵn sàng' : 'đang kiểm tra'}
            </span>
          </div>
        </header>
        <main className="p-4 sm:p-6">
          <Routes>
            <Route path="/" element={<Stage1Dashboard user={auth.user} />} />
            <Route
              path="/tables"
              element={
                <RouteGate role={auth.user.role} path="/tables">
                  <TablesPage />
                </RouteGate>
              }
            />
            <Route
              path="/menu"
              element={
                <RouteGate role={auth.user.role} path="/menu">
                  <MenuPage />
                </RouteGate>
              }
            />
            <Route
              path="/inventory"
              element={
                <RouteGate role={auth.user.role} path="/inventory">
                  <InventoryPage />
                </RouteGate>
              }
            />
            <Route
              path="/orders"
              element={
                <RouteGate role={auth.user.role} path="/orders">
                  <OrdersPage user={auth.user} />
                </RouteGate>
              }
            />
            <Route
              path="/kitchen"
              element={
                <RouteGate role={auth.user.role} path="/kitchen">
                  <KitchenPage user={auth.user} />
                </RouteGate>
              }
            />
            <Route
              path="/payments"
              element={
                <RouteGate role={auth.user.role} path="/payments">
                  <PaymentsPage user={auth.user} />
                </RouteGate>
              }
            />
            <Route path="/reports" element={<ReportsPage user={auth.user} />} />
            <Route
              path="/admin"
              element={
                <RouteGate role={auth.user.role} path="/admin">
                  <AdminPage user={auth.user} />
                </RouteGate>
              }
            />
            <Route
              path="/extensions"
              element={
                <RouteGate role={auth.user.role} path="/extensions">
                  <ExtensionsPage user={auth.user} />
                </RouteGate>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(() => {
    const stored = window.localStorage.getItem('restaurant.auth');
    return stored ? (JSON.parse(stored) as AuthState) : null;
  });
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    // Show splash only once per browser session
    return !window.sessionStorage.getItem('restaurant.splashSeen');
  });

  function handleLogin(nextAuth: AuthState) {
    window.localStorage.setItem('restaurant.auth', JSON.stringify(nextAuth));
    setAuth(nextAuth);
  }

  function handleLogout() {
    window.localStorage.removeItem('restaurant.auth');
    setAuth(null);
  }

  function handleSplashDone() {
    window.sessionStorage.setItem('restaurant.splashSeen', '1');
    setShowSplash(false);
  }

  return (
    <>
      {showSplash ? <SplashScreen onDone={handleSplashDone} /> : null}
      <Router>
        <Routes>
          <Route
            path="/login"
            element={auth ? <Navigate to="/" replace /> : <LoginPage onLogin={handleLogin} />}
          />
          <Route
            path="/*"
            element={
              auth ? (
                <AppShell auth={auth} onLogout={handleLogout} />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          />
        </Routes>
      </Router>
    </>
  );
}
