const jwt = require('jsonwebtoken');
const { isPortalAccountActive } = require('../utils/portalSecurity');

async function loadPortalAccount(role, id) {
  const {
    ChartOfAccount, Customer, Party, Employee, Investor, SiteManager,
  } = require('../models/associations');

  if (['customer', 'supplier', 'vendor'].includes(role)) {
    const contact = await ChartOfAccount.findByPk(id);
    if (contact && (contact.portalPassword || contact.createUser)) return contact;
    if (role === 'customer') {
      const customer = await Customer.findByPk(id);
      if (customer) return customer;
    }
    if (role === 'supplier' || role === 'vendor') {
      const party = await Party.findByPk(id);
      if (party) return party;
    }
    return contact;
  }

  if (role === 'employee') {
    return Employee.unscoped().findByPk(id);
  }
  if (role === 'investor') {
    return Investor.findByPk(id);
  }
  if (role === 'site_manager') {
    return SiteManager.findByPk(id);
  }
  return null;
}

// Verifies a PORTAL token specifically — rejects ERP employee/admin tokens
// even if they happen to be valid JWTs, because they won't carry `portal: true`.
// Re-checks portal access in the database on every request so disabling an
// account locks the user out immediately.
function portalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ message: 'No token' });

  const token = header.split(' ')[1];
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  const userId = decoded.id || decoded.customerId;
  if (!decoded.portal || !userId || !decoded.role) {
    return res.status(401).json({ message: 'Invalid portal token' });
  }

  Promise.resolve()
    .then(() => loadPortalAccount(decoded.role, userId))
    .then((account) => {
      if (!isPortalAccountActive(account, decoded.role)) {
        return res.status(401).json({ message: 'Portal access is disabled for this account' });
      }
      req.portalUser = {
        id: userId,
        customerId: userId, // backwards-compatibility
        role: decoded.role, // 'customer' | 'supplier' | 'vendor' | 'employee' | 'investor' | 'site_manager'
        name: decoded.name,
        accountType: decoded.role,
      };
      next();
    })
    .catch((err) => {
      console.error('Portal auth lookup failed:', err.message);
      return res.status(401).json({ message: 'Invalid portal token' });
    });
}

// Restricts a route to specific portal roles, e.g. requireRole('supplier','vendor')
function requireRole(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.portalUser || !allowed.includes(req.portalUser.role)) {
      return res.status(403).json({ message: 'Not authorized for this role' });
    }
    next();
  };
}

module.exports = { portalAuth, requireRole, loadPortalAccount };
