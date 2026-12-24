const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeProfitShare,
  settlementFigures,
  allocatePayment,
  sharePercentOf,
} = require('./projectSettlement');

describe('project investor settlement math', () => {
  it('uses Investments.profitSharePercent of Project P&L net profit', () => {
    const share = computeProfitShare({
      principal: 500000,
      investmentType: 'project_based',
      sharePercent: 10,
      shareSource: 'investment.profitSharePercent',
      roiPercent: 0,
    }, { netProfit: 66588800, totalPrincipal: 500000, totalCost: 14971200 });
    assert.equal(share.method, 'investment.profitSharePercent');
    assert.equal(share.profitShare, 6658880);
  });

  it('falls back to Investors.profitSharePercent when the investment share is empty', () => {
    const picked = sharePercentOf({ profitSharePercent: 0 }, { profitSharePercent: 25 });
    assert.equal(picked.percent, 25);
    assert.equal(picked.source, 'investor.profitSharePercent');
  });

  it('uses pro-rata principal when no share percent is set', () => {
    const share = computeProfitShare({
      principal: 200000,
      investmentType: 'project_based',
      sharePercent: 0,
      roiPercent: 0,
    }, { netProfit: 1000000, totalPrincipal: 500000, totalCost: 14971200 });
    assert.equal(share.method, 'pro_rata_principal');
    assert.equal(share.profitShare, 400000);
    assert.equal(share.sharePercent, 40);
  });

  it('uses principal ÷ total project cost when there is no investor principal pool', () => {
    const share = computeProfitShare({
      principal: 500000,
      investmentType: 'project_based',
      sharePercent: 0,
      roiPercent: 0,
    }, { netProfit: 1000000, totalPrincipal: 0, totalCost: 2000000 });
    assert.equal(share.method, 'principal_over_cost');
    assert.equal(share.profitShare, 250000);
  });

  it('uses expectedRoiPercent for a fixed-return investment', () => {
    const share = computeProfitShare({
      principal: 500000,
      investmentType: 'fixed_return',
      sharePercent: 0,
      roiPercent: 12,
    }, { netProfit: 66588800, totalPrincipal: 500000, totalCost: 14971200 });
    assert.equal(share.method, 'fixed_return');
    assert.equal(share.profitShare, 60000);
  });

  it('does not invent a profit share on a loss', () => {
    const share = computeProfitShare({
      principal: 500000,
      investmentType: 'project_based',
      sharePercent: 10,
      shareSource: 'investment.profitSharePercent',
    }, { netProfit: -1000, totalPrincipal: 500000, totalCost: 14971200 });
    assert.equal(share.profitShare, 0);
  });

  it('computes payable now as principal + profit share − already paid', () => {
    const figures = settlementFigures({
      principal: 500000,
      principalPaid: 100000,
      profitPaid: 20000,
    }, 60000);
    assert.equal(figures.alreadyPaid, 120000);
    assert.equal(figures.payableNow, 440000);
    assert.equal(figures.remainingPrincipal, 400000);
    assert.equal(figures.remainingProfit, 40000);
    assert.equal(figures.settlementStatus, 'Partial');
  });

  it('marks a row settled when nothing remains payable', () => {
    const figures = settlementFigures({
      principal: 500000,
      principalPaid: 500000,
      profitPaid: 60000,
    }, 60000);
    assert.equal(figures.payableNow, 0);
    assert.equal(figures.settlementStatus, 'Settled');
  });

  it('applies a partial payment to remaining principal first', () => {
    const alloc = allocatePayment(150000, 400000, 40000);
    assert.equal(alloc.principalPart, 150000);
    assert.equal(alloc.profitPart, 0);
    assert.equal(alloc.paymentType, 'principal_return');
  });

  it('splits a payment across remaining principal and profit', () => {
    const alloc = allocatePayment(430000, 400000, 40000);
    assert.equal(alloc.principalPart, 400000);
    assert.equal(alloc.profitPart, 30000);
    assert.equal(alloc.paymentType, 'combined');
  });

  it('rejects a payment larger than remaining principal plus profit', () => {
    assert.throws(() => allocatePayment(500000, 400000, 40000), /more than the amount still payable/);
  });
});
