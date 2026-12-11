import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOwner, ownerIds } from '../utils/owners';
import { openTab } from '../navigation/navigationRef';
import { View, Text, TextInput, Pressable, ActivityIndicator, ScrollView, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, BRAND } from '../theme/theme';
import { glass } from '../theme/glass';
import useIsDesktop from '../hooks/useBreakpoint';
import useBoard from '../hooks/useBoard';
import useBoards from '../hooks/useBoards';
import BoardsSidebar from '../components/board/BoardsSidebar';
import { getNoGroupName, setNoGroupName } from '../utils/noGroupName';
import { useCatalog, refreshBoards } from '../hooks/useBoards';
import useDirectory from '../hooks/useDirectory';
import { useTodos } from '../context/TodoContext';
import BoardTable, { anchorOf } from '../components/board/BoardTable';
import BoardKanban from '../components/board/BoardKanban';
import { BoardCalendar, BoardTimeline, BoardWorkload, BoardSummary } from '../components/board/BoardViews';
import BoardProcess from '../components/board/BoardProcess';
import TimeboxPanel from '../components/timebox/TimeboxPanel';
import DayReportLauncher from '../components/timebox/DayReportLauncher';
import Modal from '../components/Modal';
import WorkflowsScreen from './WorkflowsScreen';
import { todayYmd, addDays } from '../utils/dates';
import CellEditorHost from '../components/board/CellEditorHost';
import Popover from '../components/board/Popover';
import { TextEditor, BoardMeta } from '../components/board/Cells';
import { useAuth } from '../context/AuthContext';
import { AddColumnMenu, ColumnMenu, GroupMenu, BoardMoreMenu } from '../components/board/BoardMenus';
import BoardDashboard from '../components/board/BoardDashboard';
import BoardAutomate from '../components/board/BoardAutomate';
import MeetingSection from '../components/googleMeet/MeetingSection';
import BoardImport from '../components/board/BoardImport';
import { cellText, itemWordOf, statusLabelOf, valueKeysOf, filterOptions, passesColumnFilters, cellValue, finishedRange, finishedDay } from '../components/board/model';
import { ruleMatches } from '../components/board/BoardToolbar';
import { formatDue } from '../utils/dates';
import BoardTabs from '../components/board/BoardTabs';
import { useGroupFilters } from '../components/board/groupFilterStore';
import BoardToolbar from '../components/board/BoardToolbar';
import TodoDetailSheet from '../components/todos/TodoDetailSheet';
import BoardItemSheet from '../components/board/BoardItemSheet';
import MonitorTodoSheet from '../components/todos/MonitorTodoSheet';
import useShortcuts from '../hooks/useShortcuts';
import { showToast, confirmDialog, openQuickAdd } from '../utils/events';
import api from '../api/client';
import { toCsv, downloadText } from '../utils/csv';
import { looksLikeCells, toTsv } from '../utils/sheet';

// The views a board can show (F-VIW-00 .. F-VIW-13). Map, form and gallery come with their own steps.
const VIEW_KINDS = [
  ['table', 'Main table', 'grid-outline'], ['kanban', 'Kanban', 'albums-outline'], ['calendar', 'Calendar', 'calendar-outline'],
  ['timeline', 'Timeline', 'git-commit-outline'], ['gantt', 'Gantt', 'git-network-outline'], ['chart', 'Chart', 'bar-chart-outline'],
  ['workload', 'Workload', 'people-outline'], ['summary', 'Summary', 'list-outline'], ['activity', 'Activity', 'pulse-outline'],
  ['dashboard', 'Dashboard', 'speedometer-outline'],
];
const DRAWN_VIEWS = new Set(VIEW_KINDS.map((v) => v[0]));
const VIEW_ICONS = { ...Object.fromEntries(VIEW_KINDS.map(([k, , i]) => [k, i])), timebox: 'hourglass-outline' };

// Quick filters, saved with the view (F-FLT-04).
function applyQuick(items, f, meId) {
  if (!f) return items;
  const range = finishedRange(f.done);
  const today = todayYmd();
  const week = addDays(today, 7);
  const due = (t) => t.due_date || t.deadline_date;
  const others = (t) => (t.members || []).some((m) => m.id !== meId);
  // Assigned to me: someone else gave it to me. Assigned by me: I gave it to someone else (or to several people).
  const assignOk = (t) => !f.assign
    || (f.assign === 'declined' ? !!t.declined_at && t.declined_giver === meId
      : f.assign === 'to_me' ? isOwner(t, meId) && t.assigned_by_id !== meId
      : t.assigned_by_id === meId && (ownerIds(t).some((id) => id !== meId) || (t.assignee_id ? t.assignee_id !== meId : others(t))));
  const keep = (t) => (!f.mine || isOwner(t, meId) || (t.members || []).some((m) => m.id === meId))
    && (!f.people?.length || f.people.includes(t.assignee_id) || ownerIds(t).some((id) => f.people.includes(id)) || (t.members || []).some((m) => f.people.includes(m.id)))
    && (!f.overdue || (!t.is_done && due(t) && due(t) < today))
    && (!f.week || (due(t) && due(t) >= today && due(t) <= week))
    && (range || !f.hide_done || !t.is_done);
  if (range || f.assign) {
    // Finished between two days and / or assigned to or by me, at any depth: a sub-task that matches shows even when
    // its task does not, under that task (and the tasks above it), without the steps that do not match.
    const hit = new Set(items.filter((t) => keep(t) && assignOk(t) && (!range || (finishedDay(t) && finishedDay(t) >= range.from && finishedDay(t) <= range.to))).map((t) => t.id));
    const byId = new Map(items.map((t) => [t.id, t]));
    const show = new Set(hit);
    for (const id of hit) for (let p = byId.get(id)?.parent_id; p && byId.has(p) && !show.has(p); p = byId.get(p).parent_id) show.add(p);
    return items.filter((t) => show.has(t.id));
  }
  const ok = new Set(items.filter(keep).map((t) => t.id));
  // Sub-items stay with a parent that is shown.
  return items.filter((t) => ok.has(t.id) || (t.parent_id && ok.has(t.parent_id)));
}

/**
 * One board (MONDAY_FEATURE_SPEC.md F-BRD-02, F-VIW-01, F-VIW-02). Desktop draws the main table (or Kanban);
 * a phone draws its own card layout. Cells edit in place; the item window is the existing TodoDetailSheet.
 */
export function BoardView({ boardId, isTab, onSelect, onTogglePanel, panelOpen, ask, monitor = null }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  // Header buttons keep their words only where the board name still has room; below that they are icons.
  const roomy = useWindowDimensions().width >= 1360 && desktop;
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const catalog = useCatalog();
  const { people } = useDirectory();
  const { todos } = useTodos();
  // `monitor` = { personId, name }: a manager looking at one person's whole list. Read-only: no adding, importing,
  // automating or deleting; a click on a task opens the manager's window (comment, change dates / reminder / priority).
  const board = useBoard(boardId, { monitorPersonId: monitor?.personId || null });
  const { data } = board;
  const { user } = useAuth();

  const [viewId, setViewId] = useState(ask?.view === 'timebox' ? '__timebox' : null);
  // Asked to show the Timebox tab (a notification, "Plan my day", the shortcut).
  useEffect(() => { if (ask?.view === 'timebox') setViewId('__timebox'); }, [ask?.view, ask?.ts]);
  const [search, setSearch] = useState('');
  const [searchCols, setSearchCols] = useState(null); // null = every column
  const [nameEditId, setNameEditId] = useState(null); // the task whose name is open for typing
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [focus, setFocus] = useState(null);
  const [editing, setEditing] = useState(null);
  const [menu, setMenu] = useState(null); // { type: 'addColumn' | 'column' | 'group' | 'rename' | 'newItem' | 'newGroup', anchor, ... }
  const [openTodoId, setOpenTodoId] = useState(null);
  const [automate, setAutomate] = useState(false);
  const [workflows, setWorkflows] = useState(false);
  const [meetings, setMeetings] = useState(false); // the project's Google Meet meetings
  useShortcuts({ 'todo.quickAdd': () => openQuickAdd() }, !monitor);
  const [importing, setImporting] = useState(false); // true, or { text, groupId } when cells were pasted on the board
  // What the person set on each tab (sort, hidden columns, group by, filters). Shown at once; saved with the
  // tab when they may change it, otherwise it lasts until they leave.
  const [localVs, setLocalVs] = useState({});
  // Each group's own filter (the funnel beside its name), kept per person, board and group on this device.
  const groupFilters = useGroupFilters(user?.id, monitor ? `p${monitor.personId}` : boardId);
  // The ungrouped bucket ("No group") can be renamed too; the name is kept on this device for this board.
  const [noGroupName, setNoGroupNameState] = useState(() => (monitor ? 'Personal' : getNoGroupName(boardId)));
  const renameNoGroup = useCallback((name) => { setNoGroupName(boardId, name); setNoGroupNameState(getNoGroupName(boardId)); }, [boardId]);

  // Ctrl+Z puts back the last cell change; inside a text box the box keeps its own undo.
  useShortcuts({
    'board.undo': () => {
      const tag = typeof document !== 'undefined' ? document.activeElement?.tagName : null;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return false;
      board.undo();
      return true;
    },
  }, desktop && !!data);

  /** The board as a spreadsheet: every item the viewer sees, each column as text. */
  const exportCsv = useCallback(() => {
    if (!data) return;
    const groupName = new Map(data.groups.map((g) => [g.id, g.name]));
    const byId = new Map(data.items.map((t) => [t.id, t]));
    const rows = [['Name', 'Group', 'Subtask of', ...data.columns.map((c) => c.title)]];
    for (const t of data.items) {
      rows.push([t.title, groupName.get(t.business_section_id) || '', t.parent_id ? byId.get(t.parent_id)?.title || '' : '',
        ...data.columns.map((c) => cellText(t, c, data.values, people))]);
    }
    downloadText(`${data.board.name.replace(/[^\w\- ]+/g, '').trim() || 'board'} ${todayYmd()}.csv`, toCsv(rows));
  }, [data, people]);

  /** Ticked rows as cells Excel / Sheets paste straight in: a header row, then one row per task. */
  const rowsAsCells = useCallback((rows) => {
    if (!data) return '';
    const groupName = new Map(data.groups.map((g) => [g.id, g.name]));
    const cols = data.columns.filter((c) => !c.archived_at);
    return toTsv([
      ['Name', 'Group', ...cols.map((c) => c.title)],
      ...rows.map((t) => [t.title, groupName.get(t.business_section_id) || '', ...cols.map((c) => cellText(t, c, data.values, people))]),
    ]);
  }, [data, people]);

  // Cells copied from Excel / Google Sheets and pasted anywhere on the board (not into a text box) open the
  // import with them, into the group of the row that has the focus.
  useEffect(() => {
    if (typeof document === 'undefined' || !data?.access?.add) return undefined;
    const onPaste = (e) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (importing || openTodoId || editing) return;
      const text = e.clipboardData?.getData('text/plain') || '';
      if (!looksLikeCells(text)) return;
      e.preventDefault();
      const it = focus?.itemId ? data.items.find((t) => t.id === focus.itemId) : null;
      setImporting({ text, groupId: it?.business_section_id || null });
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [data, importing, openTodoId, editing, focus]);

  // Timebox is the same tasks as one day, hour by hour. It needs no stored view, so every board has it, after the others.
  const views = useMemo(() => [...(data?.views || []).filter((v) => DRAWN_VIEWS.has(v.kind)), ...(monitor ? [] : [{ id: '__timebox', kind: 'timebox', name: 'Timebox', synthetic: true }])], [data, monitor]);
  const view = views.find((v) => v.id === viewId) || views.find((v) => !v.synthetic) || views[0] || { id: 0, kind: 'table', name: 'Main table', settings: {}, synthetic: true }; // a person's board has no Timebox tab, so before it loads there may be none
  const word = itemWordOf(data);
  const canSaveView = !!view.id && !!(view.owner_id || data?.access?.manage);

  const vs = useMemo(() => {
    const st = { ...(view.settings || {}), ...(localVs[view.id] || {}) };
    return {
      filters: st.filters || {},
      people: st.filters?.people || [],
      sort: st.sort?.column_id ? st.sort : null,
      hidden: st.hidden_columns || [],
      group_by: st.group_by || null,
      group_dir: st.group_dir || 'asc',
      pinned: st.pinned || 0,
      header_height: st.header_height || 'single',
      item_height: st.item_height || 'normal',
      color_rules: st.color_rules || [],
      defaults: st.defaults || {},
    };
  }, [view, localVs]);

  const changeVs = useCallback((patch) => {
    const set = {};
    if ('filters' in patch) set.filters = { ...patch.filters, people: vs.people };
    if ('people' in patch) set.filters = { ...vs.filters, people: patch.people };
    if ('sort' in patch) set.sort = patch.sort || {};
    if ('hidden' in patch) set.hidden_columns = patch.hidden;
    if ('group_by' in patch) set.group_by = patch.group_by || '';
    for (const k of ['group_dir', 'pinned', 'header_height', 'item_height', 'color_rules', 'defaults']) if (k in patch) set[k] = patch[k];
    setLocalVs((cur) => ({ ...cur, [view.id]: { ...(cur[view.id] || {}), ...set } }));
    if (canSaveView) board.updateView(view, { settings: set });
  }, [view, vs, canSaveView, board]);

  const filters = vs.filters;
  const items = useMemo(() => {
    if (!data) return [];
    // The work I handed to someone else (kept apart by the server) only joins in under "Assigned by me".
    let base = applyQuick((filters.assign === 'by_me' || filters.assign === 'declined') && data.handed?.length ? [...data.items, ...data.handed] : data.items, filters, user?.id);
    if (Object.values(filters.cols || {}).some((a) => a?.length)) {
      const ok = new Set(base.filter((t) => !t.parent_id && passesColumnFilters(t, data.columns, data.values, people, filters.cols)).map((t) => t.id));
      base = base.filter((t) => ok.has(t.id) || (t.parent_id && ok.has(t.parent_id)));
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const cols = searchCols ? data.columns.filter((c) => searchCols.includes(c.id)) : data.columns;
      const nameOn = !searchCols || searchCols.includes('name');
      const hit = new Set(base.filter((t) => (nameOn && t.title.toLowerCase().includes(q)) || cols.some((c) => cellText(t, c, data.values, people).toLowerCase().includes(q))).map((t) => t.id));
      base = base.filter((t) => hit.has(t.id) || (t.parent_id && hit.has(t.parent_id)) || base.some((c) => c.parent_id === t.id && hit.has(c.id)));
    }
    const col = vs.sort && (vs.sort.column_id === 'name' ? 'name' : data.columns.find((c) => c.id === vs.sort.column_id));
    if (col) {
      const dir = vs.sort.dir === 'desc' ? -1 : 1;
      const key = (t) => (col === 'name' ? t.title : cellText(t, col, data.values, people));
      base = [...base].sort((a, b) => {
        const x = key(a);
        const y = key(b);
        if (!x && !y) return 0;
        if (!x) return 1; // empty cells always last
        if (!y) return -1;
        return dir * (col !== 'name' && col.kind === 'numbers' ? Number(x) - Number(y) : x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }));
      });
    }
    return base;
  }, [data, search, searchCols, people, filters, user, vs.sort]);

  // The table can show the tasks grouped by status or owner instead of by the board's own groups. Those
  // groups only exist on screen (their ids are text), so they cannot be renamed, moved or added to.
  const shown = useMemo(() => {
    if (!data) return null;
    const columns = data.columns.filter((c) => !vs.hidden.includes(c.id));
    const statusCol = data.columns.find((c) => c.system_key === 'status') || data.columns.find((c) => c.kind === 'status');
    const personCol = data.columns.find((c) => c.kind === 'person');
    const gcol = !vs.group_by ? null
      : vs.group_by === 'status' ? statusCol
      : vs.group_by === 'owner' ? personCol
      : data.columns.find((c) => String(c.id) === String(vs.group_by));
    if (gcol) {
      const isDate = gcol.kind === 'date' || gcol.kind === 'timeline';
      const keyOf = (t) => {
        if (isDate) {
          const v = cellValue(t, gcol, data.values);
          const d = gcol.kind === 'timeline' ? (gcol.system_key ? v?.[1] : v?.end) : (gcol.system_key ? v : v?.date);
          return d ? { key: `v:${d}`, label: formatDue(d), sort: d } : { key: 'v:none', label: 'No date', sort: '\uffff' };
        }
        const o = valueKeysOf(t, gcol, data.values, people)[0];
        return { key: `v:${o.key}`, label: o.label, color: o.color, sort: o.key === 'none' ? '\uffff' : o.label.toLowerCase() };
      };
      const seen = new Map();
      for (const t of items) if (!t.parent_id) { const k = keyOf(t); if (!seen.has(k.key)) seen.set(k.key, k); }
      let list = [...seen.values()];
      if (gcol.kind === 'status') {
        const order = (gcol.labels || []).map((l) => `v:l:${l.id || l.maps_to}`);
        list.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
      } else list.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
      if (vs.group_dir === 'desc') { const tail = list.filter((g) => g.sort === '\uffff'); list = [...list.filter((g) => g.sort !== '\uffff').reverse(), ...tail]; }
      const palette = ['blue', 'green', 'orange', 'purple', 'pink', 'aquamarine', 'red', 'yellow'];
      const groups = list.map((g, i) => ({ id: g.key, name: g.label, color: g.color || palette[i % palette.length] }));
      const rows = items.map((t) => (!t.parent_id ? { ...t, business_section_id: keyOf(t).key } : t));
      return { data: { ...data, columns, groups }, items: rows };
    }
    return { data: { ...data, columns }, items };
  }, [data, items, vs.hidden, vs.group_by, vs.group_dir, people]);

  const toggleGroup = useCallback((id) => setCollapsed((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);

  const openCell = useCallback((anchor, item, column) => setEditing({ item, column, anchor }), []);
  const openName = useCallback((anchor, item) => setEditing({ item, column: null, anchor }), []);
  // A task opens in the board's own task window; "More options" there opens the full to-do window.
  const [sheetId, setSheetId] = useState(null);
  const [sheetTab, setSheetTab] = useState('details');
  const openItem = useCallback((id, tab) => { setSheetTab(tab || 'details'); setSheetId(id); }, []);
  const openFull = useCallback((id) => {
    if (todos.some((t) => t.id === id)) { setSheetId(null); setOpenTodoId(id); }
    else showToast({ message: 'Open it from To-do: it is not in your lists yet', icon: 'information-circle' });
  }, [todos]);
  const toggleValue = useCallback((item, column, value) => (column.kind === 'vote' ? board.vote(item, column, value) : board.setValue(item, column, value)), [board]);
  // A group made up on screen (grouped by status or owner) has a text id: the task goes to no group.
  // A view's quick filters: saved with the view when the person may change it (their own view, or they run the board).
  // The view's default values (Owner, Status, Due date, Notes ...) are put on a task right after it is made.
  const applyDefaults = useCallback(async (item) => {
    if (!item) return;
    for (const [cid, val] of Object.entries(vs.defaults || {})) {
      const col = data?.columns.find((c) => String(c.id) === cid);
      if (!col || val === null || val === undefined || val === '') continue;
      if (col.kind === 'person') board.assign(item, val);
      else if (col.kind === 'status') {
        const l = (col.labels || []).find((x) => x.id === val);
        if (!l) continue;
        if (col.system_key) board.setStatus(item, l.maps_to); else board.setValue(item, col, { label_id: l.id });
      } else if (col.kind === 'date') {
        const d = addDays(todayYmd(), Number(val));
        if (col.system_key) board.updateFields(item, { due_date: d }); else board.setValue(item, col, { date: d });
      } else if (col.kind === 'long_text' || col.kind === 'text') board.setValue(item, col, String(val));
    }
  }, [vs.defaults, data, board]);
  // New task: the floating quick-add bar opens (nothing is added to the table until it is sent). It is made in
  // the first group, or the one asked for, and lands on this board through its business or list.
  const newTask = useCallback((anchor, groupId, fields) => {
    if (!data) return;
    const gid = typeof groupId === 'number' ? groupId : (data.groups[0]?.id ?? null);
    const defaults = { due_date: fields?.due_date || undefined };
    if (data.board.kind === 'my_todos') defaults.list_id = typeof gid === 'number' ? gid : null;
    else { defaults.business_id = data.board.business_id || undefined; defaults.business_section_id = typeof gid === 'number' ? gid : undefined; }
    openQuickAdd({ defaults });
  }, [data]);
  const groupLock = useRef(false);
  // One click makes one group: further clicks are ignored until the server has answered.
  const newGroup = useCallback(async () => {
    if (groupLock.current) return;
    groupLock.current = true;
    const colorsList = ['blue', 'green', 'orange', 'purple', 'pink', 'aquamarine', 'red', 'yellow'];
    try {
      const made = await board.addGroup({ name: 'New Group', color: colorsList[(data?.groups.length || 0) % colorsList.length] });
      if (made) showToast({ message: 'Group added. Click its name to rename or delete it.', tone: 'success', icon: 'checkmark-circle' });
    } finally { groupLock.current = false; }
  }, [board, data]);
  const addItem = useCallback(async (title, groupId, fields) => {
    const made = await board.addItem(title, { groupId: typeof groupId === 'number' ? groupId : null, fields });
    if (made && !fields?.parent_id) { applyDefaults(made); setSheetTab('details'); setSheetId(made.id); } // edit it right away in the task window
    return made;
  }, [board, applyDefaults]);
  // A field set in the task window that the board has no column for yet (priority, deadline, labels, time needed)
  // also gives the board that column, for people who manage it.
  const editActions = useMemo(() => {
    const col = editing?.column;
    if (!col?.synthetic) return board;
    return {
      ...board,
      updateFields: (item, patch) => {
        if (data?.access.manage && !data.columns.some((c) => c.system_key === col.system_key)) board.addColumn({ system_key: col.system_key });
        return board.updateFields(item, patch);
      },
    };
  }, [board, data, editing]);
  const canAddView = !monitor;
  const saveAsView = useCallback(async () => {
    const made = await board.addView({ kind: view.kind, name: `${view.name} copy`, personal: !data?.access.manage, settings: { ...(view.settings || {}), ...(localVs[view.id] || {}) } });
    if (made?.view) { setViewId(made.view.id); showToast({ message: 'Saved as a new view', tone: 'success', icon: 'checkmark-circle' }); }
  }, [board, view, localVs, data]);
  // The first colour rule an item matches (conditional coloring), or null.
  const colorOf = useCallback((item) => {
    if (!vs.color_rules.length || !data) return null;
    const r = vs.color_rules.find((x) => ruleMatches(x, item, data, people));
    return r ? r.color : null;
  }, [vs.color_rules, data, people]);
  const closeView = useCallback(async (v) => {
    const ok = await confirmDialog({ title: `Close the ${v.name} tab?`, message: 'Only this view goes. The tasks are not touched, and you can add the tab again with +.', confirmLabel: 'Close tab', destructive: true });
    if (!ok) return;
    await board.removeView(v);
    if (v.id === view.id) setViewId(null);
  }, [board, view]);

  if (!data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.page, padding: spacing.xl, paddingTop: desktop ? spacing.xl : insets.top + spacing.xl }}>
        <View style={{ position: 'absolute', top: desktop ? spacing.md : insets.top + spacing.sm, left: spacing.md }}><PanelToggle onPress={onTogglePanel} open={panelOpen} /></View>
        {board.error ? (
          <View style={{ alignItems: 'center', gap: spacing.md }}>
            <Text style={{ color: colors.gray[600], textAlign: 'center' }}>{board.error}</Text>
            <Pressable
              onPress={() => { board.reload({ force: true }); refreshBoards(); }} accessibilityLabel="Try loading the board again"
              style={({ hovered }) => ({ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300], backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
            >
              <Text style={{ color: colors.gray[800], fontWeight: '600' }}>Try again</Text>
            </Pressable>
          </View>
        ) : <ActivityIndicator color={BRAND} />}
      </View>
    );
  }

  const b = data.board;
  const firstGroup = data.groups[0]?.id ?? null;
  const columnsById = data.columns;

  return (
    <BoardMeta.Provider value={{ linked: data.linked || {}, attachments: data.attachments || {}, mirrors: data.mirrors || {}, items: data.items, meId: user?.id, aiEnabled: !!data.ai_enabled }}>
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.page }}>
    <View style={{ flex: 1, minWidth: 0, backgroundColor: colors.page, paddingTop: desktop ? 0 : insets.top }}>
      {/* Header */}
      <View {...glass('bar')} style={{ backgroundColor: colors.white, paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingTop: spacing.md, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {!monitor && <PanelToggle onPress={onTogglePanel} open={panelOpen} />}
          {!isTab && navigation.canGoBack() && (
            <Pressable onPress={() => navigation.goBack()} accessibilityLabel="Back" hitSlop={8}>
              <Ionicons name="chevron-back" size={22} color={colors.gray[700]} />
            </Pressable>
          )}
          <Pressable
            disabled={!data.access.manage}
            onPress={(e) => setMenu({ type: 'rename', anchor: anchorOf(e) })}
            accessibilityLabel={data.access.manage ? 'Rename this board' : undefined}
            style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <Text numberOfLines={1} style={{ fontSize: desktop ? 24 : 20, fontWeight: '700', color: colors.gray[900] }}>{b.name}</Text>
            {data.access.manage && <Ionicons name="chevron-down" size={16} color={colors.gray[500]} />}
          </Pressable>
          <View style={{ flex: 1 }} />
          {board.busy.length > 0 && (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.brand[50] }}>
              <ActivityIndicator size="small" color={BRAND} />
              {desktop && <Text style={{ fontSize: 13, color: BRAND, fontWeight: '500' }}>{board.busy[board.busy.length - 1]}</Text>}
            </View>
          )}
          {monitor && (
            <Pressable onPress={() => navigation.navigate('PersonMonitor', { personId: monitor.personId, name: monitor.name })} accessibilityLabel="Numbers and activity" style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, paddingVertical: 7, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="stats-chart-outline" size={16} color={colors.gray[700]} />
              {desktop && <Text style={{ fontSize: 14, color: colors.gray[800] }}>Numbers and activity</Text>}
            </Pressable>
          )}
          {!monitor && <DayReportLauncher desktop={roomy} />}
          {desktop && !monitor && (
            <Pressable onPress={() => setWorkflows(true)} dataSet={{ tip: 'Workflows' }} accessibilityLabel="Workflows. Work that starts itself on a schedule." style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, paddingVertical: 7, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="repeat-outline" size={16} color={colors.gray[700]} />
              {roomy && <Text style={{ fontSize: 14, color: colors.gray[800] }}>Workflows</Text>}
            </Pressable>
          )}
          {desktop && !monitor && (
            <Pressable onPress={() => setAutomate(true)} dataSet={{ tip: 'Automate' }} accessibilityLabel="Automate. Rules that act for you, like notifying someone when a task is late." style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, paddingVertical: 7, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="flash-outline" size={16} color={colors.gray[700]} />
              {roomy && <Text style={{ fontSize: 14, color: colors.gray[800] }}>Automate</Text>}
            </Pressable>
          )}
          {!monitor && <Pressable onPress={(e) => setMenu({ type: 'more', anchor: anchorOf(e) })} accessibilityLabel="More board actions" hitSlop={6} style={({ hovered }) => ({ padding: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.gray[700]} />
          </Pressable>}
        </View>
        {!!b.description && <Text numberOfLines={2} style={{ fontSize: 13, color: colors.gray[600] }}>{b.description}</Text>}
        <BoardTabs
          views={views} activeId={view.id} icons={VIEW_ICONS}
          onSelect={setViewId}
          onAdd={(anchor) => setMenu({ type: 'addView', anchor })}
          onRename={(v, name) => board.updateView(v, { name })}
          onClose={closeView}
          canChange={(v) => !v.synthetic && !!(v.owner_id || data.access.manage)}
          canClose={(v) => !!v.owner_id || views.filter((x) => !x.owner_id && !x.synthetic).length > 1}
        />
      </View>
      {view.kind !== 'activity' && view.kind !== 'dashboard' && view.kind !== 'chart' && view.kind !== 'timebox' && (
        <View style={{ paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingTop: spacing.sm, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white }}>
          <BoardToolbar
            data={data} vs={vs} onChange={changeVs} people={people} search={search} onSearch={setSearch} word={word} desktop={desktop}
            canAdd={data.access.add} kind={view.kind}
            onNew={() => newTask()}
            onNewGroup={newGroup}
            busyNew={!!board.pending.item} busyGroup={!!board.pending.groups}
            searchCols={searchCols} onSearchCols={setSearchCols}
            items={items} canManage={data.access.manage}
            shownCount={items.filter((t) => !t.parent_id).length} totalCount={data.items.filter((t) => !t.parent_id).length}
            onSaveAsView={canAddView ? saveAsView : null}
            onImport={monitor ? undefined : () => setImporting(true)}
          />
        </View>
      )}

      {/* Body */}
      <View style={{ flex: 1, paddingHorizontal: desktop && view.kind === 'table' ? spacing.xl : 0, paddingTop: desktop ? spacing.lg : 0 }}>
        {view.kind === 'kanban' ? (
          <BoardKanban board={data} items={items} onMove={board.setStatus} onSetValue={board.setValue} people={people} onOpenItem={openItem} actions={board} canAdd={data.access.add} canManage={data.access.manage} />
        ) : view.kind === 'calendar' ? (
          <BoardCalendar board={data} items={items} onOpenItem={openItem} onAddOnDay={data.access.add ? (e, day) => newTask(null, undefined, { due_date: day }) : null} />
        ) : view.kind === 'timeline' || view.kind === 'gantt' ? (
          <BoardTimeline
            board={data} items={items} onOpenItem={openItem} gantt={view.kind === 'gantt'}
            depMode={data.columns.find((c) => c.kind === 'dependency')?.settings?.mode || 'strict'}
            onChangeDates={async (item, patch) => { await board.updateFields(item, patch); setTimeout(board.reload, 400); }}
            onLink={(from, to) => { const t = data.items.find((x) => x.id === to); if (t && !(t.depends_on || []).some((d) => d.id === from)) board.setDepends(t, [...(t.depends_on || []).map((d) => d.id), from]); }}
          />
        ) : view.kind === 'chart' ? (
          <BoardDashboard
            key={view.id} charts board={data} people={people} meId={user?.id} view={view} desktop={desktop}
            canSave={canSaveView} onOpenItem={openItem}
            onSave={(widgets) => board.updateView(view, { settings: { widgets } })}
          />
        ) : view.kind === 'workload' ? (
          <BoardWorkload board={data} items={items} people={people} onOpenItem={openItem} />
        ) : view.kind === 'summary' ? (
          <BoardSummary board={data} items={items} />
        ) : view.kind === 'dashboard' ? (
          <BoardDashboard
            key={view.id} board={data} people={people} meId={user?.id} view={view} desktop={desktop}
            canSave={canSaveView} onOpenItem={openItem}
            onSave={(widgets) => board.updateView(view, { settings: { widgets } })}
          />
        ) : view.kind === 'timebox' ? (
          <TimeboxPanel date={ask?.date} stamp={ask?.ts} />
        ) : view.kind === 'activity' ? (
          <BoardProcess board={data} items={data.items} onOpenItem={openItem} />
        ) : (
          // Every width gets the same table; phones and tablets scroll it sideways (compact).
          <BoardTable
            compact={!desktop} foldDone={!desktop && !search && !filters.done} expandKey={filters.done || filters.assign ? JSON.stringify([filters.done || null, filters.assign || null]) : ''}
            board={shown.data} items={shown.items} people={people} collapsed={collapsed} onToggleGroup={toggleGroup}
            onOpenCell={openCell} onOpenName={openName} onOpenItem={openItem} onToggleValue={toggleValue}
            onColumnMenu={(anchor, column) => setMenu({ type: 'column', anchor, column })}
            onAddColumn={(anchor, groupId) => setMenu({ type: 'addColumn', anchor, groupId })}
            onGroupMenu={(anchor, group) => setMenu({ type: 'group', anchor, group })} noGroupName={noGroupName}
            onAddItem={addItem}
            onAddGroup={newGroup}
            addingGroup={!!board.pending.groups}
            focus={focus} setFocus={setFocus}
            pinned={vs.pinned} headerHeight={vs.header_height} itemHeight={vs.item_height}
            colorOf={colorOf}
            editNameId={nameEditId} onEditNameDone={() => setNameEditId(null)}
            groupFilters={groupFilters} groupScope={vs.group_by ? `by${vs.group_by}` : ''} filterBoard={data} allowDepartments={!monitor}
            onRenameItem={(item, title) => board.updateFields(item, { title })}
            onSetDone={(item) => board.setStatus(item, item.is_done ? 'todo' : 'done')}
            onResizeColumn={(column, width) => board.updateColumn(column, { width })}
            onRenameColumn={(column, title) => board.updateColumn(column, { title })}
            onBulkDelete={monitor ? undefined : async (rows) => {
              let n = 0;
              for (const t of rows) { if (!t.permissions?.can_delete) continue; try { await api.delete(`/todos/${t.id}`, { __skipOops: true }); n += 1; } catch { /* skipped */ } }
              board.reload();
              showToast({ message: n === rows.length ? `Deleted ${n}` : `Deleted ${n} of ${rows.length} (the rest you cannot delete)`, icon: 'trash', tone: n ? undefined : 'error' });
            }}
            onBulkCopy={rowsAsCells}
            moveGroups={vs.group_by ? null : data.groups}
            onBulkMove={monitor ? undefined : async (rows, group) => {
              const mine = data.board.kind === 'my_todos';
              const todo = rows.filter((t) => t.business_section_id !== group.id && t.permissions?.can_edit !== false);
              for (const t of todo) await board.updateFields(t, mine ? { list_id: group.id } : { business_section_id: group.id });
              showToast({ message: todo.length ? `Moved ${todo.length} to ${group.name}` : 'Nothing to move', tone: todo.length ? 'success' : undefined, icon: 'arrow-forward-circle' });
            }}
            onBulkDuplicate={monitor ? undefined : async (rows) => {
              for (const t of rows) await board.addItem(`${t.title} (copy)`, { groupId: t.business_section_id ?? undefined });
              showToast({ message: `Duplicated ${rows.length}`, tone: 'success', icon: 'copy' });
            }}
          />
        )}
      </View>

      <CellEditorHost editing={editing} onClose={() => setEditing(null)} board={data} people={people} actions={editActions} />

      {menu?.type === 'addColumn' && (
        <AddColumnMenu
          anchor={menu.anchor} catalog={catalog} columns={columnsById} onClose={() => setMenu(null)}
          groupName={menu.groupId ? data.groups.find((g) => g.id === menu.groupId)?.name : null}
          onPick={(spec, opts) => board.addColumn({ ...spec, ...(menu.after ? { after: menu.after } : null), ...(opts?.onlyGroup && menu.groupId && !spec.system_key ? { group_id: menu.groupId } : null) })}
        />
      )}
      {menu?.type === 'column' && (
        <ColumnMenu
          anchor={menu.anchor} column={menu.column} columns={columnsById} onClose={() => setMenu(null)}
          onSort={(dir) => changeVs({ sort: { column_id: menu.column.id, dir } })}
          onGroupBy={() => changeVs({ group_by: String(menu.column.id) })}
          onHide={() => changeVs({ hidden: [...vs.hidden, menu.column.id] })}
          onAddRight={(a) => setMenu({ type: 'addColumn', anchor: a, after: menu.column.id, groupId: menu.column.group_id || null })}
          onRename={(title) => board.updateColumn(menu.column, { title })}
          onRemove={() => board.removeColumn(menu.column)}
          onToggleMobile={() => board.updateColumn(menu.column, { settings: { show_on_mobile: !menu.column.settings?.show_on_mobile } })}
          onSettings={(settings) => board.updateColumn(menu.column, { settings })}
          aiEnabled={!!data.ai_enabled}
          onAiFillAll={() => board.aiFill(menu.column, data.items.filter((t) => !t.parent_id).map((t) => t.id).slice(0, 50))}
          onMove={(dir) => {
            const ids = columnsById.map((c) => c.id);
            const i = ids.indexOf(menu.column.id);
            const j = i + dir;
            if (j < 0 || j >= ids.length) return;
            [ids[i], ids[j]] = [ids[j], ids[i]];
            board.orderColumns(ids);
          }}
        />
      )}
      {menu?.type === 'group' && (
        <GroupMenu
          anchor={menu.anchor} group={menu.group} canManage={data.access.manage && data.board.kind !== 'my_todos' && typeof menu.group.id === 'number'} onClose={() => setMenu(null)}
          onRename={(name) => (typeof menu.group.id === 'number' ? board.updateGroup(menu.group, { name }) : renameNoGroup(name))}
          onColor={typeof menu.group.id === 'number' ? (color) => board.updateGroup(menu.group, { color }) : null}
          onArchive={() => board.updateGroup(menu.group, { archived: true })}
          onDuplicate={data.access.add && data.board.kind !== 'my_todos' ? () => board.duplicateGroup(menu.group) : null}
          onDelete={!menu.group.id || typeof menu.group.id !== 'number' ? null : data.board.kind === 'my_todos' ? async () => {
            try {
              await api.delete(`/todos/lists/${menu.group.id}`);
              showToast({ message: `Deleted "${menu.group.name}". Its tasks are kept, under No group.`, icon: 'trash' });
            } catch (err) {
              showToast({ message: err.response?.data?.error || 'Could not delete the group', tone: 'error' });
            }
            board.reload();
          } : data.access.manage ? async () => {
            const ok = await board.removeGroup(menu.group);
            if (ok) showToast({ message: `Deleted "${menu.group.name}". Its tasks are kept.`, icon: 'trash' });
          } : null}
        />
      )}
      {menu?.type === 'more' && (
        <BoardMoreMenu
          anchor={menu.anchor} data={data} onClose={() => setMenu(null)}
          onAutomate={() => setAutomate(true)}
          onMeetings={() => setMeetings(true)}
          onWorkflows={() => setWorkflows(true)}
          onClassic={() => openTab('Todos', b.business_id ? { business_id: b.business_id } : undefined)}
          onImport={() => setImporting(true)}
          onExport={exportCsv}
          onDuplicated={(copy) => onSelect(copy.id)}
          onArchive={async () => { await board.updateBoard({ archived: true }); onSelect(null); }}
          onDelete={user?.is_owner ? async () => {
            try { await api.delete(`/boards/${b.id}`); showToast({ message: `Deleted "${b.name}"`, tone: 'success', icon: 'trash' }); onSelect(null); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not delete the board', tone: 'error', icon: 'alert-circle' }); }
          } : null}
        />
      )}
      <BoardAutomate visible={automate} board={b} onClose={() => setAutomate(false)} />
      <Modal open={meetings} onClose={() => setMeetings(false)} title={`Meetings · ${b.name}`} width={640}>
        <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.lg }}>
          {meetings && <MeetingSection key={b.id} projectId={b.id} about={b.name} canSchedule={!!data.access.add} empty="No meetings for this board yet." />}
        </ScrollView>
      </Modal>
      <Modal open={workflows} onClose={() => setWorkflows(false)} title="Workflows" width={820}><View style={{ height: 600 }}><WorkflowsScreen embedded /></View></Modal>
      <BoardImport
        visible={!!importing} board={data} onClose={() => setImporting(false)} onDone={board.reload}
        initialText={importing?.text} initialGroupId={importing?.groupId}
      />
      {menu?.type === 'addView' && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={260}>
          {VIEW_KINDS.map(([k, label, icon]) => (
            <Pressable
              key={k}
              onPress={async () => {
                setMenu(null);
                const made = await board.addView({ kind: k, name: label, personal: !data.access.manage });
                if (made?.view) setViewId(made.view.id);
              }}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
            >
              <Ionicons name={icon} size={16} color={colors.brand[600]} />
              <Text style={{ fontSize: 14, color: colors.gray[800] }}>{label}</Text>
            </Pressable>
          ))}
          <Text style={{ fontSize: 11, color: colors.gray[500], padding: 6 }}>{data.access.manage ? 'Everyone on the board sees views you add.' : 'Views you add are yours only.'}</Text>
        </Popover>
      )}
      {menu?.type === 'rename' && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={320}>
          <TextEditor initial={b.name} placeholder="Board name" onDone={(t) => { if (t.trim()) board.rename(t.trim()); setMenu(null); }} />
        </Popover>
      )}
      {menu?.type === 'newItem' && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={340}>
          <TextEditor initial="" placeholder={`New ${word.toLowerCase()} name`} onDone={(t) => { if (t.trim()) addItem(t, firstGroup, menu.fields); setMenu(null); }} />
        </Popover>
      )}
      {menu?.type === 'newGroup' && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={320}>
          <TextEditor initial="" placeholder="Group name" onDone={(t) => {
            if (t.trim()) board.addGroup({ name: t.trim(), color: ['blue', 'green', 'orange', 'purple', 'pink', 'aquamarine', 'red', 'yellow'][data.groups.length % 8] });
            setMenu(null);
          }} />
        </Popover>
      )}

      {monitor ? (
        <MonitorTodoSheet todoId={sheetId} onClose={() => setSheetId(null)} onChanged={() => board.reload({ force: true })} />
      ) : (
        <BoardItemSheet
          item={sheetId ? data.items.find((t) => t.id === sheetId) : null}
          board={data} people={people} actions={board}
          onClose={() => setSheetId(null)} onOpenCell={openCell} onOpenFull={openFull} onOpenItem={openItem} initialTab={sheetTab}
        />
      )}
      <TodoDetailSheet todoId={openTodoId} onClose={() => { setOpenTodoId(null); board.reload(); }} />
    </View>
    </View>
    </BoardMeta.Provider>
  );
}

/** The button that shows or hides the boards panel. */
function PanelToggle({ onPress, open }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress} accessibilityLabel={open ? 'Hide the boards panel' : 'Show the boards panel'} hitSlop={6}
      style={({ hovered }) => ({ padding: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
    >
      <Ionicons name={open ? 'chevron-back-circle-outline' : 'menu'} size={22} color={colors.gray[700]} />
    </Pressable>
  );
}

const lastKey = 'boards.last';
const readLast = () => { try { return Number(localStorage.getItem(lastKey)) || null; } catch { return null; } };
const readPanel = () => { try { return localStorage.getItem('boards.panel') !== '0'; } catch { return true; } };

/**
 * The Boards module: one screen. The boards (My to-dos, then each workspace's boards) sit in a side panel: open
 * beside the board on a desktop (closed with its button, remembered), a drawer on a phone. There is no separate
 * list page. The board shown is the route's `id`, else the last one opened, else My to-dos.
 */
export default function BoardScreen({ route, navigation }) {
  const desktop = useIsDesktop();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { boards, loading, error: listError, refresh } = useBoards();
  const isTab = route?.name === 'BoardsTab';
  const routeId = Number(route?.params?.id) || null;
  const [last, setLast] = useState(readLast);
  const [panelDesktop, setPanelDesktop] = useState(readPanel);
  const [drawer, setDrawer] = useState(false);
  // Leaving for another tab or page closes the drawer, so it is not still open on the way back.
  useEffect(() => navigation.addListener('blur', () => setDrawer(false)), [navigation]);

  const id = useMemo(() => {
    if (routeId) return routeId;
    if (last && boards.some((b) => b.id === last)) return last;
    return (boards.find((b) => b.kind === 'my_todos') || boards[0])?.id || null;
  }, [routeId, last, boards]);

  // Choosing the board already shown opens it afresh (a board that failed to load gets another go).
  const [fresh, setFresh] = useState(0);
  const idRef = useRef(null);
  const select = useCallback((next) => {
    setDrawer(false);
    if (next && next === idRef.current) setFresh((n) => n + 1);
    setLast(next || null);
    try { if (next) localStorage.setItem(lastKey, String(next)); else localStorage.removeItem(lastKey); } catch { /* private mode */ }
    navigation.setParams({ id: next || undefined, view: undefined, date: undefined });
  }, [navigation]);

  idRef.current = id;

  const toggle = useCallback(() => {
    if (desktop) {
      setPanelDesktop((v) => { const n = !v; try { localStorage.setItem('boards.panel', n ? '1' : '0'); } catch { /* private mode */ } return n; });
    } else setDrawer((v) => !v);
  }, [desktop]);

  const panel = <BoardsSidebar boardId={id} onSelect={select} onClose={desktop ? toggle : () => setDrawer(false)} />;
  const showDesktopPanel = desktop && panelDesktop;

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.page }}>
      {showDesktopPanel && panel}
      <View style={{ flex: 1, minWidth: 0 }}>
        {id
          ? <BoardView key={`${id}:${fresh}`} boardId={id} ask={route?.params?.view ? route.params : null} isTab={isTab} onSelect={select} onTogglePanel={toggle} panelOpen={desktop ? panelDesktop : drawer} />
          : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, paddingTop: insets.top + spacing.xl }}>
              <View style={{ position: 'absolute', top: desktop ? spacing.md : insets.top + spacing.sm, left: spacing.md }}><PanelToggle onPress={toggle} open={panelDesktop && desktop} /></View>
              {loading ? <ActivityIndicator color={BRAND} /> : listError ? (
                <View style={{ alignItems: 'center', gap: spacing.md }}>
                  <Text style={{ color: colors.gray[600], textAlign: 'center' }}>Could not load your boards.</Text>
                  <Pressable onPress={refresh} accessibilityLabel="Try loading the boards again" style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300] }}>
                    <Text style={{ color: colors.gray[800], fontWeight: '600' }}>Try again</Text>
                  </Pressable>
                </View>
              ) : <Text style={{ color: colors.gray[600] }}>No boards yet. Open the panel and use + to make one.</Text>}
            </View>
          )}
      </View>
      {!desktop && drawer && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, flexDirection: 'row' }}>
          <View style={{ width: Math.min(320, 300), maxWidth: '86%', paddingTop: insets.top, backgroundColor: colors.page }}>{panel}</View>
          <Pressable onPress={() => setDrawer(false)} accessibilityLabel="Close the boards panel" style={{ flex: 1, backgroundColor: colors.overlay }} />
        </View>
      )}
    </View>
  );
}
