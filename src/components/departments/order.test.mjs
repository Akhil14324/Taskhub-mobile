import test from 'node:test';
import assert from 'node:assert/strict';
import { departmentItems, executionOrder, priorityThree } from './order.js';

const act = (id, extra) => ({ id, todo_id: 100 + id, name: `Step ${id}`, department_id: 1, department: 'MEP', status: 'open', kind: 'work', waiting_on: [], can_work: true, feeds_opening: true, total_float: 20, ...extra });
const order = (acts, tasks = []) => executionOrder(departmentItems({ acts, byId: new Map(acts.map((a) => [a.id, a])), tasks, departmentId: 1, today: '2026-12-30' }));
const names = (rows) => rows.map((r) => r.title);

test('startable work is ordered by slack to the opening, waiting work names what to finish first', () => {
  const r = order([act(1), act(2, { total_float: 0, is_critical: true }), act(3, { waiting_on: [2], can_work: false }), act(4, { status: 'in_progress' })]);
  assert.deepEqual(names(r.ready), ['Step 2', 'Step 1']);
  assert.deepEqual(names(r.progress), ['Step 4']);
  assert.equal(r.waiting[0].waits[0].title, 'Step 2');
});

test('finishing a prerequisite moves the next step into what can start, at its urgency', () => {
  const r = order([act(1), act(2, { status: 'done' }), act(3, { total_float: 0 })]);
  assert.deepEqual(names(r.ready), ['Step 3', 'Step 1']);
  assert.equal(r.waiting.length, 0);
});

test('ordinary tasks use their own links; headings and sub-tasks of steps are not listed twice', () => {
  const tasks = [
    { id: 50, title: 'Heading' }, { id: 101, title: 'Step 1', parent_id: 50 }, { id: 60, title: 'Sub of step', parent_id: 101 },
    { id: 70, title: 'Loose', depends_on: [{ id: 71, title: 'Before', is_done: false }] }, { id: 71, title: 'Before' },
  ];
  const r = order([act(1)], tasks);
  assert.deepEqual(names(r.ready).sort(), ['Before', 'Step 1']);
  assert.deepEqual(names(r.waiting), ['Loose']);
});

test('top three: only work that can start, and finishing one brings the next in', () => {
  const item = (key, group, slack) => ({ key, todoId: Number(key.slice(1)), group, slack, critical: false, latest: null, holdsUp: 0, waits: [], title: key, done: null, start: null });
  const items = [item('t1', 'ready', 1), item('t2', 'ready', 2), item('t3', 'ready', 3), item('t4', 'ready', 4), item('t5', 'waiting', 0)];
  assert.deepEqual(priorityThree(executionOrder(items)).top.map((i) => i.key), ['t1', 't2', 't3']);
  assert.deepEqual(priorityThree(executionOrder(items)).blocked.map((i) => i.key), ['t5']);
  items[0].group = 'done';
  assert.deepEqual(priorityThree(executionOrder(items)).top.map((i) => i.key), ['t2', 't3', 't4']);
  // The planner's order (management's priority) wins when it is given; unranked work takes no place.
  assert.deepEqual(priorityThree(executionOrder(items), new Map([[4, 1], [2, 2]])).top.map((i) => i.key), ['t4', 't2']);
});
