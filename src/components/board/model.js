// Pure helpers for boards (no React): what a cell shows, which status label stands for an item, how built-in
// columns map onto to-do fields, and filtering / grouping. Mirrors the backend's utils/columns.js.

import { PALETTE } from '../../theme/theme';
import { isDarkMode } from '../kit';
import { todayYmd, addDays, parseYmd, toYmd } from '../../utils/dates';
import { isSharedTodo } from '../../utils/todoMeta';
import { ownerIds } from '../../utils/owners';

export const STATUS_KEYS = ['todo', 'in_progress', 'blocked', 'in_review', 'on_hold', 'done'];

// How a built-in column changes its to-do field (see routes/boards.js on the server).
export const SYSTEM_FIELDS = {
  status: 'status',
  person: 'assignee_id',
  date: 'due_date',
  deadline: 'deadline_date',
  timeline: ['start_date', 'due_date'],
  priority: 'priority',
  department: 'department_id',
  estimate: 'duration_minutes',
  labels: 'labels',
  points: 'story_points',
  sprint: 'sprint_id',
  item_type: 'item_type',
  dependency: 'depends_on',
  item_id: 'id',
  created: 'created_at',
  updated: 'updated_at',
  entered: 'created_at',
  finished: 'done_at',
  assigned_by: 'assigned_by_id',
};

/** Built-in columns people can edit straight in the cell (the rest show, and change in the item window). */
export const EDITABLE_SYSTEM = new Set(['status', 'person', 'date', 'deadline', 'timeline', 'priority', 'estimate', 'labels', 'dependency', 'department']);

/** Custom column kinds that can be typed or picked in a cell today. */
export const EDITABLE_KINDS = new Set([
  'status', 'person', 'date', 'timeline', 'dropdown', 'tags', 'text', 'long_text', 'numbers', 'checkbox', 'link',
  'email', 'phone', 'rating', 'progress', 'hour', 'week', 'location', 'country', 'color',
  'files', 'board_relation', 'world_clock', 'ai',
]);

/** Kinds that change in the cell itself (no editor): a tick, stars, a vote. */
export const IN_CELL_KINDS = new Set(['checkbox', 'rating', 'vote']);

export function canEditColumn(column) {
  if (column.pending) return false; // still being created
  return column.system_key ? EDITABLE_SYSTEM.has(column.system_key) : EDITABLE_KINDS.has(column.kind);
}

// In dark mode the light grey ("Not started") turns slate with white text, as on a dark board.
const DARK_GREY = { hex: '#797e93', ink: '#ffffff' };
const swatch = (name) => (isDarkMode() && (name === 'grey' || !PALETTE[name]) ? DARK_GREY : PALETTE[name] || PALETTE.grey);
export const paletteHex = (name) => swatch(name).hex;
export const paletteInk = (name) => swatch(name).ink;

/** What a board calls one of its rows. Boards made before the rename still say "Item"; people say "Task". */
export function itemWordOf(board) {
  const w = board?.board?.item_word || board?.item_word || 'Task';
  return w === 'Item' ? 'Task' : w;
}

/** The earliest and latest date an item list covers on a date or timeline column, for the group summary pill. */
export function dateRange(items, column, values) {
  const days = [];
  for (const it of items) {
    const v = cellValue(it, column, values);
    if (column.kind === 'timeline') {
      const [s, e] = column.system_key ? v : v ? [v.start, v.end] : [null, null];
      if (s) days.push(s);
      if (e) days.push(e);
    } else if (column.kind === 'date') {
      const d = column.system_key ? v : v?.date;
      if (d) days.push(d);
    }
  }
  if (!days.length) return null;
  days.sort();
  return [days[0], days[days.length - 1]];
}

/** The label shown for an item on a status column. */
export function statusLabelOf(item, column, values) {
  const labels = column.labels || [];
  if (column.system_key === 'status') {
    const found = labels.find((l) => l.maps_to === item.status) || { label: STATUS_FALLBACK[item.status] || item.status, color: 'grey', maps_to: item.status };
    // Work a reviewer sent back says so until it is picked up.
    if (!item.is_done && item.rework_state === 'required') return { ...found, label: 'Rework required' };
    if (!item.is_done && item.rework_state === 'rescheduled') return { ...found, label: 'Rescheduled' };
    // Submitted work that must be approved reads "Pending review", whatever the board calls its review stage.
    return item.needs_review && item.status === 'in_review' ? { ...found, label: 'Pending review' } : found;
  }
  const v = values?.[item.id]?.[column.id];
  return v ? labels.find((l) => l.id === v.label_id) || null : null;
}

const PRIORITY_NAMES = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low' };

const STATUS_FALLBACK = {
  todo: 'Not started', in_progress: 'Working on it', blocked: 'Stuck', in_review: 'Pending review', on_hold: 'On hold', done: 'Done',
};

/** The stored value behind a cell: a to-do field for built-in columns, item_values for custom ones. */
export function cellValue(item, column, values) {
  if (column.system_key === 'dependency') {
    // Tasks it waits for, then the people it waits for (a person has no task id; `person` marks them).
    const list = [...(item.depends_on || []), ...(item.waiting_on || []).map((w) => ({ id: `w${w.id}`, title: w.name || 'Someone', person: true }))];
    return list.length ? list : null;
  }
  if (column.system_key) {
    const field = SYSTEM_FIELDS[column.system_key];
    if (Array.isArray(field)) return field.map((f) => item[f] ?? null);
    return item[field] ?? null;
  }
  return values?.[item.id]?.[column.id] ?? null;
}

/** The day (YYYY-MM-DD, the viewer's own calendar) a task was entered, from its created_at. It never changes. */
export const enteredAt = (item) => item?.created_at || item?.updated_at || null; // no creation stamp: the next one we have
export const enteredDay = (item) => (enteredAt(item) ? toYmd(new Date(enteredAt(item))) : null);

/** The day (viewer's own calendar) a finished task was finished, from done_at; null while it is open. */
export const finishedDay = (item) => (item?.is_done && item.done_at ? toYmd(new Date(item.done_at)) : null);
export function finishedTime(item) {
  return item?.done_at ? new Date(item.done_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase() : '';
}

/** "3:42 pm" in the viewer's own time. */
export function enteredTime(item) {
  const at = enteredAt(item);
  return at ? new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase() : '';
}

/** "Mon 24 Nov" (with the year when it is not this year): an absolute day, so a record never reads "Yesterday". */
export function enteredLabel(ymd) {
  const d = parseYmd(ymd);
  if (!d) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** Who the Owner column shows: everyone on a shared to-do (several people, nobody singled out), else the one accountable. */
export function ownerIdsOf(item) {
  if (isSharedTodo(item)) return (item.members || []).map((m) => m.id);
  return ownerIds(item);
}
const personName = (id, item, people) => people.find((p) => p.id === id)?.name || (item.members || []).find((m) => m.id === id)?.name || (id === item.assignee_id ? item.assignee_name : '');

/** Plain text of a cell, for search, sorting and the phone cards. */
export function cellText(item, column, values, people = []) {
  const v = cellValue(item, column, values);
  if (v === null || v === undefined) return '';
  if (column.kind === 'department') return item.department_name || '';
  switch (column.kind) {
    case 'status': return statusLabelOf(item, column, values)?.label || '';
    case 'person': {
      const ids = column.system_key ? ownerIdsOf(item) : v;
      return (ids || []).map((id) => personName(id, item, people)).filter(Boolean).join(', ');
    }
    case 'date': return column.system_key ? v : v.date + (v.time ? ` ${v.time}` : '');
    case 'timeline': return column.system_key ? (v[0] || v[1] ? `${v[0] || '?'} – ${v[1] || '?'}` : '') : `${v.start} – ${v.end}`;
    case 'dropdown': return (v || []).map((id) => (column.settings?.options || []).find((o) => o.id === id)?.label).filter(Boolean).join(', ');
    case 'tags': return (v || []).join(', ');
    case 'link': return v.text || v.url;
    case 'location': return v.address || '';
    case 'checkbox': return v ? 'Yes' : '';
    case 'priority': return v ? `P${v}` : '';
    case 'assigned_by': return item.assigned_by_name || '';
    case 'finished_date': { const d = finishedDay(item); return d ? `${d} ${new Date(item.done_at).toTimeString().slice(0, 5)}` : ''; }
    case 'entered_date': { const d = enteredDay(item); return d ? `${d} ${new Date(enteredAt(item)).toTimeString().slice(0, 5)}` : ''; }
    case 'dependency': return (v || []).map((d) => d.title).join(', ');
    default: return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}

/** Items of one group, top level first with sub-items right after their parent (depth for indenting). */
export function itemsInGroup(items, groupId) {
  const top = items.filter((t) => !t.parent_id && (t.business_section_id || null) === (groupId || null));
  const byParent = new Map();
  for (const t of items) if (t.parent_id) {
    if (!byParent.has(t.parent_id)) byParent.set(t.parent_id, []);
    byParent.get(t.parent_id).push(t);
  }
  return { top, children: byParent };
}

/**
 * The blocks a board shows: one per group, plus "No group" first for items with no group or whose group was
 * archived (an archived group hides itself, never its items).
 */
export function groupBlocks(groups, items, looseName = 'No group') {
  const ids = new Set(groups.map((g) => g.id));
  const homeless = items.map((t) => (!t.parent_id && t.business_section_id && !ids.has(t.business_section_id)
    ? { ...t, business_section_id: null } : t));
  const out = groups.map((g) => ({ group: g, ...itemsInGroup(homeless, g.id) }));
  const loose = itemsInGroup(homeless, null);
  if (loose.top.length) out.unshift({ group: { id: null, name: looseName, color: 'grey' }, ...loose });
  return out;
}

/** Text search across the item name and every visible cell. */
export function matchesSearch(item, query, columns, values, people) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  if (item.title.toLowerCase().includes(q)) return true;
  return columns.some((c) => cellText(item, c, values, people).toLowerCase().includes(q));
}

/** Count of items per status label, for the group summary bar. */
export function statusBreakdown(items, column, values) {
  const out = new Map();
  for (const it of items) {
    const l = statusLabelOf(it, column, values);
    const key = l ? (l.id || l.maps_to) : 'none';
    const cur = out.get(key) || { label: l?.label || '', color: l?.color || 'grey', count: 0 };
    cur.count += 1;
    out.set(key, cur);
  }
  return [...out.values()];
}

/** Sum / average of a numbers column across items (custom or built-in). */
export function numberSummary(items, column, values) {
  const nums = items.map((it) => cellValue(it, column, values)).filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (!nums.length) return null;
  const sum = nums.reduce((a, b) => a + b, 0);
  return column.settings?.summary === 'average' ? sum / nums.length : sum;
}

export function formatNumber(n, settings = {}) {
  if (n === null || n === undefined || n === '') return '';
  const decimals = Number.isInteger(settings.decimals) ? settings.decimals : (Number.isInteger(n) ? 0 : 2);
  const text = Number(n).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  if (!settings.unit) return text;
  if (settings.unit === '%') return `${text}%`;
  return settings.unit_side === 'right' || /^[a-z%]/i.test(settings.unit) ? `${text} ${settings.unit}` : `${settings.unit}${text}`;
}

// ---- Excel-style column filters ------------------------------------------------------------------------
// A filter is { [columnId]: [valueKey, ...] }: an item stays when, for every filtered column, one of its value
// keys is picked. `none` is the empty cell. The same keys feed the Filter panel's lists and their counts.

const NAME_COL = 'name';
export const NAME_FILTER = NAME_COL;

function ymdOf(item, column, values) {
  const v = cellValue(item, column, values);
  if (column.kind === 'timeline') return (column.system_key ? v?.[1] : v?.end) || null;
  if (column.kind === 'date') return (column.system_key ? v : v?.date) || null;
  return null;
}

/** The date buckets a due date can fall in (the Due date filter list). */
export const DATE_BUCKETS = [
  ['overdue', 'Overdue'], ['done_on_time', 'Done on time'], ['done_overdue', 'Done overdue'], ['today', 'Today'],
  ['tomorrow', 'Tomorrow'], ['this_week', 'This week'], ['next_week', 'Next week'], ['this_month', 'This month'],
  ['future', 'Future dates'], ['past', 'Past dates'], ['none', 'Blank'],
];

function dateKeys(item, column, values) {
  const d = ymdOf(item, column, values);
  if (!d) return ['none'];
  const today = todayYmd();
  const keys = [];
  const done = !!item.is_done;
  const doneOn = (item.completed_at || item.done_at || '').slice(0, 10);
  if (!done && d < today) keys.push('overdue');
  if (done && doneOn && doneOn > d) keys.push('done_overdue');
  if (done && (!doneOn || doneOn <= d)) keys.push('done_on_time');
  if (d === today) keys.push('today');
  if (d === addDays(today, 1)) keys.push('tomorrow');
  const dow = (parseYmd(today).getDay() + 6) % 7; // Monday = 0
  const weekStart = addDays(today, -dow);
  if (d >= weekStart && d <= addDays(weekStart, 6)) keys.push('this_week');
  if (d >= addDays(weekStart, 7) && d <= addDays(weekStart, 13)) keys.push('next_week');
  if (d.slice(0, 7) === today.slice(0, 7)) keys.push('this_month');
  keys.push(d > today ? 'future' : d < today ? 'past' : 'today_exact');
  return keys;
}

/** Quick buckets for the day a task was entered, then the day itself (the Entered date filter list). */
export const ENTERED_BUCKETS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['this_week', 'This week'], ['last_week', 'Last week'], ['this_month', 'This month']];

function enteredKeys(item) {
  const d = enteredDay(item);
  if (!d) return [{ key: 'none', label: 'Blank' }];
  const today = todayYmd();
  const weekStart = addDays(today, -((parseYmd(today).getDay() + 6) % 7)); // Monday
  const hit = {
    today: d === today,
    yesterday: d === addDays(today, -1),
    this_week: d >= weekStart && d <= today,
    last_week: d >= addDays(weekStart, -7) && d < weekStart,
    this_month: d.slice(0, 7) === today.slice(0, 7),
  };
  return [
    ...ENTERED_BUCKETS.filter(([k]) => hit[k]).map(([k, label]) => ({ key: `e:${k}`, label })),
    { key: `e:${d}`, label: enteredLabel(d) },
  ];
}

/** One-click ranges for "what was finished when": [key, label]. The range itself comes from finishedRange(). */
export const FINISHED_RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['week', 'This week'], ['lastweek', 'Last week'], ['30d', 'Last 30 days']];

/** { from, to } (inclusive YYYY-MM-DD) for a finished filter: a key above, or { from, to } already. */
export function finishedRange(f) {
  if (!f) return null;
  if (typeof f === 'object') return f.from ? { from: f.from, to: f.to || f.from } : null;
  const today = todayYmd();
  const monday = addDays(today, -((parseYmd(today).getDay() + 6) % 7));
  switch (f) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = addDays(today, -1); return { from: y, to: y }; }
    case '7d': return { from: addDays(today, -6), to: today };
    case 'week': return { from: monday, to: today };
    case 'lastweek': return { from: addDays(monday, -7), to: addDays(monday, -1) };
    case '30d': return { from: addDays(today, -29), to: today };
    default: return null;
  }
}

/** The label of a finished filter, for the chip and the filter count. */
export function finishedLabel(f) {
  if (!f) return '';
  if (typeof f === 'string') return (FINISHED_RANGES.find(([k]) => k === f) || [f, f])[1];
  return f.to && f.to !== f.from ? `${enteredLabel(f.from)} to ${enteredLabel(f.to)}` : enteredLabel(f.from);
}

function finishedKeys(item) {
  const d = finishedDay(item);
  if (!d) return [{ key: 'none', label: 'Not finished' }];
  const today = todayYmd();
  const out = FINISHED_RANGES.filter(([k]) => { const r = finishedRange(k); return d >= r.from && d <= r.to; }).map(([k, label]) => ({ key: `f:${k}`, label }));
  return [...out, { key: `f:${d}`, label: enteredLabel(d) }];
}

/** [{ key, label }] an item has on a column (the name column is `name`). */
export function valueKeysOf(item, column, values, people = []) {
  if (column === NAME_COL) return [{ key: `t:${item.title}`, label: item.title }];
  const v = cellValue(item, column, values);
  const blank = [{ key: 'none', label: 'Blank' }];
  switch (column.kind) {
    case 'status': {
      const l = statusLabelOf(item, column, values);
      return l ? [{ key: `l:${l.id || l.maps_to}`, label: l.label, color: l.color }] : blank;
    }
    case 'person': {
      const ids = column.system_key ? ownerIdsOf(item) : (v || []);
      if (!ids.length) return [{ key: 'none', label: 'Unassigned' }];
      return ids.map((id) => ({ key: `p:${id}`, label: personName(id, item, people) || `User ${id}`, person: id }));
    }
    case 'date': case 'timeline': return dateKeys(item, column, values).map((k) => ({ key: `d:${k}`, label: (DATE_BUCKETS.find((b) => b[0] === k) || [k, k])[1] }));
    case 'entered_date': return enteredKeys(item);
    case 'finished_date': return finishedKeys(item);
    case 'assigned_by': return item.assigned_by_id ? [{ key: `ab:${item.assigned_by_id}`, label: item.assigned_by_name || `User ${item.assigned_by_id}` }] : blank;
    case 'priority': return v ? [{ key: `pr:${v}`, label: PRIORITY_NAMES[v] || `P${v}` }] : blank;
    case 'department': return v ? [{ key: `dp:${v}`, label: item.department_name || 'Department' }] : [{ key: 'none', label: 'Unclassified' }];
    case 'dependency': return (v || []).length ? v.map((d) => ({ key: `t:${d.title}`, label: d.title })) : blank;
    case 'files': return values?.[item.id]?.[column.id]?.length || (v && v.length) ? [{ key: 'has', label: 'Has files' }] : [{ key: 'none', label: 'No files' }];
    case 'checkbox': return [{ key: v ? 'yes' : 'no', label: v ? 'Checked' : 'Unchecked' }];
    default: {
      const t = cellText(item, column, values, people).trim();
      return t ? [{ key: `t:${t.slice(0, 80)}`, label: t.slice(0, 80) }] : blank;
    }
  }
}

/** The list a column's filter shows: every value in use with its count, date buckets in their fixed order. */
export function filterOptions(items, column, values, people = []) {
  const map = new Map();
  for (const it of items) {
    for (const o of valueKeysOf(it, column, values, people)) {
      if (o.key === 'd:today_exact') continue;
      const cur = map.get(o.key) || { ...o, count: 0 };
      cur.count += 1;
      map.set(o.key, cur);
    }
  }
  const out = [...map.values()];
  if (column !== NAME_COL && (column.kind === 'date' || column.kind === 'timeline')) {
    const order = DATE_BUCKETS.map((b) => `d:${b[0]}`);
    out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  } else if (column !== NAME_COL && column.kind === 'entered_date') {
    const buckets = ENTERED_BUCKETS.map((b) => `e:${b[0]}`);
    const rank = (k) => (buckets.includes(k) ? buckets.indexOf(k) : k === 'none' ? 1e6 : 1000);
    out.sort((a, b) => rank(a.key) - rank(b.key) || (rank(a.key) === 1000 ? b.key.localeCompare(a.key) : 0));
  } else if (column !== NAME_COL && column.kind === 'finished_date') {
    const buckets = FINISHED_RANGES.map((b) => `f:${b[0]}`);
    const rank = (k) => (buckets.includes(k) ? buckets.indexOf(k) : k === 'none' ? 1e6 : 1000);
    out.sort((a, b) => rank(a.key) - rank(b.key) || (rank(a.key) === 1000 ? b.key.localeCompare(a.key) : 0));
  } else if (column !== NAME_COL && column.kind === 'priority') {
    out.sort((a, b) => (a.key === 'none') - (b.key === 'none') || a.key.localeCompare(b.key));
  } else if (column !== NAME_COL && column.kind === 'status') {
    const order = (column.labels || []).map((l) => `l:${l.id || l.maps_to}`);
    out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  } else out.sort((a, b) => (a.key === 'none') - (b.key === 'none') || a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  return out;
}

/** Does an item pass every column filter in `cols` ({ columnId | 'name': [keys] })? */
export function passesColumnFilters(item, columns, values, people, cols) {
  for (const [id, keys] of Object.entries(cols || {})) {
    if (!keys?.length) continue;
    const column = id === NAME_COL ? NAME_COL : columns.find((c) => String(c.id) === String(id));
    if (!column) continue;
    const have = valueKeysOf(item, column, values, people).map((o) => o.key);
    if (!keys.some((k) => have.includes(k))) return false;
  }
  return true;
}

/**
 * The board as it stood at the end of a past day: each task takes the status it had then (`statuses` from
 * useStatusOnDay), tasks that did not exist yet are left out, and nothing can be changed (comments only).
 */
export function atEndOfDay(data, statuses) {
  if (!data || !statuses) return data;
  const view = (t) => {
    if (!(t.id in statuses) || statuses[t.id] === null) return null;
    const status = statuses[t.id];
    const done = status === 'done';
    const p = t.permissions || {};
    return {
      ...t, status, is_done: done, done_at: done ? t.done_at : null, rework_state: null,
      permissions: Object.fromEntries(Object.keys(p).map((k) => [k, k === 'can_comment' ? p[k] : false])),
    };
  };
  const list = (items) => (items || []).map(view).filter(Boolean);
  return { ...data, items: list(data.items), handed: data.handed ? list(data.handed) : data.handed };
}
