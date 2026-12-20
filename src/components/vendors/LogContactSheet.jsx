import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import { Button, Input, Check } from '../departments/parts';
import ReworkEvidence, { useWorkEvidence, evidenceIds } from '../review/ReworkEvidence';
import { CHANNELS, PENDING_KINDS } from './contact';
import { Field, DateButton, FollowUpPicker, StatusChips } from './fields';

/**
 * Write down one call, WhatsApp, email, meeting or site visit with a task's vendor (POST /todos/:id/communications):
 * what was discussed, what they said, the new communication status, the date they committed to, the next follow-up,
 * a meeting, pending drawings / quotations, and photos or PDFs. The task's own status does not change: a vendor's
 * "yes" never finishes or unlocks a task. `task`: { id, title, workflow }.
 */
export default function LogContactSheet({ task, channel: initialChannel, vendorId, onClose, onSaved }) {
  const colors = useColors();
  const open = !!task;
  const w = task?.workflow || {};
  const [channel, setChannel] = useState('call');
  const [notes, setNotes] = useState('');
  const [response, setResponse] = useState('');
  const [status, setStatus] = useState('');
  const [committed, setCommitted] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingTime, setMeetingTime] = useState('');
  const [pending, setPending] = useState([]);
  const [newPending, setNewPending] = useState('');
  const [pendingKind, setPendingKind] = useState('drawing');
  const [busy, setBusy] = useState(false);
  const att = useWorkEvidence(open);

  useEffect(() => {
    if (!open) return;
    setChannel(initialChannel || 'call');
    setNotes('');
    setResponse('');
    const before = w.contact_status || 'not_contacted';
    setStatus(before === 'not_contacted' ? 'contacted' : before);
    setCommitted(w.committed_date || '');
    setFollowUp('');
    setMeetingDate(w.meeting_date || '');
    setMeetingTime(w.meeting_time || '');
    setPending(w.pending || []);
    setNewPending('');
  }, [open, task?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const who = w.vendor || w.contact_name || 'the vendor';
  const addPending = () => {
    const text = newPending.trim();
    if (!text) return;
    setPending((p) => [...p, { text, kind: pendingKind, done: false }]);
    setNewPending('');
  };
  const save = async () => {
    if (!notes.trim() && !response.trim() && status === (w.contact_status || 'not_contacted')) {
      showToast({ message: 'Write what was said, or pick the new status', tone: 'error' });
      return;
    }
    if (status === 'meeting_scheduled' && !meetingDate) {
      showToast({ message: 'Pick the day of the meeting', tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      const files = await evidenceIds(att, task.id);
      if (files.error) { showToast({ message: files.error, tone: 'error' }); return; }
      const body = {
        channel, notes: notes.trim(), response: response.trim(), status_after: status || undefined,
        committed_date: committed || '', pending, attachment_ids: files.ids,
        ...(vendorId ? { vendor_id: vendorId } : {}),
        ...(followUp ? { follow_up: followUp } : {}),
        ...(status === 'meeting_scheduled' || meetingDate ? { meeting_date: meetingDate || '', meeting_time: meetingTime || '' } : {}),
      };
      await api.post(`/todos/${task.id}/communications`, body, { __skipOops: true });
      showToast({ message: followUp ? 'Logged. The follow-up is set.' : 'Logged', tone: 'success' });
      onSaved?.();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not log it', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Log contact with ${who}`} width={540}>
      <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ gap: spacing.md, padding: spacing.md }}>
        <Text numberOfLines={2} style={{ fontSize: 13, color: colors.gray[600] }}>For "{task.title}". This changes the communication status only; the task is finished on its own.</Text>
        <Field label="How">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CHANNELS.map(([k, label, icon]) => {
              const on = channel === k;
              return (
                <Pressable key={k} onPress={() => setChannel(k)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: on ? BRAND : colors.gray[300], backgroundColor: on ? colors.brand[50] : 'transparent' }}>
                  <Ionicons name={icon} size={14} color={on ? BRAND : colors.gray[600]} />
                  <Text style={{ fontSize: 13, fontWeight: on ? '700' : '500', color: colors.gray[900] }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Field>
        <Field label="What we discussed"><Input value={notes} onChangeText={setNotes} placeholder="e.g. Asked for the sprinkler layout for level 2" accessibilityLabel="What we discussed" multiline style={{ minHeight: 60 }} autoFocus /></Field>
        <Field label="What they said"><Input value={response} onChangeText={setResponse} placeholder="e.g. Will send it on Friday" accessibilityLabel="Vendor response" multiline style={{ minHeight: 44 }} /></Field>
        <Field label="Communication status now"><StatusChips value={status} onChange={setStatus} /></Field>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          <Field label="They committed to finish by"><DateButton value={committed} onChange={setCommitted} label="Committed completion date" /></Field>
          {(status === 'meeting_scheduled' || !!meetingDate) && (
            <Field label="Meeting">
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <DateButton value={meetingDate} onChange={setMeetingDate} label="Meeting day" />
                <Input value={meetingTime} onChangeText={setMeetingTime} placeholder="10:30" accessibilityLabel="Meeting time (HH:MM)" style={{ width: 70, paddingVertical: 6 }} />
              </View>
            </Field>
          )}
        </View>
        <Field label="Next follow-up"><FollowUpPicker value={followUp} onChange={setFollowUp} /></Field>
        <Field label="Pending from them">
          {pending.map((p, i) => (
            <View key={`${p.text}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Check on={p.done} onPress={() => setPending(pending.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} label={`${p.done ? 'Not received' : 'Received'}: ${p.text}`} />
              <Text style={{ flex: 1, fontSize: 13, color: colors.gray[900], textDecorationLine: p.done ? 'line-through' : 'none' }}>
                {PENDING_KINDS.find(([k]) => k === p.kind)?.[1] || 'Other'}: {p.text}
              </Text>
              <Pressable onPress={() => setPending(pending.filter((_, j) => j !== i))} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Remove ${p.text}`}>
                <Ionicons name="close" size={16} color={colors.gray[500]} />
              </Pressable>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {PENDING_KINDS.map(([k, l]) => (
              <Pressable key={k} onPress={() => setPendingKind(k)} accessibilityRole="radio" accessibilityState={{ checked: pendingKind === k }} accessibilityLabel={l}
                style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.full, backgroundColor: pendingKind === k ? colors.gray[200] : 'transparent' }}>
                <Text style={{ fontSize: 12, fontWeight: pendingKind === k ? '700' : '500', color: colors.gray[800] }}>{l}</Text>
              </Pressable>
            ))}
            <Input value={newPending} onChangeText={setNewPending} onSubmitEditing={addPending} placeholder="e.g. Sprinkler layout, level 2 (Enter)" accessibilityLabel="Add a pending requirement" style={{ flexGrow: 1, minWidth: 180, paddingVertical: 6 }} />
          </View>
        </Field>
        <Field label="Photos or PDFs (optional)">
          <ReworkEvidence att={att} targetId={task.id} active purpose="this note" />
        </Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} />
          <Button label="Save" icon="checkmark" tone="solid" onPress={save} disabled={busy} />
        </View>
      </ScrollView>
    </Modal>
  );
}
