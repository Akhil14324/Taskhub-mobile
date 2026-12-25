import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';

/**
 * Smart order of the Workflow view (backend GET /api/departments/plan, services/departmentPlan.js): for the
 * department's tasks on screen and every step under them, the execution step, the rank among what can be done now,
 * the indicator, the one action and the reasons. Asked again whenever the tasks on screen reload (a tick, an approval,
 * a new dependency) and on `todo:changed` / `notification:new`, so the order follows the work.
 */
export default function useDepartmentPlan(tasks, kids, enabled) {
  const { subscribe } = useChat();
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const timer = useRef(null);
  const seq = useRef(0);
  const ids = tasks.map((t) => t.id).join(',');
  // What the tasks say, not the array itself: a screen that builds a new array on every render (and re-renders when
  // the plan arrives) would otherwise ask again and again. A tick, status, date or link change alters this.
  const sig = tasks.map((t) => `${t.id}:${t.is_done ? 1 : 0}:${t.status || ''}:${t.updated_at || ''}:${t.dep_state || ''}:${t.due_date || ''}:${t.assignee_id || ''}`).join(',');

  const load = useCallback(async () => {
    if (!enabled || !ids) { setPlan(null); return; }
    const mine = ++seq.current;
    try {
      const res = await api.get('/departments/plan', { params: { ids }, __skipOops: true });
      if (mine === seq.current) { setPlan(res.data); setError(''); }
    } catch (e) {
      if (mine === seq.current) setError(e?.response?.status === 404 ? 'Smart order needs a newer server.' : e?.response?.data?.error || 'Could not work out the order.');
    }
  }, [enabled, ids]);
  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 300); }, [load]);

  // The screen hands over new task and step lists after every change: work the order out again.
  useEffect(() => { later(); }, [later, sig, kids]);
  useEffect(() => {
    if (!enabled) return undefined;
    const offs = [subscribe('todo:changed', later), subscribe('notification:new', later)];
    return () => offs.forEach((off) => off && off());
  }, [enabled, subscribe, later]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { plan, error, reload: load };
}
