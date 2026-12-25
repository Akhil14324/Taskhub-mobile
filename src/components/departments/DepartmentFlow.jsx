import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import Svg, { Path, Defs, Marker } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { formatDue } from '../../utils/dates';
import { firstName } from '../../utils/names';
import { getItemAsync, setItemAsync } from '../../utils/secureStorage';
import { paletteHex } from '../board/model';
import { STATUS_LOOK, statusOf, ownersOfTask } from './model';
import { readiness, blockedWhy, flowLevels, dueOf } from '../../utils/workflow';
import { allItems } from './DepartmentOverview';
import WaitsForSheet from './WaitsForSheet';
import useTaskControls from './TaskControls';
import useDepartmentPlan from './useDepartmentPlan';
import { StepBadge, IndicatorPill, IndicatorLegend, NextUpPanel, ExecutionDetails, iconOf } from './SmartOrder';
import OrderSheet from '../plan/OrderSheet';

const NODE_W = 210;
const NODE_H = 92;
// Smart order cards also carry the step, the indicator and the action.
const SMART_W = 248;
const SMART_H = 136;
const GAP_X = 56;
const GAP_Y = 14;
const SMART_KEY = 'departments.smartOrder';

function lookOf(item) {
  const state = readiness(item);
  if (item.is_done) return ['Done', 'green'];
  if (state === 'blocked' && item.dep_state === 'blocked') return ['Blocked', 'red'];
  if (state === 'ready') return ['Ready to start', 'green'];
  return STATUS_LOOK[statusOf(item)] || STATUS_LOOK.todo;
}

/** In Smart order a column lists what to do first at the top: ranked work, then what can be done, then the rest. */
function smartSort(col, plan) {
  const k = (it) => {
    const i = plan.items[it.id];
    if (!i) return [3, 0, it.id];
    return [i.rank ? 0 : i.actionable ? 1 : i.indicator.key === 'completed' ? 3 : 2, i.rank || i.step || 0, it.id];
  };
  return [...col].sort((a, b) => {
    const x = k(a);
    const y = k(b);
    for (let n = 0; n < x.length; n += 1) if (x[n] !== y[n]) return x[n] - y[n];
    return 0;
  });
}

/** One chart: a work category's steps in columns by dependency level, arrows from what is waited for. */
function Chart({ title, items, today, onOpen, onEdit, ctl, plan, focus, onDetails }) {
  const colors = useColors();
  const smart = !!plan;
  const W = smart ? SMART_W : NODE_W;
  const H = smart ? SMART_H : NODE_H;
  const levels = useMemo(() => flowLevels(items), [items]);
  const columns = useMemo(() => {
    const cols = [];
    for (const it of items) {
      const l = levels.get(it.id) || 0;
      (cols[l] = cols[l] || []).push(it);
    }
    return cols.map((c) => (smart ? smartSort(c || [], plan) : c || []));
  }, [items, levels, smart, plan]);
  const pos = new Map();
  columns.forEach((col, x) => col.forEach((it, y) => pos.set(it.id, { x: x * (W + GAP_X), y: y * (H + GAP_Y) })));
  const width = Math.max(1, columns.length) * (W + GAP_X) - GAP_X;
  const height = Math.max(...columns.map((c) => c.length), 1) * (H + GAP_Y) - GAP_Y;
  const edges = [];
  for (const it of items) {
    for (const d of it.depends_on || []) {
      const from = pos.get(d.id);
      const to = pos.get(it.id);
      if (!from || !to) continue;
      const x1 = from.x + W;
      const y1 = from.y + H / 2;
      const x2 = to.x - 4;
      const y2 = to.y + H / 2;
      const mid = (x1 + x2) / 2;
      // Smart order: an open link out of work that can be done now is the next thing to unlock (orange).
      const kind = d.is_done ? 'done' : smart && plan.items[d.id]?.actionable ? 'next' : 'open';
      edges.push({ key: `${d.id}-${it.id}`, d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`, kind });
    }
  }
  const outside = items.filter((it) => (it.depends_on || []).some((d) => !pos.has(d.id)));
  const done = items.filter((i) => i.is_done).length;
  const now = smart ? items.filter((i) => plan.items[i.id]?.actionable).length : 0;
  const EDGE = {
    done: { stroke: colors.gray[300], w: 1.5, marker: 'arrow-done' },
    open: { stroke: colors.red[400], w: 2, marker: 'arrow-open', dash: smart ? '5 4' : undefined },
    next: { stroke: BRAND, w: 2.5, marker: 'arrow-next' },
  };
  return (
    <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
        <Ionicons name="git-network-outline" size={16} color={colors.gray[600]} />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{title}</Text>
        {smart && now > 0 && <Text style={{ fontSize: 12, fontWeight: '600', color: BRAND }}>{now} can be done now</Text>}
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
              <Marker id="arrow-next" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <Path d="M0,0 L10,5 L0,10 z" fill={BRAND} />
              </Marker>
            </Defs>
            {edges.map((e) => {
              const s = EDGE[e.kind];
              return <Path key={e.key} d={e.d} stroke={s.stroke} strokeWidth={s.w} strokeDasharray={s.dash} fill="none" markerEnd={`url(#${s.marker})`} />;
            })}
          </Svg>
          {items.map((it) => {
            const p = pos.get(it.id);
            const info = smart ? plan.items[it.id] : null;
            const [label, color] = lookOf(it);
            const owners = ownersOfTask(it);
            const due = dueOf(it);
            const late = !it.is_done && due && due < today;
            const key = info?.indicator?.key;
            const faded = smart && !!focus && key !== focus;
            const live = !!info?.actionable;
            const edge = info ? paletteHex(info.indicator.tone) : paletteHex(color);
            // The open area and the buttons sit side by side: a button inside a button is invalid HTML.
            return (
              <View key={it.id} style={{ position: 'absolute', left: p.x, top: p.y, width: W, height: H, opacity: faded ? 0.3 : 1 }}>
                <Pressable
                  onPress={() => (smart ? onDetails(it) : onOpen(it))} accessibilityRole="button"
                  accessibilityLabel={smart && info
                    ? `${it.title}. ${info.indicator.label}${info.step ? `, step ${info.step}` : ''}. ${info.action}. Show why`
                    : `${it.title}, ${label}${readiness(it) === 'blocked' ? `. ${blockedWhy(it)}` : ''}`}
                  style={({ hovered }) => ({
                    width: W, height: H, padding: 8, gap: 4,
                    borderRadius: radius.md, borderWidth: smart && live ? 2 : 1, borderLeftWidth: 4,
                    borderStyle: key === 'scheduled' || key === 'continues' ? 'dashed' : 'solid',
                    borderColor: smart && live ? edge : hovered ? colors.gray[400] : colors.gray[200],
                    borderLeftColor: edge,
                    backgroundColor: it.is_done ? colors.gray[50] : key === 'blocked' ? colors.red[50] : colors.white,
                  })}
                >
                  {smart && info ? (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingRight: 24 }}>
                        <StepBadge info={info} />
                        <Text numberOfLines={2} style={{ flex: 1, fontSize: 13, fontWeight: '600', color: it.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: it.is_done ? 'line-through' : 'none' }}>{it.title}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View style={{ flexShrink: 1 }}><IndicatorPill small indicator={info.indicator} /></View>
                        {!it.is_done && ctl.statusCell(it)}
                      </View>
                      {!it.is_done && (
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
                          <Ionicons name={live ? 'arrow-forward' : iconOf(key)} size={12} color={key === 'blocked' ? colors.red[600] : colors.gray[600]} style={{ marginTop: 2 }} />
                          <Text numberOfLines={2} style={{ flex: 1, fontSize: 12, lineHeight: 16, fontWeight: live ? '600' : '400', color: key === 'blocked' ? colors.red[700] : colors.gray[800] }}>{info.action}</Text>
                        </View>
                      )}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto', paddingRight: 50 }}>
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 11, color: colors.gray[600] }}>
                          {owners.length ? owners.map((o) => firstName(o.name)).join(', ') : 'No owner'}{due && !it.is_done ? ` · ${formatDue(due)}` : ''}
                        </Text>
                        {(it.downstream_count || 0) > 0 && !it.is_done && <Text style={{ fontSize: 11, fontWeight: '600', color: late ? colors.red[600] : colors.gray[700] }}>{it.downstream_count} waiting</Text>}
                      </View>
                    </>
                  ) : (
                    <>
                      <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: '600', paddingRight: 24, color: it.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: it.is_done ? 'line-through' : 'none' }}>{it.title}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {ctl.statusCell(it)}
                        {!!due && <Text numberOfLines={1} style={{ fontSize: 11, color: late ? colors.red[600] : colors.gray[600] }}>{formatDue(due)}</Text>}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto', paddingRight: 22 }}>
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 11, color: colors.gray[600] }}>{owners.length ? owners.map((o) => firstName(o.name)).join(', ') : 'No owner'}</Text>
                        {(it.downstream_count || 0) > 0 && !it.is_done && <Text style={{ fontSize: 11, fontWeight: '600', color: late ? colors.red[600] : colors.gray[700] }}>{it.downstream_count} waiting</Text>}
                      </View>
                    </>
                  )}
                </Pressable>
                <View style={{ position: 'absolute', right: 6, top: 6 }}>{ctl.tick(it)}</View>
                <View style={{ position: 'absolute', right: 4, bottom: 4, flexDirection: 'row', gap: 2 }}>
                  {smart && (
                    <Pressable
                      onPress={() => onOpen(it)} accessibilityRole="button" accessibilityLabel={`Open ${it.title}`}
                      style={({ hovered }) => ({ width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
                    >
                      <Ionicons name="open-outline" size={14} color={colors.gray[600]} />
                    </Pressable>
                  )}
                  {it.can_edit !== false && !it.is_done && (
                    <Pressable
                      onPress={() => onEdit(it, items)} accessibilityRole="button" accessibilityLabel={`Set what ${it.title} waits for`}
                      style={({ hovered }) => ({ width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
                    >
                      <Ionicons name="git-branch-outline" size={15} color={BRAND} />
                    </Pressable>
                  )}
                </View>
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
 *
 * Smart order (on by default, remembered on the device) adds the server's execution order (useDepartmentPlan):
 * the task to do first with why, who and whom to contact, what can run alongside it, and on every card its step,
 * an indicator (Do first, Continue today, Blocked by dependency ...) and the one action. A card then opens the
 * explanation; its open icon opens the task.
 */
export default function DepartmentFlow({ tasks, kids, today, onOpen, onSaved, planState }) {
  const colors = useColors();
  const [editing, setEditing] = useState(null); // { item, siblings }
  const [smart, setSmart] = useState(true);
  const [focus, setFocus] = useState(null);
  const [details, setDetails] = useState(null); // a task
  const [ordering, setOrdering] = useState(null);
  useEffect(() => { getItemAsync(SMART_KEY).then((v) => { if (v === '0') setSmart(false); }).catch(() => {}); }, []);
  const toggleSmart = () => setSmart((on) => { setItemAsync(SMART_KEY, on ? '0' : '1').catch(() => {}); return !on; });
  // Tick and status change right on a card, like in the list.
  const ctl = useTaskControls({ onChanged: onSaved });
  // The screen shares one plan between its views (planState); on its own the chart asks for it itself.
  const own = useDepartmentPlan(tasks, kids, smart && !planState);
  const { plan: loaded, error } = planState || own;
  const plan = smart && loaded ? loaded : null;
  const byId = useMemo(() => new Map(allItems(tasks, kids).map((t) => [t.id, t])), [tasks, kids]);
  const linkedTop = tasks.some((t) => (t.depends_on || []).length || (t.downstream_count || 0) > 0);
  const categories = tasks.filter((t) => (kids.get(t.id) || []).length);
  const loose = tasks.filter((t) => !(kids.get(t.id) || []).length);
  const chartProps = { today, onOpen, ctl, plan, focus, onDetails: setDetails, onEdit: (item, siblings) => setEditing({ item, siblings }) };
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, flexWrap: 'wrap' }}>
        <Text style={{ flex: 1, minWidth: 240, fontSize: 12, color: colors.gray[600] }}>
          {smart
            ? 'Numbers are the order of work: cards with the same number can run at the same time. Orange arrows lead out of work that can be done now; a dashed red arrow still waits. Tap a card to see why, its open icon to open the task.'
            : 'Read left to right. Steps in the same column can run side by side; a red arrow means the next step is still waiting. Tap the branch icon on a step to set what it waits for.'}
        </Text>
        <Pressable
          onPress={toggleSmart} accessibilityRole="switch" accessibilityState={{ checked: smart }} accessibilityLabel="Smart order"
          style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: smart ? BRAND : colors.gray[300], backgroundColor: hovered ? colors.gray[100] : colors.white })}
        >
          <Ionicons name={smart ? 'toggle' : 'toggle-outline'} size={18} color={smart ? BRAND : colors.gray[500]} />
          <Text style={{ fontSize: 13, fontWeight: '600', color: smart ? colors.gray[900] : colors.gray[600] }}>Smart order</Text>
        </Pressable>
      </View>
      {smart && !!error && <Text style={{ fontSize: 13, color: colors.red[600] }}>{error}</Text>}
      {smart && !loaded && !error && !!tasks.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>Working out the order...</Text>}
      {plan && <NextUpPanel plan={plan} byId={byId} onDetails={setDetails} onOpen={onOpen} />}
      {plan && <IndicatorLegend plan={plan} focus={focus} onFocus={setFocus} />}
      {linkedTop && tasks.length > 1 && <Chart title="Tasks of this department" items={tasks} {...chartProps} />}
      {categories.map((c) => <Chart key={c.id} title={c.title} items={kids.get(c.id)} {...chartProps} />)}
      {!linkedTop && loose.length > 1 && <Chart title="Tasks without steps" items={loose} {...chartProps} />}
      {!tasks.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>No tasks here.</Text>}
      {ctl.sheets}
      {!!editing && <WaitsForSheet item={editing.item} siblings={editing.siblings} onClose={() => setEditing(null)} onSaved={onSaved} />}
      {plan && !!details && (
        <ExecutionDetails
          task={details} info={plan.items[details.id]} plan={plan} byId={byId}
          onClose={() => setDetails(null)} onOpen={onOpen} onOrder={setOrdering}
        />
      )}
      {!!ordering && <OrderSheet item={ordering} onClose={() => setOrdering(null)} onSaved={onSaved} />}
    </View>
  );
}
