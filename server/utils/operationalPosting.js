// Posts operational money flows into Voucher + VoucherEntry through the
// shared idempotent helper in doubleEntry.js.
const { Op } = require('sequelize');
const {
  pairLines,
  paymentLines,
  receiptLines,
  expenseLines,
  upsertSourceVoucher,
  removeAllSourceVouchers,
  round2,
} = require('./doubleEntry');
const { resolveProjectLink } = require('./projectLink');
const { inferAccountType } = require('./cashFlow');
const { wireLedger } = require('./bankCashLedger');

const load = (name) => {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
};

const ChartOfAccount = load('ChartOfAccount');
const ChartOfGroup = load('ChartOfGroup');
const BankAccount = load('BankAccount');
const Customer = load('Customer');
const Party = load('Party');
const PurchasePayment = load('PurchasePayment');
const BillPayment = load('BillPayment');
const AdjustmentBillPayment = load('AdjustmentBillPayment');
const ContractorBillPayment = load('ContractorBillPayment');
const SalePayment = load('SalePayment');
const FlatSaleInstallment = load('FlatSaleInstallment');
const FlatSaleInstallmentPayment = load('FlatSaleInstallmentPayment');
const FundRequisitionPayment = load('FundRequisitionPayment');

const dead = (status) => /reject|cancel|draft/i.test(String(status || ''));
const approvedLike = (status) => /approved|paid|partial/i.test(String(status || ''));

async function findGroupId(hints) {
  if (!ChartOfGroup) return null;
  const { findGroupId: findAssetGroupId } = require('./bankCashLedger');
  return findAssetGroupId(hints);
}

async function ensureAccount({ name, hints = ['Asset'], codePrefix = 'ACC', contactType = 'Others' }) {
  const clean = String(name || '').trim();
  if (!clean || !ChartOfAccount) return null;
  const found = await ChartOfAccount.findOne({ where: { name: clean } });
  if (found) return found;
  return ChartOfAccount.create({
    chartOfGroupId: await findGroupId(hints),
    code: `${codePrefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`,
    name: clean,
    contactType,
    accountType: contactType === 'Customer' ? 'Assets' : (contactType === 'Supplier' || contactType === 'Investor') ? 'Liability' : undefined,
  });
}

async function resolveAccount(value, fallback) {
  if (value == null || value === '') {
    return fallback ? ensureAccount(fallback) : null;
  }
  if (ChartOfAccount && /^\d+$/.test(String(value))) {
    const byId = await ChartOfAccount.findByPk(Number(value));
    if (byId) return byId;
  }
  if (ChartOfAccount) {
    const byName = await ChartOfAccount.findOne({ where: { name: String(value).trim() } });
    if (byName) return byName;
  }
  return ensureAccount(fallback || { name: String(value).trim(), hints: ['Asset'], codePrefix: 'ACC' });
}

async function accountFromCustomer(customerId, contactType = 'Supplier') {
  if (!customerId) return ensureAccount({ name: contactType, hints: [contactType, 'Liabilit'], codePrefix: 'CTC', contactType });
  if (ChartOfAccount) {
    const asAccount = await ChartOfAccount.findByPk(customerId);
    if (asAccount) return asAccount;
  }
  if (Customer) {
    const customer = await Customer.findByPk(customerId);
    if (customer) {
      return ensureAccount({
        name: customer.name,
        hints: [contactType, 'Liabilit', 'Asset'],
        codePrefix: 'CTC',
        contactType,
      });
    }
  }
  return ensureAccount({ name: `${contactType} ${customerId}`, hints: [contactType], codePrefix: 'CTC', contactType });
}

async function accountFromParty(partyId) {
  if (Party && partyId) {
    const party = await Party.findByPk(partyId);
    if (party) {
      return ensureAccount({
        name: party.name,
        hints: ['Supplier', 'Contractor', 'Liabilit'],
        codePrefix: 'PTY',
        contactType: 'Supplier',
      });
    }
  }
  return ensureAccount({ name: 'Contractor Payable', hints: ['Liabilit', 'Supplier'], codePrefix: 'PAY', contactType: 'Supplier' });
}

async function cashAccount(method) {
  if (/cheque|bank/i.test(String(method || ''))) {
    return ensureAccount({ name: 'Bank Account', hints: ['Bank', 'Cash', 'Asset'], codePrefix: 'BNK' });
  }
  return ensureAccount({ name: 'Cash in Hand', hints: ['Cash', 'Asset'], codePrefix: 'CSH' });
}

// When a payment names a listed Bank / Cash in Hand account, post against
// that account's ledger and bankId so Bank & Cash Accounts deducts it.
async function listedCashAccount(bankAccountId, method) {
  if (bankAccountId && BankAccount) {
    const bank = await BankAccount.findByPk(bankAccountId);
    if (bank) {
      await wireLedger(bank);
      if (bank.chartOfAccountId && ChartOfAccount) {
        const linked = await ChartOfAccount.findByPk(bank.chartOfAccountId);
        if (linked) return { ledger: linked, bankId: bank.id };
      }
      const type = inferAccountType(bank);
      const ledger = await ensureAccount({
        name: bank.name,
        hints: type === 'cash' ? ['Cash in Hand', 'Cash', 'Asset'] : ['Bank', 'Cash', 'Asset'],
        codePrefix: type === 'cash' ? 'CSH' : 'BNK',
      });
      return { ledger, bankId: bank.id };
    }
  }
  return {
    ledger: await cashAccount(method),
    bankId: await resolveBankId({ method }),
  };
}

async function resolveBankId({ bankId, name, method } = {}) {
  if (!BankAccount) return null;
  if (bankId) {
    const row = await BankAccount.findByPk(bankId);
    if (row) return row.id;
  }
  const label = String(name || '').trim();
  if (label) {
    const exact = await BankAccount.findOne({ where: { name: label } });
    if (exact) return exact.id;
    const loose = await BankAccount.findOne({ where: { name: { [Op.like]: `%${label}%` } } });
    if (loose) return loose.id;
  }
  if (/cash/i.test(String(method || label))) {
    const cash = await BankAccount.findOne({
      where: {
        [Op.or]: [
          { accountType: 'cash' },
          { name: { [Op.like]: '%cash%' } },
        ],
      },
      order: [['id', 'ASC']],
    });
    if (cash) return cash.id;
  }
  return null;
}

async function postPair({
  sourceType, sourceId, sourceKey, type, date, projectId, bankId, amount,
  debit, credit, narration, reference, addedBy, paymentMethod, contactId, partyId,
  existingVoucherId, transaction, ifCheque, chequeReceiptNo, chequeDate,
}) {
  const value = round2(amount);
  if (!(value > 0) || !debit || !credit) {
    await require('./doubleEntry').removeSourceVoucher({ sourceType, sourceId, sourceKey }, transaction);
    return null;
  }
  const { resolvePartyContactId, resolveVoucherContactId } = require('./voucherContact');
  const resolvedContactId = partyId
    ? await resolvePartyContactId(partyId, { transaction })
    : await resolveVoucherContactId(contactId, { transaction });
  const lines = pairLines({
    debitAccount: debit.id,
    creditAccount: credit.id,
    amount: value,
    note: narration || '',
  });
  return upsertSourceVoucher({
    sourceType,
    sourceId,
    sourceKey,
    type,
    date,
    projectId,
    bankId,
    amount: value,
    lines,
    narration,
    reference,
    addedBy,
    paymentMethod,
    contactId: resolvedContactId,
    existingVoucherId,
    ifCheque,
    chequeReceiptNo,
    chequeDate,
    status: 'approved',
    transaction,
  });
}

async function unpost(sourceType, sourceId, transaction) {
  return removeAllSourceVouchers(sourceType, sourceId, transaction);
}

async function syncPurchase(purchase, { addedBy, transaction } = {}) {
  if (!purchase?.id) return;
  if (dead(purchase.status)) return unpost('purchase', purchase.id, transaction);

  const inventory = await resolveAccount(purchase.ledger, { name: purchase.ledger || 'Closing Stock', hints: ['Asset', 'Stock', 'Purchase'], codePrefix: 'INV' });
  const supplier = await accountFromCustomer(purchase.supplierId, 'Supplier');
  const projectId = purchase.projectId || null;
  const date = purchase.date || purchase.createdAt;

  await postPair({
    sourceType: 'purchase', sourceId: purchase.id, sourceKey: 'accrual',
    type: 'Purchase', date, projectId, amount: purchase.grandTotal,
    debit: inventory, credit: supplier,
    narration: `Material purchase ${purchase.code || purchase.id}`,
    reference: purchase.code, addedBy, contactId: purchase.supplierId, transaction,
  });

  const payments = PurchasePayment
    ? await PurchasePayment.findAll({ where: { purchaseId: purchase.id }, transaction })
    : [];
  const keep = new Set(['accrual']);
  if (payments.length) {
    for (const payment of payments) {
      const cash = await cashAccount(payment.method);
      const key = `pay:${payment.id}`;
      keep.add(key);
      await postPair({
        sourceType: 'purchase', sourceId: purchase.id, sourceKey: key,
        type: 'Payment', date: payment.date || date, projectId,
        bankId: await resolveBankId({ method: payment.method, name: payment.method }),
        amount: payment.amount, debit: supplier, credit: cash,
        narration: `Payment for purchase ${purchase.code || purchase.id}`,
        reference: purchase.code, addedBy, paymentMethod: payment.method,
        contactId: purchase.supplierId, transaction,
      });
    }
  } else if (round2(purchase.paid) > 0) {
    keep.add('pay:paid');
    const cash = await cashAccount('Cash');
    await postPair({
      sourceType: 'purchase', sourceId: purchase.id, sourceKey: 'pay:paid',
      type: 'Payment', date, projectId,
      bankId: await resolveBankId({ method: 'Cash' }),
      amount: purchase.paid, debit: supplier, credit: cash,
      narration: `Payment for purchase ${purchase.code || purchase.id}`,
      reference: purchase.code, addedBy, contactId: purchase.supplierId, transaction,
    });
  }
  await pruneKeys('purchase', purchase.id, keep, transaction);
}

async function supplierBill(bill) {
  if (!ChartOfAccount || !bill.customerId) return false;
  const contact = await ChartOfAccount.findByPk(bill.customerId);
  return contact?.contactType === 'Supplier';
}

async function syncBill(bill, { addedBy, transaction } = {}) {
  if (!bill?.id) return;
  if (dead(bill.status)) return unpost('bill', bill.id, transaction);

  const isSupplier = await supplierBill(bill);
  const contact = await accountFromCustomer(bill.customerId, isSupplier ? 'Supplier' : 'Customer');
  const ledger = await resolveAccount(bill.ledgerId, {
    name: isSupplier ? 'Material Purchase' : 'Sales Income',
    hints: isSupplier ? ['Purchase', 'Expense', 'Asset'] : ['Income', 'Sales'],
    codePrefix: isSupplier ? 'PUR' : 'SAL',
  });
  const date = bill.date || bill.createdAt;
  const projectId = bill.projectId || null;

  if (isSupplier) {
    await postPair({
      sourceType: 'bill', sourceId: bill.id, sourceKey: 'accrual',
      type: 'Purchase', date, projectId, amount: bill.grandTotal,
      debit: ledger, credit: contact,
      narration: `Supplier bill ${bill.code || bill.id}`,
      reference: bill.code, addedBy, contactId: bill.customerId, transaction,
    });
  } else {
    await postPair({
      sourceType: 'bill', sourceId: bill.id, sourceKey: 'accrual',
      type: 'Sales', date, projectId, amount: bill.grandTotal,
      debit: contact, credit: ledger,
      narration: `Client bill ${bill.code || bill.id}`,
      reference: bill.code, addedBy, contactId: bill.customerId, transaction,
    });
  }

  const payments = BillPayment ? await BillPayment.findAll({ where: { billId: bill.id }, transaction }) : [];
  const keep = new Set(['accrual']);
  const rows = payments.length ? payments : (round2(bill.paid) > 0 ? [{ id: 'paid', amount: bill.paid, date, paymentMethod: 'Cash' }] : []);
  for (const payment of rows) {
    const method = payment.paymentMethod || payment.method;
    const listed = await listedCashAccount(payment.bankAccountId, method);
    const cash = listed.ledger;
    const key = `pay:${payment.id}`;
    keep.add(key);
    const cheque = !!(payment.isCheque || /cheque/i.test(String(method || '')));
    if (isSupplier) {
      await postPair({
        sourceType: 'bill', sourceId: bill.id, sourceKey: key,
        type: 'Payment', date: payment.date || date, projectId,
        bankId: listed.bankId,
        amount: payment.amount, debit: contact, credit: cash,
        narration: `Payment for bill ${bill.code || bill.id}`,
        reference: bill.code, addedBy, paymentMethod: method,
        contactId: bill.customerId,
        ifCheque: cheque, chequeReceiptNo: payment.chequeReceiptNo, transaction,
      });
    } else {
      await postPair({
        sourceType: 'bill', sourceId: bill.id, sourceKey: key,
        type: 'Receipt', date: payment.date || date, projectId,
        bankId: listed.bankId,
        amount: payment.amount, debit: cash, credit: contact,
        narration: `Receipt for bill ${bill.code || bill.id}`,
        reference: bill.code, addedBy, paymentMethod: method,
        contactId: bill.customerId,
        ifCheque: cheque, chequeReceiptNo: payment.chequeReceiptNo, transaction,
      });
    }
  }
  await pruneKeys('bill', bill.id, keep, transaction);
}

async function syncPeriodBill(bill, { addedBy, transaction } = {}) {
  if (!bill?.id) return;
  const contact = await accountFromCustomer(bill.customerId, 'Customer');
  const ledger = await resolveAccount(bill.ledgerId, { name: 'Sales Income', hints: ['Income', 'Sales'], codePrefix: 'SAL' });
  await postPair({
    sourceType: 'periodBill', sourceId: bill.id, sourceKey: 'accrual',
    type: 'Sales', date: bill.date || bill.createdAt, projectId: bill.projectId || null,
    amount: bill.grandTotal, debit: contact, credit: ledger,
    narration: `Period bill ${bill.code || bill.id}`,
    reference: bill.code, addedBy, contactId: bill.customerId, transaction,
  });
}

async function syncAdjustmentBill(bill, { addedBy, transaction } = {}) {
  if (!bill?.id) return;
  const contact = await accountFromCustomer(bill.customerId, 'Customer');
  const ledger = await resolveAccount(bill.ledgerId, { name: 'Sales Income', hints: ['Income', 'Sales'], codePrefix: 'SAL' });
  const date = bill.date || bill.createdAt;
  await postPair({
    sourceType: 'adjustmentBill', sourceId: bill.id, sourceKey: 'accrual',
    type: 'Sales', date, projectId: bill.projectId || null,
    amount: bill.grandTotal, debit: contact, credit: ledger,
    narration: `Adjustment bill ${bill.code || bill.id}`,
    reference: bill.code, addedBy, contactId: bill.customerId, transaction,
  });
  const payments = AdjustmentBillPayment
    ? await AdjustmentBillPayment.findAll({ where: { adjustmentBillId: bill.id }, transaction })
    : [];
  const keep = new Set(['accrual']);
  const rows = payments.length ? payments : (round2(bill.paid) > 0 ? [{ id: 'paid', amount: bill.paid, date, paymentMethod: 'Cash' }] : []);
  for (const payment of rows) {
    const cash = await cashAccount(payment.paymentMethod);
    const key = `pay:${payment.id}`;
    keep.add(key);
    await postPair({
      sourceType: 'adjustmentBill', sourceId: bill.id, sourceKey: key,
      type: 'Receipt', date: payment.date || date, projectId: bill.projectId || null,
      bankId: await resolveBankId({ method: payment.paymentMethod }),
      amount: payment.amount, debit: cash, credit: contact,
      narration: `Receipt for adjustment bill ${bill.code || bill.id}`,
      reference: bill.code, addedBy, contactId: bill.customerId, transaction,
    });
  }
  await pruneKeys('adjustmentBill', bill.id, keep, transaction);
}

async function syncContractorBill(bill, { addedBy, transaction } = {}) {
  if (!bill?.id) return;
  const party = await accountFromParty(bill.partyId);
  const ledger = await resolveAccount(bill.ledgerId, { name: 'Contractor Expense', hints: ['Expense', 'Contractor'], codePrefix: 'CON' });
  const date = bill.date || bill.createdAt;
  await postPair({
    sourceType: 'contractorBill', sourceId: bill.id, sourceKey: 'accrual',
    type: 'Purchase', date, projectId: bill.projectId || null,
    amount: bill.grandTotal, debit: ledger, credit: party,
    narration: `Contractor bill ${bill.code || bill.id}`,
    reference: bill.code, addedBy, partyId: bill.partyId, transaction,
  });
  const payments = ContractorBillPayment
    ? await ContractorBillPayment.findAll({ where: { contractorBillId: bill.id }, transaction })
    : [];
  const keep = new Set(['accrual']);
  const rows = payments.length ? payments : (round2(bill.paid) > 0 ? [{ id: 'paid', amount: bill.paid, date, paymentMethod: 'Cash' }] : []);
  for (const payment of rows) {
    const cash = await cashAccount(payment.paymentMethod);
    const key = `pay:${payment.id}`;
    keep.add(key);
    await postPair({
      sourceType: 'contractorBill', sourceId: bill.id, sourceKey: key,
      type: 'Payment', date: payment.date || date, projectId: bill.projectId || null,
      bankId: await resolveBankId({ method: payment.paymentMethod }),
      amount: payment.amount, debit: party, credit: cash,
      narration: `Payment for contractor bill ${bill.code || bill.id}`,
      reference: bill.code, addedBy, partyId: bill.partyId, transaction,
    });
  }
  await pruneKeys('contractorBill', bill.id, keep, transaction);
}

async function syncLabourBill(bill, { addedBy, transaction } = {}) {
  if (!bill?.id) return;
  const party = await accountFromParty(bill.partyId);
  const ledger = await resolveAccount(bill.ledgerId, { name: 'Labour Expense', hints: ['Expense', 'Labour'], codePrefix: 'LAB' });
  const amount = round2(bill.totalPayable) || round2(bill.grandTotal);
  const date = bill.date || bill.createdAt;
  await postPair({
    sourceType: 'labourBill', sourceId: bill.id, sourceKey: 'accrual',
    type: 'Purchase', date, projectId: bill.projectId || null,
    amount, debit: ledger, credit: party,
    narration: `Labour bill ${bill.code || bill.id}`,
    reference: bill.code, addedBy, partyId: bill.partyId, transaction,
  });
  const keep = new Set(['accrual']);
  if (round2(bill.paid) > 0) {
    keep.add('pay:paid');
    const cash = await cashAccount(bill.paymentMethod);
    await postPair({
      sourceType: 'labourBill', sourceId: bill.id, sourceKey: 'pay:paid',
      type: 'Payment', date, projectId: bill.projectId || null,
      bankId: await resolveBankId({ method: bill.paymentMethod }),
      amount: bill.paid, debit: party, credit: cash,
      narration: `Payment for labour bill ${bill.code || bill.id}`,
      reference: bill.code, addedBy, paymentMethod: bill.paymentMethod,
      partyId: bill.partyId, transaction,
    });
  }
  await pruneKeys('labourBill', bill.id, keep, transaction);
}

async function syncFundRequisition(reqRow, { addedBy, transaction } = {}) {
  if (!reqRow?.id) return;
  if (reqRow.cancelled || reqRow.rejected || !(round2(reqRow.paidAmount) > 0)) {
    return unpost('fundRequisition', reqRow.id, transaction);
  }
  const expense = await ensureAccount({
    name: reqRow.category || 'Site Expense',
    hints: ['Expense', 'Site'],
    codePrefix: 'STE',
  });
  const payments = FundRequisitionPayment
    ? await FundRequisitionPayment.findAll({ where: { fundRequisitionId: reqRow.id }, transaction })
    : [];
  const keep = new Set();
  if (payments.length) {
    for (const payment of payments) {
      const cash = await cashAccount(payment.method);
      const key = `pay:${payment.id}`;
      keep.add(key);
      await postPair({
        sourceType: 'fundRequisition', sourceId: reqRow.id, sourceKey: key,
        type: 'Payment', date: payment.date || reqRow.date, projectId: reqRow.projectId || null,
        bankId: await resolveBankId({ method: payment.method }),
        amount: payment.amount, debit: expense, credit: cash,
        narration: `Fund requisition ${reqRow.reference || reqRow.id}`,
        reference: reqRow.reference, addedBy, paymentMethod: payment.method, transaction,
      });
    }
  } else {
    keep.add('pay:paid');
    const cash = await cashAccount('Cash');
    await postPair({
      sourceType: 'fundRequisition', sourceId: reqRow.id, sourceKey: 'pay:paid',
      type: 'Payment', date: reqRow.date, projectId: reqRow.projectId || null,
      bankId: await resolveBankId({ method: 'Cash' }),
      amount: reqRow.paidAmount, debit: expense, credit: cash,
      narration: `Fund requisition ${reqRow.reference || reqRow.id}`,
      reference: reqRow.reference, addedBy, transaction,
    });
  }
  await pruneKeys('fundRequisition', reqRow.id, keep, transaction);
}

async function syncFlatSale(sale, { addedBy, transaction } = {}) {
  if (!sale?.id) return;
  if (dead(sale.status)) return unpost('flatSale', sale.id, transaction);
  const customer = await accountFromCustomer(sale.customerId, 'Customer');
  const income = await resolveAccount(sale.ledger, { name: sale.ledger || 'Flat Sales', hints: ['Income', 'Sales'], codePrefix: 'FLT' });
  const date = sale.date || sale.createdAt;
  await postPair({
    sourceType: 'flatSale', sourceId: sale.id, sourceKey: 'accrual',
    type: 'Sales', date, projectId: sale.projectId || null,
    amount: sale.grandTotal, debit: customer, credit: income,
    narration: `Flat sale ${sale.code || sale.bookingNo || sale.id}`,
    reference: sale.code, addedBy, contactId: sale.customerId, transaction,
  });

  const keep = new Set(['accrual']);
  if (round2(sale.bookingMoney) > 0) {
    keep.add('booking');
    const listed = await listedCashAccount(sale.bankAccountId, sale.paymentMethod);
    const cash = listed.ledger;
    await postPair({
      sourceType: 'flatSale', sourceId: sale.id, sourceKey: 'booking',
      type: 'Receipt', date, projectId: sale.projectId || null,
      bankId: listed.bankId,
      amount: sale.bookingMoney, debit: cash, credit: customer,
      narration: `Booking money ${sale.code || sale.id}${sale.chequeReceiptNo ? ` · ${sale.chequeReceiptNo}` : ''}`,
      reference: sale.code, addedBy, paymentMethod: sale.paymentMethod,
      contactId: sale.customerId, transaction,
      ifCheque: sale.paymentMethod === 'Cheque',
      chequeReceiptNo: sale.chequeReceiptNo,
      chequeDate: sale.chequeDate,
    });
  }

  if (FlatSaleInstallment && FlatSaleInstallmentPayment) {
    const installments = await FlatSaleInstallment.findAll({ where: { flatSaleId: sale.id }, transaction });
    const ids = installments.map((i) => i.id);
    const payments = ids.length
      ? await FlatSaleInstallmentPayment.findAll({ where: { installmentId: { [Op.in]: ids } }, transaction })
      : [];
    for (const payment of payments) {
      const listed = await listedCashAccount(payment.bankAccountId, payment.method);
      const cash = listed.ledger;
      const key = `inst:${payment.id}`;
      keep.add(key);
      await postPair({
        sourceType: 'flatSale', sourceId: sale.id, sourceKey: key,
        type: 'Receipt', date: payment.date || date, projectId: sale.projectId || null,
        bankId: listed.bankId,
        amount: payment.amount, debit: cash, credit: customer,
        narration: `Installment receipt ${sale.code || sale.id}${payment.receiptNo ? ` · ${payment.receiptNo}` : ''}`,
        reference: sale.code, addedBy, paymentMethod: payment.method,
        contactId: sale.customerId, transaction,
        ifCheque: payment.method === 'Cheque',
        chequeReceiptNo: payment.receiptNo,
        chequeDate: payment.chequeDate,
      });
    }
  }
  await pruneKeys('flatSale', sale.id, keep, transaction);
}

async function syncSale(sale, { addedBy, transaction } = {}) {
  if (!sale?.id) return;
  const customer = await accountFromCustomer(sale.customerId, 'Customer');
  const income = await resolveAccount(sale.ledger, { name: sale.ledger || 'Sales Income', hints: ['Income', 'Sales'], codePrefix: 'SAL' });
  const date = sale.date || sale.createdAt;
  await postPair({
    sourceType: 'sale', sourceId: sale.id, sourceKey: 'accrual',
    type: 'Sales', date, projectId: sale.projectId || null,
    amount: sale.grandTotal, debit: customer, credit: income,
    narration: `Item sale ${sale.code || sale.id}`,
    reference: sale.code, addedBy, contactId: sale.customerId, transaction,
  });
  const payments = SalePayment ? await SalePayment.findAll({ where: { saleId: sale.id }, transaction }) : [];
  const keep = new Set(['accrual']);
  const rows = payments.length ? payments : (round2(sale.paid) > 0 ? [{ id: 'paid', amount: sale.paid, date, method: 'Cash' }] : []);
  for (const payment of rows) {
    const cash = await cashAccount(payment.method);
    const key = `pay:${payment.id}`;
    keep.add(key);
    await postPair({
      sourceType: 'sale', sourceId: sale.id, sourceKey: key,
      type: 'Receipt', date: payment.date || date, projectId: sale.projectId || null,
      bankId: await resolveBankId({ method: payment.method }),
      amount: payment.amount, debit: cash, credit: customer,
      narration: `Receipt for sale ${sale.code || sale.id}`,
      reference: sale.code, addedBy, contactId: sale.customerId, transaction,
    });
  }
  await pruneKeys('sale', sale.id, keep, transaction);
}

async function syncPaymentVoucher(voucher, { addedBy, transaction } = {}) {
  if (!voucher?.id) return;
  const status = String(voucher.status || '').toLowerCase();
  if (status !== 'approved') return unpost('paymentVoucher', voucher.id, transaction);

  const link = await resolveProjectLink({ projectId: voucher.projectId, project: voucher.project });
  const debit = await resolveAccount(voucher.debitAccount, { name: voucher.debitAccount, hints: ['Expense'], codePrefix: 'EXP' });
  const credit = await resolveAccount(voucher.creditAccount, { name: voucher.creditAccount, hints: ['Cash', 'Bank', 'Asset'], codePrefix: 'CSH' });
  const bankId = await resolveBankId({ name: voucher.bankAccount || voucher.creditAccount, method: voucher.bankAccount });
  const lines = paymentLines({
    paidFor: debit.id,
    paidFrom: credit.id,
    amount: voucher.amount,
    note: voucher.comment || voucher.titleOfWork || '',
  });
  return upsertSourceVoucher({
    sourceType: 'paymentVoucher',
    sourceId: voucher.id,
    sourceKey: 'main',
    type: 'Payment',
    date: voucher.date,
    projectId: link.projectId,
    bankId,
    amount: voucher.amount,
    lines,
    narration: voucher.comment || voucher.titleOfWork || '',
    reference: voucher.voucherNo,
    addedBy: addedBy || voucher.addedBy,
    paymentMethod: voucher.ifCheque ? 'Cheque' : '',
    status: 'approved',
    transaction,
  });
}

async function syncReceiptVoucher(voucher, { addedBy, transaction } = {}) {
  if (!voucher?.id) return;
  const status = String(voucher.status || '').toLowerCase();
  if (status !== 'approved') return unpost('receiptVoucher', voucher.id, transaction);

  const link = await resolveProjectLink({ projectId: voucher.projectId, project: voucher.project });
  const debit = await resolveAccount(voucher.debitAccount, { name: voucher.debitAccount, hints: ['Cash', 'Bank', 'Asset'], codePrefix: 'CSH' });
  const credit = await resolveAccount(voucher.creditAccount, { name: voucher.creditAccount, hints: ['Income', 'Customer'], codePrefix: 'INC' });
  const bankId = await resolveBankId({ name: voucher.bankAccount || voucher.debitAccount, method: voucher.bankAccount });
  const lines = receiptLines({
    receivedFrom: credit.id,
    receivedInto: debit.id,
    amount: voucher.amount,
    note: voucher.comment || voucher.titleOfWork || '',
  });
  return upsertSourceVoucher({
    sourceType: 'receiptVoucher',
    sourceId: voucher.id,
    sourceKey: 'main',
    type: 'Receipt',
    date: voucher.date,
    projectId: link.projectId,
    bankId,
    amount: voucher.amount,
    lines,
    narration: voucher.comment || voucher.titleOfWork || '',
    reference: voucher.voucherNo,
    addedBy: addedBy || voucher.addedBy,
    status: 'approved',
    transaction,
  });
}

function expenseShouldPost(expense) {
  return String(expense?.status || '').toLowerCase() === 'approved';
}

async function syncExpense(expense, { addedBy, transaction } = {}) {
  if (!expense?.id) return null;
  if (!expenseShouldPost(expense)) {
    await unpost('expense', expense.id, transaction);
    if (expense.voucherId) {
      const Voucher = require('../models/Voucher');
      const VoucherEntry = require('../models/VoucherEntry');
      const old = await Voucher.findByPk(expense.voucherId, { transaction });
      if (old && !old.sourceType) {
        await VoucherEntry.destroy({ where: { voucherId: old.id }, transaction });
        await Voucher.destroy({ where: { id: old.id }, transaction });
      }
      expense.voucherId = null;
    }
    return null;
  }

  const link = await resolveProjectLink({ projectId: expense.projectId, project: expense.project });
  const debit = await resolveAccount(expense.drAccount);
  const credit = await resolveAccount(expense.crAccount);
  if (!debit || !credit) {
    throw new Error('Spent On / Paid From account not found in Chart of Accounts — please re-select from the dropdown');
  }
  const bankId = expense.bankAccountId
    ? (await listedCashAccount(expense.bankAccountId, expense.paymentMethod)).bankId
    : await resolveBankId({ name: expense.crAccount });
  const lines = expenseLines({
    spentOn: debit.id,
    paidFrom: credit.id,
    amount: expense.amount,
    note: expense.category || '',
  });
  const voucher = await upsertSourceVoucher({
    sourceType: 'expense',
    sourceId: expense.id,
    sourceKey: 'main',
    type: 'Expense',
    date: expense.date,
    projectId: link.projectId,
    bankId,
    amount: expense.amount,
    lines,
    narration: expense.category || '',
    reference: expense.reference,
    addedBy,
    existingVoucherId: expense.voucherId,
    status: 'approved',
    transaction,
  });
  expense.voucherId = voucher ? voucher.id : null;
  expense.projectId = link.projectId;
  if (link.project) expense.project = link.project;
  return voucher;
}

async function pruneKeys(sourceType, sourceId, keep, transaction) {
  const Voucher = require('../models/Voucher');
  const extras = await Voucher.findAll({
    where: { sourceType, sourceId },
    transaction,
  });
  for (const voucher of extras) {
    if (!keep.has(voucher.sourceKey)) {
      // eslint-disable-next-line no-await-in-loop
      await require('./doubleEntry').removeSourceVoucher({
        sourceType, sourceId, sourceKey: voucher.sourceKey,
      }, transaction);
    }
  }
}

async function safeSync(label, fn) {
  try {
    await fn();
    return null;
  } catch (err) {
    console.error(`${label} ledger posting failed:`, err.message);
    return err.message;
  }
}

module.exports = {
  resolveAccount,
  resolveBankId,
  cashAccount,
  listedCashAccount,
  expenseShouldPost,
  approvedLike,
  syncPurchase,
  syncBill,
  syncPeriodBill,
  syncAdjustmentBill,
  syncContractorBill,
  syncLabourBill,
  syncFundRequisition,
  syncFlatSale,
  syncSale,
  syncPaymentVoucher,
  syncReceiptVoucher,
  syncExpense,
  unpost,
  safeSync,
};
