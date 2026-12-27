import { useEffect, useState } from 'react';
import { View, Text, TextInput, ScrollView, ActivityIndicator } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import BottomSheet from '../BottomSheet';
import api from '../../api/client';
import { showToast } from '../../utils/events';
import { formatDue } from '../../utils/dates';

/**
 * Take a company task over from its owner: what they left (where they stopped, the last reason, the last 3 logged
 * contacts, open sub-tasks) and a note that is needed. Assigns it to me; the note becomes a comment and they are told.
 */
export default function TakeOverSheet({ visible, todo, onClose, onDone }) {
  const colors = useColors();
  const { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!visible || !todo?.id) return;
    setInfo(null); setNote('');
    api.get(`/todos/${todo.id}/handover`, { __skipOops: true }).then((r) => setInfo(r.data)).catch(() => setInfo({ contacts: [], subtasks: [] }));
  }, [visible, todo?.id]);

  const ready = note.trim().length >= 3;
  const submit = async () => {
    if (!ready) return;
    try {
      await api.post(`/todos/${todo.id}/assign`, { user_id: user.id, takeover: true, note: note.trim() }, { __skipOops: true });
      showToast({ message: 'It is yours now', tone: 'success' });
      onDone?.();
      onClose?.();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not take it over', icon: 'alert-circle-outline' });
    }
  };

  const Block = ({ title, children }) => (
    <View style={{ gap: 2 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500] }}>{title}</Text>
      {children}
    </View>
  );
  const line = { fontSize: 13, color: colors.gray[900] };
  return (
    <BottomSheet visible={visible} onClose={onClose} avoidKeyboard>
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: fontSize.lg, fontWeight: '700', color: colors.gray[900] }}>Take over</Text>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>{todo?.title}{todo?.assignee_name ? `, now with ${todo.assignee_name}` : ''}</Text>
        {!info ? <ActivityIndicator /> : (
          <>
            {!!info.stop && (
              <Block title={`Stopped on ${formatDue(info.stop.day)}`}>
                {!!info.stop.note && <Text style={line}>{info.stop.note}</Text>}
                {!!info.stop.next_step && <Text style={line}>Next: {info.stop.next_step}</Text>}
              </Block>
            )}
            {!!info.reason && <Block title="Last reason it was not finished"><Text style={line}>{info.reason.reason}</Text></Block>}
            {!!info.contacts.length && (
              <Block title="Last calls and messages">
                {info.contacts.map((c) => <Text key={c.id} style={line}>{[c.notes, c.response ? `They said: ${c.response}` : null].filter(Boolean).join(' · ') || c.channel}</Text>)}
              </Block>
            )}
            {!!info.subtasks.length && <Block title="Open sub-tasks">{info.subtasks.map((s) => <Text key={s.id} style={line}>{s.title}</Text>)}</Block>}
          </>
        )}
        <TextInput
          value={note} onChangeText={setNote} multiline placeholder="Why are you taking it over?" placeholderTextColor={colors.gray[400]}
          accessibilityLabel="Note"
          style={{ minHeight: 72, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, padding: spacing.sm, fontSize: 14, color: colors.gray[900], textAlignVertical: 'top' }}
        />
        <AnimatedPressable onPress={submit} disabled={!ready} style={{ alignSelf: 'flex-start', paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.brand[600], opacity: ready ? 1 : 0.5 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Take over</Text>
        </AnimatedPressable>
      </ScrollView>
    </BottomSheet>
  );
}
