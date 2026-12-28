import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useChat } from '../../context/ChatContext';
import { spacing, radius } from '../../theme/theme';
import { formatDue, todayYmd, timeAgo } from '../../utils/dates';
import { showToast } from '../../utils/events';
import useDirectory from '../../hooks/useDirectory';
import { paletteHex, paletteInk } from '../board/model';
import { Select, Check } from '../departments/parts';
import { readiness, blockedWhy, waitingFor, followUpDue, CONTACT_LABEL, CONTACT_COLOR } from '../../utils/workflow';
import VendorPicker from '../vendors/VendorPicker';
import LogContactSheet from '../vendors/LogContactSheet';
import { Field, DateButton, StatusChips, ContactButtons, channelText } from '../vendors/fields';
import { CHANNEL_ICON, PENDING_KINDS, useVendors } from '../vendors/contact';

/** A text box that saves when it loses focus (or on Enter), only when the text changed. */
function SaveInput({ value, onSave, placeholder, label, disabled, multiline, style }) {
  const colors = useColors();
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  const commit = () => { if ((text || '').trim() !== (value || '')) onSave(text.trim()); };
  return (
    <TextInput
      value={text} onChangeText={setText} onBlur={commit} onSubmitEditing={multiline ? undefined : commit} editable={!disabled}
      placeholder={placeholder} placeholderTextColor={colors.gray[400]} accessibilityLabel={label} multiline={multiline}
      style={[{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: 8, paddingVertical: 6, fontSize: 13, color: colors.gray[900], outlineStyle: 'none', minHeight: 34 }, style]}
    />
  );
}

/**
 * "Vendor and follow-up" in a task window (backend migrations 104, 106): whether it can go ahead (Blocked with why and
 * who, or Ready to start); the roles (internal owner, vendor and contractor profiles, who talks to them, who approves);
 * Call / WhatsApp / Email and Log; the communication status (separate from the task's own status), last response,
 * committed date, next follow-up, meeting, pending drawings / quotations, next action, coordination partners, and the
 * history of every logged contact. Fields save on their own through PUT /todos/:id/workflow; a logged contact goes
 * through POST /todos/:id/communications. Naming an approver other than the owner makes the task need approval.
 */
export default function WorkflowPanel({ todoId }) {
  const colors = useColors();
  const { subscribe } = useChat();
  const { people } = useDirectory();
  const [todo, setTodo] = useState(null);
  const [partner, setPartner] = useState('');
  const [expanded, setExpanded] = useState(null); // null: open when something is filled in
  const [history, setHistory] = useState([]);
  const [logging, setLogging] = useState(null); // channel to log, or '' for the window without one
  const [showAll, setShowAll] = useState(false);
  const { vendors } = useVendors();
  const real = Number.isInteger(todoId);
  const today = todayYmd();

  const load = useCallback(() => {
    if (!real) return;
    api.get(`/todos/${todoId}`, { __skipOops: true }).then((r) => setTodo(r.data?.todo || null)).catch(() => setTodo(null));
    api.get(`/todos/${todoId}/communications`, { __skipOops: true }).then((r) => setHistory(r.data?.communications || [])).catch(() => setHistory([]));
  }, [todoId, real]);
  useEffect(() => { setTodo(null); load(); }, [load]);
  useEffect(() => subscribe('todo:changed', (e) => { if (Number(e?.todoId) === todoId) load(); }), [subscribe, todoId, load]);

  if (!todo || todo.id !== todoId) return <Text style={{ fontSize: 14, color: colors.gray[400] }}>—</Text>;
  const w = todo.workflow || {};
  // The server decides (PUT /workflow answers 403); people on the task or who may edit it get the boxes.
  const may = !!todo.permissions?.can_edit || !!todo.is_member;

  const save = async (patch) => {
    const before = todo;
    setTodo({ ...todo, workflow: { ...w, ...patch } });
    try {
      const res = await api.put(`/todos/${todoId}/workflow`, patch, { __skipOops: true });
      setTodo((cur) => cur && { ...cur, workflow: res.data.workflow });
    } catch (e) {
      setTodo(before);
      showToast({ message: e?.response?.data?.error || 'Could not save', tone: 'error' });
    }
  };
  const partners = w.partners || [];
  const setPartners = (next) => save({ partners: next });
  const peopleOptions = (none) => [['', none], ...people.map((p) => [String(p.id), p.name])];

  const state = readiness(todo);
  const open = waitingFor(todo);
  const followDue = followUpDue(w, today);
  const isOpen = expanded ?? !!todo.workflow;
  const summary = [w.vendor || w.contact_name, w.contact_status ? CONTACT_LABEL[w.contact_status] : null, w.next_action ? `Next: ${w.next_action}` : null].filter(Boolean).join(' · ');
  const vendor = vendors.find((v) => v.id === Number(w.vendor_id)) || null;
  const contractor = vendors.find((v) => v.id === Number(w.contractor_id)) || null;
  // Whom the buttons reach: the person typed on the task first, then the vendor's own details, then the contractor's.
  const whom = {
    person: w.contact_name || vendor?.contact_name || contractor?.contact_name || '',
    phone: w.contact_phone || vendor?.phone || contractor?.phone || '',
    whatsapp: vendor?.whatsapp || '',
    email: w.contact_email || vendor?.email || contractor?.email || '',
  };
  whom.label = [whom.person, w.vendor || vendor?.name].filter(Boolean).join(' at ') || 'the vendor';
  const pending = w.pending || [];
  const shownHistory = showAll ? history : history.slice(0, 3);
  const committedMissed = !!w.committed_date && w.committed_date < today && !todo.is_done;

  return (
    <View style={{ gap: spacing.sm, flex: 1, minWidth: 0 }}>
      <Pressable
        onPress={() => setExpanded(!isOpen)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel="Follow-up"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <Ionicons name="call-outline" size={15} color={colors.gray[500]} />
        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray[700] }}>Follow-up</Text>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: followDue ? colors.red[600] : colors.gray[500] }}>{isOpen ? '' : summary || (may ? 'Add the contact, vendor and follow-up' : '')}</Text>
        <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={15} color={colors.gray[500]} />
      </Pressable>
      {may && (
        <Pressable
          onPress={() => setLogging('')} accessibilityRole="button"
          style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gray[200] }}
        >
          <Ionicons name="call-outline" size={14} color={colors.gray[700]} />
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray[700] }}>Log a call or message</Text>
        </Pressable>
      )}
      {state === 'blocked' && (
        <View style={{ borderRadius: radius.md, padding: 8, backgroundColor: paletteHex('red'), gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: paletteInk('red') }}>Blocked</Text>
          <Text style={{ fontSize: 12, color: paletteInk('red') }}>{blockedWhy(todo)}</Text>
          {open.length > 1 && open.map((d) => <Text key={d.id} style={{ fontSize: 12, color: paletteInk('red') }}>· {d.title}{d.assignee_name ? ` (${d.assignee_name})` : ''}</Text>)}
        </View>
      )}
      {state === 'ready' && (
        <View style={{ borderRadius: radius.md, padding: 8, backgroundColor: paletteHex('green') }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: paletteInk('green') }}>Ready to start: everything it waited for is done</Text>
        </View>
      )}
      {(todo.downstream_count || 0) > 0 && !todo.is_done && (
        <Text style={{ fontSize: 12, color: colors.gray[700] }}>{todo.downstream_count} task{todo.downstream_count === 1 ? '' : 's'} wait for this one.</Text>
      )}

      {isOpen && (<>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        <Field label="Internal owner" style={{ minWidth: 120 }}>
          <Text style={{ fontSize: 13, color: colors.gray[900], paddingVertical: 7 }}>{todo.assignee_name || todo.created_by_name || 'Nobody yet'}</Text>
        </Field>
        <Field label="Vendor" style={{ flexGrow: 1, flexBasis: 180 }}>
          <VendorPicker label="Vendor" kind="vendor" value={w.vendor_id} fallback={w.vendor} businessId={todo.business_id} disabled={!may}
            onChange={(v) => save(v ? { vendor_id: v.id } : { vendor_id: null, vendor: '' })} />
        </Field>
        <Field label="Contractor" style={{ flexGrow: 1, flexBasis: 180 }}>
          <VendorPicker label="Contractor" kind="contractor" value={w.contractor_id} businessId={todo.business_id} disabled={!may}
            onChange={(v) => save({ contractor_id: v ? v.id : null })} />
        </Field>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        <Field label="Talks to the vendor">
          <Select label="Talks to the vendor" value={w.coordinator_id ? String(w.coordinator_id) : ''} options={peopleOptions('The owner')} onChange={(v) => save({ coordinator_id: v ? Number(v) : null })} disabled={!may} />
        </Field>
        <Field label="Approves the work">
          <Select label="Approves the work" value={w.approver_id ? String(w.approver_id) : ''} options={peopleOptions('No approval needed')} onChange={(v) => save({ approver_id: v ? Number(v) : null })} disabled={!may} />
        </Field>
      </View>
      {!!w.approver_id && Number(w.approver_id) !== todo.assignee_id && (
        <Text style={{ fontSize: 12, color: colors.gray[600] }}>Finished only when the approver approves it; the tasks waiting for it start after that.</Text>
      )}
      <Field label="Person to contact">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <SaveInput style={{ flexGrow: 1, flexBasis: 140 }} value={w.contact_name} onSave={(v) => save({ contact_name: v })} placeholder={vendor?.contact_name || 'Name'} label="Contact name" disabled={!may} />
          <SaveInput style={{ flexGrow: 1, flexBasis: 120 }} value={w.contact_phone} onSave={(v) => save({ contact_phone: v })} placeholder={vendor?.phone || 'Phone'} label="Contact phone" disabled={!may} />
          <SaveInput style={{ flexGrow: 1, flexBasis: 160 }} value={w.contact_email} onSave={(v) => save({ contact_email: v })} placeholder={vendor?.email || 'Email'} label="Contact email" disabled={!may} />
        </View>
      </Field>
      <ContactButtons whom={whom} subject={todo.title} onLog={may ? (channel) => setLogging(channel || '') : undefined} />
      <Field label="Communication status (the task's own status is separate)">
        <StatusChips value={w.contact_status} onChange={(v) => save({ contact_status: v })} disabled={!may} />
      </Field>
      {!!w.last_response && (
        <View style={{ borderLeftWidth: 3, borderLeftColor: paletteHex(CONTACT_COLOR[w.contact_status] || 'grey'), paddingLeft: 8 }}>
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>Last response{w.last_contact ? `, ${formatDue(w.last_contact)}` : ''}</Text>
          <Text style={{ fontSize: 13, color: colors.gray[900] }}>{w.last_response}</Text>
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        <Field label="Last contacted"><DateButton value={w.last_contact} onChange={(v) => save({ last_contact: v })} label="Last contacted" disabled={!may} /></Field>
        <Field label={followDue ? 'Next follow-up (due)' : 'Next follow-up'}><DateButton value={w.follow_up} onChange={(v) => save({ follow_up: v })} label="Next follow-up" disabled={!may} warn={followDue} /></Field>
        <Field label={committedMissed ? 'They committed to (missed)' : 'They committed to'}><DateButton value={w.committed_date} onChange={(v) => save({ committed_date: v })} label="Committed completion date" disabled={!may} warn={committedMissed} /></Field>
        <Field label="Meeting">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <DateButton value={w.meeting_date} onChange={(v) => save({ meeting_date: v })} label="Meeting day" disabled={!may} />
            {!!w.meeting_date && <SaveInput style={{ width: 64 }} value={w.meeting_time} onSave={(v) => save({ meeting_time: v })} placeholder="10:30" label="Meeting time" disabled={!may} />}
          </View>
        </Field>
      </View>
      <Field label="Pending from them">
        {pending.map((p, i) => (
          <View key={`${p.text}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Check on={p.done} onPress={() => may && save({ pending: pending.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} label={`${p.done ? 'Not received' : 'Received'}: ${p.text}`} />
            <Text style={{ flex: 1, fontSize: 13, color: colors.gray[900], textDecorationLine: p.done ? 'line-through' : 'none' }}>{PENDING_KINDS.find(([k]) => k === p.kind)?.[1] || 'Other'}: {p.text}</Text>
            {may && (
              <Pressable onPress={() => save({ pending: pending.filter((_, j) => j !== i) })} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Remove ${p.text}`}>
                <Ionicons name="close" size={16} color={colors.gray[500]} />
              </Pressable>
            )}
          </View>
        ))}
        {may && (
          <SaveInput value="" onSave={(v) => { if (!v) return; const m = v.match(/^(drawing|quotation|document)s?\s*[:-]\s*(.+)$/i); save({ pending: [...pending, { text: m ? m[2] : v, kind: m ? m[1].toLowerCase() : 'other', done: false }] }); }}
            placeholder="Add, e.g. Drawing: sprinkler layout (Enter)" label="Add a pending requirement" />
        )}
      </Field>
      <Field label="Next action">
        <SaveInput value={w.next_action} onSave={(v) => save({ next_action: v })} placeholder="What happens next, e.g. Send the drawings to the civil contractor" label="Next action" disabled={!may} multiline />
      </Field>
      <Field label="Coordination partners">
        {partners.map((p, i) => (
          <View key={`${p.name}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Check on={p.done} onPress={() => may && setPartners(partners.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} label={`${p.done ? 'Not done' : 'Communication done'} with ${p.name}`} />
            <Text style={{ flex: 1, fontSize: 13, color: colors.gray[900], textDecorationLine: p.done ? 'line-through' : 'none' }}>{p.name}{p.role ? ` · ${p.role}` : ''}</Text>
            {may && (
              <Pressable onPress={() => setPartners(partners.filter((_, j) => j !== i))} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
                <Ionicons name="close" size={16} color={colors.gray[500]} />
              </Pressable>
            )}
          </View>
        ))}
        {may && (
          <TextInput
            value={partner} onChangeText={setPartner}
            onSubmitEditing={() => { const [name, role] = partner.split(/\s*[-–:]\s*/); if (name?.trim()) { setPartners([...partners, { name: name.trim(), role: (role || '').trim(), done: false }]); setPartner(''); } }}
            placeholder="Add a partner, e.g. ABC Builders - civil contractor (Enter)" placeholderTextColor={colors.gray[400]} accessibilityLabel="Add a coordination partner"
            style={{ borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: 8, paddingVertical: 6, fontSize: 13, color: colors.gray[900], outlineStyle: 'none' }}
          />
        )}
      </Field>
      <Field label={history.length ? `Communication history (${history.length})` : 'Communication history'}>
        {!history.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Nothing logged yet. After a call or message, press Log and write what was said.</Text>}
        {shownHistory.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', gap: 8, paddingVertical: 4 }}>
            <Ionicons name={CHANNEL_ICON[c.channel] || 'create-outline'} size={15} color={colors.gray[500]} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={{ fontSize: 12, color: colors.gray[600] }}>
                {channelText(c.channel)} by {c.created_by_name || 'someone'}, {timeAgo(c.created_at)}{c.status_after ? ` · ${CONTACT_LABEL[c.status_after] || c.status_after}` : ''}
              </Text>
              {!!c.notes && <Text style={{ fontSize: 13, color: colors.gray[900] }}>{c.notes}</Text>}
              {!!c.response && <Text style={{ fontSize: 13, color: colors.gray[700] }}>They said: {c.response}</Text>}
              {(!!c.committed_date || !!c.follow_up) && (
                <Text style={{ fontSize: 12, color: colors.gray[600] }}>{[c.committed_date && `Committed to ${formatDue(c.committed_date)}`, c.follow_up && `Follow up ${formatDue(c.follow_up)}`].filter(Boolean).join(' · ')}</Text>
              )}
              {(c.files || []).map((f) => (
                <Pressable key={f.id} onPress={() => typeof window !== 'undefined' && window.open(f.url, '_blank', 'noopener')} accessibilityRole="link" accessibilityLabel={`Open ${f.filename}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name={/pdf/.test(f.mime || '') ? 'document-outline' : 'image-outline'} size={13} color={colors.gray[600]} />
                  <Text style={{ fontSize: 12, color: colors.gray[700], textDecorationLine: 'underline' }}>{f.filename}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        {history.length > 3 && (
          <Pressable onPress={() => setShowAll(!showAll)} accessibilityRole="button" accessibilityLabel={showAll ? 'Show fewer' : 'Show all communication'}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[700] }}>{showAll ? 'Show fewer' : `Show all ${history.length}`}</Text>
          </Pressable>
        )}
      </Field>
      </>)}
      <LogContactSheet task={logging !== null ? todo : null} channel={logging || undefined} onClose={() => setLogging(null)} onSaved={load} />
    </View>
  );
}
