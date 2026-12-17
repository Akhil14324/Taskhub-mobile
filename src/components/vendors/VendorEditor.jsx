import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import { Button, Input, Select } from '../departments/parts';
import { VENDOR_KINDS, useVendors } from './contact';

function Field({ label, children }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[600] }}>{label}</Text>
      {children}
    </View>
  );
}

const EMPTY = { name: '', kind: 'vendor', trade: '', contact_name: '', phone: '', whatsapp: '', email: '', notes: '' };

/**
 * Add or change a vendor profile (POST /vendors, PATCH /vendors/:id). Vendors never log in: this is the internal
 * team's address book. `vendor`: the one to change (null = new); `businessId`: the company a new one belongs to (a
 * picker is shown when it is not given). `onSaved(vendor)`.
 */
export default function VendorEditor({ open, vendor, businessId, initialName = '', kind, onClose, onSaved }) {
  const colors = useColors();
  const { businesses, refresh } = useVendors();
  const [form, setForm] = useState(EMPTY);
  const [biz, setBiz] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setForm(vendor ? { ...EMPTY, ...Object.fromEntries(Object.entries(vendor).map(([k, v]) => [k, v ?? ''])) } : { ...EMPTY, name: initialName, kind: kind || 'vendor' });
    setBiz(businessId ? String(businessId) : vendor?.business_id ? String(vendor.business_id) : String(businesses[0]?.id || ''));
  }, [open, vendor?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    if (!form.name.trim()) return showToast({ message: 'Give the vendor a name', tone: 'error' });
    setBusy(true);
    try {
      const body = { name: form.name, kind: form.kind, trade: form.trade, contact_name: form.contact_name, phone: form.phone, whatsapp: form.whatsapp, email: form.email, notes: form.notes };
      const res = vendor
        ? await api.patch(`/vendors/${vendor.id}`, body, { __skipOops: true })
        : await api.post('/vendors', { ...body, business_id: biz ? Number(biz) : null }, { __skipOops: true });
      await refresh();
      showToast({ message: vendor ? 'Vendor saved' : `${res.data.vendor.name} added`, tone: 'success' });
      onSaved?.(res.data.vendor);
      onClose();
    } catch (e) {
      // A vendor of that name already exists: use it.
      if (e?.response?.status === 409 && e.response.data?.vendor && !vendor) {
        showToast({ message: `${e.response.data.vendor.name} is already in the list; it is used`, tone: 'info' });
        onSaved?.(e.response.data.vendor);
        onClose();
      } else {
        showToast({ message: e?.response?.data?.error || 'Could not save the vendor', tone: 'error' });
      }
    } finally {
      setBusy(false);
    }
  };
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title={vendor ? 'Vendor details' : 'New vendor or contractor'} width={500}>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: spacing.sm, padding: spacing.md }}>
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>Vendors do not use TaskHub. Keep their details here so the person who talks to them can call, WhatsApp or email in one tap.</Text>
        <Field label="Company or person"><Input value={form.name} onChangeText={set('name')} placeholder="e.g. SafeFire Pvt Ltd" accessibilityLabel="Vendor name" autoFocus={!vendor} /></Field>
        <Field label="What they are">
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {VENDOR_KINDS.map(([k, label]) => {
              const on = form.kind === k;
              return (
                <Pressable key={k} onPress={() => set('kind')(k)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: on ? BRAND : colors.gray[300], backgroundColor: on ? colors.brand[50] : 'transparent' }}>
                  <Text style={{ fontSize: 13, fontWeight: on ? '700' : '500', color: colors.gray[900] }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Field>
        {!vendor && !businessId && businesses.length > 0 && (
          <Field label="Company it works for">
            <Select label="Company" value={biz} options={[...businesses.map((b) => [String(b.id), b.name]), ['', 'Not tied to a company']]} onChange={setBiz} />
          </Field>
        )}
        <Field label="Trade"><Input value={form.trade} onChangeText={set('trade')} placeholder="e.g. Fire safety, Civil works" accessibilityLabel="Trade" /></Field>
        <Field label="Contact person"><Input value={form.contact_name} onChangeText={set('contact_name')} placeholder="Who we talk to" accessibilityLabel="Contact person" /></Field>
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <View style={{ flexGrow: 1, flexBasis: 160 }}><Field label="Phone"><Input value={form.phone} onChangeText={set('phone')} placeholder="+91 98480 12345" accessibilityLabel="Phone" keyboardType="phone-pad" /></Field></View>
          <View style={{ flexGrow: 1, flexBasis: 160 }}><Field label="WhatsApp (if different)"><Input value={form.whatsapp} onChangeText={set('whatsapp')} placeholder="Same as phone" accessibilityLabel="WhatsApp number" keyboardType="phone-pad" /></Field></View>
        </View>
        <Field label="Email"><Input value={form.email} onChangeText={set('email')} placeholder="name@company.com" accessibilityLabel="Email" keyboardType="email-address" autoCapitalize="none" /></Field>
        <Field label="Notes"><Input value={form.notes} onChangeText={set('notes')} placeholder="Payment terms, site rules, who else to call ..." accessibilityLabel="Notes" multiline style={{ minHeight: 64 }} /></Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} />
          <Button label={vendor ? 'Save' : 'Add vendor'} tone="solid" onPress={save} disabled={busy || !form.name.trim()} />
        </View>
      </ScrollView>
    </Modal>
  );
}
