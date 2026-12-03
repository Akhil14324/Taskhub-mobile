import { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, fontSize } from '../../theme/theme';
import { Chip } from '../kit';
import { placeName } from './useStructure';

/**
 * The suggestion for a to-do while it is typed: the keyword and history rules after a pause (free), or AI when asked.
 * Returns { suggestion, ask(), asking }.
 */
export function useSuggestion({ enabled, title, notes, businessId, assigneeId }) {
  const [suggestion, setSuggestion] = useState(null);
  const [asking, setAsking] = useState(false);
  const seq = useRef(0);
  const request = (ai) => api.post('/departments/suggest', { title, notes, business_id: businessId || undefined, assignee_id: assigneeId || undefined, ai }, { __skipOops: true, timeout: 45000 });
  useEffect(() => {
    const mine = ++seq.current;
    setSuggestion(null);
    if (!enabled || !title || title.trim().length < 6) return undefined;
    const t = setTimeout(() => {
      request(false).then((r) => { if (mine === seq.current && r.data.suggestion?.department_id) setSuggestion(r.data.suggestion); }).catch(() => {});
    }, 700);
    return () => clearTimeout(t);
  }, [enabled, title, notes, businessId, assigneeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const ask = async () => {
    if (!title?.trim()) return null;
    setAsking(true);
    const mine = ++seq.current;
    try {
      const r = await request(true);
      const found = r.data.suggestion;
      if (mine === seq.current) setSuggestion(found?.department_id ? found : null);
      return found;
    } finally {
      setAsking(false);
    }
  };
  return { suggestion, ask, asking };
}

/**
 * The department picker inside quick add. A business task lists that business's departments; a personal to-do first
 * picks which business it is about (a label only). value: { business_id, department_id }.
 */
export default function QuickAddPlacement({ structure, businessId, value, onChange, suggestion, onAsk, asking, required }) {
  const colors = useColors();
  const labelId = businessId || value.business_id || null;
  const business = structure?.businesses.find((b) => b.id === labelId);
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm };
  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
      {!businessId && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="always">
          <Chip small label="No business" active={!value.business_id} onPress={() => onChange({ business_id: null, department_id: null })} />
          {structure.businesses.filter((b) => b.can_label).map((b) => (
            <Chip key={b.id} small icon="briefcase-outline" label={b.name} active={value.business_id === b.id} onPress={() => onChange({ business_id: b.id, department_id: null })} />
          ))}
        </ScrollView>
      )}
      {business ? (
        <ScrollView style={{ maxHeight: 130 }} contentContainerStyle={row} keyboardShouldPersistTaps="always">
          {!required && <Chip small label="Unclassified" active={!value.department_id} onPress={() => onChange({ ...value, department_id: null })} />}
          {business.departments.map((d) => <Chip key={d.id} small label={d.name} active={value.department_id === d.id} onPress={() => onChange({ business_id: businessId ? null : business.id, department_id: d.id })} />)}
        </ScrollView>
      ) : <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }}>For a personal to-do, picking a business only labels it. It stays private.</Text>}
      <View style={row}>
        <Chip small icon="sparkles-outline" label={asking ? 'Thinking…' : structure.ai ? 'Suggest with AI' : 'Suggest'} onPress={asking ? undefined : onAsk} />
        {!!suggestion && <Chip small icon="bulb-outline" label={`Use ${placeName(structure, suggestion.business_id, suggestion.department_id)}`} onPress={() => onChange({ business_id: businessId ? null : suggestion.business_id, department_id: suggestion.department_id })} />}
      </View>
    </View>
  );
}
