import { Check, Loader2, X } from 'lucide-react';

const TAP = '[-webkit-tap-highlight-color:transparent] touch-manipulation';

// "Eating / Not eating" switch used on the dashboard lunch card and the lunch page.
export default function LunchToggle({ attending, disabled, busy, onChange }) {
  const base = `flex-1 h-10 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:cursor-not-allowed ${TAP}`;
  return (
    <div className="flex gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => !attending && onChange(true)}
        className={`${base} ${attending ? 'bg-forest text-white shadow-sm' : 'text-slate-500 active:bg-white'} ${disabled && !attending ? 'opacity-50' : ''}`}
      >
        {busy && !attending ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Eating
      </button>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => attending && onChange(false)}
        className={`${base} ${!attending ? 'bg-white text-rose-600 shadow-sm border border-stone-200' : 'text-slate-500 active:bg-white'} ${disabled && attending ? 'opacity-50' : ''}`}
      >
        {busy && attending ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />} Not eating
      </button>
    </div>
  );
}
