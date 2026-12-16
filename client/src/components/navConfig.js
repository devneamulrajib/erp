// client/src/components/navConfig.jsx
// Floating-island navigation configuration for TRIKON ERP.

import {
  LayoutGrid,
  Building2,
  ShoppingBag,
  ClipboardList,
  Calculator,
  UserRound,
  FileText,
  Grid3x3,
  Waypoints,
  Settings,
  UserPlus,
  MapPin,
  FileBarChart2,
  Users,
  Wallet,
  HandCoins,
  ShieldCheck,
  TrendingUp,
  LineChart,
  ListChecks,
  Sparkles,
  Landmark,
  Receipt,
  Banknote,
  BookOpen,
  Activity,
} from 'lucide-react';
import { canAccessModule, hasExplicitModules, canOpenPath, isAdminUser, getAllUserRoles } from '../config/permissions';

/* ============================================================
   FLOATING ISLAND UI CONFIG & ACCENTS
   ============================================================ */
export const NAV_UI_CONFIG = {
  variant: 'floating-island',
  position: 'top',
  alignment: 'center',
  height: 64,
  borderRadius: 24,
  mobileBreakpoint: 768,
  tabletBreakpoint: 1024,
  island: {
    enabled: true,
    maxWidth: 1180,
    minHeight: 58,
    padding: 6,
    borderRadius: 22,
    shadow: '0 12px 35px rgba(15, 23, 42, 0.10), 0 3px 10px rgba(15, 23, 42, 0.06)',
    border: '1px solid rgba(15, 23, 42, 0.07)',
    background: 'rgba(255, 255, 255, 0.88)',
    backdropFilter: 'blur(24px) saturate(180%)',
  },
  item: {
    height: 48,
    paddingX: 16,
    borderRadius: 17,
    iconSize: 18,
    transition: 'all 180ms cubic-bezier(0.4, 0, 0.2, 1)',
    activeScale: 1,
    hoverScale: 1.015,
  },
  active: {
    background: '#edf7f8',
    color: '#0c4851',
    boxShadow: 'none',
    borderRadius: 15,
  },
  dropdown: {
    width: 290,
    maxHeight: 540,
    borderRadius: 20,
    padding: 8,
    background: 'rgba(255, 255, 255, 0.96)',
    backdropFilter: 'blur(26px) saturate(180%)',
    border: '1px solid rgba(15, 23, 42, 0.07)',
    shadow: '0 20px 50px rgba(15, 23, 42, 0.14), 0 5px 18px rgba(15, 23, 42, 0.07)',
  },
  nested: {
    borderRadius: 14,
    padding: 7,
    background: '#f6f7f9',
    itemHeight: 40,
    hoverBackground: '#eef2f7',
    activeBackground: '#e9eef5',
  },
  mobile: {
    height: 58,
    borderRadius: 20,
    horizontalPadding: 5,
    iconOnly: true,
    overflowX: 'auto',
  },
};

export const NAV_ACCENTS = {
  slate:   { color: '#343c49', background: '#eef0f3' },
  blue:    { color: '#0d5965', background: '#edf7f8' },
  emerald: { color: '#0b6a4c', background: '#ecfbf4' },
  amber:   { color: '#b15e0b', background: '#fff8eb' },
  indigo:  { color: '#0d5965', background: '#edf7f8' },
  violet:  { color: '#0d5965', background: '#edf7f8' },
  rose:    { color: '#be123c', background: '#fff1f2' },
  cyan:    { color: '#0d5965', background: '#edf7f8' },
};

/* ============================================================
   SUBPAGES CONFIGURATION
   ============================================================ */
const DASHBOARD_SUBPAGES = [
  { key: 'live-control', label: 'Live Control Center', icon: Activity, route: '/admin/live', adminOnly: true },
  { key: 'project', label: 'Project', icon: Building2, route: '/dashboard/project' },
  { key: 'inventory', label: 'Inventory', icon: ShoppingBag, route: '/dashboard/inventory' },
  { key: 'accounts', label: 'Accounts', icon: FileText, route: '/dashboard/accounts' },
  { key: 'hrm', label: 'HRM', icon: UserRound, route: '/dashboard/hrm' },
  { key: 'crm', label: 'CRM', icon: Waypoints, route: '/dashboard/crm' },
  { key: 'all', label: 'All', icon: Grid3x3, route: '/dashboard' },
  { key: 'workspace', label: 'My Workspace', icon: Sparkles, route: '/workspace' },
];

export const PROJECT_SUBPAGES = [
  { key: 'project', label: 'Projects', route: '/project-module/projects' },
  { key: 'project-financials', label: 'Project P&L', route: '/project-module/project-financials' },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    route: null,
    children: [
      { key: 'project-summary-report', label: 'Summary', route: '/project-module/reports/project-summary' },
      { key: 'project-progress-report', label: 'Progress', route: '/project-module/reports/project-progress' },
      { key: 'project-wise-income-statement', label: 'Income & cost', route: '/project-module/reports/project-wise-income' },
      { key: 'amount-usage-report', label: 'Where money went', route: '/project-module/reports/amount-usage' },
    ],
  },
  {
    key: 'units-sales',
    label: 'Flats & land',
    route: null,
    children: [
      { key: 'flat-land-item', label: 'Flats & plots', route: '/inventory-module/flat' },
      { key: 'flat-land-sale', label: 'Sales', route: '/inventory-module/flat-sale' },
      { key: 'installment-report', label: 'Installments', route: '/inventory-module/installment-report' },
    ],
  },
  {
    key: 'parties',
    label: 'Parties & agreements',
    route: null,
    children: [
      { key: 'agreement', label: 'Agreements', route: '/accounts-module/agreement_list' },
      { key: 'party-list', label: 'Parties', route: '/accounts-module/party_list' },
    ],
  },
  {
    key: 'share-project',
    label: 'Shares',
    route: null,
    children: [
      { key: 'assign-share', label: 'Assign share', route: '/project-module/share-project/assign-share' },
      { key: 'share-report', label: 'Share report', route: '/project-module/share-project/share-report' },
      { key: 'penalty-report', label: 'Penalty report', route: '/project-module/share-project/penalty-report', comingSoon: true },
      { key: 'project-share-configuration', label: 'Share settings', route: '/project-module/share-project/configuration', comingSoon: true },
    ],
  },
];

const INVENTORY_SUBPAGES = [
  { key: 'products', label: 'Products', route: '/inventory-module/products/item-entry' },
  { key: 'add-purchase', label: 'Add Purchase', route: '/inventory-module/purchase/add' },
  { key: 'purchase-list', label: 'Purchase List', route: '/inventory-module/purchase-list' },
  { key: 'purchase-order-list', label: 'Purchase Order List', route: '/procurement-module/purchase-order-list' },
  {
    key: 'adjustment',
    label: 'Adjustment',
    route: null,
    children: [
      { key: 'material-usage', label: 'Material Usage', route: '/inventory-module/material_usage' },
      { key: 'stock-transfer', label: 'Stock Transfer', route: '/inventory-module/stock_adjustment_list' },
    ],
  },
  { key: 'sales', label: 'Sales', route: '/billing/item_sale_list' },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    route: null,
    children: [
      { key: 'purchase-details', label: 'Purchase Details', route: '/inventory-module/reports/purchase-details' },
      { key: 'purchase-order-receive-details', label: 'Purchase Order Receive Details', route: '/inventory-module/reports/purchase-order-receive-details' },
      { key: 'stock-report', label: 'Stock Report', route: '/inventory-module/reports/stock' },
      { key: 'material-usage-report', label: 'Material Usage Report', route: '/inventory-module/reports/material-usage' },
    ],
  },
];

const REQUISITION_SUBPAGES = [
  { key: 'material-requisition', label: 'Material Requisition', route: '/requisition-module/material-requisition-list' },
  { key: 'service-work-requisition', label: 'Service/Work Requisition', route: '/requisition-module/service-work-requisition-list' },
  { key: 'fund-requisition', label: 'Fund Requisition', route: '/requisition-module/fund-requisition' },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    route: null,
    children: [
      { key: 'fund-requisition-report', label: 'Fund Requisition Report', route: '/requisition-module/reports/fund-requisition' },
    ],
  },
];

const ACCOUNTING_SUBPAGES = [
  {
    key: 'approval-center',
    label: 'Approval Center',
    icon: ShieldCheck,
    route: '/accounts-module/approval-center',
    adminOnly: true, // page is admin-only (AdminOnlyRoute)
  },
  // Daily entry pages first (also the first items of the left sidebar's Accounting).
  { key: 'daily-expense-entry', label: 'Daily Expense Entry', icon: Receipt, route: '/accounts-module/office-expense' },
  { key: 'expense-entry', label: 'Expense Entry', icon: Banknote, route: '/accounts-module/expense-entry' },
  { key: 'deposit-withdrawal', label: 'Deposit & Withdrawal', icon: Landmark, route: '/accounts-module/deposit-withdrawal' },
  { key: 'journal-entry', label: 'Journal Entry', icon: BookOpen, route: '/accounts-module/journal_list_add' },
  {
    key: 'accountant-requests',
    label: 'My Financial Requests',
    icon: ClipboardList,
    route: '/dashboard/accountant',
  },
  {
    key: 'configuration',
    label: 'Configuration',
    icon: Settings,
    route: null,
    children: [
      { key: 'chart-of-group', label: 'Chart of Group', route: '/accounts-module/chart-group' },
      { key: 'chart-of-accounts', label: 'Chart of Accounts', route: '/accounts-module/chart-accounts' },
      { key: 'bank-accounts', label: 'Bank Accounts', route: '/accounts-module/bank-accounts' },
    ],
  },
  {
    key: 'contact',
    label: 'Contact',
    route: null,
    children: [
      { key: 'customer-accounts', label: 'Customer Accounts', route: '/accounts-module/customer-accounts' },
      { key: 'supplier-accounts', label: 'Supplier Accounts', route: '/accounts-module/supplier-accounts' },
      { key: 'investor', label: 'Investor', route: '/accounts-module/investor-accounts' },
    ],
  },
  {
    key: 'billing',
    label: 'Billing',
    route: null,
    children: [
      {
        key: 'billing-configuration',
        label: 'Configuration',
        route: null,
        children: [
          { key: 'billing-category', label: 'Category', route: '/accounts-module/billing/category' },
          { key: 'billing-bill-item', label: 'Bill Item', route: '/inventory-module/bill-item' },
          { key: 'billing-service-work-name', label: 'Service/Work Name', route: '/item/service-view' },
          { key: 'billing-boq-title', label: 'BOQ Title', route: '/accounts-settings/title' },
        ],
      },
      { key: 'bill-invoice', label: 'Bill/Invoice', route: '/billing/bill_list' },
      { key: 'contractor-bill', label: 'Contractor Bill', route: '/billing/vendor_bill_list' },
      { key: 'labour-worker-bill', label: 'Labour/Worker Bill', route: '/service/labor-worker-bill-list' },
      { key: 'work-order', label: 'Work Order', route: '/billing/workorder_list' },
      { key: 'contractor-work-order', label: 'Contractor Work Order', route: '/billing/contractor-work-order-list' },
      { key: 'period-billing', label: 'Period Billing', route: '/billing/percentage_bill_list' },
      { key: 'adjustment-billing', label: 'Adjustment Billing', route: '/billing/adjustment_bill_list' },
      { key: 'quote', label: 'Quote', route: '/billing/quote-list' },
      { key: 'contractor-bill-report', label: 'Contractor Bill Report', route: '/billing/contractor_bill_report' },
    ],
  },
  {
    key: 'assets',
    label: 'Assets',
    route: null,
    children: [{ key: 'asset-list', label: 'Asset List', route: '/accounts-module/asset_list' }],
  },
  {
    key: 'office-budget',
    label: 'Office All',
    icon: Wallet,
    highlight: true,
    route: null,
    children: [
      { key: 'office-budget-tracker', label: 'Budget Tracker', route: '/accounts-module/office-budget' },
      { key: 'office-expense-list', label: 'Office Expense', route: '/accounts-module/office-expense-list' },
      { key: 'office-budget-categories', label: 'Budget Categories', route: '/accounts-module/budget-categories' },
      { key: 'office-budget-report', label: 'Office Report', route: '/accounts-module/office-report' },
    ],
  },
  {
    key: 'voucher',
    label: 'Voucher',
    route: null,
    children: [
      { key: 'expense-voucher', label: 'Expense', route: '/accounts-module/expense_list' },
      { key: 'receipt-voucher', label: 'Receipt Voucher', route: '/accounts-module/receipt-list' },
      { key: 'payment-voucher', label: 'Payment Voucher', route: '/accounts-module/payment-list' },
      { key: 'journal-voucher', label: 'Journal Voucher', route: '/accounts-module/journal_list' },
      { key: 'contra-voucher', label: 'Contra Voucher', route: '/accounts-module/contra_list' },
    ],
  },
  { key: 'bank-reconciliation', label: 'Bank Reconciliation', route: '/accounts-module/bank-reconciliation' },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    route: null,
    children: [
      { key: 'payable-report', label: 'Payable Report', route: '/accounts-module/reports/payable-report' },
      { key: 'expense-report', label: 'Expense Report', route: '/accounts-module/reports/expense-report' },
      { key: 'receivable-report', label: 'Receivable Report', route: '/accounts-module/reports/receivable-report' },
      { key: 'day-book', label: 'Day Book', route: '/accounts-module/reports/day-book' },
      { key: 'receive-payment-statement', label: 'Receive Payment Statement', route: '/accounts-module/reports/receive-payment-statement' },
      { key: 'cash-bank-books', label: 'Cash/Bank Books', route: '/accounts-module/reports/cash-bank-books' },
      { key: 'general-ledger', label: 'General Ledger', route: '/accounts-module/reports/general-ledger' },
      { key: 'income-statement', label: 'Income Statement', route: '/accounts-module/reports/income-statement' },
      { key: 'cash-flow-statement', label: 'Cash Flow Statement', route: '/accounts-module/reports/cash-flow-statement' },
      { key: 'trial-balance', label: 'Trial Balance', route: '/accounts-module/reports/trial-balance' },
      { key: 'balance-sheet', label: 'Balance Sheet', route: '/accounts-module/reports/balance-sheet' },
    ],
  },
];

const INVESTOR_SUBPAGES = [
  { key: 'portfolio-dashboard', label: 'Portfolio Dashboard', icon: LineChart, route: '/investors/dashboard' },
  { key: 'investor-list', label: 'Investor List', icon: Users, route: '/investors' },
  { key: 'investments', label: 'Investments', icon: TrendingUp, route: '/investments' },
  { key: 'portfolio-reports', label: 'Portfolio Reports', icon: FileBarChart2, route: '/investor-reports' },
];

const HRM_SUBPAGES = [
  { key: 'employee-list-direct', label: 'Employees & Salary', icon: Users, route: '/hrm-module/employee' },
  { key: 'advance-loan-direct', label: 'Advance Salary / Loan', icon: HandCoins, route: '/hrm-module/employee?tab=advance' },
  {
    key: 'employee-setup',
    label: 'Employee Setup',
    route: null,
    children: [
      { key: 'employee-list', label: 'Employee Directory', route: '/hrm-module/employee' },
      // The catch-all /hrm-module/:subpage route only opens the employee list.
      // These setup pages have no dedicated UI or APIs yet.
      { key: 'department', label: 'Department', route: '/hrm-module/department', comingSoon: true },
      { key: 'designation', label: 'Designation', route: '/hrm-module/designation', comingSoon: true },
      { key: 'shift', label: 'Shift', route: '/hrm-module/shift', comingSoon: true },
      { key: 'section', label: 'Section', route: '/hrm-module/section', comingSoon: true },
      { key: 'unit', label: 'Unit', route: '/hrm-module/unit', comingSoon: true },
      { key: 'increment', label: 'Increment', route: '/hrm-module/increment', comingSoon: true },
    ],
  },
  { key: 'deduction-rules', label: 'Deduction Rules', route: '/hrm-module/deduction-rules', comingSoon: true },
  { key: 'allowance-deduction', label: 'Allowance & Deduction', route: '/hrm-module/allowance-deduction', comingSoon: true },
  { key: 'salary-grade', label: 'Salary Grade', route: '/hrm-module/salary-grade', comingSoon: true },
  { key: 'attendance-log', label: 'Attendance Log', route: '/hrm-module/attendance-log' },
  { key: 'lunch-menu', label: 'Lunch Menu', route: '/hrm-module/lunch' },
  { key: 'office-supplies', label: 'Office Supplies', route: '/hrm-module/office-supplies' },
  {
    key: 'tasks-worklog',
    label: 'Tasks & Work Log',
    icon: ListChecks,
    route: null,
    children: [
      { key: 'task-overview', label: 'Live Overview', route: '/hrm-module/tasks/overview' },
      { key: 'task-list', label: 'All Tasks', route: '/hrm-module/tasks' },
      { key: 'work-log-report', label: 'Work Log Report', route: '/hrm-module/work-log' },
    ],
  },
  { key: 'attendance', label: 'Attendance', route: '/hrm-module/attendance' },
  { key: 'pay-slip-process', label: 'Pay Slip Process', route: '/hrm-module/pay-slip-process' },
  { key: 'pay-slip', label: 'Pay Slip', route: '/hrm-module/pay-slip' },
  { key: 'bonus', label: 'Bonus', route: '/hrm-module/bonus', comingSoon: true },
  { key: 'bonus-generate', label: 'Bonus Generate', route: '/hrm-module/bonus-generate', comingSoon: true },
  { key: 'leave-type', label: 'Leave Type', route: '/hrm-module/leave-type', comingSoon: true },
  { key: 'leave-application', label: 'Leave Application', route: '/hrm-module/leave-application' },
  {
    key: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    route: null,
    children: [
      // /hrm-module/reports/:reportName currently renders the employee list, not a report.
      { key: 'daily-attendance-report', label: 'Daily Attendance Report', route: '/hrm-module/reports/daily-attendance', comingSoon: true },
      { key: 'attendance-register', label: 'Attendance Register', route: '/hrm-module/reports/attendance-register', comingSoon: true },
      { key: 'job-card', label: 'Job Card', route: '/hrm-module/reports/job-card', comingSoon: true },
      { key: 'leave-report', label: 'Leave Report', route: '/hrm-module/reports/leave-report', comingSoon: true },
      { key: 'salary-sheet', label: 'Salary Sheet', route: '/hrm-module/reports/salary-sheet', comingSoon: true },
      { key: 'salary-due-report', label: 'Salary Due Report', route: '/hrm-module/reports/salary-due', comingSoon: true },
    ],
  },
];

const CRM_SUBPAGES = [
  {
    key: 'configuration',
    label: 'Configuration',
    icon: Settings,
    route: null,
    children: [
      { key: 'communication-status', label: 'Communication Status', route: '/crm-module/communication_status' },
      { key: 'lead-category', label: 'Lead Category', route: '/crm-module/lead_category' },
      { key: 'campaign', label: 'Campaign', route: '/crm-module/campaign' },
      { key: 'profession', label: 'Profession', route: '/crm-module/profession' },
      { key: 'lead-source', label: 'Lead Source', route: '/crm-module/add-lead-source' },
      { key: 'offers', label: 'Offers', route: '/crm-module/feature' },
      { key: 'area', label: 'Area', route: '/crm-module/area' },
      { key: 'lead-stage', label: 'Lead Stage', route: '/crm-module/lead_status' },
    ],
  },
  { key: 'lead', label: 'Lead', icon: UserPlus, route: '/crm-module/lead' },
  {
    key: 'call-center',
    label: 'Call Center',
    route: null,
    children: [
      { key: 'follow-up', label: 'Follow Up', route: '/crm-module/call-center/follow-up' },
      { key: 'transfer', label: 'Transfer', route: '/crm-module/call-center/transfer', comingSoon: true },
      { key: 'call-report', label: 'Call Report', route: '/crm-module/call-center/call-report', comingSoon: true },
      { key: 'call-details-report', label: 'Call Details Report', route: '/crm-module/call-center/call-details-report', comingSoon: true },
    ],
  },
  {
    key: 'visits',
    label: 'Visits',
    icon: MapPin,
    route: null,
    children: [
      { key: 'visits-list', label: 'Visits', route: '/crm-module/visits', comingSoon: true },
      { key: 'visit-report', label: 'Visit Report', route: '/crm-module/visits/report', comingSoon: true },
    ],
  },
  { key: 'user-wise-report', label: 'User Wise Report', icon: FileBarChart2, route: '/crm-module/user-wise-report', comingSoon: true },
];

const SETTINGS_SUBPAGES = [
  { key: 'team-members', label: 'Team Members', icon: Users, route: '/settings/users' },
];

const SELL_SUBPAGES = [
  { key: 'sell-home', label: 'Sell dashboard', icon: HandCoins, route: '/sell' },
  { key: 'sell-land', label: 'Land sales', icon: Landmark, route: '/sell/land' },
  { key: 'sell-flat-sales', label: 'Flat & unit sales', route: '/inventory-module/flat-sale' },
  { key: 'sell-flats', label: 'Flats & plots', route: '/inventory-module/flat' },
  { key: 'sell-installments', label: 'Installments', route: '/inventory-module/installment-report' },
  { key: 'sell-customers', label: 'Customers', route: '/accounts-module/customer-accounts' },
];

/* ============================================================
   TOP LEVEL MODULES
   ============================================================ */
export const TOP_MODULES = [
  { key: 'dashboards',  label: 'Dashboards', shortLabel: 'Home',      icon: LayoutGrid,    route: '/dashboard',           children: DASHBOARD_SUBPAGES,   ui: { priority: 1, accent: 'slate' } },
  { key: 'project',     label: 'Project',    shortLabel: 'Projects',  icon: Building2,     route: '/project-module/projects', children: PROJECT_SUBPAGES,     ui: { priority: 2, accent: 'blue' } },
  { key: 'sell',        label: 'Sell',       shortLabel: 'Sell',      icon: HandCoins,     route: '/sell',               children: SELL_SUBPAGES,        ui: { priority: 3, accent: 'emerald' } },
  { key: 'inventory',   label: 'Inventory',  shortLabel: 'Stock',     icon: ShoppingBag,   route: '/dashboard/inventory', children: INVENTORY_SUBPAGES,   ui: { priority: 3, accent: 'emerald' } },
  { key: 'requisition', label: 'Requisition',shortLabel: 'Requests',  icon: ClipboardList, route: null,                   children: REQUISITION_SUBPAGES, ui: { priority: 4, accent: 'amber' } },
  { key: 'accounts',    label: 'Accounting', shortLabel: 'Accounts',  icon: Calculator,    route: null,                   children: ACCOUNTING_SUBPAGES,  ui: { priority: 5, accent: 'violet' } },
  {
    key: 'investors',
    label: 'Investors',
    shortLabel: 'Investors',
    icon: Users,
    route: null,
    roles: ['admin', 'superadmin', 'accountant'],
    children: INVESTOR_SUBPAGES,
    ui: { priority: 6, accent: 'indigo' },
  },
  { key: 'hrm',         label: 'HRM',        shortLabel: 'HR',        icon: UserRound,     route: null,                   children: HRM_SUBPAGES,         ui: { priority: 7, accent: 'rose' } },
  { key: 'crm',         label: 'CRM',        shortLabel: 'CRM',       icon: FileText,      route: null,                   children: CRM_SUBPAGES,         ui: { priority: 8, accent: 'cyan' } },
  { key: 'settings',    label: 'Settings',   shortLabel: 'Settings',  icon: Settings,      route: null,                   children: SETTINGS_SUBPAGES,    ui: { priority: 9, accent: 'slate' } },
];

/* ============================================================
   HELPER FUNCTIONS
   ============================================================ */
export const menuContainsRoute = (item, pathname) => {
  if (!item) return false;
  if (item.route && item.route === pathname) return true;
  return Boolean(item.children?.some((child) => menuContainsRoute(child, pathname)));
};

export const getActiveTopModule = (pathname) =>
  TOP_MODULES.find((m) => menuContainsRoute(m, pathname)) || null;

export const getMenuPath = (pathname) => {
  const result = [];
  const search = (items, parents = []) => {
    for (const item of items) {
      const currentParents = [...parents, item];
      if (item.route === pathname) {
        result.push(...currentParents);
        return true;
      }
      if (item.children?.length && search(item.children, currentParents)) return true;
    }
    return false;
  };
  search(TOP_MODULES);
  return result;
};

export const getExpandableModules = () =>
  TOP_MODULES.filter((m) => m.children?.length > 0);

export const getFloatingIslandItems = () =>
  TOP_MODULES.map((m) => ({
    key: m.key,
    label: m.label,
    shortLabel: m.shortLabel || m.label,
    icon: m.icon,
    route: m.route,
    hasChildren: Boolean(m.children?.length),
    children: m.children || [],
    ui: m.ui || {},
  }));

export const findMenuItem = (key) => {
  const search = (items) => {
    for (const item of items) {
      if (item.key === key) return item;
      if (item.children?.length) {
        const found = search(item.children);
        if (found) return found;
      }
    }
    return null;
  };
  return search(TOP_MODULES);
};

export const findMenuItemByRoute = (pathname) => {
  const search = (items) => {
    for (const item of items) {
      if (item.route === pathname) return item;
      if (item.children?.length) {
        const found = search(item.children);
        if (found) return found;
      }
    }
    return null;
  };
  return search(TOP_MODULES);
};


// Hide menu entries marked comingSoon or hidden, and parents left with no children.
// Pages and routes stay in App.jsx so they can be turned back on later.
function dropUnavailableNav(items) {
  return (items || [])
    .map((item) => {
      if (item.comingSoon || item.hidden) return null;
      if (item.children?.length) {
        const children = dropUnavailableNav(item.children);
        if (!children.length) return item.route ? { ...item, children: [] } : null;
        return { ...item, children };
      }
      return item;
    })
    .filter(Boolean);
}

export const getModulesForRole = (userOrRole) => {
  if (!userOrRole) return dropUnavailableNav(TOP_MODULES);

  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole.role;

  return dropUnavailableNav(TOP_MODULES.filter((m) => {
    // If the top module has an explicit role restriction, check that first
    if (m.roles && Array.isArray(m.roles) && role) {
      if (!m.roles.includes(role)) return false;
    }
    return canAccessModule(userOrRole, m.key);
  }));
};

/* ============================================================
   PER-USER NAVIGATION
   ============================================================ */
const WORKSPACE_MODULE = {
  key: 'workspace',
  label: 'My Workspace',
  shortLabel: 'Home',
  icon: Sparkles,
  route: '/workspace',
  ui: { priority: 0, accent: 'amber' },
};

const MODULE_KEY_SET = new Set(['dashboards', 'accounts', 'hrm', 'inventory', 'project', 'requisition', 'investors', 'crm', 'tasks', 'support', 'settings', 'sell']);

// Drops items the user cannot open (route guard says no, or admin-only) and
// parents left with no children. Keeps every other item exactly as configured.
function filterItems(items, user) {
  const admin = ['superadmin', 'admin'].includes(user?.role);
  return items
    .map((item) => {
      if (item.adminOnly && !admin) return null;
      if (item.children?.length) {
        const children = filterItems(item.children, user);
        if (!children.length) return null;
        return { ...item, children };
      }
      if (item.route && !canOpenPath(user, item.route)) return null;
      // Placeholder entries named after a section (Dashboards > HRM / CRM)
      // only for users who have that section.
      if (!item.route && MODULE_KEY_SET.has(item.key) && !canAccessModule(user, item.key)) return null;
      return item;
    })
    .filter(Boolean);
}

// Role defaults (no section list): modules the user's roles allow (primary +
// extra roles), or modules that name one of their roles (Investors ->
// accountant); inside each, only pages the route guard lets them open.
const roleDefaultNav = (user) => {
  const roles = getAllUserRoles(user);
  return TOP_MODULES.map((m) => {
    const allowed = Array.isArray(m.roles)
      ? m.roles.some((r) => roles.includes(r)) || canAccessModule(user, m.key)
      : canAccessModule(user, m.key);
    if (!allowed) return null;
    if (!m.children?.length) return m;
    const children = filterItems(m.children, user);
    if (!children.length) return m.route ? { ...m, children: [] } : null;
    return { ...m, children };
  }).filter(Boolean);
};

// Menu for the logged-in user (top floating menu and sidebar).
// - Admins / superadmins: TOP_MODULES unchanged, same as before.
// - Role defaults (no section list): only what their roles allow.
// - Users WITH a list (Settings > Team Members) see only their sections, with
//   "My Workspace" first; Tasks-only users get Tasks & Work Log as its own menu.
export const getNavForUser = (user) => {
  if (!user || isAdminUser(user)) return dropUnavailableNav(TOP_MODULES);
  if (!hasExplicitModules(user)) return dropUnavailableNav(roleDefaultNav(user));

  const out = [];
  if (!canAccessModule(user, 'dashboards')) out.push(WORKSPACE_MODULE);
  TOP_MODULES.forEach((m) => {
    if (m.key === 'dashboards') {
      if (!canAccessModule(user, 'dashboards')) return;
    } else if (!canAccessModule(user, m.key)) {
      return;
    }
    const children = m.children?.length ? filterItems(m.children, user) : [];
    if (m.children?.length && !children.length) return;
    out.push({ ...m, children });
  });

  if (!canAccessModule(user, 'hrm') && canAccessModule(user, 'tasks')) {
    const tasks = HRM_SUBPAGES.find((i) => i.key === 'tasks-worklog');
    out.push({
      key: 'tasks',
      label: 'Tasks',
      shortLabel: 'Tasks',
      icon: ListChecks,
      route: null,
      children: dropUnavailableNav(tasks.children),
      ui: { priority: 7, accent: 'rose' },
    });
  }
  return dropUnavailableNav(out);
};

// Left sidebar for every staff user except admins and superadmins (they keep
// the full-width layout). It lists the same sections as the top menu.
export const shouldShowSidebar = (user) => Boolean(user) && !isAdminUser(user);

// Sidebar entries must lead somewhere: drop placeholder items with no page,
// and pages marked comingSoon (menu entries whose page is not built yet).
const dropDeadLeaves = (items) =>
  items
    .map((item) => {
      if (item.comingSoon || item.hidden) return null;
      if (item.children?.length) {
        const children = dropDeadLeaves(item.children);
        if (!children.length) return item.route ? { ...item, children: [] } : null;
        return { ...item, children };
      }
      return item.route ? item : null;
    })
    .filter(Boolean);

// Menu for the left sidebar: the top menu's sections, minus placeholders.
export const getSidebarNavForUser = (user) => (user ? dropDeadLeaves(getNavForUser(user)) : []);

export default TOP_MODULES;