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

export const laneFilterText = (key) => LANE_FILTERS.find(([k]) => k === key)?.[1] || '';

/** The test a filter key stands for (null = show everything). */
export function laneFilterFn(key, meId) {
  const today = todayYmd();
  const week = addDays(today, 7);
  const weekAgo = addDays(today, -7);
  const due = (t) => t.due_date || t.deadline_date;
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
