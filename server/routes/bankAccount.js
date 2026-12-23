const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const {
  BankAccount, Voucher, VoucherEntry, ContraVoucher, ContraVoucherLine, Party,
} = require('../models/associations');
const { inferAccountType, buildCashFlow } = require('../utils/cashFlow');
const { wireLedger } = require('../utils/bankCashLedger');
const { postedVoucherWhere } = require('../utils/doubleEntry');

const clean = (v) => String(v ?? '').trim();
const num = (v) => (v === '' || v == null ? 0 : Number(v) || 0);

function publicAccount(row) {
  const plain = typeof row?.get === 'function' ? row.get({ plain: true }) : { ...row };
  const accountType = inferAccountType(plain);
  return {
    ...plain,
    accountType,
    status: String(plain.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
  };
}

function displayName(body, accountType) {
  if (accountType === 'cash') return clean(body.name || body.cashAccountName);
  const holder = clean(body.accountHolder || body.name);
  const bankName = clean(body.bankName);
  const accountNumber = clean(body.accountNumber);
  if (clean(body.name)) return clean(body.name);
  if (bankName && accountNumber) return `${bankName} - ${accountNumber}`;
  return holder || bankName;
}

function readPayload(body, existing = {}) {
  const requested = clean(body.accountType || existing.accountType).toLowerCase();
  const accountType = requested === 'cash' || requested === 'mfs' ? requested : (requested === 'bank' ? 'bank' : inferAccountType({ ...existing, ...body }));
  const name = displayName({ ...existing, ...body }, accountType) || clean(existing.name);
  return {
    name,
    accountType,
    bankName: accountType === 'cash' ? '' : clean(body.bankName ?? existing.bankName),
    accountHolder: accountType === 'cash' ? '' : clean(body.accountHolder ?? existing.accountHolder ?? name),
    accountNumber: accountType === 'cash' ? '' : clean(body.accountNumber ?? existing.accountNumber),
    branch: accountType === 'cash' ? '' : clean(body.branch ?? existing.branch),
    notes: body.notes !== undefined ? clean(body.notes) : (existing.notes || ''),
    status: clean(body.status || existing.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
    custodian: accountType === 'cash' ? clean(body.custodian ?? existing.custodian) : '',
    location: accountType === 'cash' ? clean(body.location ?? existing.location) : '',
    balance: body.balance !== undefined || body.openingBalance !== undefined
      ? num(body.openingBalance ?? body.balance)
      : num(existing.balance),
  };
}

// Receipt adds to the bank, Payment subtracts. Other types use their entries.
function movementsOf(v, entriesByVoucher) {
  const amt = Number(v.amount) || 0;
  if (v.type === 'Receipt') return [{ debit: amt, credit: 0 }];
  if (v.type === 'Payment') return [{ debit: 0, credit: amt }];
  return (entriesByVoucher[v.id] || []).map((e) => ({
    debit: Number(e.debit) || 0,
    credit: Number(e.credit) || 0,
  }));
}

async function loadEntries(vouchers) {
  const ids = vouchers.filter((v) => v.type !== 'Receipt' && v.type !== 'Payment').map((v) => v.id);
  const map = {};
  if (!ids.length) return map;
  const entries = await VoucherEntry.findAll({ where: { voucherId: { [Op.in]: ids } } });
  entries.forEach((e) => {
    if (!map[e.voucherId]) map[e.voucherId] = [];
    map[e.voucherId].push(e);
  });
  return map;
}

async function findNameClash(name, excludeId) {
  const wanted = clean(name).toLowerCase();
  if (!wanted) return null;
  const rows = await BankAccount.findAll({ attributes: ['id', 'name'] });
  return rows.find((r) => clean(r.name).toLowerCase() === wanted && String(r.id) !== String(excludeId || '')) || null;
}

// Live balance for every bank: opening balance + receipts - payments
router.get('/summary', auth, async (req, res) => {
  try {
    const banks = await BankAccount.findAll();
    const vouchers = await Voucher.findAll({
      where: {
        bankId: { [Op.ne]: null },
        reconciliationStatus: { [Op.ne]: 'DisHonour' },
      },
    });
    const entriesByVoucher = await loadEntries(vouchers);

    const out = {};
    banks.forEach((b) => {
      out[b.id] = { current: Number(b.balance) || 0, received: 0, paid: 0, pendingCheques: 0 };
    });

    vouchers.forEach((v) => {
      const s = out[v.bankId];
      if (!s) return;
      movementsOf(v, entriesByVoucher).forEach((m) => {
        s.current += m.debit - m.credit;
        s.received += m.debit;
        s.paid += m.credit;
      });
      if (v.ifCheque && v.reconciliationStatus === 'Pending') {
        s.pendingCheques += Number(v.amount) || 0;
      }
    });

    res.json(out);
  } catch (err) {
    console.error('GET /bank-accounts/summary failed:', err);
    res.status(500).json({ message: err.message });
  }
});

// Incoming / outgoing cash flow across Bank and Cash in Hand accounts.
router.get('/cash-flow', auth, async (req, res) => {
  try {
    const { from, to, accountId, accountType, direction, search } = req.query;
    const accounts = await BankAccount.findAll({ order: [['name', 'ASC']] });
    const vouchers = await Voucher.findAll({
      where: postedVoucherWhere({ bankId: { [Op.ne]: null } }),
      include: [
        { model: VoucherEntry, as: 'entries' },
        { model: Party, as: 'contact', attributes: ['id', 'name'] },
      ],
      order: [['date', 'ASC'], ['id', 'ASC']],
    });

    let contraVouchers = [];
    try {
      contraVouchers = await ContraVoucher.findAll({
        include: [{ model: ContraVoucherLine }],
        order: [['date', 'ASC'], ['id', 'ASC']],
      });
      contraVouchers = contraVouchers.map((cv) => {
        const plain = cv.get({ plain: true });
        return { ...plain, lines: plain.ContraVoucherLines || [] };
      });
    } catch (err) {
      console.error('cash-flow contra load skipped:', err.message);
    }

    const result = buildCashFlow({
      accounts,
      vouchers: vouchers.map((v) => v.get({ plain: true })),
      contraVouchers,
      from,
      to,
      accountId,
      accountType,
      direction,
      search,
    });
    res.json(result);
  } catch (err) {
    console.error('GET /bank-accounts/cash-flow failed:', err);
    res.status(500).json({ message: err.message });
  }
});

// Transactions of one bank, newest first, with running balance
router.get('/:id/transactions', auth, async (req, res) => {
  try {
    const bank = await BankAccount.findByPk(req.params.id);
    if (!bank) return res.status(404).json({ message: 'Not found' });

    const vouchers = await Voucher.findAll({
      where: { bankId: bank.id },
      order: [['date', 'ASC'], ['id', 'ASC']],
    });
    const entriesByVoucher = await loadEntries(vouchers);

    const opening = Number(bank.balance) || 0;
    let running = opening;
    const rows = [];

    vouchers.forEach((v) => {
      const dishonoured = v.reconciliationStatus === 'DisHonour';
      movementsOf(v, entriesByVoucher).forEach((m) => {
        if (!dishonoured) running += m.debit - m.credit;
        rows.push({
          id: v.id,
          date: v.date,
          voucherNo: v.voucherNo,
          type: v.type,
          description: v.narration || v.type,
          method: v.paymentMethod || (v.ifCheque ? 'Cheque' : ''),
          chequeNo: v.chequeReceiptNo || '',
          status: v.ifCheque ? v.reconciliationStatus : '',
          debit: m.debit,
          credit: m.credit,
          balance: running,
        });
      });
    });

    res.json({
      bankId: bank.id,
      bankName: bank.name,
      opening,
      closing: running,
      rows: rows.reverse().slice(0, 200),
    });
  } catch (err) {
    console.error('GET /bank-accounts/:id/transactions failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    const items = await BankAccount.findAll({ order: [['name', 'ASC']] });
    const includeInactive = String(req.query.includeInactive || '') === '1';
    const type = clean(req.query.accountType).toLowerCase();
    const rows = items
      .map(publicAccount)
      .filter((a) => includeInactive || a.status !== 'inactive')
      .filter((a) => !type || type === 'all' || a.accountType === type || (type === 'bank' && a.accountType !== 'cash'));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const item = await BankAccount.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });
    res.json(publicAccount(item));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const payload = readPayload(req.body || {});
    if (!payload.name) {
      return res.status(400).json({
        message: payload.accountType === 'cash' ? 'Cash account name is required' : 'Account name is required',
      });
    }
    if (await findNameClash(payload.name)) {
      return res.status(400).json({ message: 'An account with this name already exists' });
    }
    const item = await BankAccount.create({
      ...payload,
      lastUpdated: new Date(),
    });
    await wireLedger(item);
    res.status(201).json(publicAccount(item));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const item = await BankAccount.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });
    const payload = readPayload(req.body || {}, item.get({ plain: true }));
    if (!payload.name) return res.status(400).json({ message: 'Name is required' });
    if (await findNameClash(payload.name, item.id)) {
      return res.status(400).json({ message: 'An account with this name already exists' });
    }
    Object.assign(item, payload, { lastUpdated: new Date() });
    await item.save();
    await wireLedger(item);
    res.json(publicAccount(item));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const item = await BankAccount.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });
    const linked = await Voucher.count({ where: { bankId: item.id } });
    if (linked > 0) {
      item.status = 'inactive';
      item.lastUpdated = new Date();
      await item.save();
      return res.json({ deleted: false, deactivated: true, account: publicAccount(item) });
    }
    await item.destroy();
    res.json({ deleted: true, deactivated: false });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
