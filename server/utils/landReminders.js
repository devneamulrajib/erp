// Reminds admins before a land-seller installment and on the day it is due.
// One notice each (the bell, and a phone push when a device is registered).
// The projects page keeps showing the date until it is paid, so a missed
// day is not repeated every morning.
const T = require('./dhakaTime');
const { claimJob, finishJob } = require('./jobLock');

const num = (v) => Number(v) || 0;

function money(v) {
  return `৳${Math.round(num(v)).toLocaleString('en-BD')}`;
}

async function sendDueReminders(today) {
  const LandPurchaseInstallment = require('../models/LandPurchaseInstallment');
  const Project = require('../models/Project');
  const notify = require('./notify');
  const { Op } = require('sequelize');

  const open = await LandPurchaseInstallment.findAll({
    where: { status: { [Op.ne]: 'paid' } },
  });
  const due = open.filter((row) => num(row.amount) - num(row.paidAmount) > 0.009 && row.dueDate);
  if (!due.length) return { sent: 0 };

  const projects = await Project.findAll({
    where: { id: [...new Set(due.map((r) => r.projectId))] },
    attributes: ['id', 'name', 'code', 'sellerName'],
  });
  const byId = new Map(projects.map((p) => [p.id, p]));
  let sent = 0;

  for (const row of due) {
    const project = byId.get(row.projectId);
    if (!project) continue;
    const left = num(row.amount) - num(row.paidAmount);
    const seller = project.sellerName ? ` to ${project.sellerName}` : '';
    const whenBefore = T.addDays(today, Math.max(0, Number(row.remindDays) || 0));
    const bits = [];

    if (Number(row.remindDays) > 0 && row.dueDate === whenBefore && !row.remindedBefore) {
      bits.push({
        flag: 'remindedBefore',
        urgent: false,
        text: `Land payment in ${row.remindDays} day${Number(row.remindDays) === 1 ? '' : 's'}: ${project.name} (${project.code || ''}) ${money(left)}${seller}, due ${row.dueDate}.`,
      });
    }
    if (row.dueDate <= today && !row.remindedDue) {
      const onDay = row.dueDate === today;
      bits.push({
        flag: 'remindedDue',
        urgent: true,
        text: onDay
          ? `Land payment due today: ${project.name} (${project.code || ''}) ${money(left)}${seller}.`
          : `Land payment was due ${row.dueDate}: ${project.name} (${project.code || ''}) ${money(left)}${seller} is still unpaid.`,
      });
    }

    for (const bit of bits) {
      row[bit.flag] = true;
      await row.save();
      await notify.notifyAdmin(
        'LandPaymentDue',
        bit.text.slice(0, 240),
        'Project',
        project.id,
        { urgent: bit.urgent },
      );
      sent += 1;
    }
  }
  return { sent };
}

async function runLandReminders({ trigger = 'schedule', force = false, today } = {}) {
  const day = today || T.todayStr();
  const lock = await claimJob('land-payment-reminders', day, trigger, { force });
  if (!lock) return { skipped: `reminders already done for ${day}`, sent: 0 };
  try {
    const result = await sendDueReminders(day);
    await finishJob(lock, 'done', result);
    return result;
  } catch (err) {
    await finishJob(lock, 'failed', { error: err.message });
    throw err;
  }
}

module.exports = { runLandReminders, sendDueReminders };
