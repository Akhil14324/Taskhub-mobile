import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, chainOf, stepLevels, layoutBlocks, layoutSteps, ganttScale, groupRows, floorStage, openingTone, stateOf, toNum, toStr } from './model.js';

test('dates read like the app: weekday, day, month, year', () => {
  assert.equal(fmtDate('2027-10-09'), 'Sat 9 Oct 2027');
  assert.equal(fmtDate('2026-12-24', { weekday: false, year: false }), '24 Dec');
  assert.equal(toStr(toNum('2027-02-28') + 1), '2027-03-01');
});

test('the chain upstream and downstream crosses departments and stops at the ends', () => {
  const links = [{ pred: 1, succ: 2 }, { pred: 2, succ: 3 }, { pred: 4, succ: 3 }, { pred: 3, succ: 5 }];
  assert.deepEqual([...chainOf(3, links, 'up')].sort(), [1, 2, 4]);
  assert.deepEqual([...chainOf(2, links, 'down')].sort(), [3, 5]);
  assert.equal(chainOf(5, links, 'down').size, 0);
});

test('a loop in the data does not hang the chain or the levels', () => {
  const links = [{ pred: 1, succ: 2 }, { pred: 2, succ: 1 }];
  assert.equal(chainOf(1, links, 'down').size, 2);
  assert.ok(stepLevels([1, 2], links).size === 2);
});

test('steps are laid out left to right by dependency level', () => {
  const steps = [{ id: 1, early_start: '2027-01-01' }, { id: 2, early_start: '2027-01-05' }, { id: 3, early_start: '2027-01-06' }];
  const links = [{ pred: 1, succ: 2 }, { pred: 2, succ: 3 }];
  const { pos } = layoutSteps(steps, links);
  assert.ok(pos.get(1).x < pos.get(2).x && pos.get(2).x < pos.get(3).x);
});

test('blocks never overlap inside a lane and sit in their department lane', () => {
  const blocks = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, department_id: 10, sort: i, first_start: '2027-01-04', last_finish: '2027-01-30' }));
  blocks.push({ id: 9, department_id: 11, sort: 1, first_start: '2027-06-01', last_finish: '2027-06-30' });
  const out = layoutBlocks({ blocks, departments: [{ id: 10 }, { id: 11 }], from: '2026-12-21', to: '2027-10-09' });
  const a = [...blocks.filter((b) => b.department_id === 10)].map((b) => out.boxes.get(b.id));
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const overlap = a[i].x < a[j].x + a[j].w && a[j].x < a[i].x + a[i].w && a[i].y < a[j].y + a[j].h && a[j].y < a[i].y + a[i].h;
    assert.equal(overlap, false);
  }
  assert.ok(out.boxes.get(9).y > out.lanes[0].y + out.lanes[0].h - 1);
  assert.ok(out.boxes.get(9).x > a[0].x);
});

test('gantt scale: a date maps to a pixel and zoom changes the width', () => {
  const w = ganttScale({ from: '2027-01-01', to: '2027-02-01', zoom: 'weeks' });
  assert.equal(w.x('2027-01-01'), 0);
  assert.ok(w.x('2027-01-08') === 7 * 7);
  assert.ok(ganttScale({ from: '2027-01-01', to: '2027-02-01', zoom: 'days' }).width > w.width);
});

test('rows group by floor or department in a sensible order', () => {
  const acts = [{ id: 1, floor: 'F1', department: 'Construction & MEP', early_start: '2027-02-01' }, { id: 2, floor: 'CEL', department: 'Purchase & Vendors', early_start: '2027-01-01' }, { id: 3, floor: null, department: 'Construction & MEP', early_start: '2027-01-02' }];
  assert.deepEqual(groupRows(acts, 'floor').map((g) => g.key), ['CEL', 'F1', 'Whole building']);
  assert.deepEqual(groupRows(acts, 'department', { departments: [{ name: 'Purchase & Vendors' }, { name: 'Construction & MEP' }] }).map((g) => g.key), ['Purchase & Vendors', 'Construction & MEP']);
});

test('floor stages and the opening tone', () => {
  assert.equal(floorStage({ name: '2nd floor slab: pour' }), 'Slab');
  assert.equal(floorStage({ name: '2nd floor sprinkler piping' }), 'First fix');
  assert.equal(floorStage({ name: 'F2 false ceiling closed' }), 'Ceiling');
  assert.equal(openingTone(14), 'green'); assert.equal(openingTone(9), 'amber'); assert.equal(openingTone(-1), 'red');
});

test('a step is late when its latest start has passed and it has not started', () => {
  assert.equal(stateOf({ status: 'open', late_start: '2027-01-01' }, '2027-01-10'), 'late');
  assert.equal(stateOf({ status: 'open', late_start: '2027-02-01', is_critical: true }, '2027-01-10'), 'critical');
  assert.equal(stateOf({ status: 'open', late_start: '2027-02-01' }, '2027-01-10', true), 'waiting');
  assert.equal(stateOf({ status: 'done' }, '2027-01-10'), 'done');
});
