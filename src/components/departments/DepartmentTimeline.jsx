import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius } from '../../theme/theme';
import { addDays, parseYmd, formatDue, MONTHS_SHORT } from '../../utils/dates';
import { paletteHex, paletteInk } from '../board/model';
import { anchorOf } from '../board/Popover';
import { STATUS_LOOK, statusOf, isOverdue } from './model';
import { flattenTree, ownSpan, stepsSpan, datesText } from './steps';
import { Button } from './parts';
import { useViewport } from '../../utils/viewport';

const ROW_H = 36;
const ZOOMS = { days: 30, weeks: 12 };
const DAY = 86400000;
const between = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / DAY);

/**
 * A department's tasks and their steps on a calendar line, one row each, in the same tree and numbering as the
 * list. A bar runs from a step's start to its due date in its status colour (faded when done, outlined red when
 * late); a task without dates of its own shows a thin bar over the dates its steps cover. Tapping a bar changes its
 * dates; tapping the name opens it.
 */
export default function DepartmentTimeline({ tasks, kids, open, onToggle, onOpen, onDates, today, narrow }) {
  const colors = useColors();
  const [zoom, setZoom] = useState('days');
  const { height: viewH } = useViewport();
  const headRef = useRef(null);
  const bodyRef = useRef(null);
  // The rows scroll inside their own box under a header that stays put; the header follows sideways.
  const bodyH = Math.max(280, viewH - (narrow ? 200 : 240));
  const follow = (e) => headRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false });
  const rows = useMemo(() => flattenTree(tasks, kids, open), [tasks, kids, open]);
  const spans = useMemo(() => rows.map((r) => {
    const own = ownSpan(r.item);
    return { own, rolled: own ? null : stepsSpan(r.item, kids) };
  }), [rows, kids]);

  // The range shown: every date on screen, a few days either side, at least four weeks, at most a year and a half.
  const [from, days] = useMemo(() => {
    const all = spans.flatMap((s) => s.own || s.rolled || []).concat(today).sort();
    let lo = addDays(all[0], -3);
    let hi = addDays(all[all.length - 1], 10);
    if (between(lo, hi) < 28) hi = addDays(lo, 28);
    if (between(lo, hi) > 540) { lo = addDays(today, -60); hi = addDays(today, 480); }
    return [lo, between(lo, hi) + 1];
  }, [spans, today]);
  const dayW = ZOOMS[zoom];
  const width = days * dayW;
  // The names column is as wide as the person drags it (kept on the device, phone and desktop apart).
  const nameKey = `departments.timeline.nameW${narrow ? '.m' : ''}`;
  const nameMin = narrow ? 110 : 160;
  const nameMax = narrow ? 320 : 640;
  const [savedW, setSavedW] = useState(() => { try { return Number(window.localStorage.getItem(nameKey)) || null; } catch { return null; } });
  const nameW = Math.min(nameMax, Math.max(nameMin, savedW || (narrow ? 150 : 300)));
  const resizeNames = (w, final) => {
    const next = Math.round(Math.min(nameMax, Math.max(nameMin, w)));
    setSavedW(next);
    if (final) { try { window.localStorage.setItem(nameKey, String(next)); } catch { /* private mode */ } }
  };
  const x = (ymd) => Math.max(0, Math.min(days, between(from, ymd))) * dayW;

  const ticks = useMemo(() => {
    const out = [];
    for (let i = 0; i < days; i += 1) {
      const ymd = addDays(from, i);
      const d = parseYmd(ymd);
      out.push({ i, ymd, date: d.getDate(), month: d.getMonth(), weekday: d.getDay() });
    }
    return out;
  }, [from, days]);
  const months = ticks.filter((t, i) => i === 0 || t.date === 1);
  const todayX = today >= from && between(from, today) < days ? between(from, today) * dayW + dayW / 2 : null;
  // Open on this week rather than on the start of the range (a week of the past stays in view).
  useEffect(() => {
    const at = todayX === null ? 0 : Math.max(0, todayX - 7 * dayW);
    bodyRef.current?.scrollTo({ x: at, animated: false });
    headRef.current?.scrollTo({ x: at, animated: false });
  }, [zoom, from]); // eslint-disable-line react-hooks/exhaustive-deps

  const bar = (r, s) => {
    const item = r.item;
    const [label, color] = STATUS_LOOK[statusOf(item)] || STATUS_LOOK.todo;
    const may = !!onDates && item.can_edit !== false;
    if (s.own) {
      const left = x(s.own[0]);
      const w = Math.max(dayW, x(s.own[1]) + dayW - left);
      const late = isOverdue(item, today);
      return (
        <Pressable
          onPress={(e) => (may ? onDates(item, anchorOf(e)) : onOpen(item))}
          accessibilityRole="button" accessibilityLabel={`${item.title}: ${datesText(item, formatDue)}, ${label}`}
          style={({ hovered }) => ({ position: 'absolute', left, width: w, top: 7, height: ROW_H - 14, borderRadius: radius.sm, backgroundColor: paletteHex(color), opacity: item.is_done ? 0.45 : hovered ? 0.85 : 1, borderWidth: late ? 2 : 0, borderColor: colors.red[600], justifyContent: 'center', paddingHorizontal: 6, overflow: 'hidden' })}
        >
          {w > 70 && <Text numberOfLines={1} style={{ fontSize: 11, color: paletteInk(color), fontWeight: '600' }}>{item.title}</Text>}
        </Pressable>
      );
    }
    if (s.rolled) {
      const left = x(s.rolled[0]);
      const w = Math.max(dayW, x(s.rolled[1]) + dayW - left);
      return (
        <View accessibilityLabel={`${item.title}: its steps run ${formatDue(s.rolled[0])} – ${formatDue(s.rolled[1])}`} style={{ position: 'absolute', left, width: w, top: ROW_H / 2 - 3, height: 6, borderRadius: 3, backgroundColor: colors.gray[400] }} />
      );
    }
    return may ? (
      <Pressable
        onPress={(e) => onDates(item, anchorOf(e))} accessibilityRole="button" accessibilityLabel={`Set the dates of ${item.title}`}
        style={({ hovered }) => ({ position: 'absolute', left: todayX !== null ? Math.max(0, todayX - dayW / 2) : 0, top: 8, height: ROW_H - 16, paddingHorizontal: 8, justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.gray[300], backgroundColor: hovered ? colors.gray[100] : 'transparent' })}
      >
        <Text style={{ fontSize: 11, color: colors.gray[500] }}>Set dates</Text>
      </Pressable>
    ) : null;
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button small label="Days" tone={zoom === 'days' ? 'solid' : undefined} onPress={() => setZoom('days')} />
        <Button small label="Weeks" tone={zoom === 'weeks' ? 'solid' : undefined} onPress={() => setZoom('weeks')} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {['todo', 'in_progress', 'blocked', 'done'].map((k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: paletteHex(STATUS_LOOK[k][1]) }} />
              <Text style={{ fontSize: 11, color: colors.gray[600] }}>{STATUS_LOOK[k][0]}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.md, backgroundColor: colors.white, overflow: 'hidden' }}>
        <NamesDivider left={nameW} width={nameW} onResize={resizeNames} />
        {/* Header: stays at the top while the rows scroll; its dates follow the rows sideways. */}
        <View style={{ flexDirection: 'row', height: 44, borderBottomWidth: 1, borderColor: colors.gray[200] }}>
          <View style={{ width: nameW, justifyContent: 'flex-end', paddingHorizontal: spacing.sm, paddingBottom: 6, borderRightWidth: 1, borderColor: colors.gray[200] }}>
            <Text style={{ fontSize: 12, color: colors.gray[500] }}>Task and steps</Text>
          </View>
          <ScrollView ref={headRef} horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ width }}>
            <View style={{ width, height: 44 }}>
              {months.map((m) => (
                <Text key={m.ymd} numberOfLines={1} style={{ position: 'absolute', left: m.i * dayW + 4, top: 4, fontSize: 11, fontWeight: '600', color: colors.gray[700] }}>
                  {MONTHS_SHORT[m.month]} {parseYmd(m.ymd).getFullYear()}
                </Text>
              ))}
              {ticks.filter((t) => zoom === 'days' || t.weekday === 1).map((t) => (
                <Text key={t.ymd} style={{ position: 'absolute', left: t.i * dayW, width: zoom === 'days' ? dayW : dayW * 7, top: 24, textAlign: zoom === 'days' ? 'center' : 'left', fontSize: 11, color: t.ymd === today ? colors.red[600] : t.weekday === 0 ? colors.gray[400] : colors.gray[600] }}>
                  {t.date}
                </Text>
              ))}
            </View>
          </ScrollView>
        </View>
        <ScrollView style={{ maxHeight: bodyH }} nestedScrollEnabled>
          <View style={{ flexDirection: 'row' }}>
            {/* Names: fixed on the left, in the same tree and numbering as the list. */}
            <View style={{ width: nameW, borderRightWidth: 1, borderColor: colors.gray[200] }}>
              {rows.map((r) => (
                <View key={r.item.id} style={{ height: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4 + r.depth * (narrow ? 10 : 16), paddingRight: 6, borderBottomWidth: 1, borderColor: colors.gray[100] }}>
                  {r.hasKids ? (
                    <Pressable onPress={() => onToggle(r.item.id)} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: r.open }} accessibilityLabel={`${r.open ? 'Hide' : 'Show'} the steps of ${r.item.title}`} style={{ width: narrow ? 30 : 20, height: narrow ? ROW_H - 2 : 20, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={r.open ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.gray[600]} />
                    </Pressable>
                  ) : <View style={{ width: narrow ? 30 : 20 }} />}
                  <Pressable onPress={() => onOpen(r.item)} accessibilityRole="button" accessibilityLabel={`Open ${r.num} ${r.item.title}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: colors.gray[500] }}>{r.num}</Text>
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: r.depth ? '400' : '600', color: r.item.is_done ? colors.gray[500] : colors.gray[900], textDecorationLine: r.item.is_done ? 'line-through' : 'none' }}>{r.item.title}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
            {/* The calendar: scrolls sideways, and the header with it. */}
            <ScrollView ref={bodyRef} horizontal style={{ flex: 1 }} contentContainerStyle={{ width }} onScroll={follow} scrollEventThrottle={16}>
              <View style={{ width }}>
                {/* Weekends shaded on the day scale. */}
                {zoom === 'days' && ticks.filter((t) => t.weekday === 0 || t.weekday === 6).map((t) => (
                  <View key={t.ymd} style={{ position: 'absolute', left: t.i * dayW, width: dayW, top: 0, bottom: 0, backgroundColor: colors.gray[50] }} />
                ))}
                {rows.map((r, i) => (
                  <View key={r.item.id} style={{ height: ROW_H, borderBottomWidth: 1, borderColor: colors.gray[100] }}>
                    {bar(r, spans[i])}
                  </View>
                ))}
                {todayX !== null && <View pointerEvents="none" style={{ position: 'absolute', left: todayX, top: 0, bottom: 0, width: 2, backgroundColor: colors.red[500] }} />}
              </View>
            </ScrollView>
          </View>
        </ScrollView>
      </View>
      {!rows.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>No tasks here yet.</Text>}
    </View>
  );
}

/**
 * The line between the names and the calendar: drag it to widen or narrow the names column. Pointer events on the
 * DOM node, so a mouse and a finger both work; the body keeps its cursor and selection while dragging.
 */
function NamesDivider({ left, width, onResize }) {
  const colors = useColors();
  const [active, setActive] = useState(false);
  const live = useRef({});
  live.current = { width, onResize };
  const attach = (node) => {
    if (!node || typeof node.addEventListener !== 'function' || node.__divider) return;
    node.__divider = true;
    node.addEventListener('pointerenter', () => setActive(true));
    node.addEventListener('pointerleave', () => { if (!node.__dragging) setActive(false); });
    node.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX; const w0 = live.current.width;
      const prev = [document.body.style.userSelect, document.body.style.cursor];
      document.body.style.userSelect = 'none'; document.body.style.cursor = 'col-resize';
      node.__dragging = true; setActive(true);
      const move = (ev) => live.current.onResize(w0 + (ev.clientX - x0), false);
      const up = (ev) => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        [document.body.style.userSelect, document.body.style.cursor] = prev;
        node.__dragging = false; setActive(false);
        live.current.onResize(w0 + (ev.clientX - x0), true);
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  };
  return (
    <View
      ref={attach}
      accessibilityLabel="Drag to make the task names wider or narrower"
      style={{ position: 'absolute', left: left - 6, top: 0, bottom: 0, width: 12, zIndex: 5, cursor: 'col-resize', alignItems: 'center', touchAction: 'none' }}
    >
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 5, width: 2, backgroundColor: active ? colors.brand[500] : 'transparent' }} />
      {/* A small handle in the header so the divider can be found. */}
      <View style={{ position: 'absolute', top: 12, left: 2, width: 8, height: 20, borderRadius: 4, borderWidth: 1, borderColor: active ? colors.brand[500] : colors.gray[300], backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: colors.gray[500] }} />
        <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: colors.gray[500] }} />
        <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: colors.gray[500] }} />
      </View>
    </View>
  );
}
