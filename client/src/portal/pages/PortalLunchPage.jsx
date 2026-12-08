import { useEffect, useState } from 'react';
import { AlertCircle, Lock, RefreshCw, UtensilsCrossed } from 'lucide-react';
import PortalLayout from '../components/PortalLayout';
import LunchToggle from '../components/LunchToggle';
import LunchCreditsCard from '../components/LunchCreditsCard';
import { getLunch, setLunchAttendance } from '../api/portalEmployee';

const fmtDay = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

export default function PortalLunchPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyDate, setBusyDate] = useState('');
  const [rowError, setRowError] = useState({});

  const load = () => {
    setLoading(true);
    setError('');
    getLunch(6)
      .then(setData)
      .catch((err) => setError(err?.response?.data?.message || 'Could not load the lunch menu.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  async function answer(day, attending) {
    setBusyDate(day.date);
    setRowError((e) => ({ ...e, [day.date]: '' }));
    try {
      const r = await setLunchAttendance(day.date, attending);
      setData((d) => ({ ...d, days: d.days.map((x) => (x.date === day.date ? { ...x, attending: r.attending, answered: true } : x)) }));
    } catch (err) {
      setRowError((e) => ({ ...e, [day.date]: err?.response?.data?.message || 'Could not save.' }));
    } finally {
      setBusyDate('');
    }
  }

  const eatingCount = (data?.days || []).filter((d) => d.attending && !d.noLunch).length;

  return (
    <PortalLayout>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-900">Lunch</h1>
        <p className="text-sm text-slate-500">See the menu for the coming working days and tell us if you will eat.</p>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3 mb-5">
          <span className="flex items-center gap-2"><AlertCircle size={15} /> {error}</span>
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold py-2"><RefreshCw size={13} /> Retry</button>
        </div>
      )}

      {loading && !data && (
        <div className="space-y-3 animate-pulse">
          {[0, 1, 2].map((i) => <div key={i} className="h-36 bg-slate-200 rounded-2xl" />)}
        </div>
      )}

      {data && !data.settings.enabled && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
          Office lunch booking is turned off right now.
        </div>
      )}

      {data?.settings.enabled && (
        <>
          <div className="flex items-center gap-3 bg-forest text-white rounded-2xl px-4 py-3.5 mb-4">
            <span className="w-10 h-10 rounded-xl bg-lime-200 text-forest flex items-center justify-center shrink-0"><UtensilsCrossed size={18} /></span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Eating on {eatingCount} of {data.days.length} days</p>
              <p className="text-xs text-white/70">Today's answer can be changed until {data.settings.cutoffTime}.</p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {data.days.map((day) => (
              <div key={day.date} className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {fmtDay(day.date)}
                    {day.date === data.today && <span className="ml-2 rounded-full bg-lime-200 px-2 py-0.5 text-[10px] font-bold uppercase text-forest">Today</span>}
                  </p>
                  {day.locked && !day.noLunch && <Lock size={13} className="text-slate-400" />}
                </div>
                {day.noLunch ? (
                  <p className="text-sm text-slate-500">No office lunch.{day.note ? ` ${day.note}` : ''}</p>
                ) : (
                  <>
                    {day.items.length > 0 ? (
                      <ul className="mb-3 space-y-1">
                        {day.items.map((it) => (
                          <li key={it} className="flex items-center gap-2 text-sm text-slate-700">
                            <span className="size-1.5 rounded-full bg-forest" /> {it}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mb-3 text-sm text-slate-400">Menu not posted yet</p>
                    )}
                    {day.note && <p className="-mt-1 mb-3 text-xs text-slate-500">{day.note}</p>}
                    <LunchToggle attending={day.attending} disabled={day.locked} busy={busyDate === day.date} onChange={(v) => answer(day, v)} />
                    {rowError[day.date] && <p className="mt-2 text-xs text-rose-600">{rowError[day.date]}</p>}
                  </>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <LunchCreditsCard />
    </PortalLayout>
  );
}
