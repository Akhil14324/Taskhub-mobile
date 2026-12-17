import { useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Switch } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import { Button, Select } from './parts';

const hours = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map((h) => [String(h), `${String(h).padStart(2, '0')}:00`]);
const HOURS = [
  ['carry_hour', 'Close the day and carry unfinished work at', hours(12, 23)],
  ['remind_hour', 'Remind the person responsible the next morning at', hours(5, 12)],
  ['followup_hour', 'Nudge again if nothing has moved by', hours(10, 20)],
];
const SWITCHES = [
  ['enabled', 'Carry unfinished work forward and remind people'],
  ['include_overdue', 'Also carry work that is already late'],
  ['skip_sundays', 'Sunday is a day off (Saturday\'s work is reminded on Monday)'],
];

/**
 * Leadership sets the carry-forward reminders (GET / PUT /carry/settings, backend migration 107): when the day is
 * closed, when people are reminded and nudged, after how many days in a row the people above are told.
 */
export default function CarrySettingsSheet({ onClose, onSaved }) {
  const colors = useColors();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/carry/settings', { __skipOops: true }).then((r) => setS(r.data.settings)).catch(() => onClose()); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/carry/settings', s, { __skipOops: true });
      showToast({ message: 'Carry-forward settings saved', tone: 'success' });
      onSaved?.();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Carry-forward reminders" width={520}>
      {!s ? <ActivityIndicator color={BRAND} style={{ margin: spacing.xl }} /> : (
        <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>
            Department work that is in progress, due or late and not finished at the end of the day goes on the next working day by itself. Nobody makes a new task: the person responsible is reminded in the morning with where it stopped and what comes next.
          </Text>
          {SWITCHES.map(([key, label]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Text style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>{label}</Text>
              <Switch value={!!s[key]} onValueChange={(on) => setS({ ...s, [key]: on })} accessibilityLabel={label} />
            </View>
          ))}
          {HOURS.map(([key, label, options]) => (
            <View key={key} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
              <Text style={{ flex: 1, minWidth: 220, fontSize: 13, color: colors.gray[800] }}>{label}</Text>
              <Select label={label} value={String(s[key])} options={options} onChange={(v) => setS({ ...s, [key]: Number(v) })} />
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={{ flex: 1, minWidth: 220, fontSize: 13, color: colors.gray[800] }}>Tell the people above when work is carried this many days in a row (and as often again)</Text>
            <Select label="Days in a row" value={String(s.escalate_after)} options={[2, 3, 4, 5, 7, 10, 14].map((n) => [String(n), `${n} days`])} onChange={(v) => setS({ ...s, escalate_after: Number(v) })} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
            <Button label="Cancel" onPress={onClose} />
            <Button label="Save" tone="solid" onPress={save} disabled={busy} />
          </View>
        </ScrollView>
      )}
    </Modal>
  );
}
