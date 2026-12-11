import { useCallback, useMemo, useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { glass } from '../../theme/glass';
import AnimatedPressable from '../AnimatedPressable';
import BackTitle from '../BackTitle';
import { BrandedRefresh } from '../BrandedRefreshControl';
import { SkeletonList } from '../Skeleton';
import { EmptyHero } from '../kit';
import MonitorTodoSheet from '../todos/MonitorTodoSheet';
import { STATUS } from '../../utils/timeline';
import { todayYmd, daysFromToday, formatDue, formatTime } from '../../utils/dates';

const STATUS_HUE = { in_progress: 'amber', blocked: 'red', in_review: 'purple', done: 'green' };

// The groups, in the order a manager reads them. "Late" means the same here as in the numbers on the person's card:
// the due date (and time, if any) has passed.
const GROUPS = [
  { key: 'overdue', label: 'Overdue', alert: true },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'nodate', label: 'No date' },
  { key: 'done', label: 'Done' },
];

function groupOf(t, today, now) {
  if (t.is_done) return 'done';
  if (!t.due_date) return 'nodate';
  const late = t.due_at ? new Date(t.due_at).getTime() < now : t.due_date < today;
  if (late) return 'overdue';
  return t.due_date === today ? 'today' : 'upcoming';
}

function dueText(t, group) {
  if (group === 'done') return '';
  if (!t.due_date) return 'No due date';
  const time = t.due_time ? ` ${formatTime(t.due_time)}` : '';
  const late = group === 'overdue' ? -daysFromToday(t.due_date) : 0;
  const day = formatDue(t.due_date).replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase());
  return `Due ${day}${time}${late > 0 ? ` · ${late} ${late === 1 ? 'day' : 'days'} late` : ''}`;
}

/**
 * The Team monitor's first view of one person: their tasks as a plain list grouped by when they are due, with only a
 * search box. A task opens the manager's window (comment, ask why, change dates). Steps are counted on their task and
 * listed in that window; `onOpenBoard` opens the full board for anyone who wants the table and its filters.
 */
export default function PersonTaskList({ personId, name, onOpenBoard }) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [denied, setDenied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/monitor/people/${personId}/board`, { __skipOops: true });
      setItems(res.data.items || []);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load these tasks');
      setDenied([401, 403, 404].includes(err.response?.status));
    }
  }, [personId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Tasks, plus any step whose task is not on this person's list (otherwise it would be nowhere).
  const tasks = useMemo(() => {
    const ids = new Set((items || []).map((t) => t.id));
    return (items || []).filter((t) => !t.parent_id || !ids.has(t.parent_id));
  }, [items]);

  const today = todayYmd();
  const q = query.trim().toLowerCase();
  const grouped = useMemo(() => {
    const now = Date.now();
    const out = { overdue: [], today: [], upcoming: [], nodate: [], done: [] };
    tasks
      .filter((t) => !q || `${t.title} ${t.business_name || ''}`.toLowerCase().includes(q))
      .forEach((t) => out[groupOf(t, today, now)].push(t));
    out.done.sort((a, b) => String(b.done_at || '').localeCompare(String(a.done_at || '')));
    return out;
  }, [tasks, q, today]);

  const open = tasks.filter((t) => !t.is_done);
  const lateCount = open.filter((t) => groupOf(t, today, Date.now()) === 'overdue').length;
  const found = Object.values(grouped).some((list) => list.length);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 60 + insets.bottom }]}
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        <BackTitle title={name} style={styles.title} />
        {!!items && (
          <View style={styles.summaryRow}>
            <Text style={styles.summary}>
              {open.length} open{lateCount ? <Text style={{ color: colors.red[700], fontWeight: '700' }}> · {lateCount} overdue</Text> : null}
            </Text>
            <AnimatedPressable onPress={onOpenBoard} accessibilityRole="link" style={styles.boardLink}>
              <Text style={styles.boardLinkText}>Open full board</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.brand[700]} />
            </AnimatedPressable>
          </View>
        )}

        {!items && !error && <SkeletonList count={5} type="notification" />}
        {!!error && !items && <EmptyHero icon="lock-closed" title={denied ? 'Not available' : 'Could not load'} message={error} onRetry={denied ? undefined : load} />}

        {!!items && (
          <>
            <View {...glass('card')} style={styles.searchBox}>
              <Ionicons name="search" size={16} color={colors.gray[400]} />
              <TextInput value={query} onChangeText={setQuery} placeholder="Search tasks" placeholderTextColor={colors.gray[400]} style={styles.searchInput} />
            </View>

            {!found && <EmptyHero icon="checkmark-done" title="Nothing here" message={q ? 'No task matches this search.' : `${name} has no tasks.`} />}

            {GROUPS.map(({ key, label, alert }) => {
              const list = grouped[key];
              if (!list.length) return null;
              // Finished work stays folded until asked for; a search opens it.
              const folded = key === 'done' && !showDone && !q;
              const Head = key === 'done' ? AnimatedPressable : View;
              return (
                <View key={key} style={{ marginTop: spacing.lg }}>
                  <Head onPress={key === 'done' ? () => setShowDone((v) => !v) : undefined} accessibilityRole={key === 'done' ? 'button' : 'header'} style={styles.groupHead}>
                    <Text style={[styles.groupLabel, alert && { color: colors.red[700] }]}>{label}</Text>
                    <Text style={styles.groupCount}>{list.length}</Text>
                    {key === 'done' && <Ionicons name={folded ? 'chevron-forward' : 'chevron-down'} size={14} color={colors.gray[500]} />}
                  </Head>
                  {!folded && (
                    <View style={styles.card}>
                      {list.map((t, i) => (
                        <TaskRow key={t.id} todo={t} group={key} first={i === 0} onPress={() => setOpenId(t.id)} />
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
      <MonitorTodoSheet todoId={openId} onClose={() => setOpenId(null)} onChanged={load} />
    </View>
  );
}

/** One task: its whole name, then status, due date, steps and company on the line under it. */
function TaskRow({ todo, group, first, onPress }) {
  const colors = useColors();
  const status = todo.is_done ? 'done' : todo.status || 'todo';
  const hue = STATUS_HUE[status];
  const done = group === 'done';
  const rest = [
    dueText(todo, group),
    todo.subtask_count > 0 ? `${todo.subtask_done_count || 0} of ${todo.subtask_count} steps` : '',
    todo.business_name || '',
  ].filter(Boolean).join(' · ');
  return (
    <AnimatedPressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 12, paddingHorizontal: spacing.md, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderColor: colors.gray[200] }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontSize: fontSize.base, fontWeight: '600', color: done ? colors.gray[500] : colors.gray[900], textDecorationLine: done ? 'line-through' : 'none' }}>{todo.title}</Text>
        <Text style={{ fontSize: fontSize.sm, color: colors.gray[600] }}>
          <Text style={{ fontWeight: '700', color: hue ? colors[hue][700] : colors.gray[700] }}>{STATUS[status]?.label || status}</Text>
          {rest ? ` · ${rest}` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.gray[400]} />
    </AnimatedPressable>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.page },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  title: { fontSize: fontSize.xxl, fontWeight: '800', color: colors.gray[900] },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm, marginTop: 4 },
  summary: { fontSize: fontSize.sm, color: colors.gray[600] },
  boardLink: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
  boardLinkText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.brand[700] },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, paddingHorizontal: spacing.md,
    backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200],
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 6 },
  groupLabel: { fontSize: fontSize.md, fontWeight: '700', color: colors.gray[900] },
  groupCount: { fontSize: fontSize.sm, color: colors.gray[500] },
  card: { borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200], overflow: 'hidden' },
});
