import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast, confirmDialog } from '../../utils/events';
import { Button, Card, Pill, Input, Select } from '../departments/parts';
import { fmtDate, KIND_LABEL, STATUS_LABEL, rupees } from './model';
import PhotoStrip from './PhotoStrip';
import { AddCheckSheet } from './AddPlanItemSheets';
import AbbrText from '../glossary/AbbrText';
import { StateTag } from './TaskCard';
import { blockingReason, whoOf } from './status';

const REASONS = [['rain', 'Rain'], ['labour', 'Labour'], ['material_late', 'Material late'], ['drawing_late', 'Drawing late'], ['payment_late', 'Payment late'], ['approval_late', 'Approval late'], ['design_change', 'Design change'], ['other', 'Other']];

/** Ask something with a short text answer (a reason). Resolves to the text, or null when cancelled. */
function ReasonBox({ title, message, chips, onCancel, onSend, confirm = 'Go ahead anyway', required = true }) {
  const colors = useColors();
  const [text, setText] = useState('');
  const [chip, setChip] = useState(null);
  const ok = !required || (chips ? !!chip : !!text.trim());
  return (
    <Card style={{ borderColor: colors.amber[400] || colors.gray[300] }}>
      <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{title}</Text>
      {!!message && <Text style={{ fontSize: 13, color: colors.gray[700] }}>{message}</Text>}
      {!!chips && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {chips.map(([k, l]) => (
            <Pressable key={k} onPress={() => setChip(k)} accessibilityRole="button" accessibilityState={{ selected: chip === k }}
              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, backgroundColor: chip === k ? BRAND : colors.gray[100] }}>
              <Text style={{ fontSize: 13, color: chip === k ? '#fff' : colors.gray[800], fontWeight: '600' }}>{l}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Input value={text} onChangeText={setText} placeholder={chips ? 'A short note (optional)' : 'A short reason'} multiline />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Not yet" onPress={onCancel} />
        <Button tone="solid" label={confirm} disabled={!ok} onPress={() => onSend({ reason: chip || text.trim(), note: chips ? text.trim() : '', text: text.trim() })} />
      </View>
    </Card>
  );
}

function StepRow({ a, onOpen, extra }) {
  const colors = useColors();
  return (
    <Pressable onPress={() => onOpen(a.id)} accessibilityRole="button" accessibilityLabel={`${a.code || ''} ${a.name}`}
      style={({ hovered }) => ({ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 8, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
      <Ionicons name={a.status === 'done' ? 'checkmark-circle' : a.is_critical ? 'flash' : 'ellipse-outline'} size={16} color={a.status === 'done' ? colors.green[600] : a.is_critical ? BRAND : colors.gray[400]} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AbbrText style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{a.code ? `${a.code}  ` : ''}{a.name}</AbbrText>
        <Text style={{ fontSize: 12, color: colors.gray[500] }}>
          {a.department}{a.floor ? ` · ${a.floor}` : ''} · {a.status === 'done' ? 'done' : `${fmtDate(a.early_start, { weekday: false })} to ${fmtDate(a.early_finish, { weekday: false })}`}
          {a.total_float != null && a.status !== 'done' ? ` · float ${a.total_float} wd` : ''}{a.slip_days > 0 && a.status !== 'done' ? ` · +${a.slip_days} wd vs baseline` : ''}{extra ? ` · ${extra}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * One step of the road to opening: dates, what it waits for (the driving one first), what it unblocks, the checks it gates,
 * the task behind it, and Start / Done / Reopen with the warn gate (what is still open, then "Go ahead anyway" with a reason).
 * People who lead the work can change its length and links, and see what a slip costs (an estimate).
 */
export default function ActivitySheet({ programmeId, activityId, byId, road, onAddAfter, onEditStep, onClose, onOpen, onOpenTask, onChanged, mayEdit }) {
  const colors = useColors();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null); // { kind, body, blocking?, ... }
  const [days, setDays] = useState('4');
  const [cost, setCost] = useState(null);
  const [dur, setDur] = useState('');
  const [link, setLink] = useState('');
  const [hits, setHits] = useState([]);
  const [addCheck, setAddCheck] = useState(false);
  const [lic, setLic] = useState(null); // { ref_no, issued_on, valid_until } while the certificate details are asked after an approval is done

  const load = useCallback(async () => {
    if (!activityId) return;
    try { const r = await api.get(`/programmes/${programmeId}/activities/${activityId}`, { __skipOops: true }); setD(r.data); setDur(String(r.data.activity.duration_days || '')); } catch { setD(null); }
  }, [programmeId, activityId]);
  useEffect(() => { setD(null); setAsk(null); setCost(null); setLic(null); if (activityId) load(); }, [activityId, load]);
  useEffect(() => { if (!link.trim()) { setHits([]); return undefined; } const t = setTimeout(async () => {
    try { const r = await api.get(`/programmes/${programmeId}/resolve`, { params: { q: link }, __skipOops: true }); setHits(r.data.matches || []); } catch { setHits([]); }
  }, 250); return () => clearTimeout(t); }, [link, programmeId]);

  const a = d?.activity; const row = byId?.get(activityId) || a;
  const act = async (verb, body = {}) => {
    setBusy(true);
    try {
      await api.post(`/programmes/${programmeId}/activities/${activityId}/${verb}`, body, { __skipOops: true, __gateAsked: true });
      setAsk(null); showToast({ message: verb === 'done' ? 'Marked done' : verb === 'start' ? 'Started' : 'Reopened' });
      if (verb === 'done' && a?.kind === 'approval') setLic({ ref_no: '', issued_on: '', valid_until: '' });
      await load(); onChanged?.();
    } catch (e) {
      const r = e?.response?.data || {};
      if (e?.response?.status === 409 && r.code === 'gate_open') setAsk({ kind: 'gate', verb, body, blocking: r.blocking || [] });
      else if (e?.response?.status === 409 && r.code === 'photo_needed') setAsk({ kind: 'photo', verb, body });
      else if (e?.response?.status === 409 && r.code === 'delay_reason') setAsk({ kind: 'delay', verb, body, days: r.days, message: r.error });
      else showToast({ message: r.error || 'That did not work', tone: 'error' });
    } finally { setBusy(false); }
  };
  const patch = async (payload) => {
    setBusy(true);
    try { await api.patch(`/programmes/${programmeId}/activities/${activityId}`, payload, { __skipOops: true }); setAsk(null); showToast({ message: 'Saved. Dates are being worked out again.' }); await load(); onChanged?.(); }
    catch (e) { const r = e?.response?.data || {}; if (r.code === 'delay_reason') setAsk({ kind: 'delay-edit', payload, days: r.days, message: r.error }); else showToast({ message: r.error || 'Could not save', tone: 'error' }); }
    finally { setBusy(false); }
  };
  const addLink = async (other) => {
    try { await api.post(`/programmes/${programmeId}/links`, { pred_id: other.id, succ_id: activityId }, { __skipOops: true }); setLink(''); setHits([]); showToast({ message: `${other.code || other.name} now has to finish first` }); await load(); onChanged?.(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not add the link', tone: 'error' }); }
  };
  const dropLink = async (other) => {
    if (!(await confirmDialog({ title: 'Remove this link?', message: `${other.code || ''} ${other.name} will no longer have to finish first.`, confirmLabel: 'Remove', destructive: true }))) return;
    try { await api.delete(`/programmes/${programmeId}/links`, { data: { pred_id: other.id, succ_id: activityId, type: other.link?.type || 'FS' }, __skipOops: true }); await load(); onChanged?.(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not remove the link', tone: 'error' }); }
  };
  const removeStep = async () => {
    if (!(await confirmDialog({ title: `Remove "${a.name}" from the plan?`, message: 'Its task goes to the recycle bin, where you can bring it back. The steps before it are linked to the steps after it, so the chain stays whole, and the dates are worked out again.', confirmLabel: 'Remove', destructive: true }))) return;
    try { const r = await api.delete(`/programmes/${programmeId}/activities/${activityId}`, { __skipOops: true }); showToast({ message: `Removed. ${r.data.reconnected ? `${r.data.reconnected} link${r.data.reconnected === 1 ? '' : 's'} joined the chain back up.` : ''}` }); onClose(); onChanged?.(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not remove it', tone: 'error' }); }
  };
  const saveLicence = async () => {
    try {
      await api.put(`/programmes/${programmeId}/licences/${activityId}`, { ref_no: lic.ref_no.trim(), issued_on: lic.issued_on.trim() || null, valid_until: lic.valid_until.trim() || null }, { __skipOops: true });
      setLic(null); showToast({ message: 'Licence saved' }); onChanged?.();
    } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save the licence', tone: 'error' }); }
  };
  const runCost = async () => { try { const r = await api.get(`/programmes/${programmeId}/delay-cost`, { params: { activity: activityId, days }, __skipOops: true }); setCost(r.data); } catch { setCost(null); } };

  return (
    <>
    <AddCheckSheet visible={addCheck && !!a} programmeId={programmeId} gate={a ? { id: a.id, name: a.name } : null} onClose={() => setAddCheck(false)} onAdded={load} />
    <BottomSheet visible={!!activityId} onClose={onClose} avoidKeyboard>
      <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
        {!d && <ActivityIndicator color={BRAND} />}
        {!!d && (
          <>
            <View style={{ gap: 4 }}>
              <AbbrText badges style={{ fontSize: 12, color: colors.gray[500], fontWeight: '700' }}>{a.code || a.key} · {KIND_LABEL[a.kind] || a.kind}{a.is_critical ? ' · on the critical road' : ''}</AbbrText>
              <AbbrText style={{ fontSize: 18, fontWeight: '800', color: colors.gray[900] }}>{a.name}</AbbrText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {row?.state ? <StateTag state={row.state} /> : <Pill label={STATUS_LABEL[a.status]} color={colors.gray[600]} />}
                {!!a.department && <Pill label={a.department} color={colors.gray[600]} />}
                {!!a.floor && <Pill label={a.floor} color={colors.gray[600]} />}
                {a.total_float != null && a.status !== 'done' && <Pill label={`Float ${a.total_float} wd`} color={a.total_float < 0 ? colors.red[600] : a.total_float < 10 ? colors.amber[600] : colors.green[600]} />}
              </View>
              <Text style={{ fontSize: 13, color: colors.gray[700], marginTop: 4 }}>
                Work date {fmtDate(a.early_start)} to {fmtDate(a.early_finish)} · Can slip to {fmtDate(a.late_finish)}
              </Text>
              <Text style={{ fontSize: 12, color: colors.gray[500] }}>{a.duration_days} working days (estimate){row?.slip_days > 0 ? ` · ${row.slip_days} wd later than the baseline` : ''}{d.baseline ? ` · baseline finish ${fmtDate(d.baseline.ef, { weekday: false })}` : ''}</Text>
              {!!row?.state && (
                <View style={{ gap: 2, marginTop: 4 }}>
                  <Text style={{ fontSize: 13, color: colors.gray[900] }}>Responsible: {whoOf(row)}{row.category ? ` · ${row.category}` : ''}</Text>
                  <Text style={{ fontSize: 13, color: colors.gray[700] }}>Planned {row.planned_start ? fmtDate(row.planned_start, { weekday: false }) : 'not set'} to {row.planned_finish ? fmtDate(row.planned_finish, { weekday: false }) : 'not set'}{row.actual_finish ? ` · finished ${fmtDate(row.actual_finish, { weekday: false })}` : ''}</Text>
                  {!!row.risk_reason && <Text style={{ fontSize: 13, color: colors.red[600] }}>{row.risk_reason}</Text>}
                  {!!byId && !!blockingReason(row, byId) && <Text style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{blockingReason(row, byId)}</Text>}
                  <Text style={{ fontSize: 13, color: colors.gray[700] }}>{row.impact}</Text>
                </View>
              )}
              {!!d.conditional && <Text style={{ fontSize: 12, color: colors.amber[700] }}>Only if: {d.conditional.replace(/_/g, ' ')}</Text>}
              {!!d.note && <AbbrText style={{ fontSize: 13, color: colors.gray[700] }}>{d.note}</AbbrText>}
            </View>

            {!!ask && ask.kind === 'gate' && (
              <ReasonBox title="These are still open" message={ask.blocking.map((b) => `${b.code || ''} ${b.name}`.trim()).join('\n')}
                onCancel={() => setAsk(null)} onSend={({ text }) => act(ask.verb, { ...ask.body, override_reason: text })} />
            )}
            {!!ask && ask.kind === 'photo' && (
              <ReasonBox title="Add a site photo" message="Add at least one photo with the button below, then press Done again, or say why there is none." confirm="Go without a photo"
                onCancel={() => setAsk(null)} onSend={({ text }) => act(ask.verb, { ...ask.body, skip_photo_reason: text })} />
            )}
            {!!ask && ask.kind === 'delay' && (
              <ReasonBox title="What caused the delay?" message={ask.message} chips={REASONS} confirm="Save"
                onCancel={() => setAsk(null)} onSend={({ reason, note }) => act(ask.verb, { ...ask.body, delay: { reason, note } })} />
            )}
            {!!ask && ask.kind === 'delay-edit' && (
              <ReasonBox title="What caused the delay?" message={ask.message} chips={REASONS} confirm="Save"
                onCancel={() => setAsk(null)} onSend={({ reason, note }) => patch({ ...ask.payload, delay: { reason, note, days: ask.days } })} />
            )}

            {!!lic && (
              <Card>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>Copy the details from the certificate</Text>
                <Text style={{ fontSize: 13, color: colors.gray[700] }}>The renewal task is made 60 days before it runs out. You can also do this later from the Approvals tab.</Text>
                <Input value={lic.ref_no} onChangeText={(v) => setLic({ ...lic, ref_no: v })} placeholder="Reference number" />
                <Input value={lic.issued_on} onChangeText={(v) => setLic({ ...lic, issued_on: v })} placeholder="Issued on (YYYY-MM-DD)" />
                <Input value={lic.valid_until} onChangeText={(v) => setLic({ ...lic, valid_until: v })} placeholder="Valid until (YYYY-MM-DD)" />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button label="Later" onPress={() => setLic(null)} />
                  <Button tone="solid" label="Save licence" disabled={!lic.ref_no.trim() && !lic.valid_until.trim()} onPress={saveLicence} />
                </View>
              </Card>
            )}

            {!!d.todo_id && (
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Site photos</Text>
                <PhotoStrip todoId={d.todo_id} photos={d.photos || []} onChanged={load} />
              </View>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {a.status === 'open' && a.kind !== 'milestone' && <Button icon="play" label="Start" disabled={busy} onPress={() => act('start')} />}
              {a.status !== 'done' && a.kind !== 'milestone' && <Button tone="solid" icon="checkmark" label="Done" disabled={busy} onPress={() => act('done')} />}
              {a.status === 'done' && <Button icon="refresh" label="Reopen" disabled={busy} onPress={() => act('reopen')} />}
              {!!d.todo_id && <Button icon="open-outline" label="Open task" onPress={() => onOpenTask?.(d.todo_id)} />}
              {mayEdit && !!onEditStep && a.kind !== 'milestone' && <Button icon="create-outline" label="Fix this step" onPress={() => onEditStep({ id: a.id, name: a.name, kind: a.kind, floor: a.floor, department_id: a.department_id, todo_id: d.todo_id, note: d.note })} />}
              {mayEdit && a.kind !== 'milestone' && a.status !== 'done' && <Button icon="trash-outline" tone="danger" label="Remove from the plan" onPress={removeStep} />}
              {mayEdit && <Button icon="shield-checkmark-outline" label="Add a check before this" onPress={() => setAddCheck(true)} />}
              {mayEdit && !!onAddAfter && <Button icon="git-branch-outline" label="Add a step after this" onPress={() => onAddAfter({ id: a.id, code: a.code, name: a.name, department_id: a.department_id })} />}
            </View>

            <View>
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>{d.ready || a.status === 'done' ? 'Waits for' : 'Waits for (open)'}</Text>
              {!d.blockers.length && <Text style={{ fontSize: 13, color: colors.gray[500], padding: 8 }}>{a.status === 'done' ? 'Done.' : 'Nothing open. It can start.'}</Text>}
              {d.blockers.map((b) => (
                <View key={b.id}>
                  <StepRow a={b} onOpen={onOpen} extra={b.driving ? 'sets its date' : ''} />
                  {mayEdit && <Pressable onPress={() => dropLink(b)} accessibilityRole="button" style={{ position: 'absolute', right: 6, top: 8 }}><Ionicons name="close-circle-outline" size={16} color={colors.gray[400]} /></Pressable>}
                </View>
              ))}
            </View>

            <View>
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Unblocks · {d.unblocks.downstream_count} open steps downstream, {d.unblocks.downstream_critical} critical</Text>
              {d.unblocks.direct.slice(0, 8).map((u) => <StepRow key={u.id} a={u} onOpen={onOpen} />)}
              {d.unblocks.direct.length > 8 && <Text style={{ fontSize: 12, color: colors.gray[500], padding: 8 }}>and {d.unblocks.direct.length - 8} more</Text>}
            </View>

            {!!d.checks.length && (
              <View>
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Checks it gates</Text>
                {d.checks.map((c) => (
                  <Text key={c.id} style={{ fontSize: 13, color: colors.gray[800], paddingVertical: 4 }}>
                    {c.status === 'done' ? 'Done: ' : c.status === 'na' ? 'Not needed: ' : ''}{c.title}{c.impact === 'cannot_fix' ? ' (cannot be fixed later)' : ''}
                  </Text>
                ))}
              </View>
            )}

            {mayEdit && (
              <Card>
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>Change the plan</Text>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, color: colors.gray[700] }}>Working days (estimate)</Text>
                  <Input value={dur} onChangeText={setDur} keyboardType="number-pad" style={{ width: 70 }} />
                  <Button small label="Save" disabled={busy || String(a.duration_days) === dur} onPress={() => patch({ duration_days: Number(dur) })} />
                </View>
                <Text style={{ fontSize: 13, color: colors.gray[700] }}>This one waits for:</Text>
                <Input value={link} onChangeText={setLink} placeholder="Search a code (A2.03) or a name" />
                {hits.filter((h) => h.id !== activityId).slice(0, 6).map((h) => (
                  <Pressable key={h.id} onPress={() => addLink(h)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                    <Text style={{ fontSize: 13, color: BRAND }}>{h.code ? `${h.code}  ` : ''}{h.name}</Text>
                  </Pressable>
                ))}
              </Card>
            )}

            <Card>
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.gray[700] }}>If this slips by</Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Input value={days} onChangeText={setDays} keyboardType="number-pad" style={{ width: 70 }} />
                <Text style={{ fontSize: 13, color: colors.gray[700] }}>working days</Text>
                <Button small label="Work it out" onPress={runCost} />
              </View>
              {!!cost && (
                <Text style={{ fontSize: 13, color: colors.gray[900] }}>
                  {cost.opening_slip_days > 0
                    ? `The opening moves ${cost.opening_slip_days} working days past ${fmtDate(cost.target_opening || road?.programme?.opening_date, { weekday: false })}, to ${fmtDate(cost.new_early_opening || cost.new_opening)}. About ${rupees(cost.rupees)} (estimate).`
                    : `Opening stays on ${fmtDate(cost.target_opening || road?.programme?.opening_date, { weekday: false }) || 'the target date'}. The earliest it can open becomes ${fmtDate(cost.new_early_opening || cost.new_opening)}, so there is no cost.`}
                  {cost.cannot_fix_checks?.length ? `\nChecks that cannot be fixed later: ${cost.cannot_fix_checks.map((c) => c.title).join('; ')}` : ''}
                </Text>
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </BottomSheet>
    </>
  );
}
