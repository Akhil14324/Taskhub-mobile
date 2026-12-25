import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Platform, ActivityIndicator } from 'react-native';
import Svg, { Rect, Path, G, Text as SvgText, Line, Polygon } from 'react-native-svg';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { PALETTE } from '../../theme/theme';
import { Button, Select } from '../departments/parts';
import { SlideGroup, SlideItem } from '../SlideGroup';
import AnimatedPressable from '../AnimatedPressable';
import { DEPT_COLOR, ganttScale, groupRows, toNum, toStr, fmtDate, monthLabel } from './model';

const ROW = 24; const HEAD = 34; const LEFT = 250;
const hexOf = (name) => PALETTE[name]?.hex || '#888888';

/**
 * The Gantt of the whole programme: rows grouped by floor or department, bars from early start to early finish, a faint
 * whisker to the latest finish (the float), critical bars in the accent colour, milestones as diamonds, a line for today and
 * arrows between linked bars (finish to start, start to start, finish to finish). Only the rows on screen are drawn, so all
 * 775 activities stay light. `focusId` (used by the department Dependency timeline) dims everything but its chain.
 */
export default function PlanTab({ road, acts, links, byId, floors, departments, today, onOpen, focusIds, initialDepartment, codeLabel = true, height = 560 }) {
  const colors = useColors();
  const [group, setGroup] = useState('floor');
  const [zoom, setZoom] = useState('months');
  const [only, setOnly] = useState('all');         // all | critical | month
  const [floor, setFloor] = useState('all');
  const [dept, setDept] = useState(initialDepartment ? String(initialDepartment) : 'all');
  const [scrollY, setScrollY] = useState(0);
  const scroller = useRef(null);

  const filtered = useMemo(() => acts.filter((a) => {
    if (only === 'critical' && !a.is_critical) return false;
    if (only === 'month' && !(a.early_start <= toStr(toNum(today) + 31) && a.early_finish >= today)) return false;
    if (floor !== 'all' && a.floor !== floor) return false;
    if (dept !== 'all' && String(a.department_id) !== dept) return false;
    return true;
  }), [acts, only, floor, dept, today]);

  const groups = useMemo(() => groupRows(filtered, group, { floors, departments }), [filtered, group, floors, departments]);
  const flat = useMemo(() => {
    const out = []; let y = HEAD;
    for (const g of groups) { out.push({ type: 'head', label: g.label, y, n: g.rows.length }); y += ROW; for (const a of g.rows) { out.push({ type: 'row', a, y }); y += ROW; } }
    return { rows: out, height: y + 20 };
  }, [groups]);
  // Bars take the colour of the department's letter (A, C, F, P, S, D), never of the name's first letter: HR & Doctors and Hospital Setup both start with H.
  const letterOf = useMemo(() => new Map(departments.map((d) => [d.id, d.code_letter || d.letter || (d.name || '').charAt(0).toUpperCase()])), [departments]);
  const rowOf = useMemo(() => new Map(flat.rows.filter((r) => r.type === 'row').map((r) => [r.a.id, r])), [flat]);

  const from = road.programme.data_date; const to = road.programme.opening_date;
  const scale = useMemo(() => ganttScale({ from, to: toStr(Math.max(toNum(to), ...(filtered.length ? [toNum(filtered.reduce((m, a) => (a.late_finish > m ? a.late_finish : m), to))] : [0]))), zoom }), [from, to, zoom, filtered]);
  const first = Math.max(0, Math.floor((scrollY - HEAD) / ROW) - 6);
  const viewRows = flat.rows.filter((r) => r.y >= scrollY - ROW * 6 && r.y <= scrollY + height + ROW * 6);
  const visibleIds = new Set(viewRows.filter((r) => r.type === 'row').map((r) => r.a.id));
  const arrows = links.filter((l) => visibleIds.has(l.pred) && visibleIds.has(l.succ) && (viewRows.length < 120 || focusIds || byId.get(l.pred)?.is_critical));

  const bar = (a) => { const x1 = scale.x(a.early_start); const x2 = Math.max(x1 + 4, scale.x(a.early_finish) + scale.pxPerDay); return [x1, x2]; };
  const months = []; { let d = toNum(from); const end = toNum(to) + 30; while (d <= end) { const s = toStr(d); months.push(s); const dt = new Date(d * 86400000); d = Math.round(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 86400000); } }
  useEffect(() => { if (Platform.OS === 'web' && scroller.current?.scrollTo) scroller.current.scrollTo({ x: Math.max(0, scale.x(today) - 80), animated: false }); }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const toolbar = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <Select label="Group by" value={group} onChange={setGroup} options={[['floor', 'By floor'], ['department', 'By department']]} />
      <Select label="Show" value={only} onChange={setOnly} options={[['all', 'Everything'], ['critical', 'Critical road only'], ['month', 'This month']]} />
      <Select label="Floor" value={floor} onChange={setFloor} options={[['all', 'All floors'], ...floors.map((f) => [f.code, f.name])]} />
      <Select label="Department" value={dept} onChange={setDept} options={[['all', 'All departments'], ...departments.map((d) => [String(d.id), d.name])]} />
      <SlideGroup style={{ flexDirection: 'row', gap: 2 }} pillStyle={{ borderRadius: radius.full }}>
        {[['weeks', 'Weeks'], ['months', 'Months'], ['days', 'Days']].map(([k, l]) => (
          <SlideItem key={k} active={zoom === k}><AnimatedPressable onPress={() => setZoom(k)} accessibilityRole="tab" accessibilityState={{ selected: zoom === k }} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.full }}>
            <Text style={{ fontSize: 13, fontWeight: zoom === k ? '700' : '500', color: colors.gray[900] }}>{l}</Text></AnimatedPressable></SlideItem>
        ))}
      </SlideGroup>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>{filtered.length} steps · bars are estimates</Text>
    </View>
  );

  return (
    <View style={{ gap: spacing.sm }}>
      {toolbar}
      <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, overflow: 'hidden', height }}>
        <ScrollView ref={scroller} horizontal style={{ flex: 1 }} contentContainerStyle={{ width: LEFT + scale.width }}>
          <ScrollView style={{ width: LEFT + scale.width }} onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)} scrollEventThrottle={32} nestedScrollEnabled>
            <Svg width={LEFT + scale.width} height={flat.height}>
              {months.map((m) => { const x = LEFT + scale.x(m); return <G key={m}><Line x1={x} y1={HEAD - 6} x2={x} y2={flat.height} stroke={colors.gray[100]} /><SvgText x={x + 3} y={14} fontSize={10} fill={colors.gray[500]}>{monthLabel(m)}</SvgText></G>; })}
              <Line x1={LEFT + scale.x(today)} y1={HEAD - 6} x2={LEFT + scale.x(today)} y2={flat.height} stroke={BRAND} strokeWidth={1.5} strokeDasharray="4 3" />
              <SvgText x={LEFT + scale.x(today) + 3} y={28} fontSize={9.5} fill={BRAND}>Today</SvgText>
              <Line x1={LEFT + scale.x(to)} y1={HEAD - 6} x2={LEFT + scale.x(to)} y2={flat.height} stroke={colors.red[500]} strokeWidth={1.5} />
              <SvgText x={LEFT + scale.x(to) - 40} y={28} fontSize={9.5} fill={colors.red[600]}>Opening</SvgText>
              {viewRows.map((r) => {
                if (r.type === 'head') return <G key={`h${r.label}`}><Rect x={0} y={r.y} width={LEFT + scale.width} height={ROW} fill={colors.gray[100]} /><SvgText x={8} y={r.y + 16} fontSize={11} fontWeight="700" fill={colors.gray[800]}>{r.label} ({r.n})</SvgText></G>;
                const a = r.a; const [x1, x2] = bar(a); const dim = focusIds && !focusIds.has(a.id);
                const col = a.status === 'done' ? colors.green[500] : a.is_critical ? BRAND : hexOf(DEPT_COLOR[letterOf.get(a.department_id) || (a.department || '').charAt(0)] || 'blue');
                const wx = a.late_finish ? LEFT + scale.x(a.late_finish) + scale.pxPerDay : null;
                return (
                  <G key={a.id} opacity={dim ? 0.15 : 1} onPress={() => onOpen(a.id)}>
                    <Rect x={0} y={r.y} width={LEFT + scale.width} height={ROW} fill="transparent" />
                    <SvgText x={8} y={r.y + 16} fontSize={10.5} fill={colors.gray[900]}>{(codeLabel && a.code ? `${a.code} ` : '') + (a.name.length > 38 ? `${a.name.slice(0, 37)}…` : a.name)}</SvgText>
                    {a.kind === 'milestone' ? <Polygon points={`${LEFT + x1},${r.y + 5} ${LEFT + x1 + 7},${r.y + 12} ${LEFT + x1},${r.y + 19} ${LEFT + x1 - 7},${r.y + 12}`} fill={BRAND} />
                      : <>
                        {wx && a.status !== 'done' && wx > LEFT + x2 && <Line x1={LEFT + x2} y1={r.y + 12} x2={wx} y2={r.y + 12} stroke={col} strokeWidth={1} opacity={0.35} />}
                        <Rect x={LEFT + x1} y={r.y + 6} width={Math.max(3, x2 - x1)} height={12} rx={3} fill={col} opacity={a.status === 'done' ? 0.55 : 1} />
                        {a.slip_days > 0 && a.status !== 'done' && <SvgText x={LEFT + x2 + 4} y={r.y + 16} fontSize={9.5} fontWeight="700" fill={colors.red[600]}>{`+${a.slip_days} wd`}</SvgText>}
                      </>}
                  </G>
                );
              })}
              {arrows.map((l, i) => {
                const A = rowOf.get(l.pred); const B = rowOf.get(l.succ); if (!A || !B) return null;
                const [, ax2] = bar(A.a); const [bx1, bx2] = bar(B.a); const [ax1] = bar(A.a);
                const sx = LEFT + (l.type === 'SS' ? ax1 : ax2); const sy = A.y + 12; const ex = LEFT + (l.type === 'FF' ? bx2 : bx1); const ey = B.y + 12;
                const crit = A.a.is_critical && B.a.is_critical;
                const dim = focusIds && !(focusIds.has(l.pred) && focusIds.has(l.succ));
                return <Path key={i} d={`M${sx},${sy} C${sx + 16},${sy} ${ex - 16},${ey} ${ex},${ey}`} stroke={crit ? BRAND : colors.gray[400]} strokeWidth={crit ? 1.4 : 1} fill="none" opacity={dim ? 0.08 : 0.8} />;
              })}
            </Svg>
          </ScrollView>
        </ScrollView>
      </View>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>Orange bars are on the critical road; other bars take the colour of their department letter. The thin line after a bar is its float (how far it can slip), and red +N wd is how much later than the baseline it now finishes. Diamonds are milestones. Tap a bar for the step.</Text>
    </View>
  );
}
