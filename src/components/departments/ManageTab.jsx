import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, Dimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useTodos } from '../../context/TodoContext';
import { spacing, fontSize, BRAND } from '../../theme/theme';
import { Avatar, accent } from '../kit';
import Modal from '../Modal';
import { showToast } from '../../utils/events';
import { Button, Card, Check, Input, Select } from './parts';

const failed = (e, fallback) => showToast({ message: e?.response?.data?.error || fallback, tone: 'error' });

/** Who works in a department, and who manages it. */
function People({ department, businessId, onDone, onClose }) {
  const colors = useColors();
  const { fetchAssignees } = useTodos();
  const [people, setPeople] = useState(null);
  const [chosen, setChosen] = useState(new Map());
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!department) return;
    setPeople(null); setQuery('');
    setChosen(new Map(department.members.map((m) => [m.id, m.is_manager])));
    fetchAssignees(businessId).then(setPeople).catch(() => setPeople([]));
  }, [department?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (id, value) => setChosen((cur) => { const next = new Map(cur); if (value === undefined) next.delete(id); else next.set(id, value); return next; });
  const save = async () => {
    try {
      await api.put(`/departments/${department.id}/members`, { members: [...chosen].map(([user_id, is_manager]) => ({ user_id, is_manager })) }, { __skipOops: true });
      onDone('Department people saved');
    } catch (e) { failed(e, 'Could not save the people'); }
  };
  const shown = (people || []).filter((p) => String(p.name).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Modal open={!!department} onClose={onClose} title={department ? `People in ${department.name}` : ''} width={560}>
      <View style={{ gap: spacing.sm, padding: spacing.sm }}>
        <Text style={{ fontSize: fontSize.sm, color: colors.gray[600] }}>A manager can move this department’s tasks. Membership also helps the suggestions.</Text>
        <Input value={query} onChangeText={setQuery} placeholder="Search a name" accessibilityLabel="Search people" />
        <ScrollView style={{ maxHeight: Dimensions.get('window').height * 0.45 }}>
          {!people && <Text style={{ color: colors.gray[500] }}>Loading…</Text>}
          {shown.map((p) => {
            const member = chosen.has(p.id);
            return (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 7 }}>
                <Check on={member} onPress={() => set(p.id, member ? undefined : false)} label={`${p.name} is in the department`} />
                <Avatar name={p.name} uri={p.profile_picture} size={24} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: fontSize.sm, color: colors.gray[900] }}>{p.name}</Text>
                <Pressable onPress={() => set(p.id, !chosen.get(p.id))} accessibilityRole="checkbox" accessibilityState={{ checked: !!chosen.get(p.id) }} accessibilityLabel={`${p.name} manages the department`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name={chosen.get(p.id) ? 'star' : 'star-outline'} size={17} color={chosen.get(p.id) ? BRAND : colors.gray[400]} />
                  <Text style={{ fontSize: 12, color: chosen.get(p.id) ? BRAND : colors.gray[500] }}>Manager</Text>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
        <View style={{ alignSelf: 'flex-start' }}><Button label="Save people" tone="solid" icon="checkmark" onPress={save} /></View>
      </View>
    </Modal>
  );
}

function Remove({ target, onDone, onClose }) {
  const colors = useColors();
  const [moveTo, setMoveTo] = useState('none');
  useEffect(() => { setMoveTo('none'); }, [target?.department.id]);
  const remove = async () => {
    try {
      const res = await api.delete(`/departments/${target.department.id}`, { params: moveTo === 'none' ? {} : { move_to: moveTo }, __skipOops: true });
      onDone(`Department removed${res.data.tasks ? ` · ${res.data.tasks} task${res.data.tasks === 1 ? '' : 's'} ${moveTo === 'none' ? 'now Unclassified' : 'moved'}` : ''}`);
    } catch (e) { failed(e, 'Could not remove it'); }
  };
  return (
    <Modal open={!!target} onClose={onClose} title={target ? `Remove ${target.department.name}?` : ''} width={520}>
      {!!target && (
        <View style={{ gap: spacing.md, padding: spacing.sm }}>
          <Text style={{ fontSize: fontSize.sm, color: colors.gray[700] }}>No task is deleted. Choose where this department’s tasks go.</Text>
          <Select
            label="Move its tasks to" value={moveTo} onChange={setMoveTo}
            options={[['none', 'Unclassified'], ...target.business.departments.filter((d) => d.id !== target.department.id).map((d) => [String(d.id), d.name])]}
          />
          <View style={{ alignSelf: 'flex-start' }}><Button label="Remove department" icon="trash-outline" tone="danger" onPress={remove} /></View>
        </View>
      )}
    </Modal>
  );
}

/** Moves one person from a department to another department of the same business. Their tasks stay where they are. */
function MoveEmployee({ target, onDone, onClose }) {
  const colors = useColors();
  const [person, setPerson] = useState('');
  const [to, setTo] = useState('');
  const others = target ? target.business.departments.filter((d) => d.id !== target.department.id) : [];
  useEffect(() => {
    setPerson(target?.department.members[0] ? String(target.department.members[0].id) : '');
    setTo(others[0] ? String(others[0].id) : '');
  }, [target?.department.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = async () => {
    try {
      await api.post('/departments/members/move', { user_id: Number(person), from_department_id: target.department.id, to_department_id: Number(to) }, { __skipOops: true });
      onDone('Employee moved');
    } catch (e) { failed(e, 'Could not move the employee'); }
  };
  return (
    <Modal open={!!target} onClose={onClose} title={target ? `Move someone out of ${target.department.name}` : ''} width={520}>
      {!!target && (
        <View style={{ gap: spacing.md, padding: spacing.sm }}>
          {!target.department.members.length || !others.length ? (
            <Text style={{ fontSize: fontSize.sm, color: colors.gray[700] }}>{!others.length ? 'This business has no other department to move people to.' : 'Nobody is in this department yet.'}</Text>
          ) : (
            <>
              <Text style={{ fontSize: fontSize.sm, color: colors.gray[700] }}>Their tasks stay in this department. Only their membership changes.</Text>
              <Select label="Employee" value={person} onChange={setPerson} options={target.department.members.map((m) => [String(m.id), m.name])} />
              <Select label="Move to" value={to} onChange={setTo} options={others.map((d) => [String(d.id), d.name])} />
              <View style={{ alignSelf: 'flex-start' }}><Button label="Move employee" icon="swap-horizontal" tone="solid" onPress={move} /></View>
            </>
          )}
        </View>
      )}
    </Modal>
  );
}

/** Administrators and business managers add, rename and remove departments, say who is in each and move people between them. */
export default function ManageTab({ structure, tasks, onChanged }) {
  const colors = useColors();
  const [open, setOpen] = useState({});
  const [drafts, setDrafts] = useState({});
  const [renaming, setRenaming] = useState(null); // { id, name }
  const [peopleFor, setPeopleFor] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [movingFrom, setMovingFrom] = useState(null);
  const done = (message) => { setPeopleFor(null); setRemoving(null); setMovingFrom(null); setRenaming(null); showToast({ message, tone: 'success', icon: 'checkmark-circle' }); onChanged(); };

  const add = async (businessId) => {
    const name = (drafts[businessId] || '').trim();
    if (!name) return;
    try {
      await api.post('/departments', { business_id: businessId, name }, { __skipOops: true });
      setDrafts((d) => ({ ...d, [businessId]: '' }));
      done(`${name} added`);
    } catch (e) { failed(e, 'Could not add it'); }
  };
  const rename = async () => {
    const name = renaming.name.trim();
    if (!name) return;
    try {
      await api.patch(`/departments/${renaming.id}`, { name }, { __skipOops: true });
      done('Department renamed');
    } catch (e) { failed(e, 'Could not rename it'); }
  };

  return (
    <View style={{ gap: spacing.md }}>
      {structure.businesses.filter((b) => structure.can_admin || b.can_manage).map((b, i) => {
        const shown = open[b.id] ?? i === 0;
        return (
          <Card key={b.id} style={{ gap: 0 }}>
            <Pressable onPress={() => setOpen((o) => ({ ...o, [b.id]: !shown }))} accessibilityRole="button" accessibilityState={{ expanded: shown }} accessibilityLabel={`Departments of ${b.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name={shown ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.gray[600]} />
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: accent(b.color) }} />
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{b.name}</Text>
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>{b.departments.length} departments</Text>
            </Pressable>
            {shown && (
              <View style={{ paddingTop: spacing.sm }}>
                {b.departments.map((d) => {
                  const n = tasks.filter((t) => t.department_id === d.id).length;
                  const managers = d.members.filter((m) => m.is_manager).map((m) => m.name);
                  const editing = renaming?.id === d.id;
                  return (
                    <View key={d.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: 1, borderColor: colors.gray[100] }}>
                      {editing ? (
                        <>
                          <Input value={renaming.name} onChangeText={(name) => setRenaming({ id: d.id, name })} onSubmitEditing={rename} autoFocus accessibilityLabel={`New name for ${d.name}`} style={{ flex: 1, minWidth: 180 }} />
                          <Button small tone="solid" label="Save name" onPress={rename} />
                          <Button small label="Cancel" onPress={() => setRenaming(null)} />
                        </>
                      ) : (
                        <>
                          <View style={{ flex: 1, minWidth: 180 }}>
                            <Text style={{ fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[900] }}>{d.name}</Text>
                            <Text style={{ fontSize: 12, color: colors.gray[500] }}>{n} task{n === 1 ? '' : 's'} you can see · {d.members.length} {d.members.length === 1 ? 'person' : 'people'}{managers.length ? ` · Manager: ${managers.join(', ')}` : ''}</Text>
                          </View>
                          <Button small icon="people-outline" label="People" onPress={() => setPeopleFor({ department: d, businessId: b.id })} accessibilityLabel={`People in ${b.name} ${d.name}`} />
                          <Button small icon="swap-horizontal" label="Move employee" onPress={() => setMovingFrom({ department: d, business: b })} accessibilityLabel={`Move an employee out of ${b.name} ${d.name}`} />
                          <Button small icon="create-outline" label="Rename" onPress={() => setRenaming({ id: d.id, name: d.name })} accessibilityLabel={`Rename ${b.name} ${d.name}`} />
                          <Button small icon="trash-outline" tone="danger" label="Remove" onPress={() => setRemoving({ department: d, business: b })} accessibilityLabel={`Remove ${b.name} ${d.name}`} />
                        </>
                      )}
                    </View>
                  );
                })}
                <View style={{ flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderColor: colors.gray[100] }}>
                  <Input value={drafts[b.id] || ''} onChangeText={(v) => setDrafts((d) => ({ ...d, [b.id]: v }))} onSubmitEditing={() => add(b.id)} placeholder="New department name" accessibilityLabel={`New department in ${b.name}`} style={{ flex: 1 }} />
                  <Button label="Add" icon="add" tone="solid" onPress={() => add(b.id)} accessibilityLabel={`Add department to ${b.name}`} />
                </View>
              </View>
            )}
          </Card>
        );
      })}
      <People department={peopleFor?.department} businessId={peopleFor?.businessId} onDone={done} onClose={() => setPeopleFor(null)} />
      <MoveEmployee target={movingFrom} onDone={done} onClose={() => setMovingFrom(null)} />
      <Remove target={removing} onDone={done} onClose={() => setRemoving(null)} />
    </View>
  );
}
