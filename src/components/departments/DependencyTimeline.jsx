import { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { Input } from './parts';
import PlanTab from '../road/PlanTab';
import useRoad from '../road/useRoad';
import { chainOf } from '../road/model';

/**
 * The Dependency timeline of a department: the road's Gantt with task codes on the bars, arrows from what must finish first,
 * and a search that takes a code (A2.03), a name or any department: the chosen task's whole upstream and downstream stay lit.
 * Example: pick A2.03 and it plainly starts only after the steps it waits for finish.
 */
export default function DependencyTimeline({ programmeId, departmentId, onOpenTask }) {
  const colors = useColors();
  const r = useRoad(programmeId);
  const [q, setQ] = useState('');
  const focus = useMemo(() => {
    const text = q.trim().toLowerCase();
    if (!text || !r.acts) return null;
    const hit = r.acts.find((a) => (a.code || '').toLowerCase() === text) || r.acts.find((a) => (a.code || '').toLowerCase().startsWith(text) && /\d/.test(text)) || r.acts.find((a) => a.name.toLowerCase().includes(text));
    if (!hit) return null;
    return { hit, ids: new Set([hit.id, ...chainOf(hit.id, r.links, 'up'), ...chainOf(hit.id, r.links, 'down')]) };
  }, [q, r.acts, r.links]);
  if (r.error) return <Text style={{ color: colors.red[600] }}>{r.error}</Text>;
  if (!r.road || !r.acts) return <Text style={{ color: colors.gray[500] }}>Loading...</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      <Input value={q} onChangeText={setQ} placeholder="Find a task by code (A2.03) or name: its whole chain stays lit" accessibilityLabel="Find a task" />
      {!!q.trim() && <Text style={{ fontSize: 13, color: colors.gray[700] }}>{focus ? `${focus.hit.code || ''} ${focus.hit.name} starts ${focus.hit.early_start} and waits for ${focus.ids.size - 1 > 0 ? 'the steps lit here' : 'nothing'}. ${focus.ids.size} steps are in its chain.` : 'No task matches.'}</Text>}
      <PlanTab road={r.road} acts={r.acts} links={r.links} byId={r.byId} floors={r.floors} departments={r.departments} today={r.today} onOpen={(id) => { const a = r.byId.get(id); if (a?.todo_id) onOpenTask?.(a.todo_id); }} focusIds={focus?.ids} initialDepartment={departmentId} height={520} />
    </View>
  );
}
