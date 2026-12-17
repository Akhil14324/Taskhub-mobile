import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, TextInput } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { useChat } from '../../context/ChatContext';
import { spacing, radius, BRAND } from '../../theme/theme';
import { glass } from '../../theme/glass';
import { formatDue, timeAgo } from '../../utils/dates';
import { paletteHex, paletteInk } from '../board/model';
import { Select, Button, Input } from '../departments/parts';
import { CONTACT_STATUSES, CONTACT_LABEL, CONTACT_COLOR } from '../../utils/workflow';
import { ContactButtons } from './fields';
import LogContactSheet from './LogContactSheet';
import VendorProfileSheet from './VendorProfileSheet';
import VendorEditor from './VendorEditor';
import VendorSettingsSheet from './VendorSettingsSheet';
import { useVendors } from './contact';

// The follow-up sections, in the order to work through them: [key, title, icon, colour, hint, folded].
const SECTIONS = [
  ['contact_now', 'Contact immediately', 'alert-circle', 'red', 'A missed commitment, or a vendor holding up critical or overdue work.'],
  ['yesterday', 'Yesterday\'s pending follow-ups', 'time', 'orange', 'Follow-ups that were due yesterday or earlier and did not happen.'],
  ['today', 'Contact today', 'call', 'orange', 'Follow-ups due today, unanswered vendors and work that will soon hold up others.'],
  ['awaiting', 'Awaiting vendor response', 'hourglass-outline', 'purple', 'Contacted; the vendor has not answered yet. A reminder comes when they stay quiet too long.'],
  ['scheduled', 'Scheduled follow-ups', 'calendar-outline', 'blue', 'A follow-up or meeting is planned for a later day.'],
  ['important_later', 'Important but not now', 'flag-outline', 'blue', 'Critical or high priority vendor work with time to spare.'],
  ['later', 'Later', 'file-tray-outline', 'grey', 'Nothing urgent.', true],
  ['settled', 'Confirmed or resolved', 'checkmark-circle-outline', 'green', 'The vendor has confirmed; the task finishes on its own (and after approval when it needs one).', true],
];
// The tiles across the top; each opens its list.
const TILES = [
  ['contact_now', 'Contact now', 'red'],
  ['yesterday', 'Yesterday\'s pending', 'orange'],
  ['today_followups', 'Follow-ups today', 'orange'],
  ['awaiting', 'Awaiting response', 'purple'],
  ['missed', 'Missed commitments', 'red'],
  ['blockers', 'Critical blockers', 'red'],
  ['meetings', 'Upcoming meetings', 'blue'],
  ['approvals', 'Pending approvals', 'green'],
];
const TILE_TITLE = Object.fromEntries(TILES.map(([k, t]) => [k, t]));
const PANEL_KEYS = new Set(['today_followups', 'missed', 'blockers', 'meetings', 'approvals']);
const PRIORITY = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low' };

function Tag({ label, color }) {
  return (
    <View style={{ paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.full, backgroundColor: paletteHex(color) }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: paletteInk(color) }}>{label}</Text>
    </View>
  );
}

/** One task to follow up: who to contact, why, how urgent, what it holds up, and the actions. */
function FollowRow({ item, onOpen, onVendor, onLog, phone }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const f = item.followup;
  const cat = SECTIONS.find(([k]) => k === f.category);
  const roles = item.roles || {};
  const whomTap = f.whom?.vendor_id || f.whom?.contractor_id;
  return (
    <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: 6, borderLeftWidth: 4, borderLeftColor: paletteHex(cat?.[3] || 'grey') }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Pressable onPress={() => whomTap && onVendor(whomTap)} disabled={!whomTap} accessibilityRole="button" accessibilityLabel={`Vendor profile of ${f.whom?.label}`}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.gray[900] }}>{f.whom?.label || 'Vendor not named'}</Text>
          </Pressable>
          <Pressable onPress={() => onOpen(item.id)} accessibilityRole="button" accessibilityLabel={`Open ${item.title}`}>
            <Text style={{ fontSize: 13, color: colors.gray[700], textDecorationLine: 'underline' }}>{item.title}</Text>
          </Pressable>
        </View>
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Show less' : 'Show why and what it affects'} style={{ padding: 4 }}>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.gray[500]} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <Tag label={f.urgency} color={cat?.[3] || 'grey'} />
        <Tag label={CONTACT_LABEL[f.status] || f.status_label} color={CONTACT_COLOR[f.status] || 'grey'} />
        {!!item.priority && item.priority <= 2 && <Tag label={PRIORITY[item.priority]} color={item.priority === 1 ? 'red' : 'orange'} />}
        {f.missed_by > 0 && <Tag label={`Missed by ${f.missed_by} day${f.missed_by === 1 ? '' : 's'}`} color="red" />}
        {f.affected.length > 0 && <Tag label={`Holds up ${f.affected.length}`} color="red" />}
        {!!f.follow_up && <Text style={{ fontSize: 12, color: colors.gray[600] }}>Follow up {formatDue(f.follow_up)}</Text>}
        {!!f.meeting?.date && <Text style={{ fontSize: 12, color: colors.gray[600] }}>Meeting {formatDue(f.meeting.date)}{f.meeting.time ? ` ${f.meeting.time}` : ''}</Text>}
      </View>
      <Text style={{ fontSize: 13, color: colors.gray[900] }}><Text style={{ fontWeight: '700' }}>Why: </Text>{f.why}</Text>
      {!!f.next_action && <Text style={{ fontSize: 13, color: colors.gray[800] }}><Text style={{ fontWeight: '700' }}>Next: </Text>{f.next_action}</Text>}
      {open && (
        <View style={{ gap: 6, paddingTop: 4 }}>
          {f.reasons.length > 1 && f.reasons.map((r, i) => <Text key={i} style={{ fontSize: 12, color: colors.gray[700] }}>· {r.text}</Text>)}
          <Text style={{ fontSize: 12, color: colors.gray[700] }}>
            Owner: {roles.owner?.name || 'nobody yet'} · Talks to the vendor: {roles.communicator?.name || 'the owner'}{roles.approver ? ` · Approves: ${roles.approver.name}` : ''}
          </Text>
          {(item.business_name || item.department_name) && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{[item.business_name, item.department_name].filter(Boolean).join(' › ')}</Text>}
          {!!f.whom?.contractor && <Text style={{ fontSize: 12, color: colors.gray[700] }}>Contractor: {f.whom.contractor}</Text>}
          {(f.pending || []).filter((p) => !p.done).length > 0 && (
            <Text style={{ fontSize: 12, color: colors.gray[700] }}>Pending from them: {f.pending.filter((p) => !p.done).map((p) => p.text).join(', ')}</Text>
          )}
          {f.affected.length > 0 && (
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gray[800] }}>Work it holds up</Text>
              {f.affected.map((d) => (
                <Pressable key={d.id} onPress={() => onOpen(d.id)} accessibilityRole="button" accessibilityLabel={`Open ${d.title}`}>
                  <Text style={{ fontSize: 12, color: colors.gray[700] }}>
                    · <Text style={{ textDecorationLine: 'underline' }}>{d.title}</Text>
                    {d.owner ? ` (${d.owner})` : ''}{d.priority <= 2 ? `, ${PRIORITY[d.priority]}` : ''}{d.due_date ? `, due ${formatDue(d.due_date)}` : ''}
                    {d.waits_for_more ? `, also waits for ${d.waits_for_more} more` : ''}
                  </Text>
                </Pressable>
              ))}
              {!!f.after && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{f.after}</Text>}
            </View>
          )}
        </View>
      )}
      <View style={{ flexDirection: phone ? 'column' : 'row', gap: 6, alignItems: phone ? 'stretch' : 'center', justifyContent: 'space-between' }}>
        <ContactButtons whom={f.whom} subject={item.title} small onLog={(ch) => onLog(item, ch)} />
        <Pressable onPress={() => onOpen(item.id)} accessibilityRole="button" accessibilityLabel={`Open the task ${item.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: phone ? 'flex-start' : 'auto' }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[700] }}>Open task</Text>
          <Ionicons name="open-outline" size={13} color={colors.gray[700]} />
        </Pressable>
      </View>
    </View>
  );
}

function SectionHead({ title, icon, color, count, hint, folded, onToggle }) {
  const colors = useColors();
  return (
    <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: !folded }} accessibilityLabel={`${title}, ${count}`} style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={icon} size={17} color={colors.gray[700]} />
        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{title}</Text>
        <Text style={{ fontSize: 13, color: colors.gray[500] }}>{count}</Text>
        <Ionicons name={folded ? 'chevron-down' : 'chevron-up'} size={14} color={colors.gray[500]} />
      </View>
      {!folded && <Text style={{ fontSize: 12, color: colors.gray[600] }}>{hint}</Text>}
    </Pressable>
  );
}

/** The company's vendor and contractor profiles (and ones not tied to a company). */
function VendorsTab({ businessId, onVendor }) {
  const colors = useColors();
  const { vendors, refresh } = useVendors();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => { refresh(); }, [refresh]);
  const list = vendors.filter((v) => !businessId || !v.business_id || v.business_id === businessId).filter((v) => !q.trim() || `${v.name} ${v.trade || ''} ${v.contact_name || ''} ${v.phone || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        <Input value={q} onChangeText={setQ} placeholder="Search vendors and contractors" accessibilityLabel="Search vendors" style={{ flexGrow: 1, minWidth: 200 }} />
        <Button label="New vendor" icon="add" tone="solid" onPress={() => setAdding(true)} />
      </View>
      {!list.length && <Text style={{ fontSize: 14, color: colors.gray[600] }}>{q ? 'No vendor matches.' : 'No vendors yet. Add one here or pick one in a task window.'}</Text>}
      {list.map((v) => (
        <Pressable key={v.id} onPress={() => onVendor(v.id)} accessibilityRole="button" accessibilityLabel={`Open ${v.name}`}
          style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gray[200], backgroundColor: hovered ? colors.gray[50] : colors.white })}>
          <Ionicons name={v.kind === 'contractor' ? 'construct-outline' : v.kind === 'consultant' ? 'school-outline' : 'business-outline'} size={20} color={colors.gray[600]} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: colors.gray[900] }}>{v.name}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: colors.gray[600] }}>
              {[v.trade, v.contact_name, v.phone, `${v.open_tasks || 0} open task${Number(v.open_tasks) === 1 ? '' : 's'}`, v.last_contacted_at ? `last contacted ${timeAgo(v.last_contacted_at)}` : 'never contacted'].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.gray[400]} />
        </Pressable>
      ))}
      <VendorEditor open={adding} businessId={businessId} onClose={() => setAdding(false)} onSaved={(v) => onVendor(v.id)} />
    </View>
  );
}

/**
 * Vendor follow-ups of one department (the Vendors view of the Departments screen; backend GET /api/vendors/centre
 * with `business_id` and `department_id`, or `department_id=none` for a business's tasks without a department). Vendors
 * never log in: the people inside follow them up. The server works out, for each open task with a vendor or contractor,
 * whom to contact, why, how urgent and what it holds up; this shows the next recommended action, number tiles that open
 * their list, the follow-up sections in order and the panels (missed commitments, critical blockers, meetings,
 * approvals), with Call / WhatsApp / Email / Log on every row. "Everyone" (all the department's vendor work the person
 * may see) or "Mine" is asked of the server; the other filters run here. The Vendors tab lists the company's profiles.
 * `focusTodoId`: a task to open (from a notification). `onOpen(id)` opens a task window.
 */
export default function VendorFollowups({ businessId, departmentId, departmentName, focusTodoId, onOpen, narrow }) {
  const colors = useColors();
  const desktop = !narrow;
  const phone = !!narrow;
  const { subscribe } = useChat();
  const [tab, setTab] = useState('followups');
  const [scope, setScope] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ person: 'all', status: 'all', q: '' });
  const [focus, setFocus] = useState(null);
  const [folded, setFolded] = useState(() => new Set(SECTIONS.filter((s) => s[5]).map((s) => s[0])));
  const [vendorId, setVendorId] = useState(null);
  const [logging, setLogging] = useState(null); // { task, channel }
  const [settings, setSettings] = useState(false);
  const place = `${businessId}:${departmentId ?? 'none'}`;

  const load = useCallback(() => {
    const params = { business_id: businessId, department_id: departmentId || 'none', scope };
    api.get('/vendors/centre', { params, __skipOops: true })
      .then((r) => { setData(r.data); setError(null); })
      .catch((e) => setError(e?.response?.data?.error || 'Could not load the vendor follow-ups'));
  }, [businessId, departmentId, scope]);
  useEffect(() => { setData(null); setFocus(null); load(); }, [load]);
  useEffect(() => { setFilters({ person: 'all', status: 'all', q: '' }); setTab('followups'); }, [place]);
  useEffect(() => {
    let timer;
    const again = () => { clearTimeout(timer); timer = setTimeout(load, 400); };
    const offs = [subscribe('todo:changed', again), subscribe('notification:new', again)];
    return () => { clearTimeout(timer); offs.forEach((off) => off?.()); };
  }, [subscribe, load]);
  useEffect(() => { if (focusTodoId) onOpen(Number(focusTodoId)); }, [focusTodoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = data?.items || [];
  const byId = useMemo(() => new Map(items.map((t) => [t.id, t])), [items]);
  const people = useMemo(() => {
    const m = new Map();
    for (const t of items) for (const r of [t.roles?.owner, t.roles?.communicator]) if (r?.id) m.set(r.id, r.name);
    return [...m.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))).map(([id, n]) => [String(id), n || 'Unnamed']);
  }, [items]);
  const pass = useCallback((t) => {
    if (!t) return false;
    if (filters.person !== 'all' && String(t.roles?.owner?.id) !== filters.person && String(t.roles?.communicator?.id) !== filters.person) return false;
    if (filters.status !== 'all' && t.followup.status !== filters.status) return false;
    const q = filters.q.trim().toLowerCase();
    if (q && !`${t.title} ${t.followup.whom?.label || ''} ${t.followup.why}`.toLowerCase().includes(q)) return false;
    return true;
  }, [filters]);
  const idsOf = (key) => {
    if (!data) return [];
    if (key === 'settled') return items.filter((t) => t.followup.category === 'settled').map((t) => t.id);
    return (PANEL_KEYS.has(key) ? data.panels[key] : data.sections[key]) || [];
  };
  const listOf = (key) => idsOf(key).map((id) => byId.get(id)).filter(pass);
  const set = (k) => (v) => setFilters((f) => ({ ...f, [k]: v }));
  const filtered = filters.person !== 'all' || filters.status !== 'all' || !!filters.q.trim();
  const next = data?.next ? byId.get(data.next.id) : null;
  const logFor = (task, channel) => setLogging({ task, channel: channel || undefined });
  const row = (t) => <FollowRow key={t.id} item={t} phone={phone} onOpen={onOpen} onVendor={setVendorId} onLog={logFor} />;

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {[['followups', 'Follow-ups', 'call-outline'], ['vendors', 'Vendors', 'business-outline']].map(([k, l, icon]) => {
          const on = tab === k;
          return (
            <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={l}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, backgroundColor: on ? colors.brand[50] : 'transparent', borderWidth: 1, borderColor: on ? BRAND : colors.gray[300] }}>
              <Ionicons name={icon} size={14} color={on ? BRAND : colors.gray[600]} />
              <Text style={{ fontSize: 13, fontWeight: on ? '700' : '500', color: colors.gray[900] }}>{l}</Text>
            </Pressable>
          );
        })}
        <View style={{ flex: 1 }} />
        {data?.may_manage_settings && (
          <Pressable onPress={() => setSettings(true)} accessibilityRole="button" accessibilityLabel="Vendor reminder settings" style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
            <Ionicons name="notifications-outline" size={16} color={colors.gray[600]} />
            {desktop && <Text style={{ fontSize: 13, color: colors.gray[700] }}>Reminders</Text>}
          </Pressable>
        )}
        <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Refresh the vendor follow-ups" style={({ hovered }) => ({ padding: 6, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[100] : 'transparent' })}>
          <Ionicons name="refresh" size={17} color={colors.gray[600]} />
        </Pressable>
      </View>

      {tab === 'vendors' ? <VendorsTab businessId={businessId} onVendor={setVendorId} /> : !data ? (error
        ? <Text style={{ color: colors.red[600] }}>{error}</Text>
        : <ActivityIndicator color={BRAND} style={{ marginTop: spacing.lg }} />) : (<>
        {next ? (
          <View {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: 6, borderLeftWidth: 4, borderLeftColor: BRAND }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: BRAND }}>NEXT RECOMMENDED ACTION</Text>
            <Text style={{ fontSize: 17, fontWeight: '600', color: colors.gray[900] }}>{data.next.text}</Text>
            <Text style={{ fontSize: 13, color: colors.gray[700] }}>{data.next.why}</Text>
            <Pressable onPress={() => onOpen(next.id)} accessibilityRole="button" accessibilityLabel={`Open ${next.title}`}>
              <Text style={{ fontSize: 13, color: colors.gray[700], textDecorationLine: 'underline' }}>{next.title}</Text>
            </Pressable>
            <ContactButtons whom={next.followup.whom} subject={next.title} onLog={(ch) => logFor(next, ch)} />
          </View>
        ) : (
          <Text style={{ fontSize: 14, color: colors.gray[600] }}>
            {items.length ? 'No vendor needs following up right now.' : `No task in ${departmentName || 'this department'} has a vendor or contractor yet. Open a task and pick one under "Vendor and follow-up".`}
          </Text>
        )}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {TILES.map(([k, label, color]) => {
            const n = listOf(k).length;
            const on = focus === k;
            return (
              <Pressable key={k} onPress={() => setFocus(on ? null : k)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}: ${n}`}
                style={({ hovered }) => ({ flexGrow: 1, flexBasis: desktop ? 120 : 72, padding: desktop ? 10 : 6, borderRadius: radius.lg, borderWidth: on ? 2 : 1, borderColor: on ? BRAND : colors.gray[200], backgroundColor: hovered ? colors.gray[50] : colors.white })}>
                <Text style={{ fontSize: desktop ? 20 : 17, fontWeight: '700', color: n ? (color === 'red' ? colors.red[600] : colors.gray[900]) : colors.gray[400] }}>{n}</Text>
                <Text numberOfLines={2} style={{ fontSize: desktop ? 12 : 11, color: colors.gray[600] }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
          <Select label="Whose follow-ups" value={scope} options={[['all', 'Everyone here'], ['mine', 'Mine']]} onChange={setScope} />
          {people.length > 0 && <Select label="Responsible" value={filters.person} options={[['all', 'Anyone responsible'], ...people]} onChange={set('person')} />}
          <Select label="Status" value={filters.status} options={[['all', 'Any status'], ...CONTACT_STATUSES.map(([k, l]) => [k, l])]} onChange={set('status')} />
          <TextInput value={filters.q} onChangeText={set('q')} placeholder="Search vendor, task, reason" placeholderTextColor={colors.gray[400]} accessibilityLabel="Search follow-ups"
            style={{ flexGrow: 1, minWidth: 160, height: 36, borderWidth: 1, borderColor: colors.gray[300], borderRadius: radius.md, paddingHorizontal: 8, fontSize: 13, color: colors.gray[900], outlineStyle: 'none' }} />
          {(filtered || focus) && <Button small label="Clear" icon="close" onPress={() => { setFilters({ person: 'all', status: 'all', q: '' }); setFocus(null); }} />}
        </View>

        {focus ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.gray[900] }}>{TILE_TITLE[focus] || SECTIONS.find(([k]) => k === focus)?.[1]}</Text>
            {listOf(focus).map(row)}
            {!listOf(focus).length && <Text style={{ fontSize: 13, color: colors.gray[600] }}>Nothing here{filtered ? ' with these filters' : ''}.</Text>}
          </View>
        ) : (
          <View style={{ flexDirection: desktop ? 'row' : 'column', gap: spacing.lg, alignItems: 'flex-start' }}>
            <View style={{ flex: desktop ? 2 : undefined, width: desktop ? undefined : '100%', gap: spacing.lg, minWidth: 0 }}>
              {SECTIONS.map(([key, title, icon, color, hint]) => {
                const list = listOf(key);
                if (!list.length && (key === 'later' || key === 'settled' || filtered)) return null;
                const isFolded = folded.has(key);
                return (
                  <View key={key} style={{ gap: spacing.sm }}>
                    <SectionHead title={title} icon={icon} color={color} count={list.length} hint={hint} folded={isFolded}
                      onToggle={() => setFolded((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; })} />
                    {!isFolded && list.map(row)}
                    {!isFolded && !list.length && <Text style={{ fontSize: 13, color: colors.gray[500] }}>Nothing here.</Text>}
                  </View>
                );
              })}
            </View>
            <View style={{ flex: desktop ? 1 : undefined, width: desktop ? undefined : '100%', gap: spacing.md, minWidth: 0 }}>
              {[
                ['missed', 'Missed commitments', 'alert-circle-outline', (t) => `${t.followup.whom?.label}: promised by ${formatDue(t.followup.committed_date).toLowerCase()}, ${t.followup.missed_by} day${t.followup.missed_by === 1 ? '' : 's'} late`],
                ['blockers', 'Critical blockers', 'git-branch-outline', (t) => `${t.followup.whom?.label} holds up ${t.followup.affected.map((d) => d.title).slice(0, 2).join(', ')}${t.followup.affected.length > 2 ? ` and ${t.followup.affected.length - 2} more` : ''}`],
                ['meetings', 'Upcoming meetings', 'people-outline', (t) => `${formatDue(t.followup.meeting.date)}${t.followup.meeting.time ? ` ${t.followup.meeting.time}` : ''}: ${t.followup.whom?.label}`],
                ['approvals', 'Pending approvals', 'checkmark-done-outline', (t) => `${t.title}${t.roles?.approver ? `, ${t.roles.approver.name} approves` : ''}`],
              ].map(([key, title, icon, line]) => {
                const list = listOf(key);
                return (
                  <View key={key} {...glass('card')} style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: spacing.md, gap: 6, borderWidth: 1, borderColor: colors.gray[200] }}>
                    <Pressable onPress={() => setFocus(key)} accessibilityRole="button" accessibilityLabel={`${title}: ${list.length}, show all`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name={icon} size={16} color={colors.gray[600]} />
                      <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.gray[900] }}>{title}</Text>
                      <Text style={{ fontSize: 13, color: colors.gray[500] }}>{list.length}</Text>
                    </Pressable>
                    {!list.length && <Text style={{ fontSize: 12, color: colors.gray[500] }}>None.</Text>}
                    {list.slice(0, 5).map((t) => (
                      <Pressable key={t.id} onPress={() => onOpen(t.id)} accessibilityRole="button" accessibilityLabel={line(t)}
                        style={({ hovered }) => ({ paddingVertical: 4, paddingHorizontal: 4, borderRadius: radius.sm, backgroundColor: hovered ? colors.gray[50] : 'transparent' })}>
                        <Text style={{ fontSize: 13, color: colors.gray[800] }}>{line(t)}</Text>
                        {key === 'blockers' && <Text numberOfLines={2} style={{ fontSize: 12, color: colors.gray[600] }}>{t.followup.why}</Text>}
                      </Pressable>
                    ))}
                    {list.length > 5 && (
                      <Pressable onPress={() => setFocus(key)} accessibilityRole="button" accessibilityLabel={`Show all ${title}`}>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.gray[700] }}>Show all {list.length}</Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </>)}

      <LogContactSheet task={logging?.task || null} channel={logging?.channel} onClose={() => setLogging(null)} onSaved={load} />
      {!!vendorId && <VendorProfileSheet vendorId={vendorId} onClose={() => { setVendorId(null); load(); }} onOpenTask={(id) => { setVendorId(null); onOpen(id); }} />}
      {settings && <VendorSettingsSheet onClose={() => setSettings(false)} onSaved={load} />}
    </View>
  );
}
