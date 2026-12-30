import { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { Card, Select } from '../departments/parts';
import TaskCard, { More } from './TaskCard';

/** What can actually be worked on today: under way, or with everything before it finished. Departments run in parallel. */
export default function TodayWork({ acts, byId, departments, floors, onOpen }) {
  const colors = useColors();
  const [dept, setDept] = useState('all');
  const [floor, setFloor] = useState('all');
  const rows = useMemo(() => acts.filter((a) => a.can_work), [acts]);
  const rank = (a) => (a.state === 'risk' ? 0 : a.status === 'in_progress' ? 1 : a.is_critical ? 2 : 3);
  const shown = rows.filter((a) => (dept === 'all' || String(a.department_id) === dept) && (floor === 'all' || a.floor === floor))
    .sort((x, y) => rank(x) - rank(y) || (x.late_start || '').localeCompare(y.late_start || ''));
  const streams = departments.map((d) => [d, rows.filter((a) => a.department_id === d.id).length]).filter(([, n]) => n);
  return (
    <Card>
      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Can be started or continued today ({rows.length})</Text>
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>Running in parallel: {streams.map(([d, n]) => `${d.name} ${n}`).join(' · ') || 'nothing'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Select label="Department" value={dept} onChange={setDept} options={[['all', 'All departments'], ...departments.map((d) => [String(d.id), d.name])]} />
        <Select label="Floor" value={floor} onChange={setFloor} options={[['all', 'All floors'], ...floors.map((f) => [f.code, f.name])]} />
      </View>
      <More items={shown} empty="Nothing can be worked on with these filters." render={(a) => <TaskCard key={a.id} a={a} byId={byId} onOpen={onOpen} />} />
    </Card>
  );
}
