import { useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../../context/ThemeContext';
import { spacing } from '../../../theme/theme';
import WorkflowPanel from '../../todos/WorkflowPanel';
import VendorProfileSheet from '../../vendors/VendorProfileSheet';
import { Button } from '../parts';

/** The existing "Vendor and follow-up" panel (contacts, status, history) plus the vendor's profile. */
export default function VendorTab({ todo, onOpenTask }) {
  const colors = useColors();
  const [profile, setProfile] = useState(null);
  const vendorId = todo.workflow?.vendor_id;
  return (
    <View style={{ gap: spacing.md }}>
      {vendorId ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text style={{ flex: 1, fontSize: 14, color: colors.gray[700] }}>Vendor: <Text style={{ fontWeight: '700', color: colors.gray[900] }}>{todo.workflow.vendor}</Text></Text>
          <Button small icon="person-circle-outline" label="Vendor profile" onPress={() => setProfile(vendorId)} />
        </View>
      ) : <Text style={{ fontSize: 14, color: colors.gray[500] }}>No vendor on this category yet. Select a quote, or pick one below.</Text>}
      <WorkflowPanel todoId={todo.id} />
      <VendorProfileSheet vendorId={profile} onClose={() => setProfile(null)} onOpenTask={(id) => { setProfile(null); onOpenTask?.(id); }} />
    </View>
  );
}
