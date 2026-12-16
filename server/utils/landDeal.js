// Land purchase schedule, building link, and the project-list figures that
// sit on top of Project P&L. P&L totals are not rewritten here: a land payment
// is a payment voucher, a land sale is a LandSale row. This file only adds
// the schedule, the labels, and the "count the land once" display rule.
const { Op } = require('sequelize');
const T = require('./dhakaTime');
const { postProjectCash, suggestAccounts, httpError, round2, num } = require('./landPosting');

const UNITS = [
  { value: 'katha', label: 'Katha' },
  { value: 'decimal', label: 'Decimal' },
  { value: 'acre', label: 'Acre' },
  { value: 'sqft', label: 'Sq ft' },
];
const UNIT_VALUES = UNITS.map((u) => u.value);
const DEED_STATUSES = [
  { value: 'not_started', label: 'Not started' },
  { value: 'agreement', label: 'Agreement signed' },
  { value: 'registered', label: 'Registered' },
];
const REMIND_CHOICES = [0, 1, 3, 7];

const HOW = {
  invested: 'Total invested is money already paid on the project: land payments, materials, contractor, labour, site cash and other costs. It is the same figure as Project P&L. The price still owed to a seller is shown on the card and is not added until it is paid.',
  salesReceived: 'Sales received is cash already collected from buyers. The sale price is the full agreed amount, including what is still due.',
  upcoming: 'Upcoming collections are customer installments (and land-sale dates) due in the next 30 days, including today.',
  overdue: 'Overdue is customer money whose date has passed and is not fully paid.',
  profit: 'Profit is the sale price minus total invested, added up where the sale price is higher.',
  loss: 'Loss is total invested minus the sale price, added up where the cost is higher.',
  landOnce: 'When a building uses our own land, that land cost is shown on the building. The total at the top counts it once. Profit on that building uses the land cost; the land project does not subtract it again.',
};

function unitLabel(value) {
  return UNITS.find((u) => u.value === value)?.label || value || '';
}

function areaLabel(value, unit) {
  if (value == null || value === '' || !(num(value) > 0)) return '';
  const n = num(value).toLocaleString('en-BD', { maximumFractionDigits: 2 });
  const u = unitLabel(unit);
  return u ? `${n} ${u}` : n;
}

function ymd(v) {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function blank(v) {
  return v === undefined || v === null || v === '';
}

function models() {
  return {
    Project: require('../models/Project'),
    LandPurchaseInstallment: require('../models/LandPurchaseInstallment'),
    LandSale: require('../models/LandSale'),
    LandSaleReceipt: require('../models/LandSaleReceipt'),
    ChartOfAccount: require('../models/ChartOfAccount'),
    PaymentVoucher: require('../models/PaymentVoucher'),
    Voucher: require('../models/Voucher'),
    Flat: require('../models/Flat'),
    FlatSale: require('../models/FlatSale'),
    FlatSaleInstallment: require('../models/FlatSaleInstallment'),
  };
}

async function accountMap(ids) {
  const { ChartOfAccount } = models();
  const clean = [...new Set(ids.filter(Boolean))];
  if (!clean.length) return new Map();
  const rows = await ChartOfAccount.findAll({
    where: { id: { [Op.in]: clean } },
    attributes: ['id', 'name', 'code', 'contactType'],
    raw: true,
  });
  return new Map(rows.map((r) => [r.id, r]));
}

async function validateDeal(body, currentId) {
  const category = body.category === 'Land' ? 'Land' : (body.category === 'Building' ? 'Building' : null);
  if (!category || !body.dealForm) return;
  const { Project } = models();
  if (category === 'Land') {
    if (!String(body.location || '').trim()) throw httpError(400, 'Add the location.');
    if (!(num(body.areaValue) > 0)) throw httpError(400, 'Add the land area.');
    if (!UNIT_VALUES.includes(body.areaUnit)) throw httpError(400, 'Choose katha, decimal, acre or sq ft.');
    if (!(num(body.purchasePrice) > 0)) throw httpError(400, 'Add the price you agreed to pay.');
    if (num(body.openingPaid) < 0) throw httpError(400, 'Amount already paid cannot be negative.');
    if (num(body.openingPaid) - num(body.purchasePrice) > 0.009) {
      throw httpError(400, 'Amount already paid is higher than the agreed price.');
    }
  }
  if (category === 'Building') {
    if (body.landSource !== 'own_land' && body.landSource !== 'customer_land') {
      throw httpError(400, 'Say whether this building is on our land or on the customer’s land.');
    }
    if (!(num(body.floors) >= 1)) throw httpError(400, 'Add how many floors will be built.');
    if (body.landSource === 'own_land') {
      if (!body.linkedLandId) throw httpError(400, 'Choose the land this building sits on.');
      const land = await Project.findByPk(body.linkedLandId);
      if (!land || land.category !== 'Land') throw httpError(400, 'Link one of your land projects.');
      const where = { linkedLandId: land.id };
      if (currentId) where.id = { [Op.ne]: currentId };
      const other = await Project.findOne({ where });
      if (other) throw httpError(400, `That land is already linked to ${other.name}.`);
    }
  }
}

function setOpt(project, key, value) {
  if (value === undefined) return;
  project[key] = blank(value) ? null : value;
}

function setInt(project, key, value) {
  if (value === undefined) return;
  if (blank(value)) {
    project[key] = null;
    return;
  }
  const n = parseInt(value, 10);
  project[key] = Number.isFinite(n) ? n : null;
}

async function saveSchedule(project, list) {
  if (!Array.isArray(list)) return;
  const { LandPurchaseInstallment } = models();
  const existing = await LandPurchaseInstallment.findAll({ where: { projectId: project.id } });
  const kept = new Set();
  for (const row of list) {
    const amount = round2(row.amount);
    const dueDate = ymd(row.dueDate);
    if (!dueDate || !(amount > 0)) continue;
    const remindDays = REMIND_CHOICES.includes(Number(row.remindDays)) ? Number(row.remindDays) : 1;
    if (row.id) {
      const inst = existing.find((e) => String(e.id) === String(row.id));
      if (!inst) continue;
      kept.add(inst.id);
      if (inst.status === 'paid') continue;
      const dateChanged = inst.dueDate !== dueDate;
      inst.dueDate = dueDate;
      inst.amount = Math.max(amount, num(inst.paidAmount)).toFixed(2);
      inst.remindDays = remindDays;
      if (row.note !== undefined) inst.note = row.note || '';
      if (dateChanged) {
        inst.remindedBefore = false;
        inst.remindedDue = false;
      }
      const paid = num(inst.paidAmount);
      inst.status = paid <= 0 ? 'pending' : (paid + 0.009 >= num(inst.amount) ? 'paid' : 'partial');
      await inst.save();
    } else {
      const created = await LandPurchaseInstallment.create({
        projectId: project.id,
        dueDate,
        amount,
        paidAmount: 0,
        status: 'pending',
        remindDays,
        note: row.note || '',
      });
      kept.add(created.id);
    }
  }
  for (const inst of existing) {
    if (!kept.has(inst.id) && inst.status !== 'paid' && num(inst.paidAmount) <= 0) {
      await inst.destroy();
    }
  }
}

async function maybePostOpening(project, body, user) {
  if (!body.recordOpening) return null;
  const target = round2(body.openingPaid != null ? body.openingPaid : project.openingPaid);
  const already = round2(project.openingPosted);
  const delta = round2(target - already);
  if (!(delta > 0)) return null;
  const posted = await postProjectCash({
    direction: 'out',
    amount: delta,
    date: body.openingDate || T.todayStr(),
    project,
    debitAccountId: body.debitAccountId,
    creditAccountId: body.creditAccountId,
    narration: `Land purchase · ${project.name}${project.sellerName ? ` · ${project.sellerName}` : ''}`,
    reference: `LP-OPEN-${project.code || project.id}`,
    addedBy: user?.name || 'Admin',
  });
  project.openingPosted = round2(already + delta);
  project.openingVoucherId = posted.voucher?.id || project.openingVoucherId;
  project.openingPaymentVoucherId = posted.paymentVoucher?.id || project.openingPaymentVoucherId;
  await project.save();
  return posted;
}

async function saveDeal(project, body, user) {
  if (!body || !body.dealForm) return { accountingError: null };
  await validateDeal({ ...body, category: project.category }, project.id);

  if (project.category === 'Land') {
    if (body.areaValue !== undefined) {
      project.areaValue = blank(body.areaValue) ? null : Number(num(body.areaValue).toFixed(4));
    }
    if (body.areaUnit !== undefined) {
      project.areaUnit = UNIT_VALUES.includes(body.areaUnit) ? body.areaUnit : null;
    }
    setInt(project, 'sellerId', body.sellerId);
    setOpt(project, 'sellerName', body.sellerName);
    if (body.purchasePrice !== undefined) {
      project.purchasePrice = blank(body.purchasePrice) ? null : Number(num(body.purchasePrice).toFixed(2));
    }
    if (body.openingPaid !== undefined) {
      project.openingPaid = blank(body.openingPaid) ? 0 : Number(num(body.openingPaid).toFixed(2));
    }
    setOpt(project, 'deedStatus', body.deedStatus);
    if (body.deedDate !== undefined) project.deedDate = ymd(body.deedDate) || null;
    setOpt(project, 'dealNote', body.dealNote);
    project.landSource = null;
    project.linkedLandId = null;
  }

  if (project.category === 'Building') {
    project.landSource = body.landSource === 'customer_land' ? 'customer_land' : 'own_land';
    if (project.landSource === 'customer_land') {
      project.linkedLandId = null;
      setInt(project, 'landownerId', body.landownerId);
      setOpt(project, 'landownerName', body.landownerName);
      setInt(project, 'landownerShareUnits', body.landownerShareUnits);
    } else {
      setInt(project, 'linkedLandId', body.linkedLandId);
      project.landownerId = null;
      project.landownerName = null;
      project.landownerShareUnits = null;
    }
    setInt(project, 'floors', body.floors);
    setOpt(project, 'parkingNote', body.parkingNote);
    setInt(project, 'parkingSpaces', body.parkingSpaces);
    setInt(project, 'totalUnits', body.totalUnits);
    setOpt(project, 'dealNote', body.dealNote);
    if (body.budget !== undefined) {
      project.budget = blank(body.budget) ? null : num(body.budget);
    }
  }

  await project.save();
  if (project.category === 'Land') await saveSchedule(project, body.installments);

  let accountingError = null;
  if (project.category === 'Land') {
    try {
      await maybePostOpening(project, body, user);
    } catch (err) {
      accountingError = err.message;
    }
  }
  return { accountingError };
}

async function payInstallment(projectId, installmentId, body, user) {
  const { Project, LandPurchaseInstallment, PaymentVoucher, Voucher } = models();
  const project = await Project.findByPk(projectId);
  if (!project) throw httpError(404, 'Project not found');
  const inst = await LandPurchaseInstallment.findOne({ where: { id: installmentId, projectId: project.id } });
  if (!inst) throw httpError(404, 'That payment date was not found');
  const remaining = round2(num(inst.amount) - num(inst.paidAmount));
  if (!(remaining > 0) || inst.status === 'paid') throw httpError(400, 'This date is already paid');
  const amount = round2(body.amount == null || body.amount === '' ? remaining : body.amount);
  if (!(amount > 0)) throw httpError(400, 'Amount must be greater than 0');
  if (amount - remaining > 0.009) throw httpError(400, 'That is more than what is left on this date');

  let posted;
  if (body.paymentVoucherId) {
    const pv = await PaymentVoucher.findByPk(body.paymentVoucherId);
    if (!pv) throw httpError(404, 'That payment voucher was not found');
    if (num(pv.amount) + 0.05 < amount) {
      throw httpError(400, 'That payment voucher is smaller than the amount you are marking');
    }
    const tagged = String(pv.project || '').trim();
    if (tagged && tagged !== project.name) {
      throw httpError(400, 'That payment is already tagged to another project');
    }
    if (!tagged) {
      pv.project = project.name;
      if (!pv.titleOfWork) pv.titleOfWork = `Land purchase · ${project.name}`;
      if (!pv.item) pv.item = 'Land purchase';
      await pv.save();
    }
    posted = {
      paymentVoucher: pv,
      voucher: body.voucherId ? await Voucher.findByPk(body.voucherId) : null,
    };
  } else {
    posted = await postProjectCash({
      direction: 'out',
      amount,
      date: ymd(body.date) || T.todayStr(),
      project,
      debitAccountId: body.debitAccountId,
      creditAccountId: body.creditAccountId,
      narration: `Land purchase · ${project.name}${project.sellerName ? ` · ${project.sellerName}` : ''}`,
      reference: `LP-${project.code || project.id}-${inst.id}`,
      addedBy: user?.name || 'Admin',
      existingVoucherId: body.voucherId || null,
    });
  }

  inst.paidAmount = round2(num(inst.paidAmount) + amount);
  inst.status = num(inst.paidAmount) + 0.009 >= num(inst.amount) ? 'paid' : 'partial';
  inst.paidOn = ymd(body.date) || T.todayStr();
  if (posted.voucher) inst.voucherId = posted.voucher.id;
  if (posted.paymentVoucher) inst.paymentVoucherId = posted.paymentVoucher.id;
  if (body.debitAccountId) inst.debitAccountId = body.debitAccountId;
  if (body.creditAccountId) inst.creditAccountId = body.creditAccountId;
  if (body.note) inst.note = body.note;
  await inst.save();
  return {
    installment: inst,
    voucherId: posted.voucher?.id || null,
    voucherNo: posted.voucher?.voucherNo || null,
    paymentVoucherId: posted.paymentVoucher?.id || null,
    paymentVoucherNo: posted.paymentVoucher?.voucherNo || null,
  };
}

function paidToSeller(project, installments) {
  const fromDates = (installments || []).reduce((s, r) => s + num(r.paidAmount), 0);
  return round2(Math.max(num(project.openingPaid), num(project.openingPosted)) + fromDates);
}

function stillOwed(project, installments) {
  if (project.purchasePrice == null || project.purchasePrice === '') {
    return round2((installments || []).reduce((s, r) => s + Math.max(0, num(r.amount) - num(r.paidAmount)), 0));
  }
  return round2(Math.max(0, num(project.purchasePrice) - paidToSeller(project, installments)));
}

function soldStatusOf(project, sales) {
  if (project.category !== 'Land') return null;
  if (!sales.length) return 'Not sold';
  if (sales.some((s) => s.whole)) return 'Sold';
  const area = num(project.areaValue);
  const soldArea = sales.reduce((s, r) => s + num(r.saleArea), 0);
  if (area > 0 && soldArea + 0.0001 >= area) return 'Sold';
  return 'Part sold';
}

function nextPayDate(installments, today) {
  const open = (installments || [])
    .filter((r) => num(r.amount) - num(r.paidAmount) > 0.009 && r.dueDate)
    .map((r) => r.dueDate)
    .sort();
  if (!open.length) return null;
  return open.find((d) => d >= today) || open[0];
}

async function listAccounts() {
  const { ChartOfAccount } = models();
  const accounts = await ChartOfAccount.findAll({
    attributes: ['id', 'name', 'code', 'contactType'],
    order: [['name', 'ASC']],
    raw: true,
  });
  const people = accounts.filter((a) => ['Customer', 'Supplier', 'Investor'].includes(a.contactType));
  return {
    accounts,
    sellers: people.filter((a) => a.contactType === 'Supplier'),
    buyers: people.filter((a) => a.contactType === 'Customer'),
    landowners: people.filter((a) => a.contactType === 'Customer' || a.contactType === 'Supplier'),
    books: accounts.filter((a) => !['Customer', 'Supplier', 'Investor'].includes(a.contactType)),
    suggested: suggestAccounts(accounts),
  };
}

async function landChoices(currentBuildingId) {
  const { Project } = models();
  const [lands, buildings] = await Promise.all([
    Project.findAll({
      where: { category: 'Land' },
      attributes: ['id', 'name', 'code', 'location', 'areaValue', 'areaUnit', 'status'],
      order: [['name', 'ASC']],
      raw: true,
    }),
    Project.findAll({
      where: { linkedLandId: { [Op.ne]: null } },
      attributes: ['id', 'name', 'code', 'linkedLandId'],
      raw: true,
    }),
  ]);
  const taken = new Map();
  buildings.forEach((b) => {
    if (currentBuildingId && String(b.id) === String(currentBuildingId)) return;
    taken.set(b.linkedLandId, b);
  });
  return lands.map((l) => ({
    id: l.id,
    name: l.name,
    code: l.code,
    location: l.location || '',
    areaLabel: areaLabel(l.areaValue, l.areaUnit),
    takenBy: taken.get(l.id)?.name || null,
  }));
}

async function dealOptions(currentBuildingId) {
  const [accounts, lands] = await Promise.all([
    listAccounts(),
    landChoices(currentBuildingId),
  ]);
  return {
    units: UNITS,
    deedStatuses: DEED_STATUSES,
    remindChoices: [
      { value: 1, label: '1 day before, and on the day' },
      { value: 3, label: '3 days before, and on the day' },
      { value: 7, label: '7 days before, and on the day' },
      { value: 0, label: 'Only on the day' },
    ],
    ...accounts,
    lands,
  };
}

async function loadInstallments(projectIds) {
  const { LandPurchaseInstallment } = models();
  if (!projectIds.length) return [];
  return LandPurchaseInstallment.findAll({
    where: { projectId: { [Op.in]: projectIds } },
    order: [['dueDate', 'ASC'], ['id', 'ASC']],
    raw: true,
  });
}

async function loadSales(projectIds) {
  const { LandSale } = models();
  if (!projectIds.length) return [];
  return LandSale.findAll({
    where: { projectId: { [Op.in]: projectIds } },
    order: [['date', 'DESC'], ['id', 'DESC']],
    raw: true,
  });
}

function groupBy(rows, key) {
  const map = new Map();
  rows.forEach((r) => {
    const id = Number(r[key]);
    const list = map.get(id) || [];
    list.push(r);
    map.set(id, list);
  });
  return map;
}

async function dealSnapshot(projectId) {
  const { Project } = models();
  const project = await Project.findByPk(projectId, { attributes: { exclude: ['image'] } });
  if (!project) return null;
  const plain = project.get({ plain: true });
  const [installments, sales, names, options] = await Promise.all([
    loadInstallments([project.id]),
    loadSales([project.id]),
    accountMap([plain.sellerId, plain.landownerId, plain.linkedLandId]),
    dealOptions(plain.category === 'Building' ? plain.id : null),
  ]);
  let linkedLand = null;
  if (plain.linkedLandId) {
    const land = await Project.findByPk(plain.linkedLandId, {
      attributes: ['id', 'name', 'code', 'location', 'areaValue', 'areaUnit', 'purchasePrice'],
      raw: true,
    });
    if (land) {
      linkedLand = {
        id: land.id,
        name: land.name,
        code: land.code,
        location: land.location || '',
        areaLabel: areaLabel(land.areaValue, land.areaUnit),
        purchasePrice: land.purchasePrice == null ? null : num(land.purchasePrice),
      };
    }
  }
  const seller = names.get(plain.sellerId);
  const owner = names.get(plain.landownerId);
  return {
    project: {
      ...plain,
      areaValue: plain.areaValue == null ? null : num(plain.areaValue),
      purchasePrice: plain.purchasePrice == null ? null : num(plain.purchasePrice),
      openingPaid: num(plain.openingPaid),
      openingPosted: num(plain.openingPosted),
      sellerName: plain.sellerName || seller?.name || '',
      landownerName: plain.landownerName || owner?.name || '',
      areaLabel: areaLabel(plain.areaValue, plain.areaUnit),
      paidToSeller: paidToSeller(plain, installments),
      stillOwed: stillOwed(plain, installments),
      nextPayDate: nextPayDate(installments, T.todayStr()),
      soldStatus: soldStatusOf(plain, sales),
    },
    installments: installments.map((r) => ({
      ...r,
      amount: num(r.amount),
      paidAmount: num(r.paidAmount),
      left: round2(Math.max(0, num(r.amount) - num(r.paidAmount))),
    })),
    sales: sales.map((r) => ({
      ...r,
      salePrice: num(r.salePrice),
      received: num(r.received),
      due: num(r.due),
      saleArea: r.saleArea == null ? null : num(r.saleArea),
    })),
    linkedLand,
    options,
  };
}

function installmentDue(inst) {
  if (inst.paid) return 0;
  return Math.max(0, num(inst.amount) - num(inst.recovered));
}

async function enrichTracking(rows) {
  const today = T.todayStr();
  const until = T.addDays(today, 30);
  const ids = rows.map((r) => r.id);
  const { Flat, FlatSale, FlatSaleInstallment, Project } = models();
  const [installments, sales, flats, flatSales] = await Promise.all([
    loadInstallments(ids),
    loadSales(ids),
    ids.length && Flat ? Flat.findAll({
      where: { projectId: { [Op.in]: ids } },
      attributes: ['id', 'projectId', 'status'],
      raw: true,
    }).catch(() => []) : [],
    ids.length && FlatSale ? FlatSale.findAll({
      where: { projectId: { [Op.in]: ids } },
      attributes: ['id', 'projectId'],
      raw: true,
    }).catch(() => []) : [],
  ]);
  const flatInst = flatSales.length && FlatSaleInstallment
    ? await FlatSaleInstallment.findAll({
      where: { flatSaleId: { [Op.in]: flatSales.map((s) => s.id) } },
      raw: true,
    }).catch(() => [])
    : [];
  const saleProject = new Map(flatSales.map((s) => [s.id, s.projectId]));
  const instByProject = groupBy(installments, 'projectId');
  const salesByProject = groupBy(sales, 'projectId');
  const names = await accountMap(rows.flatMap((r) => [r.sellerId, r.landownerId]));
  const landRows = await Project.findAll({
    where: { id: { [Op.in]: ids.length ? ids : [0] } },
    attributes: ['id', 'name', 'code'],
    raw: true,
  });
  const nameOf = new Map(landRows.map((p) => [p.id, p]));

  const upcomingPay = [];
  const upcomingIn = [];
  let flatsSold = 0;
  let flatsAvailable = 0;
  let flatsBooked = 0;
  flats.forEach((f) => {
    if (f.status === 'Sold') flatsSold += 1;
    else if (f.status === 'Booked') flatsBooked += 1;
    else flatsAvailable += 1;
  });

  const customerDue = {};
  flatInst.forEach((inst) => {
    const pid = saleProject.get(inst.flatSaleId);
    if (!pid) return;
    const left = installmentDue(inst);
    if (!(left > 0)) return;
    const date = ymd(inst.date);
    const bucket = customerDue[pid] || { upcoming: 0, overdue: 0 };
    if (date && date < today) bucket.overdue += left;
    else if (date && date <= until) bucket.upcoming += left;
    customerDue[pid] = bucket;
    if (date && date < today) {
      upcomingIn.push({ kind: 'overdue', projectId: pid, date, amount: left, label: 'Flat installment' });
    } else if (date && date <= until) {
      upcomingIn.push({ kind: 'upcoming', projectId: pid, date, amount: left, label: 'Flat installment' });
    }
  });

  rows.forEach((row) => {
    const mine = instByProject.get(Number(row.id)) || [];
    const mineSales = salesByProject.get(Number(row.id)) || [];
    row.areaLabel = areaLabel(row.areaValue, row.areaUnit);
    row.purchasePrice = row.purchasePrice == null ? null : num(row.purchasePrice);
    row.paidToSeller = paidToSeller(row, mine);
    row.stillOwed = stillOwed(row, mine);
    row.nextPayDate = nextPayDate(mine, today);
    row.soldStatus = soldStatusOf(row, mineSales);
    row.sellerName = row.sellerName || names.get(row.sellerId)?.name || '';
    row.landownerName = row.landownerName || names.get(row.landownerId)?.name || '';
    row.openingInAccounts = num(row.openingPosted) > 0;
    const cust = customerDue[row.id] || { upcoming: 0, overdue: 0 };
    mineSales.forEach((sale) => {
      const left = num(sale.due);
      const date = ymd(sale.nextCollectionDate);
      if (!(left > 0) || !date) return;
      if (date < today) {
        cust.overdue += left;
        upcomingIn.push({ kind: 'overdue', projectId: row.id, date, amount: left, label: 'Land sale' });
      } else if (date <= until) {
        cust.upcoming += left;
        upcomingIn.push({ kind: 'upcoming', projectId: row.id, date, amount: left, label: 'Land sale' });
      }
    });
    const landOverdue = mineSales.reduce((s, sale) => {
      const date = ymd(sale.nextCollectionDate);
      return s + (date && date < today ? num(sale.due) : 0);
    }, 0);
    row.overdueAmount = round2(num(row.overdueAmount) + landOverdue);
    row.upcomingCollections = round2(cust.upcoming);

    mine.forEach((inst) => {
      const left = round2(num(inst.amount) - num(inst.paidAmount));
      if (!(left > 0) || !inst.dueDate) return;
      upcomingPay.push({
        projectId: row.id,
        projectName: row.name,
        code: row.code,
        dueDate: inst.dueDate,
        amount: left,
        seller: row.sellerName || '',
        overdue: inst.dueDate < today,
        installmentId: inst.id,
      });
    });
    if (row.category === 'Land' && row.nextPayDate && row.nextPayDate < today && row.stillOwed > 0) {
      const flags = row.attention || [];
      if (!flags.some((f) => f.key === 'sellerOverdue')) {
        row.attention = [...flags, { key: 'sellerOverdue', label: 'Seller payment overdue' }];
      }
    }
  });

  const costOf = new Map(rows.map((r) => [Number(r.id), num(r.cost)]));
  const claimed = new Set();
  rows.filter((r) => r.category === 'Building' && r.linkedLandId).forEach((r) => {
    const landId = Number(r.linkedLandId);
    if (claimed.has(landId) || !costOf.has(landId)) {
      r.linkedLandCost = 0;
      r.landAlreadyUsed = claimed.has(landId);
      return;
    }
    claimed.add(landId);
    r.linkedLandCost = costOf.get(landId);
    const land = nameOf.get(landId);
    r.linkedLand = land ? { id: land.id, name: land.name, code: land.code } : { id: landId };
  });
  rows.forEach((r) => {
    if (r.linkedLandCost == null) r.linkedLandCost = 0;
    const absorbed = r.category === 'Land' && claimed.has(Number(r.id));
    r.costInBuilding = absorbed;
    if (absorbed) {
      const building = rows.find((b) => Number(b.linkedLandId) === Number(r.id) && b.linkedLandCost > 0);
      r.countedInBuilding = building ? { id: building.id, name: building.name, code: building.code } : null;
    } else {
      r.countedInBuilding = null;
    }
    const basis = absorbed ? 0 : round2(num(r.cost) + num(r.linkedLandCost));
    r.invested = r.category === 'Building'
      ? round2(num(r.cost) + num(r.linkedLandCost))
      : round2(num(r.cost));
    const result = round2(num(r.revenue) - basis);
    r.result = result;
    r.profitAmount = result > 0 ? result : 0;
    r.lossAmount = result < 0 ? round2(-result) : 0;
  });

  const landProjects = rows.filter((r) => r.category === 'Land');
  const sum = (list, key) => round2(list.reduce((s, r) => s + num(r[key]), 0));
  upcomingPay.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  upcomingIn.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return {
    projects: rows,
    upcomingPayments: upcomingPay.slice(0, 12),
    upcomingCollections: upcomingIn.filter((r) => r.kind === 'upcoming').slice(0, 8),
    totals: {
      invested: sum(rows, 'cost'),
      salesReceived: sum(rows, 'collected'),
      salesValue: sum(rows, 'revenue'),
      upcomingCollections: sum(rows, 'upcomingCollections'),
      overdueAmount: sum(rows, 'overdueAmount'),
      profitAmount: sum(rows, 'profitAmount'),
      lossAmount: sum(rows, 'lossAmount'),
      landSold: landProjects.filter((r) => r.soldStatus === 'Sold').length,
      landAvailable: landProjects.filter((r) => r.soldStatus !== 'Sold').length,
      landPartSold: landProjects.filter((r) => r.soldStatus === 'Part sold').length,
      flatsSold,
      flatsAvailable,
      flatsBooked,
      windowDays: 30,
    },
    how: HOW,
  };
}

module.exports = {
  HOW,
  UNITS,
  validateDeal,
  saveDeal,
  payInstallment,
  dealOptions,
  dealSnapshot,
  enrichTracking,
  areaLabel,
  paidToSeller,
  stillOwed,
  soldStatusOf,
};
