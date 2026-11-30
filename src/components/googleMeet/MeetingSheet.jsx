import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import Modal from '../Modal';
import DueDatePicker from '../DueDatePicker';
import AnimatedPressable from '../AnimatedPressable';
import { Chip } from '../kit';
import { toYmd, formatDue, formatTime } from '../../utils/dates';
import { showToast } from '../../utils/events';
import { Button, Input, Label, errorText } from './parts';

const LENGTHS = [15, 30, 45, 60, 90, 120];
const lengthLabel = (m) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);
const pad = (n) => String(n).padStart(2, '0');
const split = (iso) => { const d = new Date(iso); return { date: toYmd(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }; };
const addresses = (text) => text.split(/[\s,;]+/).filter(Boolean);

/**
 * Schedule a meeting for a task or project, or change one (`meeting`). Google makes the Meet link and sends the
 * invitations from the company account.
 */
export default function MeetingSheet({ open, onClose, onSaved, taskId, projectId, about, meeting }) {
  const colors = useColors();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [when, setWhen] = useState({ date: null, time: null }); // no date: starts now
  const [minutes, setMinutes] = useState(30);
  const [people, setPeople] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [search, setSearch] = useState('');
  const [outside, setOutside] = useState('');
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef('');
  // The outside addresses can only be edited by someone who may see them.
  const seesAddresses = !meeting || meeting.participant_emails.length > 0;

  useEffect(() => {
    if (!open) return;
    key.current = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setTitle(meeting?.meeting_title || (about ? `Meeting: ${about}` : ''));
    setDescription(meeting?.meeting_description || '');
    setWhen(meeting ? split(meeting.scheduled_start) : { date: null, time: null });
    setMinutes(meeting ? Math.round((new Date(meeting.scheduled_end) - new Date(meeting.scheduled_start)) / 60000) : 30);
    setChosen(meeting ? meeting.participants.map((p) => p.user_id) : []);
    setOutside(meeting ? meeting.external_emails.join(', ') : '');
    setSearch(''); setProblem(''); setBusy(false); setPeople(null);
    api.get('/meetings/people', { __skipOops: true }).then((r) => setPeople(r.data.people)).catch((err) => { setPeople([]); setProblem(errorText(err, 'Could not load the people.')); });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const found = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!people) return [];
    const rest = people.filter((p) => !chosen.includes(p.id) && (!q || `${p.name} ${p.username}`.toLowerCase().includes(q)));
    return rest.slice(0, q ? 8 : 5);
  }, [people, chosen, search]);
  const picked = chosen.map((id) => people?.find((p) => p.id === id) || { id, name: meeting?.participants.find((p) => p.user_id === id)?.name || 'Someone', has_email: true });
  const unreachable = picked.filter((p) => !p.has_email);

  const save = async () => {
    if (when.date && !when.time) { setProblem('Choose a time as well as a date.'); return; }
    const body = { title: title.trim(), description: description.trim(), minutes, participant_ids: chosen };
    if (seesAddresses) body.participant_emails = addresses(outside);
    if (when.date) {
      const start = new Date(`${when.date}T${when.time}:00`);
      const unchanged = meeting && split(meeting.scheduled_start).date === when.date && split(meeting.scheduled_start).time === when.time;
      if (!unchanged) body.starts_at = start.toISOString();
    }
    setBusy(true); setProblem('');
    try {
      const res = meeting
        ? await api.put(`/meetings/${meeting.meeting_id}`, body, { __skipOops: true, timeout: 60000 })
        : await api.post('/meetings', { ...body, task_id: taskId || undefined, project_id: taskId ? undefined : projectId, request_key: key.current }, { __skipOops: true, timeout: 60000 });
      const missed = res.data.without_email || [];
      showToast({
        message: meeting ? 'Meeting updated' : missed.length ? `Meeting scheduled. No e-mail for ${missed.join(', ')}: they were told in TaskHub only.` : 'Meeting scheduled and invitations sent',
        tone: 'success', icon: 'videocam',
      });
      onSaved?.(res.data.meeting);
    } catch (err) {
      setProblem(errorText(err, 'Could not save the meeting.'));
    } finally {
      setBusy(false);
    }
  };

  const quiet = { fontSize: fontSize.sm, color: colors.gray[500] };
  return (
    <Modal open={open} onClose={onClose} title={meeting ? 'Change meeting' : 'Schedule a Google Meet'} width={560}>
      <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.lg }} keyboardShouldPersistTaps="handled">
        <Label>Title</Label>
        <Input value={title} onChangeText={setTitle} maxLength={200} placeholder="Meeting title" accessibilityLabel="Meeting title" />
        <Label>Description</Label>
        <Input value={description} onChangeText={setDescription} maxLength={4000} multiline placeholder="What is it about? (optional)" accessibilityLabel="Meeting description" />

        <Label>Date and time</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {!meeting && <Chip label="Now" icon="flash-outline" active={!when.date} onPress={() => setWhen({ date: null, time: null })} />}
          <Chip label={when.date ? `${formatDue(when.date)}${when.time ? `, ${formatTime(when.time)}` : ''}` : 'Pick date and time'} icon="calendar-outline" active={!!when.date} onPress={() => setPicking(true)} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {[...new Set([...LENGTHS, minutes])].sort((a, b) => a - b).map((m) => <Chip key={m} small label={lengthLabel(m)} active={minutes === m} onPress={() => setMinutes(m)} />)}
        </View>

        <Label>Participants</Label>
        {!!picked.length && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {picked.map((p) => <Chip key={p.id} label={p.name} active onRemove={() => setChosen((c) => c.filter((x) => x !== p.id))} />)}
          </View>
        )}
        <Input value={search} onChangeText={setSearch} placeholder="Search colleagues" accessibilityLabel="Search colleagues" />
        {!people && <ActivityIndicator color={BRAND} />}
        {found.map((p) => (
          <AnimatedPressable key={p.id} onPress={() => { setChosen((c) => [...c, p.id]); setSearch(''); }} accessibilityLabel={`Invite ${p.name}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, paddingHorizontal: spacing.sm, borderRadius: radius.md }}>
            <Ionicons name="person-add-outline" size={16} color={colors.gray[500]} />
            <Text style={{ flex: 1, fontSize: fontSize.base, color: colors.gray[900] }} numberOfLines={1}>{p.name}</Text>
            {!p.has_email && <Text style={quiet}>no e-mail</Text>}
          </AnimatedPressable>
        ))}
        {!!unreachable.length && <Text style={{ fontSize: fontSize.sm, color: colors.amber[700] }}>{unreachable.map((p) => p.name).join(', ')} {unreachable.length === 1 ? 'has' : 'have'} no e-mail address, so no invitation can be e-mailed. They are told in TaskHub, or add their address below.</Text>}
        {seesAddresses && (
          <>
            <Label>Other e-mail addresses</Label>
            <Input value={outside} onChangeText={setOutside} placeholder="name@company.com, another@partner.com" autoCapitalize="none" keyboardType="email-address" accessibilityLabel="Other e-mail addresses" />
          </>
        )}

        <Text style={quiet}>The meeting is made with the company Google account, which e-mails the invitations.</Text>
        {!!problem && <Text style={{ color: colors.red[600], fontSize: fontSize.sm }}>{problem}</Text>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Button label={busy ? 'Working…' : meeting ? 'Save changes' : 'Create Meet link'} icon="videocam" tone="solid" disabled={busy} onPress={save} />
          <Button label="Close" onPress={onClose} />
        </View>
      </ScrollView>
      <DueDatePicker visible={picking} onClose={() => setPicking(false)} date={when.date} time={when.time} onChange={({ date, time }) => { setWhen({ date, time }); setProblem(''); }} />
    </Modal>
  );
}
