require('dotenv').config();
require('./models/associations');
const express = require('express');
const cors = require('cors');
// helmet / express-rate-limit are optional at boot: if `npm install` failed on
// the host and a package is missing, the API still starts (without that extra
// layer) instead of crashing with 503. A warning is logged so it gets fixed.
const noopMiddleware = () => (req, res, next) => next();
function optionalRequire(name) {
  try {
    return require(name);
  } catch (err) {
    console.warn(`WARNING: optional package "${name}" could not be loaded (${err.code || err.message}). Run "npm install" in the server folder. Continuing without it.`);
    return null;
  }
}
const helmet = optionalRequire('helmet') || noopMiddleware;
const { rateLimit } = optionalRequire('express-rate-limit') || { rateLimit: noopMiddleware };
const http = require('http');
const path = require('path');
const sequelize = require('./config/db');
const createSuperAdmin = require('./seed/createSuperAdmin');
const removeProjectTypeMigration = require('./utils/removeProjectTypeMigration');
const { ensureBillPaymentAccountColumn } = require('./utils/ensureBillPaymentAccount');
const { ensureSalePaymentAccountColumns } = require('./utils/ensureSalePaymentAccount');
const { ensureProjectCloseoutColumns } = require('./utils/ensureProjectCloseout');
const { ensureProjectCostCategories } = require('./utils/ensureProjectCostCategories');
const { ensureOfficeExpenseHeads } = require('./utils/ensureOfficeExpenseHeads');
const { ensureOfficeExpenseColumns } = require('./utils/ensureOfficeExpenseColumns');
const { ensureCoaTypes, restoreCoaTypes } = require('./utils/coaTypes');
const { fixCoaTypesV2 } = require('./utils/coaTypeFixV2');
const { ensureRequisitionRejectColumns } = require('./utils/ensureRequisitionRejectColumns');
const { ensureServiceRequisitionColumns } = require('./utils/ensureServiceRequisitionColumns');
const { repairMismatchedBillTotals } = require('./utils/repairBillTotals');
const { init: initSocket } = require('./utils/socket');

const app = express();

// ---------- Security ----------
// Behind the cPanel / Nginx proxy: trust the first hop so req.ip (used by the
// rate limiter and login logs) is the real visitor IP, not the proxy's.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

// Standard security headers. This server only answers JSON, files and PDFs
// (the web app is served separately), so no Content-Security-Policy; and
// images/PDFs under /uploads must stay loadable from erp.mwm247.com.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
}));

// CORS allow-list. Requests with no Origin header (the mobile app, curl,
// server-to-server) are always allowed. Extra origins can be added with
// CORS_ORIGINS="https://a.example.com,https://b.example.com" in .env.
const DEFAULT_CORS_ORIGINS = [
  'https://erp.mwm247.com',
  'https://api.erp.mwm247.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5000',
  'http://localhost:4173',
  'http://localhost:8081',
  'http://localhost:19006',
];
const corsOrigins = new Set([
  ...DEFAULT_CORS_ORIGINS,
  ...String(process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),
]);
const MWM_SUBDOMAIN = /^https:\/\/([a-z0-9-]+\.)*mwm247\.com$/i;
app.use(cors({
  origin(origin, cb) {
    if (!origin || corsOrigins.has(origin) || MWM_SUBDOMAIN.test(origin)) return cb(null, true);
    return cb(null, false); // no CORS headers: the browser blocks it, nothing else changes
  },
  exposedHeaders: ['Content-Disposition'],
}));

// General API limit per IP (generous: a whole office can share one public IP).
// The login routes keep their own wrong-password lock (utils/attemptLimiter).
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_MAX) || 3000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.method === 'OPTIONS',
  message: { message: 'Too many requests from this network. Please wait a few minutes and try again.' },
}));

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
// Authenticated ERP lists must never be reused from a browser or LiteSpeed
// cache. A stale GET /office-expenses after save hides the new row.
app.set('etag', false);
app.use('/api', (req, res, next) => {
  if (req.method === 'GET') {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
  }
  next();
});
// Investor documents stay private: they are only served through the
// authenticated portal/admin download routes, never as public static files.
app.use('/uploads', (req, res, next) => {
  if (req.path === '/investor-docs' || req.path.startsWith('/investor-docs/')) {
    return res.status(403).json({ message: 'Investor documents require an authenticated download' });
  }
  next();
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// HTTP server & Socket.IO
const server = http.createServer(app);
initSocket(server);

// Database
sequelize.authenticate()
  .then(async () => {
    console.log('MySQL connected successfully.');
    await sequelize.sync();
    await ensureOfficeExpenseColumns();
    try {
      const restored = await restoreCoaTypes();
      console.log(
        `Restored types: ${restored.groupsUpdated} departments, ${restored.ledgersUpdated} ledgers.`,
      );
      await ensureCoaTypes();
      const fixed = await fixCoaTypesV2();
      console.log(
        `Fixed types v2: ${fixed.groupsUpdated} departments, ${fixed.ledgersUpdated} ledgers.`,
      );
    } catch (err) {
      console.error('Chart of Accounts types could not be restored:', err.message);
    }
    await removeProjectTypeMigration();
    await ensureBillPaymentAccountColumn();
    await ensureSalePaymentAccountColumns();
    await ensureProjectCloseoutColumns();
    await ensureProjectCostCategories();
    await ensureRequisitionRejectColumns();
    await ensureServiceRequisitionColumns();
    try {
      await ensureOfficeExpenseHeads();
    } catch (err) {
      console.error('Office expense heads could not be synced:', err.message);
    }
    try {
      await repairMismatchedBillTotals();
    } catch (err) {
      console.error('Bill total repair could not run:', err.message);
    }
    await createSuperAdmin();
  })
  .catch((err) => {
    console.error('MySQL connection error:', err);
  });

// Core & authentication
// Section access for users with an explicit section list (see middleware/moduleGate.js).
app.use('/api', require('./middleware/moduleGate'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/activity-log', require('./routes/activityLog'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/approvals', require('./routes/approvals'));
// Admin Live Control Center: live day view, daily report, DB backups, push tokens.
app.use('/api/admin-live', require('./routes/adminLive'));
app.use('/api/settings', require('./routes/erpSettings'));
app.use('/api/daily-admin-reports', require('./routes/dailyAdminReports'));

// Project, real estate & CRM
app.use('/api/projects', require('./routes/landDeal'));
app.use('/api/projects', require('./routes/project'));
app.use('/api/land-sales', require('./routes/landSale'));
app.use('/api/sell', require('./routes/sell'));
app.use('/api/project-managers', require('./routes/projectManager'));
app.use('/api/flats', require('./routes/flat'));
app.use('/api/flat-sales', require('./routes/flatSale'));
app.use('/api/agreements', require('./routes/agreement'));
app.use('/api/sales', require('./routes/sale'));
app.use('/api/quote', require('./routes/quote'));
app.use('/api/customers', require('./routes/customer'));
app.use('/api/leads', require('./routes/lead'));
app.use('/api/crm', require('./routes/crm'));
app.use('/api/lead-category', require('./routes/leadCategory'));
app.use('/api/lead-source', require('./routes/leadSource'));
app.use('/api/lead-stage', require('./routes/leadStage'));
app.use('/api/offer', require('./routes/offer'));
app.use('/api/campaign', require('./routes/campaign'));
app.use('/api/communication-status', require('./routes/communicationStatus'));
app.use('/api/profession', require('./routes/profession'));
app.use('/api/area', require('./routes/area'));

// Inventory, items & procurement
app.use('/api/category', require('./routes/category'));
app.use('/api/brand', require('./routes/brand'));
app.use('/api/unit', require('./routes/unit'));
app.use('/api/item', require('./routes/item'));
app.use('/api/bill-items', require('./routes/billItem'));
app.use('/api/service-items', require('./routes/serviceItem'));
app.use('/api/boq-titles', require('./routes/boqTitle'));
app.use('/api/assets', require('./routes/asset'));
app.use('/api/purchase', require('./routes/purchase'));
app.use('/api/purchase-order', require('./routes/purchaseOrder'));
app.use('/api/material-usage', require('./routes/materialUsage'));
app.use('/api/stock-transfer', require('./routes/stockTransfer'));
app.use('/api/material-requisitions', require('./routes/materialRequisition'));
app.use('/api/service-requisitions', require('./routes/serviceRequisition'));
app.use('/api/fund-requisitions', require('./routes/fundRequisition'));

// Billing, contracting & accounting
app.use('/api/party', require('./routes/party'));
app.use('/api/party-list', require('./routes/partyList'));
app.use('/api/bill', require('./routes/bill'));
app.use('/api/period-bill', require('./routes/periodBill'));
app.use('/api/adjustment-bill', require('./routes/adjustmentBill'));
app.use('/api/labour-bill', require('./routes/labourBill'));
app.use('/api/contractor-bill', require('./routes/contractorBill'));
app.use('/api/contractor-bill-report', require('./routes/contractorBillReport'));
app.use('/api/workorder', require('./routes/workorder'));
app.use('/api/contractor-workorder', require('./routes/contractorWorkorder'));
app.use('/api/chart-of-group', require('./routes/chartOfGroup'));
app.use('/api/chart-of-accounts', require('./routes/chartOfAccounts'));
app.use('/api/expenses', require('./routes/expense'));
app.use('/api/office-expenses', require('./routes/officeExpense'));
app.use('/api/budget-categories', require('./routes/budgetCategory'));
app.use('/api/monthly-budgets', require('./routes/monthlyBudget'));
app.use('/api/bank-accounts', require('./routes/bankAccount'));
app.use('/api/vouchers', require('./routes/voucher'));
app.use('/api/payment-vouchers', require('./routes/paymentVoucher'));
app.use('/api/receipt-vouchers', require('./routes/receiptVoucher'));
app.use('/api/journal-vouchers', require('./routes/journalVoucher'));
app.use('/api/contra-vouchers', require('./routes/contraVoucher'));
app.use('/api/accounting-reports', require('./routes/accountingReports'));
app.use('/api/deposit-withdrawals', require('./routes/depositWithdrawal'));
app.use('/api/support-tickets', require('./routes/supportTicket'));

// HR, payroll & investor management
app.use('/api/employee', require('./routes/employee'));
app.use('/api/payslip', require('./routes/paySlip'));
app.use('/api/attendance-corrections', require('./routes/attendanceCorrection'));
app.use('/api/office-supplies', require('./routes/officeSupply'));
app.use('/api/lunch', require('./routes/lunch'));
app.use('/api/tasks', require('./routes/task'));
app.use('/api/assign-share', require('./routes/assignShare'));
app.use('/api/investor-management', require('./routes/investor'));

// Portal
app.use('/api/portal/auth', require('./routes/portalAuth'));
app.use('/api/portalAuth', require('./routes/portalAuth')); // alias
app.use('/api/portal-admin', require('./routes/portalAdmin'));
app.use('/api/portal/dashboard', require('./routes/portalDashboard'));
app.use('/api/portal/bills', require('./routes/portalBills'));
app.use('/api/portal/quotes', require('./routes/portalQuotes'));
app.use('/api/portal/purchase-orders', require('./routes/portalPurchaseOrders'));
app.use('/api/portal/material-requisitions', require('./routes/portalMaterialRequisitions'));
app.use('/api/portal/requests', require('./routes/portalRequests'));
app.use('/api/portal/properties', require('./routes/portalProperties'));
app.use('/api/portal-requests', require('./routes/portalRequestAdmin'));
app.use('/api/portal/employee', require('./routes/portalEmployee'));
app.use('/api/portal/investor', require('./routes/portalInvestor'));
app.use('/api/portal/site-manager', require('./routes/portalSiteManager'));
app.use('/api/portal/notifications', require('./routes/portalNotifications'));
app.use('/api/site-managers', require('./routes/siteManager'));
app.use('/api/goods-receipts', require('./routes/goodsReceipt'));

// 404 & global error handling
app.use((req, res, next) => {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('Unhandled Application Error:', err);
  res.status(err.status || 500).json({
    message: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  require('./utils/timerSweeper').startTimerSweeper();
  // Daily report + daily database backup (Asia/Dhaka). Never blocks boot.
  try {
    require('./utils/dailyJobs').startDailyJobs();
  } catch (err) {
    console.error('Daily jobs could not start:', err.message);
  }
});