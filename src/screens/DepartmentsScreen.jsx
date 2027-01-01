import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Pressable, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import api from '../api/client';
import { useColors } from '../context/ThemeContext';
import { useChat } from '../context/ChatContext';
import { useTodos } from '../context/TodoContext';
import { spacing, radius, BRAND } from '../theme/theme';
import { glass } from '../theme/glass';
import useIsDesktop from '../hooks/useBreakpoint';
import BackTitle from '../components/BackTitle';
import { accent } from '../components/kit';
import TodoDetailSheet from '../components/todos/TodoDetailSheet';
import { on } from '../utils/events';
import { todayYmd } from '../utils/dates';
import { toXlsxBook, downloadBytes, XLSX_TYPE } from '../utils/xlsxWrite';
import { Button, Select, Check } from '../components/departments/parts';
import ManageTab from '../components/departments/ManageTab';
import DepartmentTasks, { TASK_COLUMNS, DEFAULT_TASK_COLUMNS } from '../components/departments/DepartmentTasks';
import DepartmentFlow from '../components/departments/DepartmentFlow';
import useDepartmentPlan from '../components/departments/useDepartmentPlan';
import DepartmentOverview, { allItems, quickMatch, quickLabel } from '../components/departments/DepartmentOverview';
import VendorFollowups from '../components/vendors/VendorFollowups';
import Popover, { anchorOf } from '../components/board/Popover';
import { getItemAsync, setItemAsync } from '../utils/secureStorage';
import { workOrder } from '../utils/workflow';
import useStructure from '../components/departments/useStructure';
import GoalHeader from '../components/goalboards/GoalHeader';
import useGoalActions from '../components/goalboards/useGoalActions';
import CompanyGoals from '../components/goalboards/CompanyGoals';
import { ProgressBar } from '../components/goalboards/parts';
import useDepartmentSteps from '../components/departments/useDepartmentSteps';
import useStepDates from '../components/departments/StepDates';
import DepartmentTimeline from '../components/departments/DepartmentTimeline';
import StartPlanSheet from '../components/departments/StartPlanSheet';
import { allWithSteps } from '../components/departments/steps';
import DepartmentSwitcher, { pickable, hiddenDepartments } from '../components/departments/work/DepartmentSwitcher';
import RoadToOpening from '../components/road/RoadToOpening';
import { useTaskCodes } from '../components/departments/codes';
import DepartmentKanban from '../components/departments/DepartmentKanban';
import DependencyTimeline from '../components/departments/DependencyTimeline';
import TaskDependencyTimeline from '../components/departments/TaskDependencyTimeline';
import { moveTask } from '../components/departments/DependencyLinks';
import { useProgrammeId } from '../components/road/useRoad';
import OrderOfWork from '../components/departments/OrderOfWork';
import PriorityThree from '../components/departments/PriorityThree';
import WorkView, { WorkHeader } from '../components/departments/work/WorkView';
import CategoryPanel from '../components/departments/work/CategoryPanel';
import useDepartmentCards from '../components/departments/work/useDepartmentCards';
import useQuickActions from '../components/departments/work/useQuickActions';
import { buildWork } from '../components/departments/workModel';
import { SlideGroup, SlideItem } from '../components/SlideGroup';
import AnimatedPressable from '../components/AnimatedPressable';
import { showToast } from '../utils/events';
import { applyDepartment, departmentHex, DEPARTMENT_EVENT } from '../components/departments/assign';
import {
  EMPTY_FILTERS, STATUS_OPTIONS, PRIORITY_OPTIONS, DUE_OPTIONS, filterTasks, departmentList, tasksIn, sortTasks,
  departmentOptions, ownerOptions, myBusinesses, reportSheets,
} from '../components/departments/model';

/**
 * Departments: each business's departments with their task counts and goals, and the board of the one picked:
 * Company goal -> Department -> Goal (deadline, owner, progress) -> Tasks -> Sub-tasks, then the department's
 * tasks that are not under a goal ("Unassigned goal"). Goals are created and managed here (there is no separate
 * Goals module); a goal notification opens it with `{ businessId, departmentId }`.
 */
export default function DepartmentsScreen() {
  const colors = useColors();
  const route = useRoute();
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const { subscribe } = useChat();
  const { createTodo } = useTodos();
  const { structure, reload: reloadStructure } = useStructure();
  const [data, setData] = useState(null);
  const [goalData, setGoalData] = useState(null); // GET /goal-boards: the goals, their numbers and who may plan them
  const [flipped, setFlipped] = useState(() => new Set()); // goals opened or closed against their default
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(null); // { business, department } (department null = Unclassified)
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [looseFirst, setLooseFirst] = useState(false);
  const [managing, setManaging] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [width, setWidth] = useState(0);
  const [goalFilter, setGoalFilter] = useState('all'); // 'all' | 'none' (Unassigned goal) | a goal id
  const [layout, setLayout] = useState('order'); // 'order' | 'work' | 'list' | 'flow' | 'timeline' | 'overview' | 'vendors'
  const [chip, setChip] = useState(null); // a header count that was tapped: the Work view lists what it counted
  const [openCard, setOpenCard] = useState(null); // { id, tab }: the work category panel
  const [savedPick, setSavedPick] = useState(undefined); // the last department picked on this device
  const [quick, setQuick] = useState(null); // a Manager view count that was clicked: its tasks and steps are listed
  const [columns, setColumns] = useState(DEFAULT_TASK_COLUMNS);
  const [columnsAt, setColumnsAt] = useState(null); // anchor of the Columns menu
  const [openIds, setOpenIds] = useState(() => new Set()); // tasks and steps whose steps are showing
  const [planOpen, setPlanOpen] = useState(false);
  const today = todayYmd();
  const timer = useRef(null);
  const saving = useRef(0);

  const loadGoals = useCallback(async () => {
    try { setGoalData((await api.get('/goal-boards', { __skipOops: true })).data); } catch { /* goals are optional here */ }
  }, []);
  const load = useCallback(async () => {
    loadGoals();
    try {
      const res = await api.get('/departments/tasks', { __skipOops: true });
      if (saving.current > 0) return; // older than what is on screen; the save's own change event asks again
      setData(res.data); setError('');
    } catch (e) {
      setError(e?.response?.status === 404 ? 'Departments are not available on this server yet.' : e?.response?.data?.error || 'Could not load the tasks.');
    }
  }, [loadGoals]);
  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 500); }, [load]);
  useFocusEffect(useCallback(() => { load(); reloadStructure(); }, [load, reloadStructure]));
  useEffect(() => subscribe('todo:changed', later), [subscribe, later]);
  useEffect(() => on(DEPARTMENT_EVENT, (change) => {
    saving.current = Math.max(0, saving.current + (change.saving === 'start' ? 1 : -1));
    if (change.saving === 'start' || change.latest) setData((d) => d && { ...d, tasks: applyDepartment(d.tasks, change) });
    if (change.saving !== 'start') later();
  }), [later]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    getItemAsync('departments.pick').then((raw) => { try { setSavedPick(JSON.parse(raw || 'null')); } catch { setSavedPick(null); } });
  }, []);
  // Which table columns show is kept on the device.
  useEffect(() => {
    getItemAsync('departments.columns').then((raw) => {
      try { const saved = JSON.parse(raw || 'null'); if (Array.isArray(saved)) setColumns(saved.filter((k) => TASK_COLUMNS.some(([c]) => c === k))); } catch { /* keep the default */ }
    });
  }, []);
  const flipColumn = (key) => setColumns((cur) => {
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : TASK_COLUMNS.map(([k]) => k).filter((k) => k === key || cur.includes(k));
    setItemAsync('departments.columns', JSON.stringify(next));
    return next;
  });
  // Opened from a goal notification (or an old Goals link): show that department.
  // A vendor alert opens the task's department on its Vendors view (`view: 'vendors'`, `todoId`); a task without a
  // department opens its business's "No department" row. A carry-forward reminder opens the department's list on the
  // "Carried forward" filter (`quick: 'carried'`), with the task window when it is about one task.
  const target = route.params?.departmentId || (route.params?.view && route.params?.businessId)
    ? `${route.params.businessId}:${route.params.departmentId || 'none'}:${route.params.view || ''}:${route.params.todoId || ''}:${route.params.quick || ''}`
    : null;
  const [focusTodoId, setFocusTodoId] = useState(null);
  useEffect(() => {
    if (!target) return;
    const [business, department, view, todoId, quickKey] = target.split(':');
    // The voice assistant's "Open Road to Opening" (view 'road'): that business's road.
    if (view === 'road') { setPicked({ business: Number(business) }); setRoadFor(Number(business)); setManaging(false); return; }
    setPicked({ business: Number(business), department: department === 'none' ? null : Number(department) });
    setManaging(false);
    if (view === 'vendors') { setLayout('vendors'); setQuick(null); if (todoId) setFocusTodoId(Number(todoId)); return; }
    // Older "Next in your top 3" alerts said view 'focus' (the Top 3 now lives at the top of My to-dos): the list.
    if (view === 'focus') { setLayout('list'); setQuick(null); }
    if (quickKey) { setLayout('list'); setQuick(quickKey); }
    if (todoId) setOpenId(Number(todoId));
  }, [target]);

  const tasks = data?.tasks || [];
  const counted = useMemo(() => filterTasks(tasks, filters, today), [tasks, filters, today]);
  const list = useMemo(() => (structure ? departmentList(structure, tasks, counted, filters, looseFirst) : []), [structure, tasks, counted, filters, looseFirst]);

  // The department on screen: the one picked, else the last one picked on this device, else the focus business's
  // first department (the hospital), else the first there is. The switcher at the top changes it.
  const businesses = useMemo(() => pickable(structure), [structure]);
  const hidden = useMemo(() => hiddenDepartments(structure, tasks, goalData?.goals), [structure, tasks, goalData]);
  const want = picked || (savedPick !== undefined ? savedPick : null);
  const current = useMemo(() => {
    if (!businesses.length || savedPick === undefined) return null;
    const focus = businesses.find((b) => b.id === structure?.focus_business_id);
    const biz = businesses.find((b) => b.id === want?.business) || focus || businesses[0];
    if (want?.department === null && picked && biz.id === want.business) return { business: biz, row: { id: null, name: 'No department yet' } };
    // A department left out of the navigation is not the one to open on by itself (a link to it still works).
    const dept = biz.departments.find((d) => d.id === want?.department && (picked || !hidden.has(d.id))) || biz.departments.find((d) => !hidden.has(d.id));
    return dept ? { business: biz, row: dept } : null;
  }, [businesses, structure, want, picked, savedPick, hidden]);
  // The road to opening (migration 115): a business with a programme opens on it; the switcher's first entry.
  const progId = useProgrammeId(current?.business?.id);
  const [isEditor, setIsEditor] = useState(false); // a department editor or leadership: may change status columns, order and links
  useEffect(() => {
    if (!current?.business?.id) return;
    api.get('/department-tools/me', { params: { business_id: current.business.id }, __skipOops: true }).then((r) => setIsEditor(!!r.data.editor)).catch(() => setIsEditor(false));
  }, [current?.business?.id]);
  useTaskCodes(current?.business?.id); // task codes (C12.07) shown on every row, card and task window
  const [roadFor, setRoadFor] = useState(null); // the business whose road is showing
  useEffect(() => {
    if (!current || progId === undefined) return;
    if (!progId) { setRoadFor(null); return; }
    if (roadFor !== current.business.id && !route.params?.departmentId && !route.params?.view) setRoadFor(current.business.id);
  }, [progId, current?.business?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const roadOn = !!progId && !!current && roadFor === current.business.id;
  const pickDepartment = (business, department) => {
    setRoadFor(null);
    const next = { business: business.id, department: department ? department.id : null };
    setPicked(next); setGoalFilter('all'); setQuick(null); setChip(null); setOpenIds(new Set());
    if (department) setItemAsync('departments.pick', JSON.stringify(next));
  };
  const shownTasks = current ? sortTasks(tasksIn(structure, counted, current.business.id, current.row.id)) : [];

  // Goal -> tasks: the department's goals (active first), each with its tasks; the rest is "Unassigned goal".
  const goalActions = useGoalActions({ data: goalData, reload: load, today: goalData?.today || today });
  const goalsOf = (businessId, departmentId) => (goalData?.goals || [])
    .filter((g) => g.scope === 'business' && g.business_id === businessId && g.department_id === departmentId && g.status !== 'dropped')
    .sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || String(a.ends_on).localeCompare(String(b.ends_on)));
  const allDeptGoals = current?.row.id ? goalsOf(current.business.id, current.row.id) : [];
  const goalIds = new Set(allDeptGoals.map((g) => g.id));
  const deptGoals = goalFilter === 'all' ? allDeptGoals : allDeptGoals.filter((g) => String(g.id) === goalFilter);
  const showUnassigned = goalFilter === 'all' || goalFilter === 'none';
  const unassigned = showUnassigned ? shownTasks.filter((t) => !goalIds.has(t.goal_id)) : [];
  // Department progress: tasks completed across its active goals.
  const activeGoals = allDeptGoals.filter((g) => g.status === 'active');
  const deptTotal = activeGoals.reduce((n, g) => n + g.total, 0);
  const deptProgress = deptTotal ? Math.round((activeGoals.reduce((n, g) => n + g.completed, 0) / deptTotal) * 100) : null;
  const companyGoals = (goalData?.goals || []).filter((g) => g.scope === 'company' && g.status !== 'dropped');
  // Steps: every sub-task (any depth) under the tasks on screen, for the tree and the timeline.
  const steps = useDepartmentSteps(shownTasks);
  // The Work view and the header counts: one light answer for the department, asked again when anything changes.
  const cards = useDepartmentCards(current?.business.id, current ? current.row.id : null, !!current);
  const model = useMemo(() => (cards.data ? buildWork(cards.data.items, cards.data.quotes, cards.data.decisions, cards.data.today || today) : null), [cards.data, today]);
  const byId = useMemo(() => new Map((cards.data?.items || []).map((t) => [t.id, t])), [cards.data]);
  const reloadAll = () => { steps.reload(); load(); cards.reload(); };
  const quickActions = useQuickActions({ onChanged: reloadAll, onOpen: (t) => setOpenId(t.id), candidates: cards.data?.items || [] });
  const openCategory = (card, tab = 'steps') => setOpenCard({ id: card.id, tab });
  const openedCard = openCard && model ? model.cards.find((c) => c.id === openCard.id) : null;
  const pickChip = (key) => { setChip(key); setLayout('work'); setQuick(null); };
  const stepDates = useStepDates({ onSaved: reloadAll });
  const toggle = (id) => setOpenIds((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const addStep = async (parent, title) => {
    try {
      await api.post('/todos', { title, parent_id: parent.id }, { __skipOops: true });
      setOpenIds((cur) => new Set(cur).add(parent.id));
      reloadAll();
      return true;
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not add the step', tone: 'error' });
      return false;
    }
  };
  // Every task and step of the department: what a task may be set to wait for.
  const everything = allItems(shownTasks, steps.kids);
  // Editors can also drag a work category (computer: handle; phone: press and hold) to a new place among the categories.
  const treeProps = { reorder: isEditor ? {
    categories: true,
    onMove: (item, index) => moveTask(item.id, { index }, reloadAll),
    onInsert: async (parentId, index, title) => {
      try { const r = await api.post('/todos', { title, parent_id: parentId }, { __skipOops: true }); await moveTask(r.data.id || r.data.todo?.id, { index }, reloadAll); }
      catch (e) { showToast({ message: e?.response?.data?.error || 'Could not add the step', tone: 'error' }); }
    },
  } : undefined, kids: steps.kids, open: openIds, onToggle: toggle, onAddStep: addStep, onDates: stepDates.edit, columns, onChanged: reloadAll, candidates: everything };
  // A clicked count: every task and step of the department that it counted, most urgent first.
  const quickItems = quick ? workOrder(everything.filter((t) => quickMatch(quick, t, today, steps.kids)), today) : [];
  const pickQuick = (key) => { setQuick(key); setLayout('list'); };
  // The timeline shows what the list shows: the goals' tasks first, then the rest.
  const timelineTasks = [...deptGoals.flatMap((g) => shownTasks.filter((t) => t.goal_id === g.id)), ...unassigned];
  const openable = allWithSteps(layout === 'timeline' ? timelineTasks : shownTasks, steps.kids);
  // The Workflow view's Smart order (backend GET /departments/plan), asked again after every change and on todo:changed.
  const planState = useDepartmentPlan(timelineTasks, steps.kids, !!current && layout === 'flow');
  const allOpen = openable.length > 0 && openable.every((id) => openIds.has(id));
  const mayPlanSteps = !!current?.row.id && !!current?.business.can_label;
  // The Goal filter lists the goals of the department on screen (or of every department when none is picked yet).
  const goalChoices = (current?.row.id ? allDeptGoals : (goalData?.goals || []).filter((g) => g.scope === 'business' && g.status !== 'dropped'))
    .map((g) => [String(g.id), current?.row.id ? g.title : `${g.title} (${g.department_name || 'department'})`]);
  const pickGoal = (value) => {
    setGoalFilter(value);
    const goal = (goalData?.goals || []).find((g) => String(g.id) === value);
    if (goal?.department_id) setPicked({ business: goal.business_id, department: goal.department_id });
  };
  const mayPlan = !!current?.row.id && !!goalData?.businesses?.find((b) => b.id === current.business.id)?.departments.find((d) => d.id === current.row.id)?.can_plan;
  const goalOpen = (g) => (g.status === 'active') !== flipped.has(g.id);
  const flip = (id) => setFlipped((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value, ...(key === 'business' ? { department: 'all' } : {}) }));
  const filterCount = Object.keys(EMPTY_FILTERS).filter((k) => filters[k] !== EMPTY_FILTERS[k]).length + (goalFilter !== 'all' ? 1 : 0);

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

  const tasksPane = current && (
    <View style={{ gap: spacing.sm, flex: 1, minWidth: 0 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!!current.row.id && progId !== undefined && !!data && (
        // The department's three to do now, above whichever view is open; filters do not change what is a priority.
        <PriorityThree
          key={`top:${current.business.id}:${current.row.id}`} programmeId={progId} departmentId={current.row.id}
          tasks={tasksIn(structure, tasks, current.business.id, current.row.id)} today={today} onOpen={(id) => setOpenId(id)}
        />
      )}
      {(mayPlanSteps || mayPlan) && layout !== 'work' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
          {mayPlanSteps && <Button small icon="git-network-outline" label="Start from a plan" onPress={() => setPlanOpen(true)} />}
          {mayPlan && <Button small tone="solid" icon="flag-outline" label="New goal" onPress={() => goalActions.edit({ departmentId: current.row.id })} />}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
        <SlideGroup style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, maxWidth: '100%' }} pillStyle={{ borderRadius: radius.full }}>
          {[['order', 'Order of work', 'swap-vertical-outline'], ['work', 'Work', 'albums-outline'], ['list', 'List', 'list-outline'], ['flow', 'Workflow', 'git-network-outline'], ['timeline', 'Timeline', 'analytics-outline'], ['deps', 'Dependency timeline', 'git-compare-outline'], ['board', 'Board', 'grid-outline'], ['overview', 'Manager view', 'speedometer-outline'], ['vendors', 'Vendors', 'call-outline']].map(([key, label, icon]) => (
            <SlideItem key={key} active={layout === key}>
              <AnimatedPressable
                onPress={() => { setLayout(key); setQuick(null); if (key !== 'work') setChip(null); }} accessibilityRole="tab" accessibilityState={{ selected: layout === key }} accessibilityLabel={label}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, minHeight: desktop ? undefined : 40, borderRadius: radius.full }}
              >
                <Ionicons name={icon} size={15} color={layout === key ? colors.gray[900] : colors.gray[600]} />
                <Text style={{ fontSize: 13, fontWeight: layout === key ? '600' : '500', color: layout === key ? colors.gray[900] : colors.gray[600] }}>{label}</Text>
              </AnimatedPressable>
            </SlideItem>
          ))}
        </SlideGroup>
        {layout === 'list' && width >= 860 && <Button small icon="options-outline" label="Columns" onPress={(e) => setColumnsAt(anchorOf(e))} />}
        {!!openable.length && layout !== 'overview' && layout !== 'flow' && layout !== 'vendors' && layout !== 'work' && layout !== 'order' && !quick && (
          <Button
            small icon={allOpen ? 'contract-outline' : 'expand-outline'} label={allOpen ? 'Close all steps' : 'Open all steps'}
            onPress={() => setOpenIds(allOpen ? new Set() : new Set(openable))}
          />
        )}
      </View>
      {layout === 'order' && progId !== undefined && (
        <OrderOfWork
          key={`${current.business.id}:${current.row.id}`} programmeId={progId} departmentId={current.row.id} tasks={everything} today={today}
          onlyShown={filterCount > 0} onOpen={(id) => setOpenId(id)}
        />
      )}
      {layout === 'work' && (
        <WorkView
          model={model} byId={byId} loading={cards.loading} error={cards.error} onRetry={cards.reload} active={chip} onChip={setChip}
          today={cards.data?.today || today} quick={quickActions} onOpenCard={openCategory} onOpenItem={(t) => setOpenId(t.id)} canAdd={mayPlanSteps}
        />
      )}
      {layout === 'overview' && (
        <DepartmentOverview
          tasks={shownTasks} kids={steps.kids} goals={allDeptGoals} today={today}
          onOpen={(t) => setOpenId(t.id)} onPick={pickQuick} onVendors={() => setLayout('vendors')}
        />
      )}
      {layout === 'vendors' && (
        <VendorFollowups
          businessId={current.business.id} departmentId={current.row.id || null} departmentName={current.row.name}
          focusTodoId={focusTodoId} onOpen={(id) => { setOpenId(id); setFocusTodoId(null); }} narrow={width < 760}
        />
      )}
      {layout === 'flow' && (
        <DepartmentFlow tasks={timelineTasks} kids={steps.kids} today={today} onOpen={(t) => setOpenId(t.id)} onSaved={reloadAll} planState={planState} />
      )}
      {layout === 'list' && !!quick && (
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{quickLabel(quick)} · {quickItems.length}</Text>
            <Button small icon="speedometer-outline" label="Back to Manager view" onPress={() => { setQuick(null); setLayout('overview'); }} />
            <Button small icon="close" label="Show everything" onPress={() => setQuick(null)} />
          </View>
          <DepartmentTasks
            flat tasks={quickItems} structure={structure} today={today} wide={width >= 860} onOpen={(t) => setOpenId(t.id)}
            columns={columns} onDates={stepDates.edit} empty="Nothing here right now." onChanged={reloadAll} candidates={everything}
          />
        </View>
      )}
      {layout === 'board' && !!current?.row.id && (
        <DepartmentKanban departmentId={current.row.id} mayEdit={isEditor} onOpen={(id) => setOpenId(id)} version={data?.tasks?.length} />
      )}
      {layout === 'deps' && !!progId && (
        <DependencyTimeline programmeId={progId} departmentId={current?.row.id} onOpenTask={(id) => setOpenId(id)} />
      )}
      {layout === 'deps' && !progId && (
        // A business without a programme: the same chart from the ordinary "Dependent on" links; editors change the work from a bar.
        <TaskDependencyTimeline tasks={everything} mayEdit={isEditor || !!current?.business?.can_label} onChanged={reloadAll} onOpen={(id) => setOpenId(id)} />
      )}
      {layout === 'timeline' && (
        <DepartmentTimeline
          tasks={timelineTasks} kids={steps.kids} open={openIds} onToggle={toggle} onOpen={(t) => setOpenId(t.id)}
          onDates={stepDates.edit} today={today} narrow={width < 700}
        />
      )}
      {layout === 'list' && !quick && deptGoals.map((goal) => {
        const own = shownTasks.filter((t) => t.goal_id === goal.id);
        const open = goalOpen(goal);
        return (
          <View key={goal.id} {...glass('card')} style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, backgroundColor: colors.white, overflow: 'hidden' }}>
            <GoalHeader goal={goal} today={goalData?.today || today} open={open} onToggle={() => flip(goal.id)} onMenu={goalActions.openMenu} />
            {open && (
              <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.sm }}>
                {!!goal.description && <Text style={{ fontSize: 13, color: colors.gray[700] }}>{goal.description}</Text>}
                <DepartmentTasks
                  key={`goal:${goal.id}`}
                  tasks={own} structure={structure} today={today} wide={width >= 860} onOpen={(t) => setOpenId(t.id)}
                  onAdd={goal.can_manage && goal.status === 'active' ? (title) => goalActions.addTask(goal, title) : null}
                  addLabel={`Add a task to "${goal.title}"`} {...treeProps}
                  empty={goal.total ? 'No task of this goal matches the filters.' : 'No tasks under this goal yet.'}
                />
              </View>
            )}
          </View>
        );
      })}
      {layout === 'list' && !quick && !!allDeptGoals.length && showUnassigned && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Ionicons name="help-circle-outline" size={16} color={colors.gray[600]} />
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[800] }}>Unassigned goal · {unassigned.length}</Text>
        </View>
      )}
      {layout === 'list' && !quick && !!allDeptGoals.length && showUnassigned && note('Tasks of this department that are not under a goal. Open a task and pick its goal, or use "Add existing tasks" in a goal\'s menu.')}
      {layout === 'list' && !allDeptGoals.length && !!current.row.id && !!goalData && note(mayPlan ? 'No goals in this department yet. Add one with New goal to group its tasks under it.' : 'No goals in this department yet.')}
      {layout === 'list' && !quick && showUnassigned && (
        <DepartmentTasks
          key={`${current.business.id}:${current.row.id}`}
          tasks={unassigned} structure={structure} today={today} wide={width >= 860} onOpen={(t) => setOpenId(t.id)}
          onAdd={current.business.can_label ? addTask : null} addLabel={`Add a task to ${current.row.name}`} {...treeProps}
        />
      )}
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
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, maxWidth: '100%' }}>
          {!managing && <Button small icon="funnel-outline" label={filterCount ? `Filters (${filterCount})` : 'Filters'} onPress={() => setFiltersOpen((v) => !v)} />}
          {!managing && Platform.OS === 'web' && !!data && !!list.length && <Button small icon="download-outline" label="Export" onPress={exportExcel} />}
          {!managing && !!goalData?.can_restructure && <Button small icon="git-merge-outline" label="Restructure" onPress={goalActions.restructure} />}
          {!!structure?.can_admin && <Button small icon={managing ? 'arrow-back' : 'settings-outline'} label={managing ? 'Back to tasks' : 'Manage'} onPress={() => setManaging((v) => !v)} />}
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: 140, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        {filtersOpen && !managing && !!structure && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
            <Select grow={!desktop} label="Business" value={filters.business} options={[['all', 'All businesses'], ...myBusinesses(structure, tasks).map((b) => [String(b.id), b.name])]} onChange={set('business')} />
            <Select grow={!desktop} label="Department" value={filters.department} options={departmentOptions(structure, filters.business)} onChange={set('department')} />
            {!!goalData && <Select grow={!desktop} label="Goal" value={goalFilter} options={[['all', 'All goals'], ['none', 'Unassigned goal'], ...goalChoices]} onChange={pickGoal} />}
            <Select grow={!desktop} label="Owner" value={filters.owner} options={ownerOptions(tasks)} onChange={set('owner')} />
            <Select grow={!desktop} label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={set('status')} />
            <Select grow={!desktop} label="Priority" value={filters.priority} options={PRIORITY_OPTIONS} onChange={set('priority')} />
            <Select grow={!desktop} label="Due date" value={filters.due} options={DUE_OPTIONS} onChange={set('due')} />
            <Select grow={!desktop} label="Order" value={looseFirst ? 'first' : 'last'} options={[['last', 'A to Z, Unclassified last'], ['first', 'A to Z, Unclassified first']]} onChange={(v) => setLooseFirst(v === 'first')} />
            {!!filterCount && <Button small label="Clear" icon="close" onPress={() => { setFilters(EMPTY_FILTERS); setGoalFilter('all'); }} />}
          </View>
        )}
        {!!error && (
          <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
            <Text style={{ color: colors.red[600] }}>{error}</Text>
            <Button label="Try again" icon="refresh" onPress={() => { load(); reloadStructure(); }} />
          </View>
        )}
        {!structure && !error && <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
        {!managing && !!goalData && layout === 'list' && (companyGoals.length > 0) && (
          <CompanyGoals
            goals={companyGoals} today={goalData.today || today} canAdd={!!goalData.can_company}
            onAdd={() => goalActions.edit({ kind: 'company' })} onMenu={goalActions.openMenu}
          />
        )}
        {!!structure && (managing && structure.can_admin ? (
          <ManageTab structure={structure} tasks={tasks} onChanged={() => { reloadStructure(); load(); }} />
        ) : (
          <View style={{ gap: spacing.lg, width: '100%', maxWidth: 1760, alignSelf: 'center' }}>
            <DepartmentSwitcher structure={structure} hidden={hidden} value={current && !roadOn ? { business: current.business.id, department: current.row.id } : current ? { business: current.business.id, department: null } : null} onPick={pickDepartment}
              road={progId && current ? { active: roadOn, onPick: () => setRoadFor(current.business.id) } : null} />
            {roadOn && <RoadToOpening programmeId={progId} onOpenTask={(id) => setOpenId(id)} />}
            {!roadOn && !current && !!savedPick !== undefined && <Text style={{ fontSize: 14, color: colors.gray[500] }}>{businesses.length ? 'Pick a department above.' : 'You are not part of a business yet.'}</Text>}
            {!!current && !roadOn && (
              <WorkHeader
                name={current.row.name} businessName={current.business.name} model={model || { progress: { done: 0, total: 0, pct: 0 }, counts: {} }}
                active={layout === 'work' ? chip : null} onChip={pickChip}
              />
            )}
            {roadOn ? null : (layout === 'work' || !!data) ? tasksPane : <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />}
          </View>
        ))}
        {!!data?.truncated && note('Only the first 3000 tasks are shown.')}
      </ScrollView>
      <TodoDetailSheet todoId={openId} onClose={() => { setOpenId(null); load(); cards.reload(); }} />
      {quickActions.sheets}
      {!!openedCard && (
        <CategoryPanel
          card={openedCard} kids={model.kids} structure={structure} today={cards.data?.today || today} initialTab={openCard.tab}
          onClose={() => setOpenCard(null)} onChanged={() => { cards.reload(); load(); }} onOpenTask={(t) => setOpenId(t.id)}
        />
      )}
      {goalActions.hosts}
      {stepDates.host}
      {!!columnsAt && (
        <Popover visible anchor={columnsAt} onClose={() => setColumnsAt(null)} width={240}>
          <View style={{ padding: spacing.sm, gap: 2 }}>
            <Text style={{ fontSize: 12, color: colors.gray[500], paddingHorizontal: 4, paddingBottom: 4 }}>Columns to show (Task always shows)</Text>
            {TASK_COLUMNS.map(([key, label]) => (
              <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 4 }}>
                <Check on={columns.includes(key)} onPress={() => flipColumn(key)} label={`${columns.includes(key) ? 'Hide' : 'Show'} ${label}`} />
                <Text style={{ fontSize: 13, color: colors.gray[900] }}>{label}</Text>
              </View>
            ))}
          </View>
        </Popover>
      )}
      {!!current && (
        <StartPlanSheet
          open={planOpen} onClose={() => setPlanOpen(false)} business={current.business} department={current.row} today={today}
          goals={allDeptGoals} mayPlanGoals={mayPlan}
          onDone={(roots) => { setOpenIds((cur) => new Set([...cur, ...roots])); reloadAll(); loadGoals(); }}
        />
      )}
    </View>
  );
}
