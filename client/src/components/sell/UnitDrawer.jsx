import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, Check, Copy, Landmark, MapPin, PauseCircle, X,
} from 'lucide-react';
import { btnOutline, btnPrimary } from '../inventory/AdjustmentKit';
import { amountLabel, compactMoney, money, quoteText, rateLabel } from '../../utils/sellInventory';

function SpecChip({ label, value, tone = 'slate' }) {
  if (value == null || value === '') return null;
  const tones = {
    slate: 'bg-white/15 text-white ring-white/20',
    light: 'bg-white text-slate-800 ring-slate-200',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${tones[tone]}`}>
      <span className="opacity-70">{label}</span>
      <span>{value}</span>
    </span>
  );
}

function Detail({ label, value }) {
  if (value == null || value === '' || value === false) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-slate-800">{value}</p>
    </div>
  );
}

export default function UnitDrawer({ item, onClose, onHold, holding }) {
  const [copied, setCopied] = useState(false);
  const land = item?.type === 'land';
  const header = land
    ? 'linear-gradient(135deg, #b45309 0%, #d97706 42%, #0c855d 100%)'
    : 'linear-gradient(135deg, #0f6e7c 0%, #0d5965 50%, #0b6a4c 100%)';

  useEffect(() => {
    if (!item) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [item, onClose]);

  useEffect(() => { setCopied(false); }, [item?.id]);

  if (!item) return null;

  const copyQuote = async () => {
    const text = quoteText(item);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const layout = [
    item.bedroom ? `${item.bedroom} bed` : '',
    item.bathroom ? `${item.bathroom} bath` : '',
    item.balcony ? `${item.balcony} balcony` : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]" aria-label="Close unit details" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl">
        <div className="relative overflow-hidden px-5 pb-5 pt-4 text-white" style={{ background: header }}>
          <div className="pointer-events-none absolute -right-6 -top-8 opacity-20">
            {land ? <Landmark className="size-36" /> : <Building2 className="size-36" />}
          </div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">
                {land ? 'Land / plot' : 'Available flat'}
              </p>
              <h3 className="mt-1 text-2xl font-semibold tracking-tight text-white">{item.label}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-white/85">
                <MapPin className="size-3.5" />
                {[item.projectName, item.location].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
            <button type="button" onClick={onClose} className="rounded-lg bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <SpecChip label="Size" value={item.sizeLabel} />
            <SpecChip label="Rate" value={rateLabel(item)} />
            <SpecChip label="Price" value={item.price ? compactMoney(item.price) : (item.cost ? compactMoney(item.cost) : '')} />
            {item.floorLabel ? <SpecChip label={item.kind === 'plot' ? 'Road' : 'Floor'} value={item.floorLabel.replace(/^(Floor|Road)\s+/i, '')} /> : null}
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Asking price</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{amountLabel(item)}</p>
            <p className="mt-1 text-sm text-slate-500">
              {[rateLabel(item), item.sizeLabel, item.price ? compactMoney(item.price) : item.costCompact].filter(Boolean).join(' · ')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Detail label="Project" value={item.projectName} />
            <Detail label="Building / block" value={item.block ? (item.kind === 'plot' ? item.block : `Block ${String(item.block).replace(/^block\s+/i, '')}`) : item.projectCode} />
            <Detail label={item.kind === 'plot' ? 'Road' : 'Floor'} value={item.floorLabel} />
            <Detail label={land ? 'Plot / land' : 'Unit no.'} value={item.flatLandNo || item.label} />
            <Detail label="Location" value={item.location} />
            <Detail label="Facing" value={item.facing} />
            <Detail label="Layout" value={layout} />
            <Detail label="Parking" value={item.parking} />
            <Detail label="Parking cost" value={item.parkingCost ? money(item.parkingCost) : ''} />
            <Detail label="Utility" value={item.utilityCharge ? money(item.utilityCharge) : ''} />
            <Detail label="Land cost" value={item.cost ? money(item.cost) : ''} />
            <Detail label="Drawing" value={item.drawing} />
            <Detail label="Dining" value={item.dining} />
            <Detail label="Kitchen" value={item.kitchen} />
            <Detail label="Basement" value={item.basement} />
            <Detail label="Corner plot" value={item.isCorner ? 'Yes' : ''} />
            <Detail label="Sold status" value={item.soldStatus} />
          </div>

          {item.amenities ? (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Amenities</p>
              <p className="mt-1 text-sm text-slate-700">{item.amenities}</p>
            </div>
          ) : null}
          {item.description ? (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Notes</p>
              <p className="mt-1 text-sm text-slate-700">{item.description}</p>
            </div>
          ) : null}
        </div>

        <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <Link to={item.sellHref} className={`${btnPrimary} h-11 w-full`}>
            {item.sellLabel || (land ? 'Sell land' : 'Sell flat')}
          </Link>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${btnOutline} h-10`} onClick={copyQuote}>
              {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
              {copied ? 'Copied' : 'Copy quote'}
            </button>
            {item.holdable ? (
              <button type="button" className={`${btnOutline} h-10`} onClick={() => onHold(item)} disabled={holding}>
                <PauseCircle className="size-4" />
                Hold / Reserve
              </button>
            ) : (
              <Link to="/inventory-module/flat" className={`${btnOutline} h-10`}>Manage flats & plots</Link>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
