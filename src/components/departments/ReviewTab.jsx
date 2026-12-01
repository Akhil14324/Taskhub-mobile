import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize, BRAND } from '../../theme/theme';
import { openNotificationTarget } from '../../navigation/navigationRef';
import { Button, Card, Check, Pill } from './parts';
import { placeName } from './useStructure';

const PAGE = 50;
const SOURCE = { ai: 'AI', rules: 'Keywords', memory: 'Like earlier tasks' };

/** Tasks still without a department: approve what the analysis suggests, or place them by hand, one or many. */
export default function ReviewTab({ tasks, structure, selected, setSelected, busy, onAnalyze, onApprove, onDismiss, onMove, onMoveMany }) {
  const colors = useColors();
  const [limit, setLimit] = useState(PAGE);
  const open = tasks.filter((t) => !t.department_id && !t.confirmed && t.can_classify);
  const suggested = open.filter((t) => t.suggestion);
  const unclear = open.filter((t) => !t.suggestion);
  const fresh = open.filter((t) => !t.analyzed).length;
  const chosen = open.filter((t) => selected.has(t.id));
  const approvable = chosen.filter((t) => t.suggestion).map((t) => t.id);
  const toggle = (id) => setSelected((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const pick = (list) => setSelected(new Set(list.map((t) => t.id)));
  const business = (id) => structure.businesses.find((b) => b.id === id)?.name || 'No business';

  const row = (t) => (
    <View key={t.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: 1, borderColor: colors.gray[100] }}>
      <Check on={selected.has(t.id)} onPress={() => toggle(t.id)} label={`Select ${t.title}`} />
      <View style={{ flex: 1, minWidth: 200, gap: 3 }}>
        <Pressable onPress={() => openNotificationTarget({ todoId: t.id, noAlert: true })} accessibilityLabel={`Open ${t.title}`}>
          <Text numberOfLines={2} style={{ fontSize: fontSize.sm, fontWeight: '600', color: colors.gray[900] }}>{t.title}</Text>
        </Pressable>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>
          {business(t.business_id)}{t.personal ? ' · Personal' : ''} · {t.assignee_name || 'Nobody assigned'}{t.is_done ? ' · Completed' : ''}
        </Text>
        {t.suggestion && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: fontSize.sm, color: BRAND, fontWeight: '700' }}>→ {placeName(structure, t.suggestion.business_id, t.suggestion.department_id)}</Text>
            <Pill label={`${t.suggestion.confidence === 'high' ? 'High' : 'Medium'} confidence`} color={t.suggestion.confidence === 'high' ? '#00854d' : '#a8650a'} />
            <Text style={{ fontSize: 12, color: colors.gray[600] }}>{SOURCE[t.suggestion.source]}: {t.suggestion.reason}</Text>
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {t.suggestion && <Button small tone="solid" label="Approve" onPress={() => onApprove([t.id])} accessibilityLabel={`Approve ${t.title}`} />}
        <Button small label={t.suggestion ? 'Change' : 'Choose'} onPress={() => onMove(t)} accessibilityLabel={`Choose department for ${t.title}`} />
        <Button small label="Leave unclassified" onPress={() => onDismiss([t.id])} accessibilityLabel={`Leave ${t.title} unclassified`} />
      </View>
    </View>
  );

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <Text style={{ fontSize: fontSize.sm, color: colors.gray[700] }}>
          {structure.ai ? 'Suggestions come from AI, using task words, project, assignee and your earlier choices.' : 'AI is not switched on for this server, so suggestions come from keywords, the assignee’s department and your earlier choices.'}
          {' '}Nothing moves until you approve it, and unclear tasks stay Unclassified.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
          <Button label={busy ? 'Analyzing…' : fresh ? `Analyze ${fresh} new task${fresh === 1 ? '' : 's'}` : 'Analyze again'} icon="sparkles" tone="solid" disabled={busy || !open.length} onPress={() => onAnalyze(!fresh)} />
          <Button label="Select high confidence" onPress={() => pick(suggested.filter((t) => t.suggestion.confidence === 'high'))} disabled={!suggested.some((t) => t.suggestion.confidence === 'high')} />
          <Button label="Select all" onPress={() => pick(open)} disabled={!open.length} />
          {!!chosen.length && <Button label="Clear" onPress={() => setSelected(new Set())} />}
          {busy && <ActivityIndicator size="small" color={BRAND} />}
        </View>
        {!!chosen.length && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
            <Text style={{ fontWeight: '700', color: colors.gray[900] }}>{chosen.length} selected</Text>
            <Button label={`Approve suggestions (${approvable.length})`} icon="checkmark-done" tone="solid" disabled={!approvable.length} onPress={() => onApprove(approvable)} />
            <Button label="Move to department…" icon="swap-horizontal" onPress={onMoveMany} />
            <Button label="Leave unclassified" onPress={() => onDismiss(chosen.map((t) => t.id))} />
          </View>
        )}
      </Card>

      {!open.length && <Card style={{ alignItems: 'center', paddingVertical: spacing.xxxl }}><Text style={{ color: colors.gray[600] }}>Nothing is waiting to be classified.</Text></Card>}
      {!!suggested.length && (
        <Card style={{ gap: 0 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900], paddingBottom: 6 }}>Suggestions to review ({suggested.length})</Text>
          {suggested.slice(0, limit).map(row)}
        </Card>
      )}
      {!!unclear.length && (
        <Card style={{ gap: 0 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900], paddingBottom: 6 }}>Unclassified, no clear match ({unclear.length})</Text>
          {unclear.slice(0, limit).map(row)}
        </Card>
      )}
      {Math.max(suggested.length, unclear.length) > limit && <Button label="Show more" onPress={() => setLimit(limit + PAGE)} />}
    </View>
  );
}
