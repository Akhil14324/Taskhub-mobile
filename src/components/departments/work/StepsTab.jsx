import { useMemo, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useColors } from '../../../context/ThemeContext';
import { spacing, BRAND } from '../../../theme/theme';
import useIsDesktop from '../../../hooks/useBreakpoint';
import api from '../../../api/client';
import { showToast } from '../../../utils/events';
import DepartmentTasks from '../DepartmentTasks';
import useDepartmentSteps from '../useDepartmentSteps';
import useStepDates from '../StepDates';
import { allWithSteps } from '../steps';

/**
 * The steps of one work category in order (loaded on demand from GET /departments/steps): tick, status, owner, due
 * dates, priority, what each waits for, the next action, and "Add a step". Every row opens its task.
 */
export default function StepsTab({ root, structure, today, onOpen, onChanged }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const rootList = useMemo(() => [root], [root]);
  const steps = useDepartmentSteps(rootList);
  const [open, setOpen] = useState(() => new Set([root.id]));
  const reload = () => { steps.reload(); onChanged?.(); };
  const dates = useStepDates({ onSaved: reload });
  // Open every level that has steps once they arrive, so the whole category reads from top to bottom.
  const [openedAll, setOpenedAll] = useState(false);
  if (steps.ready && !openedAll) { setOpenedAll(true); setOpen(new Set(allWithSteps(rootList, steps.kids))); }
  const everything = useMemo(() => [root, ...[...steps.kids.values()].flat()], [root, steps.kids]);
  const toggle = (id) => setOpen((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const addStep = async (parent, title) => {
    try { await api.post('/todos', { title, parent_id: parent.id }, { __skipOops: true }); setOpen((cur) => new Set(cur).add(parent.id)); reload(); return true; }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not add the step', tone: 'error' }); return false; }
  };
  if (!steps.ready) return <ActivityIndicator color={BRAND} style={{ marginVertical: spacing.xl }} />;
  const none = !(steps.kids.get(root.id) || []).length;
  return (
    <View style={{ gap: spacing.sm }}>
      {none && <Text style={{ fontSize: 14, color: colors.gray[500] }}>This category has no steps yet. Add the first one below.</Text>}
      <DepartmentTasks
        tasks={rootList} structure={structure} today={today} wide={desktop} onOpen={onOpen} kids={steps.kids} open={open} onToggle={toggle}
        onAddStep={addStep} onDates={dates.edit} columns={desktop ? ['owners', 'status', 'priority', 'dates', 'waiting', 'next'] : ['owners', 'status', 'priority', 'dates', 'waiting', 'next']}
        onChanged={reload} candidates={everything}
      />
      {dates.host}
    </View>
  );
}
