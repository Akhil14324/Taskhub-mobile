// Column-specific sorting for board tables. Pure and import-free: the things that know how a cell reads (model.js)
// are handed in as `ctx`, so a new column kind only needs a line in typeOf().
//
// A condition is { col, by, order? }: `col` is 'name', 'comments', a virtual field ('v:…') or a board column's id as
// text; `by` is an option id of that column's type; `order` is the person's own value order when by === 'custom'.
// A list of conditions sorts by the first, then the second for ties, and so on. Ties after the last one keep the
// board's own order (the sort is stable), and nothing here ever changes a task.
//
// ctx = { values, meId, today ('YYYY-MM-DD'), value(item, column), text(item, column), statusLabel(item, column),
//         ownerIds(item), personName(id, item), progress(item) -> 0..100 | null, files(item, column) -> count }

export const NAME_FIELD = 'name';
export const COMMENTS_FIELD = 'comments';
export const MAX_LEVELS = 8;

const opt = (id, label) => ({ id, label });
const AZ = [opt('az', 'A to Z'), opt('za', 'Z to A')];
const LENGTHS = [opt('short', 'Shortest to longest'), opt('long', 'Longest to shortest')];
const CUSTOM = (label) => opt('custom', label);

/** The options of each data type, in the order the menu lists them. */
export const OPTIONS = {
  name: [...AZ, ...LENGTHS],
  text: [...AZ, ...LENGTHS],
  plain: AZ,
  person: [
    opt('az', 'Owner name A to Z'), opt('za', 'Owner name Z to A'), opt('assigned', 'Assigned tasks first'),
    opt('unassigned', 'Unassigned tasks first'), opt('single', 'Single owner first'), opt('multiple', 'Multiple owners first'),
  ],
  assigned_by: [opt('az', 'Name A to Z'), opt('za', 'Name Z to A'), opt('me', 'Assigned by me first'), opt('others', 'Assigned by others first')],
  status: [
    opt('todo', 'Not started first'), opt('in_progress', 'In progress first'), opt('done', 'Completed first'),
    opt('pending', 'Pending first'), CUSTOM('Custom status order'),
  ],
  labels: [opt('first', 'Label order'), opt('last', 'Reverse label order'), CUSTOM('Custom status order'), opt('empty_first', 'Blank first')],
  priority: [
    opt('critical', 'Critical to Low'), opt('lowest', 'Low to Critical'), opt('high', 'High priority first'),
    opt('none', 'No priority first'), CUSTOM('Custom priority order'),
  ],
  due: [
    opt('earliest', 'Earliest first'), opt('latest', 'Latest first'), opt('overdue', 'Overdue first'),
    opt('upcoming', 'Upcoming first'), opt('today', 'Today first'), opt('empty_first', 'No due date first'),
  ],
  stamp: [opt('newest', 'Newest first'), opt('oldest', 'Oldest first')],
  clock: [opt('earliest', 'Earliest first'), opt('latest', 'Latest first'), opt('empty_first', 'Blank first')],
  choice: [...AZ, CUSTOM('Custom order'), opt('empty_first', 'Blank first')],
  department: [...AZ, CUSTOM('Custom order'), opt('empty_first', 'Unclassified first'), opt('empty_last', 'Unclassified last')],
  progress: [opt('highest', 'Highest completion first'), opt('lowest', 'Lowest completion first'), opt('done', 'Completed first'), opt('zero', 'Zero progress first')],
  notes: [opt('with', 'With content first'), opt('without', 'Without content first'), opt('long', 'Longest first'), opt('short', 'Shortest first')],
  files: [opt('most', 'Most attachments first'), opt('fewest', 'Fewest attachments first'), opt('with', 'With attachments first'), opt('without', 'Without attachments first')],
  comments: [opt('most', 'Most comments first'), opt('fewest', 'Fewest comments first'), opt('recent', 'Recently updated first'), opt('none', 'No comments first')],
  dependency: [opt('blocked', 'Blocked tasks first'), opt('unblocked', 'Unblocked tasks first'), opt('with', 'Tasks with dependencies first'), opt('without', 'Tasks without dependencies first')],
  number: [opt('desc', 'Highest to lowest'), opt('asc', 'Lowest to highest'), opt('empty_first', 'Empty values first'), opt('empty_last', 'Empty values last')],
  links: [opt('most', 'Most links first'), opt('fewest', 'Fewest links first'), opt('with', 'With links first'), opt('without', 'Without links first')],
  checkbox: [opt('checked', 'Checked first'), opt('unchecked', 'Unchecked first')],
  approval: [opt('waiting', 'Waiting for approval first'), opt('approved', 'Approved first')],
};

const BY_KIND = {
  department: 'department', person: 'person', assigned_by: 'assigned_by', priority: 'priority', dependency: 'dependency',
  date: 'due', timeline: 'due', week: 'due',
  entered_date: 'stamp', creation_log: 'stamp', last_updated: 'stamp', finished_date: 'stamp',
  hour: 'clock', text: 'text', long_text: 'notes', ai: 'notes',
  link: 'plain', email: 'plain', phone: 'plain', location: 'plain', country: 'plain', world_clock: 'plain',
  numbers: 'number', rating: 'number', vote: 'number', auto_number: 'number',
  progress: 'progress', files: 'files', board_relation: 'links', checkbox: 'checkbox', approval: 'approval',
  dropdown: 'choice', tags: 'choice', color: 'choice', sprint: 'choice', item_type: 'choice',
};
const UNSORTABLE = new Set(['button', 'time_tracking']);

/** Fields of a task that can be sorted by even when the board shows no column for them. */
export const VIRTUAL_FIELDS = [
  { id: 'v:progress', title: 'Subtask progress', type: 'progress', covers: (c) => c.kind === 'progress' },
  { id: 'v:description', title: 'Description', type: 'notes', covers: () => false },
  { id: 'v:department', title: 'Department', type: 'department', covers: (c) => c.kind === 'department' },
  { id: 'v:dependency', title: 'Dependencies', type: 'dependency', covers: (c) => c.kind === 'dependency' },
];

const filled = (v) => v !== null && v !== undefined && v !== '';
const numberLike = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * The data type of a column, from its kind. A formula or mirrored column has no fixed type, so it is read from what
 * is in it: all numbers sort as numbers, anything else as text. Returns null for a column that cannot be sorted.
 */
export function typeOf(column, items = [], ctx = null) {
  if (column === NAME_FIELD) return 'name';
  if (column === COMMENTS_FIELD) return 'comments';
  const virtual = typeof column === 'string' && VIRTUAL_FIELDS.find((f) => f.id === column);
  if (virtual) return virtual.type;
  if (!column || UNSORTABLE.has(column.kind)) return null;
  if (column.system_key === 'dependency') return 'dependency';
  if (column.kind === 'status') return column.system_key === 'status' ? 'status' : 'labels';
  if (column.kind === 'formula' || column.kind === 'mirror') {
    if (!ctx) return 'plain';
    let seen = false;
    for (const it of items) {
      const parts = [ctx.value(it, column)].flat();
      for (const v of parts) {
        if (!filled(v) || (typeof v === 'object' && v.error)) continue;
        if (!numberLike(v)) return 'plain';
        seen = true;
      }
    }
    return seen ? 'number' : 'plain';
  }
  return BY_KIND[column.kind] || 'plain';
}

/** The column behind a condition's `col`, or null when it is gone. */
export function fieldOf(col, columns) {
  if (col === NAME_FIELD || col === COMMENTS_FIELD || VIRTUAL_FIELDS.some((f) => f.id === col)) return col;
  return columns.find((c) => String(c.id) === String(col)) || null;
}

/** Everything that can be sorted on a board: [{ id, title }] */
export function sortableFields(columns, items, nameTitle = 'Task') {
  const out = [{ id: NAME_FIELD, title: nameTitle }];
  for (const c of columns) if (!c.pending && typeOf(c)) out.push({ id: String(c.id), title: c.title });
  out.push({ id: COMMENTS_FIELD, title: 'Comments' });
  for (const f of VIRTUAL_FIELDS) {
    if (columns.some(f.covers)) continue;
    if (f.id === 'v:department' && !items.some((t) => t.department_name)) continue;
    out.push({ id: f.id, title: f.title });
  }
  return out;
}

/** The options of a column. A condition saved before this existed ('asc' / 'desc') is listed so it still reads. */
export function optionsFor(column, items, ctx, current) {
  const type = typeOf(column, items, ctx);
  if (!type) return [];
  const list = OPTIONS[type];
  if ((current === 'asc' || current === 'desc') && !list.some((o) => o.id === current)) {
    return [...list, opt(current, current === 'asc' ? 'Ascending' : 'Descending')];
  }
  return list;
}

export const optionLabel = (column, by, items, ctx) => optionsFor(column, items, ctx, by).find((o) => o.id === by)?.label || '';

// What the old single "Ascending / Descending" meant on each type, so a view saved with it keeps its order.
const LEGACY = {
  name: ['az', 'za'], text: ['az', 'za'], plain: ['az', 'za'], person: ['az', 'za'], assigned_by: ['az', 'za'],
  choice: ['az', 'za'], department: ['az', 'za'], number: ['asc', 'desc'], due: ['earliest', 'latest'], stamp: ['oldest', 'newest'],
  clock: ['earliest', 'latest'], priority: ['critical', 'lowest'],
};

/** A view's saved { column_id, dir } as a condition list. */
export function legacyConditions(sort, columns, items, ctx) {
  if (!sort?.column_id) return [];
  const column = fieldOf(String(sort.column_id), columns);
  const type = column && typeOf(column, items, ctx);
  if (!type) return [];
  const at = sort.dir === 'desc' ? 1 : 0;
  return [{ col: String(sort.column_id), by: LEGACY[type]?.[at] || (at ? 'desc' : 'asc') }];
}

/** The values a custom order arranges: [{ key, label, color? }], in the board's own order. */
export function customValues(column, items, ctx) {
  const type = typeOf(column, items, ctx);
  if (type === 'priority') return [{ key: '1', label: 'Urgent' }, { key: '2', label: 'High' }, { key: '3', label: 'Normal' }, { key: '4', label: 'No priority' }];
  if (type === 'status' || type === 'labels') {
    const seen = new Set();
    return (column.labels || [])
      .map((l) => ({ key: String(type === 'status' ? l.maps_to : l.id), label: l.label, color: l.color }))
      .filter((v) => !seen.has(v.key) && seen.add(v.key));
  }
  if (type === 'choice' && column.kind === 'dropdown') return (column.settings?.options || []).map((o) => ({ key: String(o.id), label: o.label, color: o.color }));
  const found = new Map();
  for (const it of items) for (const c of choicesOf(it, column, ctx)) if (!found.has(c.key)) found.set(c.key, c);
  return [...found.values()].sort((a, b) => compareValues(a.label, b.label));
}

/** The custom order to use: what the person arranged, then any value added since. */
export function mergedOrder(saved, values) {
  const known = values.map((v) => v.key);
  const out = (saved || []).filter((k) => known.includes(k));
  return [...out, ...known.filter((k) => !out.includes(k))];
}

const ITEM_TYPES = { task: 'Task', feature: 'Feature', bug: 'Bug' };

/** The picked values of a choice cell: [{ key, label }] */
function choicesOf(item, column, ctx) {
  if (column === 'v:department' || column.kind === 'department') return item.department_name ? [{ key: item.department_name, label: item.department_name }] : [];
  const v = ctx.value(item, column);
  if (column.kind === 'sprint') return v ? [{ key: String(v), label: item.sprint_name || String(v) }] : [];
  if (column.kind === 'item_type') return v ? [{ key: String(v), label: ITEM_TYPES[v] || String(v) }] : [];
  if (!filled(v)) return [];
  const list = Array.isArray(v) ? v : [v];
  if (column.kind === 'dropdown') {
    return list.map((id) => (column.settings?.options || []).find((o) => o.id === id)).filter(Boolean).map((o) => ({ key: String(o.id), label: o.label }));
  }
  return list.map((x) => ({ key: String(x), label: String(x).replace(/_/g, ' ') }));
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
function compareValues(a, b) {
  return typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
}

const time = (v) => { const n = v ? Date.parse(v) : NaN; return Number.isNaN(n) ? null : n; };
const text = (v) => (filled(v) && String(v).trim() ? String(v).trim() : null);
const first = (yes) => (yes ? 0 : 1);

function dueDay(item, column, ctx) {
  const v = ctx.value(item, column);
  if (column.kind === 'timeline') return (column.system_key ? v?.[1] || v?.[0] : v?.end) || null;
  if (column.kind === 'week') return v || null;
  const day = column.system_key ? v : v?.date;
  if (!day) return null;
  const at = column.system_key ? (column.system_key === 'date' ? item.due_time : item.deadline_time) : v.time;
  return at ? `${String(day).slice(0, 10)} ${at}` : String(day).slice(0, 10);
}

export function isBlocked(item) {
  if (item.is_done) return false;
  return item.status === 'blocked' || (item.open_blocker_count || 0) > 0 || (item.waiting_on || []).length > 0
    || (item.depends_on || []).some((d) => !d.is_done);
}

/**
 * For one condition: a function giving a task's sort parts, and each part's direction (1 up, -1 down). A null part
 * (an empty value) always goes last, whichever way the column is sorted.
 */
function keyOf(column, condition, items, ctx) {
  const type = typeOf(column, items, ctx);
  const by = condition.by;
  if (!type) return null;
  const one = (fn, dir = 1) => ({ parts: (it) => [fn(it)], dirs: [dir] });

  switch (type) {
    case 'name':
    case 'text':
    case 'plain': {
      const read = type === 'name' ? (it) => text(it.title)
        : (it) => text(column.kind === 'formula' || column.kind === 'mirror' ? [ctx.value(it, column)].flat().filter((v) => filled(v) && !v?.error).join(', ') : ctx.text(it, column));
      if (by === 'short' || by === 'long') return one((it) => read(it)?.length ?? null, by === 'short' ? 1 : -1);
      return one(read, by === 'za' || by === 'desc' ? -1 : 1);
    }
    case 'person': {
      const ids = (it) => (column.system_key ? ctx.ownerIds(it) : ctx.value(it, column) || []);
      if (by === 'assigned') return one((it) => first(ids(it).length > 0));
      if (by === 'unassigned') return one((it) => first(ids(it).length === 0));
      if (by === 'single') return one((it) => { const n = ids(it).length; return n === 1 ? 0 : n > 1 ? 1 : 2; });
      if (by === 'multiple') return one((it) => { const n = ids(it).length; return n > 1 ? 0 : n === 1 ? 1 : 2; });
      return one((it) => text(ids(it).map((id) => ctx.personName(id, it)).filter(Boolean).join(', ')), by === 'za' || by === 'desc' ? -1 : 1);
    }
    case 'assigned_by': {
      if (by === 'me' || by === 'others') {
        return one((it) => {
          if (!it.assigned_by_id) return 2;
          return (it.assigned_by_id === ctx.meId) === (by === 'me') ? 0 : 1;
        });
      }
      return one((it) => text(it.assigned_by_name), by === 'za' || by === 'desc' ? -1 : 1);
    }
    case 'status': {
      const labels = (column.labels || []).map((l) => l.maps_to);
      const position = (s) => { const i = labels.indexOf(s); return i < 0 ? labels.length : i; };
      if (by === 'custom') {
        const order = mergedOrder(condition.order, customValues(column, items, ctx));
        return one((it) => { const i = order.indexOf(String(it.status)); return i < 0 ? null : i; });
      }
      if (by === 'asc' || by === 'desc') return one((it) => text(ctx.statusLabel(it, column)?.label), by === 'desc' ? -1 : 1);
      const wanted = by === 'pending' ? ['in_review', 'on_hold'] : [by];
      return one((it) => { const i = wanted.indexOf(it.status); return i >= 0 ? i : wanted.length + position(it.status); });
    }
    case 'labels': {
      const order = by === 'custom' ? mergedOrder(condition.order, customValues(column, items, ctx)) : (column.labels || []).map((l) => String(l.id));
      const at = (it) => { const l = ctx.statusLabel(it, column); const i = l ? order.indexOf(String(l.id)) : -1; return i < 0 ? null : i; };
      if (by === 'empty_first') return one((it) => (at(it) === null ? 0 : 1));
      if (by === 'asc' || by === 'desc') return one((it) => text(ctx.statusLabel(it, column)?.label), by === 'desc' ? -1 : 1);
      return one(at, by === 'last' ? -1 : 1);
    }
    case 'priority': {
      // 4 (and nothing) is "no priority": the cell shows it empty.
      const p = (it) => { const v = Number(ctx.value(it, column)); return v >= 1 && v <= 3 ? v : null; };
      if (by === 'high') return one((it) => first(p(it) !== null && p(it) <= 2));
      if (by === 'none') return one((it) => first(p(it) === null));
      if (by === 'custom') {
        const order = mergedOrder(condition.order, customValues(column, items, ctx));
        return one((it) => order.indexOf(String(p(it) ?? 4)));
      }
      return one(p, by === 'lowest' ? -1 : 1);
    }
    case 'due': {
      const day = (it) => dueDay(it, column, ctx);
      const ymd = (it) => day(it)?.slice(0, 10) || null;
      if (by === 'empty_first') return one((it) => first(!day(it)));
      if (by === 'today') return one((it) => first(ymd(it) === ctx.today));
      if (by === 'overdue' || by === 'upcoming') {
        const hit = (it) => {
          const d = ymd(it);
          return !!d && !it.is_done && (by === 'overdue' ? d < ctx.today : d >= ctx.today);
        };
        return { parts: (it) => (hit(it) ? [0, day(it)] : [1, null]), dirs: [1, 1] };
      }
      return one(day, by === 'latest' || by === 'desc' ? -1 : 1);
    }
    case 'stamp': {
      const read = column.kind === 'finished_date' ? (it) => (it.is_done ? time(it.done_at) : null)
        : column.kind === 'last_updated' ? (it) => time(it.updated_at)
        : (it) => time(it.created_at || it.updated_at);
      return one(read, by === 'newest' || by === 'desc' ? -1 : 1);
    }
    case 'clock': {
      const read = (it) => text(ctx.value(it, column));
      if (by === 'empty_first') return one((it) => first(!read(it)));
      return one(read, by === 'latest' || by === 'desc' ? -1 : 1);
    }
    case 'choice':
    case 'department': {
      const picked = (it) => choicesOf(it, column, ctx);
      const named = (it) => text(picked(it).map((c) => c.label).join(', '));
      // Departments stay A to Z on whichever side Unclassified is put.
      if (type === 'department' && (by === 'empty_first' || by === 'empty_last')) {
        return { parts: (it) => [first(by === 'empty_first' ? !picked(it).length : picked(it).length > 0), named(it)], dirs: [1, 1] };
      }
      if (by === 'empty_first') return one((it) => first(!picked(it).length));
      if (by === 'empty_last') return one((it) => first(picked(it).length > 0));
      if (by === 'custom') {
        const order = mergedOrder(condition.order, customValues(column, items, ctx));
        return one((it) => {
          const at = picked(it).map((c) => order.indexOf(c.key)).filter((i) => i >= 0);
          return at.length ? Math.min(...at) : null;
        });
      }
      return one(named, by === 'za' || by === 'desc' ? -1 : 1);
    }
    case 'progress': {
      const read = column === 'v:progress' ? (it) => ctx.progress(it)
        : (it) => {
          const v = ctx.value(it, column);
          return filled(v) && Number.isFinite(Number(v)) ? Number(v) : ctx.progress(it);
        };
      if (by === 'done') return one((it) => first((read(it) ?? 0) >= 100));
      if (by === 'zero') return one((it) => first(!read(it)));
      return one(read, by === 'highest' || by === 'desc' ? -1 : 1);
    }
    case 'notes': {
      const length = (it) => text(column === 'v:description' ? it.notes : ctx.value(it, column))?.length || 0;
      if (by === 'with') return one((it) => first(length(it) > 0));
      if (by === 'without') return one((it) => first(length(it) === 0));
      return one((it) => length(it) || null, by === 'long' || by === 'desc' ? -1 : 1);
    }
    case 'files':
    case 'links':
    case 'comments': {
      const count = type === 'comments' ? (it) => it.comment_count || 0
        : type === 'files' ? (it) => ctx.files(it, column)
        : (it) => (ctx.value(it, column) || []).length;
      if (by === 'recent') return one((it) => time(it.latest_comment?.at), -1);
      if (by === 'with') return one((it) => first(count(it) > 0));
      if (by === 'without' || by === 'none') return one((it) => first(count(it) === 0));
      return one(count, by === 'most' || by === 'desc' ? -1 : 1);
    }
    case 'dependency': {
      const has = (it) => (it.depends_on || []).length + (it.waiting_on || []).length > 0;
      if (by === 'with') return one((it) => first(has(it)));
      if (by === 'without') return one((it) => first(!has(it)));
      return one((it) => first(isBlocked(it) === (by !== 'unblocked')));
    }
    case 'number': {
      const read = (it) => {
        let v = ctx.value(it, column);
        if (column.kind === 'vote') return Array.isArray(v) ? v.length : 0;
        if (Array.isArray(v)) { const nums = v.filter(numberLike); v = nums.length ? nums.reduce((a, b) => a + b, 0) : null; }
        return filled(v) && typeof v !== 'object' && Number.isFinite(Number(v)) ? Number(v) : null;
      };
      if (by === 'empty_first') return one((it) => first(read(it) === null));
      if (by === 'empty_last') return one((it) => first(read(it) !== null));
      return one(read, by === 'desc' ? -1 : 1);
    }
    case 'checkbox': {
      const on = (it) => !!ctx.value(it, column);
      return one((it) => first(on(it) === (by !== 'unchecked')));
    }
    case 'approval': {
      const hit = (it) => (by === 'approved' ? !!it.approved_at && it.status !== 'in_review' : it.status === 'in_review');
      return one((it) => first(hit(it)));
    }
    default:
      return null;
  }
}

/**
 * The items sorted by the conditions, as a new array. `all` is the whole board's items (what a formula's type and a
 * custom order are read from), so one group's rows are ordered the same way as another's.
 */
export function sortItems(items, conditions, columns, ctx, all = items) {
  const keys = [];
  for (const c of conditions || []) {
    const column = fieldOf(c.col, columns);
    const k = column && keyOf(column, c, all, ctx);
    if (k) keys.push(k);
  }
  if (!keys.length || items.length < 2) return items;
  // Each task's parts are worked out once, not at every comparison.
  const rows = items.map((item, at) => ({ item, at, parts: keys.map((k) => k.parts(item)) }));
  rows.sort((a, b) => {
    for (let i = 0; i < keys.length; i += 1) {
      const { dirs } = keys[i];
      for (let j = 0; j < dirs.length; j += 1) {
        const x = a.parts[i][j] ?? null;
        const y = b.parts[i][j] ?? null;
        if (x === null || y === null) {
          if (x === y) continue;
          return x === null ? 1 : -1;
        }
        const d = compareValues(x, y);
        if (d) return d * dirs[j];
      }
    }
    return a.at - b.at;
  });
  return rows.map((r) => r.item);
}

/** The group a task is drawn in, as a preference key: the same rule as model.js groupBlocks(). */
export const groupKey = (id) => (id === null || id === undefined ? 'none' : String(id));

/**
 * What a group is sorted by: its own conditions when it has any saved (an empty list = left unsorted on purpose),
 * otherwise the board's.
 */
export function conditionsFor(sorting, gid) {
  const own = sorting.groups?.[groupKey(gid)];
  return own ?? sorting.board;
}

/**
 * Every group's tasks (and every task's subtasks) in that group's order. Groups are sorted on their own and no task
 * changes group. `sorting` = { board: [...], groups: { gid: [...] } }.
 */
export function sortByGroup(items, groups, sorting, columns, ctx) {
  if (!sorting.board.length && !Object.values(sorting.groups || {}).some((c) => c.length)) return items;
  const known = new Set(groups.map((g) => g.id));
  const byId = new Map(items.map((t) => [t.id, t]));
  const gidOf = (t) => {
    let cur = t;
    for (let i = 0; i < 25 && cur.parent_id && byId.has(cur.parent_id); i += 1) cur = byId.get(cur.parent_id);
    return known.has(cur.business_section_id) ? cur.business_section_id : null;
  };
  const buckets = new Map();
  for (const t of items) {
    const key = groupKey(gidOf(t));
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(t);
  }
  const out = [];
  for (const [key, list] of buckets) out.push(...sortItems(list, conditionsFor(sorting, key), columns, ctx, items));
  return out;
}
