// Who owns a task. The server sends `owners` (the accountable person first, then co-owners); until it does (an older
// server, a task just made on screen) the single assignee stands in. One place, so every view reads ownership alike.

/** [{ id, name, profile_picture? }] */
export function ownersOf(todo) {
  if (!todo) return [];
  if (Array.isArray(todo.owners)) return todo.owners;
  return todo.assignee_id ? [{ id: todo.assignee_id, name: todo.assignee_name, profile_picture: todo.assignee_picture }] : [];
}

export const ownerIds = (todo) => ownersOf(todo).map((o) => o.id);
export const isOwner = (todo, userId) => !!userId && ownerIds(todo).includes(userId);

/** The fields of a task that follow its owners, for patching local state at once. The first owner is the accountable one. */
export function ownersPatch(owners) {
  const first = owners[0] || null;
  return { owners, assignee_id: first ? first.id : null, assignee_name: first ? first.name : null, assignee_picture: first ? first.profile_picture || null : null };
}
