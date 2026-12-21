// Flat belongsTo Project/Site with aliases. Includes without `as` throw:
// "Project is associated to Flat using an alias..."
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ALIAS_ERROR = /associated to Flat using an alias/;

describe('Flat Project association alias', () => {
  const { Flat, Project, Site, FlatSale } = require('../models/associations');

  it('defines Flat.project and Flat.site aliases', () => {
    assert.equal(Flat.associations.project.as, 'project');
    assert.equal(Flat.associations.site.as, 'site');
    assert.equal(Flat.associations.project.isAliased, true);
    assert.equal(Flat.associations.site.isAliased, true);
  });

  it('rejects including Project on Flat without the as alias', () => {
    assert.throws(
      () => Flat._validateIncludedElements({ include: [{ model: Project, attributes: ['name'] }] }),
      ALIAS_ERROR,
    );
  });

  it('accepts the aliased Project and Site includes used by /api/flats', () => {
    assert.doesNotThrow(() => Flat._validateIncludedElements({
      include: [
        { model: Project, as: 'project', attributes: ['name'] },
        { model: Site, as: 'site', attributes: ['name'] },
      ],
    }));
  });

  it('keeps FlatSale.Project unaliased so sale includes stay valid', () => {
    assert.equal(FlatSale.associations.Project.as, 'Project');
    assert.doesNotThrow(() => FlatSale._validateIncludedElements({
      include: [{ model: Project, attributes: ['name'] }],
    }));
  });

  it('uses as: project on every Project include in the flats route', () => {
    const src = fs.readFileSync(path.join(__dirname, '../routes/flat.js'), 'utf8');
    const includes = [...src.matchAll(/\{\s*model:\s*Project[^}]*\}/g)].map((m) => m[0]);
    assert.ok(includes.length >= 1, 'flats route should include Project');
    for (const include of includes) {
      assert.match(include, /as:\s*['"]project['"]/);
    }
  });
});

describe('create and fetch a Flat with its Project', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      const { Project, Site, Flat } = require('../models/associations');
      await Project.sync();
      await Site.sync();
      await Flat.sync();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('creates a Flat and reloads it with the aliased project association', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Flat, Project, Site } = require('../models/associations');
    const stamp = Date.now().toString().slice(-8);
    const project = await Project.create({
      code: `P${stamp}`,
      name: `Alias Test Project ${stamp}`,
    });
    const site = await Site.create({
      code: `S${stamp}`,
      name: `Alias Test Site ${stamp}`,
      projectId: project.id,
    });
    const created = await Flat.create({
      code: `F${stamp}`,
      projectId: project.id,
      siteId: site.id,
      flatLandNo: 'A-1',
      unit: 'Flat',
      status: 'Available',
    });

    const includeProjectSite = [
      { model: Project, as: 'project', attributes: ['name'] },
      { model: Site, as: 'site', attributes: ['name'] },
    ];

    await assert.rejects(
      () => Flat.findByPk(created.id, { include: [{ model: Project, attributes: ['name'] }] }),
      ALIAS_ERROR,
    );

    const listed = await Flat.findAll({
      where: { id: created.id },
      include: includeProjectSite,
    });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].project?.name, project.name);
    assert.equal(listed[0].site?.name, site.name);

    const fetched = await Flat.findByPk(created.id, { include: includeProjectSite });
    assert.equal(fetched.project?.name, project.name);
    assert.equal(fetched.projectId, project.id);

    await created.destroy();
    await site.destroy();
    await project.destroy();
  });
});
