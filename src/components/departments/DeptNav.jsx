import { View, Text, Pressable, ScrollView } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';

/**
 * The department tabs: "All Departments" first, then each department with its number of open tasks. Scrolls sideways
 * when there are more than fit.
 */
export default function DeptNav({ items, selection, onSelect }) {
  const colors = useColors();
  return (
    <ScrollView
      horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="tablist"
      contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2, paddingRight: spacing.md }}
    >
      {items.map((item) => {
        const on = item.key === selection;
        return (
          <Pressable
            key={item.key} onPress={() => onSelect(item.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={`${item.label}, ${item.n} open ${item.n === 1 ? 'task' : 'tasks'}`}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingLeft: 14, paddingRight: 8, borderRadius: radius.full,
              borderWidth: 1, borderColor: on ? BRAND : colors.gray[200], backgroundColor: on ? BRAND : colors.white,
            }}
          >
            <Text numberOfLines={1} style={{ fontSize: fontSize.base, fontWeight: '700', color: on ? '#fff' : colors.gray[800] }}>{item.label}</Text>
            <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,0.28)' : colors.gray[100] }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: on ? '#fff' : colors.gray[700] }}>{item.n}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
