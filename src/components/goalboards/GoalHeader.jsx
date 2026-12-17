import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { Avatar } from '../kit';
import { formatDue } from '../../utils/dates';
import { ProgressBar, PacePill, PalettePill } from './parts';
import { deadlineText, GOAL_STATUS } from './model';

/**
 * A goal's header: name, pace, owner, deadline, the company goal it serves, a progress bar and its counts.
 * Pressing it folds the goal; the "..." beside it (for people who manage the goal) opens `onMenu(goal)`.
 */
export default function GoalHeader({ goal, today, open, onToggle, onMenu }) {
  const colors = useColors();
  const late = goal.status === 'active' && goal.ends_on < today;
  // The menu button sits beside the header, not inside it: a button inside a button is invalid HTML.
  return (
    <View style={{ position: 'relative' }}>
      <Pressable
        onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${goal.title}, ${goal.progress}% complete`}
        style={({ hovered }) => ({ padding: spacing.md, gap: 10, backgroundColor: hovered ? colors.gray[50] : 'transparent' })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.gray[600]} style={{ marginTop: 2 }} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <Ionicons name="flag" size={15} color={BRAND} />
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900], flexShrink: 1 }}>{goal.title}</Text>
              {goal.status !== 'active' ? <PalettePill small label={GOAL_STATUS[goal.status]} color={goal.status === 'achieved' ? 'green' : 'grey'} /> : <PacePill pace={goal.pace} />}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Avatar name={goal.owner_name} uri={goal.owner_picture} size={18} />
                <Text style={{ fontSize: 12, color: colors.gray[700] }}>{goal.owner_name || 'No owner'}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="calendar-outline" size={13} color={late ? colors.red[600] : colors.gray[600]} />
                <Text style={{ fontSize: 12, color: late ? colors.red[600] : colors.gray[700], fontWeight: late ? '700' : '400' }}>
                  {formatDue(goal.ends_on)} · {goal.status === 'active' ? deadlineText(goal.ends_on, today) : GOAL_STATUS[goal.status]}
                </Text>
              </View>
              {!!goal.parent_title && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="trophy-outline" size={13} color={colors.gray[600]} />
                  <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[700] }}>{goal.parent_title}</Text>
                </View>
              )}
            </View>
          </View>
          {!!onMenu && goal.can_manage && <View style={{ width: 30 }} />}
        </View>
        <View style={{ paddingLeft: 28, gap: 6 }}>
          <ProgressBar percent={goal.progress} height={8} />
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>
            {goal.total} {goal.total === 1 ? 'task' : 'tasks'} · {goal.completed} completed · {goal.pending} pending
            {goal.overdue ? <Text style={{ color: colors.red[600], fontWeight: '700' }}> · {goal.overdue} overdue</Text> : null}
          </Text>
        </View>
      </Pressable>
      {!!onMenu && goal.can_manage && (
        <Pressable
          onPress={() => onMenu(goal)} accessibilityRole="button" accessibilityLabel={`More for ${goal.title}`}
          style={({ hovered }) => ({ position: 'absolute', top: spacing.md - 4, right: spacing.md - 4, padding: 6, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.gray[600]} />
        </Pressable>
      )}
    </View>
  );
}
