import { useMemo } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import useKeyboardInset from '../../hooks/useKeyboardInset';
import useIsDesktop from '../../hooks/useBreakpoint';
import Popover from './Popover';
import { PanelHead, SmallBtn, FilterColumn } from './BoardToolbar';
import { groupOptions, activeChips, activeCount } from './groupFilter';

/** The funnel beside a group's name: lit, with the number of filters on, while the group is filtered. */
export function GroupFilterButton({ count, onPress, groupName, touch }) {
  const colors = useColors();
  const on = count > 0;
  return (
    <Pressable
      onPress={onPress} hitSlop={8}
      accessibilityLabel={on ? `Filter ${groupName}. ${count} ${count === 1 ? 'filter' : 'filters'} on` : `Filter ${groupName}`}
      dataSet={{ tip: on ? `${count} ${count === 1 ? 'filter' : 'filters'} on in this group` : 'Filter this group only' }}
      style={({ hovered }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: touch ? 34 : 28, minWidth: touch ? 34 : 28, justifyContent: 'center',
        paddingHorizontal: 7, borderRadius: radius.md, cursor: 'pointer',
        backgroundColor: on ? colors.brand[50] : hovered ? colors.gray[100] : 'transparent',
      })}
    >
      <Ionicons name={on ? 'funnel' : 'funnel-outline'} size={15} color={on ? BRAND : colors.gray[500]} />
      {on && (
        <View style={{ minWidth: 18, height: 18, borderRadius: 9, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** What a group shows when its filters leave nothing. */
export function GroupFilterEmpty({ word, onClear }) {
  const colors = useColors();
  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white }}>
      <View style={{ position: 'sticky', left: 0, alignSelf: 'flex-start', maxWidth: 440, width: '100%', alignItems: 'center', gap: 8, paddingVertical: spacing.lg, paddingHorizontal: spacing.md }}>
        <Ionicons name="funnel-outline" size={22} color={colors.gray[400]} />
        <Text style={{ fontSize: 14, color: colors.gray[700], textAlign: 'center' }}>No {word.toLowerCase()}s in this group match its filters.</Text>
        <SmallBtn label="Clear this group's filters" onPress={onClear} />
      </View>
    </View>
  );
}

/**
 * One group's filter panel: its filters as chips (each can be cleared), the task name, and a checklist for every
 * other field, like the board's own Filter panel. Everything changes this group's filter only.
 */
export function GroupFilterPanel({ anchor, onClose, group, fields, filter, onChange, items, ctx, shown, total, word, deptState }) {
  const colors = useColors();
  const win = useWindowDimensions();
  const kb = useKeyboardInset();
  const desktop = useIsDesktop();
  // The room the panel has (the Popover places it the same way): the header stays, the rest scrolls inside it.
  let room = Math.min(win.height * 0.7, win.height - kb - 100);
  if (desktop && anchor) {
    const below = win.height - (anchor.y + anchor.height);
    room = Math.max(220, (below > 300 || below > anchor.y ? below : anchor.y) - 16);
  }
  const count = activeCount(filter, fields);
  const chips = activeChips(filter, fields);
  const lower = word.toLowerCase();
  const listFields = fields.filter((f) => !f.text);
  const nameField = fields.find((f) => f.text);
  const cols = filter.cols || {};

  // Counts and the lists are those of the tasks the board filters leave in this group.
  const options = useMemo(
    () => Object.fromEntries(listFields.map((f) => [f.id, groupOptions(items, f, ctx, cols[f.id] || [])])),
    [items, listFields.length, ctx, filter] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const setPicks = (id, picks) => onChange({ ...filter, cols: { ...cols, [id]: picks } });
  const clearField = (id) => (id === 'name' ? onChange({ ...filter, name: '' }) : onChange({ ...filter, cols: { ...cols, [id]: [] } }));
  const head = (
    <>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>Showing {shown} of {total} {lower}s</Text>
      <SmallBtn label="Clear all filters" disabled={!count} onPress={() => onChange({ name: '', cols: {} })} />
    </>
  );
  const slim = (o) => ({ key: o.key, label: o.label, ...(o.color ? { color: o.color } : null) });

  return (
    <Popover visible anchor={anchor} onClose={onClose} width={820} bottomInset={kb}>
      <PanelHead
        title={`Filter · ${group.name}`} hint={`Narrows this group only. The board's own filters still apply, so a ${lower} must pass both. Your filters for each group are remembered on this device.`}
        right={desktop ? head : null}
      />
      {!desktop && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 8, paddingBottom: 6 }}>{head}</View>}
      <ScrollView style={{ maxHeight: Math.max(150, room - 76) }} keyboardShouldPersistTaps="handled">
        {chips.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingBottom: 8 }}>
            {chips.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingLeft: 10, paddingRight: 6, paddingVertical: 3, borderRadius: 14, borderWidth: 1, borderColor: BRAND, backgroundColor: colors.brand[50] }}>
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: BRAND }}><Text style={{ fontWeight: '700' }}>{c.title}:</Text> {c.text}</Text>
                <Pressable onPress={() => clearField(c.id)} hitSlop={8} accessibilityLabel={`Clear the ${c.title} filter`}>
                  <Ionicons name="close-circle" size={16} color={BRAND} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
        {!!nameField && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingBottom: 8 }}>
            <Text style={{ width: 84, fontSize: 12, fontWeight: '600', color: colors.gray[600] }}>{nameField.title}</Text>
            <TextInput
              value={filter.name || ''} onChangeText={(t) => onChange({ ...filter, name: t })}
              placeholder={`${word} name contains…`} placeholderTextColor={colors.gray[400]} accessibilityLabel={`Filter this group by ${lower} name`}
              style={{ flex: 1, height: 32, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.sm, paddingHorizontal: 8, fontSize: 13, color: colors.gray[900], outlineStyle: 'none' }}
            />
          </View>
        )}
        {!!deptState?.failed && !deptState.ready && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingBottom: 8 }}>
            <Text style={{ flex: 1, fontSize: 12, color: colors.gray[600] }}>The departments could not be loaded, so the Department filter is not applied yet.</Text>
            <SmallBtn label="Try again" onPress={deptState.reload} />
          </View>
        )}
        <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ borderTopWidth: 1, borderColor: colors.gray[200], paddingTop: 8 }}>
          {listFields.map((f) => {
            const picks = cols[f.id] || [];
            const opts = options[f.id] || [];
            return (
              <FilterColumn
                key={f.id} title={f.title} options={opts} picked={picks.map((p) => p.key)}
                onToggle={(k) => setPicks(f.id, picks.some((p) => p.key === k) ? picks.filter((p) => p.key !== k) : [...picks, slim(opts.find((o) => o.key === k))])}
                onAll={() => setPicks(f.id, opts.length && opts.every((o) => picks.some((p) => p.key === o.key)) ? [] : opts.map(slim))}
              />
            );
          })}
        </ScrollView>
      </ScrollView>
    </Popover>
  );
}
