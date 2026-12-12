import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Pressable, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api/client';
import { useColors } from '../context/ThemeContext';
import { useChat } from '../context/ChatContext';
import { useTodos } from '../context/TodoContext';
import { spacing, radius, BRAND } from '../theme/theme';
import useIsDesktop from '../hooks/useBreakpoint';
import BackTitle from '../components/BackTitle';
import { accent } from '../components/kit';
import TodoDetailSheet from '../components/todos/TodoDetailSheet';
import { on } from '../utils/events';
import { todayYmd } from '../utils/dates';
import { toXlsxBook, downloadBytes, XLSX_TYPE } from '../utils/xlsxWrite';
import { getItemAsync, setItemAsync } from '../utils/secureStorage';
import { Button, Select } from '../components/departments/parts';
import ManageTab from '../components/departments/ManageTab';
import DepartmentTasks from '../components/departments/DepartmentTasks';
import DepartmentBoard from '../components/departments/DepartmentBoard';
import useStructure from '../components/departments/useStructure';
import { applyDepartment, departmentHex, DEPARTMENT_EVENT } from '../components/departments/assign';
import {
  EMPTY_FILTERS, STATUS_OPTIONS, PRIORITY_OPTIONS, DUE_OPTIONS, filterTasks, departmentList, tasksIn, sortTasks,
  departmentOptions, ownerOptions, myBusinesses, reportSheets,
} from '../components/departments/model';

/** Departments: each business's departments with their task counts, and the tasks of the one picked. */
export default function DepartmentsScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const { subscribe } = useChat();
  const { createTodo } = useTodos();
  const { structure, reload: reloadStructure } = useStructure();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(null); // { business, department } (department null = Unclassified)
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [looseFirst, setLooseFirst] = useState(false);
  const [managing, setManaging] = useState(false);
  // The two ways to look at departments: the list (a department's tasks) or the Kanban board. Remembered on this device.
  const [mode, setMode] = useState('list');
  useEffect(() => { getItemAsync('departments.view').then((v) => { if (v === 'board') setMode('board'); }).catch(() => {}); }, []);
  const pickMode = (next) => { setMode(next); setItemAsync('departments.view', next).catch(() => {}); };
  const [openId, setOpenId] = useState(null);
  const [width, setWidth] = useState(0);
  const today = todayYmd();
  const timer = useRef(null);
  const saving = useRef(0);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/departments/tasks', { __skipOops: true });
      if (saving.current > 0) return; // older than what is on screen; the save's own change event asks again
      setData(res.data); setError('');
    } catch (e) {
      setError(e?.response?.status === 404 ? 'Departments are not available on this server yet.' : e?.response?.data?.error || 'Could not load the tasks.');
    }
  }, []);
  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 500); }, [load]);
  useFocusEffect(useCallback(() => { load(); reloadStructure(); }, [load, reloadStructure]));
  useEffect(() => subscribe('todo:changed', later), [subscribe, later]);
  useEffect(() => on(DEPARTMENT_EVENT, (change) => {
    saving.current = Math.max(0, saving.current + (change.saving === 'start' ? 1 : -1));
    if (change.saving === 'start' || change.latest) setData((d) => d && { ...d, tasks: applyDepartment(d.tasks, change) });
    if (change.saving !== 'start') later();
  }), [later]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const tasks = data?.tasks || [];
  const counted = useMemo(() => filterTasks(tasks, filters, today), [tasks, filters, today]);
  const list = useMemo(() => (structure ? departmentList(structure, tasks, counted, filters, looseFirst) : []), [structure, tasks, counted, filters, looseFirst]);

  // A wide window always shows a department's tasks: the picked one, else the first that has some.
  const rows = list.flatMap((g) => g.rows.map((r) => ({ business: g.business, row: r })));
  const current = (picked && rows.find((x) => x.business.id === picked.business && x.row.id === picked.department))
    || (desktop ? rows.find((x) => x.row.count) || rows[0] : null);
  const shownTasks = current ? sortTasks(tasksIn(structure, counted, current.business.id, current.row.id)) : [];

  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value, ...(key === 'business' ? { department: 'all' } : {}) }));
  const filterCount = Object.keys(EMPTY_FILTERS).filter((k) => filters[k] !== EMPTY_FILTERS[k]).length;

  // A task added here starts in this department.
  const addTask = async (title) => {
    try {
      await createTodo({ title, business_id: current.business.id, department_id: current.row.id || undefined });
      await load();
      return true;
    } catch (e) {
      return false;
    }
  };

  const exportExcel = () => downloadBytes(`department-report-${today}.xlsx`, toXlsxBook(reportSheets(structure, list, counted, today)), XLSX_TYPE);

  const pad = desktop ? spacing.xl : spacing.md;
  const note = (text) => <Text style={{ fontSize: 13, color: colors.gray[500] }}>{text}</Text>;

  const departmentsPane = (
    <View style={{ gap: spacing.md }}>
      {list.map(({ business, rows: own }) => (
        <View key={business.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accent(business.color) }} />
            <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{business.name}</Text>
          </View>
          <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
            {own.map((r, i) => {
              const on_ = current?.business.id === business.id && current.row.id === r.id;
              return (
                <Pressable
                  key={r.id ?? 'none'} onPress={() => setPicked({ business: business.id, department: r.id })}
                  accessibilityRole="button" accessibilityState={{ selected: on_ }} accessibilityLabel={`${r.name}, ${r.count} ${r.count === 1 ? 'task' : 'tasks'}`}
                  style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42, paddingHorizontal: spacing.md, borderTopWidth: i ? 1 : 0, borderColor: colors.gray[200], backgroundColor: on_ ? colors.brand[50] : hovered ? colors.gray[50] : 'transparent' })}
                >
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: r.id ? departmentHex(r.name) : colors.gray[300] }} />
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: r.count ? colors.gray[900] : colors.gray[500] }}>{r.name}{r.site_name ? ` · ${r.site_name}` : ''}</Text>
                  <Text style={{ fontSize: 13, color: colors.gray[600] }}>{r.count}</Text>
                  {!desktop && <Ionicons name="chevron-forward" size={15} color={colors.gray[400]} />}
                </Pressable>
              );
            })}
            {!own.length && <View style={{ padding: spacing.md }}>{note('No department matches.')}</View>}
          </View>
        </View>
      ))}
      {!list.length && note('You are not part of a business yet.')}
    </View>
  );

  const tasksPane = current && (
    <View style={{ gap: spacing.sm, flex: 1, minWidth: 0 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!desktop && (
        <Pressable onPress={() => setPicked(null)} accessibilityRole="button" accessibilityLabel="All departments" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
          <Ionicons name="chevron-back" size={18} color={BRAND} />
          <Text style={{ color: BRAND, fontWeight: '600' }}>All departments</Text>
        </Pressable>
      )}
      <View>
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.gray[900] }}>{current.row.name}</Text>
        {note(`${current.business.name} · ${shownTasks.length} ${shownTasks.length === 1 ? 'task' : 'tasks'}`)}
      </View>
      <DepartmentTasks
        key={`${current.business.id}:${current.row.id}`}
        tasks={shownTasks} structure={structure} today={today} wide={width >= 860} onOpen={(t) => setOpenId(t.id)}
        onAdd={current.business.can_label ? addTask : null} addLabel={`Add a task to ${current.row.name}`}
      />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingHorizontal: pad, paddingVertical: spacing.md }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          {desktop
            ? <Text style={{ fontSize: 24, fontWeight: '700', color: colors.gray[900] }}>Departments</Text>
            : <BackTitle title="Departments" style={{ fontSize: 22, fontWeight: '700', color: colors.gray[900] }} />}
        </View>
        {/* Together, so on a phone they move under the title as one row. */}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {!managing && <Button small icon="list-outline" label="List" tone={mode === 'list' ? 'solid' : undefined} onPress={() => pickMode('list')} accessibilityLabel="List view" />}
          {!managing && <Button small icon="albums-outline" label="Board" tone={mode === 'board' ? 'solid' : undefined} onPress={() => pickMode('board')} accessibilityLabel="Board view" />}
          {!managing && mode === 'list' && <Button small icon="funnel-outline" label={filterCount ? `Filters (${filterCount})` : 'Filters'} onPress={() => setFiltersOpen((v) => !v)} />}
          {!managing && mode === 'list' && Platform.OS === 'web' && !!data && !!list.length && <Button small icon="download-outline" label="Export" onPress={exportExcel} />}
          {!!structure?.can_admin && <Button small icon={managing ? 'arrow-back' : 'settings-outline'} label={managing ? 'Back to tasks' : 'Manage'} onPress={() => setManaging((v) => !v)} />}
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: 140, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        {filtersOpen && !managing && mode === 'list' && !!structure && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
            <Select grow={!desktop} label="Business" value={filters.business} options={[['all', 'All businesses'], ...myBusinesses(structure, tasks).map((b) => [String(b.id), b.name])]} onChange={set('business')} />
            <Select grow={!desktop} label="Department" value={filters.department} options={departmentOptions(structure, filters.business)} onChange={set('department')} />
            <Select grow={!desktop} label="Owner" value={filters.owner} options={ownerOptions(tasks)} onChange={set('owner')} />
            <Select grow={!desktop} label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={set('status')} />
            <Select grow={!desktop} label="Priority" value={filters.priority} options={PRIORITY_OPTIONS} onChange={set('priority')} />
            <Select grow={!desktop} label="Due date" value={filters.due} options={DUE_OPTIONS} onChange={set('due')} />
            <Select grow={!desktop} label="Order" value={looseFirst ? 'first' : 'last'} options={[['last', 'A to Z, Unclassified last'], ['first', 'A to Z, Unclassified first']]} onChange={(v) => setLooseFirst(v === 'first')} />
            {!!filterCount && <Button small label="Clear" icon="close" onPress={() => setFilters(EMPTY_FILTERS)} />}
          </View>
        )}
        {!!error && mode === 'list' && (
          <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
            <Text style={{ color: colors.red[600] }}>{error}</Text>
            <Button label="Try again" icon="refresh" onPress={() => { load(); reloadStructure(); }} />
          </View>
        )}
        {(mode === 'board' ? !structure : (!data || !structure) && !error) && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
        {mode === 'board' && !managing && !!structure && <DepartmentBoard structure={structure} reloadStructure={reloadStructure} />}
        {mode === 'list' && !!data && !!structure && (managing && structure.can_admin ? (
          <ManageTab structure={structure} tasks={tasks} onChanged={() => { reloadStructure(); load(); }} />
        ) : desktop ? (
          <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start' }}>
            <View style={{ width: 280 }}>{departmentsPane}</View>
            {tasksPane}
          </View>
        ) : tasksPane || departmentsPane)}
        {mode === 'board' && managing && !!structure?.can_admin && <ManageTab structure={structure} tasks={tasks} onChanged={() => { reloadStructure(); load(); }} />}
        {mode === 'list' && !!data?.truncated && note('Only the first 3000 tasks are shown.')}
      </ScrollView>
      <TodoDetailSheet todoId={openId} onClose={() => { setOpenId(null); load(); }} />
    </View>
  );
}
