// Pure inventory-board planning tests. No MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  residentialFloorCount,
  planBuildingUnits,
  planLandPlots,
  skipExistingNumbers,
  inferFlatStructure,
  previewBuildingNote,
} = require('./flatInventoryBoard');

describe('residential floor calculation', () => {
  it('uses 5 residential floors for a 6-floor building with ground parking', () => {
    assert.equal(residentialFloorCount(6, 'Ground floor'), 5);
    assert.equal(residentialFloorCount(6, 'ground floor parking'), 5);
  });

  it('keeps every floor residential when parking is Basement or None', () => {
    assert.equal(residentialFloorCount(6, 'Basement'), 6);
    assert.equal(residentialFloorCount(6, 'None'), 6);
    assert.equal(residentialFloorCount(6, ''), 6);
  });
});

describe('building flat generation', () => {
  it('creates 5 flats A-101 to A-501 for 6 floors, ground parking, 1 unit/floor', () => {
    const units = planBuildingUnits({
      floors: 6,
      parking: 'Ground floor',
      unitsPerFloor: 1,
      blocks: 'A',
    });
    assert.equal(units.length, 5);
    assert.deepEqual(units.map((u) => u.flatLandNo), ['A-101', 'A-201', 'A-301', 'A-401', 'A-501']);
    assert.ok(units.every((u) => u.unit === 'Flat' && u.status === 'Available'));
    assert.equal(previewBuildingNote({
      floors: 6, parking: 'Ground floor', unitsPerFloor: 1, blocks: 'A',
    }), 'Will auto-create 5 available flats (A-101 to A-501) ready for sale');
  });

  it('creates 12 flats for 6 floors, basement/none parking, and 2 units/floor', () => {
    const basement = planBuildingUnits({
      floors: 6,
      parking: 'Basement',
      unitsPerFloor: 2,
      blocks: 'A',
    });
    const none = planBuildingUnits({
      floors: 6,
      parking: 'None',
      unitsPerFloor: 2,
      blocks: 'A',
    });
    assert.equal(basement.length, 12);
    assert.equal(none.length, 12);
    assert.equal(basement[0].flatLandNo, 'A-101');
    assert.equal(basement[1].flatLandNo, 'A-102');
    assert.equal(basement[basement.length - 1].flatLandNo, 'A-602');
  });

  it('repeats the floor plan for each comma-separated block', () => {
    const units = planBuildingUnits({
      floors: 6,
      parking: 'Ground floor',
      unitsPerFloor: 1,
      blocks: 'A, B',
    });
    assert.equal(units.length, 10);
    assert.equal(units[0].flatLandNo, 'A-101');
    assert.equal(units[5].flatLandNo, 'B-101');
    assert.equal(units[9].flatLandNo, 'B-501');
  });
});

describe('land plot generation', () => {
  it('creates sequential plots P-101 through P-10N', () => {
    const plots = planLandPlots({ totalPlots: 10, sector: 'Block A', roads: 1 });
    assert.equal(plots.length, 10);
    assert.equal(plots[0].flatLandNo, 'P-101');
    assert.equal(plots[9].flatLandNo, 'P-110');
    assert.ok(plots.every((p) => p.unit === 'Land' && p.status === 'Available'));
  });

  it('spreads plots across roads when plots-per-road is set', () => {
    const plots = planLandPlots({
      sector: 'Block A',
      roads: 2,
      plotsPerRoad: 3,
    });
    assert.equal(plots.length, 6);
    assert.equal(plots[0].roadNo, 1);
    assert.equal(plots[3].roadNo, 2);
    assert.equal(plots[5].flatLandNo, 'P-106');
  });
});

describe('bulk generation duplicate skipping', () => {
  it('skips flat numbers that already exist, case-insensitively', () => {
    const planned = planBuildingUnits({
      floors: 6,
      parking: 'Ground floor',
      unitsPerFloor: 1,
      blocks: 'A',
    });
    const { kept, skipped } = skipExistingNumbers(planned, ['A-101', 'a-301']);
    assert.deepEqual(kept.map((u) => u.flatLandNo), ['A-201', 'A-401', 'A-501']);
    assert.deepEqual(skipped.map((u) => u.flatLandNo), ['A-101', 'A-301']);
  });
});

describe('legacy flat structure inference', () => {
  it('reads block, floor and unit from A-101 style numbers', () => {
    const s = inferFlatStructure({ flatLandNo: 'A-501', unit: 'Flat' });
    assert.equal(s.block, 'A');
    assert.equal(s.floorNumber, 5);
    assert.equal(s.unitPosition, 1);
  });

  it('groups legacy names like A1 into Block A / Floor 1', () => {
    const s = inferFlatStructure({ flatLandNo: 'A1', unit: 'Flat' });
    assert.equal(s.block, 'A');
    assert.equal(s.floorNumber, 1);
    assert.equal(s.unitPosition, 1);
  });
});
