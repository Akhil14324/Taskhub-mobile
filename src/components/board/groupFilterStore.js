import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';
import useStructure from '../departments/useStructure';

// What each person filtered in each group, kept on this device: one entry per person and board, holding one filter
// per group. Another person signing in on the same browser has their own entries, a new group has none, and
// nothing here is ever sent to the server or touches a task.
const KEY = 'board.groupFilters.v1';
const keyOf = (userId, boardKey) => `${KEY}.${userId}.${boardKey}`;

function read(userId, boardKey) {
  if (!userId) return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(keyOf(userId, boardKey)) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

function write(userId, boardKey, groupKey, filter) {
  if (!userId) return;
  try {
    // Read again first: another tab of the same board may have changed a different group meanwhile.
    const all = read(userId, boardKey);
    if (filter) all[groupKey] = filter; else delete all[groupKey];
    if (Object.keys(all).length) localStorage.setItem(keyOf(userId, boardKey), JSON.stringify(all));
    else localStorage.removeItem(keyOf(userId, boardKey));
  } catch { /* private mode: the filter lasts until the page is closed */ }
}

const isEmpty = (f) => !f || (!String(f.name || '').trim() && !Object.values(f.cols || {}).some((a) => a?.length));

/** { filters, get(groupKey), set(groupKey, filter) }: the group filters of one board for one person. */
export function useGroupFilters(userId, boardKey) {
  const [filters, setFilters] = useState(() => read(userId, boardKey));
  const scope = useRef(`${userId}|${boardKey}`);
  useEffect(() => {
    const next = `${userId}|${boardKey}`;
    if (scope.current !== next) { scope.current = next; setFilters(read(userId, boardKey)); }
  }, [userId, boardKey]);
  const set = useCallback((groupKey, filter) => {
    const keep = isEmpty(filter) ? null : { name: String(filter.name || ''), cols: Object.fromEntries(Object.entries(filter.cols || {}).filter(([, a]) => a?.length)) };
    setFilters((cur) => {
      const next = { ...cur };
      if (keep) next[groupKey] = keep; else delete next[groupKey];
      return next;
    });
    write(userId, boardKey, groupKey, keep);
  }, [userId, boardKey]);
  return { filters, set };
}

/**
 * The department of each task the person sees, from the existing GET /departments/tasks (the same answer the
 * Business & Department overview uses). Only fetched while `enabled` (a department filter is on, or a panel is open).
 * `depOf(task)` is the department's name, or null for an unclassified task.
 */
export function useTaskDepartments(enabled) {
  const { subscribe } = useChat();
  const { structure } = useStructure(enabled);
  const [tasks, setTasks] = useState(null); // { [todoId]: department_id | null }
  const [failed, setFailed] = useState(false);
  const timer = useRef(null);
  const load = useCallback(() => {
    api.get('/departments/tasks', { __skipOops: true })
      .then((res) => { setTasks(Object.fromEntries((res.data?.tasks || []).map((t) => [t.id, t.department_id || null]))); setFailed(false); })
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  useEffect(() => {
    if (!enabled) return undefined;
    const off = subscribe('todo:changed', () => { clearTimeout(timer.current); timer.current = setTimeout(load, 900); });
    return () => { off(); clearTimeout(timer.current); };
  }, [enabled, subscribe, load]);
  const names = useRef(new Map());
  names.current = new Map((structure?.businesses || []).flatMap((b) => b.departments.map((d) => [d.id, d.name])));
  const ready = !!tasks && !!structure;
  const depOf = useCallback((item) => (tasks && tasks[item.id] ? names.current.get(tasks[item.id]) || null : null), [tasks, structure]); // eslint-disable-line react-hooks/exhaustive-deps
  return { depOf, ready, failed, reload: load };
}
