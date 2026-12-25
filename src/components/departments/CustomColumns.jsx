import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import useDirectory from '../../hooks/useDirectory';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, Card, Input, Select } from './parts';

export const KIND_LABEL = { text: 'Text', number: 'Number', date: 'Date', person: 'Person', dropdown: 'Dropdown', link: 'Link' };

/** What a value looks like as text (cards, summaries). */
export function showValue(col, v, people = []) {
  if (v == null || v === '') return '';
  if (col.kind === 'person') return people.find((p) => String(p.id) === String(v))?.name || '';
  return String(v);
}

/** Editors add, rename and remove a department's own columns (text, number, date, person, dropdown, link). */
export function ColumnsManager({ departmentId, open, onClose, onChanged }) {
  const colors = useColors();
  const [cols, setCols] = useState([]);
  const [title, setTitle] = useState(''); const [kind, setKind] = useState('text'); const [options, setOptions] = useState('');
  const load = useCallback(() => api.get(`/department-tools/departments/${departmentId}/columns`, { __skipOops: true }).then((r) => setCols(r.data)).catch(() => {}), [departmentId]);
  useEffect(() => { if (open) load(); }, [open, load]);
  const call = async (fn, ok) => { try { await fn(); if (ok) showToast({ message: ok }); await load(); onChanged?.(); } catch (e) { showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' }); } };
  return (
    <BottomSheet visible={open} onClose={onClose} avoidKeyboard>
      <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.gray[900] }}>Your own columns</Text>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>Extra facts for this department's tasks, for example Drawing no., Site engineer or Approval link. They show on the Board cards and in the task window.</Text>
        {cols.map((c) => (
          <Card key={c.id}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Input defaultValue={c.title} style={{ flex: 1 }} accessibilityLabel={`Name of column ${c.title}`} onEndEditing={(e) => e.nativeEvent.text.trim() && e.nativeEvent.text !== c.title && call(() => api.patch(`/department-tools/departments/${departmentId}/columns/${c.id}`, { title: e.nativeEvent.text }, { __skipOops: true }), 'Renamed')} />
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>{KIND_LABEL[c.kind]}</Text>
              <Button small label="Remove" tone="danger" onPress={async () => { if (await confirmDialog({ title: `Remove "${c.title}"?`, message: 'The values stay stored but are no longer shown.', confirmLabel: 'Remove', destructive: true })) call(() => api.patch(`/department-tools/departments/${departmentId}/columns/${c.id}`, { archived: true }, { __skipOops: true }), 'Removed'); }} />
            </View>
            {c.kind === 'dropdown' && <Input defaultValue={(c.settings?.options || []).join(', ')} placeholder="Choices, separated by commas" onEndEditing={(e) => call(() => api.patch(`/department-tools/departments/${departmentId}/columns/${c.id}`, { settings: { options: e.nativeEvent.text.split(',').map((x) => x.trim()).filter(Boolean) } }, { __skipOops: true }), 'Choices saved')} />}
          </Card>
        ))}
        <Card>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray[800] }}>Add a column</Text>
          <Input value={title} onChangeText={setTitle} placeholder="Name, e.g. Drawing no." />
          <Select label="Type" value={kind} onChange={setKind} options={Object.entries(KIND_LABEL)} />
          {kind === 'dropdown' && <Input value={options} onChangeText={setOptions} placeholder="Choices, separated by commas" />}
          <Button tone="solid" label="Add column" disabled={!title.trim()} onPress={() => call(async () => { await api.post(`/department-tools/departments/${departmentId}/columns`, { title: title.trim(), kind, settings: kind === 'dropdown' ? { options: options.split(',').map((x) => x.trim()).filter(Boolean) } : {} }, { __skipOops: true }); setTitle(''); setOptions(''); }, 'Column added')} />
        </Card>
      </ScrollView>
    </BottomSheet>
  );
}

/** The department's own columns as fields in the task window. Saves each one when it is left. */
export function CustomFields({ todo, mayEdit }) {
  const colors = useColors();
  const dir = useDirectory(); const people = Array.isArray(dir.users) ? dir.users : Array.isArray(dir) ? dir : [];
  const [cols, setCols] = useState([]); const [vals, setVals] = useState({});
  const load = useCallback(async () => {
    if (!todo.department_id) return;
    try {
      const [c, v] = await Promise.all([
        api.get(`/department-tools/departments/${todo.department_id}/columns`, { __skipOops: true }),
        api.get(`/department-tools/departments/${todo.department_id}/column-values`, { __skipOops: true }),
      ]);
      setCols(c.data); setVals(v.data[todo.id] || {});
    } catch { setCols([]); }
  }, [todo.department_id, todo.id]);
  useEffect(() => { load(); }, [load]);
  const save = async (col, value) => {
    try { await api.put(`/department-tools/tasks/${todo.id}/columns/${col.id}`, { value }, { __skipOops: true }); setVals((v) => ({ ...v, [col.id]: value })); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  if (!cols.length) return null;
  return (
    <Card>
      <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Department columns</Text>
      {cols.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text style={{ width: 120, fontSize: 13, color: colors.gray[600] }}>{c.title}</Text>
          {c.kind === 'dropdown' || c.kind === 'person' ? (
            <Select label={c.title} value={String(vals[c.id] ?? '')} disabled={!mayEdit} onChange={(v) => save(c, v || null)}
              options={[['', 'None'], ...(c.kind === 'person' ? people.map((p) => [String(p.id), p.name]) : (c.settings?.options || []).map((o) => [o, o]))]} />
          ) : (
            <Input defaultValue={vals[c.id] == null ? '' : String(vals[c.id])} editable={!!mayEdit} style={{ flex: 1, minWidth: 140 }}
              placeholder={c.kind === 'date' ? 'YYYY-MM-DD' : c.kind === 'link' ? 'https://' : ''} keyboardType={c.kind === 'number' ? 'numeric' : 'default'}
              onEndEditing={(e) => { const t = e.nativeEvent.text.trim(); if (t !== String(vals[c.id] ?? '')) save(c, t || null); }} />
          )}
        </View>
      ))}
    </Card>
  );
}
