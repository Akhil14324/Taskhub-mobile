/**
 * The left-to-right order of a task table's columns, as a list of keys: 'name' (the task column), 'comments',
 * or a board column's id as text. Pure, so the table, the column menu and the drag all move columns the same way.
 */
export const NAME_KEY = 'name';
export const COMMENTS_KEY = 'comments';

/** The order everyone starts with: the task, the board's columns, then comments. */
export const defaultKeys = (columns) => [NAME_KEY, ...columns.map((c) => String(c.id)), COMMENTS_KEY];

/**
 * A saved order applied to the columns there are now. Removed columns drop out; a column added since goes right
 * after the one it follows by default (so "Add column to the right" lands where it says).
 */
export function applyOrder(saved, defaults) {
  if (!saved?.length) return defaults;
  const known = new Set(defaults);
  const out = saved.filter((k, i) => known.has(k) && saved.indexOf(k) === i);
  defaults.forEach((key, i) => {
    if (out.includes(key)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j -= 1) {
      const p = out.indexOf(defaults[j]);
      if (p >= 0) { at = p + 1; break; }
    }
    out.splice(at, 0, key);
  });
  return out;
}

/** `key` moved to just before (or after) `target`. */
export function placeKey(order, key, target, after) {
  if (key === target) return order;
  const out = order.filter((k) => k !== key);
  const at = out.indexOf(target);
  if (at < 0 || out.length === order.length) return order;
  out.splice(after ? at + 1 : at, 0, key);
  return out;
}

/**
 * The column menu's moves. `visible` is the keys on screen in the group the menu was opened from, so "left" and
 * "right" step over hidden columns and other groups' columns. Returns the same list when there is nowhere to go.
 */
export function moveKey(order, visible, key, where) {
  const i = visible.indexOf(key);
  if (i < 0) return order;
  if (where === 'left') return i > 0 ? placeKey(order, key, visible[i - 1], false) : order;
  if (where === 'right') return i < visible.length - 1 ? placeKey(order, key, visible[i + 1], true) : order;
  if (where === 'start') return i > 0 ? placeKey(order, key, order[0], false) : order;
  return i < visible.length - 1 ? placeKey(order, key, order[order.length - 1], true) : order;
}

export const sameOrder = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
