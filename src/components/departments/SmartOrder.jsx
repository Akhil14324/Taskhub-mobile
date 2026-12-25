import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { firstName } from '../../utils/names';
import { paletteHex, paletteInk } from '../board/model';
import Modal from '../Modal';
import { Button } from './parts';
import { PlanDetails } from '../plan/PlanRow';
import { ContactButtons } from '../vendors/fields';

// Smart order of the department Workflow view. The order itself is worked out on the server
// (backend utils/executionOrder.js on top of utils/prioritize.js); these pieces only draw it.

/** The indicators in the order they are explained. Labels and tones come from the server; this is only the order. */
export const INDICATOR_ORDER = [
  'do_first', 'do_now', 'continue_today', 'ready', 'waiting_vendor', 'important_later', 'scheduled', 'continues',
  'awaiting_approval', 'blocked', 'has_steps', 'completed',
];
const ICONS = {
  do_first: 'flash', do_now: 'play', continue_today: 'arrow-redo', ready: 'checkmark-circle-outline',
  waiting_vendor: 'call-outline', important_later: 'star-outline', scheduled: 'calendar-outline', continues: 'moon-outline',
  awaiting_approval: 'hourglass-outline', blocked: 'lock-closed', has_steps: 'git-network-outline', completed: 'checkmark-done',
};
export const iconOf = (key) => ICONS[key] || 'ellipse-outline';

export function IndicatorPill({ indicator, small }) {
  if (!indicator) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: paletteHex(indicator.tone), borderRadius: radius.sm, paddingHorizontal: small ? 5 : 8, paddingVertical: small ? 1 : 3 }}>
      <Ionicons name={iconOf(indicator.key)} size={small ? 10 : 12} color={paletteInk(indicator.tone)} />
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: small ? 11 : 12, fontWeight: '600', color: paletteInk(indicator.tone) }}>{indicator.label}</Text>
    </View>
  );
}

/** The execution step: filled when it can be done now, an outline when it waits, a tick when done. */
export function StepBadge({ info, size = 22 }) {
  const colors = useColors();
  if (!info) return null;
  const done = info.indicator?.key === 'completed';
  const live = info.actionable;
  const tone = info.indicator?.tone || 'grey';
  return (
    <View
      accessibilityLabel={done ? 'Done' : info.step ? `Step ${info.step}${info.rank ? `, number ${info.rank} in the order` : ''}` : undefined}
      style={{
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: done ? colors.gray[100] : live ? paletteHex(tone) : 'transparent',
        borderWidth: live || done ? 0 : 1.5, borderColor: colors.gray[400], borderStyle: info.indicator?.key === 'scheduled' ? 'dashed' : 'solid',
      }}
    >
      {done
        ? <Ionicons name="checkmark" size={size * 0.6} color={colors.gray[500]} />
        : <Text style={{ fontSize: size * 0.5, fontWeight: '800', color: live ? paletteInk(tone) : colors.gray[600] }}>{info.step || '-'}</Text>}
    </View>
  );
}

/** Chips per indicator with counts. Tapping one keeps those cards bright and fades the rest. */
export function IndicatorLegend({ plan, focus, onFocus }) {
  const colors = useColors();
  const byKey = new Map();
  for (const it of Object.values(plan.items || {})) if (!byKey.has(it.indicator.key)) byKey.set(it.indicator.key, it.indicator);
  const keys = INDICATOR_ORDER.filter((k) => plan.counts?.[k]);
  if (!keys.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {keys.map((k) => {
        const ind = byKey.get(k);
        const on = focus === k;
        const label = k === 'continues' ? 'Continues later' : k === 'has_steps' ? 'Work categories' : ind.label;
        return (
          <Pressable
            key={k} onPress={() => onFocus(on ? null : k)} accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={`${label}: ${plan.counts[k]}. ${on ? 'Show everything' : 'Show only these'}`}
            style={({ hovered }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.full,
              borderWidth: 1, borderColor: on ? paletteHex(ind.tone) : colors.gray[200],
              backgroundColor: on ? paletteHex(ind.tone) : hovered ? colors.gray[100] : colors.white,
            })}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: paletteHex(ind.tone) }} />
            <Text style={{ fontSize: 12, color: on ? paletteInk(ind.tone) : colors.gray[700] }}>{label}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: on ? paletteInk(ind.tone) : colors.gray[900] }}>{plan.counts[k]}</Text>
          </Pressable>
        );
      })}
      {!!focus && (
        <Pressable onPress={() => onFocus(null)} accessibilityRole="button" accessibilityLabel="Show everything">
          <Text style={{ fontSize: 12, color: colors.gray[600], textDecorationLine: 'underline' }}>Show everything</Text>
        </Pressable>
      )}
    </View>
  );
}

const whomOf = (c) => (c ? { phone: c.phone, email: c.email, person: c.name } : null);

function Who({ info }) {
  const colors = useColors();
  const c = info.contact;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: 4 }}>
      <Text style={{ fontSize: 13, color: colors.gray[700] }}>
        <Text style={{ fontWeight: '600' }}>Responsible: </Text>{info.responsible?.name || 'Nobody yet'}
      </Text>
      {!!c && (
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>
          <Text style={{ fontWeight: '600' }}>Contact: </Text>{c.name}{c.vendor && c.vendor !== c.name ? ` (${c.vendor})` : ''} · {c.role}
        </Text>
      )}
      {!!c && (c.phone || c.email) && <ContactButtons small whom={whomOf(c)} subject={info.title} showLog={false} />}
    </View>
  );
}

/**
 * The top of the Workflow view in Smart order: the one thing to do first (or, when nothing can start, what clears the
 * way), why, who, whom to contact, by when and what it opens up, plus the work that can run at the same time.
 */
export function NextUpPanel({ plan, byId, onDetails, onOpen }) {
  const colors = useColors();
  const first = plan.first;
  const task = first ? byId.get(first.id) : null;
  const info = first ? plan.items[first.id] : null;
  const parallel = (plan.parallel || []).map((id) => ({ task: byId.get(id), info: plan.items[id] })).filter((p) => p.task && p.info);
  return (
    <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, padding: spacing.md, gap: spacing.sm }}>
      {!first || !task || !info ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="checkmark-done" size={18} color={colors.green[600]} />
          <Text style={{ fontSize: 14, color: colors.gray[700] }}>Nothing to start here right now: the work is finished, scheduled or waiting.</Text>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.3, color: colors.gray[500] }}>
              {first.kind === 'task' ? 'DO THIS FIRST' : 'NOTHING CAN START YET. FIRST CLEAR THE WAY'}
            </Text>
            {!!info.step && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Step {info.step}</Text>}
          </View>
          <Pressable onPress={() => onDetails(task)} accessibilityRole="button" accessibilityLabel={`${task.title}. Why this order`} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: 10, opacity: hovered ? 0.8 : 1 })}>
            <StepBadge info={info} size={28} />
            <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>{task.title}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <IndicatorPill indicator={info.indicator} />
                {!!info.when && <Text style={{ fontSize: 12, color: ['overdue', 'immediate'].includes(info.urgency) ? colors.red[600] : colors.gray[600] }}>Due {formatDue(info.when.date)}{info.when.time ? ` at ${info.when.time}` : ''}</Text>}
              </View>
            </View>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
            <Ionicons name="arrow-forward-circle" size={16} color={colors.gray[800]} style={{ marginTop: 1 }} />
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: colors.gray[900] }}>{first.kind === 'unblock' ? first.action?.text : info.action}</Text>
          </View>
          {!!info.why?.length && (
            <Text style={{ fontSize: 13, color: colors.gray[700], lineHeight: 19 }}>
              <Text style={{ fontWeight: '600' }}>{first.kind === 'unblock' ? 'Why it matters: ' : 'Why now: '}</Text>{info.why.slice(0, 3).join('; ')}
            </Text>
          )}
          <Who info={{ ...info, title: task.title }} />
          {!!info.after?.text?.length && first.kind === 'task' && (
            <Text style={{ fontSize: 13, color: colors.gray[700], lineHeight: 19 }}>
              <Text style={{ fontWeight: '600' }}>When it is done: </Text>{info.after.text.slice(0, 2).join('; ')}
            </Text>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Button small icon="open-outline" label="Open task" onPress={() => onOpen(first.kind === 'unblock' && first.action?.todo_id ? { id: first.action.todo_id } : task)} />
            <Button small icon="information-circle-outline" label="Why this order" onPress={() => onDetails(task)} />
          </View>
        </>
      )}
      {!!parallel.length && (
        <View style={{ gap: 6, borderTopWidth: 1, borderColor: colors.gray[100], paddingTop: spacing.sm }}>
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>Can run at the same time, in this order:</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {parallel.map(({ task: t, info: i }) => (
              <Pressable
                key={t.id} onPress={() => onDetails(t)} accessibilityRole="button" accessibilityLabel={`${t.title}, ${i.indicator.label}. Why this order`}
                style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 320, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, borderRadius: radius.full, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.gray[100] : colors.white })}
              >
                <StepBadge info={{ ...i, step: i.rank }} size={20} />
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: colors.gray[800] }}>{t.title}</Text>
                {!!i.responsible?.name && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{firstName(i.responsible.name)}</Text>}
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * The full explanation of one card: what to do, why, who, whom to contact, when, what it blocks, what finishing it
 * opens up, its step and what runs alongside it. Reuses My work's PlanDetails for the shared part.
 */
export function ExecutionDetails({ task, info, plan, byId, onClose, onOpen, onOrder }) {
  const colors = useColors();
  if (!task || !info) return null;
  const alongside = info.step && info.actionable
    ? Object.values(plan.items).filter((o) => o.id !== info.id && o.step === info.step && o.actionable).slice(0, 6)
    : [];
  const open = (id) => { onClose(); onOpen({ id }); };
  const extra = [];
  if (info.carried) extra.push(`Carried forward${info.carried.streak > 1 ? ` ${info.carried.streak} days in a row` : ' from yesterday'}${info.carried.note ? `. Stopped at: ${info.carried.note}` : ''}${info.carried.next_step ? `. Next: ${info.carried.next_step}` : ''}`);
  if (info.continues) extra.push(`Stopped for today; goes on ${formatDue(info.continues.on)}${info.continues.note ? `. Stopped at: ${info.continues.note}` : ''}${info.continues.next_step ? `. Next: ${info.continues.next_step}` : ''}`);
  if (info.vendor) extra.push(`Vendor: ${info.vendor.who}${info.vendor.follow_up ? `, follow-up on ${formatDue(info.vendor.follow_up)}` : ''}${info.follow_up ? ' (follow-up is due)' : ''}`);
  return (
    <Modal open onClose={onClose} title="What to do and why" width={640}>
      <View style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <StepBadge info={info} size={28} />
          <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>{task.title}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <IndicatorPill indicator={info.indicator} />
              {!!info.step && <Text style={{ fontSize: 12, color: colors.gray[600] }}>Step {info.step}{info.step_end ? ` to ${info.step_end}` : ''}{info.rank ? ` · number ${info.rank} of what can be done now` : ''}</Text>}
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.gray[50] }}>
          <Ionicons name={info.actionable ? 'arrow-forward-circle' : 'information-circle'} size={16} color={colors.gray[800]} style={{ marginTop: 1 }} />
          <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: colors.gray[900] }}>{info.action}</Text>
        </View>
        {extra.map((x, i) => <Text key={i} style={{ fontSize: 13, color: colors.gray[700] }}>{x}</Text>)}
        {info.indicator.key === 'has_steps' || info.indicator.key === 'completed' ? (
          <Text style={{ fontSize: 13, color: colors.gray[700] }}>
            {info.indicator.key === 'completed' ? 'This one is finished.' : 'This is a work category: it is done through its steps, which have their own order on the chart.'}
          </Text>
        ) : (
          <PlanDetails item={{ ...task, plan: info }} showResponsible afterTitle="After it is finished" onOpen={open} onOrder={(it) => { onClose(); onOrder(it); }} onHandOver={() => open(task.id)} />
        )}
        {!!info.contact && (info.contact.phone || info.contact.email) && <ContactButtons whom={whomOf(info.contact)} subject={task.title} showLog={false} />}
        {!!alongside.length && (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.3, color: colors.gray[500] }}>CAN RUN AT THE SAME TIME (STEP {info.step})</Text>
            {alongside.map((o) => {
              const t = byId.get(o.id);
              return (
                <Pressable key={o.id} onPress={() => open(o.id)} accessibilityRole="button" accessibilityLabel={`Open ${t?.title || 'task'}`} style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: hovered ? 0.75 : 1 })}>
                  <IndicatorPill small indicator={o.indicator} />
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>{t?.title || `Task ${o.id}`}</Text>
                  {!!o.responsible?.name && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{firstName(o.responsible.name)}</Text>}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </Modal>
  );
}
