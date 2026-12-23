// client/src/pages/InvestorDashboardPage.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Banknote,
  Search,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import {
  getDashboardSummary,
  getInvestors,
  getInvestments,
  createInvestor,
} from '../api/investor';
import { getProjects } from '../api/project';
import InvestmentFormDrawer from '../components/InvestmentFormDrawer';

/* ------------------------------------------------------------------ */
/* Design tokens                                                       */
/*   river   #0b3b43  deep green-black (hero, primary buttons)         */
/*   mist    #eef0f3  page background                                  */
/*   mint    #72bcc6  paid out                                         */
/*   jute    #f29a0f  still owed / accents on dark                     */
/*   leaf    #0f6e7c  profit / realized / focus                        */
/* ------------------------------------------------------------------ */

const DESIGN_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700&family=Instrument+Sans:wght@400;500;600&display=swap');
.ip-root { font-family: 'Instrument Sans', ui-sans-serif, system-ui, sans-serif; }
.ip-display { font-family: 'Bricolage Grotesque', 'Instrument Sans', ui-sans-serif, system-ui, sans-serif; letter-spacing: -0.03em; }
.ip-hero {
  background:
    radial-gradient(900px 340px at 92% -8%, rgba(242,154,15,0.22), transparent 58%),
    radial-gradient(720px 320px at -8% 110%, rgba(114,188,198,0.28), transparent 52%),
    linear-gradient(145deg, #051c20 0%, #0b3b43 46%, #0d5965 100%);
}
.ip-glass {
  background: linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0.06));
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.18), 0 10px 30px rgba(0,0,0,0.12);
  backdrop-filter: blur(16px);
}
.ip-kpi { transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
.ip-kpi:hover { transform: translateY(-2px); box-shadow: 0 10px 24px -12px rgba(11,59,67,0.28); }
.ip-bar { transition: width .7s cubic-bezier(.22,1,.36,1); }
@keyframes ip-drawer-in { from { transform: translateX(28px); opacity: 0; } to { transform: none; opacity: 1; } }
.ip-drawer { animation: ip-drawer-in .22s ease-out; }
@media (prefers-reduced-motion: reduce) {
  .ip-drawer, .ip-bar, .ip-kpi { animation: none; transition: none; }
  .ip-kpi:hover { transform: none; }
}
`;

const PROJECT_COLORS = ['#0f6e7c', '#f29a0f', '#2F6F9F', '#B5533C', '#6B5B95', '#7A8B8A'];
const AVATAR_TONES = [
  { bg: '#E7F3F5', fg: '#0b3b43' },
  { bg: '#FFF4E0', fg: '#8f4a10' },
  { bg: '#E8F6EF', fg: '#0b6a4c' },
  { bg: '#EEF1F6', fg: '#343c49' },
  { bg: '#F8EEEA', fg: '#9B3A2F' },
];

const STATUS_TABS = [
  ['', 'All'],
  ['active', 'Active'],
  ['matured', 'Matured'],
  ['partially_returned', 'Partially returned'],
  ['fully_returned', 'Fully returned'],
];

const STATUS_STYLES = {
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  matured: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  partially_returned: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  fully_returned: 'bg-slate-100 text-slate-700 ring-slate-500/20',
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const formatBDT = (amount) => `৳ ${Number(amount || 0).toLocaleString('en-IN')}`;
const today = () => new Date().toISOString().slice(0, 10);

const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const statusLabel = (status) => String(status || 'active').replace(/_/g, ' ');

const projectLabel = (name) => {
  const value = String(name || '').trim();
  if (!value || /^general\s+(business|operations)$/i.test(value)) return 'General business';
  return value;
};

const initials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return `${parts[0][0] || ''}${parts[1]?.[0] || ''}`.toUpperCase();
};

const avatarTone = (key) => AVATAR_TONES[Math.abs(Number(key) || 0) % AVATAR_TONES.length];

const repaidPercent = (paid, owed) => {
  const pool = Number(paid || 0) + Number(owed || 0);
  return pool > 0 ? Math.round((Number(paid || 0) / pool) * 100) : 0;
};

const emptyInvestorForm = () => ({
  name: '',
  phone: '',
  email: '',
  address: '',
  nidPassport: '',
  startDate: today(),
  investmentType: 'project_based',
  profitSharePercent: '',
  fixedReturnPercent: '',
  notes: '',
});

const toList = (res) => {
  const list = res?.data ?? res ?? [];
  return Array.isArray(list) ? list : [];
};

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-[#0f6e7c] focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/20';

const PlusIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
    <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
    <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
  </svg>
);

const ChevronIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
    <path
      fillRule="evenodd"
      d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
      clipRule="evenodd"
    />
  </svg>
);

function Skeleton({ className = '', dark = false }) {
  return (
    <span
      className={`inline-block animate-pulse rounded-md ${dark ? 'bg-white/10' : 'bg-slate-200/80'} ${className}`}
    />
  );
}

function Field({ label, required, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function FormSection({ title, children }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 w-full border-b border-slate-100 pb-2 text-sm font-semibold text-[#0b3b43]">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function CompactSelect({ label, value, onChange, children }) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={onChange}
        className={`h-9 cursor-pointer appearance-none rounded-full border bg-white py-1.5 pl-3.5 pr-8 text-sm font-medium transition focus:border-[#0f6e7c] focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/20 ${
          value ? 'border-[#0f6e7c] text-[#0b3b43]' : 'border-slate-200 text-slate-600'
        } hover:border-slate-300`}
      >
        {children}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-slate-400">
        <ChevronIcon />
      </span>
    </div>
  );
}

function Ring({ percent }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, percent));
  return (
    <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" aria-hidden="true">
      <circle cx="64" cy="64" r={r} fill="none" stroke="#E8EEF0" strokeWidth="10" />
      <circle
        cx="64"
        cy="64"
        r={r}
        fill="none"
        stroke="#0f6e7c"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${(p / 100) * c} ${c}`}
        className="transition-all duration-700"
      />
    </svg>
  );
}

function Avatar({ name, id, size = 'md' }) {
  const tone = avatarTone(id);
  const dim = size === 'sm' ? 'h-8 w-8 text-[11px]' : 'h-10 w-10 text-xs';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${dim}`}
      style={{ backgroundColor: tone.bg, color: tone.fg }}
    >
      {initials(name)}
    </span>
  );
}

function Drawer({ title, description, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] flex justify-end bg-[#0A1716]/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="ip-drawer flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 bg-[#0b3b43] px-6 py-5 text-white">
          <div>
            <h2 className="ip-display text-xl font-semibold text-white">{title}</h2>
            {description && <p className="mt-1 text-sm text-white/70">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex h-8 w-8 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/40"
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </aside>
    </div>,
    document.body
  );
}

function DrawerFooter({ onCancel, submitting, submitLabel, submittingLabel }) {
  return (
    <div className="flex shrink-0 justify-end gap-3 border-t border-slate-200 bg-white px-6 py-4">
      <button
        type="button"
        onClick={onCancel}
        className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/30"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={submitting}
        className="rounded-xl bg-[#0b3b43] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0c4851] focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/50 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? submittingLabel : submitLabel}
      </button>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, hint, loading, onClick, accent = 'text-slate-900' }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{label}</div>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#edf7f8] text-[#0f6e7c]">
          <Icon className="h-4 w-4" strokeWidth={2} />
        </span>
      </div>
      <p className={`ip-display mt-3 text-[22px] font-semibold tabular-nums leading-none sm:text-2xl ${accent}`}>
        {loading ? <Skeleton className="h-7 w-28" /> : value}
      </p>
      {hint && <p className="mt-2 text-xs text-slate-500">{hint}</p>}
    </>
  );

  const cls =
    'ip-kpi rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-[0_1px_2px_rgba(12,16,22,0.04),0_8px_20px_-16px_rgba(11,59,67,0.35)] sm:p-5';

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${cls} w-full hover:border-[#0f6e7c]/30 focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/30`}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function InvestorDashboardPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [investors, setInvestors] = useState([]);
  const [investorsLoading, setInvestorsLoading] = useState(true);
  const [investments, setInvestments] = useState([]);
  const [investmentsLoading, setInvestmentsLoading] = useState(true);
  const [projects, setProjects] = useState([]);
  const [investorQuery, setInvestorQuery] = useState('');
  const [investorStatus, setInvestorStatus] = useState('');

  const [showAddInvestorModal, setShowAddInvestorModal] = useState(false);
  const [showAddInvestmentModal, setShowAddInvestmentModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [filters, setFilters] = useState({
    investorId: searchParams.get('investorId') || '',
    projectId: searchParams.get('projectId') || '',
    status: searchParams.get('status') || '',
  });

  const [investorForm, setInvestorForm] = useState(emptyInvestorForm());

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await getDashboardSummary();
      setData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadInvestors = async () => {
    setInvestorsLoading(true);
    try {
      const res = await getInvestors();
      setInvestors(toList(res));
    } catch (err) {
      console.error(err);
    } finally {
      setInvestorsLoading(false);
    }
  };

  const loadInvestments = async (nextFilters = filters) => {
    setInvestmentsLoading(true);
    try {
      const params = {};
      if (nextFilters.investorId) params.investorId = nextFilters.investorId;
      if (nextFilters.projectId) params.projectId = nextFilters.projectId;
      if (nextFilters.status) params.status = nextFilters.status;
      const res = await getInvestments(params);
      setInvestments(toList(res));
    } catch (err) {
      console.error(err);
    } finally {
      setInvestmentsLoading(false);
    }
  };

  const loadProjects = async () => {
    try {
      const res = await getProjects();
      setProjects(toList(res));
    } catch (err) {
      console.error(err);
    }
  };

  const refreshDashboard = async () => {
    await Promise.all([loadInvestors(), loadSummary(), loadInvestments(), loadProjects()]);
  };

  useEffect(() => {
    loadInvestors();
    loadProjects();
    loadSummary();
  }, []);

  useEffect(() => {
    loadInvestments(filters);
    const next = new URLSearchParams();
    if (filters.investorId) next.set('investorId', filters.investorId);
    if (filters.projectId) next.set('projectId', filters.projectId);
    if (filters.status) next.set('status', filters.status);
    setSearchParams(next, { replace: true });
  }, [filters]);

  const handleCreateInvestor = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await createInvestor(investorForm);
      setShowAddInvestorModal(false);
      setInvestorForm(emptyInvestorForm());
      await refreshDashboard();
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const setInv = (key) => (e) => setInvestorForm({ ...investorForm, [key]: e.target.value });

  const kpis = data?.kpis || {};
  const breakdown = Object.entries(
    Object.entries(data?.projectBreakdown || {}).reduce((acc, [name, amount]) => {
      const label = projectLabel(name);
      acc[label] = (acc[label] || 0) + Number(amount || 0);
      return acc;
    }, {})
  ).sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0));

  const go = (path) => {
    window.scrollTo(0, 0);
    navigate(path);
  };

  const recentInvestments = investments;
  const showDateColumn = recentInvestments.some((i) => i.investmentDate || i.date);
  const columnCount = showDateColumn ? 5 : 4;

  const activeInvestorsCount =
    data?.activeInvestorsCount ??
    investors.filter((i) => i.status === 'active' || !i.status).length;

  const visibleInvestors = useMemo(() => {
    const q = investorQuery.trim().toLowerCase();
    return investors.filter((inv) => {
      if (investorStatus && String(inv.status || 'active') !== investorStatus) return false;
      if (!q) return true;
      return (
        String(inv.name || '').toLowerCase().includes(q) ||
        String(inv.investorCode || '').toLowerCase().includes(q) ||
        String(inv.phone || '').includes(q) ||
        String(inv.email || '').toLowerCase().includes(q)
      );
    });
  }, [investors, investorQuery, investorStatus]);

  const scrollToInvestors = () => {
    document.getElementById('investor-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToInvestments = () => {
    document.getElementById('recent-investments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const filterByInvestor = (investorId) => {
    setFilters({ ...filters, investorId: String(investorId) });
    scrollToInvestments();
  };

  const paidOutAmount = Number(kpis.totalPaid || 0);
  const stillOwedAmount = Number(kpis.outstandingLiability || 0);
  const totalLiabilityPool = paidOutAmount + stillOwedAmount;
  const paidPercent = totalLiabilityPool > 0 ? (paidOutAmount / totalLiabilityPool) * 100 : 0;
  const owedPercent = totalLiabilityPool > 0 ? (stillOwedAmount / totalLiabilityPool) * 100 : 0;

  const targetProfit = Number(kpis.expectedProfit || 0);
  const realizedProfit = Number(kpis.profitGenerated || 0);
  const realizedPercentOfTarget =
    targetProfit > 0 ? Math.round((realizedProfit / targetProfit) * 100) : 0;
  const profitGap = targetProfit - realizedProfit;

  const totalInvestedNum = Number(kpis.totalInvested || 0);
  const activeFilterCount = Object.values(filters).filter(Boolean).length;
  const initialLoading = loading && !data;
  const refreshing = investmentsLoading && investments.length > 0;
  const investmentsInitialLoading = investmentsLoading && investments.length === 0;

  const showFixedReturn =
    investorForm.investmentType === 'fixed_return' || investorForm.investmentType === 'hybrid';

  return (
    <div className="ip-root min-h-screen bg-[#f4f6f8] pb-20 text-[#11201F] antialiased">
      <style>{DESIGN_CSS}</style>
      <Topbar />

      <section className="ip-hero relative overflow-hidden pb-32 pt-8 text-white">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/15" />
        <div className="relative mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/55">
                Investor management
              </p>
              <h1 className="ip-display mt-2 text-[28px] font-semibold text-white sm:text-[34px]">
                Investor portfolio
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-white/80 sm:text-[15px]">
                Capital, returns, and payouts across all investors
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowAddInvestorModal(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/40"
              >
                <PlusIcon />
                Add investor
              </button>
              <button
                type="button"
                onClick={() => setShowAddInvestmentModal(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#f29a0f] px-4 py-2.5 text-sm font-semibold text-[#0b3b43] shadow-[0_8px_20px_-10px_rgba(242,154,15,0.9)] transition hover:bg-[#f6b03a] focus:outline-none focus:ring-2 focus:ring-[#f29a0f]/60 focus:ring-offset-2 focus:ring-offset-[#0b3b43]"
              >
                <PlusIcon />
                New investment
              </button>
            </div>
          </div>

          <div className="mt-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm text-white/65">Net liability: principal and profit still owed</p>
              <p className="ip-display mt-2 text-[42px] font-semibold tabular-nums leading-none text-white sm:text-6xl">
                {initialLoading ? (
                  <Skeleton dark className="h-12 w-72 sm:h-16" />
                ) : (
                  formatBDT(kpis.outstandingLiability)
                )}
              </p>
            </div>
            <div className="ip-glass shrink-0 rounded-2xl border border-white/15 px-5 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">Total ROI</p>
              <p className="ip-display mt-1 text-3xl font-semibold tabular-nums text-[#f6c56a]">
                {initialLoading ? <Skeleton dark className="h-8 w-16" /> : `${kpis.roiPercent || 0}%`}
              </p>
            </div>
          </div>

          <div className="mt-8">
            <div
              className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10"
              role="img"
              aria-label={`Paid out ${Math.round(paidPercent)} percent, still owed ${Math.round(owedPercent)} percent`}
            >
              {totalLiabilityPool === 0 ? (
                <div className="h-full w-full bg-white/10" />
              ) : (
                <>
                  {paidPercent > 0 && (
                    <div className="ip-bar h-full bg-[#72bcc6]" style={{ width: `${paidPercent}%` }} />
                  )}
                  {owedPercent > 0 && (
                    <div className="ip-bar h-full bg-[#f29a0f]" style={{ width: `${owedPercent}%` }} />
                  )}
                </>
              )}
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#72bcc6]" />
                <span className="text-white/65">Paid out</span>
                <span className="ml-auto font-semibold tabular-nums text-white sm:ml-2">
                  {formatBDT(paidOutAmount)}
                </span>
                <span className="tabular-nums text-white/45">{Math.round(paidPercent)}%</span>
              </div>
              <div className="flex items-center gap-2.5 sm:justify-end">
                <span className="h-2.5 w-2.5 rounded-full bg-[#f29a0f]" />
                <span className="text-white/65">Still owed</span>
                <span className="ml-auto font-semibold tabular-nums text-white sm:ml-2">
                  {formatBDT(stillOwedAmount)}
                </span>
                <span className="tabular-nums text-white/45">{Math.round(owedPercent)}%</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-10 mx-auto -mt-16 max-w-[1240px] space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <KpiCard
            icon={Wallet}
            label={
              <>
                <span className="lg:hidden">Invested</span>
                <span className="hidden lg:inline">Total invested</span>
              </>
            }
            value={formatBDT(kpis.totalInvested)}
            hint="Principal received"
            loading={initialLoading}
            onClick={scrollToInvestments}
          />
          <KpiCard
            icon={TrendingUp}
            label={
              <>
                <span className="lg:hidden">Profit</span>
                <span className="hidden lg:inline">Profit generated</span>
              </>
            }
            value={formatBDT(kpis.profitGenerated)}
            hint={`${kpis.roiPercent || 0}% portfolio ROI`}
            loading={initialLoading}
            accent="text-[#0f6e7c]"
            onClick={() => document.getElementById('profit-target')?.scrollIntoView({ behavior: 'smooth' })}
          />
          <KpiCard
            icon={Banknote}
            label="Paid out"
            value={formatBDT(kpis.totalPaid)}
            hint="Returned to investors"
            loading={initialLoading}
            onClick={scrollToInvestments}
          />
          <KpiCard
            icon={Users}
            label="Investors"
            value={
              <>
                {activeInvestorsCount}
                <span className="ml-1.5 text-base font-medium text-slate-400">active</span>
              </>
            }
            hint="Open the investor list"
            loading={initialLoading}
            onClick={scrollToInvestors}
          />
        </div>

        <section
          id="investor-list"
          className="scroll-mt-28 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(12,16,22,0.04)]"
        >
          <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
            <div>
              <h2 className="ip-display text-lg font-semibold text-slate-900">Investors</h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Capital, profit, payouts, and remaining balance for every investor.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[220px] flex-1 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={investorQuery}
                  onChange={(e) => setInvestorQuery(e.target.value)}
                  placeholder="Search name, code, phone"
                  className="h-9 w-full rounded-full border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#0f6e7c] focus:bg-white focus:ring-2 focus:ring-[#0f6e7c]/15"
                />
              </label>
              <CompactSelect
                label="Filter investors by status"
                value={investorStatus}
                onChange={(e) => setInvestorStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </CompactSelect>
              <button
                type="button"
                onClick={() => go('/investors')}
                className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm font-medium text-[#0f6e7c] transition hover:bg-[#0f6e7c]/10"
              >
                Directory
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.08em] text-slate-400">
                  <th className="px-5 py-3 font-semibold sm:px-6">Investor</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 text-right font-semibold">Invested</th>
                  <th className="px-4 py-3 text-right font-semibold">Profit</th>
                  <th className="px-4 py-3 text-right font-semibold">Paid out</th>
                  <th className="px-4 py-3 text-right font-semibold">Balance owed</th>
                  <th className="px-4 py-3 font-semibold">Repaid</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold sm:px-6"> </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {investorsLoading ? (
                  [0, 1, 2, 3].map((n) => (
                    <tr key={n}>
                      <td colSpan={9} className="px-6 py-4">
                        <Skeleton className="h-8 w-full" />
                      </td>
                    </tr>
                  ))
                ) : visibleInvestors.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-14 text-center">
                      <p className="text-sm font-semibold text-slate-800">
                        {investors.length === 0 ? 'No investors yet' : 'No investors match this search'}
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        {investors.length === 0
                          ? 'Add the first investor and they will appear in this list.'
                          : 'Clear the search or status filter to see everyone.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  visibleInvestors.map((inv) => {
                    const selected = String(filters.investorId) === String(inv.id);
                    const repaid = repaidPercent(inv.totalPaid, inv.outstandingLiability);
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => go(`/investors/${inv.id}`)}
                        className={`cursor-pointer transition hover:bg-[#f6fafb] ${selected ? 'bg-[#edf7f8]' : ''}`}
                      >
                        <td className="px-5 py-3.5 sm:px-6">
                          <div className="flex items-center gap-3">
                            <Avatar name={inv.name} id={inv.id} />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">{inv.name}</p>
                              <span className="mt-0.5 inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">
                                {inv.investorCode || '—'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          <p>{inv.phone || '—'}</p>
                          <p className="text-xs text-slate-400">{inv.email || 'No email'}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                          {formatBDT(inv.totalInvestedAmount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-[#0f6e7c]">
                          {formatBDT(inv.profitGenerated)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-slate-700">
                          {formatBDT(inv.totalPaid)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                          {formatBDT(inv.outstandingLiability)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-[#72bcc6]" style={{ width: `${repaid}%` }} />
                            </div>
                            <span className="w-8 text-right text-xs tabular-nums text-slate-500">{repaid}%</span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {inv.activeInvestmentsCount || 0} active / {inv.investmentsCount || 0}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${
                              inv.status === 'inactive'
                                ? 'bg-slate-100 text-slate-700 ring-slate-500/20'
                                : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
                            }`}
                          >
                            {inv.status || 'active'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right sm:px-6" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => filterByInvestor(inv.id)}
                              className="rounded-full px-2.5 py-1 text-xs font-semibold text-[#0f6e7c] transition hover:bg-[#0f6e7c]/10"
                            >
                              Investments
                            </button>
                            <button
                              type="button"
                              onClick={() => go(`/investors/${inv.id}`)}
                              className="rounded-full px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
                            >
                              View
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 md:hidden">
            {investorsLoading ? (
              [0, 1, 2].map((n) => (
                <div key={n} className="px-5 py-4">
                  <Skeleton className="h-16 w-full" />
                </div>
              ))
            ) : visibleInvestors.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-slate-500">No investors to show.</div>
            ) : (
              visibleInvestors.map((inv) => {
                const repaid = repaidPercent(inv.totalPaid, inv.outstandingLiability);
                return (
                  <div key={inv.id} className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => go(`/investors/${inv.id}`)}
                      className="flex w-full flex-col gap-3 text-left"
                    >
                      <div className="flex items-center gap-3">
                        <Avatar name={inv.name} id={inv.id} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-slate-900">{inv.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">{inv.investorCode}</p>
                        </div>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium capitalize text-emerald-800">
                          {inv.status || 'active'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <p className="text-slate-500">Invested <span className="float-right font-semibold tabular-nums text-slate-900">{formatBDT(inv.totalInvestedAmount)}</span></p>
                        <p className="text-slate-500">Profit <span className="float-right font-semibold tabular-nums text-[#0f6e7c]">{formatBDT(inv.profitGenerated)}</span></p>
                        <p className="text-slate-500">Paid out <span className="float-right tabular-nums text-slate-800">{formatBDT(inv.totalPaid)}</span></p>
                        <p className="text-slate-500">Owed <span className="float-right font-semibold tabular-nums text-slate-900">{formatBDT(inv.outstandingLiability)}</span></p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-[#72bcc6]" style={{ width: `${repaid}%` }} />
                        </div>
                        <span className="text-[11px] tabular-nums text-slate-500">{repaid}% repaid</span>
                      </div>
                    </button>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => filterByInvestor(inv.id)}
                        className="rounded-full bg-[#edf7f8] px-3 py-1.5 text-xs font-semibold text-[#0f6e7c]"
                      >
                        Investments
                      </button>
                      <button
                        type="button"
                        onClick={() => go(`/investors/${inv.id}`)}
                        className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        View
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <div
          aria-busy={investmentsLoading}
          className={`grid grid-cols-1 items-start gap-6 transition-opacity duration-200 lg:grid-cols-12 ${
            refreshing ? 'opacity-60' : 'opacity-100'
          }`}
        >
          <section
            id="recent-investments"
            className="scroll-mt-28 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(12,16,22,0.04)] lg:col-span-8"
          >
            <div className="flex items-center justify-between px-5 pt-5 sm:px-6">
              <div>
                <h2 className="ip-display text-lg font-semibold text-slate-900">Investments</h2>
                <p className="mt-0.5 text-sm text-slate-500">All records are shown until you apply a filter.</p>
              </div>
              <button
                type="button"
                onClick={() => go('/investments')}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-[#0f6e7c] transition hover:bg-[#0f6e7c]/10"
              >
                View all
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-1 px-5 sm:px-6" role="group" aria-label="Filter by status">
              {STATUS_TABS.map(([value, label]) => {
                const selected = filters.status === value;
                return (
                  <button
                    key={value || 'all'}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFilters({ ...filters, status: value })}
                    className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/30 ${
                      selected
                        ? 'bg-[#0b3b43] text-white shadow-sm'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 px-5 py-4 sm:px-6">
              <CompactSelect
                label="Filter by investor"
                value={filters.investorId}
                onChange={(e) => setFilters({ ...filters, investorId: e.target.value })}
              >
                <option value="">All investors</option>
                {investors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </CompactSelect>

              <CompactSelect
                label="Filter by project"
                value={filters.projectId}
                onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}
              >
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </CompactSelect>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters({ investorId: '', projectId: '', status: '' })}
                  className="h-9 rounded-full px-3 text-sm font-medium text-[#0f6e7c] transition hover:bg-[#0f6e7c]/10 focus:outline-none focus:ring-2 focus:ring-[#0f6e7c]/30"
                >
                  Clear filters ({activeFilterCount})
                </button>
              )}

              {refreshing && (
                <span className="inline-flex items-center gap-2 pl-1 text-xs text-slate-500" role="status">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-[#0f6e7c]" />
                  Updating
                </span>
              )}
            </div>

            <div className="hidden overflow-x-auto border-t border-slate-100 md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-[0.08em] text-slate-400">
                    <th className="px-5 py-3 font-semibold sm:px-6">Investor</th>
                    <th className="px-4 py-3 font-semibold">Project</th>
                    {showDateColumn && <th className="px-4 py-3 font-semibold">Date</th>}
                    <th className="px-4 py-3 text-right font-semibold">Principal</th>
                    <th className="px-5 py-3 font-semibold sm:px-6">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {investmentsInitialLoading ? (
                    [0, 1, 2, 3].map((n) => (
                      <tr key={n}>
                        <td colSpan={columnCount} className="px-6 py-4">
                          <Skeleton className="h-8 w-full" />
                        </td>
                      </tr>
                    ))
                  ) : recentInvestments.length === 0 ? (
                    <tr>
                      <td colSpan={columnCount} className="px-6 py-14 text-center">
                        <p className="text-sm font-semibold text-slate-800">No investments to show</p>
                        <p className="mt-1 text-sm text-slate-500">
                          {activeFilterCount > 0
                            ? 'Nothing matches these filters. Clear a filter to see more.'
                            : 'Record the first investment and it will appear here.'}
                        </p>
                        {activeFilterCount === 0 && (
                          <button
                            type="button"
                            onClick={() => setShowAddInvestmentModal(true)}
                            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#0b3b43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0c4851]"
                          >
                            <PlusIcon />
                            New investment
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    recentInvestments.map((inv) => {
                      const investorName = inv.investor?.name || inv.investorName || '';
                      const status = inv.status || 'active';
                      return (
                        <tr
                          key={inv.id || inv.code}
                          onClick={() => inv.id && go(`/investments/${inv.id}`)}
                          className="cursor-pointer transition hover:bg-[#f6fafb]"
                        >
                          <td className="px-5 py-3.5 sm:px-6">
                            <div className="flex items-center gap-3">
                              <Avatar name={investorName} id={inv.investorId || inv.id} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">{investorName}</p>
                                <p className="font-mono text-[11px] text-slate-500">
                                  {inv.investmentCode || inv.code}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {projectLabel(inv.project?.name || inv.projectName)}
                          </td>
                          {showDateColumn && (
                            <td className="whitespace-nowrap px-4 py-3.5 text-slate-500">
                              {formatDate(inv.investmentDate || inv.date)}
                            </td>
                          )}
                          <td className="ip-display whitespace-nowrap px-4 py-3.5 text-right text-base font-semibold tabular-nums">
                            {formatBDT(inv.metrics?.principal || inv.principalAmount || inv.principal)}
                          </td>
                          <td className="px-5 py-3.5 sm:px-6">
                            <span
                              className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${
                                STATUS_STYLES[status] || STATUS_STYLES.active
                              }`}
                            >
                              {statusLabel(status)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 border-t border-slate-100 md:hidden">
              {investmentsInitialLoading ? (
                [0, 1, 2].map((n) => (
                  <div key={n} className="px-5 py-4">
                    <Skeleton className="h-14 w-full" />
                  </div>
                ))
              ) : recentInvestments.length === 0 ? (
                <div className="px-5 py-12 text-center text-sm text-slate-500">
                  {activeFilterCount > 0 ? 'Nothing matches these filters.' : 'No investments recorded yet.'}
                </div>
              ) : (
                recentInvestments.map((inv) => {
                  const investorName = inv.investor?.name || inv.investorName || '';
                  const status = inv.status || 'active';
                  return (
                    <button
                      key={inv.id || inv.code}
                      type="button"
                      onClick={() => inv.id && go(`/investments/${inv.id}`)}
                      className="flex w-full items-start gap-3 px-5 py-4 text-left"
                    >
                      <Avatar name={investorName} id={inv.investorId || inv.id} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{investorName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{inv.investmentCode || inv.code}</p>
                          </div>
                          <p className="ip-display shrink-0 text-sm font-semibold tabular-nums">
                            {formatBDT(inv.metrics?.principal || inv.principalAmount || inv.principal)}
                          </p>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{projectLabel(inv.project?.name || inv.projectName)}</span>
                          <span>·</span>
                          <span>{formatDate(inv.investmentDate || inv.date)}</span>
                          <span
                            className={`ml-auto inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${
                              STATUS_STYLES[status] || STATUS_STYLES.active
                            }`}
                          >
                            {statusLabel(status)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <div className="space-y-6 lg:col-span-4">
            <section
              id="profit-target"
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(12,16,22,0.04)] sm:p-6"
            >
              <h2 className="ip-display text-lg font-semibold text-slate-900">Profit: target vs realized</h2>
              <p className="mt-0.5 text-sm text-slate-500">How close realized profit is to the plan.</p>

              <div className="mt-6 flex items-center gap-5">
                <div className="relative h-32 w-32 shrink-0">
                  <Ring percent={realizedPercentOfTarget} />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="ip-display text-2xl font-semibold tabular-nums text-slate-900">
                      {targetProfit > 0 ? `${realizedPercentOfTarget}%` : '—'}
                    </span>
                    <span className="text-[11px] uppercase tracking-[0.12em] text-slate-400">of target</span>
                  </div>
                </div>

                <dl className="min-w-0 space-y-4 text-sm">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Realized</dt>
                    <dd className="ip-display mt-1 text-lg font-semibold tabular-nums text-[#0f6e7c]">
                      {formatBDT(realizedProfit)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Target</dt>
                    <dd className="ip-display mt-1 text-lg font-semibold tabular-nums text-slate-900">
                      {formatBDT(targetProfit)}
                    </dd>
                  </div>
                </dl>
              </div>

              {targetProfit > 0 && !initialLoading && (
                <p className="mt-5 rounded-xl bg-[#f4f7f8] px-3.5 py-3 text-sm text-slate-700">
                  {profitGap > 0 ? (
                    <>
                      <span className="font-semibold tabular-nums text-[#0b3b43]">{formatBDT(profitGap)}</span>{' '}
                      left to reach the target.
                    </>
                  ) : profitGap < 0 ? (
                    <>
                      Target exceeded by{' '}
                      <span className="font-semibold tabular-nums text-[#0f6e7c]">
                        {formatBDT(Math.abs(profitGap))}
                      </span>
                      .
                    </>
                  ) : (
                    <span className="font-semibold text-[#0f6e7c]">On target</span>
                  )}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(12,16,22,0.04)] sm:p-6">
              <h2 className="ip-display text-lg font-semibold text-slate-900">Capital by project</h2>

              {initialLoading ? (
                <div className="mt-5 space-y-4">
                  <Skeleton className="h-3 w-full" />
                  {[0, 1, 2].map((n) => (
                    <Skeleton key={n} className="h-5 w-full" />
                  ))}
                </div>
              ) : breakdown.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-slate-800">No investments recorded yet</p>
                  <p className="mt-1 text-sm text-slate-500">Capital will be split by project here.</p>
                </div>
              ) : (
                <>
                  <div
                    className="mt-5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100"
                    role="img"
                    aria-label="Share of capital by project"
                  >
                    {breakdown.map(([project, amount], idx) => {
                      const share = totalInvestedNum > 0 ? (Number(amount) / totalInvestedNum) * 100 : 0;
                      if (share <= 0) return null;
                      return (
                        <div
                          key={project}
                          className="h-full transition-all duration-500"
                          style={{
                            width: `${share}%`,
                            backgroundColor: PROJECT_COLORS[idx % PROJECT_COLORS.length],
                          }}
                        />
                      );
                    })}
                  </div>

                  <ul className="mt-5 space-y-3.5">
                    {breakdown.map(([project, amount], idx) => {
                      const pct =
                        kpis.totalInvested > 0 ? Math.round((amount / kpis.totalInvested) * 100) : 0;
                      return (
                        <li key={project} className="flex items-center gap-3 text-sm">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: PROJECT_COLORS[idx % PROJECT_COLORS.length] }}
                          />
                          <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                            {projectLabel(project)}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-slate-800">
                            {formatBDT(amount)}
                          </span>
                          <span className="w-10 shrink-0 text-right tabular-nums text-slate-400">{pct}%</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>
          </div>
        </div>
      </main>

      {showAddInvestorModal && (
        <Drawer
          title="Add investor"
          description="Register someone who puts capital into the business."
          onClose={() => setShowAddInvestorModal(false)}
        >
          <form onSubmit={handleCreateInvestor} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
              <FormSection title="Contact details">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Full name" required>
                    <input
                      type="text"
                      required
                      value={investorForm.name}
                      onChange={setInv('name')}
                      className={inputCls}
                      placeholder="e.g. Rahim"
                    />
                  </Field>
                  <Field label="Phone" required>
                    <input
                      type="text"
                      required
                      value={investorForm.phone}
                      onChange={setInv('phone')}
                      className={inputCls}
                      placeholder="+880 1..."
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Email">
                    <input
                      type="email"
                      value={investorForm.email}
                      onChange={setInv('email')}
                      className={inputCls}
                      placeholder="investor@example.com"
                    />
                  </Field>
                  <Field label="NID / Passport">
                    <input
                      type="text"
                      value={investorForm.nidPassport}
                      onChange={setInv('nidPassport')}
                      className={inputCls}
                    />
                  </Field>
                </div>

                <Field label="Address">
                  <textarea
                    rows="2"
                    value={investorForm.address}
                    onChange={setInv('address')}
                    className={inputCls}
                  />
                </Field>
              </FormSection>

              <FormSection title="Investment terms">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Start date">
                    <input
                      type="date"
                      required
                      value={investorForm.startDate}
                      onChange={setInv('startDate')}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Investment type">
                    <select
                      value={investorForm.investmentType}
                      onChange={setInv('investmentType')}
                      className={inputCls}
                    >
                      <option value="project_based">Project based</option>
                      <option value="fixed_return">Fixed return</option>
                      <option value="hybrid">Hybrid</option>
                    </select>
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Profit share %">
                    <input
                      type="number"
                      step="0.01"
                      value={investorForm.profitSharePercent}
                      onChange={setInv('profitSharePercent')}
                      className={inputCls}
                      placeholder="20"
                    />
                  </Field>
                  {showFixedReturn && (
                    <Field label="Fixed return %">
                      <input
                        type="number"
                        step="0.01"
                        value={investorForm.fixedReturnPercent}
                        onChange={setInv('fixedReturnPercent')}
                        className={inputCls}
                      />
                    </Field>
                  )}
                </div>

                <Field label="Notes">
                  <textarea
                    rows="2"
                    value={investorForm.notes}
                    onChange={setInv('notes')}
                    className={inputCls}
                  />
                </Field>
              </FormSection>
            </div>

            <DrawerFooter
              onCancel={() => setShowAddInvestorModal(false)}
              submitting={submitting}
              submitLabel="Register investor"
              submittingLabel="Saving..."
            />
          </form>
        </Drawer>
      )}

      {showAddInvestmentModal && (
        <InvestmentFormDrawer
          variant="dashboard"
          onClose={() => setShowAddInvestmentModal(false)}
          onSaved={() => {
            setShowAddInvestmentModal(false);
            refreshDashboard();
          }}
        />
      )}
    </div>
  );
}
