// server/routes/lunch.js
// Admin side of office lunch (HRM > Lunch): weekly menu, settings and head-count.
// Employees read the menu and answer yes/no from the portal (/api/portal/employee/lunch).
const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { Employee } = require('../models/associations');
const { getEmployeeServiceModels, sendServiceError, findLunchSettingRow } = require('../models/EmployeeServices');
const {
  todayStr, addDays, isWeeklyOff, isValidDateStr, isValidTime, getLunchSettings, menuItems, menusBetween,
  WEEK_ORDER, DAY_NAMES, getWeeklyMenus,
} = require('../utils/employeeServices');
const {
  OPEN_STATES, httpError, summarize, settleCredits, creditJson, employeesById, round2,
} = require('../utils/lunchCredits');
const { notifyEmployee } = require('../utils/notify');

const cleanItems = (raw) => String(raw || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 15).join('\n');
const money = (v) => (v === undefined || v === '' || v === null ? undefined : Number(v));

// Active recurring salary deductions that look like a lunch / food charge. With the
// monthly lunch charge on, these would cut lunch twice, so the page warns about them.
async function lunchStandingOverlap() {
  try {
    const StandingDeduction = require('../models/StandingDeduction');
    const rows = await StandingDeduction.findAll({ where: { active: true }, attributes: ['id', 'title', 'amount', 'type'] });
    return rows.filter((r) => r.type !== 'Addition' && /lunch|food|meal|khabar/i.test(r.title || ''))
      .map((r) => ({ id: r.id, title: r.title, amount: Number(r.amount) || 0 }));
  } catch {
    return [];
  }
}

/* ---------- Settings ---------- */
router.get('/settings', auth, async (req, res) => {
  try {
    res.json(await getLunchSettings());
  } catch (err) {
    sendServiceError(res, err);
  }
});

router.put('/settings', auth, async (req, res) => {
  try {
    const { LunchSetting } = getEmployeeServiceModels();
    const { enabled, cutoffTime, defaultAttending, lunchRate, lunchChargeFrom, monthlyFeeFrom } = req.body || {};
    const monthlyFee = money(req.body?.monthlyFee);
    const missedLunchAmount = money(req.body?.missedLunchAmount);
    if (monthlyFee !== undefined && (!Number.isFinite(monthlyFee) || monthlyFee < 0 || monthlyFee > 1000000)) return res.status(400).json({ message: 'Monthly lunch charge must be 0 or more.' });
    if (missedLunchAmount !== undefined && (!Number.isFinite(missedLunchAmount) || missedLunchAmount < 0 || missedLunchAmount > 100000)) return res.status(400).json({ message: 'Missed lunch amount must be 0 or more.' });
    if (monthlyFeeFrom && !isValidDateStr(monthlyFeeFrom)) return res.status(400).json({ message: 'Pick a valid month for the monthly charge.' });
    if (cutoffTime !== undefined && !isValidTime(cutoffTime)) return res.status(400).json({ message: 'Cut-off time must look like 10:30.' });
    const rate = lunchRate === undefined || lunchRate === '' || lunchRate === null ? undefined : Number(lunchRate);
    if (rate !== undefined && (!Number.isFinite(rate) || rate < 0 || rate > 100000)) return res.status(400).json({ message: 'Price per meal must be 0 or more.' });
    if (lunchChargeFrom && !isValidDateStr(lunchChargeFrom)) return res.status(400).json({ message: 'Pick a valid "charge from" date.' });

    let row = await findLunchSettingRow();
    if (!row) row = LunchSetting.build({});
    if (typeof enabled === 'boolean') row.enabled = enabled;
    if (cutoffTime !== undefined) row.cutoffTime = cutoffTime;
    if (typeof defaultAttending === 'boolean') row.defaultAttending = defaultAttending;
    if (rate !== undefined) {
      // Turning billing on: start from the chosen day (default today), never from old months.
      if (rate > 0 && !(Number(row.lunchRate) > 0) && !lunchChargeFrom) row.lunchChargeFrom = todayStr();
      row.lunchRate = rate;
    }
    if (lunchChargeFrom) row.lunchChargeFrom = lunchChargeFrom;
    if (monthlyFee !== undefined) {
      // Turning the monthly charge on: start this month unless a month is picked.
      if (monthlyFee > 0 && !(Number(row.get('monthlyFee')) > 0) && !monthlyFeeFrom) row.set('monthlyFeeFrom', `${todayStr().slice(0, 7)}-01`);
      row.set('monthlyFee', monthlyFee);
    }
    if (monthlyFeeFrom) row.set('monthlyFeeFrom', `${monthlyFeeFrom.slice(0, 7)}-01`);
    if (missedLunchAmount !== undefined) row.set('missedLunchAmount', missedLunchAmount);
    row.updatedBy = req.user?.name || 'Admin';
    await row.save();
    res.json(row.toJSON());
  } catch (err) {
    sendServiceError(res, err);
  }
});

/* ---------- Week view: menu + yes/no counts per day ---------- */
router.get('/week', auth, async (req, res) => {
  try {
    const { LunchAttendance } = getEmployeeServiceModels();
    const from = isValidDateStr(req.query.from) ? req.query.from : todayStr();
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 31);
    const to = addDays(from, days - 1);

    const [settings, menus, answers, activeCount] = await Promise.all([
      getLunchSettings(),
      menusBetween(from, to),
      LunchAttendance.findAll({ where: { date: { [Op.between]: [from, to] } }, attributes: ['date', 'attending', 'employeeId'] }),
      Employee.count({ where: { status: 'Active' } }),
    ]);

    const out = [];
    for (let i = 0; i < days; i += 1) {
      const date = addDays(from, i);
      const m = menus[date];
      const dayAnswers = answers.filter((a) => a.date === date);
      const yes = dayAnswers.filter((a) => a.attending).length;
      const no = dayAnswers.length - yes;
      const unanswered = Math.max(activeCount - dayAnswers.length, 0);
      const noLunch = !!m?.noLunch;
      out.push({
        date,
        weeklyOff: isWeeklyOff(date),
        items: m ? menuItems(m.items) : [],
        itemsText: m?.items || '',
        note: m?.note || '',
        noLunch,
        source: m?.source || null, // 'weekly' = from the weekly menu, 'date' = changed for this day
        updatedBy: m?.updatedBy || null,
        counts: {
          yes,
          no,
          unanswered,
          // Expected plates = yes answers + (unanswered if default is "eats")
          expected: noLunch ? 0 : yes + (settings.defaultAttending ? unanswered : 0),
          total: activeCount,
        },
      });
    }
    res.json({ settings: { ...settings, overlap: await lunchStandingOverlap() }, from, to, days: out });
  } catch (err) {
    sendServiceError(res, err);
  }
});

/* ---------- Menu for one day ---------- */
router.put('/menus/:date', auth, async (req, res) => {
  try {
    const { LunchMenu } = getEmployeeServiceModels();
    const { date } = req.params;
    if (!isValidDateStr(date)) return res.status(400).json({ message: 'Invalid date' });
    const items = String(req.body?.items || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 15).join('\n');
    const note = String(req.body?.note || '').trim().slice(0, 255) || null;
    const noLunch = !!req.body?.noLunch;
    if (!items && !noLunch) return res.status(400).json({ message: 'Add at least one dish, or mark the day as "No lunch".' });

    const [row] = await LunchMenu.findOrCreate({ where: { date }, defaults: { items, note, noLunch } });
    row.items = items;
    row.note = note;
    row.noLunch = noLunch;
    row.updatedBy = req.user?.name || 'Admin';
    await row.save();
    res.json({ ...row.toJSON(), itemsList: menuItems(row.items) });
  } catch (err) {
    sendServiceError(res, err);
  }
});

router.delete('/menus/:date', auth, async (req, res) => {
  try {
    const { LunchMenu } = getEmployeeServiceModels();
    if (!isValidDateStr(req.params.date)) return res.status(400).json({ message: 'Invalid date' });
    await LunchMenu.destroy({ where: { date: req.params.date } });
    res.json({ message: 'Menu cleared' });
  } catch (err) {
    sendServiceError(res, err);
  }
});

/* ---------- Head-count list for one day ---------- */
router.get('/headcount', auth, async (req, res) => {
  try {
    const { LunchAttendance } = getEmployeeServiceModels();
    const date = isValidDateStr(req.query.date) ? req.query.date : todayStr();
    const [settings, employees, answers, menus] = await Promise.all([
      getLunchSettings(),
      Employee.findAll({ where: { status: 'Active' }, attributes: ['id', 'name', 'code', 'department', 'designation'], order: [['name', 'ASC']] }),
      LunchAttendance.findAll({ where: { date } }),
      menusBetween(date, date),
    ]);
    const menu = menus[date];
    const byEmp = Object.fromEntries(answers.map((a) => [a.employeeId, a.attending]));
    const rows = employees.map((e) => {
      const answered = Object.prototype.hasOwnProperty.call(byEmp, e.id);
      return {
        ...e.toJSON(),
        answered,
        attending: menu?.noLunch ? false : answered ? !!byEmp[e.id] : !!settings.defaultAttending,
      };
    });
    res.json({
      date,
      noLunch: !!menu?.noLunch,
      items: menu ? menuItems(menu.items) : [],
      yes: rows.filter((r) => r.attending).length,
      no: rows.filter((r) => !r.attending).length,
      rows,
    });
  } catch (err) {
    sendServiceError(res, err);
  }
});

/* ---------- Weekly menu (Saturday … Friday) ---------- */
function weeklyJson(weekly) {
  return WEEK_ORDER.map((dow) => {
    const w = weekly[dow];
    return {
      dayOfWeek: dow,
      name: DAY_NAMES[dow],
      weeklyOff: isWeeklyOff(addDays('2024-01-07', dow)), // 2024-01-07 is a Sunday
      itemsText: w?.items || '',
      items: menuItems(w?.items),
      note: w?.note || '',
      noLunch: !!w?.noLunch,
      updatedBy: w?.updatedBy || null,
      updatedAt: w?.updatedAt || null,
    };
  });
}

router.get('/weekly', auth, async (req, res) => {
  try {
    const { LunchWeeklyMenu } = getEmployeeServiceModels();
    await LunchWeeklyMenu.count(); // 503 "not set up yet" when the migration has not run
    res.json({ days: weeklyJson(await getWeeklyMenus()) });
  } catch (err) {
    sendServiceError(res, err);
  }
});

router.put('/weekly/:dow', auth, async (req, res) => {
  try {
    const { LunchWeeklyMenu } = getEmployeeServiceModels();
    const dow = Number(req.params.dow);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) return res.status(400).json({ message: 'Invalid day' });
    const items = cleanItems(req.body?.items);
    const note = String(req.body?.note || '').trim().slice(0, 255) || null;
    const noLunch = !!req.body?.noLunch;
    if (!items && !noLunch) return res.status(400).json({ message: 'Add at least one dish, or mark the day as "No lunch".' });
    const [row] = await LunchWeeklyMenu.findOrCreate({ where: { dayOfWeek: dow }, defaults: { items, note, noLunch } });
    row.items = items;
    row.note = note;
    row.noLunch = noLunch;
    row.updatedBy = req.user?.name || 'Admin';
    await row.save();
    res.json({ days: weeklyJson(await getWeeklyMenus()) });
  } catch (err) {
    sendServiceError(res, err);
  }
});

/* ---------- Missed lunch credits ---------- */
// GET /credits?status=Open|Requested|Paid|Salary|Cancelled|unpaid&employeeId=&from=&to=
router.get('/credits', auth, async (req, res) => {
  try {
    const { LunchCredit } = getEmployeeServiceModels();
    const where = {};
    const st = String(req.query.status || '');
    if (st === 'unpaid') where.status = OPEN_STATES;
    else if (['Open', 'Requested', 'Paid', 'Salary', 'Cancelled'].includes(st)) where.status = st;
    if (Number(req.query.employeeId) > 0) where.employeeId = Number(req.query.employeeId);
    const from = isValidDateStr(req.query.from) ? req.query.from : null;
    const to = isValidDateStr(req.query.to) ? req.query.to : null;
    if (from && to) where.date = { [Op.between]: [from, to] };
    else if (from) where.date = { [Op.gte]: from };
    else if (to) where.date = { [Op.lte]: to };

    const rows = await LunchCredit.findAll({ where, order: [['date', 'DESC'], ['id', 'DESC']], limit: 1000 });
    const emps = await employeesById(rows.map((r) => r.employeeId));
    const all = await LunchCredit.findAll({ attributes: ['status', 'amount'] });
    res.json({
      summary: summarize(all),
      rows: rows.map((r) => creditJson(r, emps[r.employeeId] || null)),
    });
  } catch (err) {
    sendServiceError(res, err);
  }
});

// POST /credits { date, employeeIds: [], reason, amount? } — lunch could not be given that day.
router.post('/credits', auth, async (req, res) => {
  try {
    const { LunchCredit } = getEmployeeServiceModels();
    const { date } = req.body || {};
    if (!isValidDateStr(date)) return res.status(400).json({ message: 'Pick the date lunch was missed.' });
    if (date > todayStr()) return res.status(400).json({ message: 'You can only mark today or an earlier day.' });
    if (isWeeklyOff(date)) return res.status(400).json({ message: 'That is the weekly off day, there is no office lunch.' });
    const ids = [...new Set((Array.isArray(req.body?.employeeIds) ? req.body.employeeIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) return res.status(400).json({ message: 'Pick at least one employee.' });
    const settings = await getLunchSettings();
    const amount = money(req.body?.amount) ?? Number(settings.missedLunchAmount ?? 120);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return res.status(400).json({ message: 'Amount must be more than 0.' });
    const reason = String(req.body?.reason || '').trim().slice(0, 255) || null;
    const actor = req.user?.name || 'Admin';

    const emps = await Employee.findAll({ where: { id: ids }, attributes: ['id', 'name'] });
    if (emps.length !== ids.length) return res.status(400).json({ message: 'Some employees were not found.' });

    const existing = await LunchCredit.findAll({ where: { employeeId: ids, date } });
    const byEmp = Object.fromEntries(existing.map((r) => [r.employeeId, r]));
    let created = 0;
    let skipped = 0;
    const issued = [];
    for (const employeeId of ids) {
      const ex = byEmp[employeeId];
      if (ex && ex.status !== 'Cancelled') { skipped += 1; continue; }
      if (ex) {
        // issued again after a cancel: reopen the same row
        Object.assign(ex, {
          status: 'Open', amount, reason, claimMethod: null, claimedAt: null, settledAt: null, settledBy: null,
          settleNote: null, salaryDeductionId: null, salaryYear: null, salaryMonth: null, issuedBy: actor,
        });
        await ex.save();
      } else {
        await LunchCredit.create({ employeeId, date, amount, reason, status: 'Open', issuedBy: actor });
      }
      created += 1;
      issued.push(employeeId);
    }
    for (const employeeId of issued) {
      await notifyEmployee(employeeId, 'LunchCredit',
        `Lunch was not given on ${date}. ৳${round2(amount).toLocaleString('en-IN')} is credited to you; claim it in cash or with salary from Lunch.`,
        'LunchCredit', null);
    }
    res.status(201).json({ created, skipped, amount });
  } catch (err) {
    sendServiceError(res, err);
  }
});

// POST /credits/settle { ids: [], method: 'Cash' | 'Salary', year, month, note }
router.post('/credits/settle', auth, async (req, res) => {
  try {
    const { ids, method, year, month, note } = req.body || {};
    res.json(await settleCredits(ids, { method, year, month, note, actor: req.user?.name || 'Admin' }));
  } catch (err) {
    sendServiceError(res, err);
  }
});

// Claim not accepted: back to Open so the employee can ask again.
router.post('/credits/:id/decline', auth, async (req, res) => {
  try {
    const { LunchCredit } = getEmployeeServiceModels();
    const row = await LunchCredit.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Not found' });
    if (row.status !== 'Requested') throw httpError(409, 'Only a claimed missed lunch can be declined.');
    row.status = 'Open';
    row.claimMethod = null;
    row.claimedAt = null;
    row.settleNote = String(req.body?.note || '').trim().slice(0, 255) || null;
    await row.save();
    await notifyEmployee(row.employeeId, 'LunchCredit',
      `Your missed lunch claim for ${String(row.date).slice(0, 10)} was not accepted${row.settleNote ? `: ${row.settleNote}` : '.'}`, 'LunchCredit', row.id);
    res.json(creditJson(row));
  } catch (err) {
    sendServiceError(res, err);
  }
});

// Issued by mistake: cancel (kept for history). Paid ones cannot be cancelled.
router.delete('/credits/:id', auth, async (req, res) => {
  try {
    const { LunchCredit } = getEmployeeServiceModels();
    const row = await LunchCredit.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Not found' });
    if (!OPEN_STATES.includes(row.status)) throw httpError(409, 'This missed lunch is already paid or cancelled.');
    row.status = 'Cancelled';
    row.settledBy = req.user?.name || 'Admin';
    row.settledAt = new Date();
    await row.save();
    res.json(creditJson(row));
  } catch (err) {
    sendServiceError(res, err);
  }
});

module.exports = router;
