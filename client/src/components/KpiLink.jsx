// Clickable KPI used on Projects and Sell. A small bar or ring sits in the
// box. Hover lifts it, and the keyboard focus ring matches the rest of the app.
import { Link } from 'react-router-dom';

const TONE = {
  forest: { icon: 'bg-petrol-50 text-petrol-700 ring-petrol-100', bar: '#0d5965' },
  lime: { icon: 'bg-saffron-50 text-saffron-700 ring-saffron-100', bar: '#d67c08' },
  amber: { icon: 'bg-amber-50 text-amber-700 ring-amber-100', bar: '#d97706' },
  slate: { icon: 'bg-slate-50 text-slate-600 ring-slate-200', bar: '#5f6979' },
  rose: { icon: 'bg-rose-50 text-rose-700 ring-rose-100', bar: '#e11d48' },
};

export function MiniBar({ value = 0, total = 0, color = '#0d5965' }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (Number(value) / Number(total)) * 100)) : 0;
  return (
    <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-stone-100" aria-hidden>
      <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </span>
  );
}

export function MiniRing({ value = 0, total = 0, color = '#0d5965' }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (Number(value) / Number(total)) * 100)) : 0;
  return (
    <span
      className="grid size-11 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(${color} ${pct}%, #e2e5ea 0)` }}
      aria-hidden
    >
      <span className="size-7 rounded-full bg-white" />
    </span>
  );
}

export default function KpiLink({
  to,
  label,
  value,
  hint,
  icon: Icon,
  tone = 'forest',
  loading,
  bar,
  ring,
  onClick,
}) {
  const t = TONE[tone] || TONE.forest;
  const className = 'group block rounded-2xl border border-stone-200/80 bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition duration-150 hover:-translate-y-0.5 hover:border-petrol-400 hover:shadow-[0_10px_28px_rgba(15,61,51,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600';
  const body = (
    <>
      <div className="flex items-start gap-3">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${t.icon}`}>
          {Icon && <Icon className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-slate-500 group-hover:text-slate-800">{label}</p>
          {loading ? (
            <span className="mt-1.5 block h-7 w-24 animate-pulse rounded bg-stone-100" />
          ) : (
            <p className="mt-0.5 truncate text-[22px] font-semibold leading-tight tabular-nums tracking-tight text-slate-950 group-hover:font-bold">{value}</p>
          )}
          {hint && !loading && <p className="mt-0.5 line-clamp-2 text-xs text-slate-400 group-hover:text-slate-500">{hint}</p>}
        </div>
        {!loading && ring}
      </div>
      {!loading && bar}
    </>
  );
  if (onClick && !to) {
    return (
      <button type="button" onClick={onClick} className={`${className} w-full`}>
        {body}
      </button>
    );
  }
  return (
    <Link to={to || '#'} className={className}>
      {body}
    </Link>
  );
}

export { TONE as KPI_TONE };
