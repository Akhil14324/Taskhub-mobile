import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import api from '../../../api/client';
import { useColors } from '../../../context/ThemeContext';
import { spacing, radius, BRAND } from '../../../theme/theme';
import { showToast } from '../../../utils/events';
import Modal from '../../Modal';
import { Button, Input, Check } from '../parts';
import { Field, DateButton } from '../../vendors/fields';
import { QUOTE_STATUS } from './quoteModel';

const EMPTY = { vendor_name: '', title: '', amount_text: '', quote_date_text: '', valid_until: '', status: 'received', in_bank_report: false, next_step: '', follow_up: '', notes: '' };

/** Add a quote, or change one (POST /todos/:id/quotes, PUT /todos/:id/quotes/:qid). `quote` null = a new one. */
export default function QuoteSheet({ open, todo, quote, onClose, onSaved }) {
  const colors = useColors();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(quote ? {
      vendor_name: quote.vendor_name || '', title: quote.title || '', amount_text: quote.amount_text || '', quote_date_text: quote.quote_date_text || '',
      valid_until: quote.valid_until || '', status: quote.status, in_bank_report: !!quote.in_bank_report, next_step: quote.next_step || '',
      follow_up: quote.follow_up || '', notes: quote.notes || '',
    } : { ...EMPTY, title: '' });
  }, [open, quote]);
  const set = (k) => (v) => setF((cur) => ({ ...cur, [k]: v }));
  const ready = f.vendor_name.trim() && f.title.trim();
  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const body = {
        vendor_name: f.vendor_name, title: f.title, amount_text: f.amount_text, quote_date_text: f.quote_date_text, valid_until: f.valid_until || null,
        in_bank_report: f.in_bank_report, next_step: f.next_step, follow_up: f.follow_up || null, notes: f.notes,
        ...(quote ? {} : { status: f.status }),
      };
      const res = quote ? await api.put(`/todos/${todo.id}/quotes/${quote.id}`, body, { __skipOops: true }) : await api.post(`/todos/${todo.id}/quotes`, body, { __skipOops: true });
      showToast({ message: quote ? 'Quote saved' : 'Quote added', tone: 'success' });
      onSaved?.(res.data.quote);
      onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not save the quote', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={quote ? 'Edit quote' : 'Add a quote'} width={520}>
      <ScrollView style={{ maxHeight: 620 }} contentContainerStyle={{ gap: spacing.md, padding: spacing.md }} keyboardShouldPersistTaps="handled">
        <Field label="Vendor"><Input value={f.vendor_name} onChangeText={set('vendor_name')} placeholder="Who quoted" accessibilityLabel="Vendor" autoFocus={!quote} /></Field>
        <Field label="What is quoted"><Input value={f.title} onChangeText={set('title')} placeholder="e.g. Oxygen pipeline, 490 points" accessibilityLabel="What is quoted" /></Field>
        <Field label="Amount (write it as the quote says)"><Input value={f.amount_text} onChangeText={set('amount_text')} placeholder="e.g. Rs 34,02,483 incl GST" accessibilityLabel="Amount" /></Field>
        <View style={{ flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' }}>
          <Field label="Quote date" style={{ flex: 1, minWidth: 140 }}><Input value={f.quote_date_text} onChangeText={set('quote_date_text')} placeholder="e.g. 8 Oct" accessibilityLabel="Quote date" /></Field>
          <Field label="Valid until"><DateButton value={f.valid_until} onChange={set('valid_until')} label="Valid until" /></Field>
        </View>
        {!quote && (
          <Field label="Status">
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {['received', 'awaited'].map((k) => (
                <Pressable key={k} onPress={() => set('status')(k)} accessibilityRole="radio" accessibilityState={{ checked: f.status === k }}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: f.status === k ? BRAND : colors.gray[300], backgroundColor: f.status === k ? colors.brand[50] : 'transparent' }}>
                  <Text style={{ fontSize: 13, fontWeight: f.status === k ? '700' : '500', color: colors.gray[900] }}>{QUOTE_STATUS[k][0]}</Text>
                </Pressable>
              ))}
            </View>
          </Field>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Check on={f.in_bank_report} onPress={() => set('in_bank_report')(!f.in_bank_report)} label="In the bank report" />
          <Text style={{ fontSize: 14, color: colors.gray[800] }}>In the bank report</Text>
        </View>
        <Field label="Next step"><Input value={f.next_step} onChangeText={set('next_step')} placeholder="e.g. Ask to renew with the cable list" accessibilityLabel="Next step" /></Field>
        <Field label="Follow up on"><DateButton value={f.follow_up} onChange={set('follow_up')} label="Follow up on" /></Field>
        <Field label="Notes"><Input value={f.notes} onChangeText={set('notes')} multiline style={{ minHeight: 56 }} accessibilityLabel="Notes" /></Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label={quote ? 'Save' : 'Add quote'} onPress={save} disabled={!ready || busy} />
        </View>
      </ScrollView>
    </Modal>
  );
}

/** Ask the vendor for a new quote: back to Awaited, with the day to follow up (POST .../requote). */
export function RequoteSheet({ todo, quote, onClose, onSaved }) {
  const colors = useColors();
  const [followUp, setFollowUp] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!quote) return null;
  const save = async () => {
    setBusy(true);
    try {
      await api.post(`/todos/${todo.id}/quotes/${quote.id}/requote`, { follow_up: followUp || null, note }, { __skipOops: true });
      showToast({ message: `Asked ${quote.vendor_name} for a new quote`, tone: 'success' });
      onSaved?.(); onClose();
    } catch (e) {
      showToast({ message: e?.response?.data?.error || 'Could not ask for a new quote', tone: 'error' });
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Ask for a new quote" width={440}>
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Text style={{ fontSize: 13, color: colors.gray[700] }}>{quote.vendor_name} · {quote.title} goes back to Awaited and shows in the vendor history, so the follow-up is not forgotten.</Text>
        <Field label="Follow up on"><DateButton value={followUp} onChange={setFollowUp} label="Follow up on" /></Field>
        <Field label="What to ask for (optional)"><Input value={note} onChangeText={setNote} multiline style={{ minHeight: 56 }} placeholder="e.g. Revised rate for the 490-point plan" accessibilityLabel="What to ask for" /></Field>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <Button label="Cancel" onPress={onClose} disabled={busy} />
          <Button tone="solid" label="Ask for a new quote" onPress={save} disabled={busy} />
        </View>
      </View>
    </Modal>
  );
}
