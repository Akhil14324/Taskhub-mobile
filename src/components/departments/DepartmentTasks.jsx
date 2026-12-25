import { codeOf, placeOf } from './codes';
import { useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, ScrollView, Platform } from 'react-native';
import useWebReorder, { makeDraggable } from '../../hooks/useWebReorder';
import BottomSheet from '../BottomSheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { AvatarStack } from '../kit';
import { formatDue } from '../../utils/dates';
import { firstName } from '../../utils/names';
import { paletteHex, paletteInk } from '../board/model';
import Popover, { anchorOf } from '../board/Popover';
import DepartmentLabel from './DepartmentLabel';
import DepartmentList from './DepartmentList';
import { choicesFor, mayMoveDepartment, setDepartment } from './assign';
import { isOverdue, ownersOfTask } from './model';
import { flattenTree, datesText, hasOpenSteps } from './steps';
import { readiness, blockedWhy, flagsOf, CONTACT_LABEL, CONTACT_COLOR } from '../../utils/workflow';
import useTaskControls from './TaskControls';
import AbbrText from '../glossary/AbbrText';

// Every column the table can show (Task is always there). Which ones show is the person's choice (`columns`).
export const TASK_COLUMNS = [
  ['owners', 'Owner', 130], ['contact', 'Contact person', 150], ['status', 'Status', 120], ['priority', 'Priority', 70],
  ['dates', 'Dates', 180], ['waiting', 'Dependency', 170], ['next', 'Next action', 170], ['department', 'Department', 150],
];
export const DEFAULT_TASK_COLUMNS = ['owners', 'contact', 'status', 'priority', 'dates', 'waiting', 'next'];
const TONE = { red: 'red', amber: 'orange', green: 'green', purple: 'purple', blue: 'blue' };
const INDENT = 18;
const EMPTY_KIDS = new Map();
const EMPTY_OPEN = new Set();

function Owners({ task }) {
  const colors = useColors();
  const owners = ownersOfTask(task);
  if (!owners.length) return <Text style={{ fontSize: 13, color: colors.gray[500] }}>No owner</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <AvatarStack people={owners} size={20} />
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: colors.gray[800] }}>{owners.map((o) => firstName(o.name)).join(', ')}</Text>
    </View>
  );
}

/** Small chips under a title: late, due today, how many wait for it, ready, follow-up, approval. */
export function Flags({ task, today, style, hasOpenSteps }) {
  const colors = useColors();
  const flags = flagsOf(task, today, typeof hasOpenSteps === 'boolean' ? { hasOpenSteps } : {}).filter((f) => f.key !== 'ready');
  if (!flags.length) return null;
  // A carried task says where it stopped and what is next (from "Stop for today").
  const hint = flags.find((f) => f.hint)?.hint;
  return (
    <View style={[{ gap: 2 }, style]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {flags.map((f) => (
          <View key={f.key} style={{ borderRadius: radius.full, paddingHorizontal: 7, paddingVertical: 1, backgroundColor: paletteHex(TONE[f.tone]) }}>
            <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: paletteInk(TONE[f.tone]) }}>{f.label}</Text>
          </View>
        ))}
      </View>
      {!!hint && <Text numberOfLines={2} style={{ fontSize: 11, color: colors.gray[600] }}>{hint}</Text>}
    </View>
  );
}

/** What it waits for and who is doing that, or nothing. */
function Waiting({ task }) {
  const colors = useColors();
  if (task.is_done) return null;
  if (readiness(task) === 'blocked') {
    return <Text numberOfLines={2} style={{ fontSize: 12, color: colors.red[600] }}>{blockedWhy(task)}</Text>;
  }
  const all = task.depends_on || [];
  if (!all.length) return <Text style={{ fontSize: 12, color: colors.gray[400] }}>None</Text>;
  return <Text numberOfLines={2} style={{ fontSize: 12, color: colors.green[700] }}>{`${all.length} done: ${all.map((d) => d.title).join(', ')}`}</Text>;
}

function Contact({ task }) {
  const colors = useColors();
  const w = task.workflow;
  const who = w?.contact_name || w?.vendor;
  if (!who && !w?.contact_status) return <Text style={{ fontSize: 12, color: colors.gray[400] }}>None</Text>;
  return (
    <View style={{ gap: 2, minWidth: 0 }}>
      {!!who && <Text numberOfLines={1} style={{ fontSize: 13, color: colors.gray[800] }}>{who}{w?.contact_name && w?.vendor ? ` · ${w.vendor}` : ''}</Text>}
      {!!w?.contact_status && <Text numberOfLines={1} style={{ fontSize: 11, color: paletteInk(CONTACT_COLOR[w.contact_status]), backgroundColor: paletteHex(CONTACT_COLOR[w.contact_status]), alignSelf: 'flex-start', borderRadius: radius.sm, paddingHorizontal: 5 }}>{CONTACT_LABEL[w.contact_status]}</Text>}
    </View>
  );
}

const NextAction = ({ task }) => {
  const colors = useColors();
  const text = task.workflow?.next_action;
  return <Text numberOfLines={2} style={{ fontSize: 12, color: text ? colors.gray[800] : colors.gray[400] }}>{text || 'None'}</Text>;
};

/** The "add a step" line under an open task's steps. */
function AddStep({ parent, depth, wide, onAddStep }) {
  const colors = useColors();
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const add = async () => {
    const title = draft.trim();
    if (!title || adding) return;
    setAdding(true);
    try { if (await onAddStep(parent, title)) setDraft(''); } finally { setAdding(false); }
  };
  const label = `Add a step to "${parent.title}"`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.md + depth * INDENT + (wide ? 22 : 0), paddingRight: spacing.md, paddingVertical: 4, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
      {adding ? <ActivityIndicator size="small" color={BRAND} /> : <Ionicons name="add" size={16} color={colors.gray[500]} />}
      <TextInput
        value={draft} onChangeText={setDraft} onSubmitEditing={add} blurOnSubmit={false} editable={!adding}
        placeholder="Add a step" placeholderTextColor={colors.gray[400]} accessibilityLabel={label}
        style={{ flex: 1, minHeight: 32, fontSize: 13, color: colors.gray[900], outlineStyle: 'none' }}
      />
      {!!draft.trim() && <Pressable onPress={add} accessibilityRole="button" hitSlop={8}><Text style={{ color: BRAND, fontWeight: '600' }}>Add</Text></Pressable>}
    </View>
  );
}

/**
 * One department's tasks as a tree: each task opens to its steps, and a step to its own steps, numbered 1, 1.1,
 * 1.1.1. Every row has owners, status, priority, its start and due dates (tap to change them) and, for a task, its
 * department. `wide` draws a table, otherwise each row is a small card. `kids` comes from useDepartmentSteps.
 */
export default function DepartmentTasks({
  tasks, structure, today, wide, onOpen, onAdd, addLabel, empty = 'No tasks here.',
  kids = EMPTY_KIDS, open = EMPTY_OPEN, onToggle, onAddStep, onDates, columns = DEFAULT_TASK_COLUMNS, flat = false,
  onChanged, candidates, reorder,
}) {
  // Steps can be dragged to a new place (a handle, on a computer) or given a step above them (+); `reorder` = { onMove(item, index), onInsert(parentId, index, title) }.
  const rootRef = useRef(null);
  const [inserting, setInserting] = useState(null); // { parentId, index }
  const [newTitle, setNewTitle] = useState('');
  const colors = useColors();
  // Tick, status, priority, owner and "waits for" change in place (TaskControls); the row itself opens the task.
  const ctl = useTaskControls({ onChanged, candidates: candidates || tasks });
  // `reorder.categories` also lets top-level tasks (work categories) be dragged; their new place is read from the codes, because
  // a list may show only some of a department's categories.
  const sameParent = (a, b) => (a ?? null) === (b ?? null);
  useWebReorder(rootRef, {
    enabled: !!reorder && Platform.OS === 'web',
    touch: true, // press and hold on a phone or tablet
    onReorder: (ids) => {
      const rowsNow = rowsRef.current.filter((x) => x.item && (x.depth > 0 || reorder.categories));
      if (!ids.length) return;
      const parent = rowsNow.find((x) => x.item.id === ids[0])?.item.parent_id;
      const current = rowsNow.filter((x) => sameParent(x.item.parent_id, parent)).map((x) => x.item.id);
      const moved = ids.find((id) => { const a = current.filter((x) => x !== id); const b = ids.filter((x) => x !== id); return a.length === b.length && a.every((v, i) => v === b[i]) && current.indexOf(id) !== ids.indexOf(id); });
      if (!moved) return;
      const item = rowsNow.find((x) => x.item.id === moved).item;
      const at = ids.indexOf(moved);
      if (!item.parent_id) { // a category: the place of its new neighbour in the whole department
        const me = placeOf(moved); const above = ids[at - 1]; const below = ids[at + 1];
        const nb = above != null ? placeOf(above) : below != null ? placeOf(below) : null;
        if (!me || !nb) return;
        const index = above != null ? nb.index + (me.index > nb.index ? 1 : 0) : nb.index - (me.index < nb.index ? 1 : 0);
        reorder.onMove(item, Math.max(0, index));
      } else reorder.onMove(item, at);
    },
  });
  const rowsRef = useRef([]);
  const [moving, setMoving] = useState(null); // { task, anchor }
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const add = async () => {
    const title = draft.trim();
    if (!title || adding) return;
    setAdding(true);
    try { if (await onAdd(title)) setDraft(''); } finally { setAdding(false); }
  };
  // `flat` lists the tasks as they come (a dashboard count's matches), without their steps.
  const rows = flat ? tasks.map((item, i) => ({ item, depth: 0, num: String(i + 1), open: false, hasKids: false })) : flattenTree(tasks, kids, open, { withAdd: !!onAddStep });
  const shown = TASK_COLUMNS.filter(([key]) => columns.includes(key));

  const department = (task) => {
    const name = structure.businesses.find((b) => b.id === task.business_id)?.departments.find((d) => d.id === task.department_id)?.name;
    const may = mayMoveDepartment(task);
    return (
      <Pressable
        onPress={may ? (e) => setMoving({ task, anchor: anchorOf(e) }) : undefined} disabled={!may} hitSlop={6}
        accessibilityLabel={may ? `Change the department of ${task.title}` : `Department of ${task.title}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}
      >
        <DepartmentLabel name={name} style={{ flexShrink: 1 }} />
        {may && <Ionicons name="chevron-down" size={13} color={colors.gray[500]} />}
      </Pressable>
    );
  };
  const dates = (task) => {
    const text = datesText(task, formatDue);
    const may = !!onDates && task.can_edit !== false;
    return (
      <Pressable
        onPress={may ? (e) => onDates(task, anchorOf(e)) : undefined} disabled={!may} hitSlop={6}
        accessibilityRole={may ? 'button' : undefined} accessibilityLabel={may ? `Dates of ${task.title}: ${text}. Change them` : `Dates: ${text}`}
        style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', maxWidth: '100%', borderRadius: radius.sm, paddingHorizontal: 4, marginHorizontal: -4, paddingVertical: 2, backgroundColor: may && hovered ? colors.gray[100] : 'transparent' })}
      >
        <Ionicons name="calendar-outline" size={13} color={isOverdue(task, today) ? colors.red[600] : colors.gray[500]} />
        {/* A long range wraps inside its column instead of running into the next one. */}
        <Text numberOfLines={2} style={{ flexShrink: 1, fontSize: 13, color: isOverdue(task, today) ? colors.red[600] : text === 'No dates' ? colors.gray[500] : colors.gray[700] }}>{text}</Text>
      </Pressable>
    );
  };
  const progress = (task) => task.subtask_count > 0 && (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 48, height: 4, borderRadius: 2, backgroundColor: colors.gray[200], overflow: 'hidden' }}>
        <View style={{ width: `${Math.round((task.subtask_done_count / task.subtask_count) * 100)}%`, height: 4, backgroundColor: task.subtask_done_count === task.subtask_count ? colors.green[500] : BRAND }} />
      </View>
      <Text numberOfLines={1} style={{ fontSize: 11, color: colors.gray[600] }}>{task.subtask_done_count}/{task.subtask_count} steps</Text>
    </View>
  );
  const cell = (key, r) => {
    const t = r.item;
    if (key === 'owners') return ctl.ownerCell(t, <Owners task={t} />);
    if (key === 'contact') return <Contact task={t} />;
    if (key === 'status') return ctl.statusCell(t);
    if (key === 'priority') return ctl.priorityCell(t);
    if (key === 'dates') return dates(t);
    if (key === 'waiting') return ctl.waitingCell(t, <Waiting task={t} />);
    if (key === 'next') return <NextAction task={t} />;
    if (key === 'department') return r.depth ? null : department(t);
    return null;
  };
  // The name block: the fold arrow, the step number and the title, indented by depth with a guide line.
  const title = (r) => {
    const { item: task, depth, num, hasKids } = r;
    return (
      <View style={{ flexDirection: 'row', alignItems: wide ? 'center' : 'flex-start', gap: 6, paddingLeft: depth * INDENT, minWidth: 0 }}>
        {hasKids && onToggle ? (
          <Pressable
            onPress={() => onToggle(task.id)} hitSlop={8} accessibilityRole="button" accessibilityState={{ expanded: r.open }}
            accessibilityLabel={`${r.open ? 'Hide' : 'Show'} the steps of ${task.title}`}
            style={({ hovered }) => ({ width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
          >
            <Ionicons name={r.open ? 'chevron-down' : 'chevron-forward'} size={15} color={colors.gray[600]} />
          </Pressable>
        ) : <View style={{ width: 22 }} />}
        {!!reorder && (depth > 0 || reorder.categories) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            {Platform.OS === 'web' && <View ref={makeDraggable} dataSet={{ dragHandle: '1' }} accessibilityLabel={depth > 0 ? 'Drag to move this step' : 'Drag to move this category'} style={{ cursor: 'grab', padding: 2 }}><Ionicons name="reorder-three" size={16} color={colors.gray[400]} /></View>}
            {depth > 0 && <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Insert a step above" onPress={() => { const sibs = rowsRef.current.filter((x) => x.item && x.item.parent_id === task.parent_id && x.depth > 0); setInserting({ parentId: task.parent_id, index: Math.max(0, sibs.findIndex((x) => x.item.id === task.id)) }); setNewTitle(''); }}>
              <Ionicons name="add-circle-outline" size={16} color={colors.gray[400]} />
            </Pressable>}
          </View>
        )}
        {ctl.tick(task)}
        <Text style={{ fontSize: 12, fontWeight: '700', color: codeOf(task.id) ? colors.brand[700] || colors.gray[600] : colors.gray[500], minWidth: codeOf(task.id) ? 54 : 18, paddingTop: wide ? 0 : 2 }}>{codeOf(task.id) || num}</Text>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <AbbrText numberOfLines={wide ? 2 : 3} style={{ fontSize: depth ? 13 : 14, fontWeight: depth ? '400' : '500', color: task.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: task.is_done ? 'line-through' : 'none' }}>{task.title}</AbbrText>
          {progress(task)}
          <Flags task={task} today={today} hasOpenSteps={hasOpenSteps(task, kids)} />
        </View>
      </View>
    );
  };

  // A wide table scrolls sideways when its columns do not fit; the task column keeps at least 260 px.
  const minWidth = 260 + shown.reduce((n, [, , w]) => n + w + spacing.sm, 0) + spacing.md * 2;
  const Frame = wide ? ScrollView : View;
  const frameProps = wide ? { horizontal: true, contentContainerStyle: { flexGrow: 1 } } : {};
  rowsRef.current = rows;
  return (
    <View ref={rootRef} style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
      <Frame {...frameProps}>
      <View style={wide ? { flexGrow: 1, minWidth } : null}>
      {wide && !!tasks.length && (
        <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
          <Text style={{ flex: 1, fontSize: 12, color: colors.gray[500] }}>Task and steps</Text>
          {shown.map(([key, label, width]) => <Text key={key} style={{ width, fontSize: 12, color: colors.gray[500] }}>{label}</Text>)}
        </View>
      )}
      {rows.map((r) => (r.addUnder ? (
        <AddStep key={r.key} parent={r.addUnder} depth={r.depth} wide={wide} onAddStep={onAddStep} />
      ) : (
        <Pressable
          key={r.item.id} onPress={() => onOpen(r.item)} accessibilityLabel={`${r.num} ${r.item.title}`}
          dataSet={reorder && (r.depth > 0 || reorder.categories) ? { todoRow: String(r.item.id), group: String(r.item.parent_id ?? 'top') } : undefined}
          style={({ hovered }) => ({ borderBottomWidth: 1, borderColor: colors.gray[200], paddingHorizontal: spacing.md, paddingVertical: r.depth ? 7 : 10, gap: wide ? spacing.sm : 6, flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', backgroundColor: hovered ? colors.gray[50] : r.depth ? colors.gray[50] : 'transparent' })}
        >
          {wide ? (
            <>
              <View style={{ flex: 1, minWidth: 0 }}>{title(r)}</View>
              {shown.map(([key, , width]) => <View key={key} style={{ width, minWidth: 0 }}>{cell(key, r)}</View>)}
            </>
          ) : (
            <>
              {title(r)}
              <View style={{ paddingLeft: r.depth * INDENT + 78, gap: 6 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  {ctl.statusCell(r.item)}{ctl.priorityCell(r.item)}{dates(r.item)}
                </View>
                {columns.includes('waiting') && !r.item.is_done && ctl.waitingCell(r.item, readiness(r.item) === 'blocked' ? <Waiting task={r.item} /> : <Text style={{ fontSize: 12, color: colors.gray[500] }}>{(r.item.depends_on || []).length ? `Waits for ${r.item.depends_on.length}, all done` : 'Waits for nothing'}</Text>)}
                {!!r.item.workflow && columns.includes('contact') && <Contact task={r.item} />}
                {!!r.item.workflow?.next_action && columns.includes('next') && <Text numberOfLines={2} style={{ fontSize: 12, color: colors.gray[700] }}>Next: {r.item.workflow.next_action}</Text>}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
                  <View style={{ flex: 1 }}>{ctl.ownerCell(r.item, <Owners task={r.item} />)}</View>
                  {!r.depth && <View style={{ maxWidth: '55%' }}>{department(r.item)}</View>}
                </View>
              </View>
            </>
          )}
        </Pressable>
      )))}
      </View>
      </Frame>
      {!tasks.length && <Text style={{ padding: spacing.md, fontSize: 14, color: colors.gray[500] }}>{empty}</Text>}
      {!!onAdd && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 8 }}>
          {adding ? <ActivityIndicator size="small" color={BRAND} /> : <Ionicons name="add" size={18} color={colors.gray[500]} />}
          <TextInput
            value={draft} onChangeText={setDraft} onSubmitEditing={add} blurOnSubmit={false} editable={!adding}
            placeholder={addLabel} placeholderTextColor={colors.gray[400]} accessibilityLabel={addLabel}
            style={{ flex: 1, minHeight: 36, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
          />
          {!!draft.trim() && <Pressable onPress={add} accessibilityRole="button" hitSlop={8}><Text style={{ color: BRAND, fontWeight: '600' }}>Add</Text></Pressable>}
        </View>
      )}
      {ctl.sheets}
      <BottomSheet visible={!!inserting} onClose={() => setInserting(null)} avoidKeyboard>
        <View style={{ padding: spacing.md, gap: spacing.sm }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>New step here</Text>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>It goes above this step, and the codes below it renumber.</Text>
          <TextInput value={newTitle} onChangeText={setNewTitle} placeholder="What is the step?" placeholderTextColor={colors.gray[400]} autoFocus
            style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, padding: 10, fontSize: 15, color: colors.gray[900], outlineStyle: 'none' }} />
          <Pressable disabled={!newTitle.trim()} onPress={async () => { const at = inserting; setInserting(null); await reorder.onInsert(at.parentId, at.index, newTitle.trim()); }}
            accessibilityRole="button" style={{ backgroundColor: BRAND, padding: 12, borderRadius: radius.md, opacity: newTitle.trim() ? 1 : 0.5, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Insert step</Text>
          </Pressable>
        </View>
      </BottomSheet>
      {moving && (
        <Popover visible anchor={moving.anchor} onClose={() => setMoving(null)} width={280}>
          <DepartmentList
            choices={choicesFor(structure, moving.task, moving.task.can_classify)} value={moving.task.department_id}
            onPick={(id) => { setDepartment(moving.task, id); setMoving(null); }}
          />
        </Popover>
      )}
    </View>
  );
}
