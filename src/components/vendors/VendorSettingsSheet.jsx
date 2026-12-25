import { useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Switch } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import { Button, Select } from '../departments/parts';

const KINDS = [
  ['needs_contact', 'A vendor nobody has contacted yet, with work coming up'],
  ['response_pending', 'A vendor that has not answered'],
  ['follow_up_due', 'A follow-up that is due'],
  ['commitment_missed', 'A vendor missed the date they committed to'],
  ['coordination_incomplete', 'Coordination with partners is not finished'],
  ['document_pending', 'A drawing, quotation or document is still pending'],
  ['yesterday_unfinished', 'Yesterday\'s vendor work left unfinished'],
  ['vendor_blocking', 'A vendor delay holds up other tasks'],
];
const NUMBERS = [
  ['response_days', 'Remind when a vendor has not answered for', 'days', [1, 2, 3, 4, 5, 7]],
  ['contact_before_days', 'Contact a vendor at least this long before the work is due', 'days', [3, 5, 7, 10, 14, 21]],
  ['docs_before_days', 'Chase pending drawings and quotations this long before the due day', 'days', [1, 2, 3, 5, 7]],
  ['coordination_before_days', 'Finish coordination this long before the due day', 'days', [1, 2, 3, 5, 7]],
];
const hours = Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, '0')}:00`]);

/** Leadership sets when and why vendor reminders go out (GET / PUT /vendors/settings). */
export default function VendorSettingsSheet({ onClose, onSaved }) {
  const colors = useColors();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/vendors/settings', { __skipOops: true }).then((r) => setS(r.data.settings)).catch(() => onClose()); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/vendors/settings', s, { __skipOops: true });
      showToast({ message: 'Reminder settings saved', tone: 'success' });
      onSaved?.();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Vendor reminders" width={520}>
      {!s ? <ActivityIndicator color={BRAND} style={{ margin: spacing.xl }} /> : (
        <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>Reminders go to the person who talks to the vendor (else the task owner), at most once a day per task, between these hours.</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 13, color: colors.gray[800] }}>Send between</Text>
            <Select label="From" value={String(s.from_hour)} options={hours} onChange={(v) => setS({ ...s, from_hour: Number(v) })} />
            <Text style={{ fontSize: 13, color: colors.gray[800] }}>and</Text>
            <Select label="To" value={String(s.to_hour)} options={[...hours.slice(1), ['24', '24:00']]} onChange={(v) => setS({ ...s, to_hour: Number(v) })} />
          </View>
          {NUMBERS.map(([key, label, unit, choices]) => (
            <View key={key} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
              <Text style={{ flex: 1, minWidth: 220, fontSize: 13, color: colors.gray[800] }}>{label}</Text>
              <Select label={label} value={String(s[key])} options={[...new Set([...choices, s[key]])].sort((a, b) => a - b).map((n) => [String(n), `${n} ${unit}`])} onChange={(v) => setS({ ...s, [key]: Number(v) })} />
            </View>
          ))}
          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[800] }}>Remind about</Text>
          {KINDS.map(([key, label]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Text style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>{label}</Text>
              <Switch value={s.kinds?.[key] !== false} onValueChange={(on) => setS({ ...s, kinds: { ...s.kinds, [key]: on } })} accessibilityLabel={label} />
            </View>
          ))}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
            <Button label="Cancel" onPress={onClose} />
            <Button label="Save" tone="solid" onPress={save} disabled={busy} />
          </View>
        </ScrollView>
      )}
    </Modal>
  );
}
