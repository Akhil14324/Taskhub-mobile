import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import Popover from '../board/Popover';
import DueDatePicker from '../DueDatePicker';

/**
 * The start and due date of a department task or step: a small popover with two lines, each opening the date
 * picker. Saved with PUT /todos/:id { start_date, due_date } (a start after the due date pulls the due date along).
 * `useStepDates({ onSaved })` gives { edit(item, anchor), host }.
 */
export default function useStepDates({ onSaved }) {
  const colors = useColors();
  const [open, setOpen] = useState(null); // { item, anchor, start, due }
  const [picking, setPicking] = useState(null); // 'start' | 'due'

  const save = async (start, due) => {
    const item = open.item;
    setOpen((o) => o && { ...o, start, due });
    try {
      await api.put(`/todos/${item.id}`, { start_date: start, due_date: due });
      onSaved?.();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not change the dates', tone: 'error' });
    }
  };

  const Line = ({ label, value, onPress }) => (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? formatDue(value) : 'not set'}`}
      style={({ hovered }) => ({ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.sm, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[200] : colors.gray[100] })}
    >
      <Text style={{ color: colors.gray[600] }}>{label}</Text>
      <Text style={{ color: value ? colors.gray[900] : colors.gray[500], fontWeight: '500' }}>{value ? formatDue(value) : 'Pick'}</Text>
    </Pressable>
  );

  const host = (
    <>
      {open && !picking && (
        <Popover visible anchor={open.anchor} onClose={() => setOpen(null)} width={260}>
          <View style={{ gap: 6 }}>
            <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: '600', color: colors.gray[900] }}>{open.item.title}</Text>
            <Line label="Start" value={open.start} onPress={() => setPicking('start')} />
            <Line label="Due" value={open.due} onPress={() => setPicking('due')} />
            {(!!open.start || !!open.due) && (
              <Pressable onPress={() => save(null, null)} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
                <Text style={{ fontSize: 13, color: colors.red[600] }}>Clear dates</Text>
              </Pressable>
            )}
          </View>
        </Popover>
      )}
      {open && picking && (
        <DueDatePicker
          visible allowTime={false}
          date={(picking === 'start' ? open.start : open.due) || null}
          onClose={() => setPicking(null)}
          onChange={({ date }) => {
            if (picking === 'start') save(date, open.due && date && open.due < date ? date : open.due);
            else save(open.start && date && date < open.start ? date : open.start, date);
          }}
        />
      )}
    </>
  );

  return {
    edit: (item, anchor) => { setPicking(null); setOpen({ item, anchor, start: item.start_date || null, due: item.due_date || null }); },
    host,
  };
}
