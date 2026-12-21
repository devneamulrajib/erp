// Resolve a project from either a numeric id or the legacy free-text name.
// New rows store both so renaming a project never breaks history.
const { Op } = require('sequelize');

const loadProject = () => {
  try {
    return require('../models/Project');
  } catch {
    return null;
  }
};

async function resolveProjectLink({ projectId, project } = {}) {
  const Project = loadProject();
  const id = Number(projectId);
  if (Project && Number.isInteger(id) && id > 0) {
    const row = await Project.findByPk(id, { attributes: ['id', 'name'] });
    if (row) return { projectId: row.id, project: row.name };
  }

  const name = String(project || '').trim();
  if (Project && name) {
    const byName = await Project.findOne({ where: { name }, attributes: ['id', 'name'] });
    if (byName) return { projectId: byName.id, project: byName.name };
    if (/^\d+$/.test(name)) {
      const byId = await Project.findByPk(Number(name), { attributes: ['id', 'name'] });
      if (byId) return { projectId: byId.id, project: byId.name };
    }
    return { projectId: null, project: name };
  }

  return { projectId: null, project: name };
}

function projectRecordWhere(project) {
  if (!project) return {};
  const clauses = [];
  if (project.id) clauses.push({ projectId: project.id });
  if (project.name) clauses.push({ project: project.name });
  if (!clauses.length) return {};
  if (clauses.length === 1) return clauses[0];
  return { [Op.or]: clauses };
}

function applyProjectLink(record, link) {
  if (!record || !link) return record;
  if (link.project !== undefined) record.project = link.project || '';
  if (link.projectId !== undefined) record.projectId = link.projectId || null;
  return record;
}

module.exports = { resolveProjectLink, projectRecordWhere, applyProjectLink };
