/**
 * What the screens last got from the server, kept in memory for this person only. A screen opened again shows it at
 * once and swaps in the fresh answer when it arrives, instead of a spinner every time. Nothing is written to the
 * device, a reload starts empty, and signing in as someone else clears it.
 */
const MAX = 30;
const store = new Map();
let owner = null;

export function setCacheOwner(userId) {
  const next = userId ?? null;
  if (next === owner) return;
  owner = next;
  store.clear();
}

export function readCache(key) {
  return store.get(key) ?? null;
}

export function writeCache(key, value) {
  if (owner === null) return;
  store.delete(key);
  store.set(key, value);
  if (store.size > MAX) store.delete(store.keys().next().value);
}

export function dropCache(key) {
  store.delete(key);
}
