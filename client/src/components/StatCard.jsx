// Design-system KPI tile. colorFrom/colorTo are kept for old callers; the
// colour now shows only as a small accent bar so every card looks the same.
export default function StatCard({ label, value, colorFrom }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full" style={{ background: colorFrom || 'var(--color-petrol-600)' }} />
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-950 tabular-nums">{value}</div>
    </div>
  );
}
