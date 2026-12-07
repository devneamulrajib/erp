// server/routes/lunch.js
// Admin side of office lunch (HRM > Lunch): weekly menu, settings and head-count.
// Employees read the menu and answer yes/no from the portal (/api/portal/employee/lunch).
const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { Employee } = require('../models/associations');
const { getEmployeeServiceModels, sendServiceError } = require('../models/EmployeeServices');
const {
  todayStr, addDays, isWeeklyOff, isValidDateStr, isValidTime, getLunchSettings, menuItems, menusBetween,
} = require('../utils/employeeServices');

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
    const { enabled, cutoffTime, defaultAttending, lunchRate, lunchChargeFrom } = req.body || {};
    if (cutoffTime !== undefined && !isValidTime(cutoffTime)) return res.status(400).json({ message: 'Cut-off time must look like 10:30.' });
    const rate = lunchRate === undefined || lunchRate === '' || lunchRate === null ? undefined : Number(lunchRate);
    if (rate !== undefined && (!Number.isFinite(rate) || rate < 0 || rate > 100000)) return res.status(400).json({ message: 'Price per meal must be 0 or more.' });
    if (lunchChargeFrom && !isValidDateStr(lunchChargeFrom)) return res.status(400).json({ message: 'Pick a valid "charge from" date.' });

    let row = await LunchSetting.findOne({ order: [['id', 'ASC']] });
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
    res.json({ settings, from, to, days: out });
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
    const { LunchAttendance, LunchMenu } = getEmployeeServiceModels();
    const date = isValidDateStr(req.query.date) ? req.query.date : todayStr();
    const [settings, employees, answers, menu] = await Promise.all([
      getLunchSettings(),
      Employee.findAll({ where: { status: 'Active' }, attributes: ['id', 'name', 'code', 'department', 'designation'], order: [['name', 'ASC']] }),
      LunchAttendance.findAll({ where: { date } }),
      LunchMenu.findOne({ where: { date } }),
    ]);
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

module.exports = router;
