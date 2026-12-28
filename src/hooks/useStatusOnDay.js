import { useEffect, useState } from 'react';
import api from '../api/client';

/**
 * Each task's status at the end of a past day (the morning review), rebuilt by the server from the task's history:
 * GET /boards/:id/status-on?date=, or the Team monitor's person board. { statuses, loading, error }.
 * `statuses` is { [todoId]: 'todo' | 'in_progress' | 'blocked' | 'in_review' | 'on_hold' | 'done' | null } (null: the
 * task did not exist yet), or null while no day is chosen or the answer has not come.
 */
export default function useStatusOnDay(boardId, day, monitorPersonId = null) {
  const [state, setState] = useState({ key: '', statuses: null, error: '' });
  const key = day && boardId ? `${monitorPersonId || ''}:${boardId}:${day}` : '';
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const url = monitorPersonId ? `/monitor/people/${monitorPersonId}/status-on` : `/boards/${boardId}/status-on`;
    api.get(url, { params: { date: day }, __skipOops: true })
      .then((res) => { if (alive) setState({ key, statuses: res.data.statuses || {}, error: '' }); })
      .catch((e) => { if (alive) setState({ key, statuses: null, error: e?.response?.data?.error || 'Could not look up that day.' }); });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !!key && state.key === key;
  return { statuses: ready ? state.statuses : null, loading: !!key && !ready, error: ready ? state.error : '' };
}
