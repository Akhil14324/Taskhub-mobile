import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import api from '../../api/client';
import BottomSheet from '../BottomSheet';
import { useColors } from '../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { showToast } from '../../utils/events';
import { Button, Card, Input, Pill } from '../departments/parts';
import { fmtDate, rupees } from './model';
import AbbrText from '../glossary/AbbrText';
import { AddOrderSheet, AddDrawingSheet } from './AddPlanItemSheets';

const useList = (url, deps = []) => {
  const [rows, setRows] = useState(null);
  const load = useCallback(() => api.get(url, { __skipOops: true }).then((r) => setRows(r.data)).catch(() => setRows([])), [url]);
  useEffect(() => { load(); }, [load, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return [rows, load];
};
const Empty = ({ text }) => { const c = useColors(); return <Text style={{ fontSize: 13, color: c.gray[500], padding: 8 }}>{text}</Text>; };

/** Approvals: every licence and permission with its status, late first, and when each one runs out. */
export function ApprovalsTab({ programmeId, acts, today, onOpen, may, onChanged }) {
  const colors = useColors();
  const [lic, loadLic] = useList(`/programmes/${programmeId}/licences`, [acts]);
  const [edit, setEdit] = useState(null);
  const [ref, setRef] = useState(''); const [until, setUntil] = useState(''); const [months, setMonths] = useState('');
  const rows = (lic || []).map((l) => ({ ...l, a: acts.find((x) => x.id === l.activity_id) })).filter((l) => l.a)
    .sort((x, y) => (x.a.status === 'done') - (y.a.status === 'done') || (x.a.late_start || '').localeCompare(y.a.late_start || ''));
  const save = async () => {
    try { await api.put(`/programmes/${programmeId}/licences/${edit.activity_id}`, { ref_no: ref, valid_until: until || null, renew_every_months: months ? Number(months) : null }, { __skipOops: true }); setEdit(null); showToast({ message: 'Licence saved' }); loadLic(); onChanged?.(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  return (
    <View style={{ gap: spacing.sm }}>
      {!lic && <Empty text="Loading..." />}
      {rows.map((l) => {
        const late = l.a.status === 'open' && l.a.late_start < today;
        return (
          <Pressable key={l.activity_id} onPress={() => onOpen(l.activity_id)} accessibilityRole="button">
            <Card>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <AbbrText style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{l.code ? `${l.code}  ` : ''}{l.name}</AbbrText>
                <Pill label={l.a.status === 'done' ? 'Done' : late ? 'Late' : l.a.status === 'in_progress' ? 'Applied' : 'Not started'} color={l.a.status === 'done' ? colors.green[600] : late ? colors.red[600] : colors.gray[600]} />
              </View>
              <Text style={{ fontSize: 12, color: colors.gray[600] }}>Needed by {fmtDate(l.a.late_finish, { weekday: false })} · float {l.a.total_float ?? '-'} wd (estimate)</Text>
              <Text style={{ fontSize: 12, color: colors.gray[600] }}>Valid until: {l.valid_until ? `${fmtDate(l.valid_until, { weekday: false })}${l.ref_no ? ` · ref ${l.ref_no}` : ''}` : l.a.status === 'done' ? 'enter it from the certificate' : '-'}</Text>
              {may && l.a.status === 'done' && <View style={{ flexDirection: 'row' }}><Button small label={l.valid_until ? 'Change certificate' : 'Add reference and validity'} onPress={() => { setEdit(l); setRef(l.ref_no || ''); setUntil(l.valid_until || ''); setMonths(l.renew_every_months ? String(l.renew_every_months) : ''); }} /></View>}
            </Card>
          </Pressable>
        );
      })}
      <BottomSheet visible={!!edit} onClose={() => setEdit(null)} avoidKeyboard>
        <View style={{ padding: spacing.md, gap: spacing.sm }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.gray[900] }}>{edit?.name}</Text>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>Copy the reference and the date from the certificate. The renewal task is made 60 days before it runs out.</Text>
          <Input value={ref} onChangeText={setRef} placeholder="Reference number" />
          <Input value={until} onChangeText={setUntil} placeholder="Valid until (YYYY-MM-DD)" />
          <Input value={months} onChangeText={setMonths} placeholder="Renew every (months, optional)" keyboardType="number-pad" />
          <Button tone="solid" label="Save" onPress={save} />
        </View>
      </BottomSheet>
    </View>
  );
}

/** Orders: long-lead items with the date to order by and a countdown, their quotes, and the payments that are due. */
export function OrdersTab({ programmeId, businessId, today, onOpenTask, may }) {
  const colors = useColors();
  const [adding, setAdding] = useState(false);
  const [items, load] = useList(`/programmes/${programmeId}/long-lead`);
  const [pay, loadPay] = useList(`/programmes/${programmeId}/payments`);
  const set = async (l, status) => {
    try { await api.patch(`/programmes/${programmeId}/long-lead/${l.id}`, { status, ...(status === 'ordered' ? { ordered_on: today } : status === 'delivered' ? { delivered_on: today } : {}) }, { __skipOops: true }); load(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  const mark = async (m) => { try { await api.patch(`/programmes/${programmeId}/payments/${m.id}`, { status: 'paid' }, { __skipOops: true }); loadPay(); } catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); } };
  const list = [...(items || [])].sort((a, b) => (a.status === 'not_ordered' ? 0 : 1) - (b.status === 'not_ordered' ? 0 : 1) || (a.days_to_order_by ?? 9999) - (b.days_to_order_by ?? 9999));
  return (
    <View style={{ gap: spacing.sm }}>
      {may && <View style={{ flexDirection: 'row' }}><Button small tone="solid" icon="add" label="Add an order" onPress={() => setAdding(true)} /></View>}
      <AddOrderSheet visible={adding} programmeId={programmeId} businessId={businessId} onClose={() => setAdding(false)} onAdded={load} />
      {!items && <Empty text="Loading..." />}
      {list.map((l) => {
        const d = l.days_to_order_by;
        return (
          <Card key={l.id}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{l.item}</Text>
              <Pill label={l.status.replace('_', ' ')} color={l.status === 'not_ordered' ? (d != null && d < 0 ? colors.red[600] : colors.amber[600]) : colors.green[600]} />
            </View>
            <Text style={{ fontSize: 12, color: colors.gray[600] }}>
              Needed on site {fmtDate(l.need_on, { weekday: false })} · lead time {l.lead_weeks} weeks (estimate) · order by {fmtDate(l.order_by, { weekday: false })}
              {l.status === 'not_ordered' && d != null ? (d < 0 ? ` · ${-d} days overdue` : ` · ${d} days left`) : ''}
            </Text>
            {l.quotes.map((q) => <Text key={q.id} style={{ fontSize: 12, color: colors.gray[800] }}>{q.vendor_name}: {q.amount_text || 'quote awaited'} ({q.status})</Text>)}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {!!l.category_todo_id && <Button small icon="open-outline" label="Open quotes" onPress={() => onOpenTask(l.category_todo_id)} />}
              {may && l.status === 'not_ordered' && <Button small label="Mark ordered" onPress={() => set(l, 'ordered')} />}
              {may && l.status === 'ordered' && <Button small label="Mark delivered" onPress={() => set(l, 'delivered')} />}
            </View>
          </Card>
        );
      })}
      <Text style={{ fontSize: 14, fontWeight: '800', color: colors.gray[800], marginTop: 8 }}>Payments by milestone</Text>
      {pay?.length === 0 && <Empty text="None added yet. Add them from the vendor quotes when the terms are agreed. TaskHub does not make payments." />}
      {(pay || []).map((m) => (
        <Card key={m.id}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{m.package}</Text>
            <Pill label={m.status.replace('_', ' ')} color={m.status === 'due' ? colors.red[600] : m.status === 'paid' ? colors.green[600] : colors.gray[600]} />
          </View>
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>{m.percent ? `${m.percent}%` : ''} {m.amount ? rupees(Number(m.amount)) : ''} · after {m.activity_name || 'the work it depends on'}</Text>
          {may && m.status === 'due' && <View style={{ flexDirection: 'row' }}><Button small label="Mark paid" onPress={() => mark(m)} /></View>}
        </Card>
      ))}
    </View>
  );
}

const ISSUE_NEXT = { open: 'raised', raised: 'answered', answered: 'closed' };
/** Drawings: the questions to settle with the architect and consultants, open ones first, nearest deadline first. */
export function DrawingsTab({ programmeId, may }) {
  const colors = useColors();
  const [adding, setAdding] = useState(null); // 'point' | 'conflict'
  const [rows, load] = useList(`/programmes/${programmeId}/issues`);
  const advance = async (i) => {
    const answer = i.status === 'raised' ? (typeof window !== 'undefined' && window.prompt ? window.prompt('What was the answer?') : '') : undefined;
    if (i.status === 'raised' && !answer) return;
    try { await api.patch(`/programmes/${programmeId}/issues/${i.id}`, { status: ISSUE_NEXT[i.status], ...(answer ? { answer } : {}) }, { __skipOops: true }); load(); }
    catch (e) { showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' }); }
  };
  return (
    <View style={{ gap: spacing.sm }}>
      {may && (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button small tone="solid" icon="add" label="Add a drawing point" onPress={() => setAdding('point')} />
          <Button small icon="git-compare-outline" label="Raise a conflict" onPress={() => setAdding('conflict')} />
        </View>
      )}
      <AddDrawingSheet visible={!!adding} kind={adding} programmeId={programmeId} onClose={() => setAdding(null)} onAdded={load} />
      {!rows && <Empty text="Loading..." />}
      {(rows || []).map((i) => (
        <Card key={i.id}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <AbbrText style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{i.code}  {i.title}</AbbrText>
            <Pill label={i.status} color={i.status === 'closed' ? colors.green[600] : i.status === 'open' ? colors.red[600] : colors.amber[600]} />
          </View>
          <Text style={{ fontSize: 12, color: colors.gray[700] }}>{i.detail}</Text>
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>Raise with: {i.raised_with || '-'}{i.close_by ? ` · settle by ${fmtDate(i.close_by, { weekday: false })}` : ''}</Text>
          {!!i.answer && <Text style={{ fontSize: 12, color: colors.gray[800] }}>Answer: {i.answer}</Text>}
          {may && ISSUE_NEXT[i.status] && <View style={{ flexDirection: 'row' }}><Button small label={`Mark ${ISSUE_NEXT[i.status]}`} onPress={() => advance(i)} /></View>}
        </Card>
      ))}
    </View>
  );
}
