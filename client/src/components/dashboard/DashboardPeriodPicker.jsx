// client/src/components/dashboard/DashboardPeriodPicker.jsx
// Period control for the admin dashboard: a Daily / Weekly / Monthly / Custom
// segmented pill, plus a compact "< date range >" stepper. Custom opens a small
// popover with quick ranges and two date fields (validated on Apply).
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { PERIOD_MODES, canGoNext, customPresets, toYmd, startOfToday } from './periodUtils';

const RESET_LABEL = { day: 'Today', week: 'This week', month: 'This month', custom: 'This month' };

const dateInput =
  'h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-sm text-slate-800 outline-none transition-colors focus:border-forest focus:ring-2 focus:ring-lime-200';

export default function DashboardPeriodPicker({ period, onMode, onShift, onCustom, onToday, busy = false }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(period.fromYmd);
  const [to, setTo] = useState(period.toYmd);
  const [error, setError] = useState('');
  const wrapRef = useRef(null);
  const maxDate = toYmd(startOfToday());

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function openCustom() {
    setFrom(period.fromYmd);
    setTo(period.toYmd);
    setError('');
    setOpen(true);
  }

  function pickMode(key) {
    if (key === 'custom') {
      openCustom();
      return;
    }
    setOpen(false);
    onMode(key);
  }

  function apply(f = from, t = to) {
    if (!f || !t) return setError('Pick both a start and an end date.');
    if (f > t) return setError('The start date must be on or before the end date.');
    if (t > maxDate) return setError('The end date cannot be in the future.');
    const span = (new Date(t) - new Date(f)) / 86400000;
    if (span > 1095) return setError('Please keep the range within 3 years.');
    setError('');
    setOpen(false);
    return onCustom(f, t);
  }

  const next = canGoNext(period);

  return (
    <div className="flex flex-wrap items-center gap-2" ref={wrapRef}>
      <div className="relative">
        <div role="group" aria-label="Dashboard period" className="inline-flex rounded-full border border-stone-200 bg-white p-0.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          {PERIOD_MODES.map((m) => {
            const active = period.mode === m.key;
            return (
              <button
                key={m.key}
                type="button"
                aria-pressed={active}
                onClick={() => pickMode(m.key)}
                className={`h-8 rounded-full px-3 text-[13px] font-medium transition-colors sm:px-3.5 ${
                  active ? 'bg-forest text-white shadow-sm' : 'text-slate-600 hover:bg-stone-100 hover:text-forest'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {open && (
          <div className="absolute left-0 top-full z-30 mt-2 w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-stone-200 bg-white p-4 shadow-[0_12px_32px_rgba(16,24,40,0.12)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Quick ranges</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {customPresets().map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => apply(p.from, p.to)}
                  className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-lime-300 hover:bg-lime-100 hover:text-forest"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-500">
                From
                <input type="date" value={from} max={maxDate} onChange={(e) => { setFrom(e.target.value); setError(''); }} className={`${dateInput} mt-1`} />
              </label>
              <label className="block text-xs font-medium text-slate-500">
                To
                <input type="date" value={to} max={maxDate} onChange={(e) => { setTo(e.target.value); setError(''); }} className={`${dateInput} mt-1`} />
              </label>
            </div>
            {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-lg px-3 text-xs font-medium text-slate-500 transition-colors hover:bg-stone-100">
                Cancel
              </button>
              <button type="button" onClick={() => apply()} className="h-8 rounded-lg bg-forest px-3.5 text-xs font-medium text-white transition-colors hover:bg-forest-900">
                Apply
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="inline-flex h-9 items-center rounded-full border border-stone-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <button
          type="button"
          onClick={() => onShift(-1)}
          aria-label="Previous period"
          className="flex size-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-stone-100 hover:text-forest"
        >
          <ChevronLeft className="size-4" />
        </button>
        <button
          type="button"
          onClick={period.mode === 'custom' ? openCustom : undefined}
          className={`flex items-center gap-1.5 px-1 text-[13px] font-medium text-slate-800 ${period.mode === 'custom' ? 'cursor-pointer hover:text-forest' : 'cursor-default'}`}
        >
          <CalendarDays className={`size-3.5 text-forest ${busy ? 'animate-pulse' : ''}`} />
          <span className="whitespace-nowrap tabular-nums">{period.label}</span>
        </button>
        <button
          type="button"
          onClick={() => onShift(1)}
          disabled={!next}
          aria-label="Next period"
          className="flex size-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-stone-100 hover:text-forest disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-500"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      {!period.isCurrent && (
        <button
          type="button"
          onClick={onToday}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-lime-100 px-2.5 text-xs font-medium text-forest transition-colors hover:bg-lime-200"
        >
          <RotateCcw className="size-3" /> {RESET_LABEL[period.mode] || 'This month'}
        </button>
      )}
    </div>
  );
}
