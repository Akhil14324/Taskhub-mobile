import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, Card, Input, Pill } from './parts';
import BottomSheet from '../BottomSheet';
import { codeOf, placeOf } from './codes';
import AbbrText from '../glossary/AbbrText';

/** "Waits for" and "Unblocks" for a department task: code, name, department, status, dates; tap to open; add or remove with a search that takes codes. */
export default function DependencyLinks({ todo, onOpen, mayEdit }) {
  const colors = useColors();
  const [d, setD] = useState(null);
  const [add, setAdd] = useState(null); // 'waits_for' | 'unblocks'
  const [q, setQ] = useState(''); const [hits, setHits] = useState([]);
  const load = useCallback(() => api.get(`/department-tools/tasks/${todo.id}/links`, { __skipOops: true }).then((r) => setD(r.data)).catch(() => setD(null)), [todo.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!add || q.trim().length < 2) { setHits([]); return undefined; } const t = setTimeout(() => api.get('/department-tools/search', { params: { business_id: todo.business_id, q }, __skipOops: true }).then((r) => setHits(r.data.filter((h) => h.id !== todo.id))).catch(() => setHits([])), 250); return () => clearTimeout(t); }, [q, add, todo.business_id, todo.id]);
  const change = async (method, other, direction) => {
    try { await api.request({ method, url: `/department-tools/tasks/${todo.id}/links`, data: { other_id: other, direction }, __skipOops: true }); setAdd(null); setQ(''); await load(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not change the link', tone: 'error' }); }
  };
  if (!d || !todo.business_id) return null;
  const Section = ({ title, rows, dir }) => (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>{title} ({rows.length})</Text>
        {mayEdit && <Button small icon="add" label="Add" onPress={() => { setAdd(dir); setQ(''); }} />}
      </View>
      {!rows.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>Nothing yet.</Text>}
      {rows.map((r) => (
        <View key={r.id + r.source} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable onPress={() => onOpen?.(r.id)} accessibilityRole="button" accessibilityLabel={`${r.code || ''} ${r.title}`} style={{ flex: 1, paddingVertical: 6 }}>
            <AbbrText style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{r.code ? `${r.code}  ` : ''}{r.title}</AbbrText>
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>{r.department || ''} · {r.status}{r.due_date ? ` · due ${String(r.due_date).slice(0, 10)}` : ''}</Text>
          </Pressable>
          {mayEdit && <Pressable onPress={async () => { if (await confirmDialog({ title: 'Remove this link?', message: `${r.code || ''} ${r.title}`, confirmLabel: 'Remove', destructive: true })) change('delete', r.id, dir); }} accessibilityRole="button" accessibilityLabel="Remove link"><Ionicons name="close-circle-outline" size={18} color={colors.gray[400]} /></Pressable>}
        </View>
      ))}
    </View>
  );
  return (
    <Card>
      <Section title="Waits for" rows={d.waits_for} dir="waits_for" />
      <Section title="Unblocks" rows={d.unblocks} dir="unblocks" />
      <BottomSheet visible={!!add} onClose={() => setAdd(null)} avoidKeyboard>
        <View style={{ padding: spacing.md, gap: spacing.sm }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{add === 'waits_for' ? `${codeOf(todo.id) || ''} waits for` : `${codeOf(todo.id) || ''} unblocks`}</Text>
          <Input value={q} onChangeText={setQ} placeholder="A code (A2.03), or words from the name" autoFocus />
          {hits.slice(0, 10).map((h) => (
            <Pressable key={h.id} onPress={() => change('post', h.id, add)} accessibilityRole="button" style={{ paddingVertical: 8 }}>
              <Text style={{ fontSize: 14, color: BRAND, fontWeight: '600' }}>{h.code}  {h.title}</Text>
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>{h.department || ''} · {h.status}</Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </Card>
  );
}

/** Move a department task (a step or a category) and say what it is now called, with an Undo for 10 seconds. */
export async function moveTask(id, body, onMoved) {
  try {
    const r = await api.post(`/department-tools/tasks/${id}/move`, body, { __skipOops: true }); const out = r.data;
    showToast({ message: `${out.from} is now ${out.to}${out.note ? `. ${out.note}` : ''}`, duration: 10000, action: { label: 'Undo', onPress: async () => { try { await api.post(`/department-tools/tasks/${id}/move`, out.undo, { __skipOops: true }); onMoved?.(); } catch { /* the toast is only a convenience */ } } } });
    onMoved?.();
    return out;
  } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not move it', tone: 'error' }); return null; }
}

/** Up, down and Move... for a step, with an Undo for 10 seconds. Codes renumber; links stay with their tasks. */
export function OrderControls({ todo, onMoved, mayEdit }) {
  const colors = useColors();
  const [sheet, setSheet] = useState(false);
  const [cats, setCats] = useState([]); const [cat, setCat] = useState(''); const [pos, setPos] = useState('');
  if (!mayEdit || !todo.business_id) return null;
  const run = (body) => moveTask(todo.id, body, onMoved);
  const place = placeOf(todo.id); // from the sibling codes, so a category (C12) moves one place, not to the top
  const openSheet = async () => {
    setSheet(true);
    try { const r = await api.get('/department-tools/search', { params: { business_id: todo.business_id, q: (codeOf(todo.id) || 'C').split('.')[0].replace(/\d+$/, '') + '' }, __skipOops: true }); setCats(r.data.filter((x) => /^[A-Za-z]+\d+$/.test(x.code))); } catch { setCats([]); }
  };
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <Button small icon="arrow-up" accessibilityLabel="Move up one place" disabled={!place || place.index <= 0} onPress={() => place && run({ index: place.index - 1 })} />
      <Button small icon="arrow-down" accessibilityLabel="Move down one place" disabled={!place || place.index >= place.count - 1} onPress={() => place && run({ index: place.index + 1 })} />
      <Button small icon="swap-vertical" label="Move to..." onPress={openSheet} />
      <BottomSheet visible={sheet} onClose={() => setSheet(false)} avoidKeyboard>
        <View style={{ padding: spacing.md, gap: spacing.sm }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>Move {codeOf(todo.id)}</Text>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>Pick the category (or leave it) and the place, for example 5 to make it step 05. Links do not change.</Text>
          <Input value={cat} onChangeText={setCat} placeholder="Category code, e.g. C3 (empty = same category)" />
          <Input value={pos} onChangeText={setPos} placeholder="Place number, e.g. 5" keyboardType="number-pad" />
          <Button tone="solid" label="Move" disabled={!pos} onPress={async () => {
            let parent_id;
            if (cat.trim()) { const f = (await api.get('/department-tools/search', { params: { business_id: todo.business_id, q: cat.trim() }, __skipOops: true }).catch(() => ({ data: [] }))).data.find((x) => x.code.toUpperCase() === cat.trim().toUpperCase()); if (!f) { showToast({ message: 'No category with that code', tone: 'error' }); return; } parent_id = f.id; }
            setSheet(false); run({ ...(parent_id ? { parent_id } : {}), index: Math.max(0, parseInt(pos, 10) - 1) });
          }} />
        </View>
      </BottomSheet>
    </View>
  );
}
