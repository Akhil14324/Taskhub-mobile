import { useMemo, useState } from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import Svg, { Rect, Path, G, Text as SvgText, Line } from 'react-native-svg';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button, Input, Select } from './parts';
import useTaskControls from './TaskControls';
import DependencyLinks from './DependencyLinks';
import FrozenChart from './FrozenChart';
import { namesWidth, wrapName } from './chartLayout';
import useIsTouch from '../../hooks/useTouch';
import { codeOf } from './codes';
import { ganttScale, toNum, toStr, fmtDate, monthLabel } from '../road/model';
import AbbrText from '../glossary/AbbrText';

const HEAD = 30;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The Dependency timeline for a department that has no programme network: the department's tasks and steps as bars from their
 * start to their due date, with an arrow from each thing a task waits for (the ordinary "Dependent on" links, backend 059).
 * People who may edit the department change a step's title, dates, status and links from its bar. Undated work is listed
 * under the chart. `tasks` is every task and step (flat), `onChanged` reloads the department.
 */
export default function TaskDependencyTimeline({ tasks, mayEdit, onChanged, onOpen }) {
  const colors = useColors();
  const touch = useIsTouch();
  const { height: winH } = useWindowDimensions();
  const [boxW, setBoxW] = useState(0);
  const ROW = touch ? 40 : 24;
  const LEFT = namesWidth(boxW);
  const height = Math.max(320, winH - (touch ? 160 : 240));
  const [sel, setSel] = useState(null);
  const [scrollY, setScrollY] = useState(0);
  const [zoom, setZoom] = useState('weeks');
  const ctl = useTaskControls({ onChanged, candidates: tasks });
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const span = (t) => { const s = t.start_date || t.due_date; const e = t.due_date || t.start_date; return s && e ? [s <= e ? s : e, s <= e ? e : s] : null; };
  const dated = useMemo(() => tasks.filter((t) => span(t)).sort((a, b) => span(a)[0].localeCompare(span(b)[0]) || a.id - b.id), [tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const undated = useMemo(() => tasks.filter((t) => !span(t) && !t.is_done), [tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = dated.length ? toStr(toNum(span(dated[0])[0]) - 7) : null;
  const to = dated.length ? toStr(Math.max(...dated.map((t) => toNum(span(t)[1]))) + 14) : null;
  const scale = useMemo(() => (from ? ganttScale({ from, to, zoom }) : null), [from, to, zoom]);
  if (!dated.length) return <Text style={{ fontSize: 14, color: colors.gray[500] }}>No task or step in this department has a date yet, so there is nothing to draw. Give some a start or due date.</Text>;
  const rowY = new Map(dated.map((t, i) => [t.id, i * ROW]));
  const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const barOf = (t) => { const [s, e] = span(t); const x1 = scale.x(s); return [x1, Math.max(x1 + 4, scale.x(e) + scale.pxPerDay)]; };
  const months = []; { let d = toNum(from); const end = toNum(to); while (d <= end) { months.push(toStr(d)); const dt = new Date(d * 86400000); d = Math.round(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 86400000); } }
  const first = Math.max(0, Math.floor(scrollY / ROW) - 6); const last = first + Math.ceil(height / ROW) + 12;
  const visible = dated.slice(first, last); const visibleIds = new Set(visible.map((t) => t.id));
  const arrows = [];
  for (const t of visible) for (const d of t.depends_on || []) if (rowY.has(d.id) && (visibleIds.has(d.id) || true)) arrows.push([d.id, t.id]);
  const chart = dated.length * ROW + 16;
  const mid = ROW / 2;
  const nameChars = Math.floor((LEFT - 14) / 5.8);
  const lit = sel ? new Set([sel.id, ...(sel.depends_on || []).map((d) => d.id), ...dated.filter((t) => (t.depends_on || []).some((d) => d.id === sel.id)).map((t) => t.id)]) : null;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Select label="Scale" value={zoom} onChange={setZoom} options={[['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months']]} />
        <Text style={{ flex: 1, fontSize: 12, color: colors.gray[500] }}>{dated.length} dated tasks and steps. Arrows point from what must finish first. Tap a bar{mayEdit ? ' to change it' : ''}.</Text>
      </View>
      <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, overflow: 'hidden' }}>
        <FrozenChart
          left={LEFT} width={scale.width} headHeight={HEAD} bodyHeight={chart} maxHeight={height} onScrollTop={setScrollY}
          scrollToX={Math.max(0, scale.x(today) - 40)} scrollKey={zoom}
          head={months.map((m) => <SvgText key={m} x={scale.x(m) + 3} y={18} fontSize={10} fill={colors.gray[500]}>{monthLabel(m)}</SvgText>)}
          names={visible.map((t) => {
            const y = rowY.get(t.id);
            const text = wrapName(`${codeOf(t.id) ? `${codeOf(t.id)} ` : ''}${t.title}`, nameChars, touch ? 2 : 1);
            return (
              <G key={t.id} opacity={lit && !lit.has(t.id) ? 0.18 : 1} onPress={() => setSel(t)}>
                <Rect x={0} y={y} width={LEFT} height={ROW} fill="transparent" />
                {text.map((line, i) => <SvgText key={i} x={8} y={y + mid + 4 + (i - (text.length - 1) / 2) * 13} fontSize={11} fill={colors.gray[900]}>{line}</SvgText>)}
              </G>
            );
          })}
          body={(
            <G>
              {months.map((m) => <Line key={m} x1={scale.x(m)} y1={0} x2={scale.x(m)} y2={chart} stroke={colors.gray[100]} />)}
              <Line x1={scale.x(today)} y1={0} x2={scale.x(today)} y2={chart} stroke={BRAND} strokeWidth={1.5} strokeDasharray="4 3" />
              {visible.map((t) => {
                const y = rowY.get(t.id); const [x1, x2] = barOf(t); const dim = lit && !lit.has(t.id);
                const late = !t.is_done && span(t)[1] < today;
                const col = t.is_done ? colors.green[500] : late ? colors.red[500] : t.status === 'in_progress' ? BRAND : colors.gray[500];
                return (
                  <G key={t.id} opacity={dim ? 0.18 : 1} onPress={() => setSel(t)}>
                    <Rect x={0} y={y} width={scale.width} height={ROW} fill="transparent" />
                    <Rect x={x1} y={y + mid - 6} width={Math.max(3, x2 - x1)} height={12} rx={3} fill={col} opacity={t.is_done ? 0.55 : 1} />
                  </G>
                );
              })}
              {arrows.map(([a, b], i) => {
                const A = byId.get(a); const B = byId.get(b); if (!A || !B) return null;
                const [, ax2] = barOf(A); const [bx1] = barOf(B);
                const sx = ax2; const sy = rowY.get(a) + mid; const ex = bx1; const ey = rowY.get(b) + mid;
                const dim = lit && !(lit.has(a) && lit.has(b));
                return <Path key={i} d={`M${sx},${sy} C${sx + 16},${sy} ${ex - 16},${ey} ${ex},${ey}`} stroke={colors.gray[500]} strokeWidth={1.1} fill="none" opacity={dim ? 0.08 : 0.8} />;
              })}
            </G>
          )}
        />
      </View>
      {!!undated.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>{undated.length} open task{undated.length === 1 ? '' : 's'} with no date are not drawn: {undated.slice(0, 4).map((t) => `${codeOf(t.id) || ''} ${t.title}`.trim()).join('; ')}{undated.length > 4 ? '...' : ''}</Text>}
      <BarSheet task={sel ? byId.get(sel.id) || sel : null} mayEdit={mayEdit} ctl={ctl} onClose={() => setSel(null)} onChanged={onChanged} onOpen={onOpen} />
      {ctl.sheets}
    </View>
  );
}

/** One task from the chart: name, dates, status and links; editors change them here, everyone can open the task. */
function BarSheet({ task, mayEdit, ctl, onClose, onChanged, onOpen }) {
  const colors = useColors();
  const [title, setTitle] = useState(''); const [start, setStart] = useState(''); const [due, setDue] = useState('');
  const [seen, setSeen] = useState(null);
  if (task && seen !== task.id) { setSeen(task.id); setTitle(task.title || ''); setStart(task.start_date || ''); setDue(task.due_date || ''); }
  const save = async () => {
    if ((start && !ISO.test(start)) || (due && !ISO.test(due))) { showToast({ message: 'Write dates as YYYY-MM-DD', tone: 'error' }); return; }
    if (start && due && start > due) { showToast({ message: 'The start cannot be after the due date', tone: 'error' }); return; }
    try { await api.put(`/todos/${task.id}`, { title: title.trim() || task.title, start_date: start || null, due_date: due || null }, { __skipOops: true }); showToast({ message: 'Saved' }); onChanged?.(); onClose(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  return (
    <BottomSheet visible={!!task} onClose={onClose} avoidKeyboard>
      {!!task && (
        <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
          <AbbrText style={{ fontSize: 12, fontWeight: '800', color: colors.gray[500] }}>{codeOf(task.id) || ''}</AbbrText>
          {mayEdit ? <Input value={title} onChangeText={setTitle} accessibilityLabel="Name" /> : <AbbrText style={{ fontSize: 17, fontWeight: '800', color: colors.gray[900] }}>{task.title}</AbbrText>}
          {mayEdit ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Input value={start} onChangeText={setStart} placeholder="Start YYYY-MM-DD" style={{ width: 160 }} accessibilityLabel="Start date" />
              <Input value={due} onChangeText={setDue} placeholder="Due YYYY-MM-DD" style={{ width: 160 }} accessibilityLabel="Due date" />
              <Button tone="solid" label="Save" onPress={save} />
            </View>
          ) : <Text style={{ fontSize: 13, color: colors.gray[700] }}>{task.start_date ? `${fmtDate(task.start_date, { weekday: false })} to ` : ''}{task.due_date ? fmtDate(task.due_date, { weekday: false }) : ''}</Text>}
          {mayEdit && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ fontSize: 13, color: colors.gray[700] }}>Status</Text>{ctl.statusCell(task)}{ctl.tick(task)}</View>}
          <DependencyLinks todo={task} mayEdit={mayEdit} onOpen={(id) => { onClose(); onOpen?.(id); }} />
          <View style={{ flexDirection: 'row' }}><Button icon="open-outline" label="Open task" onPress={() => { onClose(); onOpen?.(task.id); }} /></View>
        </ScrollView>
      )}
    </BottomSheet>
  );
}
