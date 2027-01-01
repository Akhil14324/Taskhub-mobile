// The order of work in a department (no React): what is under way, what can start now and what waits, the most urgent for
// the opening first. Programme steps come from the road to opening's board (the same data the Timeline draws); ordinary
// tasks use their "Dependent on" links.

const FAR = 100000;

/** A programme step as an order item. */
export function fromActivity(a, byId, task) {
  const ids = a.status === 'done' ? [] : a.waiting_on || [];
  const waits = ids.map((id) => byId.get(id)).filter(Boolean).map((p) => ({
    key: `a${p.id}`, todoId: p.todo_id || null, activityId: p.id, title: `${p.code ? `${p.code}  ` : ''}${p.name}`,
    department: p.department, who: p.responsible?.name || 'No one assigned', expected: p.early_finish || null,
  }));
  // A "Dependent on" link added from a department page holds the task too.
  for (const d of (a.status === 'done' ? [] : task?.depends_on || [])) {
    if (!d.is_done && !waits.some((w) => w.todoId === d.id)) waits.push({ key: `t${d.id}`, todoId: d.id, title: d.title || `Task ${d.id}`, who: d.assignee_name || null, expected: d.due_date || null });
  }
  const notBefore = a.status === 'open' && !waits.length && !a.can_work && a.snet ? a.snet : null;
  return {
    key: `a${a.id}`, todoId: a.todo_id || null, activityId: a.id, title: `${a.code ? `${a.code}  ` : ''}${a.name}`,
    group: a.status === 'done' ? 'done' : a.status === 'in_progress' ? 'progress' : waits.length || notBefore ? 'waiting' : 'ready',
    waits, notBefore, late: a.state === 'risk' ? a.risk_reason : null, critical: !!a.is_critical && a.status !== 'done',
    slack: a.feeds_opening && a.total_float != null ? a.total_float : FAR, latest: a.late_start || a.early_start || null,
    start: a.early_start || null, finish: a.early_finish || null, done: a.actual_finish || null, holdsUp: a.holds_up || 0,
    who: a.responsible?.name || 'No one assigned', floor: a.floor || null,
  };
}

/** An ordinary task (not in any programme) as an order item. */
export function fromTask(t, today) {
  const waits = t.is_done ? [] : (t.depends_on || []).filter((d) => !d.is_done).map((d) => ({ key: `t${d.id}`, todoId: d.id, title: d.title || `Task ${d.id}`, who: d.assignee_name || null, expected: d.due_date || null }));
  return {
    key: `t${t.id}`, todoId: t.id, title: t.title,
    group: t.is_done ? 'done' : t.status === 'in_progress' ? 'progress' : waits.length || t.status === 'blocked' || t.status === 'on_hold' ? 'waiting' : 'ready',
    waits, notBefore: null, late: !t.is_done && t.due_date && t.due_date < today ? 'Past its due date' : null, critical: false,
    slack: FAR, latest: t.due_date || null, start: t.start_date || null, finish: t.due_date || null, done: null, holdsUp: 0,
    who: t.assignee_name || 'No one assigned', floor: null,
  };
}

const date = (d) => d || '9999-12-31';
/** Least slack before the opening, then the critical path, then the latest safe start, then what holds up the most. */
export const byUrgency = (a, b) => a.slack - b.slack || Number(b.critical) - Number(a.critical) || date(a.latest).localeCompare(date(b.latest)) || b.holdsUp - a.holdsUp || a.key.localeCompare(b.key, 'en', { numeric: true });
/** Waiting work in the order it is expected to open up. */
const byStart = (a, b) => date(a.start).localeCompare(date(b.start)) || byUrgency(a, b);

export function executionOrder(items) {
  const of = (g) => items.filter((i) => i.group === g);
  return { progress: of('progress').sort(byUrgency), ready: of('ready').sort(byUrgency), waiting: of('waiting').sort(byStart), done: of('done').sort((a, b) => String(b.done || '').localeCompare(String(a.done || ''))) };
}

/**
 * A department's three to do now, and what is blocked next. Only work that can be done now takes a place, so finishing
 * one brings the next in. With `rank` (todoId -> number, the department planner's order: priority, deadlines,
 * dependencies and a manager's own order) that order is used; otherwise the order of work's own (the programme's).
 */
export function priorityThree(order, rank = null) {
  const open = [...order.progress, ...order.ready];
  const top = rank
    ? open.filter((i) => rank.get(i.todoId)).sort((a, b) => rank.get(a.todoId) - rank.get(b.todoId))
    : open.sort(byUrgency);
  const blocked = [...order.waiting].sort(byUrgency);
  return { top: top.slice(0, 3), blocked };
}

/**
 * Everything one department has to order: its programme steps, plus its ordinary tasks that are not in the programme
 * (headings and sub-tasks of a step are not listed twice). `onlyShown` keeps just the steps the page's filters show.
 */
export function departmentItems({ acts = [], byId = new Map(), tasks = [], departmentId, today, onlyShown = false }) {
  const task = new Map(tasks.map((t) => [t.id, t]));
  const planned = new Set(acts.map((a) => a.todo_id).filter(Boolean));
  const parents = new Set(tasks.map((t) => t.parent_id).filter(Boolean));
  const steps = acts.filter((a) => a.department_id === departmentId && !a.switched_off && (a.kind !== 'milestone' || a.todo_id) && (!onlyShown || task.has(a.todo_id)));
  const loose = tasks.filter((t) => !planned.has(t.id) && !planned.has(t.parent_id) && !parents.has(t.id));
  return [...steps.map((a) => fromActivity(a, byId, task.get(a.todo_id))), ...loose.map((t) => fromTask(t, today))];
}
