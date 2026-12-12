import { memo } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { Avatar, PriorityFlag, PRIORITY } from '../kit';
import { openNotificationTarget } from '../../navigation/navigationRef';
import { formatDue } from '../../utils/dates';
import { Pill } from './parts';
import { STAGE_NAME, STAGE_COLOR, REVIEW_COLOR } from './boardModel';

const LATE = '#c9304a';

/**
 * One task on the department board. It always says which department owns it, who is responsible, how urgent it is,
 * when it is due, what stage it is in and, where review applies, what review says (with the reviewer's reason when it
 * was sent back). A late task and a critical or high one carry a coloured edge.
 */
function BoardCard({ task, showBusiness, onMove, style }) {
  const colors = useColors();
  const late = !!task.overdue;
  const urgent = task.priority === 1 || task.priority === 2;
  const priority = PRIORITY[task.priority] || PRIORITY[4];
  const review = task.review;
  const department = task.department_name || 'Unclassified';
  const reason = review && (review.key === 'changes_requested' || review.key === 'pushed') && review.note
    ? `${review.by ? `${review.by}: ` : ''}${review.note}` : '';
  return (
    <View
      style={[{
        gap: 7, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white,
        borderLeftWidth: 3, borderLeftColor: late ? LATE : urgent ? priority.color : colors.gray[200],
      }, style]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <Pressable
          style={{ flex: 1, minWidth: 0 }} onPress={() => openNotificationTarget({ todoId: task.id, noAlert: true })}
          accessibilityRole="button" accessibilityLabel={`Open ${task.title}. ${department}. ${STAGE_NAME[task.stage] || ''}`}
        >
          <Text numberOfLines={2} style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[900], textDecorationLine: task.is_done ? 'line-through' : 'none' }}>{task.title}</Text>
        </Pressable>
        {!!onMove && task.can_classify && (
          <Pressable onPress={() => onMove(task)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Move ${task.title} to another department`}>
            <Ionicons name="swap-horizontal" size={18} color={colors.gray[500]} />
          </Pressable>
        )}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Ionicons name="git-network-outline" size={13} color={colors.gray[500]} />
        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, fontWeight: '700', color: colors.gray[700] }}>{department}</Text>
        {showBusiness && !!task.business_name && <Text numberOfLines={1} style={{ flexShrink: 2, fontSize: 12, color: colors.gray[500] }}>· {task.business_name}</Text>}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Avatar name={task.assignee_name || '?'} uri={task.assignee_picture} size={20} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: task.assignee_name ? colors.gray[700] : colors.gray[500] }}>{task.assignee_name || 'Nobody assigned'}</Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <PriorityFlag priority={task.priority} size={12} />
          <Text style={{ fontSize: 12, fontWeight: urgent ? '700' : '400', color: urgent ? priority.color : colors.gray[600] }}>{priority.label}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Ionicons name={late ? 'alert-circle' : 'calendar-outline'} size={13} color={late ? LATE : colors.gray[500]} />
          <Text style={{ fontSize: 12, fontWeight: late ? '700' : '400', color: late ? LATE : task.due_date ? colors.gray[600] : colors.gray[400] }}>
            {task.due_date ? `${late ? 'Overdue · ' : ''}${formatDue(task.due_date)}` : 'No due date'}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Pill label={STAGE_NAME[task.stage] || 'To Do'} color={STAGE_COLOR[task.stage] || STAGE_COLOR.todo} />
        {!!review && <Pill label={review.label} color={REVIEW_COLOR[review.key] || STAGE_COLOR.todo} />}
        {task.personal && <Pill label="Personal" color="#0060b9" />}
      </View>

      {!!reason && <Text numberOfLines={2} style={{ fontSize: 12, fontStyle: 'italic', color: colors.gray[600] }}>{reason}</Text>}
    </View>
  );
}

export default memo(BoardCard);
