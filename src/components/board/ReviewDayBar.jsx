import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import DueDatePicker from '../DueDatePicker';
import { todayYmd, addDays } from '../../utils/dates';
import { showToast } from '../../utils/events';
import { enteredLabel } from './model';

/**
 * The morning review: show every task with the status it had at the END of a past day, so "Working on it" and "In
 * review" list what was on a person's plate that day, and "Done" what was finished by then, whenever the task was
 * entered. Not saved with the view. While on, nothing can be changed.
 */
export default function ReviewDayBar({ day, onChange, loading, error, desktop }) {
  const colors = useColors();
  const [picking, setPicking] = useState(false);
  const yesterday = addDays(todayYmd(), -1);
  const chip = (label, on, onPress, icon) => (
    <Pressable
      onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingHorizontal: 10, borderRadius: radius.full, borderWidth: 1, borderColor: on ? BRAND : colors.gray[300], backgroundColor: on ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent' })}
    >
      {!!icon && <Ionicons name={icon} size={14} color={on ? BRAND : colors.gray[700]} />}
      <Text style={{ fontSize: 13, fontWeight: on ? '600' : '400', color: on ? BRAND : colors.gray[800] }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingVertical: 8, backgroundColor: day ? colors.brand[50] : colors.white, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
      <Ionicons name="time-outline" size={16} color={day ? BRAND : colors.gray[600]} />
      <Text style={{ fontSize: 13, color: colors.gray[700] }}>Review a day</Text>
      {chip('Yesterday', day === yesterday, () => onChange(day === yesterday ? null : yesterday))}
      {chip(day && day !== yesterday ? enteredLabel(day) : 'Pick a day', !!day && day !== yesterday, () => setPicking(true), 'calendar-outline')}
      {!!day && (
        <>
          <Text style={{ flexShrink: 1, fontSize: 13, color: colors.gray[800] }}>
            Each task shows its status at the end of {enteredLabel(day)}. Nothing can be changed here.
          </Text>
          {loading && <ActivityIndicator size="small" color={BRAND} />}
          <Pressable onPress={() => onChange(null)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Back to today" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="close-circle" size={16} color={BRAND} />
            <Text style={{ fontSize: 13, fontWeight: '600', color: BRAND }}>Back to today</Text>
          </Pressable>
        </>
      )}
      {!!error && <Text style={{ fontSize: 13, color: colors.red[600] }}>{error}</Text>}
      <DueDatePicker
        visible={picking} onClose={() => setPicking(false)} allowTime={false} date={day || yesterday}
        onChange={({ date }) => {
          setPicking(false);
          if (!date) return onChange(null);
          if (date >= todayYmd()) { showToast({ message: 'Pick a day before today. A day is reviewed once it has ended.', tone: 'error' }); return undefined; }
          return onChange(date);
        }}
      />
    </View>
  );
}
