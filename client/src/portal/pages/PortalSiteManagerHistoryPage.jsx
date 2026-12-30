import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PortalLayout from '../components/PortalLayout';
import { getSiteManagerReceipt, getSiteManagerReceipts } from '../api/portalSiteManager';
import { resolveFileUrl } from '../../api/axios';

function statusClass(status) {
  if (status === 'Approved') return 'bg-emerald-50 text-emerald-700';
  if (status === 'Rejected') return 'bg-rose-50 text-rose-700';
  return 'bg-amber-50 text-amber-800';
}

export default function PortalSiteManagerHistoryPage() {
  const { id } = useParams();
  const [rows, setRows] = useState([]);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (id) getSiteManagerReceipt(id).then(setDetail).catch(console.error);
    else getSiteManagerReceipts().then(setRows).catch(console.error);
  }, [id]);

  if (id) {
    return (
      <PortalLayout>
        <div className="space-y-4">
          <Link to="/portal/site-manager/history" className="text-sm text-petrol-700">Back to history</Link>
          {detail && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h1 className="text-lg font-semibold">{detail.code}</h1>
                <span className={`text-xs rounded-full px-2 py-1 ${statusClass(detail.status)}`}>{detail.status}</span>
              </div>
              <p className="text-sm text-slate-500">{detail.purchaseOrder?.code} · {detail.receivedDate}</p>
              <p className="text-sm text-slate-500">Challan {detail.challanNo || '—'} · Vehicle {detail.vehicleNo || '—'}</p>
              {(detail.items || []).map((line) => (
                <div key={line.id} className="border-t border-slate-100 pt-3 text-sm">
                  <div className="font-medium">{line.itemName}</div>
                  <div className="text-slate-500">Received {line.receivedQty} · Accepted {line.acceptedQty} · Rejected {line.rejectedQty}</div>
                </div>
              ))}
              {detail.photo && <img src={resolveFileUrl(detail.photo)} alt="Challan" className="w-full rounded-xl border border-slate-200" />}
            </div>
          )}
        </div>
      </PortalLayout>
    );
  }

  return (
    <PortalLayout>
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">Receipt history</h1>
        {rows.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl px-4 py-8 text-center text-sm text-slate-400">No receipts yet.</div>
        ) : rows.map((row) => (
          <Link key={row.id} to={`/portal/site-manager/history/${row.id}`} className="block bg-white border border-slate-200 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-slate-900">{row.code}</div>
                <div className="text-xs text-slate-500 mt-1">{row.purchaseOrder?.code} · {row.receivedDate}</div>
              </div>
              <span className={`text-xs rounded-full px-2 py-1 ${statusClass(row.status)}`}>{row.status}</span>
            </div>
          </Link>
        ))}
      </div>
    </PortalLayout>
  );
}
