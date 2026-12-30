// client/src/App.jsx
import React, { Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Login from './pages/Login'
const Dashboard = lazyPage(() => import('./pages/Dashboard'))
const ProjectDashboard = lazyPage(() => import('./pages/ProjectDashboard'))
const InventoryDashboard = lazyPage(() => import('./pages/InventoryDashboard'))
const ProjectDealForm = lazyPage(() => import('./pages/ProjectDealForm'))
const ProjectHome = lazyPage(() => import('./pages/ProjectHome'))
const SellHome = lazyPage(() => import('./pages/SellHome'))
const LandSalesPage = lazyPage(() => import('./pages/LandSalesPage'))
const Project360Page = lazyPage(() => import('./pages/Project360Page'))
const AgreementList = lazyPage(() => import('./pages/AgreementList'))
const AgreementForm = lazyPage(() => import('./pages/AgreementForm'))
const AgreementView = lazyPage(() => import('./pages/AgreementView'))
const PartyList = lazyPage(() => import('./pages/PartyList'))
const Flat = lazyPage(() => import('./pages/Flat'))
const FlatSaleList = lazyPage(() => import('./pages/FlatSaleList'))
const FlatSaleForm = lazyPage(() => import('./pages/FlatSaleForm'))
const InstallmentReport = lazyPage(() => import('./pages/InstallmentReport'))
const AssignShare = lazyPage(() => import('./pages/AssignShare'))
const ShareReport = lazyPage(() => import('./pages/ShareReport'))
const PenaltyReport = lazyPage(() => import('./pages/PenaltyReport'))
const ProjectShareConfiguration = lazyPage(() => import('./pages/ProjectShareConfiguration'))
const ProjectSummaryReport = lazyPage(() => import('./pages/ProjectSummaryReport'))
const ProjectProgressReport = lazyPage(() => import('./pages/ProjectProgressReport'))
const ProjectWiseIncomeStatement = lazyPage(() => import('./pages/ProjectWiseIncomeStatement'))
const ProjectFinancials = lazyPage(() => import('./pages/ProjectFinancials'))
const AmountUsageReport = lazyPage(() => import('./pages/AmountUsageReport'))
const ItemPage = lazyPage(() => import('./pages/ItemPage'))
const PurchasePage = lazyPage(() => import('./pages/PurchasePage'))
const PurchaseList = lazyPage(() => import('./pages/PurchaseList'))
const PurchaseOrderPage = lazyPage(() => import('./pages/PurchaseOrderPage'))
const PurchaseOrderList = lazyPage(() => import('./pages/PurchaseOrderList'))
const MaterialRequisitionList = lazyPage(() => import('./pages/MaterialRequisitionList'))
const MaterialRequisitionPage = lazyPage(() => import('./pages/MaterialRequisitionPage'))
const ServiceRequisitionList = lazyPage(() => import('./pages/ServiceRequisitionList'))
const ServiceRequisitionPage = lazyPage(() => import('./pages/ServiceRequisitionPage'))
const MaterialUsagePage = lazyPage(() => import('./pages/MaterialUsagePage'))
const MaterialUsageList = lazyPage(() => import('./pages/MaterialUsageList'))
const StockTransferPage = lazyPage(() => import('./pages/StockTransferPage'))
const StockTransferList = lazyPage(() => import('./pages/StockTransferList'))
const CommunicationStatusPage = lazyPage(() => import('./pages/CommunicationStatusPage'))
const LeadCategoryPage = lazyPage(() => import('./pages/LeadCategoryPage'))
const CampaignPage = lazyPage(() => import('./pages/CampaignPage'))
const ProfessionPage = lazyPage(() => import('./pages/ProfessionPage'))
const LeadSourcePage = lazyPage(() => import('./pages/LeadSourcePage'))
const OfferPage = lazyPage(() => import('./pages/OfferPage'))
const AreaPage = lazyPage(() => import('./pages/AreaPage'))
const LeadStagePage = lazyPage(() => import('./pages/LeadStagePage'))
const LeadPage = lazyPage(() => import('./pages/LeadPage'))
const FollowUp = lazyPage(() => import('./pages/FollowUp'))
const ChartOfGroupPage = lazyPage(() => import('./pages/ChartOfGroupPage'))
const ChartOfGroupHierarchy = lazyPage(() => import('./pages/ChartOfGroupHierarchy'))
const ChartOfAccountsPage = lazyPage(() => import('./pages/ChartOfAccountsPage'))
const CustomerAccountsPage = lazyPage(() => import('./pages/CustomerAccountsPage'))
const SupplierAccountsPage = lazyPage(() => import('./pages/SupplierAccountsPage'))
const InvestorAccountsPage = lazyPage(() => import('./pages/InvestorAccountsPage'))
const BillingCategoryPage = lazyPage(() => import('./pages/BillingCategoryPage'))
const BillItemPage = lazyPage(() => import('./pages/BillItemPage'))
const ServiceWorkNamePage = lazyPage(() => import('./pages/ServiceWorkNamePage'))
const BoqTitlePage = lazyPage(() => import('./pages/BoqTitlePage'))
const AssetListPage = lazyPage(() => import('./pages/AssetListPage'))
const AssetFormPage = lazyPage(() => import('./pages/AssetFormPage'))
const FundRequisitionList = lazyPage(() => import('./pages/FundRequisitionList'))
const BillPage = lazyPage(() => import('./pages/BillPage'))
const BillList = lazyPage(() => import('./pages/BillList'))
const ContractorBillPage = lazyPage(() => import('./pages/ContractorBillPage'))
const ContractorBillList = lazyPage(() => import('./pages/ContractorBillList'))
const LabourWorkerBillPage = lazyPage(() => import('./pages/LabourWorkerBillPage'))
const LabourWorkerBillList = lazyPage(() => import('./pages/LabourWorkerBillList'))
const WorkorderPage = lazyPage(() => import('./pages/WorkorderPage'))
const ContractorWorkorderPage = lazyPage(() => import('./pages/ContractorWorkorderPage'))
const ContractorWorkorderList = lazyPage(() => import('./pages/ContractorWorkorderList'))
const PeriodBillPage = lazyPage(() => import('./pages/PeriodBillPage'))
const PeriodBillList = lazyPage(() => import('./pages/PeriodBillList'))
const AdjustmentBillPage = lazyPage(() => import('./pages/AdjustmentBillPage'))
const AdjustmentBillList = lazyPage(() => import('./pages/AdjustmentBillList'))
const ExpenseListPage = lazyPage(() => import('./pages/ExpenseListPage'))
const ExpensePage = lazyPage(() => import('./pages/ExpensePage'))
const ExpenseEntryPage = lazyPage(() => import('./pages/ExpenseEntryPage'))
const ReceiptVoucherPage = lazyPage(() => import('./pages/ReceiptVoucherPage'))
const DepositWithdrawalPage = lazyPage(() => import('./pages/DepositWithdrawalPage'))
const DayBookPage = lazyPage(() => import('./pages/DayBookPage'))
const PayableReportPage = lazyPage(() => import('./pages/PayableReportPage'))
const ExpenseReportPage = lazyPage(() => import('./pages/ExpenseReportPage'))
const ReceivableReportPage = lazyPage(() => import('./pages/ReceivableReportPage'))
const ReceivePaymentStatementPage = lazyPage(() => import('./pages/ReceivePaymentStatementPage'))
const BankReconciliationPage = lazyPage(() => import('./pages/BankReconciliationPage'))
const FundRequisitionReportPage = lazyPage(() => import('./pages/FundRequisitionReportPage'))
const SaleList = lazyPage(() => import('./pages/SaleList'))
const SalePage = lazyPage(() => import('./pages/SalePage'))
const QuotePage = lazyPage(() => import('./pages/QuotePage'))
const QuoteList = lazyPage(() => import('./pages/QuoteList'))
const PaymentVoucherPage = lazyPage(() => import('./pages/PaymentVoucherPage'))
const ContractorBillReportPage = lazyPage(() => import('./pages/ContractorBillReportPage'))
const ContraVoucherListPage = lazyPage(() => import('./pages/ContraVoucherListPage'))
const ContraVoucherPage = lazyPage(() => import('./pages/ContraVoucherPage'))
const WorkorderList = lazyPage(() => import('./pages/WorkorderList'))
const StockReportPage = lazyPage(() => import('./pages/StockReportPage'))
const EmployeeListPage = lazyPage(() => import('./pages/EmployeeListPage'))
const MaterialUsageReportPage = lazyPage(() => import('./pages/MaterialUsageReportPage'))
const PurchaseDetailsReportPage = lazyPage(() => import('./pages/PurchaseDetailsReportPage'))
const PurchaseOrderReceiveReportPage = lazyPage(() => import('./pages/PurchaseOrderReceiveReportPage'))
const SiteManagerListPage = lazyPage(() => import('./pages/SiteManagerListPage'))
const GoodsReceiptListPage = lazyPage(() => import('./pages/GoodsReceiptListPage'))
const GoodsReceiptPrintPage = lazyPage(() => import('./pages/GoodsReceiptPrintPage'))
const AccountsDashboard = lazyPage(() => import('./pages/AccountsDashboard'))
const CashBankBookPage = lazyPage(() => import('./pages/CashBankBookPage'))
const BankAccountPage = lazyPage(() => import('./pages/BankAccountPage'))
const BankCashAccountsPage = lazyPage(() => import('./pages/BankCashAccountsPage'))
const GeneralLedgerPage = lazyPage(() => import('./pages/GeneralLedgerPage'))
const CashFlowStatementPage = lazyPage(() => import('./pages/CashFlowStatementPage'))
const IncomeStatementPage = lazyPage(() => import('./pages/IncomeStatementPage'))
const TrialBalancePage = lazyPage(() => import('./pages/TrialBalancePage'))
const BalanceSheetPage = lazyPage(() => import('./pages/BalanceSheetPage'))
const WorkorderInvoice = lazyPage(() => import('./pages/WorkorderInvoice'))

// --- Office budget module ---
const BudgetCategoryPage = lazyPage(() => import('./pages/BudgetCategoryPage'))
const OfficeBudgetPage = lazyPage(() => import('./pages/OfficeBudgetPage'))
const OfficeExpensePage = lazyPage(() => import('./pages/OfficeExpensePage'))
const OfficeExpenseListPage = lazyPage(() => import('./pages/OfficeExpenseListPage'))
const OfficeReportPage = lazyPage(() => import('./pages/OfficeReportPage'))

// --- Approval & Accountant Dashboards ---
const AdminApprovalCenter = lazyPage(() => import('./pages/AdminApprovalCenter'))
const AdminLiveCenter = lazyPage(() => import('./pages/AdminLiveCenter'))
const DailyReportSettingsPage = lazyPage(() => import('./pages/DailyReportSettingsPage'))
const DailyAdminReportsPage = lazyPage(() => import('./pages/DailyAdminReportsPage'))
const AccountantDashboard = lazyPage(() => import('./pages/AccountantDashboard'))

const AttendanceLogPage = lazyPage(() => import('./pages/AttendanceLogPage'))
const LunchMenuPage = lazyPage(() => import('./pages/LunchMenuPage'))
const OfficeSupplyRequestsPage = lazyPage(() => import('./pages/OfficeSupplyRequestsPage'))
const EmployeeTaskOverview = lazyPage(() => import('./pages/EmployeeTaskOverview'))
const TaskListPage = lazyPage(() => import('./pages/TaskListPage'))
const TaskDetailPage = lazyPage(() => import('./pages/TaskDetailPage'))
const WorkLogReportPage = lazyPage(() => import('./pages/WorkLogReportPage'))

// --- Core Portal ---
import PortalLogin from './portal/pages/PortalLogin'
const PortalDashboard = lazyPage(() => import('./portal/pages/PortalDashboard'))
const PortalEmployeeDashboard = lazyPage(() => import('./portal/pages/PortalEmployeeDashboard'))
const PortalAttendancePage = lazyPage(() => import('./portal/pages/PortalAttendancePage'))
const PortalTasksPage = lazyPage(() => import('./portal/pages/PortalTasksPage'))
const PortalTaskDetailPage = lazyPage(() => import('./portal/pages/PortalTaskDetailPage'))
const PortalWorkLogPage = lazyPage(() => import('./portal/pages/PortalWorkLogPage'))
const PortalLeaveRequestPage = lazyPage(() => import('./portal/pages/PortalLeaveRequestPage'))
const PortalAdvanceRequestPage = lazyPage(() => import('./portal/pages/PortalAdvanceRequestPage'))
const PortalMyRequestsPage = lazyPage(() => import('./portal/pages/PortalMyRequestsPage'))
const PortalEmployeeProfilePage = lazyPage(() => import('./portal/pages/PortalEmployeeProfilePage'))
const PortalMorePage = lazyPage(() => import('./portal/pages/PortalMorePage'))
const PortalSuppliesPage = lazyPage(() => import('./portal/pages/PortalSuppliesPage'))
const PortalLunchPage = lazyPage(() => import('./portal/pages/PortalLunchPage'))
const PortalInvoices = lazyPage(() => import('./portal/pages/PortalInvoices'))
const PortalQuotesPage = lazyPage(() => import('./portal/pages/PortalQuotesPage'))
const PortalOrdersPage = lazyPage(() => import('./portal/pages/PortalOrdersPage'))
const PortalRequestsPage = lazyPage(() => import('./portal/pages/PortalRequestsPage'))
const PortalPurchaseOrderView = lazyPage(() => import('./portal/pages/PortalPurchaseOrderView'))
const PortalEarnings = lazyPage(() => import('./portal/pages/PortalEarnings'))
const PortalMaterialRequisitionsPage = lazyPage(() => import('./portal/pages/PortalMaterialRequisitionsPage'))
const PortalMaterialRequisitionView = lazyPage(() => import('./portal/pages/PortalMaterialRequisitionView'))
const PortalMyPropertyPage = lazyPage(() => import('./portal/pages/PortalMyPropertyPage'))
const PortalEmployeeSiteWorkPage = lazyPage(() => import('./portal/pages/PortalEmployeeSiteWorkPage'))
const PortalSiteManagerDashboard = lazyPage(() => import('./portal/pages/PortalSiteManagerDashboard'))
const PortalSiteManagerReceivePage = lazyPage(() => import('./portal/pages/PortalSiteManagerReceivePage'))
const PortalSiteManagerReceiveForm = lazyPage(() => import('./portal/pages/PortalSiteManagerReceiveForm'))
const PortalSiteManagerHistoryPage = lazyPage(() => import('./portal/pages/PortalSiteManagerHistoryPage'))
const PortalRequestsInboxPage = lazyPage(() => import('./pages/PortalRequestsInboxPage'))
import PortalProtectedRoute from './portal/components/PortalProtectedRoute'

// --- Investor Portal Experience ---
import InvestorPortalLayout from './portal/investor/components/InvestorPortalLayout'
import { InvestorPrivacyProvider } from './portal/investor/context/InvestorPrivacyContext'
const PortalInvestorDashboard = lazyPage(() => import('./portal/pages/PortalInvestorDashboard'))
const PortalInvestorInvestments = lazyPage(() => import('./portal/pages/PortalInvestorInvestments'))
const PortalInvestorInvestmentDetail = lazyPage(() => import('./portal/pages/PortalInvestorInvestmentDetail'))
const PortalInvestorHistory = lazyPage(() => import('./portal/pages/PortalInvestorHistory'))
const PortalInvestorCompare = lazyPage(() => import('./portal/pages/PortalInvestorCompare'))
const PortalInvestorPayments = lazyPage(() => import('./portal/pages/PortalInvestorPayments'))
const PortalInvestorProfile = lazyPage(() => import('./portal/pages/PortalInvestorProfile'))
const PortalInvestorInbox = lazyPage(() => import('./portal/pages/PortalInvestorInbox'))

const PaySlipProcess = lazyPage(() => import('./pages/PaySlipProcess'))
const PaySlip = lazyPage(() => import('./pages/PaySlip'))
const SupportTicketsPage = lazyPage(() => import('./pages/SupportTicketsPage'))


// --- Investors (Admin / ERP) ---
const InvestorDashboardPage = lazyPage(() => import('./pages/InvestorDashboardPage'))
const InvestorListPage = lazyPage(() => import('./pages/InvestorListPage'))
const InvestorProfilePage = lazyPage(() => import('./pages/InvestorProfilePage'))
const InvestmentListPage = lazyPage(() => import('./pages/InvestmentListPage'))
const InvestmentDetailPage = lazyPage(() => import('./pages/InvestmentDetailPage'))
const InvestorReportsPage = lazyPage(() => import('./pages/InvestorReportsPage'))

import TitleManager from './components/TitleManager'
import { PageLoader } from './components/PageLoader'
import { lazyPage } from './utils/lazyPage'
const HrmDashboard = lazyPage(() => import('./pages/HrmDashboard'))
const CrmDashboard = lazyPage(() => import('./pages/CrmDashboard'))
const CrmHome = lazyPage(() => import('./pages/crm/CrmHome'))
const CrmClientsPage = lazyPage(() => import('./pages/crm/CrmClientsPage'))
const CrmClientForm = lazyPage(() => import('./pages/crm/CrmClientForm'))
const CrmClientProfile = lazyPage(() => import('./pages/crm/CrmClientProfile'))
const CrmImportPage = lazyPage(() => import('./pages/crm/CrmImportPage'))
const CrmFollowUpsPage = lazyPage(() => import('./pages/crm/CrmFollowUpsPage'))
const CrmCallsPage = lazyPage(() => import('./pages/crm/CrmCallsPage'))
const CrmVisitsPage = lazyPage(() => import('./pages/crm/CrmVisitsPage'))
const CrmTransfersPage = lazyPage(() => import('./pages/crm/CrmTransfersPage'))
const CrmReportsPage = lazyPage(() => import('./pages/crm/CrmReportsPage'))
const UserManagementPage = lazyPage(() => import('./pages/UserManagementPage'))
const WorkspaceDashboard = lazyPage(() => import('./pages/WorkspaceDashboard'))
import SessionSync from './components/SessionSync'
import AppLayout from './components/AppLayout'
import { canOpenPath, homePathFor, canOpenAdminPage } from './config/permissions'

import './App.css'

function ProtectedRoute({ children }) {
  const token = localStorage.getItem('token');
  const location = useLocation();

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  const user = readStaffUser();

  // Users with an explicit section list only open their sections; everyone
  // else keeps the old role check (see canOpenPath in config/permissions).
  if (user && !canOpenPath(user, location.pathname)) {
    const home = homePathFor(user);
    if (home !== location.pathname) return <Navigate to={home} replace />;
  }

  return children;
}

function readStaffUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

// Admin pages. `section` lets a user who was explicitly granted that section
// (e.g. Settings -> Team Members, Support -> Tickets) open it too.
function AdminOnlyRoute({ children, section }) {
  const token = localStorage.getItem('token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }

  const user = readStaffUser();

  if (!canOpenAdminPage(user, section)) {
    return <Navigate to={homePathFor(user)} replace />;
  }

  return children;
}

function KeepSearch({ to }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

function PublicOnlyRoute({ children }) {
  const token = localStorage.getItem('token');
  if (token) {
    return <Navigate to={homePathFor(readStaffUser())} replace />;
  }
  return children;
}

function PortalPublicOnlyRoute({ children }) {
  const token = localStorage.getItem('portalToken');
  if (token) {
    return <Navigate to="/portal/dashboard" replace />;
  }
  return children;
}

// Dynamically routes portal users to their dedicated dashboard based on assigned role
function PortalDashboardRouter() {
  const raw = localStorage.getItem('portalUser');
  const user = raw ? JSON.parse(raw) : null;

  if (user?.role === 'employee') {
    return <PortalEmployeeDashboard />;
  }
  if (user?.role === 'investor') {
    return <Navigate to="/portal/investor/dashboard" replace />;
  }
  if (user?.role === 'site_manager') {
    return <PortalSiteManagerDashboard />;
  }
  return <PortalDashboard />;
}

function App() {
  return (
    <BrowserRouter>
      <TitleManager />
      <SessionSync />
      <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* ========================================================
            --- PUBLIC & ERP CORE ROUTES ---
        ======================================================== */}
        <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
        {/* Every staff page shares one layout: collapsible left sidebar + the page (its own top bar stays) */}
        <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/workspace" element={<ProtectedRoute><WorkspaceDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/project" element={<ProtectedRoute><ProjectDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/inventory" element={<ProtectedRoute><InventoryDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/hrm" element={<ProtectedRoute><HrmDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/crm" element={<ProtectedRoute><CrmDashboard /></ProtectedRoute>} />
        <Route path="/crm" element={<ProtectedRoute><CrmHome /></ProtectedRoute>} />
        <Route path="/crm/clients" element={<ProtectedRoute><CrmClientsPage /></ProtectedRoute>} />
        <Route path="/crm/clients/new" element={<ProtectedRoute><CrmClientForm /></ProtectedRoute>} />
        <Route path="/crm/clients/:id/edit" element={<ProtectedRoute><CrmClientForm /></ProtectedRoute>} />
        <Route path="/crm/clients/:id" element={<ProtectedRoute><CrmClientProfile /></ProtectedRoute>} />
        <Route path="/crm/import" element={<ProtectedRoute><CrmImportPage /></ProtectedRoute>} />
        <Route path="/crm/follow-ups" element={<ProtectedRoute><CrmFollowUpsPage /></ProtectedRoute>} />
        <Route path="/crm/calls" element={<ProtectedRoute><CrmCallsPage /></ProtectedRoute>} />
        <Route path="/crm/visits" element={<ProtectedRoute><CrmVisitsPage /></ProtectedRoute>} />
        <Route path="/crm/transfers" element={<ProtectedRoute><CrmTransfersPage /></ProtectedRoute>} />
        <Route path="/crm/reports" element={<ProtectedRoute><CrmReportsPage /></ProtectedRoute>} />
        <Route path="/project-module/projects/new" element={<ProtectedRoute><ProjectDealForm /></ProtectedRoute>} />
        <Route path="/project-module/projects/:id/edit" element={<ProtectedRoute><ProjectDealForm /></ProtectedRoute>} />
        <Route path="/sell" element={<ProtectedRoute><SellHome /></ProtectedRoute>} />
        <Route path="/sell/land" element={<ProtectedRoute><LandSalesPage /></ProtectedRoute>} />
        <Route path="/project-module/projects/:id" element={<ProtectedRoute><Project360Page /></ProtectedRoute>} />
        <Route path="/project-module/projects" element={<ProtectedRoute><ProjectHome /></ProtectedRoute>} />
        <Route path="/accounts-module/agreement_list" element={<ProtectedRoute><AgreementList /></ProtectedRoute>} />
        <Route path="/accounts-module/agreement_list_add" element={<ProtectedRoute><AgreementForm /></ProtectedRoute>} />
        <Route path="/accounts-module/agreement_list_add/:id" element={<ProtectedRoute><AgreementForm /></ProtectedRoute>} />
        <Route path="/accounts-module/agreement_list_view/:id" element={<ProtectedRoute><AgreementView /></ProtectedRoute>} />
        <Route path="/accounts-module/party_list" element={<ProtectedRoute><PartyList /></ProtectedRoute>} />
        <Route path="/project-module/site" element={<Navigate to="/project-module/projects" replace />} />
        <Route path="/project-module/site/*" element={<Navigate to="/project-module/projects" replace />} />
        <Route path="/inventory-module/flat" element={<ProtectedRoute><Flat /></ProtectedRoute>} />
        <Route path="/inventory-module/flat-sale" element={<ProtectedRoute><FlatSaleList /></ProtectedRoute>} />
        <Route path="/inventory-module/flat-sale/add" element={<ProtectedRoute><FlatSaleForm /></ProtectedRoute>} />
        <Route path="/inventory-module/flat-sale/add/:id" element={<ProtectedRoute><FlatSaleForm /></ProtectedRoute>} />
        <Route path="/inventory-module/installment-report" element={<ProtectedRoute><InstallmentReport /></ProtectedRoute>} />
        <Route path="/project-module/share-project/assign-share" element={<ProtectedRoute><AssignShare /></ProtectedRoute>} />
        <Route path="/project-module/share-project/share-report" element={<ProtectedRoute><ShareReport /></ProtectedRoute>} />
        <Route path="/project-module/share-project/penalty-report" element={<ProtectedRoute><PenaltyReport /></ProtectedRoute>} />
        <Route path="/project-module/share-project/configuration" element={<ProtectedRoute><ProjectShareConfiguration /></ProtectedRoute>} />
        <Route path="/project-module/reports/project-summary" element={<ProtectedRoute><ProjectSummaryReport /></ProtectedRoute>} />
        <Route path="/project-module/reports/project-progress" element={<ProtectedRoute><ProjectProgressReport /></ProtectedRoute>} />
        <Route path="/project-module/reports/project-wise-income" element={<ProtectedRoute><ProjectWiseIncomeStatement /></ProtectedRoute>} />
          <Route path="/project-module/project-financials" element={<ProtectedRoute><ProjectFinancials /></ProtectedRoute>} />
        <Route path="/project-module/reports/site-wise-income" element={<Navigate to="/project-module/reports/project-wise-income" replace />} />
        <Route path="/project-module/reports/amount-usage" element={<ProtectedRoute><AmountUsageReport /></ProtectedRoute>} />
        {/* Category, Brand and Unit are now managed from Item Entry; old links/bookmarks land there */}
        <Route path="/inventory-module/products/category" element={<Navigate to="/inventory-module/products/item-entry" replace />} />
        <Route path="/inventory-module/products/brand" element={<Navigate to="/inventory-module/products/item-entry" replace />} />
        <Route path="/inventory-module/products/unit" element={<Navigate to="/inventory-module/products/item-entry" replace />} />
        <Route path="/inventory-module/products/item-entry" element={<ProtectedRoute><ItemPage /></ProtectedRoute>} />
        <Route path="/inventory-module/purchase" element={<ProtectedRoute><PurchasePage /></ProtectedRoute>} />
        <Route path="/inventory-module/purchase/:id" element={<ProtectedRoute><PurchasePage /></ProtectedRoute>} />
        <Route path="/inventory-module/purchase-list" element={<ProtectedRoute><PurchaseList /></ProtectedRoute>} />
        <Route path="/procurement-module/purchase-order" element={<ProtectedRoute><PurchaseOrderPage /></ProtectedRoute>} />
        <Route path="/procurement-module/purchase-order/:id" element={<ProtectedRoute><PurchaseOrderPage /></ProtectedRoute>} />
        <Route path="/procurement-module/purchase-order-list" element={<ProtectedRoute><PurchaseOrderList /></ProtectedRoute>} />
        <Route path="/procurement-module/goods-receipts" element={<ProtectedRoute><GoodsReceiptListPage /></ProtectedRoute>} />
        <Route path="/procurement-module/goods-receipts/:id/print" element={<ProtectedRoute><GoodsReceiptPrintPage /></ProtectedRoute>} />
        <Route path="/requisition-module/material-requisition-list" element={<ProtectedRoute><MaterialRequisitionList /></ProtectedRoute>} />
        <Route path="/requisition-module/material-requisition-add" element={<ProtectedRoute><MaterialRequisitionPage /></ProtectedRoute>} />
        <Route path="/requisition-module/material-requisition-add/:id" element={<ProtectedRoute><MaterialRequisitionPage /></ProtectedRoute>} />
        <Route path="/requisition-module/service-work-requisition-list" element={<ProtectedRoute><ServiceRequisitionList /></ProtectedRoute>} />
        <Route path="/requisition-module/service-work-requisition-add" element={<ProtectedRoute><ServiceRequisitionPage /></ProtectedRoute>} />
        <Route path="/requisition-module/service-work-requisition-add/:id" element={<ProtectedRoute><ServiceRequisitionPage /></ProtectedRoute>} />
        <Route path="/inventory-module/materialusage" element={<ProtectedRoute><MaterialUsagePage /></ProtectedRoute>} />
        <Route path="/inventory-module/materialusage/:id" element={<ProtectedRoute><MaterialUsagePage /></ProtectedRoute>} />
        <Route path="/inventory-module/material_usage" element={<ProtectedRoute><MaterialUsageList /></ProtectedRoute>} />
        <Route path="/inventory-module/stock_adjustment" element={<ProtectedRoute><StockTransferPage /></ProtectedRoute>} />
        <Route path="/inventory-module/stock_adjustment/:id" element={<ProtectedRoute><StockTransferPage /></ProtectedRoute>} />
        <Route path="/inventory-module/stock_adjustment_list" element={<ProtectedRoute><StockTransferList /></ProtectedRoute>} />
        <Route path="/crm-module/communication_status" element={<ProtectedRoute><CommunicationStatusPage /></ProtectedRoute>} />
        <Route path="/crm-module/lead_category" element={<ProtectedRoute><LeadCategoryPage /></ProtectedRoute>} />
        <Route path="/crm-module/campaign" element={<ProtectedRoute><CampaignPage /></ProtectedRoute>} />
        <Route path="/crm-module/profession" element={<ProtectedRoute><ProfessionPage /></ProtectedRoute>} />
        <Route path="/crm-module/add-lead-source" element={<ProtectedRoute><LeadSourcePage /></ProtectedRoute>} />
        <Route path="/crm-module/feature" element={<ProtectedRoute><OfferPage /></ProtectedRoute>} />
        <Route path="/crm-module/area" element={<ProtectedRoute><AreaPage /></ProtectedRoute>} />
        <Route path="/crm-module/lead_status" element={<ProtectedRoute><LeadStagePage /></ProtectedRoute>} />
        <Route path="/crm-module/lead" element={<ProtectedRoute><LeadPage /></ProtectedRoute>} />
        <Route path="/crm-module/call-center/follow-up" element={<ProtectedRoute><FollowUp /></ProtectedRoute>} />
        <Route path="/accounts-module/chart-group" element={<ProtectedRoute><ChartOfGroupPage /></ProtectedRoute>} />
        <Route path="/accounts-module/chart-group-hierarchy" element={<ProtectedRoute><ChartOfGroupHierarchy /></ProtectedRoute>} />
        <Route path="/accounts-module/chart-accounts" element={<ProtectedRoute><ChartOfAccountsPage /></ProtectedRoute>} />
        <Route path="/accounts-module/customer-accounts" element={<ProtectedRoute><CustomerAccountsPage /></ProtectedRoute>} />
        <Route path="/accounts-module/supplier-accounts" element={<ProtectedRoute><SupplierAccountsPage /></ProtectedRoute>} />
        <Route path="/accounts-module/investor-accounts" element={<ProtectedRoute><InvestorAccountsPage /></ProtectedRoute>} />
        <Route path="/accounts-module/billing/category" element={<ProtectedRoute><BillingCategoryPage /></ProtectedRoute>} />
        <Route path="/inventory-module/bill-item" element={<ProtectedRoute><BillItemPage /></ProtectedRoute>} />
        <Route path="/item/service-view" element={<ProtectedRoute><ServiceWorkNamePage /></ProtectedRoute>} />
        <Route path="/accounts-settings/title" element={<ProtectedRoute><BoqTitlePage /></ProtectedRoute>} />
        <Route path="/accounts-module/asset_list" element={<ProtectedRoute><AssetListPage /></ProtectedRoute>} />
        <Route path="/accounts-module/asset_list_add" element={<ProtectedRoute><AssetFormPage /></ProtectedRoute>} />
        <Route path="/accounts-module/asset_list_add/:id" element={<ProtectedRoute><AssetFormPage /></ProtectedRoute>} />
        <Route path="/requisition-module/fund-requisition" element={<ProtectedRoute><FundRequisitionList /></ProtectedRoute>} />
        <Route path="/billing/bill_list" element={<ProtectedRoute><BillList /></ProtectedRoute>} />
        <Route path="/billing/bill" element={<ProtectedRoute><BillPage /></ProtectedRoute>} />
        <Route path="/billing/bill/:id" element={<ProtectedRoute><BillPage /></ProtectedRoute>} />
        <Route path="/billing/vendor_bill_list" element={<ProtectedRoute><ContractorBillList /></ProtectedRoute>} />
        <Route path="/billing/contract_bill" element={<ProtectedRoute><ContractorBillPage /></ProtectedRoute>} />
        <Route path="/billing/contract_bill/:id" element={<ProtectedRoute><ContractorBillPage /></ProtectedRoute>} />
        <Route path="/service/labor-worker-bill-list" element={<ProtectedRoute><LabourWorkerBillList /></ProtectedRoute>} />
        <Route path="/service/labor-worker-bill-add" element={<ProtectedRoute><LabourWorkerBillPage /></ProtectedRoute>} />
        <Route path="/service/labor-worker-bill-add/:id" element={<ProtectedRoute><LabourWorkerBillPage /></ProtectedRoute>} />
        <Route path="/billing/workorder_list" element={<ProtectedRoute><WorkorderList /></ProtectedRoute>} />
        <Route path="/billing/workorder" element={<ProtectedRoute><WorkorderPage /></ProtectedRoute>} />
        <Route path="/billing/workorder/:id" element={<ProtectedRoute><WorkorderPage /></ProtectedRoute>} />
        <Route path="/billing/contractor-work-order-list" element={<ProtectedRoute><ContractorWorkorderList /></ProtectedRoute>} />
        <Route path="/billing/contractor-workorder" element={<ProtectedRoute><ContractorWorkorderPage /></ProtectedRoute>} />
        <Route path="/billing/contractor-workorder/:id" element={<ProtectedRoute><ContractorWorkorderPage /></ProtectedRoute>} />
        <Route path="/billing/percentage_bill_list" element={<ProtectedRoute><PeriodBillList /></ProtectedRoute>} />
        <Route path="/billing/period-bill-add" element={<ProtectedRoute><PeriodBillPage /></ProtectedRoute>} />
        <Route path="/billing/period-bill-add/:id" element={<ProtectedRoute><PeriodBillPage /></ProtectedRoute>} />
        <Route path="/billing/adjustment_bill_list" element={<ProtectedRoute><AdjustmentBillList /></ProtectedRoute>} />
        <Route path="/billing/adjustment-bill" element={<ProtectedRoute><AdjustmentBillPage /></ProtectedRoute>} />
        <Route path="/billing/adjustment-bill/:id" element={<ProtectedRoute><AdjustmentBillPage /></ProtectedRoute>} />
        <Route path="/accounts-module/expense_list" element={<ProtectedRoute><ExpenseListPage /></ProtectedRoute>} />
        <Route path="/accounts-module/expense" element={<ProtectedRoute><ExpensePage /></ProtectedRoute>} />
        <Route path="/accounts-module/expense-entry" element={<ProtectedRoute><ExpenseEntryPage /></ProtectedRoute>} />
        <Route path="/accounts-module/expense/:id" element={<ProtectedRoute><ExpensePage /></ProtectedRoute>} />
        <Route path="/accounts-module/deposit-withdrawal" element={<ProtectedRoute><DepositWithdrawalPage /></ProtectedRoute>} />
        <Route path="/accounts-module/receipt-list" element={<ProtectedRoute><ReceiptVoucherPage /></ProtectedRoute>} />
        <Route path="/accounts-module/receipt-list/add" element={<ProtectedRoute><ReceiptVoucherPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/payable-report" element={<ProtectedRoute><PayableReportPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/expense-report" element={<ProtectedRoute><ExpenseReportPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/receivable-report" element={<ProtectedRoute><ReceivableReportPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/day-book" element={<ProtectedRoute><DayBookPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/receive-payment-statement" element={<ProtectedRoute><ReceivePaymentStatementPage /></ProtectedRoute>} />
        <Route path="/accounts-module/bank-reconciliation" element={<ProtectedRoute><BankReconciliationPage /></ProtectedRoute>} />
        <Route path="/requisition-module/reports/fund-requisition" element={<ProtectedRoute><FundRequisitionReportPage /></ProtectedRoute>} />
        <Route path="/billing/item_sale_list" element={<ProtectedRoute><SaleList /></ProtectedRoute>} />
        <Route path="/billing/item-sale-create" element={<ProtectedRoute><SalePage /></ProtectedRoute>} />
        <Route path="/billing/item-sale-create/:id" element={<ProtectedRoute><SalePage /></ProtectedRoute>} />
        <Route path="/billing/quote-list" element={<ProtectedRoute><QuoteList /></ProtectedRoute>} />
        <Route path="/billing/quote" element={<ProtectedRoute><QuotePage /></ProtectedRoute>} />
        <Route path="/billing/quote/:id" element={<ProtectedRoute><QuotePage /></ProtectedRoute>} />
        <Route path="/accounts-module/payment-list" element={<ProtectedRoute><PaymentVoucherPage /></ProtectedRoute>} />
        <Route path="/accounts-module/payment-list/add" element={<ProtectedRoute><PaymentVoucherPage /></ProtectedRoute>} />
        <Route path="/billing/contractor_bill_report" element={<ProtectedRoute><ContractorBillReportPage /></ProtectedRoute>} />
        <Route path="/accounts-module/journal_list" element={<ProtectedRoute><Navigate to="/dashboard/accounts" replace /></ProtectedRoute>} />
        <Route path="/accounts-module/journal_list_add" element={<ProtectedRoute><Navigate to="/dashboard/accounts" replace /></ProtectedRoute>} />
        <Route path="/accounts-module/journal_list_add/:id" element={<ProtectedRoute><Navigate to="/dashboard/accounts" replace /></ProtectedRoute>} />
        <Route path="/accounts-module/contra_list" element={<ProtectedRoute><ContraVoucherListPage /></ProtectedRoute>} />
        <Route path="/accounts-module/contra_list_add" element={<ProtectedRoute><ContraVoucherPage /></ProtectedRoute>} />
        <Route path="/accounts-module/contra_list_add/:id" element={<ProtectedRoute><ContraVoucherPage /></ProtectedRoute>} />
        <Route path="/inventory-module/reports/stock" element={<ProtectedRoute><StockReportPage /></ProtectedRoute>} />
        <Route path="/hrm-module/attendance-log" element={<ProtectedRoute><AttendanceLogPage /></ProtectedRoute>} />
        <Route path="/hrm-module/lunch" element={<ProtectedRoute><LunchMenuPage /></ProtectedRoute>} />
        <Route path="/hrm-module/office-supplies" element={<ProtectedRoute><OfficeSupplyRequestsPage /></ProtectedRoute>} />
        <Route path="/hrm-module/tasks/overview" element={<ProtectedRoute><EmployeeTaskOverview /></ProtectedRoute>} />
        <Route path="/hrm-module/tasks/:id" element={<ProtectedRoute><TaskDetailPage /></ProtectedRoute>} />
        <Route path="/hrm-module/tasks" element={<ProtectedRoute><TaskListPage /></ProtectedRoute>} />
        <Route path="/hrm-module/work-log" element={<ProtectedRoute><WorkLogReportPage /></ProtectedRoute>} />

        {/* --- HRM MODULE ROUTES --- */}
        <Route path="/hrm-module/employee" element={<ProtectedRoute><EmployeeListPage /></ProtectedRoute>} />
        <Route path="/hrm-module/site-managers" element={<ProtectedRoute><SiteManagerListPage /></ProtectedRoute>} />
        <Route path="/hrm-module/reports/:reportName" element={<ProtectedRoute><EmployeeListPage /></ProtectedRoute>} />
        <Route path="/hrm-module/pay-slip-process" element={<ProtectedRoute><PaySlipProcess /></ProtectedRoute>} />
        <Route path="/hrm-module/pay-slip" element={<ProtectedRoute><PaySlip /></ProtectedRoute>} />
        <Route path="/hrm-module/:subpage" element={<ProtectedRoute><EmployeeListPage /></ProtectedRoute>} />
        <Route path="/support-tickets" element={<AdminOnlyRoute section="support"><SupportTicketsPage /></AdminOnlyRoute>} />

        <Route path="/dashboard/accounts" element={<ProtectedRoute><AccountsDashboard /></ProtectedRoute>} />
        <Route path="/inventory-module/reports/purchase-order-receive-details" element={<ProtectedRoute><PurchaseOrderReceiveReportPage /></ProtectedRoute>} />
        <Route path="/inventory-module/reports/material-usage" element={<ProtectedRoute><MaterialUsageReportPage /></ProtectedRoute>} />
        <Route path="/billing/workorder/:id/invoice" element={<ProtectedRoute><WorkorderInvoice /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/cash-bank-books" element={<ProtectedRoute><CashBankBookPage /></ProtectedRoute>} />
        <Route path="/accounts-module/bank-accounts" element={<ProtectedRoute><BankAccountPage /></ProtectedRoute>} />
        <Route path="/accounts-module/bank-cash" element={<ProtectedRoute><BankCashAccountsPage /></ProtectedRoute>} />
        <Route path="/accounting-module/bank-cash" element={<ProtectedRoute><BankCashAccountsPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/general-ledger" element={<ProtectedRoute><GeneralLedgerPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/income-statement" element={<ProtectedRoute><IncomeStatementPage /></ProtectedRoute>} />
        <Route path="/inventory-module/reports/purchase-details" element={<ProtectedRoute><PurchaseDetailsReportPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/cash-flow-statement" element={<ProtectedRoute><CashFlowStatementPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/balance-sheet" element={<ProtectedRoute><BalanceSheetPage /></ProtectedRoute>} />
        <Route path="/accounts-module/reports/trial-balance" element={<ProtectedRoute><TrialBalancePage /></ProtectedRoute>} />

        {/* --- Office Budget Module --- */}
        <Route path="/accounts-module/office-budget" element={<ProtectedRoute><OfficeBudgetPage /></ProtectedRoute>} />
        <Route path="/accounts-module/budget-categories" element={<ProtectedRoute><BudgetCategoryPage /></ProtectedRoute>} />
        <Route path="/accounts-module/office-expense-list" element={<ProtectedRoute><OfficeExpenseListPage /></ProtectedRoute>} />
        <Route path="/accounts-module/office-expense" element={<ProtectedRoute><OfficeExpensePage /></ProtectedRoute>} />
        <Route path="/accounts-module/office-expense/:id" element={<ProtectedRoute><OfficeExpensePage /></ProtectedRoute>} />
        <Route path="/accounts-module/office-report" element={<ProtectedRoute><OfficeReportPage /></ProtectedRoute>} />

        {/* --- Approval & Accountant Hubs --- */}
        <Route path="/accounts-module/approval-center" element={<AdminOnlyRoute><AdminApprovalCenter /></AdminOnlyRoute>} />
        <Route path="/portal-requests" element={<ProtectedRoute><PortalRequestsInboxPage /></ProtectedRoute>} />
        <Route path="/accounts-module/approvals" element={<KeepSearch to="/accounts-module/approval-center" />} />
        <Route path="/accounts-module/office-approval" element={<KeepSearch to="/accounts-module/approval-center" />} />
        <Route path="/accounts-module/financial-approval" element={<KeepSearch to="/accounts-module/approval-center" />} />
        <Route path="/admin/live" element={<AdminOnlyRoute><AdminLiveCenter /></AdminOnlyRoute>} />
        <Route path="/dashboard/accountant" element={<ProtectedRoute><AccountantDashboard /></ProtectedRoute>} />

        {/* --- Investors (Admin / ERP Panel) --- */}
        <Route path="/investors/dashboard" element={<ProtectedRoute><InvestorDashboardPage /></ProtectedRoute>} />
        <Route path="/investors" element={<ProtectedRoute><InvestorListPage /></ProtectedRoute>} />
        <Route path="/investors/:id" element={<ProtectedRoute><InvestorProfilePage /></ProtectedRoute>} />
        <Route path="/investments" element={<ProtectedRoute><InvestmentListPage /></ProtectedRoute>} />
        <Route path="/investments/:id" element={<ProtectedRoute><InvestmentDetailPage /></ProtectedRoute>} />
        <Route path="/investor-reports" element={<ProtectedRoute><InvestorReportsPage /></ProtectedRoute>} />

        {/* --- Team / User Settings --- */}
        <Route path="/settings/users" element={<AdminOnlyRoute section="settings"><UserManagementPage /></AdminOnlyRoute>} />
        <Route path="/settings/daily-report" element={<AdminOnlyRoute section="settings"><DailyReportSettingsPage /></AdminOnlyRoute>} />
        <Route path="/settings/daily-reports" element={<AdminOnlyRoute section="settings"><DailyAdminReportsPage /></AdminOnlyRoute>} />
        </Route>

        {/* ========================================================
            --- CLIENT & EMPLOYEE PORTAL ROUTES ---
        ======================================================== */}
        <Route path="/portal/login" element={<PortalPublicOnlyRoute><PortalLogin /></PortalPublicOnlyRoute>} />
        <Route
          path="/portal/dashboard"
          element={
            <PortalProtectedRoute allowedRoles={['customer', 'supplier', 'vendor', 'employee', 'investor', 'site_manager']}>
              <PortalDashboardRouter />
            </PortalProtectedRoute>
          }
        />
        <Route path="/portal/employee/attendance" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalAttendancePage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/tasks" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalTasksPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/tasks/:id" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalTaskDetailPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/work-log" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalWorkLogPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/leave" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalLeaveRequestPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/advance" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalAdvanceRequestPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/requests" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalMyRequestsPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/profile" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalEmployeeProfilePage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/more" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalMorePage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/supplies" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalSuppliesPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/lunch" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalLunchPage /></PortalProtectedRoute>} />
        <Route path="/portal/employee/site-work" element={<PortalProtectedRoute allowedRoles={['employee']}><PortalEmployeeSiteWorkPage /></PortalProtectedRoute>} />
        <Route path="/portal/my-property" element={<PortalProtectedRoute allowedRoles={['customer']}><PortalMyPropertyPage /></PortalProtectedRoute>} />
        <Route path="/portal/invoices" element={<PortalProtectedRoute allowedRoles={['customer', 'supplier']}><PortalInvoices /></PortalProtectedRoute>} />
        <Route path="/portal/quotes" element={<PortalProtectedRoute allowedRoles={['customer', 'supplier']}><PortalQuotesPage /></PortalProtectedRoute>} />
        <Route path="/portal/orders" element={<PortalProtectedRoute allowedRoles={['customer', 'supplier']}><PortalOrdersPage /></PortalProtectedRoute>} />
        <Route path="/portal/orders/:id" element={<PortalProtectedRoute allowedRoles={['customer', 'supplier']}><PortalPurchaseOrderView /></PortalProtectedRoute>} />
        <Route path="/portal/earnings" element={<PortalProtectedRoute allowedRoles={['supplier', 'vendor']}><PortalEarnings /></PortalProtectedRoute>} />
        <Route path="/portal/requests" element={<PortalProtectedRoute allowedRoles={['customer']}><PortalRequestsPage /></PortalProtectedRoute>} />
        <Route path="/portal/material-requisitions" element={<PortalProtectedRoute allowedRoles={['supplier', 'vendor']}><PortalMaterialRequisitionsPage /></PortalProtectedRoute>} />
        <Route path="/portal/material-requisitions/:id" element={<PortalProtectedRoute allowedRoles={['supplier', 'vendor']}><PortalMaterialRequisitionView /></PortalProtectedRoute>} />
        <Route path="/portal/site-manager/receive" element={<PortalProtectedRoute allowedRoles={['site_manager']}><PortalSiteManagerReceivePage /></PortalProtectedRoute>} />
        <Route path="/portal/site-manager/receive/:id" element={<PortalProtectedRoute allowedRoles={['site_manager']}><PortalSiteManagerReceiveForm /></PortalProtectedRoute>} />
        <Route path="/portal/site-manager/history" element={<PortalProtectedRoute allowedRoles={['site_manager']}><PortalSiteManagerHistoryPage /></PortalProtectedRoute>} />
        <Route path="/portal/site-manager/history/:id" element={<PortalProtectedRoute allowedRoles={['site_manager']}><PortalSiteManagerHistoryPage /></PortalProtectedRoute>} />

        {/* ========================================================
            --- DEDICATED INVESTOR PORTAL (QUIET WEALTH) ---
        ======================================================== */}
        <Route
          path="/portal/investor"
          element={
            <PortalProtectedRoute allowedRoles={['investor']}>
              <InvestorPrivacyProvider>
                <InvestorPortalLayout />
              </InvestorPrivacyProvider>
            </PortalProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<PortalInvestorDashboard />} />
          <Route path="investments" element={<PortalInvestorInvestments />} />
          <Route path="investments/:id" element={<PortalInvestorInvestmentDetail />} />
          <Route path="history" element={<PortalInvestorHistory />} />
          <Route path="compare" element={<PortalInvestorCompare />} />
          <Route path="payments" element={<PortalInvestorPayments />} />
          <Route path="inbox" element={<PortalInvestorInbox />} />
          <Route path="profile" element={<PortalInvestorProfile />} />
        </Route>

        <Route path="/portal" element={<Navigate to="/portal/dashboard" replace />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App