// Run: node --test src/components/board/groupFilter.test.mjs
import { test } from 'node:test';
import assert from 'node:assert';
import {
  OPERATORS, filterFields, applyFilter, activeRules, pruneFilter, choicesFor, quickRules, newTaskFields, operatorOf, viewCount, cleanView, hasFilter } from './groupFilter.js';

const col = (id, kind, extra = {}) => ({ id, kind, title: `c${id}`, ...extra });
const STATUS = col(1, 'status', { system_key: 'status', labels: [['todo', 'Not started'], ['in_progress', 'In progress'], ['done', 'Done']].map(([s, l], i) => ({ id: 100 + i, maps_to: s, label: l })) });
const OWNER = col(2, 'person', { system_key: 'person' });
const BY = col(3, 'assigned_by', { system_key: 'assigned_by' });
const PRIO = col(4, 'priority', { system_key: 'priority' });
const DUE = col(5, 'date', { system_key: 'date' });
const DEPT = col(6, 'department', { system_key: 'department' });
const DEPS = col(7, 'dependency', { system_key: 'dependency' });
const TEXT = col(10, 'text');
const NOTES = col(11, 'long_text');
const FILES = col(12, 'files');
const NUM = col(13, 'numbers', { settings: { unit: '₹' } });
const CHECK = col(14, 'checkbox');
const DROP = col(15, 'dropdown', { settings: { options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] } });
const GROUP_ONLY = col(16, 'text', { group_id: 7 });
const COLUMNS = [STATUS, OWNER, BY, PRIO, DUE, DEPT, DEPS, TEXT, NOTES, FILES, NUM, CHECK, DROP, GROUP_ONLY];

const TODAY = '2026-12-09'; // a Wednesday
const task = (id, extra = {}) => ({ id, title: `Task ${id}`, status: 'todo', priority: 4, owners: [], ...extra });
const ITEMS = [
  task(1, { title: 'Buy cement', status: 'in_progress', priority: 2, owners: [5], assigned_by_id: 5, due_date: '2026-12-09', department_id: 30, department_name: 'Development' }),
  task(2, { title: 'Pay vendor', priority: 1, owners: [6, 7], assigned_by_id: 9, due_date: '2026-12-01', department_id: 31, department_name: 'Finance', depends_on: [{ id: 1, is_done: false }] }),
  task(3, { title: 'Site visit', status: 'done', is_done: true, due_date: '2026-12-14', comment_count: 2 }),
  task(4, { title: 'cement report', due_date: '2026-12-10', notes: 'Monthly numbers' }),
];
const VALUES = {
  1: { 10: 'North', 11: 'Call first', 12: [91], 13: 500, 14: true, 15: ['a'] },
  2: { 10: 'South', 13: 1500, 15: ['b'] },
  4: { 13: 0, 15: ['a', 'b'] },
};
const ctx = {
  meId: 5,
  today: TODAY,
  value: (t, c) => {
    if (c.system_key === 'dependency') return t.depends_on || null;
    if (c.system_key) return t[{ status: 'status', person: 'owners', assigned_by: 'assigned_by_id', priority: 'priority', date: 'due_date', department: 'department_id' }[c.system_key]] ?? null;
    return VALUES[t.id]?.[c.id] ?? null;
  },
  text: (t, c) => String(VALUES[t.id]?.[c.id] ?? ''),
  statusLabel: (t, c) => c.labels.find((l) => l.maps_to === t.status) || null,
  ownerIds: (t) => t.owners,
  personName: (id) => `P${id}`,
  progress: () => null,
  files: (t, c) => (VALUES[t.id]?.[c.id] || []).length,
  people: [{ id: 5, name: 'Asha' }, { id: 6, name: 'Ravi' }],
  departments: [{ id: 30, name: 'Development' }, { id: 31, name: 'Finance' }, { id: 32, name: 'HR' }],
};

const FIELDS = filterFields(COLUMNS, ITEMS, ctx, null);
const field = (id) => FIELDS.find((f) => f.id === String(id));
let n = 0;
const rule = (column, op, value) => ({ id: `r${n += 1}`, col: typeof column === 'string' ? column : String(column.id), op, value });
const pick = (...keys) => keys.map((key) => ({ key: String(key), label: String(key) }));
const run = (rules, join = 'and') => applyFilter(ITEMS, { join, rules }, FIELDS, ctx).map((t) => t.id);
const one = (column, op, value) => run([rule(column, op, value)]);

test('fields come from the columns of the group, with the task name and uncovered task fields', () => {
  const ids = FIELDS.map((f) => f.id);
  assert.equal(ids[0], 'name');
  assert.ok(ids.includes('10') && ids.includes('v:description') && ids.includes('comments'));
  assert.ok(!ids.includes('16'), 'another group’s column is not offered');
  assert.ok(filterFields(COLUMNS, ITEMS, ctx, 7).some((f) => f.id === '16'));
  assert.ok(!ids.includes('v:department'), 'the Department column covers the task field');
  const added = filterFields([...COLUMNS, col(40, 'rating', { title: 'Stars' })], ITEMS, ctx, null);
  assert.equal(added.find((f) => f.id === '40').title, 'Stars');
  assert.equal(added.find((f) => f.id === '40').type, 'number');
});

test('every offered condition runs', () => {
  const sample = { text: 'a', time: '10:00', number: '1', numbers: ['1', '2'], date: TODAY, dates: [TODAY, TODAY], pick: pick('none') };
  for (const f of FIELDS) {
    for (const o of OPERATORS[f.type]) assert.doesNotThrow(() => run([rule(f.id, o.id, sample[o.input])]), `${f.title} ${o.label}`);
  }
});

test('text conditions', () => {
  assert.deepEqual(one('name', 'contains', 'CEMENT'), [1, 4]);
  assert.deepEqual(one('name', 'not_contains', 'cement'), [2, 3]);
  assert.deepEqual(one('name', 'equals', 'pay vendor'), [2]);
  assert.deepEqual(one('name', 'starts', 'cement'), [4]);
  assert.deepEqual(one('name', 'ends', 'cement'), [1]);
  assert.deepEqual(one(TEXT, 'empty'), [3, 4]);
  assert.deepEqual(one(TEXT, 'not_empty'), [1, 2]);
  assert.deepEqual(one(NOTES, 'contains', 'call'), [1]);
  assert.deepEqual(one('v:description', 'not_empty'), [4]);
});

test('owner and assigned by', () => {
  assert.deepEqual(one(OWNER, 'any_of', pick(6)), [2]);
  assert.deepEqual(one(OWNER, 'any_of', pick(5, 7)), [1, 2]);
  assert.deepEqual(one(OWNER, 'me'), [1]);
  assert.deepEqual(one(OWNER, 'unassigned'), [3, 4]);
  assert.deepEqual(one(BY, 'me'), [1]);
  assert.deepEqual(one(BY, 'others'), [2]);
  assert.deepEqual(one(BY, 'any_of', pick(9)), [2]);
});

test('status, priority and department', () => {
  assert.deepEqual(one(STATUS, 'any_of', pick('in_progress', 'done')), [1, 3]);
  assert.deepEqual(one(STATUS, 'open'), [1, 2, 4]);
  assert.deepEqual(one(PRIO, 'any_of', pick(1, 2)), [1, 2]);
  assert.deepEqual(one(PRIO, 'any_of', pick(4)), [3, 4]);
  assert.deepEqual(one(DEPT, 'any_of', pick(30, 'none')), [1, 3, 4]);
  assert.deepEqual(one(DEPT, 'none_of', pick('none')), [1, 2]);
  assert.deepEqual(choicesFor(field(DEPT.id), ITEMS, ctx).map((c) => c.label), ['Development', 'Finance', 'HR', 'Unclassified']);
});

test('dates', () => {
  assert.deepEqual(one(DUE, 'today'), [1]);
  assert.deepEqual(one(DUE, 'tomorrow'), [4]);
  assert.deepEqual(one(DUE, 'this_week'), [1, 4]);
  assert.deepEqual(one(DUE, 'next_week'), [3]);
  assert.deepEqual(one(DUE, 'overdue'), [2]);
  assert.deepEqual(one(DUE, 'before', '2026-12-09'), [2]);
  assert.deepEqual(one(DUE, 'after', '2026-12-09'), [3, 4]);
  assert.deepEqual(one(DUE, 'between', ['2026-12-10', '2026-12-01']), [1, 2, 4]);
});

test('numbers, checkbox, files, dependencies, dropdown, comments', () => {
  assert.deepEqual(one(NUM, 'eq', '0'), [4]);
  assert.deepEqual(one(NUM, 'gt', '400'), [1, 2]);
  assert.deepEqual(one(NUM, 'lt', '400'), [4]);
  assert.deepEqual(one(NUM, 'between', ['500', '1500']), [1, 2]);
  assert.deepEqual(one(NUM, 'empty'), [3]);
  assert.deepEqual(one(CHECK, 'checked'), [1]);
  assert.deepEqual(one(CHECK, 'unchecked'), [2, 3, 4]);
  assert.deepEqual(one(FILES, 'with'), [1]);
  assert.deepEqual(one(FILES, 'without'), [2, 3, 4]);
  assert.deepEqual(one(DEPS, 'blocked'), [2]);
  assert.deepEqual(one(DEPS, 'without'), [1, 3, 4]);
  assert.deepEqual(one(DROP, 'any_of', pick('b')), [2, 4]);
  assert.deepEqual(one(DROP, 'empty'), [3]);
  assert.deepEqual(one('comments', 'with'), [3]);
  assert.deepEqual(choicesFor(field(DROP.id), [], ctx).map((c) => c.label), ['Alpha', 'Beta', 'Blank']);
});

test('AND narrows, OR widens, and a half-filled condition filters nothing', () => {
  const three = [rule(DEPT, 'any_of', pick(30)), rule(STATUS, 'any_of', pick('in_progress')), rule(PRIO, 'any_of', pick(2))];
  assert.deepEqual(run(three), [1]);
  assert.deepEqual(run([rule(PRIO, 'any_of', pick(1)), rule(CHECK, 'checked')], 'or'), [1, 2]);
  assert.deepEqual(run([rule(PRIO, 'any_of', pick(1)), rule('name', 'contains', '  ')]), [2]);
  assert.deepEqual(run([rule(NUM, 'between', ['1', ''])]), [1, 2, 3, 4]);
  assert.equal(activeRules({ join: 'and', rules: [rule(OWNER, 'any_of', [])] }, FIELDS).length, 0);
});

test('filtering leaves the tasks and their order alone', () => {
  const before = JSON.stringify(ITEMS);
  const same = applyFilter(ITEMS, { join: 'and', rules: [] }, FIELDS, ctx);
  assert.equal(same, ITEMS);
  one(NUM, 'gt', '1');
  assert.equal(JSON.stringify(ITEMS), before);
});

test('a deleted column or option takes its conditions with it', () => {
  const filter = { join: 'and', rules: [rule(TEXT, 'contains', 'a'), rule(DROP, 'any_of', pick('a', 'b')), rule('name', 'contains', 'x')] };
  assert.equal(pruneFilter(filter, COLUMNS), filter);
  const fewer = COLUMNS.filter((c) => c !== TEXT).map((c) => (c === DROP ? { ...c, settings: { options: [{ id: 'a', label: 'Alpha' }] } } : c));
  const next = pruneFilter(filter, fewer);
  assert.deepEqual(next.rules.map((r) => r.col), ['15', 'name']);
  assert.deepEqual(next.rules[0].value.map((p) => p.key), ['a']);
});

test('quick conditions and the fields a new task starts with', () => {
  const quick = quickRules(FIELDS);
  assert.deepEqual(quick.map((q) => q.label), ['Mine', 'Not done', 'Late', 'Due this week']);
  assert.ok(quick.every((q) => operatorOf(q.field, q.op)));
  assert.deepEqual(newTaskFields({ join: 'and', rules: [rule(DEPT, 'any_of', [{ key: '30', label: 'Development' }])] }, FIELDS), { department_id: 30, department_name: 'Development' });
  assert.equal(newTaskFields({ join: 'or', rules: [rule(DEPT, 'any_of', pick(30)), rule(CHECK, 'checked')] }, FIELDS), undefined);
});

test('a group also keeps the board\'s own filters, counted and tidied', () => {
  const view = { mine: true, week: false, people: [], assign: 'declined', cols: { name: [], 5: ['l:1'] } };
  assert.equal(viewCount(view), 3);
  assert.deepEqual(cleanView(view), { mine: true, assign: 'declined', cols: { 5: ['l:1'] } });
  assert.equal(cleanView({ people: [], cols: {} }), undefined);
  assert.equal(hasFilter({ rules: [], view: { done: '7d' } }), true);
  assert.equal(hasFilter({ rules: [], view: {} }), false);
  const pruned = pruneFilter({ join: 'and', rules: [], view: { mine: true, cols: { 999999: ['x'], name: ['t:a'] } } }, []);
  assert.deepEqual(pruned.view, { mine: true, cols: { name: ['t:a'] } });
});
