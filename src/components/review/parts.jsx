import { View, Text, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';

export const STATUS = {
  pending: ['Pending review', 'brand'],
  approved: ['Approved', 'green'],
  changes_requested: ['Rework required', 'amber'],
  rejected: ['Rejected', 'red'],
  withdrawn: ['Withdrawn', 'gray'],
};

export const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
/** A calendar date ('YYYY-MM-DD') written out, so history reads the same on any day. */
export const dayText = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'none');
export const errorText = (err, fallback) => err?.response?.data?.error || fallback;

export function StatusBadge({ status, kind }) {
  const colors = useColors();
  const [label, tone] = status === 'changes_requested' && kind === 'push' ? ['Pushed to tomorrow', 'amber'] : STATUS[status] || STATUS.withdrawn;
  const scale = colors[tone] || colors.gray;
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.full, backgroundColor: scale[50], borderWidth: 1, borderColor: scale[100] }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: tone === 'gray' ? colors.gray[600] : scale[700] }}>{label}</Text>
    </View>
  );
}

export function Heading({ children }) {
  const colors = useColors();
  return <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6, marginTop: spacing.lg, marginBottom: 6 }}>{children}</Text>;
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

export function Input(props) {
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.gray[400]}
      {...props}
      style={[{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.gray[50], paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' }, props.multiline && { minHeight: 76, textAlignVertical: 'top' }]}
    />
  );
}
