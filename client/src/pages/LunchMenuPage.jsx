import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, Loader2, Save, Settings2, Users, UtensilsCrossed, HandCoins, Wallet, CalendarDays, AlertTriangle, UserX,
} from 'lucide-react';
import {
  KpiCard, PageHeader, PageShell, ViewDrawer, ErrorBanner, Toast, useToast, btnOutline, btnPrimary, cardClass, inputClass,
} from '../components/inventory/AdjustmentKit';
import {
  getLunchWeek, saveLunchMenu, clearLunchMenu, saveLunchSettings, getLunchHeadcount,
  getLunchCredits, setLunchAttendanceAdmin,
} from '../api/employeeServices';
import WeeklyMenuPanel from './lunch/WeeklyMenuPanel';
import MissedLunchPanel from './lunch/MissedLunchPanel';
import LunchBillPanel from './lunch/LunchBillPanel';

const TZ = 'Asia/Dhaka';
const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (s, n) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// Office week starts on Saturday (Friday is the weekly off).
const weekStart = (s) => {
  const dow = new Date(`${s}T00:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
  return addDays(s, -((dow + 1) % 7));
};
const dayLabel = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;
const bdt = (n) => `৳${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const TABS = [
  ['weekly', 'Weekly menu'],
  ['week', 'This week'],
  ['bill', 'Lunch bill'],
  ['missed', 'Missed lunch'],
  ['settings', 'Charges & settings'],
];

function DayCard({ day, isToday, onSaved, onHeadcount, setToast }) {
  const [items, setItems] = useState(day.itemsText || '');
  const [note, setNote] = useState(day.note || '');
  const [noLunch, setNoLunch] = useState(day.noLunch);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const dirty = items !== (day.itemsText || '') || note !== (day.note || '') || noLunch !== day.noLunch;

  async function save() {
    if (!items.trim() && !noLunch) {
      setError('Add at least one dish, or tick "No lunch".');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await saveLunchMenu(day.date, { items, note, noLunch });
      setToast({ type: 'ok', message: `Menu changed for ${dayLabel(day.date)} only` });
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not save the menu.'));
    } finally {
      setSaving(false);
    }
  }

  const fromWeekly = day.source === 'weekly';
  async function clear() {
    if (!window.confirm('Remove the change for this date and use the weekly menu again?')) return;
    setSaving(true);
    try {
      await clearLunchMenu(day.date);
      setItems('');
      setNote('');
      setNoLunch(false);
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not clear the menu.'));
    } finally {
      setSaving(false);
    }
  }

  if (day.weeklyOff) {
    return (
      <div className={`${cardClass} flex min-h-[120px] flex-col justify-center p-5 opacity-70`}>
        <p className="text-sm font-semibold text-slate-700">{dayLabel(day.date)}</p>
        <p className="mt-1 text-xs text-slate-400">Weekly off — no lunch</p>
      </div>
    );
  }

  return (
    <div className={`${cardClass} p-5 ${isToday ? 'ring-2 ring-lime-200' : ''}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {dayLabel(day.date)}
          {isToday && <span className="ml-2 rounded-full bg-lime-200 px-2 py-0.5 text-[10px] font-bold uppercase text-forest">Today</span>}
        </p>
        <button type="button" onClick={() => onHeadcount(day.date)} className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline">
          <Users className="size-3.5" /> {day.counts.eating ?? day.counts.expected} eating
        </button>
      </div>

      <p className={`mb-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${fromWeekly ? 'bg-stone-100 text-slate-500' : day.source === 'date' ? 'bg-amber-100 text-amber-800' : 'bg-rose-50 text-rose-600'}`}>
        {fromWeekly ? 'From weekly menu' : day.source === 'date' ? 'Changed for this date' : 'No menu yet'}
      </p>
      <label className="mb-1 block text-xs font-medium text-slate-500">Dishes (one per line)</label>
      <textarea
        rows={3}
        value={items}
        disabled={noLunch}
        onChange={(e) => setItems(e.target.value)}
        placeholder={'Rice\nChicken curry\nDal'}
        className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-forest/50 focus:ring-4 focus:ring-forest/10 disabled:bg-stone-50"
      />
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} placeholder="Note (optional), e.g. Special: birthday sweets" className={`${inputClass} mt-2`} />
      <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={noLunch} onChange={(e) => setNoLunch(e.target.checked)} className="size-4 accent-[#0f3d33]" />
        No lunch this day
      </label>
      {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-3">
        <p className="text-[11px] text-slate-500">
          Yes {day.counts.yes + day.counts.unanswered} · No {day.counts.no}
        </p>
        <div className="flex gap-1.5">
          {day.source === 'date' && (
            <button type="button" onClick={clear} disabled={saving} className="h-8 rounded-lg px-2.5 text-xs font-semibold text-slate-500 hover:bg-stone-50">Use weekly menu</button>
          )}
          <button type="button" onClick={save} disabled={saving || !dirty} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-forest px-3 text-xs font-semibold text-white disabled:opacity-50">
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsCard({ settings, onSaved, setToast }) {
  const [enabled, setEnabled] = useState(!!settings.enabled);
  const [cutoffTime, setCutoff] = useState(settings.cutoffTime || '10:30');
  const [lunchRate, setLunchRate] = useState(settings.lunchRate ? String(settings.lunchRate) : '');
  const [chargeFrom, setChargeFrom] = useState(settings.lunchChargeFrom ? String(settings.lunchChargeFrom).slice(0, 10) : '');
  const [monthlyFee, setMonthlyFee] = useState(settings.monthlyFee ? String(settings.monthlyFee) : '');
  const [monthlyFrom, setMonthlyFrom] = useState(settings.monthlyFeeFrom ? String(settings.monthlyFeeFrom).slice(0, 7) : '');
  const [missedAmount, setMissedAmount] = useState(String(settings.missedLunchAmount ?? 120));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cutoffTime)) {
      setError('Pick a cut-off time.');
      return;
    }
    if (lunchRate !== '' && !(Number(lunchRate) >= 0)) {
      setError('Price per meal must be 0 or more.');
      return;
    }
    if (monthlyFee !== '' && !(Number(monthlyFee) >= 0)) {
      setError('Monthly lunch charge must be 0 or more.');
      return;
    }
    if (!(Number(missedAmount) >= 0)) {
      setError('Missed lunch amount must be 0 or more.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveLunchSettings({
        enabled, cutoffTime,
        lunchRate: lunchRate === '' ? 0 : Number(lunchRate),
        ...(chargeFrom ? { lunchChargeFrom: chargeFrom } : {}),
        monthlyFee: monthlyFee === '' ? 0 : Number(monthlyFee),
        ...(monthlyFrom ? { monthlyFeeFrom: `${monthlyFrom}-01` } : {}),
        missedLunchAmount: Number(missedAmount),
      });
      setToast({ type: 'ok', message: 'Lunch settings saved' });
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not save settings.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`${cardClass} p-5`}>
      <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900"><Settings2 className="size-4 text-forest" /> Lunch settings</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-[#0f3d33]" />
          Employees can book lunch
        </label>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Cut-off time for today</label>
          <input type="time" value={cutoffTime} onChange={(e) => setCutoff(e.target.value)} className={inputClass} />
        </div>
        <p className="self-end text-[11px] leading-relaxed text-slate-500">Lunch is Yes for everyone every day. It counts as No only when the employee or admin marks No.</p>
      </div>
      <div className="mt-4 grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Monthly lunch charge (৳), cut from salary</label>
          <input type="number" min="0" step="1" value={monthlyFee} onChange={(e) => setMonthlyFee(e.target.value)} placeholder="0 = off" className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Monthly charge starts from</label>
          <input type="month" value={monthlyFrom} onChange={(e) => setMonthlyFrom(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Missed lunch, paid back per day (৳)</label>
          <input type="number" min="0" step="1" value={missedAmount} onChange={(e) => setMissedAmount(e.target.value)} className={inputClass} />
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500 sm:col-span-3">
          The monthly charge (e.g. ৳1,000) shows as a lunch due for every employee each month and is cut when the salary is paid. From its start month it replaces the per-meal price below. If the office could not give lunch on a day, mark it in the Missed lunch tab: the employee gets the amount back in cash or with salary.
        </p>
      </div>
      {settings.overlap?.length > 0 && Number(monthlyFee) > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            A recurring salary deduction that looks like lunch is still on: {settings.overlap.map((o) => `${o.title} (${bdt(o.amount)})`).join(', ')}.
            Turn it off in Pay Slip &gt; Standing deductions, or lunch will be cut twice.
          </span>
        </div>
      )}
      <div className="mt-4 grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Price per meal (৳), taken from salary</label>
          <input type="number" min="0" step="1" value={lunchRate} onChange={(e) => setLunchRate(e.target.value)} placeholder="0 = lunch is free" className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Charge meals from</label>
          <input type="date" value={chargeFrom} onChange={(e) => setChargeFrom(e.target.value)} className={inputClass} />
        </div>
        <p className="self-end text-[11px] leading-relaxed text-slate-500">
          Old per-meal billing, used only for months before the monthly charge starts. Meals eaten × price show as a pending due and are cut when salary is paid.
        </p>
      </div>
      {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={save} disabled={saving} className={btnPrimary}>
          {saving && <Loader2 className="size-4 animate-spin" />} Save settings
        </button>
      </div>
    </section>
  );
}

export default function LunchMenuPage() {
  const today = todayISO();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'weekly';
  const setTab = (k) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', k); return n; }, { replace: true });
  const [credits, setCredits] = useState(null);
  const [from, setFrom] = useState(() => weekStart(today));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();
  const [headcount, setHeadcount] = useState(null); // { date, loading, data }
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getLunchWeek(from, 7)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((err) => { if (!cancelled) setError(errMsg(err, 'Could not load the lunch menu.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    getLunchCredits({ status: 'Requested' })
      .then((d) => { if (!cancelled) setCredits(d.summary); })
      .catch(() => { if (!cancelled) setCredits(null); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  async function openHeadcount(date) {
    setHeadcount({ date, loading: true, data: null });
    try {
      const d = await getLunchHeadcount(date);
      setHeadcount({ date, loading: false, data: d });
    } catch (err) {
      setHeadcount({ date, loading: false, data: null, error: errMsg(err, 'Could not load the list.') });
    }
  }

  async function markAttendance(row, attending) {
    if (row.attending === attending) return;
    const date = headcount.date;
    try {
      await setLunchAttendanceAdmin(date, row.id, attending);
      setHeadcount((h) => {
        const rows = h.data.rows.map((x) => (x.id === row.id ? { ...x, attending, answered: true } : x));
        return { ...h, data: { ...h.data, rows, yes: rows.filter((x) => x.attending).length, no: rows.filter((x) => !x.attending).length } };
      });
      load();
    } catch (err) {
      setToast({ type: 'err', message: errMsg(err, 'Could not save.') });
    }
  }

  const todayDay = data?.days.find((d) => d.date === today);
  const menuDays = (data?.days || []).filter((d) => !d.weeklyOff && (d.items.length || d.noLunch)).length;
  const workDays = (data?.days || []).filter((d) => !d.weeklyOff).length;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'HRM', to: '/hrm-module/employee' }, { label: 'Lunch Menu' }]}
        title="Lunch Menu"
        subtitle="Set the menu once per weekday, it repeats every week. Employees see it in their portal and app."
      >
        <button type="button" onClick={() => setTab('bill')} className={btnPrimary}><Wallet className="size-4" /> Allocate lunch bill</button>
        {tab === 'week' && <div className="flex items-center gap-1">
          <button type="button" onClick={() => setFrom((f) => addDays(f, -7))} className={btnOutline} aria-label="Previous week"><ChevronLeft className="size-4" /></button>
          <button type="button" onClick={() => setFrom(weekStart(today))} className={btnOutline}>This week</button>
          <button type="button" onClick={() => setFrom((f) => addDays(f, 7))} className={btnOutline} aria-label="Next week"><ChevronRight className="size-4" /></button>
        </div>}
      </PageHeader>

      <ErrorBanner message={error} onRetry={load} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Lunch today: Yes" value={todayDay ? (todayDay.noLunch ? 0 : todayDay.counts.yes + todayDay.counts.unanswered) : '—'} hint="Everyone is Yes unless they say No" icon={UtensilsCrossed} tone="forest" loading={loading && !data} />
        <KpiCard label="Lunch today: No" value={todayDay ? (todayDay.noLunch ? todayDay.counts.total : todayDay.counts.no) : '—'} hint={todayDay ? `of ${todayDay.counts.total} employees` : ''} icon={UserX} tone="amber" loading={loading && !data} />
        <KpiCard label="Missed lunch claims" value={credits ? bdt(credits.requested.amount) : '—'} hint={credits ? `${credits.requested.count} waiting · ${bdt(credits.unpaid)} unpaid in total` : ''} icon={HandCoins} tone="amber" loading={!credits && loading} />
        <KpiCard label="Monthly charge" value={data?.settings ? (Number(data.settings.monthlyFee) > 0 ? bdt(data.settings.monthlyFee) : 'Off') : '—'} hint={`Menu set ${menuDays} / ${workDays} days this week`} icon={CalendarDays} tone="slate" loading={loading && !data} />
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-stone-200 bg-white p-1">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition ${tab === k ? 'bg-forest text-white' : 'text-slate-600 hover:bg-stone-50'}`}>
            {label}
            {k === 'missed' && credits?.requested.count > 0 && <span className="ml-1.5 rounded-full bg-lime-200 px-1.5 text-[11px] text-forest">{credits.requested.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'weekly' && (
        <WeeklyMenuPanel todayDow={new Date(`${today}T00:00:00Z`).getUTCDay()} setToast={setToast} onChanged={load} />
      )}

      {tab === 'bill' && <LunchBillPanel setToast={setToast} onChanged={load} />}

      {tab === 'missed' && (
        <MissedLunchPanel defaultAmount={data?.settings?.missedLunchAmount ?? 120} setToast={setToast} onChanged={load} />
      )}

      {tab === 'week' && data && (
        <div key={`${from}-${reloadKey}`} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.days.map((d) => (
            <DayCard key={d.date} day={d} isToday={d.date === today} onSaved={load} onHeadcount={openHeadcount} setToast={setToast} />
          ))}
        </div>
      )}

      {tab === 'settings' && data?.settings && <SettingsCard key={JSON.stringify(data.settings)} settings={data.settings} onSaved={load} setToast={setToast} />}

      <ViewDrawer open={!!headcount} title={headcount ? `Lunch head-count · ${dayLabel(headcount.date)}` : ''} onClose={() => setHeadcount(null)}>
        {headcount?.loading && <p className="text-sm text-slate-500">Loading…</p>}
        {headcount?.error && <p className="text-sm text-rose-600">{headcount.error}</p>}
        {headcount?.data && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div className={`${cardClass} p-4`}><p className="text-xs text-slate-500">Yes</p><p className="text-2xl font-bold text-forest">{headcount.data.yes}</p></div>
              <div className={`${cardClass} p-4`}><p className="text-xs text-slate-500">No</p><p className="text-2xl font-bold text-slate-700">{headcount.data.no}</p></div>
            </div>
            <div className={`${cardClass} divide-y divide-stone-100`}>
              {headcount.data.rows.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{r.name}</p>
                    <p className="text-[11px] text-slate-400">{[r.code, r.department].filter(Boolean).join(' · ')}{r.answered ? '' : ' · Yes by default'}</p>
                  </div>
                  <div className="inline-flex overflow-hidden rounded-lg border border-stone-200 text-[11px] font-semibold">
                    <button type="button" disabled={headcount.data.noLunch} onClick={() => markAttendance(r, true)} className={`px-2.5 py-1 ${r.attending ? 'bg-forest text-white' : 'bg-white text-slate-500 hover:bg-stone-50'}`}>Yes</button>
                    <button type="button" disabled={headcount.data.noLunch} onClick={() => markAttendance(r, false)} className={`px-2.5 py-1 ${!r.attending ? 'bg-rose-600 text-white' : 'bg-white text-slate-500 hover:bg-stone-50'}`}>No</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </ViewDrawer>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
