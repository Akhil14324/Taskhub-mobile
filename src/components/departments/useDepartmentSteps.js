import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';
import { childrenMap } from './steps';
import { readCache, writeCache } from '../../utils/screenCache';

/**
 * The steps (sub-tasks at any depth) under the department's tasks on screen, from GET /departments/steps.
 * { kids: Map parentId -> steps, reload, truncated }. Reloads itself when any to-do changes.
 */
export default function useDepartmentSteps(tasks) {
  const { subscribe } = useChat();
  const key = useMemo(() => [...new Set(tasks.map((t) => t.id))].sort((a, b) => a - b).join(','), [tasks]);
  // The steps seen last time for these same tasks are shown while they are asked for again.
  const [state, setState] = useState(() => readCache(`departments:steps:${key}`) || { key: null, steps: [], truncated: false });
  // Timers and callers from an older render always load for the tasks on screen now, never for the ones they saw.
  const keyRef = useRef(key);
  keyRef.current = key;
  const asked = useRef(0);
  const reload = useCallback(async () => {
    const ask = ++asked.current;
    const want = keyRef.current;
    if (!want) { setState({ key: want, steps: [], truncated: false }); return; }
    try {
      // Asked in batches so the address stays short: every task's steps are loaded, however many tasks there are.
      const ids = want.split(',');
      const batches = [];
      for (let i = 0; i < ids.length; i += 300) batches.push(ids.slice(i, i + 300).join(','));
      const answers = await Promise.all(batches.map((b) => api.get('/departments/steps', { params: { ids: b }, __skipOops: true })));
      const next = { key: want, steps: answers.flatMap((r) => r.data.steps || []), truncated: answers.some((r) => r.data.truncated) };
      writeCache(`departments:steps:${want}`, next);
      if (ask === asked.current) setState(next);
    } catch {
      // An older server has no /steps: the tasks still show, without their steps.
      if (ask === asked.current) setState((s) => ({ ...s, key: want }));
    }
  }, []);
  useEffect(() => {
    const seen = readCache(`departments:steps:${key}`);
    if (seen) setState(seen);
    reload();
  }, [key, reload]);
  const timer = useRef(null);
  useEffect(() => subscribe('todo:changed', () => { clearTimeout(timer.current); timer.current = setTimeout(reload, 600); }), [subscribe, reload]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const kids = useMemo(() => childrenMap(state.steps), [state.steps]);
  return { kids, reload, truncated: state.truncated, ready: state.key === key };
}
