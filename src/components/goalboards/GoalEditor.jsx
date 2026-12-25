import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { spacing, radius } from '../../theme/theme';
import useDirectory from '../../hooks/useDirectory';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import DueDatePicker from '../DueDatePicker';
import { Button, Input, Select } from '../departments/parts';
import { GOAL_EXAMPLES, GOAL_STATUS, exampleDepartment } from './model';

function Field({ label, hint, children }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[700] }}>{label}</Text>
      {children}
      {!!hint && <Text style={{ fontSize: 11, color: colors.gray[500] }}>{hint}</Text>}
    </View>
  );
}

/**
 * Creates or changes a goal. kind 'company' is a company (strategic) goal; otherwise a department goal.
 * `goal` = the goal being changed (null to create); `departmentId` preselects the department of a new one.
 */
export default function GoalEditor({ open, onClose, onSaved, data, goal = null, kind = 'department', departmentId = null }) {
  const colors = useColors();
  const { user } = useAuth();
  const { people } = useDirectory();
  const company = goal ? goal.scope === 'company' : kind === 'company';
  const plannable = useMemo(() => (data?.businesses || []).flatMap((b) => b.departments.filter((d) => d.can_plan || d.id === goal?.department_id)
    .map((d) => ({ ...d, business_id: b.id, label: `${b.name} › ${d.name}${d.site_name ? ` · ${d.site_name}` : ''}` }))), [data, goal]);
  const blank = () => ({
    title: goal?.title || '',
    description: goal?.description || '',
    keywords: goal?.keywords || '',
    department_id: String(goal?.department_id || departmentId || ''),
    owner_id: String(goal?.owner_id || user?.id || ''),
    ends_on: goal?.ends_on || null,
    parent_id: String(goal?.parent_id || ''),
    status: goal?.status || 'active',
  });
  const [f, setF] = useState(blank);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setF(blank()); setError(''); } }, [open, goal?.id, departmentId]);
  const set = (key) => (value) => setF((x) => ({ ...x, [key]: value }));

  const department = plannable.find((d) => String(d.id) === f.department_id);
  const companyGoals = (data?.goals || []).filter((g) => g.scope === 'company' && g.status === 'active');
  const owners = [...people].filter((p) => p.status !== 'inactive').sort((a, b) => String(a.name).localeCompare(String(b.name)));
  if (f.owner_id && !owners.some((p) => String(p.id) === f.owner_id)) owners.unshift({ id: Number(f.owner_id), name: goal?.owner_name || user?.name || 'Owner' });

  // An example fills the words in. The department already chosen (the one the window was opened from) stays;
  // only an empty choice is filled with a department whose name fits the example.
  const applyExample = (ex) => {
    const dep = f.department_id ? null : exampleDepartment(ex, plannable);
    setF((x) => ({ ...x, title: ex.title, description: ex.description, keywords: ex.keywords, ends_on: ex.ends_on, department_id: x.department_id || (dep ? String(dep) : '') }));
    if (!f.department_id && !dep) showToast({ message: `No ${ex.label} department found: choose the department`, tone: 'info' });
  };

  const save = async () => {
    setError('');
    const body = {
      title: f.title, description: f.description, ends_on: f.ends_on, owner_id: Number(f.owner_id) || undefined,
      ...(company ? { kind: 'company' } : { department_id: Number(f.department_id) || null, keywords: f.keywords, parent_id: Number(f.parent_id) || null }),
      ...(goal ? { status: f.status } : {}),
    };
    try {
      const res = goal ? await api.put(`/goal-boards/goals/${goal.id}`, body, { __skipOops: true }) : await api.post('/goal-boards/goals', body, { __skipOops: true });
      showToast({ message: goal ? 'Goal saved' : `Goal added${department ? ` to ${department.name}` : ''}`, tone: 'success', icon: 'flag' });
      onSaved?.(res.data.goal);
      onClose();
    } catch (e) {
      setError(e?.response?.data?.error || 'Could not save the goal');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={goal ? 'Edit goal' : company ? 'New company goal' : 'New goal'} width={560}>
      <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        {!goal && !company && (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[700] }}>Start from an example (optional)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {GOAL_EXAMPLES.map((ex) => (
                <Pressable
                  key={ex.key} onPress={() => applyExample(ex)} accessibilityRole="button" accessibilityLabel={`Use the ${ex.label} example`}
                  style={({ hovered }) => ({ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: colors.gray[300], backgroundColor: hovered ? colors.gray[50] : colors.white })}
                >
                  <Text style={{ fontSize: 12, color: colors.gray[800] }}>{ex.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ fontSize: 11, color: colors.gray[500] }}>An example only fills in this form. Change it to your real goal; no tasks are made from it.</Text>
          </View>
        )}
        <Field label="Goal name">
          <Input value={f.title} onChangeText={set('title')} placeholder="Generate 500 qualified demos" accessibilityLabel="Goal name" maxLength={160} />
        </Field>
        {!company && (
          <Field label="Department">
            {plannable.length
              ? <Select label="Department" value={f.department_id} options={[...(f.department_id ? [] : [['', 'Choose a department']]), ...plannable.map((d) => [String(d.id), d.label])]} onChange={set('department_id')} />
              : <Text style={{ fontSize: 13, color: colors.red[600] }}>You do not look after any department, so you cannot add department goals.</Text>}
          </Field>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Field label="Goal owner">
              <Select label="Goal owner" value={f.owner_id} options={owners.map((p) => [String(p.id), p.name])} onChange={set('owner_id')} />
            </Field>
          </View>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Field label="Deadline">
              <Pressable
                onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel="Deadline"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[300] }}
              >
                <Ionicons name="calendar-outline" size={16} color={colors.gray[600]} />
                <Text style={{ fontSize: 13, color: f.ends_on ? colors.gray[900] : colors.gray[400], fontWeight: '600' }}>{f.ends_on ? formatDue(f.ends_on) : 'Choose a date'}</Text>
              </Pressable>
            </Field>
          </View>
        </View>
        <Field label="Description">
          <Input value={f.description} onChangeText={set('description')} multiline placeholder="What this goal is about and how it is measured" accessibilityLabel="Description" style={{ minHeight: 70, textAlignVertical: 'top' }} maxLength={1000} />
        </Field>
        {!company && (
          <Field label="Words that point to this goal" hint="Separated by commas. When unfinished tasks are restructured, tasks with these words are suggested for this goal.">
            <Input value={f.keywords} onChangeText={set('keywords')} placeholder="social media, content, seo, leads" accessibilityLabel="Words that point to this goal" maxLength={400} />
          </Field>
        )}
        {!company && (
          <Field label="Serves the company goal">
            <Select label="Company goal" value={f.parent_id} options={[['', 'None'], ...companyGoals.map((g) => [String(g.id), g.title])]} onChange={set('parent_id')} />
          </Field>
        )}
        {!!goal && (
          <Field label="Status">
            <Select label="Status" value={f.status} options={Object.entries(GOAL_STATUS)} onChange={set('status')} />
          </Field>
        )}
        {!!error && <Text style={{ color: colors.red[600], fontSize: 13 }}>{error}</Text>}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} />
          <Button tone="solid" icon="checkmark" label={goal ? 'Save' : 'Add goal'} onPress={save} disabled={!f.title.trim() || !f.ends_on || (!company && !department && !goal)} />
        </View>
      </ScrollView>
      <DueDatePicker visible={picking} onClose={() => setPicking(false)} date={f.ends_on} allowTime={false} onChange={({ date }) => set('ends_on')(date)} />
    </Modal>
  );
}

