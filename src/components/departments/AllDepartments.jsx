import { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import BoardCard from './BoardCard';
import { Button, Card } from './parts';
import { groupByDepartment } from './boardModel';

const FIRST = 12; // cards drawn per department before "Show more"

/**
 * "All Departments": the tasks under a heading for each department, so a task is never shown without its department.
 * Each department opens and closes, says how many tasks it has, and links to its own board.
 */
export default function AllDepartments({ tasks, structure, showBusiness, onOpen, onMove }) {
  const colors = useColors();
  const groups = useMemo(() => groupByDepartment(tasks, structure, showBusiness), [tasks, structure, showBusiness]);
  const [open, setOpen] = useState({});
  const [more, setMore] = useState({});
  // A short list starts open; a long one opens only the first departments.
  const startsOpen = (index) => tasks.length <= 40 || index < 2;
  const isOpen = (g, index) => open[g.key] ?? startsOpen(index);
  const setAll = (value) => setOpen(Object.fromEntries(groups.map((g) => [g.key, value])));

  if (!groups.length) {
    return <Card style={{ alignItems: 'center', paddingVertical: spacing.xxxl }}><Text style={{ color: colors.gray[600] }}>No tasks match.</Text></Card>;
  }
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button small label="Expand all" icon="chevron-down" onPress={() => setAll(true)} />
        <Button small label="Collapse all" icon="chevron-up" onPress={() => setAll(false)} />
      </View>
      {groups.map((g, index) => {
        const shown = isOpen(g, index);
        const active = g.tasks.filter((t) => !t.is_done).length;
        const late = g.tasks.filter((t) => t.overdue).length;
        const limit = more[g.key] || FIRST;
        return (
          <Card key={g.key} style={{ gap: 0, padding: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.md }}>
              <Pressable
                onPress={() => setOpen((o) => ({ ...o, [g.key]: !shown }))} accessibilityRole="button" accessibilityState={{ expanded: shown }}
                accessibilityLabel={`${g.name}, ${g.tasks.length} tasks`}
                style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md }}
              >
                <Ionicons name={shown ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.gray[600]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: fontSize.md, fontWeight: '800', color: colors.gray[900] }}>
                    {g.name}{!!g.business_name && <Text style={{ fontWeight: '500', color: colors.gray[500] }}> · {g.business_name}</Text>}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.gray[500] }}>
                    {active} open{late ? <Text style={{ color: '#c9304a', fontWeight: '700' }}> · {late} overdue</Text> : null}
                  </Text>
                </View>
                <View style={{ minWidth: 26, height: 22, paddingHorizontal: 8, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand[50] }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: BRAND }}>{g.tasks.length}</Text>
                </View>
              </Pressable>
              {!!g.id && <Button small label="Open board" icon="arrow-forward" onPress={() => onOpen(g)} accessibilityLabel={`Open the ${g.name} board`} />}
            </View>
            {shown && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.md, paddingTop: 0 }}>
                {g.tasks.slice(0, limit).map((t) => (
                  <BoardCard key={t.id} task={t} showBusiness={showBusiness} onMove={onMove} style={{ flexGrow: 1, flexBasis: 280, maxWidth: 440, minWidth: 0 }} />
                ))}
                {g.tasks.length > limit && (
                  <Pressable onPress={() => setMore((m) => ({ ...m, [g.key]: limit + 40 }))} accessibilityRole="button" style={{ width: '100%', paddingVertical: 6 }}>
                    <Text style={{ color: BRAND, fontWeight: '600' }}>Show more ({g.tasks.length - limit} left)</Text>
                  </Pressable>
                )}
              </View>
            )}
          </Card>
        );
      })}
    </View>
  );
}
