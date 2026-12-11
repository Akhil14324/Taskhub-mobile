import { Tr } from '../kit';
import { memo, useMemo, useState } from 'react';
import MentionAddInput from './MentionAddInput';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { glass } from '../../theme/glass';
import { spacing, radius } from '../../theme/theme';
import { CellView, DepartmentBadge } from './Cells';
import ProgressDot from '../ProgressDot';
import { progressOf } from '../../utils/progress';
import { groupBlocks, paletteHex, canEditColumn, statusLabelOf, cellValue, itemWordOf } from './model';
import { mayEdit } from './CellEditorHost';
import { anchorOf } from './BoardTable';

/** Columns a card shows besides status, person and date: those marked "show on mobile", else the next two. */
export function cardColumns(columns) {
  const main = new Set(['status', 'person', 'date', 'department']);
  const marked = columns.filter((c) => c.settings?.show_on_mobile);
  const extra = marked.length ? marked : columns.filter((c) => !main.has(c.system_key) && c.kind !== 'long_text').slice(0, 2);
  return {
    department: columns.find((c) => c.system_key === 'department'),
    status: columns.find((c) => c.system_key === 'status') || columns.find((c) => c.kind === 'status'),
    person: columns.find((c) => c.system_key === 'person'),
    date: columns.find((c) => c.system_key === 'date'),
    extra,
  };
}

/** One item as a card (phone list and Kanban). Tapping the card opens it; tapping a field edits that field. */
export const ItemCard = memo(function ItemCard({ item, board, people, onOpenItem, onOpenCell, groupColor, showStatus = true, trailing }) {
  const colors = useColors();
  const cols = useMemo(() => cardColumns(board.columns), [board.columns]);
  const progress = useMemo(() => progressOf(item, board.items), [item, board.items]);
  const tap = (column) => (e) => {
    if (canEditColumn(column) && mayEdit(item, column)) onOpenCell(anchorOf(e), item, column);
  };
  const status = showStatus && cols.status ? statusLabelOf(item, cols.status, board.values) : null;
  return (
    <Pressable
      {...glass('card')}
      onPress={() => onOpenItem(item.id)}
      accessibilityLabel={item.title}
      style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: 8, borderLeftWidth: 4, borderLeftColor: paletteHex(groupColor) }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '500', color: item.is_done ? colors.gray[400] : colors.gray[900], textDecorationLine: item.is_done ? 'line-through' : 'none' }}>
          <Tr>{item.title}</Tr>
        </Text>
        {cols.person && (
          <Pressable onPress={tap(cols.person)} hitSlop={6}>
            <CellView item={item} column={cols.person} values={board.values} people={people} compact />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {cols.department && <DepartmentBadge name={item.department_name} compact />}
        {status && (
          <Pressable onPress={tap(cols.status)} hitSlop={4}>
            <CellView item={item} column={cols.status} values={board.values} people={people} compact />
          </Pressable>
        )}
        {cols.date && item.due_date && (
          <Pressable onPress={tap(cols.date)} hitSlop={4}>
            <CellView item={item} column={cols.date} values={board.values} people={people} compact />
          </Pressable>
        )}
        {cols.extra.filter((c) => { const v = cellValue(item, c, board.values); return v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.every((x) => x === null)); }).map((c) => (
          <Pressable key={c.id} onPress={tap(c)} hitSlop={4} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 180 }}>
            {c.kind !== 'dependency' && <Text style={{ fontSize: 11, color: colors.gray[500] }}>{c.title}</Text>}
            <CellView item={item} column={c} values={board.values} people={people} compact />
          </Pressable>
        ))}
        {progress && (
          <View accessibilityLabel={`${progress.done} of ${progress.total} steps done`} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <ProgressDot pct={progress.pct} size={18} />
            <Text style={{ fontSize: 12, color: colors.gray[600] }}>{progress.done}/{progress.total}</Text>
          </View>
        )}
        {item.comment_count > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Ionicons name="chatbubble-outline" size={12} color={colors.gray[500]} />
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>{item.comment_count}</Text>
          </View>
        )}
        {!!trailing && <View style={{ marginLeft: 'auto' }}>{trailing}</View>}
      </View>
      {progress?.stalled && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="hourglass-outline" size={12} color={colors.red[600]} />
          <Text style={{ fontSize: 11, color: colors.red[600], fontWeight: '600' }}>No step finished in {progress.idleDays} days</Text>
        </View>
      )}
    </Pressable>
  );
});

function AddLine({ word, onAdd }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingVertical: 10, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.gray[300] }}>
      <Ionicons name="add" size={18} color={colors.gray[500]} />
      <MentionAddInput
        placeholder={`Add ${word.toLowerCase()} (@ to tag)`}
        onSubmit={onAdd}
        style={{ flex: 1, fontSize: 15, color: colors.gray[900], outlineStyle: 'none' }}
      />
    </View>
  );
}

/** The board on a phone: each group is a titled section of cards, collapsible, with an add line. */
export default function BoardCards({ board, items, people, collapsed, onToggleGroup, onOpenItem, onOpenCell, onAddItem, onAddGroup, onGroupMenu, addingGroup }) {
  const colors = useColors();
  const blocks = useMemo(() => groupBlocks(board.groups, items), [board.groups, items]);
  const word = itemWordOf(board);
  // Speed (M14): a phone draws 40 cards per group, then "Show more".
  const [shown, setShown] = useState(() => new Map());
  const limitOf = (gid) => shown.get(gid ?? 'none') || 40;
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: 140, gap: spacing.lg }}>
      {blocks.map((b) => {
        const shut = collapsed.has(b.group.id);
        return (
          <View key={b.group.id ?? 'none'} style={{ gap: spacing.sm }}>
            <Pressable onPress={() => onToggleGroup(b.group.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
              <Ionicons name={shut ? 'chevron-forward' : 'chevron-down'} size={18} color={paletteHex(b.group.color)} />
              <Text style={{ fontSize: 16, fontWeight: '600', color: b.group.color === 'grey' ? colors.gray[600] : paletteHex(b.group.color) }}>{b.group.name}</Text>
              <Text style={{ fontSize: 13, color: colors.gray[500] }}>{b.top.length}</Text>
              <View style={{ flex: 1 }} />
              {!!onGroupMenu && typeof b.group.id === 'number' && (
                <Pressable onPress={(e) => onGroupMenu(anchorOf(e), b.group)} hitSlop={10} accessibilityLabel={`${b.group.name} group menu`}>
                  <Ionicons name="ellipsis-horizontal" size={18} color={colors.gray[500]} />
                </Pressable>
              )}
            </Pressable>
            {!shut && b.top.slice(0, limitOf(b.group.id)).map((t) => (
              <ItemCard key={t.id} item={t} board={board} people={people} groupColor={b.group.color} onOpenItem={onOpenItem} onOpenCell={onOpenCell} />
            ))}
            {!shut && b.top.length > limitOf(b.group.id) && (
              <Pressable onPress={() => setShown((m) => new Map(m).set(b.group.id ?? 'none', limitOf(b.group.id) + 40))} style={{ paddingVertical: 10, alignItems: 'center' }}>
                <Text style={{ fontSize: 14, color: colors.brand[600], fontWeight: '600' }}>Show more ({b.top.length - limitOf(b.group.id)} left)</Text>
              </Pressable>
            )}
            {!shut && board.access?.add && <AddLine word={word} onAdd={(title) => onAddItem(title, b.group.id)} />}
          </View>
        );
      })}
      {board.access?.add && (
        <Pressable disabled={!!addingGroup} onPress={onAddGroup} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, opacity: addingGroup ? 0.6 : 1 }}>
          {addingGroup ? <ActivityIndicator size="small" color={colors.brand[600]} /> : <Ionicons name="add-circle-outline" size={18} color={colors.brand[600]} />}
          <Text style={{ fontSize: 15, color: colors.brand[600], fontWeight: '500' }}>{addingGroup ? 'Adding group...' : 'Add new group'}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
