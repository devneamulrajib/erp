const router = require('express').Router();
const { portalAuth, requireRole } = require('../middleware/portalAuth');
const {
  FlatSale, FlatSaleInstallment, Flat, Project, LandSale, LandSaleReceipt, ChartOfAccount,
} = require('../models/associations');
const { shapeCustomerProperties } = require('../utils/portalSecurity');

router.use(portalAuth, requireRole('customer'));

async function customerAccountId(portalUser) {
  const id = Number(portalUser.customerId || portalUser.id);
  const contact = await ChartOfAccount.findByPk(id);
  if (contact) return contact.id;
  return id;
}

router.get('/', async (req, res) => {
  try {
    const customerId = await customerAccountId(req.portalUser);
    const [flats, lands] = await Promise.all([
      FlatSale.findAll({
        where: { customerId },
        include: [
          { model: Flat, attributes: ['id', 'flatLandNo', 'unit', 'size', 'status'] },
          { model: Project, attributes: ['id', 'name'] },
          { model: FlatSaleInstallment },
        ],
        order: [['createdAt', 'DESC']],
      }),
      LandSale.findAll({
        where: { buyerId: customerId },
        include: [
          { model: Project, attributes: ['id', 'name'] },
          { model: LandSaleReceipt, as: 'receipts' },
        ],
        order: [['createdAt', 'DESC']],
      }),
    ]);
    res.json(shapeCustomerProperties({ flats, lands }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/flats/:id', async (req, res) => {
  try {
    const customerId = await customerAccountId(req.portalUser);
    const sale = await FlatSale.findOne({
      where: { id: req.params.id, customerId },
      include: [
        { model: Flat, attributes: ['id', 'flatLandNo', 'unit', 'size', 'status'] },
        { model: Project, attributes: ['id', 'name'] },
        { model: FlatSaleInstallment },
      ],
    });
    if (!sale) return res.status(404).json({ message: 'Not found' });
    res.json(shapeCustomerProperties({ flats: [sale], lands: [] }).flats[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
