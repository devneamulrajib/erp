import React from 'react';

const STYLES = {
  active: { className: 'bg-emerald-50 text-emerald-800 border-emerald-200/70', label: 'Active' },
  matured: { className: 'bg-lime-100 text-[#0d5965] border-lime-200', label: 'Matured' },
  completed: { className: 'bg-lime-100 text-[#0d5965] border-lime-200', label: 'Completed' },
  paid: { className: 'bg-lime-100 text-[#0d5965] border-lime-200', label: 'Paid' },
  fully_returned: { className: 'bg-stone-100 text-stone-700 border-stone-200', label: 'Fully returned' },
  partially_returned: { className: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Partially returned' },
  pending: { className: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Pending' },
  due_soon: { className: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Due soon' },
  scheduled: { className: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Scheduled' },
  upcoming: { className: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Upcoming' },
  overdue: { className: 'bg-rose-50 text-rose-700 border-rose-200', label: 'Overdue' },
  cancelled: { className: 'bg-stone-100 text-stone-500 border-stone-200', label: 'Cancelled' },
};

const StatusChip = ({ status = 'active' }) => {
  const s = String(status || 'active').toLowerCase();
  const preset = STYLES[s];
  const styles = preset?.className || 'bg-stone-100 text-stone-600 border-stone-200';
  const label = preset?.label || s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${styles}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
};

export default StatusChip;
