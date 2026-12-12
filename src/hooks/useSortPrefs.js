import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../utils/events';

// This device's copy, so a table is drawn sorted at once. Kept per person; `dirty` holds the tables whose last
// change has not reached the server yet.
const storageKey = (userId) => `board.sort.${userId}`;
const read = (userId) => {
  try {
    const v = JSON.parse(window.localStorage.getItem(storageKey(userId)));
    return { prefs: v?.prefs || {}, dirty: v?.dirty || {} };
  } catch { return { prefs: {}, dirty: {} }; }
};
const write = (userId, state) => {
  try { window.localStorage.setItem(storageKey(userId), JSON.stringify(state)); } catch { /* private mode */ }
};

// Saves of one table go one after another, so the last choice is the one that stays.
const chains = new Map();
let changes = 0; // counts changes made here, so an older answer from the server never undoes a newer choice
function send(userId, key) {
  const run = async () => {
    const state = read(userId);
    if (!state.dirty[key]) return;
    const prefs = state.prefs[key] || null;
    await api.put(`/users/me/sort-preferences/${key}`, { prefs }, { __skipOops: true });
    const now = read(userId);
    if (JSON.stringify(now.prefs[key] || null) === JSON.stringify(prefs)) { delete now.dirty[key]; write(userId, now); }
  };
  const id = `${userId}:${key}`;
  const next = (chains.get(id) || Promise.resolve()).then(run, run);
  chains.set(id, next);
  return next;
}

const NONE = {};

/**
 * This person's own sorting for one table view: { board?: [...], groups?: { gid: [...] } }. While a super admin is
 * signed in as someone else, sorting stays on screen only: that person's saved choice is never changed.
 */
export default function useSortPrefs(tableKey) {
  const { user, actingFrom } = useAuth();
  const userId = user?.id;
  const [all, setAll] = useState(() => (userId ? read(userId).prefs : {}));

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    setAll(read(userId).prefs);
    const asked = changes;
    api.get('/users/me/sort-preferences', { __skipOops: true }).then((res) => {
      if (!live || asked !== changes) return;
      const now = read(userId);
      const next = { ...(res.data.preferences || {}) };
      // A change still waiting to be saved here wins over what the server has.
      Object.keys(now.dirty).forEach((key) => {
        if (now.prefs[key]) next[key] = now.prefs[key]; else delete next[key];
        if (!actingFrom) send(userId, key).catch(() => {});
      });
      write(userId, { prefs: next, dirty: now.dirty });
      setAll(next);
    }).catch(() => { /* offline: this device's copy stands */ });
    return () => { live = false; };
  }, [userId, tableKey, actingFrom]);

  const save = useCallback((key, change) => {
    changes += 1;
    const apply = (cur) => {
      const next = change(cur[key] || NONE);
      const out = { ...cur };
      if (next.board === undefined && !Object.keys(next.groups || {}).length) delete out[key]; else out[key] = next;
      return out;
    };
    setAll(apply);
    if (!userId || actingFrom) return;
    const state = read(userId);
    write(userId, { prefs: apply(state.prefs), dirty: { ...state.dirty, [key]: 1 } });
    send(userId, key).catch(() => showToast({ message: 'Sorting kept on this device. It will be saved when the server answers.', icon: 'cloud-offline-outline' }));
  }, [userId, actingFrom]);

  const prefs = all[tableKey] || NONE;
  /** The board-level sort: a list, or undefined to go back to the view's default. */
  const setBoard = useCallback((list) => save(tableKey, (cur) => {
    const next = { ...cur };
    if (list === undefined) delete next.board; else next.board = list;
    return next;
  }), [save, tableKey]);
  /** One group's own sort: a list, or undefined so it follows the board again. Other groups are not touched. */
  const setGroup = useCallback((gid, list) => save(tableKey, (cur) => {
    const groups = { ...(cur.groups || {}) };
    if (list === undefined) delete groups[gid]; else groups[gid] = list;
    const next = { ...cur, groups };
    if (!Object.keys(groups).length) delete next.groups;
    return next;
  }), [save, tableKey]);
  /** Every group back to the board's sorting. */
  const resetGroups = useCallback(() => save(tableKey, (cur) => { const next = { ...cur }; delete next.groups; return next; }), [save, tableKey]);
  /** Everything for another table view, e.g. a view saved as a copy of this one. */
  const copyTo = useCallback((otherKey) => { if (all[tableKey]) save(otherKey, () => all[tableKey]); }, [all, tableKey, save]);

  return { prefs, setBoard, setGroup, resetGroups, copyTo };
}
