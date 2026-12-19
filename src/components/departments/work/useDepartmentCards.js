import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../../api/client';
import { useChat } from '../../../context/ChatContext';

/**
 * One light answer for a department's Work view (GET /departments/cards): every task and step, quote counts and open
 * decisions per work category. It asks again (quietly, keeping what is on screen) when any to-do, quote or decision
 * changes. `key` changes when another department is picked.
 */
export default function useDepartmentCards(businessId, departmentId, enabled = true) {
  const { subscribe } = useChat();
  const [state, setState] = useState({ key: null, data: null, error: '' });
  const key = enabled && businessId ? `${businessId}:${departmentId ?? 'none'}` : null;
  const keyRef = useRef(key);
  keyRef.current = key;
  const asked = useRef(0);
  const timer = useRef(null);

  const load = useCallback(async () => {
    const want = keyRef.current;
    if (!want) return;
    const ask = ++asked.current;
    try {
      const res = await api.get('/departments/cards', { params: { business_id: businessId, department_id: departmentId ?? 'none' }, __skipOops: true });
      if (ask === asked.current && want === keyRef.current) setState({ key: want, data: res.data, error: '' });
    } catch (e) {
      if (ask === asked.current && want === keyRef.current) {
        const message = e?.response?.status === 404 ? 'The Work view is not on this server yet.' : e?.response?.data?.error || 'Could not load this department. Check your connection and try again.';
        setState((s) => ({ key: want, data: s.key === want ? s.data : null, error: message }));
      }
    }
  }, [businessId, departmentId]);

  useEffect(() => { load(); }, [key, load]);
  useEffect(() => subscribe('todo:changed', () => { clearTimeout(timer.current); timer.current = setTimeout(load, 500); }), [subscribe, load]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : '', loading: !!key && (!current || (!state.data && !state.error)), reload: load };
}
