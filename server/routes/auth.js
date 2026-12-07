const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/permissions');
const { ROLE_PERMISSIONS } = require('../config/permissions');
const limiter = require('../utils/attemptLimiter');
const { getModulesFor } = require('../utils/userModules');
const { passwordProblem } = require('../utils/passwordPolicy');
const logActivity = require('../utils/activityLog');

// Creating users requires a logged-in admin/superadmin (the ERP UI uses
// POST /api/users; this endpoint is kept only for API/script use).
// Only a superadmin may create another superadmin.
router.post('/register', auth, requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const role = req.body.role || 'user';
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }
    if (!ROLE_PERMISSIONS[role]) {
      return res.status(400).json({ message: 'Invalid role' });
    }
    if (role === 'superadmin' && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Only a superadmin can create a superadmin' });
    }
    const pwProblem = passwordProblem(password);
    if (pwProblem) return res.status(400).json({ message: pwProblem });
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ message: 'A user with this email already exists' });
    }
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashed, role });
    res.json({ id: user.id, email: user.email, role: user.role });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Brute-force guard (same in-memory limiter as the portal login):
    // 5 wrong attempts for one email from one IP -> locked for 15 minutes.
    // Keyed by IP + email so one person's typos can't lock out a whole office
    // sharing the same public IP.
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip || req.socket?.remoteAddress;
    const key = `staff:${ip}:${String(email).trim().toLowerCase()}`;
    const minutesLeft = limiter.check(key);
    if (minutesLeft > 0) {
      return res.status(429).json({ message: `Too many failed attempts. Try again in ${minutesLeft} minute(s).` });
    }

    // Everyone, including the superadmin, logs in as a real database user.
    // The SUPERADMIN_* account from .env is created/synced at startup by
    // seed/createSuperAdmin.js (the old 'temp-superadmin' token is gone).
    // lastLogin is left out of this read so login keeps working even before
    // migrate-user-last-login.js has added the column.
    const user = await User.findOne({ where: { email }, attributes: { exclude: ['lastLogin'] } });
    if (!user) {
      limiter.fail(key);
      logActivity({ module: 'Auth', action: 'Login failed', message: `Failed staff login for unknown email "${String(email).slice(0, 100)}" from ${ip}`, performedBy: 'System' });
      return res.status(400).json({ message: 'Invalid credentials' });
    }
    if (!user.isActive) {
      logActivity({ module: 'Auth', action: 'Login blocked', message: `Deactivated account ${user.email} tried to log in from ${ip}`, relatedType: 'User', relatedId: user.id, performedBy: user.name || user.email });
      return res.status(403).json({ message: 'This account has been deactivated' });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      limiter.fail(key);
      logActivity({ module: 'Auth', action: 'Login failed', message: `Wrong password for ${user.email} from ${ip}`, relatedType: 'User', relatedId: user.id, performedBy: user.name || user.email });
      return res.status(400).json({ message: 'Invalid credentials' });
    }
    limiter.clear(key);

    // Last login + login history (never blocks the login).
    User.update({ lastLogin: new Date() }, { where: { id: user.id } })
      .catch((e) => console.error('lastLogin update failed:', e.message));
    logActivity({ module: 'Auth', action: 'Login', message: `${user.name || user.email} logged in from ${ip}`, relatedType: 'User', relatedId: user.id, performedBy: user.name || user.email });

    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        roles: Array.isArray(user.roles) ? user.roles : [],
        // Explicit ERP sections (null = role-based access, as before).
        modules: await getModulesFor(user.id),
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Current staff user (role, extra roles, section list). The client calls this
// on load so menus and route guards follow changes made in Team Members
// without a fresh login.
router.get('/me', auth, (req, res) => {
  const { id, name, email, role, roles, modules } = req.user;
  res.json({ id, name, email, role, roles: roles || [], modules: modules || null });
});

module.exports = router;