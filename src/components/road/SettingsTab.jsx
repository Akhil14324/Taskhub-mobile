import { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button, Card, Check, Input, Select } from '../departments/parts';
import { fmtDate } from './model';
import useDirectory from '../../hooks/useDirectory';
import ShortFormsCard from '../glossary/ShortFormsCard';

const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const REASON_LABEL = { rain: 'Rain', labour: 'Labour', material_late: 'Material late', drawing_late: 'Drawing late', payment_late: 'Payment late', approval_late: 'Approval late', design_change: 'Design change', other: 'Other' };

/** Department editors (full control of every department task in the business) and the department letters of the task codes. */
function EditorsCard({ businessId, may }) {
  const colors = useColors();
  const dir = useDirectory();
  const people = dir.users || dir.directory || dir || [];
  const [eds, setEds] = useState([]); const [q, setQ] = useState(''); const [letters, setLetters] = useState([]);
  const load = () => {
    api.get('/department-tools/editors', { params: { business_id: businessId }, __skipOops: true }).then((r) => setEds(r.data)).catch(() => {});
    api.get('/departments/structure', { __skipOops: true }).then((r) => { const b = (r.data.businesses || []).find((x) => x.id === businessId); setLetters((b?.departments || []).map((d) => ({ id: d.id, name: d.name, letter: d.code_letter }))); }).catch(() => {});
  };
  useEffect(load, [businessId]);
  const hits = q.trim().length < 2 ? [] : (Array.isArray(people) ? people : []).filter((u) => `${u.name} ${u.username}`.toLowerCase().includes(q.toLowerCase()) && !eds.some((e) => e.id === u.id)).slice(0, 6);
  const run = async (fn, ok) => { try { await fn(); showToast({ message: ok }); load(); } catch (e) { showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' }); } };
  return (
    <Card>
      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Department editors</Text>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>They see every department task in this business and can change everything on it. Gates only warn them.</Text>
      {eds.map((e) => (<View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ flex: 1, fontSize: 14, color: colors.gray[900] }}>{e.name}</Text>{may && <Button small label="Remove" onPress={() => run(() => api.delete('/department-tools/editors', { params: { business_id: businessId, user_id: e.id }, __skipOops: true }), `${e.name} removed`)} />}</View>))}
      {may && <Input value={q} onChangeText={setQ} placeholder="Add a person: type a name" />}
      {hits.map((u) => (<View key={u.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ flex: 1, fontSize: 14, color: colors.gray[900] }}>{u.name}</Text><Button small label="Add" onPress={() => run(async () => { await api.post('/department-tools/editors', { business_id: businessId, user_id: u.id }, { __skipOops: true }); setQ(''); }, `${u.name} added`)} /></View>))}
      <Text style={{ fontSize: 14, fontWeight: '800', color: colors.gray[900], marginTop: 8 }}>Code letters</Text>
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>The first part of every task code (C12.07). One or two letters, different for each department.</Text>
      {letters.map((d) => (<View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>{d.name}</Text><Input defaultValue={d.letter || ''} editable={may} maxLength={2} autoCapitalize="characters" style={{ width: 56 }} placeholder="?" onEndEditing={(e) => e.nativeEvent.text && run(() => api.put(`/department-tools/departments/${d.id}/letter`, { letter: e.nativeEvent.text }, { __skipOops: true }), 'Letter saved')} /></View>))}
    </Card>
  );
}

/** Settings for leadership and department editors: dates, gate mode, cost per day, working days, holidays, rain, conditions, baselines, delays. */
export default function SettingsTab({ programmeId, road, may, onChanged }) {
  const colors = useColors();
  const p = road.programme;
  const [f, setF] = useState({ opening_date: p.opening_date, data_date: p.data_date, site_start_date: p.site_start_date || '', gate_mode: p.gate_mode, cost_per_day: String(p.cost_per_day ?? ''), cost_per_day_note: p.cost_per_day_note || '', lookahead_days: String(p.lookahead_days), rain_days: String(p.rain_days || 0), work_days: p.work_days });
  const [hol, setHol] = useState([]); const [hDay, setHDay] = useState(''); const [hNote, setHNote] = useState('');
  const [conds, setConds] = useState([]); const [delays, setDelays] = useState(null); const [events, setEvents] = useState([]);
  const load = () => {
    api.get(`/programmes/${programmeId}/holidays`, { __skipOops: true }).then((r) => setHol(r.data)).catch(() => {});
    api.get(`/programmes/${programmeId}/conditions`, { __skipOops: true }).then((r) => setConds(r.data)).catch(() => {});
    api.get(`/programmes/${programmeId}/delays`, { __skipOops: true }).then((r) => setDelays(r.data)).catch(() => {});
    api.get(`/programmes/${programmeId}/events`, { params: { limit: 15 }, __skipOops: true }).then((r) => setEvents(r.data)).catch(() => {});
  };
  useEffect(load, [programmeId]);
  const save = async (payload, msg = 'Saved. Dates are being worked out again.') => {
    try { await api.patch(`/programmes/${programmeId}`, payload, { __skipOops: true }); showToast({ message: msg }); onChanged?.(); load(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  const row = (label, node) => (<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><Text style={{ width: 150, fontSize: 13, color: colors.gray[700] }}>{label}</Text>{node}</View>);
  return (
    <View style={{ gap: spacing.md }}>
      {!may && <Text style={{ fontSize: 13, color: colors.gray[600] }}>Only leadership and department editors can change these. You can read them.</Text>}
      <Card>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Dates and rules</Text>
        {row('Opening date', <Input value={f.opening_date} onChangeText={(v) => setF({ ...f, opening_date: v })} editable={may} style={{ width: 140 }} />)}
        {row('Data date', <Input value={f.data_date} onChangeText={(v) => setF({ ...f, data_date: v })} editable={may} style={{ width: 140 }} />)}
        {row('Site start', <Input value={f.site_start_date} onChangeText={(v) => setF({ ...f, site_start_date: v })} editable={may} style={{ width: 140 }} />)}
        {row('When steps are open', <Select label="Gate mode" value={f.gate_mode} onChange={(v) => setF({ ...f, gate_mode: v })} disabled={!may} options={[['warn', 'Warn, then let them go ahead'], ['block', 'Block (only an administrator can go ahead)']]} />)}
        {row('Cost per day (Rs)', <Input value={f.cost_per_day} onChangeText={(v) => setF({ ...f, cost_per_day: v })} editable={may} keyboardType="number-pad" style={{ width: 140 }} />)}
        <Input value={f.cost_per_day_note} onChangeText={(v) => setF({ ...f, cost_per_day_note: v })} editable={may} multiline placeholder="What the cost per day is made of (estimate)" />
        {row('Look ahead (days)', <Input value={f.lookahead_days} onChangeText={(v) => setF({ ...f, lookahead_days: v })} editable={may} keyboardType="number-pad" style={{ width: 80 }} />)}
        {row('Rain allowance (working days)', <Input value={f.rain_days} onChangeText={(v) => setF({ ...f, rain_days: v })} editable={may} keyboardType="number-pad" style={{ width: 80 }} />)}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Text style={{ width: 150, fontSize: 13, color: colors.gray[700] }}>Working days</Text>
          {DAYS.map(([n, l]) => (<View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Check on={f.work_days.includes(n)} label={l} onPress={() => may && setF({ ...f, work_days: f.work_days.includes(n) ? f.work_days.filter((x) => x !== n) : [...f.work_days, n] })} /><Text style={{ fontSize: 13, color: colors.gray[800] }}>{l}</Text></View>))}
        </View>
        {may && <Button tone="solid" label="Save" onPress={() => save({ opening_date: f.opening_date, data_date: f.data_date, site_start_date: f.site_start_date || null, gate_mode: f.gate_mode, cost_per_day: f.cost_per_day === '' ? null : Number(f.cost_per_day), cost_per_day_note: f.cost_per_day_note, lookahead_days: Number(f.lookahead_days), rain_days: Number(f.rain_days), work_days: f.work_days })} />}
      </Card>
      <Card>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Holidays and rain days</Text>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>None are loaded. Add the festivals and rain days you know; the dates move by themselves.</Text>
        {hol.map((h) => (<View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ flex: 1, fontSize: 13, color: colors.gray[800] }}>{fmtDate(h.day)}{h.note ? ` · ${h.note}` : ''}</Text>{may && <Button small label="Remove" onPress={async () => { await api.delete(`/programmes/${programmeId}/holidays/${h.id}`, { __skipOops: true }); load(); onChanged?.(); }} />}</View>))}
        {may && <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Input value={hDay} onChangeText={setHDay} placeholder="YYYY-MM-DD" style={{ width: 140 }} /><Input value={hNote} onChangeText={setHNote} placeholder="Festival or rain day" style={{ flex: 1, minWidth: 140 }} /><Button label="Add" disabled={!hDay} onPress={async () => { try { await api.post(`/programmes/${programmeId}/holidays`, { day: hDay, note: hNote }, { __skipOops: true }); setHDay(''); setHNote(''); load(); onChanged?.(); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not add', tone: 'error' }); } }} /></View>}
      </Card>
      {!!conds.length && (
        <Card>
          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Only if...</Text>
          {conds.map((c) => (<View key={c.key} style={{ gap: 2 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Check on={c.is_on} label={c.name} onPress={() => may && save({ conditions: [{ key: c.key, is_on: !c.is_on }] }, c.is_on ? 'Turned off. The opening is worked out again.' : 'Turned on. It now has to be finished before opening.')} /><Text style={{ flex: 1, fontSize: 14, color: colors.gray[900] }}>{c.name}</Text></View><Text style={{ fontSize: 12, color: colors.gray[500] }}>{c.note}</Text></View>))}
        </Card>
      )}
      <Card>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Baseline</Text>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>Dates are compared with the latest baseline. Take a new one when the plan is re-agreed.</Text>
        {may && <View style={{ flexDirection: 'row' }}><Button label="Take new baseline" onPress={async () => { try { const r = await api.post(`/programmes/${programmeId}/baselines`, {}, { __skipOops: true }); showToast({ message: `${r.data.name} taken` }); onChanged?.(); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not', tone: 'error' }); } }} /></View>}
      </Card>
      <Card>
        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Delays</Text>
        {!delays?.entries.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>No delays logged yet.</Text>}
        {!!delays?.entries.length && <>
          <Text style={{ fontSize: 13, color: colors.gray[800] }}>{delays.total_days} working days logged. By reason: {delays.by_reason.map((r) => `${REASON_LABEL[r.key] || r.key} ${r.total}`).join(', ')}. By department: {delays.by_department.map((r) => `${r.key} ${r.total}`).join(', ')}.</Text>
          {delays.entries.slice(0, 10).map((d) => <Text key={d.id} style={{ fontSize: 12, color: colors.gray[700] }}>{fmtDate(String(d.logged_at).slice(0, 10), { weekday: false })} · {d.key} {d.activity.slice(0, 48)} · +{d.days} wd · {REASON_LABEL[d.reason] || d.reason}{d.note ? ` (${d.note})` : ''}</Text>)}
        </>}
      </Card>
      <ShortFormsCard />
      <EditorsCard businessId={p.business_id} may={may} />
      {!!events.length && (
        <Card>
          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Recent changes</Text>
          {events.map((e) => <Text key={e.id} style={{ fontSize: 12, color: colors.gray[700] }}>{fmtDate(String(e.created_at).slice(0, 10), { weekday: false })} · {e.kind.replace(/_/g, ' ')}{e.actor ? ` · ${e.actor}` : ''}</Text>)}
        </Card>
      )}
    </View>
  );
}
