import BackTitle from '../components/BackTitle';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../api/client';
import { readCache, writeCache } from '../utils/screenCache';
import { useColors } from '../context/ThemeContext';
import { useChat } from '../context/ChatContext';
import { useTodos } from '../context/TodoContext';
import { spacing, radius, BRAND } from '../theme/theme';
import { glass } from '../theme/glass';
import useIsDesktop from '../hooks/useBreakpoint';
import TodoDetailSheet from '../components/todos/TodoDetailSheet';
import DeclineSheet from '../components/todos/DeclineSheet';
import DraftReviewSheet from '../components/drafts/DraftReviewSheet';
import { TodoCheckbox } from '../components/kit';
import { formatDue } from '../utils/dates';
import { useFreshness } from '../utils/freshness';
import { paletteHex, paletteInk } from '../components/board/model';
import { reworkTag } from '../utils/reviewGate';
import { firstName } from '../utils/names';
import useTaskControls from '../components/departments/TaskControls';
import { Select } from '../components/departments/parts';
import PlanRow, { PlanDetails, CategoryChip, WhenText } from '../components/plan/PlanRow';
import OrderSheet from '../components/plan/OrderSheet';
import { CATEGORY, FILTERS, NO_FILTER, asControl, passes, anyFilter } from '../components/plan/model';

// Stage colours of the to-do statuses, the same as a board's default status labels (review lists).
const STATUS = {
  todo: ['Not started', 'grey'], in_progress: ['Working on it', 'orange'], blocked: ['Stuck', 'red'],
  in_review: ['Pending review', 'blue'], on_hold: ['On hold', 'purple'], done: ['Done', 'green'],
};

/** A row of the review lists (waiting on you, awaiting approval): those are not part of the plan's order. */
function ReviewRow({ todo, onOpen, onTick }) {
  const colors = useColors();
  const [label, color] = reworkTag(todo) ? [reworkTag(todo), 'orange'] : STATUS[todo.status] || STATUS.todo;
  const when = [todo.due_date, todo.deadline_date].filter(Boolean).sort()[0];
  return (
    <Pressable
      onPress={() => onOpen(todo.id)} accessibilityLabel={todo.title}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.gray[50] : 'transparent' })}
    >
      {todo.permissions?.can_change_status && <TodoCheckbox checked={todo.is_done} priority={todo.priority} onPress={() => onTick(todo)} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ fontSize: 15, color: colors.gray[900] }}>{todo.title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[500] }}>
          {todo.business_name || 'Personal'}{todo.assignee_name ? ` · ${todo.assignee_name}` : ''}{when ? ` · ${formatDue(when)}` : ''}
        </Text>
      </View>
      <View style={{ backgroundColor: paletteHex(color), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 }}>
        <Text style={{ fontSize: 12, color: paletteInk(color) }}>{label}</Text>
      </View>
    </Pressable>
  );
}

function Card({ title, icon, tone, count, note, children, folded, onFold, empty }) {
  const colors = useColors();
  return (
    <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden' }}>
      <Pressable
        onPress={onFold} disabled={!onFold} accessibilityRole={onFold ? 'button' : 'header'} accessibilityState={onFold ? { expanded: !folded } : undefined}
        accessibilityLabel={`${title}, ${count}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingVertical: 10, borderBottomWidth: folded ? 0 : 1, borderColor: colors.gray[200] }}
      >
        <Ionicons name={icon} size={17} color={tone} />
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.gray[900] }}>{title}</Text>
        <Text style={{ fontSize: 13, color: colors.gray[500] }}>{count}</Text>
        <View style={{ flex: 1 }} />
        {!!onFold && <Ionicons name={folded ? 'chevron-down' : 'chevron-up'} size={16} color={colors.gray[500]} />}
      </Pressable>
      {!folded && !!note && <Text style={{ paddingHorizontal: spacing.md, paddingTop: 8, fontSize: 12, color: colors.gray[600] }}>{note}</Text>}
      {!folded && children}
      {!folded && !count && !!empty && <Text style={{ padding: spacing.md, color: colors.gray[500] }}>{empty}</Text>}
    </View>
  );
}

// The daily sections, in this order; a task shows in the first one that has it (follow-ups always list theirs).
const SECTIONS = [
  ['do_now', 'Do now', 'flash', 'red', 'Important, urgent and ready to start, in the order to do them.', 'Nothing urgent and important is waiting.'],
  ['yesterday', "Yesterday's pending work", 'return-down-back-outline', 'red', 'Still open from yesterday, and work carried forward to today (with where it stopped). Their dates are unchanged.'],
  ['today', "Today's work", 'today-outline', 'amber', null, 'Nothing else is due today.'],
  ['important_later', 'Important but not now', 'calendar-outline', 'blue', 'Important, but there is time: plan when to do them.'],
  ['upcoming', 'Upcoming work', 'time-outline', 'gray', 'Due in the next 7 days, or starting later.'],
  ['blocked', 'Blocked tasks', 'lock-closed-outline', 'gray', 'These cannot start yet. Each says what to do instead: usually the task it waits for, or who to ask.'],
  ['later', 'Do later and delegate', 'file-tray-outline', 'gray', 'Not important now. Urgent ones that are less important are best handed to someone.', null, true],
];

/**
 * My work: the person's daily plan (GET /api/me/plan, backend utils/prioritize.js). The first task to do, then Do
 * now, yesterday's pending work, today's work, important but not now, upcoming, blocked (with what to do instead)
 * and follow-ups, plus reviews waiting on the person. Every row can be ticked, its status and priority changed and
 * what it waits for set in place; the plan is worked out again on every change (socket `todo:changed`). Managers can
 * open someone they manage and change the order with a reason.
 */
export default function MyWorkScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const phone = !desktop;
  const insets = useSafeAreaInsets();
  const { subscribe } = useChat();
  const { toggleTodo } = useTodos();
  const [plan, setPlan] = useState(() => readCache('mywork:plan'));
  const [work, setWork] = useState(() => readCache('mywork:work'));
  const [person, setPerson] = useState(null); // null = me
  const [people, setPeople] = useState([]);
  const [filters, setFilters] = useState(NO_FILTER);
  const [openId, setOpenId] = useState(null);
  const [expanded, setExpanded] = useState(() => new Set());
  const [folded, setFolded] = useState(() => new Set(['later']));
  const [ordering, setOrdering] = useState(null);
  const [handing, setHanding] = useState(null);
  const [review, setReview] = useState(false);
  const [error, setError] = useState(null);
  const timer = useRef(null);
  const guard = useFreshness();

  const load = useCallback(async () => {
    try {
      const q = person ? `?person=${person}` : '';
      await guard.fresh(
        () => Promise.all([api.get(`/me/plan${q}`, { __skipOops: true }), person ? Promise.resolve(null) : api.get('/me/work', { __skipOops: true })]),
        ([p, w]) => {
          if (w) { writeCache('mywork:plan', p.data); writeCache('mywork:work', w.data); }
          setPlan(p.data); setWork(w ? w.data : null); setError(null);
        }
      );
    } catch (e) {
      setError(e?.response?.data?.error || 'Could not work out the plan');
    }
  }, [guard, person]);

  // My own plan shows the last answer while it is worked out again; someone else's starts blank.
  useEffect(() => { setPlan(person ? null : readCache('mywork:plan')); load(); }, [load, person]);
  // Worked out again whenever work changes anywhere: a tick, a new date, an approval, a finished prerequisite.
  useEffect(() => {
    const again = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); };
    const offTodo = subscribe('todo:changed', again);
    const offNote = subscribe('notification:new', again);
    return () => { offTodo?.(); offNote?.(); clearTimeout(timer.current); };
  }, [subscribe, load]);
  useEffect(() => {
    if (!plan?.may_view_others || people.length) return;
    api.get('/me/plan/people', { __skipOops: true }).then((r) => setPeople(r.data?.people || [])).catch(() => {});
  }, [plan?.may_view_others, people.length]);

  // A: review the meeting drafts waiting, when nothing else has the keyboard.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || review || openId) return;
      if ((e.key === 'a' || e.key === 'A') && work?.drafts?.count) { e.preventDefault(); setReview(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [work, review, openId]);

  const items = useMemo(() => (plan?.items || []).map(asControl), [plan]);
  const byId = useMemo(() => new Map(items.map((t) => [t.id, t])), [items]);
  const ctl = useTaskControls({ onChanged: load, candidates: items });
  const open = useCallback((id) => setOpenId(id), []);
  const flip = (setter, id) => setter((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const tickReview = useCallback(async (t) => {
    try { await guard.edit(() => toggleTodo(t)); } finally { load(); }
  }, [toggleTodo, load, guard]);

  const filtering = anyFilter(filters);
  const sections = useMemo(() => {
    if (!plan) return {};
    // The first task has its own card above, so it is not listed again; the section it came from says so.
    const firstId = plan.first?.kind === 'task' ? plan.first.id : null;
    const seen = new Set(firstId ? [firstId] : []);
    const out = { hadFirst: {} };
    for (const [key] of SECTIONS) {
      const ids = plan.sections?.[key] || [];
      if (firstId && ids.includes(firstId) && !Object.keys(out.hadFirst).length) out.hadFirst[key] = true;
      out[key] = ids.filter((id) => byId.has(id) && !seen.has(id) && (seen.add(id), true)).map((id) => byId.get(id));
    }
    out.follow_ups = (plan.sections?.follow_ups || []).map((id) => byId.get(id)).filter(Boolean);
    return out;
  }, [plan, byId]);
  const matching = useMemo(() => (plan ? (plan.order || []).map((id) => byId.get(id)).filter((t) => t && passes(t, filters)) : []), [plan, byId, filters]);
  const first = plan?.first ? byId.get(plan.first.id) : null;
  const viewing = plan && !plan.self ? plan.person : null;
  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: v }));
  const counts = plan?.counts?.category || {};
  const startable = items.filter((t) => t.plan?.rank).length;

  const row = (t) => (
    <PlanRow
      key={t.id} item={t} ctl={ctl} phone={phone} open={expanded.has(t.id)} onToggle={() => flip(setExpanded, t.id)}
      onOpen={open} onOrder={setOrdering} onHandOver={setHanding} showResponsible={!!viewing}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      <View style={{ paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingVertical: spacing.md, gap: 4, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <BackTitle title={viewing ? `${firstName(viewing.name || '')}'s work` : 'My work'} style={{ fontSize: desktop ? 26 : 22, fontWeight: '700', color: colors.gray[900] }} />
          </View>
          {plan?.may_view_others && people.length > 1 && (
            <Select
              label="Whose work" value={String(person || people[0]?.id || '')}
              options={people.map((p) => [String(p.id), p.self ? 'My work' : p.name])}
              onChange={(v) => { setPerson(Number(v) === people[0]?.id ? null : Number(v)); setExpanded(new Set()); }}
            />
          )}
          <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Work out the order again" style={({ hovered }) => ({ padding: 6, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Ionicons name="refresh" size={18} color={colors.gray[600]} />
          </Pressable>
        </View>
        {plan && (
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>
            {startable ? `${startable} task${startable === 1 ? '' : 's'} can be started now` : 'Nothing can be started right now'}
            {` · order worked out at ${new Date(plan.computed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}, and again whenever work changes`}
          </Text>
        )}
      </View>
      {!plan ? (error
        ? <Text style={{ padding: spacing.xl, color: colors.red[600] }}>{error}</Text>
        : <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />) : (
        <ScrollView contentContainerStyle={{ padding: desktop ? spacing.xl : spacing.md, paddingTop: 0, gap: spacing.md, paddingBottom: 140, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          {!viewing && work?.drafts?.count > 0 && (
            <Pressable onPress={() => setReview(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.brand[50], borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.brand[200] }}>
              <Ionicons name="mic" size={20} color={BRAND} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.gray[900] }}>{work.drafts.count} task{work.drafts.count === 1 ? '' : 's'} from meetings wait for your OK</Text>
                <Text style={{ fontSize: 13, color: colors.gray[600] }}>
                  {(work.drafts.summary?.people || []).slice(0, 4).map((p) => `${firstName(p.name)} ${p.count}`).join(', ')}
                  {work.drafts.summary?.unsure ? ` · ${work.drafts.summary.unsure} need a person` : ''}
                </Text>
              </View>
              <Text style={{ color: BRAND, fontWeight: '600' }}>Review{desktop ? ' (A)' : ''}</Text>
            </Pressable>
          )}

          {/* First task to complete */}
          {plan.first?.kind === 'task' && first && (
            <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, borderLeftWidth: 4, borderLeftColor: BRAND }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
                <View style={{ paddingTop: 22 }}>{ctl.tick(first)}</View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: BRAND }}>FIRST TASK TO COMPLETE</Text>
                  <Pressable onPress={() => open(first.id)} accessibilityRole="button" accessibilityLabel={`Open ${first.title}`}>
                    <Text style={{ fontSize: 18, fontWeight: '600', color: colors.gray[900] }}>{first.title}</Text>
                  </Pressable>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
                    <CategoryChip category={first.plan.category} />
                    {ctl.priorityCell(first)}
                    <WhenText item={first} />
                    {ctl.statusCell(first)}
                    <Text style={{ fontSize: 12, color: colors.gray[600] }}>{first.business_name || 'Personal'}</Text>
                  </View>
                </View>
              </View>
              <PlanDetails item={first} onOpen={open} onOrder={setOrdering} onHandOver={setHanding} showResponsible={!!viewing} />
            </View>
          )}
          {plan.first?.kind === 'unblock' && first && (
            <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, borderLeftWidth: 4, borderLeftColor: colors.red[600] }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.red[600] }}>NOTHING CAN START YET. FIRST:</Text>
              <Pressable onPress={() => open(plan.first.action.todo_id || first.id)} accessibilityRole="button" accessibilityLabel={plan.first.action.text}>
                <Text style={{ fontSize: 17, fontWeight: '600', color: colors.gray[900] }}>{plan.first.action.text}</Text>
              </Pressable>
              <Text style={{ fontSize: 13, color: colors.gray[600] }}>So that "{first.title}" can start.</Text>
              <PlanDetails item={first} onOpen={open} onOrder={setOrdering} onHandOver={setHanding} showResponsible={!!viewing} />
            </View>
          )}
          {!plan.first && !items.length && (
            <Text style={{ fontSize: 15, color: colors.gray[600] }}>{viewing ? 'Nothing open.' : 'Nothing open. Enjoy the clear desk.'}</Text>
          )}

          {/* Filters: the four categories, then importance, urgency, readiness and a search */}
          <View style={{ gap: spacing.sm }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {[['all', 'All', 'apps-outline', items.length], ...Object.entries(CATEGORY).map(([k, c]) => [k, c.label, c.icon, counts[k] || 0])].map(([k, label, icon, n]) => {
                const on = filters.category === k;
                return (
                  <Pressable
                    key={k} onPress={() => setF('category', on && k !== 'all' ? 'all' : k)} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={`${label}: ${n}${k !== 'all' ? `. ${CATEGORY[k].hint}` : ''}`}
                    style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: on ? BRAND : colors.gray[300], backgroundColor: on ? colors.brand[50] : hovered ? colors.gray[50] : colors.white })}
                  >
                    <Ionicons name={icon} size={14} color={on ? BRAND : colors.gray[600]} />
                    <Text style={{ fontSize: 13, fontWeight: on ? '600' : '400', color: colors.gray[900] }}>{label}</Text>
                    <Text style={{ fontSize: 12, color: colors.gray[500] }}>{n}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
              <Select label="Importance" value={filters.importance} options={FILTERS.importance} onChange={(v) => setF('importance', v)} />
              <Select label="Urgency" value={filters.urgency} options={FILTERS.urgency} onChange={(v) => setF('urgency', v)} />
              <Select label="Readiness" value={filters.readiness} options={FILTERS.readiness} onChange={(v) => setF('readiness', v)} />
              <TextInput
                value={filters.q} onChangeText={(v) => setF('q', v)} placeholder="Search" placeholderTextColor={colors.gray[400]} accessibilityLabel="Search tasks"
                style={{ flexGrow: 1, minWidth: 140, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 7, fontSize: 14, color: colors.gray[900], outlineStyle: 'none', backgroundColor: colors.white }}
              />
              {filtering && (
                <Pressable onPress={() => setFilters(NO_FILTER)} accessibilityRole="button" accessibilityLabel="Clear the filters">
                  <Text style={{ fontSize: 13, fontWeight: '600', color: BRAND }}>Clear</Text>
                </Pressable>
              )}
            </View>
          </View>

          {filtering ? (
            <Card title="Matching work, in the order to do it" icon="filter" tone={BRAND} count={matching.length} empty="Nothing matches these filters.">
              {matching.map(row)}
            </Card>
          ) : (
            <>
              {SECTIONS.map(([key, title, icon, tone, note, empty, foldable]) => {
                const list = sections[key] || [];
                const hadFirst = sections.hadFirst?.[key];
                if (!list.length && (!empty || hadFirst)) return null;
                const color = tone === 'gray' ? colors.gray[600] : tone === 'blue' ? (colors.blue?.[600] || BRAND) : colors[tone][600];
                const isFolded = foldable && folded.has(key);
                return (
                  <Card key={key} title={hadFirst ? `${title}, after the first task` : title} icon={icon} tone={color} count={list.length} note={note} empty={empty} folded={isFolded} onFold={foldable ? () => flip(setFolded, key) : undefined}>
                    {list.map(row)}
                  </Card>
                );
              })}
              {!!sections.follow_ups?.length && (
                <Card title="Pending follow-ups" icon="call-outline" tone={colors.amber[600]} count={sections.follow_ups.length} note="Vendors and people to chase today. Open one to see the number and log the call.">
                  {sections.follow_ups.map((t) => (
                    <View key={`f${t.id}`}>
                      {row(t)}
                      <Text style={{ paddingHorizontal: spacing.md, paddingBottom: 8, marginTop: -4, fontSize: 12, color: colors.amber[700] }}>
                        {[t.workflow?.vendor || t.workflow?.contact_name, t.workflow?.contact_phone, t.workflow?.next_action ? `Next: ${t.workflow.next_action}` : null, t.plan?.coordinating ? 'You coordinate this one' : null].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  ))}
                </Card>
              )}
            </>
          )}

          {!viewing && !!work?.waiting_on_me?.length && (
            <Card title="Waiting on you" icon="hand-left-outline" tone={colors.purple[600]} count={work.waiting_on_me.length} note="Others are held up until you review or answer these.">
              {work.waiting_on_me.map((t) => <ReviewRow key={t.id} todo={t} onOpen={open} onTick={tickReview} />)}
            </Card>
          )}
          {!!plan.awaiting_approval?.length && (
            <Card title="Awaiting approval" icon="checkmark-done-outline" tone={colors.blue?.[600] || BRAND} count={plan.awaiting_approval.length} note="Sent for review; they finish when approved, and the order is worked out again then.">
              {plan.awaiting_approval.map((t) => <ReviewRow key={t.id} todo={t} onOpen={open} onTick={tickReview} />)}
            </Card>
          )}
        </ScrollView>
      )}
      {ctl.sheets}
      <OrderSheet item={ordering} onClose={() => setOrdering(null)} onSaved={load} />
      <DeclineSheet visible={!!handing} todo={handing} onClose={() => setHanding(null)} onDone={() => { setHanding(null); load(); }} />
      <TodoDetailSheet todoId={openId} onClose={() => { setOpenId(null); load(); }} />
      <DraftReviewSheet open={review} onClose={() => { setReview(false); load(); }} onConfirmed={load} />
    </View>
  );
}
