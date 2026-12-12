import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/client';
import { useChat } from '../context/ChatContext';
import { showToast } from '../utils/events';

/**
 * One task's properties for the task window: its board's columns and this task's values (GET
 * /boards/for-item/:id), the same records the board table reads. `data` is shaped like a board's so the table's own
 * cells and editors work on it; the actions answer like useBoard's.
 */
export default function useTaskProperties(todo) {
  const todoId = todo?.id || null;
  const { subscribe } = useChat();
  const [data, setData] = useState(null);
  const ref = useRef(null);
  ref.current = data;
  const timer = useRef(null);
  const current = useRef(todoId);
  current.current = todoId;

  const load = useCallback(async () => {
    if (!todoId) return;
    try {
      const res = await api.get(`/boards/for-item/${todoId}`, { __skipOops: true });
      if (current.current === todoId) setData({ ...res.data, forId: todoId });
    } catch {
      // No properties to show (an old server, or the task has gone): the window works without them.
      if (current.current === todoId) setData(null);
    }
  }, [todoId]);

  // Moving a task (business, list, section) changes which properties it has.
  useEffect(() => { load(); }, [load, todo?.board_id, todo?.business_id, todo?.business_section_id, todo?.list_id]);

  useEffect(() => {
    const soon = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 250); };
    const offBoard = subscribe('board:changed', (p) => { if (Number(p?.boardId) === Number(ref.current?.board?.id)) soon(); });
    const offTodo = subscribe('todo:changed', (p) => { if (Number(p?.todoId) === Number(todoId)) soon(); });
    return () => { clearTimeout(timer.current); offBoard(); offTodo(); };
  }, [subscribe, load, todoId]);

  const actions = useMemo(() => {
    const boardPath = () => `/boards/${ref.current.board.id}`;
    const send = async (fn, fallback = 'That did not work') => {
      try {
        const res = await fn();
        await load();
        return res.data;
      } catch (err) {
        showToast({ message: err.response?.data?.error || fallback, tone: 'error', icon: 'alert-circle' });
        await load();
        return null;
      }
    };
    const setCell = (id, columnId, value) => setData((d) => d && { ...d, values: { ...d.values, [id]: { ...(d.values[id] || {}), [columnId]: value } } });
    return {
      reload: load,
      setValue: (item, column, value) => {
        setCell(item.id, column.id, value);
        return send(() => api.put(`${boardPath()}/items/${item.id}/values/${column.id}`, { value }), 'Could not save that');
      },
      vote: (item, column, on) => send(() => api.put(`${boardPath()}/items/${item.id}/values/${column.id}`, { vote: !!on })),
      aiFill: (column, itemIds) => send(() => api.post(`${boardPath()}/columns/${column.id}/ai-fill`, { item_ids: itemIds }, { timeout: 180000 }), 'Could not fill it'),
      addColumn: (spec) => send(() => api.post(`${boardPath()}/columns`, spec), 'Could not add the property'),
      updateColumn: (column, patch) => send(() => api.patch(`${boardPath()}/columns/${column.id}`, patch)),
      removeColumn: (column) => send(() => api.delete(`${boardPath()}/columns/${column.id}`)),
      restoreColumn: (column) => send(() => api.post(`${boardPath()}/columns/${column.id}/restore`)),
      moveColumn: (column, to) => send(() => api.post(`${boardPath()}/columns/${column.id}/move`, { to: to.id })),
      addLabel: (column, label) => send(() => api.post(`${boardPath()}/columns/${column.id}/labels`, label)),
      updateLabel: (column, label, patch) => send(() => api.patch(`${boardPath()}/columns/${column.id}/labels/${label.id}`, patch)),
      removeLabel: (column, label) => send(() => api.delete(`${boardPath()}/columns/${column.id}/labels/${label.id}`)),
    };
  }, [load]);

  // Never show one task's properties under another while the next one loads.
  return { data: data && data.forId === todoId ? data : null, actions };
}
