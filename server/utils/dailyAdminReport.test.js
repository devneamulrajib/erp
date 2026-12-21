const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildExceptions,
  formatWhatsAppText,
  summaryLine,
} = require('./dailyAdminReport');
const { whatsappShareUrl, validateSettings, normalizeWhatsappNumber } = require('./appSettings');

function sampleReport() {
  return {
    date: '2026-12-21',
    attendance: {
      summary: {
        totalEmployees: 2, present: 1, absent: 1, late: 0, leave: 0,
        avgWorkedMinutes: 480, totalWorkedMinutes: 480,
      },
      rows: [
        {
          name: 'Karim', status: 'Present', reportStatus: 'Present', late: false,
          checkInAt: '2026-12-21T04:05:00.000Z', checkOutAt: '2026-12-21T12:05:00.000Z',
          workedMinutes: 480, missingCheckout: false, liveElapsed: false,
        },
        {
          name: 'Rahim', status: 'Absent', reportStatus: 'Absent', late: false,
          checkInAt: null, checkOutAt: null, workedMinutes: 0, missingCheckout: false,
        },
      ],
    },
    approvals: {
      approvedCount: 1,
      approvedAmount: 12000,
      rejectedCount: 1,
      approved: [{
        typeLabel: 'Fund Requisition', title: 'Site cement', reference: 'FR-1',
        amount: 12000, approvedBy: 'Admin', decidedAt: '2026-12-21T10:00:00.000Z',
      }],
      rejected: [{ typeLabel: 'Office Expense', title: 'Taxi', amount: 400 }],
      overdue: [],
    },
    cash: {
      received: [{ employeeName: 'Karim', amount: 5000, actorName: 'Cashier' }],
      handed: [{ employeeName: 'Karim', amount: 5000, actorName: 'Admin' }],
      pending: [{ employeeName: 'Nila', amount: 3000 }],
      receivedTotal: 5000,
      handedTotal: 5000,
      pendingTotal: 3000,
    },
    money: { today: { in: 20000, out: 8000, net: 12000 } },
    exceptions: [],
  };
}

describe('daily 7 PM admin report aggregation', () => {
  it('flags pending handover, missing check-out, overdue approvals and high outflow', () => {
    const flags = buildExceptions({
      attendance: { rows: [{ name: 'Karim', missingCheckout: true, workedMinutes: 540 }] },
      approvals: {
        overdue: [{ typeLabel: 'Material Requisition', reference: 'MR-9', title: 'Rod' }],
        approved: [{ title: 'Bulk cement', amount: 90000 }],
      },
      cash: { pending: [{ employeeName: 'Nila', amount: 3000 }] },
      money: { today: { out: 80000 } },
    });
    const codes = flags.map((f) => f.code);
    assert.ok(codes.includes('pending_handover'));
    assert.ok(codes.includes('missing_checkout'));
    assert.ok(codes.includes('overdue_approval'));
    assert.ok(codes.includes('high_approval'));
    assert.ok(codes.includes('high_outflow'));
  });

  it('formats a WhatsApp message with attendance, approvals, cash and exceptions', () => {
    const report = sampleReport();
    report.exceptions = buildExceptions({
      attendance: report.attendance,
      approvals: { ...report.approvals, overdue: [] },
      cash: report.cash,
      money: report.money,
    });
    const text = formatWhatsAppText(report);
    assert.match(text, /Daily Admin Report/);
    assert.match(text, /Karim: Present/);
    assert.match(text, /Rahim: Absent/);
    assert.match(text, /Approved 1/);
    assert.match(text, /Hard cash received/);
    assert.match(text, /Pending handover still held/);
    assert.match(text, /Nila/);
    assert.match(summaryLine(report), /pending handover 1/);
  });
});

describe('admin WhatsApp and daily report settings', () => {
  it('normalises a Bangladesh WhatsApp number', () => {
    assert.equal(normalizeWhatsappNumber('01711000000'), '+8801711000000');
    assert.equal(normalizeWhatsappNumber('+8801711000000'), '+8801711000000');
  });

  it('rejects a bad report time and accepts the default 19:00 config', () => {
    assert.equal(validateSettings({ dailyReportTime: '25:00' }).error, 'Report time must be HH:MM (24-hour)');
    const ok = validateSettings({
      adminWhatsappNumber: '+8801711000000',
      dailyReportEnabled: true,
      dailyReportTime: '19:00',
      dailyReportTimezone: 'Asia/Dhaka',
      whatsappDeliveryMode: 'none',
    });
    assert.equal(ok.settings.dailyReportTime, '19:00');
    assert.equal(ok.settings.adminWhatsappNumber, '+8801711000000');
    assert.equal(validateSettings({ whatsappDeliveryMode: 'callmebot' }).settings.whatsappDeliveryMode, 'callmebot');
  });

  it('builds a 1-click wa.me share link', () => {
    const url = whatsappShareUrl('+8801711000000', 'Daily report ready');
    assert.equal(url.startsWith('https://wa.me/8801711000000?text='), true);
    assert.match(url, /Daily%20report%20ready/);
  });
});
