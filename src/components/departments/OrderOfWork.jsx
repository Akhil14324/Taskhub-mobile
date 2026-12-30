import { useMemo, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { Button } from './parts';
import AbbrText from '../glossary/AbbrText';
import useRoad from '../road/useRoad';
import { More, StateTag } from '../road/TaskCard';
import { STATES } from '../road/status';
import { fmtDate } from '../road/model';
import { departmentItems, executionOrder } from './order';

const short = (d) => (d ? fmtDate(d, { weekday: false }) : 'not set');
const TARGET = '9 October 2027';

function Row({ item, n, onOpen }) {
  const colors = useColors();
  const state = item.group === 'waiting' ? 'blocked' : item.group;
  const can = !!item.todoId;
  return (
    <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderLeftWidth: 5, borderLeftColor: (item.late ? STATES.risk : STATES[state]).color, borderRadius: radius.md, backgroundColor: colors.white, padding: spacing.sm, gap: 4 }}>
      <Pressable disabled={!can} onPress={() => onOpen(item.todoId)} accessibilityRole="button" accessibilityLabel={`Open ${item.title}`} style={{ gap: 4 }}>
        <AbbrText style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{n ? `${n}.  ` : ''}{item.title}</AbbrText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <StateTag state={state} />
          {!!item.late && <StateTag state="risk" />}
          {item.critical && <Text style={{ fontSize: 11, fontWeight: '800', color: BRAND }}>CRITICAL PATH</Text>}
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>{item.floor ? `${item.floor} · ` : ''}{item.who} · {item.group === 'done' ? `done ${short(item.done)}` : `finish ${short(item.finish)}`}</Text>
        </View>
        {!!item.late && <Text style={{ fontSize: 12, color: colors.red[600] }}>{item.late}</Text>}
        {!!item.notBefore && <Text style={{ fontSize: 12, color: colors.gray[700] }}>Cannot start before {short(item.notBefore)}</Text>}
      </Pressable>
      {!!item.waits.length && (
        <View style={{ gap: 2, backgroundColor: colors.gray[50], borderRadius: radius.md, padding: 8 }}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.gray[900] }}>Complete this first</Text>
          {item.waits.slice(0, 3).map((w) => (
            <Pressable key={w.key} disabled={!w.todoId} onPress={() => onOpen(w.todoId)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2, minHeight: 36 }}>
              <Ionicons name="arrow-forward-circle-outline" size={14} color={colors.gray[600]} />
              <Text style={{ flex: 1, fontSize: 12, color: colors.gray[900] }}>{w.title}<Text style={{ color: colors.gray[500] }}>{[w.department, w.who, w.expected && `expected ${short(w.expected)}`].filter(Boolean).map((x) => ` · ${x}`).join('')}</Text></Text>
            </Pressable>
          ))}
          {item.waits.length > 3 && <Text style={{ fontSize: 12, color: colors.gray[500] }}>and {item.waits.length - 3} more</Text>}
        </View>
      )}
    </View>
  );
}

function Section({ title, rows, numbered, onOpen, empty, first }) {
  const colors = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>{title} ({rows.length})</Text>
      <More items={rows} first={first} empty={empty} render={(item, i) => <Row key={item.key} item={item} n={numbered ? i + 1 : 0} onOpen={onOpen} />} />
    </View>
  );
}

/**
 * A department's tasks in the order they have to be done. With a programme it reads the road to opening, so it shows the
 * same statuses and links as the Timeline and reloads with it; other tasks use their "Dependent on" links.
 */
export default function OrderOfWork({ programmeId, departmentId, tasks, today, onlyShown, onOpen }) {
  const colors = useColors();
  const r = useRoad(programmeId);
  const [showDone, setShowDone] = useState(false);
  const order = useMemo(() => executionOrder(departmentItems({ acts: r.acts || [], byId: r.byId, tasks, departmentId, today, onlyShown })), [r.acts, r.byId, tasks, departmentId, today, onlyShown]);
  if (r.error) return <Text style={{ color: colors.red[600] }}>{r.error}</Text>;
  if (programmeId && !r.acts) return <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />;
  return (
    <View style={{ gap: spacing.md }}>
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>
        {programmeId ? `Most urgent for the ${TARGET} opening first: least slack, then the critical path.` : 'Earliest due first.'} Tasks under "Can start now" can be done side by side.
      </Text>
      {!!order.progress.length && <Section title="In progress" rows={order.progress} onOpen={onOpen} />}
      <Section title="Can start now" rows={order.ready} numbered onOpen={onOpen} first={10} empty="Nothing can be started right now." />
      <Section title="Waiting for another task" rows={order.waiting} onOpen={onOpen} first={10} empty="Nothing is waiting." />
      <View style={{ flexDirection: 'row' }}><Button small icon={showDone ? 'chevron-up' : 'chevron-down'} label={`${showDone ? 'Hide' : 'Show'} completed (${order.done.length})`} onPress={() => setShowDone(!showDone)} /></View>
      {showDone && <Section title="Completed" rows={order.done} onOpen={onOpen} empty="Nothing completed yet." />}
    </View>
  );
}
