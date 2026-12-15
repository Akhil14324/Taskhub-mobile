import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, Platform, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useColors } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useTodos } from '../context/TodoContext';
import { useNotifications } from '../context/NotificationContext';
import { spacing, radius, fontSize } from '../theme/theme';
import api from '../api/client';
import AnimatedPressable from '../components/AnimatedPressable';
import BottomSheet from '../components/BottomSheet';
import DueDatePicker from '../components/DueDatePicker';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import { SkeletonList } from '../components/Skeleton';
import ShareToChatSheet from '../components/ShareToChatSheet';
import TodoTreeList from '../components/todos/TodoTreeList';
import QuickAddSheet from '../components/todos/QuickAddSheet';
import TodoDetailSheet from '../components/todos/TodoDetailSheet';
import InlineQuickAdd from '../components/todos/InlineQuickAdd';
import FiltersSheet, { FilterEditorSheet } from '../components/todos/FiltersSheet';
import ProductivitySheet from '../components/todos/ProductivitySheet';
import BoardView from '../components/todos/BoardView';
import { SectionEditorSheet, SectionMenu } from '../components/todos/SectionTools';
import ItemMenu from '../components/todos/ItemMenu';
import useSectionReorder from '../hooks/useSectionReorder';
import CalendarView from '../components/todos/CalendarView';
import TimelineChart from '../components/todos/TimelineChart';
import { openTemplates } from '../utils/events';
import BulkBar from '../components/todos/BulkBar';
import BizTabs from '../components/biz/BizTabs';
import SprintStrip from '../components/biz/SprintStrip';
import SprintTab from '../components/biz/SprintTab';
import EpicsTab from '../components/biz/EpicsTab';
import ReleasesTab from '../components/biz/ReleasesTab';
import TimeTab from '../components/biz/TimeTab';
import ReportsTab from '../components/biz/ReportsTab';
import PlanSheet from '../components/biz/PlanSheet';
import WipSheet from '../components/biz/WipSheet';
import useWorkspace from '../hooks/useWorkspace';
import { useSprintList } from '../hooks/useSprints';
import useTimer from '../hooks/useTimer';
import WorkSidebar from '../components/todos/WorkSidebar';
import PromptSheet from '../components/todos/PromptSheet';
import { useNowTick } from '../components/todos/TimeHealth';
import { PickerSheet, NameSheet } from '../components/todos/Pickers';
import useFeature from '../hooks/useFeature';
import { openRoulette } from '../utils/events';
import { Chip, IconButton, EmptyHero, ProgressRing, ListGlyph, LIST_ICONS, PRIORITY } from '../components/kit';
import useWebReorder, { makeDraggable } from '../hooks/useWebReorder';
import useShortcuts from '../hooks/useShortcuts';
import * as SecureStore from '../utils/secureStorage';
import useIsDesktop, { useIsWide } from '../hooks/useBreakpoint';
import { todayYmd, addDays, formatDayHeader, WEEKDAYS, MONTHS_SHORT, toYmd, formatTime } from '../utils/dates';
import {
  BUILTIN_FILTERS, applyFilter, describeFilter, subtaskProgress, manualSort, descendantsOf, isAssignedTodo, isSharedTodo, labelsFrom, FILTER_DEFAULT,
  doneSectionOf,
} from '../utils/todoMeta';
import { STATUS } from '../utils/timeline';
import { showToast, confirmDialog } from '../utils/events';
import { glass } from '../theme/glass';
import { Reveal } from '../components/Reveal';
import SlidingSegment from '../components/SlidingSegment';
import { Panel, usePanel } from '../components/Panel';
import { SlideGroup, SlideItem } from '../components/SlideGroup';

const BOARD_GROUPS_BASE = [
  { key: 'status', label: 'Status', icon: 'git-commit-outline' },
  { key: 'assignee', label: 'Person', icon: 'person-outline' },
  { key: 'priority', label: 'Priority', icon: 'flag-outline' },
];
const BOARD_GROUPS = [...BOARD_GROUPS_BASE, { key: 'section', label: 'Section', icon: 'albums-outline' }];
const BOARD_STATUSES = ['todo', 'in_progress', 'in_review', 'blocked', 'on_hold', 'done'];

/** Open first, then finished; each keeps its existing (due date, priority) order. */
const openFirst = (items) => [...items.filter((t) => !t.is_done), ...items.filter((t) => t.is_done)];
const byBoardPos = (items) => [...items].sort((a, b) => {
  const ap = a.board_pos ?? 1e9;
  const bp = b.board_pos ?? 1e9;
  return ap - bp;
});

const LAYOUT_KEY = 'todos.layout';
const LAYOUTS = ['list', 'board', 'calendar', 'timeline'];

export default function TodosScreen() {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const route = useRoute();
  const navigation = useNavigation();
  const { user } = useAuth();
  const { on: feature } = useFeature();
  const desktop = useIsDesktop();
  const wide = useIsWide();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // A phone on its side: the title, scope switch, view tabs and layout row stacked up left no room for the list.
  const short = !desktop && windowHeight < 500;
  const {
    todos, lists, sections: allSections, filters, businesses, labels, loading, fetchTodos, toggleTodo, deleteTodo, deleteTodos, dump, dumpEverything,
    updateTodo, duplicateTodo, createList, updateList, deleteList, createSection, updateSection, deleteSection, saveFilter,
    deleteFilter, shareTodos, reorderTodos, fetchCompleted, mergeTodos, setTodoStatus, assignTodoTo, requestDelete,
    saveBoardOrder, favorites, reorderSections, watched,
  } = useTodos();

  // today | upcoming | inbox | shared | done | list:<id> | filter:<id> | label:<name> | biz:<id>
  const [view, setView] = useState(() => (route.params?.business_id ? `biz:${route.params.business_id}` : (user?.preferences?.defaultView || 'inbox')));
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [openTodoId, setOpenTodoId] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [listEditor, setListEditor] = useState(null);
  const [sectionEditor, setSectionEditor] = useState(null);
  const [sectionMenu, setSectionMenu] = useState(null);
  const [itemMenu, setItemMenu] = useState(null); // { kind: 'list' | 'filter' | 'label', item }
  const [showArchived, setShowArchived] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterEditor, setFilterEditor] = useState(null);
  const [productivityOpen, setProductivityOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [highlightId, setHighlightId] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [layout, setLayout] = useState('list'); // list | board | calendar | timeline
  // The person's own choice, remembered on this device. A view that cannot show it falls back to the
  // list for now without forgetting the choice.
  useEffect(() => {
    SecureStore.getItemAsync(LAYOUT_KEY).then((v) => { if (LAYOUTS.includes(v)) setLayout(v); }).catch(() => {});
  }, []);
  const chooseLayout = useCallback((key) => {
    setLayout(key);
    SecureStore.setItemAsync(LAYOUT_KEY, key).catch(() => {});
  }, []);
  const [boardGroup, setBoardGroup] = useState('status');
  const [collapsed, setCollapsed] = useState(() => new Set());
  // Assigned view: 'toMe' (given to me by others) or 'byMe' (given by me to others).
  const [assignedTab, setAssignedTab] = useState('toMe');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [bulkSheet, setBulkSheet] = useState(null); // 'date' | 'priority' | 'move'
  const [moveCard, setMoveCard] = useState(null);
  const [history, setHistory] = useState({ items: [], hasMore: false, loading: false });
  // Completed view date filter: { key: 'all' | 'today' | 'yesterday' | 'week' | 'day', day? }
  const [doneRange, setDoneRange] = useState({ key: 'all' });
  const [donePicker, setDonePicker] = useState(false);
  const doneBounds = useMemo(() => {
    const t = todayYmd();
    if (doneRange.key === 'today') return { from: t, to: t };
    if (doneRange.key === 'yesterday') { const y = addDays(t, -1); return { from: y, to: y }; }
    if (doneRange.key === 'week') return { from: addDays(t, -6), to: t };
    if (doneRange.key === 'day' && doneRange.day) return { from: doneRange.day, to: doneRange.day };
    return {};
  }, [doneRange]);
  const [gantt, setGantt] = useState({ data: null, loading: false });
  const [weeks, setWeeks] = useState(6);
  const [deletePrompt, setDeletePrompt] = useState(null);
  const [priorityFor, setPriorityFor] = useState(null);
  const sidebar = usePanel('todos.sidebar'); // the lists panel; remembered, and closes like a drawer
  // Quick add grows out of the floating capsule: its window rect, what was typed, and whether the capsule is covered.
  const [addOrigin, setAddOrigin] = useState(null);
  const [addText, setAddText] = useState('');
  const [addFiles, setAddFiles] = useState(null); // photos / PDFs picked or dropped on the capsule
  const [capsuleHidden, setCapsuleHidden] = useState(false);
  const [scope, setScope] = useState(() => (route.params?.business_id ? 'business' : 'mine'));
  const now = useNowTick(60000);
  const scrollRef = useRef(null);
  const inlineAddRef = useRef(null);
  const simpleView = user?.preferences?.viewMode === 'simple';
  const listAreaRef = useRef(null);
  const meId = user?.id;
  const today = todayYmd();

  const bizId = view.startsWith('biz:') ? Number(view.slice(4)) : null;
  const business = bizId ? businesses.find((b) => b.id === bizId) || null : null;

  // A business can have sections, saved filters and labels like a person's own work. Sections belong to the business.
  const [bizFilter, setBizFilter] = useState(null); // { kind: 'filter' | 'label' | 'sprint' | 'epic' | 'release', key }
  const [listGroup, setListGroup] = useState('date'); // business list layout: 'date' | 'section'
  // The business's workspace: Work (the list and board below) plus Sprint, Epics, Releases, Time and Reports.
  const [bizTab, setBizTab] = useState('work');
  const [bizBarOpen, setBizBarOpen] = useState(false);
  const [pendingTime, setPendingTime] = useState(0);
  const [planIds, setPlanIds] = useState(null);
  const [wipOpen, setWipOpen] = useState(false);
  const nextTab = useRef(null);
  useEffect(() => {
    setBizFilter(null);
    setBizTab(nextTab.current || 'work');
    nextTab.current = null;
    setBizBarOpen(false);
    setPendingTime(0);
  }, [bizId]);
  const ws = useWorkspace(bizId);
  const sprintList = useSprintList(bizId);
  const { timer } = useTimer();
  const inTab = !!business && bizTab !== 'work'; // a workspace tab other than Work replaces the list
  const bizAll = useMemo(() => (bizId ? todos.filter((t) => t.business_id === bizId) : []), [todos, bizId]);
  // The sprint line above the list keeps up with the tasks: reload its totals when what is in a sprint changes.
  const sprintStamp = useMemo(
    () => `${bizAll.filter((t) => t.sprint_id).length}:${bizAll.filter((t) => t.sprint_id && t.is_done).length}:${bizAll.filter((t) => !t.sprint_id && !t.is_done).length}`,
    [bizAll]
  );
  const reloadSprints = sprintList.reload;
  useEffect(() => { if (bizId) reloadSprints(); }, [sprintStamp, bizId, reloadSprints]);
  const bizSections = useMemo(() => allSections.filter((s) => s.business_id === bizId && !s.archived), [allSections, bizId]);
  const bizArchived = useMemo(() => allSections.filter((s) => s.business_id === bizId && s.archived), [allSections, bizId]);
  const bizLabels = useMemo(() => labelsFrom(bizAll), [bizAll]);
  const bizTodos = useMemo(() => {
    if (!bizFilter) return bizAll;
    const roots = bizAll.filter((t) => !t.parent_id);
    let keep = roots;
    if (bizFilter.kind === 'label') keep = roots.filter((t) => (t.labels || []).includes(bizFilter.key));
    else if (bizFilter.kind === 'sprint') {
      keep = bizFilter.key === 'backlog'
        ? roots.filter((t) => !t.sprint_id && !t.is_done)
        : roots.filter((t) => t.sprint_id === bizFilter.key);
    } else if (bizFilter.kind === 'epic') keep = roots.filter((t) => t.epic_id === bizFilter.key);
    else if (bizFilter.kind === 'release') keep = roots.filter((t) => t.release_id === bizFilter.key);
    else {
      const f = BUILTIN_FILTERS.find((b) => b.id === bizFilter.key) || filters.find((x) => String(x.id) === String(bizFilter.key));
      if (f) keep = applyFilter(roots, f.config, { userId: meId, today });
    }
    const ids = new Set(keep.map((t) => t.id));
    keep.forEach((r) => descendantsOf(r.id, bizAll).forEach((d) => ids.add(d.id)));
    return bizAll.filter((t) => ids.has(t.id));
  }, [bizAll, bizFilter, filters, meId, today]);

  // Deep links: from a notification (highlightId), from a business or person card (business_id, create).
  useEffect(() => {
    const id = Number(route.params?.highlightId);
    if (!id) return;
    const todo = todos.find((t) => t.id === id);
    if (todo) {
      setView(todo.business_id ? `biz:${todo.business_id}`
        : todo.list_id ? `list:${todo.list_id}`
          : todo.due_date && todo.due_date <= today ? 'today' : 'inbox');
      setScope(todo.business_id ? 'business' : 'mine');
      setHighlightId(id);
      setFocusId(id);
      setOpenTodoId(id);
      navigation.setParams({ highlightId: undefined });
      setTimeout(() => setHighlightId(null), 2500);
    }
  }, [route.params?.highlightId, todos, navigation, today, desktop]);

  useEffect(() => {
    const id = Number(route.params?.business_id);
    if (!id) return;
    setView(`biz:${id}`);
    setScope('business');
    navigation.setParams({ business_id: undefined });
  }, [route.params?.business_id, navigation]);

  useEffect(() => {
    const create = route.params?.create;
    if (!create) return;
    setAddOpen(typeof create === 'object' ? { business_id: create.business_id, assign_to: create.assigned_user_id } : true);
    navigation.setParams({ create: undefined });
  }, [route.params?.create, navigation]);

  // ---- derived collections -------------------------------------------------
  const listById = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const personal = useMemo(() => todos.filter((t) => !t.business_id), [todos]);
  // What lands in my own date views: my personal to-dos plus business work given to me.
  const mine = useMemo(() => todos.filter((t) => !t.business_id || (t.assignee_id === meId && t.review_state === 'accepted')), [todos, meId]);
  const open = useMemo(() => mine.filter((t) => !t.is_done), [mine]);
  const openPersonal = useMemo(() => personal.filter((t) => !t.is_done), [personal]);
  // Business tasks given to me also land in my Inbox (and Assigned), not only in the business view.
  const bizToMe = useMemo(() => todos.filter((t) => t.business_id && t.assignee_id === meId && t.review_state === 'accepted'), [todos, meId]);
  const openBizToMe = useMemo(() => bizToMe.filter((t) => !t.is_done), [bizToMe]);

  // What I handed to someone and follow: shown in Assigned (with its sub-tasks), never in Inbox / Today / lists.
  const openWatched = useMemo(() => watched.filter((t) => !t.is_done), [watched]);
  const treeTodos = useMemo(() => (view === 'assigned' && watched.length ? [...todos, ...watched] : todos), [view, todos, watched]);
  const counts = useMemo(() => ({
    today: open.filter((t) => t.due_date && t.due_date <= today).length,
    inbox: [...openPersonal, ...openBizToMe].filter((t) => !t.list_id && !t.parent_id).length,
    shared: openPersonal.filter((t) => isSharedTodo(t) && !t.parent_id).length,
    assigned: openPersonal.filter((t) => isAssignedTodo(t) && !t.parent_id).length + openBizToMe.filter((t) => !t.parent_id && t.created_by !== meId).length + openWatched.filter((t) => !t.parent_id).length,
    lists: Object.fromEntries(lists.map((l) => [l.id, openPersonal.filter((t) => t.list_id === l.id && !t.parent_id).length])),
  }), [open, openPersonal, openBizToMe, openWatched, lists, today, meId]);

  // Open assigned to-dos split by direction, for the two tabs in the Assigned view.
  const assignedCounts = useMemo(() => {
    const all = [...openPersonal.filter((t) => isAssignedTodo(t)), ...openBizToMe.filter((t) => t.created_by !== meId), ...openWatched].filter((t) => !t.parent_id);
    const toMe = all.filter((t) => t.assignee_id === meId).length;
    return { toMe, byMe: all.length - toMe };
  }, [openPersonal, openBizToMe, openWatched, meId]);

  const bizCounts = useMemo(() => {
    const out = {};
    businesses.forEach((b) => {
      out[b.id] = todos.filter((t) => t.business_id === b.id && !t.parent_id && !t.is_done && t.review_state !== 'rejected').length;
    });
    return out;
  }, [businesses, todos]);

  const hasBusiness = businesses.length > 0;
  const currentList = view.startsWith('list:') ? listById.get(Number(view.slice(5))) : null;
  const listSections = useMemo(
    () => (currentList ? allSections.filter((s) => s.list_id === currentList.id && !s.archived) : []),
    [allSections, currentList]
  );
  const inboxSections = useMemo(() => allSections.filter((s) => !s.list_id && !s.business_id && !s.archived), [allSections]);
  // Archived sections of the place being shown (hidden, with their to-dos, until asked for).
  const archivedSections = useMemo(
    () => allSections.filter((s) => s.archived && !s.business_id && (currentList ? s.list_id === currentList.id : view === 'inbox' && !s.list_id)),
    [allSections, currentList, view]
  );
  // Sections of the place being shown: a list's own, or the Inbox's.
  const placeSections = view === 'inbox' ? inboxSections : listSections;
  const sectioned = !!currentList || view === 'inbox';
  const filterKey = view.startsWith('filter:') ? view.slice(7) : null;
  const activeFilter = filterKey
    ? (BUILTIN_FILTERS.find((b) => b.id === filterKey) || filters.find((f) => String(f.id) === filterKey) || null)
    : null;
  const labelName = view.startsWith('label:') ? view.slice(6) : null;

  // Layouts a view can be shown in.
  const canBoard = view !== 'done' && feature('board');
  const canCalendar = view !== 'done' && !simpleView && feature('calendar');
  const canTimeline = feature('timeline') && !simpleView && (!!business || view === 'today' || view === 'upcoming' || !!currentList);
  const effectiveLayout = layout === 'board' && canBoard ? 'board'
    : layout === 'calendar' && canCalendar ? 'calendar'
      : layout === 'timeline' && canTimeline ? 'timeline' : 'list';
  // Which way the layout changed (list, board, calendar, timeline are in that order): the new one slides in from that side.
  const layoutIdx = LAYOUTS.indexOf(effectiveLayout);
  const prevLayoutIdx = useRef(layoutIdx);
  const layoutDir = useMemo(() => {
    const d = layoutIdx === prevLayoutIdx.current ? 0 : layoutIdx > prevLayoutIdx.current ? 1 : -1;
    prevLayoutIdx.current = layoutIdx;
    return d;
  }, [layoutIdx]);
  const onBoard = effectiveLayout === 'board' && !search;
  const onCalendar = effectiveLayout === 'calendar' && !search;
  const onTimeline = effectiveLayout === 'timeline';

  const viewTitle = business ? business.name
    : view === 'today' ? 'Today'
      : view === 'upcoming' ? 'Upcoming'
        : view === 'inbox' ? 'Inbox'
          : view === 'shared' ? 'Shared'
            : view === 'assigned' ? 'Assigned'
            : view === 'done' ? 'Completed'
              : activeFilter ? activeFilter.name
                : labelName ? `+${labelName}`
                  : currentList ? currentList.name : 'To-do';

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchTodos();
    if (view === 'done') await loadHistory(true);
    setRefreshing(false);
  };

  // ---- completed history ---------------------------------------------------
  const loadHistory = useCallback(async (reset = false) => {
    setHistory((h) => ({ ...h, loading: true }));
    try {
      const before = reset ? undefined : history.items[history.items.length - 1]?.done_at;
      const data = await fetchCompleted(before, doneBounds);
      mergeTodos(data.todos);
      setHistory((h) => ({ items: reset ? data.todos : [...h.items, ...data.todos], hasMore: data.has_more, loading: false }));
    } catch {
      setHistory((h) => ({ ...h, loading: false }));
    }
  }, [fetchCompleted, mergeTodos, history.items, doneBounds]);

  useEffect(() => {
    if (view === 'done') loadHistory(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, doneBounds]);

  // ---- timeline data -------------------------------------------------------
  const loadGantt = useCallback(async () => {
    setGantt((g) => ({ ...g, loading: true }));
    try {
      const to = addDays(today, weeks * 7 * 0.4 | 0);
      const from = addDays(today, -Math.round(weeks * 7 * 0.6));
      const res = await api.get('/todos/gantt', {
        params: { from, to, ...(bizId ? { business_id: bizId } : {}) },
        __skipOops: true,
      });
      setGantt({ data: res.data, loading: false });
    } catch {
      setGantt((g) => ({ ...g, loading: false }));
    }
  }, [bizId, weeks, today]);

  useEffect(() => {
    if (onTimeline) loadGantt();
  }, [onTimeline, loadGantt, todos.length]);

  // ---- the rows of the current view ----------------------------------------
  const { sections, doneItems, visibleIds, manual } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const match = (t) => !q
      || t.title.toLowerCase().includes(q)
      || (t.notes || '').toLowerCase().includes(q)
      || (t.assignee_name || '').toLowerCase().includes(q)
      || (t.labels || []).some((l) => l.includes(q.replace(/^\+/, '')));
    const sectionsOut = [];
    let done = [];
    let manualOrder = false;

    if (q) {
      const pool = bizId ? bizTodos : todos;
      sectionsOut.push({ key: 'results', title: `Results for “${search.trim()}”`, items: pool.filter((t) => !t.is_done && match(t)) });
      done = pool.filter((t) => t.is_done && match(t));
    } else if (business) {
      const items = bizTodos;
      const roots = items.filter((t) => !t.parent_id);
      const proposed = roots.filter((t) => t.review_state !== 'accepted');
      const live = roots.filter((t) => t.review_state === 'accepted');
      const withKids = (list) => {
        const out = [];
        list.forEach((r) => { out.push(r, ...descendantsOf(r.id, items)); });
        return out;
      };
      if (proposed.length) {
        sectionsOut.push({ key: 'proposed', title: 'Awaiting review', items: withKids(proposed), count: proposed.length });
      }
      if (listGroup === 'section') {
        // By section: "No section" first, then each of the business's sections, open work above finished work.
        const manage = !!business.can_manage;
        const archivedIds = new Set(bizArchived.map((s) => s.id));
        const shownArchived = showArchived ? bizArchived : [];
        const inSection = (id) => openFirst(live.filter((t) => (t.business_section_id || null) === id));
        sectionsOut.push({ key: 'nosec', title: bizSections.length || shownArchived.length ? 'No section' : null, top: manage, reorderable: manage, items: withKids(openFirst(live.filter((t) => !t.business_section_id))) });
        bizSections.forEach((s, i) => {
          sectionsOut.push({
            key: `sec:${s.id}`, title: s.name, description: s.description, section: manage ? s : undefined, reorderable: manage,
            addAbove: manage ? () => setSectionEditor({ business_id: bizId, name: '', position: i }) : undefined,
            items: withKids(inSection(s.id)),
          });
        });
        shownArchived.forEach((s) => {
          sectionsOut.push({ key: `sec:${s.id}`, title: `${s.name} (archived)`, description: s.description, section: manage ? s : undefined, items: withKids(inSection(s.id)) });
        });
        void archivedIds;
        done = [];
      } else {
      const overdue = live.filter((t) => !t.is_done && t.due_date && t.due_date < today);
      if (overdue.length) sectionsOut.push({ key: 'overdue', title: 'Overdue', items: withKids(overdue), count: overdue.length, overdue: true });
      const dates = [...new Set(live.filter((t) => t.due_date && t.due_date >= today).map((t) => t.due_date))].sort();
      if (!dates.includes(today)) dates.unshift(today);
      dates.forEach((d) => {
        const dayItems = openFirst(live.filter((t) => t.due_date === d));
        if (dayItems.length || d === today) {
          sectionsOut.push({ key: `d:${d}`, title: formatDayHeader(d), items: withKids(dayItems), count: dayItems.length, day: d, empty: d === today ? 'Nothing planned for today' : undefined });
        }
      });
      const undated = openFirst(live.filter((t) => !t.due_date && (!t.is_done || (t.done_at && toYmd(new Date(t.done_at)) >= addDays(today, -7)))));
      if (undated.length) sectionsOut.push({ key: 'nodate', title: 'No date', items: withKids(undated), count: undated.length });
      done = live.filter((t) => t.is_done && ((t.due_date && t.due_date < today) || (!t.due_date && t.done_at && toYmd(new Date(t.done_at)) < addDays(today, -7))));
      }
    } else if (view === 'today') {
      const overdue = open.filter((t) => t.due_date && t.due_date < today && match(t));
      const todayItems = openFirst(mine.filter((t) => match(t) && (
        (t.due_date === today) || (t.is_done && !t.due_date && t.done_at && toYmd(new Date(t.done_at)) === today)
      )));
      if (overdue.length) sectionsOut.push({ key: 'overdue', title: 'Overdue', items: overdue, overdue: true });
      sectionsOut.push({ key: 'today', title: formatDayHeader(today), items: todayItems, day: today });
    } else if (view === 'upcoming') {
      const byDay = new Map();
      for (let i = 0; i < 14; i++) byDay.set(addDays(today, i), []);
      const later = [];
      mine.filter((t) => match(t) && t.due_date && t.due_date >= today).forEach((t) => {
        if (byDay.has(t.due_date)) byDay.get(t.due_date).push(t);
        else if (!t.is_done) later.push(t);
      });
      byDay.forEach((items, day) => {
        if (items.length || day === today || day === addDays(today, 1)) {
          sectionsOut.push({ key: day, title: formatDayHeader(day), items: openFirst(items), day });
        }
      });
      if (later.length) sectionsOut.push({ key: 'later', title: 'Later', items: later });
    } else if (view === 'inbox') {
      manualOrder = true;
      // Personal to-dos and business work given to me are kept apart: personal first (with the Inbox's
      // sections), then one group per business.
      const inInbox = openPersonal.filter((t) => !t.list_id && match(t));
      const archivedIds = new Set(archivedSections.map((s) => s.id));
      const inboxOpen = inInbox.filter((t) => !archivedIds.has(t.section_id));
      // A "Completed" / "Done" section also keeps what was finished in it (struck out), so ticking moves it there.
      const doneSec = doneSectionOf(inboxSections);
      const doneHere = doneSec ? personal.filter((t) => t.is_done && !t.list_id && t.section_id === doneSec.id && match(t)) : [];
      if (inboxSections.length === 0) {
        sectionsOut.push({ key: 'inbox', title: openBizToMe.length ? 'Personal' : null, icon: openBizToMe.length ? 'person-outline' : undefined, items: manualSort(inboxOpen) });
      } else {
        sectionsOut.push({ key: 'nosec', title: 'No section', top: true, reorderable: true, items: manualSort(inboxOpen.filter((t) => !t.section_id)) });
        inboxSections.forEach((sec, i) => {
          const open = manualSort(inboxOpen.filter((t) => t.section_id === sec.id));
          sectionsOut.push({ key: `sec:${sec.id}`, title: sec.name, description: sec.description, section: sec, reorderable: true, addAbove: () => setSectionEditor({ list_id: null, name: '', position: i }), items: sec === doneSec ? [...open, ...doneHere] : open, count: open.length + (sec === doneSec ? doneHere.length : 0) || undefined });
        });
      }
      if (showArchived) {
        archivedSections.forEach((sec) => {
          sectionsOut.push({ key: `sec:${sec.id}`, title: `${sec.name} (archived)`, description: sec.description, section: sec, items: manualSort(inInbox.filter((t) => t.section_id === sec.id)) });
        });
      }
      const bizInInbox = openBizToMe.filter((t) => match(t));
      [...new Set(bizInInbox.map((t) => t.business_id))].forEach((id) => {
        const items = bizInInbox.filter((t) => t.business_id === id);
        sectionsOut.push({ key: `bizin:${id}`, title: `${items[0].business_name || 'Business'} · business`, icon: 'briefcase', items: manualSort(items) });
      });
      const shownDone = new Set(doneHere.map((t) => t.id));
      done = [...personal, ...bizToMe].filter((t) => t.is_done && !t.list_id && !shownDone.has(t.id));
    } else if (view === 'shared') {
      const shared = openPersonal.filter((t) => isSharedTodo(t) && !t.parent_id && match(t));
      const fromOthers = shared.filter((t) => t.created_by !== meId);
      const mineShared = shared.filter((t) => t.created_by === meId);
      if (fromOthers.length) sectionsOut.push({ key: 'from', title: 'Shared with me', items: fromOthers });
      if (mineShared.length) sectionsOut.push({ key: 'mine', title: 'I shared with others', items: mineShared });
      if (!sectionsOut.length) sectionsOut.push({ key: 'empty', title: null, items: [] });
      done = personal.filter((t) => t.is_done && isSharedTodo(t));
    } else if (view === 'assigned') {
      const assignedAll = [...openPersonal.filter((t) => isAssignedTodo(t)), ...openBizToMe.filter((t) => t.created_by !== meId), ...openWatched].filter((t) => !t.parent_id && match(t));
      const toMe = assignedAll.filter((t) => t.assignee_id === meId);
      const byMe = assignedAll.filter((t) => t.assignee_id !== meId);
      const group = (list, label, nameOf) => {
        const byPerson = new Map();
        list.forEach((t) => {
          const key = nameOf(t) || 'Someone';
          if (!byPerson.has(key)) byPerson.set(key, []);
          byPerson.get(key).push(t);
        });
        byPerson.forEach((items, name) => sectionsOut.push({ key: `${label}:${name}`, title: `${label} ${name}`, items }));
      };
      if (assignedTab === 'toMe') group(toMe, 'From', (t) => t.created_by_name);
      else group(byMe, 'Assigned to', (t) => t.assignee_name);
      if (!sectionsOut.length) sectionsOut.push({ key: 'empty', title: null, items: [] });
      const doneAll = [...personal.filter((t) => t.is_done && isAssignedTodo(t)), ...bizToMe.filter((t) => t.is_done && t.created_by !== meId), ...watched.filter((t) => t.is_done)];
      done = doneAll.filter((t) => (t.assignee_id === meId) === (assignedTab === 'toMe'));
    } else if (currentList) {
      manualOrder = true;
      const inList = openPersonal.filter((t) => t.list_id === currentList.id && match(t));
      const archivedIds = new Set(archivedSections.map((s) => s.id));
      const listOpen = inList.filter((t) => !archivedIds.has(t.section_id));
      const doneSec = doneSectionOf(listSections);
      const doneHere = doneSec ? personal.filter((t) => t.is_done && t.list_id === currentList.id && t.section_id === doneSec.id && match(t)) : [];
      if (listSections.length === 0) {
        sectionsOut.push({ key: 'list', title: null, items: manualSort(listOpen) });
      } else {
        sectionsOut.push({ key: 'nosec', title: 'No section', top: true, reorderable: true, items: manualSort(listOpen.filter((t) => !t.section_id)) });
        listSections.forEach((s, i) => {
          const open = manualSort(listOpen.filter((t) => t.section_id === s.id));
          sectionsOut.push({ key: `sec:${s.id}`, title: s.name, description: s.description, section: s, reorderable: true, addAbove: () => setSectionEditor({ list_id: currentList.id, name: '', position: i }), items: s === doneSec ? [...open, ...doneHere] : open, count: open.length + (s === doneSec ? doneHere.length : 0) || undefined });
        });
      }
      if (showArchived) {
        archivedSections.forEach((s) => {
          sectionsOut.push({ key: `sec:${s.id}`, title: `${s.name} (archived)`, description: s.description, section: s, items: manualSort(inList.filter((t) => t.section_id === s.id)) });
        });
      }
      const shownDone = new Set(doneHere.map((t) => t.id));
      done = personal.filter((t) => t.is_done && t.list_id === currentList.id && !shownDone.has(t.id));
    } else if (activeFilter) {
      sectionsOut.push({ key: 'filter', title: null, items: applyFilter(open.filter(match), activeFilter.config, { userId: meId, today }) });
    } else if (labelName) {
      sectionsOut.push({ key: 'label', title: null, items: open.filter((t) => (t.labels || []).includes(labelName) && match(t)) });
      done = mine.filter((t) => t.is_done && (t.labels || []).includes(labelName));
    }
    const ids = sectionsOut.flatMap((s) => s.items.filter((t) => !t.parent_id || !s.items.some((p) => p.id === t.parent_id)).map((t) => t.id));
    return { sections: sectionsOut, doneItems: done, visibleIds: ids, manual: manualOrder && !q };
  }, [todos, mine, open, openPersonal, personal, view, today, currentList, listSections, inboxSections, archivedSections, showArchived, activeFilter, labelName, search, meId, bizToMe, openBizToMe, business, bizId, bizTodos, bizSections, bizArchived, listGroup, assignedTab]);

  const todayItems = useMemo(() => mine.filter((t) => t.due_date === today), [mine, today]);
  const todayDone = todayItems.filter((t) => t.is_done).length;
  const todayPercent = todayItems.length ? Math.round((todayDone / todayItems.length) * 100) : 0;

  const rescheduleOverdue = async () => {
    const overdue = open.filter((t) => t.due_date && t.due_date < today && (t.permissions?.can_edit ?? true));
    await Promise.all(overdue.map((t) => updateTodo(t.id, { due_date: today }).catch(() => null)));
    showToast({ message: `Moved ${overdue.length} to today`, tone: 'success', icon: 'calendar' });
  };

  const quickAddDefaults = business ? { business_id: business.id, due_date: undefined }
    : currentList ? { list_id: currentList.id }
      : labelName ? { labels: [labelName] } : {}; // no date unless one is typed or picked: it does not land on Today by itself

  // ---- selection (bulk actions) --------------------------------------------
  const exitSelect = useCallback(() => {
    setSelectMode(false);
    setSelected(new Set());
  }, []);
  useEffect(() => { exitSelect(); }, [view, exitSelect]);

  const toggleSelected = useCallback((todo) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(todo.id)) next.delete(todo.id);
      else next.add(todo.id);
      return next;
    });
  }, []);
  const selectedTodos = useMemo(() => todos.filter((t) => selected.has(t.id)), [todos, selected]);

  const bulk = {
    complete: async () => {
      const targets = selectedTodos.filter((t) => !t.is_done);
      await Promise.all(targets.map((t) => toggleTodo(t, { silent: true })));
      showToast({ message: `Completed ${targets.length}`, tone: 'success', icon: 'checkmark-circle' });
      exitSelect();
    },
    patch: async (patch, message) => {
      await Promise.all(selectedTodos.map((t) => updateTodo(t.id, patch).catch(() => null)));
      showToast({ message, tone: 'success', icon: 'checkmark-circle' });
      exitSelect();
    },
    duplicate: async () => {
      await Promise.all(selectedTodos.filter((t) => !t.business_id).map((t) => duplicateTodo(t, { silent: true }).catch(() => null)));
      showToast({ message: 'Duplicated', tone: 'success', icon: 'copy' });
      exitSelect();
    },
    remove: async () => {
      const deletable = selectedTodos.filter((t) => !t.business_id || t.permissions?.can_delete);
      const ok = await confirmDialog({
        title: `Delete ${deletable.length} item${deletable.length === 1 ? '' : 's'}?`,
        message: 'Personal ones someone else created are only removed from your list. Business tasks you cannot delete are skipped.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!ok) return;
      await deleteTodos(deletable);
      exitSelect();
    },
  };

  // ---- ordering by drag (desktop web) --------------------------------------
  const onReorder = useCallback((ids) => reorderTodos(ids), [reorderTodos]);
  const onSectionsReorder = useCallback((ids) => { reorderSections(ids); }, [reorderSections]);
  useSectionReorder(listAreaRef, {
    enabled: !selectMode && !onBoard && !onTimeline && !loading && view !== 'done' && (sectioned || (!!business && listGroup === 'section' && !!business.can_manage)),
    onReorder: onSectionsReorder,
  });
  useWebReorder(listAreaRef, { enabled: manual && !selectMode && !onBoard && !onTimeline && !loading && view !== 'done', onReorder });

  const toggleCollapse = useCallback((todo) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(todo.id)) next.delete(todo.id);
      else next.add(todo.id);
      return next;
    });
  }, []);

  const requestRowDelete = useCallback((todo) => {
    if (todo.business_id && !todo.permissions?.can_delete) {
      if (todo.permissions?.can_request_delete) {
        setDeletePrompt({
          todo, title: 'Ask for this to be deleted', hint: 'It goes up the chain of command for a decision.',
          placeholder: 'Why should it be deleted?', confirmLabel: 'Send request',
        });
      } else {
        showToast({ message: 'You cannot delete this', tone: 'error' });
      }
      return;
    }
    deleteTodo(todo);
    if (openTodoId === todo.id) setOpenTodoId(null);
  }, [deleteTodo, openTodoId]);

  const openTodo = useCallback((item) => {
    setOpenTodoId(item.id);
    setFocusId(item.id);
  }, []);

  const dragHandle = Platform.OS === 'web' && manual && !selectMode ? (
    <View ref={makeDraggable} dataSet={{ dragHandle: '1' }} style={styles.dragHandle}>
      <Ionicons name="reorder-two" size={18} color={colors.gray[300]} />
    </View>
  ) : null;

  const rowProps = useMemo(() => ({
    showList: view === 'today' || view === 'upcoming' || view === 'shared' || view === 'assigned' || !!search || !!activeFilter || !!labelName,
    showBusiness: !business,
    currentUserId: meId,
    highlightId,
    activeId: openTodoId || focusId,
    onToggle: toggleTodo,
    onOpen: openTodo,
    onDelete: requestRowDelete,
    selectMode,
    selected,
    onSelect: toggleSelected,
    now,
  }), [view, search, activeFilter, labelName, business, meId, highlightId, openTodoId, focusId, toggleTodo, openTodo, requestRowDelete, selectMode, selected, toggleSelected, now]);

  // The box at the bottom of the screen is the one way to add: an empty view does not repeat it.
  const emptyAction = undefined;
  const allEmpty = sections.every((s) => s.items.length === 0);
  const emptyState = (() => {
    if (search) return { icon: 'search', title: 'Nothing found', message: 'Try another word.' };
    if (business) {
      return { icon: 'briefcase', title: `No tasks for ${business.name}`, message: business.can_manage ? 'Add a task and give it to someone.' : 'Propose a task. A manager will review it.' };
    }
    if (view === 'today') {
      return todayDone
        ? { icon: 'trophy', title: 'All done for today', message: `${todayDone} completed. Enjoy the rest of your day.` }
        : { icon: 'sunny', title: 'A clear day', message: 'Add what you want to get done today. Try “Call supplier 4pm p1”.' };
    }
    if (view === 'assigned') return { icon: 'person-add', title: 'Nothing assigned', message: 'When you give a to-do to someone, or someone gives you one, it shows up here. Type @name when you add a to-do.' };
    if (view === 'shared') return { icon: 'people', title: 'Nothing shared yet', message: 'Add @name to a to-do, then tap their name to share it instead of assigning it.' };
    if (view === 'upcoming') return { icon: 'calendar', title: 'Your schedule is clear', message: 'Plan ahead. Add a to-do with a date.' };
    if (activeFilter) return { icon: 'funnel', title: 'No matches', message: 'Nothing open fits this filter right now.' };
    if (labelName) return { icon: 'pricetag', title: 'No open to-dos', message: `Nothing is tagged +${labelName} at the moment.` };
    return { icon: 'file-tray', title: 'All clear', message: 'Type a to-do in the box below.' };
  })();

  const shareVisibleIds = view === 'done'
    ? history.items.map((t) => t.id)
    : visibleIds.length ? visibleIds : doneItems.map((t) => t.id);

  // ---- board ---------------------------------------------------------------
  const boardColumns = useMemo(() => {
    if (!onBoard) return [];
    if (sectioned) {
      const items = personal.filter((t) => (currentList ? t.list_id === currentList.id : !t.list_id) && !t.parent_id);
      const colItems = (sectionId) => byBoardPos(openFirst(items.filter((t) => (t.section_id || null) === sectionId)));
      const cols = [];
      if (placeSections.length === 0 || items.some((t) => !t.section_id)) {
        cols.push({ key: 'none', title: placeSections.length ? 'No section' : (currentList ? currentList.name : 'Inbox'), items: colItems(null) });
      }
      placeSections.forEach((s) => cols.push({ key: `s${s.id}`, title: s.name, section: s, items: colItems(s.id) }));
      return cols;
    }
    if (!business) {
      // Today, Upcoming, filters and labels: the same work laid out by where it stands.
      const pool = (view === 'assigned' ? [...openPersonal.filter(isAssignedTodo), ...openBizToMe.filter((t) => t.created_by !== meId), ...openWatched]
        : view === 'shared' ? openPersonal.filter(isSharedTodo)
        : activeFilter ? applyFilter(open, activeFilter.config, { userId: meId, today })
          : labelName ? open.filter((t) => (t.labels || []).includes(labelName))
            : view === 'today' ? mine.filter((t) => !t.is_done && t.due_date && t.due_date <= today)
              : view === 'upcoming' ? open.filter((t) => t.due_date && t.due_date > today)
                : open).filter((t) => !t.parent_id);
      const recent = addDays(today, -14);
      const doneAll = mine.filter((t) => t.is_done && !t.parent_id && (!t.done_at || toYmd(new Date(t.done_at)) >= recent));
      // The Done column always keeps what was finished lately (struck out), so a card dropped there stays visible.
      const doneRecent = view === 'today' ? doneAll.filter((t) => !t.due_date || t.due_date <= today || (t.done_at && toYmd(new Date(t.done_at)) === today))
        : labelName ? doneAll.filter((t) => (t.labels || []).includes(labelName))
          : view === 'shared' ? doneAll.filter(isSharedTodo)
            : view === 'assigned' ? doneAll.filter((t) => isAssignedTodo(t) || (t.business_id && t.assignee_id === meId && t.created_by !== meId))
              : doneAll;
      return ['todo', 'in_progress', 'blocked', 'done'].map((st) => ({
        key: st,
        title: STATUS[st].label,
        icon: STATUS[st].icon,
        items: byBoardPos(st === 'done' ? doneRecent : pool.filter((t) => (t.status || 'todo') === st)),
      }));
    }
    // Business board.
    const items = bizTodos.filter((t) => !t.parent_id && t.review_state === 'accepted');
    if (boardGroup === 'section') {
      const manage = !!business.can_manage;
      const cols = [{ key: 'none', title: 'No section', icon: 'albums-outline', items: byBoardPos(openFirst(items.filter((t) => !t.business_section_id))) }];
      bizSections.forEach((s) => cols.push({ key: `s${s.id}`, title: s.name, section: manage ? s : undefined, icon: 'albums-outline', items: byBoardPos(openFirst(items.filter((t) => t.business_section_id === s.id))) }));
      return cols;
    }
    if (boardGroup === 'assignee') {
      const people = new Map();
      items.forEach((t) => { if (t.assignee_id) people.set(t.assignee_id, t.assignee_name || 'Someone'); });
      const cols = [{ key: 'open', title: 'Open to everyone', icon: 'people-outline', items: byBoardPos(openFirst(items.filter((t) => !t.assignee_id))) }];
      [...people.entries()].sort((a, b) => a[1].localeCompare(b[1])).forEach(([id, name]) => {
        cols.push({ key: `u${id}`, title: id === meId ? `${name} (you)` : name, icon: 'person-outline', items: byBoardPos(openFirst(items.filter((t) => t.assignee_id === id))) });
      });
      return cols;
    }
    if (boardGroup === 'priority') {
      return [1, 2, 3, 4].map((p) => ({ key: `p${p}`, title: PRIORITY[p].label, icon: 'flag-outline', items: byBoardPos(openFirst(items.filter((t) => t.priority === p))) }));
    }
    const recentDone = addDays(today, -14);
    const wip = ws.data?.wip_limits || {};
    return BOARD_STATUSES.map((s) => ({
      key: s,
      title: STATUS[s].label,
      icon: STATUS[s].icon,
      limit: wip[s],
      canAdd: s === 'todo' && true,
      items: byBoardPos(items.filter((t) => (s === 'done'
        ? t.is_done && (!t.done_at || toYmd(new Date(t.done_at)) >= recentDone)
        : !t.is_done && t.status === s))),
    }));
  }, [onBoard, sectioned, currentList, placeSections, personal, mine, open, openPersonal, openBizToMe, view, activeFilter, labelName, business, todos, bizId, boardGroup, meId, today, bizTodos, bizSections, ws.data]);

  // ---- calendar ------------------------------------------------------------
  const calendarItems = useMemo(() => {
    if (!onCalendar) return [];
    if (business) return bizTodos.filter((t) => !t.parent_id && t.review_state === 'accepted');
    const notNested = (t) => !t.parent_id;
    if (currentList) return personal.filter((t) => t.list_id === currentList.id && notNested(t));
    if (view === 'inbox') return [...personal, ...bizToMe].filter((t) => !t.list_id && notNested(t));
    if (view === 'shared') return personal.filter((t) => isSharedTodo(t) && notNested(t));
    if (view === 'assigned') return [...personal.filter(isAssignedTodo), ...bizToMe.filter((t) => t.created_by !== meId), ...watched].filter(notNested);
    if (activeFilter) return applyFilter(open, activeFilter.config, { userId: meId, today }).filter(notNested);
    if (labelName) return mine.filter((t) => (t.labels || []).includes(labelName) && notNested(t));
    return mine.filter(notNested);
  }, [onCalendar, business, bizId, bizTodos, todos, personal, bizToMe, mine, open, currentList, view, activeFilter, labelName, meId, today]);

  const colByKey = useMemo(() => new Map(boardColumns.map((c) => [String(c.key), c])), [boardColumns]);

  /** Dropping a card in another column: what that means depends on how the board is grouped. */
  const applyBoardMove = useCallback(async (todoId, colKey) => {
    const t = todos.find((x) => x.id === todoId);
    if (!t) return;
    try {
      // Section boards: the "Completed" / "Done" column means finished. Dropping a card there ticks it, taking one
      // out of it reopens it.
      const toSection = colKey === 'none' ? null : Number(String(colKey).slice(1));
      const syncDone = async (secs) => {
        const doneSec = doneSectionOf(secs);
        if (!doneSec || t.parent_id) return;
        const intoDone = toSection === doneSec.id;
        if (intoDone !== !!t.is_done) await toggleTodo({ ...t, is_done: !!t.is_done }, { silent: intoDone ? false : true, keepSection: true });
      };
      if (sectioned) {
        await updateTodo(t.id, { section_id: toSection });
        await syncDone(placeSections);
      } else if (business && boardGroup === 'section') {
        await updateTodo(t.id, { business_section_id: toSection });
        await syncDone(bizSections);
      } else if (business && boardGroup === 'assignee') {
        if (colKey === 'open') await updateTodo(t.id, { assigned_user_id: null });
        else await assignTodoTo(t.id, Number(String(colKey).slice(1)));
      } else if (business && boardGroup === 'priority') {
        await updateTodo(t.id, { priority: Number(String(colKey).slice(1)) });
      } else if (colKey === 'done') {
        if (!t.is_done) await toggleTodo(t);
      } else if (colKey === 'blocked') {
        showToast({ message: 'Open the task and raise a blocker to block it', icon: 'hand-left' });
      } else if (colKey === 'in_review') {
        showToast({ message: 'Finishing a task that needs review sends it to review', icon: 'eye' });
      } else {
        if (t.is_done) await toggleTodo(t);
        if (t.status !== colKey) await setTodoStatus(t, colKey);
      }
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'You cannot move that', tone: 'error' });
      fetchTodos();
    }
  }, [todos, sectioned, business, boardGroup, updateTodo, assignTodoTo, toggleTodo, setTodoStatus, fetchTodos, placeSections, bizSections]);

  const onBoardDrop = useCallback(async (todoId, colKey, ids) => {
    await applyBoardMove(todoId, colKey);
    if (ids?.length) saveBoardOrder(ids);
  }, [applyBoardMove, saveBoardOrder]);

  const onBoardReorder = useCallback((ids) => saveBoardOrder(ids), [saveBoardOrder]);

  // ---- keyboard shortcuts (desktop) ----------------------------------------
  const flat = visibleIds;
  const stepFocus = (delta) => {
    if (!flat.length) return;
    const i = flat.indexOf(focusId);
    const next = flat[Math.max(0, Math.min(flat.length - 1, i < 0 ? 0 : i + delta))];
    setFocusId(next);
  };
  const focused = todos.find((t) => t.id === focusId);
  const setLayoutKey = (key, ok) => { if (ok) chooseLayout(key); };

  useShortcuts({
    'todo.quickAdd': () => (inlineAddRef.current ? inlineAddRef.current.focus() : setAddOpen(true)),
    'todo.new': () => setAddOpen(true),
    'todo.search': () => { setSearching(true); },
    'todo.sidebar': () => sidebar.toggle(),
    'todo.next': () => stepFocus(1),
    'todo.prev': () => stepFocus(-1),
    'todo.open': () => { if (focused) openTodo(focused); else return false; return undefined; },
    'todo.complete': () => { if (focused) toggleTodo(focused); },
    'todo.subtask': () => { if (focused?.permissions?.can_add_subtask !== false && focused) setAddOpen({ parent_id: focused.id }); },
    'todo.due': () => { if (focused) openTodo(focused); },
    'todo.delete': () => { if (focused && !openTodoId) requestRowDelete(focused); else return false; return undefined; },
    'todo.p1': () => focused && updateTodo(focused.id, { priority: 1 }),
    'todo.p2': () => focused && updateTodo(focused.id, { priority: 2 }),
    'todo.p3': () => focused && updateTodo(focused.id, { priority: 3 }),
    'todo.p4': () => focused && updateTodo(focused.id, { priority: 4 }),
    Escape: () => {
      if (openTodoId) setOpenTodoId(null);
      else if (searching) { setSearching(false); setSearch(''); } else if (selectMode) exitSelect();
      else setFocusId(null);
      return undefined;
    },
    'view.list': () => setLayoutKey('list', true),
    'view.board': () => setLayoutKey('board', canBoard),
    'view.calendar': () => setLayoutKey('calendar', canCalendar),
    'view.timeline': () => setLayoutKey('timeline', canTimeline),
  }, desktop);

  // ---- overflow menu -------------------------------------------------------
  const menuOptions = [
    { key: 'filters', label: 'Filters and shared with me', icon: 'funnel-outline' },
    { key: 'templates', label: 'Start from a template', icon: 'copy-outline' },
    { key: 'select', label: 'Select to-dos', icon: 'checkbox-outline' },
    { key: 'productivity', label: 'Productivity and daily goal', icon: 'stats-chart-outline' },
    { key: 'share', label: 'Share this view to chat', icon: 'paper-plane-outline' },
    ...(sectioned ? [{ key: 'section', label: 'Add section', icon: 'albums-outline' }] : []),
    ...(currentList ? [{ key: 'edit', label: 'Edit list', icon: 'create-outline' }] : []),
    ...(typeof activeFilter?.id === 'number' ? [{ key: 'editFilter', label: 'Edit filter', icon: 'create-outline' }] : []),
  ];
  const onMenu = (key) => {
    if (key === 'filters') setFiltersOpen(true);
    else if (key === 'templates') openTemplates({ business_id: bizId || undefined });
    else if (key === 'select') setSelectMode(true);
    else if (key === 'productivity') setProductivityOpen(true);
    else if (key === 'share') (shareVisibleIds.length ? setShareOpen(true) : showToast({ message: 'Nothing to share here yet' }));
    else if (key === 'section') setSectionEditor({ list_id: currentList?.id || null, name: '' });
    else if (key === 'edit') setListEditor({ ...currentList });
    else if (key === 'editFilter') setFilterEditor(activeFilter);
  };

  const moveOptions = [
    { key: 'inbox', label: 'Inbox', icon: 'file-tray' },
    ...lists.map((l) => ({ key: l.id, label: l.name, icon: 'albums-outline' })),
  ];

  const historyGroups = useMemo(() => {
    const groups = [];
    history.items.forEach((t) => {
      const day = toYmd(new Date(t.done_at));
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(t);
      else groups.push({ day, items: [t] });
    });
    return groups;
  }, [history.items]);

  const inFilterView = !!activeFilter || !!labelName;
  const showScopeSwitch = hasBusiness && !desktop;
  const subtitle = selectMode ? 'Tap to-dos to select them'
    : business ? `${bizCounts[business.id] || 0} open · ${business.can_manage ? 'You manage this business' : 'Everyone here sees these tasks'}`
      : view === 'today' ? `${WEEKDAYS[new Date().getDay()]}, ${new Date().getDate()} ${MONTHS_SHORT[new Date().getMonth()]} · ${counts.today} left`
        : view === 'done' ? `${history.items.length} completed${history.hasMore ? '+' : ''}`
          : activeFilter ? describeFilter(activeFilter.config, lists)
            : `${visibleIds.length} to-do${visibleIds.length === 1 ? '' : 's'}`;

  const sectionRight = (section) => {
    if (section.overdue && !business) {
      return (
        <AnimatedPressable onPress={rescheduleOverdue}>
          <Text style={styles.reschedule}>Reschedule to today</Text>
        </AnimatedPressable>
      );
    }
    if (section.day) {
      return (
        <AnimatedPressable onPress={() => setAddOpen({ ...(business ? { business_id: business.id } : {}), due_date: section.day })} hitSlop={8}>
          <Ionicons name="add" size={20} color={colors.gray[400]} />
        </AnimatedPressable>
      );
    }
    if (section.section) {
      return (
        <View style={styles.sectionActions}>
          <AnimatedPressable onPress={() => setAddOpen(section.section.business_id ? { business_id: section.section.business_id, business_section_id: section.section.id } : { list_id: currentList?.id, section_id: section.section.id })} hitSlop={8}>
            <Ionicons name="add" size={20} color={colors.gray[400]} />
          </AnimatedPressable>
          <AnimatedPressable onPress={() => setSectionMenu(section.section)} hitSlop={8} accessibilityLabel="Section options">
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.gray[400]} />
          </AnimatedPressable>
        </View>
      );
    }
    return null;
  };
  const sectionsWithRight = sections.map((s) => ({ ...s, color: s.overdue ? colors.brand[600] : undefined, right: sectionRight(s) }));

  // Links to the screens for the leaderboard, access control and the everything view (the last two only for people who may use them).
  const sidebarLinks = [
    feature('leaderboard') && { key: 'leaderboard', icon: 'trophy-outline', label: 'Leaderboard', onPress: () => navigation.navigate('Leaderboard') },
    user?.permissions?.manage_access && { key: 'access', icon: 'key-outline', label: 'Who can do what', onPress: () => navigation.navigate('Access') },
    (user?.permissions?.view_all_todos || user?.permissions?.chat_audit) && { key: 'everything', icon: 'eye-outline', label: 'Everything', onPress: () => navigation.navigate('Everything') },
  ].filter(Boolean);

  /** Three ready-made sections to start from. They are ordinary sections: rename, move or delete them. */
  const addStarterSections = async (listId) => {
    try {
      for (const name of ['To do', 'Ongoing', 'Completed']) {
        // eslint-disable-next-line no-await-in-loop
        await createSection(listId, name);
      }
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not add the sections', tone: 'error' });
    }
  };

  // Dump everything: a clear button (the Dump itself is reached from the sidebar, the More menu or the palette).
  const dumpButton = view !== 'done' ? (
    <IconButton icon="archive-outline" onPress={dumpEverything} accessibilityLabel="Dump everything. Sends all your to-dos to the Dump so you can see them fresh." />
  ) : null;
  const rouletteButton = feature('roulette') && view !== 'done' ? (
    <IconButton icon="dice-outline" onPress={() => { const ids = new Set(visibleIds); openRoulette({ candidates: todos.filter((t) => ids.has(t.id)) }); }} accessibilityLabel="Pick a task for me" />
  ) : null;

  const layoutSwitch = (canBoard || canCalendar || canTimeline) ? (
    <SlidingSegment
      style={styles.layoutSwitch}
      pillStyle={{ top: 3, bottom: 3, borderRadius: radius.md }}
      value={effectiveLayout}
      items={[
        { key: 'list', icon: 'list', label: 'List', ok: true },
        { key: 'board', icon: 'grid', label: 'Board', ok: canBoard },
        { key: 'calendar', icon: 'calendar', label: 'Calendar', ok: canCalendar },
        { key: 'timeline', icon: 'analytics', label: 'Timeline', ok: canTimeline },
      ].filter((l) => l.ok).map((l) => ({
        key: l.key,
        content: <LayoutButton icon={l.icon} label={l.label} compact={windowWidth < 1400 && effectiveLayout !== l.key} active={effectiveLayout === l.key} onPress={() => chooseLayout(l.key)} />,
      }))}
    />
  ) : null;

  // ---- parts ---------------------------------------------------------------
  const header = (
    <View style={[styles.header, short && { paddingTop: spacing.xs, paddingBottom: 0 }]}>
      {desktop && !selectMode && (
        <IconButton
          icon={sidebar.open ? 'chevron-back' : 'chevron-forward'}
          onPress={sidebar.toggle}
          accessibilityLabel={sidebar.open ? 'Hide the lists panel' : 'Show the lists panel'}
          style={{ marginRight: spacing.xs, marginLeft: -spacing.sm }}
        />
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>{selectMode ? `${selected.size} selected` : viewTitle}</Text>
        {!short && <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>}
      </View>
      {selectMode ? (
        <AnimatedPressable onPress={exitSelect} style={styles.cancelBtn}>
          <Text style={styles.cancelText}>Cancel</Text>
        </AnimatedPressable>
      ) : (
        <>
          {view === 'today' && todayItems.length > 0 && (
            <AnimatedPressable onPress={() => setProductivityOpen(true)} accessibilityLabel="Productivity">
              <ProgressRing percent={todayPercent} size={40} stroke={4} color={colors.brand[600]}>
                <Text style={styles.ringText}>{todayPercent}%</Text>
              </ProgressRing>
            </AnimatedPressable>
          )}
          {!!timer && (
            <Chip
              small
              icon="timer"
              label={`${Math.max(0, Math.floor((now - new Date(timer.started_at).getTime()) / 60000))} min`}
              active
              onPress={() => {
                if (!timer.business_id) return;
                setScope('business');
                if (bizId === timer.business_id) {
                  setBizTab('time');
                } else {
                  nextTab.current = 'time';
                  setView(`biz:${timer.business_id}`);
                }
              }}
            />
          )}
          {desktop && !inTab && layoutSwitch}
          {desktop && !inTab && rouletteButton}
          {desktop && !inTab && dumpButton}
          <IconButton icon={searching ? 'close' : 'search'} onPress={() => { setSearching((s) => !s); setSearch(''); }} accessibilityLabel="Search" />
          <IconButton icon="ellipsis-horizontal" onPress={() => setMenuOpen(true)} accessibilityLabel="More options" />
        </>
      )}
    </View>
  );

  const searchBox = searching && !selectMode ? (
    <View {...glass('card')} style={styles.searchBox}>
      <Ionicons name="search" size={16} color={colors.gray[400]} />
      <TextInput
        autoFocus
        value={search}
        onChangeText={setSearch}
        placeholder={business ? `Search ${business.name}` : 'Search to-dos, notes, people and +labels'}
        placeholderTextColor={colors.gray[400]}
        style={styles.searchInput}
      />
    </View>
  ) : null;

  const layoutRow = !desktop && !inTab && !!(layoutSwitch || rouletteButton || dumpButton);

  const mobileNav = !desktop ? (
    <View>
      {/* On a short screen the scope switch and the layout row share one line. */}
      <View style={short ? { flexDirection: 'row', alignItems: 'center' } : null}>
      {showScopeSwitch && (
        <SlidingSegment
          style={[styles.segment, short && { flex: 1, marginBottom: 0 }]}
          pillStyle={{ top: 3, bottom: 3, borderRadius: radius.md }}
          value={scope}
          items={[{ key: 'mine', label: 'My to-dos', icon: 'person-outline' }, { key: 'business', label: 'Business', icon: 'briefcase-outline' }].map((s) => ({
            key: s.key,
            style: { flex: 1 },
            content: (
              <AnimatedPressable
                style={styles.segmentBtn}
                onPress={() => {
                  setScope(s.key);
                  if (s.key === 'business' && !bizId) setView(`biz:${businesses[0].id}`);
                  if (s.key === 'mine' && bizId) setView('today');
                }}
              >
                <Ionicons name={s.icon} size={15} color={scope === s.key ? colors.brand[700] : colors.gray[500]} />
                <Text style={[styles.segmentText, scope === s.key && styles.segmentTextOn]}>{s.label}</Text>
              </AnimatedPressable>
            ),
          }))}
        />
      )}
      {short && layoutRow && (
        <View style={[styles.mobileLayout, { paddingBottom: 0, marginBottom: 0 }]}>
          {layoutSwitch}
          {rouletteButton}
          {dumpButton}
        </View>
      )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} style={styles.tabsWrap}>
        <SlideGroup style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }} pillStyle={{ borderRadius: radius.full }}>
        {scope === 'business' && hasBusiness ? (
          businesses.map((b) => (
            <ViewTab key={b.id} label={b.name} icon="briefcase-outline" count={bizCounts[b.id]} active={view === `biz:${b.id}`} onPress={() => setView(`biz:${b.id}`)} />
          ))
        ) : (
          <>
            <ViewTab label="Inbox" icon="file-tray-outline" count={counts.inbox} active={view === 'inbox'} onPress={() => setView('inbox')} />
            <ViewTab label="Today" icon="today-outline" count={counts.today} active={view === 'today'} onPress={() => setView('today')} />
            <ViewTab label="Upcoming" icon="calendar-outline" active={view === 'upcoming'} onPress={() => setView('upcoming')} />
            <ViewTab label="Assigned" icon="person-add-outline" count={counts.assigned} active={view === 'assigned'} onPress={() => setView('assigned')} />
            <ViewTab label="Shared" icon="people-outline" count={counts.shared} active={view === 'shared'} onPress={() => setView('shared')} />
            {inFilterView && (
              <ViewTab label={viewTitle} icon="funnel-outline" active onPress={() => {}} />
            )}
            <ViewTab label="Completed" icon="checkmark-done-outline" active={view === 'done'} onPress={() => setView('done')} />
            {lists.map((l) => (
              <ViewTab
                key={l.id}
                glyph={<ListGlyph list={l} size={15} color={view === `list:${l.id}` ? colors.brand[700] : colors.brand[600]} />}
                label={l.name}
                count={counts.lists[l.id]}
                active={view === `list:${l.id}`}
                onPress={() => setView(`list:${l.id}`)}
              />
            ))}
            <Chip icon="add" label="List" color={colors.gray[500]} onPress={() => setListEditor({ name: '', color: 'red', emoji: 'list' })} />
          </>
        )}
        </SlideGroup>
      </ScrollView>
      {!short && layoutRow && (
        <View style={styles.mobileLayout}>
          {layoutSwitch}
          <View style={{ flex: 1 }} />
          {rouletteButton}
          {dumpButton}
        </View>
      )}
    </View>
  ) : null;

  const boardToolbar = onBoard && business ? (
    <View style={styles.boardBar}>
      <Text style={styles.boardBarLabel}>Group by</Text>
      {BOARD_GROUPS.map((g) => (
        <Chip key={g.key} small icon={g.icon} label={g.label} active={boardGroup === g.key} onPress={() => setBoardGroup(g.key)} />
      ))}
      {business.can_manage && boardGroup === 'status' && (
        <Chip small icon="speedometer-outline" label="Limits" onPress={() => setWipOpen(true)} />
      )}
    </View>
  ) : null;

  // Inside a business: how to group the list, which saved filter or label narrows it, and the archived sections.
  const bizBar = business && !onTimeline ? (
    <View style={styles.bizBar}>
      {!onBoard && !onCalendar && (
        <View style={styles.bizRow}>
          <Text style={styles.boardBarLabel}>Group by</Text>
          <Chip small icon="calendar-outline" label="Date" active={listGroup === 'date'} onPress={() => setListGroup('date')} />
          <Chip small icon="albums-outline" label="Section" active={listGroup === 'section'} onPress={() => setListGroup('section')} />
          {listGroup === 'section' && business.can_manage && (
            <Chip small icon="add" label="Add section" onPress={() => setSectionEditor({ business_id: bizId, name: '' })} />
          )}
          {listGroup === 'section' && business.can_manage && bizSections.length === 0 && (
            <Chip small icon="sparkles-outline" label="Start with 3 sections" onPress={async () => {
              try { for (const n of ['To do', 'Ongoing', 'Completed']) await createSection(null, n, { businessId: bizId }); } catch (err) { showToast({ message: err.response?.data?.error || 'Could not add the sections', tone: 'error' }); }
            }} />
          )}
          {bizArchived.length > 0 && <Chip small icon="archive-outline" label={`Archived · ${bizArchived.length}`} active={showArchived} onPress={() => setShowArchived((v) => !v)} />}
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bizRow}>
        <Text style={styles.boardBarLabel}>Show</Text>
        <Chip small icon="apps-outline" label="All" active={!bizFilter} onPress={() => setBizFilter(null)} />
        {BUILTIN_FILTERS.slice(0, 3).map((f) => (
          <Chip key={f.id} small icon={`${f.icon}-outline`} label={f.name} active={bizFilter?.kind === 'filter' && bizFilter.key === f.id} onPress={() => setBizFilter({ kind: 'filter', key: f.id })} />
        ))}
        {filters.map((f) => (
          <Chip key={f.id} small icon="funnel-outline" label={f.name} active={bizFilter?.kind === 'filter' && String(bizFilter.key) === String(f.id)} onPress={() => setBizFilter({ kind: 'filter', key: String(f.id) })} />
        ))}
        {bizLabels.map((l) => (
          <Chip key={l.name} small icon="pricetag-outline" label={l.name} active={bizFilter?.kind === 'label' && bizFilter.key === l.name} onPress={() => setBizFilter({ kind: 'label', key: l.name })} />
        ))}
        <Chip small icon="add" label="New filter" onPress={() => setFilterEditor({ name: '', config: { ...FILTER_DEFAULT } })} />
        {bizFilter?.kind === 'filter' && !BUILTIN_FILTERS.some((b) => b.id === bizFilter.key) && (
          <Chip small icon="create-outline" label="Edit this filter" onPress={() => setFilterEditor(filters.find((x) => String(x.id) === String(bizFilter.key)) || null)} />
        )}
      </ScrollView>
    </View>
  ) : null;

  const timelineToolbar = onTimeline ? (
    <View style={styles.boardBar}>
      <Text style={styles.boardBarLabel}>Show</Text>
      {[3, 6, 12].map((w) => (
        <Chip key={w} small label={`${w} weeks`} active={weeks === w} onPress={() => setWeeks(w)} />
      ))}
      <Text style={styles.boardBarHint}>{business ? 'Everyone in the business' : 'My work'}</Text>
    </View>
  ) : null;

  const body = loading ? (
    <SkeletonList count={6} type="notification" />
  ) : onTimeline ? (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.content, { paddingBottom: 140 + insets.bottom }]}
      refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await loadGantt(); setRefreshing(false); }} />}
    >
      {timelineToolbar}
      {gantt.data
        ? <TimelineChart data={gantt.data} onOpen={(id) => { setOpenTodoId(id); setFocusId(id); }} selectedId={openTodoId} grouped={!!business} />
        : <SkeletonList count={4} type="notification" />}
    </ScrollView>
  ) : onCalendar ? (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.content, desktop && styles.contentDesktop, { paddingBottom: 140 + insets.bottom }]}
      refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <CalendarView
        todos={calendarItems}
        today={today}
        wide={windowWidth >= 700}
        selectedId={openTodoId}
        onOpen={openTodo}
        onToggle={toggleTodo}
        onAdd={(day, time) => setAddOpen({ ...(business ? { business_id: business.id } : {}), ...(currentList ? { list_id: currentList.id } : {}), due_date: day, ...(time ? { due_time: time } : {}) })}
        onReschedule={(id, patch) => {
          const t = todos.find((x) => x.id === id);
          if (!t || (patch.due_date === t.due_date && (patch.due_time === undefined || patch.due_time === t.due_time))) return;
          updateTodo(id, patch)
            .then(() => showToast({ message: `Moved to ${formatDayHeader(patch.due_date)}${patch.due_time ? ` at ${formatTime(patch.due_time)}` : ''}`, icon: 'calendar' }))
            .catch(() => {});
        }}
      />
    </ScrollView>
  ) : onBoard ? (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[styles.content, { paddingBottom: 140 + insets.bottom }]}
      refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {boardToolbar}
      <BoardView
        columns={boardColumns}
        progressOf={(t) => subtaskProgress(t, todos)}
        onOpen={openTodo}
        onToggle={toggleTodo}
        onMove={setMoveCard}
        onDrop={onBoardDrop}
        onReorder={onBoardReorder}
        selectedId={openTodoId}
        currentUserId={meId}
        onAdd={(col) => setAddOpen(business
          ? { business_id: business.id, ...(col.section ? { business_section_id: col.section.id } : {}) }
          : sectioned ? { list_id: currentList?.id, section_id: col.section ? col.section.id : undefined }
            : true)}
        onAddColumn={sectioned ? () => setSectionEditor({ list_id: currentList?.id || null, name: '' })
          : business && boardGroup === 'section' && business.can_manage ? () => setSectionEditor({ business_id: bizId, name: '' }) : undefined}
        onReorderColumns={sectioned || (business && boardGroup === 'section' && business.can_manage) ? (ids) => reorderSections(ids) : undefined}
        onStarter={sectioned && placeSections.length === 0 ? () => addStarterSections(currentList?.id || null) : undefined}
        onEditColumn={sectioned || (business && boardGroup === 'section') ? (s) => setSectionMenu(s) : undefined}
      />
    </ScrollView>
  ) : (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={[styles.content, desktop && styles.contentDesktop, { paddingBottom: 140 + insets.bottom }]}
      refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={onRefresh} />}
      keyboardShouldPersistTaps="handled"
    >
      {view === 'done' ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.doneFilters}>
            {[['all', 'All'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days']].map(([key, label]) => (
              <Chip key={key} label={label} active={doneRange.key === key} onPress={() => setDoneRange({ key })} />
            ))}
            <Chip
              icon="calendar-outline"
              label={doneRange.key === 'day' ? formatDayHeader(doneRange.day) : 'Pick a date'}
              active={doneRange.key === 'day'}
              onPress={() => setDonePicker(true)}
            />
          </ScrollView>
          <DueDatePicker
            visible={donePicker}
            onClose={() => setDonePicker(false)}
            date={doneRange.day || null}
            allowTime={false}
            onChange={({ date }) => setDoneRange(date ? { key: 'day', day: date } : { key: 'all' })}
          />
          {historyGroups.map((g) => (
            <View key={g.day}>
              <Text style={styles.dayHead}>{formatDayHeader(g.day)} · {g.items.length}</Text>
              <TodoTreeList
                sections={[{ key: `done:${g.day}`, items: g.items.filter((t) => !t.parent_id || !g.items.some((p) => p.id === t.parent_id)) }]}
                todos={treeTodos}
                listById={listById}
                collapsed={collapsed}
                onToggleCollapse={toggleCollapse}
                dragHandle={null}
                row={{
                  ...rowProps,
                  showList: true,
                  onToggle: (item) => {
                    toggleTodo(item);
                    setHistory((h) => ({ ...h, items: h.items.filter((x) => x.id !== item.id) }));
                  },
                }}
                hideDone={false}
              />
            </View>
          ))}
          {!history.items.length && !history.loading && (
            <EmptyHero icon="checkmark-done" title={doneRange.key === 'all' ? 'Nothing completed yet' : 'Nothing completed on this date'} message={doneRange.key === 'all' ? 'Finished to-dos show up here, newest first.' : 'Pick another date or choose All.'} />
          )}
          {history.hasMore && (
            <AnimatedPressable style={styles.loadMore} onPress={() => loadHistory(false)} disabled={history.loading}>
              <Text style={styles.loadMoreText}>{history.loading ? 'Loading' : 'Load older'}</Text>
            </AnimatedPressable>
          )}
        </View>
      ) : (
        <>
          {view === 'assigned' && !onBoard && !onCalendar && !onTimeline && (
            <View style={styles.assignedTabs}>
              {[{ key: 'toMe', label: 'Assigned to Me', n: assignedCounts.toMe }, { key: 'byMe', label: 'Assigned by Me', n: assignedCounts.byMe }].map((tab) => {
                const active = assignedTab === tab.key;
                return (
                  <AnimatedPressable key={tab.key} onPress={() => setAssignedTab(tab.key)} style={[styles.assignedTab, active && styles.assignedTabActive]}>
                    <Text style={[styles.assignedTabText, active && styles.assignedTabTextActive]} numberOfLines={1}>{tab.label} ({tab.n})</Text>
                  </AnimatedPressable>
                );
              })}
            </View>
          )}
          <View ref={listAreaRef}>
            <TodoTreeList
              sections={sectionsWithRight}
              todos={treeTodos}
              listById={listById}
              collapsed={collapsed}
              onToggleCollapse={toggleCollapse}
              dragHandle={dragHandle}
              row={rowProps}
            />
          </View>

          {allEmpty && !business && <EmptyHero {...emptyState} action={emptyAction} />}
          {allEmpty && !!business && sections.every((s) => s.key === 'd:' + today || s.items.length === 0) && <EmptyHero {...emptyState} action={emptyAction} />}

          {sectioned && !search && (
            <AnimatedPressable style={styles.addSection} onPress={() => setSectionEditor({ list_id: currentList?.id || null, name: '' })}>
              <Ionicons name="add" size={18} color={colors.brand[600]} />
              <Text style={styles.addSectionText}>Add section</Text>
            </AnimatedPressable>
          )}
          {sectioned && !search && placeSections.length === 0 && (
            <AnimatedPressable style={styles.addSection} onPress={() => addStarterSections(currentList?.id || null)}>
              <Ionicons name="sparkles-outline" size={18} color={colors.brand[600]} />
              <Text style={styles.addSectionText}>Start with To do, Ongoing, Completed</Text>
            </AnimatedPressable>
          )}
          {sectioned && !search && archivedSections.length > 0 && (
            <AnimatedPressable style={styles.doneToggle} onPress={() => setShowArchived((v) => !v)}>
              <Ionicons name={showArchived ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.gray[500]} />
              <Text style={styles.doneToggleText}>Archived sections · {archivedSections.length}</Text>
            </AnimatedPressable>
          )}

          {doneItems.length > 0 && (
            <View style={{ marginTop: spacing.lg }}>
              <AnimatedPressable style={styles.doneToggle} onPress={() => setShowDone((v) => !v)}>
                <Ionicons name={showDone ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.gray[500]} />
                <Text style={styles.doneToggleText}>{business ? 'Finished earlier' : 'Completed'} · {doneItems.length}</Text>
              </AnimatedPressable>
              {showDone && (
                <TodoTreeList
                  sections={[{ key: 'done', items: doneItems.filter((t) => !t.parent_id || !doneItems.some((p) => p.id === t.parent_id)) }]}
                  todos={treeTodos}
                  listById={listById}
                  collapsed={collapsed}
                  onToggleCollapse={toggleCollapse}
                  dragHandle={null}
                  row={rowProps}
                />
              )}
            </View>
          )}
        </>
      )}

    </ScrollView>
  );

  // ---- the business workspace ---------------------------------------------------
  const showSprintBoard = (sprint) => {
    setBizTab('work');
    setLayout('board');
    setBoardGroup('status');
    setBizFilter({ kind: 'sprint', key: sprint.id });
  };
  const showEpicTasks = (epic) => { setBizTab('work'); setBizFilter({ kind: 'epic', key: epic.id, label: epic.name }); };
  const showReleaseTasks = (release) => { setBizTab('work'); setBizFilter({ kind: 'release', key: release.id, label: release.name }); };
  const extraFilter = bizFilter && bizFilter.kind !== 'sprint' ? {
    label: bizFilter.kind === 'epic' ? `Epic: ${bizFilter.label || 'selected'}`
      : bizFilter.kind === 'release' ? `Release: ${bizFilter.label || 'selected'}`
        : bizFilter.kind === 'label' ? `+${bizFilter.key}` : 'Filtered',
    onClear: () => setBizFilter(null),
  } : null;
  let tabBody = null;
  if (inTab) {
    tabBody = bizTab === 'sprint' ? <SprintTab business={business} onShowBoard={showSprintBoard} />
      : bizTab === 'epics' ? <EpicsTab business={business} onShowTasks={showEpicTasks} />
        : bizTab === 'releases' ? <ReleasesTab business={business} onShowTasks={showReleaseTasks} />
          : bizTab === 'time' ? <TimeTab business={business} onPendingChange={setPendingTime} />
            : <ReportsTab business={business} />;
  }

  const main = (
    <View style={[styles.main, !desktop && { paddingTop: insets.top }]}>
      {header}
      {searchBox}
      {mobileNav}
      {business && !selectMode && <BizTabs value={bizTab} onChange={setBizTab} badges={{ time: pendingTime }} />}
      {business && !inTab && (
        <SprintStrip
          list={sprintList.data}
          filter={bizFilter}
          onFilter={setBizFilter}
          onOpenSprint={() => setBizTab('sprint')}
          filtersOpen={bizBarOpen}
          onToggleFilters={() => setBizBarOpen((v) => !v)}
          extra={extraFilter}
        />
      )}
      {bizBarOpen && !inTab && bizBar}
      {inTab ? <Reveal key={bizTab} dir={1}>{tabBody}</Reveal> : <Reveal key={`${effectiveLayout}:${view}`} dir={layoutDir}>{body}</Reveal>}
      {view !== 'done' && !selectMode && !inTab && effectiveLayout !== 'timeline' && (
        <View pointerEvents="box-none" style={[styles.composer, { bottom: desktop ? 20 : 12 }]}>
          <InlineQuickAdd
            ref={inlineAddRef}
            defaults={quickAddDefaults}
            lists={lists}
            hidden={capsuleHidden}
            onMore={() => setAddOpen(true)}
            onExpand={({ rect, text, files }) => { setAddOrigin(rect); setAddText(text || ''); setAddFiles(files?.length ? files : null); setAddOpen(true); }}
          />
        </View>
      )}
      {selectMode ? (
        <BulkBar
          count={selected.size}
          onComplete={bulk.complete}
          onDate={() => setBulkSheet('date')}
          onPriority={() => setBulkSheet('priority')}
          onPlan={business?.can_manage ? () => setPlanIds([...selected]) : undefined}
          onMove={() => setBulkSheet('move')}
          onDuplicate={bulk.duplicate}
          onDelete={bulk.remove}
        />
      ) : null}
    </View>
  );

  const detailOpen = !!openTodoId && todos.some((t) => t.id === openTodoId);
  // A wide detail pane needs the room: the lists panel steps aside (without forgetting the person's choice).
  const sidebarSqueezed = false; // the task opens in a window over the screen, so the panel keeps its room
  const { setHidden: setSidebarSqueezed } = sidebar;
  useEffect(() => { setSidebarSqueezed(sidebarSqueezed); }, [sidebarSqueezed, setSidebarSqueezed]);

  return (
    <View style={[styles.container, desktop && styles.containerDesktop]}>
      {desktop && (
        <Panel p={sidebar.p} width={252}>
        <WorkSidebar
          view={view}
          onView={(v) => { setView(v); setScope(v.startsWith('biz:') ? 'business' : 'mine'); }}
          counts={counts}
          lists={lists}
          filters={filters}
          labels={labels}
          businesses={businesses}
          bizCounts={bizCounts}
          canMonitor={!!user?.can_monitor}
          onAdd={() => setAddOpen(true)}
          onNewList={() => setListEditor({ name: '', color: 'red', emoji: 'list' })}
          onMonitor={() => navigation.navigate('TeamMonitor')}
          onDump={dumpEverything}
          onOpenDump={() => navigation.navigate('Dump')}
          dumpCount={dump.filter((t) => !t.parent_id).length}
          onFilters={() => setFiltersOpen(true)}
          simple={simpleView}
          favorites={favorites}
          onItemMenu={(kind, item) => setItemMenu({ kind, item })}
          extraLinks={sidebarLinks}
        />
        </Panel>
      )}
      {main}

      <QuickAddSheet
        visible={!!addOpen}
        onClose={() => setAddOpen(false)}
        origin={addOrigin}
        getOrigin={addOrigin ? (cb) => inlineAddRef.current?.measure?.(cb) : undefined}
        initialText={addText}
        initialFiles={addFiles}
        onMorphStart={() => setCapsuleHidden(true)}
        onClosed={() => { setCapsuleHidden(false); setAddOrigin(null); setAddText(''); setAddFiles(null); }}
        defaults={typeof addOpen === 'object' ? { ...quickAddDefaults, ...addOpen } : quickAddDefaults}
      />
      <TodoDetailSheet todoId={openTodoId} onClose={() => setOpenTodoId(null)} />
      {!!business && (
        <>
          <PlanSheet
            visible={!!planIds}
            onClose={() => setPlanIds(null)}
            businessId={bizId}
            ids={planIds || []}
            current={null}
            onDone={() => { exitSelect(); sprintList.reload(); }}
          />
          <WipSheet visible={wipOpen} onClose={() => setWipOpen(false)} businessId={bizId} limits={ws.data?.wip_limits} onSaved={ws.apply} />
        </>
      )}
      <ShareToChatSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        heading={`Share “${viewTitle}”`}
        subheading={`${shareVisibleIds.length} item${shareVisibleIds.length === 1 ? '' : 's'} as a checklist card`}
        onSend={({ conversationIds, note }) => shareTodos({ conversationIds, todoIds: shareVisibleIds, title: viewTitle, note })}
      />
      <PickerSheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={viewTitle} options={menuOptions} onPick={onMenu} />
      <FiltersSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        onPick={(v) => { setView(v); setScope('mine'); setFiltersOpen(false); }}
        onEdit={(f) => { setFiltersOpen(false); setFilterEditor(f); }}
      />
      <FilterEditorSheet
        value={filterEditor}
        onClose={() => setFilterEditor(null)}
        onSave={async (data) => {
          try {
            const saved = await saveFilter(data);
            setFilterEditor(null);
            if (business) setBizFilter({ kind: 'filter', key: String(saved.id) });
            else setView(`filter:${saved.id}`);
          } catch (err) {
            showToast({ message: err.response?.data?.error || 'Could not save the filter', tone: 'error' });
          }
        }}
        onDelete={async (data) => {
          const ok = await confirmDialog({ title: `Delete “${data.name}”?`, confirmLabel: 'Delete', destructive: true });
          if (!ok) return;
          await deleteFilter(data.id);
          setFilterEditor(null);
          if (bizFilter?.kind === 'filter' && String(bizFilter.key) === String(data.id)) setBizFilter(null);
          if (view === `filter:${data.id}`) setView('today');
        }}
      />
      <ItemMenu
        menu={itemMenu}
        onClose={() => setItemMenu(null)}
        view={view}
        setView={(v) => { setView(v); setScope('mine'); }}
        onEditList={(l) => setListEditor({ ...l })}
        onEditFilter={(f) => setFilterEditor(f)}
      />
      <ProductivitySheet visible={productivityOpen} onClose={() => setProductivityOpen(false)} />
      <SectionEditorSheet
        value={sectionEditor}
        onClose={() => setSectionEditor(null)}
        onSave={async (data) => {
          try {
            if (data.id) await updateSection(data.id, { name: data.name, description: data.description });
            else await createSection(data.list_id || null, data.name, { description: data.description, position: data.position, businessId: data.business_id });
            setSectionEditor(null);
          } catch (err) {
            showToast({ message: err.response?.data?.error || 'Could not save the section', tone: 'error' });
          }
        }}
      />
      <SectionMenu
        section={sectionMenu}
        siblings={sectionMenu?.business_id ? bizSections : placeSections}
        items={sectionMenu && !sectionMenu.business_id ? personal.filter((t) => t.section_id === sectionMenu.id && !t.parent_id && !t.is_done && !t.business_id) : []}
        onEdit={(sec) => { setSectionMenu(null); setSectionEditor({ ...sec }); }}
        onAddTodo={(sec) => { setSectionMenu(null); setAddOpen(sec.business_id ? { business_id: sec.business_id, business_section_id: sec.id } : { list_id: currentList?.id, section_id: sec.id }); }}
        onClose={() => setSectionMenu(null)}
      />
      <DueDatePicker
        visible={bulkSheet === 'date'}
        onClose={() => setBulkSheet(null)}
        onChange={({ date, time }) => bulk.patch({ due_date: date, due_time: time }, date ? 'Date updated' : 'Date cleared')}
      />
      <PickerSheet
        visible={bulkSheet === 'priority'}
        onClose={() => setBulkSheet(null)}
        title="Set priority"
        options={[1, 2, 3, 4].map((p) => ({ key: p, label: PRIORITY[p].label, icon: 'flag' }))}
        onPick={(p) => bulk.patch({ priority: p }, `Priority set to P${p}`)}
      />
      <PickerSheet
        visible={bulkSheet === 'move'}
        onClose={() => setBulkSheet(null)}
        title="Move to"
        options={moveOptions}
        onPick={(key) => bulk.patch({ list_id: key === 'inbox' ? null : key }, 'Moved')}
      />
      <PickerSheet
        visible={!!moveCard}
        onClose={() => setMoveCard(null)}
        title="Move to"
        options={boardColumns.map((c) => ({ key: c.key, label: c.title, icon: c.icon || 'albums-outline' }))}
        onPick={(key) => moveCard && onBoardDrop(moveCard.id, String(key), [])}
      />
      <PickerSheet
        visible={!!priorityFor}
        onClose={() => setPriorityFor(null)}
        title="Priority"
        options={[1, 2, 3, 4].map((p) => ({ key: p, label: PRIORITY[p].label, icon: 'flag' }))}
        onPick={(p) => priorityFor && updateTodo(priorityFor.id, { priority: p })}
      />
      <PromptSheet
        value={deletePrompt}
        onClose={() => setDeletePrompt(null)}
        onSubmit={async (reason) => {
          const target = deletePrompt?.todo;
          setDeletePrompt(null);
          if (!target) return;
          try {
            await requestDelete(target.id, reason);
            showToast({ message: 'Request sent up the chain', tone: 'success' });
          } catch (err) {
            showToast({ message: err.response?.data?.error || 'Could not send the request', tone: 'error' });
          }
        }}
      />
      <ListEditor
        value={listEditor}
        onClose={() => setListEditor(null)}
        onSave={async (data) => {
          try {
            if (data.id) await updateList(data.id, data);
            else {
              const created = await createList(data);
              setView(`list:${created.id}`);
              setScope('mine');
            }
            setListEditor(null);
          } catch (err) {
            showToast({ message: err.response?.data?.error || 'Could not save the list', tone: 'error' });
          }
        }}
        onDelete={async (data) => {
          const ok = await confirmDialog({
            title: `Delete “${data.name}”?`,
            message: 'Its to-dos move to your Inbox.',
            confirmLabel: 'Delete',
            destructive: true,
          });
          if (!ok) return;
          await deleteList(data.id);
          setListEditor(null);
          setView('inbox');
        }}
      />
    </View>
  );
}

function LayoutButton({ icon, label, active, onPress, compact }) {
  const colors = useColors();
  return (
    <AnimatedPressable
      onPress={onPress}
      water
      accessibilityLabel={`${label} layout`}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md,
      }}
    >
      <Ionicons name={`${icon}${active ? '' : '-outline'}`} size={15} color={active ? colors.brand[700] : colors.gray[500]} />
      {!compact && <Text style={{ fontSize: fontSize.sm, fontWeight: '600', color: active ? colors.brand[700] : colors.gray[500] }}>{label}</Text>}
    </AnimatedPressable>
  );
}

function ViewTab({ label, icon, glyph, count, active, onPress }) {
  const colors = useColors();
  return (
    <SlideItem active={active}>
    <AnimatedPressable
      onPress={onPress}
      water
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 13,
        paddingVertical: 8,
        borderRadius: radius.full,
      }}
    >
      {glyph || (icon && <Ionicons name={icon} size={15} color={active ? colors.brand[700] : colors.brand[600]} />)}
      <Text style={{ fontSize: fontSize.sm, fontWeight: active ? '700' : '600', color: active ? colors.brand[700] : colors.gray[700], maxWidth: 140 }} numberOfLines={1}>{label}</Text>
      {count > 0 && (
        <Text style={{ fontSize: 11, fontWeight: '700', color: active ? colors.brand[600] : colors.gray[400] }}>{count}</Text>
      )}
    </AnimatedPressable>
    </SlideItem>
  );
}

function ListEditor({ value, onClose, onSave, onDelete }) {
  const colors = useColors();
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (value) setDraft(value); }, [value]);
  if (!draft) return <BottomSheet visible={false} onClose={onClose}>{null}</BottomSheet>;
  const icon = LIST_ICONS.includes(draft.emoji) ? draft.emoji : 'list';
  return (
    <BottomSheet visible={!!value} onClose={onClose} maxHeight={520} avoidKeyboard>
      <View style={{ paddingHorizontal: spacing.sm }}>
        <Text style={{ fontSize: fontSize.lg, fontWeight: '700', color: colors.gray[900], marginBottom: spacing.md }}>
          {draft.id ? 'Edit list' : 'New list'}
        </Text>
        <TextInput
          autoFocus={!draft.id}
          value={draft.name}
          onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
          placeholder="List name, e.g. Site visits"
          placeholderTextColor={colors.gray[400]}
          style={{
            backgroundColor: colors.gray[100], borderRadius: radius.lg, paddingHorizontal: spacing.md,
            paddingVertical: 12, fontSize: fontSize.md, color: colors.gray[900], outlineStyle: 'none',
          }}
        />
        <Text style={{ fontSize: fontSize.xs, fontWeight: '700', color: colors.gray[500], marginTop: spacing.lg, marginBottom: spacing.sm }}>ICON</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {LIST_ICONS.map((key) => (
            <AnimatedPressable
              key={key}
              onPress={() => setDraft((d) => ({ ...d, emoji: key }))}
              style={{
                width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
                backgroundColor: icon === key ? colors.brand[100] : colors.gray[100],
                borderWidth: icon === key ? 2 : 0, borderColor: colors.brand[500],
              }}
            >
              <Ionicons name={key} size={20} color={icon === key ? colors.brand[700] : colors.gray[600]} />
            </AnimatedPressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl, marginBottom: spacing.md }}>
          {draft.id && (
            <AnimatedPressable
              onPress={() => onDelete(draft)}
              style={{ paddingVertical: 12, paddingHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.red[50] }}
            >
              <Ionicons name="trash-outline" size={20} color={colors.red[600]} />
            </AnimatedPressable>
          )}
          <AnimatedPressable
            disabled={!draft.name?.trim()}
            onPress={() => onSave({ ...draft, emoji: icon, name: draft.name.trim() })}
            style={{
              flex: 1, paddingVertical: 12, borderRadius: radius.lg, alignItems: 'center',
              backgroundColor: colors.brand[600], opacity: draft.name?.trim() ? 1 : 0.4,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: fontSize.base }}>{draft.id ? 'Save' : 'Create list'}</Text>
          </AnimatedPressable>
        </View>
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.page },
  containerDesktop: { flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  composer: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  title: { fontSize: fontSize.xxxl, fontWeight: '800', color: colors.gray[900], letterSpacing: -0.6 },
  subtitle: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 2 },
  ringText: { fontSize: 10, fontWeight: '800', color: colors.gray[700] },
  cancelBtn: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  cancelText: { fontSize: fontSize.base, fontWeight: '700', color: colors.brand[600] },
  layoutSwitch: {
    flexDirection: 'row', alignItems: 'center', gap: 2, padding: 3, borderRadius: radius.md, backgroundColor: colors.gray[100], marginRight: spacing.sm,
  },
  mobileLayout: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.gray[200],
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' },
  segment: {
    flexDirection: 'row', gap: 4, marginHorizontal: spacing.lg, marginTop: spacing.md, padding: 3, borderRadius: radius.lg, backgroundColor: colors.gray[100],
  },
  segmentBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: radius.md },
  segmentText: { fontSize: fontSize.base, fontWeight: '600', color: colors.gray[500] },
  segmentTextOn: { color: colors.brand[700], fontWeight: '700' },
  tabsWrap: { flexGrow: 0 },
  tabs: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, alignItems: 'center' },
  content: { paddingHorizontal: spacing.lg },
  contentDesktop: { paddingHorizontal: spacing.xl, paddingTop: spacing.md },
  bizBar: { paddingHorizontal: spacing.lg, gap: 4, paddingBottom: spacing.xs },
  bizRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap', paddingVertical: 3 },
  boardBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, flexWrap: 'wrap' },
  boardBarLabel: { fontSize: fontSize.sm, fontWeight: '600', color: colors.gray[500] },
  boardBarHint: { fontSize: fontSize.sm, color: colors.gray[400], marginLeft: spacing.sm },
  dayHead: { fontSize: fontSize.base, fontWeight: '700', color: colors.gray[800], paddingTop: spacing.lg, paddingBottom: spacing.sm },
  reschedule: { fontSize: fontSize.sm, fontWeight: '700', color: colors.brand[600] },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  addSection: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  addSectionText: { color: colors.brand[600], fontWeight: '600', fontSize: fontSize.sm },
  assignedTabs: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm, flexWrap: 'wrap' },
  assignedTab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.gray[100] },
  assignedTabActive: { backgroundColor: colors.brand[100] },
  assignedTabText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.gray[700] },
  assignedTabTextActive: { fontWeight: '700', color: colors.brand[700] },
  doneToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: spacing.sm },
  doneToggleText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[500] },
  doneFilters: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm },
  loadMore: { alignItems: 'center', paddingVertical: spacing.lg },
  loadMoreText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.brand[600] },
  dragHandle: { paddingTop: 2, paddingRight: 2, cursor: 'grab' },
  tip: { fontSize: fontSize.xs, color: colors.gray[400], textAlign: 'center', marginTop: spacing.xxl },
  detailPane: {
    width: 460, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.gray[200], backgroundColor: colors.white,
  },
});
