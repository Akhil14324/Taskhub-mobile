// The filter of ONE group of a board. Pure (no React): the fields come from the board's own column definitions, each
// field's conditions from its data type (the same types sortModel.js reads), and the cells are read through `ctx`,
// the same one sorting uses. The board's filters narrow every group first; a group filter narrows only its own group.
//
// A filter is { join: 'and' | 'or', rules: [{ id, col, op, value? }] }: `col` is 'name', 'comments', a virtual field
// ('v:…') or a board column's id as text. Picked values are [{ key, label, color? }] so a chip still reads right when
// no task has that value any more. Nothing here ever changes a task.

import { typeOf, fieldOf, sortableFields, isBlocked, NAME_FIELD, COMMENTS_FIELD } from './sortModel.js';
import { addDays, parseYmd, toYmd } from '../../utils/dates.js';

export const MAX_RULES = 20;
export const EMPTY_FILTER = Object.freeze({ join: 'and', rules: [] });

const op = (id, label, input = null) => ({ id, label, input }); // input: 'text' | 'number' | 'numbers' | 'date' | 'dates' | 'time' | 'pick'
const EMPTINESS = [op('empty', 'is empty'), op('not_empty', 'is not empty')];
const PICKS = [op('any_of', 'is any of', 'pick'), op('none_of', 'is none of', 'pick')];
const TEXT_OPS = [
  op('contains', 'contains', 'text'), op('not_contains', 'does not contain', 'text'), op('equals', 'equals', 'text'),
  op('starts', 'starts with', 'text'), op('ends', 'ends with', 'text'), ...EMPTINESS,
];
const NUMBER_OPS = [op('eq', 'equals', 'number'), op('gt', 'is greater than', 'number'), op('lt', 'is less than', 'number'), op('between', 'is between', 'numbers'), ...EMPTINESS];
const DATE_RANGE = [op('on', 'is on', 'date'), op('before', 'is before', 'date'), op('after', 'is after', 'date'), op('between', 'is between', 'dates')];

export const OPERATORS = {
  name: TEXT_OPS,
  text: TEXT_OPS,
  plain: TEXT_OPS,
  notes: [op('contains', 'contains', 'text'), op('not_contains', 'does not contain', 'text'), ...EMPTINESS],
  person: [op('any_of', 'is any of', 'pick'), op('none_of', 'is none of', 'pick'), op('me', 'assigned to me'), op('unassigned', 'is unassigned'), op('assigned', 'is assigned')],
  assigned_by: [op('any_of', 'is any of', 'pick'), op('me', 'assigned by me'), op('others', 'assigned by others')],
  status: [...PICKS, op('open', 'is not done'), op('done', 'is done')],
  labels: [...PICKS, ...EMPTINESS],
  priority: PICKS,
  department: PICKS,
  choice: [...PICKS, ...EMPTINESS],
  due: [
    op('today', 'is today'), op('tomorrow', 'is tomorrow'), op('this_week', 'is this week'), op('next_week', 'is next week'),
    op('overdue', 'is overdue'), ...DATE_RANGE, ...EMPTINESS,
  ],
  stamp: [op('today', 'is today'), op('yesterday', 'is yesterday'), op('this_week', 'is this week'), op('last_week', 'is last week'), op('last_7', 'is in the last 7 days'), ...DATE_RANGE, ...EMPTINESS],
  clock: [op('equals', 'is at', 'time'), op('before', 'is before', 'time'), op('after', 'is after', 'time'), ...EMPTINESS],
  number: NUMBER_OPS,
  progress: NUMBER_OPS,
  checkbox: [op('checked', 'is checked'), op('unchecked', 'is unchecked')],
  files: [op('with', 'has attachments'), op('without', 'has no attachments')],
  links: [op('contains', 'contains', 'text'), op('with', 'has links'), op('without', 'has no links')],
  comments: [op('with', 'has comments'), op('without', 'has no comments')],
  dependency: [op('blocked', 'is blocked'), op('unblocked', 'is not blocked'), op('with', 'has dependencies'), op('without', 'has no dependencies')],
  approval: [op('waiting', 'is waiting for approval'), op('approved', 'is approved'), op('none', 'has no approval')],
};

/**
 * What one group can be filtered by: [{ id, title, column, type }]. The task name, every column on that group's table
 * (a column made for another group is not), and the task fields no column covers. A column added or renamed on the
 * board shows up here by itself. `columns` must be the ones the server sent this person.
 */
export function filterFields(columns, items, ctx, groupId, nameTitle = 'Task') {
  const mine = columns.filter((c) => !c.pending && (!c.group_id || c.group_id === groupId));
  return sortableFields(mine, items, nameTitle).map(({ id, title }) => {
    const column = fieldOf(id, mine);
    const type = column && typeOf(column, items, ctx);
    return type && OPERATORS[type] ? { id, title, column, type } : null;
  }).filter(Boolean);
}

export const operatorsOf = (field) => OPERATORS[field.type];
export const operatorOf = (field, id) => OPERATORS[field.type].find((o) => o.id === id) || null;

const filled = (v) => v !== null && v !== undefined && v !== '';
const str = (v) => (filled(v) ? String(v).trim() : '');
const ITEM_TYPES = { task: 'Task', feature: 'Feature', bug: 'Bug' };
export const PRIORITY_CHOICES = [{ key: '1', label: 'Critical' }, { key: '2', label: 'High' }, { key: '3', label: 'Medium' }, { key: '4', label: 'Low / no priority' }];
const BLANK = (label = 'Blank') => ({ key: 'none', label });

const personIds = (item, column, ctx) => (column.system_key ? ctx.ownerIds(item) : ctx.value(item, column)) || [];

function textOf(item, field, ctx) {
  const { column, type } = field;
  if (type === 'name') return str(item.title);
  if (column === 'v:description') return str(item.notes);
  if (type === 'notes') return str(ctx.value(item, column));
  if (type === 'links') return (ctx.value(item, column) || []).map((id) => ctx.linked?.[id]?.title).filter(Boolean).join(', ');
  if (column.kind === 'formula' || column.kind === 'mirror') return [ctx.value(item, column)].flat().filter((v) => filled(v) && !v?.error).join(', ');
  return str(ctx.text(item, column));
}

function numberOf(item, field, ctx) {
  const { column, type } = field;
  const num = (v) => (filled(v) && typeof v !== 'object' && Number.isFinite(Number(v)) ? Number(v) : null);
  if (type === 'progress') return (column === 'v:progress' ? null : num(ctx.value(item, column))) ?? ctx.progress(item);
  const v = ctx.value(item, column);
  if (column.kind === 'vote') return Array.isArray(v) ? v.length : 0;
  if (Array.isArray(v)) { const nums = v.filter((x) => typeof x === 'number' && Number.isFinite(x)); return nums.length ? nums.reduce((a, b) => a + b, 0) : null; }
  return num(v);
}

function dayOf(item, field, ctx) {
  const { column, type } = field;
  if (type === 'stamp') {
    const at = column.kind === 'finished_date' ? (item.is_done ? item.done_at : null)
      : column.kind === 'last_updated' ? item.updated_at
      : item.created_at || item.updated_at;
    return at ? toYmd(new Date(at)) : null;
  }
  const v = ctx.value(item, column);
  const day = column.kind === 'timeline' ? (column.system_key ? v?.[1] || v?.[0] : v?.end)
    : column.kind === 'week' || column.system_key ? v : v?.date;
  return day ? String(day).slice(0, 10) : null;
}

/** The values one task has on a pick field: [{ key, label, color? }], never empty. */
export function valuesOf(item, field, ctx) {
  const { column, type } = field;
  switch (type) {
    case 'person': {
      const ids = personIds(item, column, ctx);
      return ids.length ? ids.map((id) => ({ key: String(id), label: ctx.personName(id, item) || `User ${id}` })) : [BLANK('Unassigned')];
    }
    case 'assigned_by':
      return [item.assigned_by_id ? { key: String(item.assigned_by_id), label: item.assigned_by_name || `User ${item.assigned_by_id}` } : BLANK('Nobody')];
    case 'status': {
      const label = ctx.statusLabel(item, column);
      return [{ key: String(item.status), label: label?.label || item.status, color: label?.color }];
    }
    case 'labels': {
      const l = ctx.statusLabel(item, column);
      return [l?.id ? { key: String(l.id), label: l.label, color: l.color } : BLANK()];
    }
    case 'priority': {
      const p = Number(ctx.value(item, column));
      return [PRIORITY_CHOICES[(p >= 1 && p <= 3 ? p : 4) - 1]];
    }
    case 'department':
      return [item.department_id ? { key: String(item.department_id), label: item.department_name || 'Department' } : BLANK('Unclassified')];
    case 'choice': {
      const v = ctx.value(item, column);
      const list = (Array.isArray(v) ? v : [v]).filter(filled);
      if (column.kind === 'dropdown') {
        const have = list.map((id) => (column.settings?.options || []).find((o) => o.id === id)).filter(Boolean);
        return have.length ? have.map((o) => ({ key: String(o.id), label: o.label, color: o.color })) : [BLANK()];
      }
      if (!list.length) return [BLANK()];
      if (column.kind === 'sprint') return [{ key: String(v), label: item.sprint_name || String(v) }];
      if (column.kind === 'item_type') return [{ key: String(v), label: ITEM_TYPES[v] || String(v) }];
      return list.map((x) => ({ key: String(x), label: String(x) }));
    }
    default:
      return [BLANK()];
  }
}

/** The choices a pick condition offers: the column's own configuration first, else what the tasks hold. */
export function choicesFor(field, items, ctx, picked = []) {
  const { column, type } = field;
  const map = new Map();
  const add = (o) => { if (!map.has(o.key)) map.set(o.key, o); };
  const configured = type === 'priority' || type === 'status' || type === 'labels' || column.kind === 'dropdown';
  if (type === 'priority') PRIORITY_CHOICES.forEach(add);
  else if (type === 'status') (column.labels || []).forEach((l) => add({ key: String(l.maps_to), label: l.label, color: l.color }));
  else if (type === 'labels') (column.labels || []).forEach((l) => add({ key: String(l.id), label: l.label, color: l.color }));
  else if (column.kind === 'dropdown') (column.settings?.options || []).forEach((o) => add({ key: String(o.id), label: o.label, color: o.color }));
  if (type === 'person' || type === 'assigned_by') (ctx.people || []).forEach((p) => add({ key: String(p.id), label: p.name }));
  if (type === 'department') (ctx.departments || []).forEach((d) => add({ key: String(d.id), label: d.name }));
  if (!configured) for (const item of items) for (const v of valuesOf(item, field, ctx)) if (v.key !== 'none') add(v);
  // A pick that is not offered any more (nobody has it now) stays listed, so it can be unticked.
  if (!configured) picked.forEach((p) => { if (p.key !== 'none') add(p); });
  const out = [...map.values()];
  if (!configured) out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  if (type === 'department') out.push(BLANK('Unclassified'));
  else if (type === 'labels' || column.kind === 'dropdown') out.push(BLANK());
  return out;
}

/** A condition counts once it has everything it needs; a half-filled row filters nothing. */
export function isComplete(rule, field) {
  const o = field && operatorOf(field, rule.op);
  if (!o) return false;
  const v = rule.value;
  switch (o.input) {
    case 'text': return str(v) !== '';
    case 'time': return str(v) !== '';
    case 'number': return str(v) !== '' && Number.isFinite(Number(v));
    case 'numbers': return Array.isArray(v) && v.length === 2 && v.every((x) => str(x) !== '' && Number.isFinite(Number(x)));
    case 'date': return !!parseYmd(v);
    case 'dates': return Array.isArray(v) && v.length === 2 && v.every((x) => !!parseYmd(x));
    case 'pick': return Array.isArray(v) && v.length > 0;
    default: return true;
  }
}

/** Does a task meet one condition? */
export function matchesRule(item, rule, field, ctx) {
  const { type, column } = field;
  const v = rule.value;
  const id = rule.op;

  if (operatorOf(field, id)?.input === 'pick') {
    const picked = new Set(v.map((p) => p.key));
    const hit = valuesOf(item, field, ctx).some((x) => picked.has(x.key));
    return id === 'none_of' ? !hit : hit;
  }
  switch (type) {
    case 'name': case 'text': case 'plain': case 'notes': case 'links': {
      if (type === 'links' && (id === 'with' || id === 'without')) return ((ctx.value(item, column) || []).length > 0) === (id === 'with');
      const have = textOf(item, field, ctx).toLowerCase();
      if (id === 'empty') return !have;
      if (id === 'not_empty') return !!have;
      const want = str(v).toLowerCase();
      if (id === 'contains') return have.includes(want);
      if (id === 'not_contains') return !have.includes(want);
      if (id === 'equals') return have === want;
      if (id === 'starts') return have.startsWith(want);
      return have.endsWith(want);
    }
    case 'person': {
      const ids = personIds(item, column, ctx);
      if (id === 'me') return ids.includes(ctx.meId);
      return (ids.length > 0) === (id === 'assigned');
    }
    case 'assigned_by':
      return !!item.assigned_by_id && (item.assigned_by_id === ctx.meId) === (id === 'me');
    case 'status': return !!item.is_done === (id === 'done');
    case 'labels': case 'choice': {
      const blank = valuesOf(item, field, ctx)[0].key === 'none';
      return id === 'empty' ? blank : !blank;
    }
    case 'due': case 'stamp': {
      const day = dayOf(item, field, ctx);
      if (id === 'empty') return !day;
      if (id === 'not_empty') return !!day;
      if (!day) return false;
      const { today } = ctx;
      const monday = addDays(today, -((parseYmd(today).getDay() + 6) % 7));
      const within = (a, b) => day >= a && day <= b;
      switch (id) {
        case 'today': return day === today;
        case 'tomorrow': return day === addDays(today, 1);
        case 'yesterday': return day === addDays(today, -1);
        case 'this_week': return within(monday, addDays(monday, 6));
        case 'next_week': return within(addDays(monday, 7), addDays(monday, 13));
        case 'last_week': return within(addDays(monday, -7), addDays(monday, -1));
        case 'last_7': return within(addDays(today, -6), today);
        case 'overdue': return !item.is_done && day < today;
        case 'on': return day === v;
        case 'before': return day < v;
        case 'after': return day > v;
        default: return v[0] <= v[1] ? within(v[0], v[1]) : within(v[1], v[0]);
      }
    }
    case 'clock': {
      const at = str(ctx.value(item, column)).slice(0, 5);
      if (id === 'empty') return !at;
      if (id === 'not_empty') return !!at;
      if (!at) return false;
      return id === 'equals' ? at === v : id === 'before' ? at < v : at > v;
    }
    case 'number': case 'progress': {
      const n = numberOf(item, field, ctx);
      if (id === 'empty') return n === null;
      if (id === 'not_empty') return n !== null;
      if (n === null) return false;
      if (id === 'eq') return n === Number(v);
      if (id === 'gt') return n > Number(v);
      if (id === 'lt') return n < Number(v);
      const [a, b] = v.map(Number).sort((x, y) => x - y);
      return n >= a && n <= b;
    }
    case 'checkbox': return !!ctx.value(item, column) === (id === 'checked');
    case 'files': return (ctx.files(item, column) > 0) === (id === 'with');
    case 'comments': return ((item.comment_count || 0) > 0) === (id === 'with');
    case 'dependency': {
      if (id === 'blocked' || id === 'unblocked') return isBlocked(item) === (id === 'blocked');
      return ((item.depends_on || []).length + (item.waiting_on || []).length > 0) === (id === 'with');
    }
    case 'approval': {
      const state = item.status === 'in_review' ? 'waiting' : item.approved_at ? 'approved' : 'none';
      return state === id;
    }
    default: return true;
  }
}

/**
 * A group's filter also holds `view`: the same object the board's own filters are ({ mine, overdue, week, hide_done,
 * people, assign, done, cols }). These count what is on in it and drop what is off.
 */
export function viewCount(view) {
  if (!view) return 0;
  return ['mine', 'overdue', 'week', 'hide_done', 'assign', 'done'].filter((k) => view[k]).length
    + (view.people?.length ? 1 : 0) + Object.values(view.cols || {}).filter((a) => a?.length).length;
}

export function cleanView(view) {
  const out = {};
  for (const k of ['mine', 'overdue', 'week', 'hide_done', 'assign', 'done']) if (view?.[k]) out[k] = view[k];
  if (view?.people?.length) out.people = view.people;
  const cols = Object.entries(view?.cols || {}).filter(([, a]) => a?.length);
  if (cols.length) out.cols = Object.fromEntries(cols);
  return viewCount(out) ? out : undefined;
}

/** Is there anything here worth keeping? */
export const hasFilter = (filter) => !!(filter?.rules?.length || viewCount(filter?.view));

/** The conditions that are really filtering: complete, on a field this group has. */
export function activeRules(filter, fields) {
  const byId = new Map(fields.map((f) => [f.id, f]));
  return (filter?.rules || []).filter((r) => isComplete(r, byId.get(r.col))).map((r) => ({ rule: r, field: byId.get(r.col) }));
}

/** The tasks that pass, as a new array; the same array when nothing is filtering. */
export function applyFilter(items, filter, fields, ctx) {
  const active = activeRules(filter, fields);
  if (!active.length) return items;
  const test = ({ rule, field }) => (item) => matchesRule(item, rule, field, ctx);
  const tests = active.map(test);
  return items.filter(filter.join === 'or' ? (it) => tests.some((t) => t(it)) : (it) => tests.every((t) => t(it)));
}

/**
 * The filter without what the board no longer has: conditions on a deleted column, and picked values that are no
 * longer among a column's configured labels or options. Returns the same object when nothing went.
 */
export function pruneFilter(filter, columns) {
  const byId = new Map(columns.map((c) => [String(c.id), c]));
  let changed = false;
  const rules = [];
  for (const rule of filter?.rules || []) {
    if (/^\d+$/.test(rule.col)) {
      const column = byId.get(rule.col);
      if (!column) { changed = true; continue; }
      const options = column.kind === 'dropdown' ? (column.settings?.options || []).map((o) => String(o.id))
        : column.kind === 'status' && column.labels?.length ? column.labels.map((l) => String(column.system_key === 'status' ? l.maps_to : l.id))
        : null;
      if (options && Array.isArray(rule.value) && rule.value.some((p) => p?.key && p.key !== 'none' && !options.includes(p.key))) {
        changed = true;
        const value = rule.value.filter((p) => p.key === 'none' || options.includes(p.key));
        if (value.length) rules.push({ ...rule, value });
        continue;
      }
    }
    rules.push(rule);
  }
  let view = filter?.view;
  const gone = Object.keys(view?.cols || {}).filter((id) => /^\d+$/.test(id) && !byId.has(id));
  if (gone.length) {
    changed = true;
    view = cleanView({ ...view, cols: Object.fromEntries(Object.entries(view.cols).filter(([id]) => !gone.includes(id))) });
  }
  return changed ? { ...filter, rules, view } : filter;
}

let made = 0;
export const newRule = (field, opId) => {
  made += 1;
  return { id: `r${Date.now().toString(36)}${made}`, col: field.id, op: opId || OPERATORS[field.type][0].id };
};

/** One-click conditions for the common cases, for whichever of those columns this group has: [{ label, field, op }]. */
export function quickRules(fields) {
  const find = (type, system) => fields.find((f) => f.type === type && f.column?.system_key === system) || fields.find((f) => f.type === type);
  return [
    ['Mine', find('person', 'person'), 'me'],
    ['Not done', find('status', 'status'), 'open'],
    ['Late', find('due', 'date'), 'overdue'],
    ['Due this week', find('due', 'date'), 'this_week'],
  ].filter(([, field]) => field).map(([label, field, opId]) => ({ label, field, op: opId }));
}

/** What a task added to a filtered group starts with: the one department the group is narrowed to, if it is. */
export function newTaskFields(filter, fields) {
  const active = activeRules(filter, fields);
  if (!active.length || (filter.join === 'or' && active.length > 1)) return undefined;
  const hit = active.find(({ rule, field }) => field.type === 'department' && rule.op === 'any_of' && rule.value.length === 1 && rule.value[0].key !== 'none');
  return hit ? { department_id: Number(hit.rule.value[0].key), department_name: hit.rule.value[0].label } : undefined;
}

export { NAME_FIELD, COMMENTS_FIELD };
