import { useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../../theme/theme';
import useIsDesktop from '../../../hooks/useBreakpoint';
import { showToast, confirmDialog } from '../../../utils/events';
import { todayYmd, formatDue } from '../../../utils/dates';
import { paletteHex, paletteInk } from '../../board/model';
import Popover, { anchorOf } from '../../board/Popover';
import { pickFile } from '../../todos/collab';
import LogContactSheet from '../../vendors/LogContactSheet';
import { Button } from '../parts';
import QuoteSheet, { RequoteSheet } from './QuoteSheet';
import { QUOTE_STATUS, amountOf, sortQuotes, lapsed } from './quoteModel';

const errorOf = (e, fallback) => e?.response?.data?.error || fallback;

function StatusPill({ status }) {
  const [label, color] = QUOTE_STATUS[status] || [status, 'grey'];
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: paletteHex(color), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: paletteInk(color) }}>{label}</Text>
    </View>
  );
}

function Files({ files }) {
  const colors = useColors();
  if (!files?.length) return <Text style={{ fontSize: 13, color: colors.gray[400] }}>None</Text>;
  return (
    <View style={{ gap: 2 }}>
      {files.map((f) => (
        <Pressable key={f.id} onPress={() => (typeof window !== 'undefined' ? window.open(f.url, '_blank') : null)} accessibilityRole="link" accessibilityLabel={`Open ${f.filename}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="document-attach-outline" size={13} color={BRAND} />
          <Text numberOfLines={1} style={{ fontSize: 13, color: BRAND, maxWidth: 150 }}>{f.filename}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The quotes of a work category side by side. A quote is selected only after a confirmation; selecting records the
 * vendor on the task and ticks nothing. `data` is useCategoryData(todo.id).
 */
export default function QuotesTab({ todo, data, canEdit, onChanged }) {
  const colors = useColors();
  const desktop = useIsDesktop();
  const today = todayYmd();
  const [menu, setMenu] = useState(null); // { quote, anchor }
  const [editing, setEditing] = useState(undefined); // undefined closed, null new, a quote = edit
  const [requote, setRequote] = useState(null);
  const [logging, setLogging] = useState(null); // { quote, channel }
  const [busy, setBusy] = useState(null);

  if (data.quotes === null) return data.error ? <Text style={{ color: colors.red[600], fontSize: 14 }}>{data.error}</Text> : <ActivityIndicator color={BRAND} style={{ marginTop: spacing.lg }} />;
  const quotes = sortQuotes(data.quotes);
  const selected = quotes.find((q) => q.status === 'selected');

  const refresh = () => { data.reload(); onChanged?.(); };
  const run = async (quote, fn, done) => {
    setBusy(quote.id); setMenu(null);
    try { await fn(); if (done) showToast({ message: done, tone: 'success' }); refresh(); } catch (e) { showToast({ message: errorOf(e, 'Could not save'), tone: 'error' }); } finally { setBusy(null); }
  };
  const setStatus = (q, status, said) => run(q, () => api.put(`/todos/${todo.id}/quotes/${q.id}/status`, { status }, { __skipOops: true }), said);
  const select = async (q, replace) => {
    setMenu(null);
    const ok = await confirmDialog({
      title: replace ? 'Change the selected vendor?' : 'Select this vendor?',
      message: `${q.vendor_name}${amountOf(q) ? ` · ${amountOf(q)}` : ''} will be recorded as the vendor for "${todo.title}".${replace && selected ? ` ${selected.vendor_name} goes back to Received.` : ''} Nothing is ticked or finished.`,
      confirmLabel: replace ? 'Change vendor' : 'Select vendor',
    });
    if (!ok) return;
    run(q, () => api.post(`/todos/${todo.id}/quotes/${q.id}/select`, { replace: !!replace }, { __skipOops: true }), `${q.vendor_name} selected`);
  };
  const unselect = async (q) => {
    setMenu(null);
    if (!(await confirmDialog({ title: 'Unselect this vendor?', message: `${q.vendor_name} goes back to Received. The vendor stays on the task until you change it.`, confirmLabel: 'Unselect' }))) return;
    run(q, () => api.post(`/todos/${todo.id}/quotes/${q.id}/unselect`, {}, { __skipOops: true }), 'Unselected');
  };
  const attach = async (q) => {
    setMenu(null);
    const file = await pickFile();
    if (!file) return;
    run(q, async () => {
      const form = new FormData();
      form.append('file', file, file.name);
      await api.post(`/collab/todos/${todo.id}/attachments?quote_id=${q.id}`, form);
    }, 'File attached');
  };
  const setFollowUp = (q, day) => run(q, () => api.put(`/todos/${todo.id}/quotes/${q.id}`, { follow_up: day || null }, { __skipOops: true }), day ? 'Follow-up set' : 'Follow-up cleared');

  const actions = (q) => {
    const list = [];
    if (canEdit) {
      list.push(['Edit', 'create-outline', () => { setMenu(null); setEditing(q); }]);
      list.push(['Attach a PDF or photo', 'attach-outline', () => attach(q)]);
      if (q.status === 'selected') list.push(['Unselect', 'close-circle-outline', () => unselect(q)]);
      else if (q.status !== 'awaited') list.push([selected ? 'Change selection to this vendor' : 'Select this vendor', 'ribbon-outline', () => select(q, !!selected)]);
      if (q.status !== 'selected') {
        if (q.status !== 'shortlisted' && q.status !== 'awaited') list.push(['Shortlist', 'star-outline', () => setStatus(q, 'shortlisted', 'Shortlisted')]);
        if (q.status !== 'rejected') list.push(['Reject', 'thumbs-down-outline', () => setStatus(q, 'rejected', 'Rejected')]);
        if (q.status !== 'expired') list.push(['Mark expired', 'hourglass-outline', () => setStatus(q, 'expired', 'Marked expired')]);
        if (['rejected', 'expired', 'shortlisted'].includes(q.status)) list.push(['Back to received', 'arrow-undo-outline', () => setStatus(q, 'received', 'Back to received')]);
        list.push(['Ask for a new quote', 'refresh-outline', () => { setMenu(null); setRequote(q); }]);
      }
      list.push(['Log a call or WhatsApp', 'call-outline', () => { setMenu(null); setLogging({ quote: q, channel: 'call' }); }]);
      list.push(['Log a visit', 'walk-outline', () => { setMenu(null); setLogging({ quote: q, channel: 'site_visit' }); }]);
    }
    return list;
  };

  const cell = (label, content) => (
    <View style={{ gap: 2, minWidth: 0 }}>
      <Text style={{ fontSize: 11, fontWeight: '600', color: colors.gray[500] }}>{label}</Text>
      {typeof content === 'string' ? <Text style={{ fontSize: 14, color: colors.gray[900] }}>{content || '—'}</Text> : content}
    </View>
  );

  const card = (q) => (
    <View key={q.id} style={{ borderWidth: 1, borderColor: q.status === 'selected' ? colors.green[500] : colors.gray[200], borderRadius: radius.lg, backgroundColor: colors.white, padding: spacing.md, gap: spacing.sm, opacity: busy === q.id ? 0.6 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>{q.vendor_name}</Text>
          <Text style={{ fontSize: 13, color: colors.gray[600] }}>{q.title}</Text>
        </View>
        <StatusPill status={q.status} />
        {canEdit && (
          <Pressable onPress={(e) => setMenu({ quote: q, anchor: anchorOf(e) })} accessibilityRole="button" accessibilityLabel={`Actions for the ${q.vendor_name} quote`} hitSlop={8}>
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.gray[600]} />
          </Pressable>
        )}
      </View>
      <Text style={{ fontSize: 18, fontWeight: '700', color: colors.gray[900] }}>{amountOf(q) || 'Amount not known yet'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }}>
        {cell('Date', q.quote_date_text || (q.quote_date ? formatDue(q.quote_date) : ''))}
        {cell('Valid until', q.valid_until ? <Text style={{ fontSize: 14, color: lapsed(q, today) ? colors.red[600] : colors.gray[900] }}>{formatDue(q.valid_until)}{lapsed(q, today) ? ' (passed)' : ''}</Text> : '')}
        {cell('In bank report', q.in_bank_report ? 'Yes' : 'No')}
        {cell('Follow up', q.follow_up ? <Text style={{ fontSize: 14, color: q.follow_up < today ? colors.red[600] : colors.gray[900] }}>{formatDue(q.follow_up)}</Text> : '')}
      </View>
      {!!q.next_step && cell('Next step', q.next_step)}
      {!!q.notes && <Text style={{ fontSize: 13, color: colors.gray[600] }}>{q.notes}</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, alignItems: 'flex-start' }}>
        {cell('Files', <Files files={q.files} />)}
        {!!q.source && cell('Source', q.source)}
      </View>
    </View>
  );

  const table = (
    <ScrollView horizontal style={{ borderWidth: 1, borderColor: colors.gray[200], borderRadius: radius.lg, backgroundColor: colors.white }}>
      <View style={{ minWidth: 990 }}>
        <View style={{ flexDirection: 'row', backgroundColor: colors.gray[50], paddingVertical: 8, paddingHorizontal: spacing.md, gap: spacing.sm }}>
          {HEAD.map(([label, w]) => <Text key={label} style={{ width: w, fontSize: 11, fontWeight: '700', color: colors.gray[500] }}>{label}</Text>)}
        </View>
        {quotes.map((q) => (
          <View key={q.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: 10, paddingHorizontal: spacing.md, borderTopWidth: 1, borderColor: colors.gray[200], backgroundColor: q.status === 'selected' ? colors.green[50] : 'transparent', opacity: busy === q.id ? 0.6 : 1 }}>
            <Text style={{ width: HEAD[0][1], fontSize: 14, fontWeight: '600', color: colors.gray[900] }}>{q.vendor_name}</Text>
            <Text style={{ width: HEAD[1][1], fontSize: 13, color: colors.gray[700] }}>{q.title}</Text>
            <Text style={{ width: HEAD[2][1], fontSize: 13, fontWeight: '600', color: colors.gray[900] }}>{amountOf(q) || '—'}</Text>
            <Text style={{ width: HEAD[3][1], fontSize: 13, color: colors.gray[700] }}>{q.quote_date_text || (q.quote_date ? formatDue(q.quote_date) : '—')}</Text>
            <Text style={{ width: HEAD[4][1], fontSize: 13, color: lapsed(q, today) ? colors.red[600] : colors.gray[700] }}>{q.valid_until ? formatDue(q.valid_until) : '—'}</Text>
            <View style={{ width: HEAD[5][1] }}><StatusPill status={q.status} /></View>
            <Text style={{ width: HEAD[6][1], fontSize: 13, color: colors.gray[700] }}>{q.in_bank_report ? 'Yes' : 'No'}</Text>
            <Text style={{ width: HEAD[7][1], fontSize: 13, color: colors.gray[700] }}>{q.next_step || '—'}</Text>
            <Text style={{ width: HEAD[8][1], fontSize: 13, color: q.follow_up && q.follow_up < today ? colors.red[600] : colors.gray[700] }}>{q.follow_up ? formatDue(q.follow_up) : '—'}</Text>
            <View style={{ width: HEAD[9][1] }}><Files files={q.files} /></View>
            <View style={{ width: HEAD[10][1], alignItems: 'flex-end' }}>
              {canEdit && (
                <Pressable onPress={(e) => setMenu({ quote: q, anchor: anchorOf(e) })} accessibilityRole="button" accessibilityLabel={`Actions for the ${q.vendor_name} quote`} hitSlop={8}>
                  <Ionicons name="ellipsis-horizontal" size={18} color={colors.gray[600]} />
                </Pressable>
              )}
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{quotes.length ? `${quotes.length} ${quotes.length === 1 ? 'quote' : 'quotes'}` : 'Quotes'}</Text>
          {!!selected && <Text style={{ fontSize: 13, color: colors.green[700] }}>Selected: {selected.vendor_name}</Text>}
        </View>
        {canEdit && <Button small tone="solid" icon="add" label="Add quote" onPress={() => setEditing(null)} />}
      </View>
      {!quotes.length && <Text style={{ fontSize: 14, color: colors.gray[500] }}>No quotes yet. Add the first one when a vendor sends it, or add one as Awaited to remember to chase it.</Text>}
      {!!quotes.length && (desktop ? table : <View style={{ gap: spacing.sm }}>{quotes.map(card)}</View>)}
      {menu && (
        <Popover visible anchor={menu.anchor} onClose={() => setMenu(null)} width={260}>
          <View style={{ padding: 6, gap: 2 }}>
            {actions(menu.quote).map(([label, icon, fn]) => (
              <Pressable key={label} onPress={fn} accessibilityRole="button" style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
                <Ionicons name={icon} size={16} color={colors.gray[600]} />
                <Text style={{ fontSize: 14, color: colors.gray[900] }}>{label}</Text>
              </Pressable>
            ))}
            {!menu.quote.follow_up
              ? null
              : <Pressable onPress={() => setFollowUp(menu.quote, '')} style={{ paddingVertical: 9, paddingHorizontal: 10 }}><Text style={{ fontSize: 14, color: colors.gray[700] }}>Clear follow-up date</Text></Pressable>}
          </View>
        </Popover>
      )}
      <QuoteSheet open={editing !== undefined} todo={todo} quote={editing || null} onClose={() => setEditing(undefined)} onSaved={refresh} />
      <RequoteSheet todo={todo} quote={requote} onClose={() => setRequote(null)} onSaved={refresh} />
      {!!logging && (
        <LogContactSheet
          task={{ id: todo.id, title: todo.title, workflow: { ...(todo.workflow || {}), vendor: logging.quote.vendor_name } }}
          vendorId={logging.quote.vendor_id || undefined} channel={logging.channel} onClose={() => setLogging(null)} onSaved={refresh}
        />
      )}
    </View>
  );
}

const HEAD = [['Vendor', 140], ['What is quoted', 130], ['Amount', 130], ['Date', 64], ['Valid until', 76], ['Status', 92], ['Bank report', 64], ['Next step', 120], ['Follow-up', 76], ['Files', 110], ['', 28]];
