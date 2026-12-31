const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const ChartOfAccount = require('../models/ChartOfAccount');
const ChartOfGroup = require('../models/ChartOfGroup');
const {
  resolveCustomerChartGroupId,
  explicitGroupId,
  optionalNumber,
  optionalDate,
  optionalText,
} = require('../utils/customerChartGroup');
const { syncOfficeHeadForAccount } = require('../utils/ensureOfficeExpenseHeads');
const {
  attachGroupTypes,
  resolveGroupType,
  resolveLedgerType,
  canonicalSection,
  normalizeIncomingType,
  loadOfficeContext,
  defaultTypeForNewLedger,
} = require('../utils/coaTypes');
const { BudgetCategory } = require('../models/associations');
const { ensureAccountTypeColumn } = require('../utils/coaTypes');

async function syncOfficeHead(account) {
  try {
    await syncOfficeHeadForAccount(account);
  } catch (err) {
    console.error('Office expense head could not be synced from Chart of Accounts:', err.message);
  }
}

const uploadDir = path.join(__dirname, '..', 'uploads', 'contacts');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});
const upload = multer({ storage });

const PREFIX_BY_TYPE = { Customer: 'CUS', Supplier: 'SUP', Investor: 'INV' };

// Always pull the linked Chart of Group alongside each account, so the
// frontend's `item.chartOfGroup.name` (used in tables and view modals)
// is populated instead of coming back undefined.
const GROUP_INCLUDE = { model: ChartOfGroup, as: 'chartOfGroup', attributes: ['id', 'name', 'section', 'underId', 'costCategory'] };

// Ledger names must be unique: office-expense posting (and other lookups)
// find an account by its name, so two heads with the same name break posting.
// Compared ignoring upper/lower case and extra spaces.
const normalizeName = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

async function findNameClash(name, excludeId) {
  const wanted = normalizeName(name);
  if (!wanted) return null;
  const rows = await ChartOfAccount.findAll({ attributes: ['id', 'name', 'code'] });
  return rows.find((r) => normalizeName(r.name) === wanted && String(r.id) !== String(excludeId || '')) || null;
}

const clashMessage = (clash) =>
  `An account named ${clash.name} already exists`;

router.get('/', auth, async (req, res) => {
  try {
    await ensureAccountTypeColumn();
    const { chartOfGroup, contactType, search } = req.query;
    const where = {};
    if (chartOfGroup) where.chartOfGroupId = chartOfGroup;
    if (contactType) where.contactType = contactType;
    if (search) where.name = { [Op.like]: `%${search}%` };

    const items = await ChartOfAccount.findAll({
      where,
      include: [GROUP_INCLUDE],
      order: [['createdAt', 'DESC']],
    });
    const context = await loadOfficeContext();
    const typedGroups = attachGroupTypes(context.groups, context.accounts, context.categories, context.expenses);
    const groupMap = new Map(typedGroups.map((g) => [Number(g.id), g]));
    res.json(items.map((item) => {
      const plain = item.get({ plain: true });
      const group = plain.chartOfGroupId != null ? groupMap.get(Number(plain.chartOfGroupId)) : null;
      const groupType = group
        ? { type: group.effectiveType, inherited: group.typeInherited, source: group.typeSource }
        : resolveGroupType(plain.chartOfGroup, context);
      const ledgerType = resolveLedgerType(plain, groupType, {
        ...context,
        groupSection: group?.section || plain.chartOfGroup?.section,
      });
      return {
        ...plain,
        chartOfGroup: group ? { ...plain.chartOfGroup, ...group } : plain.chartOfGroup,
        effectiveType: ledgerType.type,
        typeInherited: ledgerType.inherited,
      };
    }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/next-code', auth, async (req, res) => {
  try {
    const { contactType } = req.query;
    const prefix = PREFIX_BY_TYPE[contactType];
    if (!prefix) return res.status(400).json({ message: 'Unknown contact type' });

    let code;
    let exists = true;
    while (exists) {
      const random = Math.floor(1000000 + Math.random() * 9000000);
      code = `${prefix}${random}`;
      // eslint-disable-next-line no-await-in-loop
      exists = await ChartOfAccount.findOne({ where: { code } });
    }
    res.json({ code });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const item = await ChartOfAccount.findByPk(req.params.id, { include: [GROUP_INCLUDE] });
    if (!item) return res.status(404).json({ message: 'Not found' });
    res.json(item);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, upload.single('image'), async (req, res) => {
  try {
    const {
      chartOfGroup, code, name, openingBalance, isDefault, contactType,
      mobile, email, nid, address, businessName, buyerReference, creditLimit, dueDate,
      accountType, type: incomingType,
    } = req.body;

    const type = contactType || 'Others';
    // Customers and suppliers can be saved without picking a chart of group.
    // Customers get the default Accounts Receivable / Sundry Debtors group.
    const groupOptional = type === 'Supplier' || type === 'Customer';
    let resolvedCode = code;
    if (!resolvedCode && type === 'Customer') {
      const prefix = PREFIX_BY_TYPE.Customer;
      let exists = true;
      while (exists) {
        resolvedCode = `${prefix}${Math.floor(1000000 + Math.random() * 9000000)}`;
        // eslint-disable-next-line no-await-in-loop
        exists = await ChartOfAccount.findOne({ where: { code: resolvedCode } });
      }
    }
    if ((!chartOfGroup && !groupOptional) || !resolvedCode || !name) {
      return res.status(400).json({ message: 'Chart of group, code and name are required' });
    }

    const clash = await findNameClash(name);
    if (clash) return res.status(409).json({ message: clashMessage(clash) });

    const chartOfGroupId = type === 'Customer'
      ? await resolveCustomerChartGroupId(explicitGroupId(req.body) || chartOfGroup)
      : (chartOfGroup || null);

    // Customer, Supplier, and Investor ledgers keep their contact type even
    // when the chosen department is an expense group.
    let resolvedType = defaultTypeForNewLedger({ contactType: type });
    if (!resolvedType) resolvedType = canonicalSection(normalizeIncomingType(accountType || incomingType));
    if (!resolvedType && chartOfGroupId) {
      const group = await ChartOfGroup.findByPk(chartOfGroupId);
      const groups = await ChartOfGroup.findAll();
      const accounts = await ChartOfAccount.findAll();
      resolvedType = canonicalSection(resolveGroupType(group, { groups, accounts, categories: [] }).type);
    }
    if (!resolvedType) resolvedType = 'Expense';

    const created = await ChartOfAccount.create({
      chartOfGroupId,
      code: resolvedCode,
      name: String(name).trim().replace(/\s+/g, ' '),
      accountType: resolvedType,
      openingBalance: optionalNumber(openingBalance, 0),
      isDefault: isDefault === 'true' || isDefault === true,
      contactType: type,
      mobile, email, nid, address, businessName,
      buyerReference: optionalText(buyerReference),
      creditLimit: creditLimit === undefined || creditLimit === null || creditLimit === ''
        ? null
        : optionalNumber(creditLimit, null),
      dueDate: optionalDate(dueDate),
      image: req.file ? `/uploads/contacts/${req.file.filename}` : null,
    });

    const populated = await ChartOfAccount.findByPk(created.id, { include: [GROUP_INCLUDE] });
    await syncOfficeHead(populated);
    res.status(201).json(populated);
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.status(400).json({ message: 'Code already exists' });
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, upload.single('image'), async (req, res) => {
  try {
    const item = await ChartOfAccount.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });

    const fields = [
      'code', 'name', 'openingBalance', 'isDefault', 'contactType',
      'mobile', 'email', 'nid', 'address', 'businessName', 'buyerReference', 'creditLimit', 'dueDate',
      'accountType',
    ];
    // Renaming: block a name another account already uses. Saving with the
    // account's own current name always works (even if an old duplicate exists).
    if (req.body.name !== undefined && normalizeName(req.body.name) !== normalizeName(item.name)) {
      if (!normalizeName(req.body.name)) return res.status(400).json({ message: 'Name is required' });
      const clash = await findNameClash(req.body.name, item.id);
      if (clash) return res.status(409).json({ message: clashMessage(clash) });
      req.body.name = String(req.body.name).trim().replace(/\s+/g, ' ');
    }

    fields.forEach((key) => {
      if (req.body[key] !== undefined) item[key] = req.body[key];
    });
    // Only touch the group when the client actually sends a value, so
    // editing a supplier without the field never clears an existing group.
    if (req.body.chartOfGroup !== undefined && req.body.chartOfGroup !== '') {
      item.chartOfGroupId = req.body.chartOfGroup;
    } else if (
      item.contactType === 'Customer'
      && (req.body.chartOfGroup === '' || req.body.chartOfGroupId === '')
      && !item.chartOfGroupId
    ) {
      item.chartOfGroupId = await resolveCustomerChartGroupId(null);
    }
    if (req.file) item.image = `/uploads/contacts/${req.file.filename}`;
    const incomingType = canonicalSection(normalizeIncomingType(req.body.accountType || req.body.type));
    if (incomingType) item.accountType = incomingType;
    else if (!normalizeIncomingType(item.accountType)) {
      const group = item.chartOfGroupId ? await ChartOfGroup.findByPk(item.chartOfGroupId) : null;
      const groups = await ChartOfGroup.findAll();
      const accounts = await ChartOfAccount.findAll();
      item.accountType = canonicalSection(resolveGroupType(group, { groups, accounts, categories: [] }).type) || 'Expense';
    }

    await item.save();
    const populated = await ChartOfAccount.findByPk(item.id, { include: [GROUP_INCLUDE] });
    await syncOfficeHead(populated);
    res.json(populated);
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.status(400).json({ message: 'Code already exists' });
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const deleted = await ChartOfAccount.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;