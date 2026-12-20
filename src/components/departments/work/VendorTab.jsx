import { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../../context/ThemeContext';
import { spacing } from '../../../theme/theme';
import WorkflowPanel from '../../todos/WorkflowPanel';
import VendorProfileSheet from '../../vendors/VendorProfileSheet';
import { Button, Pill } from '../parts';
import api from '../../../api/client';
import { showToast } from '../../../utils/events';

/** The existing "Vendor and follow-up" panel (contacts, status, history) plus the vendor's profile. */
export default function VendorTab({ todo, onOpenTask, onChanged }) {
  const colors = useColors();
  const [profile, setProfile] = useState(null);
  const vendorId = todo.workflow?.vendor_id;
  // The vendors who quoted on this category and its steps (task_quotes), so the tab is never empty while quotes exist.
  const [quoted, setQuoted] = useState(null);
  const loadQuoted = () => api.get(`/department-tools/tasks/${todo.id}/vendors-quoted`, { __skipOops: true }).then((r) => setQuoted(r.data)).catch(() => setQuoted({ quotes: [] }));
  useEffect(() => { loadQuoted(); }, [todo.id, vendorId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mayEdit = !!(todo.permissions?.can_edit || todo.is_member);
  const setCurrent = async (q) => {
    try { await api.post(`/department-tools/tasks/${todo.id}/current-vendor`, { quote_id: q.id }, { __skipOops: true }); showToast({ message: `${q.vendor} is now the current vendor` }); loadQuoted(); onChanged?.(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not set the vendor', tone: 'error' }); }
  };
  // Tapping a name only opens the profile. A quote with no profile yet gets one made (or linked), which never changes the
  // category's current vendor: only "Set as current vendor" does that.
  const openProfile = async (q) => {
    if (q.vendor_id) { setProfile(q.vendor_id); return; }
    try { const r = await api.post(`/department-tools/tasks/${todo.id}/vendor-profile`, { quote_id: q.id }, { __skipOops: true }); if (r.data.vendor_id) setProfile(r.data.vendor_id); loadQuoted(); }
    catch (e) { showToast({ message: e?.response?.status === 403 || e?.response?.status === 404 ? 'You cannot open this vendor profile yet' : (e?.response?.data?.error || 'Could not open the vendor'), tone: 'error' }); }
  };
  return (
    <View style={{ gap: spacing.md }}>
      {vendorId ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text style={{ flex: 1, fontSize: 14, color: colors.gray[700] }}>Vendor: <Text style={{ fontWeight: '700', color: colors.gray[900] }}>{todo.workflow.vendor}</Text></Text>
          <Button small icon="person-circle-outline" label="Vendor profile" onPress={() => setProfile(vendorId)} />
        </View>
      ) : (quoted && !quoted.quotes.length) ? <Text style={{ fontSize: 14, color: colors.gray[500] }}>No vendor yet. Select a quote, or pick one below.</Text> : null}
      {!!quoted?.quotes.length && (
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Vendors who quoted</Text>
          {quoted.quotes.map((q) => (
            <View key={q.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingVertical: 4 }}>
              <Text onPress={() => openProfile(q)} accessibilityRole="button" style={{ flex: 1, minWidth: 160, fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{q.vendor}<Text style={{ fontWeight: '400', color: colors.gray[500] }}> · {q.amount || 'quote awaited'}{q.date ? ` · ${String(q.date).slice(0, 10)}` : ''}</Text></Text>
              <Pill label={q.status} color={q.status === 'selected' ? colors.green[600] : q.status === 'awaited' ? colors.amber[600] : colors.gray[600]} />
              {mayEdit && q.vendor_id !== vendorId && <Button small label="Set as current vendor" onPress={() => setCurrent(q)} />}
              {q.vendor_id && q.vendor_id === vendorId && <Pill label="Current vendor" color={colors.green[600]} />}
            </View>
          ))}
        </View>
      )}
      <WorkflowPanel todoId={todo.id} />
      <VendorProfileSheet vendorId={profile} onClose={() => setProfile(null)} onOpenTask={(id) => { setProfile(null); onOpenTask?.(id); }} />
    </View>
  );
}
