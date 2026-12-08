import { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { radius, fontSize } from '../../theme/theme';
import useDirectory from '../../hooks/useDirectory';
import useTaskProperties from '../../hooks/useTaskProperties';
import { CellView, BoardMeta } from '../board/Cells';
import CellEditorHost, { mayEdit } from '../board/CellEditorHost';
import { canEditColumn, IN_CELL_KINDS } from '../board/model';
import { anchorOf } from '../board/Popover';
import AddProperty from '../board/AddProperty';
import PropertyMenu, { HiddenProperties } from '../board/PropertyMenu';

const ICONS = {
  status: 'ellipse-outline', person: 'person-circle-outline', date: 'calendar-outline', timeline: 'git-commit-outline',
  dropdown: 'chevron-down-circle-outline', tags: 'pricetags-outline', text: 'text-outline', long_text: 'document-text-outline',
  numbers: 'calculator-outline', checkbox: 'checkbox-outline', link: 'link-outline', email: 'mail-outline',
  phone: 'call-outline', files: 'document-attach-outline', rating: 'star-outline', progress: 'speedometer-outline',
};

/** The board properties a task window lists: custom columns only (the window has its own rows for task fields). */
const customOf = (columns) => columns.filter((c) => !c.system_key);

function Line({ column, children, onPress, onMenu }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.gray[200] }}>
      <Pressable disabled={!onMenu} onPress={onMenu} accessibilityLabel={onMenu ? `Property options for ${column.title}` : column.title} style={{ width: 88, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
        <Ionicons name={ICONS[column.kind] || 'ellipse-outline'} size={15} color={colors.gray[400]} />
        <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: '500', color: colors.gray[500], flexShrink: 1 }}>{column.title}</Text>
        {!!onMenu && <Ionicons name="chevron-down" size={11} color={colors.gray[400]} />}
      </Pressable>
      <Pressable
        disabled={!onPress} onPress={onPress} accessibilityLabel={onPress ? `Change ${column.title}` : undefined}
        style={({ hovered }) => ({ flex: 1, minWidth: 0, minHeight: 32, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: hovered && onPress ? colors.gray[100] : 'transparent' })}
      >
        {children}
      </Pressable>
    </View>
  );
}

/** One property's value, or a quiet "Empty" so the row can be seen and tapped. */
function Value({ item, column, values, people, onToggle }) {
  const colors = useColors();
  const v = values?.[item.id]?.[column.id];
  const blank = (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length))
    && !['checkbox', 'rating', 'vote', 'progress', 'formula', 'mirror', 'auto_number'].includes(column.kind);
  if (blank) return <Text style={{ fontSize: fontSize.base, color: colors.gray[400] }}>Empty</Text>;
  return <CellView item={item} column={column} values={values} people={people} compact onToggle={onToggle} />;
}

function Rows({ item, columns, values, people, canEdit, onOpen, onToggle, onMenu }) {
  return columns.map((c) => {
    const may = canEdit && mayEdit(item, c) && (c.settings?.edit !== 'managers' || !!onMenu);
    const inCell = IN_CELL_KINDS.has(c.kind);
    return (
      <Line key={c.id} column={c} onMenu={onMenu ? (e) => onMenu(anchorOf(e), c) : undefined} onPress={may && !inCell && canEditColumn(c) ? (e) => onOpen(anchorOf(e), c) : undefined}>
        <Value item={item} column={c} values={values} people={people} onToggle={may && inCell ? (v) => onToggle(c, v) : undefined} />
      </Line>
    );
  });
}

const meta = (data, todo, meId) => ({ linked: data.linked || {}, attachments: data.attachments || {}, mirrors: data.mirrors || {}, items: [todo], meId, aiEnabled: !!data.ai_enabled });

function Heading() {
  const colors = useColors();
  return <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: colors.gray[400], paddingTop: 14, paddingBottom: 2 }}>PROPERTIES</Text>;
}

/** The properties of a task's board in the task window, with "+ Add property" for the people who run the board. */
export default function TaskProperties({ todo }) {
  const { user } = useAuth();
  const { people } = useDirectory();
  const { data, actions } = useTaskProperties(todo);
  const [editing, setEditing] = useState(null);
  const [menu, setMenu] = useState(null);
  if (!data) return null;

  const manage = !!data.access.manage;
  const all = customOf(data.columns);
  const shown = all.filter((c) => !c.settings?.hidden_in_task);
  if (!shown.length && !manage) return null;
  const board = { ...data, groups: [], items: [todo] };

  return (
    <BoardMeta.Provider value={meta(data, todo, user?.id)}>
      <Heading />
      <Rows
        item={todo} columns={shown} values={data.values} people={people} canEdit={data.can_edit_values}
        onOpen={(anchor, column) => setEditing({ item: todo, column, anchor })}
        onToggle={(column, value) => (column.kind === 'vote' ? actions.vote(todo, column, value) : actions.setValue(todo, column, value))}
        onMenu={manage ? (anchor, column) => setMenu({ anchor, column }) : undefined}
      />
      {manage && (
        <View style={{ paddingTop: 4 }}>
          <HiddenProperties columns={all.filter((c) => c.settings?.hidden_in_task)} actions={actions} />
          <AddProperty columns={data.columns} actions={actions} businessId={data.board.business_id} boardName={data.board.name} />
        </View>
      )}
      <CellEditorHost editing={editing} onClose={() => setEditing(null)} board={board} people={people} actions={actions} />
      {menu && (
        <PropertyMenu
          anchor={menu.anchor} column={menu.column} columns={data.columns} shown={shown} boardId={data.board.id} businessId={data.board.business_id}
          actions={actions} onClose={() => setMenu(null)}
        />
      )}
    </BoardMeta.Provider>
  );
}

/** The same properties, to read only (Team monitor). `properties` comes with the task from the server. */
export function ReadOnlyProperties({ todo, properties }) {
  const { user } = useAuth();
  const { people } = useDirectory();
  const shown = customOf(properties?.columns || []).filter((c) => !c.settings?.hidden_in_task);
  if (!shown.length) return null;
  return (
    <BoardMeta.Provider value={meta(properties, todo, user?.id)}>
      <Rows item={todo} columns={shown} values={properties.values} people={people} canEdit={false} />
    </BoardMeta.Provider>
  );
}
