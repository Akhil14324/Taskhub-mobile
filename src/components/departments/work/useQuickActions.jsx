import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../../theme/theme';
import { showToast } from '../../../utils/events';
import { todayYmd } from '../../../utils/dates';
import Modal from '../../Modal';
import Popover, { anchorOf } from '../../board/Popover';
import DueDatePicker from '../../DueDatePicker';
import LogContactSheet from '../../vendors/LogContactSheet';
import { PENDING_KINDS } from '../../vendors/contact';
import { Field } from '../../vendors/fields';
import { StopForTodaySheet } from '../../todos/CarryPanel';
import { pickFile } from '../../todos/collab';
import { Button, Input, Check } from '../parts';
import useTaskControls from '../TaskControls';

const errorOf = (e, fallback) => e?.response?.data?.error || fallback;

/** One line to write: the next action, or a note on the task. */
function LineSheet({ open, title, label, placeholder, initial = '', multiline, save, saveLabel = 'Save', onClose }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setText(initial); }, [open, initial]);
  const go = async () => {
    setBusy(true);
    try { if (await save(text.trim())) onClose(); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} width={460}>
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Field label={label}><Input value={text} onChangeText={setText} autoFocus multiline={multiline} style={multiline ? { minHeight: 76 } : undefined} placeholder={placeholder} accessibilityLabel={label} /></Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label={saveLabel} onPress={go} disabled={busy} />
        </View>
      </View>
    </Modal>
  );
}

/** What the task is waiting on: drawings, quotations, documents and decisions, ticked when they arrive. */
function WaitingSheet({ task, onClose, onSaved }) {
  const colors = useColors();
  const [list, setList] = useState(task?.workflow?.pending || []);
  const [text, setText] = useState('');
  const [kind, setKind] = useState('document');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setList(task?.workflow?.pending || []); setText(''); }, [task?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!task) return null;
  const add = () => { const t = text.trim(); if (t) { setList((l) => [...l, { text: t, kind, done: false }]); setText(''); } };
  const save = async () => {
    setBusy(true);
    try { await api.put(`/todos/${task.id}/workflow`, { pending: list }, { __skipOops: true }); showToast({ message: 'Saved', tone: 'success' }); onSaved?.(); onClose(); }
    catch (e) { showToast({ message: errorOf(e, 'Could not save'), tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Waiting on" width={480}>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>For "{task.title}". Tick an entry when it arrives or is decided.</Text>
        {!list.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>Nothing is being waited for.</Text>}
        {list.map((p, i) => (
          <View key={`${p.text}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Check on={p.done} label={`${p.text} received`} onPress={() => setList((l) => l.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
            <Text style={{ flex: 1, fontSize: 14, color: colors.gray[900], textDecorationLine: p.done ? 'line-through' : 'none' }}>{p.text} <Text style={{ color: colors.gray[500] }}>· {PENDING_KINDS.find(([k]) => k === p.kind)?.[1] || 'Other'}</Text></Text>
            <Pressable onPress={() => setList((l) => l.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove ${p.text}`} hitSlop={8}><Ionicons name="close" size={16} color={colors.gray[500]} /></Pressable>
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {PENDING_KINDS.map(([k, label]) => (
            <Pressable key={k} onPress={() => setKind(k)} accessibilityRole="radio" accessibilityState={{ checked: kind === k }}
              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, borderWidth: 1, borderColor: kind === k ? BRAND : colors.gray[300], backgroundColor: kind === k ? colors.brand[50] : 'transparent' }}>
              <Text style={{ fontSize: 13, fontWeight: kind === k ? '700' : '500', color: colors.gray[900] }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Input style={{ flex: 1 }} value={text} onChangeText={setText} onSubmitEditing={add} placeholder="e.g. Pour date" accessibilityLabel="Waiting on" />
          <Button label="Add" onPress={add} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label="Save" onPress={save} disabled={busy} />
        </View>
      </ScrollView>
    </Modal>
  );
}

/** "Stop for today" asks the server for the reminder settings first. */
function StopHost({ task, onClose, onSaved }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    if (!task) { setInfo(null); return; }
    api.get(`/todos/${task.id}/carry`, { __skipOops: true }).then((r) => setInfo(r.data)).catch((e) => { showToast({ message: errorOf(e, 'Could not open this'), tone: 'error' }); onClose(); });
  }, [task?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!task || !info) return null;
  return <StopForTodaySheet todo={task} current={info.today} settings={info.settings} onClose={onClose} onSaved={onSaved} />;
}

/**
 * The same quick actions on every task row and card: tick, status, owner, priority (with its reason) and what it waits
 * for come from useTaskControls; this adds the "..." menu with next action, waiting on, due date, note, file, log a
 * vendor contact and stop for today. Every change saves at once, says so with a toast and reloads through `onChanged`.
 * Returns { ctl, more(task), sheets }: draw `ctl.tick/statusCell/priorityCell/ownerCell`, `more(task)` and `sheets`.
 */
export default function useQuickActions({ onChanged, onOpen, candidates = [] }) {
  const colors = useColors();
  const ctl = useTaskControls({ onChanged, onOpen, candidates });
  const [menu, setMenu] = useState(null); // { task, anchor }
  const [dialog, setDialog] = useState(null); // { kind, task }
  const done = () => onChanged?.();

  const put = (task, body, said) => async () => {
    try { await api.put(`/todos/${task.id}`, body, { __skipOops: true }); showToast({ message: said, tone: 'success' }); done(); return true; }
    catch (e) { showToast({ message: errorOf(e, 'Could not save'), tone: 'error' }); return false; }
  };
  const attach = async (task) => {
    const file = await pickFile();
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      await api.post(`/collab/todos/${task.id}/attachments?for=task&cell=files`, form);
      showToast({ message: 'File added', tone: 'success' }); done();
    } catch (e) { showToast({ message: errorOf(e, 'Could not add the file'), tone: 'error' }); }
  };
  const items = (task) => [
    ['Open the task', 'open-outline', () => onOpen?.(task)],
    ['Next action', 'arrow-forward-circle-outline', () => setDialog({ kind: 'next', task })],
    ['Waiting on', 'hourglass-outline', () => setDialog({ kind: 'waiting', task })],
    ['Due date', 'calendar-outline', () => setDialog({ kind: 'due', task })],
    ['Add a note', 'chatbox-ellipses-outline', () => setDialog({ kind: 'note', task })],
    ['Attach a file', 'attach-outline', () => attach(task)],
    ['Log a vendor contact', 'call-outline', () => setDialog({ kind: 'log', task })],
    ['Stop for today', 'moon-outline', () => setDialog({ kind: 'stop', task })],
  ];
  const more = (task) => (
    <Pressable
      onPress={(e) => setMenu({ task, anchor: anchorOf(e) })} hitSlop={8} accessibilityRole="button" accessibilityLabel={`More actions for ${task.title}`}
      style={({ hovered }) => ({ padding: 4, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
    >
      <Ionicons name="ellipsis-horizontal" size={18} color={colors.gray[600]} />
    </Pressable>
  );
  const close = () => setDialog(null);
  const t = dialog?.task;
  const sheets = (
    <>
      {ctl.sheets}
      {menu && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={250}>
          <View style={{ padding: 6, gap: 2 }}>
            {items(menu.task).map(([label, icon, fn]) => (
              <Pressable key={label} onPress={() => { setMenu(null); fn(); }} accessibilityRole="button"
                style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
                <Ionicons name={icon} size={16} color={colors.gray[600]} />
                <Text style={{ fontSize: 14, color: colors.gray[900] }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </Popover>
      )}
      <LineSheet
        open={dialog?.kind === 'next'} title="Next action" label={t ? `What happens next on "${t.title}"` : ''} placeholder="e.g. Call Bharath for the revised quote"
        initial={t?.workflow?.next_action || ''} onClose={close} save={async (text) => { try { await api.put(`/todos/${t.id}/workflow`, { next_action: text }, { __skipOops: true }); showToast({ message: text ? 'Next action saved' : 'Next action cleared', tone: 'success' }); done(); return true; } catch (e) { showToast({ message: errorOf(e, 'Could not save'), tone: 'error' }); return false; } }}
      />
      <LineSheet
        open={dialog?.kind === 'note'} title="Add a note" label="Note" multiline placeholder="Anything the team should know" saveLabel="Post note" onClose={close}
        save={async (text) => { if (!text) return false; try { await api.post(`/todos/${t.id}/comments`, { body: text }, { __skipOops: true }); showToast({ message: 'Note added', tone: 'success' }); done(); return true; } catch (e) { showToast({ message: errorOf(e, 'Could not add the note'), tone: 'error' }); return false; } }}
      />
      {dialog?.kind === 'waiting' && <WaitingSheet task={t} onClose={close} onSaved={done} />}
      {dialog?.kind === 'due' && (
        <DueDatePicker visible allowTime={false} date={t.due_date || todayYmd()} onClose={close}
          onChange={({ date }) => { close(); if (date) put(t, { due_date: date }, 'Due date saved')(); }} />
      )}
      {dialog?.kind === 'log' && <LogContactSheet task={t} onClose={close} onSaved={done} />}
      {dialog?.kind === 'stop' && <StopHost task={t} onClose={close} onSaved={() => { close(); done(); }} />}
    </>
  );
  return { ctl, more, sheets };
}
