import { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import useIsDesktop from '../../hooks/useBreakpoint';
import { spacing, radius, BRAND } from '../../theme/theme';
import { departmentHex, UNCLASSIFIED } from './assign';

/** The searchable list of departments: type to narrow it, Enter takes the first. onPick(id | null). */
export default function DepartmentList({ choices, value, onPick, noneLabel = UNCLASSIFIED, allowNone = true }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const [query, setQuery] = useState('');
  const text = query.trim().toLowerCase();
  const shown = choices.filter((d) => !text || `${d.name} ${d.site_name || ''}`.toLowerCase().includes(text));
  const rows = [...(allowNone && (!text || noneLabel.toLowerCase().includes(text)) ? [{ id: null, name: noneLabel, none: true }] : []), ...shown];
  return (
    <View style={{ gap: 6 }}>
      <TextInput
        value={query} onChangeText={setQuery} autoFocus={desktop} placeholder="Search departments" placeholderTextColor={colors.gray[400]}
        accessibilityLabel="Search departments" onSubmitEditing={() => { const first = shown[0] || rows[0]; if (first) onPick(first.id); }}
        style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 8, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
      />
      <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="always">
        {rows.map((d) => {
          const on = (value || null) === d.id;
          return (
            <Pressable
              key={d.id ?? 'none'} onPress={() => onPick(d.id)} accessibilityRole="menuitem" accessibilityState={{ selected: on }}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: desktop ? 34 : 42, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
            >
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: d.none ? colors.gray[300] : departmentHex(d.name) }} />
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: d.none ? colors.gray[600] : colors.gray[900] }}>{d.name}{d.site_name ? ` · ${d.site_name}` : ''}</Text>
              {on && <Ionicons name="checkmark" size={16} color={BRAND} />}
            </Pressable>
          );
        })}
        {!rows.length && <Text style={{ padding: 8, fontSize: 13, color: colors.gray[500] }}>No department has that name.</Text>}
      </ScrollView>
    </View>
  );
}
