// The Departments "Work" view, as plain functions (tests: workModel.test.mjs). Input is GET /api/departments/cards:
// every task and step of the department (flat, `parent_id`), quote counts and open decisions per work category.
// The counts in the header chips and the lists they open come from the same functions, so they always agree.
import { addDays } from '../../utils/dates.js';
import { dueOf, noNextStep, waitingOnDecisionOrDocument, waitingOnVendor, pendingOf, readiness } from '../../utils/workflow.js';

export const CHIPS = [
  ['overdue', 'Overdue', 'red'],
  ['week', 'Due this week', 'amber'],
  ['nonext', 'No next step', 'red'],
  ['decision', 'Waiting on a decision or document', 'purple'],
  ['vendor', 'Waiting on vendor', 'blue'],
  ['quotes', 'Quotes awaited', 'blue'],
  ['stuck', 'Stuck', 'red'],
];
export const CHIP_LABEL = Object.fromEntries(CHIPS.map(([k, l]) => [k, l]));

const isOpen = (t) => !t.is_done && t.status !== 'done';
const isStuck = (t) => isOpen(t) && (t.status === 'blocked' || (t.open_blocker_count || 0) > 0);

/** Parent -> children, and the roots (work categories). A step whose parent is not in the list counts as a root. */
export function treeOf(items) {
  const ids = new Set(items.map((t) => t.id));
  const kids = new Map();
  const roots = [];
  for (const t of items) {
    if (t.parent_id && ids.has(t.parent_id)) {
      if (!kids.has(t.parent_id)) kids.set(t.parent_id, []);
      kids.get(t.parent_id).push(t);
    } else roots.push(t);
  }
  return { kids, roots };
}

/** Every step under a task, at any depth, in order. */
export function descendants(id, kids) {
  const out = [];
  const walk = (pid, depth) => (kids.get(pid) || []).forEach((t) => { out.push(t); if (depth < 12) walk(t.id, depth + 1); });
  walk(id, 0);
  return out;
}

const openStepsOf = (id, kids) => descendants(id, kids).some(isOpen);

// A matcher per chip, over one item. `quotes` is handled per category.
export function itemMatches(key, t, today, kids) {
  if (!isOpen(t)) return false;
  switch (key) {
    case 'overdue': { const d = dueOf(t); return !!d && d < today; }
    case 'week': { const d = dueOf(t); return !!d && d >= today && d <= addDays(today, 7); }
    case 'nonext': return noNextStep(t, today, openStepsOf(t.id, kids));
    case 'decision': return waitingOnDecisionOrDocument(t);
    case 'vendor': return waitingOnVendor(t);
    case 'stuck': return isStuck(t);
    default: return false;
  }
}

const readPlain = (t) => {
  const r = t?.workflow?.last_response;
  return typeof r === 'string' && r.startsWith('Our read') ? r : '';
};

/** One card per work category. */
function cardOf(root, kids, quotes, decisions, today) {
  const under = descendants(root.id, kids);
  const leaves = under.filter((t) => !(kids.get(t.id) || []).length);
  const units = leaves.length ? leaves : [root];
  const done = units.filter((t) => !isOpen(t)).length;
  const openLeaves = units.filter(isOpen);
  const next = openLeaves.find((t) => readiness(t) !== 'blocked') || openLeaves[0] || null;
  const all = [root, ...under];
  const vendors = [...new Set(all.map((t) => t.workflow?.vendor).filter(Boolean))];
  const q = quotes[root.id] || { total: 0, received: 0, awaited: 0, shortlisted: 0, selected: 0, rejected: 0, expired: 0, selected_vendor: null };
  const d = decisions[root.id] || { total: 0, open: 0 };
  const pendingDecisions = all.filter(isOpen).reduce((n, t) => n + pendingOf(t).filter((p) => p.kind === 'decision').length, 0);
  const openDecisions = d.open + pendingDecisions;
  const overdue = all.filter((t) => isOpen(t) && (dueOf(t) || '9999') < today).length;
  const nonext = isOpen(root) && noNextStep(root, today, openStepsOf(root.id, kids));
  const reasons = [];
  if (overdue) reasons.push('overdue');
  if (nonext) reasons.push('nonext');
  if (openDecisions) reasons.push('decision');
  const nextAction = (root.workflow?.next_action || '').trim() || (next && (next.workflow?.next_action || '').trim()) || '';
  const waits = [
    ...(next?.waits_for || []),
    ...pendingOf(next || root).map((p) => p.text),
  ].filter(Boolean);
  return {
    id: root.id, root, title: root.title,
    total: units.length, done, pct: units.length ? Math.round((done / units.length) * 100) : 0,
    finished: !isOpen(root) || (units.length > 0 && done === units.length),
    has_steps: under.length > 0, has_open_steps: openStepsOf(root.id, kids), next, owner: next?.assignee_name || root.assignee_name || null,
    next_action: nextAction, waits_on: waits.slice(0, 3), vendors: vendor(root, vendors, q),
    quotes: q, open_decisions: openDecisions, decisions_total: d.total, our_read: readPlain(root), overdue, reasons,
  };
}
const vendor = (root, vendors, q) => (q.selected_vendor ? [q.selected_vendor] : vendors).slice(0, 3);

/**
 * { cards, counts, ids, progress }
 *   cards: the work categories in order; the ones that need attention first (overdue, no next step, open decision),
 *          each group keeping its order
 *   counts: header chip -> number of items (for "quotes": awaited quotes)
 *   ids: header chip -> the ids of the items counted (for "quotes": the categories with an awaited quote)
 *   progress: { done, total } over the steps (a category without steps counts as one)
 */
export function buildWork(items, quotes = {}, decisions = {}, today) {
  const { kids, roots } = treeOf(items);
  const base = roots.map((r) => cardOf(r, kids, quotes, decisions, today));
  const needs = (c) => !c.finished && c.reasons.length > 0;
  const cards = [...base.filter(needs), ...base.filter((c) => !needs(c))];
  const ids = {};
  const counts = {};
  for (const [key] of CHIPS) {
    if (key === 'quotes') continue;
    ids[key] = items.filter((t) => itemMatches(key, t, today, kids)).map((t) => t.id);
    counts[key] = ids[key].length;
  }
  ids.quotes = base.filter((c) => c.quotes.awaited > 0).map((c) => c.id);
  counts.quotes = base.reduce((n, c) => n + c.quotes.awaited, 0);
  const total = base.reduce((n, c) => n + c.total, 0);
  const done = base.reduce((n, c) => n + c.done, 0);
  return { cards, counts, ids, kids, progress: { done, total, pct: total ? Math.round((done / total) * 100) : 0 } };
}

/** The cards a chip opens, each with the items that matched (a "quotes" chip lists the categories). */
export function cardsForChip(model, key, byId) {
  const hit = new Set(model.ids[key] || []);
  if (key === 'quotes') return model.cards.filter((c) => hit.has(c.id)).map((c) => ({ card: c, items: [] }));
  const cards = [];
  for (const c of model.cards) {
    const mine = [c.root, ...descendants(c.id, model.kids)].filter((t) => hit.has(t.id));
    if (mine.length) cards.push({ card: c, items: mine.map((t) => byId?.get(t.id) || t) });
  }
  return cards;
}
