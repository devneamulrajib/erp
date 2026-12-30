import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import PortalLayout from '../components/PortalLayout';
import { getSiteManagerOrder, createSiteManagerReceipt } from '../api/portalSiteManager';

const field = 'w-full h-12 rounded-xl border border-slate-200 px-3 text-base bg-white';

export default function PortalSiteManagerReceiveForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [payload, setPayload] = useState(null);
  const [lines, setLines] = useState([]);
  const [meta, setMeta] = useState({
    receivedDate: new Date().toISOString().slice(0, 10),
    challanNo: '',
    vehicleNo: '',
    notes: '',
  });
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSiteManagerOrder(id).then((data) => {
      setPayload(data);
      setLines((data.summary?.lines || []).map((line) => ({
        purchaseOrderItemId: line.purchaseOrderItemId,
        itemName: line.itemName,
        unit: line.unit,
        ordered: line.ordered,
        previouslyReceived: (line.received || 0) + (line.pendingReceived || 0),
        remaining: line.remaining,
        receivedQty: '',
        acceptedQty: '',
        rejectedQty: '',
        rejectReason: '',
        notes: '',
      })));
    }).catch((err) => setError(err.response?.data?.message || 'Could not load this order'));
  }, [id]);

  const updateLine = (itemId, patch) => {
    setLines((prev) => prev.map((line) => {
      if (line.purchaseOrderItemId !== itemId) return line;
      const next = { ...line, ...patch };
      if (patch.receivedQty !== undefined && next.acceptedQty === '' && next.rejectedQty === '') {
        next.acceptedQty = patch.receivedQty;
        next.rejectedQty = '0';
      }
      return next;
    }));
  };

  const canSubmit = useMemo(() => lines.some((l) => Number(l.receivedQty) > 0), [lines]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const form = new FormData();
      form.append('purchaseOrderId', id);
      form.append('receivedDate', meta.receivedDate);
      form.append('challanNo', meta.challanNo);
      form.append('vehicleNo', meta.vehicleNo);
      form.append('notes', meta.notes);
      form.append('items', JSON.stringify(lines.map((line) => ({
        purchaseOrderItemId: line.purchaseOrderItemId,
        receivedQty: Number(line.receivedQty) || 0,
        acceptedQty: line.acceptedQty === '' ? Number(line.receivedQty) || 0 : Number(line.acceptedQty) || 0,
        rejectedQty: Number(line.rejectedQty) || 0,
        rejectReason: line.rejectReason,
        notes: line.notes,
      }))));
      if (photo) form.append('photo', photo);
      const receipt = await createSiteManagerReceipt(form);
      navigate(`/portal/site-manager/history/${receipt.id}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save this receipt');
    } finally {
      setSaving(false);
    }
  };

  const order = payload?.order;

  return (
    <PortalLayout>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{order?.code || 'Receive goods'}</h1>
          <p className="text-sm text-slate-500 mt-1">{order?.supplier?.name} · {order?.project?.name}</p>
        </div>
        {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}

        {lines.map((line) => (
          <div key={line.purchaseOrderItemId} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div>
              <div className="font-semibold text-slate-900">{line.itemName}</div>
              <div className="text-xs text-slate-500 mt-1">
                Ordered {line.ordered} {line.unit || ''} · Already received {line.previouslyReceived} · Remaining {line.remaining}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-slate-500">Received
                <input className={`${field} mt-1`} inputMode="decimal" value={line.receivedQty} onChange={(e) => updateLine(line.purchaseOrderItemId, { receivedQty: e.target.value })} />
              </label>
              <label className="text-xs text-slate-500">Accepted
                <input className={`${field} mt-1`} inputMode="decimal" value={line.acceptedQty} onChange={(e) => updateLine(line.purchaseOrderItemId, { acceptedQty: e.target.value })} />
              </label>
              <label className="text-xs text-slate-500">Rejected
                <input className={`${field} mt-1`} inputMode="decimal" value={line.rejectedQty} onChange={(e) => updateLine(line.purchaseOrderItemId, { rejectedQty: e.target.value })} />
              </label>
            </div>
            {Number(line.rejectedQty) > 0 && (
              <input className={field} placeholder="Reason for damaged / rejected qty" value={line.rejectReason} onChange={(e) => updateLine(line.purchaseOrderItemId, { rejectReason: e.target.value })} />
            )}
          </div>
        ))}

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <label className="block text-xs text-slate-500">Received date
            <input type="date" className={`${field} mt-1`} value={meta.receivedDate} onChange={(e) => setMeta({ ...meta, receivedDate: e.target.value })} />
          </label>
          <label className="block text-xs text-slate-500">Delivery challan no
            <input className={`${field} mt-1`} value={meta.challanNo} onChange={(e) => setMeta({ ...meta, challanNo: e.target.value })} />
          </label>
          <label className="block text-xs text-slate-500">Vehicle no
            <input className={`${field} mt-1`} value={meta.vehicleNo} onChange={(e) => setMeta({ ...meta, vehicleNo: e.target.value })} />
          </label>
          <label className="block text-xs text-slate-500">Notes
            <textarea className="w-full rounded-xl border border-slate-200 px-3 py-3 text-base mt-1" rows={3} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} />
          </label>
          <label className="block text-xs text-slate-500">Photo of challan / goods
            <input type="file" accept="image/*" capture="environment" className="mt-2 text-sm" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
          </label>
        </div>

        <button disabled={!canSubmit || saving} className="w-full h-12 rounded-xl bg-petrol-600 text-white font-medium disabled:opacity-50">
          {saving ? 'Saving…' : 'Submit receipt'}
        </button>
      </form>
    </PortalLayout>
  );
}
