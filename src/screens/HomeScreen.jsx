import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTodos } from '../context/TodoContext';
import { useChat } from '../context/ChatContext';
import { useEngage } from '../context/EngageContext';
import { useNotifications } from '../context/NotificationContext';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, type } from '../theme/theme';
import { glass } from '../theme/glass';
import useIsDesktop from '../hooks/useBreakpoint';
import useAi from '../hooks/useAi';
import AnimatedPressable from '../components/AnimatedPressable';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import { SkeletonList } from '../components/Skeleton';
import { Avatar, DueChip, IconButton, TodoCheckbox } from '../components/kit';
import TodoDetailSheet from '../components/todos/TodoDetailSheet';
import DraftReviewSheet from '../components/drafts/DraftReviewSheet';
import { asControl } from '../components/plan/model';
import { readCache, writeCache } from '../utils/screenCache';
import { useFreshness } from '../utils/freshness';
import { greeting, todayYmd, formatDue, toYmd, WEEKDAYS, MONTHS_SHORT } from '../utils/dates';
import { openPalette, openQuickAdd } from '../utils/events';
import { openTab, openTimebox } from '../navigation/navigationRef';
import { firstName } from '../utils/names';

const hhmm = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

function Section({ title, count, action, onAction }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 }}>
      <Text accessibilityRole="header" style={{ ...type.headline, color: colors.gray[900] }}>{title}</Text>
      {count > 0 && <Text style={{ ...type.caption, color: colors.gray[500] }}>{count}</Text>}
      <View style={{ flex: 1 }} />
      {!!onAction && (
        <AnimatedPressable onPress={onAction} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${action}: ${title}`}>
          <Text style={{ ...type.callout, fontWeight: '600', color: colors.brand[700] }}>{action}</Text>
        </AnimatedPressable>
      )}
    </View>
  );
}

function Panel({ children, style }) {
  const colors = useColors();
  return (
    <View {...glass('card')} style={[{ backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.gray[200], paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: spacing.xs }, style]}>
      {children}
    </View>
  );
}

/** A button on the indigo focus card: white (main) or outlined. */
function CardButton({ label, main, onPress }) {
  return (
    <AnimatedPressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label} haptic="light"
      style={{ minHeight: 36, paddingHorizontal: spacing.lg, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? '#FFFFFF' : 'transparent', borderWidth: 1, borderColor: main ? '#FFFFFF' : '#A7A0FF' }}
    >
      <Text style={{ ...type.callout, fontWeight: '700', color: main ? '#3730A3' : '#FFFFFF' }}>{label}</Text>
    </AnimatedPressable>
  );
}

/**
 * Home: the first page. The one task to do next, who is waiting on you, what is due today, and (on a wide
 * screen) today's time blocks, meetings and the week so far. The ranking is the same plan "My work" shows
 * (GET /me/plan), so nothing is worked out twice.
 */
export default function HomeScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const ai = useAi();
  const { user } = useAuth();
  const { todos, fetchTodos, toggleTodo } = useTodos();
  const { subscribe } = useChat();
  const { loadRecap } = useEngage();
  const { unreadCount } = useNotifications();
  const [plan, setPlan] = useState(() => readCache('mywork:plan'));
  const [work, setWork] = useState(() => readCache('mywork:work'));
  const [day, setDay] = useState(() => readCache('home:day'));
  const [meetings, setMeetings] = useState(() => readCache('home:meetings') || []);
  const [week, setWeek] = useState(() => readCache('home:week'));
  const [skip, setSkip] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [review, setReview] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const guard = useFreshness();
  const timer = useRef(null);
  const today = todayYmd();

  const loadPlan = useCallback(async () => {
    try {
      await guard.fresh(
        () => Promise.all([api.get('/me/plan', { __skipOops: true }), api.get('/me/work', { __skipOops: true })]),
        ([p, w]) => {
          writeCache('mywork:plan', p.data); writeCache('mywork:work', w.data);
          setPlan(p.data); setWork(w.data); setError(null);
        }
      );
    } catch (e) {
      setError(e?.response?.data?.error || 'Could not work out what to do next');
    }
  }, [guard]);

  // The side column fills in on its own: a slow or missing answer there never holds up the tasks.
  const loadSide = useCallback(() => {
    if (!desktop) return;
    api.get(`/timebox/day/${todayYmd()}`, { __skipOops: true })
      .then((r) => { writeCache('home:day', r.data); setDay(r.data); }).catch(() => {});
    api.get('/meetings', { params: { when: 'upcoming' }, __skipOops: true })
      .then((r) => { writeCache('home:meetings', r.data.meetings); setMeetings(r.data.meetings || []); }).catch(() => {});
    loadRecap(0).then((r) => { writeCache('home:week', r); setWeek(r); }).catch(() => {});
  }, [desktop, loadRecap]);

  useFocusEffect(useCallback(() => { loadPlan(); loadSide(); }, [loadPlan, loadSide]));
  useEffect(() => {
    const again = () => { clearTimeout(timer.current); timer.current = setTimeout(loadPlan, 500); };
    const offTodo = subscribe('todo:changed', again);
    const offNote = subscribe('notification:new', again);
    return () => { offTodo?.(); offNote?.(); clearTimeout(timer.current); };
  }, [subscribe, loadPlan]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchTodos(), loadPlan()]);
    loadSide();
    setRefreshing(false);
  }, [fetchTodos, loadPlan, loadSide]);

  const items = useMemo(() => (plan?.items || []).map(asControl), [plan]);
  const byId = useMemo(() => new Map(items.map((t) => [t.id, t])), [items]);
  // The tasks that can be started now, first one first: "Skip" walks down this list.
  const queue = useMemo(() => {
    const ids = [plan?.first?.kind === 'task' ? plan.first.id : null, ...(plan?.order || [])];
    return [...new Set(ids)].map((id) => byId.get(id)).filter((t) => t && !t.is_done && t.plan?.rank);
  }, [plan, byId]);
  const focus = queue.length ? queue[skip % queue.length] : null;
  const unblock = plan?.first?.kind === 'unblock' ? plan.first.action : null;

  const mine = useMemo(
    () => todos.filter((t) => t.review_state !== 'rejected' && (t.business_id ? (t.assignee_id === user?.id && t.review_state === 'accepted') : true)),
    [todos, user?.id]
  );
  const due = useMemo(
    () => mine.filter((t) => !t.is_done && t.due_date && t.due_date <= today).sort((a, b) => a.due_date.localeCompare(b.due_date)),
    [mine, today]
  );
  const doneToday = useMemo(() => mine.filter((t) => t.is_done && t.done_at && toYmd(new Date(t.done_at)) === today).length, [mine, today]);
  const waiting = work?.waiting_on_me || [];
  const drafts = work?.drafts?.count || 0;

  const agenda = useMemo(() => {
    const blocks = (day?.date && day.date !== today ? [] : day?.box?.blocks || []).map((b) => ({
      key: `b${b.start}`, at: b.start, label: `${b.start} to ${b.end}`, title: b.text || byId.get(b.todo_id)?.title || 'Time block', todoId: b.todo_id, icon: 'time-outline',
    }));
    const meets = meetings
      .filter((m) => m.scheduled_start && toYmd(new Date(m.scheduled_start)) === today)
      .map((m) => {
        const d = new Date(m.scheduled_start);
        return { key: `m${m.meeting_id}`, at: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, label: hhmm(m.scheduled_start), title: m.meeting_title, meeting: true, icon: 'videocam-outline' };
      });
    return [...blocks, ...meets].sort((a, b) => a.at.localeCompare(b.at));
  }, [day, meetings, byId, today]);

  const now = new Date();
  const dateLine = `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTHS_SHORT[now.getMonth()]}`;

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: desktop ? 56 : 64, paddingHorizontal: desktop ? spacing.xl : spacing.lg, backgroundColor: colors.white, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text accessibilityRole="header" numberOfLines={1} style={{ ...(desktop ? type.title : type.largeTitle), color: colors.gray[900] }}>
          {greeting()}{desktop ? `, ${firstName(user?.name)}` : ''}
        </Text>
        <Text style={{ ...type.caption, color: colors.gray[500] }}>{dateLine}</Text>
      </View>
      {desktop && !!ai && <IconButton icon="sparkles-outline" accessibilityLabel="Ask the assistant" onPress={() => navigation.navigate('Assistant')} />}
      {!desktop && <IconButton icon="search-outline" accessibilityLabel="Search" onPress={openPalette} />}
      <IconButton icon="notifications-outline" accessibilityLabel="Inbox" badge={unreadCount} onPress={() => navigation.navigate('Notifications')} />
    </View>
  );

  let hero = null;
  if (focus) {
    const facts = [focus.due_date && `Due ${formatDue(focus.due_date)}`, focus.business_name || 'Personal'].filter(Boolean).join(' · ');
    hero = (
      <View style={{ borderRadius: 16, backgroundColor: '#4F46E5', backgroundImage: 'linear-gradient(135deg,#3B32C4,#5B4FF0)', padding: desktop ? spacing.xl : spacing.lg, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="flash" size={14} color="#FFFFFF" />
          <Text style={{ ...type.caption, fontWeight: '600', color: '#FFFFFF', flex: 1 }}>Do this next</Text>
          <Text style={{ ...type.caption, color: '#E4E2FF' }}>{(skip % queue.length) + 1} of {queue.length}</Text>
        </View>
        <Text numberOfLines={3} style={{ fontSize: desktop ? 22 : 18, lineHeight: desktop ? 29 : 24, fontWeight: '700', color: '#FFFFFF' }}>{focus.title}</Text>
        <Text style={{ ...type.callout, color: '#E4E2FF' }}>{facts}</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <CardButton main label="Open" onPress={() => setOpenId(focus.id)} />
          {queue.length > 1 && <CardButton label="Skip" onPress={() => setSkip((n) => n + 1)} />}
        </View>
      </View>
    );
  } else if (unblock) {
    hero = (
      <Panel>
        <Text style={{ ...type.caption, color: colors.gray[500] }}>Do this next</Text>
        <AnimatedPressable onPress={() => setOpenId(unblock.todo_id || plan.first.id)} accessibilityRole="button" accessibilityLabel={unblock.text}>
          <Text style={{ ...type.title, color: colors.gray[900] }}>{unblock.text}</Text>
        </AnimatedPressable>
      </Panel>
    );
  } else if (plan && !due.length) {
    hero = (
      <Panel style={doneToday ? { backgroundColor: colors.green[50], borderColor: colors.green[100] } : null}>
        <Text style={{ ...type.title, color: doneToday ? colors.green[600] : colors.gray[900] }}>{doneToday ? 'Day complete' : 'A clear day'}</Text>
        <Text style={{ ...type.body, color: colors.gray[600] }}>{doneToday ? `${doneToday} done today. Nothing else is due.` : 'Nothing is due today.'}</Text>
        <AnimatedPressable onPress={() => openQuickAdd()} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' }}>
          <Text style={{ ...type.callout, fontWeight: '600', color: colors.brand[700] }}>Add a task</Text>
        </AnimatedPressable>
      </Panel>
    );
  }

  const left = (
    <View style={{ flex: desktop ? 1 : undefined, gap: spacing.md, minWidth: 0 }}>
      {drafts > 0 && (
        <AnimatedPressable onPress={() => setReview(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.brand[50], borderRadius: radius.xl, padding: spacing.md }}>
          <Ionicons name="mic-outline" size={18} color={colors.brand[700]} />
          <Text style={{ ...type.callout, color: colors.gray[900], flex: 1 }}>{drafts} task{drafts === 1 ? '' : 's'} from meetings wait for your OK</Text>
          <Text style={{ ...type.callout, fontWeight: '600', color: colors.brand[700] }}>Review</Text>
        </AnimatedPressable>
      )}
      {hero}
      {waiting.length > 0 && (
        <Panel>
          <Section title="Waiting on you" count={waiting.length} action="All" onAction={() => navigation.navigate('Review')} />
          {waiting.slice(0, 4).map((t, i) => (
            <AnimatedPressable key={t.id} onPress={() => setOpenId(t.id)} accessibilityLabel={t.title} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: desktop ? 46 : 58, borderTopWidth: i ? 1 : 0, borderColor: colors.gray[200] }}>
              <Avatar name={t.assignee_name || t.business_name || t.title} size={28} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ ...type.callout, color: colors.gray[900] }}>{t.title}</Text>
                <Text numberOfLines={1} style={{ ...type.caption, color: colors.gray[500] }}>{[t.assignee_name, t.business_name || 'Personal', t.due_date && formatDue(t.due_date)].filter(Boolean).join(' · ')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.gray[400]} />
            </AnimatedPressable>
          ))}
        </Panel>
      )}
      <Panel>
        <Section title="Today" count={due.length} action="All tasks" onAction={() => openTab('Todos')} />
        {due.slice(0, 8).map((t, i) => (
          <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: desktop ? 40 : 58, borderTopWidth: i ? 1 : 0, borderColor: colors.gray[200] }}>
            <TodoCheckbox checked={t.is_done} priority={t.priority} onPress={() => toggleTodo(t)} size={20} />
            <AnimatedPressable onPress={() => setOpenId(t.id)} accessibilityLabel={t.title} style={{ flex: 1, minWidth: 0, flexDirection: desktop ? 'row' : 'column', alignItems: desktop ? 'center' : 'flex-start', gap: desktop ? spacing.md : 3 }}>
              <Text numberOfLines={1} style={{ ...type.body, color: colors.gray[900], flex: desktop ? 1 : undefined }}>{t.title}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                {!!t.business_name && <Text numberOfLines={1} style={{ ...type.caption, color: colors.gray[600] }}>{t.business_name}</Text>}
                <DueChip date={t.due_date} time={t.due_time} compact />
              </View>
            </AnimatedPressable>
          </View>
        ))}
        {!due.length && <Text style={{ ...type.body, color: colors.gray[500], paddingVertical: spacing.sm }}>Nothing is due today.</Text>}
      </Panel>
    </View>
  );

  const side = desktop && (
    <View style={{ width: 360, gap: spacing.md }}>
      <Panel>
        <Section title="Your day" action="Plan" onAction={() => openTimebox(today)} />
        {agenda.map((a, i) => (
          <AnimatedPressable
            key={a.key} accessibilityLabel={a.title}
            onPress={() => (a.meeting ? navigation.navigate('Meetings') : a.todoId ? setOpenId(a.todoId) : openTimebox(today))}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40, borderTopWidth: i ? 1 : 0, borderColor: colors.gray[200] }}
          >
            <Ionicons name={a.icon} size={15} color={colors.brand[600]} />
            <Text numberOfLines={1} style={{ ...type.callout, color: colors.gray[900], flex: 1 }}>{a.title}</Text>
            <Text style={{ ...type.caption, color: colors.gray[500] }}>{a.label}</Text>
          </AnimatedPressable>
        ))}
        {!agenda.length && <Text style={{ ...type.body, color: colors.gray[500], paddingVertical: spacing.sm }}>No time blocks or meetings yet.</Text>}
      </Panel>
      {!!week?.current && (
        <Panel>
          <Section title="This week" action="Week in review" onAction={() => navigation.navigate('Progress', { tab: 'recap' })} />
          <View style={{ flexDirection: 'row', gap: spacing.xl, paddingTop: spacing.xs }}>
            {[['Finished', week.current.completed], ['On time', week.current.on_time_rate === null ? '-' : `${week.current.on_time_rate}%`], ['Updates', week.current.updates]].map(([label, value]) => (
              <View key={label}>
                <Text style={{ ...type.largeTitle, color: colors.gray[900] }}>{value}</Text>
                <Text style={{ ...type.caption, color: colors.gray[500] }}>{label}</Text>
              </View>
            ))}
          </View>
        </Panel>
      )}
      <Panel>
        <Section title="Stand-up" action="Open" onAction={() => navigation.navigate('Progress', { tab: 'standup' })} />
      </Panel>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      {header}
      <ScrollView
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={refresh} />}
        contentContainerStyle={{ padding: desktop ? spacing.xl : spacing.lg, paddingBottom: 120, gap: spacing.md }}
      >
        {!plan && !error && <SkeletonList count={4} />}
        {!!error && !plan && (
          <AnimatedPressable onPress={loadPlan} accessibilityRole="button">
            <Text style={{ ...type.body, color: colors.red[600] }}>{error}. Tap to try again.</Text>
          </AnimatedPressable>
        )}
        <View style={{ flexDirection: desktop ? 'row' : 'column', alignItems: desktop ? 'flex-start' : 'stretch', gap: spacing.lg }}>
          {left}
          {side}
        </View>
        {!desktop && (
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            {[
              ['Plan my day', 'time-outline', () => openTimebox(today)],
              ['Stand-up', 'megaphone-outline', () => navigation.navigate('Progress', { tab: 'standup' })],
              ['My progress', 'trending-up-outline', () => navigation.navigate('Progress')],
            ].map(([label, icon, onPress]) => (
              <AnimatedPressable key={label} onPress={onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white }}>
                <Ionicons name={icon} size={16} color={colors.gray[600]} />
                <Text style={{ ...type.callout, color: colors.gray[800] }}>{label}</Text>
              </AnimatedPressable>
            ))}
          </View>
        )}
      </ScrollView>
      {!desktop && (
        <AnimatedPressable
          onPress={() => openQuickAdd()} accessibilityRole="button" accessibilityLabel="New task" haptic="medium"
          style={{ position: 'absolute', right: spacing.lg, bottom: spacing.lg, width: 56, height: 56, borderRadius: 18, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 24px rgba(79,70,229,0.4)' }}
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </AnimatedPressable>
      )}
      <TodoDetailSheet todoId={openId} onClose={() => { setOpenId(null); loadPlan(); }} />
      <DraftReviewSheet open={review} onClose={() => { setReview(false); loadPlan(); }} onConfirmed={loadPlan} />
    </View>
  );
}
