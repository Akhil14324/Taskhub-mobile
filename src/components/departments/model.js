// The Departments screen's filtering and ordering. The tasks come from GET /api/departments/tasks, which only ever
// returns what the person may see.
import { addDays } from '../../utils/dates';
import { readiness } from '../../utils/workflow';

export const STATUS_LOOK = {
  todo: ['Not started', 'grey'], in_progress: ['Working on it', 'orange'], blocked: ['Stuck', 'red'],
  in_review: ['Pending review', 'blue'], on_hold: ['On hold', 'purple'], done: ['Done', 'green'],
};
export const PRIORITY_NAMES = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low' };

// 'waiting' and 'ready' are readiness (what the task waits for), not a stage: see utils/workflow.js.
export const STATUS_OPTIONS = [['all', 'Any status'], ['open', 'Not done'], ['waiting', 'Blocked (waiting on others)'], ['ready', 'Ready to start'], ...Object.entries(STATUS_LOOK).map(([k, [label]]) => [k, label])];
export const PRIORITY_OPTIONS = [['all', 'Any priority'], ...Object.entries(PRIORITY_NAMES)];
export const DUE_OPTIONS = [['any', 'Any due date'], ['overdue', 'Overdue'], ['today', 'Due today'], ['week', 'Due in the next 7 days'], ['month', 'Due this month'], ['none', 'No due date']];
export const EMPTY_FILTERS = { business: 'all', department: 'all', owner: 'all', status: 'all', priority: 'all', due: 'any' };

export const statusOf = (task) => (task.is_done ? 'done' : task.status || 'todo');
export const isOverdue = (task, today) => !task.is_done && !!task.due_date && task.due_date < today;
export const ownersOfTask = (task) => (task.owners?.length ? task.owners : task.assignee_id ? [{ id: task.assignee_id, name: task.assignee_name }] : []);
const same = (name) => String(name).trim().toLowerCase();

/** Every filter except business and department, which decide what the list shows rather than which tasks count. */
export function filterTasks(tasks, filters, today) {
  const week = addDays(today, 7);
  return tasks.filter((t) => {
    if (filters.owner !== 'all') {
      const ids = ownersOfTask(t).map((o) => String(o.id));
      if (filters.owner === 'none' ? ids.length : !ids.includes(filters.owner)) return false;
    }
    if (filters.status === 'open') { if (t.is_done) return false; }
    else if (filters.status === 'waiting') { if (readiness(t) !== 'blocked') return false; }
    else if (filters.status === 'ready') { if (readiness(t) !== 'ready') return false; }
    else if (filters.status !== 'all' && statusOf(t) !== filters.status) return false;
    if (filters.priority !== 'all' && String(t.priority || 4) !== filters.priority) return false;
    const due = t.due_date;
    if (filters.due === 'overdue') return isOverdue(t, today);
    if (filters.due === 'today') return due === today;
    if (filters.due === 'week') return !!due && due >= today && due <= week;
    if (filters.due === 'month') return !!due && due.slice(0, 7) === today.slice(0, 7);
    if (filters.due === 'none') return !due;
    return true;
  });
}

/** The businesses this person has something to do with. */
export const myBusinesses = (structure, tasks) => (structure?.businesses || []).filter((b) => structure.can_admin || b.mine || b.can_manage || tasks.some((t) => t.business_id === b.id));

/**
 * [{ business, rows: [{ id, name, count }] }]: each business's departments A to Z, with Unclassified (id null) last or
 * first. `counted` are the tasks left after the other filters.
 */
export function departmentList(structure, tasks, counted, filters, unclassifiedFirst) {
  return myBusinesses(structure, tasks)
    .filter((b) => filters.business === 'all' || String(b.id) === filters.business)
    .map((business) => {
      const own = counted.filter((t) => t.business_id === business.id);
      const rows = [...business.departments]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => ({ id: d.id, name: d.name, site_name: d.site_name, count: own.filter((t) => t.department_id === d.id).length }));
      const known = new Set(business.departments.map((d) => d.id));
      const loose = { id: null, name: 'Unclassified', count: own.filter((t) => !known.has(t.department_id)).length };
      const all = unclassifiedFirst ? [loose, ...rows] : [...rows, loose];
      return { business, rows: all.filter((r) => filters.department === 'all' || (r.id === null ? filters.department === 'none' : same(r.name) === filters.department)) };
    });
}

export const tasksIn = (structure, counted, businessId, departmentId) => {
  const known = new Set((structure?.businesses.find((b) => b.id === businessId)?.departments || []).map((d) => d.id));
  return counted.filter((t) => t.business_id === businessId && (departmentId ? t.department_id === departmentId : !known.has(t.department_id)));
};

/** Open work first, then by due date and priority. */
export const sortTasks = (tasks) => [...tasks].sort((a, b) => Number(a.is_done) - Number(b.is_done)
  || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || (a.priority || 4) - (b.priority || 4) || b.id - a.id);

/** Department names for the filter: one entry per name, whichever business it belongs to. */
export function departmentOptions(structure, business) {
  const names = new Map();
  for (const b of structure?.businesses || []) {
    if (business !== 'all' && String(b.id) !== business) continue;
    for (const d of b.departments) if (!names.has(same(d.name))) names.set(same(d.name), d.name);
  }
  return [['all', 'All departments'], ...[...names.entries()].sort((a, b) => a[1].localeCompare(b[1])), ['none', 'Unclassified']];
}

export function ownerOptions(tasks) {
  const people = new Map();
  for (const t of tasks) for (const o of ownersOfTask(t)) people.set(String(o.id), o.name);
  return [['all', 'Any owner'], ...[...people.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), ['none', 'No owner']];
}

// The Excel export: counts per department, and each person's share of them.
const REPORT_COLUMNS = [['total', 'Total'], ['completed', 'Completed'], ['pending', 'Pending'], ['progress', 'In progress'], ['review', 'Under review'], ['overdue', 'Overdue'], ['percent', 'Done %']];

/** Pending = not started or on hold; In progress includes stuck work. */
function countsOf(tasks, today) {
  const c = { total: tasks.length, completed: 0, pending: 0, progress: 0, review: 0, overdue: 0 };
  for (const t of tasks) {
    const s = statusOf(t);
    c[s === 'done' ? 'completed' : s === 'in_review' ? 'review' : s === 'in_progress' || s === 'blocked' ? 'progress' : 'pending'] += 1;
    if (isOverdue(t, today)) c.overdue += 1;
  }
  c.percent = c.total ? `${Math.round((c.completed / c.total) * 100)}%` : '';
  return c;
}

function byEmployee(tasks, today) {
  const people = new Map();
  for (const t of tasks) {
    const key = t.assignee_id || 0;
    if (!people.has(key)) people.set(key, { name: t.assignee_name || 'Nobody assigned', tasks: [] });
    people.get(key).tasks.push(t);
  }
  return [...people.values()].map((p) => ({ name: p.name, ...countsOf(p.tasks, today) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** Sheets for utils/xlsxWrite.js, of what the list shows: `list` from departmentList, `counted` the filtered tasks. */
export function reportSheets(structure, list, counted, today) {
  const cells = (c) => REPORT_COLUMNS.map(([k]) => c[k]);
  const departments = [['Business', 'Department', ...REPORT_COLUMNS.map(([, l]) => l)]];
  const employees = [['Business', 'Department', 'Employee', ...REPORT_COLUMNS.map(([, l]) => l)]];
  for (const { business, rows } of list) {
    const own = rows.map((r) => ({ name: r.site_name ? `${r.name} · ${r.site_name}` : r.name, tasks: tasksIn(structure, counted, business.id, r.id) }));
    departments.push([business.name, 'All departments', ...cells(countsOf(own.flatMap((d) => d.tasks), today))]);
    for (const d of own) {
      departments.push([business.name, d.name, ...cells(countsOf(d.tasks, today))]);
      for (const p of byEmployee(d.tasks, today)) employees.push([business.name, d.name, p.name, ...cells(p)]);
    }
  }
  return [
    { name: 'Departments', rows: departments, widths: [170, 210, 70, 90, 80, 90, 100, 70, 70] },
    { name: 'Employees', rows: employees, widths: [170, 210, 160, 70, 90, 80, 90, 100, 70, 70] },
  ];
}
