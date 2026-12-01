import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, BRAND } from '../../theme/theme';
import { Avatar, PriorityFlag, PRIORITY, accent } from '../kit';
import { openNotificationTarget } from '../../navigation/navigationRef';
import { formatDue } from '../../utils/dates';
import { Button, Card, Check, Pill } from './parts';
import { countsOf, isOverdue, sortTasks, statusKey, STATUSES } from './model';
import { placeName } from './useStructure';

const STATUS_COLOR = { pending: '#6b7280', progress: '#a8650a', review: '#7e3fbf', completed: '#00854d' };
const STATUS_NAME = Object.fromEntries(STATUSES);
const FIRST = 12; // cards drawn per department before "Show more"

export function TaskCard({ task, today, desktop, structure, selected, onSelect, onMove, onApprove }) {
  const colors = useColors();
  const key = statusKey(task);
  const late = isOverdue(task, today);
  return (
    <View style={{ width: desktop ? 290 : '100%', gap: 6, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: selected ? BRAND : colors.gray[200], backgroundColor: colors.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        {task.can_classify && <Check on={selected} onPress={() => onSelect(task.id)} label={`Select ${task.title}`} />}
        <Pressable style={{ flex: 1, minWidth: 0 }} onPress={() => openNotificationTarget({ todoId: task.id, noAlert: true })} accessibilityLabel={`Open ${task.title}`}>
          <Text numberOfLines={2} style={{ fontSize: fontSize.sm, fontWeight: '600', color: colors.gray[900], textDecorationLine: task.is_done ? 'line-through' : 'none' }}>{task.title}</Text>
        </Pressable>
        {task.can_classify && (
          <Pressable onPress={() => onMove(task)} hitSlop={8} accessibilityLabel={`Move ${task.title}`}><Ionicons name="swap-horizontal" size={18} color={colors.gray[500]} /></Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <Pill label={STATUS_NAME[key]} color={STATUS_COLOR[key]} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <PriorityFlag priority={task.priority} size={12} />
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>{(PRIORITY[task.priority] || PRIORITY[4]).label}</Text>
        </View>
        {!!task.due_date && <Text style={{ fontSize: 12, fontWeight: late ? '700' : '400', color: late ? '#c9304a' : colors.gray[600] }}>{late ? 'Overdue · ' : ''}{formatDue(task.due_date)}</Text>}
        {task.personal && <Pill label="Personal" color="#0060b9" />}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Avatar name={task.assignee_name || '?'} size={20} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: colors.gray[700] }}>{task.assignee_name || 'Nobody assigned'}</Text>
      </View>
      {!!task.suggestion && !task.department_id && task.can_classify && (
        <Pressable onPress={() => onApprove([task.id])} accessibilityLabel={`Approve suggestion for ${task.title}`}>
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>
            Suggested: {placeName(structure, task.suggestion.business_id, task.suggestion.department_id)} <Text style={{ color: BRAND, fontWeight: '700' }}>Approve</Text>
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function Summary({ counts }) {
  const colors = useColors();
  return (
    <Text style={{ fontSize: 12, color: colors.gray[500] }}>
      {counts.total ? `${counts.percent}% done` : 'No tasks'}{counts.pending ? ` · ${counts.pending} pending` : ''}{counts.progress ? ` · ${counts.progress} in progress` : ''}
      {counts.review ? ` · ${counts.review} in review` : ''}{counts.overdue ? <Text style={{ color: '#c9304a', fontWeight: '700' }}> · {counts.overdue} overdue</Text> : null}
    </Text>
  );
}

function Count({ n }) {
  const colors = useColors();
  return (
    <View style={{ minWidth: 26, paddingHorizontal: 7, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: n ? colors.brand[50] : colors.gray[100] }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: n ? BRAND : colors.gray[500] }}>{n}</Text>
    </View>
  );
}

/** Businesses, their departments and the task cards in each, all collapsible. */
export default function OverviewTab({ groups, structure, today, desktop, selected, onSelect, onMove, onApprove }) {
  const colors = useColors();
  const [open, setOpen] = useState({});
  const [more, setMore] = useState({});
  const total = groups.reduce((n, g) => n + g.tasks.length, 0);
  // Departments with tasks start open when the list is short or one business is on screen.
  const startsOpen = (d) => d.tasks.length > 0 && (total <= 40 || groups.length === 1);
  const isOpen = (key, fallback) => open[key] ?? fallback;
  const flip = (key, fallback) => setOpen((o) => ({ ...o, [key]: !(o[key] ?? fallback) }));
  const setAll = (value) => setOpen(Object.fromEntries(groups.flatMap((g) => [[g.key, true], ...g.departments.map((d) => [d.key, value && d.tasks.length > 0])])));

  if (!groups.length) return <Card style={{ alignItems: 'center', paddingVertical: spacing.xxxl }}><Text style={{ color: colors.gray[600] }}>No tasks match these filters.</Text></Card>;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button small label="Expand all" icon="chevron-down" onPress={() => setAll(true)} />
        <Button small label="Collapse all" icon="chevron-up" onPress={() => setAll(false)} />
      </View>
      {groups.map((g) => {
        const shown = isOpen(g.key, true);
        const counts = countsOf(g.tasks, today);
        const name = g.business?.name || 'No business';
        return (
          <Card key={g.key} style={{ gap: 0, padding: 0 }}>
            <Pressable onPress={() => flip(g.key, true)} accessibilityRole="button" accessibilityState={{ expanded: shown }} accessibilityLabel={`${name}, ${counts.total} tasks`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md }}>
              <Ionicons name={shown ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.gray[600]} />
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: g.business ? accent(g.business.color) : colors.gray[400] }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{name}</Text>
                <Summary counts={counts} />
              </View>
              <Count n={counts.total} />
            </Pressable>
            {shown && g.departments.map((d) => {
              const fallback = startsOpen(d);
              const expanded = isOpen(d.key, fallback);
              const c = countsOf(d.tasks, today);
              const managers = d.info?.members.filter((m) => m.is_manager).map((m) => m.name) || [];
              const limit = more[d.key] || FIRST;
              return (
                <View key={d.key} style={{ borderTopWidth: 1, borderColor: colors.gray[100] }}>
                  <Pressable onPress={() => flip(d.key, fallback)} accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${name} ${d.name}, ${c.total} tasks`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, paddingRight: spacing.md, paddingLeft: spacing.xl }}>
                    <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={15} color={colors.gray[500]} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: c.total ? colors.gray[900] : colors.gray[500] }}>{d.name}</Text>
                      {(c.total > 0 || managers.length > 0) && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                          {c.total > 0 && <Summary counts={c} />}
                          {managers.length > 0 && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Manager: {managers.join(', ')}</Text>}
                        </View>
                      )}
                    </View>
                    <Count n={c.total} />
                  </Pressable>
                  {expanded && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: desktop ? spacing.xl : spacing.md, paddingBottom: spacing.md }}>
                      {!d.tasks.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Nothing here.</Text>}
                      {sortTasks(d.tasks).slice(0, limit).map((t) => (
                        <TaskCard key={t.id} task={t} today={today} desktop={desktop} structure={structure} selected={selected.has(t.id)} onSelect={onSelect} onMove={onMove} onApprove={onApprove} />
                      ))}
                      {d.tasks.length > limit && (
                        <Pressable onPress={() => setMore((m) => ({ ...m, [d.key]: limit + 40 }))} style={{ width: '100%', paddingVertical: 6 }}>
                          <Text style={{ color: BRAND, fontWeight: '600' }}>Show more ({d.tasks.length - limit} left)</Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </Card>
        );
      })}
    </View>
  );
}
