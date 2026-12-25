import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { formatDue, timeAgo } from '../../utils/dates';
import { paletteHex, paletteInk } from '../board/model';
import Modal from '../Modal';
import { Button } from '../departments/parts';
import { CONTACT_LABEL, CONTACT_COLOR } from '../../utils/workflow';
import VendorEditor from './VendorEditor';
import { ContactButtons, channelText } from './fields';
import { CHANNEL_ICON, VENDOR_KINDS, useVendors } from './contact';

function Stat({ label, value, warn }) {
  const colors = useColors();
  return (
    <View style={{ flexGrow: 1, flexBasis: 90, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], padding: 8 }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: warn ? colors.red[600] : colors.gray[900] }}>{value}</Text>
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>{label}</Text>
    </View>
  );
}

/**
 * One vendor or contractor (GET /vendors/:id): contact details with Call / WhatsApp / Email, numbers (open, finished,
 * missed commitments, last contacted), the tasks it works on (tap opens the task) and every logged contact.
 * Edit opens VendorEditor; Archive hides it from pickers (its tasks and history stay).
 */
export default function VendorProfileSheet({ vendorId, onClose, onOpenTask }) {
  const colors = useColors();
  const { refresh } = useVendors();
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => {
    if (!vendorId) return;
    api.get(`/vendors/${vendorId}`, { __skipOops: true })
      .then((r) => setData(r.data))
      .catch((e) => { showToast({ message: e?.response?.data?.error || 'Could not open the vendor', tone: 'error' }); onClose(); });
  }, [vendorId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); load(); }, [load]);
  if (!vendorId) return null;
  const v = data?.vendor;
  const archive = async () => {
    const ok = await confirmDialog({ title: `Archive ${v.name}?`, message: 'It leaves the vendor pickers. Its tasks and communication history stay.', confirmLabel: 'Archive', destructive: true });
    if (!ok) return;
    try {
      await api.delete(`/vendors/${v.id}`, { __skipOops: true });
      await refresh();
      showToast({ message: `${v.name} archived`, tone: 'success' });
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not archive it', tone: 'error' });
    }
  };
  return (
    <Modal open onClose={onClose} title={v?.name || 'Vendor'} width={620}>
      {!data ? <ActivityIndicator color={BRAND} style={{ margin: spacing.xl }} /> : (
        <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 13, color: colors.gray[600] }}>
              {[VENDOR_KINDS.find(([k]) => k === v.kind)?.[1], v.trade, v.business_name].filter(Boolean).join(' · ')}
            </Text>
            {!!v.contact_name && <Text style={{ fontSize: 14, color: colors.gray[900] }}>Contact: {v.contact_name}</Text>}
            <Text style={{ fontSize: 13, color: colors.gray[700] }}>{[v.phone, v.whatsapp && v.whatsapp !== v.phone ? `WhatsApp ${v.whatsapp}` : null, v.email].filter(Boolean).join(' · ') || 'No phone or email saved yet'}</Text>
            {!!v.notes && <Text style={{ fontSize: 13, color: colors.gray[700] }}>{v.notes}</Text>}
          </View>
          <ContactButtons whom={{ person: v.contact_name, phone: v.phone, whatsapp: v.whatsapp, email: v.email, label: v.name }} subject={data.tasks.find((t) => !t.is_done)?.title} showLog={false} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Stat label="Open tasks" value={data.stats.open} />
            <Stat label="Finished" value={data.stats.done} />
            <Stat label="Missed commitments" value={data.stats.missed} warn={data.stats.missed > 0} />
            <Stat label="Last contacted" value={data.stats.last_contacted_at ? timeAgo(data.stats.last_contacted_at) : 'Never'} />
          </View>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[800] }}>Tasks</Text>
            {!data.tasks.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>Not on any task yet. Pick it as the vendor in a task window.</Text>}
            {data.tasks.map((t) => {
              const st = t.workflow?.contact_status;
              return (
                <Pressable key={t.id} onPress={() => onOpenTask?.(t.id)} accessibilityRole="button" accessibilityLabel={`Open ${t.title}`}
                  style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 6, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[50] : 'transparent' })}>
                  <Ionicons name={t.is_done ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={t.is_done ? colors.green[600] : colors.gray[400]} />
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: colors.gray[900], textDecorationLine: t.is_done ? 'line-through' : 'none' }}>{t.title}</Text>
                  {!!st && !t.is_done && (
                    <View style={{ paddingHorizontal: 6, borderRadius: radius.sm, backgroundColor: paletteHex(CONTACT_COLOR[st]) }}>
                      <Text style={{ fontSize: 11, color: paletteInk(CONTACT_COLOR[st]) }}>{CONTACT_LABEL[st]}</Text>
                    </View>
                  )}
                  {!!t.due_date && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{formatDue(t.due_date)}</Text>}
                </Pressable>
              );
            })}
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[800] }}>Communication history</Text>
            {!data.history.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>Nothing logged yet.</Text>}
            {data.history.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: 8 }}>
                <Ionicons name={CHANNEL_ICON[c.channel] || 'create-outline'} size={15} color={colors.gray[500]} style={{ marginTop: 2 }} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={{ fontSize: 12, color: colors.gray[600] }}>{channelText(c.channel)} by {c.created_by_name || 'someone'}, {timeAgo(c.created_at)} · {c.todo_title}</Text>
                  {!!c.notes && <Text style={{ fontSize: 13, color: colors.gray[900] }}>{c.notes}</Text>}
                  {!!c.response && <Text style={{ fontSize: 13, color: colors.gray[700] }}>They said: {c.response}</Text>}
                  {(c.files || []).map((f) => (
                    <Pressable key={f.id} onPress={() => typeof window !== 'undefined' && window.open(f.url, '_blank', 'noopener')} accessibilityRole="link" accessibilityLabel={`Open ${f.filename}`}>
                      <Text style={{ fontSize: 12, color: colors.gray[700], textDecorationLine: 'underline' }}>{f.filename}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
            <Button label="Archive" icon="archive-outline" tone="danger" onPress={archive} />
            <Button label="Edit details" icon="create-outline" tone="solid" onPress={() => setEditing(true)} />
          </View>
        </ScrollView>
      )}
      <VendorEditor open={editing} vendor={v} onClose={() => setEditing(false)} onSaved={load} />
    </Modal>
  );
}
