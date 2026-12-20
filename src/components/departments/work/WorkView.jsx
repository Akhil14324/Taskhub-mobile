import { useMemo } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../../context/ThemeContext';
import useIsDesktop from '../../../hooks/useBreakpoint';
import { spacing, radius, BRAND } from '../../../theme/theme';
import { formatDue } from '../../../utils/dates';
import { dueOf } from '../../../utils/workflow';
import { Button } from '../parts';
import { CHIPS, CHIP_LABEL, cardsForChip } from '../workModel';
import WorkCard from './WorkCard';

const TONE = (colors, tone, on) => (on ? '#fff' : tone === 'red' ? colors.red[600] : tone === 'amber' ? colors.amber[700] : tone === 'purple' ? colors.gray[800] : colors.gray[800]);

/** The header: the department's name, how far along it is, and the counts that need a look (each opens its list). */
export function WorkHeader({ name, businessName, model, active, onChip }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const { progress, counts } = model;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: '700', color: colors.gray[900] }}>{name}</Text>
        <Text style={{ fontSize: 13, color: colors.gray[500] }}>{businessName} · {progress.done} of {progress.total} steps done</Text>
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: progress.pct }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.gray[200], overflow: 'hidden' }}>
          <View style={{ width: `${progress.pct}%`, height: 8, borderRadius: 4, backgroundColor: progress.pct >= 100 ? colors.green[500] : BRAND }} />
        </View>
        <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[700], minWidth: 36, textAlign: 'right' }}>{progress.pct}%</Text>
      </View>
      <ScrollView horizontal={!desktop} showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingVertical: 2, flexDirection: 'row', flexWrap: desktop ? 'wrap' : 'nowrap' }}>
        {CHIPS.map(([key, label, tone]) => {
          const n = counts[key] || 0;
          const on = active === key;
          return (
            <Pressable key={key} onPress={() => onChip(on ? null : key)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}: ${n}. ${on ? 'Show everything' : 'Show them'}`}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.full, borderWidth: 1, borderColor: on ? BRAND : colors.gray[200], backgroundColor: on ? BRAND : hovered ? colors.gray[50] : colors.white })}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: on ? '#fff' : n && (tone === 'red') ? colors.red[600] : colors.gray[900] }}>{n}</Text>
              <Text style={{ fontSize: 13, color: TONE(colors, 'grey', on) }}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function Skeleton() {
  const colors = useColors();
  return (
    <View style={{ gap: spacing.md }} accessibilityLabel="Loading the work">
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white, padding: spacing.md, gap: 10 }}>
          <View style={{ height: 18, width: '55%', borderRadius: 6, backgroundColor: colors.gray[100] }} />
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.gray[100] }} />
          <View style={{ height: 12, width: '80%', borderRadius: 6, backgroundColor: colors.gray[100] }} />
          <View style={{ height: 12, width: '40%', borderRadius: 6, backgroundColor: colors.gray[100] }} />
        </View>
      ))}
    </View>
  );
}

/**
 * The department's work categories as quiet cards, in order, the ones that need attention first. A chip filters the
 * cards to those holding matching items and lists those items under each card (the quick actions work there too).
 */
export default function WorkView({ model, byId, loading, error, onRetry, active, onChip, today, quick, onOpenCard, onOpenItem, canAdd }) {
  const colors = useColors();
  const shown = useMemo(() => (active && model ? cardsForChip(model, active, byId) : null), [active, model, byId]);
  if (error && !model) {
    return (
      <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
        <Text style={{ fontSize: 15, color: colors.red[600] }}>{error}</Text>
        <Button icon="refresh" label="Try again" onPress={onRetry} />
      </View>
    );
  }
  if (loading || !model) return <Skeleton />;
  if (!model.cards.length) {
    return (
      <View style={{ alignItems: 'center', paddingVertical: spacing.xl * 2, gap: spacing.sm }}>
        <Ionicons name="folder-open-outline" size={36} color={colors.gray[300]} />
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.gray[800] }}>Nothing in this department yet</Text>
        <Text style={{ fontSize: 14, color: colors.gray[500], textAlign: 'center', maxWidth: 320 }}>{canAdd ? 'Use "Start from a plan" or add a task in List to begin.' : 'When work is added here it will show up as cards.'}</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: spacing.md }}>
      {!!error && <Text style={{ fontSize: 13, color: colors.red[600] }}>{error}</Text>}
      {active && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{CHIP_LABEL[active]} · {model.counts[active] || 0}</Text>
          <Button small icon="close" label="Show everything" onPress={() => onChip(null)} />
        </View>
      )}
      {shown && !shown.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>Nothing here right now.</Text>}
      {(shown || model.cards.map((card) => ({ card, items: [] }))).map(({ card, items }) => (
        <View key={card.id} style={{ gap: spacing.xs }}>
          <WorkCard card={card} today={today} quick={quick} onOpen={onOpenCard} />
          {items.map((t) => (
            <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginLeft: spacing.lg, paddingVertical: 8, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white }}>
              {quick.ctl.tick(t)}
              <Pressable onPress={() => onOpenItem(t)} accessibilityRole="button" accessibilityLabel={`Open ${t.title}`} style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ fontSize: 14, color: colors.gray[900] }}>{t.title}</Text>
                <Text style={{ fontSize: 12, color: colors.gray[500] }}>{t.assignee_name || 'No owner'}{dueOf(t) ? ` · ${formatDue(dueOf(t))}` : ''}</Text>
              </Pressable>
              {quick.ctl.statusCell(t)}
              {quick.more(t)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
