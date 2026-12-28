import { useEffect, useState } from 'react';
import { View, Text, TextInput, ScrollView } from 'react-native';
import api from '../api/client';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../theme/theme';
import AnimatedPressable from './AnimatedPressable';
import BottomSheet from './BottomSheet';
import { Chip } from './kit';
import { on, showToast } from '../utils/events';
import { todayYmd, addDays } from '../utils/dates';

const WHEN = [['Today', 0], ['Tomorrow', 1], ['In 2 days', 2]];

/**
 * A call that has no task yet, typed in by hand: who called, what they said and when to get back. It becomes my own
 * to-do ("Call back <who>") with the call logged on it, so the reminders and follow-up rules apply to it.
 * Opened with emit('call:log').
 */
export default function CallSheet() {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState('');
  const [phone, setPhone] = useState('');
  const [said, setSaid] = useState('');
  const [days, setDays] = useState(1);
  useEffect(() => on('call:log', () => { setWho(''); setPhone(''); setSaid(''); setDays(1); setOpen(true); }), []);

  const ready = who.trim().length > 1 && said.trim().length > 2;
  const save = async () => {
    if (!ready) return;
    const due = addDays(todayYmd(), days);
    let id;
    try {
      id = (await api.post('/todos', { title: `Call back ${who.trim()}`.slice(0, 200), notes: said.trim(), due_date: due }, { __skipOops: true })).data.id;
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save the call', icon: 'alert-circle-outline' });
      return;
    }
    try {
      await api.put(`/todos/${id}/workflow`, { contact_name: who.trim(), contact_phone: phone.trim() }, { __skipOops: true });
      await api.post(`/todos/${id}/communications`, { channel: 'call', notes: said.trim(), follow_up: due }, { __skipOops: true });
      showToast({ message: 'Saved. It is on your list to call back.', tone: 'success' });
    } catch {
      showToast({ message: 'The task is saved, but the call details were not. Open it and log the call.', icon: 'alert-circle-outline' });
    }
    setOpen(false);
  };

  const input = { borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, padding: spacing.sm, fontSize: 15, color: colors.gray[900] };
  return (
    <BottomSheet visible={open} onClose={() => setOpen(false)} avoidKeyboard>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: fontSize.lg, fontWeight: '700', color: colors.gray[900] }}>Log a call</Text>
        <TextInput value={who} onChangeText={setWho} placeholder="Who called? (name or company)" placeholderTextColor={colors.gray[400]} accessibilityLabel="Who called" style={input} />
        <TextInput value={phone} onChangeText={setPhone} placeholder="Phone (optional)" keyboardType="phone-pad" placeholderTextColor={colors.gray[400]} accessibilityLabel="Phone" style={input} />
        <TextInput value={said} onChangeText={setSaid} multiline placeholder="What did they say?" placeholderTextColor={colors.gray[400]} accessibilityLabel="What they said" style={[input, { minHeight: 90, textAlignVertical: 'top' }]} />
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>Call back</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {WHEN.map(([label, n]) => <Chip key={label} label={label} active={days === n} onPress={() => setDays(n)} />)}
          </View>
        </View>
        <AnimatedPressable onPress={save} disabled={!ready} style={{ alignSelf: 'flex-start', paddingHorizontal: 20, paddingVertical: 11, borderRadius: radius.md, backgroundColor: BRAND, opacity: ready ? 1 : 0.5 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Save call</Text>
        </AnimatedPressable>
      </ScrollView>
    </BottomSheet>
  );
}
