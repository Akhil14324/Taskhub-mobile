import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Modal, ActivityIndicator } from 'react-native';
import { useViewport } from '../../utils/viewport';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import MeetingSection from '../googleMeet/MeetingSection';
import { useTodos } from '../../context/TodoContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import useIsDesktop from '../../hooks/useBreakpoint';
import api from '../../api/client';
import { showToast, confirmDialog } from '../../utils/events';
import { CellView } from './Cells';
import { mayEdit } from './CellEditorHost';
import { canEditColumn, itemWordOf, paletteHex } from './model';
import Popover, { anchorOf } from './Popover';
import AddProperty from './AddProperty';
import PropertyMenu, { HiddenProperties } from './PropertyMenu';
import Hint from './Hint';
import ProgressDot from '../ProgressDot';
import { Avatar, Chip } from '../kit';
import { progressOf } from '../../utils/progress';
import TodoComments from '../todos/TodoComments';
import { TimelineEntries } from '../todos/TimeHealth';
import { AttachmentList, pickFile, uploadAttachment } from '../todos/collab';
import DueDatePicker from '../DueDatePicker';
import DeclineSheet from '../todos/DeclineSheet';
import ShareToChatSheet from '../ShareToChatSheet';
import { PickerSheet } from '../todos/Pickers';
import { formatDue, formatTime, RECURRENCE_LABELS, todayYmd } from '../../utils/dates';
import PlacementField from '../departments/PlacementField';
import GoalField from '../goalboards/GoalField';
import WorkflowPanel from '../todos/WorkflowPanel';
import CarryPanel from '../todos/CarryPanel';
import ReviewAction from '../review/ReviewAction';
import DescriptionInput from '../todos/DescriptionInput';
import TaskReview from '../review/TaskReview';
import PlaceReminder from '../todos/PlaceReminder';

// Task fields that are not columns on every board. They are always in the window; the first time one is set
// the board gets that column too (see BoardScreen `editActions`).
const EXTRA_FIELDS = [
  { key: 'priority', kind: 'priority', title: 'Priority' },
  { key: 'timeline', kind: 'timeline', title: 'Timeline' },
  { key: 'deadline', kind: 'date', title: 'Deadline' },
  { key: 'labels', kind: 'tags', title: 'Labels' },
  { key: 'estimate', kind: 'numbers', title: 'Time needed', settings: { unit: 'min' } },
];
const REMINDER_REPEATS = [{ key: null, label: 'Never' }, { key: 'daily', label: 'Every day' }, { key: 'weekly', label: 'Every week' }, { key: 'monthly', label: 'Every month' }];

const COLUMN_ICONS = {
  status: 'reorder-three-outline', person: 'person-circle-outline', date: 'calendar-outline', timeline: 'calendar-outline',
  dependency: 'return-down-forward-outline', long_text: 'document-text-outline', text: 'text-outline', files: 'document-attach-outline',
  priority: 'flag-outline', numbers: 'calculator-outline', tags: 'pricetags-outline', dropdown: 'chevron-down-circle-outline',
  checkbox: 'checkbox-outline', link: 'link-outline', rating: 'star-outline', progress: 'speedometer-outline',
};

function Row({ icon, label, hint, top, children, onLabelPress }) {
  const colors = useColors();
  const phone = !useIsDesktop();
  return (
    <View style={{ flexDirection: 'row', alignItems: top ? 'flex-start' : 'center', gap: phone ? spacing.sm : spacing.md, minHeight: phone ? 40 : 44 }}>
      <Pressable
        disabled={!onLabelPress} onPress={onLabelPress} accessibilityLabel={onLabelPress ? `Property options for ${label}` : undefined}
        style={{ width: phone ? 96 : 150, minHeight: phone ? 38 : 40, flexDirection: 'row', alignItems: 'center', gap: phone ? 6 : 8, paddingTop: top ? 12 : 0, cursor: onLabelPress ? 'pointer' : 'default' }}
      >
        <Ionicons name={icon} size={phone ? 15 : 17} color={colors.gray[700]} />
        <Text numberOfLines={1} style={{ fontSize: phone ? 12.5 : 14, color: colors.gray[800], flexShrink: 1 }}>{label}</Text>
        {!!onLabelPress && <Ionicons name="chevron-down" size={11} color={colors.gray[400]} />}
        {!!hint && <Hint text={hint} size={14} />}
      </Pressable>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

/** The grey field behind a value, like the board's own cell. */
function Field({ onPress, children, tall, stretch }) {
  const colors = useColors();
  const phone = !useIsDesktop();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ hovered }) => ({
        minHeight: tall ? 64 : phone ? 38 : 40, borderRadius: radius.sm, backgroundColor: hovered && onPress ? colors.gray[200] : colors.gray[100],
        justifyContent: 'center', alignItems: stretch ? 'stretch' : 'center', paddingVertical: stretch ? 0 : 4, paddingHorizontal: stretch ? 0 : phone ? spacing.sm : spacing.md, overflow: 'hidden',
        cursor: onPress ? 'pointer' : 'default',
      })}
    >
      {children}
    </Pressable>
  );
}

/** One sub-task line. In edit mode its name is typed in place and it can be deleted; otherwise it opens. */
function SubRow({ t, depth, editing, actions, onOpen, onDeleted }) {
  const colors = useColors();
  const [title, setTitle] = useState(t.title);
  useEffect(() => { setTitle(t.title); }, [t.title]);
  const canEditIt = mayEdit(t);
  const save = () => {
    const v = title.trim();
    if (v && v !== t.title && canEditIt) actions.updateFields(t, { title: v });
    else setTitle(t.title);
  };
  const remove = async () => {
    try { await api.delete(`/todos/${t.id}`, { __skipOops: true }); showToast({ message: 'Sub-task deleted', icon: 'trash' }); onDeleted?.(); }
    catch (err) { showToast({ message: err.response?.data?.error || 'Could not delete it', tone: 'error' }); }
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, paddingLeft: depth * 18, borderRadius: radius.sm }}>
      <Pressable onPress={() => canEditIt && actions.setStatus(t, t.is_done ? 'todo' : 'done')} hitSlop={8} accessibilityLabel={t.is_done ? `Reopen ${t.title}` : `Finish ${t.title}`}>
        <Ionicons name={t.is_done ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={t.is_done ? colors.green[600] : colors.gray[400]} />
      </Pressable>
      {editing && canEditIt ? (
        <TextInput
          value={title} onChangeText={setTitle} onBlur={save} onSubmitEditing={save} accessibilityLabel="Sub-task name"
          style={{ flex: 1, minHeight: 36, borderRadius: radius.sm, backgroundColor: colors.gray[100], paddingHorizontal: spacing.sm, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
        />
      ) : (
        <Pressable onPress={onOpen} style={{ flex: 1, minHeight: 38, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, color: t.is_done ? colors.gray[400] : colors.gray[900], textDecorationLine: t.is_done ? 'line-through' : 'none' }}>{t.title}</Text>
        </Pressable>
      )}
      {editing && !!t.permissions?.can_delete && (
        <Pressable onPress={remove} hitSlop={8} accessibilityLabel={`Delete ${t.title}`}><Ionicons name="trash-outline" size={18} color={colors.red[600]} /></Pressable>
      )}
      {!editing && !!t.assignee_name && <Avatar name={t.assignee_name} size={20} />}
      {!editing && !(t.is_done && !!t.done_at) && !!t.due_date && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{t.due_date.slice(5)}</Text>}
    </View>
  );
}

/**
 * One task opened from a board: its columns on the left (group, name, owner, status, date, dependent on, notes,
 * files ...) and, on the right, Updates (the conversation), Files and the Activity Log. Every value is the
 * board's own cell, so it changes through the same editors and rules as in the table.
 */
export default function BoardItemSheet({ item, board, people, actions, onClose, onOpenCell, onOpenFull, onOpenItem, initialTab = 'details' }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const win = useViewport();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { fetchTimeline } = useTodos();
  const [tab, setTab] = useState(desktop ? 'updates' : (initialTab || 'details'));
  const [files, setFiles] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [log, setLog] = useState(null);
  const [groupAnchor, setGroupAnchor] = useState(null);
  const [propMenu, setPropMenu] = useState(null);
  const [name, setName] = useState(item?.title || '');
  const [desc, setDesc] = useState(item?.notes || '');
  useEffect(() => { setDesc(item?.notes || ''); }, [item?.id, item?.notes]);
  const [newStep, setNewStep] = useState('');
  const [editing, setEditing] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [remindOpen, setRemindOpen] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false); // phone: the follow-up, carry-forward, place, meeting and share rows
  const { shareTodos } = useTodos();
  const word = itemWordOf(board);
  const id = item?.id;

  useEffect(() => { setName(item?.title || ''); setNewStep(''); setTab(desktop && (!initialTab || initialTab === 'details') ? 'updates' : (initialTab || 'details')); setFiles(null); setLog(null); setEditing(false); }, [id, initialTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadFiles = useCallback(async () => {
    if (!id) return;
    try {
      const r = await api.get(`/collab/todos/${id}`, { __skipOops: true });
      setFiles(r.data.attachments || []);
    } catch { setFiles([]); }
  }, [id]);
  const loadLog = useCallback(async () => {
    if (!id) return;
    try { setLog(await fetchTimeline(id)); } catch { setLog({ entries: [] }); }
  }, [id, fetchTimeline]);
  useEffect(() => { if (tab === 'files' && files === null) loadFiles(); }, [tab, files, loadFiles]);
  useEffect(() => { if (tab === 'activity') loadLog(); }, [tab, loadLog, item?.updated_at, item?.status]);

  const prog = useMemo(() => (item ? progressOf(item, board.items) : null), [item, board.items]);
  // Every sub-task under this task, at any depth, in order, with how deep each sits.
  const steps = useMemo(() => {
    if (!item) return [];
    const kids = new Map();
    for (const t of board.items) { if (t.parent_id) { if (!kids.has(t.parent_id)) kids.set(t.parent_id, []); kids.get(t.parent_id).push(t); } }
    const out = [];
    const walk = (pid, depth) => (kids.get(pid) || []).forEach((t) => { out.push({ t, depth }); if (depth < 5) walk(t.id, depth + 1); });
    walk(item.id, 0);
    return out;
  }, [board.items, item]);
  // The board's columns, plus the built-in task fields it has no column for yet. A board can also hold a hand-made
  // column with the same name and kind as one of those (a second "Timeline"); the built-in one wins, it is the task's real date.
  const fieldList = useMemo(() => {
    const extras = EXTRA_FIELDS.filter((f) => !board.columns.some((c) => c.system_key === f.key));
    const same = (c, f) => !c.system_key && c.kind === f.kind && String(c.title || '').trim().toLowerCase() === f.title.toLowerCase();
    // A column made for one group is a property of that group's tasks only, as in the table.
    const mine = board.columns.filter((c) => !c.group_id || c.group_id === item?.business_section_id);
    return [
      ...mine.filter((c) => !extras.some((f) => same(c, f))),
      ...extras.map((f) => ({ id: `x-${f.key}`, system_key: f.key, kind: f.kind, title: f.title, settings: f.settings || {}, synthetic: true })),
    ];
  }, [board.columns, item?.business_section_id]);
  const shownFields = fieldList.filter((c) => !c.settings?.hidden_in_task);
  const group = useMemo(() => board.groups.find((g) => g.id === item?.business_section_id) || null, [board.groups, item]);
  if (!item) return null;

  const canEdit = !!item.permissions?.can_edit;
  const addStep = async () => {
    const title = newStep.trim();
    if (!title) return;
    setNewStep('');
    await actions.addItem(title, { groupId: item.business_section_id ?? undefined, parentId: item.id });
  };
  const saveName = () => {
    const t = name.trim();
    if (t && t !== item.title && canEdit) actions.updateFields(item, { title: t });
    else setName(item.title);
  };
  const addFile = async () => {
    const file = await pickFile();
    if (!file) return;
    setUploading(true);
    try {
      const a = await uploadAttachment(item.id, file, false);
      setFiles((cur) => [...(cur || []), a]);
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Upload failed', tone: 'error' });
    } finally { setUploading(false); }
  };

  // A panel that slides in from the right edge, full height; a phone gets the whole screen. It may grow past 1040 px
  // when there is a lot of room (zoomed far out, or a very large monitor), so it does not shrink into a thin strip.
  // Two columns need about 880 px: on a small laptop two thirds of the window cut the tabs and squeezed the comment box.
  const maxWidth = Math.max(1040, Math.min(1400, Math.round(win.width * 0.45)));
  const width = desktop ? Math.min(maxWidth, Math.max(Math.round(win.width * 0.66), Math.min(880, win.width - 80))) : win.width;
  const height = win.height;

  const Left = desktop ? ScrollView : View;
  const leftProps = desktop
    ? { style: { flex: 0.9 }, contentContainerStyle: { gap: spacing.sm, padding: spacing.xl, paddingTop: spacing.md }, keyboardShouldPersistTaps: 'handled' }
    : { style: { gap: 2 } };
    // The same rows, in the order each screen wants: a desktop keeps its order; a phone puts what you work with first
  // (name, status, owner, dates) and folds the follow-up, carry-forward, place, meeting and share rows behind "More details".
  const rowsGroup = (<>
      <Row icon="ellipse" label="Group" hint="The group of the board this task sits in. Change it to move the task.">
        <Field onPress={board.access.add && canEdit ? (e) => setGroupAnchor(anchorOf(e)) : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: paletteHex(group?.color || 'grey') }} />
            <Text style={{ fontSize: 14, color: colors.gray[900] }}>{group?.name || 'No group'}</Text>
          </View>
        </Field>
      </Row>
      {/* A board with a Department column shows it as one of its columns below. */}
      {!board.columns.some((c) => c.system_key === 'department') && (
        <Row icon="git-network-outline" label="Dept." hint="Which business and department this task belongs to. Moving it keeps all its history.">
          <PlacementField todoId={item.id} />
        </Row>
      )}
      <Row icon="flag-outline" label="Goal" hint="The department goal this task serves. Its sub-tasks follow it, and finishing it moves the goal's progress.">
        <GoalField todoId={item.id} />
      </Row>
      </>);
  const rowsExtra = (<>
      <View style={{ paddingVertical: 6 }}>
        <WorkflowPanel todoId={item.id} />
      </View>
      <View style={{ paddingVertical: 6 }}>
        <CarryPanel todo={item} />
      </View>
      <Row icon="location-outline" label="Place" hint="Get a reminder when you reach a place. Only you see it.">
        <PlaceReminder todoId={item.id} title={item.title} />
      </Row>
      </>);
  const rowName = (<>
      <Row icon="text-outline" label="Name">
        <DescriptionInput
          value={name} onChangeText={(v) => setName(v.replace(/\n/g, ' '))} onBlur={saveName} onSubmitEditing={saveName} blurOnSubmit editable={canEdit}
          accessibilityLabel="Name" minHeight={40}
          style={{ borderRadius: radius.sm, backgroundColor: colors.gray[100], paddingHorizontal: spacing.md, fontSize: 14, color: colors.gray[900] }}
        />
      </Row>
      </>);
  const rowDesc = (<>
      <Row icon="document-text-outline" label="Description" top>
        <DescriptionInput
          value={desc} onChangeText={setDesc} editable={canEdit} placeholder={canEdit ? 'Add a description' : 'No description'}
          accessibilityLabel="Task description" minHeight={desktop ? 120 : 64}
          onBlur={() => { if (desc !== (item.notes || '')) actions.updateFields(item, { notes: desc }); }}
          style={{ borderRadius: radius.sm, backgroundColor: colors.gray[100], paddingHorizontal: spacing.md, fontSize: 14, color: colors.gray[900] }}
        />
      </Row>
      </>);
  const rowFields = (<>
      {shownFields.map((c) => {
        const editable = canEditColumn(c) && mayEdit(item, c);
        const stretch = c.kind === 'status' || c.kind === 'progress';
        const hint = c.description || (c.kind === 'dependency' ? 'Choose the task your task will be dependent on. If its date moves, this task moves with it.' : undefined);
        return (
          <Row key={c.id} icon={COLUMN_ICONS[c.kind] || 'ellipse-outline'} label={c.title} hint={hint}
            onLabelPress={board.access.manage && !c.synthetic && !c.pending ? (e) => setPropMenu({ anchor: anchorOf(e), column: c }) : undefined}>
            <Field stretch={stretch} tall={c.kind === 'long_text'} onPress={editable ? (e) => onOpenCell(anchorOf(e), item, c) : undefined}>
              <CellView item={item} column={c} values={board.values} people={people} full />
            </Field>
          </Row>
        );
      })}
      {(board.backlinks?.[item.id] || []).length > 0 && (
        <View style={{ marginTop: spacing.lg, gap: 4 }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[600] }}>Linked from other tasks</Text>
          {board.backlinks[item.id].map((l) => (
            <Pressable key={`${l.id}-${l.column}`} onPress={() => onOpenFull(l.id)} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="link-outline" size={15} color={colors.gray[500]} />
              <Text style={{ flex: 1, fontSize: 14, color: colors.gray[900], textDecorationLine: l.is_done ? 'line-through' : 'none' }}>{l.title}</Text>
              <Text style={{ maxWidth: '45%', fontSize: 12, color: colors.gray[500] }}>{l.board_name} · {l.column}</Text>
            </Pressable>
          ))}
        </View>
      )}
      </>);
  const rowRepeat = (<>
      <Row icon="repeat-outline" label="Repeat" hint="Makes the task come back by itself when it is finished. A task with no date starts today.">
        <Field onPress={canEdit ? () => setRepeatOpen(true) : undefined}><Text style={{ fontSize: 14, color: item.recurrence ? colors.gray[900] : colors.gray[500] }}>{item.recurrence ? RECURRENCE_LABELS[item.recurrence] : 'Does not repeat'}</Text></Field>
      </Row>
      <Row icon="alarm-outline" label="Reminder">
        <View style={{ gap: 8 }}>
          <Field onPress={canEdit ? () => setRemindOpen(true) : undefined}>
            <Text style={{ fontSize: 14, color: item.remind_date ? colors.gray[900] : colors.gray[400] }}>
              {item.remind_date ? `${formatDue(item.remind_date)} at ${formatTime(item.remind_time)}` : 'No reminder'}
            </Text>
          </Field>
          {canEdit && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {REMINDER_REPEATS.map((r) => (
                <Chip key={String(r.key)} small icon={r.key ? 'repeat' : undefined} label={r.label} active={!!item.remind_date && (item.remind_repeat || null) === r.key}
                  onPress={() => actions.updateFields(item, item.remind_date ? { remind_repeat: r.key } : r.key ? { remind_date: todayYmd(), remind_time: '09:00', remind_repeat: r.key } : {})} />
              ))}
              {!!item.remind_date && <Chip small icon="close" label="Remove" onPress={() => actions.updateFields(item, { remind_date: null, remind_time: null, remind_repeat: null })} />}
            </View>
          )}
        </View>
      </Row>
      </>);
  const rowMeet = (<>
      <MeetingSection key={`meet-${item.id}`} taskId={item.id} about={item.title} canSchedule={!!(item.permissions?.can_edit || item.permissions?.can_change_status) && !item.is_done} />
      <Row icon="paper-plane-outline" label="Share">
        <Field onPress={() => setShareOpen(true)}><Text style={{ fontSize: 14, color: colors.gray[900] }}>Send in chat</Text></Field>
      </Row>
      </>);
  const rowAdmin = (<>
      {board.access.manage && (
        <View>
          <HiddenProperties columns={fieldList.filter((c) => c.settings?.hidden_in_task)} actions={actions} />
          <AddProperty columns={board.columns} actions={actions} businessId={board.board.business_id} boardName={board.board.name} />
        </View>
      )}
      </>);
const left = (
    <Left {...leftProps}>
      {!!item.declined_at && item.declined_giver === user?.id && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.red[50], borderWidth: 1, borderColor: colors.red[100] }}>
          <Ionicons name="arrow-undo" size={18} color={colors.red[600]} style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.red[700] }}>
              {item.declined_kind === 'transferred' ? `${item.declined_by_name} handed this on to ${item.assignee_name}` : `${item.declined_by_name} declined this task`}
            </Text>
            <Text style={{ fontSize: 14, color: colors.gray[800], marginTop: 2 }}>{item.declined_reason}</Text>
            <Text style={{ fontSize: 12, color: colors.gray[500], marginTop: 2 }}>
              {item.declined_kind === 'transferred' ? 'It is with them now.' : 'It is back with you.'} Give it to someone else from Owner, or dismiss this note.
            </Text>
          </View>
          <Pressable
            onPress={async () => { try { await api.post(`/todos/${item.id}/decline-seen`); actions.reload({ force: true }); } catch (err) { showToast({ message: err.response?.data?.error || 'Could not dismiss it', tone: 'error' }); } }}
            accessibilityLabel="Dismiss the declined note" style={({ hovered }) => ({ paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.red[100] : 'transparent', borderWidth: 1, borderColor: colors.red[500] })}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.red[700] }}>Got it</Text>
          </Pressable>
        </View>
      )}
      {!!item.needs_review && !item.is_done && (
        <View style={{ paddingBottom: spacing.sm }}><ReviewAction task={item} /></View>
      )}
      {!!item.last_review && <TaskReview task={item} />}
      {desktop ? (
        <>{rowsGroup}{rowsExtra}{rowName}{rowDesc}{rowFields}{rowRepeat}{rowMeet}{rowAdmin}</>
      ) : (
        <>
          {rowName}{rowFields}{rowDesc}{rowsGroup}{rowRepeat}
          <Pressable onPress={() => setMoreOpen((v) => !v)} accessibilityRole="button" accessibilityLabel="More details" accessibilityState={{ expanded: moreOpen }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 2 }}>
            <Ionicons name={moreOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.gray[600]} />
            <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.gray[700] }}>More details</Text>
            <Text style={{ flex: 1, fontSize: 12, color: colors.gray[500] }} numberOfLines={1}>Follow-up, carry forward, place, meetings, share</Text>
          </Pressable>
          {moreOpen && <>{rowsExtra}{rowMeet}</>}
          {rowAdmin}
        </>
      )}
    </Left>
  );

  const subtasksView = (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[600] }}>
        Sub-tasks{steps.length ? ` · ${steps.filter((x) => x.t.is_done).length} of ${steps.length} done` : ''}
      </Text>
      {steps.map(({ t, depth }) => (
        <SubRow key={t.id} t={t} depth={depth} editing={editing} actions={actions} onDeleted={actions.reload} onOpen={() => (onOpenItem ? onOpenItem(t.id) : onOpenFull(t.id))} />
      ))}
      {board.access.add && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, borderRadius: radius.sm, backgroundColor: colors.gray[100], paddingHorizontal: spacing.sm }}>
          <Ionicons name="add" size={18} color={colors.gray[500]} />
          <TextInput
            value={newStep} onChangeText={setNewStep} onSubmitEditing={addStep} blurOnSubmit={false}
            placeholder="Add a sub-task, then Enter" placeholderTextColor={colors.gray[400]} accessibilityLabel="Add a sub-task"
            style={{ flex: 1, minHeight: 40, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
          />
          {!!newStep.trim() && (
            <Pressable onPress={addStep} hitSlop={8} accessibilityLabel="Add sub-task"><Ionicons name="arrow-up-circle" size={24} color={BRAND} /></Pressable>
          )}
        </View>
      )}
    </View>
  );

  const tabs = [...(desktop ? [] : [['details', 'list-outline', 'Details']]), ['updates', 'home-outline', 'Updates'], ['subtasks', 'git-network-outline', `Sub-tasks${steps.length ? ` (${steps.length})` : ''}`], ['files', 'document-outline', 'Files'], ['activity', 'time-outline', 'Activity Log']];
  const right = (
    <View style={{ flex: 1, borderLeftWidth: desktop ? 1 : 0, borderTopWidth: desktop ? 0 : 1, borderColor: colors.gray[200] }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderColor: colors.gray[200] }} contentContainerStyle={{ gap: 2, paddingHorizontal: desktop ? spacing.lg : spacing.sm }}>
        {tabs.map(([k, icon, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: desktop ? 12 : 10, paddingHorizontal: desktop ? spacing.md : spacing.sm, borderBottomWidth: 2, borderBottomColor: tab === k ? BRAND : 'transparent' }}>
            <Ionicons name={icon} size={16} color={tab === k ? BRAND : colors.gray[500]} />
            <Text style={{ fontSize: desktop ? 14 : 13, color: tab === k ? colors.gray[900] : colors.gray[600], fontWeight: tab === k ? '600' : '400' }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: desktop ? spacing.lg : spacing.md, paddingBottom: desktop ? spacing.lg : insets.bottom + spacing.xl, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        {tab === 'details' && !desktop && left}
        {tab === 'updates' && <TodoComments todo={item} />}
        {tab === 'subtasks' && subtasksView}
        {tab === 'files' && (
          <View style={{ gap: spacing.md }}>
            {files === null ? <ActivityIndicator color={BRAND} /> : (
              <>
                {files.length ? <AttachmentList items={files} /> : <Text style={{ color: colors.gray[500], fontSize: 14 }}>No files yet. Add a document or a picture for this {word.toLowerCase()}.</Text>}
                <Pressable onPress={addFile} disabled={uploading} style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 9, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: BRAND }}>
                  {uploading ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="cloud-upload-outline" size={16} color="#fff" />}
                  <Text style={{ color: '#fff', fontWeight: '600' }}>{uploading ? 'Uploading' : 'Add a file'}</Text>
                </Pressable>
              </>
            )}
          </View>
        )}
        {tab === 'activity' && (log === null ? <ActivityIndicator color={BRAND} /> : <TimelineEntries entries={log.entries} userId={user?.id} limit={0} includeComments />)}
      </ScrollView>
    </View>
  );

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={{ flex: 1, backgroundColor: colors.overlay, alignItems: 'flex-end', justifyContent: 'center' }}>
        <Pressable
          {...glass('sheet')}
          onPress={(e) => e.stopPropagation?.()}
          style={{ width, height, backgroundColor: colors.page, borderLeftWidth: 1, borderColor: colors.gray[200], overflow: 'hidden' }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingTop: desktop ? spacing.lg : insets.top + spacing.sm, paddingBottom: spacing.sm, gap: desktop ? spacing.md : spacing.sm }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {/* The whole name, however long: past a quarter of the window it scrolls, so the task below keeps its room. */}
              <ScrollView style={{ flexGrow: 0, maxHeight: Math.max(64, Math.round(height * 0.25)) }} keyboardShouldPersistTaps="handled">
                {editing && canEdit ? (
                  <DescriptionInput
                    value={name} onChangeText={(v) => setName(v.replace(/\n/g, ' '))} onBlur={saveName} onSubmitEditing={saveName} blurOnSubmit accessibilityLabel="Task name" autoFocus
                    minHeight={desktop ? 44 : 38} lineHeight={desktop ? 31 : 23}
                    style={{ fontSize: desktop ? 24 : 18, fontWeight: '700', color: colors.gray[900], borderRadius: radius.sm, backgroundColor: colors.gray[100], paddingHorizontal: spacing.sm }}
                  />
                ) : (
                  <Text style={{ fontSize: desktop ? 24 : 18, lineHeight: desktop ? undefined : 23, fontWeight: '700', color: colors.gray[900] }}>{item.title}</Text>
                )}
              </ScrollView>
              <Text style={{ fontSize: 12, color: colors.gray[600], marginTop: 2 }}>in <Ionicons name="arrow-forward" size={11} /> {board.board.name}</Text>
              {!!prog && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                  <ProgressDot pct={prog.pct} size={22} />
                  <Text style={{ fontSize: 13, color: colors.gray[700] }}>{prog.done} of {prog.total} steps done · {prog.pct}%</Text>
                </View>
              )}
            </View>
            {!!(item.permissions?.can_decline || item.permissions?.can_hand_over) && (
              <Pressable
                onPress={() => setDeclineOpen(true)} accessibilityLabel="Hand over this task"
                style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300], backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
              >
                <Ionicons name="person-add-outline" size={16} color={colors.gray[800]} />
                {desktop && <Text style={{ fontSize: 14, fontWeight: '600', color: colors.gray[800] }}>Hand over</Text>}
              </Pressable>
            )}
            {!!item.permissions?.can_delete && (
              <Pressable
                accessibilityLabel="Delete this task"
                onPress={async () => {
                  const ok = await confirmDialog({ title: `Delete "${item.title}"?`, message: 'It goes to the recycle bin for 90 days.', confirmLabel: 'Delete', destructive: true });
                  if (!ok) return;
                  try {
                    await api.delete(`/todos/${item.id}`, { __skipOops: true });
                    showToast({ message: 'Deleted', icon: 'trash' });
                    onClose();
                    actions.reload({ force: true });
                  } catch (e) {
                    showToast({ message: e?.response?.data?.error || 'Could not delete this task', tone: 'error' });
                  }
                }}
                style={({ hovered }) => ({ padding: 8, borderRadius: radius.md, backgroundColor: hovered ? colors.red[50] : 'transparent' })}
              >
                <Ionicons name="trash-outline" size={18} color={colors.red[600]} />
              </Pressable>
            )}
            {canEdit ? (
              <Pressable
                onPress={() => { if (editing) saveName(); setEditing((v) => !v); }} accessibilityLabel={editing ? 'Finish editing' : 'Edit task'}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: editing ? BRAND : colors.gray[100] }}
              >
                <Ionicons name={editing ? 'checkmark' : 'create-outline'} size={16} color={editing ? '#fff' : colors.gray[800]} />
                {(desktop || editing) && <Text style={{ fontSize: 14, fontWeight: '600', color: editing ? '#fff' : colors.gray[800] }}>{editing ? 'Done' : 'Edit'}</Text>}
              </Pressable>
            ) : (
              desktop ? <Text style={{ fontSize: 12, color: colors.gray[500], maxWidth: 160, textAlign: 'right', paddingTop: 8 }}>View only. Only its creator can edit it.</Text> : <Ionicons name="lock-closed-outline" size={16} color={colors.gray[500]} style={{ marginTop: 10 }} />
            )}
            <Pressable onPress={onClose} accessibilityLabel="Close" hitSlop={10} style={({ hovered }) => ({ padding: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <Ionicons name="close" size={22} color={colors.gray[700]} />
            </Pressable>
          </View>
          <View style={{ flex: 1, minHeight: 0, flexDirection: desktop ? 'row' : 'column' }}>
            {desktop ? <>{left}{right}</> : right}
          </View>
        </Pressable>
      </Pressable>
      <DueDatePicker
        visible={remindOpen} onClose={() => setRemindOpen(false)} date={item.remind_date} time={item.remind_time || '09:00'}
        onChange={({ date, time }) => actions.updateFields(item, date
          ? { remind_date: date, remind_time: time || item.remind_time || '09:00' }
          : { remind_date: null, remind_time: null, remind_repeat: null })}
      />
      <PickerSheet
        visible={repeatOpen} onClose={() => setRepeatOpen(false)} title="Repeat"
        options={[{ key: 'none', label: 'Does not repeat', active: !item.recurrence }, ...Object.entries(RECURRENCE_LABELS).map(([key, label]) => ({ key, label, icon: 'repeat', active: item.recurrence === key }))]}
        onPick={(key) => actions.updateFields(item, key === 'none' ? { recurrence: null } : { recurrence: key, ...(item.due_date ? {} : { due_date: todayYmd() }) })}
      />
      <DeclineSheet visible={declineOpen} todo={item} onClose={() => setDeclineOpen(false)} onDone={() => { onClose(); actions.reload({ force: true }); }} />
      <ShareToChatSheet
        visible={shareOpen} onClose={() => setShareOpen(false)} heading="Share task" subheading={item.title}
        onSend={({ conversationIds, note }) => shareTodos({ conversationIds, todoIds: [item.id], note })}
      />
      {propMenu && (
        <PropertyMenu
          anchor={propMenu.anchor} column={propMenu.column} columns={board.columns} shown={shownFields.filter((c) => !c.synthetic)}
          boardId={board.board.id} businessId={board.board.business_id} actions={actions} onClose={() => setPropMenu(null)}
        />
      )}
      {groupAnchor && (
        <Popover visible anchor={groupAnchor} onClose={() => setGroupAnchor(null)} width={240}>
          {board.groups.map((g) => (
            <Pressable key={g.id} onPress={() => { setGroupAnchor(null); if (g.id !== item.business_section_id) actions.updateFields(item, board.board.kind === 'my_todos' ? { list_id: g.id } : { business_section_id: g.id }); }}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: paletteHex(g.color) }} />
              <Text style={{ flex: 1, fontSize: 14, color: colors.gray[900] }}>{g.name}</Text>
              {g.id === item.business_section_id && <Ionicons name="checkmark" size={16} color={BRAND} />}
            </Pressable>
          ))}
        </Popover>
      )}
    </Modal>
  );
}
