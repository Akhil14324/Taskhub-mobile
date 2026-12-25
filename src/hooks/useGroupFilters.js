import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import { hasFilter } from '../components/board/groupFilter';
import { useAuth } from '../context/AuthContext';

// This person's filter for each group of one board: kept per user, board and group. This device's copy draws the
// board filtered at once; the server keeps it with the account. `dirty` holds the groups not saved there yet.
const storageKey = (userId) => `board.groupFilters.${userId}`;
const read = (userId) => {
  try {
    const v = JSON.parse(window.localStorage.getItem(storageKey(userId)));
    return { filters: v?.filters || {}, dirty: v?.dirty || {} };
  } catch { return { filters: {}, dirty: {} }; }
};
const write = (userId, state) => {
  try { window.localStorage.setItem(storageKey(userId), JSON.stringify(state)); } catch { /* private mode: lasts until the page closes */ }
};

const SAVE_AFTER = 800; // typing a value saves once, not at every letter
const timers = new Map();
const chains = new Map(); // saves of one group go one after another, so the last choice stays
let changes = 0; // an older answer from the server never undoes a newer choice made here

const dirtyKey = (tableKey, groupKey) => JSON.stringify([tableKey, groupKey]);

function send(userId, tableKey, groupKey) {
  const id = dirtyKey(tableKey, groupKey);
  clearTimeout(timers.get(`${userId}${id}`));
  timers.delete(`${userId}${id}`);
  const run = async () => {
    const state = read(userId);
    if (!state.dirty[id]) return;
    const filter = state.filters[tableKey]?.[groupKey] || null;
    await api.put(`/users/me/group-filters/${tableKey}`, { group: groupKey, filter }, { __skipOops: true });
    const now = read(userId);
    if (JSON.stringify(now.filters[tableKey]?.[groupKey] || null) === JSON.stringify(filter)) { delete now.dirty[id]; write(userId, now); }
  };
  const next = (chains.get(`${userId}${id}`) || Promise.resolve()).then(run, run).catch(() => { /* kept here; sent next time */ });
  chains.set(`${userId}${id}`, next);
}

const withGroup = (all, tableKey, groupKey, filter) => {
  const table = { ...(all[tableKey] || {}) };
  if (hasFilter(filter)) table[groupKey] = filter; else delete table[groupKey];
  const out = { ...all, [tableKey]: table };
  if (!Object.keys(table).length) delete out[tableKey];
  return out;
};

const NONE = {};

/**
 * { filters: { groupKey: filter }, setFilter(groupKey, filter | null) } for one board (`tableKey` is "board:12" or
 * "monitor:7"). While a super admin is signed in as someone else, changes stay on screen only.
 */
export default function useGroupFilters(tableKey) {
  const { user, actingFrom } = useAuth();
  const userId = user?.id;
  const [all, setAll] = useState(() => (userId ? read(userId).filters : {}));

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    setAll(read(userId).filters);
    const asked = changes;
    api.get('/users/me/group-filters', { __skipOops: true }).then((res) => {
      if (!live || asked !== changes || !res.data?.filters) return;
      const now = read(userId);
      let next = res.data.filters;
      // A change still waiting to be saved here wins over what the server has.
      Object.keys(now.dirty).forEach((id) => {
        const [table, group] = JSON.parse(id);
        next = withGroup(next, table, group, now.filters[table]?.[group]);
        if (!actingFrom) send(userId, table, group);
      });
      write(userId, { filters: next, dirty: now.dirty });
      setAll(next);
    }).catch(() => { /* offline: this device's copy stands */ });
    return () => { live = false; };
  }, [userId, tableKey, actingFrom]);

  const setFilter = useCallback((groupKey, filter) => {
    changes += 1;
    setAll((cur) => withGroup(cur, tableKey, groupKey, filter));
    if (!userId || actingFrom) return;
    const id = dirtyKey(tableKey, groupKey);
    const state = read(userId);
    write(userId, { filters: withGroup(state.filters, tableKey, groupKey, filter), dirty: { ...state.dirty, [id]: 1 } });
    clearTimeout(timers.get(`${userId}${id}`));
    timers.set(`${userId}${id}`, setTimeout(() => send(userId, tableKey, groupKey), SAVE_AFTER));
  }, [tableKey, userId, actingFrom]);

  return { filters: all[tableKey] || NONE, setFilter };
}
