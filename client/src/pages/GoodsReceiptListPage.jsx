import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Printer, Check, X } from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import InventoryTopNav from '../components/InventoryTopNav';
import { resolveFileUrl } from '../api/axios';
import { getSiteManagers } from '../api/siteManager';
import {
  getGoodsReceipts, getGoodsReceiptDiscrepancies, approveGoodsReceipt, rejectGoodsReceipt,
} from '../api/goodsReceipt';
import api from '../api/axios';

const inputCls = 'border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white';

function statusTone(status) {
  if (status === 'Approved') return 'bg-emerald-50 text-emerald-700';
  if (status === 'Rejected') return 'bg-rose-50 text-rose-700';
  return 'bg-amber-50 text-amber-800';
}

export default function GoodsReceiptListPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'discrepancies' ? 'discrepancies' : 'receipts';
  const [rows, setRows] = useState([]);
  const [discrepancies, setDiscrepancies] = useState([]);
  const [managers, setManagers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [filters, setFilters] = useState({ project: '', supplier: '', purchaseOrder: '', siteManager: '', from: '', to: '', status: '' });
  const [viewing, setViewing] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [list, diffs, mgrs, projectRes, supplierRes] = await Promise.all([
        getGoodsReceipts(filters),
        getGoodsReceiptDiscrepancies(),
        getSiteManagers(),
        api.get('/projects'),
        api.get('/chart-of-accounts', { params: { contactType: 'Supplier' } }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(list) ? list : []);
      setDiscrepancies(Array.isArray(diffs) ? diffs : []);
      setManagers(Array.isArray(mgrs) ? mgrs : []);
      const p = projectRes.data;
      setProjects(Array.isArray(p) ? p : p?.rows || []);
      const s = supplierRes.data;
      setSuppliers(Array.isArray(s) ? s.filter((c) => !c.contactType || c.contactType === 'Supplier') : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const applyFilters = (e) => {
    e.preventDefault();
    load();
  };

  const approve = async (id) => {
    await approveGoodsReceipt(id);
    await load();
    setViewing(null);
  };

  const reject = async (id) => {
    const reason = window.prompt('Reason for rejecting this receipt');
    if (!reason) return;
    await rejectGoodsReceipt(id, reason);
    await load();
    setViewing(null);
  };

  const filteredDiscrepancies = useMemo(() => discrepancies, [discrepancies]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Topbar />
      <div className="p-6 space-y-5">
        <InventoryTopNav />
        <Breadcrumb items={[{ label: 'Home', to: '/dashboard' }, { label: 'Inventory' }, { label: 'Goods Receipts' }]} />
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-2xl font-semibold text-slate-800">Goods receipts</h1>
            <p className="text-sm text-slate-500 mt-1">Review what site managers received against each purchase order.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setParams({})} className={`px-3 py-2 rounded-lg text-sm border ${tab === 'receipts' ? 'bg-petrol-600 text-white border-petrol-600' : 'bg-white border-slate-200'}`}>All receipts</button>
            <button onClick={() => setParams({ tab: 'discrepancies' })} className={`px-3 py-2 rounded-lg text-sm border ${tab === 'discrepancies' ? 'bg-petrol-600 text-white border-petrol-600' : 'bg-white border-slate-200'}`}>Discrepancies</button>
          </div>
        </div>

        {tab === 'receipts' && (
          <>
            <form onSubmit={applyFilters} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              <select className={inputCls} value={filters.project} onChange={(e) => setFilters({ ...filters, project: e.target.value })}>
                <option value="">All projects</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select className={inputCls} value={filters.supplier} onChange={(e) => setFilters({ ...filters, supplier: e.target.value })}>
                <option value="">All suppliers</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input className={inputCls} placeholder="PO id" value={filters.purchaseOrder} onChange={(e) => setFilters({ ...filters, purchaseOrder: e.target.value })} />
              <select className={inputCls} value={filters.siteManager} onChange={(e) => setFilters({ ...filters, siteManager: e.target.value })}>
                <option value="">All site managers</option>
                {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <input type="date" className={inputCls} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
              <input type="date" className={inputCls} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
              <button className="bg-petrol-600 text-white rounded-lg text-sm font-medium">Filter</button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-3">GRN</th>
                    <th className="text-left px-4 py-3">PO</th>
                    <th className="text-left px-4 py-3">Supplier</th>
                    <th className="text-left px-4 py-3">Project / site</th>
                    <th className="text-left px-4 py-3">Site manager</th>
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">No goods receipts yet.</td></tr>
                  ) : rows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 font-medium text-slate-800">{row.code}</td>
                      <td className="px-4 py-3">{row.purchaseOrder?.code || row.purchaseOrderId}</td>
                      <td className="px-4 py-3">{row.supplier?.name || '—'}</td>
                      <td className="px-4 py-3">{[row.project?.name, row.site?.name].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="px-4 py-3">{row.siteManager?.name || '—'}</td>
                      <td className="px-4 py-3">{row.receivedDate}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusTone(row.status)}`}>{row.status}</span></td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button onClick={() => setViewing(row)} className="text-petrol-700 text-sm">View</button>
                        <Link to={`/procurement-module/goods-receipts/${row.id}/print`} className="text-slate-600 text-sm inline-flex items-center gap-1"><Printer size={13} /> Print</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'discrepancies' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3">GRN / PO</th>
                  <th className="text-left px-4 py-3">Item</th>
                  <th className="text-right px-4 py-3">Ordered</th>
                  <th className="text-right px-4 py-3">Received</th>
                  <th className="text-right px-4 py-3">Short</th>
                  <th className="text-right px-4 py-3">Damaged</th>
                  <th className="text-left px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDiscrepancies.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No short or damaged lines.</td></tr>
                ) : filteredDiscrepancies.map((row, i) => (
                  <tr key={`${row.receiptId}-${i}`}>
                    <td className="px-4 py-3">
                      <div className="font-medium">{row.receiptCode}</div>
                      <div className="text-xs text-slate-400">{row.poCode} · {row.project}</div>
                    </td>
                    <td className="px-4 py-3">{row.itemName}</td>
                    <td className="px-4 py-3 text-right">{row.orderedQty}</td>
                    <td className="px-4 py-3 text-right">{row.receivedQty}</td>
                    <td className="px-4 py-3 text-right text-amber-700">{row.shortQty}</td>
                    <td className="px-4 py-3 text-right text-rose-600">{row.rejectedQty}</td>
                    <td className="px-4 py-3 text-slate-500">{row.rejectReason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setViewing(null)} />
          <div className="relative bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">{viewing.code}</h2>
                <p className="text-sm text-slate-500">{viewing.purchaseOrder?.code} · {viewing.siteManager?.name}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusTone(viewing.status)}`}>{viewing.status}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm mb-4">
              <div><span className="text-slate-400">Challan</span><div>{viewing.challanNo || '—'}</div></div>
              <div><span className="text-slate-400">Vehicle</span><div>{viewing.vehicleNo || '—'}</div></div>
              <div><span className="text-slate-400">Received</span><div>{viewing.receivedDate}</div></div>
              <div><span className="text-slate-400">Supplier</span><div>{viewing.supplier?.name || '—'}</div></div>
            </div>
            {viewing.photo && <img src={resolveFileUrl(viewing.photo)} alt="Challan" className="w-full max-h-48 object-contain rounded-lg border border-slate-200 mb-4" />}
            <table className="w-full text-sm mb-4">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left py-2">Item</th>
                  <th className="text-right py-2">Ordered</th>
                  <th className="text-right py-2">Received</th>
                  <th className="text-right py-2">Accepted</th>
                  <th className="text-right py-2">Rejected</th>
                </tr>
              </thead>
              <tbody>
                {(viewing.items || []).map((line) => (
                  <tr key={line.id} className="border-t border-slate-100">
                    <td className="py-2">{line.itemName}</td>
                    <td className="py-2 text-right">{line.orderedQty}</td>
                    <td className="py-2 text-right">{line.receivedQty}</td>
                    <td className="py-2 text-right">{line.acceptedQty}</td>
                    <td className="py-2 text-right">{line.rejectedQty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end gap-2">
              {viewing.status === 'Pending' && (
                <>
                  <button onClick={() => reject(viewing.id)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 text-sm"><X size={14} /> Reject</button>
                  <button onClick={() => approve(viewing.id)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-petrol-600 text-white text-sm"><Check size={14} /> Approve</button>
                </>
              )}
              <Link to={`/procurement-module/goods-receipts/${viewing.id}/print`} className="px-3 py-2 rounded-lg border border-slate-200 text-sm">Print GRN</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
