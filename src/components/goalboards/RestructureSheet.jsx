import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { formatDue, timeAgo } from '../../utils/dates';
import Modal from '../Modal';
import { Button, Select } from '../departments/parts';
import { StagePill, PalettePill } from './parts';

function Tile({ label, value, tone }) {
  const colors = useColors();
  return (
    <View style={{ flexGrow: 1, flexBasis: 140, padding: spacing.sm + 2, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: colors.white, gap: 2 }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: tone || colors.gray[900] }}>{value}</Text>
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>{label}</Text>
    </View>
  );
}

const SHOW = [['all', 'All tasks'], ['moving', 'Going under a goal'], ['unassigned', 'Staying in Unassigned goal']];

/**
 * Restructure: shows where every unfinished task would go (department and goal) before anything changes, lets the
 * person change any row, and applies it only when confirmed. Earlier runs are listed with Undo.
 */
export default function RestructureSheet({ open, onClose, onApplied }) {
  const colors = useColors();
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [choice, setChoice] = useState({}); // todo_id -> goal id as text ('' = Unassigned goal)
  const [show, setShow] = useState('all');
  const [result, setResult] = useState(null);
  const [runs, setRuns] = useState([]);

  const loadRuns = useCallback(() => api.get('/goal-boards/restructure/runs', { __skipOops: true }).then((r) => setRuns(r.data.runs)).catch(() => {}), []);
  const load = useCallback(async () => {
    setPreview(null); setError(''); setResult(null);
    try {
      const res = await api.get('/goal-boards/restructure/preview', { __skipOops: true });
      setPreview(res.data);
      setChoice(Object.fromEntries(res.data.items.map((i) => [i.todo_id, i.goal_id ? String(i.goal_id) : ''])));
    } catch (e) {
      setError(e?.response?.data?.error || 'Could not prepare the preview');
    }
  }, []);
  useEffect(() => { if (open) { load(); loadRuns(); setShow('all'); } }, [open, load, loadRuns]);

  const goals = useMemo(() => new Map((preview?.goals || []).map((g) => [g.id, g])), [preview]);
  const items = preview?.items || [];
  const moving = items.filter((i) => choice[i.todo_id]);
  const shown = items.filter((i) => (show === 'all' ? true : show === 'moving' ? !!choice[i.todo_id] : !choice[i.todo_id]));
  // Grouped by where the task ends up: business › department.
  const groups = useMemo(() => {
    const by = new Map();
    for (const i of shown) {
      const g = goals.get(Number(choice[i.todo_id]));
      const dep = g?.department_name || i.department_name || i.suggested_department_name || 'No department';
      const key = `${i.business_name} › ${dep}`;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(i);
    }
    return [...by].sort((a, b) => a[0].localeCompare(b[0]));
  }, [shown, goals, choice]);

  const apply = async () => {
    const ok = await confirmDialog({
      title: `Put ${moving.length} ${moving.length === 1 ? 'task' : 'tasks'} under their goals?`,
      message: 'Only these unfinished tasks change: each goes under the goal shown, and a task without a department takes its goal\'s department. Completed and archived tasks are not touched. You can undo this afterwards.',
      confirmLabel: 'Apply',
    });
    if (!ok) return;
    try {
      const res = await api.post('/goal-boards/restructure/apply', { items: moving.map((i) => ({ todo_id: i.todo_id, goal_id: Number(choice[i.todo_id]) })) }, { __skipOops: true, timeout: 120000 });
      setResult(res.data);
      showToast({ message: `${res.data.linked} ${res.data.linked === 1 ? 'task' : 'tasks'} put under goals`, tone: 'success', icon: 'flag' });
      onApplied?.();
      loadRuns();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not apply the restructure', tone: 'error' });
    }
  };

  const undo = async (run) => {
    const ok = await confirmDialog({
      title: 'Undo this restructure?',
      message: `The ${run.still_linked} ${run.still_linked === 1 ? 'task' : 'tasks'} it put under goals (and not moved since) go back to "Unassigned goal", and departments it set are put back. The tasks themselves are not changed.`,
      confirmLabel: 'Undo', destructive: true,
    });
    if (!ok) return;
    try {
      const res = await api.post(`/goal-boards/restructure/runs/${run.id}/undo`, {}, { __skipOops: true });
      showToast({ message: `Undone: ${res.data.released} ${res.data.released === 1 ? 'task' : 'tasks'} back in Unassigned goal`, tone: 'success', icon: 'arrow-undo' });
      onApplied?.();
      loadRuns();
      if (!result) load();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not undo it', tone: 'error' });
    }
  };

  const s = preview?.summary;
  return (
    <Modal open={open} onClose={onClose} title="Restructure unfinished tasks under goals" width={980}>
      <ScrollView style={{ maxHeight: 700 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
        <View style={{ flexDirection: 'row', gap: 8, padding: spacing.sm + 2, borderRadius: radius.md, backgroundColor: colors.gray[100] }}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.gray[700]} />
          <Text style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>
            Only unfinished tasks (To Do, In Progress, Review, Rework, Stuck, On hold) are looked at. Completed and archived tasks stay exactly as they are. Nothing changes until you press Apply, and every restructure can be undone.
          </Text>
        </View>
        {!!error && <Text style={{ color: colors.red[600] }}>{error}</Text>}
        {!preview && !error && <ActivityIndicator color={BRAND} style={{ marginVertical: spacing.xl }} />}
        {!!result && (
          <View style={{ gap: 6, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.green[100], backgroundColor: colors.green[50] }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>Done: {result.linked} {result.linked === 1 ? 'task' : 'tasks'} put under goals{result.placed ? `, ${result.placed} given a department` : ''}.</Text>
            {result.skipped.map((x) => <Text key={x.id} style={{ fontSize: 12, color: colors.gray[700] }}>Task #{x.id}: {x.error}</Text>)}
            <View style={{ flexDirection: 'row', gap: spacing.sm }}><Button small icon="refresh" label="Preview again" onPress={load} /><Button small label="Close" onPress={onClose} /></View>
          </View>
        )}
        {!!preview && !result && (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Tile label="Unfinished tasks looked at" value={s.looked_at} />
              <Tile label="Will go under a goal" value={moving.length} tone={BRAND} />
              <Tile label='Stay in "Unassigned goal"' value={items.length - moving.length} />
              <Tile label="Already under a goal" value={s.already_under_goal} />
              <Tile label="Personal, not in a business (left alone)" value={s.personal_left_alone} />
            </View>
            {!!s.outside_your_departments && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{s.outside_your_departments} tasks are in departments you do not look after; their managers can restructure them.</Text>}
            {s.truncated && <Text style={{ fontSize: 12, color: colors.red[600] }}>Only the first 3000 tasks were looked at. Apply this, then preview again for the rest.</Text>}
            {!preview.goals.length && <Text style={{ fontSize: 13, color: colors.gray[700] }}>There is no active goal you can manage yet. Add the department goals first, then come back here.</Text>}
            {!!items.length && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
                <Select label="Show" value={show} options={SHOW} onChange={setShow} />
                <Text style={{ fontSize: 12, color: colors.gray[600] }}>Change the goal of any row before you apply. "Unassigned goal" leaves a task where it is for someone to place by hand.</Text>
              </View>
            )}
            {groups.map(([name, rows]) => (
              <View key={name} style={{ gap: 6 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{name} <Text style={{ fontWeight: '400', color: colors.gray[500] }}>· {rows.length}</Text></Text>
                <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
                  {rows.map((i, n) => {
                    const picked = goals.get(Number(choice[i.todo_id]));
                    const suggested = picked && picked.id === i.goal_id;
                    const options = [['', 'Unassigned goal'], ...i.options.map((id) => goals.get(id)).filter(Boolean).map((g) => [String(g.id), `${g.title} (${g.department_name})`])];
                    return (
                      <View key={i.todo_id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, padding: spacing.sm + 2, borderTopWidth: n ? 1 : 0, borderColor: colors.gray[200] }}>
                        <View style={{ flexGrow: 1, flexBasis: 260, minWidth: 0, gap: 4 }}>
                          <Text numberOfLines={2} style={{ fontSize: 14, color: colors.gray[900] }}>{i.title}</Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            <StagePill stage={i.stage} small />
                            {!!i.assignee_name && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{i.assignee_name}</Text>}
                            {!!i.due_date && <Text style={{ fontSize: 12, color: colors.gray[600] }}>Due {formatDue(i.due_date)}</Text>}
                            <Text style={{ fontSize: 12, color: colors.gray[600] }}>
                              {i.department_name ? `In ${i.department_name}` : picked ? `No department yet → ${picked.department_name}` : i.suggested_department_name ? `Suggested: ${i.suggested_department_name}` : 'No department'}
                            </Text>
                          </View>
                        </View>
                        <View style={{ flexGrow: 1, flexBasis: 260, gap: 4 }}>
                          <Select label={`Goal for ${i.title}`} value={choice[i.todo_id] || ''} options={options} onChange={(v) => setChoice((c) => ({ ...c, [i.todo_id]: v }))} />
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {suggested && i.confidence && <PalettePill small label={i.confidence === 'high' ? 'Sure' : 'Likely'} color={i.confidence === 'high' ? 'green' : 'orange'} />}
                            {!suggested && picked && <PalettePill small label="Your choice" color="purple" />}
                            <Text numberOfLines={2} style={{ flex: 1, fontSize: 11, color: colors.gray[500] }}>{suggested || !picked ? i.reason : 'Chosen by hand'}</Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
            {!items.length && <Text style={{ fontSize: 13, color: colors.gray[600] }}>Every unfinished task you look after is already under a goal.</Text>}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
              <Button label="Cancel" onPress={onClose} />
              <Button tone="solid" icon="flag" label={`Apply: ${moving.length} ${moving.length === 1 ? 'task' : 'tasks'} under goals`} disabled={!moving.length} onPress={apply} />
            </View>
          </>
        )}
        {!!runs.length && (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>Earlier restructures</Text>
            {runs.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200] }}>
                <Ionicons name={r.undone_at ? 'arrow-undo-outline' : 'git-merge-outline'} size={16} color={colors.gray[600]} />
                <Text style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>
                  {timeAgo(r.created_at)} by {r.run_by_name || 'someone'} · {r.linked} put under goals{r.placed ? `, ${r.placed} given a department` : ''}
                  {r.undone_at ? ` · undone${r.undone_by_name ? ` by ${r.undone_by_name}` : ''}` : ` · ${r.still_linked} still there`}
                </Text>
                {r.can_undo && <Pressable onPress={() => undo(r)} accessibilityRole="button" accessibilityLabel="Undo this restructure"><Text style={{ color: BRAND, fontWeight: '700' }}>Undo</Text></Pressable>}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Modal>
  );
}
