import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button, Input, Select } from '../departments/parts';
import AbbrText from '../glossary/AbbrText';

const KINDS = [['work', 'Work'], ['decision', 'Decision'], ['approval', 'Approval / licence'], ['order', 'Order'], ['delivery', 'Delivery'], ['gate', 'Check / gate']];

/** Pick steps by code or name: what the new step waits for, or what has to wait for it. */
function StepPicker({ programmeId, label, hint, picked, onChange }) {
  const colors = useColors();
  const [q, setQ] = useState(''); const [hits, setHits] = useState([]);
  useEffect(() => {
    if (!q.trim()) { setHits([]); return undefined; }
    const t = setTimeout(() => api.get(`/programmes/${programmeId}/resolve`, { params: { q }, __skipOops: true }).then((r) => setHits(r.data.matches || [])).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, programmeId]);
  const add = (h) => { if (!picked.some((p) => p.id === h.id)) onChange([...picked, { id: h.id, label: `${h.code ? `${h.code}  ` : ''}${h.name}` }]); setQ(''); setHits([]); };
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>{label}</Text>
      {!!hint && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{hint}</Text>}
      {picked.map((p) => (
        <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AbbrText style={{ flex: 1, fontSize: 13, color: colors.gray[900] }}>{p.label}</AbbrText>
          <Text onPress={() => onChange(picked.filter((x) => x.id !== p.id))} accessibilityRole="button" style={{ fontSize: 12, color: colors.gray[600], fontWeight: '700' }}>Remove</Text>
        </View>
      ))}
      <Input value={q} onChangeText={setQ} placeholder="Search a code (C12.14) or a name" accessibilityLabel={label} />
      {hits.slice(0, 6).map((h) => (
        <Pressable key={h.id} onPress={() => add(h)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
          <Text style={{ fontSize: 13, color: BRAND }}>{h.code ? `${h.code}  ` : ''}{h.name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Add a step the plan missed. It becomes a real step of the network (so the opening date, float and critical road count it)
 * and a task in its work category, with a code. A step needs something that waits for it to be able to move the opening, so
 * the form asks for both what it waits for and what it holds up.
 */
export default function AddStepSheet({ visible, programmeId, road, departments, floors, onClose, onAdded, start, edit }) {
  const colors = useColors();
  const [name, setName] = useState(''); const [dept, setDept] = useState(''); const [cat, setCat] = useState('');
  const [kind, setKind] = useState('work'); const [days, setDays] = useState('1'); const [floor, setFloor] = useState(''); const [note, setNote] = useState('');
  const [waits, setWaits] = useState([]); const [unblocks, setUnblocks] = useState([]);
  const [cats, setCats] = useState([]); const [busy, setBusy] = useState(false);

  useEffect(() => { // fixing a step: start from what it is now
    if (!visible || !edit) return undefined;
    const fl = floors.find((f) => f.code === edit.floor || f.name === edit.floor);
    setName(edit.name || ''); setKind(edit.kind && edit.kind !== 'milestone' ? edit.kind : 'work'); setFloor(fl ? fl.code : ''); setNote(edit.note || '');
    setDept(edit.department_id ? String(edit.department_id) : ''); setWaits([]); setUnblocks([]);
    let live = true; setCat('');
    if (edit.todo_id) api.get(`/todos/${edit.todo_id}`, { __skipOops: true }).then((r) => { const t = r.data?.todo || r.data; if (live && t?.parent_id) setWantCat(String(t.parent_id)); }).catch(() => {});
    return () => { live = false; };
  }, [visible, edit, floors]);
  const [wantCat, setWantCat] = useState('');
  useEffect(() => { if (wantCat && cats.some((c) => String(c.id) === wantCat)) { setCat(wantCat); setWantCat(''); } }, [cats, wantCat]);

  useEffect(() => { // start from a step: the new one follows it
    if (!visible || edit) return;
    setName(''); setKind('work'); setDays('1'); setFloor(''); setNote(''); setCat(''); setUnblocks([]);
    setWaits(start ? [{ id: start.id, label: `${start.code ? `${start.code}  ` : ''}${start.name}` }] : []);
    setDept(start?.department_id ? String(start.department_id) : '');
  }, [visible, start, edit]);

  const department = useMemo(() => departments.find((d) => String(d.id) === dept), [departments, dept]);
  useEffect(() => { // the department's work categories: the top-level codes (C12) of its letter
    setCats([]); setCat('');
    if (!department) return undefined;
    const letter = department.code_letter || department.letter || (department.name || '').charAt(0);
    let live = true;
    api.get('/department-tools/search', { params: { business_id: road.programme.business_id, q: letter }, __skipOops: true })
      .then((r) => { if (live) setCats((r.data || []).filter((x) => /^[A-Za-z]+\d+$/.test(x.code || '') && (!x.department || x.department === department.name))); })
      .catch(() => {});
    return () => { live = false; };
  }, [department, road.programme.business_id]);

  const ok = name.trim() && dept && cat && !busy;
  const saveEdit = async () => {
    setBusy(true);
    try {
      await api.patch(`/programmes/${programmeId}/activities/${edit.id}`, { name: name.trim(), kind, floor_code: floor || null, department_id: Number(dept), ...(edit.todo_id ? { category_todo_id: Number(cat) } : {}) }, { __skipOops: true });
      showToast({ message: 'Saved. The plan is worked out again.' }); onAdded?.({ id: edit.id }); onClose();
    } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (edit) return saveEdit();
    setBusy(true);
    try {
      const r = await api.post(`/programmes/${programmeId}/activities`, {
        name: name.trim(), department_id: Number(dept), category_todo_id: Number(cat), kind, duration_days: Number(days) || 0, floor_code: floor || undefined, note: note.trim() || undefined,
        waits_for: waits.map((w) => w.id), unblocks: unblocks.map((w) => w.id),
      }, { __skipOops: true });
      showToast({ message: `${r.data.code ? `${r.data.code} added. ` : 'Added. '}${r.data.note || 'The dates are worked out again.'}`, duration: 6000 });
      onAdded?.(r.data); onClose();
    } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not add the step', tone: 'error' }); }
    finally { setBusy(false); }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} avoidKeyboard>
      <ScrollView style={{ maxHeight: 680 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.gray[900] }}>{edit ? 'Fix this step' : 'Add a step to the plan'}</Text>
        <Text style={{ fontSize: 13, color: colors.gray[600] }}>{edit ? 'Change the name, kind, floor, department or category. Its task follows, and its code can change when it moves. What it waits for stays as it is: change that in the step.' : 'It joins the chain: the opening date, float and critical road count it, and it gets a task and a code. Lengths are estimates.'}</Text>
        <Input value={name} onChangeText={setName} placeholder="What is the step? e.g. Extra shuttering inspection" accessibilityLabel="Name of the step" />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Select label="Department" value={dept} onChange={setDept} options={[['', 'Choose...'], ...departments.map((d) => [String(d.id), d.name])]} />
          <Select label="Category" value={cat} onChange={setCat} disabled={!dept} options={[['', dept ? (cats.length ? 'Choose...' : 'Loading...') : 'Pick a department first'], ...cats.map((c) => [String(c.id), `${c.code}  ${c.title}`])]} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Select label="Kind" value={kind} onChange={setKind} options={KINDS} />
          <Select label="Floor" value={floor} onChange={setFloor} options={[['', 'No floor'], ...floors.map((f) => [f.code, f.name])]} />
          {!edit && <Text style={{ fontSize: 13, color: colors.gray[700] }}>Working days</Text>}
          {!edit && <Input value={days} onChangeText={setDays} keyboardType="number-pad" style={{ width: 70 }} accessibilityLabel="Working days" />}
        </View>
        {!edit && <StepPicker programmeId={programmeId} label="It waits for" hint="Steps that must finish before this one can start." picked={waits} onChange={setWaits} />}
        {!edit && <StepPicker programmeId={programmeId} label="It holds up" hint="Steps that cannot start until this one is done. Without any, it cannot move the opening date." picked={unblocks} onChange={setUnblocks} />}
        {!edit && <Input value={note} onChangeText={setNote} placeholder="A note (optional)" multiline accessibilityLabel="Note" />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Cancel" onPress={onClose} />
          <Button tone="solid" icon={edit ? 'checkmark' : 'add'} label={edit ? 'Save changes' : 'Add to the plan'} disabled={!ok} onPress={save} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
