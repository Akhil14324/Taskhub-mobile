import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import api from '../api/client';
import { useColors } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useTodos } from '../context/TodoContext';
import { useNotifications } from '../context/NotificationContext';
import { spacing, radius, fontSize, BRAND } from '../theme/theme';
import { glass } from '../theme/glass';
import useIsDesktop from '../hooks/useBreakpoint';
import BackTitle from '../components/BackTitle';
import { Chip } from '../components/kit';
import { Select } from '../components/departments/parts';
import ReviewDetail from '../components/review/ReviewDetail';
import SubmitReview from '../components/review/SubmitReview';
import { Button, StatusBadge, errorText, when } from '../components/review/parts';
import { showToast, confirmDialog } from '../utils/events';

const TABS = [
  ['pending', 'Pending Reviews', 'Nothing is waiting for review.'],
  ['approved', 'Approved Reviews', 'No approved reviews yet.'],
  ['rejected', 'Rework Required', 'Nothing has been sent back for rework.'],
  ['history', 'Review History', 'Reviews you send, receive or manage are kept here.'],
];
const STATUS_OPTIONS = [['all', 'All statuses'], ['pending', 'Pending review'], ['approved', 'Approved'], ['rejected', 'Rework required'], ['withdrawn', 'Withdrawn']];
const NO_FILTERS = { department: 'all', employee: 'all', reviewer: 'all', status: 'all' };
const COLS = [['Task name', 2.4], ['Assigned employee', 1.3], ['Department', 1.3], ['Submitted date', 1.4], ['Reviewer', 1.2], ['Current status', 1.2], ['Review actions', 3.4]];
const statusOf = (r) => (r.status === 'changes_requested' ? 'rejected' : r.status);

/** The rows of each tab. Pending holds what waits for my decision and what I am waiting on. */
function sections(data) {
  const unique = (rows) => [...new Map(rows.map((r) => [r.id, r])).values()].sort((a, b) => b.id - a.id);
  return {
    pending: unique([...(data.pending || []), ...(data.submitted || []), ...(data.history || []).filter((r) => r.status === 'pending')]),
    approved: data.approved || [],
    rejected: unique([...(data.rejected || []), ...(data.changes_requested || [])]),
    history: data.history || [],
  };
}

function matches(r, f) {
  if (f.department !== 'all' && (f.department === 'none' ? !!r.department_name : r.department_name !== f.department)) return false;
  if (f.employee !== 'all' && r.assigned_to !== f.employee) return false;
  if (f.reviewer !== 'all' && r.reviewer_name !== f.reviewer) return false;
  return f.status === 'all' || statusOf(r) === f.status;
}

const choices = (rows, key, all) => [['all', all], ...[...new Set(rows.map((r) => r[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((v) => [v, v])];

function Actions({ r, me, onOpen, onApprove, onSendBack, onWithdraw, onResubmit }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {r.can_decide && <Button small tone="solid" label="Approve" onPress={() => onApprove(r)} accessibilityLabel={`Approve ${r.task_title}`} />}
      {r.can_decide && <Button small tone="danger" label="Request Rework" onPress={() => onSendBack(r, 'rework')} accessibilityLabel={`Request rework on ${r.task_title}`} />}
      {r.can_decide && <Button small label="Push to Tomorrow" onPress={() => onSendBack(r, 'push')} accessibilityLabel={`Push ${r.task_title} to tomorrow`} />}
      {r.status === 'pending' && r.submitted_by === me && <Button small label="Withdraw" onPress={() => onWithdraw(r)} accessibilityLabel={`Withdraw ${r.task_title}`} />}
      {r.can_resubmit && <Button small tone="solid" label="Resubmit for Review" onPress={() => onResubmit(r)} accessibilityLabel={`Resubmit ${r.task_title}`} />}
      <Button small label="View" onPress={() => onOpen(r.id)} accessibilityLabel={`View ${r.task_title}`} />
    </View>
  );
}

/** The list of one tab: a table on a wide screen, stacked cards on phones and tablets. */
function ReviewList({ rows, empty, onOpen, focus, ...actions }) {
  const colors = useColors();
  const wide = useIsDesktop();
  const cell = { fontSize: 13, color: colors.gray[800] };
  const taskName = (r) => (
    <Pressable onPress={() => onOpen(r.id)} accessibilityLabel={`Open the review of ${r.task_title}`}>
      <Text numberOfLines={wide ? 2 : 3} style={{ fontSize: wide ? 14 : 15, fontWeight: '600', color: colors.gray[900], wordBreak: 'break-word' }}>{r.task_title}</Text>
      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[500] }}>{r.business_name || 'Personal'}{r.round > 1 ? ` · round ${r.round}` : ''}</Text>
    </Pressable>
  );
  return (
    <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden' }}>
      {!rows.length && <Text style={{ padding: spacing.lg, color: colors.gray[500], fontSize: fontSize.base }}>{empty}</Text>}
      {wide && !!rows.length && (
        <View style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
          {COLS.map(([label, flex]) => <Text key={label} style={{ flex, fontSize: 12, fontWeight: '700', color: colors.gray[500] }}>{label}</Text>)}
        </View>
      )}
      {rows.map((r, i) => (
        <View key={r.id} accessibilityLabel={r.id === focus ? `Selected review: ${r.task_title}` : undefined} style={{ borderTopWidth: i ? 1 : 0, borderColor: colors.gray[200], paddingHorizontal: spacing.lg, paddingVertical: 12, ...(r.id === focus && { backgroundColor: colors.brand[50], borderLeftWidth: 4, borderLeftColor: BRAND }), ...(wide ? { flexDirection: 'row', alignItems: 'center', gap: spacing.md } : { gap: 6 }) }}>
          {wide ? (
            <>
              <View style={{ flex: 2.4, minWidth: 0 }}>{taskName(r)}</View>
              <Text numberOfLines={2} style={[cell, { flex: 1.3 }]}>{r.assigned_to}</Text>
              <Text numberOfLines={2} style={[cell, { flex: 1.3 }]}>{r.department_name || '–'}</Text>
              <Text style={[cell, { flex: 1.4 }]}>{when(r.submitted_at)}</Text>
              <Text numberOfLines={2} style={[cell, { flex: 1.2 }]}>{r.reviewer_name}</Text>
              <View style={{ flex: 1.2 }}><StatusBadge status={r.status} kind={r.decision_kind} /></View>
              <View style={{ flex: 3.4 }}><Actions r={r} onOpen={onOpen} {...actions} /></View>
            </>
          ) : (
            <>
              {taskName(r)}
              <Text style={{ fontSize: 13, color: colors.gray[700] }}>Assigned employee: {r.assigned_to}</Text>
              <Text style={{ fontSize: 13, color: colors.gray[700] }}>Department: {r.department_name || '–'}</Text>
              <Text style={{ fontSize: 13, color: colors.gray[700] }}>Reviewer: {r.reviewer_name}</Text>
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>Submitted {when(r.submitted_at)}</Text>
              <StatusBadge status={r.status} kind={r.decision_kind} />
              <Actions r={r} onOpen={onOpen} {...actions} />
            </>
          )}
        </View>
      ))}
    </View>
  );
}

/**
 * Review & Approval: finished work goes to a reviewer; the reviewer (or a manager of the task) approves it, which
 * completes it, or sends it back with a comment (rework, or push to tomorrow). The lists come from /api/reviews.
 */
export default function ReviewScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute();
  const { subscribe } = useChat();
  const { fetchTodos } = useTodos();
  const { unreadCount } = useNotifications();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('pending');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false); // phones: the filter boxes wait behind a button
  const [open, setOpen] = useState({ id: null, action: null });
  const [submit, setSubmit] = useState({ open: false, preset: null });
  const [focus, setFocus] = useState(null); // the review pointed out in the list ("Open Review" on a notification)
  const placed = useRef(null);
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/reviews', { __skipOops: true });
      setData(res.data); setError('');
    } catch (err) {
      setError(errorText(err, 'Could not load the reviews.'));
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // A new notification or a changed task may mean a review moved.
  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 500); }, [load]);
  useEffect(() => subscribe('todo:changed', later), [subscribe, later]);
  useEffect(() => { later(); }, [unreadCount, later]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Opened from a notification or a task: show that review.
  const wanted = route.params?.reviewId;
  useEffect(() => {
    if (!wanted) return;
    setOpen({ id: Number(wanted), action: null });
    navigation.setParams({ reviewId: undefined });
  }, [wanted, navigation]);

  // "Open Review": the tab that holds it, with that row first and marked.
  const pointed = route.params?.focusId;
  useEffect(() => {
    if (!pointed) return;
    setOpen({ id: null, action: null });
    setFilters(NO_FILTERS);
    setFocus(Number(pointed));
    placed.current = null;
    navigation.setParams({ focusId: undefined });
    load();
  }, [pointed, navigation, load]);

  const changed = useCallback(() => { load(); fetchTodos(); }, [load, fetchTodos]);
  const act = async (path, done) => {
    try {
      await api.post(path, {}, { __skipOops: true });
      showToast({ message: done, tone: 'success' });
    } catch (err) {
      showToast({ message: errorText(err, 'That did not work'), tone: 'error' });
    }
    changed();
  };
  const approve = async (r) => {
    const ok = await confirmDialog({ title: 'Approve this task?', message: `"${r.task_title}" will be marked Completed.`, confirmLabel: 'Approve' });
    if (ok) act(`/reviews/${r.id}/approve`, 'Approved');
  };
  const withdraw = async (r) => {
    const ok = await confirmDialog({ title: 'Withdraw this submission?', message: 'The task goes back to you, not completed.', confirmLabel: 'Withdraw' });
    if (ok) act(`/todos/${r.todo_id}/toggle`, 'Taken back from review');
  };

  const lists = useMemo(() => (data ? sections(data) : null), [data]);
  // Once per request, after the lists are in: pick the tab. A decided one is found under Review History.
  useEffect(() => {
    if (!focus || !lists || placed.current === focus) return;
    const home = ['pending', 'history'].find((k) => lists[k].some((r) => r.id === focus));
    if (!home) return;
    placed.current = focus;
    setTab(home);
  }, [focus, lists]);
  const rows = lists ? lists[tab].filter((r) => matches(r, filters)).sort((a, b) => (b.id === focus) - (a.id === focus)) : [];
  const [, label, empty] = TABS.find(([k]) => k === tab);
  const all = data?.history || [];
  const filtering = Object.keys(NO_FILTERS).some((k) => filters[k] !== 'all');
  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const toDecide = data?.counts.pending || 0;
  const pad = desktop ? spacing.xl : spacing.md;

  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, paddingHorizontal: pad, paddingVertical: spacing.md, backgroundColor: colors.white, borderBottomWidth: 1, borderColor: colors.gray[200], marginBottom: spacing.md }}>
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          {desktop
            ? <Text style={{ fontSize: 20, fontWeight: '700', color: colors.gray[900] }}>Review</Text>
            : <BackTitle title="Review" style={{ fontSize: 22, fontWeight: '700', color: colors.gray[900] }} />}
          {!!data && <Text style={{ fontSize: 14, color: colors.gray[600] }}>{toDecide ? `${toDecide} task${toDecide === 1 ? '' : 's'} waiting for your decision` : 'Nothing is waiting for your decision'}</Text>}
        </View>
        <Button label="Submit for review" icon="send" tone="solid" onPress={() => setSubmit({ open: true, preset: null })} accessibilityLabel="Choose a task to submit" />
      </View>
      <ScrollView contentContainerStyle={{ padding: pad, paddingTop: 0, gap: spacing.md, paddingBottom: 140, width: '100%' }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }} accessibilityRole="tablist">
          {TABS.map(([key, name]) => (
            <Chip key={key} label={lists ? `${name} (${lists[key].length})` : name} active={tab === key} onPress={() => { setFocus(null); setTab(key); }} />
          ))}
        </View>
        {!desktop && (
          <View style={{ flexDirection: 'row' }}>
            <Chip label={filtering ? 'Filters (on)' : 'Filters'} icon="options-outline" active={showFilters || filtering} onPress={() => setShowFilters((v) => !v)} />
          </View>
        )}
        {(desktop || showFilters) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
          <Select grow={!desktop} label="Department" value={filters.department} options={[...choices(all, 'department_name', 'All departments'), ['none', 'No department']]} onChange={set('department')} />
          <Select grow={!desktop} label="Employee" value={filters.employee} options={choices(all, 'assigned_to', 'All employees')} onChange={set('employee')} />
          <Select grow={!desktop} label="Reviewer" value={filters.reviewer} options={choices(all, 'reviewer_name', 'All reviewers')} onChange={set('reviewer')} />
          <Select grow={!desktop} label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={set('status')} />
          {filtering && <Button small label="Clear filters" icon="close" onPress={() => setFilters(NO_FILTERS)} />}
        </View>}
        {!!error && (
          <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
            <Text style={{ color: colors.red[600] }}>{error}</Text>
            <Button label="Try again" icon="refresh" onPress={load} />
          </View>
        )}
        {!data && !error && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
        {!!data && (
          <View accessibilityLabel={label}>
            <ReviewList
              rows={rows} empty={filtering ? 'Nothing matches these filters.' : empty} me={user?.id} focus={focus}
              onOpen={(id) => setOpen({ id, action: null })}
              onApprove={approve}
              onSendBack={(r, action) => setOpen({ id: r.id, action })}
              onWithdraw={withdraw}
              onResubmit={(r) => setSubmit({ open: true, preset: { todoId: r.todo_id, reviewerId: r.reviewer_id } })}
            />
          </View>
        )}
      </ScrollView>
      <ReviewDetail
        reviewId={open.id}
        action={open.action}
        onClose={() => setOpen({ id: null, action: null })}
        onChanged={changed}
        onResubmit={(preset) => { setOpen({ id: null, action: null }); setTimeout(() => setSubmit({ open: true, preset }), 320); }}
      />
      <SubmitReview
        open={submit.open}
        preset={submit.preset}
        onClose={() => setSubmit((s) => ({ ...s, open: false }))}
        onSent={() => { setSubmit((s) => ({ ...s, open: false })); setTab('pending'); changed(); }}
      />
    </View>
  );
}
