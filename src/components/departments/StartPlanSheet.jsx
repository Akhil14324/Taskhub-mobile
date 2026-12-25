import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Switch } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { showToast } from '../../utils/events';
import Modal from '../Modal';
import DueDatePicker from '../DueDatePicker';
import { Button, Check, Input, Select } from './parts';
import { PLANS, vendorNames, withPaths, keep, countNodes, schedule, linksOf } from './plans';

/**
 * "Start from a plan": builds a ready-made tree of tasks and steps in a department (POST /todos for each, the steps
 * with parent_id, in order). Parts can be left out, vendors are named, and suggested dates can be filled in from a
 * start day. `onDone(rootIds)` after it is made.
 */
export default function StartPlanSheet({ open, onClose, business, department, today, onDone, goals = [], mayPlanGoals = false }) {
  const colors = useColors();
  const [planId, setPlanId] = useState(PLANS[0].id);
  const [vendors, setVendors] = useState('Vendor 1, Vendor 2');
  const [skipped, setSkipped] = useState(() => new Set());
  const [withDates, setWithDates] = useState(true);
  const [start, setStart] = useState(today);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(null); // { done, total }
  const [link, setLink] = useState(true); // each step waits for the one before it (Dependent on)
  const [goalChoice, setGoalChoice] = useState(''); // '' none, 'new' a new goal named after the plan, or a goal id
  const plan = PLANS.find((p) => p.id === planId) || PLANS[0];
  const activeGoals = goals.filter((g) => g.status === 'active');
  const sameGoal = plan.goal && activeGoals.find((g) => g.title.trim().toLowerCase() === plan.goal.toLowerCase());
  useEffect(() => { if (open) { setSkipped(new Set()); setStart(today); setBusy(null); } }, [open, today]);
  useEffect(() => {
    setSkipped(new Set()); // paths differ from plan to plan
    setGoalChoice(sameGoal ? String(sameGoal.id) : plan.goal && mayPlanGoals ? 'new' : '');
  }, [planId, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const tree = useMemo(() => withPaths(plan.tree({ vendors: vendorNames(vendors) })), [plan, vendors]);
  const chosen = useMemo(() => {
    const kept = keep(tree, skipped);
    return withDates ? schedule(kept, start, !!plan.parallel) : kept;
  }, [tree, skipped, withDates, start, plan]);
  const links = useMemo(() => (link ? linksOf(chosen, !!plan.parallel) : []), [link, chosen, plan]);
  const total = countNodes(chosen);
  const flip = (path) => setSkipped((s) => { const n = new Set(s); if (n.has(path)) n.delete(path); else n.add(path); return n; });

  const create = async () => {
    let done = 0;
    const roots = [];
    const ids = new Map(); // plan path -> the task made for it
    setBusy({ done, total });
    const make = async (node, parentId) => {
      const body = {
        title: node.title,
        ...(parentId ? { parent_id: parentId } : { business_id: business.id, department_id: department.id || undefined }),
        ...(node.start_date ? { start_date: node.start_date, due_date: node.due_date } : {}),
      };
      const res = await api.post('/todos', body, { __skipOops: true, __allowRepeat: true });
      const id = res.data?.id ?? res.data?.todo?.id;
      if (!id) throw new Error('The server did not say which task it made');
      done += 1;
      ids.set(node.path, id);
      setBusy({ done, total });
      for (const child of node.children || []) await make(child, id);
      return id;
    };
    try {
      for (const node of chosen) roots.push(await make(node, null));
      // The links: a step is Blocked until what it waits for is done.
      let linked = 0;
      for (const [path, before] of links) {
        const id = ids.get(path);
        const wait = before.map((p) => ids.get(p)).filter(Boolean);
        if (!id || !wait.length) continue;
        try { await api.put(`/todos/${id}/depends-on`, { ids: wait }, { __skipOops: true }); linked += 1; } catch { /* the task is made; the link can be set in Workflow */ }
      }
      // The goal: an existing one, or a new one named after the plan that ends when the plan does.
      let goalName = '';
      if (goalChoice) {
        try {
          let goalId = Number(goalChoice) || null;
          if (goalChoice === 'new') {
            const ends = chosen.map((n) => n.due_date).filter(Boolean).sort().pop() || start;
            const res = await api.post('/goal-boards/goals', { title: plan.goal || plan.name, department_id: department.id, ends_on: ends, keywords: '' }, { __skipOops: true });
            goalId = res.data?.goal?.id;
          }
          if (goalId) {
            await api.post(`/goal-boards/goals/${goalId}/tasks`, { ids: roots }, { __skipOops: true });
            goalName = goalChoice === 'new' ? plan.goal || plan.name : activeGoals.find((g) => g.id === goalId)?.title || 'the goal';
          }
        } catch (e) {
          showToast({ message: e?.response?.data?.error || 'The tasks were made, but could not be put under the goal', tone: 'error' });
        }
      }
      showToast({ message: `${done} tasks and steps made in ${department.name}${linked ? `, ${linked} linked in order` : ''}${goalName ? `, under "${goalName}"` : ''}`, tone: 'success', icon: 'git-network-outline' });
      onDone?.(roots);
      onClose();
    } catch (e) {
      showToast({ message: `${e?.response?.data?.error || e.message || 'Could not make the plan'}${done ? ` (${done} of ${total} were made)` : ''}`, tone: 'error' });
      if (done) onDone?.(roots);
      setBusy(null);
    }
  };

  const Node = ({ node, depth }) => {
    const off = skipped.has(node.path);
    return (
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: depth * 20, paddingVertical: 4 }}>
          <Check on={!off} onPress={() => flip(node.path)} label={`${off ? 'Include' : 'Leave out'} ${node.title}`} />
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: depth ? '400' : '600', color: off ? colors.gray[400] : colors.gray[900], textDecorationLine: off ? 'line-through' : 'none' }}>{node.title}</Text>
          {!off && withDates && !!node.start_date && (
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>{node.start_date === node.due_date ? formatDue(node.due_date) : `${formatDue(node.start_date)} – ${formatDue(node.due_date)}`}</Text>
          )}
        </View>
        {!off && (node.children || []).map((c) => <Node key={c.path} node={c} depth={depth + 1} />)}
      </View>
    );
  };
  // The preview shows every node (left-out ones crossed through); dates come from the kept, scheduled tree.
  const dated = useMemo(() => {
    const byPath = new Map();
    const walk = (nodes) => nodes.forEach((n) => { byPath.set(n.path, n); walk(n.children || []); });
    walk(chosen);
    const merge = (nodes) => nodes.map((n) => ({ ...n, ...(byPath.get(n.path) ? { start_date: byPath.get(n.path).start_date, due_date: byPath.get(n.path).due_date } : {}), children: n.children ? merge(n.children) : undefined }));
    return merge(tree);
  }, [tree, chosen]);

  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} title={`Start from a plan in ${department?.name || 'this department'}`} width={640}>
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        {PLANS.length > 1 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {PLANS.map((p) => <Button key={p.id} small label={p.name} tone={p.id === planId ? 'solid' : undefined} onPress={() => setPlanId(p.id)} />)}
          </View>
        )}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{plan.name}</Text>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>{plan.description}</Text>
        </View>
        {plan.vendors && (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[700] }}>Vendors (separate them with commas)</Text>
            <Input value={vendors} onChangeText={setVendors} placeholder="Vendor names" accessibilityLabel="Vendor names" />
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>Each vendor gets its own execution step under Coordination.</Text>
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Switch value={withDates} onValueChange={setWithDates} accessibilityLabel="Fill in suggested dates" trackColor={{ true: BRAND }} />
          <Text style={{ fontSize: 13, color: colors.gray[800] }}>Fill in suggested dates from</Text>
          <Pressable
            onPress={() => setPicking(true)} disabled={!withDates} accessibilityRole="button" accessibilityLabel={`Start day: ${formatDue(start)}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.md, backgroundColor: colors.gray[100], opacity: withDates ? 1 : 0.5 }}
          >
            <Ionicons name="calendar-outline" size={14} color={colors.gray[600]} />
            <Text style={{ fontSize: 13, color: colors.gray[900] }}>{formatDue(start)}</Text>
          </Pressable>
        </View>
        <Text style={{ fontSize: 12, color: colors.gray[500], marginTop: -spacing.sm }}>Only suggestions: you can change any date later.</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Switch value={link} onValueChange={setLink} accessibilityLabel="Each step waits for the one before it" trackColor={{ true: BRAND }} />
          <Text style={{ fontSize: 13, color: colors.gray[800], flex: 1 }}>Each step waits for the one before it ({links.length} links). A step stays Blocked until then, and its owner is told when it is ready.</Text>
        </View>
        {(mayPlanGoals || activeGoals.length > 0) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 13, color: colors.gray[800] }}>Put the work categories under</Text>
            <Select
              label="Goal" value={goalChoice} onChange={setGoalChoice}
              options={[['', 'No goal'], ...(mayPlanGoals && plan.goal && !sameGoal ? [['new', `A new goal: ${plan.goal}`]] : []), ...activeGoals.map((g) => [String(g.id), g.title])]}
            />
          </View>
        )}
        <ScrollView style={{ maxHeight: 340, borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md }} contentContainerStyle={{ padding: spacing.sm }}>
          {dated.map((n) => <Node key={n.path} node={n} depth={0} />)}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.sm }}>
          {!!busy && <Text style={{ fontSize: 13, color: colors.gray[600], marginRight: 'auto' }}>Making {busy.done} of {busy.total}…</Text>}
          <Button label="Cancel" onPress={onClose} disabled={!!busy} />
          <Button tone="solid" icon="git-network-outline" label={`Make ${total} tasks and steps`} disabled={!total || !!busy} onPress={create} />
        </View>
      </View>
      {picking && <DueDatePicker visible allowTime={false} date={start} onClose={() => setPicking(false)} onChange={({ date }) => date && setStart(date)} />}
    </Modal>
  );
}
