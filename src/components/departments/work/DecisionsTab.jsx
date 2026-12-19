import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../../theme/theme';
import { showToast } from '../../../utils/events';
import { timeAgo } from '../../../utils/dates';
import Modal from '../../Modal';
import { Button, Input } from '../parts';
import { Field } from '../../vendors/fields';

const errorOf = (e, fallback) => e?.response?.data?.error || fallback;

/** Ask a new question: the question and its options (one per line, optional). */
function AddSheet({ open, todo, onClose, onSaved }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!question.trim() || busy) return;
    setBusy(true);
    try {
      await api.post(`/todos/${todo.id}/decisions`, { question, options: options.split('\n').map((x) => x.trim()).filter(Boolean) }, { __skipOops: true });
      setQuestion(''); setOptions('');
      showToast({ message: 'Decision added', tone: 'success' });
      onSaved?.(); onClose();
    } catch (e) { showToast({ message: errorOf(e, 'Could not add it'), tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a decision" width={460}>
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Field label="What has to be decided?"><Input value={question} onChangeText={setQuestion} autoFocus multiline style={{ minHeight: 56 }} placeholder="e.g. Which outlet type: British or German DIN?" accessibilityLabel="Question" /></Field>
        <Field label="Options, one per line (optional)"><Input value={options} onChangeText={setOptions} multiline style={{ minHeight: 76 }} placeholder={'British\nGerman DIN'} accessibilityLabel="Options" /></Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label="Add" onPress={save} disabled={!question.trim() || busy} />
        </View>
      </View>
    </Modal>
  );
}

/** Pick an option (or write the answer) and say why. */
function DecideSheet({ decision, todo, onClose, onSaved }) {
  const colors = useColors();
  const [chosen, setChosen] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!decision) return null;
  const options = decision.options || [];
  const save = async () => {
    if (!chosen.trim() || !reason.trim() || busy) return;
    setBusy(true);
    try {
      await api.put(`/todos/${todo.id}/decisions/${decision.id}/decide`, { chosen, reason }, { __skipOops: true });
      showToast({ message: 'Decision saved', tone: 'success' });
      onSaved?.(); onClose();
    } catch (e) { showToast({ message: errorOf(e, 'Could not save the decision'), tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Decide" width={460}>
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.gray[900] }}>{decision.question}</Text>
        {options.length > 0 ? (
          <View style={{ gap: 6 }}>
            {options.map((o) => (
              <Pressable key={o} onPress={() => setChosen(o)} accessibilityRole="radio" accessibilityState={{ checked: chosen === o }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: chosen === o ? BRAND : colors.gray[300], backgroundColor: chosen === o ? colors.brand[50] : 'transparent' }}>
                <Ionicons name={chosen === o ? 'radio-button-on' : 'radio-button-off'} size={18} color={chosen === o ? BRAND : colors.gray[400]} />
                <Text style={{ fontSize: 14, color: colors.gray[900] }}>{o}</Text>
              </Pressable>
            ))}
          </View>
        ) : <Field label="The answer"><Input value={chosen} onChangeText={setChosen} accessibilityLabel="The answer" autoFocus /></Field>}
        <Field label="Why"><Input value={reason} onChangeText={setReason} multiline style={{ minHeight: 56 }} placeholder="So the team knows the reason later" accessibilityLabel="Reason" /></Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label="Save decision" onPress={save} disabled={!chosen.trim() || !reason.trim() || busy} />
        </View>
      </View>
    </Modal>
  );
}

/** The open and decided questions of a work category (GET /todos/:id/decisions). `data` is useCategoryData(todo.id). */
export default function DecisionsTab({ todo, data, canEdit, onChanged }) {
  const colors = useColors();
  const [adding, setAdding] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const [busy, setBusy] = useState(null);
  if (data.decisions === null) return data.error ? <Text style={{ color: colors.red[600], fontSize: 14 }}>{data.error}</Text> : <ActivityIndicator color={BRAND} style={{ marginTop: spacing.lg }} />;
  const refresh = () => { data.reload(); onChanged?.(); };
  const reopen = async (d) => {
    setBusy(d.id);
    try { await api.put(`/todos/${todo.id}/decisions/${d.id}/reopen`, {}, { __skipOops: true }); showToast({ message: 'Reopened', tone: 'success' }); refresh(); }
    catch (e) { showToast({ message: errorOf(e, 'Could not reopen it'), tone: 'error' }); } finally { setBusy(null); }
  };
  const open = data.decisions.filter((d) => d.status !== 'decided');
  const done = data.decisions.filter((d) => d.status === 'decided');
  const box = { borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, backgroundColor: colors.white, padding: spacing.md, gap: spacing.sm };
  const head = (text) => <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.4 }}>{text}</Text>;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{open.length ? `${open.length} to decide` : 'Decisions'}</Text>
        {canEdit && <Button small tone="solid" icon="add" label="Add a decision" onPress={() => setAdding(true)} />}
      </View>
      {!data.decisions.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>Nothing to decide yet. Add a question when the team has to choose between options.</Text>}
      {open.length > 0 && head('Open')}
      {open.map((d) => (
        <View key={d.id} style={{ ...box, borderColor: colors.amber[500] }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: colors.gray[900] }}>{d.question}</Text>
          {d.status === 'reopened' && <Text style={{ fontSize: 12, color: colors.amber[700] }}>Reopened{d.reason ? `: ${d.reason}` : ''}</Text>}
          {!!d.options?.length && <Text style={{ fontSize: 13, color: colors.gray[600] }}>Options: {d.options.join(' · ')}</Text>}
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>Asked by {d.created_by_name || 'someone'} {timeAgo(d.created_at)}</Text>
          {canEdit && <View style={{ flexDirection: 'row' }}><Button small tone="solid" icon="checkmark" label="Decide" onPress={() => setDeciding(d)} /></View>}
        </View>
      ))}
      {done.length > 0 && head('Decided')}
      {done.map((d) => (
        <View key={d.id} style={{ ...box, opacity: busy === d.id ? 0.6 : 1 }}>
          <Text style={{ fontSize: 14, color: colors.gray[600] }}>{d.question}</Text>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>{d.chosen}</Text>
          {!!d.reason && <Text style={{ fontSize: 13, color: colors.gray[700] }}>{d.reason}</Text>}
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>{d.decided_by_name || 'Someone'} {d.decided_at ? timeAgo(d.decided_at) : ''}</Text>
          {canEdit && <View style={{ flexDirection: 'row' }}><Button small icon="refresh" label="Reopen" onPress={() => reopen(d)} disabled={busy === d.id} /></View>}
        </View>
      ))}
      <AddSheet open={adding} todo={todo} onClose={() => setAdding(false)} onSaved={refresh} />
      <DecideSheet decision={deciding} todo={todo} onClose={() => setDeciding(null)} onSaved={refresh} />
    </View>
  );
}
