import { useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { confirmDialog } from '../../utils/events';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import useDirectory from '../../hooks/useDirectory';
import DueDatePicker from '../DueDatePicker';
import { formatDue } from '../../utils/dates';
import { PersonEditor } from './Cells';
import { paletteHex } from './model';

// Pieces shared by "+ Add property" (task window) and a column's Settings (table and task window).

function Choice({ on, label, color, onPress }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: on ? colors.brand[600] : colors.gray[300], backgroundColor: on ? colors.brand[50] : 'transparent', maxWidth: '100%' }}
    >
      {!!color && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: paletteHex(color) }} />}
      <Text numberOfLines={1} style={{ fontSize: 13, color: on ? colors.brand[600] : colors.gray[700], flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

const Wrap = ({ children }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</View>;

/**
 * Pick the value a task starts with. `value` is the stored shape (see readyDefault); null clears it. `options` are
 * a dropdown's options; `labels` a status column's ({ id?, label, color }): a status that does not exist yet is
 * named ({ label }), an existing one is picked by id ({ label_id }).
 */
export function DefaultValueField({ kind, value, onChange, options = [], multiple, labels = [], businessId }) {
  const colors = useColors();
  const { people } = useDirectory();
  const [picker, setPicker] = useState(null); // 'date' | 'start' | 'end'
  const [choosing, setChoosing] = useState(false);
  const box = { height: 36, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: 10, fontSize: 14, color: colors.gray[900], outlineStyle: 'none', minWidth: 0 };
  const input = (props) => <TextInput placeholderTextColor={colors.gray[400]} style={box} accessibilityLabel="Default value" {...props} />;
  const dateButton = (label, ymd, which) => (
    <Pressable key={which} onPress={() => setPicker(which)} accessibilityRole="button" style={{ ...box, flex: 1, justifyContent: 'center' }}>
      <Text numberOfLines={1} style={{ fontSize: 14, color: ymd ? colors.gray[900] : colors.gray[400] }}>{ymd ? formatDue(ymd) : label}</Text>
    </Pressable>
  );
  const clear = value !== null && value !== undefined && value !== '' && (
    <Pressable onPress={() => onChange(null)} accessibilityLabel="Remove the default" hitSlop={8}><Ionicons name="close-circle" size={18} color={colors.gray[400]} /></Pressable>
  );

  let body;
  if (kind === 'checkbox') {
    body = <Wrap><Choice on={!value} label="Not ticked" onPress={() => onChange(null)} /><Choice on={!!value} label="Ticked" onPress={() => onChange(true)} /></Wrap>;
  } else if (kind === 'dropdown') {
    const picked = value || [];
    const named = options.filter((o) => o.label.trim());
    body = named.length ? (
      <Wrap>
        {named.map((o) => {
          const on = picked.includes(o.id);
          return <Choice key={o.id} on={on} color={o.color} label={o.label} onPress={() => onChange(on ? picked.filter((x) => x !== o.id) : multiple ? [...picked, o.id] : [o.id])} />;
        })}
      </Wrap>
    ) : <Text style={{ fontSize: 12, color: colors.gray[500] }}>Add an option first.</Text>;
  } else if (kind === 'status') {
    const isOn = (l) => (l.id ? value?.label_id === l.id : value?.label === l.label);
    body = (
      <Wrap>
        {labels.map((l) => <Choice key={l.id || l.label} on={isOn(l)} color={l.color} label={l.label} onPress={() => onChange(isOn(l) ? null : l.id ? { label_id: l.id } : { label: l.label })} />)}
      </Wrap>
    );
  } else if (kind === 'date') {
    body = <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{dateButton('Pick a date', value?.date, 'date')}{clear}</View>;
  } else if (kind === 'timeline') {
    body = <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{dateButton('Start', value?.start, 'start')}{dateButton('End', value?.end, 'end')}{clear}</View>;
  } else if (kind === 'person') {
    const ids = value || [];
    const candidates = (people || []).filter((p) => !businessId || (p.level !== null && p.level !== undefined && p.level <= 3) || (p.businesses || []).some((b) => b.id === businessId));
    const names = ids.map((id) => candidates.find((p) => p.id === id)?.name).filter(Boolean).join(', ');
    body = choosing ? (
      <PersonEditor selected={ids} multiple candidates={candidates} onDone={(v) => { onChange(v); setChoosing(false); }} />
    ) : (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={() => setChoosing(true)} accessibilityRole="button" style={{ ...box, flex: 1, justifyContent: 'center' }}>
          <Text numberOfLines={1} style={{ fontSize: 14, color: names ? colors.gray[900] : colors.gray[400] }}>{names || 'Pick people'}</Text>
        </Pressable>
        {clear}
      </View>
    );
  } else if (kind === 'link') {
    body = input({ value: value?.url || '', onChangeText: (t) => onChange(t ? { url: t } : null), placeholder: 'https://', autoCapitalize: 'none' });
  } else {
    body = input({
      value: value === null || value === undefined ? '' : String(value),
      onChangeText: (t) => onChange(t || null),
      placeholder: { numbers: '0', email: 'name@company.com', phone: '+91 ...' }[kind] || 'Nothing',
      keyboardType: kind === 'numbers' ? 'numeric' : kind === 'email' ? 'email-address' : kind === 'phone' ? 'phone-pad' : undefined,
      autoCapitalize: kind === 'email' ? 'none' : undefined,
    });
  }

  return (
    <View>
      {body}
      {picker && (
        <DueDatePicker
          visible allowTime={false}
          date={(picker === 'date' ? value?.date : value?.[picker]) || null}
          onClose={() => setPicker(null)}
          onChange={({ date }) => {
            if (picker === 'date') onChange(date ? { date } : null);
            else if (!date) onChange(null);
            else {
              const next = { ...(value || {}), [picker]: date };
              if (!next.start) next.start = date;
              if (!next.end || next.end < next.start) next[picker === 'start' ? 'end' : 'start'] = date;
              onChange(next);
            }
          }}
        />
      )}
    </View>
  );
}

/** How a number column shows its numbers. `settings` in, a patch out. */
export function NumberFormat({ settings, onChange }) {
  const colors = useColors();
  const format = settings.format || 'plain';
  const set = (key) => {
    if (key === 'currency') onChange({ format: 'currency', unit: '₹', unit_side: 'left', decimals: 2 });
    else if (key === 'percent') onChange({ format: 'percent', unit: '%', unit_side: 'right', decimals: null });
    else onChange({ format: 'plain', unit: '', decimals: null });
  };
  return (
    <View style={{ gap: spacing.xs }}>
      <Wrap>
        {[['plain', 'Number'], ['currency', 'Currency'], ['percent', 'Percentage']].map(([k, l]) => <Choice key={k} on={format === k} label={l} onPress={() => set(k)} />)}
      </Wrap>
      {format === 'currency' && (
        <Wrap>
          {['₹', '$', '€', '£', 'AED'].map((u) => <Choice key={u} on={settings.unit === u} label={u} onPress={() => onChange({ unit: u })} />)}
        </Wrap>
      )}
      {format === 'plain' && !!settings.unit && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Unit: {settings.unit}</Text>}
    </View>
  );
}

/**
 * "Delete this property?" with what it does to the tasks' data. Resolves true to go ahead. Deleting only hides
 * the column and its values (it can be undone); nothing is erased.
 */
export async function confirmRemoveColumn(boardId, column) {
  let tasks = null;
  if (!column.system_key) {
    try { tasks = (await api.get(`/boards/${boardId}/columns/${column.id}/usage`, { __skipOops: true })).data.tasks; } catch { tasks = null; }
  }
  const where = 'It is removed from the board table and from the details of every task on this board.';
  const impact = column.system_key
    ? 'What the tasks hold in it stays on each task: it is part of the task itself.'
    : tasks === 0
      ? 'No task has a value in it.'
      : `${tasks === null ? 'Values entered in it' : `${tasks} ${tasks === 1 ? 'task has a value' : 'tasks have values'} in it. These`} will no longer be shown anywhere. They are not erased: Undo, right after deleting, brings them back.`;
  return confirmDialog({ title: `Delete "${column.title}"?`, message: `${where} ${impact}`, confirmLabel: 'Delete', destructive: true });
}
