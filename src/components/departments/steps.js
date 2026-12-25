import { codeOf } from './codes';
// The department tree: a department's tasks with their steps (sub-tasks at any depth, from GET /departments/steps).
// Pure, so the list and the timeline read the same rows.

/** Map parentId -> its steps, in the order they were made (the order of the plan). */
export function childrenMap(steps) {
  const map = new Map();
  for (const s of steps || []) {
    if (!map.has(s.parent_id)) map.set(s.parent_id, []);
    map.get(s.parent_id).push(s);
  }
  for (const list of map.values()) list.sort((a, b) => a.id - b.id);
  return map;
}

export const hasSteps = (item, kids) => !!(kids.get(item.id)?.length || item.subtask_count > 0);

/**
 * The rows on screen: every task, and under each open one its steps, numbered 1, 1.1, 1.1.1.
 * [{ item, depth, num, open, hasKids, addUnder? }]; `withAdd` puts an "add a step" row after an open task's steps.
 */
export function flattenTree(tasks, kids, open, { withAdd = false } = {}) {
  const rows = [];
  const walk = (item, depth, num) => {
    const isOpen = open.has(item.id);
    const raw = kids.get(item.id) || [];
    const own = raw.some((c) => codeOf(c.id)) ? [...raw].sort((a, b) => (codeOf(a.id) || '~').localeCompare(codeOf(b.id) || '~', undefined, { numeric: true })) : raw;
    rows.push({ item, depth, num, open: isOpen, hasKids: hasSteps(item, kids) });
    if (!isOpen) return;
    own.forEach((child, i) => walk(child, depth + 1, `${num}.${i + 1}`));
    if (withAdd && item.can_add_subtask !== false && !item.is_done) rows.push({ addUnder: item, depth: depth + 1, key: `add:${item.id}` });
  };
  tasks.forEach((t, i) => walk(t, 0, String(i + 1)));
  return rows;
}

/** Every id that has steps, for "Open all". */
export function allWithSteps(tasks, kids) {
  const ids = [];
  const walk = (item) => {
    if (!hasSteps(item, kids)) return;
    ids.push(item.id);
    (kids.get(item.id) || []).forEach(walk);
  };
  tasks.forEach(walk);
  return ids;
}

/** A task's own dates: [start, end], or null when it has none. */
export function ownSpan(item) {
  const end = item.due_date || item.start_date;
  if (!end) return null;
  const start = item.start_date && item.start_date <= end ? item.start_date : end;
  return [start, end];
}

/** The dates its steps cover (any depth), for a task that has none of its own: [start, end] or null. */
export function stepsSpan(item, kids) {
  let lo = null;
  let hi = null;
  const walk = (node) => {
    for (const child of kids.get(node.id) || []) {
      const span = ownSpan(child);
      if (span) {
        if (!lo || span[0] < lo) lo = span[0];
        if (!hi || span[1] > hi) hi = span[1];
      }
      walk(child);
    }
  };
  walk(item);
  return lo ? [lo, hi] : null;
}

/** "1 Jan – 20 Jan", "From 3 Feb", "Due 5 Mar" or "No dates". */
export function datesText(item, format) {
  if (item.start_date && item.due_date && item.start_date !== item.due_date) return `${format(item.start_date)} – ${format(item.due_date)}`;
  if (item.due_date) return format(item.due_date);
  if (item.start_date) return `From ${format(item.start_date)}`;
  return 'No dates';
}

/** Whether any step under a task (any depth) is still open. Without the steps loaded, the server's counts decide. */
export function hasOpenSteps(task, kids) {
  const own = kids?.get(task.id);
  if (!own) return (task.subtask_count || 0) - (task.subtask_done_count || 0) > 0;
  const walk = (list, depth) => list.some((s) => !s.is_done || (depth < 10 && walk(kids.get(s.id) || [], depth + 1)));
  return walk(own, 0);
}
