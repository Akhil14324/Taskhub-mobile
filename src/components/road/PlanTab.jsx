import { useMemo, useState } from 'react';
import { View, Text, useWindowDimensions } from 'react-native';
import Svg, { Rect, Path, G, Text as SvgText, Line, Polygon } from 'react-native-svg';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { Button, Select } from '../departments/parts';
import { SlideGroup, SlideItem } from '../SlideGroup';
import AnimatedPressable from '../AnimatedPressable';
import { STATES } from './status';
import { Legend } from './TaskCard';
import FrozenChart from '../departments/FrozenChart';
import { namesWidth, wrapName } from '../departments/chartLayout';
import useIsTouch from '../../hooks/useTouch';
import { ganttScale, groupRows, toNum, toStr, fmtDate, monthLabel } from './model';

const HEAD = 34;

/**
 * The Gantt of the whole programme: rows grouped by floor or department, bars from early start to early finish, a faint
 * whisker to the latest finish (the float), critical bars in the accent colour, milestones as diamonds, a line for today and
 * arrows between linked bars (finish to start, start to start, finish to finish). Only the rows on screen are drawn, so all
 * 775 activities stay light. `focusId` (used by the department Dependency timeline) dims everything but its chain.
 */
export default function PlanTab({ road, acts, links, byId, floors, departments, today, onOpen, focusIds, initialDepartment, codeLabel = true, collapsibleFloors = false }) {
  const colors = useColors();
  const touch = useIsTouch();
  const { height: winH } = useWindowDimensions();
  const [boxW, setBoxW] = useState(0);
  const ROW = touch ? 40 : 24; // room for a finger, and for a name on two lines
  const LEFT = namesWidth(boxW);
  const maxHeight = Math.max(320, winH - (touch ? 160 : 220));
  const [group, setGroup] = useState('floor');
  const [zoom, setZoom] = useState('months');
  const [only, setOnly] = useState('all');         // all | critical | month
  const [floor, setFloor] = useState('all');
  const [dept, setDept] = useState(initialDepartment ? String(initialDepartment) : 'all');
  const [scrollY, setScrollY] = useState(0);
  // The floors opened by hand. Kept by floor code, so filters and Days / Weeks / Months leave them as they are.
  const [expanded, setExpanded] = useState(() => new Set());
  const folds = collapsibleFloors && group === 'floor';
  const toggle = (key) => setExpanded((cur) => { const next = new Set(cur); if (!next.delete(key)) next.add(key); return next; });

  const filtered = useMemo(() => acts.filter((a) => {
    if (only === 'critical' && !a.is_critical) return false;
    if (only === 'month' && !(a.early_start <= toStr(toNum(today) + 31) && a.early_finish >= today)) return false;
    if (floor !== 'all' && a.floor !== floor) return false;
    if (dept !== 'all' && String(a.department_id) !== dept) return false;
    return true;
  }), [acts, only, floor, dept, today]);

  const groups = useMemo(() => groupRows(filtered, group, { floors, departments }), [filtered, group, floors, departments]);
  const flat = useMemo(() => {
    const out = []; let y = 0;
    for (const g of groups) {
      const open = !folds || expanded.has(g.key);
      out.push({ type: 'head', key: g.key, label: g.label, y, n: g.rows.length, open }); y += ROW;
      if (open) for (const a of g.rows) { out.push({ type: 'row', a, y }); y += ROW; }
    }
    return { rows: out, height: y + 12 };
  }, [groups, folds, expanded, ROW]);
  const rowOf = useMemo(() => new Map(flat.rows.filter((r) => r.type === 'row').map((r) => [r.a.id, r])), [flat]);

  const from = road.programme.data_date; const to = road.programme.opening_date;
  const base = useMemo(() => ganttScale({ from, to: toStr(Math.max(toNum(to), ...(filtered.length ? [toNum(filtered.reduce((m, a) => (a.late_finish > m ? a.late_finish : m), to))] : [0]))), zoom }), [from, to, zoom, filtered]);
  // A chart narrower than the screen is stretched to fill it; the dates themselves are unchanged.
  const stretch = boxW ? Math.max(1, (boxW - LEFT - 20) / base.width) : 1;
  const scale = { ...base, x: (d) => base.x(d) * stretch, width: base.width * stretch, pxPerDay: base.pxPerDay * stretch };
  const viewRows = flat.rows.filter((r) => r.y >= scrollY - ROW * 6 && r.y <= scrollY + maxHeight + ROW * 6);
  const visibleIds = new Set(viewRows.filter((r) => r.type === 'row').map((r) => r.a.id));
  const arrows = links.filter((l) => visibleIds.has(l.pred) && visibleIds.has(l.succ) && (viewRows.length < 120 || focusIds || byId.get(l.pred)?.is_critical));

  const bar = (a) => { const x1 = scale.x(a.early_start); const x2 = Math.max(x1 + 4, scale.x(a.early_finish) + scale.pxPerDay); return [x1, x2]; };
  const months = []; { let d = toNum(from); const end = toNum(to) + 30; while (d <= end) { const s = toStr(d); months.push(s); const dt = new Date(d * 86400000); d = Math.round(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 86400000); } }

  const toolbar = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <Select grow={touch} label="Group by" value={group} onChange={setGroup} options={[['floor', 'By floor'], ['department', 'By department']]} />
      <Select grow={touch} label="Show" value={only} onChange={setOnly} options={[['all', 'Everything'], ['critical', 'Critical road only'], ['month', 'This month']]} />
      <Select grow={touch} label="Floor" value={floor} onChange={setFloor} options={[['all', 'All floors'], ...floors.map((f) => [f.code, f.name])]} />
      <Select grow={touch} label="Department" value={dept} onChange={setDept} options={[['all', 'All departments'], ...departments.map((d) => [String(d.id), d.name])]} />
      <SlideGroup style={{ flexDirection: 'row', gap: 2 }} pillStyle={{ borderRadius: radius.full }}>
        {[['weeks', 'Weeks'], ['months', 'Months'], ['days', 'Days']].map(([k, l]) => (
          <SlideItem key={k} active={zoom === k}><AnimatedPressable onPress={() => setZoom(k)} accessibilityRole="tab" accessibilityState={{ selected: zoom === k }} style={{ paddingHorizontal: 12, paddingVertical: 7, minHeight: touch ? 40 : undefined, justifyContent: 'center', borderRadius: radius.full }}>
            <Text style={{ fontSize: 13, fontWeight: zoom === k ? '700' : '500', color: colors.gray[900] }}>{l}</Text></AnimatedPressable></SlideItem>
        ))}
      </SlideGroup>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>{filtered.length} steps · bars are estimates</Text>
    </View>
  );

  const nameChars = Math.floor((LEFT - 14) / 5.8);
  const lines = touch ? 2 : 1;
  const caret = (r) => (r.open ? `8,${r.y + ROW / 2 - 3} 18,${r.y + ROW / 2 - 3} 13,${r.y + ROW / 2 + 4}` : `10,${r.y + ROW / 2 - 5} 17,${r.y + ROW / 2} 10,${r.y + ROW / 2 + 5}`);
  const tx = scale.x; const mid = ROW / 2;

  const head = (
    <G>
      {months.filter((m, i) => i === months.length - 1 || tx(months[i + 1]) - tx(m) >= 40).map((m) => <SvgText key={m} x={tx(m) + 3} y={14} fontSize={10} fill={colors.gray[500]}>{monthLabel(m)}</SvgText>)}
      <SvgText x={tx(today) + 3} y={28} fontSize={9.5} fill={BRAND}>Today</SvgText>
      <SvgText x={tx(to) - 40} y={28} fontSize={9.5} fill={colors.red[600]}>Opening</SvgText>
    </G>
  );

  const names = viewRows.map((r) => {
    if (r.type === 'head') return (
      <G key={`h${r.key}`} onPress={folds ? () => toggle(r.key) : undefined}>
        <Rect x={0} y={r.y} width={LEFT} height={ROW} fill={colors.gray[100]} />
        {folds && <Polygon points={caret(r)} fill={colors.gray[700]} />}
        <SvgText x={folds ? 24 : 8} y={r.y + mid + 4} fontSize={touch ? 12.5 : 11} fontWeight="700" fill={colors.gray[800]}>{r.label} ({r.n})</SvgText>
      </G>
    );
    const a = r.a;
    const text = wrapName((codeLabel && a.code ? `${a.code} ` : '') + a.name, nameChars, lines);
    return (
      <G key={a.id} opacity={focusIds && !focusIds.has(a.id) ? 0.15 : 1} onPress={() => onOpen(a.id)}>
        <Rect x={0} y={r.y} width={LEFT} height={ROW} fill="transparent" />
        {text.map((t, i) => <SvgText key={i} x={8} y={r.y + mid + 4 + (i - (text.length - 1) / 2) * 13} fontSize={11} fill={colors.gray[900]}>{t}</SvgText>)}
      </G>
    );
  });

  const body = (
    <G>
      {months.map((m) => <Line key={m} x1={tx(m)} y1={0} x2={tx(m)} y2={flat.height} stroke={colors.gray[100]} />)}
      <Line x1={tx(today)} y1={0} x2={tx(today)} y2={flat.height} stroke={BRAND} strokeWidth={1.5} strokeDasharray="4 3" />
      <Line x1={tx(to)} y1={0} x2={tx(to)} y2={flat.height} stroke={colors.red[500]} strokeWidth={1.5} />
      {viewRows.map((r) => {
        if (r.type === 'head') return <Rect key={`h${r.key}`} x={0} y={r.y} width={scale.width} height={ROW} fill={colors.gray[100]} onPress={folds ? () => toggle(r.key) : undefined} />;
        const a = r.a; const [x1, x2] = bar(a); const dim = focusIds && !focusIds.has(a.id);
        const col = (STATES[a.state] || STATES.blocked).color;
        const wx = a.late_finish ? tx(a.late_finish) + scale.pxPerDay : null;
        return (
          <G key={a.id} opacity={dim ? 0.15 : 1} onPress={() => onOpen(a.id)}>
            <Rect x={0} y={r.y} width={scale.width} height={ROW} fill="transparent" />
            {a.kind === 'milestone' ? <Polygon points={`${x1},${r.y + mid - 7} ${x1 + 7},${r.y + mid} ${x1},${r.y + mid + 7} ${x1 - 7},${r.y + mid}`} fill={BRAND} />
              : <>
                {wx && a.status !== 'done' && wx > x2 && <Line x1={x2} y1={r.y + mid} x2={wx} y2={r.y + mid} stroke={col} strokeWidth={1} opacity={0.35} />}
                <Rect x={x1} y={r.y + mid - 6} width={Math.max(3, x2 - x1)} height={12} rx={3} fill={col} stroke={a.is_critical && a.status !== 'done' ? BRAND : 'none'} strokeWidth={2} />
                {!!a.planned_finish && a.status !== 'done' && <Line x1={tx(a.planned_finish) + scale.pxPerDay} y1={r.y + mid - 9} x2={tx(a.planned_finish) + scale.pxPerDay} y2={r.y + mid + 9} stroke={colors.gray[900]} strokeWidth={1.5} />}
                {a.slip_days > 0 && a.status !== 'done' && <SvgText x={x2 + 4} y={r.y + mid + 4} fontSize={9.5} fontWeight="700" fill={colors.red[600]}>{`+${a.slip_days} wd`}</SvgText>}
              </>}
          </G>
        );
      })}
      {arrows.map((l, i) => {
        const A = rowOf.get(l.pred); const B = rowOf.get(l.succ); if (!A || !B) return null;
        const [ax1, ax2] = bar(A.a); const [bx1, bx2] = bar(B.a);
        const sx = l.type === 'SS' ? ax1 : ax2; const sy = A.y + mid; const ex = l.type === 'FF' ? bx2 : bx1; const ey = B.y + mid;
        const crit = A.a.is_critical && B.a.is_critical;
        const dim = focusIds && !(focusIds.has(l.pred) && focusIds.has(l.succ));
        return <Path key={i} d={`M${sx},${sy} C${sx + 16},${sy} ${ex - 16},${ey} ${ex},${ey}`} stroke={crit ? BRAND : colors.gray[400]} strokeWidth={crit ? 1.4 : 1} fill="none" opacity={dim ? 0.08 : 0.8} />;
      })}
    </G>
  );

  return (
    <View style={{ gap: spacing.sm }}>
      {toolbar}
      <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, overflow: 'hidden' }}>
        <FrozenChart
          left={LEFT} width={scale.width} headHeight={HEAD} bodyHeight={flat.height} maxHeight={maxHeight} onScrollTop={setScrollY}
          scrollToX={Math.max(0, scale.x(today) - 40)} scrollKey={zoom} head={head} names={names} body={body}
        />
      </View>
      <Legend />
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>An orange outline marks the critical path. The dark tick is the planned finish, the thin line after a bar is its slack, and red +N wd is how much later than planned it now finishes. Diamonds are milestones. Tap a bar for the step.</Text>
    </View>
  );
}
