import { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import Modal from '../Modal';
import { Input } from '../departments/parts';
import VendorEditor from './VendorEditor';
import { useVendors } from './contact';

/**
 * Pick the vendor or contractor of a task from the profiles of its company, or add a new one. `value`: vendor id;
 * `fallback`: a name typed before profiles existed. `onChange(vendor | null)`.
 */
export default function VendorPicker({ label, value, fallback, businessId, kind, onChange, disabled }) {
  const colors = useColors();
  const { vendors } = useVendors();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const current = vendors.find((v) => v.id === Number(value)) || null;
  const shown = current?.name || fallback || '';
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return vendors
      .filter((v) => !businessId || !v.business_id || v.business_id === businessId)
      .filter((v) => !s || `${v.name} ${v.trade || ''} ${v.contact_name || ''}`.toLowerCase().includes(s))
      // The kind asked for first (contractors for the contractor box).
      .sort((a, b) => (a.kind === kind ? 0 : 1) - (b.kind === kind ? 0 : 1) || a.name.localeCompare(b.name));
  }, [vendors, q, businessId, kind]);
  const pick = (v) => { onChange(v); setOpen(false); setQ(''); };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${shown || 'none'}`}
        style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 7, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300], backgroundColor: hovered && !disabled ? colors.gray[50] : 'transparent' })}
      >
        <Ionicons name={kind === 'contractor' ? 'construct-outline' : 'business-outline'} size={14} color={colors.gray[600]} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: shown ? colors.gray[900] : colors.gray[400] }}>{shown || (disabled ? 'None' : `Pick a ${kind === 'contractor' ? 'contractor' : 'vendor'}`)}</Text>
        {!disabled && <Ionicons name="chevron-down" size={14} color={colors.gray[500]} />}
      </Pressable>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={label} width={460}>
          <View style={{ padding: spacing.md, gap: spacing.sm }}>
            <Input value={q} onChangeText={setQ} placeholder="Search vendors" accessibilityLabel="Search vendors" autoFocus />
            <ScrollView style={{ maxHeight: 340 }}>
              {list.map((v) => {
                const on = v.id === Number(value);
                return (
                  <Pressable key={v.id} onPress={() => pick(v)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={v.name}
                    style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: on ? colors.brand[50] : hovered ? colors.gray[50] : 'transparent' })}>
                    <Ionicons name={v.kind === 'contractor' ? 'construct-outline' : v.kind === 'consultant' ? 'school-outline' : 'business-outline'} size={16} color={on ? BRAND : colors.gray[600]} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: colors.gray[900] }}>{v.name}</Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[500] }}>
                        {[v.kind === 'vendor' ? 'Vendor' : v.kind === 'contractor' ? 'Contractor' : 'Consultant', v.trade, v.contact_name, v.phone].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {on && <Ionicons name="checkmark" size={16} color={BRAND} />}
                  </Pressable>
                );
              })}
              {!list.length && <Text style={{ padding: 8, fontSize: 13, color: colors.gray[500] }}>{q ? 'No vendor by that name yet.' : 'No vendors yet.'}</Text>}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
              <Pressable onPress={() => setAdding(true)} accessibilityRole="button" accessibilityLabel={q ? `Add ${q} as a new vendor` : 'Add a new vendor'}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: colors.brand[50] }}>
                <Ionicons name="add" size={16} color={BRAND} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: BRAND }}>{q ? `Add "${q.trim()}"` : 'New vendor'}</Text>
              </Pressable>
              {(!!value || !!fallback) && (
                <Pressable onPress={() => pick(null)} accessibilityRole="button" accessibilityLabel={`Remove the ${kind === 'contractor' ? 'contractor' : 'vendor'}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: colors.gray[100] }}>
                  <Ionicons name="close" size={16} color={colors.gray[700]} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray[700] }}>Remove</Text>
                </Pressable>
              )}
            </View>
          </View>
        </Modal>
      )}
      <VendorEditor open={adding} businessId={businessId} initialName={q.trim()} kind={kind} onClose={() => setAdding(false)} onSaved={(v) => pick(v)} />
    </>
  );
}
