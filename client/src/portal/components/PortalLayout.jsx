import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Receipt,
  FileCheck2,
  MessageSquare,
  ShoppingCart,
  ClipboardList,
  ListChecks,
  TrendingUp,
  Search,
  Bell,
  LayoutGrid,
  PackageCheck,
  History,
} from 'lucide-react';
import { getPortalUser, portalLogout } from '../api/portalAuth';
import { PortalNotificationsProvider, usePortalNotifications } from '../context/PortalNotificationsContext';
import useTaskCounts from '../hooks/useTaskCounts';
import trikonLogo from '../../assets/trikon-logo.png';

// Pages reached from the employee "More" screen; the More tab stays highlighted on them.
const EMPLOYEE_MORE_ROUTES = [
  '/portal/employee/attendance', '/portal/employee/leave', '/portal/employee/advance', '/portal/employee/requests',
  '/portal/employee/work-log', '/portal/employee/supplies', '/portal/employee/lunch', '/portal/employee/profile',
  '/portal/employee/site-work',
];

// Number badge (tasks in progress) + a red dot when a new task was assigned.
function TaskBadge({ working, fresh }) {
  return (
    <>
      {working > 0 && (
        <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-saffron-400 px-1 text-slate-950 text-[9px] font-bold leading-none ring-2 ring-white">
          {working > 99 ? '99+' : working}
        </span>
      )}
      {fresh > 0 && (
        <span className="absolute -left-1.5 -top-1 size-2.5 rounded-full bg-rose-500 ring-2 ring-white" title={`${fresh} new task${fresh === 1 ? '' : 's'}`} />
      )}
    </>
  );
}

const NAV_ITEMS = [
  { to: '/portal/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: null },
  { to: '/portal/invoices', label: 'Invoices', icon: Receipt, roles: ['customer', 'supplier', 'vendor'] },
  { to: '/portal/quotes', label: 'Quotes', icon: FileCheck2, roles: ['customer'] },
  { to: '/portal/my-property', label: 'My Flat', icon: Receipt, roles: ['customer'] },
  { to: '/portal/orders', label: 'Orders', icon: ShoppingCart, roles: ['supplier', 'vendor'] },
  { to: '/portal/material-requisitions', label: 'Requisitions', icon: ClipboardList, roles: ['supplier', 'vendor'] },
  { to: '/portal/earnings', label: 'Earnings', icon: TrendingUp, roles: ['supplier', 'vendor'] },
  // Employees get only three tabs: Dashboard, Tasks (live badge) and More (every other feature as icons).
  { to: '/portal/employee/tasks', label: 'Tasks', icon: ListChecks, roles: ['employee'], badge: 'tasks' },
  { to: '/portal/employee/more', label: 'More', icon: LayoutGrid, roles: ['employee'], also: EMPLOYEE_MORE_ROUTES },
  { to: '/portal/requests', label: 'Requests', icon: MessageSquare, roles: ['customer'] },
  { to: '/portal/site-manager/receive', label: 'Receive', icon: PackageCheck, roles: ['site_manager'] },
  { to: '/portal/site-manager/history', label: 'History', icon: History, roles: ['site_manager'] },
];

// Company logo. Falls back to the "T" tile if the image ever fails to load.
function BrandLogo() {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center text-white font-bold text-sm shrink-0">
        T
      </div>
    );
  }

  return (
    <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden p-1 shrink-0">
      <img
        src={trikonLogo}
        alt="Trikon"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
        draggable={false}
      />
    </div>
  );
}

function PortalLayoutInner({ children }) {
  const user = getPortalUser();
  const navigate = useNavigate();
  const location = useLocation();
  const { unreadCount, notifications, refreshList, markAllRead } = usePortalNotifications();
  const isEmployee = user?.role === 'employee';
  // Re-count when a new notification arrives (e.g. "New task assigned").
  const taskCounts = useTaskCounts(isEmployee, notifications.length);
  const isActive = (item) =>
    location.pathname === item.to ||
    (item.badge === 'tasks' && location.pathname.startsWith(`${item.to}/`)) ||
    (item.also || []).includes(location.pathname);
  const [showNotifications, setShowNotifications] = useState(false);
  const panelRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (panelRef.current && !panelRef.current.contains(e.target)) setShowNotifications(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  async function toggleNotifications() {
    const next = !showNotifications;
    setShowNotifications(next);
    if (next) {
      await refreshList();
      if (unreadCount > 0) await markAllRead();
    }
  }

  // Employees: the avatar opens their Profile (logout lives there, with a confirmation).
  // Other roles keep the original direct logout.
  function handleAvatarClick() {
    if (user?.role === 'employee') {
      navigate('/portal/employee/profile');
      return;
    }
    portalLogout();
    navigate('/portal/login');
  }

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(user?.role));
  const initials = (user?.name || '?')
    .trim()
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="w-full max-w-xl md:max-w-5xl mx-auto min-h-screen md:min-h-0 flex flex-col">
        {/* Top header */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur md:static md:border-none md:bg-transparent md:px-0 md:py-6 md:backdrop-blur-none">
          <div className="flex items-center justify-between md:bg-white md:border md:border-slate-200 md:rounded-2xl md:px-5 md:py-3 md:shadow-xs">
            <div className="flex items-center gap-3 md:gap-8 min-w-0">
              <Link to="/portal/dashboard" className="flex items-center gap-3 min-w-0">
                <BrandLogo />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-900 text-sm truncate">TRIKON</span>
                    {user?.role && (
                      <span className="text-[9px] font-semibold uppercase tracking-wide bg-slate-100 text-slate-500 rounded px-1.5 py-0.5 shrink-0">
                        {user.role === 'site_manager' ? 'Site Manager' : user.role}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 truncate hidden md:block">Business Portal</p>
                </div>
              </Link>

              {/* Desktop inline nav — replaces the bottom tab bar above md */}
              <nav className="hidden md:flex items-center gap-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        active ? 'bg-petrol-50 text-petrol-700 ring-1 ring-petrol-100' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                      }`}
                    >
                      <span className="relative">
                        <Icon size={15} strokeWidth={active ? 2.4 : 2} />
                        {item.badge === 'tasks' && <TaskBadge working={taskCounts.working} fresh={taskCounts.fresh} />}
                      </span>
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 transition-colors">
                <Search size={16} />
              </button>
              <div className="relative" ref={panelRef}>
                <button
                  onClick={toggleNotifications}
                  className="relative w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 transition-colors"
                >
                  <Bell size={16} />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </button>
                {showNotifications && (
                  <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-80 overflow-y-auto">
                    <div className="px-4 py-2.5 border-b border-slate-100 text-xs font-semibold text-slate-500">
                      Notifications
                    </div>
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-xs text-slate-400 text-center">No notifications</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="px-4 py-2.5 border-b border-slate-50 last:border-0">
                          <p className="text-xs text-slate-700">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(n.createdAt).toLocaleString()}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
              <button
                onClick={handleAvatarClick}
                aria-label={user?.role === 'employee' ? 'Open profile' : 'Log out'}
                className="relative"
              >
                <div className="w-9 h-9 rounded-full bg-petrol-600 text-white flex items-center justify-center text-xs font-semibold">
                  {initials}
                </div>
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
              </button>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 px-4 sm:px-5 md:px-0 py-5 pb-28 md:pb-10">{children}</main>

        {/* Bottom tab bar — mobile only; desktop uses the header nav instead */}
        <nav className="md:hidden fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-xl items-center justify-around border-t border-slate-200 bg-white/95 px-2 pt-1.5 pb-[calc(0.4rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgb(15_23_42/0.06)] backdrop-blur">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl transition-colors ${
                  active ? 'text-petrol-700' : 'text-slate-500 hover:text-slate-700'
                } ${isEmployee ? 'min-w-[72px]' : ''}`}
              >
                <span className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-colors ${active ? 'bg-petrol-50' : ''}`}>
                  <Icon size={20} strokeWidth={active ? 2.4 : 2} />
                  {item.badge === 'tasks' && <TaskBadge working={taskCounts.working} fresh={taskCounts.fresh} />}
                </span>
                <span className={`text-[11px] ${active ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default function PortalLayout({ children }) {
  return (
    <PortalNotificationsProvider>
      <PortalLayoutInner>{children}</PortalLayoutInner>
    </PortalNotificationsProvider>
  );
}