// Safe, re-runnable migration for the employee self-service features:
//   - office supply requests (tissue, pen, notebook, ...)
//   - lunch menu, lunch attendance and lunch settings
//
//   node migrate-employee-services.js
//
// Only CREATES the four new tables if they are missing (CREATE TABLE IF NOT EXISTS)
// and adds one default lunch-settings row. It never alters or deletes existing data.
require('dotenv').config();
const sequelize = require('./config/db');
const { getEmployeeServiceModels } = require('./models/EmployeeServices');

(async () => {
  try {
    await sequelize.authenticate();
    const { OfficeSupplyRequest, LunchMenu, LunchAttendance, LunchSetting } = getEmployeeServiceModels();

    await OfficeSupplyRequest.sync();
    console.log('office_supply_requests table is ready');
    await LunchMenu.sync();
    console.log('lunch_menus table is ready');
    await LunchAttendance.sync();
    console.log('lunch_attendance table is ready');
    await LunchSetting.sync();
    if ((await LunchSetting.count()) === 0) {
      await LunchSetting.create({ enabled: true, cutoffTime: '10:30', defaultAttending: true, updatedBy: 'migration' });
      console.log('lunch_settings: default row added (cut-off 10:30, everyone eats unless they say no)');
    }
    console.log('lunch_settings table is ready');

    console.log('Employee services migration complete.');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
