import { useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import AnimatedPressable from '../AnimatedPressable';

/**
 * "On your plate today": every task due or being worked on, each to be picked up ("I'll do it today") or put off with
 * a reason. `plate` comes from the server; `onSay(todo_id, stance, note)` saves it.
 */
export default function Plate({ plate, onSay, onOpen }) {
  const colors = useColors();
  const [putting, setPutting] = useState(null); // the task whose "not today" reason is being typed
  const [note, setNote] = useState('');
  if (!plate?.length) return null;
  const picked = plate.filter((p) => p.stance).length;
  const button = (label, on, onPress, icon) => (
    <AnimatedPressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: on ? BRAND : colors.gray[200], backgroundColor: on ? colors.brand[50] : 'transparent' }}>
      {!!icon && <Ionicons name={icon} size={14} color={on ? BRAND : colors.gray[600]} />}
      <Text style={{ fontSize: 13, fontWeight: '600', color: on ? BRAND : colors.gray[700] }}>{label}</Text>
    </AnimatedPressable>
  );
  return (
    <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>On your plate today</Text>
        <Text style={{ fontSize: 13, color: picked < plate.length ? colors.red[600] : colors.gray[500] }}>{picked} of {plate.length} answered</Text>
      </View>
      {plate.map((p) => (
        <View key={p.todo_id} style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderColor: colors.gray[100] }}>
          <AnimatedPressable onPress={() => onOpen?.(p.todo_id)}>
            <Text style={{ fontSize: 14, color: colors.gray[900] }}>{p.title}</Text>
            {(p.overdue || p.carried_days > 0 || p.note) && (
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>
                {[p.overdue ? 'Late' : null, p.carried_days > 0 ? `carried ${p.carried_days} day${p.carried_days === 1 ? '' : 's'}` : null, p.note ? `Not today: ${p.note}` : null].filter(Boolean).join(' · ')}
              </Text>
            )}
          </AnimatedPressable>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {button("I'll do it today", p.stance === 'own', () => { setPutting(null); return onSay(p.todo_id, 'own'); }, 'checkmark')}
            {button('Not today', p.stance === 'not_today', () => { setPutting(p.todo_id); setNote(p.note || ''); })}
          </View>
          {putting === p.todo_id && (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput value={note} onChangeText={setNote} autoFocus placeholder="Why not today?" placeholderTextColor={colors.gray[400]} accessibilityLabel="Why not today"
                style={{ flex: 1, minWidth: 0, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, padding: spacing.sm, fontSize: 14, color: colors.gray[900] }} />
              {button('Save', false, async () => { if (note.trim().length < 3) return; if (await onSay(p.todo_id, 'not_today', note.trim())) setPutting(null); })}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}
