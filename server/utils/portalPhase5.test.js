// Phase 5 portal upgrades & security. Pure tests: no MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isPortalAccountActive,
  portalRequestScope,
  requestVisibleTo,
  notificationVisibleTo,
  quoteRespondBlockReason,
  validateAdvancePayload,
  shapeCustomerProperties,
  validateMaterialRequisitionPayload,
  validateServiceRequisitionPayload,
  validateFundRequisitionPayload,
  validateSiteExpensePayload,
} = require('./portalSecurity');

describe('disabled portal user immediate rejection', () => {
  it('rejects a customer whose portal access was turned off', () => {
    assert.equal(isPortalAccountActive({
      createUser: false,
      portalPassword: 'hash',
    }, 'customer'), false);
  });

  it('rejects an inactive employee even if a password is still stored', () => {
    assert.equal(isPortalAccountActive({
      createUser: true,
      portalPassword: 'hash',
      status: 'Inactive',
    }, 'employee'), false);
  });

  it('rejects an investor with portalAccess disabled', () => {
    assert.equal(isPortalAccountActive({
      portalAccess: false,
      portalPassword: 'hash',
      status: 'active',
    }, 'investor'), false);
  });

  it('allows an active portal account', () => {
    assert.equal(isPortalAccountActive({
      createUser: true,
      portalPassword: 'hash',
      status: 'Active',
    }, 'employee'), true);
  });
});

describe('PortalRequest role/accountType isolation', () => {
  it('scopes customer requests by id and accountType', () => {
    assert.deepEqual(
      portalRequestScope({ id: 5, customerId: 5, role: 'customer' }),
      { customerId: 5, accountType: 'customer' },
    );
  });

  it('hides a customer request from an employee who shares the same numeric id', () => {
    const row = { customerId: 5, accountType: 'customer' };
    assert.equal(requestVisibleTo(row, { id: 5, customerId: 5, role: 'customer' }), true);
    assert.equal(requestVisibleTo(row, { id: 5, customerId: 5, role: 'employee' }), false);
    assert.equal(requestVisibleTo(row, { id: 5, customerId: 5, role: 'supplier' }), false);
    assert.equal(requestVisibleTo(row, { id: 5, customerId: 5, role: 'investor' }), false);
  });

  it('does not mix notifications across account types that share an id', () => {
    const customerNote = { audience: 'customer', audienceId: 9, accountType: 'customer' };
    assert.equal(notificationVisibleTo(customerNote, { id: 9, customerId: 9, role: 'customer' }), true);
    assert.equal(notificationVisibleTo(customerNote, { id: 9, customerId: 9, role: 'employee' }), false);
    assert.equal(notificationVisibleTo(customerNote, { id: 9, customerId: 9, role: 'investor' }), false);
  });
});

describe('quote re-response rejection', () => {
  it('blocks a second response after the quote was accepted', () => {
    assert.equal(
      quoteRespondBlockReason({ status: 'Accepted' }, 'Rejected'),
      'This quote has already been decided',
    );
  });

  it('blocks a second response after the quote was rejected', () => {
    assert.equal(
      quoteRespondBlockReason({ status: 'Rejected' }, 'Accepted'),
      'This quote has already been decided',
    );
  });

  it('allows the first response on a submitted quote', () => {
    assert.equal(quoteRespondBlockReason({ status: 'Submitted' }, 'Accepted'), null);
  });
});

describe('advance amount > 0 validation', () => {
  it('rejects zero, negative, and non-finite amounts', () => {
    assert.match(validateAdvancePayload(0, 1), /greater than 0/);
    assert.match(validateAdvancePayload(-10, 1), /greater than 0/);
    assert.match(validateAdvancePayload('abc', 1), /greater than 0/);
    assert.match(validateAdvancePayload(Infinity, 1), /greater than 0/);
  });

  it('rejects repayment months that are not greater than 0', () => {
    assert.match(validateAdvancePayload(5000, 0), /Repayment months/);
    assert.match(validateAdvancePayload(5000, -2), /Repayment months/);
  });

  it('accepts a finite amount and repayment period', () => {
    assert.equal(validateAdvancePayload(5000, 3), null);
  });
});

describe('customer flat/installments endpoint shape', () => {
  it('returns unit, installment schedule, paid, due, and status', () => {
    const payload = shapeCustomerProperties({
      flats: [{
        id: 11,
        code: 'FS-11',
        status: 'Booked',
        grandTotal: 200000,
        paid: 80000,
        due: 120000,
        bookingMoney: 50000,
        Project: { name: 'Lake View' },
        Flat: { flatLandNo: 'A-5', unit: 'A-5' },
        FlatSaleInstallments: [
          { id: 1, date: '2026-01-01', type: 'Installment', amount: 50000, recovered: 30000, paid: false },
        ],
      }],
      lands: [{
        id: 3,
        code: 'LS-3',
        status: 'agreed',
        salePrice: 900000,
        received: 100000,
        due: 800000,
        whole: true,
        Project: { name: 'Green Land' },
        receipts: [{ id: 1, date: '2026-02-01', amount: 100000 }],
      }],
    });

    assert.equal(payload.flats[0].unit, 'A-5');
    assert.equal(payload.flats[0].status, 'Booked');
    assert.equal(payload.flats[0].paid, 80000);
    assert.equal(payload.flats[0].due, 120000);
    assert.equal(payload.flats[0].installments[0].due, 20000);
    assert.equal(payload.lands[0].due, 800000);
    assert.equal(payload.totals.due, 920000);
  });
});

describe('employee portal requisition/site expense creation', () => {
  it('requires a project and at least one material item', () => {
    assert.equal(validateMaterialRequisitionPayload({ items: [{ itemName: 'Cement', demandQty: 10 }] }).error, 'projectId is required');
    const ok = validateMaterialRequisitionPayload({
      projectId: 4,
      items: [{ itemName: 'Cement', demandQty: 10 }],
    });
    assert.equal(ok.projectId, 4);
    assert.equal(ok.items[0].itemName, 'Cement');
  });

  it('builds a submitted service requisition payload', () => {
    const ok = validateServiceRequisitionPayload({
      projectId: 4,
      titleOfWork: 'Plastering',
      items: [{ name: 'Mason', qtyDays: 3, rate: 800 }],
    });
    assert.equal(ok.titleOfWork, 'Plastering');
    assert.equal(ok.items[0].qtyDays, 3);
  });

  it('requires a positive fund amount and purpose', () => {
    assert.equal(validateFundRequisitionPayload({ projectId: 4, amount: 0, purpose: 'Site cash' }).error, 'Amount must be greater than 0');
    const ok = validateFundRequisitionPayload({ projectId: 4, amount: 15000, purpose: 'Site cash' });
    assert.equal(ok.category, 'Site Expense');
  });

  it('creates a pending site expense payload tied to a project', () => {
    assert.equal(validateSiteExpensePayload({ amount: 2000 }).error, 'projectId is required');
    const ok = validateSiteExpensePayload({ projectId: 7, amount: 2000, category: 'Transport' });
    assert.equal(ok.projectId, 7);
    assert.equal(ok.drAccount, 'Transport');
    assert.equal(ok.crAccount, 'Cash');
  });
});
