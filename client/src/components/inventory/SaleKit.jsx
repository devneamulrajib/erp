import { formatBdt } from './inventoryReportExport';
import { eid, named, num } from './AdjustmentKit';

export { eid, named, num, formatBdt };

export function saleCustomer(row) {
  return row?.ChartOfAccount || row?.customer || null;
}

export function saleProject(row) {
  return row?.Project || row?.project || null;
}

export function saleItems(row) {
  return row?.SaleItems || row?.items || [];
}

export function salePayments(row) {
  return row?.SalePayments || row?.payments || [];
}

export function saleApprovals(row) {
  return row?.SaleApprovals || row?.approvals || [];
}

export function customerName(row) {
  const c = saleCustomer(row);
  if (c && typeof c === 'object') return c.name || '—';
  return named(c) || '—';
}

export function projectName(row, projects = []) {
  const p = saleProject(row);
  if (p && typeof p === 'object') return p.name || '—';
  const id = row?.projectId || (typeof p === 'string' || typeof p === 'number' ? p : '');
  const match = projects.find((x) => String(eid(x)) === String(id));
  return match?.name || '—';
}

export function saleStatus(row) {
  const apps = saleApprovals(row);
  if (!apps.length) return 'Approved';
  if (apps.every((a) => a.approved)) return 'Approved';
  return 'Pending';
}

export const SALE_STATUS_STYLE = {
  Approved: 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/15',
  Pending: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-500/20',
  Rejected: 'bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-500/20',
};

export function SaleStatusBadge({ status }) {
  const s = status || 'Pending';
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${SALE_STATUS_STYLE[s] || SALE_STATUS_STYLE.Pending}`}>
      {s}
    </span>
  );
}

export const INVOICE_PRINT_CSS = `
  .sale-inv { --forest: #0f3d33; --cream: #f6f5f0; --lime: #d9f99d; }
  .sale-paper {
    width: 210mm; max-width: 100%; margin: 0 auto; background: #fff;
    color: #1c1917; box-shadow: 0 18px 50px rgba(15,61,51,.10);
    border: 1px solid #e7e5e4; padding: 14mm 14mm 16mm;
  }
  .sale-paper table { width: 100%; border-collapse: collapse; }
  .sale-paper thead th {
    background: #0f3d33; color: #d9f99d; font-size: 9px; font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase; padding: 6px 6px;
    border: 1px solid #0f3d33;
  }
  .sale-paper td { border: 1px solid #e7e5e4; padding: 5px 6px; font-size: 11px; vertical-align: middle; }
  .sale-paper .grand td { background: #0f3d33; color: #d9f99d; font-weight: 700; border-color: #0f3d33; }
  .sale-paper .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sale-paper-host {
    position: fixed; left: -10000px; top: 0; width: 210mm; min-height: 1px;
    overflow: visible; pointer-events: none; z-index: -1;
  }
  .sale-paper-host .sale-paper { width: 210mm !important; max-width: 210mm !important; margin: 0 !important; }
  .sale-paper.inv-capture { box-shadow: none !important; border: none !important; width: 210mm !important; max-width: none !important; margin: 0 !important; }
  @media print {
    @page { size: A4 portrait; margin: 10mm 10mm 12mm; }
    html, body { background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .sale-print-hide { display: none !important; }
    .sale-paper-host { position: static !important; left: auto !important; top: auto !important; width: auto !important; z-index: auto !important; pointer-events: auto !important; }
    .sale-paper { width: 100% !important; max-width: none !important; margin: 0 !important; border: none !important; box-shadow: none !important; padding: 0 !important; }
    .sale-paper thead { display: table-header-group; }
    .sale-paper tr { break-inside: avoid; page-break-inside: avoid; }
  }
`;

export function InvoicePaper({ sale, projects = [], logo, company, companySub, paperRef }) {
  if (!sale) return null;
  const items = saleItems(sale);
  const payments = salePayments(sale);
  return (
    <article ref={paperRef} className="sale-paper" aria-label={`Invoice ${sale.code || ''}`}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-[#0f3d33] pb-4">
        <div className="flex items-center gap-3">
          {logo ? <img src={logo} alt={company || 'Company'} className="h-12 w-auto object-contain" /> : null}
          <div>
            <div className="text-lg font-bold tracking-tight text-[#0f3d33]">{company}</div>
            <div className="text-[11px] text-stone-500">{companySub}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">Invoice</div>
          <h1 className="text-xl font-bold text-[#0f3d33]">{sale.code || 'Sale'}</h1>
          <div className="mt-1 text-[11px] text-stone-600">Date: <strong>{sale.date || '—'}</strong></div>
          {sale.refWoNo ? <div className="text-[11px] text-stone-500">Ref. {sale.refWoNo}</div> : null}
        </div>
      </header>
      <section className="mt-4 grid grid-cols-2 gap-4 text-[12px]">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">Customer</div>
          <div className="font-semibold text-stone-800">{customerName(sale)}</div>
          {saleCustomer(sale)?.mobile ? <div className="text-stone-500">{saleCustomer(sale).mobile}</div> : null}
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">Project / work</div>
          <div className="font-semibold text-stone-800">{projectName(sale, projects)}</div>
          <div className="text-stone-500">{sale.titleOfWork || '—'}</div>
        </div>
      </section>
      <table className="mt-5">
        <thead>
          <tr>
            {['Item', 'Description', 'Qty', 'Unit', 'Rate', 'Amount'].map((h) => <th key={h}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {items.length === 0 ? (
            <tr><td colSpan={6} style={{ textAlign: 'center' }}>No items</td></tr>
          ) : items.map((it, i) => (
            <tr key={eid(it) || i}>
              <td>{it.itemName || '—'}</td>
              <td>{it.description || ''}</td>
              <td className="num">{it.quantity}</td>
              <td>{it.unit || ''}</td>
              <td className="num">{formatBdt(it.rate)}</td>
              <td className="num">{formatBdt(it.amount ?? num(it.rate) * num(it.quantity))}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={5} className="num">Subtotal</td>
            <td className="num">{formatBdt(sale.subtotal)}</td>
          </tr>
          {num(sale.vatAmount) > 0 ? <tr><td colSpan={5} className="num">VAT {sale.vatPercent ? `(${sale.vatPercent}%)` : ''}</td><td className="num">{formatBdt(sale.vatAmount)}</td></tr> : null}
          {num(sale.aitAmount) > 0 ? <tr><td colSpan={5} className="num">AIT {sale.aitPercent ? `(${sale.aitPercent}%)` : ''}</td><td className="num">{formatBdt(sale.aitAmount)}</td></tr> : null}
          {num(sale.interestAmount) > 0 ? <tr><td colSpan={5} className="num">Interest</td><td className="num">{formatBdt(sale.interestAmount)}</td></tr> : null}
          <tr className="grand">
            <td colSpan={5}>Grand total</td>
            <td className="num">{formatBdt(sale.grandTotal)}</td>
          </tr>
          <tr>
            <td colSpan={5} className="num">Received</td>
            <td className="num">{formatBdt(sale.paid)}</td>
          </tr>
          <tr>
            <td colSpan={5} className="num">Due</td>
            <td className="num">{formatBdt(sale.due)}</td>
          </tr>
        </tbody>
      </table>
      {payments.length > 0 ? (
        <section className="mt-4">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">Payments</div>
          <table className="mt-1">
            <thead>
              <tr>{['Date', 'Method', 'Receipt', 'Amount'].map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {payments.map((p, i) => (
                <tr key={p.transactionId || i}>
                  <td>{p.date || '—'}</td>
                  <td>{p.method || 'Cash'}</td>
                  <td>{p.chequeReceiptNo || '—'}</td>
                  <td className="num">{formatBdt(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      {sale.content ? <p className="mt-4 text-[11px] text-stone-600">{sale.content}</p> : null}
    </article>
  );
}
