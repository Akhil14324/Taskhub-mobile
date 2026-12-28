import { View, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize, BRAND } from '../../theme/theme';
import AnimatedPressable from '../AnimatedPressable';
import AskWhy from '../todos/AskWhy';

const LOOK = {
  missed: { icon: 'close-circle', label: 'Missed report' },
  stuck: { icon: 'hand-left', label: 'Stuck' },
  carried: { icon: 'repeat', label: 'Keeps carrying' },
  quiet: { icon: 'moon', label: 'No action' },
  not_picked: { icon: 'ellipse-outline', label: 'Not picked up' },
};

const nameOf = (people, id) => people.find((p) => p.id === id)?.name || '';

function Empty({ children }) {
  const colors = useColors();
  return <Text style={{ color: colors.gray[500], fontSize: fontSize.sm }}>{children}</Text>;
}

/** The few things worth acting on, most pressing first (the server ranks them). */
export function NeedsYou({ items, onPerson, onTask }) {
  const colors = useColors();
  if (!items.length) return <Empty>Nothing needs you right now.</Empty>;
  return items.map((x, i) => (
    <View key={`${x.kind}-${x.person_id}-${x.todo_id || i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.gray[100] }}>
      <Ionicons name={LOOK[x.kind].icon} size={18} color={x.kind === 'missed' || x.kind === 'stuck' ? colors.red[600] : colors.gray[500]} />
      <AnimatedPressable style={{ flex: 1 }} onPress={() => (x.todo_id ? onTask(x.todo_id) : onPerson(x.person_id))}>
        <Text numberOfLines={1} style={{ fontSize: fontSize.base, fontWeight: '600', color: colors.gray[900] }}>{x.title}</Text>
        <Text numberOfLines={2} style={{ fontSize: fontSize.sm, color: colors.gray[600] }}>{x.detail}</Text>
      </AnimatedPressable>
      {!!x.todo_id && <AskWhy todoId={x.todo_id} suggestion={`${x.detail}. What is holding "${x.title}" up?`} />}
    </View>
  ));
}

function TaskLine({ title, detail, onPress }) {
  const colors = useColors();
  return (
    <AnimatedPressable onPress={onPress} style={{ paddingVertical: 6 }}>
      <Text numberOfLines={1} style={{ fontSize: fontSize.sm, fontWeight: '600', color: colors.gray[900] }}>{title}</Text>
      <Text numberOfLines={2} style={{ fontSize: fontSize.xs, color: colors.gray[600] }}>{detail}</Text>
    </AnimatedPressable>
  );
}

export function CarriedOver({ items, people, onTask }) {
  if (!items.length) return <Empty>Nothing is being carried over.</Empty>;
  return items.map((x) => (
    <TaskLine key={x.todo_id} title={x.text} onPress={() => onTask(x.todo_id)}
      detail={`${nameOf(people, x.person_id)} · ${x.days} day${x.days === 1 ? '' : 's'}${x.reason ? ` · ${x.reason}` : ''}`} />
  ));
}

export function Stuck({ items, people, onTask }) {
  if (!items.length) return <Empty>Nothing is stuck.</Empty>;
  return items.slice(0, 8).map((x) => (
    <TaskLine key={x.id} title={x.title} onPress={() => onTask(x.id)}
      detail={`${nameOf(people, x.person_id)} · ${x.days} day${x.days === 1 ? '' : 's'}${x.waiting_on ? ` · waiting on ${x.waiting_on}` : x.why ? ` · ${x.why}` : ''}`} />
  ));
}

/** Six weeks of tasks finished (filled) against added (grey): is the team keeping up? */
export function Flow({ weeks }) {
  const colors = useColors();
  const max = Math.max(1, ...weeks.flatMap((w) => [w.added, w.finished]));
  const last = weeks[weeks.length - 1];
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 72 }}>
        {weeks.map((w) => (
          <View key={w.week} accessibilityLabel={`Week of ${w.week}: ${w.finished} finished, ${w.added} added`} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
            <View style={{ flex: 1, height: Math.max(2, (w.finished / max) * 70), backgroundColor: BRAND, borderRadius: 2 }} />
            <View style={{ flex: 1, height: Math.max(2, (w.added / max) * 70), backgroundColor: colors.gray[300], borderRadius: 2 }} />
          </View>
        ))}
      </View>
      {!!last && <Text style={{ fontSize: fontSize.xs, color: colors.gray[600] }}>This week: {last.finished} finished (orange), {last.added} added (grey)</Text>}
    </View>
  );
}

/** The last week's report days: green sent, red missed. */
export function WeekDots({ days }) {
  const colors = useColors();
  if (!days?.length) return null;
  return (
    <View accessibilityLabel={`${days.filter((d) => d.status === 'sent').length} sent, ${days.filter((d) => d.status === 'missed').length} missed`} style={{ flexDirection: 'row', gap: 3 }}>
      {days.map((d) => <View key={d.day} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: d.status === 'sent' ? colors.green[600] : colors.red[600] }} />)}
    </View>
  );
}
