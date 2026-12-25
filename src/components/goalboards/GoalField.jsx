import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useChat } from '../../context/ChatContext';
import { radius } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { GoalPicker, ProgressBar } from './parts';

/**
 * A task's goal in its window (board task window and the classic one): the goal with its progress, and a picker for
 * whoever may change it. A sub-task shows its main task's goal. Draws a dash for a task the server will not describe.
 */
export default function GoalField({ todoId }) {
  const colors = useColors();
  const { subscribe } = useChat();
  const real = Number.isInteger(todoId);
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    if (!real) return;
    api.get(`/goal-boards/tasks/${todoId}`, { __skipOops: true }).then((r) => setInfo(r.data)).catch(() => setInfo(null));
  }, [todoId, real]);
  useEffect(() => { setInfo(null); load(); }, [load]);
  useEffect(() => subscribe('todo:changed', (e) => { if (Number(e?.todoId) === todoId) load(); }), [subscribe, todoId, load]);

  if (!info || info.todo_id !== todoId) return <Text style={{ fontSize: 14, color: colors.gray[400] }}>—</Text>;

  const pick = async (goalId) => {
    setOpen(false);
    if ((info.goal?.id || null) === goalId) return;
    try {
      const res = await api.put(`/goal-boards/tasks/${todoId}`, { goal_id: goalId }, { __skipOops: true });
      setInfo(res.data);
      showToast({ message: goalId ? `Now under "${res.data.goal?.title}"` : 'Taken out of its goal', tone: 'success', icon: 'flag' });
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not change the goal', tone: 'error' });
    }
  };
  const goal = info.goal;
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        onPress={info.can_change ? () => setOpen(true) : undefined} disabled={!info.can_change} accessibilityLabel="Goal"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: colors.gray[100] }}
      >
        <Ionicons name="flag-outline" size={14} color={goal ? colors.gray[700] : colors.gray[400]} />
        <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, color: goal ? colors.gray[900] : colors.gray[500] }}>
          {goal ? `${goal.title}${info.inherited ? ' (from the main task)' : ''}` : 'Unassigned goal'}
        </Text>
        {info.can_change && <Ionicons name="chevron-down" size={15} color={colors.gray[500]} />}
      </Pressable>
      {!!goal && (
        <View style={{ paddingHorizontal: 2 }}>
          <ProgressBar percent={goal.progress} height={4} />
        </View>
      )}
      <GoalPicker
        open={open} onClose={() => setOpen(false)} title="Goal" choices={info.options} value={goal && !info.inherited ? goal.id : null} onPick={pick}
        note="A task serves one goal. Its sub-tasks follow it."
      />
    </View>
  );
}
