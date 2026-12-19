import { Tr } from '../kit';
import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MentionAddInput from './MentionAddInput';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { CellView, BoardMeta } from './Cells';
import {
  groupBlocks, itemsInGroup, statusBreakdown, numberSummary, formatNumber, paletteHex, canEditColumn, IN_CELL_KINDS, dateRange, itemWordOf,
} from './model';
import { mayEdit } from './CellEditorHost';
import GroupFilterPanel, { GroupFilterButton, GroupFilterEmpty } from './GroupFilter';
import { applyViewFilters } from './boardFilters';
import { viewCount, EMPTY_FILTER, filterFields, activeRules, applyFilter, pruneFilter, newTaskFields } from './groupFilter';
import useGroupFilters from '../../hooks/useGroupFilters';
import Hint from './Hint';
import ProgressDot from '../ProgressDot';
import { progressMapOf } from '../../utils/progress';
import Popover, { anchorOf } from './Popover';
import { formatDue } from '../../utils/dates';
import { glass } from '../../theme/glass';
import { confirmDialog, showToast } from '../../utils/events';
import useColumnDrag from '../../hooks/useColumnDrag';
import useReducedMotion from '../../hooks/useReducedMotion';
import { NAME_KEY, COMMENTS_KEY, applyOrder, defaultKeys, placeKey } from '../../utils/columnOrder';

export { anchorOf };

const NAME_W = 340; // default width of the name column (people can drag it)
const NAME_W_COMPACT = 210; // the same on a phone or tablet: names must be readable, the rest scrolls sideways
const ROW_H_COMPACT = 58; // room for three lines of a name on a phone
// Phone widths for the other columns (drawn only; the board's saved widths are not touched).
const compactWidth = (c) => Math.min(c.width, c.system_key === 'person' ? 72 : 116);
const NAME_MIN = 160;
const NAME_MIN_COMPACT = 96;
const MIN_COL = 60;
const MAX_COL = 600;
const UPD_W = 46; // the "updates" column next to the name: opens the task window
const ADD_W = 44;
import CommentsCell, { COMMENTS_W } from './CommentsCell';
const ROW_H = 38;
// Heights the "..." menu can change (Item height, Header height) and how many columns stay put when scrolling sideways.
const Metrics = createContext({ rowH: ROW_H, headH: 34, pinned: 0 });
const ITEM_HEIGHTS = { compact: 30, normal: 38, tall: 56 };
const HEADER_HEIGHTS = { single: 34, double: 54, triple: 74 };
const PAGE = 40; // rows drawn per group before "Show more" (each row is ~35 DOM nodes, so a long board stays quick)
// The group box clips with overflow 'clip', not 'hidden': a hidden box would become the scroll container and the pinned columns could not stick.
// "entry" -> "entries", "task" -> "tasks"
const plural = (w) => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(w) ? `${w}es` : `${w}s`);

// Text, long text and numbers are typed straight into the cell, like a spreadsheet.
const INLINE_KINDS = new Set(['text', 'long_text', 'numbers']);

const Cell = memo(function Cell({ item, column, values, people, focused, onOpen, onToggle, width, sticky }) {
  const colors = useColors();
  const { rowH } = useContext(Metrics);
  const editable = canEditColumn(column) && mayEdit(item, column);
  const isStatus = column.kind === 'status' || column.kind === 'progress'; // these fill the whole box
  const inline = !column.system_key && INLINE_KINDS.has(column.kind) && editable;
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const stored = values?.[item.id]?.[column.id];
  const begin = () => { setDraft(stored === null || stored === undefined ? '' : String(stored)); setTyping(true); };
  const commit = () => {
    setTyping(false);
    const next = column.kind === 'numbers' ? (draft.trim() === '' ? null : Number(draft)) : draft;
    if (column.kind === 'numbers' && next !== null && !Number.isFinite(next)) return;
    if ((next ?? '') !== (stored ?? '')) onToggle(item, column, next === '' ? null : next);
  };
  if (inline && typing) {
    return (
      <View style={[{ width, height: rowH, borderRightWidth: 1, borderColor: colors.gray[200], justifyContent: 'center' }, sticky]}>
        <TextInput
          autoFocus value={draft} onChangeText={setDraft} onBlur={commit}
          onKeyPress={(e) => { if (e.nativeEvent.key === 'Escape') { setTyping(false); } }}
          onSubmitEditing={commit} blurOnSubmit
          keyboardType={column.kind === 'numbers' ? 'numeric' : 'default'}
          style={{ height: rowH - 2, marginHorizontal: 1, paddingHorizontal: spacing.sm, fontSize: 14, color: colors.gray[900], backgroundColor: colors.white, borderWidth: 2, borderColor: BRAND, borderRadius: 2, outlineStyle: 'none' }}
        />
      </View>
    );
  }
  return (
    <Pressable
      onPress={(e) => { if (!editable) return; if (inline) begin(); else onOpen(e, item, column); }}
      accessibilityLabel={`${column.title}: ${item.title}`}
      style={({ hovered }) => ({
        width, height: rowH, borderRightWidth: 1, borderColor: colors.gray[200], justifyContent: 'center',
        alignItems: column.kind === 'numbers' ? 'flex-end' : isStatus ? 'stretch' : 'center',
        paddingHorizontal: isStatus ? 0 : spacing.sm,
        backgroundColor: hovered && editable && !isStatus ? colors.gray[100] : sticky ? colors.white : 'transparent',
        outlineStyle: focused ? 'solid' : 'none', outlineWidth: 2, outlineColor: BRAND, outlineOffset: -2,
        cursor: editable ? (inline ? 'text' : 'pointer') : 'default',
        ...(sticky || {}),
      })}
    >
      <CellView item={item} column={column} values={values} people={people}
        onToggle={IN_CELL_KINDS.has(column.kind) && (editable || column.kind === 'vote') ? (val) => onToggle(item, column, val) : undefined}
      />
    </Pressable>
  );
});

// What a column is for, shown behind its "?" (a column's own description wins).
const COLUMN_HINTS = {
  status: 'Where the task stands. Click a status to change it. Done counts the task as finished.',
  date: 'When the task is due. A task that is late shows in red.',
  timeline: 'The first and last day of the work. It draws the bar on the Gantt and the Calendar.',
  dependency: 'Tasks that must be done first. If a date there moves, this task moves by the same days.',
  files: 'Documents and pictures for this task.',
  long_text: 'Free notes for this task.',
};

/** The thin grip on a header's right edge: drag it sideways to change the column's width, like a spreadsheet. */
function ResizeGrip({ onResize, startWidth, height }) {
  const ref = useRef(null);
  const live = useRef({ startWidth });
  live.current.startWidth = startWidth;
  const attach = (node) => {
    ref.current = node;
    if (!node || typeof node.addEventListener !== 'function' || node.__grip) return;
    node.__grip = true;
    node.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX; const w0 = live.current.startWidth;
      const prevSelect = document.body.style.userSelect; const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none'; document.body.style.cursor = 'col-resize';
      const move = (ev) => onResizeRef.current(w0 + (ev.clientX - x0), false);
      const up = (ev) => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        document.body.style.userSelect = prevSelect; document.body.style.cursor = prevCursor;
        onResizeRef.current(w0 + (ev.clientX - x0), true);
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  };
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;
  return (
    <View
      ref={attach}
      accessibilityLabel="Drag to resize the column"
      dataSet={{ colResize: '1' }}
      style={{ position: 'absolute', right: -4, top: 0, width: 9, height, cursor: 'col-resize', zIndex: 6, alignItems: 'center', touchAction: 'none' }}
    >
      <View style={{ width: 3, height: '60%', marginTop: '10%', borderRadius: 2, backgroundColor: 'transparent' }} dataSet={{ grip: '1' }} />
    </View>
  );
}

/** Beside a heading the group is sorted by: which way, and its place when there are several. Opens the sort options. */
function SortMark({ mark, title, onPress }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress} hitSlop={8}
      accessibilityRole="button" accessibilityLabel={`${title} sorted: ${mark.label}${mark.level ? `, level ${mark.level}` : ''}`}
      dataSet={{ tip: mark.label, sortMark: '1' }}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 1, paddingHorizontal: 3, paddingVertical: 2, marginRight: 4, borderRadius: radius.sm, backgroundColor: hovered ? colors.brand[100] : colors.brand[50] })}
    >
      <Ionicons name={mark.up ? 'arrow-up' : mark.down ? 'arrow-down' : 'swap-vertical'} size={12} color={BRAND} />
      {!!mark.level && <Text style={{ fontSize: 10, fontWeight: '700', color: BRAND }}>{mark.level}</Text>}
    </Pressable>
  );
}

function HeaderCell({ column, canManage, onMenu, width, sticky, onResize, onRename, mark }) {
  const colors = useColors();
  const { headH } = useContext(Metrics);
  const hint = column.description || COLUMN_HINTS[column.kind];
  const [editing, setEditing] = useState(false);
  const clickTimer = useRef(null);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const [text, setText] = useState(column.title);
  const finish = (save) => { setEditing(false); const t = text.trim(); if (save && t && t !== column.title) onRename?.(column, t); else setText(column.title); };
  return (
    <View
      dataSet={{ colKey: String(column.id), colSlot: String(column.id), colTitle: column.title }}
      style={[{ width, height: headH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderColor: colors.gray[200], userSelect: 'none', WebkitTouchCallout: 'none', cursor: 'grab' }, sticky && { backgroundColor: colors.white }, sticky]}
    >
      {editing ? (
        <TextInput
          autoFocus selectTextOnFocus value={text} onChangeText={setText} onBlur={() => finish(true)}
          onKeyPress={(e) => { if (e.nativeEvent.key === 'Enter') finish(true); else if (e.nativeEvent.key === 'Escape') finish(false); }}
          style={{ flex: 1, height: headH - 10, marginHorizontal: 4, paddingHorizontal: 6, fontSize: 13, fontWeight: '500', textAlign: 'center', color: colors.gray[900], borderWidth: 1, borderColor: colors.brand[400], borderRadius: radius.sm, outlineStyle: 'none' }}
        />
      ) : (
      <Pressable
        disabled={column.pending}
        onPress={(e) => {
          // Double-click renames in place; a single click opens the menu a moment later (unless a second click comes).
          clearTimeout(clickTimer.current);
          if (canManage && (e?.detail || e?.nativeEvent?.detail || 1) >= 2) { setText(column.title); setEditing(true); return; }
          const r = e?.currentTarget?.getBoundingClientRect?.();
          clickTimer.current = setTimeout(() => onMenu(r ? { currentTarget: { getBoundingClientRect: () => r } } : e, column), 230);
        }}
        accessibilityLabel={`${column.title} column`}
        style={({ hovered }) => ({ flexShrink: 1, height: headH, justifyContent: 'center', paddingHorizontal: spacing.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent', cursor: 'grab' })}
      >
        <Text numberOfLines={Math.round(headH / 20)} style={{ fontSize: 13, color: colors.gray[600], fontWeight: '500', textAlign: 'center' }}>{column.title}</Text>
      </Pressable>
      )}
      {!!mark && <SortMark mark={mark} title={column.title} onPress={(e) => onMenu(e, column, true)} />}
      {!!hint && <Hint text={hint} size={14} style={{ marginRight: 6 }} />}
      {!!onResize && <ResizeGrip onResize={(w, final) => onResize(column, w, final)} startWidth={width} height={headH} />}
    </View>
  );
}

function AddItemRow({ color, onAdd, word, width, indent = 0 }) {
  const colors = useColors();
  const { rowH } = useContext(Metrics);
  return (
    <View style={{ height: rowH, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
      {/* Stays at the left edge when the table is scrolled sideways, like the name column above it. */}
      <View style={{ flexDirection: 'row', height: rowH - 1, width, position: 'sticky', left: 0, zIndex: 4, backgroundColor: colors.white }}>
      <View style={{ width: 6, backgroundColor: paletteHex(color), opacity: 0.5 }} />
      <MentionAddInput accessibilityLabel={`Add ${word.toLowerCase()}`}
        placeholder={width < 300 ? `+ Add ${word.toLowerCase()}` : `+ Add ${word.toLowerCase()} (@ to tag)`}
        onSubmit={onAdd}
        style={{ width: width - 6, paddingLeft: spacing.lg + 18 + indent, paddingRight: spacing.sm, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
      />
      </View>
    </View>
  );
}

function SummaryRow({ items, slots, values, colors }) {
  return (
    <View style={{ flexDirection: 'row', height: 30, alignItems: 'center' }}>
      {slots.map(({ key, c, width, sticky }) => {
        if (key === NAME_KEY) return <View key={key} dataSet={{ colSlot: key }} style={[{ width, height: 30, backgroundColor: colors.white }, sticky]} />;
        if (!c) return <View key={key} dataSet={{ colSlot: key }} style={{ width }} />;
        let inner = null;
        if (c.kind === 'date' || c.kind === 'timeline') {
          const r = dateRange(items, c, values);
          if (r) {
            inner = (
              <View style={{ backgroundColor: BRAND, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 2, minWidth: 90, alignItems: 'center' }}>
                <Text numberOfLines={1} style={{ color: '#fff', fontSize: 12 }}>{r[0] === r[1] ? formatDue(r[0]) : `${formatDue(r[0])} - ${formatDue(r[1])}`}</Text>
              </View>
            );
          } else {
            inner = <View style={{ backgroundColor: colors.gray[300], borderRadius: 12, width: 90, height: 18 }} />;
          }
        }
        if (c.kind === 'status' && items.length) {
          const parts = statusBreakdown(items, c, values);
          inner = (
            <View style={{ flexDirection: 'row', height: 20, width: '100%', borderRadius: 3, overflow: 'hidden' }}>
              {parts.map((p, i) => <View key={i} style={{ flex: p.count, backgroundColor: paletteHex(p.color) }} accessibilityLabel={`${p.label}: ${p.count}`} />)}
            </View>
          );
        }
        if (c.kind === 'numbers') {
          const n = numberSummary(items, c, values);
          inner = n !== null ? <Text style={{ fontSize: 12, color: colors.gray[700], fontWeight: '600' }}>{formatNumber(n, c.settings || {})}</Text> : null;
        }
        return <View key={key} dataSet={{ colSlot: key }} style={{ width: c.width, paddingHorizontal: spacing.sm, alignItems: 'center' }}>{inner}</View>;
      })}
    </View>
  );
}

/**
 * The main table: one block per group with its own header row, a coloured edge, items with their
 * sub-items, an "add item" row and a summary row (status bar, number totals).
 * `compact` (phones and tablets) keeps the very same table and columns: a narrower name column, header rows that
 * stay at the top while scrolling down, and the columns swiped sideways inside the table.
 */
export default function BoardTable({
  compact = false,
  board, items: boardItems, people, collapsed, onToggleGroup, onOpenCell, onOpenName, onOpenItem, onToggleValue,
  onColumnMenu, onRenameColumn, onAddColumn, onGroupMenu, noGroupName, onAddItem, onAddGroup, addingGroup, focus, setFocus,
  pinned = 0, foldDone = false, headerHeight = 'single', itemHeight = 'normal', colorOf, editNameId, onEditNameDone, onRenameItem, onSetDone, onBulkDelete, onBulkDuplicate, onBulkCopy, onBulkMove, moveGroups, onResizeColumn, expandKey = '', order, onOrderChange,
  sortMarks, ownSortGroups, onResetGroupSort,
  filterScope, filterColumns, filterCtx, groupBy, handed,
}) {
  const colors = useColors();
  const UPD = compact ? 36 : UPD_W; // the chat column is narrower on a phone
  const pageSize = compact ? 20 : PAGE;
  const meta = useContext(BoardMeta);
  const { columns: savedColumns, groups, values, access } = board;
  // Column widths: dragged live here, saved on the board's column for people who manage it (everyone's table follows).
  const [liveW, setLiveW] = useState({});
  // The columns left to right as this person arranged them ('name' and 'comments' are columns too).
  const keys = useMemo(() => applyOrder(order, defaultKeys(savedColumns)), [order, savedColumns]);
  const columns = useMemo(() => {
    const at = new Map(keys.map((k, i) => [k, i]));
    const sized = savedColumns.map((c) => (liveW[c.id] ? { ...c, width: liveW[c.id] } : compact ? { ...c, width: compactWidth(c) } : c));
    return [...sized].sort((a, b) => at.get(String(a.id)) - at.get(String(b.id)));
  }, [savedColumns, liveW, keys, compact]);
  useEffect(() => { // once the saved width has arrived, stop overriding it
    setLiveW((cur) => { const keys = Object.keys(cur); if (!keys.length) return cur; const n = { ...cur }; let changed = false; savedColumns.forEach((c) => { if (n[c.id] === c.width) { delete n[c.id]; changed = true; } }); return changed ? n : cur; });
  }, [savedColumns]);
  // A phone remembers its own name width, so dragging it there never changes the desktop table.
  const nameKey = `board.nameW.${compact ? 'm.' : ''}${board.board?.id}`;
  const nameMin = compact ? NAME_MIN_COMPACT : NAME_MIN;
  const nameDefault = compact ? NAME_W_COMPACT : NAME_W;
  const [nameW, setNameW] = useState(() => { try { return Math.min(MAX_COL, Math.max(nameMin, Number(window.localStorage.getItem(nameKey)) || nameDefault)); } catch { return nameDefault; } });
  const resizeColumn = (column, width, final) => {
    const w = Math.round(Math.min(MAX_COL, Math.max(MIN_COL, width)));
    if (column === 'name') { setNameW(Math.max(nameMin, w)); if (final) { try { window.localStorage.setItem(nameKey, String(Math.max(nameMin, w))); } catch { /* private mode */ } } return; }
    setLiveW((cur) => ({ ...cur, [column.id]: w }));
    const saved = savedColumns.find((x) => x.id === column.id);
    if (final && canManage && onResizeColumn && saved && w !== saved.width) onResizeColumn(saved, w);
  };
  const rowH = compact ? Math.max(ITEM_HEIGHTS[itemHeight] || ROW_H, ROW_H_COMPACT) : ITEM_HEIGHTS[itemHeight] || ROW_H;
  const headH = HEADER_HEIGHTS[headerHeight] || 34;
  const metrics = useMemo(() => ({ rowH, headH, pinned }), [rowH, headH, pinned]);
  // Which task has its name open for typing (a click on the name, or a task that was just made).
  const [nameEdit, setNameEdit] = useState(null);
  // Row selection (monday-style tick boxes) and the bulk bar that appears while anything is ticked.
  const [sel, setSel] = useState(() => new Set());
  // Each group has its own filter, saved for this person per board and group; the other groups stay as they were.
  const { filters: groupFilters, setFilter } = useGroupFilters(filterScope);
  const [filterMenu, setFilterMenu] = useState(null); // { anchor, gid }
  // A group asking for "Assigned by me" or "Declined" also gets the handed-on work that belongs to it.
  const items = useMemo(() => {
    const asks = (gid) => ['by_me', 'declined'].includes(groupFilters[String(gid ?? 'none')]?.view?.assign);
    if (!handed?.length || groupBy) return boardItems;
    const ids = new Set(groups.map((g) => g.id));
    const have = new Set(boardItems.map((t) => t.id));
    const extra = handed.filter((t) => !have.has(t.id) && asks(ids.has(t.business_section_id) ? t.business_section_id : null));
    return extra.length ? [...boardItems, ...extra] : boardItems;
  }, [boardItems, handed, groups, groupFilters, groupBy]);
  // Groups made by "Group by" exist only on screen: their filters are kept apart from the board's own groups'.
  const filterKeyOf = (gid) => (groupBy ? `by:${groupBy}:${gid ?? 'none'}` : String(gid ?? 'none'));
  const filtersRef = useRef(groupFilters);
  filtersRef.current = groupFilters;
  const changeFilter = (gid, change) => {
    const key = filterKeyOf(gid);
    const next = change(filtersRef.current[key] || EMPTY_FILTER);
    filtersRef.current = { ...filtersRef.current, [key]: next || undefined };
    setFilter(key, next);
  };
  // A deleted column (or label, or option) takes its conditions with it.
  useEffect(() => {
    for (const [key, filter] of Object.entries(groupFilters)) {
      const next = pruneFilter(filter, filterColumns);
      if (next !== filter) setFilter(key, next);
    }
  }, [groupFilters, filterColumns, setFilter]);
  // Ctrl+C with rows ticked (and no text selected or being typed) copies them as cells for Excel.
  useEffect(() => {
    if (typeof document === 'undefined' || !sel.size || !onBulkCopy) return undefined;
    const onCopy = (e) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (String(window.getSelection?.() || '').trim()) return;
      e.preventDefault();
      e.clipboardData?.setData('text/plain', onBulkCopy(items.filter((t) => sel.has(t.id))));
      showToast({ message: `Copied ${sel.size}. Paste it into Excel or Google Sheets`, tone: 'success', icon: 'copy' });
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [sel, items, onBulkCopy]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  // Drag a task by its name onto another group to move it there (desktop; the same move as "Move to").
  const tableRef = useRef(null);
  const dragMove = useRef(null);
  // Right click on a row: its menu (open, sub-task, done, duplicate, move, delete).
  const [ctx, setCtx] = useState(null); // { x, y, id, stage }
  const itemsRef = useRef(items);
  itemsRef.current = items;
  dragMove.current = onBulkMove && (moveGroups || []).length > 0 ? { onBulkMove, moveGroups, items } : null;
  useEffect(() => {
    const root = tableRef.current;
    if (!root || typeof root.addEventListener !== 'function') return undefined;
    let dragId = null;
    let from = null;
    let over = null;
    const clear = () => { if (over) over.style.outline = ''; over = null; };
    const down = (e) => {
      const row = e.target.closest?.('[data-drag-row]');
      // Typing in a name keeps the text cursor; anything else on the name block can start a drag.
      // Under a finger a draggable row would turn a swipe into a move: touch uses the row menu's "Move to".
      if (row) row.draggable = e.pointerType !== 'touch' && !!dragMove.current && !e.target.closest('input, textarea');
    };
    const start = (e) => {
      const row = e.target.closest?.('[data-drag-row]');
      if (!row || !dragMove.current) return;
      dragId = Number(row.dataset.dragRow);
      from = row.closest('[data-drop-group]')?.dataset.dropGroup ?? null;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragId));
    };
    const overGroup = (e) => {
      if (dragId === null) return;
      const g = e.target.closest?.('[data-drop-group]');
      if (!g || g.dataset.dropGroup === from || g.dataset.dropGroup === 'none') { clear(); return; }
      e.preventDefault();
      if (over !== g) { clear(); over = g; g.style.outline = '2px solid #D4621A'; g.style.outlineOffset = '4px'; }
    };
    const drop = (e) => {
      const g = over;
      const id = dragId;
      clear(); dragId = null;
      if (!g || id === null || !dragMove.current) return;
      e.preventDefault();
      const { onBulkMove: move, moveGroups: groups, items: all } = dragMove.current;
      const group = groups.find((x) => String(x.id) === g.dataset.dropGroup);
      const item = all.find((t) => t.id === id);
      if (group && item) move([item], group);
    };
    const end = () => { clear(); dragId = null; };
    root.addEventListener('pointerdown', down);
    root.addEventListener('dragstart', start);
    root.addEventListener('dragover', overGroup);
    root.addEventListener('drop', drop);
    root.addEventListener('dragend', end);
    const context = (e) => {
      const cell = e.target.closest?.('[data-cell]');
      const id = cell ? Number(String(cell.dataset.cell).split(':')[0]) : NaN;
      if (!Number.isFinite(id) || id < 0 || !itemsRef.current.some((t) => t.id === id)) return;
      e.preventDefault();
      setCtx({ x: e.clientX, y: e.clientY, id, stage: 'menu' });
    };
    root.addEventListener('contextmenu', context);
    return () => {
      root.removeEventListener('contextmenu', context);
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('dragstart', start);
      root.removeEventListener('dragover', overGroup);
      root.removeEventListener('drop', drop);
      root.removeEventListener('dragend', end);
    };
  }, []);
  const rowMenu = (e, t) => {
    if (typeof t.id !== 'number' || t.id < 0) return;
    setCtx({ x: e?.nativeEvent?.pageX || 0, y: e?.nativeEvent?.pageY || 0, id: t.id, stage: 'menu' });
  };
  const toggleSel = (ids, on) => setSel((cur) => { const n = new Set(cur); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  useEffect(() => { // forget ticks for rows that are gone (deleted, filtered out)
    setSel((cur) => { const have = new Set(items.map((t) => t.id)); const n = new Set([...cur].filter((id) => have.has(id))); return n.size === cur.size ? cur : n; });
  }, [items]);
  useEffect(() => { if (editNameId) { setNameEdit(editNameId); onEditNameDone?.(); } }, [editNameId]); // eslint-disable-line react-hooks/exhaustive-deps
  // The name block always stays in view when the table scrolls sideways, plus the first `pinned` columns.
  const NAME_BLOCK = nameW + UPD;
  const stickyName = { position: 'sticky', left: 0, zIndex: 4 };
  const canManage = !!access?.manage;
  const canAdd = !!access?.add;
  const word = itemWordOf(board);
  const progressMap = useMemo(() => progressMapOf(board.items), [board.items]);
  // A column with a group_id belongs to that group only; the others are shown in every group.
  // Each group lays out its own slots left to right: { key, c, ci (index in `columns`, -1 = name), width, sticky, x }.
  const layoutOf = useMemo(() => {
    const cache = new Map();
    const index = new Map(columns.map((c, ci) => [String(c.id), ci]));
    return (gid) => {
      const key = gid ?? 'none';
      if (cache.has(key)) return cache.get(key);
      // The task column and the first `pinned` columns stay put when scrolling sideways, stacked in their order.
      let x = 0; let stuck = 0; let vi = 0;
      const list = [];
      keys.forEach((k) => {
        let slot;
        if (k === NAME_KEY) slot = { key: k, ci: -1, width: NAME_BLOCK, sticky: { position: 'sticky', left: stuck, zIndex: 4 } };
        else if (k === COMMENTS_KEY) slot = { key: k, width: COMMENTS_W, sticky: null };
        else {
          const ci = index.get(k);
          const c = columns[ci];
          if (!c || (c.group_id && c.group_id !== gid)) return;
          slot = { key: k, c, ci, width: c.width, sticky: vi < pinned ? { position: 'sticky', left: stuck, zIndex: 3 } : null };
          vi += 1;
        }
        slot.x = x;
        x += slot.width;
        if (slot.sticky) stuck += slot.width;
        list.push(slot);
      });
      const out = { list, keys: list.map((e) => e.key), width: x + ADD_W };
      cache.set(key, out);
      return out;
    };
  }, [columns, keys, NAME_BLOCK, pinned]);
  const tableWidth = nameW + UPD + columns.reduce((s, c) => s + c.width, 0) + COMMENTS_W + ADD_W;
  useColumnDrag(tableRef, { onDrop: (key, target, after) => onOrderChange?.(placeKey(order || keys, key, target, after)), colors, accent: BRAND });
  // When the order changes (a drag or the column menu), every cell slides from where it was to where it is now.
  const reducedMotion = useReducedMotion();
  const lastPlaces = useRef(null);
  useLayoutEffect(() => {
    const places = new Map([...(tableRef.current?.querySelectorAll?.('[data-col-group]') || [])].map((el) => {
      const raw = el.dataset.colGroup;
      const gid = groups.find((g) => String(g.id) === raw)?.id ?? (raw === 'none' ? null : raw);
      return [raw, new Map(layoutOf(gid).list.map((e) => [e.key, e.x]))];
    }));
    const before = lastPlaces.current;
    const signature = keys.join();
    lastPlaces.current = { signature, places };
    if (!before || before.signature === signature) return;
    setFocus(null);
    if (reducedMotion) return;
    tableRef.current.querySelectorAll('[data-col-group]').forEach((box) => {
      if (box.dataset.noSlide) { delete box.dataset.noSlide; return; } // a drag already slid this one into place
      const was = before.places.get(box.dataset.colGroup);
      const now = places.get(box.dataset.colGroup);
      if (!was || !now) return;
      box.querySelectorAll('[data-col-slot]').forEach((el) => {
        const key = el.dataset.colSlot;
        const dx = (was.get(key) ?? now.get(key)) - now.get(key);
        if (dx) el.animate?.([{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
      });
    });
  });
  const [openParents, setOpenParents] = useState(() => new Set());
  // A "Finished" filter is about the sub-tasks, so they open by themselves each time it changes (and can be folded after).
  useEffect(() => {
    if (expandKey) setOpenParents(new Set(items.filter((t) => t.parent_id).map((t) => t.parent_id)));
  }, [expandKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Speed (M14): a big group draws its first rows and a "Show more" line, not hundreds of rows at once.
  const [shown, setShown] = useState(() => new Map());
  const limitOf = (gid) => shown.get(gid ?? 'none') || pageSize;

  // Groups as shown: the board's groups, plus "No group" when some items have none.
  // The board's filters and search have already narrowed `items`; a group's own filter narrows that group again.
  const blocks = useMemo(() => groupBlocks(groups, items, noGroupName).map((b) => {
    const filter = groupFilters[groupBy ? `by:${groupBy}:${b.group.id ?? 'none'}` : String(b.group.id ?? 'none')] || EMPTY_FILTER;
    const fields = filterFields(filterColumns, filterCtx.items, filterCtx, b.group.id, word);
    const on = activeRules(filter, fields).length + viewCount(filter.view);
    let { top, children } = b;
    // The board-style filters first, by the board's own code, over this group's tasks and all their steps.
    if (viewCount(filter.view)) {
      const family = [...top];
      for (let i = 0; i < family.length; i += 1) family.push(...(children.get(family[i].id) || []));
      const passed = applyViewFilters(family, filter.view, { meId: filterCtx.meId, columns: filterColumns, values: filterCtx.values, people });
      ({ top, children } = itemsInGroup(passed.map((t) => (t.parent_id ? t : { ...t, business_section_id: null })), null));
      const own = new Map(b.top.map((t) => [t.id, t])); // the rows themselves, as they were
      top = top.map((t) => own.get(t.id) || t);
    }
    return { ...b, filter, fields, on, every: b.top, allChildren: b.children, children, top: applyFilter(top, filter, fields, filterCtx) };
  }), [groups, items, noGroupName, groupFilters, groupBy, filterColumns, filterCtx, people, word]);
  // Like the board: a group's "Finished" or "Assigned" filter opens the steps, once each time it changes.
  const groupExpand = blocks.map((b) => (b.filter.view?.done || b.filter.view?.assign ? `${b.group.id}:${JSON.stringify([b.filter.view.done, b.filter.view.assign])}` : '')).join('');
  useEffect(() => {
    if (!groupExpand) return;
    const ids = blocks.filter((b) => b.filter.view?.done || b.filter.view?.assign).flatMap((b) => [...b.children.keys()]);
    setOpenParents((cur) => new Set([...cur, ...ids]));
  }, [groupExpand]); // eslint-disable-line react-hooks/exhaustive-deps
  // A ticked task a filter has just hidden is unticked, so "Delete" and "Move" only touch what can be seen.
  useEffect(() => {
    const hidden = new Set();
    for (const b of blocks) {
      if (!b.on) continue;
      const kept = new Set(b.top.map((t) => t.id));
      for (const t of b.every) if (!kept.has(t.id)) { hidden.add(t.id); for (const c of b.allChildren.get(t.id) || []) hidden.add(c.id); }
    }
    setSel((cur) => ([...cur].some((id) => hidden.has(id)) ? new Set([...cur].filter((id) => !hidden.has(id))) : cur));
  }, [blocks]);
  const menuBlock = filterMenu && blocks.find((b) => b.group.id === filterMenu.gid);

  // Phone: what is still to do comes first and the finished tasks wait behind one line, so the list is short.
  const [doneShown, setDoneShown] = useState(() => new Set());
  const listOf = (b) => {
    if (!foldDone || b.on) return { list: b.top, hidden: 0, done: 0 };
    const todo = b.top.filter((t) => !t.is_done);
    const done = b.top.filter((t) => t.is_done);
    if (!todo.length || doneShown.has(b.group.id ?? 'none')) return { list: [...todo, ...done], hidden: 0, done: todo.length ? done.length : 0 };
    return { list: todo, hidden: done.length, done: done.length };
  };

  // Rows in reading order, for arrow-key moves.
  const rows = useMemo(() => {
    const out = [];
    for (const b of blocks) {
      if (collapsed.has(b.group.id)) continue;
      for (const t of listOf(b).list.slice(0, shown.get(b.group.id ?? 'none') || pageSize)) {
        out.push(t);
        if (openParents.has(t.id)) for (const c of b.children.get(t.id) || []) out.push(c);
      }
    }
    return out;
  }, [blocks, collapsed, openParents, shown, foldDone, doneShown]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.defaultPrevented) return;
      if (!focus) return;
      const r = rowsRef.current;
      const rowIdx = r.findIndex((t) => t.id === focus.itemId);
      const colIdx = focus.col; // -1 = name
      const move = (dr, dc) => {
        const nr = Math.min(Math.max(rowIdx + dr, 0), r.length - 1);
        // Left and right follow the order on screen, among the columns the row's group shows.
        const across = layoutOf(r[nr]?.business_section_id ?? null).list.filter((e) => e.key !== COMMENTS_KEY).map((e) => e.ci);
        const at = across.indexOf(colIdx);
        const nc = at < 0 ? -1 : across[Math.min(Math.max(at + dc, 0), across.length - 1)];
        if (r[nr]) setFocus({ itemId: r[nr].id, col: nc });
        e.preventDefault();
      };
      if (e.key === 'ArrowDown') move(1, 0);
      else if (e.key === 'ArrowUp') move(-1, 0);
      else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) move(0, 1);
      else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) move(0, -1);
      else if (e.key === 'Escape') setFocus(null);
      else if (e.key === 'Enter' || e.key === 'F2') {
        const item = r[rowIdx];
        if (!item) return;
        e.preventDefault();
        const el = document.querySelector(`[data-cell="${item.id}:${colIdx}"]`);
        const rect = el?.getBoundingClientRect();
        const anchor = rect ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height } : null;
        if (colIdx === -1) onOpenItem(item.id);
        else if (canEditColumn(columns[colIdx]) && mayEdit(item, columns[colIdx])) onOpenCell(anchor, item, columns[colIdx]);
      } else if (e.key === 'o' || e.key === 'O') {
        const item = r[rowIdx];
        if (item) { e.preventDefault(); onOpenItem(item.id); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focus, columns, layoutOf, setFocus, onOpenCell, onOpenName, onOpenItem]);

  const toggleParent = (id) => setOpenParents((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // The sub-tasks of a task: their own small table under it (name, owner, status, date), with an add line.
  const subColumns = useMemo(() => {
    const first = (pred) => savedColumns.find(pred);
    return [first((c) => c.kind === 'person'), first((c) => c.kind === 'status'), first((c) => c.kind === 'date' || c.kind === 'timeline'), first((c) => c.kind === 'finished_date')].filter(Boolean);
  }, [savedColumns]);
  // A task's steps are rows of the same table, indented inside the task: the name starts further right than the
  // task's own, and Owner / Status / Date sit under the same columns, so columns line up from top to bottom.
  const SUB_INDENT = compact ? 30 : 52;
  // Sub-items are drawn as small rows under their task: shorter and with smaller type.
  const subH = Math.max(24, Math.round(rowH * 0.78));
  const subIds = new Set(subColumns.map((c) => c.id));
  const subBg = colors.gray[50];

  const renderSubRows = (kids, block, depth) => kids.map((k) => {
    const own = block.children.get(k.id) || [];
    const open = openParents.has(k.id);
    const prog = own.length ? progressMap.get(k.id) : null;
    const left = SUB_INDENT + depth * (compact ? 12 : 20);
    return (
      <View key={k.id}>
        <View style={{ flexDirection: 'row', height: subH, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: subBg }}>
          {layoutOf(block.group.id).list.map(({ key, c, width, sticky }, at, all) => {
            if (key === NAME_KEY) return (
          <View key={key} dataSet={{ colSlot: key }} style={[{ flexDirection: 'row', backgroundColor: subBg, height: subH }, sticky]}>
            <View style={{ width: 6, backgroundColor: paletteHex(block.group.color), opacity: 0.55 }} />
            <View style={{ width: nameW - 6, height: subH, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: left, paddingRight: spacing.sm, borderRightWidth: 1, borderColor: colors.gray[200] }}>
              <View pointerEvents="none" style={{ position: 'absolute', left: left - 18, top: 0, bottom: 0, width: 2, backgroundColor: colors.gray[300] }} />
              {own.length ? (
                <Pressable onPress={() => toggleParent(k.id)} hitSlop={6} accessibilityLabel={open ? 'Hide steps' : 'Show steps'}>
                  <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={13} color={colors.gray[600]} />
                </Pressable>
              ) : (
                <Pressable onPress={() => mayEdit(k) && onSetDone?.(k)} hitSlop={6} accessibilityLabel={k.is_done ? 'Mark not done' : k.needs_review ? 'Submit for review' : 'Mark done'}>
                  <Ionicons name={k.is_done ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={k.is_done ? colors.green[600] : colors.gray[400]} />
                </Pressable>
              )}
              {nameEdit === k.id && mayEdit(k) ? (
                <MentionAddInput
                  autoFocus selectTextOnFocus keep initialValue={k.title} accessibilityLabel={`Name of ${k.title}`}
                  onBlurText={(v) => { v = v.trim(); setNameEdit(null); if (v && v !== k.title) onRenameItem(k, v); }}
                  onSubmit={(v) => { setNameEdit(null); if (v && v !== k.title) onRenameItem(k, v); }}
                  onEscape={() => setNameEdit(null)}
                  style={{ flex: 1, height: subH - 8, paddingHorizontal: 6, fontSize: 13, color: colors.gray[900], backgroundColor: colors.white, borderWidth: 2, borderColor: BRAND, borderRadius: 2, outlineStyle: 'none' }}
                />
              ) : (
                <Pressable onPress={() => onOpenItem(k.id)} onLongPress={compact ? (e) => rowMenu(e, k) : undefined} delayLongPress={400} accessibilityLabel={`Open ${k.title}`} style={{ flex: 1, height: subH, justifyContent: 'center', cursor: 'pointer' }}>
                  <Text numberOfLines={1} style={{ fontSize: 12, color: k.is_done ? colors.gray[400] : colors.gray[800], textDecorationLine: k.is_done ? 'line-through' : 'none' }}><Tr>{k.title}</Tr></Text>
                </Pressable>
              )}
              {prog && (
                <View accessibilityLabel={`${prog.done} of ${prog.total} steps done`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <ProgressDot pct={prog.pct} size={16} stroke={2.5} />
                  <Text style={{ fontSize: 11, color: colors.gray[600] }}>{prog.done}/{prog.total}</Text>
                </View>
              )}
              {!compact && <Pressable onPress={() => onOpenItem(k.id)} hitSlop={4} accessibilityLabel={`Open ${k.title}`} style={({ hovered }) => ({ padding: 3, borderRadius: 4, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
                <Ionicons name="expand-outline" size={14} color={colors.gray[500]} />
              </Pressable>}
            </View>
            <Pressable
              onPress={() => onOpenItem(k.id, 'updates')}
              accessibilityLabel={`Updates of ${k.title}`}
              style={({ hovered }) => ({ width: UPD, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.brand[50] : 'transparent' })}
            >
              <Ionicons name={k.comment_count > 0 ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'} size={17} color={k.comment_count > 0 ? BRAND : colors.gray[400]} />
              {k.comment_count > 0 && (
                <View style={{ position: 'absolute', top: 4, right: 6, minWidth: 14, height: 14, borderRadius: 7, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 }}>
                  <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>{k.comment_count}</Text>
                </View>
              )}
            </Pressable>
          </View>
            );
            if (!c) return <View key={key} dataSet={{ colSlot: key }} style={{ width, borderRightWidth: at < all.length - 1 ? 1 : 0, borderColor: colors.gray[200] }} />;
            return (
              <View key={key} dataSet={{ colSlot: key }} style={[{ width: c.width, height: subH, overflow: 'hidden', borderRightWidth: 1, borderColor: colors.gray[200] }, sticky ? [sticky, { backgroundColor: subBg }] : null]}>
                {subIds.has(c.id) ? (
                  <Cell item={k} column={c} values={values} people={people} width={c.width} focused={false}
                    onOpen={(e, item, column) => onOpenCell(anchorOf(e), item, column)} onToggle={onToggleValue} />
                ) : null}
              </View>
            );
          })}
        </View>
        {open && own.length > 0 && renderSubRows(own, block, depth + 1)}
      </View>
    );
  });

  const renderSubTasks = (parent, kids, block) => (
    <View>
      {renderSubRows(kids, block, 0)}
      {canAdd && (
        <View style={{ flexDirection: 'row', height: subH, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: subBg }}>
          <View style={[{ flexDirection: 'row', backgroundColor: subBg, height: subH }, stickyName]}>
            <View style={{ width: 6, backgroundColor: paletteHex(block.group.color), opacity: 0.55 }} />
            <View style={{ width: nameW - 6 + UPD, height: subH, justifyContent: 'center', borderRightWidth: 1, borderColor: colors.gray[200] }}>
              <View pointerEvents="none" style={{ position: 'absolute', left: SUB_INDENT - 18, top: 0, bottom: '50%', width: 2, backgroundColor: colors.gray[300] }} />
              <MentionAddInput
                placeholder="+ Add subitem"
                accessibilityLabel="Add a subitem"
                onSubmit={(text) => onAddItem(text, block.group.id, { parent_id: parent.id })}
                style={{ height: subH - 4, paddingLeft: SUB_INDENT + 4, paddingRight: spacing.sm, fontSize: 13, color: colors.gray[900], outlineStyle: 'none' }}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );

  const renderRow = (t, block, depth) => {
    const kids = block.children.get(t.id) || [];
    const open = openParents.has(t.id);
    const focusedHere = focus?.itemId === t.id;
    const hasKids = kids.length > 0;
    const prog = hasKids ? progressMap.get(t.id) : null;
    const rule = colorOf ? colorOf(t) : null;
    const linkedFrom = board.backlinks?.[t.id]?.length || 0;
    return (
      <View key={t.id}>
        <View style={{ flexDirection: 'row', height: rowH, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white, opacity: t.pending ? 0.55 : 1 }}>
          {layoutOf(block.group.id).list.map(({ key, c, ci, sticky }) => {
            if (key === NAME_KEY) return (
          <View key={key} dataSet={{ colSlot: key }} style={[{ flexDirection: 'row', backgroundColor: colors.white, height: rowH }, sticky]}>
          <View style={{ width: 6, backgroundColor: paletteHex(rule || block.group.color) }} />
          <View
            dataSet={depth === 0 && typeof t.id === 'number' ? { cell: `${t.id}:-1`, dragRow: String(t.id) } : { cell: `${t.id}:-1` }}
            style={{
              width: nameW - 6, flexDirection: 'row', alignItems: 'center', gap: compact ? 4 : 6, paddingLeft: compact ? 6 : spacing.sm,
              paddingRight: spacing.xs, borderRightWidth: 1, borderColor: colors.gray[200],
              backgroundColor: sel.has(t.id) ? colors.brand[50] : rule ? `${paletteHex(rule)}26` : 'transparent',
              outlineStyle: focusedHere && focus.col === -1 ? 'solid' : 'none', outlineWidth: 2, outlineColor: BRAND, outlineOffset: -2,
            }}
          >
            {(!compact || sel.size > 0) && <Pressable onPress={() => toggleSel([t.id], !sel.has(t.id))} hitSlop={6} accessibilityLabel={sel.has(t.id) ? `Unselect ${t.title}` : `Select ${t.title}`}>
              <Ionicons name={sel.has(t.id) ? 'checkbox' : 'square-outline'} size={17} color={sel.has(t.id) ? BRAND : colors.gray[300]} />
            </Pressable>}
            {(!compact || hasKids || open) ? (
              <Pressable onPress={() => toggleParent(t.id)} hitSlop={6} accessibilityLabel={open ? 'Hide subtasks' : 'Show subtasks'}>
                <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={14} color={hasKids ? colors.gray[600] : colors.gray[300]} />
              </Pressable>
            ) : <View style={{ width: 4 }} />}
            {nameEdit === t.id && mayEdit(t) ? (
              <MentionAddInput
                autoFocus selectTextOnFocus keep initialValue={t.title} accessibilityLabel={`Name of ${t.title}`}
                onBlurText={(v) => { v = v.trim(); setNameEdit(null); if (v && v !== t.title) onRenameItem(t, v); }}
                onSubmit={(v) => { setNameEdit(null); if (v && v !== t.title) onRenameItem(t, v); }}
                onEscape={() => setNameEdit(null)}
                style={{ flex: 1, height: rowH - 4, paddingHorizontal: 6, fontSize: 14, color: colors.gray[900], backgroundColor: colors.white, borderWidth: 2, borderColor: BRAND, borderRadius: 2, outlineStyle: 'none' }}
              />
            ) : (
              <Pressable
                onPress={() => { setFocus({ itemId: t.id, col: -1 }); onOpenItem(t.id); }}
                // Phones have no right click (and iPhone Safari sends none for a long press): hold a task for its menu.
                onLongPress={compact ? (e) => rowMenu(e, t) : undefined}
                delayLongPress={400}
                accessibilityLabel={`Open ${t.title}`}
                style={{ flex: 1, height: rowH, justifyContent: 'center', cursor: 'pointer' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {/* One of the person's top three on My to-dos: its place in the order to do them. */}
                  {!!t.top_rank && !t.is_done && (
                    <View accessibilityLabel={`Number ${t.top_rank} to do`} dataSet={{ tip: `Number ${t.top_rank} of the work to do first` }} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#fff' }}>{t.top_rank}</Text>
                    </View>
                  )}
                  <Text numberOfLines={compact ? 3 : rowH > 40 ? 2 : 1} style={{ flex: 1, fontSize: compact ? 13 : 14, lineHeight: compact ? 17 : undefined, color: t.is_done ? colors.gray[400] : colors.gray[800], textDecorationLine: t.is_done ? 'line-through' : 'none' }}>
                    {t.title}
                    {/* A step shown on its own (lifted out of its task while it is in the top three) names its task. */}
                    {!!t.top_parent?.title && <Text style={{ color: colors.gray[500], fontSize: compact ? 12 : 13 }}>{`  ·  ${t.top_parent.title}`}</Text>}
                  </Text>
                </View>
              </Pressable>
            )}
            {!!t.declined_at && t.declined_giver === meta.meId && (
              <View accessibilityLabel={`${t.declined_kind === 'transferred' ? 'Handed on' : 'Declined'} by ${t.declined_by_name}: ${t.declined_reason}`} dataSet={{ tip: `${t.declined_kind === 'transferred' ? 'Handed on' : 'Declined'} by ${t.declined_by_name}: ${t.declined_reason}` }} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, backgroundColor: colors.red[50] }}>
                <Ionicons name="arrow-undo" size={12} color={colors.red[600]} />
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: colors.red[700] }}>{t.declined_kind === 'transferred' ? 'Handed on' : 'Declined'}</Text>
              </View>
            )}
            {!!t.recurrence && <Ionicons name="repeat" size={compact ? 13 : 14} color={colors.gray[500]} accessibilityLabel="Repeats" />}
            {linkedFrom > 0 && (
              <View accessibilityLabel={`Linked from ${linkedFrom} other ${linkedFrom === 1 ? 'task' : 'tasks'}`} dataSet={{ tip: `Linked from ${linkedFrom} other ${linkedFrom === 1 ? 'task' : 'tasks'}. Open the task to see them.` }} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Ionicons name="link-outline" size={14} color={colors.gray[500]} />
                <Text style={{ fontSize: 11, color: colors.gray[600] }}>{linkedFrom}</Text>
              </View>
            )}
            {hasKids && prog && (
              <View accessibilityLabel={`${prog.done} of ${prog.total} steps done`} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                {!compact && <ProgressDot pct={prog.pct} size={18} />}
                <Text style={{ fontSize: 11, color: colors.gray[600] }}>{prog.done}/{prog.total}</Text>
              </View>
            )}
            {!compact && <Pressable onPress={() => onOpenItem(t.id)} hitSlop={4} accessibilityLabel={`Open ${t.title}`} style={({ hovered }) => ({ padding: 3, borderRadius: 4, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="expand-outline" size={15} color={colors.gray[500]} />
            </Pressable>}
          </View>
          <Pressable
            onPress={() => onOpenItem(t.id, 'updates')}
            accessibilityLabel={`Updates of ${t.title}`}
            style={({ hovered }) => ({ width: UPD, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.brand[50] : 'transparent' })}
          >
            <Ionicons name={t.comment_count > 0 ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'} size={19} color={t.comment_count > 0 ? BRAND : colors.gray[400]} />
            {t.comment_count > 0 && (
              <View style={{ position: 'absolute', top: 5, right: 6, minWidth: 14, height: 14, borderRadius: 7, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 }}>
                <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>{t.comment_count}</Text>
              </View>
            )}
          </Pressable>
          </View>
            );
            if (!c) return <View key={key} dataSet={{ colSlot: key }}><CommentsCell item={t} height={rowH} /></View>;
            return (
              <View key={key} dataSet={{ cell: `${t.id}:${ci}`, colSlot: key }} style={sticky ? [sticky, { backgroundColor: colors.white, height: rowH }] : undefined}>
                <Cell
                  item={t} column={c} values={values} people={people} width={c.width}
                  focused={focusedHere && focus.col === ci}
                  onOpen={(e, item, column) => { setFocus({ itemId: item.id, col: ci }); onOpenCell(anchorOf(e), item, column); }}
                  onToggle={onToggleValue}
                />
              </View>
            );
          })}
          <View style={{ width: ADD_W }} />
        </View>
        {open && renderSubTasks(t, kids, block)}
      </View>
    );
  };

  return (
    <Metrics.Provider value={metrics}>
    <View
      ref={tableRef}
      // Compact: a native momentum swipe sideways that does not hand the gesture to the page (no bounce, no browser back).
      style={[{ flex: 1, overflow: 'auto' }, compact && { overscrollBehaviorX: 'contain', WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }]}
    >
      <View style={{ width: Math.max(tableWidth, 600), paddingBottom: 120, paddingTop: compact ? spacing.sm : 0 }}>
        {blocks.map((b) => {
          const isCollapsed = collapsed.has(b.group.id);
          const marks = sortMarks ? sortMarks(b.group.id) : {};
          const { list, hidden, done } = listOf(b);
          const gkey = b.group.id ?? 'none';
          return (
            <View key={b.group.id ?? 'none'} dataSet={{ dropGroup: typeof b.group.id === 'number' ? String(b.group.id) : 'none', colGroup: String(b.group.id ?? 'none') }} style={{ marginBottom: compact ? spacing.lg : spacing.xl, width: layoutOf(b.group.id).width }}>
              {/* Sticky: scrolling the columns sideways leaves the group name where it is. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: compact ? spacing.sm : 0, position: 'sticky', left: 0, alignSelf: 'flex-start', zIndex: 5 }}>
                <Pressable onPress={() => onToggleGroup(b.group.id)} hitSlop={6} accessibilityLabel={isCollapsed ? 'Expand group' : 'Collapse group'}>
                  <Ionicons name={isCollapsed ? 'chevron-forward' : 'chevron-down'} size={18} color={paletteHex(b.group.color)} />
                </Pressable>
                {list.length > 0 && (() => {
                  const ids = list.map((t) => t.id); const all = ids.every((id) => sel.has(id));
                  return (
                    <Pressable onPress={() => toggleSel(ids, !all)} hitSlop={6} accessibilityLabel={all ? 'Unselect the group' : 'Select the whole group'}>
                      <Ionicons name={all ? 'checkbox' : 'square-outline'} size={16} color={all ? BRAND : colors.gray[400]} />
                    </Pressable>
                  );
                })()}
                <Pressable disabled={!canAdd} onPress={(e) => onGroupMenu(anchorOf(e), b.group)}>
                  <Text style={{ fontSize: 17, fontWeight: '600', color: b.group.color === 'grey' ? colors.gray[600] : paletteHex(b.group.color) }}>{b.group.name}</Text>
                </Pressable>
                <Text style={{ fontSize: 13, color: colors.gray[500] }}>{b.on ? `${b.top.length} of ${b.every.length}` : b.top.length} {b.every.length === 1 ? word.toLowerCase() : plural(word.toLowerCase())}</Text>
                <GroupFilterButton count={b.on} groupName={b.group.name} touch={compact} onPress={(e) => { setFocus(null); setFilterMenu({ anchor: anchorOf(e), gid: b.group.id }); }} />
                {ownSortGroups?.has(String(b.group.id ?? 'none')) && (
                  <Pressable onPress={() => onResetGroupSort(b.group.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Reset sorting of ${b.group.name}`} dataSet={{ tip: 'This group has its own sorting. Click to follow the board again.' }}
                    style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: hovered ? colors.brand[100] : colors.brand[50] })}>
                    <Ionicons name="swap-vertical" size={12} color={BRAND} />
                    <Text style={{ fontSize: 12, color: BRAND, fontWeight: '600' }}>Reset sorting</Text>
                  </Pressable>
                )}
              </View>
              {!isCollapsed && (
                <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], overflow: 'clip', backgroundColor: colors.white }}>
                  {/* The header row stays at the top of the table while its group scrolls under it (every width). */}
                  <View dataSet={{ colRow: '1' }} style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.gray[200], position: 'sticky', top: 0, zIndex: 6, backgroundColor: colors.white }}>
                    {layoutOf(b.group.id).list.map(({ key, c, width, sticky }) => {
                      const openMenu = (e, col, sortFirst) => onColumnMenu(anchorOf(e), col, layoutOf(b.group.id).keys, b.group.id, sortFirst);
                      const mark = marks[c ? String(c.id) : key];
                      if (c) return <HeaderCell key={key} column={c} width={c.width} canManage={canManage} sticky={sticky} onResize={resizeColumn} onMenu={openMenu} onRename={onRenameColumn} mark={mark} />;
                      // The task and comments headings have no settings of their own: their menu only moves them.
                      const title = key === NAME_KEY ? word : 'Comments';
                      const fixed = { id: key, title, fixed: true };
                      const label = (
                        <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center' }}>
                          <Pressable
                            onPress={(e) => openMenu(e, fixed)}
                            accessibilityLabel={`${title} column`}
                            style={({ hovered }) => ({ flex: 1, minWidth: 0, height: headH - 1, justifyContent: 'center', alignItems: 'center', backgroundColor: hovered ? colors.gray[100] : 'transparent', cursor: 'grab' })}
                          >
                            <Text numberOfLines={1} style={{ fontSize: 13, color: colors.gray[600], fontWeight: '500' }}>{title}</Text>
                          </Pressable>
                          {!!mark && <SortMark mark={mark} title={title} onPress={(e) => openMenu(e, fixed, true)} />}
                        </View>
                      );
                      if (key === NAME_KEY) {
                        return (
                          <View key={key} dataSet={{ colKey: key, colSlot: key, colTitle: title }} style={[{ flexDirection: 'row', backgroundColor: colors.white, userSelect: 'none', WebkitTouchCallout: 'none' }, sticky]}>
                            <View style={{ width: 6, backgroundColor: paletteHex(b.group.color) }} />
                            <View style={{ width: width - 6, height: headH, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderColor: colors.gray[200] }}>
                              {label}
                              <ResizeGrip onResize={(w, final) => resizeColumn('name', w, final)} startWidth={nameW} height={headH} />
                            </View>
                          </View>
                        );
                      }
                      return (
                        <View key={key} dataSet={{ colKey: key, colSlot: key, colTitle: title }} style={{ width, height: headH, justifyContent: 'center', alignItems: 'center', borderRightWidth: 1, borderColor: colors.gray[200], userSelect: 'none', WebkitTouchCallout: 'none' }}>
                          {label}
                        </View>
                      );
                    })}
                    <Pressable
                      disabled={!canManage}
                      onPress={(e) => onAddColumn(anchorOf(e), typeof b.group.id === 'number' ? b.group.id : null)}
                      accessibilityLabel={`Add column to ${b.group.name}`}
                      style={({ hovered }) => ({ width: ADD_W, height: headH, alignItems: 'center', justifyContent: 'center', backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
                    >
                      {canManage && <Ionicons name="add" size={18} color={colors.gray[600]} />}
                    </Pressable>
                  </View>
                  {list.slice(0, limitOf(b.group.id)).map((t) => renderRow(t, b, 0))}
                  {b.on > 0 && !b.top.length && b.every.length > 0 && <GroupFilterEmpty word={word} onClear={() => changeFilter(b.group.id, () => null)} />}
                  {list.length > limitOf(b.group.id) && (
                    <Pressable
                      onPress={() => setShown((m) => new Map(m).set(b.group.id ?? 'none', limitOf(b.group.id) + pageSize))}
                      style={({ hovered }) => ({ height: rowH, justifyContent: 'center', paddingLeft: spacing.lg + 18, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.gray[50] : colors.white })}
                    >
                      <Text style={{ fontSize: 13, color: BRAND, fontWeight: '600' }}>Show {Math.min(pageSize, list.length - limitOf(b.group.id))} more of {list.length - limitOf(b.group.id)}</Text>
                    </Pressable>
                  )}
                  {done > 0 && (
                    <Pressable
                      onPress={() => setDoneShown((cur) => { const n = new Set(cur); if (hidden) n.add(gkey); else n.delete(gkey); return n; })}
                      accessibilityLabel={hidden ? `Show ${done} finished` : `Hide ${done} finished`}
                      style={{ height: 44, borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.gray[50] }}
                    >
                      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: spacing.md, position: 'sticky', left: 0, alignSelf: 'flex-start' }}>
                        <Ionicons name={hidden ? 'chevron-forward' : 'chevron-down'} size={16} color={colors.gray[600]} />
                        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray[700] }}>{hidden ? 'Show' : 'Hide'} {done} finished</Text>
                      </View>
                    </Pressable>
                  )}
                  {canAdd && <AddItemRow color={b.group.color} word={word} width={nameW + UPD} onAdd={(title) => onAddItem(title, b.group.id, newTaskFields(b.filter, b.fields))} />}
                  <SummaryRow items={b.top} slots={layoutOf(b.group.id).list} values={values} colors={colors} />
                </View>
              )}
            </View>
          );
        })}
        {canAdd && (
          <Pressable disabled={!!addingGroup} onPress={onAddGroup} accessibilityState={{ busy: !!addingGroup, disabled: !!addingGroup }} style={({ hovered }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300], opacity: addingGroup ? 0.6 : 1, cursor: addingGroup ? 'progress' : 'pointer', backgroundColor: hovered && !addingGroup ? colors.gray[100] : colors.white })}>
            {addingGroup ? <ActivityIndicator size="small" color={colors.gray[700]} /> : <Ionicons name="add" size={16} color={colors.gray[700]} />}
            <Text style={{ fontSize: 14, color: colors.gray[700] }}>{addingGroup ? 'Adding group...' : 'Add new group'}</Text>
            <Hint text="A group is a section of the board, like To-Do or Completed. Tasks live inside groups. You can rename, colour, move or duplicate a group from its name." size={14} />
          </Pressable>
        )}
      </View>
    </View>
    {sel.size > 0 && (
      <View {...glass('capsule')} style={[{ position: 'fixed', bottom: 28, left: 0, right: 0, alignSelf: 'center', marginHorizontal: 'auto', width: 'fit-content', zIndex: 50, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.white }, compact && { position: 'absolute', bottom: 8, maxWidth: '94%', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs, borderRadius: radius.lg }]}>
        <View style={{ minWidth: 26, height: 26, borderRadius: 13, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{sel.size}</Text>
        </View>
        <Text style={{ fontSize: 14, color: colors.gray[800] }}>{sel.size === 1 ? `${word} selected` : `${plural(word)} selected`}</Text>
        {!!onBulkCopy && (
          <Pressable onPress={async () => {
            const text = onBulkCopy(items.filter((t) => sel.has(t.id)));
            try { await navigator.clipboard.writeText(text); showToast({ message: 'Copied. Paste it into Excel or Google Sheets', tone: 'success', icon: 'copy' }); } catch { showToast({ message: 'Could not copy. Press Ctrl+C instead', icon: 'alert-circle-outline' }); }
          }} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Ionicons name="clipboard-outline" size={16} color={colors.gray[700]} /><Text style={{ fontSize: 14, color: colors.gray[800] }}>Copy</Text>
          </Pressable>
        )}
        {canAdd && !!onBulkDuplicate && (
          <Pressable disabled={bulkBusy} onPress={async () => { setBulkBusy(true); await onBulkDuplicate(items.filter((t) => sel.has(t.id))); setBulkBusy(false); setSel(new Set()); }} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Ionicons name="copy-outline" size={16} color={colors.gray[700]} /><Text style={{ fontSize: 14, color: colors.gray[800] }}>Duplicate</Text>
          </Pressable>
        )}
        {!!onBulkMove && (moveGroups || []).length > 0 && (
          <View>
            <Pressable disabled={bulkBusy} onPress={() => setMoveOpen((v) => !v)} accessibilityLabel="Move to another group" style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered || moveOpen ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="arrow-forward-circle-outline" size={16} color={colors.gray[700]} /><Text style={{ fontSize: 14, color: colors.gray[800] }}>Move to</Text>
            </Pressable>
            {moveOpen && (
              <View {...glass('menu')} style={{ position: 'absolute', bottom: 44, left: 0, minWidth: 220, maxHeight: 320, borderRadius: radius.lg, paddingVertical: 6, backgroundColor: colors.white }}>
                <ScrollView>
                  {moveGroups.map((g) => (
                    <Pressable key={g.id} onPress={async () => {
                      setMoveOpen(false); setBulkBusy(true);
                      await onBulkMove(items.filter((t) => sel.has(t.id) && !t.parent_id), g);
                      setBulkBusy(false); setSel(new Set());
                    }} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
                      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: paletteHex(g.color) }} />
                      <Text numberOfLines={1} style={{ fontSize: 14, color: colors.gray[800], flexShrink: 1 }}>{g.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        )}
        {!!onBulkDelete && (
          <Pressable disabled={bulkBusy} onPress={async () => {
            const rows = items.filter((t) => sel.has(t.id));
            const ok = await confirmDialog({ title: `Delete ${rows.length} ${rows.length === 1 ? word.toLowerCase() : plural(word.toLowerCase())}?`, message: 'They go to the recycle bin for 90 days. Ones you may not delete are skipped.', confirmLabel: 'Delete', destructive: true });
            if (!ok) return;
            setBulkBusy(true); await onBulkDelete(rows); setBulkBusy(false); setSel(new Set());
          }} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.red[50] : 'transparent' })}>
            <Ionicons name="trash-outline" size={16} color={colors.red[600]} /><Text style={{ fontSize: 14, color: colors.red[600] }}>Delete</Text>
          </Pressable>
        )}
        <Pressable onPress={() => setSel(new Set())} accessibilityLabel="Clear selection" hitSlop={6}><Ionicons name="close" size={18} color={colors.gray[500]} /></Pressable>
      </View>
    )}
    {!!menuBlock && (
      <GroupFilterPanel
        key={filterKeyOf(filterMenu.gid)} anchor={filterMenu.anchor} onClose={() => setFilterMenu(null)}
        groupName={menuBlock.group.name} fields={menuBlock.fields} filter={menuBlock.filter} onChange={(change) => changeFilter(filterMenu.gid, change)}
        items={menuBlock.every} ctx={filterCtx} columns={filterColumns} people={people} groupId={filterMenu.gid} shown={menuBlock.top.length} total={menuBlock.every.length} word={word}
      />
    )}
    {ctx && (() => {
      const t = items.find((x) => x.id === ctx.id);
      if (!t) return null;
      const close = () => setCtx(null);
      const Row = ({ icon, label, onPress, danger }) => (
        <Pressable onPress={onPress} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md, backgroundColor: hovered ? (danger ? colors.red[50] : colors.gray[100]) : 'transparent' })}>
          <Ionicons name={icon} size={16} color={danger ? colors.red[600] : colors.gray[700]} />
          <Text style={{ fontSize: 14, color: danger ? colors.red[600] : colors.gray[900] }}>{label}</Text>
        </Pressable>
      );
      return (
        <Popover visible anchor={{ x: ctx.x, y: ctx.y, width: 0, height: 0 }} onClose={close} width={230}>
          {ctx.stage === 'move' ? (
            <ScrollView style={{ maxHeight: 300 }}>
              {(moveGroups || []).map((g) => (
                <Pressable key={g.id} onPress={() => { close(); onBulkMove([t], g); }} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 9, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: paletteHex(g.color) }} />
                  <Text numberOfLines={1} style={{ fontSize: 14, color: colors.gray[900], flexShrink: 1 }}>{g.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View>
              <Row icon="expand-outline" label={`Open ${word.toLowerCase()}`} onPress={() => { close(); onOpenItem(t.id); }} />
              <Row icon="chatbubble-ellipses-outline" label="Updates" onPress={() => { close(); onOpenItem(t.id, 'updates'); }} />
              {canAdd && <Row icon="git-network-outline" label="Add a sub-task" onPress={() => { close(); onOpenItem(t.id, 'subtasks'); }} />}
              {compact && !t.parent_id && <Row icon="checkbox-outline" label="Select" onPress={() => { close(); toggleSel([t.id], !sel.has(t.id)); }} />}
              {mayEdit(t) && <Row icon={t.is_done ? 'ellipse-outline' : 'checkmark-circle-outline'} label={t.is_done ? 'Mark not done' : t.needs_review ? 'Submit for review' : 'Mark done'} onPress={() => { close(); onSetDone?.(t); }} />}
              {canAdd && !!onBulkDuplicate && !t.parent_id && <Row icon="copy-outline" label="Duplicate" onPress={() => { close(); onBulkDuplicate([t]); }} />}
              {!!onBulkMove && !t.parent_id && (moveGroups || []).length > 0 && <Row icon="arrow-forward-circle-outline" label="Move to" onPress={() => setCtx({ ...ctx, stage: 'move' })} />}
              {!!onBulkDelete && !!t.permissions?.can_delete && (
                <Row icon="trash-outline" label="Delete" danger onPress={async () => {
                  close();
                  const ok = await confirmDialog({ title: `Delete "${t.title}"?`, message: 'It goes to the recycle bin for 90 days.', confirmLabel: 'Delete', destructive: true });
                  if (ok) onBulkDelete([t]);
                }} />
              )}
            </View>
          )}
        </Popover>
      );
    })()}
    </Metrics.Provider>
  );
}
