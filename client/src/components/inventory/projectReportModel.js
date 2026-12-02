import { listOf, num } from './inventoryReportExport';

export { listOf, num };

export const PROJECT_GROUP = {
  materials: 'Materials',
  services: 'Services (contractor & labour)',
  expenses: 'Expenses & field cash',
};

export function pnlRows(row) {
  const labels = row.labels || {};
  const costLabels = labels.cost || {
    material: 'Material',
    contractor: 'Contractor & services',
    labour: 'Labour',
    site: 'Field cash (fund requisitions)',
    other: 'Other project expenses',
  };
  const revLabels = labels.revenue || {
    flatSales: 'Flat / land sales',
    sales: 'Item sales',
    invoices: 'Client bills & invoices',
    receipts: 'Other receipts',
  };
  const revenue = row.revenue || {};
  const cost = row.cost || {};
  const lines = [];
  Object.keys(revLabels).forEach((k) => {
    lines.push({ label: revLabels[k], amount: num(revenue[k]), __id: `${row.id}-rev-${k}` });
  });
  lines.push({ label: 'Total revenue', amount: num(revenue.total), __id: `${row.id}-rev-total`, __lead: true });
  Object.keys(costLabels).forEach((k) => {
    if (k === 'other') return;
    lines.push({ label: costLabels[k], amount: num(cost[k]), __id: `${row.id}-cost-${k}` });
  });
  lines.push({ label: 'Total cost of construction', amount: num(row.construction), __id: `${row.id}-const`, __lead: true });
  lines.push({
    label: 'Gross profit / (loss)',
    amount: num(row.grossProfit),
    __id: `${row.id}-gross`,
    __alert: num(row.grossProfit) < 0,
    __lead: true,
  });
  lines.push({ label: costLabels.other || 'Other project expenses', amount: num(row.other ?? cost.other), __id: `${row.id}-other` });
  lines.push({
    label: 'Net profit / (loss)',
    amount: num(row.netProfit ?? row.profit),
    __id: `${row.id}-net`,
    __alert: num(row.netProfit ?? row.profit) < 0,
    __lead: true,
  });
  return lines;
}

export function pnlSection(row, title) {
  return {
    title: title || row.project || row.siteName,
    rows: pnlRows(row),
  };
}
