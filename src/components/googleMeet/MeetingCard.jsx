import { useState } from 'react';
import { View, Text, Linking } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, errorText, timeRange } from './parts';

const ANSWERS = { accepted: 'accepted', declined: 'declined', tentative: 'maybe', needsAction: 'no answer yet' };

/** One meeting: when, who, the join link, and for those who may manage it: change, cancel, check with Google. */
export default function MeetingCard({ meeting: m, onChanged, onEdit, onOpenTask }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState(null);
  const cancelled = m.meeting_status === 'cancelled';
  const names = [...m.participants.map((p) => p.name), ...m.external_emails];
  const small = { fontSize: fontSize.sm, color: colors.gray[600] };
  const state = cancelled ? ['Cancelled', colors.red] : m.ended ? ['Ended', colors.gray] : ['Scheduled', colors.green];

  const cancel = async () => {
    const ok = await confirmDialog({ title: 'Cancel this meeting?', message: 'It is removed from the company calendar and Google tells the guests.', confirmLabel: 'Cancel meeting', cancelLabel: 'Keep it', destructive: true });
    if (!ok) return;
    setBusy(true);
    try {
      await api.post(`/meetings/${m.meeting_id}/cancel`, {}, { __skipOops: true, timeout: 60000 });
      showToast({ message: 'Meeting cancelled', tone: 'success' });
    } catch (err) {
      showToast({ message: errorText(err, 'Could not cancel it'), tone: 'error' });
    }
    setBusy(false);
    onChanged?.();
  };
  const check = async () => {
    setBusy(true);
    try {
      const res = await api.get(`/meetings/${m.meeting_id}`, { params: { refresh: 1 }, __skipOops: true, timeout: 60000 });
      setAnswers(res.data.responses);
      showToast({ message: 'Up to date with Google Calendar', tone: 'success' });
      onChanged?.();
    } catch (err) {
      showToast({ message: errorText(err, 'Could not check with Google'), tone: 'error' });
    }
    setBusy(false);
  };

  return (
    <View style={{ padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <Text style={{ flex: 1, fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900], wordBreak: 'break-word', textDecorationLine: cancelled ? 'line-through' : 'none' }}>{m.meeting_title}</Text>
        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: state[1][50] }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: state[0] === 'Ended' ? colors.gray[600] : state[1][700] }}>{state[0]}</Text>
        </View>
      </View>
      <Text style={small}>{timeRange(m.scheduled_start, m.scheduled_end)}</Text>
      {!!(m.task_title || m.project_name) && !!onOpenTask && <Text style={small}>{m.task_title ? `Task: ${m.task_title}` : `Project: ${m.project_name}`}</Text>}
      {!!m.meeting_description && <Text style={small} numberOfLines={4} selectable>{m.meeting_description}</Text>}
      <Text style={small}>Organiser: {m.organizer_email}{m.created_by_name ? ` · scheduled by ${m.created_by_name}` : ''}</Text>
      {!!names.length && <Text style={small}>Participants: {names.join(', ')}</Text>}
      {!!m.meeting_url && <Text style={{ fontSize: fontSize.sm, color: colors.brand[600], wordBreak: 'break-all' }} selectable>{m.meeting_url}</Text>}
      {!!answers && answers.map((a) => <Text key={a.email} style={small}>{a.email}: {ANSWERS[a.response] || a.response}</Text>)}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {!!m.meeting_url && !m.ended && <Button small tone="solid" icon="videocam" label="Join" onPress={() => Linking.openURL(m.meeting_url)} accessibilityLabel={`Join ${m.meeting_title}`} />}
        {m.can_manage && <Button small icon="create-outline" label="Change" disabled={busy} onPress={() => onEdit?.(m)} accessibilityLabel={`Change ${m.meeting_title}`} />}
        {m.can_manage && <Button small icon="refresh" label="Check with Google" disabled={busy} onPress={check} />}
        {m.can_manage && <Button small tone="danger" label="Cancel meeting" disabled={busy} onPress={cancel} accessibilityLabel={`Cancel ${m.meeting_title}`} />}
        {!!onOpenTask && !!m.task_title && <Button small label="Open task" onPress={() => onOpenTask(m.task_id)} />}
      </View>
    </View>
  );
}
