import { Link } from 'react-router-dom';

export const STATUSES = ['New Lead', 'Follow Up', 'Visit', 'Booking Completed', 'Junk Lead'];
export const TYPES = ['Buyer', 'Seller', 'Tenant', 'Landlord', 'Investor'];
export const PURPOSES = ['Invest', 'Living', 'Rent'];
export const SOURCES = ['Referral', 'Walk-in', 'Website', 'Facebook', 'Call Center', 'Agent Network', 'Other'];
export const PROPERTY_TYPES = ['Apartment', 'Villa', 'Plot/Land', 'Commercial', 'Office Space', 'Townhouse'];
export const PRIORITIES = ['High', 'Medium', 'Low'];
export const CALL_OUTCOMES = ['Answered', 'Busy', 'No Answer', 'Switched Off', 'Wrong Number'];
export const CALL_METHODS = ['Call', 'WhatsApp'];
export const LEAD_STATUSES = ['Interested', 'Not Interested', 'Followup', 'Dropped'];

const STATUS_CLASS = {
  'New Lead': 'bg-sky-50 text-sky-800',
  'Follow Up': 'bg-amber-50 text-amber-800',
  Visit: 'bg-indigo-50 text-indigo-800',
  'Booking Completed': 'bg-emerald-50 text-emerald-800',
  'Junk Lead': 'bg-rose-50 text-rose-700',
};

export function errText(err, fallback) {
  return err?.response?.data?.message || fallback;
}

export function StatusPill({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[status] || 'bg-stone-100 text-slate-600'}`}>
      {status || '—'}
    </span>
  );
}

export function money(v) {
  if (v == null || v === '') return '—';
  return `\u09f3${Number(v).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
}

export function LoadingBlock() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="h-16 animate-pulse rounded-2xl bg-stone-100" />
      <div className="h-16 animate-pulse rounded-2xl bg-stone-100" />
      <div className="h-40 animate-pulse rounded-2xl bg-stone-100" />
    </div>
  );
}

export function ClientLink({ id, name, code }) {
  return (
    <Link to={`/crm/clients/${id}`} className="font-semibold text-slate-900 hover:text-petrol-800">
      {name}
      {code ? <span className="ml-1 font-normal text-slate-400">{code}</span> : null}
    </Link>
  );
}
