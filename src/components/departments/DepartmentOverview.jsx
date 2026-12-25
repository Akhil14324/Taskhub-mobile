import { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { addDays, formatDue } from '../../utils/dates';
import { paletteHex, paletteInk } from '../board/model';
import { ProgressBar } from '../goalboards/parts';
import { ownersOfTask, PRIORITY_NAMES } from './model';
import { readiness, blockedWhy, followUpDue, dueOf, carriedIn, noNextStep, waitingOnDecisionOrDocument, CONTACT_LABEL, CONTACT_COLOR } from '../../utils/workflow';
import { hasOpenSteps } from './steps';
import api from '../../api/client';
import CarrySettingsSheet from './CarrySettingsSheet';

/** Every task and step of the department, once each. */
export function allItems(tasks, kids) {
  const out = [];
  const seen = new Set();
  const walk = (item) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
    (kids.get(item.id) || []).forEach(walk);
  };
  tasks.forEach(walk);
  return out;
}

// The counts at the top. Each one is a filter: clicking it lists exactly the tasks and steps it counted.
export const QUICK = [
  ['today', "Today's work", 'today-outline'],
  ['yesterday', 'Pending from yesterday', 'return-down-back-outline'],
  ['carried', 'Carried forward', 'arrow-redo-outline'],
  ['overdue', 'Overdue', 'alert-circle-outline'],
  ['critical', 'Critical', 'flame-outline'],
  ['blocked', 'Blocked', 'hand-left-outline'],
  ['ready', 'Ready to start', 'play-circle-outline'],
  ['follow', 'Vendor follow-ups', 'call-outline'],
  ['approval', 'Pending approvals', 'checkmark-done-outline'],
  ['delays', 'Delays holding others up', 'git-branch-outline'],
  ['nonext', 'No next step', 'arrow-forward-circle-outline'],
  ['decision', 'Waiting on a decision or document', 'help-circle-outline'],
];

export function quickMatch(key, t, today, kids) {
  if (t.is_done) return false;
  const due = dueOf(t);
  switch (key) {
    case 'today': return due === today;
    case 'yesterday': return due === addDays(today, -1);
    case 'carried': return !!carriedIn(t, today);
    case 'overdue': return !!due && due < today;
    case 'critical': return t.priority === 1;
    case 'blocked': return readiness(t) === 'blocked';
    case 'ready': return readiness(t) === 'ready';
    case 'follow': return followUpDue(t.workflow, today);
    case 'approval': return t.status === 'in_review' || !!t.in_review;
    case 'delays': return !!due && due < today && (t.downstream_count || 0) > 0;
    case 'nonext': return noNextStep(t, today, hasOpenSteps(t, kids));
    case 'decision': return waitingOnDecisionOrDocument(t);
    default:
      // 'person:<id>|<name>': the open work of one person (0 = nobody owns it).
      if (String(key).startsWith('person:')) {
        const id = Number(String(key).slice(7).split('|')[0]);
        const owners = ownersOfTask(t);
        return id ? owners.some((o) => o.id === id) : !owners.length;
      }
      return true;
  }
}
export const quickLabel = (key) => (String(key).startsWith('person:') ? `Open work of ${String(key).split('|')[1] || 'this person'}` : QUICK.find(([k]) => k === key)?.[1] || '');

function Panel({ title, icon, children, empty, count }) {
  const colors = useColors();
  return (
    <View style={{ flexGrow: 1, flexBasis: 320, minWidth: 0, borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, padding: spacing.md, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={icon} size={16} color={colors.gray[600]} />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{title}</Text>
        {count != null && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{count}</Text>}
      </View>
      {children}
      {!!empty && <Text style={{ fontSize: 13, color: colors.gray[500] }}>{empty}</Text>}
    </View>
  );
}

function Row({ item, detail, detailColor, right, onOpen }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={`${item.title}${detail ? `. ${detail}` : ''}`}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[50] : 'transparent' })}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 13, color: colors.gray[900] }}>{item.title}</Text>
        {!!detail && <Text numberOfLines={2} style={{ fontSize: 12, color: detailColor || colors.gray[600] }}>{detail}</Text>}
      </View>
      {right}
    </Pressable>
  );
}

const ownerText = (t) => ownersOfTask(t).map((o) => o.name).join(', ') || 'No owner';

/**
 * Manager view of one department: progress (overall and per goal), the counts that need attention (each opens its
 * tasks), what is blocked and why, vendor coordination, who carries what, upcoming milestones and the delays that
 * hold other work up. Everything is worked out from the tasks and steps already loaded, so it always matches the
 * list, flow and timeline.
 */
export default function DepartmentOverview({ tasks, kids, goals, today, onOpen, onPick, onVendors }) {
  const colors = useColors();
  const items = allItems(tasks, kids);
  const open = items.filter((t) => !t.is_done);
  const done = items.length - open.length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  const blocked = open.filter((t) => readiness(t) === 'blocked');
  // Work carried into today by itself (backend migration 107), the longest streak first.
  const carried = open.map((t) => ({ t, c: carriedIn(t, today) })).filter((x) => x.c).sort((a, b) => (b.c.streak - a.c.streak) || (a.t.priority || 4) - (b.t.priority || 4));
  const [carrySettings, setCarrySettings] = useState(false);
  const [mayManageCarry, setMayManageCarry] = useState(false);
  useEffect(() => { api.get('/carry/settings', { __skipOops: true }).then((r) => setMayManageCarry(!!r.data.may_manage)).catch(() => {}); }, []);
  const vendors = open.filter((t) => t.workflow && (t.workflow.vendor || t.workflow.contact_name || t.workflow.contact_status))
    .sort((a, b) => Number(followUpDue(b.workflow, today)) - Number(followUpDue(a.workflow, today)) || String(a.workflow.follow_up || '9999').localeCompare(String(b.workflow.follow_up || '9999')));
  const delays = open.filter((t) => quickMatch('delays', t, today)).sort((a, b) => (b.downstream_count || 0) - (a.downstream_count || 0));
  const in30 = addDays(today, 30);
  const in7 = addDays(today, 7);
  const milestones = [
    ...goals.filter((g) => g.status === 'active' && g.ends_on && g.ends_on <= in30).map((g) => ({ key: `g${g.id}`, title: g.title, date: g.ends_on, kind: 'Goal deadline', pct: g.progress })),
    ...open.filter((t) => t.priority <= 2 && dueOf(t) && dueOf(t) >= today && dueOf(t) <= in7).map((t) => ({ key: `t${t.id}`, title: t.title, date: dueOf(t), kind: PRIORITY_NAMES[t.priority], item: t })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const people = new Map();
  for (const t of items) {
    const owners = ownersOfTask(t);
    for (const o of owners.length ? owners : [{ id: 0, name: 'No owner' }]) {
      if (!people.has(o.id)) people.set(o.id, { id: o.id, name: o.name, open: 0, late: 0, blocked: 0, done: 0 });
      const p = people.get(o.id);
      if (t.is_done) p.done += 1;
      else {
        p.open += 1;
        if (quickMatch('overdue', t, today)) p.late += 1;
        if (readiness(t) === 'blocked') p.blocked += 1;
      }
    }
  }
  const crew = [...people.values()].filter((p) => p.open).sort((a, b) => b.late - a.late || b.open - a.open);

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {QUICK.map(([key, label, icon]) => {
          const n = open.filter((t) => quickMatch(key, t, today, kids)).length;
          const alarm = n > 0 && ['overdue', 'blocked', 'delays', 'critical'].includes(key);
          return (
            <Pressable
              key={key} onPress={() => onPick(key)} accessibilityRole="button" accessibilityLabel={`${label}: ${n}. Show them`}
              style={({ hovered }) => ({ flexGrow: 1, flexBasis: 140, minWidth: 130, padding: 10, gap: 2, borderRadius: radius.md, borderWidth: 1, borderColor: hovered ? colors.gray[400] : colors.gray[200], backgroundColor: colors.white })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name={icon} size={14} color={alarm ? colors.red[600] : colors.gray[500]} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: colors.gray[600] }}>{label}</Text>
              </View>
              <Text style={{ fontSize: 22, fontWeight: '700', color: alarm ? colors.red[600] : colors.gray[900] }}>{n}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        <Panel title="Progress" icon="pie-chart-outline">
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>{done} of {items.length} tasks and steps done</Text>
          <ProgressBar percent={pct} height={8} />
          {goals.filter((g) => g.status === 'active').map((g) => (
            <View key={g.id} style={{ gap: 2, marginTop: 4 }}>
              <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[800] }}>{g.title} · due {formatDue(g.ends_on)}</Text>
              <ProgressBar percent={g.progress || 0} height={6} />
            </View>
          ))}
        </Panel>

        <Panel title="Carried forward" icon="arrow-redo-outline" count={carried.length} empty={carried.length ? null : 'Nothing was carried into today. Unfinished work is carried to the next working day by itself and its owner is reminded in the morning.'}>
          {carried.slice(0, 8).map(({ t, c }) => (
            <Row
              key={t.id} item={t} onOpen={onOpen}
              detail={[`${c.streak > 1 ? `${c.streak} days in a row` : 'from yesterday'}`, `owner ${ownerText(t)}`, c.note ? `stopped at: ${c.note}` : null, c.next_step ? `next: ${c.next_step}` : null].filter(Boolean).join(' · ')}
              detailColor={c.streak >= 3 ? colors.red[600] : undefined}
            />
          ))}
          {carried.length > 8 && <Pressable onPress={() => onPick('carried')} accessibilityRole="button"><Text style={{ fontSize: 12, color: colors.gray[700], fontWeight: '600' }}>Show all {carried.length}</Text></Pressable>}
          {mayManageCarry && (
            <Pressable onPress={() => setCarrySettings(true)} accessibilityRole="button" accessibilityLabel="Carry-forward reminder settings" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="settings-outline" size={13} color={colors.gray[700]} />
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[700] }}>Reminder settings</Text>
            </Pressable>
          )}
          {carrySettings && <CarrySettingsSheet onClose={() => setCarrySettings(false)} />}
        </Panel>

        <Panel title="Blocked and why" icon="hand-left-outline" count={blocked.length} empty={blocked.length ? null : 'Nothing is blocked.'}>
          {blocked.slice(0, 8).map((t) => (
            <Row key={t.id} item={t} onOpen={onOpen} detail={`${blockedWhy(t)} · owner ${ownerText(t)}`} detailColor={colors.red[600]} />
          ))}
          {blocked.length > 8 && <Pressable onPress={() => onPick('blocked')} accessibilityRole="button"><Text style={{ fontSize: 12, color: colors.gray[700], fontWeight: '600' }}>Show all {blocked.length}</Text></Pressable>}
        </Panel>

        <Panel title="Vendor coordination" icon="people-outline" count={vendors.length} empty={vendors.length ? null : 'No vendor or contact details yet. Open a task and pick its vendor under Vendor and follow-up.'}>
          {vendors.slice(0, 8).map((t) => {
            const w = t.workflow;
            const due = followUpDue(w, today);
            const partners = (w.partners || []);
            return (
              <Row
                key={t.id} item={t} onOpen={onOpen}
                detail={[w.vendor || w.contact_name, w.follow_up ? `follow up ${formatDue(w.follow_up)}` : null, partners.length ? `with ${partners.map((p) => `${p.name}${p.done ? ' (done)' : ''}`).join(', ')}` : null, w.next_action ? `next: ${w.next_action}` : null].filter(Boolean).join(' · ')}
                detailColor={due ? colors.red[600] : undefined}
                right={w.contact_status ? (
                  <View style={{ backgroundColor: paletteHex(CONTACT_COLOR[w.contact_status]), borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1 }}>
                    <Text style={{ fontSize: 11, color: paletteInk(CONTACT_COLOR[w.contact_status]) }}>{CONTACT_LABEL[w.contact_status]}</Text>
                  </View>
                ) : null}
              />
            );
          })}
          {!!onVendors && (
            <Pressable onPress={onVendors} accessibilityRole="button" accessibilityLabel="All vendor follow-ups of this department" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[700] }}>All vendor follow-ups</Text>
              <Ionicons name="chevron-forward" size={13} color={colors.gray[700]} />
            </Pressable>
          )}
        </Panel>

        <Panel title="Who is responsible" icon="person-outline" empty={crew.length ? null : 'No open work.'}>
          {crew.slice(0, 10).map((p) => (
            <Pressable
              key={p.id} onPress={() => onPick(`person:${p.id}|${p.name}`)} accessibilityRole="button" accessibilityLabel={`${p.name}: ${p.open} open, ${p.late} late, ${p.blocked} blocked. Show them`}
              style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.sm, paddingHorizontal: 4, marginHorizontal: -4, paddingVertical: 3, backgroundColor: hovered ? colors.gray[50] : 'transparent' })}
            >
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: colors.gray[900] }}>{p.name}</Text>
              <Text style={{ fontSize: 12, color: colors.gray[600] }}>{p.open} open</Text>
              <Text style={{ fontSize: 12, color: p.late ? colors.red[600] : colors.gray[400] }}>{p.late} late</Text>
              <Text style={{ fontSize: 12, color: p.blocked ? colors.red[600] : colors.gray[400] }}>{p.blocked} blocked</Text>
              <Ionicons name="chevron-forward" size={13} color={colors.gray[400]} />
            </Pressable>
          ))}
        </Panel>

        <Panel title="Upcoming milestones" icon="flag-outline" empty={milestones.length ? null : 'No goal deadline in the next 30 days and no critical or high task due this week.'}>
          {milestones.slice(0, 8).map((m) => (m.item ? (
            <Row key={m.key} item={m.item} onOpen={onOpen} detail={`${m.kind} · due ${formatDue(m.date)}`} />
          ) : (
            <View key={m.key} style={{ paddingVertical: 6 }}>
              <Text numberOfLines={1} style={{ fontSize: 13, color: colors.gray[900] }}>{m.title}</Text>
              <Text style={{ fontSize: 12, color: m.date < today ? colors.red[600] : colors.gray[600] }}>{m.kind} · {formatDue(m.date)} · {m.pct || 0}% done</Text>
            </View>
          )))}
        </Panel>

        <Panel title="Delays holding others up" icon="git-branch-outline" count={delays.length} empty={delays.length ? null : 'No late task is holding up other work.'}>
          {delays.slice(0, 8).map((t) => (
            <Row key={t.id} item={t} onOpen={onOpen} detailColor={colors.red[600]} detail={`${t.downstream_count} task${t.downstream_count === 1 ? '' : 's'} wait for it · due ${formatDue(dueOf(t))} · ${ownerText(t)}`} />
          ))}
        </Panel>
      </View>
    </View>
  );
}
