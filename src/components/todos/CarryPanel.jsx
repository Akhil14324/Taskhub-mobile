import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useChat } from '../../context/ChatContext';
import { spacing, radius } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import { paletteHex, paletteInk } from '../board/model';
import Modal from '../Modal';
import { Button, Input } from '../departments/parts';
import { Field, FollowUpPicker } from '../vendors/fields';

/**
 * Carry-forward on one task (backend migration 107, `GET|POST|DELETE /todos/:id/carry`). Unfinished department work
 * is carried to the next working day by itself at the end of the day and the person responsible is reminded the
 * next morning, so nobody has to make a new task. Here the person can also "Stop for today": write where they
 * stopped and what comes next (that goes into tomorrow's reminder), and pick another day to go on. It shows the
 * carry that brought the task into today (days in a row, where it stopped, what is next), today's stop, a pause
 * until a later day, and the history. `todo`: { id, title, is_done }.
 */
const REASON = {
  stopped: 'Stopped for the day',
  in_progress: 'Was in progress and not finished',
  due: 'Was due and not finished',
  overdue: 'Late and still open',
};
const hourText = (h) => `${((h + 11) % 12) + 1}:00 ${h < 12 ? 'am' : 'pm'}`;

export default function CarryPanel({ todo }) {
  const colors = useColors();
  const { subscribe } = useChat();
  const [data, setData] = useState(null);
  const [stopping, setStopping] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const id = todo?.id;

  const load = useCallback(() => {
    if (!id) return;
    api.get(`/todos/${id}/carry`, { __skipOops: true }).then((r) => setData(r.data)).catch(() => setData(null));
  }, [id]);
  useEffect(() => { setData(null); load(); }, [load]);
  useEffect(() => subscribe('todo:changed', (e) => { if (!e?.todoId || Number(e.todoId) === id) load(); }), [subscribe, load, id]);

  if (!todo || !data) return null;
  const { history, today, settings } = data;
  const done = !!todo.is_done;
  const stopToday = history.find((h) => h.day === today && h.reason === 'stopped');
  const autoToday = history.find((h) => h.day === today && h.reason !== 'stopped');
  const last = history.find((h) => h.day < today);
  const carriedIn = !done && last && last.to_day === today ? last : null;
  const paused = !done && !stopToday && last && last.to_day > today ? last : null;
  if (done && !history.length) return null;

  const tone = (c) => ({ backgroundColor: paletteHex(c), borderRadius: radius.md, padding: spacing.sm, gap: 3 });
  const ink = (c) => paletteInk(c);
  const lines = (h, c) => (
    <>
      {!!h.note && <Text style={{ fontSize: 13, color: ink(c) }}>Stopped at: {h.note}</Text>}
      {!!h.next_step && <Text style={{ fontSize: 13, color: ink(c) }}>Next: {h.next_step}</Text>}
    </>
  );
  const takeBack = async () => {
    try {
      await api.delete(`/todos/${id}/carry`);
      showToast('It goes on today');
      load();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not take it back', tone: 'error' });
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="arrow-redo-outline" size={15} color={colors.gray[600]} />
        <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: colors.gray[800] }}>Carry forward</Text>
        {!done && !stopToday && (
          <Pressable onPress={() => setStopping(true)} accessibilityRole="button" accessibilityLabel="Stop for today and carry it to the next day"
            style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, borderWidth: 1, borderColor: colors.gray[300], backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Ionicons name="moon-outline" size={13} color={colors.gray[700]} />
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[800] }}>Stop for today</Text>
          </Pressable>
        )}
      </View>

      {carriedIn && (
        <View style={tone(carriedIn.streak >= settings.escalate_after ? 'red' : 'orange')}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: ink(carriedIn.streak >= settings.escalate_after ? 'red' : 'orange') }}>
            Carried from {formatDue(carriedIn.day).toLowerCase()}{carriedIn.streak > 1 ? `, ${carriedIn.streak} days in a row` : ''}
          </Text>
          <Text style={{ fontSize: 12, color: ink(carriedIn.streak >= settings.escalate_after ? 'red' : 'orange') }}>{REASON[carriedIn.reason] || 'Not finished'}{carriedIn.person_name ? `, ${carriedIn.person_name} was reminded` : ''}</Text>
          {lines(carriedIn, carriedIn.streak >= settings.escalate_after ? 'red' : 'orange')}
        </View>
      )}

      {stopToday && (
        <View style={tone('blue')}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: ink('blue') }}>
            Stopped for today. Goes on {formatDue(stopToday.to_day).toLowerCase()}
          </Text>
          <Text style={{ fontSize: 12, color: ink('blue') }}>
            {stopToday.person_name || 'The person responsible'} will be reminded at {hourText(settings.remind_hour)}{stopToday.stopped_by_name && stopToday.stopped_by !== stopToday.person_id ? `. Stopped by ${stopToday.stopped_by_name}` : ''}.
          </Text>
          {lines(stopToday, 'blue')}
          {!done && !stopToday.reminded_at && (
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 2 }}>
              <Pressable onPress={() => setStopping(true)} accessibilityRole="button" accessibilityLabel="Change today's stop">
                <Text style={{ fontSize: 12, fontWeight: '700', color: ink('blue'), textDecorationLine: 'underline' }}>Change</Text>
              </Pressable>
              <Pressable onPress={takeBack} accessibilityRole="button" accessibilityLabel="Take back the stop, it goes on today">
                <Text style={{ fontSize: 12, fontWeight: '700', color: ink('blue'), textDecorationLine: 'underline' }}>Take back</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      {!stopToday && autoToday && !done && (
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>The day is closed: it is carried to {formatDue(autoToday.to_day).toLowerCase()} and {autoToday.person_name || 'the person responsible'} will be reminded.</Text>
      )}
      {paused && (
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>Paused until {formatDue(paused.to_day).toLowerCase()}{paused.note ? `. Stopped at: ${paused.note}` : ''}</Text>
      )}
      {!carriedIn && !stopToday && !autoToday && !paused && !done && (
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>
          If it is not finished today it is carried to the next working day by itself, and the person responsible is reminded at {hourText(settings.remind_hour)}.
        </Text>
      )}

      {history.length > 0 && (
        <Pressable onPress={() => setShowHistory((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showHistory }} accessibilityLabel={`Carry-forward history, ${history.length}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name={showHistory ? 'chevron-down' : 'chevron-forward'} size={13} color={colors.gray[600]} />
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>History ({history.length})</Text>
        </Pressable>
      )}
      {showHistory && history.map((h) => (
        <View key={h.id} style={{ paddingLeft: 17, gap: 1 }}>
          <Text style={{ fontSize: 12, color: colors.gray[800] }}>
            {formatDue(h.day)} to {formatDue(h.to_day).toLowerCase()}: {REASON[h.reason] || h.reason}{h.streak > 1 ? ` (day ${h.streak})` : ''}
          </Text>
          {(!!h.note || !!h.next_step) && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{[h.note && `Stopped at: ${h.note}`, h.next_step && `Next: ${h.next_step}`].filter(Boolean).join(' · ')}</Text>}
          <Text style={{ fontSize: 11, color: colors.gray[500] }}>
            {[h.stopped_by_name && `by ${h.stopped_by_name}`, h.reminded_at && 'reminded', h.followed_at && 'followed up', h.escalated_at && 'told the people above'].filter(Boolean).join(', ')}
          </Text>
        </View>
      ))}

      {stopping && (
        <StopForTodaySheet todo={todo} current={stopToday} settings={settings} onClose={() => setStopping(false)} onSaved={() => { setStopping(false); load(); }} />
      )}
    </View>
  );
}

/** "Stop for today": where it stopped, what comes next and the day it goes on. */
export function StopForTodaySheet({ todo, current, settings, onClose, onSaved }) {
  const colors = useColors();
  const [note, setNote] = useState(current?.note || '');
  const [next, setNext] = useState(current?.next_step || '');
  const [resume, setResume] = useState(current?.to_day || '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/todos/${todo.id}/carry`, { note, next_step: next, resume_on: resume || undefined });
      const c = r.data.carry;
      showToast(`Carried to ${formatDue(c.to_day).toLowerCase()}. ${c.person_name || 'The person responsible'} will be reminded.`);
      onSaved?.(c);
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Stop for today" width={480}>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: spacing.md, padding: spacing.md }}>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>
          "{todo.title}" stays open and goes on another day. No new task is made: the person responsible is reminded that morning at {hourText(settings?.remind_hour ?? 9)} with what you write here.
        </Text>
        <Field label="Where did you stop?">
          <Input value={note} onChangeText={setNote} placeholder="e.g. Shuttering done on the east side" accessibilityLabel="Where did you stop" multiline style={{ minHeight: 60 }} autoFocus />
        </Field>
        <Field label="What comes next?">
          <Input value={next} onChangeText={setNext} placeholder="e.g. Finish the west side, then call for inspection" accessibilityLabel="What comes next" multiline style={{ minHeight: 44 }} />
        </Field>
        <Field label="Go on">
          <View style={{ gap: 6 }}>
            <FollowUpPicker value={resume} onChange={setResume} label="Go on" />
            {!resume && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Nothing picked: the next working day</Text>}
          </View>
        </Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} />
          <Button label="Stop for today" icon="moon-outline" tone="solid" onPress={save} disabled={busy} />
        </View>
      </ScrollView>
    </Modal>
  );
}
