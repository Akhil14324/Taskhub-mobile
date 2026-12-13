// Run: node --test src/components/board/sortModel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert';
import {
  OPTIONS, typeOf, optionsFor, sortItems, sortByGroup, legacyConditions, sortableFields, customValues,
} from './sortModel.js';

const col = (id, kind, extra = {}) => ({ id, kind, title: `c${id}`, ...extra });
const STATUS = col(1, 'status', { system_key: 'status', labels: ['todo', 'in_progress', 'blocked', 'in_review', 'on_hold', 'done'].map((s, i) => ({ id: 100 + i, maps_to: s, label: s })) });
const OWNER = col(2, 'person', { system_key: 'person' });
const BY = col(3, 'assigned_by', { system_key: 'assigned_by' });
const PRIO = col(4, 'priority', { system_key: 'priority' });
const DUE = col(5, 'date', { system_key: 'date' });
const ENTERED = col(6, 'entered_date', { system_key: 'entered' });
const DEPS = col(7, 'dependency', { system_key: 'dependency' });
const TEXT = col(10, 'text');
const NOTES = col(11, 'long_text');
const FILES = col(12, 'files');
const NUM = col(13, 'numbers');
const CHECK = col(14, 'checkbox');
const PROG = col(15, 'progress');
const DROP = col(16, 'dropdown', { settings: { options: [{ id: 'a', label: 'Zinc' }, { id: 'b', label: 'Apple' }] } });
const STAGE = col(17, 'status', { labels: [{ id: 7, label: 'New' }, { id: 8, label: 'Old' }] });
const FORMULA = col(18, 'formula');
const COLUMNS = [STATUS, OWNER, BY, PRIO, DUE, ENTERED, DEPS, TEXT, NOTES, FILES, NUM, CHECK, PROG, DROP, STAGE, FORMULA];

const FIELD = { 1: 'status', 2: 'assignee_id', 3: 'assigned_by_id', 4: 'priority', 5: 'due_date', 6: 'created_at', 7: 'depends_on' };
const values = {};
const ctx = {
  meId: 1,
  today: '2026-12-10',
  value: (t, c) => (c.system_key ? t[FIELD[c.id]] ?? null : values[t.id]?.[c.id] ?? null),
  text: (t, c) => String(values[t.id]?.[c.id] ?? ''),
  statusLabel: (t, c) => (c.system_key ? c.labels.find((l) => l.maps_to === t.status) : c.labels.find((l) => l.id === values[t.id]?.[c.id]?.label_id)) || null,
  ownerIds: (t) => t.owners || [],
  personName: (id) => ({ 1: 'Meera', 2: 'Asha', 3: 'Zoya' }[id]),
  progress: (t) => t.pct ?? null,
  files: (t, c) => (values[t.id]?.[c.id] || []).length,
};

const task = (id, fields, cells = {}) => {
  values[id] = Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, v]));
  return { id, title: `t${id}`, status: 'todo', priority: 4, owners: [], business_section_id: 1, ...fields };
};
const A = task(1, {
  title: 'Banana split', status: 'done', is_done: true, priority: 1, owners: [3], assigned_by_id: 1, assigned_by_name: 'Meera',
  due_date: '2026-12-01', created_at: '2026-11-01T10:00:00Z', comment_count: 3, latest_comment: { at: '2026-12-02T00:00:00Z' }, pct: 100,
  department_name: 'Sales',
}, { 10: 'pear', 11: 'a long note here', 12: [1, 2], 13: 50, 14: true, 15: 100, 16: ['a'], 17: { label_id: 8 }, 18: 5 });
const B = task(2, {
  title: 'apple', status: 'in_progress', priority: 3, owners: [2, 1], assigned_by_id: 2, assigned_by_name: 'Asha',
  due_date: '2026-12-10', created_at: '2026-12-05T10:00:00Z', comment_count: 1, latest_comment: { at: '2026-12-09T00:00:00Z' }, pct: 40,
  depends_on: [{ id: 9, is_done: false }], department_name: 'Admin',
}, { 10: 'fig', 11: 'hi', 12: [3], 13: 0, 15: 0, 16: ['b'], 17: { label_id: 7 }, 18: 100 });
const C = task(3, {
  title: 'Cherry', status: 'todo', created_at: '2026-12-08T10:00:00Z',
}, {});
const D = task(4, {
  title: 'Date', status: 'in_review', priority: 2, owners: [2], due_date: '2026-12-25', created_at: '2026-10-01T10:00:00Z',
  depends_on: [{ id: 8, is_done: true }], pct: 70,
}, { 10: 'apple pie', 13: -3, 18: 20 });
const ALL = [A, B, C, D]; // the board's own order

const order = (list) => list.map((t) => 'ABCD'[t.id - 1]).join('');
const by = (column, option, extra) => order(sortItems(ALL, [{ col: String(column.id ?? column), by: option, ...extra }], COLUMNS, ctx));

// [column, option, expected order]
const CASES = [
  ['name', 'az', 'BACD'], ['name', 'za', 'DCAB'], ['name', 'short', 'DBCA'], ['name', 'long', 'ACBD'],
  [TEXT, 'az', 'DBAC'], [TEXT, 'za', 'ABDC'], [TEXT, 'short', 'BADC'], [TEXT, 'long', 'DABC'],
  [OWNER, 'az', 'DBAC'], [OWNER, 'za', 'ABDC'], [OWNER, 'assigned', 'ABDC'], [OWNER, 'unassigned', 'CABD'], [OWNER, 'single', 'ADBC'], [OWNER, 'multiple', 'BADC'],
  [BY, 'az', 'BACD'], [BY, 'za', 'ABCD'], [BY, 'me', 'ABCD'], [BY, 'others', 'BACD'],
  [STATUS, 'todo', 'CBDA'], [STATUS, 'in_progress', 'BCDA'], [STATUS, 'done', 'ACBD'], [STATUS, 'pending', 'DCBA'],
  [STAGE, 'first', 'BACD'], [STAGE, 'last', 'ABCD'], [STAGE, 'empty_first', 'CDAB'],
  [PRIO, 'critical', 'ADBC'], [PRIO, 'lowest', 'BDAC'], [PRIO, 'high', 'ADBC'], [PRIO, 'none', 'CABD'],
  [ENTERED, 'newest', 'CBAD'], [ENTERED, 'oldest', 'DABC'],
  [DUE, 'earliest', 'ABDC'], [DUE, 'latest', 'DBAC'], [DUE, 'overdue', 'ABCD'], [DUE, 'upcoming', 'BDAC'], [DUE, 'today', 'BACD'], [DUE, 'empty_first', 'CABD'],
  [DROP, 'az', 'BACD'], [DROP, 'za', 'ABCD'], [DROP, 'empty_first', 'CDAB'],
  ['v:department', 'az', 'BACD'], ['v:department', 'za', 'ABCD'], ['v:department', 'empty_first', 'CDBA'], ['v:department', 'empty_last', 'BACD'],
  [PROG, 'highest', 'ADBC'], [PROG, 'lowest', 'BDAC'], [PROG, 'done', 'ABCD'], [PROG, 'zero', 'BCAD'],
  [NOTES, 'with', 'ABCD'], [NOTES, 'without', 'CDAB'], [NOTES, 'long', 'ABCD'], [NOTES, 'short', 'BACD'],
  [FILES, 'most', 'ABCD'], [FILES, 'fewest', 'CDBA'], [FILES, 'with', 'ABCD'], [FILES, 'without', 'CDAB'],
  ['comments', 'most', 'ABCD'], ['comments', 'fewest', 'CDBA'], ['comments', 'recent', 'BACD'], ['comments', 'none', 'CDAB'],
  [DEPS, 'blocked', 'BACD'], [DEPS, 'unblocked', 'ACDB'], [DEPS, 'with', 'BDAC'], [DEPS, 'without', 'ACBD'],
  [NUM, 'desc', 'ABDC'], [NUM, 'asc', 'DBAC'], [NUM, 'empty_first', 'CABD'], [NUM, 'empty_last', 'ABDC'],
  [FORMULA, 'desc', 'BDAC'], [FORMULA, 'asc', 'ADBC'],
  [CHECK, 'checked', 'ABCD'], [CHECK, 'unchecked', 'BCDA'],
];

for (const [column, option, expected] of CASES) {
  test(`${column.kind || column} · ${option}`, () => assert.strictEqual(by(column, option), expected));
}

test('every option of every listed type is exercised by a case or the custom tests', () => {
  const tried = new Set(CASES.map(([c, o]) => `${typeOf(c.id ? c : c, ALL, ctx)}:${o}`));
  const skip = new Set(['plain', 'clock', 'links', 'approval']); // covered below
  for (const [type, options] of Object.entries(OPTIONS)) {
    if (skip.has(type)) continue;
    for (const o of options) {
      if (o.id === 'custom') continue;
      // name and text share their list
      assert.ok(tried.has(`${type}:${o.id}`), `${type}:${o.id}`);
    }
  }
});

test('custom status, priority and choice orders', () => {
  assert.strictEqual(by(STATUS, 'custom', { order: ['in_review', 'done'] }), 'DACB');
  assert.strictEqual(by(PRIO, 'custom', { order: ['3', '4', '1', '2'] }), 'BCAD');
  assert.strictEqual(by(DROP, 'custom', { order: ['b', 'a'] }), 'BACD');
  assert.strictEqual(by(STAGE, 'custom', { order: ['8', '7'] }), 'ABCD');
  assert.strictEqual(by({ id: 'v:department' }, 'custom', { order: ['Sales', 'Admin'] }), 'ABCD');
  assert.deepStrictEqual(customValues(DROP, ALL, ctx).map((v) => v.label), ['Zinc', 'Apple']);
});

test('other kinds get fitting options without configuration', () => {
  const expected = {
    email: 'plain', link: 'plain', phone: 'plain', location: 'plain', country: 'plain', hour: 'clock', week: 'due', timeline: 'due',
    rating: 'number', vote: 'number', board_relation: 'links', tags: 'choice', color: 'choice', ai: 'notes', creation_log: 'stamp',
    last_updated: 'stamp', finished_date: 'stamp', auto_number: 'number', approval: 'approval', sprint: 'choice', item_type: 'choice',
    a_kind_added_later: 'plain', button: null, time_tracking: null,
  };
  for (const [kind, type] of Object.entries(expected)) assert.strictEqual(typeOf(col(99, kind)), type, kind);
  assert.deepStrictEqual(optionsFor(col(99, 'button')), []);
  assert.ok(!optionsFor(NUM).some((o) => o.id === 'az'), 'no text options on a number');
  assert.ok(!optionsFor(CHECK).some((o) => o.id === 'desc'), 'no number options on a checkbox');
});

test('clock, links and approval sorts', () => {
  const rows = [{ id: 1 }, { id: 2, approved_at: 'x' }, { id: 3, status: 'in_review' }];
  const cells = { 1: { 20: '14:00', 21: [5] }, 2: { 20: '09:00', 21: [5, 6] } };
  const c2 = { ...ctx, value: (t, c) => cells[t.id]?.[c.id] ?? null };
  const run = (c, o) => sortItems(rows, [{ col: String(c.id), by: o }], [c], c2).map((t) => t.id).join('');
  assert.strictEqual(run(col(20, 'hour'), 'earliest'), '213');
  assert.strictEqual(run(col(20, 'hour'), 'latest'), '123');
  assert.strictEqual(run(col(20, 'hour'), 'empty_first'), '312');
  assert.strictEqual(run(col(21, 'board_relation'), 'most'), '213');
  assert.strictEqual(run(col(21, 'board_relation'), 'without'), '312');
  assert.strictEqual(run(col(22, 'approval'), 'waiting'), '312');
  assert.strictEqual(run(col(22, 'approval'), 'approved'), '213');
});

test('several columns: each later one only breaks the ties before it', () => {
  const rows = [
    { id: 1, priority: 2, due_date: '2026-12-20', status: 'todo' },
    { id: 2, priority: 1, due_date: '2026-12-30', status: 'todo' },
    { id: 3, priority: 2, due_date: '2026-12-12', status: 'todo' },
    { id: 4, priority: 2, due_date: '2026-12-12', status: 'in_progress' },
  ];
  const levels = [{ col: '4', by: 'critical' }, { col: '5', by: 'earliest' }, { col: '1', by: 'in_progress' }];
  assert.deepStrictEqual(sortItems(rows, levels, COLUMNS, ctx).map((t) => t.id), [2, 4, 3, 1]);
  assert.deepStrictEqual(sortItems(rows, [levels[1], levels[0]], COLUMNS, ctx).map((t) => t.id), [3, 4, 1, 2]);
});

test('stable, and the tasks themselves are untouched', () => {
  const before = JSON.stringify(ALL);
  const out = sortItems(ALL, [{ col: '14', by: 'unchecked' }], COLUMNS, ctx);
  assert.strictEqual(order(out), 'BCDA');
  assert.strictEqual(JSON.stringify(ALL), before);
  assert.strictEqual(sortItems(ALL, [], COLUMNS, ctx), ALL);
  assert.strictEqual(order(sortItems(ALL, [{ col: '999', by: 'az' }], COLUMNS, ctx)), 'ABCD'); // a removed column
});

const rows = [
  { id: 1, title: 'b', business_section_id: 1 }, { id: 2, title: 'a', business_section_id: 1 },
  { id: 3, title: 'b', business_section_id: 2 }, { id: 4, title: 'a', business_section_id: 2 },
  { id: 5, title: 'b', business_section_id: null }, { id: 6, title: 'a', business_section_id: 99 },
  { id: 7, title: 'z', parent_id: 3, business_section_id: null }, { id: 8, title: 'y', parent_id: 3, business_section_id: null },
];
const GROUPS = [{ id: 1 }, { id: 2 }];
const inGroup = (list, ids) => list.filter((t) => ids.includes(t.id)).map((t) => t.id);

test('a group with its own sort leaves the others alone', () => {
  const out = sortByGroup(rows, GROUPS, { board: [], groups: { 1: [{ col: 'name', by: 'az' }] } }, COLUMNS, ctx);
  assert.deepStrictEqual(inGroup(out, [1, 2]), [2, 1]);
  assert.deepStrictEqual(inGroup(out, [3, 4]), [3, 4]);
  assert.deepStrictEqual(inGroup(out, [5, 6]), [5, 6]);
  assert.deepStrictEqual(out.map((t) => t.business_section_id).sort(), rows.map((t) => t.business_section_id).sort());
});

test('the board sort is the default, a group can override or clear it, subtasks follow their task’s group', () => {
  const out = sortByGroup(rows, GROUPS, { board: [{ col: 'name', by: 'az' }], groups: { 1: [], none: [{ col: 'name', by: 'za' }] } }, COLUMNS, ctx);
  assert.deepStrictEqual(inGroup(out, [1, 2]), [1, 2]);
  assert.deepStrictEqual(inGroup(out, [3, 4]), [4, 3]);
  assert.deepStrictEqual(inGroup(out, [5, 6]), [5, 6]); // "No group" holds the task of a missing group too
  assert.deepStrictEqual(inGroup(out, [7, 8]), [8, 7]);
});

test('a view saved with the old ascending / descending keeps its order', () => {
  assert.deepStrictEqual(legacyConditions({ column_id: 5, dir: 'desc' }, COLUMNS, ALL, ctx), [{ col: '5', by: 'latest' }]);
  assert.deepStrictEqual(legacyConditions({ column_id: 'name', dir: 'asc' }, COLUMNS, ALL, ctx), [{ col: 'name', by: 'az' }]);
  assert.deepStrictEqual(legacyConditions({ column_id: 1, dir: 'asc' }, COLUMNS, ALL, ctx), [{ col: '1', by: 'asc' }]);
  assert.deepStrictEqual(legacyConditions(null, COLUMNS, ALL, ctx), []);
});

test('fields offered: columns that can be sorted, plus task fields with no column', () => {
  const ids = sortableFields([TEXT, col(30, 'button')], ALL).map((f) => f.id);
  assert.deepStrictEqual(ids, ['name', '10', 'comments', 'v:progress', 'v:description', 'v:department', 'v:dependency']);
  assert.ok(!sortableFields([PROG, DEPS], []).some((f) => ['v:progress', 'v:department', 'v:dependency'].includes(f.id)));
});

test('5,000 tasks sort by three columns quickly', () => {
  const many = Array.from({ length: 5000 }, (_, i) => ({ id: i, title: `task ${(i * 7919) % 5000}`, priority: (i % 4) + 1, due_date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}` }));
  const start = process.hrtime.bigint();
  sortByGroup(many, [], { board: [{ col: '4', by: 'critical' }, { col: '5', by: 'earliest' }, { col: 'name', by: 'az' }], groups: {} }, COLUMNS, ctx);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  assert.ok(ms < 500, `${ms} ms`);
});

test('the built-in Department column sorts by the task\'s department, and replaces the hidden field', () => {
  const dept = { id: 99, kind: 'department', system_key: 'department', title: 'Department' };
  const run = (option) => order(sortItems(ALL, [{ col: '99', by: option }], [...COLUMNS, dept], ctx));
  assert.strictEqual(run('az'), 'BACD');
  assert.strictEqual(run('za'), 'ABCD');
  assert.strictEqual(run('empty_first'), 'CDBA');
  assert.strictEqual(run('empty_last'), 'BACD');
  assert.ok(!sortableFields([dept], ALL).some((f) => f.id === 'v:department'));
});
