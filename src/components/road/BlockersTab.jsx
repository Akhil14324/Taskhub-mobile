import { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { Select, Card } from '../departments/parts';
import TaskCard, { More } from './TaskCard';
import { blockersOf } from './status';

/** Tasks preventing others from progressing: act on the first ones and the most work is freed. */
export default function BlockersTab({ acts, byId, departments, onOpen }) {
  const colors = useColors();
  const [dept, setDept] = useState('all');
  const [show, setShow] = useState('now');
  const rows = useMemo(() => blockersOf(acts, byId)
    .filter((a) => (dept === 'all' || String(a.department_id) === dept) && (show === 'all' || !a.waiting_on.length)), [acts, byId, dept, show]);
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Select label="Show" value={show} onChange={setShow} options={[['now', 'Can be acted on now'], ['all', 'All blockers']]} />
        <Select label="Department" value={dept} onChange={setDept} options={[['all', 'All departments'], ...departments.map((d) => [String(d.id), d.name])]} />
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>{rows.length} tasks, the ones holding up the most first</Text>
      </View>
      <Card>
        <More items={rows} empty="Nothing is holding other work up." render={(a) => {
          const next = a.dependents.map((id) => byId.get(id)).filter((d) => d?.waiting_on?.includes(a.id));
          return <TaskCard key={a.id} a={a} byId={byId} onOpen={onOpen} note={`Holds up ${a.holds_up} later tasks · next: ${next.slice(0, 2).map((d) => d.code || d.name).join(', ')}${next.length > 2 ? ` +${next.length - 2}` : ''}`} />;
        }} />
      </Card>
    </View>
  );
}
