import { useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button, Input } from '../departments/parts';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The common frame: a title, a line of help, the fields, Cancel and the main button. */
function Frame({ visible, onClose, title, help, children, label, disabled, onSave }) {
  const colors = useColors();
  return (
    <BottomSheet visible={visible} onClose={onClose} avoidKeyboard>
      <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.gray[900] }}>{title}</Text>
        {!!help && <Text style={{ fontSize: 13, color: colors.gray[600] }}>{help}</Text>}
        {children}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Cancel" onPress={onClose} />
          <Button tone="solid" icon="add" label={label} disabled={disabled} onPress={onSave} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

/** Run a save, say what happened and close. The server's own message is shown when it refuses. */
function useSaver(onClose, onDone) {
  const [busy, setBusy] = useState(false);
  const run = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); showToast({ message: typeof ok === 'function' ? ok(r.data) : ok }); onDone?.(r.data); onClose(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
    finally { setBusy(false); }
  };
  return [busy, run];
}

/** Add a long-lead order the plan missed. Order-by is worked out from the date it is needed and the lead time. */
export function AddOrderSheet({ visible, programmeId, businessId, onClose, onAdded }) {
  const [item, setItem] = useState(''); const [needOn, setNeedOn] = useState(''); const [weeks, setWeeks] = useState(''); const [orderBy, setOrderBy] = useState(''); const [cat, setCat] = useState('');
  useEffect(() => { if (visible) { setItem(''); setNeedOn(''); setWeeks(''); setOrderBy(''); setCat(''); } }, [visible]);
  const [busy, run] = useSaver(onClose, onAdded);
  const bad = (needOn && !ISO.test(needOn)) || (orderBy && !ISO.test(orderBy));
  const save = () => run(async () => {
    let category_todo_id;
    if (cat.trim()) { // a work category by its code (C8), so its quotes open from the order
      const hit = (await api.get('/department-tools/search', { params: { business_id: businessId, q: cat.trim() }, __skipOops: true }).catch(() => ({ data: [] }))).data.find((x) => String(x.code).toUpperCase() === cat.trim().toUpperCase());
      if (!hit) throw Object.assign(new Error('x'), { response: { data: { error: 'No work category with that code' } } });
      category_todo_id = hit.id;
    }
    return api.post(`/programmes/${programmeId}/long-lead`, { item: item.trim(), need_on: needOn, lead_weeks: weeks === '' ? undefined : Number(weeks), order_by: orderBy || undefined, category_todo_id }, { __skipOops: true });
  }, (d) => `${d.code} added. Order it by ${d.order_by || 'a date you set'}${d.is_estimate ? ' (an estimate from the lead time)' : ''}.`);
  return (
    <Frame visible={visible} onClose={onClose} title="Add an order" label="Add order" disabled={busy || !item.trim() || !ISO.test(needOn) || bad} onSave={save}
      help="Equipment with a long lead time: a lift, a generator, a scanner. It gets an order-by date and a countdown in Orders.">
      <Input value={item} onChangeText={setItem} placeholder="What has to be ordered? e.g. Passenger lifts" accessibilityLabel="What to order" />
      <Input value={needOn} onChangeText={setNeedOn} placeholder="Needed on site (YYYY-MM-DD)" accessibilityLabel="Needed on site" />
      <Input value={weeks} onChangeText={setWeeks} placeholder="Lead time in weeks (estimate)" keyboardType="number-pad" accessibilityLabel="Lead time in weeks" />
      <Input value={orderBy} onChangeText={setOrderBy} placeholder="Order by (YYYY-MM-DD), or leave it to be worked out" accessibilityLabel="Order by" />
      <Input value={cat} onChangeText={setCat} placeholder="Work category code to open its quotes (optional), e.g. C8" accessibilityLabel="Work category" />
    </Frame>
  );
}

/** Add a check the plan missed, optionally tied to the step it must be done before and to a floor. */
export function AddCheckSheet({ visible, programmeId, floor, gate, onClose, onAdded }) {
  const [title, setTitle] = useState(''); const [due, setDue] = useState(''); const [notes, setNotes] = useState('');
  useEffect(() => { if (visible) { setTitle(''); setDue(''); setNotes(''); } }, [visible]);
  const [busy, run] = useSaver(onClose, onAdded);
  const save = () => run(() => api.post(`/programmes/${programmeId}/checks`, { title: title.trim(), due_on: due || undefined, gate_activity_id: gate?.id, floor_code: floor?.code, notes: notes.trim() || undefined }, { __skipOops: true }),
    (d) => `Check added, due ${d.due_on}.`);
  const needsDate = !gate;
  return (
    <Frame visible={visible} onClose={onClose} title="Add a check" label="Add check" disabled={busy || !title.trim() || (needsDate && !ISO.test(due)) || (!!due && !ISO.test(due))} onSave={save}
      help={`${gate ? `It must be done before "${gate.name}"${due ? '' : ', so it is due when that step has to start'}. ` : ''}${floor ? `For ${floor.name}. ` : ''}Anyone with sign-off rights can tick it later.`}>
      <Input value={title} onChangeText={setTitle} placeholder="What is checked? e.g. Pressure test of the oxygen riser" accessibilityLabel="What is checked" />
      <Input value={due} onChangeText={setDue} placeholder={gate ? 'Due (YYYY-MM-DD), or leave it for the step\'s date' : 'Due (YYYY-MM-DD)'} accessibilityLabel="Due date" />
      <Input value={notes} onChangeText={setNotes} placeholder="A note (optional)" multiline accessibilityLabel="Note" />
    </Frame>
  );
}

/** A drawing point (a question for the architect or engineer) or a conflict (two drawings that disagree). */
export function AddDrawingSheet({ visible, programmeId, kind, onClose, onAdded }) {
  const [title, setTitle] = useState(''); const [detail, setDetail] = useState(''); const [who, setWho] = useState(''); const [by, setBy] = useState('');
  useEffect(() => { if (visible) { setTitle(''); setDetail(''); setWho(''); setBy(''); } }, [visible]);
  const [busy, run] = useSaver(onClose, onAdded);
  const conflict = kind === 'conflict';
  const save = () => run(() => (conflict
    ? api.post(`/programmes/${programmeId}/conflicts`, { title: title.trim(), detail: detail.trim() || undefined }, { __skipOops: true })
    : api.post(`/programmes/${programmeId}/issues`, { title: title.trim(), detail: detail.trim() || undefined, raised_with: who.trim() || undefined, close_by: by || undefined }, { __skipOops: true })),
    () => (conflict ? 'Conflict raised. It shows on Today until someone resolves it.' : 'Drawing point added.'));
  return (
    <Frame visible={visible} onClose={onClose} title={conflict ? 'Raise a conflict' : 'Add a drawing point'} label={conflict ? 'Raise it' : 'Add point'} disabled={busy || !title.trim() || (!!by && !ISO.test(by))} onSave={save}
      help={conflict ? 'Two plans that disagree, for example a duct against a beam. It stays on Today until it is resolved.' : 'A question that must be settled before work can go ahead, with who it is raised with and when it must close.'}>
      <Input value={title} onChangeText={setTitle} placeholder={conflict ? 'What clashes? e.g. Duct runs through the 2nd floor beam' : 'The question, e.g. Where does the oxygen tank go?'} accessibilityLabel="Title" />
      <Input value={detail} onChangeText={setDetail} placeholder="Details (optional)" multiline accessibilityLabel="Details" />
      {!conflict && <Input value={who} onChangeText={setWho} placeholder="Raised with (the architect, the MEP consultant)" accessibilityLabel="Raised with" />}
      {!conflict && <Input value={by} onChangeText={setBy} placeholder="Settle by (YYYY-MM-DD, optional)" accessibilityLabel="Settle by" />}
    </Frame>
  );
}
