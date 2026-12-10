import { finishedDay } from './model';
import { todayYmd, addDays } from '../../utils/dates';

// Per-group filters, shared by Kanban columns and main-table groups: each one keeps its own filter, so narrowing one
// never changes the others. They are kept on this device, per board.
export const LANE_FILTERS = [
  ['all', 'All tasks'],
  ['mine', 'Mine'],
  ['open', 'Not done'],
  ['late', 'Late'],
  ['week', 'Due this week'],
  ['recent', 'Finished in the last 7 days'],
];

export const laneFilterText = (key) => (String(key || '').startsWith('dept:')
  ? key.slice(key.indexOf('|') + 1)
  : LANE_FILTERS.find(([k]) => k === key)?.[1] || '');

/** [key, label] for each department among these tasks, A to Z, then Unclassified. Empty when none has one. */
export function departmentLaneFilters(tasks) {
  const found = new Map();
  for (const t of tasks) if (t.department_id) found.set(t.department_id, t.department_name || 'Department');
  if (!found.size) return [];
  const list = [...found].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => [`dept:${id}|${name}`, name]);
  return tasks.some((t) => !t.department_id) ? [...list, ['dept:none|Unclassified', 'Unclassified']] : list;
}

/** What a task added under this filter starts with: the department it is narrowed to, if any. */
export function laneFilterFields(key) {
  const found = /^dept:(\d+)\|(.*)$/.exec(String(key || ''));
  return found ? { department_id: Number(found[1]), department_name: found[2] } : undefined;
}

/** The test a filter key stands for (null = show everything). */
export function laneFilterFn(key, meId) {
  const today = todayYmd();
  const week = addDays(today, 7);
  const weekAgo = addDays(today, -7);
  const due = (t) => t.due_date || t.deadline_date;
  if (String(key || '').startsWith('dept:')) {
    const id = key.slice(5, key.indexOf('|'));
    return (t) => String(t.department_id || 'none') === id;
  }
  switch (key) {
    case 'mine': return (t) => t.assignee_id === meId || (t.members || []).some((m) => m.id === meId);
    case 'open': return (t) => !t.is_done;
    case 'late': return (t) => !t.is_done && due(t) && due(t) < today;
    case 'week': return (t) => due(t) && due(t) >= today && due(t) <= week;
    case 'recent': return (t) => { const d = finishedDay(t); return !!d && d >= weekAgo; };
    default: return null;
  }
}

export function loadLaneFilters(storeKey) {
  try { return JSON.parse(window.localStorage.getItem(storeKey) || '{}') || {}; } catch { return {}; }
}
export function saveLaneFilters(storeKey, filters) {
  try { window.localStorage.setItem(storeKey, JSON.stringify(filters)); } catch { /* storage full or blocked */ }
}
