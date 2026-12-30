import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { Button } from '../departments/parts';
import AbbrText from '../glossary/AbbrText';
import { fmtDate } from './model';
import { STATES, STATE_ORDER, blockingReason, nameOf, whoOf } from './status';

const short = (d) => (d ? fmtDate(d, { weekday: false }) : 'not set');

export function StateTag({ state }) {
  const s = STATES[state] || STATES.blocked;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: s.color, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Ionicons name={s.icon} size={12} color={s.ink} />
      <Text style={{ fontSize: 11, fontWeight: '800', color: s.ink }}>{s.label}</Text>
    </View>
  );
}

export function Legend() {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {STATE_ORDER.map((k) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: STATES[k].color }} />
          <Text style={{ fontSize: 12, color: colors.gray[700] }}>{STATES[k].label}</Text>
        </View>
      ))}
    </View>
  );
}

/** A thin arrow between two connected cards. */
export function Arrow() {
  const colors = useColors();
  return <View style={{ alignItems: 'center' }}><Ionicons name="arrow-down" size={18} color={colors.gray[400]} /></View>;
}

/** A list that draws a few rows first: the plan has hundreds of steps. */
export function More({ items, first = 20, render, empty }) {
  const colors = useColors();
  const [n, setN] = useState(first);
  if (!items.length) return <Text style={{ fontSize: 13, color: colors.gray[500] }}>{empty}</Text>;
  return (
    <View style={{ gap: 6 }}>
      {items.slice(0, n).map((item, i) => render(item, i))}
      {items.length > n && <View style={{ flexDirection: 'row' }}><Button small label={`Show more (${items.length - n} left)`} onPress={() => setN(n + first * 2)} /></View>}
    </View>
  );
}

function Line({ label, value }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text style={{ width: 118, fontSize: 12, color: colors.gray[500] }}>{label}</Text>
      <Text style={{ flex: 1, fontSize: 12, color: colors.gray[900] }}>{value}</Text>
    </View>
  );
}

function Linked({ title, ids, byId, onOpen, empty }) {
  const colors = useColors();
  const rows = (ids || []).map((id) => byId.get(id)).filter(Boolean);
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ fontSize: 12, fontWeight: '800', color: colors.gray[700] }}>{title}</Text>
      {!rows.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{empty}</Text>}
      {rows.map((r) => (
        <Pressable key={r.id} onPress={() => onOpen(r.id)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 3, minHeight: 36 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: (STATES[r.state] || STATES.blocked).color }} />
          <Text style={{ flex: 1, fontSize: 12, color: colors.gray[900] }} numberOfLines={2}>{nameOf(r)} <Text style={{ color: colors.gray[500] }}>({r.department})</Text></Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One step as a card: status colour, who, when, what holds it; the arrow opens every detail and its subtasks. */
export default function TaskCard({ a, byId, onOpen, note }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const s = STATES[a.state] || STATES.blocked;
  const reason = blockingReason(a, byId);
  const risk = a.risk_reason;
  return (
    <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderLeftWidth: 5, borderLeftColor: s.color, borderRadius: radius.md, backgroundColor: colors.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, padding: spacing.sm }}>
        <Pressable onPress={() => onOpen(a.id)} accessibilityRole="button" accessibilityLabel={`${nameOf(a)}, ${s.label}`} style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <AbbrText style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{nameOf(a)}</AbbrText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <StateTag state={a.state} />
            {a.is_critical && a.status !== 'done' && <Text style={{ fontSize: 11, fontWeight: '800', color: BRAND }}>CRITICAL PATH</Text>}
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>{a.department}{a.floor ? ` · ${a.floor}` : ''} · {whoOf(a)} · {a.status === 'done' ? `done ${short(a.actual_finish)}` : `finish ${short(a.early_finish)}`}</Text>
          </View>
          {!!note && <Text style={{ fontSize: 12, color: colors.gray[700] }}>{note}</Text>}
          {!!risk && <Text style={{ fontSize: 12, color: colors.red[600] }}>{risk}</Text>}
          {!!reason && <Text style={{ fontSize: 12, color: colors.gray[700] }}>{reason}</Text>}
        </Pressable>
        <Pressable onPress={() => setOpen(!open)} hitSlop={10} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Hide details' : 'Show details'} style={{ width: 44, height: 44, margin: -8, marginLeft: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.gray[500]} />
        </Pressable>
      </View>
      {open && (
        <View style={{ gap: 8, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm }}>
          <View style={{ gap: 2 }}>
            <Line label="Work category" value={a.category || a.area || 'none'} />
            <Line label="Responsible" value={a.responsible ? `${a.responsible.name}${a.responsible.source === 'task' ? '' : ` (${a.responsible.source})`}` : 'No one assigned'} />
            <Line label="Planned" value={`${short(a.planned_start)} to ${short(a.planned_finish)}`} />
            <Line label="Forecast" value={`${short(a.early_start)} to ${short(a.early_finish)}`} />
            <Line label="Actually finished" value={short(a.actual_finish)} />
            <Line label="Duration" value={`${a.duration_days} working days (estimate)`} />
            <Line label="Deadline impact" value={a.impact} />
          </View>
          <Linked title="Must finish first" ids={(a.waiting_on || []).length ? a.waiting_on : []} byId={byId} onOpen={onOpen} empty="Nothing open." />
          <Linked title="Comes next" ids={a.dependents} byId={byId} onOpen={onOpen} empty="Nothing waits for this." />
          {!!a.subtasks?.length && (
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.gray[700] }}>Subtasks</Text>
              {a.subtasks.map((t) => <Text key={t.id} style={{ fontSize: 12, color: colors.gray[900] }}>{t.done ? '☑' : '☐'} {t.title}</Text>)}
            </View>
          )}
          <View style={{ flexDirection: 'row' }}><Button small icon="open-outline" label="Open step" onPress={() => onOpen(a.id)} /></View>
        </View>
      )}
    </View>
  );
}
