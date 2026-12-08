// server/migrate-lunch-weekly.js
// Lunch, week-wise:
//   lunch_weekly_menus  one menu per weekday (Saturday … Thursday; Friday = weekly off),
//                       seeded with the office menu the first time
//   lunch_credits       missed lunch credits (৳120 each) the employee claims in cash or with salary
//   lunch_settings      + monthlyFee (৳1000 a month cut from salary, from this month on)
//                       + monthlyFeeFrom, + missedLunchAmount (৳120)
// Only creates / adds what is missing and never deletes data. Safe to run more than once:
//   node migrate-lunch-weekly.js
require('dotenv').config();
const sequelize = require('./config/db');
const { getEmployeeServiceModels } = require('./models/EmployeeServices');

const SEED_MENU = {
  6: 'Fish\nVegetable\nDal\nRice', // Saturday
  0: 'Chicken\nVegetable\nDal\nRice', // Sunday
  1: 'Roast\nVegetable\nPolaw', // Monday
  2: 'Fish\nVegetable\nDal\nRice', // Tuesday
  3: 'Vorta\nVegetable\nDal\nRice', // Wednesday
  4: 'Khichuri\nBeef/Chicken', // Thursday
};
const MONTHLY_FEE = 1000;
const MISSED_LUNCH_AMOUNT = 120;

async function ensureTable(qi, tables, Model) {
  const table = Model.getTableName();
  if (!tables.includes(String(table).toLowerCase())) {
    await Model.sync();
    console.log(`Created ${table}`);
    return { created: true, added: [] };
  }
  const existing = await qi.describeTable(table);
  const added = [];
  for (const [name, attr] of Object.entries(Model.rawAttributes)) {
    if (existing[name]) continue;
    await qi.addColumn(table, name, { type: attr.type, allowNull: attr.allowNull !== false, defaultValue: attr.defaultValue });
    added.push(name);
    console.log(`  + ${table}.${name}`);
  }
  console.log(`${table} is ready`);
  return { created: false, added };
}

async function run() {
  await sequelize.authenticate();
  const qi = sequelize.getQueryInterface();
  const tables = (await qi.showAllTables()).map((t) => (typeof t === 'string' ? t : t.tableName || Object.values(t)[0]).toLowerCase());
  const { LunchSetting, LunchWeeklyMenu, LunchCredit } = getEmployeeServiceModels();
  const firstOfMonth = `${new Date().toLocaleDateString('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Asia/Dhaka' }).slice(0, 7)}-01`;

  // 1. settings columns (+ turn on the monthly ৳1000 charge the first time only)
  const st = await ensureTable(qi, tables, LunchSetting);
  let setting = await LunchSetting.findOne({ order: [['id', 'ASC']] });
  if (!setting) {
    setting = await LunchSetting.create({
      enabled: true, cutoffTime: '10:30', defaultAttending: true, updatedBy: 'migration',
      monthlyFee: MONTHLY_FEE, monthlyFeeFrom: firstOfMonth, missedLunchAmount: MISSED_LUNCH_AMOUNT,
    });
    console.log(`lunch_settings: default row added (monthly ৳${MONTHLY_FEE} from ${firstOfMonth})`);
  } else if (st.created || st.added.includes('monthlyFee') || !setting.monthlyFeeFrom) {
    // first run (monthly charge never set up before)
    setting.monthlyFee = MONTHLY_FEE;
    setting.monthlyFeeFrom = firstOfMonth;
    setting.missedLunchAmount = MISSED_LUNCH_AMOUNT;
    setting.updatedBy = 'migration';
    await setting.save();
    console.log(`lunch_settings: monthly lunch charge ৳${MONTHLY_FEE} from ${firstOfMonth}, missed lunch ৳${MISSED_LUNCH_AMOUNT}`);
  }

  // 2. weekly menu (seeded only when the table is empty)
  await ensureTable(qi, tables, LunchWeeklyMenu);
  if ((await LunchWeeklyMenu.count()) === 0) {
    for (const [dow, items] of Object.entries(SEED_MENU)) {
      await LunchWeeklyMenu.create({ dayOfWeek: Number(dow), items, noLunch: false, updatedBy: 'migration' });
    }
    await LunchWeeklyMenu.create({ dayOfWeek: 5, items: '', note: 'Weekly off', noLunch: true, updatedBy: 'migration' });
    console.log('lunch_weekly_menus: office menu added (Saturday … Thursday, Friday off)');
  }

  // 3. missed lunch credits
  await ensureTable(qi, tables, LunchCredit);
  const indexes = await qi.showIndex(LunchCredit.getTableName());
  const hasUnique = indexes.some((i) => i.unique && (i.fields || []).map((f) => f.attribute).join(',') === 'employeeId,date');
  if (!hasUnique) {
    await qi.addIndex(LunchCredit.getTableName(), ['employeeId', 'date'], { unique: true, name: 'lunch_credits_employee_date' });
    console.log('  + unique index lunch_credits_employee_date');
  }

  console.log('Lunch weekly migration complete.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
