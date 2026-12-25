import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button, Card, Check, Input } from '../departments/parts';
import { fmtDate, openingTone, rupees } from './model';
import AbbrText from '../glossary/AbbrText';

const TONE = (colors) => ({ green: colors.green[600], amber: colors.amber[600], red: colors.red[600], grey: colors.gray[600] });

function Section({ title, count, children, empty }) {
  const colors = useColors();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900], flex: 1 }}>{title}</Text>
        {count != null && <Text style={{ fontSize: 13, color: colors.gray[500] }}>{count}</Text>}
      </View>
      {count === 0 && <Text style={{ fontSize: 13, color: colors.gray[500] }}>{empty}</Text>}
      {children}
    </Card>
  );
}

function Row({ a, onOpen, note }) {
  const colors = useColors();
  return (
    <Pressable onPress={() => onOpen(a.id)} accessibilityRole="button" accessibilityLabel={`${a.code || ''} ${a.name}`}
      style={({ hovered }) => ({ paddingVertical: 8, paddingHorizontal: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
      <AbbrText style={{ fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{a.code ? `${a.code}  ` : ''}{a.name}</AbbrText>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>
        {a.department}{a.floor ? ` · ${a.floor}` : ''} · {note || `starts ${fmtDate(a.early_start)}`}{a.total_float != null && a.is_critical ? ' · critical road' : ''}
      </Text>
    </Pressable>
  );
}

/** Dates to approve: each proposal Apply / Dismiss, or Apply selected. Goes through the normal date edit, so the timeline and reminders run. */
function Proposals({ programmeId, open, onClose, onDone, may }) {
  const colors = useColors();
  const [rows, setRows] = useState(null);
  const [sel, setSel] = useState(new Set());
  useEffect(() => { if (!open) return; setRows(null); setSel(new Set());
    api.get(`/programmes/${programmeId}/proposals`, { __skipOops: true }).then((r) => setRows(r.data)).catch(() => setRows([])); }, [open, programmeId]);
  const run = async (kind, ids) => {
    try {
      const r = await api.post(`/programmes/${programmeId}/proposals/${kind}`, { ids }, { __skipOops: true });
      showToast({ message: kind === 'apply' ? `${r.data.applied} date${r.data.applied === 1 ? '' : 's'} changed${r.data.failed?.length ? `, ${r.data.failed.length} could not be` : ''}` : `${r.data.dismissed} left as they are` });
      setRows((cur) => cur.filter((x) => !ids.includes(x.id))); setSel(new Set()); onDone?.();
    } catch (e) { showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' }); }
  };
  return (
    <BottomSheet visible={open} onClose={onClose}>
      <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.gray[900] }}>Dates to approve</Text>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>These tasks are due later than the latest date the plan allows. Nothing changes until you apply it.</Text>
        {rows == null && <Text style={{ color: colors.gray[500] }}>Loading...</Text>}
        {rows?.length === 0 && <Text style={{ color: colors.gray[500] }}>Nothing to approve.</Text>}
        {!!rows?.length && may && (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button small label={sel.size === rows.length ? 'Clear' : 'Select all'} onPress={() => setSel(sel.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)))} />
            <Button small tone="solid" label={`Apply selected (${sel.size})`} disabled={!sel.size} onPress={() => run('apply', [...sel])} />
          </View>
        )}
        {rows?.map((r) => (
          <View key={r.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.gray[100] }}>
            {may && <Check on={sel.has(r.id)} label={`Select ${r.title}`} onPress={() => setSel((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <AbbrText style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{r.code ? `${r.code}  ` : ''}{r.title}</AbbrText>
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>{fmtDate(r.from_date, { weekday: false })} to {fmtDate(r.to_date, { weekday: false })}</Text>
            </View>
            {may && <Button small label="Apply" onPress={() => run('apply', [r.id])} />}
            {may && <Button small label="Dismiss" onPress={() => run('dismiss', [r.id])} />}
          </View>
        ))}
      </ScrollView>
    </BottomSheet>
  );
}

function Conflicts({ programmeId, items, may, onChanged }) {
  const colors = useColors();
  const [open, setOpen] = useState(null);
  const [text, setText] = useState('');
  const resolve = async (c) => {
    try { await api.patch(`/programmes/${programmeId}/conflicts/${c.id}`, { resolution: text }, { __skipOops: true }); setOpen(null); setText(''); showToast({ message: 'Marked as settled' }); onChanged?.(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  return items.map((c) => (
    <View key={c.id} style={{ paddingVertical: 6, gap: 4 }}>
      <AbbrText style={{ fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{c.code}  {c.title}</AbbrText>
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>{c.detail}</Text>
      {may && open !== c.id && <View style={{ flexDirection: 'row' }}><Button small label="Resolve" onPress={() => setOpen(c.id)} /></View>}
      {open === c.id && (
        <View style={{ gap: 6 }}>
          <Input value={text} onChangeText={setText} placeholder="How was it settled?" multiline />
          <View style={{ flexDirection: 'row', gap: 8 }}><Button small label="Cancel" onPress={() => setOpen(null)} /><Button small tone="solid" label="Save" disabled={!text.trim()} onPress={() => resolve(c)} /></View>
        </View>
      )}
    </View>
  ));
}

/** Today: how many days, where the opening really falls, what starts, what is late, what to decide, what is blocked. */
export default function TodayTab({ programmeId, road, onOpen, may, onChanged, onShare }) {
  const colors = useColors();
  const [proposals, setProposals] = useState(false);
  const [cost, setCost] = useState(null);
  const tone = TONE(colors)[openingTone(road.float_working_days)];
  const p = road.programme;
  const slip = road.vs_baseline_working_days;
  useEffect(() => {
    let live = true;
    api.get(`/programmes/${programmeId}/delays`, { __skipOops: true }).then((r) => { if (live) setCost(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [programmeId, road.recalculated_at]);
  return (
    <View style={{ gap: spacing.md }}>
      <Card style={{ gap: 6 }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.gray[900] }}>{road.days_to_opening} days to opening</Text>
        <Text style={{ fontSize: 15, color: colors.gray[700] }}>{fmtDate(p.opening_date)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone }} />
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: tone }}>
            {road.float_working_days == null ? 'Not worked out yet' : road.float_working_days < 0
              ? `Late: opens ${fmtDate(road.early_opening)}, ${-road.float_working_days} working days after the date`
              : `On track to open ${fmtDate(road.early_opening, { weekday: false })} · ${road.float_working_days} working days to spare`}
          </Text>
        </View>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>
          vs baseline: opening {slip > 0 ? `+${slip}` : slip < 0 ? slip : '+0'} wd · {road.counts.done} of {road.counts.activities} steps done · durations are estimates{p.rain_days ? ` · rain allowance ${p.rain_days} wd` : ''}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          <Button small icon="share-outline" label="Share next 2 weeks" onPress={onShare} />
          {road.date_proposals > 0 && <Button small icon="calendar-outline" label={`Dates to approve (${road.date_proposals})`} onPress={() => setProposals(true)} />}
        </View>
      </Card>

      <Section title="Start this week" count={road.start_this_week.length} empty="Nothing is ready to start this week.">
        {road.start_this_week.slice(0, 12).map((a) => <Row key={a.id} a={a} onOpen={onOpen} />)}
        {road.start_this_week.length > 12 && <Text style={{ fontSize: 12, color: colors.gray[500] }}>and {road.start_this_week.length - 12} more</Text>}
      </Section>
      <Section title="Late" count={road.late.length} empty="Nothing is late.">
        {road.late.slice(0, 10).map((a) => <Row key={a.id} a={a} onOpen={onOpen} note={`should have started by ${fmtDate(a.late_start, { weekday: false })}`} />)}
      </Section>
      <Section title="Decide now" count={road.decide_now.length} empty="No decision, approval or order is due in the next 2 weeks.">
        {road.decide_now.slice(0, 10).map((a) => <Row key={a.id} a={a} onOpen={onOpen} note={`decide by ${fmtDate(a.late_start, { weekday: false })}`} />)}
      </Section>
      <Section title="What's blocked" count={road.blocked.length} empty="Nothing is waiting on someone else's work.">
        {road.blocked.slice(0, 10).map((a) => <Row key={a.id} a={a} onOpen={onOpen} note={`waits for ${a.waiting_on.map((w) => w.code || w.name.slice(0, 30)).join(', ')}`} />)}
      </Section>
      <Section title="Checks due" count={road.checks_due.length} empty="No checks are due.">
        {road.checks_due.slice(0, 8).map((c) => <Text key={c.key} style={{ fontSize: 13, color: colors.gray[800], paddingVertical: 3 }}>{c.due_on ? `${fmtDate(c.due_on, { weekday: false })}  ` : ''}{c.title}{c.impact === 'cannot_fix' ? ' (cannot be fixed later)' : ''}</Text>)}
      </Section>
      <Section title="Cost of delay (estimate)">
        <Text style={{ fontSize: 13, color: colors.gray[800] }}>
          {p.cost_per_day ? `${rupees(p.cost_per_day)} for every day the opening moves. ` : 'No cost per day set. '}{p.cost_per_day_note || ''}
        </Text>
        {!!cost && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{cost.total_days} delay days logged{cost.by_reason[0] ? `, mostly ${cost.by_reason[0].key.replace(/_/g, ' ')}` : ''}.</Text>}
      </Section>
      {!!road.conflicts.length && (
        <Section title="Conflicts" count={road.conflicts.length}>
          <Conflicts programmeId={programmeId} items={road.conflicts} may={may} onChanged={onChanged} />
        </Section>
      )}
      <Proposals programmeId={programmeId} open={proposals} onClose={() => setProposals(false)} onDone={onChanged} may={may} />
    </View>
  );
}
