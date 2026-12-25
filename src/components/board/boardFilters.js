import { finishedDay, finishedRange, passesColumnFilters } from './model';
import { isOwner, ownerIds } from '../../utils/owners';
import { todayYmd, addDays } from '../../utils/dates';

// The board's own filters (Person, Assigned, Finished, quick filters and column ticks). The toolbar applies them to
// the whole board and each group's Filter applies them again to that group only, so the two always mean the same.

// Quick filters, saved with the view (F-FLT-04).
function applyQuick(items, f, meId) {
  if (!f) return items;
  const range = finishedRange(f.done);
  const today = todayYmd();
  const week = addDays(today, 7);
  const due = (t) => t.due_date || t.deadline_date;
  const others = (t) => (t.members || []).some((m) => m.id !== meId);
  // Assigned to me: someone else gave it to me. Assigned by me: I gave it to someone else (or to several people).
  const assignOk = (t) => !f.assign
    || (f.assign === 'declined' ? !!t.declined_at && t.declined_giver === meId
      : f.assign === 'to_me' ? isOwner(t, meId) && t.assigned_by_id !== meId
      : t.assigned_by_id === meId && (ownerIds(t).some((id) => id !== meId) || (t.assignee_id ? t.assignee_id !== meId : others(t))));
  const keep = (t) => (!f.mine || isOwner(t, meId) || (t.members || []).some((m) => m.id === meId))
    && (!f.people?.length || f.people.includes(t.assignee_id) || ownerIds(t).some((id) => f.people.includes(id)) || (t.members || []).some((m) => f.people.includes(m.id)))
    && (!f.overdue || (!t.is_done && due(t) && due(t) < today))
    && (!f.week || (due(t) && due(t) >= today && due(t) <= week))
    && (range || !f.hide_done || !t.is_done);
  if (range || f.assign) {
    // Finished between two days and / or assigned to or by me, at any depth: a sub-task that matches shows even when
    // its task does not, under that task (and the tasks above it), without the steps that do not match.
    const hit = new Set(items.filter((t) => keep(t) && assignOk(t) && (!range || (finishedDay(t) && finishedDay(t) >= range.from && finishedDay(t) <= range.to))).map((t) => t.id));
    const byId = new Map(items.map((t) => [t.id, t]));
    const show = new Set(hit);
    for (const id of hit) for (let p = byId.get(id)?.parent_id; p && byId.has(p) && !show.has(p); p = byId.get(p).parent_id) show.add(p);
    return items.filter((t) => show.has(t.id));
  }
  const ok = new Set(items.filter(keep).map((t) => t.id));
  // Sub-items stay with a parent that is shown.
  return items.filter((t) => ok.has(t.id) || (t.parent_id && ok.has(t.parent_id)));
}

/** The tasks that pass `filters` (quick filters first, then the column ticks), as the board shows them. */
export function applyViewFilters(items, filters, { meId, columns, values, people, deep }) {
  let base = applyQuick(items, filters, meId);
  if (Object.values(filters?.cols || {}).some((a) => a?.length)) {
    if (deep) {
      // Reviewing a past day: a step that was working, in review or done that day shows too (under its task), because
      // people finish the steps and the task stays open.
      const byId = new Map(base.map((t) => [t.id, t]));
      const show = new Set();
      for (const t of base) {
        if (!passesColumnFilters(t, columns, values, people, filters.cols)) continue;
        show.add(t.id);
        for (let p = t.parent_id; p && byId.has(p) && !show.has(p); p = byId.get(p).parent_id) show.add(p);
      }
      base = base.filter((t) => show.has(t.id));
    } else {
      const ok = new Set(base.filter((t) => !t.parent_id && passesColumnFilters(t, columns, values, people, filters.cols)).map((t) => t.id));
      base = base.filter((t) => ok.has(t.id) || (t.parent_id && ok.has(t.parent_id)));
    }
  }
  return base;
}
