import { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import Modal from '../Modal';
import { Button, Input } from '../departments/parts';
import { PRIORITY_NAMES } from '../departments/model';

/**
 * Changing a business task's priority asks why (workflow, backend migration 104): the reason is sent as
 * `priority_reason` with the change and kept on the activity entry. Priority is how important a task is; its
 * status (where it stands) does not change.
 */
export default function PriorityReasonSheet({ open, from, to, title, onClose, onSave }) {
  const colors = useColors();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(''); setBusy(false); } }, [open]);
  const ok = reason.trim().length >= 3;
  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try { await onSave(reason.trim()); onClose(); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Why change the priority?" width={440}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>
          {title ? `"${title}": ` : ''}{PRIORITY_NAMES[from] || 'Low'} to {PRIORITY_NAMES[to] || 'Low'}. The reason is kept in its activity so everyone on it can see why.
        </Text>
        <Input value={reason} onChangeText={setReason} onSubmitEditing={save} autoFocus placeholder="e.g. The fire NOC inspection was moved earlier" accessibilityLabel="Reason for the new priority" />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label="Change priority" onPress={save} disabled={!ok || busy} />
        </View>
      </View>
    </Modal>
  );
}
