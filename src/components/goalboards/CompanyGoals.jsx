import { View, Text, ScrollView, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import { formatDue } from '../../utils/dates';
import { ProgressBar, PacePill, PalettePill } from './parts';
import { deadlineText, GOAL_STATUS } from './model';

/**
 * The company goals the department goals serve, as a row of cards over the departments. Leaders get a
 * "Company goal" card to add one and a "..." on each to manage it.
 */
export default function CompanyGoals({ goals, today, canAdd, onAdd, onMenu }) {
  const colors = useColors();
  if (!goals.length && !canAdd) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[700] }}>Company goals</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingBottom: 2 }}>
        {goals.map((g) => (
          <View key={g.id} {...glass('card')} style={{ width: 280, padding: spacing.md, gap: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
              <Ionicons name="trophy" size={15} color={BRAND} style={{ marginTop: 2 }} />
              <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{g.title}</Text>
              {g.can_manage && (
                <Pressable onPress={() => onMenu(g)} accessibilityRole="button" accessibilityLabel={`More for ${g.title}`} hitSlop={6}>
                  <Ionicons name="ellipsis-horizontal" size={16} color={colors.gray[600]} />
                </Pressable>
              )}
            </View>
            <Text style={{ fontSize: 12, color: colors.gray[600] }}>
              {formatDue(g.ends_on)} · {g.status === 'active' ? deadlineText(g.ends_on, today) : GOAL_STATUS[g.status]} · {g.children} department {g.children === 1 ? 'goal' : 'goals'}
            </Text>
            <ProgressBar percent={g.progress} />
            {g.status === 'active' ? <PacePill pace={g.pace} /> : <PalettePill small label={GOAL_STATUS[g.status]} color={g.status === 'achieved' ? 'green' : 'grey'} />}
          </View>
        ))}
        {canAdd && (
          <Pressable
            onPress={onAdd} accessibilityRole="button" accessibilityLabel="New company goal"
            style={({ hovered }) => ({ width: 180, minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.gray[300], backgroundColor: hovered ? colors.gray[50] : 'transparent' })}
          >
            <Ionicons name="add" size={20} color={colors.gray[600]} />
            <Text style={{ fontSize: 13, color: colors.gray[700] }}>Company goal</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}
