import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import { useTodos } from '../../context/TodoContext';
import { spacing } from '../../theme/theme';
import { showToast } from '../../utils/events';
import ReviewThread from './ReviewThread';
import ReworkBanner from './ReworkBanner';
import { Button, Heading, errorText } from './parts';

/**
 * In a task's own window, once it has been through review: the reviewer's feedback while it waits for rework, "Start
 * rework", and the review comments with a reply box. ("Resubmit for review" is ReviewAction, just above.)
 */
export default function TaskReview({ task }) {
  const { user } = useAuth();
  const { subscribe } = useChat();
  const { fetchTodos } = useTodos();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const id = task.id;
  const stamp = `${task.last_review?.id}:${task.last_review?.status}`;

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/reviews/task/${id}`, { __skipOops: true });
      setData({ id, ...res.data });
    } catch {
      setData(null); // not one of the people on this review
    }
  }, [id]);
  useEffect(() => { load(); }, [load, stamp]);
  useEffect(() => subscribe('todo:changed', (e) => { if (Number(e?.todoId) === id) load(); }), [subscribe, load, id]);

  if (!data || data.id !== id) return null;
  const mine = (task.assignee_id || task.created_by) === user?.id;
  const start = async () => {
    setBusy(true);
    try {
      await api.post(`/todos/${id}/status`, { status: 'in_progress' }, { __skipOops: true });
      showToast({ message: 'In progress', tone: 'success' });
      fetchTodos();
    } catch (err) {
      showToast({ message: errorText(err, 'Could not start it'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
      {!!task.rework_state && (
        <ReworkBanner review={task.last_review} mine={mine}>
          {mine && task.rework_state !== 'working' && <Button small label="Start rework" icon="play" tone="solid" disabled={busy} onPress={start} />}
        </ReworkBanner>
      )}
      <Heading>Review comments</Heading>
      <ReviewThread reviewId={data.review.id} items={data.thread} mine={mine} onPosted={(thread) => setData((d) => ({ ...d, thread }))} />
    </View>
  );
}
