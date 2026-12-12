import { useState } from 'react';
import { View, Text, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import useIsDesktop from '../../hooks/useBreakpoint';
import { paletteHex } from './model';
import {
  fieldOf, optionsFor, optionLabel, customValues, mergedOrder, conditionsFor, groupKey, sortableFields, typeOf, MAX_LEVELS,
} from './sortModel';

// `sort` (made in BoardScreen) is what these parts work with:
//   { sorting: { board, groups }, prefs, columns, items, ctx, groups: [{ id, name }], word,
//     set(scope, list | undefined), resetGroups() }   scope: 'board' or a group key

const listOf = (sort, scope) => (scope === 'board' ? sort.sorting.board : conditionsFor(sort.sorting, scope));
const hasOwn = (sort, scope) => (scope === 'board' ? sort.prefs.board !== undefined : sort.prefs.groups?.[scope] !== undefined);

function Row({ icon, label, active, onPress, sub, right, disabled }) {
  const colors = useColors();
  const phone = !useIsDesktop();
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={({ hovered }) => ({
        flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: phone ? 40 : 32, paddingHorizontal: spacing.sm, borderRadius: radius.md,
        opacity: disabled ? 0.45 : 1, backgroundColor: active ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent',
      })}
    >
      {!!icon && <Ionicons name={icon} size={15} color={active ? BRAND : colors.gray[600]} />}
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: active ? BRAND : colors.gray[900], fontWeight: active ? '600' : '400' }}>{label}</Text>
      {!!sub && <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[500], maxWidth: 140 }}>{sub}</Text>}
      {active ? <Ionicons name="checkmark" size={16} color={BRAND} /> : right}
    </Pressable>
  );
}

function IconButton({ icon, label, onPress, disabled }) {
  const colors = useColors();
  const phone = !useIsDesktop();
  return (
    <Pressable
      disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ hovered }) => ({ width: phone ? 36 : 26, height: phone ? 36 : 26, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, opacity: disabled ? 0.3 : 1, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
    >
      <Ionicons name={icon} size={15} color={colors.gray[700]} />
    </Pressable>
  );
}

function Chip({ label, on, onPress }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minHeight: 30, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 15, borderWidth: 1, borderColor: on ? BRAND : colors.gray[300], backgroundColor: on ? colors.brand[50] : 'transparent' }}
    >
      <Text numberOfLines={1} style={{ fontSize: 12, color: on ? BRAND : colors.gray[800], maxWidth: 150 }}>{label}</Text>
    </Pressable>
  );
}

/** The person's own order of a column's values, moved with the arrows. */
function CustomOrder({ column, condition, sort, onChange }) {
  const colors = useColors();
  const values = customValues(column, sort.items, sort.ctx);
  const order = mergedOrder(condition.order, values);
  const byKey = new Map(values.map((v) => [v.key, v]));
  const move = (i, to) => {
    const next = [...order];
    next.splice(to, 0, next.splice(i, 1)[0]);
    onChange(next);
  };
  if (!order.length) return <Text style={{ fontSize: 12, color: colors.gray[500], padding: spacing.sm }}>No values to order yet.</Text>;
  return (
    <View style={{ marginLeft: spacing.lg, borderLeftWidth: 2, borderColor: colors.gray[200], paddingLeft: 6 }}>
      {order.map((key, i) => {
        const v = byKey.get(key);
        return (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30 }}>
            <Text style={{ width: 16, fontSize: 11, color: colors.gray[500] }}>{i + 1}</Text>
            {!!v.color && <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: paletteHex(v.color) }} />}
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: colors.gray[900] }}>{v.label}</Text>
            <IconButton icon="chevron-up" label={`Move ${v.label} up`} disabled={i === 0} onPress={() => move(i, i - 1)} />
            <IconButton icon="chevron-down" label={`Move ${v.label} down`} disabled={i === order.length - 1} onPress={() => move(i, i + 1)} />
          </View>
        );
      })}
    </View>
  );
}

/** The options of one column; the chosen one is marked. onPick({ by, order? }) */
function Options({ column, condition, sort, onPick }) {
  return (
    <View>
      {optionsFor(column, sort.items, sort.ctx, condition?.by).map((o) => (
        <View key={o.id}>
          <Row
            label={o.id === 'custom' ? `${o.label}…` : o.label}
            active={condition?.by === o.id}
            onPress={() => onPick(o.id === 'custom' ? { by: o.id, order: mergedOrder(condition?.order, customValues(column, sort.items, sort.ctx)) } : { by: o.id })}
          />
          {o.id === 'custom' && condition?.by === 'custom' && (
            <CustomOrder column={column} condition={condition} sort={sort} onChange={(order) => onPick({ by: 'custom', order })} />
          )}
        </View>
      ))}
    </View>
  );
}

/** Clear (no sorting here) and Reset (back to the default) for a scope. */
function Footer({ sort, scope, onDone }) {
  const colors = useColors();
  const group = scope !== 'board';
  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.gray[200], marginTop: 4, paddingTop: 4 }}>
      <Row icon="close-circle-outline" label="Clear sort" disabled={!listOf(sort, scope).length} onPress={() => { sort.set(scope, []); onDone?.(); }} />
      <Row icon="refresh-outline" label={group ? 'Reset sorting (use the board\'s)' : 'Reset to default'} disabled={!hasOwn(sort, scope)} onPress={() => { sort.set(scope, undefined); onDone?.(); }} />
    </View>
  );
}

/** The sort part of a column heading's menu, for every group or just the one the menu was opened in. */
export function ColumnSort({ column, gid, sort, anchor, onBack, onDone }) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const desktop = useIsDesktop();
  const key = groupKey(gid);
  const col = String(column.id);
  const field = fieldOf(col, sort.columns);
  const [scope, setScope] = useState(() => (sort.prefs.groups?.[key] !== undefined ? key : 'board'));
  const [keep, setKeep] = useState(false);
  const list = listOf(sort, scope);
  const at = list.findIndex((c) => c.col === col);
  const condition = at >= 0 ? list[at] : null;
  const others = list.length - (condition ? 1 : 0);
  const group = sort.groups.find((g) => groupKey(g.id) === key);

  const pick = (choice) => {
    const level = { col, ...choice };
    // A column already in the sort changes where it stands; otherwise it replaces the sort, or joins its end.
    let next;
    if (at >= 0) next = list.map((c, i) => (i === at ? level : c));
    else next = keep && list.length < MAX_LEVELS ? [...list, level] : [level];
    sort.set(scope, next);
    if (choice.by !== 'custom') onDone();
  };

  // A desktop popover does not scroll by itself: give the list the room on the roomier side of the heading.
  const room = desktop && anchor ? Math.max(anchor.y, height - anchor.y - anchor.height) - 40 : height * 0.55;
  return (
    <View>
      <Pressable onPress={onBack} accessibilityLabel="Back to the column menu" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 4 }}>
        <Ionicons name="chevron-back" size={16} color={colors.gray[600]} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: '600', color: colors.gray[900] }}>Sort by {column.title}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4, paddingBottom: 6 }}>
        <Chip label="All groups" on={scope === 'board'} onPress={() => setScope('board')} />
        {!!group && <Chip label={`Only "${group.name}"`} on={scope === key} onPress={() => setScope(key)} />}
      </View>
      <ScrollView style={{ maxHeight: Math.max(160, Math.min(430, room)) }}>
        {at < 0 && others > 0 && (
          <Row icon={keep ? 'checkbox' : 'square-outline'} label="Add after the current sort" onPress={() => setKeep((v) => !v)} />
        )}
        <Options column={field} condition={condition} sort={sort} onPick={pick} />
        <Footer sort={sort} scope={scope} onDone={onDone} />
      </ScrollView>
    </View>
  );
}

/** The toolbar's Sort panel: several columns, their precedence, for the whole board or one group. */
export function SortPanel({ sort }) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const [scope, setScope] = useState('board');
  const [open, setOpen] = useState(null); // the column whose options are open, or 'add'
  const list = listOf(sort, scope);
  const inherits = scope !== 'board' && !hasOwn(sort, scope);
  const fields = sortableFields(sort.columns, sort.items, sort.word);
  const titleOf = (col) => fields.find((f) => f.id === col)?.title || sort.columns.find((c) => String(c.id) === col)?.title || 'Column';
  const free = fields.filter((f) => !list.some((c) => c.col === f.id));
  const ownGroups = sort.groups.filter((g) => sort.prefs.groups?.[groupKey(g.id)] !== undefined);
  const set = (next) => sort.set(scope, next);
  const move = (i, to) => {
    const next = [...list];
    next.splice(to, 0, next.splice(i, 1)[0]);
    set(next);
  };
  const add = (col) => {
    const column = fieldOf(col, sort.columns);
    const first = optionsFor(column, sort.items, sort.ctx)[0];
    if (!first) return;
    set([...list, { col, by: first.id }]);
    setOpen(col);
  };

  return (
    <View>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray[900], paddingHorizontal: 8, paddingTop: 6, paddingBottom: 6 }}>Sort by</Text>
      {sort.groups.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 8, paddingBottom: 8 }}>
          <Chip label="All groups" on={scope === 'board'} onPress={() => { setScope('board'); setOpen(null); }} />
          {sort.groups.map((g) => {
            const key = groupKey(g.id);
            return <Chip key={key} label={`${sort.prefs.groups?.[key] !== undefined ? '• ' : ''}${g.name}`} on={scope === key} onPress={() => { setScope(key); setOpen(null); }} />;
          })}
        </ScrollView>
      )}
      <ScrollView style={{ maxHeight: Math.max(220, Math.min(420, height * 0.55)) }}>
        {inherits && <Text style={{ fontSize: 12, color: colors.gray[500], paddingHorizontal: 8, paddingBottom: 4 }}>This group follows the board's sorting. A change here is for this group only.</Text>}
        {!list.length && <Text style={{ fontSize: 13, color: colors.gray[500], paddingHorizontal: 8, paddingVertical: 4 }}>Not sorted: tasks are in the board's own order.</Text>}
        {list.map((condition, i) => {
          const column = fieldOf(condition.col, sort.columns);
          if (!column || !typeOf(column)) return null;
          const expanded = open === condition.col;
          const title = titleOf(condition.col);
          return (
            <View key={condition.col} style={{ marginHorizontal: 4, marginBottom: 4, borderWidth: 1, borderColor: expanded ? BRAND : colors.gray[200], borderRadius: radius.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 4, minHeight: 44 }}>
                <Text style={{ width: 14, fontSize: 12, color: colors.gray[500] }}>{i + 1}</Text>
                <Pressable onPress={() => setOpen(expanded ? null : condition.col)} accessibilityRole="button" accessibilityLabel={`${title}: ${optionLabel(column, condition.by, sort.items, sort.ctx)}. Change`} style={{ flex: 1, minWidth: 0, paddingVertical: 4 }}>
                  <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.gray[900] }}>{title}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 12, color: BRAND }}>{optionLabel(column, condition.by, sort.items, sort.ctx)} <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={11} color={BRAND} /></Text>
                </Pressable>
                <IconButton icon="arrow-up" label={`Move ${title} earlier`} disabled={i === 0} onPress={() => move(i, i - 1)} />
                <IconButton icon="arrow-down" label={`Move ${title} later`} disabled={i === list.length - 1} onPress={() => move(i, i + 1)} />
                <IconButton icon="close" label={`Remove ${title} from the sort`} onPress={() => set(list.filter((_, j) => j !== i))} />
              </View>
              {expanded && (
                <Options column={column} condition={condition} sort={sort} onPick={(choice) => { set(list.map((c, j) => (j === i ? { col: condition.col, ...choice } : c))); if (choice.by !== 'custom') setOpen(null); }} />
              )}
            </View>
          );
        })}
        {list.length < MAX_LEVELS && free.length > 0 && (
          <View>
            <Row icon="add" label={list.length ? 'Then by…' : 'Choose a column'} onPress={() => setOpen(open === 'add' ? null : 'add')} />
            {(open === 'add' || !list.length) && (
              <View style={{ paddingLeft: spacing.lg }}>
                {free.map((f) => <Row key={f.id} label={f.title} onPress={() => add(f.id)} />)}
              </View>
            )}
          </View>
        )}
        <Footer sort={sort} scope={scope} />
        {scope === 'board' && ownGroups.length > 0 && (
          <Row icon="layers-outline" label={`Reset ${ownGroups.length} group${ownGroups.length === 1 ? ' with its' : 's with their'} own sort`} onPress={sort.resetGroups} />
        )}
      </ScrollView>
    </View>
  );
}
