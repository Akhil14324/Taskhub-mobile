import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import { Button, Check, Input } from '../departments/parts';
import { StagePill, DeadlineChip, Owners } from './parts';
import { taskDeadline, ownersOf, sortTasks } from './model';

/**
 * Puts existing open tasks under a goal: those of the goal's department that are not under a goal yet, and the
 * business's tasks without a department (they take the goal's department).
 */
export default function LinkTasksSheet({ open, onClose, goal, data, today, onDone }) {
  const colors = useColors();
  const [picked, setPicked] = useState(new Set());
  const [q, setQ] = useState('');
  useEffect(() => { if (open) { setPicked(new Set()); setQ(''); } }, [open, goal?.id]);
  const candidates = useMemo(() => (goal && data ? sortTasks(data.tasks.filter((t) => t.business_id === goal.business_id && !t.goal_id && !t.is_done && t.can_link
    && (t.department_id === goal.department_id || !t.department_id))) : []), [goal, data]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = candidates.filter((t) => words.every((w) => `${t.title} ${ownersOf(t).map((o) => o.name).join(' ')}`.toLowerCase().includes(w)));
  const flip = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const save = async () => {
    try {
      const res = await api.post(`/goal-boards/goals/${goal.id}/tasks`, { ids: [...picked] }, { __skipOops: true });
      const { done, skipped } = res.data;
      showToast({
        message: `${done.length} ${done.length === 1 ? 'task' : 'tasks'} put under "${goal.title}"${skipped.length ? ` · ${skipped.length} skipped: ${skipped[0].error}` : ''}`,
        tone: skipped.length && !done.length ? 'error' : 'success', icon: 'flag',
      });
      onDone?.();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not put the tasks under the goal', tone: 'error' });
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={goal ? `Add tasks to "${goal.title}"` : 'Add tasks'} width={640}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>
          Open tasks of {goal?.department_name || 'this department'} that are not under a goal yet, and tasks of {goal?.business_name || 'the business'} without a department (they move into {goal?.department_name || 'it'}).
        </Text>
        <Input value={q} onChangeText={setQ} placeholder="Search tasks or people" accessibilityLabel="Search tasks" />
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 6 }}>
          {shown.map((t) => (
            <Pressable
              key={t.id} onPress={() => flip(t.id)} accessibilityRole="checkbox" accessibilityState={{ checked: picked.has(t.id) }}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: picked.has(t.id) ? colors.brand[100] : colors.gray[200], backgroundColor: picked.has(t.id) ? colors.brand[50] : hovered ? colors.gray[50] : colors.white })}
            >
              <Check on={picked.has(t.id)} onPress={() => flip(t.id)} label={t.title} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text numberOfLines={2} style={{ fontSize: 14, color: colors.gray[900] }}>{t.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <StagePill stage={t.stage} small />
                  <DeadlineChip ymd={taskDeadline(t)} today={today} />
                  <Owners people={ownersOf(t)} size={16} />
                  {!t.department_id && <Text style={{ fontSize: 11, color: colors.gray[500] }}>No department yet</Text>}
                </View>
              </View>
            </Pressable>
          ))}
          {!shown.length && <Text style={{ padding: spacing.md, fontSize: 13, color: colors.gray[500] }}>{candidates.length ? 'No task matches.' : 'Every open task here is already under a goal.'}</Text>}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} />
          <Button tone="solid" icon="flag" label={picked.size ? `Add ${picked.size} ${picked.size === 1 ? 'task' : 'tasks'}` : 'Add tasks'} disabled={!picked.size} onPress={save} />
        </View>
      </View>
    </Modal>
  );
}
