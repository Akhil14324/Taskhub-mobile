import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { AvatarStack } from '../kit';
import { firstName } from '../../utils/names';
import { formatDue, addDays } from '../../utils/dates';
import { paletteHex, paletteInk } from '../board/model';
import Modal from '../Modal';
import { STAGE_LOOK, PACE_LOOK, deadlineText } from './model';

/** A thin progress bar with its percentage. */
export function ProgressBar({ percent = 0, height = 6, color, label = true, style }) {
  const colors = useColors();
  const p = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const fill = color || (p >= 100 ? colors.green[500] : BRAND);
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8 }, style]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: p }}>
      <View style={{ flex: 1, height, borderRadius: height, backgroundColor: colors.gray[200], overflow: 'hidden' }}>
        <View style={{ width: `${p}%`, height, borderRadius: height, backgroundColor: fill }} />
      </View>
      {label && <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[700], minWidth: 34, textAlign: 'right' }}>{p}%</Text>}
    </View>
  );
}

/** A coloured label from the board palette. */
export function PalettePill({ label, color, small }) {
  return (
    <View style={{ backgroundColor: paletteHex(color), borderRadius: radius.sm, paddingHorizontal: small ? 6 : 8, paddingVertical: small ? 1 : 3, alignSelf: 'flex-start' }}>
      <Text numberOfLines={1} style={{ fontSize: small ? 11 : 12, color: paletteInk(color) }}>{label}</Text>
    </View>
  );
}

export function StagePill({ stage, small }) {
  const [label, color] = STAGE_LOOK[stage] || STAGE_LOOK.todo;
  return <PalettePill label={label} color={color} small={small} />;
}

export function PacePill({ pace }) {
  const look = PACE_LOOK[pace];
  return look ? <PalettePill label={look[0]} color={look[1]} small /> : null;
}

/** Owner faces and first names, or "No owner". */
export function Owners({ people, size = 20 }) {
  const colors = useColors();
  if (!people?.length) return <Text style={{ fontSize: 12, color: colors.gray[500] }}>No owner</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
      <AvatarStack people={people.map((p) => ({ ...p, profile_picture: p.profile_picture || p.picture }))} size={size} />
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: colors.gray[800] }}>{people.map((o) => firstName(o.name)).join(', ')}</Text>
    </View>
  );
}

/** "Mar 31 · 12 days left", red when late. */
export function DeadlineChip({ ymd, today, done }) {
  const colors = useColors();
  // Late, today or within two days is red, as everywhere else in TaskHub (deadlineState in utils/todoMeta.js).
  const late = !done && !!ymd && ymd < today;
  const near = !done && !!ymd && ymd <= addDays(today, 2);
  const ink = near ? colors.red[600] : colors.gray[700];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name="flag-outline" size={13} color={ink} />
      <Text numberOfLines={1} style={{ fontSize: 12, color: ink, fontWeight: late ? '700' : '400' }}>
        {ymd ? `${formatDue(ymd)}${done ? '' : ` · ${deadlineText(ymd, today)}`}` : 'No deadline'}
      </Text>
    </View>
  );
}

/** Picks a goal (or "No goal") for a task. choices: [{ id, title, department_name?, ends_on? }]. */
export function GoalPicker({ open, onClose, title = 'Goal', choices, value, onPick, allowNone = true, note }) {
  const colors = useColors();
  const row = (id, label, sub) => (
    <Pressable
      key={id ?? 'none'} onPress={() => onPick(id)} accessibilityRole="button" accessibilityState={{ selected: value === id }}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: value === id ? colors.brand[50] : hovered ? colors.gray[50] : 'transparent' })}
    >
      <Ionicons name={id ? 'flag' : 'remove-circle-outline'} size={16} color={id ? BRAND : colors.gray[500]} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, color: colors.gray[900], fontWeight: value === id ? '700' : '500' }}>{label}</Text>
        {!!sub && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{sub}</Text>}
      </View>
      {value === id && <Ionicons name="checkmark" size={18} color={BRAND} />}
    </Pressable>
  );
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ padding: 8, gap: 2 }}>
        {!!note && <Text style={{ fontSize: 12, color: colors.gray[600], paddingHorizontal: spacing.md, paddingBottom: 6 }}>{note}</Text>}
        {choices.map((g) => row(g.id, g.title, [g.department_name, g.ends_on ? `by ${formatDue(g.ends_on)}` : null].filter(Boolean).join(' · ')))}
        {!choices.length && <Text style={{ padding: spacing.md, fontSize: 13, color: colors.gray[500] }}>No active goal fits this task yet. A department manager can add one in Departments.</Text>}
        {allowNone && row(null, 'No goal', 'Shows under "Unassigned goal"')}
      </ScrollView>
    </Modal>
  );
}
