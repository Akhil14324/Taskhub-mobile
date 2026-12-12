import { useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { AvatarStack } from '../kit';
import { formatDue } from '../../utils/dates';
import { firstName } from '../../utils/names';
import { paletteHex, paletteInk } from '../board/model';
import Popover, { anchorOf } from '../board/Popover';
import DepartmentLabel from './DepartmentLabel';
import DepartmentList from './DepartmentList';
import { choicesFor, mayMoveDepartment, setDepartment } from './assign';
import { STATUS_LOOK, PRIORITY_NAMES, statusOf, isOverdue, ownersOfTask } from './model';

const COLUMNS = [['Owners', 150], ['Status', 120], ['Priority', 76], ['Due date', 96], ['Department', 160]];

function Status({ task }) {
  const [label, color] = STATUS_LOOK[statusOf(task)] || STATUS_LOOK.todo;
  return (
    <View style={{ backgroundColor: paletteHex(color), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Text numberOfLines={1} style={{ fontSize: 12, color: paletteInk(color) }}>{label}</Text>
    </View>
  );
}

function Owners({ task }) {
  const colors = useColors();
  const owners = ownersOfTask(task);
  if (!owners.length) return <Text style={{ fontSize: 13, color: colors.gray[500] }}>No owner</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <AvatarStack people={owners} size={20} />
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: colors.gray[800] }}>{owners.map((o) => firstName(o.name)).join(', ')}</Text>
    </View>
  );
}

/**
 * One department's tasks: name, owners, status, priority, due date, and the department itself for moving a task.
 * `wide` draws them as a table, otherwise each task is two lines.
 */
export default function DepartmentTasks({ tasks, structure, today, wide, onOpen, onAdd, addLabel }) {
  const colors = useColors();
  const [moving, setMoving] = useState(null); // { task, anchor }
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const add = async () => {
    const title = draft.trim();
    if (!title || adding) return;
    setAdding(true);
    try { if (await onAdd(title)) setDraft(''); } finally { setAdding(false); }
  };

  const department = (task) => {
    const name = structure.businesses.find((b) => b.id === task.business_id)?.departments.find((d) => d.id === task.department_id)?.name;
    const may = mayMoveDepartment(task);
    return (
      <Pressable
        onPress={may ? (e) => setMoving({ task, anchor: anchorOf(e) }) : undefined} disabled={!may} hitSlop={6}
        accessibilityLabel={may ? `Change the department of ${task.title}` : `Department of ${task.title}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}
      >
        <DepartmentLabel name={name} style={{ flexShrink: 1 }} />
        {may && <Ionicons name="chevron-down" size={13} color={colors.gray[500]} />}
      </Pressable>
    );
  };
  const due = (task) => (
    <Text style={{ fontSize: 13, color: isOverdue(task, today) ? colors.red[600] : colors.gray[700] }}>{task.due_date ? formatDue(task.due_date) : 'No date'}</Text>
  );
  const priority = (task) => (
    <Text style={{ fontSize: 13, color: task.priority === 1 ? colors.red[600] : colors.gray[700] }}>{PRIORITY_NAMES[task.priority] || 'Low'}</Text>
  );
  const title = (task) => (
    <Text numberOfLines={wide ? 1 : 3} style={{ fontSize: 14, color: task.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: task.is_done ? 'line-through' : 'none' }}>{task.title}</Text>
  );

  return (
    <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
      {wide && !!tasks.length && (
        <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
          <Text style={{ flex: 1, fontSize: 12, color: colors.gray[500] }}>Task</Text>
          {COLUMNS.map(([label, width]) => <Text key={label} style={{ width, fontSize: 12, color: colors.gray[500] }}>{label}</Text>)}
        </View>
      )}
      {tasks.map((task) => (
        <Pressable
          key={task.id} onPress={() => onOpen(task)} accessibilityLabel={task.title}
          style={({ hovered }) => ({ borderBottomWidth: 1, borderColor: colors.gray[200], paddingHorizontal: spacing.md, paddingVertical: 10, gap: wide ? spacing.sm : 8, flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', backgroundColor: hovered ? colors.gray[50] : 'transparent' })}
        >
          {wide ? (
            <>
              <View style={{ flex: 1, minWidth: 0 }}>{title(task)}</View>
              <View style={{ width: COLUMNS[0][1] }}><Owners task={task} /></View>
              <View style={{ width: COLUMNS[1][1] }}><Status task={task} /></View>
              <View style={{ width: COLUMNS[2][1] }}>{priority(task)}</View>
              <View style={{ width: COLUMNS[3][1] }}>{due(task)}</View>
              <View style={{ width: COLUMNS[4][1] }}>{department(task)}</View>
            </>
          ) : (
            <>
              {title(task)}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <Status task={task} />{priority(task)}{due(task)}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
                <View style={{ flex: 1 }}><Owners task={task} /></View>
                <View style={{ maxWidth: '55%' }}>{department(task)}</View>
              </View>
            </>
          )}
        </Pressable>
      ))}
      {!tasks.length && <Text style={{ padding: spacing.md, fontSize: 14, color: colors.gray[500] }}>No tasks here.</Text>}
      {!!onAdd && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 8 }}>
          {adding ? <ActivityIndicator size="small" color={BRAND} /> : <Ionicons name="add" size={18} color={colors.gray[500]} />}
          <TextInput
            value={draft} onChangeText={setDraft} onSubmitEditing={add} blurOnSubmit={false} editable={!adding}
            placeholder={addLabel} placeholderTextColor={colors.gray[400]} accessibilityLabel={addLabel}
            style={{ flex: 1, minHeight: 36, fontSize: 14, color: colors.gray[900], outlineStyle: 'none' }}
          />
          {!!draft.trim() && <Pressable onPress={add} accessibilityRole="button" hitSlop={8}><Text style={{ color: BRAND, fontWeight: '600' }}>Add</Text></Pressable>}
        </View>
      )}
      {moving && (
        <Popover visible anchor={moving.anchor} onClose={() => setMoving(null)} width={280}>
          <DepartmentList
            choices={choicesFor(structure, moving.task, moving.task.can_classify)} value={moving.task.department_id}
            onPick={(id) => { setDepartment(moving.task, id); setMoving(null); }}
          />
        </Popover>
      )}
    </View>
  );
}
