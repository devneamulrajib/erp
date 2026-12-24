// server/utils/projectFinancials.js
// Read-only project P&L: pulls every project-linked record in the ERP into one
// picture (funds in, cost to build, revenue earned, collections) without new
// tables. One authoritative source per money flow, so nothing is counted twice:
//
//   FUNDS IN (financing, not revenue)
//     InvestmentReceipt.amount   (cash actually collected from investors)
//     InvestorPayment.amount     (completed payouts / capital returns, subtracted)
//     AssignShare.paidAmount     (projectId; share money collected)
//   COST TO BUILD
//     Material    Purchase.grandTotal (projectId)
//                 Bill.grandTotal where the bill's contact is a Supplier
//                 (purchase orders become these bills, so POs are not counted)
//     Contractor  ContractorBill.grandTotal (projectId) plus Expense rows whose
//                 cost category is contractor
//     Labour      LabourBill.totalPayable || grandTotal (projectId) plus Expense
//                 rows whose cost category is labour
//     Site cash   FundRequisition.paidAmount (projectId; cancelled/rejected excluded)
//                 plus Expense rows whose cost category is site (Field cash)
//     Other       Expense.amount whose cost category is other, and PaymentVoucher.amount
//                 matched by project NAME (rejected excluded; payment vouchers that
//                 settle a bill, i.e. have invoiceBill, are skipped because the bill
//                 is counted)
//   REVENUE EARNED
//     FlatSale.grandTotal, LandSale.salePrice, Sale.grandTotal, AdjustmentBill.grandTotal,
//     PeriodBill.grandTotal, Bill.grandTotal where the contact is not a
//     Supplier (projectId); ReceiptVoucher.amount by project NAME when it is
//     not tied to a bill or installment.
//     Land-sale cash is a receipt voucher with installment "land-sale:<id>",
//     so it is not added again (LandSale.received is the collected part).
//     Land purchase payments are PaymentVouchers named "Land purchase" on the
//     project, counted once under other costs.
//   NOT COUNTED (shown as info only): the general `vouchers` ledger (it mirrors
//     expenses/payments above), journal and contra vouchers (adjustments and
//     transfers), material usage (consumption of stock already bought), open
//     purchase orders and work orders (commitments), agreement schedules.
// Any record whose status reads rejected/cancelled is excluded everywhere.
const { Op } = require('sequelize');

const load = (name) => {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
};
const Project = load('Project');
const Investment = load('Investment');
const InvestmentReceipt = load('InvestmentReceipt');
const InvestorPayment = load('InvestorPayment');
const InvestorPaymentLine = load('InvestorPaymentLine');
const BankAccount = load('BankAccount');
const Investor = load('Investor');
const AssignShare = load('AssignShare');
const Purchase = load('Purchase');
const Bill = load('Bill');
const ContractorBill = load('ContractorBill');
const LabourBill = load('LabourBill');
const FundRequisition = load('FundRequisition');
const Expense = load('Expense');
const PaymentVoucher = load('PaymentVoucher');
const ReceiptVoucher = load('ReceiptVoucher');
const FlatSale = load('FlatSale');
const LandSale = load('LandSale');
const Sale = load('Sale');
const AdjustmentBill = load('AdjustmentBill');
const PeriodBill = load('PeriodBill');
const Flat = load('Flat');
const Task = load('Task');
const PurchaseOrder = load('PurchaseOrder');
const MaterialUsage = load('MaterialUsage');
const JournalVoucher = load('JournalVoucher');
const Workorder = load('Workorder');
const ContractorWorkorder = load('ContractorWorkorder');
const Agreement = load('Agreement');
const ChartOfAccount = load('ChartOfAccount');
const ChartOfGroup = load('ChartOfGroup');
const { expenseCostCategory } = require('./projectCostCategory');
const { groupsById, norm } = require('./expenseAccountScope');

const num = (v) => Number(v) || 0;
const dead = (status) => /reject|cancel/i.test(String(status || ''));
const toDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const rows = (Model, where) => (Model ? Model.findAll({ where, raw: true }).catch(() => []) : Promise.resolve([]));

const COST_LABELS = {
  material: 'Material',
  contractor: 'Contractor & services',
  labour: 'Labour',
  site: 'Site cash (fund requisitions)',
  other: 'Other project expenses',
};
const REVENUE_LABELS = {
  flatSales: 'Flat / land sales',
  sales: 'Item sales',
  invoices: 'Client bills & invoices',
  receipts: 'Other receipts',
};
const FUND_LABELS = { investors: 'Investor capital', payouts: 'Investor payouts', shares: 'Share money' };
const COST_HINTS = {
  material: 'Purchases and supplier bills saved on this project',
  contractor: 'Contractor bills and contractor / service spending on this project',
  labour: 'Labour bills and site labour spending on this project',
  site: 'Paid fund requisitions and field cash recorded on this project',
  other: 'Other expenses and payments recorded on this project',
};
const REVENUE_HINTS = {
  flatSales: 'Flat sales and land deals',
  sales: 'Item sales',
  invoices: 'Client bills and invoices',
  receipts: 'Money received that is not already on a sale or bill',
};
const FUND_HINTS = {
  investors: 'Cash actually received from investors on this project',
  payouts: 'Completed payouts and capital returns to investors',
  shares: 'Share money collected for this project',
};
const COMES_FROM = {
  Investment: 'Investor receipt',
  'Investor payout': 'Investor payout',
  Share: 'Share record',
  Purchase: 'Purchase record',
  'Supplier bill': 'Supplier bill',
  Bill: 'Client bill',
  'Contractor bill': 'Contractor bill',
  'Labour bill': 'Labour bill',
  'Fund requisition': 'Fund requisition (site cash)',
  Expense: 'Expense record',
  'Payment voucher': 'Payment record',
  'Flat sale': 'Flat or land sale',
  'Land sale': 'Land sale',
  Sale: 'Item sale',
  'Adjustment bill': 'Adjustment bill',
  'Period bill': 'Period bill',
  'Receipt voucher': 'Money received',
};

function parseRange(query = {}) {
  const from = toDate(query.from);
  const to = toDate(query.to);
  if (to) to.setHours(23, 59, 59, 999);
  return { from, to };
}
const inRange = (d, { from, to }) => {
  if (!from && !to) return true;
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
};

async function supplierIds(contactIds) {
  const ids = [...new Set(contactIds.filter(Boolean))];
  if (!ids.length || !ChartOfAccount) return new Set();
  const list = await ChartOfAccount.findAll({ where: { id: ids }, attributes: ['id', 'contactType'], raw: true }).catch(() => []);
  return new Set(list.filter((c) => c.contactType === 'Supplier').map((c) => c.id));
}

// Every counted record for one project as a flat transaction list.
async function collect(project, range) {
  const id = project.id;
  const byId = { projectId: id };
  const byName = { project: project.name };
  const [
    investments, shares, purchases, bills, cBills, lBills, fundReqs, expenses, pVouchers, rVouchers,
    flatSales, landSales, sales, adjBills, periodBills,
  ] = await Promise.all([
    rows(Investment, byId), rows(AssignShare, byId), rows(Purchase, byId), rows(Bill, byId),
    rows(ContractorBill, byId), rows(LabourBill, byId), rows(FundRequisition, byId),
    rows(Expense, { [Op.or]: [{ projectId: id }, { project: project.name }] }),
    rows(PaymentVoucher, { [Op.or]: [{ projectId: id }, { project: project.name }] }),
    rows(ReceiptVoucher, { [Op.or]: [{ projectId: id }, { project: project.name }] }),
    rows(FlatSale, byId), rows(LandSale, byId), rows(Sale, byId), rows(AdjustmentBill, byId), rows(PeriodBill, byId),
  ]);
  const suppliers = await supplierIds(bills.map((b) => b.customerId));
  const [ledgerAccounts, ledgerGroups] = await Promise.all([
    ChartOfAccount
      ? ChartOfAccount.findAll({
        attributes: ['id', 'name', 'chartOfGroupId', 'costCategory'],
        raw: true,
      }).catch(() => [])
      : Promise.resolve([]),
    ChartOfGroup
      ? ChartOfGroup.findAll({
        attributes: ['id', 'name', 'section', 'underId', 'costCategory'],
        raw: true,
      }).catch(() => [])
      : Promise.resolve([]),
  ]);
  const groupMap = groupsById(ledgerGroups);
  const accountByName = new Map();
  ledgerAccounts.forEach((a) => {
    const key = norm(a.name);
    if (key && !accountByName.has(key)) {
      accountByName.set(key, {
        ...a,
        chartOfGroup: a.chartOfGroupId != null ? groupMap.get(Number(a.chartOfGroupId)) || null : null,
      });
    }
  });
  const investmentIds = investments.map((r) => r.id);
  const [receipts, payouts] = await Promise.all([
    investmentIds.length && InvestmentReceipt
      ? rows(InvestmentReceipt, { investmentId: { [Op.in]: investmentIds } })
      : Promise.resolve([]),
    investmentIds.length && InvestorPayment
      ? rows(InvestorPayment, { investmentId: { [Op.in]: investmentIds } })
      : Promise.resolve([]),
  ]);
  const receiptsByInvestment = {};
  receipts.forEach((r) => {
    if (!receiptsByInvestment[r.investmentId]) receiptsByInvestment[r.investmentId] = [];
    receiptsByInvestment[r.investmentId].push(r);
  });

  const tx = [];
  const add = (kind, category, source, r, f) => {
    if (dead(r.status)) return;
    const date = toDate(f.date);
    if (!inRange(date, range)) return;
    const amount = num(f.amount);
    if (!amount) return;
    tx.push({
      key: `${source}-${r.id}`,
      kind,
      category,
      categoryLabel: (kind === 'cost' ? COST_LABELS : kind === 'revenue' ? REVENUE_LABELS : FUND_LABELS)[category],
      comesFrom: COMES_FROM[source] || source,
      source,
      ref: f.ref || `${source} #${r.id}`,
      description: f.description || '',
      date: date ? date.toISOString() : null,
      amount,
      settled: Math.min(amount, num(f.settled ?? amount)),
      link: f.link || null,
      siteId: r.siteId || null,
      site: r.site || null,
    });
  };

  investments.forEach((r) => {
    const recs = receiptsByInvestment[r.id] || [];
    if (recs.length) {
      recs.forEach((rec) => add('fund', 'investors', 'Investment', { ...r, status: r.status }, {
        date: rec.receiptDate, amount: rec.amount, ref: rec.receiptCode || r.investmentCode,
        description: `${String(r.investmentType || '').replace(/_/g, ' ')} cash received`,
        link: `/investments/${r.id}`,
      }));
    } else {
      add('fund', 'investors', 'Investment', r, {
        date: r.investmentDate, amount: r.principalAmount, ref: r.investmentCode,
        description: `${String(r.investmentType || '').replace(/_/g, ' ')} investment`, link: `/investments/${r.id}`,
      });
    }
  });
  payouts.forEach((r) => {
    if (String(r.status || 'completed').toLowerCase() !== 'completed') return;
    add('fund', 'payouts', 'Investor payout', r, {
      date: r.paymentDate, amount: r.amount, ref: r.paymentCode,
      description: String(r.paymentType || 'payout').replace(/_/g, ' '),
      link: `/investments/${r.investmentId}`,
    });
  });
  shares.forEach((r) => add('fund', 'shares', 'Share', r, {
    date: r.createdAt, amount: r.paidAmount, ref: r.shareCode,
    description: `${num(r.noOfShare)} shares`, link: '/project-module/share-project/share-report',
  }));

  purchases.forEach((r) => add('cost', 'material', 'Purchase', r, {
    date: r.date, amount: r.grandTotal, settled: r.paid, ref: r.code, description: r.titleOfWork || r.note || 'Material purchase',
    link: '/inventory-module/purchase-list',
  }));
  bills.forEach((r) => {
    const supplier = suppliers.has(r.customerId);
    add(supplier ? 'cost' : 'revenue', supplier ? 'material' : 'invoices', supplier ? 'Supplier bill' : 'Bill', r, {
      date: r.date, amount: r.grandTotal, settled: r.paid, ref: r.code,
      description: (r.contentBody || '').replace(/<[^>]+>/g, '').slice(0, 120) || (supplier ? 'Supplier bill' : 'Client bill'),
      link: `/billing/bill/${r.id}`,
    });
  });
  cBills.forEach((r) => add('cost', 'contractor', 'Contractor bill', r, {
    date: r.date, amount: r.grandTotal, settled: r.paid, ref: r.code, description: r.titleOfWork || r.task || 'Contractor bill',
    link: `/billing/contract_bill/${r.id}`,
  }));
  lBills.forEach((r) => add('cost', 'labour', 'Labour bill', r, {
    date: r.date, amount: num(r.totalPayable) || r.grandTotal, settled: r.paid, ref: r.code,
    description: r.titleOfWork || r.task || 'Labour / worker bill', link: `/service/labor-worker-bill-add/${r.id}`,
  }));
  fundReqs.forEach((r) => {
    if (r.cancelled || r.rejected) return;
    add('cost', 'site', 'Fund requisition', r, {
      date: r.date, amount: r.paidAmount, ref: r.reference, description: r.purpose || r.category || 'Site fund',
      link: '/requisition-module/fund-requisition',
    });
  });
  expenses.forEach((r) => {
    const account = accountByName.get(norm(r.drAccount)) || null;
    const category = expenseCostCategory(r, {
      account,
      group: account?.chartOfGroup,
      groupsById: groupMap,
    });
    add('cost', category, 'Expense', r, {
      date: r.date, amount: r.amount, settled: /approved/i.test(r.status) ? r.amount : 0, ref: r.reference || `EXP-${r.id}`,
      description: [
        r.category || r.drAccount || 'Expense',
        r.crAccount ? `Paid from ${r.crAccount}` : '',
      ].filter(Boolean).join(' · '),
      link: `/accounts-module/expense/${r.id}`,
    });
  });
  pVouchers.forEach((r) => {
    if (r.invoiceBill) return; // settles a bill that is already counted
    const what = r.titleOfWork || r.item || r.comment || r.debitAccount || 'Payment';
    add('cost', 'other', 'Payment voucher', r, {
      date: r.date, amount: r.amount, ref: r.voucherNo || `PV-${r.id}`,
      description: [
        what,
        r.debitAccount && r.debitAccount !== what ? `For ${r.debitAccount}` : '',
        r.creditAccount ? `Paid from ${r.creditAccount}` : '',
      ].filter(Boolean).join(' · '),
      link: '/accounts-module/payment-list',
    });
  });

  landSales.forEach((r) => add('revenue', 'flatSales', 'Land sale', r, {
    date: r.date, amount: r.salePrice, settled: r.received, ref: r.code,
    description: r.whole ? `Sale of the whole land${r.buyerName ? ` to ${r.buyerName}` : ''}` : `Sale of part of the land${r.buyerName ? ` to ${r.buyerName}` : ''}`,
    link: '/sell/land',
  }));
  flatSales.forEach((r) => add('revenue', 'flatSales', 'Flat sale', r, {
    date: r.date, amount: r.grandTotal, settled: r.paid, ref: r.code || r.bookingNo,
    description: `Sale of a flat or land plot (${r.status || 'Booked'})`,
    link: `/inventory-module/flat-sale/add/${r.id}`,
  }));
  sales.forEach((r) => add('revenue', 'sales', 'Sale', r, {
    date: r.date, amount: r.grandTotal, settled: r.paid, ref: r.code, description: r.titleOfWork || 'Item sale',
    link: `/billing/item-sale-create/${r.id}`,
  }));
  adjBills.forEach((r) => add('revenue', 'invoices', 'Adjustment bill', r, {
    date: r.date, amount: r.grandTotal, settled: r.paid, ref: r.code, description: 'Adjustment bill',
    link: `/billing/adjustment-bill/${r.id}`,
  }));
  periodBills.forEach((r) => add('revenue', 'invoices', 'Period bill', r, {
    date: r.date, amount: r.grandTotal, settled: 0, ref: r.code, description: 'Period (percentage) bill',
    link: `/billing/period-bill-add/${r.id}`,
  }));
  rVouchers.forEach((r) => {
    if (r.invoiceBill || r.installment) return; // collection against a bill / sale already counted
    add('revenue', 'receipts', 'Receipt voucher', r, {
      date: r.date, amount: r.amount, ref: r.voucherNo || `RV-${r.id}`, description: r.titleOfWork || r.comment || 'Receipt',
      link: '/accounts-module/receipt-list',
    });
  });

  tx.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  return tx;
}

function totalsOf(tx) {
  const cost = Object.fromEntries(Object.keys(COST_LABELS).map((k) => [k, 0]));
  const revenue = Object.fromEntries(Object.keys(REVENUE_LABELS).map((k) => [k, 0]));
  const funds = Object.fromEntries(Object.keys(FUND_LABELS).map((k) => [k, 0]));
  let paidOut = 0;
  let collected = 0;
  tx.forEach((t) => {
    if (t.kind === 'cost') { cost[t.category] += t.amount; paidOut += t.settled; }
    if (t.kind === 'revenue') { revenue[t.category] += t.amount; collected += t.settled; }
    if (t.kind === 'fund') {
      funds[t.category] += t.category === 'payouts' ? -t.amount : t.amount;
    }
  });
  const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);
  const costTotal = sum(cost);
  const revenueTotal = sum(revenue);
  const fundsTotal = sum(funds);
  const profit = revenueTotal - costTotal;
  return {
    funds: { ...funds, total: fundsTotal },
    cost: { ...cost, total: costTotal, paid: paidOut, payable: Math.max(0, costTotal - paidOut) },
    revenue: { ...revenue, total: revenueTotal, collected, due: Math.max(0, revenueTotal - collected) },
    profit,
    margin: revenueTotal > 0 ? Math.round((profit / revenueTotal) * 1000) / 10 : null,
    cashPosition: fundsTotal + collected - paidOut,
  };
}

function monthlyOf(tx) {
  const map = {};
  tx.forEach((t) => {
    if (!t.date || t.kind === 'fund') return;
    const k = t.date.slice(0, 7);
    map[k] = map[k] || { cost: 0, revenue: 0 };
    map[k][t.kind] += t.amount;
  });
  const keys = Object.keys(map).sort();
  if (!keys.length) return [];
  const out = [];
  const [y0, m0] = keys[0].split('-').map(Number);
  const [y1, m1] = keys[keys.length - 1].split('-').map(Number);
  for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m += 1) {
    if (m > 12) { m = 1; y += 1; if (y > y1) break; }
    const k = `${y}-${String(m).padStart(2, '0')}`;
    const d = new Date(y, m - 1, 1);
    out.push({ month: k, label: `${d.toLocaleString('en-US', { month: 'short' })} '${String(y).slice(2)}`, ...(map[k] || { cost: 0, revenue: 0 }) });
  }
  return out.slice(-24);
}

const TYPE_LABELS = {
  project_based: 'Project profit share',
  fixed_return: 'Fixed return',
  equity: 'Equity',
};

function returnRateLabel(inv) {
  const share = num(inv.profitSharePercent);
  const roi = num(inv.expectedRoiPercent);
  if (inv.investmentType === 'fixed_return') return roi ? `${roi}% fixed` : '';
  if (inv.investmentType === 'project_based') return share ? `${share}% of project profit` : '';
  return [share ? `${share}% share` : '', roi ? `${roi}% floor` : ''].filter(Boolean).join(' · ');
}

function receiptAccountLabel(line, accountMap) {
  const account = line.bankAccountId ? accountMap[line.bankAccountId] : null;
  return account?.name || line.accountName || line.bankName || '';
}

async function fundingFor(project, range) {
  const investments = (await rows(Investment, { projectId: project.id })).filter((r) => !dead(r.status));
  const ids = investments.map((r) => r.id);
  const investorIds = [...new Set(investments.map((r) => r.investorId).filter(Boolean))];
  const [receipts, payouts, investors] = await Promise.all([
    ids.length && InvestmentReceipt ? rows(InvestmentReceipt, { investmentId: { [Op.in]: ids } }) : Promise.resolve([]),
    ids.length && InvestorPayment ? rows(InvestorPayment, { investmentId: { [Op.in]: ids } }) : Promise.resolve([]),
    investorIds.length && Investor ? rows(Investor, { id: { [Op.in]: investorIds } }) : Promise.resolve([]),
  ]);
  const receiptIds = receipts.map((r) => r.id);
  const lines = receiptIds.length && InvestorPaymentLine
    ? await rows(InvestorPaymentLine, { parentType: 'receipt', parentId: { [Op.in]: receiptIds } })
    : [];
  const accountIds = [...new Set(lines.map((l) => l.bankAccountId).filter(Boolean))];
  const accounts = accountIds.length && BankAccount
    ? await rows(BankAccount, { id: { [Op.in]: accountIds } })
    : [];
  const accountMap = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const linesByReceipt = {};
  lines.forEach((line) => {
    if (!linesByReceipt[line.parentId]) linesByReceipt[line.parentId] = [];
    linesByReceipt[line.parentId].push(line);
  });
  const investorMap = Object.fromEntries(investors.map((i) => [i.id, i]));
  const rowsOut = investments.map((inv) => {
    const recs = receipts.filter((r) => r.investmentId === inv.id && inRange(toDate(r.receiptDate), range));
    const pays = payouts.filter((p) => p.investmentId === inv.id
      && String(p.status || 'completed').toLowerCase() === 'completed'
      && inRange(toDate(p.paymentDate), range));
    const committed = num(inv.principalAmount);
    const received = recs.length || receipts.some((r) => r.investmentId === inv.id)
      ? recs.reduce((s, r) => s + num(r.amount), 0)
      : committed;
    const paidOut = pays.reduce((s, p) => s + num(p.amount), 0);
    const investor = investorMap[inv.investorId];
    const recLines = recs.flatMap((r) => linesByReceipt[r.id] || []);
    const methods = [...new Set(
      recLines.length
        ? recLines.map((l) => l.method).filter(Boolean)
        : recs.map((r) => r.paymentMethod).filter(Boolean),
    )];
    const accountsUsed = [...new Set(recLines.map((l) => receiptAccountLabel(l, accountMap)).filter(Boolean))];
    return {
      id: inv.id,
      investmentCode: inv.investmentCode,
      investorId: inv.investorId,
      investorName: investor?.name || `Investor #${inv.investorId}`,
      type: inv.investmentType,
      typeLabel: TYPE_LABELS[inv.investmentType] || String(inv.investmentType || '').replace(/_/g, ' '),
      returnRate: returnRateLabel(inv),
      profitSharePercent: num(inv.profitSharePercent),
      expectedRoiPercent: num(inv.expectedRoiPercent),
      status: inv.status,
      investmentDate: inv.investmentDate || null,
      committed,
      received,
      due: Math.max(0, committed - received),
      paidOut,
      net: received - paidOut,
      paymentMethod: methods.join(', ') || (recs.length ? '' : null),
      paymentAccount: accountsUsed.join(', ') || null,
    };
  });
  const sum = (key) => rowsOut.reduce((s, r) => s + num(r[key]), 0);
  return {
    investors: rowsOut,
    committed: sum('committed'),
    received: sum('received'),
    due: sum('due'),
    paidOut: sum('paidOut'),
    net: sum('net'),
  };
}

async function infoFor(project) {
  const byId = { projectId: project.id };
  const [flats, tasks, pos, usages, journals, workorders, cWorkorders, agreements] = await Promise.all([
    rows(Flat, byId), rows(Task, byId), rows(PurchaseOrder, byId), rows(MaterialUsage, byId),
    rows(JournalVoucher, { project: project.name }), rows(Workorder, byId), rows(ContractorWorkorder, byId),
    rows(Agreement, { [Op.or]: [{ projectId: project.id }, { project: project.name }] }),
  ]);
  const flatCount = (s) => flats.filter((f) => (f.status || 'Available') === s).length;
  const doneTasks = tasks.filter((t) => /complete|done/i.test(t.status || '')).length;
  const taskProgress = tasks.length ? Math.round(tasks.reduce((s, t) => s + num(t.progress), 0) / tasks.length) : null;
  const ratio = num(project.totalTask) > 0 ? Math.round((num(project.completeTask) / num(project.totalTask)) * 100) : null;
  const openPos = pos.filter((p) => !p.convertedToBillId && !dead(p.status));
  return {
    units: {
      total: flats.length,
      available: flatCount('Available'),
      booked: flatCount('Booked'),
      sold: flatCount('Sold'),
      unsoldValue: flats.filter((f) => f.status !== 'Sold').reduce((s, f) => s + (num(f.grandTotal) || num(f.price)), 0),
    },
    progress: {
      percent: taskProgress ?? ratio,
      tasks: tasks.length,
      tasksDone: doneTasks,
      projectTasks: num(project.totalTask),
      projectTasksDone: num(project.completeTask),
    },
    notCounted: {
      openPurchaseOrders: { count: openPos.length, amount: openPos.reduce((s, p) => s + num(p.grandTotal), 0) },
      materialUsage: { count: usages.length, amount: usages.reduce((s, u) => s + num(u.grandTotal), 0) },
      journalVouchers: { count: journals.length, amount: journals.reduce((s, j) => s + num(j.totalDebit), 0) },
      clientWorkOrders: { count: workorders.length, amount: workorders.reduce((s, w) => s + num(w.grandTotal), 0) },
      contractorWorkOrders: { count: cWorkorders.length, amount: cWorkorders.reduce((s, w) => s + num(w.grandTotal), 0) },
      agreements: { count: agreements.length },
    },
  };
}

async function projectFinancials(id, query = {}) {
  const project = await Project.findByPk(id, { attributes: { exclude: ['image'] }, raw: true });
  if (!project) return null;
  const range = parseRange(query);
  const [tx, info, funding] = await Promise.all([collect(project, range), infoFor(project), fundingFor(project, range)]);
  const totals = totalsOf(tx);
  const budget = num(project.budget);
  const dealResult = await realisedDeal(project, totals, range);
  return {
    project: {
      id: project.id, code: project.code, name: project.name,
      category: project.category === 'Land' ? 'Land' : 'Building',
      location: project.location, status: project.status,
      projectManager: project.projectManager, startDate: project.startDate, endDate: project.endDate, budget,
      closedAt: project.closedAt || null,
      workFinishedAt: project.workFinishedAt || null,
      sellingFinishedAt: project.sellingFinishedAt || null,
    },
    range: { from: query.from || null, to: query.to || null },
    labels: {
      cost: COST_LABELS, revenue: REVENUE_LABELS, funds: FUND_LABELS,
      costHint: COST_HINTS, revenueHint: REVENUE_HINTS, fundHint: FUND_HINTS,
    },
    ...totals,
    budgetUsedPct: budget > 0 ? Math.round((totals.cost.total / budget) * 1000) / 10 : null,
    ...info,
    funding,
    monthly: monthlyOf(tx),
    transactions: tx.slice(0, 500),
    transactionCount: tx.length,
    dealResult,
  };
}

async function realisedDeal(project, totals, range) {
  const { applyRealised } = require('./landDeal');
  const row = {
    id: project.id,
    name: project.name,
    code: project.code,
    category: project.category === 'Land' ? 'Land' : 'Building',
    cost: num(totals.cost.total),
    revenue: num(totals.revenue.total),
    areaValue: project.areaValue,
    linkedLandId: project.linkedLandId,
    totalUnits: project.totalUnits,
  };
  const rows = [row];
  if (project.linkedLandId) {
    const land = await Project.findByPk(project.linkedLandId, { attributes: { exclude: ['image'] }, raw: true });
    if (land) {
      const landTotals = totalsOf(await collect(land, range));
      rows.push({
        id: land.id,
        name: land.name,
        code: land.code,
        category: 'Land',
        cost: num(landTotals.cost.total),
        revenue: num(landTotals.revenue.total),
        areaValue: land.areaValue,
      });
    }
  }
  await applyRealised(rows);
  return row;
}

// Records pointing at a project id that no longer exists (e.g. a deleted and
// re-created project) — surfaced so they are not silently lost.
async function unlinkedRecords(projectIds) {
  const sources = [
    ['Investment', Investment, 'principalAmount'], ['Share', AssignShare, 'paidAmount'], ['Purchase', Purchase, 'grandTotal'],
    ['Bill', Bill, 'grandTotal'], ['Contractor bill', ContractorBill, 'grandTotal'], ['Labour bill', LabourBill, 'grandTotal'],
    ['Fund requisition', FundRequisition, 'paidAmount'], ['Flat sale', FlatSale, 'grandTotal'], ['Land sale', LandSale, 'salePrice'], ['Sale', Sale, 'grandTotal'],
    ['Adjustment bill', AdjustmentBill, 'grandTotal'], ['Period bill', PeriodBill, 'grandTotal'],
  ];
  const out = [];
  for (const [label, Model, field] of sources) {
    const list = await rows(Model, { projectId: { [Op.ne]: null, [Op.notIn]: projectIds.length ? projectIds : [0] } });
    const live = list.filter((r) => !dead(r.status));
    if (live.length) {
      out.push({ source: label, count: live.length, amount: live.reduce((s, r) => s + num(r[field]), 0), projectIds: [...new Set(live.map((r) => r.projectId))] });
    }
  }
  return out;
}

async function projectsFinancialOverview(query = {}) {
  const projects = await Project.findAll({ attributes: { exclude: ['image'] }, order: [['createdAt', 'DESC']], raw: true });
  const range = parseRange(query);
  const list = [];
  for (const p of projects) {
    const [tx, funding] = await Promise.all([collect(p, range), fundingFor(p, range)]);
    const t = totalsOf(tx);
    list.push({
      id: p.id, code: p.code, name: p.name, category: p.category === 'Land' ? 'Land' : 'Building',
      location: p.location, status: p.status, budget: num(p.budget),
      funds: t.funds.total, cost: t.cost.total, costPaid: t.cost.paid, revenue: t.revenue.total,
      collected: t.revenue.collected, profit: t.profit, margin: t.margin,
      investorCommitted: funding.committed,
      investorReceived: funding.received,
      investorDue: funding.due,
      investorFunding: funding.net,
      investorCount: funding.investors.length,
      areaValue: p.areaValue == null ? null : num(p.areaValue),
      areaUnit: p.areaUnit || '',
      sellerId: p.sellerId || null,
      sellerName: p.sellerName || '',
      purchasePrice: p.purchasePrice == null ? null : num(p.purchasePrice),
      openingPaid: num(p.openingPaid),
      openingPosted: num(p.openingPosted),
      landSource: p.landSource || null,
      linkedLandId: p.linkedLandId || null,
      landownerId: p.landownerId || null,
      landownerName: p.landownerName || '',
      floors: p.floors == null ? null : num(p.floors),
      parkingNote: p.parkingNote || '',
      parkingSpaces: p.parkingSpaces == null ? null : num(p.parkingSpaces),
      totalUnits: p.totalUnits == null ? null : num(p.totalUnits),
      landownerShareUnits: p.landownerShareUnits == null ? null : num(p.landownerShareUnits),
      deedStatus: p.deedStatus || '',
    });
  }
  const sum = (k) => list.reduce((s, r) => s + num(r[k]), 0);
  const totals = {
    funds: sum('funds'), cost: sum('cost'), revenue: sum('revenue'), collected: sum('collected'), costPaid: sum('costPaid'),
    investorCommitted: sum('investorCommitted'), investorReceived: sum('investorReceived'),
    investorDue: sum('investorDue'), investorFunding: sum('investorFunding'),
  };
  totals.profit = totals.revenue - totals.cost;
  const realised = await require('./landDeal').applyRealised(list);
  totals.realisedProfit = realised.profitAmount;
  totals.realisedLoss = realised.lossAmount;
  totals.realisedNet = realised.realisedNet;
  totals.unsoldInvestment = realised.unsoldInvestment;
  return { projects: list, totals, unlinked: await unlinkedRecords(projects.map((p) => p.id)) };
}

module.exports = { projectFinancials, projectsFinancialOverview, fundingFor };
