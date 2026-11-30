import { View, Text, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';

export const errorText = (err, fallback) => err?.response?.data?.error || fallback;

/** '30 Nov 2026, 14:00 – 14:45' in the device's time zone. */
export function timeRange(start, end) {
  const a = new Date(start);
  const b = new Date(end);
  const day = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const hm = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return day(a) === day(b) ? `${day(a)}, ${hm(a)} – ${hm(b)}` : `${day(a)}, ${hm(a)} – ${day(b)}, ${hm(b)}`;
}

export function Button({ label, icon, onPress, tone = 'plain', disabled, small, accessibilityLabel }) {
  const colors = useColors();
  const look = tone === 'solid' ? { bg: BRAND, fg: '#fff', line: BRAND }
    : tone === 'danger' ? { bg: colors.red[50], fg: colors.red[700], line: colors.red[100] }
      : { bg: colors.gray[100], fg: colors.gray[800], line: colors.gray[100] };
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: small ? 32 : 40, paddingHorizontal: small ? spacing.md : spacing.lg, borderRadius: radius.full, backgroundColor: look.bg, borderWidth: 1, borderColor: look.line, opacity: disabled ? 0.5 : 1 }}
    >
      {!!icon && <Ionicons name={icon} size={small ? 14 : 16} color={look.fg} />}
      <Text style={{ fontSize: small ? 12.5 : 14, fontWeight: '700', color: look.fg }}>{label}</Text>
    </AnimatedPressable>
  );
}

export function Label({ children }) {
  const colors = useColors();
  return <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6 }}>{children}</Text>;
}

export function Input(props) {
  const colors = useColors();
  return (
    <View>
      <TextInput
        placeholderTextColor={colors.gray[400]}
        {...props}
        style={[{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.gray[50], paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' }, props.multiline && { minHeight: 76, textAlignVertical: 'top' }]}
      />
    </View>
  );
}
