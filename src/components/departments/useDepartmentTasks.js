import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';

/**
 * The department board's tasks (GET /api/departments/tasks with the department and filters as query parameters, so the
 * server decides what is shown). { data, error, loading, reload }. The last answer stays on screen while a new one loads,
 * and a change to any to-do (todo:changed) loads it again.
 */
export default function useDepartmentTasks(params, enabled = true) {
  const { subscribe } = useChat();
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const key = JSON.stringify(params);
  const seq = useRef(0);
  const timer = useRef(null);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const res = await api.get('/departments/tasks', { params: JSON.parse(key), __skipOops: true });
      if (mine === seq.current) setState({ data: res.data, error: '', loading: false });
    } catch (e) {
      if (mine !== seq.current) return;
      const error = e?.response?.status === 404 ? 'Departments are not available on this server yet.' : e?.response?.data?.error || 'Could not load the tasks.';
      setState((s) => ({ ...s, error, loading: false }));
    }
  }, [key]);

  // A search is sent after a short pause; everything else straight away.
  useFocusEffect(useCallback(() => {
    if (!enabled) return undefined;
    const t = setTimeout(load, JSON.parse(key).q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, enabled, key]));

  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 700); }, [load]);
  useEffect(() => subscribe('todo:changed', later), [subscribe, later]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return { ...state, reload: load };
}
