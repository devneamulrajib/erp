// Work-finished and selling-finished milestones on a project.
// Dates are the source of truth. Status becomes Work finished or Selling
// finished when only one is set, stays Active when both are set (both badges
// show), and Completed when the project is closed after investor settlement.
const { Op } = require('sequelize');

const load = (name) => {
  try { return require(`../models/${name}`); } catch { return null; }
};
const Project = load('Project');
const Flat = load('Flat');

function httpError(status, message, extra) {
  const err = new Error(message);
  err.status = status;
  if (extra) err.extra = extra;
  return err;
}

function ymd(v) {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function todayISO() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
}

function dateAtNoon(value) {
  const day = ymd(value) || todayISO();
  return new Date(`${day}T12:00:00+06:00`);
}

function isClosed(project) {
  return Boolean(project?.closedAt) || /complete/i.test(String(project?.status || ''));
}

function sellingClosed(project) {
  return Boolean(project?.sellingFinishedAt);
}

function milestoneStatus(project) {
  if (isClosed(project)) return 'Completed';
  const work = Boolean(project?.workFinishedAt);
  const sell = Boolean(project?.sellingFinishedAt);
  if (work && !sell) return 'Work finished';
  if (sell && !work) return 'Selling finished';
  return 'Active';
}

function isUnsoldUnit(flat) {
  const status = String(flat?.status || 'Available');
  return status === 'Available' || status === 'Hold';
}

function hideFromNewBooking(flat, project) {
  if (!sellingClosed(project)) return false;
  return isUnsoldUnit(flat);
}

async function loadProject(id) {
  const project = await Project.findByPk(id);
  if (!project) throw httpError(404, 'Project not found');
  return project;
}

async function unsoldUnits(projectId) {
  if (!Flat) return [];
  const rows = await Flat.findAll({
    where: { projectId, status: { [Op.in]: ['Available', 'Hold'] } },
    attributes: ['id', 'flatLandNo', 'code', 'unit', 'status'],
    order: [['id', 'ASC']],
    raw: true,
  });
  return rows.map((row) => ({
    id: row.id,
    label: row.flatLandNo || row.code || `Unit ${row.id}`,
    status: row.status || 'Available',
    unit: row.unit || '',
  }));
}

function publicMilestones(project, unsold = []) {
  return {
    project: {
      id: project.id,
      name: project.name,
      status: milestoneStatus(project),
      workFinishedAt: project.workFinishedAt || null,
      sellingFinishedAt: project.sellingFinishedAt || null,
      closedAt: project.closedAt || null,
    },
    workFinished: Boolean(project.workFinishedAt),
    sellingFinished: Boolean(project.sellingFinishedAt),
    bothFinished: Boolean(project.workFinishedAt && project.sellingFinishedAt),
    closed: isClosed(project),
    unsoldUnits: unsold,
  };
}

async function applyStatus(project) {
  if (isClosed(project)) return project;
  const status = milestoneStatus(project);
  if (project.status !== status) await project.update({ status });
  return project;
}

async function getMilestones(id) {
  const project = await loadProject(id);
  return publicMilestones(project, await unsoldUnits(project.id));
}

async function markWorkFinished(id, date) {
  const project = await loadProject(id);
  if (isClosed(project)) throw httpError(400, 'This project is already closed.');
  await project.update({ workFinishedAt: dateAtNoon(date) });
  await applyStatus(project);
  return getMilestones(id);
}

async function reopenWork(id) {
  const project = await loadProject(id);
  if (isClosed(project)) throw httpError(400, 'Reopen is not available after the project is closed.');
  await project.update({ workFinishedAt: null });
  await applyStatus(project);
  return getMilestones(id);
}

async function markSellingFinished(id, date, { confirmUnsold } = {}) {
  const project = await loadProject(id);
  if (isClosed(project)) throw httpError(400, 'This project is already closed.');
  const unsold = await unsoldUnits(project.id);
  if (unsold.length && !confirmUnsold) {
    const err = httpError(409, 'Some units are still Available or on Hold. Confirm to finish selling anyway.');
    err.extra = { unsoldUnits: unsold, needsConfirm: true };
    throw err;
  }
  await project.update({ sellingFinishedAt: dateAtNoon(date) });
  await applyStatus(project);
  return getMilestones(id);
}

async function reopenSelling(id) {
  const project = await loadProject(id);
  if (isClosed(project)) throw httpError(400, 'Reopen is not available after the project is closed.');
  await project.update({ sellingFinishedAt: null });
  await applyStatus(project);
  return getMilestones(id);
}

async function assertSellingOpen(projectId) {
  if (!projectId || !Project) return;
  const project = await Project.findByPk(projectId, { attributes: ['id', 'name', 'sellingFinishedAt'] });
  if (project && sellingClosed(project)) {
    throw httpError(409, `Selling is finished on ${project.name}. Reopen selling to book a new unit.`);
  }
}

module.exports = {
  milestoneStatus,
  sellingClosed,
  hideFromNewBooking,
  isUnsoldUnit,
  getMilestones,
  markWorkFinished,
  reopenWork,
  markSellingFinished,
  reopenSelling,
  assertSellingOpen,
  unsoldUnits,
};
