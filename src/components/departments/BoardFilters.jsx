import { useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import { Button, Select } from './parts';
import {
  EMPTY_BOARD_FILTERS, STATUS_FILTER_OPTIONS, PRIORITY_FILTER_OPTIONS, DUE_FILTER_OPTIONS, activeFilterCount,
} from './boardModel';

/**
 * Search across every department, plus the filters: employee, status, priority and due date (and the business when
 * there are several). On a phone the filters sit behind one "Filters" button.
 */
export default function BoardFilters({ filters, onChange, employees, businesses, compact }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const on = activeFilterCount(filters);
  const set = (key) => (value) => onChange({ ...filters, [key]: value });
  const showSelects = !compact || open;
  const selects = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
      {businesses.length > 2 && <Select grow={compact} label="Business" value={filters.business} options={businesses} onChange={set('business')} />}
      <Select grow={compact} label="Employee" value={filters.employee} options={employees} onChange={set('employee')} />
      <Select grow={compact} label="Task status" value={filters.status} options={STATUS_FILTER_OPTIONS} onChange={set('status')} />
      <Select grow={compact} label="Priority" value={filters.priority} options={PRIORITY_FILTER_OPTIONS} onChange={set('priority')} />
      <Select grow={compact} label="Due date" value={filters.due} options={DUE_FILTER_OPTIONS} onChange={set('due')} />
      {on > 0 && <Button small label="Clear filters" icon="close" onPress={() => onChange({ ...EMPTY_BOARD_FILTERS, q: filters.q })} />}
    </View>
  );
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
          <Ionicons name="search" size={16} color={colors.gray[400]} style={{ position: 'absolute', left: 10 }} />
          <TextInput
            value={filters.q} onChangeText={set('q')} placeholder="Search tasks in every department" placeholderTextColor={colors.gray[400]}
            accessibilityLabel="Search tasks" returnKeyType="search"
            style={{
              height: 38, paddingLeft: 32, paddingRight: filters.q ? 34 : 10, fontSize: fontSize.base, color: colors.gray[900],
              borderWidth: 1, borderColor: filters.q ? BRAND : colors.gray[300], borderRadius: radius.md, outlineStyle: 'none',
            }}
          />
          {!!filters.q && (
            <Pressable onPress={() => set('q')('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search" style={{ position: 'absolute', right: 10 }}>
              <Ionicons name="close-circle" size={17} color={colors.gray[400]} />
            </Pressable>
          )}
        </View>
        {compact && (
          <Button small label={on ? `Filters · ${on}` : 'Filters'} icon="options-outline" onPress={() => setOpen((v) => !v)} accessibilityLabel="Show filters" />
        )}
      </View>
      {showSelects && selects}
      {on > 0 && !showSelects && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{on} {on === 1 ? 'filter' : 'filters'} on</Text>}
    </View>
  );
}
