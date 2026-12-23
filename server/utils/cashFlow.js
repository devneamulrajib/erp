// Cash-flow helpers for Bank & Cash Accounts.
// Pure functions: no database. Receipts are inflows, payments are outflows,
// and other voucher types follow their ledger lines (debit in, credit out).

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

const SOURCE_CATEGORY = {
  sale: 'Sales collection',
  sales: 'Sales collection',
  installment: 'Installment collection',
  flatsale: 'Installment collection',
  'flat-sale': 'Installment collection',
  investment: 'Investor receipt',
  investor: 'Investor receipt',
  'investor-receipt': 'Investor receipt',
  'investor-payout': 'Investor payout',
  expense: 'Expense',
  'office-expense': 'Office expense',
  officeexpense: 'Office expense',
  purchase: 'Supplier payment',
  bill: 'Supplier payment',
  'contractor-bill': 'Contractor payment',
  contractor: 'Contractor payment',
  payslip: 'Salary payment',
  salary: 'Salary payment',
  advance: 'Salary advance',
  'employee-advance': 'Salary advance',
  'cash-handover': 'Cash handover',
  handover: 'Cash handover',
  'fund-requisition': 'Fund requisition',
};

function inferAccountType(account) {
  const stored = String(account?.accountType || '').trim().toLowerCase();
  if (stored === 'cash' || stored === 'bank' || stored === 'mfs') return stored;
  const n = String(account?.name || account?.bankName || '').toLowerCase();
  if (/(bkash|b-kash|nagad|rocket|upay|\bmfs\b|mobile)/.test(n)) return 'mfs';
  if (/(cash|petty|in hand)/.test(n)) return 'cash';
  return 'bank';
}

function typeLabel(type) {
  if (type === 'cash') return 'Cash in Hand';
  if (type === 'mfs') return 'MFS';
  return 'Bank';
}

function isCashType(type) {
  return inferAccountType({ accountType: type, name: type }) === 'cash' || type === 'cash';
}

function isPostedStatus(status) {
  if (status == null || status === '') return true;
  return String(status).toLowerCase() === 'approved';
}

function isDishonoured(row) {
  return String(row?.reconciliationStatus || '') === 'DisHonour';
}

function dayStart(value) {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dayEnd(value) {
  const d = dayStart(value);
  if (!d) return null;
  d.setHours(23, 59, 59, 999);
  return d;
}

function inRange(date, start, end) {
  const t = new Date(date).getTime();
  if (Number.isNaN(t)) return false;
  if (start && t < start.getTime()) return false;
  if (end && t > end.getTime()) return false;
  return true;
}

function beforeRange(date, start) {
  if (!start) return false;
  const t = new Date(date).getTime();
  return !Number.isNaN(t) && t < start.getTime();
}

function voucherMovements(voucher, entries) {
  const amt = Number(voucher?.amount) || 0;
  if (voucher?.type === 'Receipt') return [{ inflow: amt, outflow: 0 }];
  if (voucher?.type === 'Payment') return [{ inflow: 0, outflow: amt }];
  return (entries || []).map((e) => ({
    inflow: Number(e.debit) || 0,
    outflow: Number(e.credit) || 0,
  })).filter((m) => m.inflow || m.outflow);
}

function categoryOf(voucher) {
  if (voucher?.paymentType) return voucher.paymentType;
  const source = String(voucher?.sourceType || '').trim().toLowerCase();
  if (source && SOURCE_CATEGORY[source]) return SOURCE_CATEGORY[source];
  if (voucher?.type === 'Office Expense') return 'Office expense';
  if (voucher?.type === 'Expense') return 'Expense';
  if (voucher?.type === 'Purchase') return 'Supplier payment';
  if (voucher?.type === 'Sales') return 'Sales collection';
  if (voucher?.type === 'Contra') return 'Transfer';
  if (voucher?.type === 'Receipt') return 'Receipt';
  if (voucher?.type === 'Payment') return 'Payment';
  return voucher?.type || 'Voucher';
}

function accountNameKeys(account) {
  return [account?.name, account?.bankName, account?.accountHolder, account?.ledgerName]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
}

function matchAccountByLabel(accounts, label) {
  const wanted = String(label || '').trim().toLowerCase();
  if (!wanted) return null;
  return accounts.find((a) => accountNameKeys(a).includes(wanted))
    || accounts.find((a) => accountNameKeys(a).some((k) => wanted.includes(k) || k.includes(wanted)))
    || null;
}

function normalizeAccount(row) {
  const plain = typeof row?.get === 'function' ? row.get({ plain: true }) : { ...row };
  const accountType = inferAccountType(plain);
  return {
    ...plain,
    id: plain.id,
    name: plain.name || '',
    accountType,
    typeLabel: typeLabel(accountType),
    openingStored: Number(plain.balance) || 0,
    status: String(plain.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
  };
}

function emptyBucket(account) {
  return {
    id: account.id,
    name: account.name,
    accountType: account.accountType,
    typeLabel: account.typeLabel,
    status: account.status,
    bankName: account.bankName || '',
    accountHolder: account.accountHolder || '',
    accountNumber: account.accountNumber || '',
    branch: account.branch || '',
    notes: account.notes || '',
    custodian: account.custodian || '',
    location: account.location || '',
    chartOfAccountId: account.chartOfAccountId || null,
    openingStored: account.openingStored,
    openingBalance: account.openingStored,
    totalIncoming: 0,
    totalOutgoing: 0,
    netFlow: 0,
    currentBalance: account.openingStored,
    periodOpening: account.openingStored,
  };
}

function applyMovement(bucket, movement, { before, inPeriod }) {
  const inflow = round2(movement.inflow);
  const outflow = round2(movement.outflow);
  bucket.currentBalance = round2(bucket.currentBalance + inflow - outflow);
  if (before) bucket.periodOpening = round2(bucket.periodOpening + inflow - outflow);
  if (inPeriod) {
    bucket.totalIncoming = round2(bucket.totalIncoming + inflow);
    bucket.totalOutgoing = round2(bucket.totalOutgoing + outflow);
  }
}

function matchesSearch(row, search) {
  if (!search) return true;
  const q = String(search).trim().toLowerCase();
  if (!q) return true;
  return [row.accountName, row.category, row.reference, row.description, row.voucherNo, row.type]
    .some((v) => String(v || '').toLowerCase().includes(q));
}

function buildCashFlow({
  accounts = [],
  vouchers = [],
  contraVouchers = [],
  from,
  to,
  accountId,
  accountType,
  direction,
  search,
} = {}) {
  const start = from ? dayStart(from) : null;
  const end = to ? dayEnd(to) : null;
  const allAccounts = accounts.map(normalizeAccount);
  const selectedIds = new Set(
    allAccounts
      .filter((a) => {
        if (accountId && String(a.id) !== String(accountId)) return false;
        if (!accountType || accountType === 'all') return true;
        if (accountType === 'cash') return a.accountType === 'cash';
        if (accountType === 'bank') return a.accountType !== 'cash';
        return a.accountType === accountType;
      })
      .map((a) => String(a.id)),
  );

  const buckets = {};
  allAccounts.forEach((a) => { buckets[String(a.id)] = emptyBucket(a); });

  const ledger = [];
  const voucherNos = new Set();

  vouchers.forEach((v) => {
    if (!v || v.bankId == null) return;
    const key = String(v.bankId);
    const bucket = buckets[key];
    if (!bucket) return;
    if (!isPostedStatus(v.status) || isDishonoured(v)) return;
    if (v.voucherNo) voucherNos.add(String(v.voucherNo));

    const before = beforeRange(v.date, start);
    const inPeriod = inRange(v.date, start, end) || (!start && !end);
    voucherMovements(v, v.entries).forEach((movement, idx) => {
      applyMovement(bucket, movement, { before, inPeriod });
      if (!inPeriod || !selectedIds.has(key)) return;
      const inflow = round2(movement.inflow);
      const outflow = round2(movement.outflow);
      if (!inflow && !outflow) return;
      ledger.push({
        id: `v-${v.id}-${idx}`,
        source: 'voucher',
        voucherId: v.id,
        date: v.date,
        accountId: bucket.id,
        accountName: bucket.name,
        accountType: bucket.accountType,
        typeLabel: bucket.typeLabel,
        category: categoryOf(v),
        type: v.type,
        voucherNo: v.voucherNo || '',
        reference: v.reference || v.voucherNo || '',
        description: v.narration || v.contact?.name || categoryOf(v),
        direction: inflow >= outflow ? 'in' : 'out',
        inflow,
        outflow,
      });
    });
  });

  contraVouchers.forEach((cv) => {
    if (!cv || !isPostedStatus(cv.status) || isDishonoured(cv)) return;
    if (cv.voucherNo && voucherNos.has(String(cv.voucherNo))) return;
    const lines = cv.lines || cv.ContraVoucherLines || [];
    const before = beforeRange(cv.date, start);
    const inPeriod = inRange(cv.date, start, end) || (!start && !end);
    lines.forEach((line, idx) => {
      const account = matchAccountByLabel(allAccounts, line.account);
      if (!account) return;
      const bucket = buckets[String(account.id)];
      const movement = { inflow: Number(line.debit) || 0, outflow: Number(line.credit) || 0 };
      if (!movement.inflow && !movement.outflow) return;
      applyMovement(bucket, movement, { before, inPeriod });
      if (!inPeriod || !selectedIds.has(String(account.id))) return;
      ledger.push({
        id: `c-${cv.id}-${idx}`,
        source: 'contra',
        voucherId: cv.id,
        date: cv.date,
        accountId: bucket.id,
        accountName: bucket.name,
        accountType: bucket.accountType,
        typeLabel: bucket.typeLabel,
        category: 'Transfer',
        type: 'Contra',
        voucherNo: cv.voucherNo || '',
        reference: cv.voucherNo || '',
        description: line.note || cv.comment || `Transfer · ${line.account}`,
        direction: movement.inflow >= movement.outflow ? 'in' : 'out',
        inflow: round2(movement.inflow),
        outflow: round2(movement.outflow),
      });
    });
  });

  Object.values(buckets).forEach((b) => {
    b.netFlow = round2(b.totalIncoming - b.totalOutgoing);
    b.openingBalance = round2(b.periodOpening);
    b.currentBalance = round2(b.currentBalance);
  });

  const visibleAccounts = allAccounts
    .filter((a) => selectedIds.has(String(a.id)))
    .map((a) => buckets[String(a.id)]);

  const kpis = visibleAccounts.reduce((acc, a) => {
    if (a.accountType === 'cash') acc.totalCashBalance = round2(acc.totalCashBalance + a.currentBalance);
    else acc.totalBankBalance = round2(acc.totalBankBalance + a.currentBalance);
    acc.totalIncoming = round2(acc.totalIncoming + a.totalIncoming);
    acc.totalOutgoing = round2(acc.totalOutgoing + a.totalOutgoing);
    return acc;
  }, {
    totalBankBalance: 0,
    totalCashBalance: 0,
    totalIncoming: 0,
    totalOutgoing: 0,
    netCashFlow: 0,
    combinedBalance: 0,
  });
  kpis.netCashFlow = round2(kpis.totalIncoming - kpis.totalOutgoing);
  kpis.combinedBalance = round2(kpis.totalBankBalance + kpis.totalCashBalance);

  const dir = String(direction || 'all').toLowerCase();
  let rows = ledger.filter((r) => {
    if (dir === 'in' || dir === 'incoming') return r.inflow > 0;
    if (dir === 'out' || dir === 'outgoing') return r.outflow > 0;
    return true;
  }).filter((r) => matchesSearch(r, search));

  rows.sort((a, b) => {
    const da = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (da !== 0) return da;
    return String(a.id).localeCompare(String(b.id));
  });

  const openingForRunning = visibleAccounts.reduce((s, a) => s + (Number(a.openingBalance) || 0), 0);
  let running = round2(openingForRunning);
  rows = rows.map((r) => {
    running = round2(running + r.inflow - r.outflow);
    return { ...r, runningBalance: running };
  });

  return {
    from: start,
    to: end,
    kpis,
    accounts: visibleAccounts,
    allAccounts: allAccounts.map((a) => buckets[String(a.id)]),
    transactions: rows,
    opening: round2(openingForRunning),
    closing: rows.length ? rows[rows.length - 1].runningBalance : round2(openingForRunning),
  };
}

module.exports = {
  round2,
  inferAccountType,
  typeLabel,
  isCashType,
  isPostedStatus,
  voucherMovements,
  categoryOf,
  matchAccountByLabel,
  buildCashFlow,
  dayStart,
  dayEnd,
};
