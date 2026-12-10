import { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable } from 'react-native';
import { isSharedTodo } from '../utils/todoMeta';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import api from '../api/client';
import { useColors, useTheme } from '../context/ThemeContext';
import { spacing, radius, fontSize } from '../theme/theme';
import AnimatedPressable from '../components/AnimatedPressable';
import BackTitle from '../components/BackTitle';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import { SkeletonList } from '../components/Skeleton';
import { Avatar, DueChip, EmptyHero, SectionHeader } from '../components/kit';
import ProcessProgress from '../components/ProcessProgress';
import AskWhy from '../components/todos/AskWhy';
import { progressMapOf } from '../utils/progress';
import { HealthPill, useNowTick } from '../components/todos/TimeHealth';
import MonitorTodoSheet from '../components/todos/MonitorTodoSheet';
import { HealthBar, Stat, Avg } from './TeamMonitorScreen';
import { WEEKDAYS_SHORT, parseYmd, addDays, formatDayHeader, toYmd, timeAgo } from '../utils/dates';
import { describeEntry, formatSeconds, formatRatio, healthColor, todoHealth, todoMetrics, formatSecondsShort, STATUS } from '../utils/timeline';
import { glass } from '../theme/glass';
import PeriodChips, { periodParams } from '../components/todos/PeriodChips';
import MonitorFilter, { monitorModel, passesMonitor } from '../components/monitor/MonitorFilter';
import { firstName } from '../utils/names';
import DepartmentLabel from '../components/departments/DepartmentLabel';

const RANGES = [7, 30, 90];
// The same Excel-style filter as the Team monitor and the boards. Open work is the default; a picked day shows what was finished.
const OPEN_ONLY = { cols: {}, hide_done: true };
const DONE_ONLY = { cols: { status: ['l:done'] } };
const QUICK = [['hide_done', 'Hide done']];

export default function PersonMonitorScreen() {
  const colors = useColors();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const route = useRoute();
  const { personId, name } = route.params || {};
  const now = useNowTick(60000);
  const [days, setDays] = useState(route.params?.days || 30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [denied, setDenied] = useState(false); // 401/403: the person may not see this, so retrying is pointless
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('todos'); // todos | activity
  const [filters, setFilters] = useState(OPEN_ONLY);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async (range = days) => {
    try {
      const res = await api.get(`/monitor/people/${personId}`, { params: periodParams(range), __skipOops: true });
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load this person'); setDenied([401, 403].includes(err.response?.status));
    }
  }, [personId, days]);

  useFocusEffect(useCallback(() => { load(days); }, [load, days]));

  const person = data?.person;
  const stats = data?.stats;
  const today = data?.today;

  const model = useMemo(() => monitorModel(data?.todos), [data]);
  const todos = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.todos
      .filter((t) => !q || t.title.toLowerCase().includes(q) || (t.labels || []).some((l) => l.includes(q.replace(/^\+/, ''))));
    const filtered = list.filter((t) => !(filters.hide_done && t.is_done) && passesMonitor(t, model, filters.cols));
    // Worst first for open work, newest first for finished.
    const rank = { red: 0, orange: 1, green: 2, none: 3 };
    // A sub-task sits under its parent when the parent is shown; otherwise (searching, or a filter hid the parent) it stands alone.
    const shown = new Set(filtered.map((t) => t.id));
    const roots = filtered.filter((t) => !t.parent_id || !shown.has(t.parent_id));
    roots.sort((a, b) => {
      if (a.is_done !== b.is_done) return a.is_done ? 1 : -1;
      if (a.is_done) return new Date(b.done_at) - new Date(a.done_at);
      return rank[todoHealth(a, now).level] - rank[todoHealth(b, now).level];
    });
    return roots;
  }, [data, query, filters, model, now]);

  // Every sub-task of a row, whatever the filter (the parent's steps are part of it), in tree order.
  // How far each task has got, counted from its sub-tasks (events), so the people above see the real progress.
  const progressMap = useMemo(() => progressMapOf(data?.todos || []), [data]);
  const childrenOf = useMemo(() => {
    const map = new Map();
    for (const t of data?.todos || []) {
      if (!t.parent_id) continue;
      if (!map.has(t.parent_id)) map.set(t.parent_id, []);
      map.get(t.parent_id).push(t);
    }
    return map;
  }, [data]);

  const week = useMemo(() => {
    if (!data) return [];
    const byDay = new Map(data.week.map((w) => [w.day, w.count]));
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(data.today, i - 6);
      return { day, count: byDay.get(day) || 0 };
    });
  }, [data]);
  const weekMax = Math.max(1, ...week.map((w) => w.count));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <BackTitle title={person?.name || name || 'Person'} style={styles.title} />
        {!!person && (
          <View style={styles.personRow}>
            <Avatar name={person.name} uri={person.profile_picture} size={36} />
            <View style={{ flex: 1 }}>
              <Text style={styles.personTitle} numberOfLines={1}>{[person.display_title, person.businesses?.[0]].filter(Boolean).join(' · ') || `@${person.username}`}</Text>
              {!!person.last_seen && <Text style={styles.lastSeen}>Last seen {timeAgo(person.last_seen)}</Text>}
            </View>
          </View>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 60 + insets.bottom }}
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(days); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.ranges}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            <PeriodChips value={days} ranges={RANGES} onChange={(v) => { setDays(v); load(v); if (typeof v === 'string') setFilters(DONE_ONLY); }} />
          </ScrollView>
        </View>

        {!data && !error && <SkeletonList count={4} type="notification" />}
        {!!error && <EmptyHero icon="lock-closed" title={denied ? "Not available" : "Could not load"} message={error} onRetry={denied ? undefined : () => load(days)} />}

        {stats && (
          <View {...glass('card')} style={styles.card}>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Open" value={stats.open} />
              <Stat label="Overdue" value={stats.overdue} level={stats.overdue ? 'red' : null} />
              <Stat label="Stuck" value={stats.blocked} level={stats.blocked ? 'orange' : null} />
              <Stat label="Done" value={stats.completed} level={stats.completed ? 'green' : null} />
              <Stat label="Steps done" value={stats.steps?.finished || 0} level={stats.steps?.finished ? 'green' : null} />
            </View>
            <HealthBar health={stats.health} height={10} />
            <View style={styles.avgRow}>
              <Avg label="On time" value={stats.on_time_rate === null ? '–' : `${stats.on_time_rate}%`} level={stats.on_time_rate === null ? null : stats.on_time_rate >= 80 ? 'green' : stats.on_time_rate >= 50 ? 'orange' : 'red'} />
              <Avg label="Due dates moved" value={stats.reschedules} level={stats.reschedules >= 5 ? 'red' : stats.reschedules >= 2 ? 'orange' : null} />
            </View>
            <View style={styles.bars}>
              {week.map((w) => (
                <View key={w.day} style={styles.barCol}>
                  <Text style={styles.barCount}>{w.count || ''}</Text>
                  <View style={[styles.bar, { height: Math.max(4, Math.round((w.count / weekMax) * 44)), backgroundColor: w.day === today ? healthColor('green', theme) : colors.gray[300] }]} />
                  <Text style={styles.barLabel}>{WEEKDAYS_SHORT[parseYmd(w.day).getDay()][0]}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {data && (
          <>
            <View style={styles.tabs}>
              {[['todos', 'To-dos'], ['activity', 'Activity']].map(([key, label]) => (
                <AnimatedPressable key={key} onPress={() => setTab(key)} haptic="light" style={[styles.tab, tab === key && styles.tabActive]}>
                  <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
                </AnimatedPressable>
              ))}
            </View>

            {tab === 'todos' ? (
              <>
                <View {...glass('card')} style={styles.searchBox}>
                  <Ionicons name="search" size={16} color={colors.gray[400]} />
                  <TextInput value={query} onChangeText={setQuery} placeholder={`Search ${firstName(person?.name) || 'their'} to-dos`} placeholderTextColor={colors.gray[400]} style={styles.searchInput} />
                </View>
                <View style={[styles.filters, { flexDirection: 'row', alignItems: 'center' }]}>
                  <MonitorFilter rows={data.todos} model={model} filters={filters} onChange={setFilters} quick={QUICK} shown={todos.length} total={data.todos.length} />
                </View>
                {todos.map((t) => (
                  <TodoBranch key={t.id} todo={t} depth={0} childrenOf={childrenOf} progress={progressMap} personId={person?.id} now={now} onOpen={setOpenId} />
                ))}
                {!todos.length && <EmptyHero icon="checkmark-done" title="Nothing here" message="No to-dos match this view." />}
              </>
            ) : (
              <ActivityFeed items={data.activity} />
            )}
          </>
        )}
      </ScrollView>

      <MonitorTodoSheet todoId={openId} onClose={() => setOpenId(null)} />
    </View>
  );
}

/** A to-do and its sub-tasks, each level indented under the one above, with a line down the side and a fold button. */
function TodoBranch({ todo, depth, childrenOf, progress, personId, now, onOpen }) {
  const colors = useColors();
  const kids = childrenOf.get(todo.id) || [];
  const [folded, setFolded] = useState(false);
  return (
    <>
      <TodoRow
        todo={todo} depth={depth} subCount={kids.length} progress={kids.length ? progress.get(todo.id) : null} personId={personId} now={now}
        onPress={() => onOpen(todo.id)} folded={folded} onFold={kids.length ? () => setFolded((f) => !f) : null}
      />
      {!!kids.length && !folded && (
        <View style={{ position: 'relative' }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: spacing.lg + (depth + 1) * 18 - 11, top: 0, bottom: 10, width: 2, borderRadius: 1, backgroundColor: colors.gray[200] }} />
          {kids.map((k) => (
            <TodoBranch key={k.id} todo={k} depth={depth + 1} childrenOf={childrenOf} progress={progress} personId={personId} now={now} onOpen={onOpen} />
          ))}
        </View>
      )}
    </>
  );
}

function TodoRow({ todo, depth = 0, subCount = 0, progress = null, personId, now, onPress, folded = false, onFold = null }) {
  const colors = useColors();
  const health = todoHealth(todo, now);
  const m = todoMetrics(todo, now);
  const mine = todo.assignee_id === personId;
  let pill = null;
  if (todo.is_done) {
    pill = health.level === 'none' ? null : { level: health.level, label: health.reasons[0] };
  } else if (todo.status === 'blocked') {
    pill = { level: health.level === 'red' ? 'red' : 'orange', label: `Stuck ${formatSecondsShort(m.status_s.blocked)}`, icon: 'hand-left' };
  } else if (health.level !== 'none') {
    pill = { level: health.level, label: health.reasons[0] || 'On track' };
  }
  return (
    <AnimatedPressable onPress={onPress} haptic="light" style={{
      marginRight: spacing.lg, marginLeft: spacing.lg + depth * 18, marginTop: depth ? 4 : spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.white,
      borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200], gap: 6,
    }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        {!!onFold && (
          <Pressable onPress={onFold} hitSlop={8} accessibilityLabel={folded ? 'Show steps' : 'Hide steps'} style={{ marginTop: 1 }}>
            <Ionicons name={folded ? 'chevron-forward' : 'chevron-down'} size={16} color={colors.gray[600]} />
          </Pressable>
        )}
        <Ionicons name={STATUS[todo.is_done ? 'done' : todo.status].icon} size={18} color={colors.gray[500]} style={{ marginTop: 1 }} />
        <Text style={{ flex: 1, fontSize: fontSize.base, fontWeight: '600', color: todo.is_done ? colors.gray[400] : colors.gray[900], textDecorationLine: todo.is_done ? 'line-through' : 'none' }} numberOfLines={2}>{todo.title}</Text>
      </View>
      {subCount > 0 && progress && <ProcessProgress p={progress} compact />}
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm }}>
        {!!pill && <HealthPill level={pill.level} label={pill.label} icon={pill.icon} compact />}
        <DueChip date={todo.due_date} time={todo.due_time} recurrence={todo.recurrence} done={todo.is_done} compact />
                {!mine && !!todo.assignee_name && <Text style={{ fontSize: 11, color: colors.gray[500] }}>→ {firstName(todo.assignee_name)}</Text>}
        {mine && isSharedTodo(todo) && <Text style={{ fontSize: 11, color: colors.gray[500] }}>shared</Text>}
        {subCount > 0 && <Text style={{ fontSize: 11, color: colors.gray[500] }}>{folded ? `${subCount} ${subCount === 1 ? 'step' : 'steps'} hidden` : `${subCount} ${subCount === 1 ? 'step' : 'steps'}`}</Text>}
        {todo.comment_count > 0 && <Text style={{ fontSize: 11, color: colors.gray[500] }}>{todo.comment_count} comments</Text>}
        {!!todo.business_name && <Text style={{ fontSize: 11, color: colors.gray[500], fontWeight: '600' }}>{todo.business_name}</Text>}
        {!!todo.department_name && depth === 0 && <DepartmentLabel name={todo.department_name} small />}
        {/* A step that is not done, or a task that has stalled: ask the person why, right here. */}
        {!todo.is_done && (depth > 0 || progress?.stalled) && (
          <AskWhy
            todoId={todo.id}
            suggestion={depth > 0 ? `Why is "${todo.title}" not done yet?` : `Nothing has been finished on this for ${progress.idleDays} days. What is holding it up?`}
          />
        )}
      </View>
    </AnimatedPressable>
  );
}

function ActivityFeed({ items }) {
  const colors = useColors();
  const groups = useMemo(() => {
    const out = [];
    items.forEach((e) => {
      const day = toYmd(new Date(e.created_at));
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(e);
      else out.push({ day, items: [e] });
    });
    return out;
  }, [items]);
  if (!items.length) return <EmptyHero icon="pulse" title="No activity yet" message="Everything they do on their to-dos shows up here." />;
  return (
    <View style={{ paddingHorizontal: spacing.lg }}>
      {groups.map((g) => (
        <View key={g.day}>
          <SectionHeader title={formatDayHeader(g.day)} count={g.items.length} />
          {g.items.map((e) => {
            const d = describeEntry(e, e.user_name || 'Someone');
            return (
              <View key={e.id} style={{ flexDirection: 'row', gap: spacing.md, paddingVertical: 7 }}>
                <Ionicons name={d.icon} size={18} color={colors.gray[500]} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: fontSize.sm, color: colors.gray[900], fontWeight: '600' }}>{d.title}</Text>
                  <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }} numberOfLines={1}>{e.todo_title}{d.detail ? ` — ${d.detail}` : ''}</Text>
                  <Text style={{ fontSize: 11, color: colors.gray[400] }}>{timeAgo(e.created_at)}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.page },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  title: { fontSize: fontSize.xxl, fontWeight: '800', color: colors.gray[900], letterSpacing: -0.4 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  personTitle: { fontSize: fontSize.sm, color: colors.gray[600], fontWeight: '600' },
  lastSeen: { fontSize: fontSize.xs, color: colors.gray[400] },
  ranges: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  card: {
    marginHorizontal: spacing.lg, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.white, gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200],
  },
  avgRow: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.gray[200] },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 76, paddingTop: spacing.sm },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  bar: { width: 16, borderRadius: 5 },
  barCount: { fontSize: 10, color: colors.gray[500], fontWeight: '700', minHeight: 12 },
  barLabel: { fontSize: 10, color: colors.gray[400] },
  tabs: { flexDirection: 'row', marginHorizontal: spacing.lg, marginTop: spacing.lg, backgroundColor: colors.gray[100], borderRadius: radius.lg, padding: 3 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.md },
  tabActive: { backgroundColor: colors.white },
  tabText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[500] },
  tabTextActive: { color: colors.gray[900] },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md,
    backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200],
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' },
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
