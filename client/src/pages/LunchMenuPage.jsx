import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Loader2, Save, Settings2, Users, UtensilsCrossed, UserCheck, UserX, CalendarDays,
} from 'lucide-react';
import {
  KpiCard, PageHeader, PageShell, ViewDrawer, ErrorBanner, Toast, useToast, btnOutline, btnPrimary, cardClass, inputClass,
} from '../components/inventory/AdjustmentKit';
import {
  getLunchWeek, saveLunchMenu, clearLunchMenu, saveLunchSettings, getLunchHeadcount,
} from '../api/employeeServices';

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
      setToast({ type: 'ok', message: `Menu saved for ${dayLabel(day.date)}` });
      onSaved();
    } catch (err) {
      setError(errMsg(err, 'Could not save the menu.'));
    } finally {
      setSaving(false);
    }
  }

  async function clear() {
    if (!window.confirm('Clear the menu for this day?')) return;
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
          <Users className="size-3.5" /> {day.counts.expected} plates
        </button>
      </div>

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
          Eating {day.counts.yes} · Not {day.counts.no} · No answer {day.counts.unanswered}
        </p>
        <div className="flex gap-1.5">
          {(day.itemsText || day.noLunch) && (
            <button type="button" onClick={clear} disabled={saving} className="h-8 rounded-lg px-2.5 text-xs font-semibold text-slate-500 hover:bg-stone-50">Clear</button>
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
  const [defaultAttending, setDefault] = useState(!!settings.defaultAttending);
  const [lunchRate, setLunchRate] = useState(settings.lunchRate ? String(settings.lunchRate) : '');
  const [chargeFrom, setChargeFrom] = useState(settings.lunchChargeFrom ? String(settings.lunchChargeFrom).slice(0, 10) : '');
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
    setSaving(true);
    setError('');
    try {
      await saveLunchSettings({
        enabled, cutoffTime, defaultAttending,
        lunchRate: lunchRate === '' ? 0 : Number(lunchRate),
        ...(chargeFrom ? { lunchChargeFrom: chargeFrom } : {}),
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
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">If an employee doesn't answer</label>
          <select value={defaultAttending ? 'yes' : 'no'} onChange={(e) => setDefault(e.target.value === 'yes')} className={inputClass}>
            <option value="yes">Count them as eating</option>
            <option value="no">Count them as not eating</option>
          </select>
        </div>
      </div>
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
          Meals eaten (said “yes”, or not answered but present when unanswered counts as eating) × price show as a pending due and are cut when salary is paid. Leave the date empty to start from today.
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

  async function openHeadcount(date) {
    setHeadcount({ date, loading: true, data: null });
    try {
      const d = await getLunchHeadcount(date);
      setHeadcount({ date, loading: false, data: d });
    } catch (err) {
      setHeadcount({ date, loading: false, data: null, error: errMsg(err, 'Could not load the list.') });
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
        subtitle="Set the office lunch menu for each working day. Employees see it in their portal and say if they will eat."
      >
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setFrom((f) => addDays(f, -7))} className={btnOutline} aria-label="Previous week"><ChevronLeft className="size-4" /></button>
          <button type="button" onClick={() => setFrom(weekStart(today))} className={btnOutline}>This week</button>
          <button type="button" onClick={() => setFrom((f) => addDays(f, 7))} className={btnOutline} aria-label="Next week"><ChevronRight className="size-4" /></button>
        </div>
      </PageHeader>

      <ErrorBanner message={error} onRetry={load} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Plates today" value={todayDay ? todayDay.counts.expected : '—'} hint="Eating + not answered (by setting)" icon={UtensilsCrossed} tone="forest" loading={loading && !data} />
        <KpiCard label="Said yes today" value={todayDay ? todayDay.counts.yes : '—'} icon={UserCheck} tone="lime" loading={loading && !data} />
        <KpiCard label="Said no today" value={todayDay ? todayDay.counts.no : '—'} icon={UserX} tone="amber" loading={loading && !data} />
        <KpiCard label="Menu posted" value={`${menuDays} / ${workDays} days`} hint="This view's working days" icon={CalendarDays} tone="slate" loading={loading && !data} />
      </div>

      {data && (
        <div key={`${from}-${reloadKey}`} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.days.map((d) => (
            <DayCard key={d.date} day={d} isToday={d.date === today} onSaved={load} onHeadcount={openHeadcount} setToast={setToast} />
          ))}
        </div>
      )}

      {data?.settings && <SettingsCard key={JSON.stringify(data.settings)} settings={data.settings} onSaved={load} setToast={setToast} />}

      <ViewDrawer open={!!headcount} title={headcount ? `Lunch head-count · ${dayLabel(headcount.date)}` : ''} onClose={() => setHeadcount(null)}>
        {headcount?.loading && <p className="text-sm text-slate-500">Loading…</p>}
        {headcount?.error && <p className="text-sm text-rose-600">{headcount.error}</p>}
        {headcount?.data && (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div className={`${cardClass} p-4`}><p className="text-xs text-slate-500">Eating</p><p className="text-2xl font-bold text-forest">{headcount.data.yes}</p></div>
              <div className={`${cardClass} p-4`}><p className="text-xs text-slate-500">Not eating</p><p className="text-2xl font-bold text-slate-700">{headcount.data.no}</p></div>
            </div>
            <div className={`${cardClass} divide-y divide-stone-100`}>
              {headcount.data.rows.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{r.name}</p>
                    <p className="text-[11px] text-slate-400">{[r.code, r.department].filter(Boolean).join(' · ')}{r.answered ? '' : ' · no answer'}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${r.attending ? 'bg-lime-200 text-forest' : 'bg-stone-100 text-slate-500'}`}>
                    {r.attending ? 'Eating' : 'Not eating'}
                  </span>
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
