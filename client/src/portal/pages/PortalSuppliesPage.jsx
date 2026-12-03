import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Minus, PackageOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';
import PortalLayout from '../components/PortalLayout';
import { cancelSupplyRequest, createSupplyRequest, getSupplyRequests } from '../api/portalEmployee';

const TAP = '[-webkit-tap-highlight-color:transparent] touch-manipulation';
const STATUS_CLS = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Approved: 'bg-sky-50 text-sky-700 border-sky-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
  Cancelled: 'bg-slate-50 text-slate-500 border-slate-200',
};
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const todayISO = () => new Date().toLocaleDateString('en-CA');

function Qty({ value, onChange }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => onChange(value - 1)} aria-label="Less" className={`w-8 h-8 rounded-lg border border-stone-200 bg-white flex items-center justify-center text-slate-600 ${TAP}`}><Minus size={14} /></button>
      <span className="w-8 text-center text-sm font-semibold tabular-nums">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} aria-label="More" className={`w-8 h-8 rounded-lg border border-stone-200 bg-white flex items-center justify-center text-slate-600 ${TAP}`}><Plus size={14} /></button>
    </div>
  );
}

export default function PortalSuppliesPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [cart, setCart] = useState([]); // [{ name, qty, unit }]
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState('');
  const [cancelling, setCancelling] = useState(null);

  const load = () => {
    setLoading(true);
    setLoadError('');
    getSupplyRequests()
      .then(setData)
      .catch((err) => setLoadError(err?.response?.data?.message || 'Could not load office supplies.'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const inCart = useMemo(() => Object.fromEntries(cart.map((c) => [c.name.toLowerCase(), c])), [cart]);

  const toggle = (item) => {
    setFormError('');
    setCart((c) => (inCart[item.name.toLowerCase()] ? c.filter((x) => x.name !== item.name) : [...c, { name: item.name, unit: item.unit, qty: 1 }]));
  };
  const setQty = (name, qty) => setCart((c) => (qty < 1 ? c.filter((x) => x.name !== name) : c.map((x) => (x.name === name ? { ...x, qty: Math.min(qty, 999) } : x))));
  const addOther = () => {
    const name = other.trim();
    if (!name) return;
    if (!inCart[name.toLowerCase()]) setCart((c) => [...c, { name, unit: 'pcs', qty: 1 }]);
    setOther('');
    setFormError('');
  };

  async function submit() {
    setDone('');
    if (cart.length === 0) {
      setFormError('Pick at least one item.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await createSupplyRequest({ items: cart, note, neededBy: neededBy || null });
      setCart([]);
      setNote('');
      setNeededBy('');
      setDone('Request sent. You will get a notification when it is approved.');
      load();
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Could not send the request.');
    } finally {
      setSaving(false);
    }
  }

  async function cancel(id) {
    if (!window.confirm('Cancel this request?')) return;
    setCancelling(id);
    try {
      await cancelSupplyRequest(id);
      load();
    } catch (err) {
      window.alert(err?.response?.data?.message || 'Could not cancel.');
    } finally {
      setCancelling(null);
    }
  }

  return (
    <PortalLayout>
      <div className="mb-5">
        <h1 className="text-xl font-bold text-slate-900">Office supplies</h1>
        <p className="text-sm text-slate-500">Need tissue, a pen or a notebook? Pick what you need and send it to admin.</p>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-100 text-red-700 text-sm rounded-xl px-4 py-3 mb-5">
          <span className="flex items-center gap-2"><AlertCircle size={15} /> {loadError}</span>
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold py-2"><RefreshCw size={13} /> Retry</button>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-5 items-start">
        <div className="md:col-span-3 space-y-4">
          <section className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
              <span className="w-6 h-6 rounded-full bg-forest text-lime-200 text-xs flex items-center justify-center">1</span> What do you need?
            </p>
            <div className="flex flex-wrap gap-2">
              {(data?.catalog || []).map((item) => {
                const on = !!inCart[item.name.toLowerCase()];
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => toggle(item)}
                    className={`rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${TAP} ${on ? 'border-forest bg-forest text-white' : 'border-stone-200 bg-white text-slate-700 active:bg-stone-50'}`}
                  >
                    {item.name}
                  </button>
                );
              })}
              {loading && !data && <span className="text-sm text-slate-400">Loading…</span>}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                value={other}
                onChange={(e) => setOther(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOther(); } }}
                placeholder="Something else? Type it here"
                maxLength={80}
                className="h-10 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-sm outline-none focus:border-forest/50 focus:ring-4 focus:ring-forest/10"
              />
              <button type="button" onClick={addOther} className={`h-10 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-semibold text-slate-700 ${TAP}`}>Add</button>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5" data-field="items">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
              <span className="w-6 h-6 rounded-full bg-forest text-lime-200 text-xs flex items-center justify-center">2</span> How many?
            </p>
            {cart.length === 0 ? (
              <p className="text-sm text-slate-400">Your picked items will show here.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {cart.map((c) => (
                  <li key={c.name} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{c.name}</p>
                      <p className="text-[11px] text-slate-400">{c.unit}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Qty value={c.qty} onChange={(q) => setQty(c.name, q)} />
                      <button type="button" onClick={() => setQty(c.name, 0)} aria-label="Remove" className={`w-8 h-8 rounded-lg text-slate-400 flex items-center justify-center ${TAP}`}><Trash2 size={14} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
              <span className="w-6 h-6 rounded-full bg-forest text-lime-200 text-xs flex items-center justify-center">3</span> Details <span className="text-xs font-normal text-slate-400">(optional)</span>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500">Needed by</span>
                <input type="date" min={todayISO()} value={neededBy} onChange={(e) => setNeededBy(e.target.value)} className="h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-sm outline-none focus:border-forest/50" />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-xs font-medium text-slate-500">Note for admin</span>
                <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="e.g. blue pens please" className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-forest/50" />
              </label>
            </div>
          </section>

          {formError && <p className="text-sm font-medium text-rose-600">{formError}</p>}
          {done && <p className="flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 size={16} /> {done}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className={`w-full h-12 rounded-xl bg-forest text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 ${TAP}`}
          >
            {saving && <Loader2 size={16} className="animate-spin" />}
            Send request{cart.length ? ` (${cart.length} item${cart.length === 1 ? '' : 's'})` : ''}
          </button>
        </div>

        <div className="md:col-span-2">
          <p className="text-base font-semibold text-slate-900 mb-2.5">My supply requests</p>
          {(data?.requests || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center">
              <PackageOpen size={22} className="mx-auto text-slate-300" />
              <p className="mt-2 text-sm text-slate-400">No requests yet.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.requests.map((r) => (
                <div key={r.id} className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-400">#{r.id} · {fmtDate(r.createdAt)}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLS[r.status] || STATUS_CLS.Cancelled}`}>{r.status}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-slate-800">{r.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}</p>
                  {r.neededBy && <p className="mt-1 text-xs text-slate-500">Needed by {fmtDate(r.neededBy)}</p>}
                  {r.adminNote && <p className="mt-1 text-xs text-slate-500">Admin: {r.adminNote}</p>}
                  {r.status === 'Pending' && (
                    <button type="button" onClick={() => cancel(r.id)} disabled={cancelling === r.id} className="mt-2 text-xs font-semibold text-rose-600 disabled:opacity-60">
                      {cancelling === r.id ? 'Cancelling…' : 'Cancel request'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalLayout>
  );
}
