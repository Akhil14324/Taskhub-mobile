import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Dimensions } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize } from '../../theme/theme';
import Modal from '../Modal';
import { Chip } from '../kit';
import { Button, Select } from './parts';

/**
 * Pick a business and a department. `fixedBusiness`: a business task stays in its business.
 * onSave({ business_id, department_id }) — department_id null means Unclassified.
 */
export default function PlacementPicker({ open, title = 'Move to department', structure, initial, fixedBusiness, note, onSave, onClose }) {
  const colors = useColors();
  const [businessId, setBusinessId] = useState(null);
  const [departmentId, setDepartmentId] = useState(null);
  useEffect(() => {
    if (!open) return;
    setBusinessId(fixedBusiness || initial?.business_id || null);
    setDepartmentId(initial?.department_id || null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const choices = (structure?.businesses || []).filter((b) => (fixedBusiness ? b.id === fixedBusiness : b.can_label || b.id === businessId));
  const business = structure?.businesses.find((b) => b.id === businessId);
  return (
    <Modal open={open} onClose={onClose} title={title} width={560}>
      <ScrollView style={{ maxHeight: Dimensions.get('window').height * 0.65 }} contentContainerStyle={{ gap: spacing.md, padding: spacing.sm }}>
        {!!note && <Text style={{ fontSize: fontSize.sm, color: colors.gray[600] }}>{note}</Text>}
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500] }}>Business</Text>
          <Select
            label="Business" value={String(businessId || 'none')} disabled={!!fixedBusiness}
            options={[...(fixedBusiness ? [] : [['none', 'No business']]), ...choices.map((b) => [String(b.id), b.name])]}
            onChange={(v) => { setBusinessId(v === 'none' ? null : Number(v)); setDepartmentId(null); }}
          />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[500] }}>Department</Text>
          {business ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Chip label="Unclassified" active={!departmentId} onPress={() => setDepartmentId(null)} />
              {business.departments.map((d) => <Chip key={d.id} label={d.name} active={departmentId === d.id} onPress={() => setDepartmentId(d.id)} />)}
            </View>
          ) : <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }}>Choose a business to see its departments.</Text>}
        </View>
        <View style={{ alignSelf: 'flex-start' }}>
          <Button label="Save" icon="checkmark" tone="solid" onPress={() => onSave({ business_id: businessId, department_id: departmentId })} />
        </View>
      </ScrollView>
    </Modal>
  );
}
