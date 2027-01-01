import { useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import AbbrText from '../glossary/AbbrText';
import useRoad from '../road/useRoad';
import { StateTag } from '../road/TaskCard';
import { fmtDate } from '../road/model';
import { departmentItems, executionOrder, priorityThree } from './order';
import useDepartmentSteps from './useDepartmentSteps';
import useDepartmentPlan from './useDepartmentPlan';
import { allItems } from './DepartmentOverview';

const PRIORITY = { 1: 'Urgent', 2: 'High', 3: 'Medium', 4: 'Low' };
const day = (d) => (d ? fmtDate(d, { weekday: false }) : 'no date');

/**
 * The top three of a department, on top of its page. The same tasks as the views below (nothing is copied): a finished
 * one leaves and the next takes its place as the data reloads. With a programme the order is the road to opening's;
 * without one it is the department planner's (GET /departments/plan).
 */
export default function PriorityThree({ programmeId, departmentId, tasks, today, onOpen }) {
  const colors = useColors();
  const r = useRoad(programmeId);
  const steps = useDepartmentSteps(tasks);
  const all = useMemo(() => allItems(tasks, steps.kids), [tasks, steps.kids]);
  const planned = useDepartmentPlan(tasks, steps.kids, !programmeId);
  const byTodo = useMemo(() => new Map(all.map((t) => [t.id, t])), [all]);
  const { top, blocked } = useMemo(() => {
    const order = executionOrder(departmentItems({ acts: r.acts || [], byId: r.byId, tasks: all, departmentId, today }));
    const rank = programmeId ? null : new Map(Object.values(planned.plan?.items || {}).filter((i) => i.rank).map((i) => [i.id, i.rank]));
    return priorityThree(order, rank);
  }, [r.acts, r.byId, all, departmentId, today, programmeId, planned.plan]);
  const loading = programmeId ? !r.acts : !planned.plan && !!tasks.length;
  if (loading || r.error || planned.error || (!top.length && !blocked.length)) return null;
  const next = blocked[0];
  return (
    <View accessibilityLabel="Top 3 priority tasks" style={{ gap: 6, borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, backgroundColor: colors.white, padding: spacing.sm }}>
      <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Top 3 priority tasks</Text>
      {!top.length && <Text style={{ fontSize: 13, color: colors.gray[700] }}>Nothing can be started right now.</Text>}
      {top.map((item, i) => {
        const todo = byTodo.get(item.todoId);
        const who = item.who === 'No one assigned' && todo?.assignee_name ? todo.assignee_name : item.who;
        return (
          <Pressable key={item.key} disabled={!item.todoId} onPress={() => onOpen(item.todoId)} accessibilityRole="button" accessibilityLabel={`Priority ${i + 1}: ${item.title}`}
            style={{ flexDirection: 'row', gap: 8, paddingVertical: 6, minHeight: 44 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: BRAND, width: 18 }}>{i + 1}</Text>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <AbbrText style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{item.title}</AbbrText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <StateTag state={item.group} />
                {!!item.late && <StateTag state="risk" />}
                <Text style={{ fontSize: 12, color: colors.gray[600] }}>{[who, PRIORITY[todo?.priority], `due ${day(item.finish || todo?.due_date)}`].filter(Boolean).join(' · ')}</Text>
              </View>
            </View>
          </Pressable>
        );
      })}
      {!!next && (
        <Pressable disabled={!next.todoId} onPress={() => onOpen(next.todoId)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.gray[100], minHeight: 40 }}>
          <Ionicons name="lock-closed-outline" size={15} color={colors.gray[600]} />
          <Text style={{ flex: 1, fontSize: 12, color: colors.gray[700] }}>
            {blocked.length} blocked. Next: <Text style={{ fontWeight: '700' }}>{next.title}</Text>
            {next.waits.length ? `, waiting for ${next.waits.slice(0, 2).map((w) => w.title).join('; ')}` : next.notBefore ? `, cannot start before ${day(next.notBefore)}` : ''}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
