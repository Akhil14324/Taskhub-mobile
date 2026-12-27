/**
 * The board as it stood at the end of a past day: each task takes the status it had then (`statuses` from
 * useStatusOnDay), tasks that did not exist yet are left out, and nothing can be changed (comments only).
 */
export function atEndOfDay(data, statuses) {
  if (!data || !statuses) return data;
  const view = (t) => {
    if (!(t.id in statuses) || statuses[t.id] === null) return null;
    const status = statuses[t.id];
    const done = status === 'done';
    const p = t.permissions || {};
    return {
      ...t, status, is_done: done, done_at: done ? t.done_at : null, rework_state: null,
      permissions: Object.fromEntries(Object.keys(p).map((k) => [k, k === 'can_comment' ? p[k] : false])),
    };
  };
  const list = (items) => (items || []).map(view).filter(Boolean);
  return { ...data, items: list(data.items), handed: data.handed ? list(data.handed) : data.handed };
}
