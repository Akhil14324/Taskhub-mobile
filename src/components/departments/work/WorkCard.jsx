import { CodeTag, codeOf } from '../codes';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../../context/ThemeContext';
import { spacing, radius } from '../../../theme/theme';
import { glass } from '../../../theme/glass';
import { Avatar } from '../../kit';
import { formatDue } from '../../../utils/dates';
import { ProgressBar } from '../../goalboards/parts';
import { dueOf } from '../../../utils/workflow';
import { Flags } from '../DepartmentTasks';
import AbbrText from '../../glossary/AbbrText';

const REASON = { overdue: ['Overdue', 'red'], nonext: ['No next step', 'red'], decision: ['Decision open', 'purple'] };

const Line = ({ icon, label, children }) => {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={15} color={colors.gray[400]} style={{ marginTop: 2 }} />
      <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.gray[700] }}><Text style={{ color: colors.gray[500] }}>{label} </Text>{children}</Text>
    </View>
  );
};

/**
 * One work category: its progress, the next open step and who has it, the next action, what it waits on, the vendor,
 * its quotes and open decisions, and "our read". Soft card, one tap opens the category; the controls at the bottom
 * are the same quick actions every task row has (`quick` from useQuickActions).
 */
export default function WorkCard({ card, today, quick, onOpen }) {
  const colors = useColors();
  const { ctl, more } = quick;
  const root = card.root;
  const q = card.quotes;
  const attention = !card.finished && card.reasons.length > 0;
  const due = dueOf(card.next || root);
  const tone = (name) => (name === 'red' ? colors.red[600] : name === 'purple' ? colors.purple?.[600] || colors.gray[700] : colors.gray[700]);
  return (
    <View
      {...glass('card')}
      style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: attention ? colors.red[200] || colors.gray[300] : colors.gray[200], padding: spacing.md, gap: spacing.sm, opacity: card.finished ? 0.75 : 1 }}
    >
      <Pressable onPress={() => onOpen(card, 'steps')} accessibilityRole="button" accessibilityLabel={`Open ${card.title}`} style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
          {attention && <View accessibilityLabel="Needs attention" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.red[500], marginTop: 7 }} />}
          <Text style={{ flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.gray[900] }}>{codeOf(card.id) ? <CodeTag id={card.id} style={{ fontSize: 13 }} /> : null}{codeOf(card.id) ? '  ' : ''}<AbbrText>{card.title}</AbbrText></Text>
          <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} style={{ marginTop: 3 }} />
        </View>
        {attention && card.reasons.some((r) => r !== 'nonext') && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {card.reasons.filter((r) => r !== 'nonext').map((r) => (
              <Text key={r} style={{ fontSize: 12, fontWeight: '600', color: tone(REASON[r][1]) }}>{REASON[r][0]}{r === 'overdue' && card.overdue > 1 ? ` (${card.overdue})` : ''}</Text>
            ))}
          </View>
        )}
        <ProgressBar percent={card.pct} height={5} label={false} />
        <Text style={{ fontSize: 13, color: colors.gray[500] }}>{card.has_steps ? `${card.done} of ${card.total} steps done` : 'No steps yet'}</Text>
        {card.next && card.next.id !== card.id ? (
          <Line icon="arrow-forward-circle-outline" label="Next:">
            <AbbrText style={{ color: colors.gray[900], fontWeight: '600' }}>{card.next.title}</AbbrText>
            {card.owner ? `, ${card.owner}` : ', no owner yet'}{due ? ` · ${formatDue(due)}` : ''}
          </Line>
        ) : card.total > 1 && !card.next ? <Line icon="checkmark-circle-outline" label="">Every step is done.</Line> : null}
        {!!card.next_action && <Line icon="navigate-outline" label="Next action:">{card.next_action}</Line>}
        {card.waits_on.length > 0 && <Line icon="hourglass-outline" label="Waiting on:">{card.waits_on.join(', ')}</Line>}
        {card.vendors.length > 0 && <Line icon="business-outline" label={q.selected_vendor ? 'Vendor:' : 'Vendors:'}>{card.vendors.join(', ')}</Line>}
        {(q.total > 0 || card.open_decisions > 0) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {q.total > 0 && (
              <Pressable onPress={() => onOpen(card, 'quotes')} accessibilityRole="button" accessibilityLabel="Open the quotes" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Ionicons name="pricetags-outline" size={15} color={colors.gray[500]} />
                <Text style={{ fontSize: 13, color: colors.gray[700] }}>{q.received + q.shortlisted + q.selected} received{q.awaited ? `, ${q.awaited} awaited` : ''}{q.selected ? ' · vendor selected' : ''}</Text>
              </Pressable>
            )}
            {card.open_decisions > 0 && (
              <Pressable onPress={() => onOpen(card, 'decisions')} accessibilityRole="button" accessibilityLabel="Open the decisions" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Ionicons name="help-circle-outline" size={15} color={colors.gray[500]} />
                <Text style={{ fontSize: 13, color: colors.gray[700] }}>{card.open_decisions} {card.open_decisions === 1 ? 'decision' : 'decisions'} open</Text>
              </Pressable>
            )}
          </View>
        )}
        {!!card.our_read && <Text numberOfLines={3} style={{ fontSize: 12, lineHeight: 17, color: colors.gray[500] }}>{card.our_read}</Text>}
        <Flags task={root} today={today} hasOpenSteps={card.has_open_steps} />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap', borderTopWidth: 1, borderColor: colors.gray[100], paddingTop: spacing.sm }}>
        {ctl.tick(root)}
        {ctl.statusCell(root)}
        {ctl.priorityCell(root)}
        {ctl.ownerCell(root, <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {root.assignee_name ? <Avatar name={root.assignee_name} uri={root.assignee_picture} size={20} /> : <Ionicons name="person-add-outline" size={16} color={colors.gray[500]} />}
          <Text numberOfLines={1} style={{ fontSize: 13, color: colors.gray[700] }}>{root.assignee_name || 'Give to someone'}</Text>
        </View>)}
        <View style={{ flex: 1 }} />
        {more(root)}
      </View>
    </View>
  );
}
