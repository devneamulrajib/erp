import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, X } from 'lucide-react';
import { amountLabel, copyQuote, money, rateLabel } from '../../utils/sellInventory';

function appHeaderOffset() {
  if (typeof document === 'undefined') return 0;
  const header = document.querySelector('[data-app-header]');
  if (!header) return 0;
  const bottom = header.getBoundingClientRect().bottom;
  return bottom > 0 ? Math.round(bottom) : 0;
}

function Spec({ label, value }) {
  if (value == null || value === '' || value === false) return null;
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 border-b border-[#E2E8F0] py-2.5 last:border-b-0">
      <dt className="text-[12px] text-[#94A3B8]">{label}</dt>
      <dd className="text-[13px] font-medium tabular-nums text-[#0F172A]">{value}</dd>
    </div>
  );
}

export default function UnitDrawer({ item, onClose, onHold, holding }) {
  const [copied, setCopied] = useState(false);
  const [top, setTop] = useState(0);
  const land = item?.type === 'land';

  useEffect(() => {
    if (!item) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const measure = () => setTop(appHeaderOffset());
    measure();
    const header = document.querySelector('[data-app-header]');
    const observer = header && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (header && observer) observer.observe(header);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [item, onClose]);

  useEffect(() => { setCopied(false); }, [item?.id]);

  if (!item) return null;

  const onCopy = async () => {
    await copyQuote(item);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const layout = [
    item.bedroom ? `${item.bedroom} bed` : '',
    item.bathroom ? `${item.bathroom} bath` : '',
    item.balcony ? `${item.balcony} balcony` : '',
  ].filter(Boolean).join(' · ');

  const building = item.block
    ? (item.kind === 'plot' ? item.block : String(item.block).replace(/^block\s+/i, ''))
    : item.projectCode;

  const subtitle = [item.projectName, item.projectCode, item.location].filter(Boolean).join(' · ');

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex justify-end" style={{ top }}>
      <button
        type="button"
        className="absolute inset-0 bg-[#0F172A]/25 backdrop-blur-[2px]"
        aria-label="Close unit details"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-[#E2E8F0] bg-white shadow-[-12px_0_32px_rgba(15,23,42,0.08)]">
        <header className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[12px] font-medium text-[#475569]">
              <span className={`size-1.5 rounded-full ${land ? 'bg-[#D97706]' : 'bg-[#10B981]'}`} />
              {land ? 'Available Land' : 'Available Flat'}
            </p>
            <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-[#0F172A]">{item.label}</h3>
            <p className="mt-1 truncate text-[13px] text-[#475569]">{subtitle || '—'}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[#94A3B8] transition hover:bg-[#F8FAFC] hover:text-[#0F172A]"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-5">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3.5">
            <p className="text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-[#0F172A]">
              {amountLabel(item)}
            </p>
            <p className="mt-0.5 text-[13px] tabular-nums text-[#475569]">
              {rateLabel(item) || (item.sizeLabel || 'Asking price')}
            </p>
          </div>

          <dl className="mt-5">
            <Spec label={item.kind === 'plot' ? 'Road' : 'Floor'} value={item.floorLabel} />
            <Spec label="Size" value={item.sizeLabel} />
            <Spec label={land ? 'Block / sector' : 'Building'} value={building} />
            <Spec label="Location" value={item.location} />
            <Spec label={land ? 'Plot / land' : 'Unit no.'} value={item.flatLandNo || item.label} />
            <Spec label="Facing" value={item.facing} />
            <Spec label="Rooms" value={layout} />
            <Spec label="Parking" value={item.parking} />
            <Spec label="Parking cost" value={item.parkingCost ? money(item.parkingCost) : ''} />
            <Spec label="Utility" value={item.utilityCharge ? money(item.utilityCharge) : ''} />
            <Spec label="Land cost" value={item.cost ? money(item.cost) : ''} />
            <Spec label="Drawing" value={item.drawing} />
            <Spec label="Dining" value={item.dining} />
            <Spec label="Kitchen" value={item.kitchen} />
            <Spec label="Basement" value={item.basement} />
            <Spec label="Corner plot" value={item.isCorner ? 'Yes' : ''} />
            <Spec label="Status" value={item.soldStatus} />
          </dl>

          {item.amenities ? (
            <div className="mt-5">
              <p className="text-[12px] text-[#94A3B8]">Amenities</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#475569]">{item.amenities}</p>
            </div>
          ) : null}
          {item.description ? (
            <div className="mt-4">
              <p className="text-[12px] text-[#94A3B8]">Notes</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#475569]">{item.description}</p>
            </div>
          ) : null}
        </div>

        <footer className="space-y-2 border-t border-[#E2E8F0] bg-white px-5 py-4">
          <Link
            to={item.sellHref}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0F766E] text-[13px] font-semibold text-white transition hover:bg-[#0D5F59]"
          >
            {land ? 'Sell this land' : 'Sell this flat'}
          </Link>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#0F172A] transition hover:bg-[#F8FAFC]"
              onClick={onCopy}
            >
              {copied ? <Check className="size-3.5 text-[#0F766E]" /> : <Copy className="size-3.5 text-[#94A3B8]" />}
              {copied ? 'Copied' : 'Copy quote'}
            </button>
            {item.holdable ? (
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#0F172A] transition hover:bg-[#F8FAFC] disabled:opacity-60"
                onClick={() => onHold(item)}
                disabled={holding}
              >
                Hold unit
              </button>
            ) : (
              <Link
                to="/inventory-module/flat"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#0F172A] transition hover:bg-[#F8FAFC]"
              >
                Manage plots
              </Link>
            )}
          </div>
        </footer>
      </aside>
    </div>
  );
}
