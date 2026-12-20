import { useEffect, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { spacing } from '../theme/theme';
import { on } from '../utils/events';
import Modal from './Modal';
import { Button, Input } from './departments/parts';

/**
 * The gate on finishing a department task. The API client opens it (`askGate`) when the server answers 409 gate_open:
 * "These are still open: ..." and then "Go ahead anyway" with a reason, or "Not yet". The answer goes back to the request
 * that was refused, which is sent again with the reason, so every tick, status menu and Kanban move behaves the same.
 */
export default function GateHost() {
  const colors = useColors();
  const [ask, setAsk] = useState(null);
  const [reason, setReason] = useState('');
  const queue = useRef([]);
  useEffect(() => on('gate:ask', (a) => { if (ask) queue.current.push(a); else { setReason(''); setAsk(a); } }), [ask]);
  const finish = (value) => {
    ask?.resolve(value);
    const next = queue.current.shift() || null;
    setReason(''); setAsk(next);
  };
  const names = (ask?.blocking || []).map((b) => `${b.code ? `${b.code}  ` : ''}${b.name || b.title || ''}`.trim()).filter(Boolean);
  return (
    <Modal open={!!ask} onClose={() => finish(null)} title="These are still open" width={460}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>It waits for these to finish first. You can still go ahead, but say why. The reason is kept in its history.</Text>
        {names.slice(0, 8).map((n, i) => <Text key={i} style={{ fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{n}</Text>)}
        {names.length > 8 && <Text style={{ fontSize: 12, color: colors.gray[500] }}>and {names.length - 8} more</Text>}
        <Input value={reason} onChangeText={setReason} placeholder="A short reason" multiline accessibilityLabel="Reason for going ahead" />
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
          <Button label="Not yet" onPress={() => finish(null)} />
          <Button tone="solid" label="Go ahead anyway" disabled={reason.trim().length < 3} onPress={() => finish(reason.trim())} />
        </View>
      </View>
    </Modal>
  );
}
