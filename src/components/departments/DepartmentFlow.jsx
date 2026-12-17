import { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import Svg, { Path, Defs, Marker } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { firstName } from '../../utils/names';
import { paletteHex, paletteInk } from '../board/model';
import { STATUS_LOOK, statusOf, ownersOfTask } from './model';
import { readiness, blockedWhy, flowLevels, dueOf } from '../../utils/workflow';

const NODE_W = 210;
const NODE_H = 92;
const GAP_X = 56;
const GAP_Y = 14;

function lookOf(item) {
  const state = readiness(item);
  if (item.is_done) return ['Done', 'green'];
  if (state === 'blocked' && item.dep_state === 'blocked') return ['Blocked', 'red'];
  if (state === 'ready') return ['Ready to start', 'green'];
  return STATUS_LOOK[statusOf(item)] || STATUS_LOOK.todo;
}

import WaitsForSheet from './WaitsForSheet';
import useTaskControls from './TaskControls';

/** One chart: a work category's steps in columns by dependency level, arrows from what is waited for. */
function Chart({ title, items, today, onOpen, onEdit, ctl }) {
  const colors = useColors();
  const levels = useMemo(() => flowLevels(items), [items]);
  const columns = useMemo(() => {
    const cols = [];
    for (const it of items) {
      const l = levels.get(it.id) || 0;
      (cols[l] = cols[l] || []).push(it);
    }
    return cols.map((c) => c || []);
  }, [items, levels]);
  const pos = new Map();
  columns.forEach((col, x) => col.forEach((it, y) => pos.set(it.id, { x: x * (NODE_W + GAP_X), y: y * (NODE_H + GAP_Y) })));
  const width = Math.max(1, columns.length) * (NODE_W + GAP_X) - GAP_X;
  const height = Math.max(...columns.map((c) => c.length), 1) * (NODE_H + GAP_Y) - GAP_Y;
  const edges = [];
  for (const it of items) {
    for (const d of it.depends_on || []) {
      const from = pos.get(d.id);
      const to = pos.get(it.id);
      if (!from || !to) continue;
      const x1 = from.x + NODE_W;
      const y1 = from.y + NODE_H / 2;
      const x2 = to.x - 4;
      const y2 = to.y + NODE_H / 2;
      const mid = (x1 + x2) / 2;
      edges.push({ key: `${d.id}-${it.id}`, d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`, open: !d.is_done });
    }
  }
  const outside = items.filter((it) => (it.depends_on || []).some((d) => !pos.has(d.id)));
  const done = items.filter((i) => i.is_done).length;
  return (
    <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
        <Ionicons name="git-network-outline" size={16} color={colors.gray[600]} />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{title}</Text>
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>{done} of {items.length} done</Text>
      </View>
      <ScrollView horizontal contentContainerStyle={{ padding: spacing.md }}>
        <View style={{ width, height }}>
          <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs>
              <Marker id="arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <Path d="M0,0 L10,5 L0,10 z" fill={colors.red[500]} />
              </Marker>
              <Marker id="arrow-done" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <Path d="M0,0 L10,5 L0,10 z" fill={colors.gray[400]} />
              </Marker>
            </Defs>
            {edges.map((e) => (
              <Path key={e.key} d={e.d} stroke={e.open ? colors.red[400] : colors.gray[300]} strokeWidth={e.open ? 2 : 1.5} fill="none" markerEnd={`url(#${e.open ? 'arrow-open' : 'arrow-done'})`} />
            ))}
          </Svg>
          {items.map((it) => {
            const p = pos.get(it.id);
            const [label, color] = lookOf(it);
            const owners = ownersOfTask(it);
            const due = dueOf(it);
            const late = !it.is_done && due && due < today;
            // The open area and the branch button sit side by side: a button inside a button is invalid HTML.
            return (
              <View key={it.id} style={{ position: 'absolute', left: p.x, top: p.y, width: NODE_W, height: NODE_H }}>
              <Pressable
                onPress={() => onOpen(it)} accessibilityRole="button"
                accessibilityLabel={`${it.title}, ${label}${readiness(it) === 'blocked' ? `. ${blockedWhy(it)}` : ''}`}
                style={({ hovered }) => ({
                  width: NODE_W, height: NODE_H, padding: 8, paddingRight: 8, gap: 4,
                  borderRadius: radius.md, borderWidth: 1, borderLeftWidth: 4, borderColor: hovered ? colors.gray[400] : colors.gray[200],
                  borderLeftColor: paletteHex(color), backgroundColor: it.is_done ? colors.gray[50] : colors.white,
                })}
              >
                <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: '600', paddingRight: 24, color: it.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: it.is_done ? 'line-through' : 'none' }}>{it.title}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {ctl.statusCell(it)}
                  {!!due && <Text numberOfLines={1} style={{ fontSize: 11, color: late ? colors.red[600] : colors.gray[600] }}>{formatDue(due)}</Text>}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto', paddingRight: 22 }}>
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 11, color: colors.gray[600] }}>{owners.length ? owners.map((o) => firstName(o.name)).join(', ') : 'No owner'}</Text>
                  {(it.downstream_count || 0) > 0 && !it.is_done && <Text style={{ fontSize: 11, fontWeight: '600', color: late ? colors.red[600] : colors.gray[700] }}>{it.downstream_count} waiting</Text>}
                </View>
              </Pressable>
              <View style={{ position: 'absolute', right: 6, top: 6 }}>{ctl.tick(it)}</View>
              {it.can_edit !== false && !it.is_done && (
                <Pressable
                  onPress={() => onEdit(it, items)} accessibilityRole="button" accessibilityLabel={`Set what ${it.title} waits for`}
                  style={({ hovered }) => ({ position: 'absolute', right: 4, bottom: 4, width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
                >
                  <Ionicons name="git-branch-outline" size={15} color={BRAND} />
                </Pressable>
              )}
              </View>
            );
          })}
        </View>
      </ScrollView>
      {!!outside.length && (
        <Text style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm, fontSize: 12, color: colors.gray[500] }}>
          {outside.length} step{outside.length === 1 ? '' : 's'} also wait{outside.length === 1 ? 's' : ''} for work outside this chart.
        </Text>
      )}
    </View>
  );
}

/**
 * Workflow view of a department: the department's tasks as one chart (when they depend on each other) and each
 * work category (a task with steps) as its own chart. Steps in the same column can run side by side; an arrow means
 * "waits for" (red while what it waits for is open). The branch icon on a step sets what it waits for.
 */
export default function DepartmentFlow({ tasks, kids, today, onOpen, onSaved }) {
  const colors = useColors();
  const [editing, setEditing] = useState(null); // { item, siblings }
  // Tick and status change right on a card, like in the list.
  const ctl = useTaskControls({ onChanged: onSaved });
  const linkedTop = tasks.some((t) => (t.depends_on || []).length || (t.downstream_count || 0) > 0);
  const categories = tasks.filter((t) => (kids.get(t.id) || []).length);
  const loose = tasks.filter((t) => !(kids.get(t.id) || []).length);
  return (
    <View style={{ gap: spacing.md }}>
      <Text style={{ fontSize: 12, color: colors.gray[600] }}>
        Read left to right. Steps in the same column can run side by side; a red arrow means the next step is still waiting. Tap the branch icon on a step to set what it waits for.
      </Text>
      {linkedTop && tasks.length > 1 && (
        <Chart title="Tasks of this department" items={tasks} today={today} onOpen={onOpen} ctl={ctl} onEdit={(item, siblings) => setEditing({ item, siblings })} />
      )}
      {categories.map((c) => (
        <Chart key={c.id} title={c.title} items={kids.get(c.id)} today={today} onOpen={onOpen} ctl={ctl} onEdit={(item, siblings) => setEditing({ item, siblings })} />
      ))}
      {!linkedTop && loose.length > 1 && (
        <Chart title="Tasks without steps" items={loose} today={today} onOpen={onOpen} ctl={ctl} onEdit={(item, siblings) => setEditing({ item, siblings })} />
      )}
      {!tasks.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>No tasks here.</Text>}
      {ctl.sheets}
      {!!editing && <WaitsForSheet item={editing.item} siblings={editing.siblings} onClose={() => setEditing(null)} onSaved={onSaved} />}
    </View>
  );
}
