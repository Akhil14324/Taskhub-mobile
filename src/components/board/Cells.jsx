import { createContext, memo, useContext, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { progressOf } from '../../utils/progress';
import { formatDuration } from '../../utils/todoMeta';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize, PALETTE, PALETTE_NAMES, BRAND } from '../../theme/theme';
import { Avatar, PRIORITY } from '../kit';
import { formatDue, formatTime, daysFromToday, timeAgo } from '../../utils/dates';
import useLoad, { loadText } from '../../hooks/useLoad';
import {
  cellValue, statusLabelOf, paletteHex, paletteInk, formatNumber, canEditColumn, departmentTone, NO_DEPARTMENT, enteredDay, enteredLabel, enteredTime, finishedDay, finishedTime, ownerIdsOf,
} from './model';

/**
 * What a board's cells may need besides their own value: titles of linked items (Connect boards), the files of
 * Files cells, who is looking (votes) and whether AI is set up. Provided by BoardScreen.
 */
export const BoardMeta = createContext({ linked: {}, attachments: {}, mirrors: {}, meId: null, aiEnabled: false });

function clockIn(zone) {
  try {
    return new Intl.DateTimeFormat('en-IN', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date());
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------------------------------
// Display: what a cell looks like in the table (desktop) and on a card (phone).
// ---------------------------------------------------------------------------------------------------

const Empty = () => null;

/** A department's name as a small colour-coded label; "Unassigned" (grey) when the task has none. */
export function DepartmentBadge({ name, compact }) {
  const tone = departmentTone(name);
  return (
    <View accessibilityLabel={`Department: ${name || NO_DEPARTMENT}`} style={{ alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: compact ? 7 : 9, paddingVertical: 2, borderRadius: 10, backgroundColor: tone.bg }}>
      <Text numberOfLines={1} style={{ fontSize: compact ? 11 : 12, fontWeight: '600', color: tone.ink }}>{name || NO_DEPARTMENT}</Text>
    </View>
  );
}

/** Set by `<CellView full>` (the task window): values wrap and are listed whole instead of being cut to one line. */
const Full = createContext(false);

function StatusPill({ label, compact }) {
  const full = useContext(Full);
  if (!label) return <View style={{ flex: 1 }} />;
  return (
    <View style={{
      flex: compact ? 0 : 1, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center',
      backgroundColor: paletteHex(label.color), paddingHorizontal: spacing.sm, borderRadius: compact ? radius.md : 0,
      minHeight: compact ? 24 : undefined,
    }}
    >
      <Text numberOfLines={full ? undefined : 1} style={{ color: paletteInk(label.color), fontSize: 13, fontWeight: '500' }}>{label.label}</Text>
    </View>
  );
}

function People({ ids, item, people, size = 26 }) {
  const colors = useColors();
  const full = useContext(Full);
  const max = full ? Infinity : 3;
  const list = (ids || []).map((id) => (item.owners || []).find((o) => o.id === id) || people.find((p) => p.id === id) || (item.members || []).find((m) => m.id === id) || (id === item.assignee_id ? { id, name: item.assignee_name, profile_picture: item.assignee_picture } : null)).filter(Boolean);
  if (!list.length) return <Ionicons name="person-circle-outline" size={size} color="#c3c6d4" />;
  return (
    <View style={{ flexDirection: 'row', flexWrap: full ? 'wrap' : 'nowrap', justifyContent: 'center', maxWidth: '100%' }}>
      {list.slice(0, max).map((p, i) => (
        <View key={p.id} accessibilityLabel={p.name} dataSet={{ tip: p.name }} style={{ marginLeft: i ? -7 : 0, borderRadius: size, borderWidth: list.length > 1 ? 2 : 0, borderColor: colors.white }}><Avatar name={p.name} uri={p.profile_picture} size={size} /></View>
      ))}
      {list.length > max && <Text style={{ marginLeft: 4, fontSize: 12, alignSelf: 'center' }}>+{list.length - 3}</Text>}
    </View>
  );
}

function DateText({ ymd, time, done }) {
  const colors = useColors();
  const full = useContext(Full);
  if (!ymd) return <Empty />;
  const diff = daysFromToday(ymd);
  const late = !done && diff < 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {done ? <Ionicons name="checkmark" size={14} color={colors.green[600]} />
        : late ? <Ionicons name="alert-circle" size={13} color={colors.red[600]} />
          : <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.gray[500] }} />}
      <Text numberOfLines={full ? undefined : 1} style={{ flexShrink: 1, fontSize: 13, color: late ? colors.red[600] : done ? colors.gray[400] : colors.gray[800], textDecorationLine: done ? 'line-through' : 'none' }}>
        {formatDue(ymd)}{time ? ` ${time}` : ''}
      </Text>
    </View>
  );
}

function Chips({ chips }) {
  const full = useContext(Full);
  return (
    <View style={{ flexDirection: 'row', gap: 4, overflow: 'hidden', flexWrap: full ? 'wrap' : 'nowrap', justifyContent: full ? 'center' : 'flex-start', maxWidth: '100%' }}>
      {chips.map((c) => (
        <View key={c.key} style={{ backgroundColor: c.color ? paletteHex(c.color) : '#e1e4ee', borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text numberOfLines={full ? undefined : 1} style={{ fontSize: 12, color: c.color ? paletteInk(c.color) : '#323338' }}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * A mirror cell drawn like the column it mirrors: a status as its coloured label (one linked task fills the
 * cell, several share it), dates as dates, people as faces, ticks, stars and numbers as themselves.
 */
function MirrorValue({ values, look, compact }) {
  const colors = useColors();
  const full = useContext(Full);
  const lines = full ? undefined : 1;
  const few = (list, n) => (full ? list : list.slice(0, n));
  const kind = look?.kind;
  const text = { fontSize: 13, color: colors.gray[800] };
  if (kind === 'status') {
    const labels = few(values, 4).map((x) => ({ label: String(x), color: look.colors?.[x] || 'grey' }));
    if (labels.length === 1) return <StatusPill compact={compact} label={labels[0]} />;
    if (compact) return <Chips chips={labels.map((l, i) => ({ key: `${i}`, ...l }))} />;
    return (
      <View style={{ flex: 1, alignSelf: 'stretch', flexDirection: 'row' }}>
        {labels.map((l, i) => (
          <View key={i} accessibilityLabel={l.label} dataSet={{ tip: l.label }} style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: paletteHex(l.color), paddingHorizontal: 4 }}>
            <Text numberOfLines={lines} style={{ color: paletteInk(l.color), fontSize: 12, fontWeight: '500' }}>{l.label}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (kind === 'dropdown' || kind === 'tags' || look?.system_key === 'labels') {
    const parts = values.flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean);
    return <Chips chips={few([...new Set(parts)], 3).map((x) => ({ key: x, label: x, color: look.colors?.[x] }))} />;
  }
  if (kind === 'date' && /^\d{4}-\d{2}-\d{2}/.test(String(values[0]))) {
    return values.length === 1
      ? <DateText ymd={String(values[0]).slice(0, 10)} />
      : <Text numberOfLines={lines} style={text}>{few(values, 3).map((x) => formatDue(String(x).slice(0, 10))).join(', ')}</Text>;
  }
  if (kind === 'person') {
    const names = [...new Set(values.flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean))];
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {few(names, 3).map((n, i) => <View key={n} style={{ marginLeft: i ? -8 : 0 }} accessibilityLabel={n} dataSet={{ tip: n }}><Avatar name={n} size={26} /></View>)}
        {names.length === 1 && !compact && <Text numberOfLines={lines} style={[text, { marginLeft: 6, flexShrink: 1 }]}>{names[0]}</Text>}
        {!full && names.length > 3 && <Text style={{ marginLeft: 4, fontSize: 12, color: colors.gray[600] }}>+{names.length - 3}</Text>}
      </View>
    );
  }
  if (kind === 'checkbox') {
    const on = values.filter((x) => x === true).length;
    return values.length === 1
      ? <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={on ? colors.green[600] : colors.gray[400]} />
      : <Text style={text}>{on} of {values.length}</Text>;
  }
  if (kind === 'rating' && values.length === 1) return <Stars value={Number(values[0]) || 0} max={look.max || 5} />;
  if (kind === 'numbers' || kind === 'rating' || kind === 'progress') {
    const nums = values.map(Number).filter((n) => Number.isFinite(n));
    if (nums.length === values.length) {
      const sum = nums.reduce((a, b) => a + b, 0);
      return <Text numberOfLines={lines} style={[text, { textAlign: 'right', alignSelf: 'stretch' }]}>{look.unit === 'min' && sum >= 1 ? formatDuration(sum) : formatNumber(sum, { unit: look.unit })}{kind === 'progress' ? '%' : ''}</Text>;
    }
  }
  return <Chips chips={few(values, 3).map((x, i) => ({ key: `${i}`, label: String(x) }))} />;
}

function Stars({ value, max = 5, onSet }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }}>
      {Array.from({ length: max }, (_, i) => (
        <Pressable key={i} disabled={!onSet} onPress={() => onSet?.(value === i + 1 ? null : i + 1)} hitSlop={2} accessibilityLabel={`${i + 1} stars`}>
          <Ionicons name={i < (value || 0) ? 'star' : 'star-outline'} size={15} color={i < (value || 0) ? '#ffcb00' : '#c3c6d4'} />
        </Pressable>
      ))}
    </View>
  );
}

function CellValue({ item, column, values, people, compact, onToggle }) {
  const colors = useColors();
  const full = useContext(Full);
  const lines = full ? undefined : 1;
  const few = (list, n) => (full ? list : list.slice(0, n));
  const meta = useContext(BoardMeta);
  const v = cellValue(item, column, values);
  const s = column.settings || {};
  const key = column.system_key;

  // A task with no department still says so.
  if (column.kind === 'department') return <DepartmentBadge name={item.department_name} compact={compact} />;
  // Columns that fill themselves or hold references.
  if (column.kind === 'formula') {
    if (v && typeof v === 'object' && v.error) {
      return <View accessibilityLabel={v.error} dataSet={{ tip: v.error }}><Ionicons name="warning-outline" size={15} color={colors.amber[600]} /></View>;
    }
    if (v === null || v === undefined || v === '') return <Empty />;
    return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800], textAlign: typeof v === 'number' ? 'right' : 'left', alignSelf: 'stretch' }}>{typeof v === 'number' ? formatNumber(v, s) : String(v)}</Text>;
  }
  if (column.kind === 'mirror') {
    if (!Array.isArray(v) || !v.length) return <Empty />;
    return <MirrorValue values={v} look={meta.mirrors?.[column.id]} compact={compact} />;
  }
  if (column.kind === 'board_relation') {
    const titles = (v || []).map((id) => meta.linked?.[id]).filter(Boolean);
    return titles.length ? <Chips chips={few(titles, 2).map((t) => ({ key: String(t.id), label: t.title }))} /> : <Empty />;
  }
  if (column.kind === 'vote') {
    const mine = (v || []).includes(meta.meId);
    return (
      <Pressable onPress={onToggle && (() => onToggle(!mine))} disabled={!onToggle} accessibilityLabel={mine ? 'Take back your vote' : 'Vote'} hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name={mine ? 'thumbs-up' : 'thumbs-up-outline'} size={15} color={mine ? colors.brand[600] : colors.gray[500]} />
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>{(v || []).length || ''}</Text>
      </Pressable>
    );
  }
  if (column.kind === 'files') {
    const files = (v || []).map((id) => meta.attachments?.[id]).filter(Boolean);
    if (!files.length) return <Empty />;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
        <Ionicons name="attach" size={15} color={colors.gray[600]} />
        <Text numberOfLines={lines} style={{ fontSize: 12, color: colors.gray[700], flexShrink: 1 }}>{full ? files.map((f) => f.filename).join('\n') : files.length === 1 ? files[0].filename : `${files.length} files`}</Text>
      </View>
    );
  }
  if (column.kind === 'world_clock') {
    const zone = v || s.timezone;
    return zone ? <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800] }}>{clockIn(zone)} <Text style={{ color: colors.gray[500], fontSize: 11 }}>{String(zone).split('/').pop().replace('_', ' ')}</Text></Text> : <Empty />;
  }
  if (column.kind === 'ai') {
    return v ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'stretch' }}>
        <Ionicons name="sparkles-outline" size={12} color={colors.purple[600]} />
        <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[700], flex: 1 }}>{String(v)}</Text>
      </View>
    ) : <Empty />;
  }
  if (column.kind === 'approval') {
    const state = item.status === 'in_review' ? ['Waiting', 'orange'] : item.approved_at ? ['Approved', 'green'] : null;
    return state ? <StatusPill compact label={{ label: state[0], color: state[1] }} /> : <Empty />;
  }
  if (column.kind === 'item_type') {
    const t = { task: ['Task', 'checkbox-outline'], feature: ['Feature', 'star-outline'], bug: ['Bug', 'bug-outline'] }[item.item_type];
    return t ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name={t[1]} size={13} color={colors.gray[600]} /><Text style={{ fontSize: 13, color: colors.gray[800] }}>{t[0]}</Text></View> : <Empty />;
  }
  if (column.kind === 'time_tracking') {
    return <Ionicons name="stopwatch-outline" size={15} color={colors.gray[500]} />;
  }

  if (column.kind === 'status') return <StatusPill compact={compact} label={statusLabelOf(item, column, values)} />;
  if (column.kind === 'person') return <People ids={key ? ownerIdsOf(item) : v} item={item} people={people} size={compact ? 22 : 26} />;
  if (column.kind === 'date') {
    if (key) return <DateText ymd={v} time={key === 'date' ? item.due_time : null} done={item.is_done} />;
    return v ? <DateText ymd={v.date} time={v.time} /> : <Empty />;
  }
  if (column.kind === 'timeline') {
    const [start, end] = key ? v : v ? [v.start, v.end] : [null, null];
    if (!start && !end) return <Empty />;
    // The clock times of a built-in timeline ("5:00 PM - 6:00 PM", each day of it) follow the dates.
    const from = key && item.due_time ? String(item.due_time).slice(0, 5) : null;
    const mins = from && item.duration_minutes ? Number(from.slice(0, 2)) * 60 + Number(from.slice(3, 5)) + item.duration_minutes : null;
    const to = mins !== null ? `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` : null;
    const clock = from ? `  ${formatTime(from)}${to ? ` - ${formatTime(to)}` : ''}` : '';
    const dates = start && end && start === end ? formatDue(start) : `${start ? formatDue(start) : '…'} – ${end ? formatDue(end) : '…'}`;
    return (
      <View style={{ backgroundColor: BRAND, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 }}>
        <Text numberOfLines={lines} style={{ color: '#fff', fontSize: 12 }}>{dates}{clock}</Text>
      </View>
    );
  }
  if (column.kind === 'priority') {
    const p = v ? PRIORITY[v] : null;
    if (!p || v === 4) return <Empty />;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Ionicons name="flag" size={13} color={p.color} />
        <Text style={{ fontSize: 13, color: colors.gray[800] }}>{['', 'Urgent', 'High', 'Normal'][v]}</Text>
      </View>
    );
  }
  if (column.kind === 'progress') {
    // The number typed in the cell, else how many of the task's sub-tasks are done.
    const typed = v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
    const subs = typed === null ? progressOf(item, meta.items || []) : null;
    const pct = typed !== null ? typed : subs ? subs.pct : null;
    if (pct !== null) {
      const clamped = Math.max(0, Math.min(100, pct));
      const full = clamped >= 100;
      return (
        <View
          accessibilityLabel={`${Math.round(clamped)}% done${subs ? `, ${subs.done} of ${subs.total} sub-tasks` : ''}`}
          dataSet={subs ? { tip: `${subs.done} of ${subs.total} sub-tasks done` } : undefined}
          style={{ flex: 1, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center', backgroundColor: colors.gray[100], overflow: 'hidden' }}
        >
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${clamped}%`, backgroundColor: full ? colors.green[200] : colors.brand[200] }} />
          <Text numberOfLines={lines} style={{ fontSize: 12, fontWeight: '600', color: colors.gray[900] }}>{Math.round(clamped)}%</Text>
        </View>
      );
    }
  }
  if (v === null || v === undefined || v === '') {
    if (column.kind === 'checkbox') return <CheckBox checked={false} onPress={onToggle && (() => onToggle(true))} />;
    if (column.kind === 'rating') return <Stars value={0} max={s.max || 5} onSet={onToggle} />;
    if (key === 'item_id') return <Text style={{ fontSize: 12, color: colors.gray[500] }}>#{item.id}</Text>;
    return <Empty />;
  }
  switch (column.kind) {
    case 'dropdown':
      return <Chips chips={(v || []).map((id) => { const o = (s.options || []).find((x) => x.id === id); return o ? { key: id, label: o.label, color: o.color } : null; }).filter(Boolean)} />;
    case 'tags':
      return <Chips chips={(v || []).map((t) => ({ key: t, label: t }))} />;
    case 'numbers':
      return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800], textAlign: 'right', alignSelf: 'stretch' }}>{formatNumber(v, s)}</Text>;
    case 'checkbox':
      return <CheckBox checked onPress={onToggle && (() => onToggle(null))} />;
    case 'rating':
      return <Stars value={v} max={s.max || 5} onSet={onToggle} />;
    case 'progress':
      return (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.gray[200], overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, v)}%`, height: 8, backgroundColor: v >= 100 ? '#00c875' : BRAND }} />
          </View>
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>{v}%</Text>
        </View>
      );
    case 'link':
      return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.brand[600], textDecorationLine: 'underline' }}>{v.text || v.url}</Text>;
    case 'email':
    case 'phone':
      return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.brand[600] }}>{v}</Text>;
    case 'color':
      return <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: paletteHex(v) }} />;
    case 'location':
      return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800] }}>{v.address}</Text>;
    case 'creation_log':
    case 'last_updated':
      return <Text numberOfLines={lines} style={{ fontSize: 12, color: colors.gray[600] }}>{timeAgo(v)}{key === 'created' && item.created_by_name ? ` · ${item.created_by_name}` : ''}</Text>;
    case 'department':
      return <DepartmentBadge name={item.department_name} compact={compact} />;
    case 'assigned_by': {
      if (!item.assigned_by_id) return <Empty />;
      const me = item.assigned_by_id === meta.meId;
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Avatar name={item.assigned_by_name || '?'} size={22} />
          <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800], flexShrink: 1 }}>{me ? 'You' : item.assigned_by_name}</Text>
        </View>
      );
    }
    case 'finished_date': {
      const day = finishedDay(item);
      return day ? <Text numberOfLines={lines} style={{ fontSize: 12, color: colors.gray[600] }}>{enteredLabel(day)}, {finishedTime(item)}</Text> : <Empty />;
    }
    case 'entered_date': {
      const day = enteredDay(item);
      return day ? <Text numberOfLines={lines} style={{ fontSize: 12, color: colors.gray[600] }}>{enteredLabel(day)}, {enteredTime(item)}</Text> : <Empty />;
    }
    case 'auto_number':
      return <Text style={{ fontSize: 12, color: colors.gray[500] }}>#{v}</Text>;
    case 'dependency':
      return Array.isArray(v) && v.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'stretch', paddingHorizontal: 2 }}>
          <Ionicons name={v[0].person ? 'person-outline' : 'return-down-forward-outline'} size={13} color={colors.gray[500]} />
          <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800], flex: 1 }}>{full ? v.map((d) => d.title).join('\n') : v[0].title}</Text>
          {!full && v.length > 1 && <Text style={{ fontSize: 11, color: colors.gray[500] }}>+{v.length - 1}</Text>}
        </View>
      ) : <Empty />;
    case 'sprint':
      return <Text numberOfLines={lines} style={{ fontSize: 13 }}>{item.sprint_name || ''}</Text>;
    case 'long_text':
      return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[700] }}>{full ? String(v) : String(v).split('\n')[0]}</Text>;
    default:
      return <Text numberOfLines={lines} style={{ fontSize: 13, color: colors.gray[800] }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</Text>;
  }
}

/**
 * The inside of one cell. `onToggle(value)` is for cells that change in place (checkbox, rating); everything
 * else opens an editor through the row. `full` shows the whole value (the task window).
 */
export const CellView = memo(function CellView({ full, ...props }) {
  return <Full.Provider value={!!full}><CellValue {...props} /></Full.Provider>;
});

function CheckBox({ checked, onPress }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="checkbox" accessibilityState={{ checked }} hitSlop={6}>
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={18} color={checked ? '#00c875' : '#c3c6d4'} />
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------------
// Editors: what opens in the popover. `onDone(value)` saves, `onClose()` cancels.
// ---------------------------------------------------------------------------------------------------

export function Row({ icon, label, active, onPress, color, right }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ hovered }) => ({
        flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, paddingHorizontal: spacing.sm,
        borderRadius: radius.md, backgroundColor: active ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent',
      })}
    >
      {icon}
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: color || colors.gray[800] }}>{label}</Text>
      {right}
      {active && <Ionicons name="checkmark" size={16} color={colors.brand[600]} />}
    </Pressable>
  );
}

export function SearchBox({ value, onChange, placeholder }) {
  const colors = useColors();
  return (
    <TextInput
      autoFocus
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.gray[400]}
      style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 7, fontSize: 14, color: colors.gray[900], marginBottom: spacing.xs, outlineStyle: 'none' }}
    />
  );
}

export function StatusEditor({ item, column, values, canManage, onPick, onEditLabels }) {
  const colors = useColors();
  const current = statusLabelOf(item, column, values);
  return (
    <View style={{ gap: 6 }}>
      {(column.labels || []).map((l) => (
        <Pressable
          key={l.id}
          onPress={() => onPick(l)}
          accessibilityLabel={l.label}
          style={({ hovered }) => ({ backgroundColor: paletteHex(l.color), borderRadius: radius.md, paddingVertical: 8, alignItems: 'center', opacity: hovered ? 0.85 : 1, borderWidth: current?.id === l.id ? 2 : 0, borderColor: colors.gray[800] })}
        >
          <Text style={{ color: paletteInk(l.color), fontSize: 14, fontWeight: '500' }}>{l.label}</Text>
        </Pressable>
      ))}
      {!column.system_key && current && (
        <Row icon={<Ionicons name="close-circle-outline" size={16} color={colors.gray[500]} />} label="Clear" onPress={() => onPick(null)} />
      )}
      {canManage && (
        <Row icon={<Ionicons name="create-outline" size={16} color={colors.gray[500]} />} label="Edit labels" onPress={onEditLabels} />
      )}
    </View>
  );
}

/** Rename, recolour, add and remove a status column's labels. */
export function LabelsEditor({ column, onUpdate, onAdd, onRemove, onBack }) {
  const colors = useColors();
  const [adding, setAdding] = useState('');
  const [stage, setStage] = useState('todo');
  const [palette, setPalette] = useState(null);
  const STAGES = [['todo', 'Not started'], ['in_progress', 'Working'], ['blocked', 'Stuck'], ['in_review', 'Pending review'], ['on_hold', 'On hold'], ['done', 'Done']];
  return (
    <View style={{ gap: 6 }}>
      <Row icon={<Ionicons name="chevron-back" size={16} color={colors.gray[500]} />} label="Labels" onPress={onBack} />
      {(column.labels || []).map((l) => (
        <View key={l.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable onPress={() => setPalette(palette === l.id ? null : l.id)} accessibilityLabel="Colour" style={{ width: 22, height: 22, borderRadius: 4, backgroundColor: paletteHex(l.color) }} />
            <TextInput
              defaultValue={l.label}
              onEndEditing={(e) => { const t = e.nativeEvent.text.trim(); if (t && t !== l.label) onUpdate(l, { label: t }); }}
              onSubmitEditing={(e) => { const t = e.nativeEvent.text.trim(); if (t && t !== l.label) onUpdate(l, { label: t }); }}
              style={{ flex: 1, fontSize: 14, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 4, borderWidth: 1, borderColor: colors.gray[200], color: colors.gray[900], outlineStyle: 'none' }}
            />
            {column.system_key === 'status' && <Text style={{ fontSize: 11, color: colors.gray[500], width: 64 }} numberOfLines={1}>{(STAGES.find((s) => s[0] === l.maps_to) || [])[1]}</Text>}
            <Pressable onPress={() => onRemove(l)} accessibilityLabel="Remove label" hitSlop={6}><Ionicons name="trash-outline" size={15} color={colors.gray[500]} /></Pressable>
          </View>
          {palette === l.id && <PaletteGrid value={l.color} onPick={(c) => { setPalette(null); onUpdate(l, { color: c }); }} />}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4 }}>
        <TextInput
          value={adding}
          onChangeText={setAdding}
          placeholder="New label"
          placeholderTextColor={colors.gray[400]}
          onSubmitEditing={() => { if (adding.trim()) { onAdd({ label: adding.trim(), color: 'grey', maps_to: stage }); setAdding(''); } }}
          style={{ flex: 1, fontSize: 14, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 4, borderWidth: 1, borderColor: colors.gray[300], color: colors.gray[900], outlineStyle: 'none' }}
        />
      </View>
      {column.system_key === 'status' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {STAGES.map(([k, l]) => (
            <Pressable key={k} onPress={() => setStage(k)} style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, backgroundColor: stage === k ? colors.brand[100] : colors.gray[100] }}>
              <Text style={{ fontSize: 11, color: colors.gray[700] }}>{l}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function PaletteGrid({ value, onPick }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 6 }}>
      {PALETTE_NAMES.map((name) => (
        <Pressable key={name} onPress={() => onPick(name)} accessibilityLabel={name.replace('_', ' ')}
          style={{ width: 24, height: 24, borderRadius: 4, backgroundColor: PALETTE[name].hex, borderWidth: value === name ? 2 : 0, borderColor: '#323338' }}
        />
      ))}
    </View>
  );
}

const NEXT_COLORS = ['blue', 'green', 'orange', 'purple', 'red', 'aquamarine', 'pink', 'yellow'];

/**
 * Edit a dropdown's options in place: rename, recolour, remove, add. Controlled (`options` in, `onChange(options)`
 * out) so the "new column" form, the column settings and the cell's "Edit options" all share it.
 */
export function OptionsListEditor({ options, onChange, autoFocusNew }) {
  const colors = useColors();
  const [adding, setAdding] = useState('');
  const [palette, setPalette] = useState(null);
  const patch = (id, p) => onChange(options.map((o) => (o.id === id ? { ...o, ...p } : o)));
  const add = () => {
    const label = adding.trim();
    if (!label) return;
    const id = `o${Date.now().toString(36)}${options.length}`;
    onChange([...options, { id, label, color: NEXT_COLORS[options.length % NEXT_COLORS.length] }]);
    setAdding('');
  };
  const box = { fontSize: 14, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 4, borderWidth: 1, color: colors.gray[900], outlineStyle: 'none' };
  return (
    <View style={{ gap: 6 }}>
      {options.map((o) => (
        <View key={o.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable onPress={() => setPalette(palette === o.id ? null : o.id)} accessibilityLabel="Colour" style={{ width: 22, height: 22, borderRadius: 4, backgroundColor: paletteHex(o.color) }} />
            <TextInput
              defaultValue={o.label}
              onChangeText={(t) => patch(o.id, { label: t })}
              placeholder="Option"
              placeholderTextColor={colors.gray[400]}
              style={{ ...box, flex: 1, minWidth: 0, borderColor: colors.gray[200] }}
            />
            <Pressable onPress={() => onChange(options.filter((x) => x.id !== o.id))} accessibilityLabel="Remove option" hitSlop={6}>
              <Ionicons name="trash-outline" size={15} color={colors.gray[500]} />
            </Pressable>
          </View>
          {palette === o.id && <PaletteGrid value={o.color} onPick={(c) => { setPalette(null); patch(o.id, { color: c }); }} />}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <TextInput
          autoFocus={autoFocusNew}
          value={adding}
          onChangeText={setAdding}
          placeholder="Add an option, then Enter"
          placeholderTextColor={colors.gray[400]}
          onSubmitEditing={add}
          style={{ ...box, flex: 1, minWidth: 0, borderColor: colors.gray[300] }}
        />
        <Pressable onPress={add} accessibilityLabel="Add option" hitSlop={6}><Ionicons name="add-circle" size={22} color={colors.brand[600]} /></Pressable>
      </View>
    </View>
  );
}

export function PersonEditor({ selected, multiple, candidates, onDone, onToggle }) {
  const colors = useColors();
  const [q, setQ] = useState('');
  const [pickedLocal, setPicked] = useState(selected || []);
  // With `onToggle` the editor is live: every tick is saved at once, the list stays open, and what is ticked is
  // whatever the caller says is selected (the task itself, already updated), so a tick never waits for the server.
  const live = !!onToggle;
  const picked = live ? (selected || []) : pickedLocal;
  const load = useLoad();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return candidates.filter((p) => !s || p.name?.toLowerCase().includes(s) || p.username?.toLowerCase().includes(s)).slice(0, 40);
  }, [q, candidates]);
  const choose = (id) => {
    if (live) { onToggle(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]); return; }
    if (!multiple) { onDone(id === picked[0] ? null : id); return; }
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  return (
    <View>
      <SearchBox value={q} onChange={setQ} placeholder="Search names" />
      <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled">
        {list.map((p) => (
          <Row key={p.id} active={picked.includes(p.id)} onPress={() => choose(p.id)} label={p.name}
            icon={<Avatar name={p.name} uri={p.profile_picture} size={22} />}
            right={<Text numberOfLines={1} style={{ fontSize: 12, color: load[p.id]?.late ? colors.red[600] : colors.gray[500] }}>{loadText(load[p.id])}</Text>}
          />
        ))}
        {!list.length && <Text style={{ padding: spacing.sm, color: colors.gray[500] }}>Nobody matches.</Text>}
      </ScrollView>
      {(multiple || live) && (
        <Pressable onPress={() => (live ? onDone() : onDone(picked.length ? picked : null))} style={{ marginTop: 6, backgroundColor: BRAND, borderRadius: radius.md, paddingVertical: 8, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Done</Text>
        </Pressable>
      )}
    </View>
  );
}

export function OptionsEditor({ column, selected, onDone, onAddOption, onEditOptions }) {
  const colors = useColors();
  const opts = column.settings?.options || [];
  const multiple = !!column.settings?.multiple;
  const [picked, setPicked] = useState(selected || []);
  const [q, setQ] = useState('');
  const shown = opts.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => {
    if (!multiple) { onDone(picked[0] === id ? null : [id]); return; }
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  return (
    <View>
      <SearchBox value={q} onChange={setQ} placeholder={onAddOption ? 'Find or add an option' : 'Find an option'} />
      <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="handled">
        {shown.map((o) => (
          <Row key={o.id} active={picked.includes(o.id)} onPress={() => toggle(o.id)} label={o.label}
            icon={<View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: paletteHex(o.color) }} />}
          />
        ))}
        {!!q.trim() && onAddOption && !opts.some((o) => o.label.toLowerCase() === q.trim().toLowerCase()) && (
          <Row icon={<Ionicons name="add" size={16} color={colors.brand[600]} />} label={`Add "${q.trim()}"`} color={colors.brand[600]} onPress={() => { onAddOption(q.trim()); setQ(''); }} />
        )}
        {!!onEditOptions && <Row icon={<Ionicons name="create-outline" size={16} color={colors.gray[500]} />} label="Edit options" onPress={onEditOptions} />}
      </ScrollView>
      {multiple && (
        <Pressable onPress={() => onDone(picked.length ? picked : null)} style={{ marginTop: 6, backgroundColor: BRAND, borderRadius: radius.md, paddingVertical: 8, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Done</Text>
        </Pressable>
      )}
    </View>
  );
}

/** One-line or multi-line typing editor; Enter saves (Shift+Enter is a new line in long text). */
export function TextEditor({ initial, multiline, placeholder, keyboardType, onDone }) {
  const colors = useColors();
  const [text, setText] = useState(initial ?? '');
  return (
    <View style={{ gap: 6 }}>
      <TextInput
        autoFocus
        value={text}
        onChangeText={setText}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={colors.gray[400]}
        keyboardType={keyboardType}
        onKeyPress={(e) => {
          if (e.nativeEvent.key === 'Enter' && !(multiline && e.nativeEvent.shiftKey)) { e.preventDefault?.(); onDone(text); }
        }}
        onSubmitEditing={() => !multiline && onDone(text)}
        style={{ minHeight: multiline ? 110 : undefined, borderWidth: 1, borderColor: colors.brand[400], borderRadius: radius.md, padding: spacing.sm, fontSize: 14, color: colors.gray[900], outlineStyle: 'none', textAlignVertical: 'top' }}
      />
      <Text style={{ fontSize: 11, color: colors.gray[500] }}>{multiline ? 'Enter to save · Shift+Enter for a new line · Esc to cancel' : 'Enter to save · Esc to cancel'}</Text>
    </View>
  );
}

export function PriorityEditor({ value, onDone }) {
  const colors = useColors();
  return (
    <View>
      {[1, 2, 3, 4].map((p) => (
        <Row key={p} active={value === p} onPress={() => onDone(p)} label={['', 'Urgent', 'High', 'Normal', 'Low'][p]}
          icon={<Ionicons name="flag" size={15} color={p === 4 ? colors.gray[400] : PRIORITY[p].color} />}
        />
      ))}
    </View>
  );
}

export { canEditColumn };
