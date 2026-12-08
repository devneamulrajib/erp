// client/src/pages/AdminLiveCenter.jsx
//
// Admin Live Control Center: one fast page for the admin.
//   - every pending approval (Approval Center types + fund requisitions, leave,
//     advances, attendance corrections) with quick approve / reject
//   - today's attendance: check-in, check-out, worked hours, late / absent / still working
//   - today's expenses, money in vs out (day + month), daily report, DB backups
// Refreshes itself every 30 seconds while it shows today.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowDownLeft, ArrowUpRight, ExternalLink as OpenIcon, BellRing, Check, CheckCircle2,
  Clock3, Database, Download, FileText, HardDriveDownload, Loader2, Mail, MessageCircle, RefreshCw, Search,
  Send, ShieldCheck, Smartphone, Timer, UserCheck, Users, Wallet, X, XCircle,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import {
  getLiveSnapshot, getReportStatus, getReportPreview, sendDailyReport, downloadReportPdf,
  getBackups, startBackup, downloadBackup, sendTestPush, quickActions, approveItem, rejectItem,
} from '../api/adminLive';

const REFRESH_MS = 30000;
const TZ = 'Asia/Dhaka';
const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const tk = (v) => `৳${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const time = (d) => (d ? new Date(d).toLocaleTimeString('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—');
const dateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const hrs = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '—');
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const errText = (e, f = 'Something went wrong') => e?.response?.data?.message || e?.message || f;

const card = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const btnPrimary = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-forest px-3.5 text-sm font-medium text-white transition-colors hover:bg-forest-600 disabled:opacity-60';

const STATUS_STYLE = {
  Working: 'bg-lime-100 text-forest border-lime-300',
  Present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Absent: 'bg-rose-50 text-rose-700 border-rose-200',
  Leave: 'bg-amber-50 text-amber-700 border-amber-200',
  Holiday: 'bg-stone-100 text-stone-600 border-stone-200',
  Off: 'bg-stone-100 text-stone-600 border-stone-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};
const Badge = ({ children, tone }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${STATUS_STYLE[tone] || 'bg-stone-100 text-stone-600 border-stone-200'}`}>{children}</span>
);

function Kpi({ icon: Icon, label, value, sub, tone = 'forest', onClick }) {
  const toneCls = { forest: 'bg-forest-50 text-forest', lime: 'bg-lime-200 text-forest', rose: 'bg-rose-50 text-rose-600', amber: 'bg-amber-50 text-amber-700' }[tone];
  return (
    <button type="button" onClick={onClick} className={`${card} flex items-start gap-3 p-4 text-left transition hover:border-forest-200`}>
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${toneCls}`}><Icon className="size-5" /></span>
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
        <span className="mt-0.5 block truncate text-xl font-bold text-slate-900">{value}</span>
        {sub && <span className="block truncate text-xs text-slate-500">{sub}</span>}
      </span>
    </button>
  );
}

function Empty({ icon: Icon = CheckCircle2, title, text }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-forest-50 text-forest"><Icon className="size-6" /></span>
      <p className="mt-3 font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}

/* ----------------------------- approve / reject dialog ----------------------------- */
function DecisionDialog({ state, onClose, onDone }) {
  const { item, mode } = state;
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState(item.amount || 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const acts = quickActions(item);
  const submit = async () => {
    if (mode === 'reject' && !note.trim()) { setError('Please write a short reason so the requester knows why.'); return; }
    if (mode === 'approve' && acts.amount && !(Number(amount) > 0)) { setError('Approved amount must be more than 0.'); return; }
    setBusy(true);
    setError('');
    try {
      if (mode === 'approve') await approveItem(item, { note: note.trim(), amount });
      else await rejectItem(item, note.trim());
      onDone(`${item.typeLabel} ${mode === 'approve' ? 'approved' : 'rejected'}`);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{item.typeLabel} · {item.reference}</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{mode === 'approve' ? 'Approve this request?' : 'Reject this request?'}</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-stone-100"><X className="size-5" /></button>
        </div>
        <div className="mt-3 rounded-xl bg-cream p-3 text-sm">
          <p className="font-semibold text-slate-800">{item.title}</p>
          <p className="mt-0.5 text-slate-500">By {item.requestedBy}{item.amount ? ` · ${tk(item.amount)}` : ''}</p>
        </div>
        {mode === 'approve' && acts.amount && (
          <label className="mt-4 block text-sm">
            <span className="font-medium text-slate-700">Approved amount</span>
            <input type="number" min="0" max={item.amount} value={amount} onChange={(e) => setAmount(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-stone-200 px-3 focus:border-forest focus:outline-none" />
            <span className="mt-1 block text-xs text-slate-500">Requested {tk(item.amount)}. You can approve less.</span>
          </label>
        )}
        <label className="mt-4 block text-sm">
          <span className="font-medium text-slate-700">{mode === 'reject' ? 'Reason' : 'Note (optional)'}</span>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === 'reject' ? 'Why is it rejected?' : 'Anything the requester should know'}
            className="mt-1 w-full rounded-lg border border-stone-200 px-3 py-2 focus:border-forest focus:outline-none" />
        </label>
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className={btnOutline}>Cancel</button>
          <button onClick={submit} disabled={busy}
            className={mode === 'approve' ? btnPrimary : 'inline-flex h-9 items-center gap-2 rounded-lg bg-rose-600 px-3.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60'}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : mode === 'approve' ? <Check className="size-4" /> : <X className="size-4" />}
            {mode === 'approve' ? 'Approve' : 'Reject'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- tabs ----------------------------- */
function ApprovalsTab({ approvals, onDecide, navigate }) {
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [showPayroll, setShowPayroll] = useState(false);
  const items = (approvals?.items || []).filter((i) => (showPayroll || i.requestType !== 'PaySlip'))
    .filter((i) => !type || i.typeLabel === type)
    .filter((i) => !q || `${i.title} ${i.reference} ${i.requestedBy}`.toLowerCase().includes(q.toLowerCase()));
  const chips = (approvals?.byType || []).filter((t) => showPayroll || t.requestType !== 'PaySlip');
  return (
    <div className={card}>
      <div className="flex flex-col gap-3 border-b border-stone-100 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setType('')} className={`rounded-full border px-3 py-1 text-xs font-medium ${!type ? 'border-forest bg-forest text-white' : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50'}`}>All</button>
          {chips.map((c) => (
            <button key={c.label} onClick={() => setType(c.label)} className={`rounded-full border px-3 py-1 text-xs font-medium ${type === c.label ? 'border-forest bg-forest text-white' : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50'}`}>
              {c.label} <span className="opacity-70">{c.count}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-500">
            <input type="checkbox" checked={showPayroll} onChange={(e) => setShowPayroll(e.target.checked)} className="accent-forest" /> Show salary drafts
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search requests" className="h-9 w-56 rounded-lg border border-stone-200 pl-8 pr-3 text-sm focus:border-forest focus:outline-none" />
          </div>
        </div>
      </div>
      {items.length === 0 ? (
        <Empty title="Nothing waiting for you" text="New requests show up here within 30 seconds, and on your phone right away if the app is installed." />
      ) : (
        <ul className="divide-y divide-stone-100">
          {items.map((i) => {
            const acts = quickActions(i);
            return (
              <li key={`${i.requestType}-${i.id}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-forest-50 px-2 py-0.5 text-[11px] font-semibold text-forest">{i.typeLabel}</span>
                    {i.urgent && <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600"><AlertTriangle className="size-3" /> Urgent</span>}
                    <span className="font-mono text-[11px] text-slate-400">{i.reference}</span>
                  </div>
                  <p className="mt-1 truncate font-semibold text-slate-900">{i.title}</p>
                  <p className="text-xs text-slate-500">{i.requestedBy} · {i.category} · {dateTime(i.date)}</p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="font-mono text-base font-bold text-slate-900">{i.amount ? tk(i.amount) : ''}</span>
                  <div className="flex gap-1.5">
                    {acts.approve && (
                      <button onClick={() => onDecide({ item: i, mode: 'approve' })} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-forest px-3 text-sm font-medium text-white hover:bg-forest-600">
                        <Check className="size-4" /> Approve
                      </button>
                    )}
                    {acts.reject && (
                      <button onClick={() => onDecide({ item: i, mode: 'reject' })} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-sm font-medium text-rose-600 hover:bg-rose-50">
                        <X className="size-4" /> Reject
                      </button>
                    )}
                    <button onClick={() => navigate(i.openPath || '/accounts-module/approval-center')} title="Open in its module" className={`${btnOutline} w-9 px-0`}>
                      <OpenIcon className="size-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function AttendanceTab({ attendance, isToday }) {
  const [filter, setFilter] = useState('All');
  const s = attendance?.summary || {};
  const rows = attendance?.rows || [];
  const filters = [
    ['All', rows.length], ['Working', s.working], ['Present', s.present], ['Late', s.late],
    ['Absent', s.absent], ['Leave', s.leave], ['No check-out', s.missingCheckout],
  ].filter(([k, n]) => k === 'All' || n);
  const shown = rows.filter((r) => {
    if (filter === 'All') return true;
    if (filter === 'Late') return r.late;
    if (filter === 'No check-out') return r.missingCheckout;
    if (filter === 'Present') return r.status === 'Present' || r.status === 'Working';
    return r.status === filter;
  });
  const order = { Working: 0, Present: 1, Leave: 2, Absent: 3, Off: 4, Holiday: 5 };
  shown.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.name.localeCompare(b.name));
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
      <div className={card}>
        <div className="flex flex-wrap gap-1.5 border-b border-stone-100 p-4">
          {filters.map(([k, n]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-xs font-medium ${filter === k ? 'border-forest bg-forest text-white' : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50'}`}>
              {k} <span className="opacity-70">{n}</span>
            </button>
          ))}
          <span className="ml-auto self-center text-xs text-slate-500">Late after {s.officeStart} + {s.lateGraceMinutes} min{s.weeklyOff ? ' · Weekly off day' : ''}</span>
        </div>
        {shown.length === 0 ? <Empty icon={Users} title="No one in this list" /> : (
          <>
            <table className="hidden w-full text-left text-sm md:table">
              <thead><tr className="border-b border-stone-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Employee</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Check in (login)</th>
                <th className="px-4 py-3">Check out (logout)</th><th className="px-4 py-3">Worked</th><th className="px-4 py-3">App login</th>
              </tr></thead>
              <tbody className="divide-y divide-stone-100">
                {shown.map((r) => (
                  <tr key={r.employeeId} className="hover:bg-stone-50/60">
                    <td className="px-4 py-3"><p className="font-semibold text-slate-900">{r.name}</p><p className="text-xs text-slate-500">{r.designation || r.department || r.code}</p></td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1"><Badge tone={r.status}>{r.status === 'Working' ? 'Still working' : r.status}</Badge>{r.late && <Badge tone="pending">Late</Badge>}</div></td>
                    <td className="px-4 py-3 font-mono text-slate-700">{time(r.checkInAt)}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{r.checkOutAt ? time(r.checkOutAt) : r.missingCheckout ? <span className="text-rose-600">missing</span> : '—'}</td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-slate-800">{hrs(r.workedMinutes)}</p>
                      {r.workedMinutes > 0 && <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-forest" style={{ width: `${Math.min(100, (r.workedMinutes / 480) * 100)}%` }} /></div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{time(r.appLoginAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-stone-100 md:hidden">
              {shown.map((r) => (
                <li key={r.employeeId} className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900">{r.name}</p>
                    <div className="flex gap-1"><Badge tone={r.status}>{r.status === 'Working' ? 'Still working' : r.status}</Badge>{r.late && <Badge tone="pending">Late</Badge>}</div>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">In {time(r.checkInAt)} · Out {r.checkOutAt ? time(r.checkOutAt) : '—'} · {hrs(r.workedMinutes)}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="space-y-4">
        <div className={`${card} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Working hours</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{hrs(s.totalWorkedMinutes)}</p>
          <p className="text-xs text-slate-500">Average {hrs(s.avgWorkedMinutes)} per person{isToday ? ', counting until now for those still in' : ''}</p>
        </div>
        <div className={card}>
          <p className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-slate-800">Staff ERP logins</p>
          {(attendance?.staffLogins || []).length === 0 ? <p className="px-4 py-6 text-center text-sm text-slate-500">No staff logged in this day.</p> : (
            <ul className="divide-y divide-stone-100">
              {attendance.staffLogins.map((u) => (
                <li key={u.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium text-slate-800">{u.name}</span><span className="text-xs capitalize text-slate-500">{u.role}</span></span>
                  <span className="font-mono text-xs text-slate-600">{time(u.lastLogin)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function ExpensesTab({ expenses }) {
  const rows = expenses?.rows || [];
  const max = Math.max(1, ...(expenses?.byCategory || []).map((c) => c.amount));
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className={card}>
        {rows.length === 0 ? <Empty icon={Wallet} title="No expenses recorded this day" /> : (
          <ul className="divide-y divide-stone-100">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{r.title}</p>
                  <p className="text-xs text-slate-500">{r.reference} · {r.category}{r.paidTo ? ` · ${r.paidTo}` : ''} · {r.addedBy || '—'} · {time(r.date)}</p>
                </div>
                <Badge tone={r.status}>{r.status}</Badge>
                <span className="w-28 text-right font-mono font-bold text-slate-900">{tk(r.amount)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between bg-cream/60 p-4 text-sm font-semibold">
              <span>Total (not rejected)</span><span className="font-mono text-base">{tk(expenses.total)}</span>
            </li>
          </ul>
        )}
      </div>
      <div className={`${card} p-4`}>
        <p className="text-sm font-semibold text-slate-800">By category</p>
        <div className="mt-3 space-y-3">
          {(expenses?.byCategory || []).map((c) => (
            <div key={c.category}>
              <div className="flex justify-between text-xs"><span className="truncate text-slate-600">{c.category}</span><span className="font-mono text-slate-800">{tk(c.amount)}</span></div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-lime-300" style={{ width: `${(c.amount / max) * 100}%` }} /></div>
            </div>
          ))}
          {!(expenses?.byCategory || []).length && <p className="text-sm text-slate-500">Nothing yet.</p>}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-emerald-50 p-2"><p className="text-emerald-700">Approved</p><p className="font-mono font-semibold text-emerald-800">{tk(expenses?.approved)}</p></div>
          <div className="rounded-lg bg-amber-50 p-2"><p className="text-amber-700">Pending</p><p className="font-mono font-semibold text-amber-800">{tk(expenses?.pending)}</p></div>
        </div>
      </div>
    </div>
  );
}

function MoneyTab({ money }) {
  const t = money?.today || {};
  const m = money?.month || {};
  const Box = ({ label, a, tone }) => (
    <div className={`rounded-xl p-3 ${tone}`}><p className="text-xs">{label}</p><p className="font-mono text-lg font-bold">{tk(a)}</p></div>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${card} p-4`}>
          <p className="text-sm font-semibold text-slate-800">This day</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Box label="Money in" a={t.in} tone="bg-emerald-50 text-emerald-800" />
            <Box label="Money out" a={t.out} tone="bg-rose-50 text-rose-700" />
            <Box label="Net" a={t.net} tone="bg-lime-100 text-forest" />
          </div>
        </div>
        <div className={`${card} p-4`}>
          <p className="text-sm font-semibold text-slate-800">This month <span className="font-normal text-slate-500">({m.from} to {m.to})</span></p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Box label="Money in" a={m.in} tone="bg-emerald-50 text-emerald-800" />
            <Box label="Money out" a={m.out} tone="bg-rose-50 text-rose-700" />
            <Box label="Net" a={m.net} tone="bg-lime-100 text-forest" />
          </div>
        </div>
      </div>
      <div className={card}>
        <p className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-slate-800">Transactions this day</p>
        {(t.rows || []).length === 0 ? <Empty icon={Wallet} title="No money movement recorded" text="Receipts, payments, expenses, fund requisition payments and installment collections show here." /> : (
          <ul className="divide-y divide-stone-100">
            {t.rows.map((r) => (
              <li key={r.key} className="flex items-center gap-3 px-4 py-3">
                <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${r.direction === 'in' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                  {r.direction === 'in' ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{r.description}</p>
                  <p className="text-xs text-slate-500">{r.label} · {r.reference || '—'}{r.method ? ` · ${r.method}` : ''}{r.by ? ` · ${r.by}` : ''}</p>
                </div>
                <span className={`font-mono font-bold ${r.direction === 'in' ? 'text-emerald-700' : 'text-rose-600'}`}>{r.direction === 'in' ? '+' : '−'}{tk(r.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="border-t border-stone-100 px-4 py-2.5 text-xs text-slate-500">Money in = receipt vouchers + flat installment collections. Money out = payment, expense and office-expense vouchers + fund requisition payments. Rejected vouchers are left out.</p>
      </div>
    </div>
  );
}

function ReportTab({ date }) {
  const [status, setStatus] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { getReportStatus().then(setStatus).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPreview(null); getReportPreview(date).then(setPreview).catch(() => {}); }, [date]);
  const run = async (key, fn) => {
    setBusy(key); setMsg('');
    try { await fn(); } catch (e) { setMsg(errText(e)); } finally { setBusy(''); }
  };
  const send = () => run('send', async () => {
    const r = await sendDailyReport(date);
    const wa = Array.isArray(r.whatsapp) ? r.whatsapp.map((x) => (x.ok ? 'sent' : x.skipped || x.error)).join(', ') : r.whatsapp;
    const push = typeof r.push === 'object' ? (r.push.skipped || `${r.push.sent} phone(s)`) : r.push;
    setMsg(`Email: ${r.email} · WhatsApp: ${wa} · App: ${push}`);
    load();
  });
  const pdf = () => run('pdf', async () => {
    const blob = await downloadReportPdf(date);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `trikon-daily-report-${date}.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  const test = (urgent) => run(urgent ? 'urgent' : 'push', async () => {
    const r = await sendTestPush(urgent);
    setMsg(r.skipped ? `Push: ${r.skipped}` : `Push sent to ${r.sent} phone(s)${r.failed ? `, ${r.failed} failed` : ''}`);
  });
  const Channel = ({ ok, icon: Icon, label, hint }) => (
    <div className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
      <span className={`grid size-8 place-items-center rounded-lg ${ok ? 'bg-lime-200 text-forest' : 'bg-stone-100 text-slate-400'}`}><Icon className="size-4" /></span>
      <span className="text-sm"><span className="block font-semibold text-slate-800">{label}</span><span className="text-xs text-slate-500">{ok ? 'Ready' : hint}</span></span>
    </div>
  );
  return (
    <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <div className={`${card} p-4`}>
          <p className="text-sm font-semibold text-slate-800">Automatic report</p>
          <p className="mt-1 text-xs text-slate-500">Sent every day at {status?.reportTime || '21:00'} (Asia/Dhaka) to the admin.</p>
          <div className="mt-3 grid gap-2">
            <Channel ok={status?.email} icon={Mail} label="Email" hint="Add SMTP_* in the server .env" />
            <Channel ok={status?.whatsapp} icon={MessageCircle} label="WhatsApp" hint="Add WHATSAPP_* in the server .env" />
            <Channel ok={status?.adminDevices > 0} icon={Smartphone} label={`Admin app (${status?.adminDevices || 0} phone)`} hint="Log in on the Trikon ERP app as admin" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={send} disabled={!!busy} className={btnPrimary}>{busy === 'send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send now</button>
            <button onClick={pdf} disabled={!!busy} className={btnOutline}>{busy === 'pdf' ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} PDF</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => test(false)} disabled={!!busy} className={btnOutline}><BellRing className="size-4" /> Test push</button>
            <button onClick={() => test(true)} disabled={!!busy} className={btnOutline}><AlertTriangle className="size-4" /> Test urgent alarm</button>
          </div>
          {msg && <p className="mt-3 rounded-lg bg-cream p-2.5 text-xs text-slate-700">{msg}</p>}
        </div>
        <div className={card}>
          <p className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-slate-800">Last automatic sends</p>
          <ul className="divide-y divide-stone-100 text-sm">
            {(status?.reportRuns || []).map((r) => (
              <li key={r.runKey} className="flex items-center justify-between px-4 py-2.5">
                <span><span className="font-mono">{r.runKey}</span> <span className="text-xs text-slate-500">{r.trigger}</span></span>
                <Badge tone={r.status === 'done' ? 'approved' : r.status === 'failed' ? 'rejected' : 'pending'}>{r.status}</Badge>
              </li>
            ))}
            {!(status?.reportRuns || []).length && <li className="px-4 py-5 text-center text-xs text-slate-500">No automatic report sent yet.</li>}
          </ul>
        </div>
      </div>
      <div className={`${card} overflow-hidden`}>
        <p className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-slate-800">Preview · {date}</p>
        {!preview ? <div className="grid place-items-center py-16"><Loader2 className="size-6 animate-spin text-forest" /></div> : (
          <iframe title="Daily report preview" srcDoc={preview.html} sandbox="" className="h-[640px] w-full bg-cream" />
        )}
      </div>
    </div>
  );
}

function BackupsTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const poll = useRef(null);
  const load = useCallback(() => getBackups().then((d) => { setData(d); setError(''); return d; }).catch((e) => setError(errText(e))), []);
  useEffect(() => { load(); return () => clearInterval(poll.current); }, [load]);
  const backupNow = async () => {
    setBusy('run');
    try {
      await startBackup();
      clearInterval(poll.current);
      poll.current = setInterval(async () => {
        const d = await load();
        if (d && !d.running) { clearInterval(poll.current); setBusy(''); }
      }, 3000);
    } catch (e) { setError(errText(e)); setBusy(''); }
  };
  const download = async (name) => {
    setBusy(name);
    try {
      const blob = await downloadBackup(name);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setError(errText(e)); } finally { setBusy(''); }
  };
  const lastRun = data?.runs?.[0];
  return (
    <div className={card}>
      <div className="flex flex-col gap-3 border-b border-stone-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-800">Database backups</p>
          <p className="text-xs text-slate-500">A full copy of the database is saved every day and kept for {data?.keepDays || 14} days, outside the website folder.{lastRun?.status === 'failed' ? ' The last automatic backup failed: check the server log.' : ''}</p>
        </div>
        <button onClick={backupNow} disabled={!!busy || data?.running} className={btnPrimary}>
          {busy === 'run' || data?.running ? <Loader2 className="size-4 animate-spin" /> : <Database className="size-4" />} {data?.running ? 'Backing up…' : 'Backup now'}
        </button>
      </div>
      {error && <p className="px-4 pt-3 text-sm text-rose-600">{error}</p>}
      {(data?.files || []).length === 0 ? <Empty icon={Database} title="No backup yet" text="The first automatic backup runs within a minute of the server starting. You can also press Backup now." /> : (
        <ul className="divide-y divide-stone-100">
          {data.files.map((f) => (
            <li key={f.name} className="flex items-center gap-3 px-4 py-3">
              <span className="grid size-9 place-items-center rounded-lg bg-forest-50 text-forest"><HardDriveDownload className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm text-slate-800">{f.name}</p>
                <p className="text-xs text-slate-500">{dateTime(f.createdAt)} · {size(f.size)} · {f.method}</p>
              </div>
              <button onClick={() => download(f.name)} disabled={!!busy} className={btnOutline}>
                {busy === f.name ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ----------------------------- page ----------------------------- */
const TABS = [
  ['approvals', 'Approvals', ShieldCheck], ['attendance', 'Attendance', UserCheck], ['expenses', 'Expenses', Wallet],
  ['money', 'Money in / out', Activity], ['report', 'Daily report', FileText], ['backups', 'Backups', Database],
];

export default function AdminLiveCenter() {
  const navigate = useNavigate();
  const [date, setDate] = useState(todayDhaka());
  const [tab, setTab] = useState('approvals');
  const [snap, setSnap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [decision, setDecision] = useState(null);
  const [toast, setToast] = useState('');
  const isToday = date === todayDhaka();

  const load = useCallback(async (quiet) => {
    if (!quiet) setLoading(true);
    try {
      const d = await getLiveSnapshot(date);
      setSnap(d);
      setError('');
      setUpdatedAt(new Date());
    } catch (e) {
      setError(errText(e, 'Could not load the live view'));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => { load(false); }, [load]);
  useEffect(() => {
    if (!isToday) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [isToday, load]);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(''), 3500); return () => clearTimeout(id); }, [toast]);

  const a = snap?.attendance?.summary || {};
  const p = snap?.approvals || {};
  const m = snap?.money || {};
  const counts = { approvals: p.countExcludingPayroll, attendance: a.present, expenses: snap?.expenses?.count };

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
              Live Control Center
              {isToday && <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-200 px-2.5 py-0.5 text-xs font-semibold text-forest"><span className="size-1.5 animate-pulse rounded-full bg-forest" /> Live</span>}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">Approvals, attendance, expenses and money for one day, in one place.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-slate-500 sm:inline">{updatedAt ? `Updated ${time(updatedAt)}${isToday ? ' · auto every 30s' : ''}` : ''}</span>
            <input type="date" value={date} max={todayDhaka()} onChange={(e) => e.target.value && setDate(e.target.value)}
              className="h-9 rounded-lg border border-stone-200 bg-white px-3 text-sm focus:border-forest focus:outline-none" />
            {!isToday && <button onClick={() => setDate(todayDhaka())} className={btnOutline}>Today</button>}
            <button onClick={() => load(false)} title="Refresh" className={`${btnOutline} w-9 px-0`}><RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} /></button>
            <button onClick={() => setTab('report')} className={btnPrimary}><Send className="size-4" /> Daily report</button>
          </div>
        </header>

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            <span className="flex items-center gap-2"><XCircle className="size-4" /> {error}</span>
            <button onClick={() => load(false)} className="text-xs font-semibold underline">Try again</button>
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Kpi icon={ShieldCheck} tone={p.countExcludingPayroll ? 'amber' : 'forest'} label="Pending approvals" value={snap ? p.countExcludingPayroll : '…'} sub={p.urgent ? `${p.urgent} urgent · ${tk(p.totalAmount)}` : snap ? tk(p.totalAmount) : ''} onClick={() => setTab('approvals')} />
          <Kpi icon={UserCheck} label="Present" value={snap ? `${a.present}/${a.totalEmployees}` : '…'} sub={snap ? `${a.working || 0} working · ${a.late} late · ${a.absent} absent` : ''} onClick={() => setTab('attendance')} />
          <Kpi icon={Timer} label="Working hours" value={snap ? hrs(a.totalWorkedMinutes) : '…'} sub={snap ? `Avg ${hrs(a.avgWorkedMinutes)}` : ''} onClick={() => setTab('attendance')} />
          <Kpi icon={Wallet} tone="rose" label="Expenses" value={snap ? tk(snap.expenses.total) : '…'} sub={snap ? `${snap.expenses.count} entries · ${tk(snap.expenses.pending)} pending` : ''} onClick={() => setTab('expenses')} />
          <Kpi icon={Activity} tone="lime" label="Net today" value={snap ? tk(m.today.net) : '…'} sub={snap ? `In ${tk(m.today.in)} · Out ${tk(m.today.out)}` : ''} onClick={() => setTab('money')} />
        </section>

        <nav className="flex gap-1 overflow-x-auto rounded-xl border border-stone-200 bg-white p-1">
          {TABS.map(([key, label, Icon]) => (
            <button key={key} onClick={() => setTab(key)} className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${tab === key ? 'bg-forest text-white' : 'text-slate-600 hover:bg-stone-50'}`}>
              <Icon className="size-4" /> {label}
              {counts[key] ? <span className={`rounded-full px-1.5 text-[11px] ${tab === key ? 'bg-lime-200 text-forest' : 'bg-stone-100 text-slate-600'}`}>{counts[key]}</span> : null}
            </button>
          ))}
        </nav>

        {loading && !snap ? (
          <div className={`${card} grid place-items-center py-20`}><Loader2 className="size-6 animate-spin text-forest" /></div>
        ) : snap && (
          <>
            {tab === 'approvals' && <ApprovalsTab approvals={snap.approvals} onDecide={setDecision} navigate={navigate} />}
            {tab === 'attendance' && <AttendanceTab attendance={snap.attendance} isToday={isToday} />}
            {tab === 'expenses' && <ExpensesTab expenses={snap.expenses} />}
            {tab === 'money' && <MoneyTab money={snap.money} />}
          </>
        )}
        {tab === 'report' && <ReportTab date={date} />}
        {tab === 'backups' && <BackupsTab />}
        <p className="flex items-center gap-1.5 text-xs text-slate-400"><Clock3 className="size-3.5" /> Times are Asia/Dhaka.</p>
      </main>

      {decision && <DecisionDialog state={decision} onClose={() => setDecision(null)} onDone={(t) => { setDecision(null); setToast(t); load(true); }} />}
      {toast && <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-forest px-4 py-2.5 text-sm font-medium text-white shadow-lg"><CheckCircle2 className="mr-1.5 inline size-4 text-lime-200" />{toast}</div>}
    </div>
  );
}
