// Read-only: dumps Chart of Groups, Chart of Accounts types and Bank/Cash links
// to /home/agruokni/coa_dump.json for diagnosis. Changes nothing.
const fs = require('fs');
const sequelize = require('./config/db');

async function main() {
  const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
  const groups = await q('SELECT id, code, name, underId, section, costCategory FROM chart_of_groups ORDER BY id');
  const [coaTable] = await q("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN ('chartofaccounts','chart_of_accounts') LIMIT 1");
  const ledgers = await q(`SELECT * FROM \`${coaTable.t}\` ORDER BY id`);
  const slim = ledgers.map((l) => ({ id: l.id, code: l.code, name: l.name, chartOfGroupId: l.chartOfGroupId, accountType: l.accountType, type: l.type, costCategory: l.costCategory, openingBalance: l.openingBalance }));
  let banks = [];
  try {
    const [bt] = await q("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN ('bankaccounts','bank_accounts') LIMIT 1");
    if (bt) banks = await q(`SELECT id, name, accountType, chartOfAccountId FROM \`${bt.t}\``);
  } catch (e) { banks = [{ error: e.message }]; }
  const out = { at: new Date().toISOString(), coaTable: coaTable.t, groups, ledgers: slim, banks };
  fs.writeFileSync('/home/agruokni/coa_dump.json', JSON.stringify(out, null, 1));
  console.log(`DUMP_OK groups=${groups.length} ledgers=${slim.length} banks=${banks.length}`);
  await sequelize.close();
  process.exit(0);
}
main().catch((e) => { console.error('DUMP_FAILED', e.message); process.exit(1); });
