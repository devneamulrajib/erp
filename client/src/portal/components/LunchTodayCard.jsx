import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Lock, UtensilsCrossed } from 'lucide-react';
import { getLunch, setLunchAttendance } from '../api/portalEmployee';
import LunchToggle from './LunchToggle';

const fmtDay = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

// Dashboard card: next working day's lunch menu + "Eating / Not eating".
// Hidden when lunch is switched off or not set up yet.
export default function LunchTodayCard() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getLunch(1).then(setData).catch(() => setData(null));
  }, []);

  const day = data?.days?.[0];
  if (!data?.settings?.enabled || !day) return null;
  const isToday = day.date === data.today;

  async function answer(attending) {
    setBusy(true);
    setError('');
    try {
      const r = await setLunchAttendance(day.date, attending);
      setData((d) => ({ ...d, days: [{ ...day, attending: r.attending, answered: true }] }));
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
            {isToday ? "Today's lunch" : 'Next lunch'}
          </p>
          <p className="text-sm text-slate-500">{fmtDay(day.date)}</p>
        </div>
        <span className="w-9 h-9 rounded-xl bg-lime-200 text-forest flex items-center justify-center shrink-0">
          <UtensilsCrossed size={17} />
        </span>
      </div>

      {day.noLunch ? (
        <p className="text-sm text-slate-600">No office lunch on this day.{day.note ? ` ${day.note}` : ''}</p>
      ) : (
        <>
          {day.items.length > 0 ? (
            <p className="text-sm font-semibold text-slate-800 mb-1">{day.items.join(' · ')}</p>
          ) : (
            <p className="text-sm text-slate-400 mb-1">Menu not posted yet</p>
          )}
          {day.note && <p className="text-xs text-slate-500 mb-1">{day.note}</p>}
          <div className="mt-3">
            <LunchToggle attending={day.attending} disabled={day.locked} busy={busy} onChange={answer} />
          </div>
          <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
            {day.locked ? (
              <><Lock size={11} /> Closed for changes{isToday ? ` (cut-off ${data.settings.cutoffTime})` : ''}</>
            ) : (
              <>{day.answered ? 'Saved.' : data.settings.defaultAttending ? 'Counted as eating unless you change it.' : 'Counted as not eating unless you change it.'}{isToday ? ` Change before ${data.settings.cutoffTime}.` : ''}</>
            )}
          </p>
        </>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      <Link to="/portal/employee/lunch" className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-slate-600 active:text-slate-900">
        This week's menu <ArrowRight size={14} />
      </Link>
    </div>
  );
}
