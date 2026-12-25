import { View, Text, Pressable, Linking } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { paletteHex, paletteInk } from '../board/model';
import { formatDue } from '../../utils/dates';
import { CATEGORY, URGENCY } from './model';
import { Button } from '../departments/parts';

const URGENT = { overdue: 'red', immediate: 'red', today: 'amber' };

export function CategoryChip({ category, small }) {
  const c = CATEGORY[category];
  if (!c) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: paletteHex(c.color), borderRadius: radius.sm, paddingHorizontal: small ? 6 : 8, paddingVertical: small ? 1 : 3 }}>
      <Ionicons name={c.icon} size={small ? 10 : 12} color={paletteInk(c.color)} />
      <Text numberOfLines={1} style={{ fontSize: small ? 11 : 12, color: paletteInk(c.color) }}>{c.label}</Text>
    </View>
  );
}

/** When it is due, coloured by urgency. */
export function WhenText({ item }) {
  const colors = useColors();
  const p = item.plan || {};
  const tone = URGENT[p.urgency];
  const color = tone === 'red' ? colors.red[600] : tone === 'amber' ? colors.amber[700] : colors.gray[700];
  const when = p.when;
  return (
    <View style={{ gap: 1 }}>
      <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: tone ? '600' : '400', color }}>{URGENCY[p.urgency] || 'Later'}</Text>
      {!!when && <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[600] }}>{formatDue(when.date)}{when.time ? ` ${when.time}` : ''}{when.deadline ? ' (deadline)' : ''}</Text>}
    </View>
  );
}

function Block({ title, icon, children }) {
  const colors = useColors();
  return (
    <View style={{ flexGrow: 1, flexBasis: 220, minWidth: 0, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Ionicons name={icon} size={13} color={colors.gray[500]} />
        <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.3, color: colors.gray[500] }}>{title.toUpperCase()}</Text>
      </View>
      {children}
    </View>
  );
}

function Line({ children, tone, onPress, label }) {
  const colors = useColors();
  const color = tone === 'red' ? colors.red[600] : tone === 'link' ? BRAND : colors.gray[800];
  const body = <Text style={{ fontSize: 13, color, lineHeight: 18 }}>{children}</Text>;
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ hovered }) => ({ opacity: hovered ? 0.75 : 1, alignSelf: 'flex-start' })}>
      {body}
    </Pressable>
  );
}

/**
 * Everything a recommended task needs to be acted on: why now (or what to do instead when it cannot start), who is
 * responsible, whom to contact, when it is due, what it blocks and what finishing it sets off.
 */
export function PlanDetails({ item, onOpen, onOrder, onHandOver, showResponsible, afterTitle = 'After you finish' }) {
  const colors = useColors();
  const p = item.plan || {};
  const waiting = p.readiness === 'blocked' || p.readiness === 'scheduled';
  const contact = p.contact;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        {waiting ? (
          <Block title={p.readiness === 'scheduled' ? 'Not yet' : 'Do this instead'} icon="git-branch-outline">
            {(p.actions || []).map((a, i) => (
              <Line
                key={i} tone={a.todo_id ? 'link' : undefined}
                onPress={a.todo_id ? () => onOpen(a.todo_id) : a.kind === 'clear' || a.kind === 'resume' ? () => onOpen(item.id) : undefined}
                label={a.text}
              >
                {a.text}
              </Line>
            ))}
            {!!p.why?.length && <Text style={{ fontSize: 12, color: colors.gray[600] }}>Matters because: {p.why.join('; ')}</Text>}
          </Block>
        ) : (
          <Block title="Why now" icon="bulb-outline">
            {(p.why || []).map((w, i) => <Line key={i}>{w}</Line>)}
          </Block>
        )}
        <Block title="Who" icon="person-outline">
          {(showResponsible || !p.responsible) && <Line>Responsible: {p.responsible?.name || 'Nobody yet'}</Line>}
          {contact ? (
            <>
              <Line>Contact: {contact.name}{contact.vendor && contact.vendor !== contact.name ? ` (${contact.vendor})` : ''} · {contact.role}</Line>
              {!!contact.phone && <Line tone="link" onPress={() => Linking.openURL(`tel:${contact.phone.replace(/[^+0-9]/g, '')}`)} label={`Call ${contact.name}`}>Call {contact.phone}</Line>}
              {!!contact.email && <Line tone="link" onPress={() => Linking.openURL(`mailto:${contact.email}`)} label={`Email ${contact.name}`}>{contact.email}</Line>}
            </>
          ) : <Line>Contact: nobody named</Line>}
        </Block>
        <Block title="When" icon="calendar-outline">
          <Line tone={['overdue', 'immediate'].includes(p.urgency) ? 'red' : undefined}>
            {p.when ? `${formatDue(p.when.date)}${p.when.time ? ` at ${p.when.time}` : ''}${p.when.deadline ? ' (deadline)' : ''}` : 'No date'} · {URGENCY[p.urgency]}
          </Line>
        </Block>
        <Block title="It blocks" icon="lock-closed-outline">
          {p.blocking?.length ? p.blocking.map((b) => (
            <Line key={b.id} tone="link" onPress={() => onOpen(b.id)} label={`Open ${b.title}`}>
              {b.title}{b.priority === 1 ? ' (critical)' : b.priority === 2 ? ' (high)' : ''}{b.owner ? ` · ${b.owner}` : ''}
            </Line>
          )) : <Line>Nothing</Line>}
        </Block>
        <Block title={afterTitle} icon="arrow-forward-circle-outline">
          {(p.after?.text || []).map((t, i) => <Line key={i}>{t}</Line>)}
        </Block>
      </View>
      {!!p.override && (
        <Text style={{ fontSize: 12, color: colors.purple?.[700] || colors.gray[700] }}>
          Order changed by {p.override.by_name || 'a manager'}: {p.override.reason}
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Button small icon="open-outline" label="Open task" onPress={() => onOpen(item.id)} />
        {p.can_override && <Button small icon="swap-vertical" label="Change order" onPress={() => onOrder(item)} />}
        {p.category === 'delegate' && item.permissions?.can_hand_over && <Button small icon="people-outline" label="Hand over" onPress={() => onHandOver(item)} />}
      </View>
    </View>
  );
}

/**
 * One task of the plan: its place in the order (or a lock when it cannot start), the tick, the title with the first
 * reason, category, importance, urgency and status. The chevron opens PlanDetails under it.
 */
export default function PlanRow({ item, ctl, open, onToggle, onOpen, onOrder, onHandOver, phone, showResponsible }) {
  const colors = useColors();
  const p = item.plan || {};
  const waiting = p.readiness !== 'ready';
  const lead = waiting ? (p.actions?.[0]?.text || p.why?.[0]) : p.why?.[0];
  const place = (
    <View style={{ width: 26, alignItems: 'center' }}>
      {p.rank ? <Text style={{ fontSize: 12, fontWeight: '700', color: p.rank === 1 ? BRAND : colors.gray[500] }}>{p.rank}</Text>
        : <Ionicons name={p.readiness === 'scheduled' ? 'time-outline' : 'lock-closed'} size={13} color={colors.gray[400]} />}
    </View>
  );
  const chips = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
      <CategoryChip category={p.category} small={phone} />
      <View style={{ minWidth: phone ? 0 : 64 }}>{ctl.priorityCell(item)}</View>
      <View style={{ minWidth: phone ? 0 : 84 }}><WhenText item={item} /></View>
      <View style={{ minWidth: phone ? 0 : 104 }}>{ctl.statusCell(item)}</View>
    </View>
  );
  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.gray[200] }}>
      <View style={{ flexDirection: 'row', alignItems: phone ? 'flex-start' : 'center', gap: spacing.sm, paddingVertical: 10, paddingHorizontal: spacing.sm }}>
        {place}
        <View style={{ paddingTop: phone ? 2 : 0 }}>{ctl.tick(item)}</View>
        <Pressable onPress={() => onOpen(item.id)} accessibilityRole="button" accessibilityLabel={`Open ${item.title}`} style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text numberOfLines={phone ? 3 : 1} style={{ fontSize: 15, color: colors.gray[900] }}>{item.title}</Text>
          <Text numberOfLines={phone ? 2 : 1} style={{ fontSize: 12, color: waiting && p.readiness === 'blocked' ? colors.red[600] : colors.gray[600] }}>
            {[item.business_name || 'Personal', showResponsible && p.responsible ? p.responsible.name : null, lead].filter(Boolean).join(' · ')}
          </Text>
          {phone && <View style={{ marginTop: 4 }}>{chips}</View>}
        </Pressable>
        {!phone && chips}
        <Pressable
          onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
          accessibilityLabel={`${open ? 'Hide' : 'Show'} why and what next for ${item.title}`}
          style={({ hovered }) => ({ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
        >
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.gray[600]} />
        </Pressable>
      </View>
      {open && (
        <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingLeft: phone ? spacing.md : 26 + 20 + spacing.sm * 3 }}>
          <PlanDetails item={item} onOpen={onOpen} onOrder={onOrder} onHandOver={onHandOver} showResponsible={showResponsible} />
        </View>
      )}
    </View>
  );
}
