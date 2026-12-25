import { useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import AnimatedPressable from '../AnimatedPressable';
import { Button, Check, Input } from './parts';

/**
 * Pick what one step waits for, among the other steps of the same chart. PUT /todos/:id/depends-on.
 * "+ New task" makes a task it should wait for (a step next to this one, or a task of the same department) and ticks
 * it; the link itself is saved with Save, like any other tick.
 */
export default function WaitsForSheet({ item, siblings, onClose, onSaved }) {
  const colors = useColors();
  const [picked, setPicked] = useState(() => new Set((item.depends_on || []).map((d) => d.id)));
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState(null); // null = the new-task line is closed
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState([]); // tasks made in this window, shown first
  // What it already waits for first (as it was when the window opened), then the rest; a search narrows both.
  const [first] = useState(() => new Set((item.depends_on || []).map((d) => d.id)));
  const choices = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const fits = (s) => s.id !== item.id && (!needle || s.title.toLowerCase().includes(needle));
    const list = siblings.filter(fits);
    return [...made.filter(fits), ...list.filter((s) => first.has(s.id)), ...list.filter((s) => !first.has(s.id))];
  }, [siblings, made, item.id, q, first]);
  const flip = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // Where a new task goes: beside this step under the same task, or (for a task) in the same department.
  const parent = item.parent_id ? siblings.find((s) => s.id === item.parent_id) : null;
  const where = item.parent_id
    ? (parent ? `It is added as a step of "${parent.title}".` : 'It is added as a step next to this one.')
    : `It is added to ${item.department_name || 'this department'}.`;

  const openDraft = () => setDraft(q.trim());
  const make = async () => {
    const title = (draft || '').trim();
    if (!title || making) return;
    setMaking(true);
    try {
      const body = item.parent_id
        ? { title, parent_id: item.parent_id }
        : { title, ...(item.business_id ? { business_id: item.business_id, department_id: item.department_id || undefined } : {}) };
      const res = await api.post('/todos', body, { __skipOops: true });
      const id = res.data?.id ?? res.data?.todo?.id;
      if (!id) throw new Error('The server did not say which task it made');
      setMade((m) => [{ id, title, is_done: false, fresh: true }, ...m]);
      setPicked((s) => new Set(s).add(id));
      setDraft('');
      setQ('');
      showToast({ message: `Made "${title}" and ticked it. Save to make this wait for it.`, tone: 'success' });
    } catch (e) {
      showToast({ message: e?.response?.data?.error || e?.message || 'Could not make the task', tone: 'error' });
    } finally {
      setMaking(false);
    }
  };

  // A task made here exists even if the window is cancelled, so the lists are reloaded to show it.
  const close = () => { if (made.length) onSaved(); onClose(); };
  const save = async () => {
    setSaving(true);
    try {
      // Links to tasks outside this chart are kept as they are.
      const here = new Set([...siblings, ...made].map((s) => s.id));
      const outside = (item.depends_on || []).map((d) => d.id).filter((id) => !here.has(id));
      const ids = [...new Set([...outside, ...picked])];
      const res = await api.put(`/todos/${item.id}/depends-on`, { ids }, { __skipOops: true });
      const moved = res.data?.moved?.length || 0;
      showToast({ message: moved ? `Saved. ${moved} task${moved === 1 ? '' : 's'} moved to start after what they wait for.` : 'Saved', tone: 'success' });
      onSaved();
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' });
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={close} title={`What "${item.title}" waits for`} width={480}>
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>It stays Blocked until every ticked step is done, then it becomes Ready to start and its owner is told.</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {siblings.length > 8 && (
            <View style={{ flex: 1 }}>
              <Input value={q} onChangeText={setQ} placeholder="Search tasks and steps" accessibilityLabel="Search tasks and steps" />
            </View>
          )}
          {draft === null && (
            <AnimatedPressable
              onPress={openDraft} accessibilityRole="button" accessibilityLabel="New task it waits for"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 38, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300], marginLeft: siblings.length > 8 ? 0 : 'auto' }}
            >
              <Ionicons name="add" size={18} color={BRAND} />
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray[800] }}>New task</Text>
            </AnimatedPressable>
          )}
        </View>
        {draft !== null && (
          <View style={{ gap: 4, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.gray[50] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              {making ? <ActivityIndicator size="small" color={BRAND} /> : <Ionicons name="add" size={18} color={colors.gray[500]} />}
              <View style={{ flex: 1 }}>
                <Input
                  autoFocus value={draft} onChangeText={setDraft} onSubmitEditing={make} blurOnSubmit={false} editable={!making}
                  placeholder="Name of the new task" accessibilityLabel="Name of the new task it waits for"
                  onKeyPress={(e) => { if (e.nativeEvent?.key === 'Escape') { e.stopPropagation?.(); setDraft(null); } }}
                />
              </View>
              <Button small tone="solid" label="Add" onPress={make} disabled={making || !draft.trim()} accessibilityLabel="Add the new task and tick it" />
              <AnimatedPressable onPress={() => setDraft(null)} accessibilityRole="button" accessibilityLabel="Close the new task line" style={{ padding: 4 }}>
                <Ionicons name="close" size={16} color={colors.gray[500]} />
              </AnimatedPressable>
            </View>
            <Text style={{ fontSize: 12, color: colors.gray[600] }}>{where} It is ticked here at once.</Text>
          </View>
        )}
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>{picked.size ? `Waits for ${picked.size}` : 'Waits for nothing'}</Text>
        <ScrollView style={{ maxHeight: 360 }}>
          {!choices.length && (
            <View style={{ paddingVertical: 8, gap: 6, alignItems: 'flex-start' }}>
              <Text style={{ fontSize: 13, color: colors.gray[500] }}>Nothing matches.</Text>
              {!!q.trim() && draft === null && <Button small icon="add" label={`Make "${q.trim()}"`} onPress={openDraft} />}
            </View>
          )}
          {choices.map((s) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
              <Check on={picked.has(s.id)} onPress={() => flip(s.id)} label={`${picked.has(s.id) ? 'Stop waiting for' : 'Wait for'} ${s.title}`} />
              <Text style={{ flex: 1, fontSize: 13, color: colors.gray[900] }}>{s.title}</Text>
              {s.fresh && <Text style={{ fontSize: 12, fontWeight: '600', color: BRAND }}>New</Text>}
              {s.is_done && <Text style={{ fontSize: 12, color: colors.green[700] }}>Done</Text>}
            </View>
          ))}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={close} disabled={saving} />
          <Button tone="solid" label="Save" onPress={save} disabled={saving} />
        </View>
      </View>
    </Modal>
  );
}
