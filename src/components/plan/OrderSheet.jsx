import { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import { Button, Input } from '../departments/parts';

const MOVES = [
  ['first', 'Do it first', 'Above everything that can be started', 'arrow-up-circle'],
  ['up', 'Move up', 'A few places earlier', 'arrow-up'],
  ['down', 'Move down', 'A few places later', 'arrow-down'],
  ['last', 'Do it last', 'Below everything that can be started', 'arrow-down-circle'],
];

/**
 * A manager changes where a task sits in its owner's worked-out order, with a reason (PUT /todos/:id/order).
 * The owner is told, the reason shows as the first "why" of the task, and "Back to its own place" removes it.
 * Blocked work still cannot be started: moving it up only matters once it is ready.
 */
export default function OrderSheet({ item, onClose, onSaved }) {
  const colors = useColors();
  const current = item?.plan?.override || null;
  const [move, setMove] = useState(current?.move || 'first');
  const [reason, setReason] = useState(current?.reason || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setMove(current?.move || 'first'); setReason(current?.reason || ''); }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;
  const ok = reason.trim().length >= 3 && !busy;
  const save = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      await api.put(`/todos/${item.id}/order`, { move, reason: reason.trim() }, { __skipOops: true });
      showToast({ message: 'Order changed. The owner is told why.', tone: 'success' });
      onSaved();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not change the order', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    setBusy(true);
    try {
      await api.delete(`/todos/${item.id}/order`, { __skipOops: true });
      showToast({ message: 'Back to its worked-out place', tone: 'success' });
      onSaved();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not change the order', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Change the order" width={460}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>
          "{item.title}" is {item.plan?.rank ? `number ${item.plan.rank}` : 'not startable yet'} in {item.plan?.responsible?.name || 'its owner'}'s worked-out order.
        </Text>
        <View style={{ gap: 4 }} accessibilityRole="radiogroup">
          {MOVES.map(([k, label, hint, icon]) => {
            const on = move === k;
            return (
              <Pressable
                key={k} onPress={() => setMove(k)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
                style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 8, borderRadius: radius.md, borderWidth: 1, borderColor: on ? BRAND : colors.gray[200], backgroundColor: on ? colors.brand[50] : hovered ? colors.gray[50] : 'transparent' })}
              >
                <Ionicons name={icon} size={18} color={on ? BRAND : colors.gray[500]} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: colors.gray[900] }}>{label}</Text>
                  <Text style={{ fontSize: 12, color: colors.gray[600] }}>{hint}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Input value={reason} onChangeText={setReason} onSubmitEditing={save} placeholder="Why? e.g. The client visit moved to tomorrow" accessibilityLabel="Reason for the new order" />
        {item.plan?.readiness === 'blocked' && <Text style={{ fontSize: 12, color: colors.red[600] }}>It is blocked, so it still cannot be started until what it waits for is done.</Text>}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, flexWrap: 'wrap' }}>
          {!!current && <Button label="Back to its own place" onPress={clear} disabled={busy} />}
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label="Save" onPress={save} disabled={!ok} />
        </View>
      </View>
    </Modal>
  );
}
