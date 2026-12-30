import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, Platform, ActivityIndicator } from 'react-native';
import Svg, { Rect, Path, G, Text as SvgText, Line, Polygon, Defs, Marker } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { PALETTE } from '../../theme/theme';
import { Button, Check, Select } from '../departments/parts';
import { STATES } from './status';
import { Legend } from './TaskCard';
import { DEPT_COLOR, layoutBlocks, layoutSteps, curve, chainOf, fmtDate, monthLabel, toNum, toStr } from './model';

const hex = (name) => PALETTE[name]?.hex || '#888888';
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const wrap = (s, n) => { const w = String(s).split(' '); const out = []; let cur = ''; for (const x of w) { if ((cur + ' ' + x).trim().length > n) { out.push(cur); cur = x; } else cur = (cur + ' ' + x).trim(); } if (cur) out.push(cur); return out.slice(0, 3); };

/**
 * The Connections flowchart. Level 1: the work blocks in a lane per department, placed left to right by the month their
 * steps start, with arrows for the links between blocks (cross-department arrows strong, same-department ones light).
 * Tap a box and it opens into its steps (level 2) with named stubs to steps elsewhere. Focus mode dims everything but
 * the chosen box or step's whole upstream and downstream chain. Zoom with the buttons or Ctrl + scroll; fits a phone at level 1.
 */
export default function ConnectionsTab({ programmeId, road, acts, links, byId, today, onOpen, floors, departments: allDepts }) {
  const colors = useColors();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);       // a block id: level 2
  const [focus, setFocus] = useState(null);     // { type: 'block'|'step', id }
  const [focusMode, setFocusMode] = useState(false);
  const [dept, setDept] = useState('all');
  const [floor, setFloor] = useState('all');
  const [critical, setCritical] = useState(false);
  const [cat, setCat] = useState('all');   // a category by its code prefix (C12)
  const [lfloor, setLfloor] = useState('all'); // a floor, on the boxes
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [colorBy, setColorBy] = useState('status');
  const [zoom, setZoom] = useState(null);
  const [box, setBox] = useState({ w: 360 });
  const holder = useRef(null);
  const zoomRef = useRef(1);

  useEffect(() => {
    let live = true;
    api.get(`/programmes/${programmeId}/connections`, { __skipOops: true }).then((r) => { if (live) setData(r.data); }).catch((e) => live && setError(e?.response?.data?.error || 'Could not load the connections.'));
    return () => { live = false; };
  }, [programmeId, road?.recalculated_at]);

  const deptColor = useMemo(() => new Map((data?.departments || []).map((d) => [d.id, DEPT_COLOR[d.letter] || 'grey'])), [data]);
  const lay = useMemo(() => (data ? layoutBlocks({ blocks: data.blocks.filter((b) => dept === 'all' || String(b.department_id) === dept), departments: data.departments.filter((d) => dept === 'all' || String(d.id) === dept), from: road.programme.data_date, to: road.programme.opening_date }) : null), [data, dept, road]);
  const blockById = useMemo(() => new Map((data?.blocks || []).map((b) => [b.id, b])), [data]);

  // block-level chains for focus
  const blockChain = useMemo(() => {
    if (!data || !focus || focus.type !== 'block') return null;
    const ls = data.links.map((l) => ({ pred: l.from, succ: l.to }));
    return new Set([focus.id, ...chainOf(focus.id, ls, 'up'), ...chainOf(focus.id, ls, 'down')]);
  }, [data, focus]);
  const stepChain = useMemo(() => {
    if (!focus || focus.type !== 'step') return null;
    return new Set([focus.id, ...chainOf(focus.id, links, 'up'), ...chainOf(focus.id, links, 'down')]);
  }, [focus, links]);

  useEffect(() => {
    if (!lay || zoom != null) return;
    setZoom(Math.min(1, Math.max(0.5, (box.w - 8) / lay.width))); // never so small that the words cannot be read; scroll sideways instead
  }, [lay, box.w, zoom]);

  const onWheel = Platform.OS === 'web' ? (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.min(2, Math.max(0.2, (z || 1) * (e.deltaY < 0 ? 1.1 : 0.9)))); } } : undefined;
  useEffect(() => {
    const node = holder.current;
    if (Platform.OS !== 'web' || !node?.addEventListener) return undefined;
    // Pinch with two fingers: the zoom follows how far apart they are.
    let start = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const ts = (e) => { if (e.touches.length === 2) start = { d: dist(e.touches), z: zoomRef.current || 1 }; };
    const tm = (e) => { if (start && e.touches.length === 2) { e.preventDefault(); setZoom(Math.min(2, Math.max(0.2, start.z * (dist(e.touches) / start.d)))); } };
    const te = () => { start = null; };
    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('touchstart', ts, { passive: true });
    node.addEventListener('touchmove', tm, { passive: false });
    node.addEventListener('touchend', te);
    return () => { node.removeEventListener('wheel', onWheel); node.removeEventListener('touchstart', ts); node.removeEventListener('touchmove', tm); node.removeEventListener('touchend', te); };
  });

  if (error) return <Text style={{ color: colors.red[600] }}>{error}</Text>;
  if (!data || !lay) return <ActivityIndicator color={BRAND} style={{ marginTop: spacing.xl }} />;

  const z = zoom || 1;
  zoomRef.current = z;
  // A block takes the most urgent status among its steps.
  const stateColor = (b) => {
    const s = acts.filter((a) => a.block === b.key && a.kind !== 'milestone' && !a.switched_off).map((a) => a.state);
    const k = s.includes('risk') ? 'risk' : s.length && s.every((x) => x === 'done') ? 'done' : s.includes('progress') ? 'progress' : s.includes('ready') ? 'ready' : 'blocked';
    return STATES[k].color;
  };
  const colorOf = (b) => (colorBy === 'status' ? stateColor(b) : hex(deptColor.get(b.department_id) || 'grey'));
  const stepsOf = (b) => acts.filter((a) => a.block === b.key);
  const visibleBlock = (b) => (!critical || b.critical > 0) && (!onlyOpen || b.done < b.steps) && (dept === 'all' || String(b.department_id) === dept)
    && (cat === 'all' || stepsOf(b).some((a) => (a.code || '').split('.')[0] === cat)) && (lfloor === 'all' || stepsOf(b).some((a) => a.floor === lfloor));

  const header = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <Select label="Department" value={dept} onChange={setDept} options={[['all', 'All departments'], ...data.departments.map((d) => [String(d.id), d.name])]} />
      {!!open && <Select label="Floor" value={floor} onChange={setFloor} options={[['all', 'All floors'], ...(floors || []).map((f) => [f.code, f.name])]} />}
      {!open && <Select label="Floor" value={lfloor} onChange={setLfloor} options={[['all', 'All floors'], ...(floors || []).map((f) => [f.code, f.name])]} />}
      <Select label="Category" value={cat} onChange={setCat} options={[['all', 'All categories'], ...[...new Set(acts.map((a) => (a.code || '').split('.')[0]).filter(Boolean))].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })).map((c) => [c, c])]} />
      <Select label="Colour" value={colorBy} onChange={setColorBy} options={[['department', 'By department'], ['status', 'By status']]} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Check on={critical} onPress={() => setCritical(!critical)} label="Critical only" /><Text style={{ fontSize: 13, color: colors.gray[800] }}>Critical only</Text></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Check on={onlyOpen} onPress={() => setOnlyOpen(!onlyOpen)} label="Open only" /><Text style={{ fontSize: 13, color: colors.gray[800] }}>Open only</Text></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Check on={focusMode} onPress={() => { setFocusMode(!focusMode); if (focusMode) setFocus(null); }} label="Focus mode" /><Text style={{ fontSize: 13, color: colors.gray[800] }}>Focus</Text></View>
      <Button small icon="remove" accessibilityLabel="Zoom out" onPress={() => setZoom((v) => Math.max(0.2, (v || 1) * 0.8))} />
      <Button small icon="add" accessibilityLabel="Zoom in" onPress={() => setZoom((v) => Math.min(2, (v || 1) * 1.25))} />
      <Button small label="Fit" onPress={() => setZoom(null)} />
    </View>
  );

  const legend = (
    <View style={{ gap: 4, paddingTop: spacing.sm }}>
      <Legend />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {data.departments.map((d) => (
          <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: hex(DEPT_COLOR[d.letter] || 'grey') }} /><Text style={{ fontSize: 12, color: colors.gray[700] }}>{d.name}</Text>
          </View>
        ))}
        <Text style={{ fontSize: 12, color: colors.gray[700] }}>★ holds critical steps</Text>
      </View>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>How to read: an arrow means the box it leaves must finish before the box it points to can start. The arrow takes the colour of the department that goes first and is thicker when more steps are linked. Tap a box to open its steps. Switch Focus on and tap a box or step to see everything it waits for and everything it holds up.</Text>
    </View>
  );

  // ---------------------------------------------------------------- level 2
  if (open) {
    const block = blockById.get(open);
    const steps = acts.filter((a) => a.block === block.key && (floor === 'all' || a.floor === floor) && (!critical || a.is_critical) && (!onlyOpen || a.status !== 'done'));
    const ids = new Set(steps.map((s) => s.id));
    const inner = links.filter((l) => ids.has(l.pred) && ids.has(l.succ));
    const sl = layoutSteps(steps, inner);
    const stubs = [];
    for (const l of links) {
      const to = ids.has(l.succ) && !ids.has(l.pred); const from = ids.has(l.pred) && !ids.has(l.succ);
      if (to || from) { const other = byId.get(to ? l.pred : l.succ); if (other && !(other.kind === 'milestone' && !other.code)) stubs.push({ dir: to ? 'in' : 'out', step: byId.get(to ? l.succ : l.pred), other }); }
    }
    return (
      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Button small icon="arrow-back" label="All blocks" onPress={() => { setOpen(null); setFocus(null); }} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{block.name}</Text>
        </View>
        {header}
        <ScrollView horizontal style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg }}>
          <ScrollView nestedScrollEnabled style={{ maxHeight: 520 }}>
            <Svg width={sl.width * z} height={Math.max(160, sl.height) * z} viewBox={`0 0 ${sl.width} ${Math.max(160, sl.height)}`}>
              <Defs><Marker id="steparr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><Polygon points="0,0 8,4 0,8" fill={colors.gray[500]} /></Marker></Defs>
              {inner.map((l, i) => { const a = sl.pos.get(l.pred); const b = sl.pos.get(l.succ); if (!a || !b) return null; const dim = stepChain && !(stepChain.has(l.pred) && stepChain.has(l.succ));
                return <Path key={i} d={curve(a, b)} stroke={byId.get(l.pred)?.is_critical && byId.get(l.succ)?.is_critical ? BRAND : colors.gray[400]} strokeWidth={1.6} fill="none" markerEnd="url(#steparr)" opacity={dim ? 0.12 : 0.9} />; })}
              {steps.map((s) => { const p = sl.pos.get(s.id); const dim = stepChain && !stepChain.has(s.id);
                const tone = (STATES[s.state] || STATES.blocked).color;
                return (
                  <G key={s.id} opacity={dim ? 0.18 : 1} onPress={() => (focusMode ? setFocus({ type: 'step', id: s.id }) : onOpen(s.id))}>
                    <Rect x={p.x} y={p.y} width={p.w} height={p.h} rx={8} fill={colors.white} stroke={s.is_critical ? BRAND : tone} strokeWidth={s.is_critical ? 2 : 1.5} />
                    <Rect x={p.x} y={p.y} width={6} height={p.h} rx={3} fill={tone} />
                    {wrap(`${s.code || ''} ${s.name}`, 30).slice(0, 2).map((t, i) => <SvgText key={i} x={p.x + 8} y={p.y + 16 + i * 13} fontSize={10.5} fontWeight={i ? '400' : '700'} fill={colors.gray[900]}>{clip(t, 32)}</SvgText>)}
                    <SvgText x={p.x + 8} y={p.y + p.h - 6} fontSize={9.5} fill={colors.gray[500]}>{s.status === 'done' ? 'done' : `${fmtDate(s.early_start, { weekday: false, year: false })} · float ${s.total_float ?? '-'}`}</SvgText>
                  </G>
                ); })}
            </Svg>
          </ScrollView>
        </ScrollView>
        {!!stubs.length && (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Links to other blocks</Text>
            {stubs.slice(0, 30).map((s, i) => (
              <Pressable key={i} onPress={() => onOpen(s.other.id)} accessibilityRole="button" style={{ paddingVertical: 4 }}>
                <Text style={{ fontSize: 13, color: colors.gray[800] }}>
                  {s.dir === 'in' ? `${s.step.code || ''} waits for ` : `${s.step.code || ''} holds up `}
                  <Text style={{ color: BRAND, fontWeight: '600' }}>{s.other.code ? `${s.other.code} ` : ''}{clip(s.other.name, 70)}</Text> ({s.other.department})
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {legend}
      </View>
    );
  }

  // ---------------------------------------------------------------- level 1
  const shown = data.blocks.filter(visibleBlock);
  const shownIds = new Set(shown.map((b) => b.id));
  const blockLinks = data.links.filter((l) => shownIds.has(l.from) && shownIds.has(l.to) && lay.boxes.has(l.from) && lay.boxes.has(l.to));
  const months = Array.from({ length: lay.months }, (_, i) => toStr(lay.m0 + Math.round(i * 30.4)));
  return (
    <View style={{ gap: spacing.sm }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width })} ref={holder}>
      <Text style={{ fontSize: 13, color: colors.gray[600] }}>V Grand Healthcare · opens {fmtDate(road.programme.opening_date)}</Text>
      {header}
      <ScrollView horizontal style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg }}>
        <ScrollView nestedScrollEnabled style={{ maxHeight: 640 }}>
          <Svg width={lay.width * z} height={lay.height * z} viewBox={`0 0 ${lay.width} ${lay.height}`}>
            <Defs><Marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><Polygon points="0,0 8,4 0,8" fill={colors.gray[500]} /></Marker></Defs>
            {months.map((m, i) => (<G key={m}><Line x1={110 + i * lay.monthW} y1={26} x2={110 + i * lay.monthW} y2={lay.height - 10} stroke={colors.gray[100]} /><SvgText x={114 + i * lay.monthW} y={20} fontSize={10} fill={colors.gray[500]}>{monthLabel(m)}</SvgText></G>))}
            {lay.lanes.map((ln) => (
              <G key={ln.dept.id}>
                <Rect x={0} y={ln.y} width={lay.width} height={ln.h} fill={hex(DEPT_COLOR[ln.dept.letter] || 'grey')} opacity={0.07} />
                {wrap(ln.dept.name, 14).map((t, i) => <SvgText key={i} x={8} y={ln.y + 22 + i * 13} fontSize={11} fontWeight="700" fill={colors.gray[700]}>{t}</SvgText>)}
              </G>
            ))}
            {blockLinks.map((l, i) => {
              const a = lay.boxes.get(l.from); const b = lay.boxes.get(l.to); const fb = blockById.get(l.from); const tb = blockById.get(l.to);
              const cross = fb.department_id !== tb.department_id;
              const dim = blockChain && !(blockChain.has(l.from) && blockChain.has(l.to));
              return <Path key={i} d={curve(a, b)} fill="none" markerEnd="url(#arr)" stroke={hex(deptColor.get(fb.department_id) || 'grey')} strokeWidth={Math.min(3.5, 0.8 + Math.sqrt(l.count) * 0.6)} opacity={dim ? 0.05 : cross ? 0.5 : 0.14} />;
            })}
            {shown.map((b) => {
              const p = lay.boxes.get(b.id); if (!p) return null;
              const dim = blockChain && !blockChain.has(b.id);
              const pct = b.steps ? b.done / b.steps : 0;
              return (
                <G key={b.id} opacity={dim ? 0.2 : 1} onPress={() => (focusMode ? setFocus({ type: 'block', id: b.id }) : (setOpen(b.id), setFocus(null)))}>
                  <Rect x={p.x} y={p.y} width={p.w} height={p.h} rx={9} fill={colors.white} stroke={colorOf(b)} strokeWidth={focus?.id === b.id ? 3.5 : 2} />
                  <Rect x={p.x} y={p.y + p.h - 5} width={p.w * pct} height={5} rx={2} fill={colorOf(b)} />
                  {wrap(b.name, 24).slice(0, 2).map((t, i) => <SvgText key={i} x={p.x + 8} y={p.y + 16 + i * 12} fontSize={10.5} fontWeight="700" fill={colors.gray[900]}>{t}</SvgText>)}
                  <SvgText x={p.x + 8} y={p.y + p.h - 12} fontSize={9.5} fill={colors.gray[600]}>{b.done}/{b.steps} done{b.last_finish ? ` · by ${fmtDate(b.last_finish, { weekday: false, year: false })}` : ''}{b.critical > 0 ? '  ★' : ''}</SvgText>
                </G>
              );
            })}
          </Svg>
        </ScrollView>
      </ScrollView>
      {focusMode && <Text style={{ fontSize: 13, color: colors.gray[700] }}>{focus ? `Showing what ${blockById.get(focus.id)?.name} waits for and holds up. Tap another box, or turn Focus off.` : 'Focus mode: tap a box.'}</Text>}
      {legend}
    </View>
  );
}
