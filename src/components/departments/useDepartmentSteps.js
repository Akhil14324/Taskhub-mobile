import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';
import { childrenMap } from './steps';

/**
 * The steps (sub-tasks at any depth) under the department's tasks on screen, from GET /departments/steps.
 * { kids: Map parentId -> steps, reload, truncated }. Reloads itself when any to-do changes.
 */
export default function useDepartmentSteps(tasks) {
  const { subscribe } = useChat();
  const key = useMemo(() => [...new Set(tasks.map((t) => t.id))].sort((a, b) => a - b).slice(0, 300).join(','), [tasks]);
  const [state, setState] = useState({ key: null, steps: [], truncated: false });
  // Timers and callers from an older render always load for the tasks on screen now, never for the ones they saw.
  const keyRef = useRef(key);
  keyRef.current = key;
  const asked = useRef(0);
  const reload = useCallback(async () => {
    const ask = ++asked.current;
    const want = keyRef.current;
    if (!want) { setState({ key: want, steps: [], truncated: false }); return; }
    try {
      const res = await api.get('/departments/steps', { params: { ids: want }, __skipOops: true });
      if (ask === asked.current) setState({ key: want, steps: res.data.steps || [], truncated: !!res.data.truncated });
    } catch {
      // An older server has no /steps: the tasks still show, without their steps.
      if (ask === asked.current) setState((s) => ({ ...s, key: want }));
    }
  }, []);
  useEffect(() => { reload(); }, [key, reload]);
  const timer = useRef(null);
  useEffect(() => subscribe('todo:changed', () => { clearTimeout(timer.current); timer.current = setTimeout(reload, 600); }), [subscribe, reload]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const kids = useMemo(() => childrenMap(state.steps), [state.steps]);
  return { kids, reload, truncated: state.truncated, ready: state.key === key };
}
