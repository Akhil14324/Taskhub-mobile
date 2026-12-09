// Filters of ONE group of a board (no React). The board's own filters (model.js, BoardToolbar) narrow every group;
// a group filter narrows only the group it belongs to, on top of them. Both reuse the same value keys, so a value
// reads the same in either panel.
//
// A group's filter is { name: 'text', cols: { [fieldId]: [{ key, label, color? }] } }: a task stays when its name
// contains the text and, for every field that has picks, one of its value keys is picked. The picks keep their
// label so the chip still reads right when no task has that value any more.

import { cellValue, valueKeysOf, filterOptions, enteredLabel, itemWordOf } from './model';
import { progressOf } from '../../utils/progress';
import { toYmd } from '../../utils/dates';

export const EMPTY_GROUP_FILTER = Object.freeze({ name: '', cols: {} });

// Built-in columns the core fields stand for, so the same field shows up whether or not the board has the column.
const CORE_KEYS = new Set(['person', 'assigned_by', 'status', 'priority', 'entered', 'date', 'labels']);
// Kinds with nothing to filter on (a button, a timer, a number that is different on every task).
const SKIPPED_KINDS = new Set(['button', 'time_tracking', 'auto_number']);

const ITEM_TYPES = { task: 'Task', feature: 'Feature', bug: 'Bug' };
const blank = (label = 'Blank') => [{ key: 'none', label }];

/**
 * The fields a group can be filtered by, in the order the panel lists them: the named ones first (task name, owner,
 * assigned by, status, priority, entered date, due date, department, labels, completed / pending), then every other
 * column of the board that can be filtered. A column added to the board later shows up here by itself.
 * `{ id, title, text?, col?, special? }`: `col` is the (possibly built-in) column the keys are read from.
 */
export function groupFilterFields(board, groupId, { departments = true } = {}) {
  const columns = (board.columns || []).filter((c) => !c.pending);
  const sys = (key, fallback) => columns.find((c) => c.system_key === key) || fallback;
  const core = [
    { id: 'name', title: itemWordOf(board), text: true },
    { id: 'owner', title: 'Owner', col: sys('person', { id: 'owner', kind: 'person', system_key: 'person', title: 'Owner' }) },
    { id: 'assigned_by', title: 'Assigned by', col: sys('assigned_by', { id: 'assigned_by', kind: 'assigned_by', system_key: 'assigned_by', title: 'Assigned by' }) },
    { id: 'status', title: 'Status', col: sys('status', { id: 'status', kind: 'status', system_key: 'status', title: 'Status', labels: [] }) },
    { id: 'priority', title: 'Priority', col: sys('priority', { id: 'priority', kind: 'priority', system_key: 'priority', title: 'Priority' }) },
    { id: 'entered', title: 'Entered date', col: sys('entered', { id: 'entered', kind: 'entered_date', system_key: 'entered', title: 'Entered date' }) },
    { id: 'due', title: 'Due date', col: sys('date', { id: 'due', kind: 'date', system_key: 'date', title: 'Due date' }) },
    ...(departments ? [{ id: 'department', title: 'Department', special: 'department' }] : []),
    { id: 'labels', title: 'Labels', col: sys('labels', { id: 'labels', kind: 'tags', system_key: 'labels', title: 'Labels' }) },
    { id: 'completion', title: 'Completed / pending', special: 'completion' },
  ];
  const rest = columns
    // A column made for another group is not on this group's table.
    .filter((c) => (!c.group_id || c.group_id === groupId) && !(c.system_key && CORE_KEYS.has(c.system_key)) && !SKIPPED_KINDS.has(c.kind))
    .map((c) => ({ id: `c:${c.id}`, title: c.title, col: c }));
  return [...core, ...rest];
}

/** [{ key, label, color? }] one task has on one field. */
export function groupKeysOf(item, field, ctx) {
  const { values, people, depOf, linked, items } = ctx;
  if (field.special === 'completion') return item.is_done ? [{ key: 'done', label: 'Completed' }] : [{ key: 'pending', label: 'Pending' }];
  if (field.special === 'department') {
    const d = depOf ? depOf(item) : null;
    return d ? [{ key: `dp:${d.toLowerCase()}`, label: d }] : blank('Unclassified');
  }
  const column = field.col;
  const v = cellValue(item, column, values);
  switch (column.kind) {
    // One key per label / tag / option, not one for the whole combination (the board filter keys the joined text).
    case 'tags': return (v || []).length ? v.map((t) => ({ key: `tg:${t}`, label: t })) : blank('No labels');
    case 'dropdown': {
      const options = column.settings?.options || [];
      const have = (v || []).map((id) => options.find((o) => o.id === id)).filter(Boolean);
      return have.length ? have.map((o) => ({ key: `o:${o.id}`, label: o.label, color: o.color })) : blank();
    }
    case 'mirror': {
      const parts = (Array.isArray(v) ? v : []).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean);
      return parts.length ? [...new Set(parts)].map((x) => ({ key: `t:${x.slice(0, 80)}`, label: x.slice(0, 80) })) : blank();
    }
    case 'board_relation': {
      const titles = (v || []).map((id) => linked?.[id]?.title).filter(Boolean);
      return titles.length ? titles.map((t) => ({ key: `t:${t}`, label: t })) : blank();
    }
    case 'vote': return (v || []).length ? [{ key: 'has', label: 'Has votes' }] : [{ key: 'none', label: 'No votes' }];
    case 'approval': return item.status === 'in_review' ? [{ key: 'ap:wait', label: 'Waiting' }] : item.approved_at ? [{ key: 'ap:ok', label: 'Approved' }] : blank();
    case 'item_type': return ITEM_TYPES[item.item_type] ? [{ key: `it:${item.item_type}`, label: ITEM_TYPES[item.item_type] }] : blank();
    case 'sprint': return item.sprint_name ? [{ key: `t:${item.sprint_name}`, label: item.sprint_name }] : blank('No sprint');
    case 'creation_log': case 'last_updated': {
      const day = v ? toYmd(new Date(v)) : null;
      return day ? [{ key: `dy:${day}`, label: enteredLabel(day) }] : blank();
    }
    case 'formula': return v === null || v === undefined || v === '' || (typeof v === 'object' && v.error) ? blank() : [{ key: `t:${String(v).slice(0, 80)}`, label: String(v).slice(0, 80) }];
    case 'rating': return v ? [{ key: `t:${v}`, label: `${v} ${v === 1 ? 'star' : 'stars'}` }] : blank('No rating');
    case 'progress': {
      const typed = v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
      const pct = typed !== null ? typed : (progressOf(item, items || [])?.pct ?? null);
      return pct === null ? blank() : [{ key: `t:${Math.round(pct)}%`, label: `${Math.round(pct)}%` }];
    }
    default: return valueKeysOf(item, column, values, people);
  }
}

/** A group's filter with only the picks of fields that still exist (a deleted column no longer counts). */
export function liveFilter(filter, fields) {
  const ids = new Set(fields.filter((f) => !f.text).map((f) => f.id));
  const cols = {};
  for (const [id, picks] of Object.entries(filter?.cols || {})) if (ids.has(id) && picks?.length) cols[id] = picks;
  return { name: String(filter?.name || '').trim(), cols };
}

/** How many filters are on: the name text counts one, and so does each field with picks. */
export function activeCount(filter, fields) {
  const f = liveFilter(filter, fields);
  return (f.name ? 1 : 0) + Object.keys(f.cols).length;
}

/** The task's own checks; `ctx` as in groupKeysOf. */
export function passesGroupFilter(item, filter, fields, ctx) {
  const f = liveFilter(filter, fields);
  if (f.name && !String(item.title || '').toLowerCase().includes(f.name.toLowerCase())) return false;
  for (const field of fields) {
    const picks = f.cols[field.id];
    if (!picks) continue;
    const have = groupKeysOf(item, field, ctx).map((o) => o.key);
    if (!picks.some((p) => have.includes(p.key))) return false;
  }
  return true;
}

/** The checklist of one field: every value in use with its count, then picks no task has now (count 0). */
export function groupOptions(items, field, ctx, picks = []) {
  const keysOf = (item) => groupKeysOf(item, field, ctx);
  let out;
  if (field.special) {
    const map = new Map();
    for (const it of items) for (const o of keysOf(it)) map.set(o.key, { ...(map.get(o.key) || { ...o, count: 0 }), count: (map.get(o.key)?.count || 0) + 1 });
    out = [...map.values()];
    if (field.special === 'completion') out.sort((a, b) => (a.key === 'pending' ? -1 : 1) - (b.key === 'pending' ? -1 : 1));
    else out.sort((a, b) => (a.key === 'none') - (b.key === 'none') || a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  } else out = filterOptions(items, field.col, ctx.values, ctx.people, (it) => keysOf(it));
  const have = new Set(out.map((o) => o.key));
  return [...out, ...picks.filter((p) => !have.has(p.key)).map((p) => ({ ...p, count: 0 }))];
}

/** What the chips show: [{ id, title, text }] one per filter that is on. */
export function activeChips(filter, fields) {
  const f = liveFilter(filter, fields);
  const out = [];
  if (f.name) out.push({ id: 'name', title: fields.find((x) => x.id === 'name')?.title || 'Name', text: `contains "${f.name}"` });
  for (const field of fields) if (f.cols[field.id]) out.push({ id: field.id, title: field.title, text: f.cols[field.id].map((p) => p.label).join(', ') });
  return out;
}
