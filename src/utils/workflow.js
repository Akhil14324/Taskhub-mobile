// Department workflow (backend migration 104): readiness from dependencies, contacts and follow-ups, what to do next.
// Mirror of the backend's src/utils/workflowInfo.js (which has the unit tests): keep CONTACT_STATUSES, readiness(),
// followUpDue() and workOrder() in step with it.

export const CONTACT_STATUSES = [
  ['not_contacted', 'Not contacted', 'grey'],
  ['contacted', 'Contacted', 'blue'],
  ['awaiting_response', 'Awaiting response', 'orange'],
  ['follow_up_required', 'Follow-up required', 'red'],
  ['meeting_scheduled', 'Meeting scheduled', 'purple'],
  ['confirmed', 'Vendor confirmed', 'green'],
  ['resolved', 'Resolved', 'grey'],
];
// Communication that needs nothing more from us (it never finishes the task itself).
export const SETTLED = new Set(['confirmed', 'resolved']);
export const CONTACT_LABEL = Object.fromEntries(CONTACT_STATUSES.map(([k, l]) => [k, l]));
export const CONTACT_COLOR = Object.fromEntries(CONTACT_STATUSES.map(([k, , c]) => [k, c]));
const SILENT_DAYS = 3;

const ymdDays = (a, b) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};
export const dueOf = (t) => [t?.due_date, t?.deadline_date].filter(Boolean).sort()[0] || null;

/** 'blocked' (something it depends on is open, a blocker is open, or it is Stuck), 'ready' or null. */
export function readiness(t) {
  if (!t || t.is_done) return null;
  if (t.dep_state === 'blocked' || (t.open_blocker_count || 0) > 0 || t.status === 'blocked') return 'blocked';
  if (t.dep_state === 'ready') return 'ready';
  return null;
}

export function followUpDue(workflow, today) {
  if (!workflow || SETTLED.has(workflow.contact_status)) return false;
  if (workflow.contact_status === 'follow_up_required' && !workflow.follow_up) return true;
  if (workflow.follow_up && workflow.follow_up <= today) return true;
  if (!workflow.follow_up && workflow.contact_status === 'awaiting_response' && workflow.last_contact) {
    return ymdDays(workflow.last_contact, today) >= SILENT_DAYS;
  }
  return false;
}

/** The open tasks it waits for, with who is doing each: [{ id, title, assignee_name }]. */
export const waitingFor = (t) => (t?.depends_on || []).filter((d) => !d.is_done);

/** "Waiting for Fire NOC (Ravi) and 1 more", or a plainer line when only a blocker or Stuck explains it. */
export function blockedWhy(t) {
  const open = waitingFor(t);
  if (open.length) {
    const first = `${open[0].title}${open[0].assignee_name ? ` (${open[0].assignee_name})` : ''}`;
    return `Waiting for ${first}${open.length > 1 ? ` and ${open.length - 1} more` : ''}`;
  }
  if (t?.dep_state === 'blocked') return 'Waiting for a task you cannot see';
  if ((t?.waiting_on || []).length) return `Waiting on ${t.waiting_on.map((w) => w.name).join(', ')}`;
  if ((t?.open_blocker_count || 0) > 0) return 'Has an open blocker';
  return 'Marked as stuck';
}

/**
 * What makes a task stand out, most urgent first: [{ key, label, tone }] with tone 'red' | 'amber' | 'green' |
 * 'purple' | 'blue'. Priority (how important) stays separate from status (where it is).
 */
/**
 * The carry-forward that brought this open task into today (backend migration 107): `{ day, to_day, reason, note,
 * next_step, streak }`, or null. Unfinished department work is carried to the next working day by itself and the
 * person responsible is reminded that morning.
 */
export function carriedIn(t, today) {
  if (!t || t.is_done || !t.carry) return null;
  const c = (Array.isArray(t.carry) ? t.carry : [t.carry]).find((r) => r && r.day < today);
  return c && c.to_day === today ? c : null;
}

/** Today's "Stop for today" on an open task (it goes on `to_day`), or null. */
export function stoppedToday(t, today) {
  if (!t || t.is_done || !t.carry) return null;
  return (Array.isArray(t.carry) ? t.carry : [t.carry]).find((r) => r && r.day === today && r.reason === 'stopped') || null;
}

const PENDING_OPEN = (t) => (t?.workflow?.pending || []).filter((p) => p && !p.done);

/**
 * "No next step": an open task that nobody has said what happens next on. Open, not in review, not blocked, no open
 * steps under it, no workflow.next_action, and no workflow.follow_up on or after today. `hasOpenSteps` is whether any
 * step under it is still open (the caller knows the tree). One rule for the header chip, the Manager view tile and the
 * red row chip (flagsOf), so the count and the list it opens always agree.
 */
export function noNextStep(t, today, hasOpenSteps = false) {
  if (!t || t.is_done || t.status === 'done') return false;
  if (t.status === 'in_review' || t.in_review) return false;
  if (readiness(t) === 'blocked') return false;
  if (hasOpenSteps) return false;
  const w = t.workflow || {};
  if (typeof w.next_action === 'string' && w.next_action.trim()) return false;
  if (w.follow_up && w.follow_up >= today) return false;
  return true;
}

/** Open, with something still unticked in "Waiting on" (a decision, document, drawing or quotation). */
export function waitingOnDecisionOrDocument(t) {
  if (!t || t.is_done || t.status === 'done') return false;
  return PENDING_OPEN(t).length > 0;
}

/** The open "Waiting on" entries of a task: [{ kind, text }]. */
export const pendingOf = (t) => PENDING_OPEN(t);

/** Waiting for a vendor's answer: open, a vendor named, and the last contact is still unanswered. */
export function waitingOnVendor(t) {
  if (!t || t.is_done || t.status === 'done') return false;
  const w = t.workflow || {};
  if (!w.vendor && !w.vendor_id) return false;
  return ['contacted', 'awaiting_response', 'follow_up_required'].includes(w.contact_status);
}

/** Flags of a task. Pass `{ hasOpenSteps }` (a boolean) to get the red "No next step" chip too. */
export function flagsOf(t, today, opts = {}) {
  if (!t || t.is_done) return [];
  const out = [];
  const carry = carriedIn(t, today);
  const stop = stoppedToday(t, today);
  if (carry) out.push({ key: 'carried', label: carry.streak > 1 ? `Carried ${carry.streak} days` : 'Carried from yesterday', tone: carry.streak >= 3 ? 'red' : 'amber', hint: stop ? null : [carry.note && `Stopped at: ${carry.note}`, carry.next_step && `Next: ${carry.next_step}`].filter(Boolean).join(' · ') || null });
  if (stop) out.push({ key: 'stopped', label: 'Stopped for today', tone: 'blue', hint: [stop.note && `Stopped at: ${stop.note}`, stop.next_step && `Next: ${stop.next_step}`].filter(Boolean).join(' · ') || null });
  const due = dueOf(t);
  if (due && due < today) {
    const n = ymdDays(due, today);
    out.push({ key: 'late', label: `${n} day${n === 1 ? '' : 's'} late`, tone: 'red' });
  } else if (due === today) out.push({ key: 'today', label: 'Due today', tone: 'amber' });
  if ((t.downstream_count || 0) > 0) {
    out.push({ key: 'blocks', label: `${t.downstream_count} waiting on it`, tone: due && due < today ? 'red' : 'purple' });
  }
  if (readiness(t) === 'ready') out.push({ key: 'ready', label: 'Ready to start', tone: 'green' });
  if (followUpDue(t.workflow, today)) out.push({ key: 'follow', label: 'Follow-up due', tone: 'amber' });
  if (t.status === 'in_review' || t.in_review) out.push({ key: 'review', label: 'Awaiting approval', tone: 'blue' });
  if (typeof opts.hasOpenSteps === 'boolean' && noNextStep(t, today, opts.hasOpenSteps)) out.push({ key: 'nonext', label: 'No next step', tone: 'red' });
  return out;
}

/** The order to work in (blocked work last): late, critical, due today, blocking others, ready, priority, date. */
export function workOrder(tasks, today) {
  const score = (t) => {
    const due = dueOf(t);
    return [
      readiness(t) === 'blocked' ? 1 : 0, due && due < today ? 0 : 1, t.priority === 1 ? 0 : 1, due === today ? 0 : 1,
      (t.downstream_count || 0) > 0 ? 0 : 1, readiness(t) === 'ready' ? 0 : 1, t.priority || 4, due || '9999-12-31', t.id || 0,
    ];
  };
  return [...tasks].sort((a, b) => {
    const x = score(a);
    const y = score(b);
    for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
}

/**
 * Dependency levels for a flow chart: items that wait for nothing (inside `items`) are level 0, the rest one level
 * after the latest thing they wait for. Items on the same level can run side by side. Map id -> level.
 */
export function flowLevels(items) {
  const ids = new Set(items.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const level = new Map();
  const visit = (id, seen) => {
    if (level.has(id)) return level.get(id);
    if (seen.has(id)) return 0; // a loop cannot be saved; draw it flat rather than hang
    seen.add(id);
    const pre = (byId.get(id)?.depends_on || []).map((d) => d.id).filter((d) => ids.has(d));
    const l = pre.length ? Math.max(...pre.map((p) => visit(p, seen))) + 1 : 0;
    level.set(id, l);
    return l;
  };
  items.forEach((i) => visit(i.id, new Set()));
  return level;
}
