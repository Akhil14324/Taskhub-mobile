// The department board's choices: its four columns, its filters, and how the department navigation is built. The
// tasks themselves come from GET /api/departments/tasks, which filters on the server (see boardQuery).

export const STAGES = [['todo', 'To Do'], ['progress', 'In Progress'], ['review', 'Pending Review'], ['completed', 'Completed']];
export const STAGE_NAME = Object.fromEntries(STAGES);
export const STAGE_COLOR = { todo: '#6b7280', progress: '#a8650a', review: '#7e3fbf', completed: '#00854d' };
export const REVIEW_COLOR = { awaiting: '#7e3fbf', changes_requested: '#c9304a', pushed: '#a8650a', approved: '#00854d', required: '#6b7280' };

export const STATUS_FILTER_OPTIONS = [['all', 'Any status'], ...STAGES, ['overdue', 'Overdue']];
export const PRIORITY_FILTER_OPTIONS = [['all', 'Any priority'], ['1', 'Critical'], ['2', 'High'], ['3', 'Medium'], ['4', 'Low']];
export const DUE_FILTER_OPTIONS = [['any', 'Any due date'], ['overdue', 'Overdue'], ['today', 'Due today'], ['week', 'Next 7 days'], ['month', 'This month'], ['none', 'No due date']];
export const EMPTY_BOARD_FILTERS = { business: 'all', employee: 'all', status: 'all', priority: 'all', due: 'any', q: '' };

const same = (name) => String(name).trim().toLowerCase();

/** The businesses this person can look at. */
export const boardBusinesses = (structure) => (structure?.businesses || []).filter((b) => structure.can_admin || b.mine || b.can_manage || b.can_label);

/**
 * The departments to navigate: one per department name across the shown businesses (every business has its own
 * "Finance & Accounts"; they are one tab here). { key, name, ids, members, business_ids }.
 */
export function departmentEntries(structure, business = 'all') {
  const entries = new Map();
  for (const b of boardBusinesses(structure)) {
    if (business !== 'all' && String(b.id) !== String(business)) continue;
    for (const d of b.departments) {
      const key = same(d.name);
      if (!entries.has(key)) entries.set(key, { key, name: d.name, ids: [], business_ids: [], members: new Map() });
      const entry = entries.get(key);
      entry.ids.push(d.id);
      entry.business_ids.push(b.id);
      for (const m of d.members) entry.members.set(m.id, m);
    }
  }
  return [...entries.values()];
}

/** The query for GET /api/departments/tasks: the department tab and every filter, all decided by the server. */
export function boardQuery(selection, filters, entries) {
  const params = {};
  if (selection === 'none') params.department_id = 'none';
  else if (selection !== 'all') params.department_id = (entries.find((e) => e.key === selection)?.ids || [0]).join(',');
  if (filters.business !== 'all') params.business_id = filters.business;
  if (filters.employee !== 'all') params.assignee_id = filters.employee;
  if (filters.status !== 'all') params.status = filters.status;
  if (filters.priority !== 'all') params.priority = filters.priority;
  if (filters.due !== 'any') params.due = filters.due;
  if (filters.q.trim()) params.q = filters.q.trim();
  return params;
}

/** How many of the filters (not the department tab, not the search box) are on. */
export const activeFilterCount = (filters) => ['business', 'employee', 'status', 'priority', 'due'].filter((k) => filters[k] !== EMPTY_BOARD_FILTERS[k]).length;

/** The department tabs with the open-task count each: [{ key, label, n }]. `counts` come with the tasks. */
export function navItems(entries, counts) {
  const by = counts?.by_department || {};
  const open = (ids) => ids.reduce((sum, id) => sum + (by[String(id)]?.active || 0), 0);
  const items = [{ key: 'all', label: 'All Departments', n: counts?.all?.active ?? 0 }];
  for (const e of entries) items.push({ key: e.key, label: e.name, n: open(e.ids) });
  if (by.none?.total) items.push({ key: 'none', label: 'Unclassified', n: by.none.active });
  return items;
}

/** People to filter by: the shown departments' members, and anyone seen on a task. [value, label] */
export function employeeOptions(entries, selection, tasks) {
  const people = new Map();
  const scope = selection === 'all' || selection === 'none' ? entries : entries.filter((e) => e.key === selection);
  for (const e of scope) for (const m of e.members.values()) people.set(String(m.id), m.name);
  for (const t of tasks) if (t.assignee_id) people.set(String(t.assignee_id), t.assignee_name);
  return [['all', 'Everyone'], ...[...people.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), ['none', 'Nobody assigned']];
}

/** Open work first (by due date, then priority), finished work last. */
export const sortCards = (tasks) => [...tasks].sort((a, b) => Number(a.is_done) - Number(b.is_done)
  || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || (a.priority || 4) - (b.priority || 4) || b.id - a.id);

/** The cards of each column, in order. */
export function byStage(tasks) {
  const columns = Object.fromEntries(STAGES.map(([key]) => [key, []]));
  for (const t of sortCards(tasks)) (columns[t.stage] || columns.todo).push(t);
  return columns;
}

/**
 * Tasks grouped by department for "All Departments": [{ key, name, business_id, business_name, entry, tasks }],
 * in the order of the structure, Unclassified last. Only departments that have tasks.
 */
export function groupByDepartment(tasks, structure, multiBusiness) {
  const order = new Map();
  let n = 0;
  for (const b of structure?.businesses || []) for (const d of b.departments) order.set(d.id, n++);
  const groups = new Map();
  for (const t of tasks) {
    const key = t.department_id ? `d${t.department_id}` : 'none';
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        id: t.department_id || null,
        name: t.department_name || 'Unclassified',
        business_id: t.business_id || null,
        business_name: multiBusiness ? t.business_name || null : null,
        tasks: [],
      });
    }
    groups.get(key).tasks.push(t);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, tasks: sortCards(g.tasks) }))
    .sort((a, b) => (a.id ? order.get(a.id) ?? 9999 : 99999) - (b.id ? order.get(b.id) ?? 9999 : 99999));
}
