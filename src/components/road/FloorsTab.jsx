import { useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { Button, Input } from '../departments/parts';
import { showToast } from '../../utils/events';
import { FLOOR_STAGES, floorStage, fmtDate } from './model';
import PhotoStrip from './PhotoStrip';
import AbbrText from '../glossary/AbbrText';
import { AddCheckSheet } from './AddPlanItemSheets';

const ORDER = ['CEL', 'GF', 'F1', 'F2', 'F3', 'F4', 'ROOF'];

/**
 * Floors: a row for each floor (cellar to roof), a column for each stage. A cell shows how many steps are done, under way or
 * late and the least float (green = room, amber = under 10 working days, red = none). Tap a cell for its steps and the floor's
 * checks; a slab's pour checklist has three sign-off names.
 */
export default function FloorsTab({ programmeId, acts, floors, today, onOpen, may }) {
  const colors = useColors();
  const [cell, setCell] = useState(null);
  const [addCheck, setAddCheck] = useState(false);
  const [checks, setChecks] = useState([]);
  const rows = ORDER.map((c) => floors.find((f) => f.code === c)).filter(Boolean);
  const grid = new Map();
  for (const a of acts) { if (!a.floor || a.kind === 'milestone') continue; const k = `${a.floor}|${floorStage(a)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(a); }
  const open = async (f, stage) => {
    setCell({ floor: f, stage, steps: (grid.get(`${f.code}|${stage}`) || []).sort((a, b) => a.early_start.localeCompare(b.early_start)) });
    try { const r = await api.get(`/programmes/${programmeId}/checks`, { params: { floor: f.code }, __skipOops: true }); setChecks(r.data); } catch { setChecks([]); }
  };
  const tone = (steps) => {
    const openSteps = steps.filter((a) => a.status !== 'done'); if (!steps.length) return colors.gray[100];
    if (!openSteps.length) return colors.green[100] || colors.green[50];
    const minFloat = Math.min(...openSteps.map((a) => a.total_float ?? 99));
    const late = openSteps.some((a) => a.status === 'open' && a.late_start && a.late_start < today);
    return late || minFloat <= 0 ? colors.red[100] || colors.red[50] : minFloat < 10 ? colors.amber[100] || colors.amber[50] : colors.green[50];
  };
  const sign = async (c, role, name) => {
    const cur = (c.signoffs || []).filter((s) => s.role !== role);
    try { await api.patch(`/programmes/${programmeId}/checks/${c.id}`, { signoffs: name ? [...cur, { role, name }] : cur }, { __skipOops: true }); const r = await api.get(`/programmes/${programmeId}/checks`, { params: { floor: cell.floor.code }, __skipOops: true }); setChecks(r.data); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <ScrollView horizontal>
        <View style={{ minWidth: 640 }}>
          <View style={{ flexDirection: 'row' }}>
            <View style={{ width: 110 }} />
            {FLOOR_STAGES.map((s) => <Text key={s} style={{ flex: 1, minWidth: 90, fontSize: 12, fontWeight: '800', color: colors.gray[600], padding: 6 }}>{s}</Text>)}
          </View>
          {rows.map((f) => (
            <View key={f.code} style={{ flexDirection: 'row', alignItems: 'stretch' }}>
              <Text style={{ width: 110, fontSize: 13, fontWeight: '800', color: colors.gray[900], padding: 8 }}>{f.name}</Text>
              {FLOOR_STAGES.map((s) => {
                const steps = grid.get(`${f.code}|${s}`) || []; const done = steps.filter((a) => a.status === 'done').length; const prog = steps.filter((a) => a.status === 'in_progress').length;
                return (
                  <Pressable key={s} disabled={!steps.length} onPress={() => open(f, s)} accessibilityRole="button" accessibilityLabel={`${f.name} ${s}: ${done} of ${steps.length} done`}
                    style={({ hovered }) => ({ flex: 1, minWidth: 90, margin: 2, padding: 8, borderRadius: radius.md, backgroundColor: tone(steps), borderWidth: hovered ? 1 : 0, borderColor: BRAND })}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray[900] }}>{steps.length ? `${done}/${steps.length}` : '-'}</Text>
                    {!!prog && <Text style={{ fontSize: 11, color: colors.gray[600] }}>{prog} under way</Text>}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>Green has room, amber has under 10 working days of float, red is late or has none. Steps are placed by their names; the floor of a step is as on the drawings.</Text>
      <AddCheckSheet visible={addCheck && !!cell} programmeId={programmeId} floor={cell?.floor} onClose={() => setAddCheck(false)} onAdded={() => cell && open(cell.floor, cell.stage)} />
      <BottomSheet visible={!!cell} onClose={() => setCell(null)}>
        <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
          {!!cell && <>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.gray[900] }}>{cell.floor.name} · {cell.stage}</Text>
            {cell.steps.map((a) => (
              <Pressable key={a.id} onPress={() => { setCell(null); onOpen(a.id); }} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                <AbbrText style={{ fontSize: 14, color: colors.gray[900], fontWeight: '600' }}>{a.code ? `${a.code}  ` : ''}{a.name}</AbbrText>
                <Text style={{ fontSize: 12, color: colors.gray[500] }}>{a.status === 'done' ? 'Done' : `${fmtDate(a.early_start, { weekday: false })} to ${fmtDate(a.early_finish, { weekday: false })} · float ${a.total_float ?? '-'}`}</Text>
              </Pressable>
            ))}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: colors.gray[800] }}>Checks for this floor</Text>
              {may && <Button small icon="add" label="Add a check" onPress={() => setAddCheck(true)} />}
            </View>
            {!checks.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>No checks are tied to this floor.</Text>}
            {checks.map((c) => <CheckRow key={c.id} c={c} may={may} onSign={sign} programmeId={programmeId} onChanged={() => open(cell.floor, cell.stage)} />)}
          </>}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const SIGNERS = ['MEP engineer', 'OT/ICU vendor', 'Site engineer'];
function CheckRow({ c, may, onSign, programmeId, onChanged }) {
  const colors = useColors();
  const isPour = /pour checklist/i.test(c.title) || /pour/i.test(c.gate?.name || '');
  const [names, setNames] = useState(() => Object.fromEntries((c.signoffs || []).map((s) => [s.role, s.name])));
  const set = async (status, extra = {}) => {
    try { await api.patch(`/programmes/${programmeId}/checks/${c.id}`, { status, ...extra }, { __skipOops: true }); onChanged?.(); }
    catch (e) {
      const r = e?.response?.data || {};
      if (r.code === 'photo_needed') {
        const why = typeof window !== 'undefined' && window.prompt ? window.prompt(`${r.error}\nWhy is there no photo yet?`) : null;
        if (why) { try { await api.patch(`/programmes/${programmeId}/checks/${c.id}`, { status, skip_photo_reason: why }, { __skipOops: true }); onChanged?.(); } catch (e2) { showToast({ message: e2?.response?.data?.error || 'Could not save', tone: 'error' }); } }
      } else showToast({ message: r.error || 'Could not save', tone: 'error' });
    }
  };
  return (
    <View style={{ gap: 6, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.gray[100] }}>
      <AbbrText style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{c.status === 'done' ? 'Done: ' : c.status === 'na' ? 'Not needed: ' : ''}{c.title}</AbbrText>
      {!!c.if_missed && c.status === 'open' && <Text style={{ fontSize: 12, color: colors.gray[600] }}>If missed: {c.if_missed}</Text>}
      {isPour && SIGNERS.map((role) => (
        <View key={role} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Text style={{ width: 110, fontSize: 12, color: colors.gray[600] }}>{role}</Text>
          <Input value={names[role] || ''} onChangeText={(t) => setNames((n) => ({ ...n, [role]: t }))} onBlur={() => onSign(c, role, names[role])} placeholder="Name" style={{ flex: 1 }} editable={!!may} />
        </View>
      ))}
      {!!c.gate_todo && (isPour || c.impact === 'cannot_fix' || (c.photos || []).length > 0) && <PhotoStrip todoId={c.gate_todo} photos={c.photos || []} onChanged={onChanged} canAdd={!!may} />}
      {may && c.status === 'open' && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button small label="Done" onPress={() => set('done')} />
          <Button small label="Not needed" onPress={() => { const why = typeof window !== 'undefined' && window.prompt ? window.prompt('Why is it not needed?') : null; if (why) set('na', { na_reason: why }); }} />
        </View>
      )}
    </View>
  );
}
