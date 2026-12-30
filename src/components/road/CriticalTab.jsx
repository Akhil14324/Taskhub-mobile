import { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { Select } from '../departments/parts';
import TaskCard, { Arrow, More } from './TaskCard';

/** The steps that decide the completion date, in the order they happen; an arrow where one waits for the one above. */
export default function CriticalTab({ acts, links, byId, onOpen }) {
  const colors = useColors();
  const [show, setShow] = useState('critical');
  const rows = useMemo(() => acts
    .filter((a) => a.status !== 'done' && a.kind !== 'milestone' && a.feeds_opening && (show === 'critical' ? a.is_critical : show === 'late' ? a.is_critical && (a.state === 'risk' || a.slip_days > 0) : a.total_float != null && a.total_float <= 10))
    .sort((x, y) => (x.early_start || '').localeCompare(y.early_start || '') || x.id - y.id), [acts, show]);
  const linked = useMemo(() => new Set(links.map((l) => `${l.pred}:${l.succ}`)), [links]);
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Select label="Show" value={show} onChange={setShow} options={[['critical', 'Critical path'], ['late', 'Critical and delayed'], ['affect', 'Could affect the deadline']]} />
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>{rows.length} tasks in date order</Text>
      </View>
      <More items={rows} empty="Nothing here." render={(a, i) => (
        <View key={a.id} style={{ gap: 6 }}>
          {i > 0 && linked.has(`${rows[i - 1].id}:${a.id}`) && <Arrow />}
          <TaskCard a={a} byId={byId} onOpen={onOpen} note={`${a.impact}${a.slip_days > 0 ? ` · ${a.slip_days} working days later than planned` : ''}`} />
        </View>
      )} />
    </View>
  );
}
