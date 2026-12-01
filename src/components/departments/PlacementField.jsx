import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useChat } from '../../context/ChatContext';
import { radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import PlacementPicker from './PlacementPicker';
import useStructure, { placeName } from './useStructure';

/**
 * A task's "Business › Department" in its window: shows it, offers a waiting suggestion, and lets someone allowed to
 * change it. Draws nothing for a task the server will not describe (not saved yet, or someone else's board).
 */
export default function PlacementField({ todoId }) {
  const colors = useColors();
  const { subscribe } = useChat();
  const real = Number.isInteger(todoId);
  const { structure } = useStructure(real);
  const [place, setPlace] = useState(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    if (!real) return;
    api.get(`/departments/tasks/${todoId}`, { __skipOops: true }).then((r) => setPlace(r.data)).catch(() => setPlace(null));
  }, [todoId, real]);
  useEffect(() => { setPlace(null); load(); }, [load]);
  useEffect(() => subscribe('todo:changed', (e) => { if (Number(e?.todoId) === todoId) load(); }), [subscribe, todoId, load]);

  if (!place || place.todo_id !== todoId || !structure) return <Text style={{ fontSize: 14, color: colors.gray[400] }}>—</Text>;

  const save = async (next) => {
    try {
      const res = await api.put(`/departments/tasks/${todoId}`, next, { __skipOops: true });
      setPlace(res.data);
      setOpen(false);
      showToast({ message: `Moved to ${placeName(structure, res.data.business_id, res.data.department_id)}`, tone: 'success', icon: 'git-network' });
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not move it', tone: 'error' });
    }
  };
  const label = place.business_id ? placeName(structure, place.business_id, place.department_id) : 'Unclassified';
  const suggestion = place.suggestion;
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={place.can_classify ? () => setOpen(true) : undefined} disabled={!place.can_classify} accessibilityLabel="Business and department"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: colors.gray[100] }}
      >
        <Text style={{ flex: 1, fontSize: 14, color: place.department_id ? colors.gray[900] : colors.gray[500] }}>{label}{place.inherited ? ' (from the main task)' : ''}</Text>
        {place.can_classify && <Ionicons name="chevron-down" size={15} color={colors.gray[500]} />}
      </Pressable>
      {!!suggestion && place.can_classify && (
        <Pressable onPress={() => save({ business_id: suggestion.business_id, department_id: suggestion.department_id })} accessibilityLabel="Use the suggested department">
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>
            Suggested: {placeName(structure, suggestion.business_id, suggestion.department_id)} ({suggestion.reason}) <Text style={{ color: BRAND, fontWeight: '700' }}>Use</Text>
          </Text>
        </Pressable>
      )}
      <PlacementPicker
        open={open} structure={structure} initial={place} fixedBusiness={place.personal ? null : place.business_id}
        note={place.personal ? 'For a personal to-do the business is only a label: who can see it does not change.' : null}
        onSave={save} onClose={() => setOpen(false)}
      />
    </View>
  );
}
