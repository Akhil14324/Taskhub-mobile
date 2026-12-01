import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';
import { errorText } from './parts';

/** The meetings of a task, a project or the person ({ when }), and whether Google is connected. */
export default function useMeetings(params) {
  const { subscribe } = useChat();
  const [state, setState] = useState({ key: null, meetings: null, google: null, error: '' });
  const key = JSON.stringify(params);
  const load = useCallback(async () => {
    try {
      const res = await api.get('/meetings', { params: JSON.parse(key), __skipOops: true });
      setState({ key, meetings: res.data.meetings, google: res.data.google, error: '' });
    } catch (err) {
      // A server without meetings yet answers 404: show nothing.
      setState({ key, meetings: [], google: null, error: err.response?.status === 404 ? '' : errorText(err, 'Could not load the meetings.') });
    }
  }, [key]);
  useEffect(() => { load(); }, [load]);
  const task = params.task_id;
  useEffect(() => {
    if (!task) return undefined;
    return subscribe('todo:changed', (e) => { if (Number(e?.todoId) === Number(task)) load(); });
  }, [subscribe, load, task]);
  const current = state.key === key;
  return { meetings: current ? state.meetings : null, google: current ? state.google : null, error: current ? state.error : '', reload: load };
}
