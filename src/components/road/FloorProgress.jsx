import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { Card } from '../departments/parts';
import TaskCard, { More } from './TaskCard';
import { Bar } from './DeadlineHeader';
import { STATES, STATE_ORDER } from './status';

function Fold({ label, rows, depth, children }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginLeft: depth * 14, gap: 4 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5 }}>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.gray[500]} />
        <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.gray[900] }}>{label}</Text>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>{rows.filter((r) => r.status === 'done').length}/{rows.length} done</Text>
      </Pressable>
      {open && children()}
    </View>
  );
}

const groupBy = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m].sort((a, b) => a[0].localeCompare(b[0])); };

/** Each floor: progress against plan, how many tasks sit in each status, then department, work category and tasks. */
export default function FloorProgress({ board, byId, onOpen }) {
  const colors = useColors();
  const rowsOf = (code) => board.activities.filter((a) => a.floor === code && a.kind !== 'milestone' && !a.switched_off);
  const floorless = board.activities.filter((a) => !a.floor && a.kind !== 'milestone' && !a.switched_off);
  const tree = (rows) => () => groupBy(rows, (a) => a.department || 'Other').map(([d, list]) => (
    <Fold key={d} label={d} rows={list} depth={1}>{() => groupBy(list, (a) => a.category || a.area || 'Other').map(([c, tasks]) => (
      <Fold key={c} label={c} rows={tasks} depth={1}>{() => <More items={tasks} empty="" render={(a) => <TaskCard key={a.id} a={a} byId={byId} onOpen={onOpen} />} />}</Fold>
    ))}</Fold>
  ));
  return (
    <Card>
      {board.floors.map((f) => (
        <View key={f.code} style={{ gap: 4, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.gray[100] }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>{f.name}</Text>
            <Text style={{ fontSize: 12, color: colors.gray[600] }}>{f.actual}% done{f.planned == null ? '' : ` · planned ${f.planned}%`}</Text>
            {STATE_ORDER.filter((k) => f.counts[k]).map((k) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }} accessibilityLabel={`${f.counts[k]} ${STATES[k].label}`}>
                <View style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: STATES[k].color }} /><Text style={{ fontSize: 12, color: colors.gray[700] }}>{f.counts[k]}</Text>
              </View>
            ))}
          </View>
          <Bar actual={f.actual} planned={f.planned} />
          <Fold label="Departments and tasks" rows={rowsOf(f.code)} depth={0}>{tree(rowsOf(f.code))}</Fold>
        </View>
      ))}
      {!!floorless.length && <Fold label="No floor set (whole building, design, buying, approvals)" rows={floorless} depth={0}>{tree(floorless)}</Fold>}
    </Card>
  );
}
