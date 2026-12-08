// server/routes/portalEmployeeLunch.js
// Lunch for the signed-in employee: see the menu for the coming working days and
// say whether they will eat. The menu and settings are managed by admin (/api/lunch).
// Mounted from portalEmployee.js at /lunch.
const router = require('express').Router();
const { getEmployeeServiceModels, sendServiceError } = require('../models/EmployeeServices');
const {
  todayStr, addDays, isWeeklyOff, isValidDateStr, getLunchSettings, menuItems, isLocked, workingDaysFrom, menusBetween,
} = require('../utils/employeeServices');

const { OPEN_STATES, summarize, creditJson, round2 } = require('../utils/lunchCredits');
const { notifyAdmin } = require('../utils/notify');
const { Employee } = require('../models/associations');

const me = (req) => req.portalUser.customerId;
const MAX_DAYS = 10;
const MAX_AHEAD = 21; // employees can answer up to 3 weeks ahead

router.get('/', async (req, res) => {
  try {
    const { LunchAttendance } = getEmployeeServiceModels();
    const settings = await getLunchSettings();
    const count = Math.min(Math.max(parseInt(req.query.days, 10) || 6, 1), MAX_DAYS);
    const today = todayStr();
    const dates = workingDaysFrom(today, count);
    if (!dates.length) return res.json({ settings, today, days: [] });

    const from = dates[0];
    const to = dates[dates.length - 1];
    const [menus, answers] = await Promise.all([
      menusBetween(from, to),
      LunchAttendance.findAll({ where: { employeeId: me(req), date: dates } }),
    ]);
    const answerBy = Object.fromEntries(answers.map((a) => [a.date, a.attending]));

    const days = dates.map((date) => {
      const m = menus[date];
      const noLunch = !!m?.noLunch;
      const explicit = Object.prototype.hasOwnProperty.call(answerBy, date);
      return {
        date,
        items: m ? menuItems(m.items) : [],
        note: m?.note || '',
        hasMenu: !!m && (menuItems(m.items).length > 0 || noLunch),
        noLunch,
        attending: noLunch ? false : explicit ? !!answerBy[date] : !!settings.defaultAttending,
        answered: explicit,
        locked: noLunch || isLocked(date, settings),
      };
    });

    res.json({
      settings: { enabled: !!settings.enabled, cutoffTime: settings.cutoffTime, defaultAttending: !!settings.defaultAttending },
      today,
      days,
    });
  } catch (err) {
    sendServiceError(res, err);
  }
});

/* ---------- Missed lunch credits (office could not give lunch) ---------- */
router.get('/credits', async (req, res) => {
  try {
    const { LunchCredit } = getEmployeeServiceModels();
    const [settings, rows] = await Promise.all([
      getLunchSettings(),
      LunchCredit.findAll({ where: { employeeId: me(req) }, order: [['date', 'DESC'], ['id', 'DESC']], limit: 200 }),
    ]);
    const live = rows.filter((r) => r.status !== 'Cancelled');
    res.json({
      amountPerMiss: Number(settings.missedLunchAmount ?? 120),
      monthlyFee: Number(settings.monthlyFee) || 0,
      summary: summarize(live),
      rows: live.map((r) => creditJson(r)),
    });
  } catch (err) {
    sendServiceError(res, err);
  }
});

// POST /credits/claim { method: 'Cash' | 'Salary', ids?: [] } — no ids = every unclaimed one.
// A claim that is still waiting can be switched to the other method.
router.post('/credits/claim', async (req, res) => {
  try {
    const { LunchCredit } = getEmployeeServiceModels();
    const method = req.body?.method;
    if (!['Cash', 'Salary'].includes(method)) return res.status(400).json({ message: 'Choose cash or with salary.' });
    const where = { employeeId: me(req), status: OPEN_STATES };
    if (Array.isArray(req.body?.ids) && req.body.ids.length) where.id = req.body.ids.map(Number).filter((n) => n > 0);
    const rows = await LunchCredit.findAll({ where });
    const todo = rows.filter((r) => r.status === 'Open' || r.claimMethod !== method);
    if (!todo.length) return res.status(400).json({ message: 'Nothing to claim right now.' });
    const now = new Date();
    for (const r of todo) {
      r.status = 'Requested';
      r.claimMethod = method;
      r.claimedAt = now;
      await r.save();
    }
    const amount = round2(todo.reduce((s, r) => s + (Number(r.amount) || 0), 0));
    const emp = await Employee.findByPk(me(req), { attributes: ['name'] });
    await notifyAdmin('LunchClaim',
      `${emp?.name || 'An employee'} claimed missed lunch allowance ৳${amount.toLocaleString('en-IN')} (${todo.length} day${todo.length === 1 ? '' : 's'}) ${method === 'Cash' ? 'in cash' : 'with salary'}.`,
      'LunchCredit', todo[0].id);
    res.json({ claimed: todo.length, amount, method });
  } catch (err) {
    sendServiceError(res, err);
  }
});

router.put('/:date', async (req, res) => {
  try {
    const { LunchAttendance, LunchMenu } = getEmployeeServiceModels();
    const { date } = req.params;
    if (!isValidDateStr(date)) return res.status(400).json({ message: 'Invalid date' });
    if (typeof req.body?.attending !== 'boolean') return res.status(400).json({ message: 'Say yes or no (attending: true/false).' });

    const settings = await getLunchSettings();
    if (!settings.enabled) return res.status(400).json({ message: 'Lunch booking is turned off right now.' });
    const today = todayStr();
    if (date > addDays(today, MAX_AHEAD)) return res.status(400).json({ message: 'You can only answer for the next 3 weeks.' });
    if (isWeeklyOff(date)) return res.status(400).json({ message: 'No office lunch on the weekly off day.' });
    if (isLocked(date, settings)) {
      return res.status(400).json({ message: date < today ? 'That day has passed.' : `Lunch for today closed at ${settings.cutoffTime}.` });
    }
    const menu = await LunchMenu.findOne({ where: { date } });
    if (menu?.noLunch) return res.status(400).json({ message: 'There is no office lunch on this day.' });

    const [row] = await LunchAttendance.findOrCreate({
      where: { employeeId: me(req), date },
      defaults: { attending: req.body.attending },
    });
    if (row.attending !== req.body.attending) {
      row.attending = req.body.attending;
      await row.save();
    }
    res.json({ date, attending: row.attending, answered: true });
  } catch (err) {
    sendServiceError(res, err);
  }
});

module.exports = router;
