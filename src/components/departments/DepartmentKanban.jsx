import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, PALETTE } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, Card, Input, Select } from './parts';
import { codeOf } from './codes';
import { ColumnsManager, showValue } from './CustomColumns';
import useDirectory from '../../hooks/useDirectory';
import AbbrText from '../glossary/AbbrText';

const COLORS = ['grey', 'orange', 'red', 'purple', 'blue', 'green', 'aquamarine', 'pink', 'brown', 'black'];
const MAPS = [['todo', 'Not started'], ['in_progress', 'Working on it'], ['blocked', 'Waiting'], ['in_review', 'For approval'], ['on_hold', 'On hold'], ['done', 'Done']];
const hexOf = (n) => PALETTE[n]?.hex || PALETTE.grey.hex;

/** The editor for a department's status columns: add, rename, recolour, reorder, archive. Labels sit on the six stored statuses. */
function ColumnsEditor({ departmentId, open, onClose, onChanged }) {
  const colors = useColors();
  const [cols, setCols] = useState([]);
  const [name, setName] = useState(''); const [maps, setMaps] = useState('in_progress');
  const load = useCallback(() => api.get(`/department-tools/departments/${departmentId}/status-labels`, { __skipOops: true }).then((r) => setCols(r.data)).catch(() => {}), [departmentId]);
  useEffect(() => { if (open) load(); }, [open, load]);
  const call = async (fn) => { try { await fn(); await load(); onChanged?.(); } catch (e) { showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' }); } };
  const move = (i, d) => { const ids = cols.map((c) => c.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; call(() => api.put(`/department-tools/departments/${departmentId}/status-labels/order`, { ids }, { __skipOops: true })); };
  return (
    <BottomSheet visible={open} onClose={onClose} avoidKeyboard>
      <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.gray[900] }}>Status columns</Text>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>Renaming changes no data: each column stands for one of the six statuses.</Text>
        {cols.map((c, i) => (
          <Card key={c.id}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: hexOf(c.color) }} />
              <Input defaultValue={c.label} onEndEditing={(e) => e.nativeEvent.text !== c.label && call(() => api.patch(`/department-tools/departments/${departmentId}/status-labels/${c.id}`, { label: e.nativeEvent.text }, { __skipOops: true }))} style={{ flex: 1 }} accessibilityLabel={`Name of column ${c.label}`} />
              <Button small icon="arrow-up" accessibilityLabel="Move earlier" onPress={() => move(i, -1)} />
              <Button small icon="arrow-down" accessibilityLabel="Move later" onPress={() => move(i, 1)} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Select label="Colour" value={c.color} onChange={(v) => call(() => api.patch(`/department-tools/departments/${departmentId}/status-labels/${c.id}`, { color: v }, { __skipOops: true }))} options={COLORS.map((x) => [x, x])} />
              <Select label="Stands for" value={c.maps_to} onChange={(v) => call(() => api.patch(`/department-tools/departments/${departmentId}/status-labels/${c.id}`, { maps_to: v }, { __skipOops: true }))} options={MAPS} />
              <Button small label="Archive" tone="danger" onPress={async () => { if (await confirmDialog({ title: `Archive "${c.label}"?`, message: 'Cards in it show in the first column for the same status.', confirmLabel: 'Archive', destructive: true })) call(() => api.patch(`/department-tools/departments/${departmentId}/status-labels/${c.id}`, { archived: true }, { __skipOops: true })); }} />
            </View>
          </Card>
        ))}
        <Card>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray[800] }}>Add a column</Text>
          <Input value={name} onChangeText={setName} placeholder="Name, e.g. Waiting on drawings" />
          <Select label="Stands for" value={maps} onChange={setMaps} options={MAPS} />
          <Button tone="solid" label="Add column" disabled={!name.trim()} onPress={() => call(async () => { await api.post(`/department-tools/departments/${departmentId}/status-labels`, { label: name.trim(), maps_to: maps, color: 'grey' }, { __skipOops: true }); setName(''); })} />
        </Card>
      </ScrollView>
    </BottomSheet>
  );
}

/**
 * A Kanban by the department's status columns. Each card has a Move to menu (works on every screen); moving it sets the status
 * the column stands for, and Done runs the normal completion, so the road to opening follows. Editors change the columns.
 */
export default function DepartmentKanban({ departmentId, mayEdit, onOpen, version }) {
  const colors = useColors();
  const [data, setData] = useState(null);
  const [editor, setEditor] = useState(false);
  const [fields, setFields] = useState(false);
  const [custom, setCustom] = useState({ cols: [], vals: {} });
  const dir = useDirectory(); const people = Array.isArray(dir.users) ? dir.users : Array.isArray(dir) ? dir : [];
  const loadCustom = useCallback(() => Promise.all([
    api.get(`/department-tools/departments/${departmentId}/columns`, { __skipOops: true }),
    api.get(`/department-tools/departments/${departmentId}/column-values`, { __skipOops: true }),
  ]).then(([c, v]) => setCustom({ cols: c.data, vals: v.data })).catch(() => {}), [departmentId]);
  useEffect(() => { loadCustom(); }, [loadCustom, version]);
  const load = useCallback(() => api.get(`/department-tools/departments/${departmentId}/kanban`, { __skipOops: true }).then((r) => setData(r.data)).catch(() => setData({ columns: [], total: 0 })), [departmentId]);
  useEffect(() => { setData(null); load(); }, [load, version]);
  const move = async (card, labelId) => {
    try { await api.post(`/department-tools/tasks/${card.id}/card`, { label_id: Number(labelId) }, { __skipOops: true }); showToast({ message: 'Moved' }); load(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not move it', tone: 'error' }); }
  };
  if (!data) return <Text style={{ color: colors.gray[500] }}>Loading...</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 13, color: colors.gray[600] }}>{data.total} tasks and steps by status. Move a card with its menu.</Text>
        {mayEdit && <Button small icon="settings-outline" label="Status columns" onPress={() => setEditor(true)} />}
        {mayEdit && <Button small icon="add-circle-outline" label="Your own columns" onPress={() => setFields(true)} />}
      </View>
      <ScrollView horizontal>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          {data.columns.map((col) => (
            <View key={col.id} style={{ width: 270, borderRadius: radius.lg, backgroundColor: colors.gray[50], padding: 8, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: hexOf(col.color) }} />
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: colors.gray[800] }}>{col.label}</Text>
                <Text style={{ fontSize: 12, color: colors.gray[500] }}>{col.cards.length}</Text>
              </View>
              <ScrollView style={{ maxHeight: 520 }} nestedScrollEnabled>
                <View style={{ gap: 6 }}>
                  {col.cards.slice(0, 80).map((c) => (
                    <View key={c.id} style={{ backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], padding: 8, gap: 4 }}>
                      <Pressable onPress={() => onOpen?.(c.id)} accessibilityRole="button" accessibilityLabel={`Open ${c.title}`}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.brand[700] || colors.gray[600] }}>{c.code || codeOf(c.id) || ''}</Text>
                        <AbbrText numberOfLines={3} style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{c.title}</AbbrText>
                      </Pressable>
                      {custom.cols.map((cc) => { const t = showValue(cc, custom.vals[c.id]?.[cc.id], people); return t ? <Text key={cc.id} style={{ fontSize: 12, color: colors.gray[600] }}>{cc.title}: {t}</Text> : null; })}
                      {mayEdit && <Select label={`Move ${c.title}`} value={String(col.id)} onChange={(v) => v !== String(col.id) && move(c, v)} options={data.columns.map((x) => [String(x.id), x.label])} />}
                    </View>
                  ))}
                  {col.cards.length > 80 && <Text style={{ fontSize: 12, color: colors.gray[500] }}>and {col.cards.length - 80} more. Filter by category to see them.</Text>}
                </View>
              </ScrollView>
            </View>
          ))}
        </View>
      </ScrollView>
      <ColumnsManager departmentId={departmentId} open={fields} onClose={() => setFields(false)} onChanged={loadCustom} />
      <ColumnsEditor departmentId={departmentId} open={editor} onClose={() => setEditor(false)} onChanged={load} />
    </View>
  );
}
