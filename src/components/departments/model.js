// The Business & Department Overview's filtering, grouping and counting. The tasks come from
// GET /api/departments/tasks, which only ever returns what the person may see.
import { addDays } from '../../utils/dates';

export const STATUSES = [['pending', 'Pending'], ['progress', 'In progress'], ['review', 'Under review'], ['completed', 'Completed']];
export const STATUS_OPTIONS = [['all', 'Any status'], ...STATUSES, ['overdue', 'Overdue']];
export const PRIORITY_OPTIONS = [['all', 'Any priority'], ['1', 'Critical'], ['2', 'High'], ['3', 'Medium'], ['4', 'Low']];
export const DUE_OPTIONS = [['any', 'Any due date'], ['overdue', 'Overdue'], ['today', 'Due today'], ['week', 'Due in the next 7 days'], ['month', 'Due this month'], ['none', 'No due date']];
export const EMPTY_FILTERS = { business: 'all', department: 'all', employee: 'all', status: 'all', priority: 'all', due: 'any' };

/** Pending = not started or on hold; In progress includes stuck work. */
export function statusKey(task) {
  if (task.is_done) return 'completed';
  if (task.status === 'in_review') return 'review';
  return task.status === 'in_progress' || task.status === 'blocked' ? 'progress' : 'pending';
}

export const isOverdue = (task, today) => !task.is_done && !!task.due_date && task.due_date < today;

const departmentsById = (structure) => new Map((structure?.businesses || []).flatMap((b) => b.departments.map((d) => [d.id, d])));
const same = (name) => String(name).trim().toLowerCase();

export function filterTasks(tasks, filters, structure, today) {
  const departments = departmentsById(structure);
  const week = addDays(today, 7);
  return tasks.filter((t) => {
    if (filters.business !== 'all' && String(t.business_id || 'none') !== filters.business) return false;
    if (filters.department !== 'all') {
      const name = departments.get(t.department_id)?.name;
      if (filters.department === 'none' ? !!name : !name || same(name) !== filters.department) return false;
    }
    if (filters.employee !== 'all' && String(t.assignee_id || 'none') !== filters.employee) return false;
    if (filters.status === 'overdue') { if (!isOverdue(t, today)) return false; } else if (filters.status !== 'all' && statusKey(t) !== filters.status) return false;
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

export function countsOf(tasks, today) {
  const c = { total: tasks.length, pending: 0, progress: 0, review: 0, completed: 0, overdue: 0 };
  for (const t of tasks) {
    c[statusKey(t)] += 1;
    if (isOverdue(t, today)) c.overdue += 1;
  }
  c.percent = c.total ? Math.round((c.completed / c.total) * 100) : null;
  return c;
}

/** Department names for the filter: one entry per name, whichever business it belongs to. */
export function departmentOptions(structure, business) {
  const names = new Map();
  for (const b of structure?.businesses || []) {
    if (business !== 'all' && String(b.id) !== business) continue;
    for (const d of b.departments) if (!names.has(same(d.name))) names.set(same(d.name), d.name);
  }
  return [['all', 'All departments'], ...names.entries(), ['none', 'Unclassified']];
}

export function employeeOptions(tasks) {
  const people = new Map();
  for (const t of tasks) if (t.assignee_id) people.set(String(t.assignee_id), t.assignee_name);
  return [['all', 'Everyone'], ...[...people.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), ['none', 'Nobody assigned']];
}

/** The businesses this person has something to do with. */
export const myBusinesses = (structure, tasks) => (structure?.businesses || []).filter((b) => structure.can_admin || b.mine || b.can_manage || tasks.some((t) => t.business_id === b.id));

/**
 * [{ key, business, tasks, departments: [{ key, id, name, tasks }] }] — every department of each shown business (empty
 * ones too), then Unclassified; personal work with no business comes last.
 */
export function groupTasks(tasks, filtered, structure, filters) {
  const shown = myBusinesses(structure, tasks).filter((b) => filters.business === 'all' || String(b.id) === filters.business);
  const groups = shown.map((business) => {
    const own = filtered.filter((t) => t.business_id === business.id);
    const departments = business.departments
      .filter((d) => filters.department === 'all' || same(d.name) === filters.department)
      .map((d) => ({ key: `d${d.id}`, id: d.id, name: d.name, info: d, tasks: own.filter((t) => t.department_id === d.id) }));
    const known = new Set(business.departments.map((d) => d.id));
    const loose = own.filter((t) => !known.has(t.department_id));
    if (loose.length || filters.department === 'none') departments.push({ key: `u${business.id}`, id: null, name: 'Unclassified', tasks: loose });
    return { key: `b${business.id}`, business, tasks: own, departments };
  });
  const homeless = filtered.filter((t) => !t.business_id);
  if (homeless.length && (filters.business === 'all' || filters.business === 'none')) {
    groups.push({ key: 'none', business: null, tasks: homeless, departments: [{ key: 'unone', id: null, name: 'Unclassified', tasks: homeless }] });
  }
  return groups;
}

/** Open work first, then by due date and priority. */
export const sortTasks = (tasks) => [...tasks].sort((a, b) => Number(a.is_done) - Number(b.is_done)
  || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || (a.priority || 4) - (b.priority || 4) || b.id - a.id);

export function byEmployee(tasks, today) {
  const people = new Map();
  for (const t of tasks) {
    const key = t.assignee_id || 0;
    if (!people.has(key)) people.set(key, { id: key, name: t.assignee_name || 'Nobody assigned', tasks: [] });
    people.get(key).tasks.push(t);
  }
  return [...people.values()].map((p) => ({ id: p.id, name: p.name, ...countsOf(p.tasks, today) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export const REPORT_COLUMNS = [['total', 'Total'], ['completed', 'Completed'], ['pending', 'Pending'], ['progress', 'In progress'], ['review', 'Under review'], ['overdue', 'Overdue'], ['percent', 'Done %']];

/** Sheets for utils/xlsxWrite.js: departments, and each employee's share of them. */
export function reportSheets(groups, today) {
  const cells = (c) => REPORT_COLUMNS.map(([k]) => (c[k] === null ? '' : k === 'percent' ? `${c[k]}%` : c[k]));
  const departments = [['Business', 'Department', ...REPORT_COLUMNS.map(([, l]) => l)]];
  const employees = [['Business', 'Department', 'Employee', ...REPORT_COLUMNS.map(([, l]) => l)]];
  for (const g of groups) {
    const business = g.business?.name || 'No business';
    departments.push([business, 'All departments', ...cells(countsOf(g.tasks, today))]);
    for (const d of g.departments) {
      departments.push([business, d.name, ...cells(countsOf(d.tasks, today))]);
      for (const p of byEmployee(d.tasks, today)) employees.push([business, d.name, p.name, ...cells(p)]);
    }
  }
  return [
    { name: 'Departments', rows: departments, widths: [170, 210, 70, 90, 80, 90, 100, 70, 70] },
    { name: 'Employees', rows: employees, widths: [170, 210, 160, 70, 90, 80, 90, 100, 70, 70] },
  ];
}
