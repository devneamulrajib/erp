import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

// items: [{ label, to? }] — the last item (current page) should omit `to`
export default function Breadcrumb({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 py-3 text-xs font-medium text-slate-500">
      {items.map((item, i) => (
        <span key={i} className="flex items-center gap-2">
          {item.to ? (
            <Link to={item.to} className="text-slate-500 transition hover:text-petrol-700">{item.label}</Link>
          ) : (
            <span className="text-slate-900">{item.label}</span>
          )}
          {i < items.length - 1 && <ChevronRight size={13} className="text-slate-300" />}
        </span>
      ))}
    </div>
  );
}