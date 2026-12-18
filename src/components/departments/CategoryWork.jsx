import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import { Button, Select } from './parts';

const STATUS = { todo: 'Not started', in_progress: 'In progress', blocked: 'Stuck', in_review: 'Waiting for review', on_hold: 'On hold', done: 'Done' };
const PRIORITY = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low' };
const PAGE = 50;

/**
 * Every task and step of one department by work category (GET /departments/work): three to do now, the rest pending,
 * finished ones folded. "All tasks" lists everything in one place. Nothing is cut off; long lists show more on demand.
 */
export default function CategoryWork({ businessId, departmentId, onOpen, canManage, canAdmin }) {
  const colors = useColors();
  const { subscribe } = useChat();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(() => new Set());
  const [all, setAll] = useState(false);
  const [search, setSearch] = useState('');
  const [person, setPerson] = useState('all');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [limits, setLimits] = useState({});
  const [report, setReport] = useState(null);
  const timer = useRef(null);
  const asked = useRef(0);

  const load = useCallback(async () => {
    const ask = ++asked.current;
    try {
      const res = await api.get('/departments/work', { params: { business_id: businessId, department_id: departmentId || 'none' }, __skipOops: true });
      if (ask === asked.current) { setData(res.data); setError(''); }
    } catch (e) {
      if (ask === asked.current) setError(e?.response?.status === 404 ? 'Categories need a newer server.' : e?.response?.data?.error || 'Could not load the tasks.');
    }
  }, [businessId, departmentId]);
  useEffect(() => { setData(null); setReport(null); setLimits({}); load(); }, [load]);
  useEffect(() => subscribe('todo:changed', () => { clearTimeout(timer.current); timer.current = setTimeout(load, 500); }), [subscribe, load]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (error) {
    return (
      <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
        <Text style={{ color: colors.red[600] }}>{error}</Text>
        <Button label="Try again" icon="refresh" onPress={load} />
      </View>
    );
  }
  if (!data) return <ActivityIndicator color={BRAND} style={{ marginTop: spacing.lg }} />;

  const byId = new Map(data.tasks.map((t) => [t.id, t]));
  const people = [...new Map(data.tasks.filter((t) => t.assignee_id).map((t) => [String(t.assignee_id), t.assignee_name])).entries()]
    .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const words = search.trim().toLowerCase();
  const passes = (t) => (person === 'all' || (person === 'none' ? !t.assignee_id : String(t.assignee_id) === person))
    && (status === 'all' || (status === 'done' ? t.is_done : !t.is_done && t.status === status))
    && (priority === 'all' || String(t.priority || 4) === priority)
    && (!words || `${t.title} ${t.assignee_name || ''} ${t.category || ''}`.toLowerCase().includes(words));
  const filtering = !!words || person !== 'all' || status !== 'all' || priority !== 'all';
  const names = data.categories.filter((c) => !c.needs_classification).map((c) => c.name);

  const flip = (key) => setOpen((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const move = async (task, category) => {
    try {
      await api.put(`/departments/tasks/${task.id}/category`, { category }, { __skipOops: true });
      load();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not move the task', tone: 'error' });
    }
  };

  const row = (t, needs) => {
    const waits = !t.is_done && (t.waits_for?.length ? `Waits for: ${t.waits_for.join(', ')}` : t.open_blocker_count ? 'Has an open blocker' : '');
    const parent = t.parent_id ? byId.get(t.parent_id) : null;
    const meta = [parent && `In: ${parent.title}`, t.assignee_name || 'No owner', PRIORITY[t.priority || 4], t.is_done ? 'Done' : STATUS[t.status] || t.status, t.due_date ? formatDue(t.due_date) : 'No date'].filter(Boolean).join(' · ');
    return (
      <View key={t.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.gray[200] }}>
        <Pressable onPress={() => onOpen(t)} accessibilityRole="button" accessibilityLabel={`Open ${t.title}`} style={{ flex: 1, minWidth: 200, gap: 2 }}>
          <Text style={{ fontSize: 14, color: t.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: t.is_done ? 'line-through' : 'none' }}>{t.title}</Text>
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>{meta}</Text>
          {!!waits && <Text style={{ fontSize: 12, color: colors.red[600] }}>{waits}</Text>}
        </Pressable>
        {needs && canManage && data.can_save_category && (
          <Select
            label="Category" value="" options={[['', 'Choose a category'], ...[...new Set([...names, 'Administration', 'Equipment Procurement', 'Permissions and Licences'])].map((n) => [n, n])]}
            onChange={(v) => v && move(t, v)}
          />
        )}
      </View>
    );
  };

  const block = (key, title, items, needs, folded) => {
    if (!items.length) return null;
    const limit = limits[key] || PAGE;
    const shown = !folded || open.has(key) || filtering;
    return (
      <View key={key}>
        <Pressable onPress={folded ? () => flip(key) : undefined} accessibilityRole={folded ? 'button' : 'header'} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 30 }}>
          {folded && <Ionicons name={shown ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.gray[500]} />}
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[600], textTransform: 'uppercase' }}>{title} · {items.length}</Text>
        </Pressable>
        {shown && items.slice(0, limit).map((t) => row(t, needs))}
        {shown && items.length > limit && <Button small icon="chevron-down" label={`Show ${Math.min(PAGE, items.length - limit)} more of ${items.length - limit}`} onPress={() => setLimits((l) => ({ ...l, [key]: limit + PAGE }))} />}
      </View>
    );
  };

  const card = (children, key) => (
    <View key={key} {...glass('card')} style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, backgroundColor: colors.white, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 4 }}>
      {children}
    </View>
  );

  const matching = data.tasks.filter(passes);

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
        <Text style={{ flex: 1, minWidth: 160, fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>
          {data.total} {data.total === 1 ? 'task' : 'tasks'} including steps{filtering ? ` · ${matching.length} match` : ''}
        </Text>
        <Button small icon={all ? 'folder-outline' : 'list-outline'} label={all ? 'By category' : 'All tasks'} onPress={() => setAll((v) => !v)} />
        {canAdmin && (
          <Button
            small icon="checkmark-done-outline" label={report ? 'Hide report' : 'Check counts'}
            onPress={async () => {
              if (report) { setReport(null); return; }
              try { setReport((await api.get('/departments/reconciliation', { __skipOops: true })).data); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not build the report', tone: 'error' }); }
            }}
          />
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
        <TextInput
          value={search} onChangeText={setSearch} placeholder="Search tasks" placeholderTextColor={colors.gray[400]} accessibilityLabel="Search tasks"
          style={{ flexGrow: 1, minWidth: 160, borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, color: colors.gray[900], backgroundColor: colors.white }}
        />
        <Select label="Person" value={person} options={[['all', 'Everyone'], ['none', 'No owner'], ...people]} onChange={setPerson} />
        <Select label="Status" value={status} options={[['all', 'Any status'], ...Object.entries(STATUS)]} onChange={setStatus} />
        <Select label="Priority" value={priority} options={[['all', 'Any priority'], ...Object.entries(PRIORITY)]} onChange={setPriority} />
      </View>

      {!!report && card(
        <View style={{ gap: 6 }}>
          {report.departments.map((d) => (
            <View key={`${d.business_id}:${d.department_id || 'none'}`} style={{ gap: 2 }}>
              <Text style={{ fontSize: 13, color: colors.gray[900] }}>
                {d.business} · {d.department}: {d.total} in the database = {d.categorized} categorised + {d.needs_classification} to classify
                {d.missing.length ? ` + ${d.missing.length} not shown` : ''}{d.duplicates.length ? ` · ${d.duplicates.length} repeated titles` : ''}
              </Text>
              {d.missing.map((m) => <Text key={m.id} style={{ fontSize: 12, color: colors.red[600] }}>{m.title}: {m.why}</Text>)}
            </View>
          ))}
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>{report.broken_mappings.length} broken department links</Text>
          {report.broken_mappings.map((m) => <Text key={m.todo_id} style={{ fontSize: 12, color: colors.red[600] }}>{m.title}: {m.problem}</Text>)}
        </View>,
        'report'
      )}

      {all && card(block('all', 'All tasks', matching, false, false) || <Text style={{ color: colors.gray[500] }}>No task matches.</Text>, 'flat')}

      {!all && data.categories.map((c) => {
        const pick = (ids) => ids.map((id) => byId.get(id)).filter(passes);
        const todo = pick(c.todo);
        const pending = pick(c.pending);
        const done = pick(c.done);
        const found = todo.length + pending.length + done.length;
        if (filtering && !found) return null;
        const key = `c:${c.name}`;
        const isOpen = filtering || open.has(key);
        return card(
          <View>
            <Pressable onPress={() => flip(key)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={`${c.name}, ${c.total} tasks`} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, minHeight: 40 }}>
              <Ionicons name={isOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.gray[600]} />
              <Text style={{ flex: 1, minWidth: 120, fontSize: 15, fontWeight: '700', color: c.needs_classification ? colors.amber[700] : colors.gray[900] }}>{c.name} · {c.total}</Text>
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>To-do {c.todo.length} · Pending {c.pending.length} · Done {c.done.length}</Text>
            </Pressable>
            {isOpen && (
              <View style={{ gap: 4 }}>
                {block(`${key}:todo`, 'To-do', todo, c.needs_classification, false)}
                {block(`${key}:pending`, 'Pending', pending, c.needs_classification, false)}
                {block(`${key}:done`, 'Done', done, c.needs_classification, true)}
              </View>
            )}
          </View>,
          key
        );
      })}
      {!data.tasks.length && <Text style={{ color: colors.gray[500] }}>No tasks in this department yet.</Text>}
    </View>
  );
}
