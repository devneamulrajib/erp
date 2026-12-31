const router = require('express').Router();
const auth = require('../middleware/auth');
const ChartOfGroup = require('../models/ChartOfGroup');
const ChartOfAccount = require('../models/ChartOfAccount');
const {
  cleanDisplayName,
  findNameClash,
  departmentClashMessage,
  normalizeAccountName,
} = require('../utils/accountName');
const {
  attachGroupTypes,
  resolveGroupType,
  canonicalSection,
  normalizeIncomingType,
  typeFromCode,
} = require('../utils/coaTypes');
const { BudgetCategory } = require('../models/associations');

async function clashForDepartmentName(name, excludeId) {
  const rows = await ChartOfGroup.findAll({ attributes: ['id', 'name'] });
  return findNameClash(rows, name, excludeId);
}

function sectionFromCode(code) {
  const raw = String(code || '').trim();
  if (!/^\d+$/.test(raw)) return null;
  const digits = raw.replace(/^0+/, '') || '0';
  if (digits.startsWith('1')) return 'Assets';
  if (digits.startsWith('2')) return 'Liability';
  if (digits.startsWith('3')) return "Owner's Equity";
  if (digits.startsWith('4')) return 'Income';
  if (digits.startsWith('5') || digits.startsWith('6')) return 'Expense';
  return null;
}

// Walk up the `under` chain to find the top-level section name.
async function resolveSection(underId) {
  if (!underId) return null;
  let current = await ChartOfGroup.findByPk(underId);
  if (!current) return null;
  while (current.underId) {
    // eslint-disable-next-line no-await-in-loop
    current = await ChartOfGroup.findByPk(current.underId);
    if (!current) break;
  }
  if (!current) return null;
  const nature = current.section || current.name;
  if (/^(assets?|liabilit(?:y|ies)|income|expenses?|equity|owner'?s equity|capital)$/i.test(String(nature || ''))) {
    return current.section || current.name;
  }
  return sectionFromCode(current.code) || current.section || current.name;
}

router.get('/', auth, async (req, res) => {
  try {
    const groups = await ChartOfGroup.findAll({
      include: [{ model: ChartOfGroup, as: 'Under', attributes: ['name'] }],
      order: [['code', 'ASC']],
    });
    const { loadOfficeContext, attachGroupTypes: attachTypes } = require('../utils/coaTypes');
    const context = await loadOfficeContext();
    const typed = attachTypes(groups, context.accounts, context.categories, context.expenses);
    const underById = new Map(groups.map((g) => [Number(g.id), g.Under]));
    res.json(typed.map((row) => ({ ...row, Under: underById.get(Number(row.id)) || row.Under || null })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Flat list for populating "Under" dropdowns.
router.get('/options', auth, async (req, res) => {
  try {
    const groups = await ChartOfGroup.findAll({
      attributes: ['id', 'code', 'name', 'underId', 'section'],
      order: [['code', 'ASC']],
    });
    res.json(groups);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Nested tree of groups, each with its attached chart of accounts as leaves.
router.get('/hierarchy', auth, async (req, res) => {
  try {
    const groups = await ChartOfGroup.findAll({ order: [['code', 'ASC']], raw: true });
    const accounts = await ChartOfAccount.findAll({ order: [['code', 'ASC']], raw: true });

    const byParent = {};
    groups.forEach((g) => {
      const key = g.underId ? String(g.underId) : 'root';
      byParent[key] = byParent[key] || [];
      byParent[key].push(g);
    });

    const accountsByGroup = {};
    accounts.forEach((a) => {
      const key = String(a.chartOfGroupId);
      accountsByGroup[key] = accountsByGroup[key] || [];
      accountsByGroup[key].push(a);
    });

    function build(parentKey) {
      return (byParent[parentKey] || []).map((g) => ({
        id: g.id,
        code: g.code,
        name: g.name,
        type: 'group',
        children: build(String(g.id)),
        accounts: (accountsByGroup[String(g.id)] || []).map((a) => ({
          id: a.id,
          code: a.code,
          name: a.name,
          type: 'account',
        })),
      }));
    }

    res.json(build('root'));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const { code, name, under, type, section: incomingSection } = req.body;
    if (!code || !name) return res.status(400).json({ message: 'Code and name are required' });

    const cleanName = cleanDisplayName(name);
    const clash = await clashForDepartmentName(cleanName);
    if (clash) return res.status(409).json({ message: departmentClashMessage(clash.name) });

    const chosenType = normalizeIncomingType(type || incomingSection);
    let section = canonicalSection(chosenType);
    if (!section && under) {
      const parent = await ChartOfGroup.findByPk(under);
      const groups = await ChartOfGroup.findAll();
      const accounts = await ChartOfAccount.findAll();
      const resolved = resolveGroupType(parent, { groups, accounts, categories: [] });
      section = canonicalSection(resolved.type) || await resolveSection(under);
    }
    if (!section) section = canonicalSection(typeFromCode(code)) || 'Expense';
    if (!section) return res.status(400).json({ message: 'Type is required' });

    const group = await ChartOfGroup.create({
      code,
      name: cleanName,
      underId: under || null,
      section,
    });

    res.status(201).json(group);
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({ message: 'Code already exists' });
    }
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const group = await ChartOfGroup.findByPk(req.params.id);
    if (!group) return res.status(404).json({ message: 'Not found' });

    const { code, name, under, type, section: incomingSection } = req.body;
    if (code !== undefined) group.code = code;
    const chosenType = normalizeIncomingType(type || incomingSection);
    if (chosenType) group.section = canonicalSection(chosenType);
    if (name !== undefined) {
      const cleanName = cleanDisplayName(name);
      if (!cleanName) return res.status(400).json({ message: 'Name is required' });
      if (normalizeAccountName(cleanName) !== normalizeAccountName(group.name)) {
        const clash = await clashForDepartmentName(cleanName, group.id);
        if (clash) return res.status(409).json({ message: departmentClashMessage(clash.name) });
      }
      group.name = cleanName;
    }
    if (under !== undefined) {
      group.underId = under || null;
      if (!chosenType) {
        if (under) {
          const parent = await ChartOfGroup.findByPk(under);
          const groups = await ChartOfGroup.findAll();
          const accounts = await ChartOfAccount.findAll();
          const resolved = resolveGroupType(parent, { groups, accounts, categories: [] });
          group.section = canonicalSection(resolved.type) || await resolveSection(under) || group.section;
        } else if (!normalizeIncomingType(group.section)) {
          group.section = sectionFromCode(group.code) || 'Expense';
        }
      }
    }

    await group.save();
    res.json(group);
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({ message: 'Code already exists' });
    }
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const hasChildGroups = await ChartOfGroup.findOne({ where: { underId: req.params.id } });
    if (hasChildGroups) {
      return res.status(400).json({ message: 'Cannot delete: this group has sub-groups under it' });
    }
    const hasAccounts = await ChartOfAccount.findOne({ where: { chartOfGroupId: req.params.id } });
    if (hasAccounts) {
      return res.status(400).json({ message: 'Cannot delete: this group has accounts under it' });
    }

    const deleted = await ChartOfGroup.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;