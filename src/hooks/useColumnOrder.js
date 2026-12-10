import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../utils/events';
import { applyOrder, defaultKeys, sameOrder } from '../utils/columnOrder';

// This device's copy, so the table is drawn in the right order at once. Kept per person; `dirty` holds the
// tables whose last change has not reached the server yet.
const storageKey = (userId) => `board.columnOrder.${userId}`;
const read = (userId) => {
  try {
    const v = JSON.parse(window.localStorage.getItem(storageKey(userId)));
    return { orders: v?.orders || {}, dirty: v?.dirty || {} };
  } catch { return { orders: {}, dirty: {} }; }
};
const write = (userId, state) => {
  try { window.localStorage.setItem(storageKey(userId), JSON.stringify(state)); } catch { /* private mode */ }
};

// Saves of one table go one after another, so the last move is the one that stays.
const chains = new Map();
let moves = 0; // counts changes made here, so an older answer from the server never undoes a newer move
function send(userId, key) {
  const run = async () => {
    const state = read(userId);
    if (!state.dirty[key]) return;
    const order = state.orders[key] || null;
    await api.put(`/users/me/column-orders/${key}`, { order }, { __skipOops: true });
    const now = read(userId);
    if (JSON.stringify(now.orders[key] || null) === JSON.stringify(order)) { delete now.dirty[key]; write(userId, now); }
  };
  const id = `${userId}:${key}`;
  const next = (chains.get(id) || Promise.resolve()).then(run, run);
  chains.set(id, next);
  return next;
}

/**
 * This person's own column order for one table view. `tableKey` names the view; `columns` are all of the board's
 * columns. While a super admin is signed in as someone else, moves stay on screen only: that person's saved
 * layout is never changed.
 */
export default function useColumnOrder(tableKey, columns) {
  const { user, actingFrom } = useAuth();
  const userId = user?.id;
  const [orders, setOrders] = useState(() => (userId ? read(userId).orders : {}));

  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    const local = read(userId);
    setOrders(local.orders);
    const asked = moves;
    api.get('/users/me/column-orders', { __skipOops: true }).then((res) => {
      if (!live || asked !== moves) return;
      const now = read(userId);
      const next = { ...(res.data.orders || {}) };
      // A change still waiting to be saved here wins over what the server has.
      Object.keys(now.dirty).forEach((key) => {
        if (now.orders[key]) next[key] = now.orders[key]; else delete next[key];
        if (!actingFrom) send(userId, key).catch(() => {});
      });
      write(userId, { orders: next, dirty: now.dirty });
      setOrders(next);
    }).catch(() => { /* offline: this device's copy stands */ });
    return () => { live = false; };
  }, [userId, tableKey, actingFrom]);

  const defaults = useMemo(() => defaultKeys(columns || []), [columns]);
  const order = useMemo(() => applyOrder(orders[tableKey], defaults), [orders, tableKey, defaults]);

  const setOrder = useCallback((next) => {
    const custom = next && !sameOrder(next, defaults) ? next.filter((k) => !k.startsWith('-')) : null; // a column still being added has a temporary id
    const apply = (cur) => { const out = { ...cur }; if (custom) out[tableKey] = custom; else delete out[tableKey]; return out; };
    moves += 1;
    setOrders(apply);
    if (!userId || actingFrom) return;
    const state = read(userId);
    write(userId, { orders: apply(state.orders), dirty: { ...state.dirty, [tableKey]: 1 } });
    send(userId, tableKey).catch(() => showToast({ message: 'Column order kept on this device. It will be saved when the server answers.', icon: 'cloud-offline-outline' }));
  }, [userId, actingFrom, tableKey, defaults]);

  return { order, setOrder, isCustom: !sameOrder(order, defaults) };
}
