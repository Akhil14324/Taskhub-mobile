// Run: node --test src/components/departments/boardModel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert';
import { boardQuery, byStage, navItems, departmentEntries, EMPTY_BOARD_FILTERS } from './boardModel.js';

const structure = {
  can_admin: true,
  businesses: [
    { id: 1, name: 'A', departments: [{ id: 10, name: 'Finance', members: [{ id: 5, name: 'Ravi' }] }] },
    { id: 2, name: 'B', departments: [{ id: 20, name: 'finance ', members: [] }, { id: 21, name: 'Sales', members: [] }] },
  ],
};

test('one department name across businesses is one tab', () => {
  const entries = departmentEntries(structure);
  assert.deepStrictEqual(entries.map((e) => [e.name, e.ids]), [['Finance', [10, 20]], ['Sales', [21]]]);
  assert.deepStrictEqual(departmentEntries(structure, 2).map((e) => e.ids), [[20], [21]]);
});

test('the query carries the tab and every filter, and nothing else', () => {
  const entries = departmentEntries(structure);
  assert.deepStrictEqual(boardQuery('all', EMPTY_BOARD_FILTERS, entries), {});
  assert.deepStrictEqual(boardQuery('finance', { ...EMPTY_BOARD_FILTERS, status: 'review', employee: '5', q: ' tax ' }, entries),
    { department_id: '10,20', status: 'review', assignee_id: '5', q: 'tax' });
  assert.deepStrictEqual(boardQuery('none', EMPTY_BOARD_FILTERS, entries), { department_id: 'none' });
});

test('cards fall into their stage column, open work first by due date', () => {
  const cols = byStage([
    { id: 1, stage: 'progress', due_date: '2026-12-12', is_done: false },
    { id: 2, stage: 'progress', due_date: '2026-12-10', is_done: false },
    { id: 3, stage: 'completed', due_date: '2026-12-01', is_done: true },
    { id: 4, stage: 'weird', is_done: false },
  ]);
  assert.deepStrictEqual(cols.progress.map((t) => t.id), [2, 1]);
  assert.deepStrictEqual(cols.completed.map((t) => t.id), [3]);
  assert.deepStrictEqual(cols.todo.map((t) => t.id), [4]);
});

test('tabs show open counts and Unclassified only when there are such tasks', () => {
  const entries = departmentEntries(structure);
  const counts = { all: { active: 7 }, by_department: { 10: { active: 2 }, 20: { active: 1 }, 21: { active: 4 }, none: { total: 0, active: 0 } } };
  assert.deepStrictEqual(navItems(entries, counts).map((i) => [i.key, i.n]), [['all', 7], ['finance', 3], ['sales', 4]]);
  counts.by_department.none = { total: 2, active: 2 };
  assert.strictEqual(navItems(entries, counts).at(-1).label, 'Unclassified');
});
