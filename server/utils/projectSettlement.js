// Investor settlement for a finished project.
// Profit share reuses the investment agreement fields already used by
// utils/investorCalculations.js:
//   project_based  -> net profit × Investments.profitSharePercent / 100
//   fixed_return   -> principal × Investments.expectedRoiPercent / 100
//   equity         -> the higher of those two
// If profitSharePercent is 0, share is pro-rata by received principal among
// investors on the project. Net profit comes from projectFinancials so it
// matches Project P&L. Payable now = principal + profit share − already paid.
const { Op } = require('sequelize');
const sequelize = require('../config/db');
const { projectFinancials } = require('./projectFinancials');
const { completedPayments, receivedCash } = require('./investorCalculations');
const { validateCompanyAccount } = require('./investorPaymentAccounts');
const { listCompanyAccountsWithBalances } = require('./companyBankAccounts');
const { postParentLines } = require('./investorLedger');

const load = (name) => {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
};

const Project = load('Project');
const Investment = load('Investment');
const Investor = load('Investor');
const InvestorPayment = load('InvestorPayment');
const InvestmentReceipt = load('InvestmentReceipt');
const InvestorPaymentLine = load('InvestorPaymentLine');
const BankAccount = load('BankAccount');

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(num(v) * 100) / 100;
const dead = (status) => /reject|cancel/i.test(String(status || ''));

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function sharePercentOf(investment, investor) {
  const fromInvestment = num(investment?.profitSharePercent);
  if (fromInvestment > 0) return { percent: fromInvestment, source: 'investment.profitSharePercent' };
  const fromInvestor = num(investor?.profitSharePercent);
  if (fromInvestor > 0) return { percent: fromInvestor, source: 'investor.profitSharePercent' };
  return { percent: 0, source: null };
}

function roiPercentOf(investment, investor) {
  const fromInvestment = num(investment?.expectedRoiPercent);
  if (fromInvestment > 0) return fromInvestment;
  return num(investor?.fixedReturnPercent);
}

/**
 * Pure profit-share math. `row` is one investment; `ctx` holds project totals.
 */
function computeProfitShare(row, ctx) {
  const principal = num(row.principal);
  const netProfit = Math.max(0, num(ctx.netProfit));
  const totalPrincipal = num(ctx.totalPrincipal);
  const totalCost = num(ctx.totalCost);
  const edited = row.settlementProfitShare;
  if (edited != null && edited !== '' && Number.isFinite(Number(edited))) {
    return {
      profitShare: round2(Number(edited)),
      sharePercent: num(row.sharePercent),
      method: 'edited',
      methodLabel: 'Edited profit share',
    };
  }

  const type = row.investmentType || 'project_based';
  const sharePercent = num(row.sharePercent);
  const roiPercent = num(row.roiPercent);
  const agreedShare = sharePercent > 0 ? (netProfit * sharePercent) / 100 : 0;
  const fixedFloor = (principal * roiPercent) / 100;

  if (type === 'fixed_return') {
    return {
      profitShare: round2(fixedFloor),
      sharePercent,
      method: 'fixed_return',
      methodLabel: roiPercent
        ? `${roiPercent}% fixed return on principal (expectedRoiPercent)`
        : 'Fixed return (no ROI percent set)',
    };
  }

  if (type === 'equity') {
    const dynamic = sharePercent > 0
      ? agreedShare
      : (totalPrincipal > 0 ? (netProfit * principal) / totalPrincipal : 0);
    return {
      profitShare: round2(Math.max(dynamic, fixedFloor)),
      sharePercent,
      method: 'equity',
      methodLabel: 'Equity: profit share or ROI floor, whichever is higher',
    };
  }

  if (sharePercent > 0) {
    return {
      profitShare: round2(agreedShare),
      sharePercent,
      method: row.shareSource || 'investment.profitSharePercent',
      methodLabel: `${sharePercent}% of project net profit (${row.shareSource || 'profitSharePercent'})`,
    };
  }

  if (totalPrincipal > 0) {
    const pct = (principal / totalPrincipal) * 100;
    return {
      profitShare: round2((netProfit * principal) / totalPrincipal),
      sharePercent: round2(pct),
      method: 'pro_rata_principal',
      methodLabel: 'Pro-rata by invested principal among investors on this project',
    };
  }

  if (totalCost > 0) {
    return {
      profitShare: round2((netProfit * principal) / totalCost),
      sharePercent: round2((principal / totalCost) * 100),
      method: 'principal_over_cost',
      methodLabel: 'Net profit × (investor principal ÷ total project cost)',
    };
  }

  return {
    profitShare: 0,
    sharePercent: 0,
    method: 'none',
    methodLabel: 'No profit share',
  };
}

function settlementFigures(row, profitShare) {
  const principal = round2(row.principal);
  const share = round2(profitShare);
  const principalPaid = round2(row.principalPaid);
  const profitPaid = round2(row.profitPaid);
  const alreadyPaid = round2(principalPaid + profitPaid);
  const entitled = round2(principal + share);
  const payableNow = round2(Math.max(0, entitled - alreadyPaid));
  const remainingPrincipal = round2(Math.max(0, principal - principalPaid));
  const remainingProfit = round2(Math.max(0, share - profitPaid));
  let settlementStatus = 'Unpaid';
  if (payableNow <= 0.005 && entitled > 0) settlementStatus = 'Settled';
  else if (alreadyPaid > 0.005) settlementStatus = 'Partial';
  else if (entitled <= 0.005) settlementStatus = 'Settled';
  return {
    principal,
    profitShare: share,
    principalPaid,
    profitPaid,
    alreadyPaid,
    entitled,
    payableNow,
    remainingPrincipal,
    remainingProfit,
    settlementStatus,
  };
}

function allocatePayment(amount, remainingPrincipal, remainingProfit) {
  const pay = round2(amount);
  const principalPart = round2(Math.min(pay, Math.max(0, remainingPrincipal)));
  const profitPart = round2(Math.max(0, pay - principalPart));
  if (profitPart - remainingProfit > 0.005) {
    throw httpError(400, 'This payment is more than the amount still payable to the investor.');
  }
  let paymentType = 'combined';
  if (principalPart > 0 && profitPart <= 0.005) paymentType = 'principal_return';
  else if (profitPart > 0 && principalPart <= 0.005) paymentType = 'profit_distribution';
  return { principalPart, profitPart, paymentType, amount: pay };
}

async function loadProjectOrThrow(id) {
  const project = await Project.findByPk(id);
  if (!project) throw httpError(404, 'Project not found');
  return project;
}

async function projectSettlement(id, query = {}) {
  const project = await loadProjectOrThrow(id);
  const fin = await projectFinancials(id, query);
  const investments = (await Investment.findAll({
    where: { projectId: project.id },
    raw: true,
  })).filter((row) => !dead(row.status));

  const investorIds = [...new Set(investments.map((r) => r.investorId).filter(Boolean))];
  const investmentIds = investments.map((r) => r.id);
  const [investors, receipts, payouts] = await Promise.all([
    investorIds.length ? Investor.findAll({ where: { id: { [Op.in]: investorIds } }, raw: true }) : [],
    investmentIds.length && InvestmentReceipt
      ? InvestmentReceipt.findAll({ where: { investmentId: { [Op.in]: investmentIds } }, raw: true })
      : [],
    investmentIds.length && InvestorPayment
      ? InvestorPayment.findAll({
        where: { investmentId: { [Op.in]: investmentIds } },
        order: [['id', 'DESC']],
        raw: true,
      })
      : [],
  ]);

  const payoutIds = payouts.map((p) => p.id);
  const lines = payoutIds.length && InvestorPaymentLine
    ? await InvestorPaymentLine.findAll({
      where: { parentType: 'payout', parentId: { [Op.in]: payoutIds } },
      raw: true,
    })
    : [];
  const bankIds = [...new Set(lines.map((l) => l.bankAccountId).filter(Boolean))];
  const banks = bankIds.length && BankAccount
    ? await BankAccount.findAll({ where: { id: { [Op.in]: bankIds } }, raw: true })
    : [];
  const bankName = Object.fromEntries(banks.map((b) => [b.id, b.name]));
  const investorMap = Object.fromEntries(investors.map((i) => [i.id, i]));

  const prepared = investments.map((inv) => {
    const investor = investorMap[inv.investorId] || {};
    const recs = receipts.filter((r) => r.investmentId === inv.id);
    const pays = completedPayments(payouts.filter((p) => p.investmentId === inv.id));
    const share = sharePercentOf(inv, investor);
    return {
      investmentId: inv.id,
      investmentCode: inv.investmentCode,
      investorId: inv.investorId,
      investorName: investor.name || `Investor #${inv.investorId}`,
      investmentType: inv.investmentType,
      sharePercent: share.percent,
      shareSource: share.source,
      roiPercent: roiPercentOf(inv, investor),
      settlementProfitShare: inv.settlementProfitShare,
      principal: receivedCash(recs, inv.principalAmount),
      committed: num(inv.principalAmount),
      principalPaid: pays.reduce((s, p) => s + num(p.principalPaid), 0),
      profitPaid: pays.reduce((s, p) => s + num(p.profitPaid), 0),
      payments: pays.map((p) => {
        const payLines = lines.filter((l) => l.parentId === p.id);
        return {
          id: p.id,
          paymentCode: p.paymentCode,
          paymentDate: p.paymentDate,
          amount: num(p.amount),
          principalPaid: num(p.principalPaid),
          profitPaid: num(p.profitPaid),
          paymentType: p.paymentType,
          paymentMethod: p.paymentMethod,
          referenceNo: p.referenceNo || '',
          notes: p.notes || '',
          accounts: payLines.map((l) => bankName[l.bankAccountId] || l.bankName || '').filter(Boolean),
        };
      }),
    };
  });

  const totalPrincipal = prepared.reduce((s, r) => s + num(r.principal), 0);
  const ctx = {
    netProfit: num(fin?.profit),
    totalPrincipal,
    totalCost: num(fin?.cost?.total),
  };

  const investorsOut = prepared.map((row) => {
    const share = computeProfitShare(row, ctx);
    const figures = settlementFigures(row, share.profitShare);
    return {
      ...row,
      ...figures,
      sharePercent: share.sharePercent,
      profitShareMethod: share.method,
      profitShareLabel: share.methodLabel,
    };
  });

  const sum = (key) => round2(investorsOut.reduce((s, r) => s + num(r[key]), 0));
  const allSettled = investorsOut.every((r) => r.payableNow <= 0.005);
  const status = project.status || 'Active';
  const closed = /complete/i.test(status);

  return {
    project: {
      id: project.id,
      name: project.name,
      code: project.code,
      status,
      closedAt: project.closedAt || null,
      workFinishedAt: project.workFinishedAt || null,
      sellingFinishedAt: project.sellingFinishedAt || null,
      location: project.location,
      category: project.category === 'Land' ? 'Land' : 'Building',
    },
    totals: {
      cost: num(fin?.cost?.total),
      revenue: num(fin?.revenue?.total),
      collected: num(fin?.revenue?.collected),
      due: num(fin?.revenue?.due),
      netProfit: num(fin?.profit),
      margin: fin?.margin,
      principal: sum('principal'),
      profitShare: sum('profitShare'),
      alreadyPaid: sum('alreadyPaid'),
      payableNow: sum('payableNow'),
    },
    profitBasis: {
      netProfit: num(fin?.profit),
      source: 'Project P&L net profit (revenue − cost)',
      shareField: 'Investments.profitSharePercent, then Investors.profitSharePercent',
    },
    investors: investorsOut,
    allSettled,
    canClose: allSettled && !closed,
    closed,
  };
}

async function saveProfitShare(projectId, investmentId, amount) {
  const project = await loadProjectOrThrow(projectId);
  const investment = await Investment.findByPk(investmentId);
  if (!investment || Number(investment.projectId) !== Number(project.id)) {
    throw httpError(404, 'Investment not found on this project');
  }
  const value = amount === null || amount === '' ? null : round2(amount);
  if (value != null && value < 0) throw httpError(400, 'Profit share cannot be negative.');
  await investment.update({ settlementProfitShare: value });
  return projectSettlement(projectId);
}

async function nextPaymentCode(transaction) {
  const last = Number(await InvestorPayment.max('id', { transaction })) || 0;
  return `IPAY-${String(last + 1).padStart(5, '0')}`;
}

async function payInvestor(projectId, body, createdBy) {
  const snapshot = await projectSettlement(projectId);
  const investmentId = Number(body.investmentId);
  const row = snapshot.investors.find((r) => Number(r.investmentId) === investmentId);
  if (!row) throw httpError(404, 'Investment not found on this project');

  if (body.profitShare != null && body.profitShare !== '') {
    await Investment.update(
      { settlementProfitShare: round2(body.profitShare) },
      { where: { id: investmentId } },
    );
  }

  const fresh = body.profitShare != null && body.profitShare !== ''
    ? await projectSettlement(projectId)
    : snapshot;
  const current = fresh.investors.find((r) => Number(r.investmentId) === investmentId);

  const amount = round2(body.amount != null && body.amount !== '' ? body.amount : current.payableNow);
  if (!(amount > 0)) throw httpError(400, 'Enter a payment amount greater than 0.');
  if (amount - current.payableNow > 0.005) {
    throw httpError(400, `Payment cannot be more than the amount payable now (৳ ${current.payableNow.toLocaleString('en-IN')}).`);
  }

  const method = ['Cash', 'Bank', 'Cheque'].includes(body.method) ? body.method : null;
  if (!method) throw httpError(400, 'Choose Cash, Bank or Cheque.');
  if (method === 'Cheque' && !String(body.chequeNo || '').trim()) {
    throw httpError(400, 'Enter the cheque number.');
  }

  const accountId = Number(body.bankAccountId) || null;
  const account = accountId ? await BankAccount.findByPk(accountId) : null;
  const accountProblem = validateCompanyAccount({
    method,
    account,
    lineNo: 1,
    purpose: 'payout',
  });
  if (accountProblem) throw httpError(400, accountProblem.replace(/^Line 1: /, ''));

  const listed = await listCompanyAccountsWithBalances();
  const live = listed.find((a) => Number(a.id) === Number(account.id));
  const available = num(live?.currentBalance);
  if (amount - available > 0.005) {
    throw httpError(400, `${account.name} only has ৳ ${available.toLocaleString('en-IN')} available. Choose another account or a smaller amount.`);
  }

  const alloc = allocatePayment(amount, current.remainingPrincipal, current.remainingProfit);
  const investor = await Investor.findByPk(current.investorId);
  const investment = await Investment.findByPk(investmentId);
  const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paymentDate || ''))
    ? String(body.paymentDate)
    : new Date().toISOString().slice(0, 10);

  const t = await sequelize.transaction();
  let payment;
  try {
    payment = await InvestorPayment.create({
      paymentCode: await nextPaymentCode(t),
      investorId: current.investorId,
      investmentId,
      paymentDate,
      amount: alloc.amount,
      paymentType: alloc.paymentType,
      principalPaid: alloc.principalPart,
      profitPaid: alloc.profitPart,
      paymentMethod: method,
      bankAccountId: account.id,
      creditAccountId: account.chartOfAccountId || null,
      referenceNo: String(body.chequeNo || body.referenceNo || '').trim() || null,
      status: 'completed',
      notes: String(body.notes || `Project closeout settlement for ${snapshot.project.name}`).slice(0, 2000),
    }, { transaction: t });

    await InvestorPaymentLine.create({
      parentType: 'payout',
      parentId: payment.id,
      method,
      amount: alloc.amount,
      bankAccountId: account.id,
      bankName: account.bankName || account.name,
      accountName: account.accountHolder || account.name,
      accountNumber: account.accountNumber || null,
      branch: account.branch || null,
      referenceNo: String(body.referenceNo || '').trim() || null,
      chequeNo: method === 'Cheque' ? String(body.chequeNo || '').trim() : null,
      chequeDate: method === 'Cheque' ? (body.chequeDate || paymentDate) : null,
    }, { transaction: t });

    const returned = Number(await InvestorPayment.sum('principalPaid', {
      where: { investmentId },
      transaction: t,
    })) || 0;
    const principal = Number(investment.principalAmount) || 0;
    let next = investment.status;
    if (principal > 0 && returned >= principal - 0.005) next = 'fully_returned';
    else if (returned > 0) next = 'partially_returned';
    if (next !== investment.status) await investment.update({ status: next }, { transaction: t });

    await t.commit();
  } catch (err) {
    await t.rollback();
    throw err;
  }

  let posted = false;
  let lastPostError = null;
  for (let attempt = 0; attempt < 5 && !posted; attempt += 1) {
    try {
      await postParentLines({
        direction: 'payout',
        parentId: payment.id,
        investor,
        date: paymentDate,
        code: payment.paymentCode,
        investmentCode: investment.investmentCode,
        createdBy: createdBy || 'Admin',
        projectId: Number(projectId),
      });
      posted = true;
    } catch (err) {
      lastPostError = err;
      if (err.name !== 'SequelizeUniqueConstraintError') throw err;
    }
  }
  if (!posted) throw lastPostError;

  const after = await projectSettlement(projectId);
  return { payment: payment.get({ plain: true }), settlement: after };
}

async function closeProject(projectId) {
  const snapshot = await projectSettlement(projectId);
  if (snapshot.closed) throw httpError(400, 'This project is already closed.');
  if (!snapshot.allSettled) {
    throw httpError(400, 'Settle every investor on this project before marking it Completed.');
  }
  const project = await loadProjectOrThrow(projectId);
  const closedAt = new Date();
  await project.update({ status: 'Completed', closedAt });
  return projectSettlement(projectId);
}

module.exports = {
  computeProfitShare,
  settlementFigures,
  allocatePayment,
  sharePercentOf,
  projectSettlement,
  saveProfitShare,
  payInvestor,
  closeProject,
};
