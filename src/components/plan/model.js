// Labels and looks of the daily plan (GET /api/me/plan, backend utils/prioritize.js works it out).
export const CATEGORY = {
  do_now: { label: 'Do now', color: 'red', icon: 'flash', hint: 'Important, urgent and ready to start' },
  schedule: { label: 'Schedule', color: 'blue', icon: 'calendar', hint: 'Important, not urgent yet' },
  delegate: { label: 'Delegate', color: 'orange', icon: 'people', hint: 'Urgent, less important: someone else could do it' },
  do_later: { label: 'Do later', color: 'grey', icon: 'time', hint: 'Neither urgent nor important' },
};
export const IMPORTANCE = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
export const URGENCY = { overdue: 'Overdue', immediate: 'Immediate', today: 'Today', this_week: 'This week', later: 'Later' };
export const READINESS = { ready: 'Ready', blocked: 'Blocked', scheduled: 'Scheduled', completed: 'Completed' };

export const FILTERS = {
  importance: [['all', 'Any importance'], ...Object.entries(IMPORTANCE)],
  urgency: [['all', 'Any urgency'], ...Object.entries(URGENCY)],
  readiness: [['all', 'Any readiness'], ...Object.entries(READINESS).filter(([k]) => k !== 'completed')],
};

/** The fields the in-place controls (departments/TaskControls) read, taken from a plan item's permissions. */
export const asControl = (t) => ({
  ...t,
  can_change_status: !!t.permissions?.can_change_status,
  can_hold: !!(t.permissions?.can_hold || t.permissions?.can_change_status),
  can_assign: !!t.permissions?.can_assign,
  can_edit: t.permissions ? !!t.permissions.can_edit : false,
  in_review: t.status === 'in_review',
});

/** Does a plan item pass the filters? */
export function passes(t, f) {
  const p = t.plan || {};
  if (f.category !== 'all' && p.category !== f.category) return false;
  if (f.importance !== 'all' && p.importance !== f.importance) return false;
  if (f.urgency !== 'all' && p.urgency !== f.urgency) return false;
  if (f.readiness !== 'all' && p.readiness !== f.readiness) return false;
  const q = (f.q || '').trim().toLowerCase();
  if (q && !`${t.title} ${t.business_name || ''} ${t.department_name || ''}`.toLowerCase().includes(q)) return false;
  return true;
}
export const anyFilter = (f) => f.category !== 'all' || f.importance !== 'all' || f.urgency !== 'all' || f.readiness !== 'all' || !!(f.q || '').trim();
export const NO_FILTER = { category: 'all', importance: 'all', urgency: 'all', readiness: 'all', q: '' };
