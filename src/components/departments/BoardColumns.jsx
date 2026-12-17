import { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import BoardCard from './BoardCard';
import { STAGES, STAGE_COLOR, byStage } from './boardModel';

const FIRST = 30; // cards drawn per column before "Show more"

function Cards({ tasks, empty, showBusiness, onMove, limit, onMore }) {
  const colors = useColors();
  return (
    <View style={{ gap: spacing.sm }}>
      {!tasks.length && <Text style={{ fontSize: 12, color: colors.gray[500], paddingVertical: spacing.sm, textAlign: 'center' }}>{empty}</Text>}
      {tasks.slice(0, limit).map((t) => <BoardCard key={t.id} task={t} showBusiness={showBusiness} onMove={onMove} />)}
      {tasks.length > limit && (
        <Pressable onPress={onMore} accessibilityRole="button" style={{ paddingVertical: 6 }}>
          <Text style={{ color: BRAND, fontWeight: '600', textAlign: 'center' }}>Show more ({tasks.length - limit} left)</Text>
        </Pressable>
      )}
    </View>
  );
}

function Count({ n, color }) {
  const colors = useColors();
  return (
    <View style={{ minWidth: 24, height: 20, paddingHorizontal: 7, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: n ? colors.white : colors.gray[100], borderWidth: 1, borderColor: colors.gray[200] }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: n ? color : colors.gray[500] }}>{n}</Text>
    </View>
  );
}

/**
 * The Kanban board: To Do, In Progress, Pending Review, Completed. Side by side on a wide screen, sideways-scrolling on
 * a tablet, and one column at a time (tabs) on a phone.
 */
export default function BoardColumns({ tasks, showBusiness, onMove }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const columns = useMemo(() => byStage(tasks), [tasks]);
  const firstFilled = STAGES.find(([key]) => columns[key].length)?.[0] || 'todo';
  const [picked, setPicked] = useState(null);
  const [more, setMore] = useState({});
  const limit = (key) => more[key] || FIRST;
  const grow = (key) => () => setMore((m) => ({ ...m, [key]: limit(key) + 40 }));
  const empty = { todo: 'Nothing to start', progress: 'Nothing in progress', review: 'Nothing waiting for review', completed: 'Nothing completed yet' };

  if (width < 700) {
    const stage = picked && STAGES.some(([key]) => key === picked) ? picked : firstFilled;
    return (
      <View style={{ gap: spacing.md }}>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 6 }}>
          {STAGES.map(([key, name]) => {
            const on = key === stage;
            return (
              <Pressable
                key={key} onPress={() => setPicked(key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${name}, ${columns[key].length} tasks`}
                style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 3, paddingVertical: 8, paddingHorizontal: 2, borderRadius: radius.md, borderWidth: 1, borderColor: on ? STAGE_COLOR[key] : colors.gray[200], backgroundColor: on ? colors.white : colors.gray[50] }}
              >
                <Text numberOfLines={2} style={{ fontSize: 11, lineHeight: 13, fontWeight: '700', textAlign: 'center', color: on ? STAGE_COLOR[key] : colors.gray[600] }}>{name}</Text>
                <Text style={{ fontSize: fontSize.base, fontWeight: '800', color: on ? colors.gray[900] : colors.gray[500] }}>{columns[key].length}</Text>
              </Pressable>
            );
          })}
        </View>
        <Cards tasks={columns[stage]} empty={empty[stage]} showBusiness={showBusiness} onMove={onMove} limit={limit(stage)} onMore={grow(stage)} />
      </View>
    );
  }

  const wide = width >= 1100;
  const board = (
    <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', flex: wide ? 1 : undefined }}>
      {STAGES.map(([key, name]) => (
        <View
          key={key} accessibilityLabel={`${name} column, ${columns[key].length} tasks`}
          style={{ flex: wide ? 1 : undefined, width: wide ? undefined : 300, minWidth: 0, gap: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.gray[50], borderWidth: 1, borderColor: colors.gray[100] }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingVertical: 2 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: STAGE_COLOR[key] }} />
            <Text style={{ flex: 1, fontSize: fontSize.base, fontWeight: '800', color: colors.gray[900] }}>{name}</Text>
            <Count n={columns[key].length} color={STAGE_COLOR[key]} />
          </View>
          <Cards tasks={columns[key]} empty={empty[key]} showBusiness={showBusiness} onMove={onMove} limit={limit(key)} onMore={grow(key)} />
        </View>
      ))}
    </View>
  );
  return wide ? board : <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingBottom: spacing.sm }}>{board}</ScrollView>;
}
