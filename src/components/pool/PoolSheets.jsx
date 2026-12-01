import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView, Switch } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, fontSize } from '../../theme/theme';
import { glass } from '../../theme/glass';
import AnimatedPressable from '../AnimatedPressable';
import BottomSheet from '../BottomSheet';
import DueDatePicker from '../DueDatePicker';
import { Chip } from '../kit';
import { PickerSheet } from '../todos/Pickers';
import { formatDue, formatTime, todayYmd, addDays, toYmd } from '../../utils/dates';
import { showToast } from '../../utils/events';
import api from '../../api/client';
import { firstName } from '../../utils/names';

export const PRIORITIES = [{ key: 1, label: 'Critical' }, { key: 2, label: 'High' }, { key: 3, label: 'Medium' }, { key: 4, label: 'Low' }];
export const SIZES = [{ key: 'small', label: 'Small (hours)' }, { key: 'medium', label: 'Medium (a day or two)' }, { key: 'large', label: 'Large (days)' }];
const DUE_IN = [{ key: null, label: 'No date' }, { key: 3, label: '3 days' }, { key: 7, label: '1 week' }, { key: 14, label: '2 weeks' }, { key: 30, label: '1 month' }];

/** "Fri 4 Dec, 9:00 am" for a stored instant. */
export function whenText(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

const localIso = (ymd, hhmm) => new Date(`${ymd}T${hhmm || '09:00'}:00`).toISOString();

function useStyles() {
  const colors = useColors();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

function Field({ label, children, styles }) {
  return (<><Text style={styles.label}>{label}</Text>{children}</>);
}

function PickRow({ icon, text, placeholder, onPress, styles, colors }) {
  return (
    <AnimatedPressable style={styles.pick} onPress={onPress}>
      <Ionicons name={icon} size={17} color={colors.gray[600]} />
      <Text style={[styles.pickText, !text && { color: colors.gray[400] }]} numberOfLines={1}>{text || placeholder}</Text>
      <Ionicons name="chevron-down" size={16} color={colors.gray[400]} />
    </AnimatedPressable>
  );
}

/** Add to, or edit an item of, the backlog. `businesses`: [{ id, name }]. */
export function PoolTaskSheet({ visible, initial, businesses, onClose, onSaved, review = null, people = [] }) {
  const { colors, styles } = useStyles();
  const [f, setF] = useState({});
  const [pick, setPick] = useState(null); // 'business' | 'person' | null
  const [saving, setSaving] = useState(false);
  const [personId, setPersonId] = useState(null);
  useEffect(() => {
    if (!visible) return;
    setPersonId(initial?.proposed_user_id || null);
    setF({
      title: initial?.title || '', notes: initial?.notes || '', skills: initial?.skills || '', size: initial?.size || 'medium',
      priority: initial?.priority || null, business_id: initial?.business_id || null, due_in_days: initial?.due_in_days ?? null,
    });
  }, [visible, initial]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      if (review) {
        await api.post(`/pool/tasks/${initial.id}/approve`, { ...f, user_id: personId });
        showToast({ message: `Sent to ${firstName(people.find((p) => p.id === personId)?.name || 'them')}`, tone: 'success' });
      } else {
        if (initial?.id) await api.put(`/pool/tasks/${initial.id}`, f); else await api.post('/pool/tasks', f);
        showToast({ message: initial?.id ? 'Saved' : 'Added to the backlog', tone: 'success' });
      }
      onSaved?.();
      onClose();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not save', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const biz = businesses.find((b) => b.id === f.business_id);
  const who = people.find((p) => p.id === personId);
  return (
    <BottomSheet visible={visible} onClose={onClose} maxHeight={760} avoidKeyboard>
      <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ paddingHorizontal: spacing.sm }} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{review ? 'Review and send' : initial?.id ? 'Edit backlog task' : 'Add to the backlog'}</Text>
        {review && !!initial?.proposed_reason && <Text style={styles.hint}>Why {initial.proposed_name ? firstName(initial.proposed_name) : 'them'}: {initial.proposed_reason}</Text>}
        {review && (
          <Field styles={styles} label="Send to">
            <PickRow styles={styles} colors={colors} icon="person-outline" text={who?.name || initial?.proposed_name} placeholder="Pick a person" onPress={() => setPick('person')} />
          </Field>
        )}
        <Field styles={styles} label="What needs to be done">
          <TextInput value={f.title} onChangeText={(v) => set('title', v)} placeholder="e.g. Build the invoice export screen" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={styles.input} />
        </Field>
        <Field styles={styles} label="Details the intern needs">
          <TextInput value={f.notes} onChangeText={(v) => set('notes', v)} multiline placeholder="What done looks like, links, where the code is" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]} />
        </Field>
        <Field styles={styles} label="Skills it needs (helps the AI choose)">
          <TextInput value={f.skills} onChangeText={(v) => set('skills', v)} placeholder="e.g. react, postgres, design" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={styles.input} />
        </Field>
        <Field styles={styles} label="How big is it">
          <View style={styles.chips}>{SIZES.map((s) => <Chip key={s.key} small label={s.label} active={f.size === s.key} onPress={() => set('size', s.key)} />)}</View>
        </Field>
        <Field styles={styles} label="Priority">
          <View style={styles.chips}>
            <Chip small label="None" active={!f.priority} onPress={() => set('priority', null)} />
            {PRIORITIES.map((p) => <Chip key={p.key} small label={p.label} active={f.priority === p.key} onPress={() => set('priority', p.key)} />)}
          </View>
        </Field>
        <Field styles={styles} label="Project (the business it belongs to)">
          <PickRow styles={styles} colors={colors} icon="briefcase-outline" text={biz?.name} placeholder="None, it goes to their own list" onPress={() => setPick('business')} />
        </Field>
        <Field styles={styles} label="Due, counted from the day it is handed out">
          <View style={styles.chips}>{DUE_IN.map((d) => <Chip key={String(d.key)} small label={d.label} active={f.due_in_days === d.key} onPress={() => set('due_in_days', d.key)} />)}</View>
        </Field>
        <AnimatedPressable style={[styles.go, (saving || !f.title?.trim()) && { opacity: 0.5 }]} disabled={saving || !f.title?.trim()} onPress={save}>
          <Text style={styles.goText}>{saving ? 'Sending...' : review ? `Send to ${firstName(who?.name || initial?.proposed_name || 'them')}` : 'Save'}</Text>
        </AnimatedPressable>
        {review && (
          <AnimatedPressable style={styles.ghost} disabled={saving} onPress={async () => {
            try { await api.post(`/pool/tasks/${initial.id}/reject`); showToast({ message: 'Back in the backlog', tone: 'success' }); onSaved?.(); onClose(); } catch (err) { showToast({ message: err.response?.data?.error || 'That did not work', tone: 'error' }); }
          }}><Text style={styles.ghostText}>Not them, put it back</Text></AnimatedPressable>
        )}
      </ScrollView>
      <PickerSheet
        visible={pick === 'person'} onClose={() => setPick(null)} title="Send to"
        options={people.map((p) => ({ key: p.id, label: p.name, icon: 'person-outline', active: personId === p.id }))}
        onPick={(id) => setPersonId(id)}
      />
      <PickerSheet
        visible={pick === 'business'} onClose={() => setPick(null)} title="Project"
        options={[{ key: 0, label: 'None', icon: 'close-circle-outline', active: !f.business_id }, ...businesses.map((b) => ({ key: b.id, label: b.name, icon: 'briefcase-outline', active: f.business_id === b.id }))]}
        onPick={(id) => set('business_id', id || null)}
      />
    </BottomSheet>
  );
}

/** Schedule a task for one person: it does not exist until the chosen moment, then appears on their board. */
export function ScheduleSheet({ visible, initial, people, businesses, onClose, onSaved }) {
  const { colors, styles } = useStyles();
  const [f, setF] = useState({});
  const [when, setWhen] = useState({ date: todayYmd(), time: '09:00' });
  const [pick, setPick] = useState(null); // 'person' | 'business'
  const [dateOpen, setDateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const at = initial?.release_at ? new Date(initial.release_at) : null;
    setF({
      title: initial?.title || '', notes: initial?.notes || '', assignee_id: initial?.assignee_id || null,
      priority: initial?.priority || null, business_id: initial?.business_id || null, due_in_days: initial?.due_in_days ?? null,
    });
    setWhen(at
      ? { date: toYmd(at), time: `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` }
      : { date: addDays(todayYmd(), 1), time: '09:00' });
  }, [visible, initial]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const preset = (kind) => {
    const now = new Date();
    if (kind === 'hour') { const d = new Date(now.getTime() + 3600e3); setWhen({ date: toYmd(d), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }); }
    if (kind === 'tomorrow') setWhen({ date: addDays(todayYmd(), 1), time: '09:00' });
    if (kind === 'monday') { const wait = ((8 - now.getDay()) % 7) || 7; setWhen({ date: addDays(todayYmd(), wait), time: '09:00' }); }
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...f, release_at: localIso(when.date, when.time) };
      if (initial?.id) await api.put(`/pool/scheduled/${initial.id}`, body); else await api.post('/pool/scheduled', body);
      showToast({ message: `Scheduled for ${whenText(body.release_at)}`, tone: 'success', icon: 'time-outline' });
      onSaved?.();
      onClose();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not schedule it', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const who = people.find((p) => p.id === f.assignee_id);
  const biz = businesses.find((b) => b.id === f.business_id);
  const ready = !!f.title?.trim() && !!f.assignee_id;
  return (
    <BottomSheet visible={visible} onClose={onClose} maxHeight={740} avoidKeyboard>
      <ScrollView style={{ maxHeight: 660 }} contentContainerStyle={{ paddingHorizontal: spacing.sm }} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{initial?.id ? 'Edit scheduled task' : 'Schedule a task'}</Text>
        <Text style={styles.hint}>It stays hidden until the time you choose. Then it appears on their board and they are told.</Text>
        <Field styles={styles} label="Task">
          <TextInput value={f.title} onChangeText={(v) => set('title', v)} placeholder="What needs to be done" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={styles.input} />
        </Field>
        <Field styles={styles} label="Details">
          <TextInput value={f.notes} onChangeText={(v) => set('notes', v)} multiline placeholder="Optional" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]} />
        </Field>
        <Field styles={styles} label="For">
          <PickRow styles={styles} colors={colors} icon="person-outline" text={who?.name} placeholder="Pick a person" onPress={() => setPick('person')} />
        </Field>
        <Field styles={styles} label="Appears on their board at">
          <AnimatedPressable style={styles.pick} onPress={() => setDateOpen(true)}>
            <Ionicons name="time-outline" size={17} color={colors.gray[600]} />
            <Text style={styles.pickText}>{formatDue(when.date)}, {formatTime(when.time)}</Text>
            <Ionicons name="chevron-down" size={16} color={colors.gray[400]} />
          </AnimatedPressable>
          <View style={[styles.chips, { marginTop: 8 }]}>
            <Chip small label="In 1 hour" onPress={() => preset('hour')} />
            <Chip small label="Tomorrow 9:00" onPress={() => preset('tomorrow')} />
            <Chip small label="Next Monday 9:00" onPress={() => preset('monday')} />
          </View>
        </Field>
        <Field styles={styles} label="Project (the business it belongs to)">
          <PickRow styles={styles} colors={colors} icon="briefcase-outline" text={biz?.name} placeholder="None, it goes to their own list" onPress={() => setPick('business')} />
        </Field>
        <Field styles={styles} label="Priority">
          <View style={styles.chips}>
            <Chip small label="None" active={!f.priority} onPress={() => set('priority', null)} />
            {PRIORITIES.map((p) => <Chip key={p.key} small label={p.label} active={f.priority === p.key} onPress={() => set('priority', p.key)} />)}
          </View>
        </Field>
        <Field styles={styles} label="Due, counted from when it appears">
          <View style={styles.chips}>{DUE_IN.map((d) => <Chip key={String(d.key)} small label={d.label} active={f.due_in_days === d.key} onPress={() => set('due_in_days', d.key)} />)}</View>
        </Field>
        <AnimatedPressable style={[styles.go, (saving || !ready) && { opacity: 0.5 }]} disabled={saving || !ready} onPress={save}>
          <Text style={styles.goText}>{saving ? 'Saving...' : 'Schedule'}</Text>
        </AnimatedPressable>
      </ScrollView>
      <PickerSheet
        visible={pick === 'person'} onClose={() => setPick(null)} title="Who is it for"
        options={people.map((p) => ({ key: p.id, label: p.name, icon: 'person-outline', active: f.assignee_id === p.id }))}
        onPick={(id) => set('assignee_id', id)}
      />
      <PickerSheet
        visible={pick === 'business'} onClose={() => setPick(null)} title="Project"
        options={[{ key: 0, label: 'None', icon: 'close-circle-outline', active: !f.business_id }, ...businesses.map((b) => ({ key: b.id, label: b.name, icon: 'briefcase-outline', active: f.business_id === b.id }))]}
        onPick={(id) => set('business_id', id || null)}
      />
      <DueDatePicker visible={dateOpen} onClose={() => setDateOpen(false)} date={when.date} time={when.time} onChange={({ date, time }) => setWhen((w) => ({ date: date || w.date, time: time || w.time }))} />
    </BottomSheet>
  );
}

/** How many open tasks to keep an intern at, and what they are good at. */
export function InternSheet({ visible, person, onClose, onSaved }) {
  const { colors, styles } = useStyles();
  const [f, setF] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible || !person) return;
    setF({ target_open: person.target_open ?? 7, skills: person.skills || '', notes: person.notes || '', enabled: person.enabled !== false });
  }, [visible, person]);
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/pool/people/${person.user_id}`, { ...f, target_open: Number(f.target_open) || 7 });
      onSaved?.();
      onClose();
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'Could not save', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} maxHeight={640} avoidKeyboard>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ paddingHorizontal: spacing.sm }} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{person?.name}</Text>
        <Field styles={styles} label="Keep at this many open tasks">
          <View style={styles.stepper}>
            <AnimatedPressable style={styles.stepBtn} onPress={() => setF((x) => ({ ...x, target_open: Math.max(1, (Number(x.target_open) || 7) - 1) }))}><Ionicons name="remove" size={18} color={colors.gray[800]} /></AnimatedPressable>
            <Text style={styles.stepNum}>{f.target_open}</Text>
            <AnimatedPressable style={styles.stepBtn} onPress={() => setF((x) => ({ ...x, target_open: Math.min(30, (Number(x.target_open) || 7) + 1) }))}><Ionicons name="add" size={18} color={colors.gray[800]} /></AnimatedPressable>
          </View>
          <Text style={styles.hint}>When they hold fewer than this, the pool hands them more.</Text>
        </Field>
        <Field styles={styles} label="What they are good at">
          <TextInput value={f.skills} onChangeText={(v) => setF((x) => ({ ...x, skills: v }))} placeholder="e.g. react, node, testing, design" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={styles.input} />
        </Field>
        <Field styles={styles} label="Anything else the AI should know">
          <TextInput value={f.notes} onChangeText={(v) => setF((x) => ({ ...x, notes: v }))} multiline placeholder="e.g. new joiner, keep tasks small; part time on weekdays" placeholderTextColor={colors.gray[400]} {...glass('inset')} style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]} />
        </Field>
        <View style={styles.switchRow}>
          <Text style={styles.switchText}>Keep topped up</Text>
          <Switch value={!!f.enabled} onValueChange={(v) => setF((x) => ({ ...x, enabled: v }))} trackColor={{ true: colors.brand[600], false: colors.gray[300] }} />
        </View>
        <AnimatedPressable style={[styles.go, saving && { opacity: 0.5 }]} disabled={saving} onPress={save}>
          <Text style={styles.goText}>{saving ? 'Saving...' : 'Save'}</Text>
        </AnimatedPressable>
      </ScrollView>
    </BottomSheet>
  );
}

const createStyles = (colors) => StyleSheet.create({
  title: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900], marginBottom: 2 },
  hint: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 4 },
  label: { fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 6 },
  input: { borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: 11, fontSize: fontSize.base, color: colors.gray[900] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.gray[100], borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: 11 },
  pickText: { flex: 1, fontSize: fontSize.base, fontWeight: '600', color: colors.gray[800] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.gray[100], alignItems: 'center', justifyContent: 'center' },
  stepNum: { fontSize: fontSize.xl, fontWeight: '800', color: colors.gray[900], minWidth: 30, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  switchText: { fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900] },
  go: { backgroundColor: colors.brand[600], borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.md },
  ghost: { alignItems: 'center', paddingVertical: 8, marginBottom: spacing.md },
  ghostText: { color: colors.gray[600], fontWeight: '700', fontSize: fontSize.base },
  goText: { color: '#fff', fontWeight: '700', fontSize: fontSize.base },
});
