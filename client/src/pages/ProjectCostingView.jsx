// client/src/pages/ProjectCostingView.jsx
// "Detailed costing" tab of Project P&L. Line-level cost of one project from
// GET /api/projects/:id/costing (server/utils/projectCosting.js): material lines
// from purchases and supplier bills, contractor and labour bill lines, field cash
// (fund requisitions with their payments) and other expenses / payment vouchers.
// The total always equals "Cost to build" on the P&L tab for the same period.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Download, Hammer, Layers, Package, RefreshCw, Ruler, Search, Truck } from 'lucide-react';
import api from '../api/axios';
import { Skeleton } from '../components/dashboard/DashboardKit';

const money = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
const money2 = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
const qtyFmt = (v) => (v == null ? '' : Number(v).toLocaleString('en-BD', { maximumFractionDigits: 3 }));
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '\u2014');
const pct = (v, total) => (total ? `${((v / total) * 100).toFixed(1)}%` : '\u2014');

const cardBase = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const inputClass =
  'h-9 rounded-lg border border-stone-200 bg-white px-3 text-sm text-slate-700 outline-none transition-colors focus:border-forest/50';
const th = 'px-3 py-2.5 font-medium';
const td = 'px-3 py-2.5';

const CATEGORY_ORDER = ['material', 'contractor', 'labour', 'site', 'other'];
const CATEGORY_COLORS = { material: '#0d5965', contractor: '#1a8291', labour: '#f29a0f', site: '#f59e0b', other: '#838c9a' };
const CATEGORY_HINT = {
  material: 'Purchases and supplier bills, item by item',
  contractor: 'Contractor bills and contractor / service expenses recorded on this project',
  labour: 'Labour bills and site labour expenses recorded on this project',
  site: 'Paid fund requisitions (field cash) and field cash expenses',
  other: 'Other expenses and payments. The name is what it was for, and “paid from” is the account the money left.',
};

const sum = (list) => list.reduce((s, l) => s + (Number(l.amount) || 0), 0);
const groupBy = (list, fn) => {
  const map = new Map();
  list.forEach((l) => {
    const k = fn(l);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(l);
  });
  return map;
};

export default function ProjectCostingView({ projectId, from, to, reloadKey, canGo, navigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [party, setParty] = useState('');
  const [open, setOpen] = useState({});
  const [openRows, setOpenRows] = useState({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .get(`/projects/${projectId}/costing`, { params: { ...(from ? { from } : {}), ...(to ? { to } : {}) } })
      .then((r) => !cancelled && setData(r.data))
      .catch((e) => !cancelled && setError(e.response?.data?.message || 'Unable to load detailed costing.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [projectId, from, to, reloadKey, retry]);

  const docs = useMemo(() => Object.fromEntries((data?.docs || []).map((d) => [d.key, d])), [data]);
  const parties = useMemo(
    () => [...new Set((data?.lines || []).filter((l) => !category || l.category === category).map((l) => l.party).filter(Boolean))].sort(),
    [data, category]
  );
  const lines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.lines || []).filter(
      (l) =>
        (!category || l.category === category) &&
        (!party || l.party === party) &&
        (!q || [l.item, l.itemCode, l.description, l.ref, l.party, l.subcategory, l.source].some((v) => String(v || '').toLowerCase().includes(q)))
    );
  }, [data, search, category, party]);

  if (error) {
    return (
      <div className={`${cardBase} flex flex-col items-center px-6 py-14 text-center`}>
        <AlertTriangle className="size-8 text-rose-500" />
        <p className="mt-3 text-sm font-medium text-slate-800">{error}</p>
        <button type="button" onClick={() => setRetry((k) => k + 1)} className={`${btnOutline} mt-4`}>
          <RefreshCw className="size-4" /> Try again
        </button>
      </div>
    );
  }
  if (loading && !data) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading detailed costing">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }
  if (!data) return null;

  const labels = data.categories || {};
  const m = data.metrics || {};
  const total = sum(lines);
  const filtered = Boolean(search || category || party);
  const byCat = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, lines.filter((l) => l.category === c)]));
  const isOpen = (key, fallback) => (open[key] == null ? fallback : open[key]);
  const toggle = (key, fallback) => setOpen((o) => ({ ...o, [key]: !isOpen(key, fallback) }));
  const rowOpen = (key) => Boolean(openRows[key]);
  const toggleRow = (key) => setOpenRows((o) => ({ ...o, [key]: !o[key] }));
  const allKeys = [...CATEGORY_ORDER.map((c) => `sec-${c}`), ...CATEGORY_ORDER.map((c) => `sum-${c}`)];
  const anyClosed = allKeys.some((k) => !isOpen(k, k.startsWith('sec-') && byCat[k.slice(4)]?.length > 0));
  const setAll = (value) => {
    setOpen(Object.fromEntries(allKeys.map((k) => [k, value])));
    setOpenRows(value ? Object.fromEntries((data.docs || []).map((d) => [d.key, true]).concat(groupKeys(lines).map((k) => [k, true]))) : {});
  };
  const goLink = (link) => link && canGo(link) && navigate(link);

  function exportCsv() {
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Project', data.project.name],
      ['Period', from || to ? `${from || 'start'} to ${to || 'today'}` : 'All time'],
      ['Filters', [category && labels[category], party, search && `"${search}"`].filter(Boolean).join(' / ') || 'None'],
      ['Total of lines', total],
      [],
      ['Date', 'Category', 'Subcategory / head', 'Source', 'Reference', 'Supplier / party', 'Item code', 'Item', 'Description', 'Qty', 'Unit', 'Rate', 'Amount', 'Adjustment'],
      ...lines.map((l) => [
        l.date ? l.date.slice(0, 10) : '', labels[l.category] || l.category, l.subcategory, l.source, l.ref, l.party, l.itemCode, l.item, l.description,
        l.qty ?? '', l.unit, l.rate ?? '', l.amount, l.isAdjustment ? 'yes' : '',
      ]),
    ];
    const csv = rows.map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-costing-${data.project.code || data.project.id}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const RefCell = ({ l }) =>
    l.link && canGo(l.link) ? (
      <button type="button" onClick={() => goLink(l.link)} className="font-medium text-forest hover:underline">
        {l.ref}
      </button>
    ) : (
      <span className="font-medium text-slate-700">{l.ref}</span>
    );

  // ---- material summaries ----
  const material = byCat.material;
  const materialItems = [...groupBy(material.filter((l) => !l.isAdjustment), (l) => `${(l.item || '').toLowerCase()}|${(l.unit || '').toLowerCase()}`).values()]
    .map((g) => {
      const qty = g.reduce((s, l) => s + (Number(l.qty) || 0), 0);
      const amount = sum(g);
      return { key: `${g[0].item}|${g[0].unit}`, item: g[0].item, code: g[0].itemCode, unit: g[0].unit, subcategory: g[0].subcategory, qty, amount, avg: qty ? amount / qty : null, count: g.length, suppliers: [...new Set(g.map((l) => l.party).filter(Boolean))] };
    })
    .sort((a, b) => b.amount - a.amount);
  const materialAdj = sum(material.filter((l) => l.isAdjustment));
  const materialSuppliers = [...groupBy(material, (l) => l.party || 'Unknown supplier').entries()]
    .map(([name, g]) => ({ name, amount: sum(g), docs: new Set(g.map((l) => l.docKey)).size, items: new Set(g.filter((l) => !l.isAdjustment).map((l) => l.item)).size }))
    .sort((a, b) => b.amount - a.amount);

  return (
    <div className="space-y-6">
      {/* ===== toolbar ===== */}
      <section className={`${cardBase} flex flex-col gap-3 px-5 py-4 print:hidden lg:flex-row lg:items-center lg:justify-between`}>
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item, supplier, reference, description"
              className={`${inputClass} w-full pl-9`}
              aria-label="Search cost lines"
            />
          </label>
          <select value={category} onChange={(e) => { setCategory(e.target.value); setParty(''); }} className={inputClass} aria-label="Category">
            <option value="">All categories</option>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>{labels[c] || c}</option>
            ))}
          </select>
          <select value={party} onChange={(e) => setParty(e.target.value)} className={`${inputClass} max-w-[220px]`} aria-label="Supplier or party">
            <option value="">All suppliers / parties</option>
            {parties.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          {filtered && (
            <button type="button" className={btnOutline} onClick={() => { setSearch(''); setCategory(''); setParty(''); }}>
              Clear filters
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={btnOutline} onClick={() => setAll(anyClosed)}>
            {anyClosed ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />} {anyClosed ? 'Expand all' : 'Collapse all'}
          </button>
          <button type="button" className={btnOutline} onClick={exportCsv} disabled={!lines.length}>
            <Download className="size-4" /> Export lines
          </button>
        </div>
      </section>

      {/* ===== headline numbers ===== */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat icon={Hammer} label={filtered ? 'Cost of matching lines' : 'Total invested'} value={money(total)} sub={filtered ? `of ${money(data.totalCost)} total` : `${lines.length} cost lines \u00b7 ${data.docs.length + byCat.other.length} documents`} />
        <Stat icon={Package} label="Material" value={money(sum(material))} sub={`${materialItems.length} items \u00b7 ${materialSuppliers.length} suppliers`} />
        <Stat
          icon={Ruler}
          label="Cost per sqft"
          value={m.totalSqft ? money2(total / m.totalSqft) : '\u2014'}
          sub={m.totalSqft ? `${qtyFmt(m.totalSqft)} sqft across ${m.units} units` : 'Add flats with a size to see this'}
        />
        <Stat
          icon={Layers}
          label="Cost per unit"
          value={m.units ? money(total / m.units) : '\u2014'}
          sub={m.units ? `${m.units} flats / units${m.budget ? ` \u00b7 budget used ${pct(data.totalCost, m.budget)}` : ''}` : m.budget ? `Budget ${money(m.budget)} \u00b7 ${pct(data.totalCost, m.budget)} used` : 'No flats / units yet'}
        />
      </div>

      {/* ===== cost summary ===== */}
      <section className={`${cardBase} break-inside-avoid`}>
        <Header title="Cost summary" subtitle="By category and subcategory · click a category to see its breakdown" />
        <div className="overflow-x-auto pb-2">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-y border-stone-100 bg-stone-50/60 text-left text-xs text-slate-500">
                <th className={`${th} pl-6`}>Category / subcategory</th>
                <th className={`${th} text-right`}>Lines</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={`${th} w-48`}>% of total</th>
                <th className={`${th} text-right`}>Per sqft</th>
                <th className={`${th} pr-6 text-right`}>Per unit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {CATEGORY_ORDER.map((c) => {
                const list = byCat[c];
                const amount = sum(list);
                const subs = [...groupBy(list, (l) => l.subcategory || 'Uncategorised').entries()].map(([k, g]) => [k, sum(g), g.length]).sort((a, b) => b[1] - a[1]);
                const key = `sum-${c}`;
                const opened = isOpen(key, false);
                return (
                  <Fragment key={c}>
                    <tr className={`${list.length ? 'cursor-pointer hover:bg-stone-50' : 'text-slate-400'}`} onClick={() => list.length && toggle(key, false)}>
                      <td className={`${td} pl-6`}>
                        <span className="flex items-center gap-2 font-medium text-slate-800">
                          <span className="print:hidden">{list.length ? opened ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" /> : <span className="inline-block w-4" />}</span>
                          <span className="size-2.5 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[c] }} />
                          {labels[c] || c}
                        </span>
                      </td>
                      <td className={`${td} text-right tabular-nums text-slate-500`}>{list.length}</td>
                      <td className={`${td} text-right font-semibold tabular-nums text-slate-900`}>{money(amount)}</td>
                      <td className={td}><Bar value={amount} total={total} color={CATEGORY_COLORS[c]} /></td>
                      <td className={`${td} text-right tabular-nums text-slate-500`}>{m.totalSqft ? money2(amount / m.totalSqft) : '\u2014'}</td>
                      <td className={`${td} pr-6 text-right tabular-nums text-slate-500`}>{m.units ? money(amount / m.units) : '\u2014'}</td>
                    </tr>
                    {subs.map(([name, amt, count]) => (
                      <tr key={name} className={`${opened ? '' : 'hidden print:table-row'} bg-stone-50/40 text-slate-600`}>
                        <td className={`${td} pl-16`}>{name}</td>
                        <td className={`${td} text-right tabular-nums text-slate-400`}>{count}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(amt)}</td>
                        <td className={td}><Bar value={amt} total={total} color={CATEGORY_COLORS[c]} light /></td>
                        <td className={`${td} text-right tabular-nums text-slate-400`}>{m.totalSqft ? money2(amt / m.totalSqft) : '\u2014'}</td>
                        <td className={`${td} pr-6 text-right tabular-nums text-slate-400`}>{m.units ? money(amt / m.units) : '\u2014'}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-stone-200 font-semibold text-slate-900">
                <td className={`${td} pl-6`}>Total{filtered ? ' (filtered)' : ''}</td>
                <td className={`${td} text-right tabular-nums`}>{lines.length}</td>
                <td className={`${td} text-right tabular-nums`}>{money(total)}</td>
                <td className={`${td} text-slate-500`}>{total ? '100%' : '\u2014'}</td>
                <td className={`${td} text-right tabular-nums`}>{m.totalSqft ? money2(total / m.totalSqft) : '\u2014'}</td>
                <td className={`${td} pr-6 text-right tabular-nums`}>{m.units ? money(total / m.units) : '\u2014'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* ===== Material ===== */}
      <Section id="material" label={labels.material} lines={material} total={total} isOpen={isOpen} toggle={toggle}>
        <div className="grid grid-cols-1 gap-6 px-6 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <SubTitle>By item</SubTitle>
            <div className="overflow-x-auto rounded-xl border border-stone-100">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="bg-stone-50/60 text-left text-xs text-slate-500">
                    <th className={th}>Item</th>
                    <th className={th}>Category</th>
                    <th className={`${th} text-right`}>Total qty</th>
                    <th className={`${th} text-right`}>Avg rate</th>
                    <th className={`${th} text-right`}>Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {materialItems.map((it) => (
                    <tr key={it.key}>
                      <td className={td}>
                        <p className="font-medium text-slate-800">{it.item}</p>
                        <p className="text-xs text-slate-400">{[it.code, it.suppliers.join(', '), `${it.count} line${it.count === 1 ? '' : 's'}`].filter(Boolean).join(' \u00b7 ')}</p>
                      </td>
                      <td className={`${td} text-slate-500`}>{it.subcategory}</td>
                      <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{qtyFmt(it.qty)} <span className="text-xs text-slate-400">{it.unit}</span></td>
                      <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{it.avg == null ? '\u2014' : money2(it.avg)}</td>
                      <td className={`${td} whitespace-nowrap text-right font-medium tabular-nums text-slate-900`}>{money(it.amount)}</td>
                    </tr>
                  ))}
                  {materialAdj !== 0 && (
                    <tr className="text-slate-500">
                      <td className={td} colSpan={4}>Adjustments (VAT / discount / delivery, or documents without lines)</td>
                      <td className={`${td} text-right tabular-nums`}>{money(materialAdj)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="xl:col-span-5">
            <SubTitle>By supplier</SubTitle>
            <div className="overflow-x-auto rounded-xl border border-stone-100">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-stone-50/60 text-left text-xs text-slate-500">
                    <th className={th}>Supplier</th>
                    <th className={`${th} text-right`}>Docs</th>
                    <th className={`${th} text-right`}>Amount</th>
                    <th className={`${th} text-right`}>Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {materialSuppliers.map((s) => (
                    <tr key={s.name}>
                      <td className={td}>
                        <button type="button" className="text-left font-medium text-slate-800 hover:text-forest print:pointer-events-none" onClick={() => setParty(s.name)} title="Filter by this supplier">
                          {s.name}
                        </button>
                        <p className="text-xs text-slate-400">{s.items} item{s.items === 1 ? '' : 's'}</p>
                      </td>
                      <td className={`${td} text-right tabular-nums text-slate-500`}>{s.docs}</td>
                      <td className={`${td} text-right font-medium tabular-nums text-slate-900`}>{money(s.amount)}</td>
                      <td className={`${td} text-right tabular-nums text-slate-500`}>{pct(s.amount, sum(material))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="mt-6">
          <SubTitle className="px-6">All material lines</SubTitle>
          <LineTable
            lines={material}
            RefCell={RefCell}
            columns={['date', 'ref', 'party', 'item', 'subcategory', 'qty', 'rate', 'amount']}
            partyLabel="Supplier"
          />
        </div>
      </Section>

      {/* ===== Contractor & Labour (per bill) ===== */}
      {['contractor', 'labour'].map((c) => (
        <Section key={c} id={c} label={labels[c]} lines={byCat[c]} total={total} isOpen={isOpen} toggle={toggle}>
          <DocGroups
            lines={byCat[c]}
            docs={docs}
            rowOpen={rowOpen}
            toggleRow={toggleRow}
            RefCell={RefCell}
            labour={c === 'labour'}
          />
        </Section>
      ))}

      {/* ===== Field cash ===== */}
      <Section id="site" label={labels.site} lines={byCat.site} total={total} isOpen={isOpen} toggle={toggle}>
        <div className="overflow-x-auto pb-2">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-y border-stone-100 bg-stone-50/60 text-left text-xs text-slate-500">
                <th className={`${th} pl-6`}>Date</th>
                <th className={th}>Reference</th>
                <th className={th}>Purpose</th>
                <th className={th}>Category</th>
                <th className={th}>Pay to</th>
                <th className={`${th} text-right`}>Requested</th>
                <th className={`${th} text-right`}>Approved</th>
                <th className={`${th} pr-6 text-right`}>Paid (cost)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {byCat.site.map((l) => {
                const d = docs[l.docKey] || {};
                const pays = d.extra?.payments || [];
                return (
                  <Fragment key={l.key}>
                    <tr className={pays.length ? 'cursor-pointer hover:bg-stone-50' : ''} onClick={() => pays.length && toggleRow(l.docKey)}>
                      <td className={`${td} whitespace-nowrap pl-6 text-slate-500`}>{fmtDate(l.date)}</td>
                      <td className={`${td} whitespace-nowrap`}><RefCell l={l} /></td>
                      <td className={td}>
                        <p className="text-slate-800">{l.item}</p>
                        {l.description && <p className="text-xs text-slate-400">{l.description}</p>}
                        {pays.length > 0 && <p className="text-xs text-forest print:hidden">{rowOpen(l.docKey) ? 'Hide' : 'Show'} {pays.length} payment{pays.length === 1 ? '' : 's'}</p>}
                      </td>
                      <td className={`${td} text-slate-500`}>{l.subcategory}</td>
                      <td className={`${td} text-slate-500`}>{l.party || '\u2014'}</td>
                      <td className={`${td} text-right tabular-nums text-slate-500`}>{money(d.extra?.requested)}</td>
                      <td className={`${td} text-right tabular-nums text-slate-500`}>{money(d.extra?.approved)}</td>
                      <td className={`${td} pr-6 text-right font-medium tabular-nums text-slate-900`}>{money(l.amount)}</td>
                    </tr>
                    {pays.map((p, i) => (
                      <tr key={i} className={`${rowOpen(l.docKey) ? '' : 'hidden print:table-row'} bg-stone-50/40 text-xs text-slate-500`}>
                        <td className={`${td} pl-10`}>{fmtDate(p.date)}</td>
                        <td className={td}>{p.reference || '\u2014'}</td>
                        <td className={td} colSpan={4}>{[p.method, p.note].filter(Boolean).join(' \u00b7 ') || 'Payment'}</td>
                        <td className={td} />
                        <td className={`${td} pr-6 text-right tabular-nums`}>{money(p.amount)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-6 pt-1 text-xs text-slate-400">Fund requisitions have no item lines in the ERP; each requisition is one line with its purpose and payments.</p>
      </Section>

      {/* ===== Other ===== */}
      <Section id="other" label={labels.other} lines={byCat.other} total={total} isOpen={isOpen} toggle={toggle}>
        <p className="px-6 pb-3 text-sm leading-relaxed text-slate-500">
          These costs are not materials, contractor bills, labour or site cash.
          The heading is the expense type or what the payment was for.
          “Paid from” names the account the money left. You do not need to read debit and credit.
        </p>
        <div className="space-y-2 px-6">
          {[...groupBy(byCat.other, (l) => `${l.source}|${l.subcategory}`).entries()]
            .sort((a, b) => sum(b[1]) - sum(a[1]))
            .map(([k, g]) => {
              const gk = `grp-${k}`;
              return (
                <div key={k} className="overflow-hidden rounded-xl border border-stone-100">
                  <button type="button" onClick={() => toggleRow(gk)} className="flex w-full items-center justify-between gap-3 bg-stone-50/60 px-4 py-2.5 text-left text-sm hover:bg-stone-50">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="print:hidden">{rowOpen(gk) ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" />}</span>
                      <span className="truncate font-medium text-slate-800">{g[0].subcategory}</span>
                      <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-500">{g[0].source === 'Expense' ? 'Expense type' : 'What the payment was for'}</span>
                      <span className="shrink-0 text-xs text-slate-400">{g.length} line{g.length === 1 ? '' : 's'}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-900">{money(sum(g))}</span>
                  </button>
                  <div className={rowOpen(gk) ? '' : 'hidden print:block'}>
                    <LineTable lines={g} RefCell={RefCell} columns={['date', 'ref', 'source', 'item', 'party', 'amount']} compact />
                  </div>
                </div>
              );
            })}
        </div>
      </Section>

      {(data.coverage?.purchasesWithoutLines || data.coverage?.billsWithoutLines || data.coverage?.contractorBillsWithoutLines || data.coverage?.labourBillsWithoutLines) ? (
        <p className="flex items-center gap-2 px-1 text-xs text-amber-700">
          <AlertTriangle className="size-4" /> Some documents have no item lines in the ERP, so they appear as one header-level line.
        </p>
      ) : null}
    </div>
  );
}

function groupKeys(lines) {
  return [...new Set(lines.filter((l) => l.category === 'other').map((l) => `grp-${l.source}|${l.subcategory}`))];
}

/* ------------------------------------------------------------------ */
function Section({ id, label, lines, total, isOpen, toggle, children }) {
  const key = `sec-${id}`;
  const opened = isOpen(key, lines.length > 0);
  const amount = sum(lines);
  return (
    <section className={`${cardBase} print:break-inside-auto`}>
      <button type="button" onClick={() => toggle(key, lines.length > 0)} className="flex w-full flex-wrap items-center justify-between gap-3 px-6 py-4 text-left">
        <span className="flex min-w-0 items-center gap-3">
          <span className="print:hidden">{opened ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" />}</span>
          <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[id] }} />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold text-slate-900">{label}</span>
            <span className="block truncate text-xs text-slate-500">{CATEGORY_HINT[id]} &middot; {lines.length} line{lines.length === 1 ? '' : 's'}</span>
          </span>
        </span>
        <span className="text-right">
          <span className="block font-semibold tabular-nums text-slate-900">{money(amount)}</span>
          <span className="block text-xs tabular-nums text-slate-400">{pct(amount, total)} of total</span>
        </span>
      </button>
      <div className={`${opened ? '' : 'hidden print:block'} border-t border-stone-100 pb-5 pt-4`}>
        {lines.length ? children : <p className="px-6 text-sm text-slate-400">Nothing recorded for this project in the selected period / filters.</p>}
      </div>
    </section>
  );
}

function DocGroups({ lines, docs, rowOpen, toggleRow, RefCell, labour }) {
  const groups = [...groupBy(lines, (l) => l.docKey).entries()].sort((a, b) => new Date(b[1][0].date || 0) - new Date(a[1][0].date || 0));
  return (
    <div className="space-y-2 px-6">
      {groups.map(([dk, g]) => {
        const d = docs[dk] || {};
        return (
          <div key={dk} className="overflow-hidden rounded-xl border border-stone-100">
            <button type="button" onClick={() => toggleRow(dk)} className="flex w-full flex-wrap items-center justify-between gap-3 bg-stone-50/60 px-4 py-2.5 text-left text-sm hover:bg-stone-50">
              <span className="flex min-w-0 items-center gap-2">
                <span className="print:hidden">{rowOpen(dk) ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" />}</span>
                <Truck className="size-4 shrink-0 text-slate-400" />
                <span className="font-medium text-slate-800">{d.ref || g[0].ref}</span>
                <span className="truncate text-slate-500">{[d.party, d.title].filter(Boolean).join(' \u00b7 ')}</span>
                <span className="shrink-0 text-xs text-slate-400">{fmtDate(d.date)} &middot; {g.length} line{g.length === 1 ? '' : 's'}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-slate-500">
                <span>Paid {money(d.paid)}</span>
                <span className={Number(d.due) > 0 ? 'text-amber-700' : ''}>Due {money(d.due)}</span>
                <span className="text-sm font-semibold text-slate-900">{money(sum(g))}</span>
              </span>
            </button>
            <div className={rowOpen(dk) ? '' : 'hidden print:block'}>
              <LineTable
                lines={g}
                RefCell={RefCell}
                columns={labour ? ['item', 'qty', 'rate', 'gross', 'security', 'amount'] : ['item', 'qty', 'rate', 'amount']}
                compact
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const COLS = {
  date: { label: 'Date', cell: (l) => <span className="whitespace-nowrap text-slate-500">{fmtDate(l.date)}</span> },
  ref: { label: 'Reference', cell: (l, RefCell) => <span className="whitespace-nowrap"><RefCell l={l} /></span> },
  source: { label: 'Source', cell: (l) => <span className="whitespace-nowrap rounded bg-stone-100 px-1.5 py-0.5 text-xs text-slate-600">{l.source}</span> },
  party: { label: 'Party', cell: (l) => <span className="text-slate-600">{l.party || '\u2014'}</span> },
  subcategory: { label: 'Category', cell: (l) => <span className="text-slate-500">{l.subcategory}</span> },
  item: {
    label: 'Item / work',
    cell: (l) => (
      <span className="block min-w-[180px]">
        <span className={`block ${l.isAdjustment ? 'italic text-slate-500' : 'font-medium text-slate-800'}`}>
          {l.itemCode && <span className="mr-1.5 text-xs font-normal text-slate-400">{l.itemCode}</span>}
          {l.item}
        </span>
        {l.description && <span className="block max-w-[360px] truncate text-xs text-slate-400" title={l.description}>{l.description}</span>}
      </span>
    ),
  },
  qty: { label: 'Qty', right: true, cell: (l) => (l.qty == null ? '' : <span className="whitespace-nowrap tabular-nums">{qtyFmt(l.qty)} <span className="text-xs text-slate-400">{l.unit}</span></span>) },
  rate: { label: 'Rate', right: true, cell: (l) => (l.rate == null ? '' : <span className="whitespace-nowrap tabular-nums">{money2(l.rate)}</span>) },
  gross: { label: 'Gross', right: true, cell: (l) => (l.gross == null ? '' : <span className="tabular-nums text-slate-500">{money(l.gross)}</span>) },
  security: { label: 'Security', right: true, cell: (l) => (l.security == null ? '' : <span className="tabular-nums text-slate-500">{money(l.security)}</span>) },
  amount: { label: 'Amount', right: true, cell: (l) => <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">{money(l.amount)}</span> },
};

function LineTable({ lines, RefCell, columns, partyLabel, compact = false }) {
  const pad = compact ? 'px-4' : 'px-6';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-y border-stone-100 text-left text-xs text-slate-500">
            {columns.map((c, i) => (
              <th key={c} className={`${th} ${COLS[c].right ? 'text-right' : ''} ${i === 0 ? pad.replace('px', 'pl') : ''} ${i === columns.length - 1 ? pad.replace('px', 'pr') : ''}`}>
                {c === 'party' && partyLabel ? partyLabel : COLS[c].label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {lines.map((l) => (
            <tr key={l.key} className={l.isAdjustment ? 'bg-stone-50/40' : 'hover:bg-stone-50/60'}>
              {columns.map((c, i) => (
                <td key={c} className={`${td} ${COLS[c].right ? 'text-right' : ''} ${i === 0 ? pad.replace('px', 'pl') : ''} ${i === columns.length - 1 ? pad.replace('px', 'pr') : ''}`}>
                  {COLS[c].cell(l, RefCell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-stone-200 text-sm font-semibold text-slate-900">
            <td className={`${td} ${pad.replace('px', 'pl')}`} colSpan={columns.length - 1}>Total</td>
            <td className={`${td} ${pad.replace('px', 'pr')} text-right tabular-nums`}>{money(sum(lines))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Header({ title, subtitle }) {
  return (
    <div className="px-6 pb-4 pt-5">
      <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

function SubTitle({ children, className = '' }) {
  return <p className={`mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400 ${className}`}>{children}</p>;
}

function Bar({ value, total, color, light = false }) {
  const p = total ? Math.max(0, Math.min(100, (value / total) * 100)) : 0;
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
        <span className="block h-full rounded-full" style={{ width: `${p}%`, backgroundColor: color, opacity: light ? 0.55 : 1 }} />
      </span>
      <span className="w-12 text-right text-xs tabular-nums text-slate-500">{total ? `${p.toFixed(1)}%` : '\u2014'}</span>
    </span>
  );
}

function Stat({ icon: Icon, label, value, sub }) {
  return (
    <div className={`${cardBase} p-5`}>
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-lime-100 text-forest">
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-3 truncate text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 truncate text-xs text-slate-500">{sub}</p>
    </div>
  );
}
