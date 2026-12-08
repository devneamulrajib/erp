// HRM > Lunch > Weekly menu: one standing menu per weekday. Set once, it repeats
// every week. A single date can still be changed from the "This week" tab.
import { useEffect, useState } from 'react';
import { CalendarDays, Loader2, Pencil, Save, X } from 'lucide-react';
import { cardClass, inputClass, ErrorBanner } from '../../components/inventory/AdjustmentKit';
import { getWeeklyLunchMenu, saveWeeklyLunchMenu } from '../../api/employeeServices';

const errMsg = (err, fallback) => err?.response?.data?.message || fallback;

function WeekdayCard({ day, isToday, onSaved, setToast }) {
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState(day.itemsText || '');
  const [note, setNote] = useState(day.note || '');
  const [noLunch, setNoLunch] = useState(day.noLunch);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setItems(day.itemsText || '');
    setNote(day.note || '');
    setNoLunch(day.noLunch);
    setError('');
    setEditing(false);
  };

  async function save() {
    if (!items.trim() && !noLunch) {
      setError('Add at least one dish, or tick "No lunch".');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const d = await saveWeeklyLunchMenu(day.dayOfWeek, { items, note, noLunch });
      setToast({ type: 'ok', message: `${day.name} menu saved. It repeats every week.` });
      setEditing(false);
      onSaved(d);
    } catch (err) {
      setError(errMsg(err, 'Could not save the menu.'));
    } finally {
      setSaving(false);
    }
  }

  if (day.weeklyOff) {
    return (
      <div className={`${cardClass} flex min-h-[150px] flex-col justify-center p-5 opacity-70`}>
        <p className="text-sm font-semibold text-slate-700">{day.name}</p>
        <p className="mt-1 text-xs text-slate-400">Weekly off, no office lunch</p>
      </div>
    );
  }

  return (
    <div className={`${cardClass} flex flex-col p-5 ${isToday ? 'ring-2 ring-lime-200' : ''}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {day.name}
          {isToday && <span className="ml-2 rounded-full bg-lime-200 px-2 py-0.5 text-[10px] font-bold uppercase text-forest">Today</span>}
        </p>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-forest hover:bg-forest-50">
            <Pencil className="size-3.5" /> Edit
          </button>
        )}
      </div>

      {!editing ? (
        <div className="flex-1">
          {day.noLunch ? (
            <p className="text-sm text-slate-500">No lunch on {day.name}s.{day.note ? ` ${day.note}` : ''}</p>
          ) : day.items.length ? (
            <ul className="space-y-1.5">
              {day.items.map((it) => (
                <li key={it} className="flex items-center gap-2 text-sm text-slate-700">
                  <span className="size-1.5 rounded-full bg-forest" /> {it}
                </li>
              ))}
            </ul>
          ) : (
            <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-forest hover:underline">Add the {day.name} menu</button>
          )}
          {!day.noLunch && day.note && <p className="mt-2 text-xs text-slate-500">{day.note}</p>}
        </div>
      ) : (
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium text-slate-500">Dishes (one per line)</label>
          <textarea
            rows={4}
            value={items}
            disabled={noLunch}
            onChange={(e) => setItems(e.target.value)}
            placeholder={'Rice\nChicken\nDal'}
            className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-forest/50 focus:ring-4 focus:ring-forest/10 disabled:bg-stone-50"
          />
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} placeholder="Note (optional)" className={`${inputClass} mt-2`} />
          <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={noLunch} onChange={(e) => setNoLunch(e.target.checked)} className="size-4 accent-[#0f3d33]" />
            No lunch on this day
          </label>
          {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}
          <div className="mt-3 flex justify-end gap-1.5 border-t border-stone-100 pt-3">
            <button type="button" onClick={reset} disabled={saving} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-500 hover:bg-stone-50">
              <X className="size-3.5" /> Cancel
            </button>
            <button type="button" onClick={save} disabled={saving} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-forest px-3 text-xs font-semibold text-white disabled:opacity-50">
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save
            </button>
          </div>
        </div>
      )}
      {!editing && day.updatedBy && (
        <p className="mt-3 border-t border-stone-100 pt-2 text-[11px] text-slate-400">Last changed by {day.updatedBy}</p>
      )}
    </div>
  );
}

export default function WeeklyMenuPanel({ todayDow, setToast, onChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getWeeklyLunchMenu()
      .then((d) => { if (!cancelled) setData(d); })
      .catch((err) => { if (!cancelled) setError(errMsg(err, 'Could not load the weekly menu.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <CalendarDays className="size-4 text-forest" />
          This menu repeats every week. To change just one date (e.g. a holiday), use the <b className="font-semibold">This week</b> tab.
        </p>
      </div>
      <ErrorBanner message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      {loading && !data && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-stone-200/60" />)}
        </div>
      )}
      {data && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.days.map((d) => (
            <WeekdayCard
              key={`${d.dayOfWeek}-${d.updatedAt || ''}`}
              day={d}
              isToday={d.dayOfWeek === todayDow}
              setToast={setToast}
              onSaved={(next) => { setData(next); onChanged?.(); }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
