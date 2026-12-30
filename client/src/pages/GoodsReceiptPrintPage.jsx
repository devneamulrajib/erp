import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getGoodsReceipt } from '../api/goodsReceipt';
import { resolveFileUrl } from '../api/axios';

export default function GoodsReceiptPrintPage() {
  const { id } = useParams();
  const [row, setRow] = useState(null);

  useEffect(() => {
    getGoodsReceipt(id).then(setRow).catch(console.error);
  }, [id]);

  if (!row) return <div className="p-8 text-slate-500">Loading GRN…</div>;

  const payable = (row.items || []).reduce((sum, line) => sum + (Number(line.acceptedQty) || 0) * (Number(line.rate) || 0), 0);

  return (
    <div className="min-h-screen bg-white text-slate-800 p-8 print:p-0">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-start justify-between border-b border-slate-200 pb-4 mb-6">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-400">Trikon Holdings</div>
            <h1 className="text-2xl font-semibold">Goods Receipt Note</h1>
            <p className="text-sm text-slate-500">{row.code}</p>
          </div>
          <button onClick={() => window.print()} className="no-print px-3 py-2 rounded-lg border border-slate-200 text-sm">Print</button>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm mb-6">
          <div><span className="text-slate-400">Purchase order</span><div>{row.purchaseOrder?.code}</div></div>
          <div><span className="text-slate-400">Received date</span><div>{row.receivedDate}</div></div>
          <div><span className="text-slate-400">Supplier</span><div>{row.supplier?.name || '—'}</div></div>
          <div><span className="text-slate-400">Project / site</span><div>{[row.project?.name, row.site?.name].filter(Boolean).join(' · ') || '—'}</div></div>
          <div><span className="text-slate-400">Site manager</span><div>{row.siteManager?.name || '—'}</div></div>
          <div><span className="text-slate-400">Challan / vehicle</span><div>{[row.challanNo, row.vehicleNo].filter(Boolean).join(' · ') || '—'}</div></div>
          <div><span className="text-slate-400">Status</span><div>{row.status}</div></div>
        </div>
        <table className="w-full text-sm border border-slate-200">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-3 py-2">Item</th>
              <th className="text-right px-3 py-2">Ordered</th>
              <th className="text-right px-3 py-2">Received</th>
              <th className="text-right px-3 py-2">Accepted</th>
              <th className="text-right px-3 py-2">Rejected</th>
              <th className="text-right px-3 py-2">Rate</th>
              <th className="text-right px-3 py-2">Payable</th>
            </tr>
          </thead>
          <tbody>
            {(row.items || []).map((line) => (
              <tr key={line.id} className="border-t border-slate-100">
                <td className="px-3 py-2">{line.itemName}</td>
                <td className="px-3 py-2 text-right">{line.orderedQty}</td>
                <td className="px-3 py-2 text-right">{line.receivedQty}</td>
                <td className="px-3 py-2 text-right">{line.acceptedQty}</td>
                <td className="px-3 py-2 text-right">{line.rejectedQty}</td>
                <td className="px-3 py-2 text-right">{Number(line.rate || 0).toLocaleString()}</td>
                <td className="px-3 py-2 text-right">{((Number(line.acceptedQty) || 0) * (Number(line.rate) || 0)).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-right mt-4 font-semibold">Payable from accepted qty: ৳{payable.toLocaleString()}</div>
        {row.notes && <p className="mt-4 text-sm text-slate-600">Notes: {row.notes}</p>}
        {row.photo && <img src={resolveFileUrl(row.photo)} alt="Challan" className="mt-4 max-h-64 object-contain border border-slate-200 rounded-lg" />}
        <div className="grid grid-cols-2 gap-8 mt-12 text-sm">
          <div className="border-t border-slate-300 pt-2">Received by</div>
          <div className="border-t border-slate-300 pt-2">Approved by</div>
        </div>
      </div>
    </div>
  );
}
