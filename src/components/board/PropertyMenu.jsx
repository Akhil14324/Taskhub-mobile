import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Popover from './Popover';
import { TextEditor, LabelsEditor } from './Cells';
import { ColumnSettings, MenuRow } from './BoardMenus';
import { confirmRemoveColumn } from './PropertyFields';

/** Delete a column (confirmed), with an Undo that brings it and its values back. */
export async function removeProperty(boardId, column, actions) {
  if (!(await confirmRemoveColumn(boardId, column))) return;
  const out = await actions.removeColumn(column);
  if (out) showToast({ message: `Deleted "${column.title}"`, icon: 'trash', actionLabel: 'Undo', duration: 8000, onAction: () => actions.restoreColumn(column) });
}

/**
 * What can be done with a property from the task window, for the people who run the board. `shown` is the list of
 * properties in the order the window shows them, for Move up / Move down.
 */
export default function PropertyMenu({ anchor, column: opened, columns, shown, boardId, businessId, actions, onClose }) {
  const [stage, setStage] = useState('menu');
  // The live column, so a label renamed here shows at once.
  const column = columns.find((c) => c.id === opened.id) || opened;
  const at = shown.findIndex((c) => c.id === column.id);
  const hidden = !!column.settings?.hidden_in_task;
  const run = (fn) => () => { onClose(); fn(); };
  return (
    <Popover visible anchor={anchor} onClose={onClose} width={280}>
      {stage === 'rename' && <TextEditor initial={column.title} placeholder="Property name" onDone={(t) => { onClose(); if (t.trim() && t.trim() !== column.title) actions.updateColumn(column, { title: t.trim() }); }} />}
      {stage === 'settings' && <ColumnSettings column={column} columns={columns} businessId={businessId} onSave={(settings) => { onClose(); actions.updateColumn(column, { settings }); }} />}
      {stage === 'labels' && (
        <LabelsEditor
          column={column} onBack={() => setStage('menu')}
          onUpdate={(l, patch) => actions.updateLabel(column, l, patch)}
          onAdd={(l) => actions.addLabel(column, l)}
          onRemove={(l) => actions.removeLabel(column, l)}
        />
      )}
      {stage === 'menu' && (
        <View>
          <MenuRow icon="create-outline" label="Rename" onPress={() => setStage('rename')} />
          {!column.system_key && <MenuRow icon="options-outline" label="Settings" onPress={() => setStage('settings')} />}
          {column.kind === 'status' && <MenuRow icon="pricetags-outline" label="Edit labels" onPress={() => setStage('labels')} />}
          {at > 0 && <MenuRow icon="arrow-up" label="Move up" onPress={run(() => actions.moveColumn(column, shown[at - 1]))} />}
          {at >= 0 && at < shown.length - 1 && <MenuRow icon="arrow-down" label="Move down" onPress={run(() => actions.moveColumn(column, shown[at + 1]))} />}
          <MenuRow
            icon={hidden ? 'eye-outline' : 'eye-off-outline'} label={hidden ? 'Show in task details' : 'Hide from task details'}
            onPress={run(() => actions.updateColumn(column, { settings: { ...(column.settings || {}), hidden_in_task: !hidden } }))}
          />
          {!column.system_key && <MenuRow icon="trash-outline" label="Delete property" danger onPress={run(() => removeProperty(boardId, column, actions))} />}
        </View>
      )}
    </Popover>
  );
}

/** The properties left out of the task window, for the people who run the board to bring back. */
export function HiddenProperties({ columns, actions }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  if (!columns.length) return null;
  return (
    <View>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: spacing.sm }}>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.gray[500]} />
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>{columns.length} hidden {columns.length === 1 ? 'property' : 'properties'}</Text>
      </Pressable>
      {open && columns.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingLeft: 28 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: colors.gray[700] }}>{c.title}</Text>
          <Pressable
            onPress={() => actions.updateColumn(c, { settings: { ...(c.settings || {}), hidden_in_task: false } })} accessibilityLabel={`Show ${c.title}`}
            style={({ hovered }) => ({ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.brand[600] }}>Show</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
