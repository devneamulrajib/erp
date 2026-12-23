const router = require('express').Router();
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const Customer = require('../models/Customer');
const CustomerNominee = require('../models/CustomerNominee');
const {
  resolveCustomerChartGroupId,
  explicitGroupId,
  customerWriteFields,
  optionalNumber,
} = require('../utils/customerChartGroup');

function generateCode() {
  return 'CUS' + Math.floor(1000000 + Math.random() * 9000000);
}

async function saveNominees(customerId, nominees) {
  if (!Array.isArray(nominees)) return;
  for (const n of nominees.filter((row) => row && row.name)) {
    await CustomerNominee.create({
      name: String(n.name).trim(),
      nid: n.nid || null,
      relation: n.relation || null,
      percentage: n.percentage === '' || n.percentage == null ? null : optionalNumber(n.percentage, null),
      customerId,
    });
  }
}

router.get('/next-code', auth, async (req, res) => {
  res.json({ code: generateCode() });
});

router.get('/', auth, async (req, res) => {
  try {
    const { search } = req.query;
    const where = {};
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { mobile: { [Op.like]: `%${search}%` } },
        { code: { [Op.like]: `%${search}%` } },
      ];
    }
    const customers = await Customer.findAll({
      where,
      include: [{ model: CustomerNominee }],
      order: [['createdAt', 'DESC']],
    });
    res.json(customers);
  } catch (err) {
    console.error('GET /api/customers failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const customer = await Customer.findByPk(req.params.id, {
      include: [{ model: CustomerNominee }],
    });
    if (!customer) return res.status(404).json({ message: 'Not found' });
    res.json(customer);
  } catch (err) {
    console.error('GET /api/customers/:id failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const fields = customerWriteFields(req.body);
    if (!fields.name || !fields.mobile) {
      return res.status(400).json({ message: 'Name and Mobile are required' });
    }

    const customer = await Customer.create({
      code: req.body.code || generateCode(),
      ...fields,
      chartOfGroupId: await resolveCustomerChartGroupId(explicitGroupId(req.body)),
    });

    await saveNominees(customer.id, req.body.nominees);

    const populated = await Customer.findByPk(customer.id, { include: [{ model: CustomerNominee }] });
    res.status(201).json(populated);
  } catch (err) {
    console.error('POST /api/customers failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const customer = await Customer.findByPk(req.params.id);
    if (!customer) return res.status(404).json({ message: 'Not found' });

    const fields = [
      'name', 'mobile', 'email', 'nid', 'address', 'buyerReference',
      'creditLimit', 'dueDate', 'openingBalance', 'image', 'createUser',
    ];
    fields.forEach((key) => {
      if (req.body[key] !== undefined) customer[key] = req.body[key];
    });
    if (req.body.chartOfGroup !== undefined || req.body.chartOfGroupId !== undefined || req.body.chartGroup !== undefined) {
      customer.chartOfGroupId = await resolveCustomerChartGroupId(explicitGroupId(req.body));
    }

    if (req.body.nominees !== undefined) {
      await CustomerNominee.destroy({ where: { customerId: customer.id } });
      await saveNominees(customer.id, req.body.nominees);
    }

    await customer.save();
    const populated = await Customer.findByPk(customer.id, { include: [{ model: CustomerNominee }] });
    res.json(populated);
  } catch (err) {
    console.error('PUT /api/customers/:id failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const deleted = await Customer.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/customers/:id failed:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
