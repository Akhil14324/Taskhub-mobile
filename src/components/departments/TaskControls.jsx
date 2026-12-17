import { useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { Avatar, TodoCheckbox } from '../kit';
import { paletteHex, paletteInk } from '../board/model';
import Popover, { anchorOf } from '../board/Popover';
import Modal from '../Modal';
import useDirectory from '../../hooks/useDirectory';
import { showToast, confirmDialog } from '../../utils/events';
import { gateFinish } from '../../utils/reviewGate';
import { readiness, blockedWhy } from '../../utils/workflow';
import PriorityReasonSheet from '../todos/PriorityReasonSheet';
import WaitsForSheet from './WaitsForSheet';
import { Button, Input } from './parts';
import { STATUS_LOOK, PRIORITY_NAMES, statusOf } from './model';

// The look of a row's status: readiness first (Blocked / Ready to start), then the stage.
export function statusLook(task) {
  const state = readiness(task);
  if (state === 'blocked' && task.dep_state === 'blocked') return ['Blocked', 'red'];
  if (state === 'ready') return ['Ready to start', 'green'];
  return STATUS_LOOK[statusOf(task)] || STATUS_LOOK.todo;
}

const STATUS_CHOICES = [
  ['todo', 'Not started', 'grey'], ['in_progress', 'Working on it', 'orange'], ['blocked', 'Stuck', 'red'],
  ['on_hold', 'On hold', 'purple'], ['done', 'Done', 'green'],
];
const errorOf = (e, fallback) => e?.response?.data?.error || fallback;

/** A small window that asks for one line (what a task is stuck on). */
function NoteSheet({ open, title, intro, placeholder, label, onClose, onSave }) {
  const colors = useColors();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (text.trim().length < 3 || busy) return;
    setBusy(true);
    try { if (await onSave(text.trim())) { setText(''); onClose(); } } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} width={440}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>{intro}</Text>
        <Input value={text} onChangeText={setText} onSubmitEditing={save} autoFocus placeholder={placeholder} accessibilityLabel={title} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label={label} onPress={save} disabled={text.trim().length < 3 || busy} />
        </View>
      </View>
    </Modal>
  );
}

/** One line of a menu: an optional colour chip or face, the label, a tick when it is the current choice. */
function MenuLine({ label, color, face, current, onPress }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress} accessibilityRole="menuitem" accessibilityState={{ selected: !!current }} accessibilityLabel={label}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
    >
      {face}
      {color ? (
        <View style={{ flex: 1, backgroundColor: paletteHex(color), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 }}>
          <Text numberOfLines={1} style={{ fontSize: 13, color: paletteInk(color) }}>{label}</Text>
        </View>
      ) : <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: colors.gray[900] }}>{label}</Text>}
      {current && <Ionicons name="checkmark" size={16} color={BRAND} />}
    </Pressable>
  );
}

/** Pick the accountable person: the company's own people first, then everyone else, with a search box. */
function OwnerMenu({ task, onPick }) {
  const colors = useColors();
  const { people: users, loading } = useDirectory();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = (users || []).filter((u) => !needle || u.name.toLowerCase().includes(needle) || (u.username || '').toLowerCase().includes(needle));
    const inCompany = (u) => (u.businesses || []).some((b) => b.id === task.business_id);
    return [...all.filter(inCompany), ...all.filter((u) => !inCompany(u))].slice(0, 60);
  }, [users, q, task.business_id]);
  return (
    <View style={{ padding: 6, gap: 4 }}>
      <TextInput
        value={q} onChangeText={setQ} autoFocus placeholder="Search people" placeholderTextColor={colors.gray[400]} accessibilityLabel="Search people"
        style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 6, fontSize: 13, color: colors.gray[900], outlineStyle: 'none' }}
      />
      {loading && !users.length && <ActivityIndicator color={BRAND} style={{ margin: spacing.sm }} />}
      <ScrollView style={{ maxHeight: 280 }}>
        {list.map((u) => (
          <MenuLine
            key={u.id} label={u.name} current={u.id === task.assignee_id} onPress={() => onPick(u)}
            face={<Avatar name={u.name} uri={u.profile_picture} size={22} />}
          />
        ))}
        {!loading && !list.length && <Text style={{ padding: 8, fontSize: 13, color: colors.gray[500] }}>Nobody found.</Text>}
      </ScrollView>
    </View>
  );
}

/**
 * Changing a department task in place, without opening it: the tick (finish / reopen), the status, priority and
 * owner menus, and what it waits for. Every change goes through the task's ordinary routes and the server's own
 * permission checks; a task that needs review opens the submit window instead of being ticked. `onChanged` reloads
 * the lists, `onOpen` opens the task window, `candidates` are the tasks it may wait for.
 */
export default function useTaskControls({ onChanged, onOpen, candidates = [] }) {
  const colors = useColors();
  const { user } = useAuth();
  const [menu, setMenu] = useState(null); // { kind: 'status' | 'priority' | 'owner', task, anchor }
  const [busy, setBusy] = useState(() => new Set());
  const [askPriority, setAskPriority] = useState(null); // { task, p }
  const [stuck, setStuck] = useState(null); // task
  const [waits, setWaits] = useState(null); // task

  const run = async (task, fn, done) => {
    setBusy((s) => new Set(s).add(task.id));
    try {
      await fn();
      if (done) showToast({ message: done, tone: 'success' });
      onChanged?.();
      return true;
    } catch (e) {
      showToast({ message: errorOf(e, 'Could not save'), tone: 'error' });
      return false;
    } finally {
      setBusy((s) => { const n = new Set(s); n.delete(task.id); return n; });
    }
  };
  // Starting or finishing work that still waits for something asks first: the person may know better.
  const goAhead = async (task, verb) => {
    if (task.is_done || task.dep_state !== 'blocked') return true;
    return confirmDialog({ title: `${verb} anyway?`, message: `${blockedWhy(task)}. It is Blocked until that is done.`, confirmLabel: `${verb} anyway` });
  };

  const toggle = async (task) => {
    if (!task.can_change_status) { showToast({ message: 'You cannot change this one', icon: 'lock-closed-outline' }); return; }
    if (!task.is_done && gateFinish(task, user?.id)) return;
    if (!(await goAhead(task, 'Finish'))) return;
    await run(task, () => api.post(`/todos/${task.id}/toggle`, {}, { __skipOops: true }), task.is_done ? `Reopened "${task.title}"` : `Done: "${task.title}"`);
  };

  const setStatus = async (task, status) => {
    setMenu(null);
    if (status === 'done') { if (!task.is_done) await toggle(task); return; }
    if (status === 'blocked') { setStuck(task); return; }
    if (status === 'in_progress' && !(await goAhead(task, 'Start'))) return;
    // Stuck: moving it on clears what it was stuck on, after saying what that was.
    let open = [];
    if (task.status === 'blocked' && !task.is_done) {
      try {
        open = ((await api.get(`/todos/${task.id}/timeline`, { __skipOops: true })).data?.blockers || []).filter((b) => !b.resolved_at);
      } catch { open = []; }
      const what = open.map((b) => b.note || b.blocked_by_todo_title || b.blocked_by_user_name || b.blocked_by_name).filter(Boolean).join('; ');
      const ok = await confirmDialog({ title: 'Clear what it is stuck on?', message: what ? `It is stuck on: ${what}.` : 'It is marked as stuck.', confirmLabel: 'Clear it' });
      if (!ok) return;
    }
    await run(task, async () => {
      if (task.is_done) await api.post(`/todos/${task.id}/toggle`, {}, { __skipOops: true });
      for (const b of open) await api.post(`/todos/blockers/${b.id}/resolve`, {}, { __skipOops: true });
      await api.post(`/todos/${task.id}/status`, { status }, { __skipOops: true });
    }, `Status: ${STATUS_LOOK[status]?.[0] || status}`);
  };

  const setPriority = (task, p) => {
    setMenu(null);
    if (p === task.priority) return;
    if (task.business_id) { setAskPriority({ task, p }); return; }
    run(task, () => api.put(`/todos/${task.id}`, { priority: p }, { __skipOops: true }), `Priority: ${PRIORITY_NAMES[p]}`);
  };

  const assign = (task, person) => {
    setMenu(null);
    if (person.id === task.assignee_id) return;
    run(task, () => api.post(`/todos/${task.id}/assign`, { user_id: person.id }, { __skipOops: true }), `Given to ${person.name}`);
  };

  const open = (kind, task, e) => setMenu({ kind, task, anchor: anchorOf(e) });
  const hoverStyle = (may) => ({ hovered }) => ({
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', maxWidth: '100%', borderRadius: radius.sm,
    paddingHorizontal: 4, marginHorizontal: -4, paddingVertical: 2, backgroundColor: may && hovered ? colors.gray[100] : 'transparent',
  });

  /** The tick at the start of a row. */
  const tick = (task) => (busy.has(task.id)
    ? <View style={{ width: 20, alignItems: 'center' }}><ActivityIndicator size="small" color={BRAND} /></View>
    : <TodoCheckbox checked={task.is_done} priority={task.priority} size={20} onPress={() => toggle(task)} />);

  const statusCell = (task) => {
    const [label, color] = statusLook(task);
    const may = task.can_change_status && !task.in_review;
    return (
      <Pressable
        onPress={may ? (e) => open('status', task, e) : undefined} disabled={!may}
        accessibilityRole={may ? 'button' : undefined} accessibilityLabel={may ? `Status of ${task.title}: ${label}. Change it` : `Status: ${label}`}
        style={({ hovered }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: paletteHex(color), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, opacity: may && hovered ? 0.85 : 1 })}
      >
        <Text numberOfLines={1} style={{ fontSize: 12, color: paletteInk(color) }}>{label}</Text>
        {may && <Ionicons name="chevron-down" size={11} color={paletteInk(color)} />}
      </Pressable>
    );
  };

  const priorityCell = (task) => {
    const may = task.can_edit !== false;
    return (
      <Pressable
        onPress={may ? (e) => open('priority', task, e) : undefined} disabled={!may} style={hoverStyle(may)}
        accessibilityRole={may ? 'button' : undefined} accessibilityLabel={`Priority of ${task.title}: ${PRIORITY_NAMES[task.priority] || 'Low'}${may ? '. Change it' : ''}`}
      >
        <Text style={{ fontSize: 13, color: task.priority === 1 ? colors.red[600] : task.priority === 2 ? colors.amber[700] : colors.gray[700] }}>{PRIORITY_NAMES[task.priority] || 'Low'}</Text>
        {may && <Ionicons name="chevron-down" size={11} color={colors.gray[500]} />}
      </Pressable>
    );
  };

  /** Wraps the owner faces so a tap opens the person picker. */
  const ownerCell = (task, children) => {
    const may = task.can_assign && !task.is_done;
    return (
      <Pressable
        onPress={may ? (e) => open('owner', task, e) : undefined} disabled={!may} style={hoverStyle(may)}
        accessibilityRole={may ? 'button' : undefined} accessibilityLabel={may ? `Owner of ${task.title}. Change it` : `Owner of ${task.title}`}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>{children}</View>
        {may && <Ionicons name="chevron-down" size={11} color={colors.gray[500]} />}
      </Pressable>
    );
  };

  /** Wraps the Dependency text so a tap opens "what it waits for". */
  const waitingCell = (task, children) => {
    const may = task.can_edit !== false && !task.is_done;
    return (
      <Pressable
        onPress={may ? () => setWaits(task) : undefined} disabled={!may} style={hoverStyle(may)}
        accessibilityRole={may ? 'button' : undefined} accessibilityLabel={may ? `What ${task.title} waits for. Change it` : `What ${task.title} waits for`}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>{children}</View>
        {may && <Ionicons name="git-branch-outline" size={13} color={colors.gray[500]} />}
      </Pressable>
    );
  };

  const sheets = (
    <>
      {menu && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={menu.kind === 'owner' ? 280 : 220}>
          {menu.kind === 'status' && (
            <View style={{ padding: 6, gap: 2 }}>
              {STATUS_CHOICES.filter(([k]) => k !== 'on_hold' || menu.task.can_hold).map(([k, label, color]) => (
                <MenuLine key={k} label={label} color={color} current={(menu.task.is_done ? 'done' : statusOf(menu.task)) === k} onPress={() => setStatus(menu.task, k)} />
              ))}
            </View>
          )}
          {menu.kind === 'priority' && (
            <View style={{ padding: 6, gap: 2 }}>
              {[1, 2, 3, 4].map((p) => (
                <MenuLine key={p} label={PRIORITY_NAMES[p]} current={menu.task.priority === p} onPress={() => setPriority(menu.task, p)} face={<Ionicons name="flag" size={14} color={p === 1 ? colors.red[600] : p === 2 ? colors.amber[600] : colors.gray[500]} />} />
              ))}
            </View>
          )}
          {menu.kind === 'owner' && <OwnerMenu task={menu.task} onPick={(u) => assign(menu.task, u)} />}
        </Popover>
      )}
      <PriorityReasonSheet
        open={!!askPriority} from={askPriority?.task.priority} to={askPriority?.p} title={askPriority?.task.title}
        onClose={() => setAskPriority(null)}
        onSave={(reason) => run(askPriority.task, () => api.put(`/todos/${askPriority.task.id}`, { priority: askPriority.p, priority_reason: reason }, { __skipOops: true }), `Priority: ${PRIORITY_NAMES[askPriority.p]}`)}
      />
      <NoteSheet
        open={!!stuck} title="What is it stuck on?" label="Mark as stuck" placeholder="e.g. The vendor has not sent the quotation"
        intro={stuck ? `"${stuck.title}" shows as Stuck until this is cleared in its task window.` : ''}
        onClose={() => setStuck(null)}
        onSave={(note) => run(stuck, () => api.post(`/todos/${stuck.id}/blockers`, { kind: 'issue', note }, { __skipOops: true }), 'Marked as stuck')}
      />
      {waits && (
        <WaitsForSheet
          item={waits} siblings={candidates.filter((c) => c.id !== waits.id)}
          onClose={() => setWaits(null)} onSaved={() => onChanged?.()}
        />
      )}
    </>
  );

  return { tick, statusCell, priorityCell, ownerCell, waitingCell, sheets, busy, onOpen };
}
