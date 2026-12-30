import { createElement, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors, useTheme } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import AnimatedPressable from '../AnimatedPressable';
import Modal from '../Modal';
import { tint } from '../kit';
import AbbrText from '../glossary/AbbrText';
import useIsTouch from '../../hooks/useTouch';

export function Button({ label, icon, onPress, tone, disabled, accessibilityLabel, small }) {
  const colors = useColors();
  const touch = useIsTouch();
  const solid = tone === 'solid';
  const ink = solid ? '#fff' : tone === 'danger' ? colors.red[600] : colors.gray[800];
  return (
    <AnimatedPressable
      onPress={disabled ? undefined : onPress} disabled={disabled} haptic="light" accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: small ? 10 : 14, paddingVertical: small ? 6 : 9, minHeight: touch ? 40 : undefined, justifyContent: 'center', borderRadius: radius.md, backgroundColor: solid ? BRAND : colors.gray[100], opacity: disabled ? 0.5 : 1 }}
    >
      {!!icon && <Ionicons name={icon} size={small ? 14 : 16} color={ink} />}
      {!!label && <Text style={{ fontSize: small ? 12 : fontSize.sm, fontWeight: '600', color: ink }}>{label}</Text>}
    </AnimatedPressable>
  );
}

export function Card({ children, style }) {
  const colors = useColors();
  return <View {...glass('card')} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gray[200], padding: spacing.md, gap: spacing.sm }, style]}>{children}</View>;
}

export function Pill({ label, color }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: tint(color, 0.14) }}>
      <AbbrText badges style={{ fontSize: 12, fontWeight: '700', color }}>{typeof label === 'string' ? label : String(label ?? '')}</AbbrText>
    </View>
  );
}

export function Check({ on, onPress, label }) {
  const colors = useColors();
  const touch = useIsTouch();
  return (
    <Pressable onPress={onPress} hitSlop={8} style={touch ? { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' } : undefined} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? BRAND : colors.gray[400]} />
    </Pressable>
  );
}

export function Input(props) {
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.gray[400]}
      {...props}
      style={[{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 8, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }, props.style]}
    />
  );
}

/** A drop-down: the browser's own in a browser, a list in a window on the phone app. options [[value, label]]. */
export function Select({ label, value, options, onChange, disabled, grow }) {
  const colors = useColors();
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const touch = useIsTouch();
  const active = value !== options[0]?.[0];
  if (Platform.OS === 'web') {
    return createElement('select', {
      value, disabled, 'aria-label': label,
      onChange: (e) => onChange(e.target.value),
      style: {
        height: touch ? 44 : 36, maxWidth: '100%', flex: grow ? '1 1 140px' : '0 1 auto', padding: '0 8px', fontSize: 13, fontFamily: 'inherit', fontWeight: 600,
        borderRadius: radius.md, border: `1px solid ${active ? BRAND : colors.gray[300]}`, background: colors.white, color: colors.gray[900], colorScheme: theme === 'dark' ? 'dark' : 'light',
      },
    }, options.map(([v, text]) => createElement('option', { key: v, value: v }, text)));
  }
  return (
    <>
      <Button small label={options.find(([v]) => v === value)?.[1] || label} icon="chevron-down" disabled={disabled} onPress={() => setOpen(true)} accessibilityLabel={label} />
      <Modal open={open} onClose={() => setOpen(false)} title={label}>
        <ScrollView style={{ maxHeight: 420 }}>
          {options.map(([v, text]) => (
            <Pressable key={v} onPress={() => { onChange(v); setOpen(false); }} style={{ paddingVertical: 11, paddingHorizontal: spacing.md }}>
              <Text style={{ fontSize: 15, color: v === value ? BRAND : colors.gray[900], fontWeight: v === value ? '700' : '400' }}>{text}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </Modal>
    </>
  );
}
