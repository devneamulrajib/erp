// server/utils/projectOverview.js
// Read-only Project 360 + list summary. Money figures always come from
// projectFinancials / projectsFinancialOverview so they match Project P&L.
const { Op } = require('sequelize');
const { projectFinancials, projectsFinancialOverview } = require('./projectFinancials');
const { enrichTracking, dealSnapshot } = require('./landDeal');

const load = (name) => {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
};

const Flat = load('Flat');
const FlatSale = load('FlatSale');
const FlatSaleInstallment = load('FlatSaleInstallment');
const FundRequisition = load('FundRequisition');
const MaterialRequisition = load('MaterialRequisition');
const ServiceRequisition = load('ServiceRequisition');
const Purchase = load('Purchase');
const MaterialUsage = load('MaterialUsage');
const StockTransfer = load('StockTransfer');
const Expense = load('Expense');
const PaymentVoucher = load('PaymentVoucher');
const Agreement = load('Agreement');
const AgreementParty = load('AgreementParty');
const ContractorBill = load('ContractorBill');
const LabourBill = load('LabourBill');
const Party = load('Party');
const ChartOfAccount = load('ChartOfAccount');
const Customer = load('Customer');
const Project = load('Project');

const num = (v) => Number(v) || 0;
const dead = (status) => /reject|cancel/i.test(String(status || ''));
const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const ymd = (v) => {
  if (!v) return '';
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};
const rows = (Model, where, extras = {}) => (
  Model ? Model.findAll({ where, raw: true, ...extras }).catch(() => []) : Promise.resolve([])
);
const cap = (list, n = 80) => (list || []).slice(0, n);

function installmentDue(inst) {
  if (inst.paid) return 0;
  return Math.max(0, num(inst.amount) - num(inst.recovered));
}

function isOverdue(inst, today) {
  const due = installmentDue(inst);
  const date = ymd(inst.date);
  return due > 0 && date && date < today;
}

async function salesAndInstallments(projectIds) {
  const today = todayISO();
  const ids = projectIds.filter(Boolean);
  if (!ids.length || !FlatSale) {
    return { sales: [], installments: [], overdueByProject: {}, dueByProject: {}, salesByProject: {} };
  }
  const sales = await rows(FlatSale, { projectId: { [Op.in]: ids } });
  const saleIds = sales.map((s) => s.id);
  const installments = saleIds.length && FlatSaleInstallment
    ? await rows(FlatSaleInstallment, { flatSaleId: { [Op.in]: saleIds } })
    : [];
  const saleById = new Map(sales.map((s) => [s.id, s]));
  const overdueByProject = {};
  const dueByProject = {};
  const salesByProject = {};
  sales.forEach((s) => {
    const pid = s.projectId;
    const cur = salesByProject[pid] || { count: 0, booked: 0, sold: 0, total: 0, collected: 0, due: 0 };
    cur.count += 1;
    if (s.status === 'Booked') cur.booked += 1;
    if (s.status === 'Sold') cur.sold += 1;
    cur.total += num(s.grandTotal);
    cur.collected += num(s.paid);
    cur.due += num(s.due);
    salesByProject[pid] = cur;
  });
  installments.forEach((inst) => {
    const sale = saleById.get(inst.flatSaleId);
    if (!sale) return;
    const pid = sale.projectId;
    const left = installmentDue(inst);
    dueByProject[pid] = num(dueByProject[pid]) + left;
    if (isOverdue(inst, today)) {
      const o = overdueByProject[pid] || { count: 0, amount: 0 };
      o.count += 1;
      o.amount += left;
      overdueByProject[pid] = o;
    }
  });
  return { sales, installments, overdueByProject, dueByProject, salesByProject, saleById, today };
}

async function unitCounts(projectIds) {
  const ids = projectIds.filter(Boolean);
  if (!ids.length || !Flat) return {};
  const flats = await rows(Flat, { projectId: { [Op.in]: ids } }, { attributes: ['id', 'projectId', 'status', 'grandTotal', 'price'] });
  const out = {};
  flats.forEach((f) => {
    const cur = out[f.projectId] || { total: 0, available: 0, booked: 0, sold: 0, unsoldValue: 0 };
    cur.total += 1;
    const st = f.status || 'Available';
    if (st === 'Available') cur.available += 1;
    else if (st === 'Booked') cur.booked += 1;
    else if (st === 'Sold') cur.sold += 1;
    if (st !== 'Sold') cur.unsoldValue += num(f.grandTotal) || num(f.price);
    out[f.projectId] = cur;
  });
  return out;
}

async function requisitionCounts(projectIds) {
  const ids = projectIds.filter(Boolean);
  const empty = {};
  if (!ids.length) return empty;
  const where = { projectId: { [Op.in]: ids } };
  const [funds, materials, services] = await Promise.all([
    rows(FundRequisition, where),
    rows(MaterialRequisition, where),
    rows(ServiceRequisition, where),
  ]);
  const out = {};
  const bump = (pid, key) => {
    const cur = out[pid] || { fundPending: 0, materialOpen: 0, servicePending: 0, pending: 0 };
    cur[key] += 1;
    cur.pending += 1;
    out[pid] = cur;
  };
  funds.forEach((r) => {
    if (r.cancelled || r.rejected || dead(r.status)) return;
    const approved = num(r.approvedAmount) > 0;
    if (!approved) bump(r.projectId, 'fundPending');
  });
  materials.forEach((r) => {
    if (dead(r.status)) return;
    if (!r.status || r.status === 'Open' || /pending|open|partial/i.test(r.status)) bump(r.projectId, 'materialOpen');
  });
  services.forEach((r) => {
    if (dead(r.status)) return;
    if (!r.status || /pending|open|draft|submitted/i.test(String(r.status))) bump(r.projectId, 'servicePending');
  });
  return out;
}

function attentionOf(row) {
  const flags = [];
  if (row.overdueInstallments > 0) flags.push({ key: 'overdue', label: 'Overdue installments' });
  if (row.budget > 0 && row.cost > row.budget) flags.push({ key: 'overBudget', label: 'Over budget' });
  if (row.pendingRequisitions > 0) flags.push({ key: 'pending', label: 'Pending requisitions' });
  return flags;
}

async function projectsTrackingSummary(query = {}) {
  const overview = await projectsFinancialOverview(query);
  const list = overview.projects || [];
  const ids = list.map((p) => p.id);
  const [unitsMap, salesPack, reqMap] = await Promise.all([
    unitCounts(ids),
    salesAndInstallments(ids),
    requisitionCounts(ids),
  ]);
  const projects = list.map((p) => {
    const units = unitsMap[p.id] || { total: 0, available: 0, booked: 0, sold: 0, unsoldValue: 0 };
    const sales = salesPack.salesByProject[p.id] || { count: 0, booked: 0, sold: 0, total: 0, collected: 0, due: 0 };
    const overdue = salesPack.overdueByProject[p.id] || { count: 0, amount: 0 };
    const req = reqMap[p.id] || { pending: 0, fundPending: 0, materialOpen: 0, servicePending: 0 };
    const budgetUsedPct = p.budget > 0 ? Math.round((num(p.cost) / p.budget) * 1000) / 10 : null;
    const row = {
      ...p,
      costPaid: num(p.costPaid),
      units,
      sales,
      installmentDue: num(salesPack.dueByProject[p.id]),
      overdueInstallments: overdue.count,
      overdueAmount: overdue.amount,
      pendingRequisitions: req.pending,
      requisitions: req,
      budgetUsedPct,
    };
    row.attention = attentionOf(row);
    return row;
  });
  const enriched = await enrichTracking(projects);
  const shown = enriched.projects;
  const sum = (k) => shown.reduce((s, r) => s + num(r[k]), 0);
  const needsAttention = shown.filter((p) => p.attention.length).length;
  return {
    projects: shown,
    totals: {
      ...(overview.totals || {}),
      budget: sum('budget'),
      overdueInstallments: sum('overdueInstallments'),
      overdueAmount: enriched.totals.overdueAmount,
      pendingRequisitions: sum('pendingRequisitions'),
      unitsAvailable: shown.reduce((s, p) => s + num(p.units.available), 0),
      unitsSold: shown.reduce((s, p) => s + num(p.units.sold), 0),
      needsAttention,
      ...enriched.totals,
    },
    upcomingPayments: enriched.upcomingPayments,
    upcomingCollections: enriched.upcomingCollections,
    how: enriched.how,
    unlinked: overview.unlinked || [],
  };
}

function classifyFund(r) {
  if (r.cancelled) return 'Cancelled';
  if (r.rejected) return 'Rejected';
  if (!(num(r.approvedAmount) > 0)) return 'Pending';
  if (r.paymentStatus === 'Done' || (num(r.paidAmount) > 0 && num(r.paidAmount) >= (num(r.approvedAmount) || num(r.amount)))) return 'Paid';
  if (num(r.paidAmount) > 0) return 'Partial';
  return 'Approved';
}

async function projectOverview(id, query = {}) {
  const fin = await projectFinancials(id, query);
  if (!fin) return null;
  const project = fin.project;
  const pid = project.id;
  const today = todayISO();

  const [
    flats, sales, purchases, usages, transfersIn, transfersOut,
    funds, materials, services, expenses, pVouchers, agreements,
    contractorBills, labourBills,
  ] = await Promise.all([
    rows(Flat, { projectId: pid }),
    rows(FlatSale, { projectId: pid }),
    rows(Purchase, { projectId: pid }),
    rows(MaterialUsage, { projectId: pid }),
    rows(StockTransfer, { toProjectId: pid }),
    rows(StockTransfer, { fromProjectId: pid }),
    rows(FundRequisition, { projectId: pid }),
    rows(MaterialRequisition, { projectId: pid }),
    rows(ServiceRequisition, { projectId: pid }),
    rows(Expense, { [Op.or]: [{ projectId: pid }, { project: project.name }] }),
    rows(PaymentVoucher, { [Op.or]: [{ projectId: pid }, { project: project.name }] }),
    rows(Agreement, { [Op.or]: [{ projectId: pid }, { project: project.name }] }),
    rows(ContractorBill, { projectId: pid }),
    rows(LabourBill, { projectId: pid }),
  ]);

  const saleIds = sales.map((s) => s.id);
  const installments = saleIds.length && FlatSaleInstallment
    ? await rows(FlatSaleInstallment, { flatSaleId: { [Op.in]: saleIds } })
    : [];
  const saleById = new Map(sales.map((s) => [s.id, s]));

  const customerIds = [...new Set(sales.map((s) => s.customerId).filter(Boolean))];
  const customerRows = customerIds.length && Customer
    ? await rows(Customer, { id: { [Op.in]: customerIds } }, { attributes: ['id', 'name'] })
    : [];
  const ledgerRows = customerIds.length && ChartOfAccount
    ? await rows(ChartOfAccount, { id: { [Op.in]: customerIds } }, { attributes: ['id', 'name'] })
    : [];
  const customerName = new Map(ledgerRows.map((c) => [c.id, c.name]));
  customerRows.forEach((c) => customerName.set(c.id, c.name));

  const installmentRows = installments.map((inst) => {
    const sale = saleById.get(inst.flatSaleId) || {};
    const left = installmentDue(inst);
    return {
      id: inst.id,
      saleId: inst.flatSaleId,
      saleCode: sale.code || '',
      customer: customerName.get(sale.customerId) || '',
      date: inst.date || '',
      type: inst.type || 'Installment',
      amount: num(inst.amount),
      recovered: num(inst.recovered),
      due: left,
      paid: !!inst.paid,
      overdue: isOverdue(inst, today),
    };
  }).sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const overdue = installmentRows.filter((r) => r.overdue);

  const agreementIds = agreements.map((a) => a.id);
  const agrParties = agreementIds.length && AgreementParty
    ? await rows(AgreementParty, { agreementId: { [Op.in]: agreementIds } })
    : [];
  const partiesByAgreement = new Map();
  agrParties.forEach((p) => {
    const list = partiesByAgreement.get(p.agreementId) || [];
    list.push({ id: p.id, role: p.selectParty || p.position || '', name: p.name || '', phone: p.phone || '', type: p.type || '' });
    partiesByAgreement.set(p.agreementId, list);
  });

  const partyIds = [...new Set([
    ...contractorBills.map((b) => b.partyId),
    ...labourBills.map((b) => b.partyId),
  ].filter(Boolean))];
  const billParties = partyIds.length && Party
    ? await rows(Party, { id: { [Op.in]: partyIds } }, { attributes: ['id', 'name', 'type', 'phone'] })
    : [];

  const fundRows = funds.map((r) => ({
    id: r.id,
    date: r.date,
    reference: r.reference,
    purpose: r.purpose,
    category: r.category === 'Site Expense' ? 'Field Expense' : (r.category || ''),
    amount: num(r.amount),
    approved: num(r.approvedAmount),
    paid: num(r.paidAmount),
    status: classifyFund(r),
  }));

  const expenseRows = [
    ...expenses.filter((e) => !dead(e.status)).map((e) => ({
      id: e.id,
      source: 'Expense',
      date: ymd(e.date),
      reference: e.reference || '',
      head: e.category || e.drAccount || 'Expense',
      paidFrom: e.crAccount || '',
      amount: num(e.amount),
      status: e.status || '',
      attachment: e.attachment || '',
    })),
    ...pVouchers.filter((v) => !dead(v.status) && !v.invoiceBill).map((v) => ({
      id: v.id,
      source: 'Payment',
      date: ymd(v.date),
      reference: v.reference || v.voucherNo || '',
      head: v.titleOfWork || v.item || v.debitAccount || 'Payment',
      paidFrom: v.creditAccount || '',
      amount: num(v.amount),
      status: v.status || '',
      attachment: v.attachment || '',
    })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const documents = [];
  const pushDoc = (kind, title, date, url, href) => {
    if (!url) return;
    documents.push({ kind, title, date: date || '', url, href: href || null });
  };
  if (project && (await (async () => {
    // image is excluded from financials project payload; load a flag only
    return true;
  })())) {
    const full = Project ? await Project.findByPk(pid, { attributes: ['image'], raw: true }).catch(() => null) : null;
    if (full?.image) pushDoc('Project photo', project.name, '', 'stored');
  }
  purchases.forEach((p) => pushDoc('Purchase', p.code || 'Purchase', p.date, p.attachment, '/inventory-module/purchase-list'));
  usages.forEach((u) => pushDoc('Material usage', u.code || 'Usage', u.date, u.attachment, '/inventory-module/material_usage'));
  sales.forEach((s) => pushDoc('Flat / land sale', s.code || 'Sale', s.date, s.attachment, '/inventory-module/flat-sale'));
  expenses.forEach((e) => pushDoc('Expense', e.reference || 'Expense', ymd(e.date), e.attachment, '/accounts-module/expense_list'));

  const activity = [];
  const addAct = (date, title, text, tone, href) => {
    activity.push({ date: date || '', title, text: text || '', tone: tone || 'forest', href: href || null });
  };
  (fin.transactions || []).forEach((tx) => {
    addAct(ymd(tx.date) || tx.date, tx.label || tx.source || tx.kind, `${tx.kind || ''} · ৳${num(tx.amount).toLocaleString('en-BD')}`, tx.kind === 'cost' ? 'amber' : 'forest');
  });
  funds.forEach((r) => addAct(r.date, r.reference || 'Fund requisition', `${classifyFund(r)} · ${r.purpose || ''}`, 'forest', '/requisition-module/fund-requisition'));
  usages.forEach((u) => addAct(u.date, u.code || 'Material usage', u.titleOfWork || '', 'forest', '/inventory-module/material_usage'));
  transfersIn.concat(transfersOut).forEach((t) => addAct(t.date, t.code || 'Stock transfer', t.fromProjectId === pid ? 'Transferred out' : 'Transferred in', 'forest', '/inventory-module/stock_adjustment_list'));
  agreements.forEach((a) => addAct(a.date, a.title || a.reference || 'Agreement', '', 'forest', '/accounts-module/agreement_list'));
  activity.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const overdueAmt = overdue.reduce((s, r) => s + r.due, 0);
  const pendingRequisitions = fundRows.filter((r) => r.status === 'Pending').length
    + materials.filter((r) => !dead(r.status) && (!r.status || r.status === 'Open' || /pending|open|partial/i.test(r.status))).length
    + services.filter((r) => !dead(r.status) && (!r.status || /pending|open|draft|submitted/i.test(String(r.status)))).length;

  const attention = attentionOf({
    budget: num(project.budget),
    cost: num(fin.cost?.total),
    overdueInstallments: overdue.length,
    pendingRequisitions,
  });

  const qs = `project=${pid}`;
  const links = {
    edit: `/project-module/projects/${pid}/edit`,
    pnl: `/project-module/project-financials?${qs}`,
    costing: `/project-module/project-financials?${qs}&view=costing`,
    addUnit: `/inventory-module/flat?${qs}`,
    addSale: `/inventory-module/flat-sale/add?${qs}`,
    installments: `/inventory-module/installment-report?${qs}`,
    addPurchase: `/inventory-module/purchase?${qs}`,
    addUsage: `/inventory-module/materialusage?${qs}`,
    addTransfer: `/inventory-module/stock_adjustment?${qs}`,
    addFundReq: `/requisition-module/fund-requisition?${qs}`,
    addMaterialReq: `/requisition-module/material-requisition-add?${qs}`,
    addServiceReq: `/requisition-module/service-work-requisition-add?${qs}`,
    addExpense: `/accounts-module/expense-entry?project=${pid}`,
    addAgreement: `/accounts-module/agreement_list_add?${qs}`,
    partyList: `/accounts-module/party_list`,
  };

  return {
    ...fin,
    attention,
    overdueInstallments: overdue.length,
    overdueAmount: overdueAmt,
    pendingRequisitions,
    sales: {
      count: sales.length,
      booked: sales.filter((s) => s.status === 'Booked').length,
      sold: sales.filter((s) => s.status === 'Sold').length,
      total: sales.reduce((s, r) => s + num(r.grandTotal), 0),
      collected: sales.reduce((s, r) => s + num(r.paid), 0),
      due: sales.reduce((s, r) => s + num(r.due), 0),
      rows: cap(sales.map((s) => ({
        id: s.id,
        date: s.date,
        code: s.code,
        customer: customerName.get(s.customerId) || '',
        status: s.status,
        total: num(s.grandTotal),
        paid: num(s.paid),
        due: num(s.due),
      }))),
      installments: cap(installmentRows, 120),
      overdue: cap(overdue, 80),
    },
    unitsList: cap(flats.map((f) => ({
      id: f.id,
      code: f.code,
      unit: f.flatLandNo || f.unit || f.code,
      status: f.status || 'Available',
      size: num(f.size),
      price: num(f.grandTotal) || num(f.price),
    }))),
    materials: {
      purchasedValue: num(fin.cost?.material),
      usedValue: num(fin.notCounted?.materialUsage?.amount),
      purchases: cap(purchases.map((p) => ({
        id: p.id, date: p.date, code: p.code, total: num(p.grandTotal), paid: num(p.paid), due: num(p.due), note: p.note || p.reference || '',
      }))),
      usages: cap(usages.map((u) => ({
        id: u.id, date: u.date, code: u.code, total: num(u.grandTotal), work: u.titleOfWork || u.task || '',
      }))),
      transfers: cap(transfersIn.map((t) => ({ id: t.id, date: t.date, code: t.code, direction: 'in' }))
        .concat(transfersOut.map((t) => ({ id: t.id, date: t.date, code: t.code, direction: 'out' })))),
    },
    requisitions: {
      fund: cap(fundRows),
      material: cap(materials.map((r) => ({
        id: r.id, date: r.date, code: r.code, work: r.titleOfWork || '', total: num(r.subtotal) || num(r.grandTotal), status: r.status || '',
      }))),
      service: cap(services.map((r) => ({
        id: r.id, date: r.date, code: r.code, work: r.titleOfWork || '', status: r.status || r.priority || '',
      }))),
    },
    expenses: cap(expenseRows),
    agreements: cap(agreements.map((a) => ({
      id: a.id,
      date: a.date,
      reference: a.reference || '',
      title: a.title || '',
      parties: partiesByAgreement.get(a.id) || [],
      href: `/accounts-module/agreement_list_view/${a.id}`,
    }))),
    parties: cap(billParties.map((p) => ({
      id: p.id, name: p.name, type: p.type, phone: p.phone || '', source: 'Bills',
    }))),
    documents: cap(documents, 40),
    activity: cap(activity, 40),
    hasProjectPhoto: documents.some((d) => d.kind === 'Project photo'),
    links,
    deal: await dealSnapshot(pid).catch(() => null),
  };
}

module.exports = { projectsTrackingSummary, projectOverview };
