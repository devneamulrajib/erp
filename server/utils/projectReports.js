// Read-only project report builders. Totals come from projectFinancials /
// projectCosting so they agree with the Project P&L.
const { Op } = require('sequelize');
const { projectFinancials, projectsFinancialOverview } = require('./projectFinancials');
const { projectCosting } = require('./projectCosting');

const load = (name) => {
  try { return require(`../models/${name}`); } catch { return null; }
};
const Project = load('Project');
const Site = load('Site');
const Expense = load('Expense');

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(num(v) * 100) / 100;

const GROUP_OF = {
  material: 'materials',
  contractor: 'services',
  labour: 'services',
  site: 'expenses',
  other: 'expenses',
};

function constructionOf(cost) {
  return round2(num(cost.material) + num(cost.contractor) + num(cost.labour) + num(cost.site));
}

function siteMatchesProject(site, project) {
  return String(site.projectId) === String(project.id)
    || String(site.projectName || '').trim().toLowerCase() === String(project.name || '').trim().toLowerCase();
}

async function allProjects() {
  return Project.findAll({ attributes: { exclude: ['image'] }, order: [['name', 'ASC']], raw: true });
}

async function allSites() {
  return Site ? Site.findAll({ raw: true }) : [];
}

async function resolveProject(idOrName) {
  if (!idOrName) return null;
  return Project.findOne({
    where: { [Op.or]: [{ id: idOrName }, { name: idOrName }] },
    attributes: { exclude: ['image'] },
    raw: true,
  });
}

function inRange(date, from, to) {
  if (!from && !to) return true;
  if (!date) return false;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  if (from && d < new Date(from)) return false;
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (d > end) return false;
  }
  return true;
}

function costingLine(l, project, siteName) {
  return {
    id: l.key,
    date: l.date,
    description: l.item || l.description || l.ref || 'Item',
    details: l.description || '',
    quantity: l.qty == null ? null : num(l.qty),
    unit: l.unit || '',
    rate: l.rate == null ? null : num(l.rate),
    amount: round2(l.amount),
    source: l.source,
    ref: l.ref,
    category: l.category,
    categoryLabel: l.categoryLabel,
    project: project.name,
    projectId: project.id,
    site: siteName || '',
    siteId: l.siteId || null,
  };
}

async function unassignedExpenses(projects, query) {
  const names = new Set(projects.map((p) => String(p.name || '').trim().toLowerCase()));
  const expenses = Expense ? await Expense.findAll({ raw: true }).catch(() => []) : [];
  return expenses.filter((e) => {
    if (/reject|cancel/i.test(String(e.status || ''))) return false;
    const name = String(e.project || '').trim();
    if (name && names.has(name.toLowerCase())) return false;
    if (!inRange(e.date, query.from, query.to)) return false;
    return num(e.amount) > 0;
  }).map((e) => ({
    id: `unassigned-exp-${e.id}`,
    date: e.date,
    description: e.category ? `${e.category} expense` : 'Expense',
    details: e.project ? `Recorded against “${e.project}” (no matching project record)` : 'No project',
    quantity: 1,
    unit: '',
    rate: num(e.amount),
    amount: num(e.amount),
    source: 'Expense',
    ref: e.reference || `EXP-${e.id}`,
    category: 'other',
    categoryLabel: 'Other project expenses',
    project: e.project || 'Unassigned',
    projectId: null,
    site: '',
    siteId: null,
  }));
}

async function projectSummary(query = {}) {
  const projects = await allProjects();
  const sites = await allSites();
  const selected = query.project ? await resolveProject(query.project) : null;
  const list = selected ? [selected] : projects;
  const materials = [];
  const services = [];
  const expenses = [];

  for (const p of list) {
    const costing = await projectCosting(p.id, query);
    if (!costing) continue;
    const siteById = Object.fromEntries(
      sites.filter((s) => siteMatchesProject(s, p)).map((s) => [String(s.id), s.name]),
    );
    for (const l of costing.lines || []) {
    // site filter removed — feature retired; keep totals project-wide
      const row = costingLine(l, p, l.siteId ? siteById[String(l.siteId)] : '');
      const g = GROUP_OF[l.category] || 'expenses';
      if (g === 'materials') materials.push(row);
      else if (g === 'services') services.push(row);
      else expenses.push(row);
    }
  }

  if (!selected && !query.site) {
    expenses.push(...await unassignedExpenses(projects, query));
  }

  const sum = (arr) => round2(arr.reduce((s, r) => s + num(r.amount), 0));
  const qty = (arr) => arr.reduce((s, r) => s + num(r.quantity), 0);
  return {
    materials,
    services,
    expenses,
    totals: {
      materials: sum(materials),
      services: sum(services),
      expenses: sum(expenses),
      grandTotal: round2(sum(materials) + sum(services) + sum(expenses)),
      materialQty: qty(materials),
      serviceQty: qty(services),
      expenseQty: qty(expenses),
    },
    project: selected
      ? { id: selected.id, name: selected.name, code: selected.code, budget: num(selected.budget) }
      : null,
  };
}

async function projectProgress(query = {}) {
  const overview = await projectsFinancialOverview(query);
  const rows = [];
  for (const p of overview.projects) {
    if (query.project && String(p.id) !== String(query.project) && p.name !== query.project) continue;
    const full = await projectFinancials(p.id, query);
    const budget = num(p.budget);
    const cost = num(full.cost.total);
    const progress = full.progress || {};
    const totalTask = progress.tasks || progress.projectTasks || 0;
    const completeTask = progress.tasksDone || progress.projectTasksDone || 0;
    const workingProgress = progress.percent != null
      ? progress.percent
      : (totalTask > 0 ? round2((completeTask / totalTask) * 100) : 0);
    const financialProgress = budget > 0 ? round2((cost / budget) * 100) : 0;
    rows.push({
      id: p.id,
      project: p.name,
      code: p.code,
      location: p.location,
      status: p.status,
      totalTask,
      completeTask,
      workingProgress,
      budget,
      cost,
      variance: round2(budget - cost),
      financialProgress,
      revenue: num(full.revenue.total),
      profit: num(full.profit),
    });
  }
  return rows;
}

function pnlOf(full) {
  const c = full.cost;
  const r = full.revenue;
  const construction = constructionOf(c);
  return {
    revenue: r,
    cost: c,
    construction,
    other: num(c.other),
    grossProfit: round2(num(r.total) - construction),
    netProfit: round2(num(r.total) - num(c.total)),
    funds: full.funds,
    labels: full.labels,
  };
}

async function projectWiseIncome(query = {}) {
  const overview = await projectsFinancialOverview(query);
  const rows = [];
  for (const p of overview.projects) {
    if (query.project && String(p.id) !== String(query.project) && p.name !== query.project) continue;
    const full = await projectFinancials(p.id, query);
    const pnl = pnlOf(full);
    rows.push({
      id: p.id,
      project: p.name,
      code: p.code,
      location: p.location,
      budget: num(p.budget),
      sales: num(p.revenue),
      totalIncome: pnl.revenue.total,
      totalExpense: pnl.cost.total,
      available: pnl.netProfit,
      profit: pnl.netProfit,
      billSubmission: pnl.revenue.total,
      receiveAmount: pnl.revenue.collected,
      due: pnl.revenue.due,
      ...pnl,
    });
  }
  return rows;
}

function sumKind(txs, kind) {
  return round2(txs.filter((t) => t.kind === kind).reduce((s, t) => s + num(t.amount), 0));
}

function groupKind(txs, kind) {
  const out = {};
  txs.forEach((t) => {
    if (t.kind !== kind) return;
    out[t.category] = (out[t.category] || 0) + num(t.amount);
  });
  return out;
}

async function siteWiseIncome(query = {}) {
  const projects = await allProjects();
  const sites = await allSites();
  const selected = query.project ? await resolveProject(query.project) : null;
  const list = selected ? [selected] : projects;
  const rows = [];

  for (const p of list) {
    const full = await projectFinancials(p.id, query);
    const txs = full.transactions || [];
    const projectSites = sites.filter((s) => siteMatchesProject(s, p));

    for (const s of projectSites) {
      const mine = txs.filter((t) =>
        (t.siteId && String(t.siteId) === String(s.id))
        || (t.site && String(t.site).trim().toLowerCase() === String(s.name).trim().toLowerCase()),
      );
      const cost = sumKind(mine, 'cost');
      const revenue = sumKind(mine, 'revenue');
      rows.push({
        id: s.id,
        siteName: s.name,
        project: p.name,
        projectId: p.id,
        sales: num(s.sales),
        totalIncome: revenue,
        totalExpense: cost,
        profit: round2(revenue - cost),
        billSubmission: revenue,
        receiveAmount: round2(mine.filter((t) => t.kind === 'revenue').reduce((a, t) => a + num(t.settled), 0)),
        due: 0,
        costBy: groupKind(mine, 'cost'),
        revBy: groupKind(mine, 'revenue'),
        assigned: true,
        revenue: { total: revenue, ...(groupKind(mine, 'revenue')) },
        cost: { total: cost, ...(groupKind(mine, 'cost')) },
        construction: round2(
          num(groupKind(mine, 'cost').material)
          + num(groupKind(mine, 'cost').contractor)
          + num(groupKind(mine, 'cost').labour)
          + num(groupKind(mine, 'cost').site),
        ),
        other: num(groupKind(mine, 'cost').other),
        grossProfit: round2(revenue - (
          num(groupKind(mine, 'cost').material)
          + num(groupKind(mine, 'cost').contractor)
          + num(groupKind(mine, 'cost').labour)
          + num(groupKind(mine, 'cost').site)
        )),
        netProfit: round2(revenue - cost),
        labels: full.labels,
      });
    }

    const rest = txs.filter((t) => {
      if (t.siteId && projectSites.some((s) => String(s.id) === String(t.siteId))) return false;
      if (t.site && projectSites.some((s) => String(s.name).trim().toLowerCase() === String(t.site).trim().toLowerCase())) return false;
      return true;
    });
    const cost = sumKind(rest, 'cost');
    const revenue = sumKind(rest, 'revenue');
    const costBy = groupKind(rest, 'cost');
    if (rest.length || !projectSites.length) {
      rows.push({
        id: `unassigned-${p.id}`,
        siteName: 'Project-level (not assigned to a site)',
        project: p.name,
        projectId: p.id,
        sales: 0,
        totalIncome: revenue,
        totalExpense: cost,
        profit: round2(revenue - cost),
        billSubmission: revenue,
        receiveAmount: 0,
        due: 0,
        costBy,
        revBy: groupKind(rest, 'revenue'),
        assigned: false,
        revenue: { total: revenue, ...groupKind(rest, 'revenue') },
        cost: { total: cost, ...costBy },
        construction: round2(num(costBy.material) + num(costBy.contractor) + num(costBy.labour) + num(costBy.site)),
        other: num(costBy.other),
        grossProfit: round2(revenue - (num(costBy.material) + num(costBy.contractor) + num(costBy.labour) + num(costBy.site))),
        netProfit: round2(revenue - cost),
        labels: full.labels,
      });
    }
  }
  return rows;
}

async function amountUsage(query = {}) {
  const projects = await allProjects();
  const selected = query.project ? await resolveProject(query.project) : null;
  const list = selected ? [selected] : projects;
  const lines = [];
  for (const p of list) {
    const costing = await projectCosting(p.id, query);
    if (!costing) continue;
    for (const l of costing.lines || []) {
    // site filter removed — feature retired; keep totals project-wide
      lines.push(costingLine(l, p));
    }
  }
  if (!selected && !query.site) {
    lines.push(...await unassignedExpenses(projects, query));
  }
  const byCat = {};
  lines.forEach((l) => {
    const k = l.categoryLabel || l.category || 'Other';
    byCat[k] = (byCat[k] || 0) + num(l.amount);
  });
  return {
    lines,
    byCategory: Object.entries(byCat).map(([name, amount]) => ({ name, amount: round2(amount) })),
    total: round2(lines.reduce((s, l) => s + num(l.amount), 0)),
  };
}

module.exports = {
  projectSummary,
  projectProgress,
  projectWiseIncome,
  siteWiseIncome,
  amountUsage,
};
