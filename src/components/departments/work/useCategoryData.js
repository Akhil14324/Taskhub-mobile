import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../../api/client';
import { useChat } from '../../../context/ChatContext';

/** The quotes and decisions of one task, kept fresh when it changes (GET /todos/:id/quotes and /decisions). */
export default function useCategoryData(todoId) {
  const { subscribe } = useChat();
  const [state, setState] = useState({ id: null, quotes: null, decisions: null, error: '' });
  const timer = useRef(null);
  const load = useCallback(async () => {
    if (!todoId) return;
    try {
      const [q, d] = await Promise.all([
        api.get(`/todos/${todoId}/quotes`, { __skipOops: true }),
        api.get(`/todos/${todoId}/decisions`, { __skipOops: true }),
      ]);
      setState({ id: todoId, quotes: q.data.quotes || [], decisions: d.data.decisions || [], error: '' });
    } catch (e) {
      setState((s) => ({ id: todoId, quotes: s.id === todoId ? s.quotes : null, decisions: s.id === todoId ? s.decisions : null, error: e?.response?.data?.error || 'Could not load quotes and decisions.' }));
    }
  }, [todoId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe('todo:changed', (e) => {
    if (e?.todoId && Number(e.todoId) !== todoId) return;
    clearTimeout(timer.current); timer.current = setTimeout(load, 300);
  }), [subscribe, todoId, load]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const mine = state.id === todoId;
  return {
    quotes: mine ? state.quotes : null, decisions: mine ? state.decisions : null, error: mine ? state.error : '',
    setQuotes: (fn) => setState((s) => ({ ...s, quotes: typeof fn === 'function' ? fn(s.quotes || []) : fn })),
    setDecisions: (fn) => setState((s) => ({ ...s, decisions: typeof fn === 'function' ? fn(s.decisions || []) : fn })),
    reload: load,
  };
}
