// Goals inside Departments: Company goal -> Department -> Goal -> Tasks -> Sub-tasks. The data comes from
// GET /api/goal-boards (backend services/goalBoards.js), which only returns what the person may see. Pure helpers.

/** The five stages of a task under a goal (backend utils/goalBoard.js stageOf), with their palette colour. */
export const STAGE_LOOK = {
  todo: ['To Do', 'grey'],
  progress: ['In Progress', 'orange'],
  review: ['Review / QA', 'purple'],
  rework: ['Rework', 'red'],
  completed: ['Completed', 'green'],
};
export const STAGE_ORDER = ['todo', 'progress', 'review', 'rework', 'completed'];

export const GOAL_STATUS = { active: 'Active', achieved: 'Achieved', dropped: 'Dropped' };
export const PACE_LOOK = {
  on_track: ['On track', 'green'], at_risk: ['At risk', 'orange'], behind: ['Behind', 'red'], upcoming: ['Not started', 'grey'], done: ['All tasks done', 'green'],
};

/** A task's deadline: its hard deadline, else its due date. */
export const taskDeadline = (t) => t.deadline_date || t.due_date || null;
export const isLate = (t, today) => !t.is_done && !!taskDeadline(t) && taskDeadline(t) < today;
export const ownersOf = (t) => t.owners || [];

/** Open work first (latest deadline last), finished work at the end. */
export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => {
    if (a.is_done !== b.is_done) return a.is_done ? 1 : -1;
    const da = taskDeadline(a) || '9999';
    const db = taskDeadline(b) || '9999';
    if (da !== db) return da < db ? -1 : 1;
    return STAGE_ORDER.indexOf(b.stage) - STAGE_ORDER.indexOf(a.stage) || a.id - b.id;
  });
}

/** "12 days left", "Due today", "3 days late". */
export function deadlineText(ymd, today, done = false) {
  if (!ymd) return 'No deadline';
  if (done) return ymd;
  const days = Math.round((new Date(`${ymd}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
  if (days === 0) return 'Due today';
  if (days === 1) return '1 day left';
  if (days > 1) return `${days} days left`;
  return days === -1 ? '1 day late' : `${-days} days late`;
}

/**
 * Ready-made goals (the examples from the brief). Nothing is created until a person fills one in and saves it, and
 * no tasks are made from them: tasks come from the work that already exists. `match` finds the department by name.
 */
export const GOAL_EXAMPLES = [
  {
    key: 'marketing', label: 'Marketing', match: ['marketing'], title: 'Generate 500 qualified demos', ends_on: '2027-03-31',
    description: 'Social media campaigns, content creation, lead generation, SEO and marketing campaigns.',
    keywords: 'social media, content, lead, seo, campaign, marketing, demo, instagram, facebook, design, publishing',
  },
  {
    key: 'sales', label: 'Sales / CRM', match: ['sales', 'crm'], title: 'Close ₹45 lakh in new annual recurring revenue', ends_on: '2027-03-31',
    description: 'Lead management, client outreach, sales follow-ups and deal closure.',
    keywords: 'lead, client, outreach, follow-up, deal, proposal, closure, crm, quotation, confirmation',
  },
  {
    key: 'hospital', label: 'Hospital operations', match: ['operation', 'hospital'], title: 'Reduce OPD waiting time to under 15 minutes', ends_on: '2027-02-28',
    description: 'Digital OPD management, patient registration, discharge workflow and operational management.',
    keywords: 'opd, patient, registration, discharge, workflow, waiting, token, hospital, ward',
  },
  {
    key: 'tech', label: 'Tech / Engineering', match: ['it ', 'software', 'tech', 'engineering', 'development'], title: 'Release Task Hub v2.4', ends_on: '2027-02-15',
    description: 'Feature development, bug fixes, UI improvements and performance optimisation.',
    keywords: 'feature, bug, fix, ui, performance, release, deploy, testing, development, app',
  },
];

/** The department an example belongs in, among the ones this person may plan (null when none fits). */
export function exampleDepartment(example, departments) {
  const name = (d) => ` ${String(d.name).toLowerCase()} `;
  return departments.find((d) => example.match.some((m) => name(d).includes(m)))?.id || null;
}
