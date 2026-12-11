import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors, useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import BottomSheet from '../BottomSheet';
import { HealthBanner, MetricsGrid, TimelineEntries, useNowTick } from './TimeHealth';
import { Avatar, DueChip, PRIORITY } from '../kit';
import { STATUS, BLOCKER_KINDS, formatSeconds, healthColor } from '../../utils/timeline';
import { showToast } from '../../utils/events';
import { glass } from '../../theme/glass';
import AskWhy from './AskWhy';
import DescriptionInput from './DescriptionInput';
import DueDatePicker from '../DueDatePicker';
import { ReadOnlyProperties } from './TaskProperties';
import { formatDue, formatTime } from '../../utils/dates';
import { firstName } from '../../utils/names';

const QUICK_QUESTIONS = [
  'Why is this taking so long?',
  'What is blocking you?',
  'When will this be done?',
  'Do you need help from anyone?',
];

const PRIORITY_NAMES = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low' };

/**
 * A manager's view of someone's to-do: how it is doing, every step it went through, a comment box and a box to ask why.
 * The manager can change its dates, reminder and priority (PATCH /monitor/todos/:id): that is written to the activity,
 * posts a comment asking the person to check again, and notifies them. The title, owner and status stay the person's.
 * `onChanged` tells the screen behind (the person's board) to reload.
 */
export default function MonitorTodoSheet({ todoId, onClose, onChanged }) {
  const colors = useColors();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();
  const now = useNowTick();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [comment, setComment] = useState('');
  const [picker, setPicker] = useState(null); // 'due' | 'deadline' | 'remind'
  const [saving, setSaving] = useState(false);
  const [titleText, setTitleText] = useState('');
  const [notesText, setNotesText] = useState('');
  const [newStep, setNewStep] = useState('');
  const [trail, setTrail] = useState([]); // steps opened from this sheet, so Back returns to the task above
  const currentId = trail.length ? trail[trail.length - 1] : todoId;

  const load = useCallback(async () => {
    if (!currentId) return;
    try {
      const res = await api.get(`/monitor/todos/${currentId}`, { __skipOops: true });
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load this to-do');
    }
  }, [currentId]);

  useEffect(() => { setTrail([]); }, [todoId]);
  useEffect(() => {
    setData(null);
    setQuestion('');
    setComment('');
    load();
  }, [load]);

  const ask = async () => {
    const message = question.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      await api.post(`/monitor/todos/${currentId}/questions`, { message });
      setQuestion('');
      showToast({ message: `Sent to ${firstName(data?.todo?.assignee_name) || 'them'}`, tone: 'success', icon: 'help-circle' });
      load();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not send the question', tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  const sendComment = async () => {
    const message = comment.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      await api.post(`/monitor/todos/${currentId}/comments`, { message });
      setComment('');
      showToast({ message: `Comment sent to ${firstName(data?.todo?.assignee_name) || 'them'}`, tone: 'success', icon: 'chatbubble' });
      load();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not send the comment', tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  /** Change one or more of the dates / reminder / priority. The person is told and the activity records it. */
  const adjust = async (patch) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await api.patch(`/monitor/todos/${currentId}`, patch);
      if (res.data.changed?.length) showToast({ message: 'Updated. They have been notified.', tone: 'success', icon: 'notifications' });
      await load();
      onChanged?.();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not change that', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const todo = data?.todo;
  useEffect(() => { setTitleText(todo?.title || ''); setNotesText(todo?.notes || ''); }, [todo?.id, todo?.title, todo?.notes]);
  const addStep = async () => {
    const text = newStep.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      await api.post(`/monitor/todos/${currentId}/subtasks`, { title: text });
      setNewStep('');
      showToast({ message: 'Step added. They have been notified.', tone: 'success', icon: 'notifications' });
      await load();
      onChanged?.();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not add the step', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const stepsOf = useMemo(() => {
    const map = new Map();
    for (const t of data?.subtasks || []) {
      if (!map.has(t.parent_id)) map.set(t.parent_id, []);
      map.get(t.parent_id).push(t);
    }
    return map;
  }, [data]);
  const stepCount = data?.subtasks?.length || 0;
  const stepsDone = (data?.subtasks || []).filter((t) => t.is_done).length;
  const renderSteps = (parentId, depth) => (stepsOf.get(parentId) || []).map((t) => (
    <View key={t.id}>
      <AnimatedPressable onPress={() => setTrail((tr) => [...tr, t.id])} haptic="light" style={[styles.step, { marginLeft: spacing.sm + depth * 16 }]}>
        <Ionicons name={STATUS[t.is_done ? 'done' : t.status].icon} size={16} color={t.is_done ? colors.green[600] : colors.gray[500]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.stepTitle, t.is_done && styles.titleDone]} numberOfLines={2}>{t.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm }}>
            <DueChip date={t.due_date} time={t.due_time} recurrence={t.recurrence} done={t.is_done} compact />
            {!!t.assignee_name && <Text style={styles.stepMeta}>{t.assignee_id === user?.id ? 'You' : firstName(t.assignee_name)}</Text>}
            {t.status === 'blocked' && !t.is_done && <Text style={[styles.stepMeta, { color: colors.red[600], fontWeight: '700' }]}>Stuck</Text>}
            {!t.is_done && <AskWhy todoId={t.id} suggestion={`Why is "${t.title}" not done yet?`} />}
          </View>
        </View>
      </AnimatedPressable>
      {renderSteps(t.id, depth + 1)}
    </View>
  ));
  const openBlockers = (data?.blockers || []).filter((b) => !b.resolved_at);

  return (
    <BottomSheet visible={!!todoId} onClose={onClose} maxHeight={760} avoidKeyboard>
      {!todo ? (
        <Text style={styles.loading}>{error || 'Loading…'}</Text>
      ) : (
        <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {trail.length > 0 && (
            <AnimatedPressable onPress={() => setTrail((tr) => tr.slice(0, -1))} haptic="light" style={styles.back}>
              <Ionicons name="chevron-back" size={16} color={colors.brand[700]} />
              <Text style={styles.backText}>Back</Text>
            </AnimatedPressable>
          )}
          <TextInput
            value={titleText} onChangeText={setTitleText} multiline accessibilityLabel="Task name" placeholder="Task name"
            onBlur={() => titleText.trim() && titleText.trim() !== todo.title && adjust({ title: titleText.trim() })}
            style={[styles.title, todo.is_done && styles.titleDone, { outlineStyle: 'none' }]}
          />
          <DescriptionInput
            value={notesText} onChangeText={setNotesText} accessibilityLabel="Description" placeholder="Add a description"
            placeholderTextColor={colors.gray[400]}
            onBlur={() => notesText !== (todo.notes || '') && adjust({ notes: notesText })}
            style={styles.notes}
          />

          <View style={styles.metaRow}>
            <View style={styles.statusPill}>
              <Ionicons name={STATUS[todo.is_done ? 'done' : todo.status].icon} size={13} color={colors.brand[700]} />
              <Text style={styles.statusText}>{STATUS[todo.is_done ? 'done' : todo.status].label}</Text>
            </View>
            <DueChip date={todo.due_date} time={todo.due_time} recurrence={todo.recurrence} done={todo.is_done} />
            {!!todo.assignee_name && (
              <View style={styles.who}>
                <Avatar name={todo.assignee_name} size={18} />
                <Text style={styles.whoText}>{todo.assignee_id === user?.id ? 'You' : todo.assignee_name}</Text>
              </View>
            )}
          </View>

          <HealthBanner todo={todo} now={now} />

          {!!data.properties?.columns.some((c) => !c.system_key && !c.settings?.hidden_in_task) && (
            <>
              <Text style={styles.label}>Properties</Text>
              <View style={{ marginHorizontal: spacing.sm }}><ReadOnlyProperties todo={todo} properties={data.properties} /></View>
            </>
          )}

          {openBlockers.map((b) => {
            const meta = BLOCKER_KINDS[b.kind];
            const level = b.kind === 'dead_stop' ? 'red' : 'orange';
            const since = Math.round((now - new Date(b.raised_at).getTime()) / 1000);
            return (
              <View key={b.id} style={[styles.blocker, { borderColor: healthColor(level, theme) }]}>
                <Ionicons name={meta.icon} size={20} color={healthColor(level, theme)} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.blockerTitle}>{meta.label}{b.blocked_by_todo_title ? `: ${b.blocked_by_todo_title}` : ''}{b.blocked_by_user_name ? `: ${b.blocked_by_user_name}` : ''}</Text>
                  {!!b.note && <Text style={styles.blockerNote}>{b.note}</Text>}
                  <Text style={[styles.blockerTime, { color: healthColor(level, theme) }]}>Stuck for {formatSeconds(since)}</Text>
                </View>
              </View>
            );
          })}

          <Text style={styles.label}>{stepCount > 0 ? `Steps · ${stepsDone} of ${stepCount} done` : 'Steps'}</Text>
          {renderSteps(todo.id, 0)}
          <View style={[styles.adjust, { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4, marginTop: 6 }]}>
            <Ionicons name="add" size={18} color={colors.gray[600]} />
            <TextInput
              value={newStep} onChangeText={setNewStep} onSubmitEditing={addStep} editable={!saving} returnKeyType="done"
              placeholder="Add a step" placeholderTextColor={colors.gray[400]} accessibilityLabel="Add a step"
              style={{ flex: 1, minHeight: 40, fontSize: fontSize.sm, color: colors.gray[900], outlineStyle: 'none' }}
            />
            {!!newStep.trim() && (
              <AnimatedPressable onPress={addStep} disabled={saving} haptic="light" style={{ paddingHorizontal: spacing.sm, paddingVertical: 6 }}>
                <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.brand[700] }}>Add</Text>
              </AnimatedPressable>
            )}
          </View>

          <Text style={styles.label}>Numbers</Text>
          <MetricsGrid todo={todo} now={now} reschedules={data.metrics?.reschedules || 0} />

          <Text style={styles.label}>Change (they are notified)</Text>
          <View style={styles.adjust}>
            <AdjustRow icon="calendar-outline" label="Due date" value={todo.due_date ? `${formatDue(todo.due_date)}${todo.due_time ? `, ${formatTime(todo.due_time)}` : ''}` : 'Not set'} onPress={() => setPicker('due')} styles={styles} colors={colors} disabled={saving} />
            <AdjustRow icon="alert-circle-outline" label="Deadline" value={todo.deadline_date ? `${formatDue(todo.deadline_date)}${todo.deadline_time ? `, ${formatTime(todo.deadline_time)}` : ''}` : 'Not set'} onPress={() => setPicker('deadline')} styles={styles} colors={colors} disabled={saving} />
            <AdjustRow icon="alarm-outline" label="Reminder" value={todo.remind_date ? `${formatDue(todo.remind_date)}, ${formatTime(todo.remind_time)}` : 'None'} onPress={() => setPicker('remind')} styles={styles} colors={colors} disabled={saving} />
            <View style={styles.adjustRow}>
              <Ionicons name="flag-outline" size={17} color={colors.gray[700]} />
              <Text style={styles.adjustLabel}>Priority</Text>
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
                {[1, 2, 3, 4].map((p) => (
                  <AnimatedPressable key={p} onPress={() => todo.priority !== p && adjust({ priority: p })} disabled={saving} haptic="light" style={[styles.prio, todo.priority === p && { backgroundColor: colors.gray[900] }]}>
                    <Ionicons name="flag" size={12} color={todo.priority === p ? '#fff' : PRIORITY[p].color} />
                    <Text style={[styles.prioText, todo.priority === p && { color: '#fff' }]}>{PRIORITY_NAMES[p]}</Text>
                  </AnimatedPressable>
                ))}
              </View>
            </View>
          </View>

          <Text style={styles.label}>Ask why</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow} keyboardShouldPersistTaps="always">
            {QUICK_QUESTIONS.map((q) => (
              <AnimatedPressable key={q} onPress={() => setQuestion(q)} haptic="light" {...glass('inset')} style={styles.quick}>
                <Text style={styles.quickText}>{q}</Text>
              </AnimatedPressable>
            ))}
          </ScrollView>
          <View style={styles.askBox}>
            <TextInput
              value={question}
              onChangeText={setQuestion}
              placeholder="Ask about this — they are notified and can reply on the to-do"
              placeholderTextColor={colors.gray[400]}
              style={styles.askInput}
              multiline
            />
            <AnimatedPressable onPress={ask} disabled={!question.trim() || sending} haptic="medium" {...glass('accent')} style={[styles.askBtn, { opacity: question.trim() && !sending ? 1 : 0.4 }]}>
              <Ionicons name="help-circle" size={16} color="#fff" />
              <Text style={styles.askText}>Ask</Text>
            </AnimatedPressable>
          </View>

          <Text style={styles.label}>Comment</Text>
          <View style={styles.askBox}>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder="Write a comment. They are notified and it shows in the activity"
              placeholderTextColor={colors.gray[400]}
              style={styles.askInput}
              multiline
              accessibilityLabel="Comment"
            />
            <AnimatedPressable onPress={sendComment} disabled={!comment.trim() || sending} haptic="medium" {...glass('accent')} style={[styles.askBtn, { opacity: comment.trim() && !sending ? 1 : 0.4 }]}>
              <Ionicons name="chatbubble" size={16} color="#fff" />
              <Text style={styles.askText}>Comment</Text>
            </AnimatedPressable>
          </View>

          <Text style={styles.label}>Activity</Text>
          <TimelineEntries entries={data.entries} userId={user?.id} limit={0} includeComments />
          <View style={{ height: spacing.lg }} />
        </ScrollView>
      )}
      <DueDatePicker
        visible={picker === 'due'} onClose={() => setPicker(null)}
        date={todo?.due_date} time={todo?.due_time}
        onChange={({ date, time }) => adjust({ due_date: date, due_time: time || null })}
      />
      <DueDatePicker
        visible={picker === 'deadline'} onClose={() => setPicker(null)}
        date={todo?.deadline_date} time={todo?.deadline_time}
        onChange={({ date, time }) => adjust({ deadline_date: date, deadline_time: time || null })}
      />
      <DueDatePicker
        visible={picker === 'remind'} onClose={() => setPicker(null)}
        date={todo?.remind_date} time={todo?.remind_time || '09:00'}
        onChange={({ date, time }) => adjust(date ? { remind_date: date, remind_time: time || todo?.remind_time || '09:00' } : { remind_date: null, remind_time: null, remind_repeat: null })}
      />
    </BottomSheet>
  );
}

/** One line of the Change box: what it is, its value, tap to change. */
function AdjustRow({ icon, label, value, onPress, styles, colors, disabled }) {
  return (
    <AnimatedPressable onPress={onPress} disabled={disabled} haptic="light" style={styles.adjustRow}>
      <Ionicons name={icon} size={17} color={colors.gray[700]} />
      <Text style={styles.adjustLabel}>{label}</Text>
      <Text style={styles.adjustValue} numberOfLines={1}>{value}</Text>
      <Ionicons name="create-outline" size={15} color={colors.gray[500]} />
    </AnimatedPressable>
  );
}

const createStyles = (colors) => StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: 8, paddingHorizontal: spacing.sm, marginRight: spacing.sm, marginBottom: 4, borderRadius: radius.md, backgroundColor: colors.gray[50] },
  stepTitle: { fontSize: fontSize.base, fontWeight: '600', color: colors.gray[900] },
  stepMeta: { fontSize: 11, color: colors.gray[500] },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: spacing.sm, paddingBottom: 6 },
  backText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.brand[700] },
  loading: { padding: spacing.xl, textAlign: 'center', color: colors.gray[500] },
  title: { fontSize: fontSize.xl, fontWeight: '800', color: colors.gray[900], paddingHorizontal: spacing.sm },
  titleDone: { textDecorationLine: 'line-through', color: colors.gray[400] },
  notes: { fontSize: fontSize.base, color: colors.gray[600], paddingHorizontal: spacing.sm, marginTop: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, paddingHorizontal: spacing.sm, marginTop: spacing.md },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.brand[50], paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  statusText: { fontSize: 12, fontWeight: '700', color: colors.brand[700] },
  who: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  whoText: { fontSize: fontSize.sm, color: colors.gray[700], fontWeight: '600' },
  label: {
    fontSize: fontSize.xs, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6,
    marginTop: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.sm,
  },
  blocker: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.md, marginHorizontal: spacing.sm, marginTop: spacing.sm },
  blockerTitle: { fontSize: fontSize.sm, fontWeight: '800', color: colors.gray[900] },
  blockerNote: { fontSize: fontSize.sm, color: colors.gray[600], marginTop: 2 },
  blockerTime: { fontSize: 11, fontWeight: '700', marginTop: 3 },
  quickRow: { gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  quick: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.full, backgroundColor: colors.gray[100] },
  quickText: { fontSize: fontSize.sm, color: colors.gray[700], fontWeight: '600' },
  askBox: { marginHorizontal: spacing.sm, backgroundColor: colors.gray[100], borderRadius: radius.lg, padding: spacing.sm },
  askInput: { minHeight: 46, maxHeight: 110, paddingHorizontal: spacing.sm, paddingVertical: 6, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' },
  askBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-end', paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.brand[600] },
  adjust: { marginHorizontal: spacing.sm, backgroundColor: colors.gray[100], borderRadius: radius.lg, paddingHorizontal: spacing.sm },
  adjustRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46 },
  adjustLabel: { width: 78, fontSize: fontSize.sm, color: colors.gray[700], fontWeight: '600' },
  adjustValue: { flex: 1, textAlign: 'right', fontSize: fontSize.sm, color: colors.gray[900] },
  prio: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.full, backgroundColor: colors.gray[200] },
  prioText: { fontSize: 12, fontWeight: '700', color: colors.gray[800] },
  askText: { color: '#fff', fontWeight: '800', fontSize: fontSize.sm },
});
