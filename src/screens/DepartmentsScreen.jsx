import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api/client';
import { useColors } from '../context/ThemeContext';
import { useChat } from '../context/ChatContext';
import { spacing, BRAND } from '../theme/theme';
import useIsDesktop from '../hooks/useBreakpoint';
import BackTitle from '../components/BackTitle';
import { Chip } from '../components/kit';
import { showToast } from '../utils/events';
import { todayYmd } from '../utils/dates';
import { Button, Card, Select } from '../components/departments/parts';
import PlacementPicker from '../components/departments/PlacementPicker';
import OverviewTab from '../components/departments/OverviewTab';
import ReportsTab from '../components/departments/ReportsTab';
import ReviewTab from '../components/departments/ReviewTab';
import ManageTab from '../components/departments/ManageTab';
import useStructure from '../components/departments/useStructure';
import {
  EMPTY_FILTERS, STATUS_OPTIONS, PRIORITY_OPTIONS, DUE_OPTIONS, filterTasks, groupTasks, departmentOptions, employeeOptions, myBusinesses,
} from '../components/departments/model';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Business & Department Overview: every task by business and department, its reports, and the classifying. */
export default function DepartmentsScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const { subscribe } = useChat();
  const { structure, reload: reloadStructure } = useStructure();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false); // phones: the filter boxes wait behind a button
  const [selected, setSelected] = useState(new Set());
  const [moving, setMoving] = useState(null); // { task } or { many: true }
  const [busy, setBusy] = useState(false);
  const autoDone = useRef(false);
  const timer = useRef(null);
  const today = todayYmd();

  const load = useCallback(async () => {
    try {
      const res = await api.get('/departments/tasks', { __skipOops: true });
      setData(res.data); setError('');
    } catch (e) {
      setError(e?.response?.status === 404 ? 'Departments are not available on this server yet.' : e?.response?.data?.error || 'Could not load the tasks.');
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); reloadStructure(); }, [load, reloadStructure]));
  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 700); }, [load]);
  useEffect(() => subscribe('todo:changed', later), [subscribe, later]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const tasks = data?.tasks || [];
  const filtered = useMemo(() => filterTasks(tasks, filters, structure, today), [tasks, filters, structure, today]);
  const groups = useMemo(() => groupTasks(tasks, filtered, structure, filters), [tasks, filtered, structure, filters]);
  const waiting = tasks.filter((t) => !t.department_id && !t.confirmed && t.can_classify).length;

  const analyze = useCallback(async (again, quiet = false) => {
    setBusy(true);
    try {
      const res = await api.post('/departments/analyze', { again }, { __skipOops: true, timeout: 150000 });
      await load();
      const { analyzed, suggested, remaining, ai_error: aiError } = res.data;
      if (!quiet || aiError) {
        showToast({
          message: aiError ? `AI could not answer, so keywords were used. ${aiError}` : analyzed ? `Looked at ${plural(analyzed, 'task')}, ${suggested} with a suggestion${remaining ? ` · ${remaining} more to go` : ''}` : 'Nothing new to analyze',
          tone: aiError ? 'error' : 'success', icon: 'sparkles',
        });
      }
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not analyze the tasks', tone: 'error' });
    } finally {
      setBusy(false);
    }
  }, [load]);
  // Opening the review looks at tasks that have never been looked at.
  useEffect(() => {
    if (tab !== 'review' || autoDone.current || !data) return;
    autoDone.current = true;
    if (tasks.some((t) => !t.department_id && !t.confirmed && !t.analyzed && t.can_classify)) analyze(false, true);
  }, [tab, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (path, body, verb) => {
    try {
      const res = await api.post(`/departments/${path}`, body, { __skipOops: true });
      const { done, skipped } = res.data;
      showToast({
        message: `${plural(done.length, 'task')} ${verb}${skipped.length ? ` · ${skipped.length} skipped: ${skipped[0].error}` : ''}`,
        tone: done.length ? 'success' : 'error', icon: done.length ? 'checkmark-circle' : 'alert-circle',
      });
      setSelected((cur) => new Set([...cur].filter((id) => !done.includes(id))));
      setMoving(null);
      await load();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' });
    }
  };
  const onApprove = (ids) => act('approve', { ids }, 'placed');
  const onDismiss = (ids) => act('dismiss', { ids }, 'left unclassified');
  const onMove = (task) => setMoving({ task });
  const save = async (place) => {
    if (moving.many) { act('classify', { ids: [...selected], ...place }, 'moved'); return; }
    act('classify', { ids: [moving.task.id], ...place }, 'moved');
  };
  const toggle = (id) => setSelected((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const switchTab = (key) => { setTab(key); setSelected(new Set()); };

  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value, ...(key === 'business' ? { department: 'all' } : {}) }));
  const chosen = tasks.filter((t) => selected.has(t.id));
  // Several tasks can be moved at once: business tasks fix the business when they all share it.
  const fixedFor = moving?.task
    ? (moving.task.personal ? null : moving.task.business_id)
    : (chosen.length && chosen.every((t) => !t.personal && t.business_id === chosen[0].business_id) ? chosen[0].business_id : null);
  const tabs = [['overview', 'Overview'], ['reports', 'Reports'], ['review', `Classify${waiting ? ` (${waiting})` : ''}`], ...(structure?.can_admin ? [['manage', 'Departments']] : [])];
  const pad = desktop ? spacing.xl : spacing.md;
  const businesses = structure ? myBusinesses(structure, tasks) : [];
  const filtering = Object.keys(EMPTY_FILTERS).some((k) => filters[k] !== EMPTY_FILTERS[k]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      <View style={{ paddingHorizontal: pad, paddingVertical: spacing.md }}>
        {desktop
          ? <Text style={{ fontSize: 26, fontWeight: '700', color: colors.gray[900] }}>Business & Department Overview</Text>
          : <BackTitle title="Departments" style={{ fontSize: 22, fontWeight: '700', color: colors.gray[900] }} />}
        <Text style={{ fontSize: 14, color: colors.gray[600] }}>
          {data ? `${plural(tasks.length, 'task')} you can see${waiting ? ` · ${waiting} still to classify` : ''}${data.truncated ? ' · only the first 3000 are shown' : ''}` : 'What each business and department is working on'}
        </Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: 140, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {tabs.map(([key, label]) => <Chip key={key} label={label} active={tab === key} onPress={() => switchTab(key)} />)}
        </View>

        {(tab === 'overview' || tab === 'reports') && !!structure && (
          <Card>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Chip label="All businesses" icon="business-outline" active={filters.business === 'all'} onPress={() => set('business')('all')} />
              {businesses.map((b) => <Chip key={b.id} label={b.name} active={filters.business === String(b.id)} onPress={() => set('business')(String(b.id))} />)}
              {tasks.some((t) => !t.business_id) && <Chip label="No business" active={filters.business === 'none'} onPress={() => set('business')('none')} />}
            </View>
            {!desktop && (
              <View style={{ flexDirection: 'row' }}>
                <Chip label={filtering ? `Filters (${plural(filtered.length, 'task')})` : 'Filters'} icon="options-outline" active={showFilters || filtering} onPress={() => setShowFilters((v) => !v)} />
              </View>
            )}
            {(desktop || showFilters) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
              <Select grow={!desktop} label="Department" value={filters.department} options={departmentOptions(structure, filters.business)} onChange={set('department')} />
              <Select grow={!desktop} label="Assigned employee" value={filters.employee} options={employeeOptions(tasks)} onChange={set('employee')} />
              <Select grow={!desktop} label="Task status" value={filters.status} options={STATUS_OPTIONS} onChange={set('status')} />
              <Select grow={!desktop} label="Priority" value={filters.priority} options={PRIORITY_OPTIONS} onChange={set('priority')} />
              <Select grow={!desktop} label="Due date" value={filters.due} options={DUE_OPTIONS} onChange={set('due')} />
              {filtering && <Button small label="Clear filters" icon="close" onPress={() => setFilters(EMPTY_FILTERS)} />}
              {filtering && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{plural(filtered.length, 'task')} match</Text>}
            </View>}
          </Card>
        )}

        {tab === 'overview' && !!chosen.length && (
          <Card style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', color: colors.gray[900] }}>{chosen.length} selected</Text>
            <Button label="Move to department…" icon="swap-horizontal" tone="solid" onPress={() => setMoving({ many: true })} />
            <Button label="Clear" onPress={() => setSelected(new Set())} />
          </Card>
        )}

        {!!error && (
          <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
            <Text style={{ color: colors.red[600] }}>{error}</Text>
            <Button label="Try again" icon="refresh" onPress={() => { load(); reloadStructure(); }} />
          </View>
        )}
        {(!data || !structure) && !error && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
        {!!data && !!structure && (
          <>
            {tab === 'overview' && <OverviewTab key={filters.business} groups={groups} structure={structure} today={today} desktop={desktop} selected={selected} onSelect={toggle} onMove={onMove} onApprove={onApprove} />}
            {tab === 'reports' && <ReportsTab groups={groups} tasks={filtered} today={today} />}
            {tab === 'review' && (
              <ReviewTab
                tasks={tasks} structure={structure} selected={selected} setSelected={setSelected} busy={busy}
                onAnalyze={analyze} onApprove={onApprove} onDismiss={onDismiss} onMove={onMove} onMoveMany={() => setMoving({ many: true })}
              />
            )}
            {tab === 'manage' && structure.can_admin && <ManageTab structure={structure} tasks={tasks} onChanged={() => { reloadStructure(); load(); }} />}
          </>
        )}
      </ScrollView>
      <PlacementPicker
        open={!!moving} structure={structure}
        title={moving?.many ? `Move ${plural(selected.size, 'task')}` : 'Move to department'}
        initial={moving?.task || (fixedFor ? { business_id: fixedFor } : null)} fixedBusiness={fixedFor}
        note={moving?.many && !fixedFor ? 'Business tasks only move within their own business; others are skipped. For a personal to-do the business is only a label.' : moving?.task?.personal ? 'For a personal to-do the business is only a label: who can see it does not change.' : null}
        onSave={save} onClose={() => setMoving(null)}
      />
    </View>
  );
}
