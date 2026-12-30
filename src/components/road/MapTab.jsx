import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import api from '../../api/client';
import { useColors } from '../../context/ThemeContext';
import { spacing, BRAND } from '../../theme/theme';
import { Button, Card, Input } from '../departments/parts';
import { showToast } from '../../utils/events';
import ConnectionsTab from './ConnectionsTab';
import TaskCard, { More } from './TaskCard';
import { nameOf } from './status';

/** Dependencies that look missing. Nothing changes until a person who leads the work approves one. */
function Suggestions({ programmeId, stamp, may, onOpen, onChanged }) {
  const colors = useColors();
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => api.get(`/programmes/${programmeId}/suggestions`, { __skipOops: true }).then((r) => setRows(r.data.suggestions || [])).catch(() => setRows([])), [programmeId]);
  useEffect(() => { load(); }, [load, stamp]);
  const decide = async (s, approve) => {
    setBusy(true);
    try {
      await api.post(`/programmes/${programmeId}/suggestions`, { pred_id: s.pred_id, succ_id: s.succ_id, approve }, { __skipOops: true });
      showToast({ message: approve ? 'Dependency added. Dates are being worked out again.' : 'Rejected. It will not be proposed again.' });
      await load(); if (approve) onChanged?.();
    } catch (e) { showToast({ message: e?.response?.data?.error || 'That did not work', tone: 'error' }); }
    finally { setBusy(false); }
  };
  if (!rows.length) return null;
  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Dependencies for approval ({rows.length})</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.gray[500]} />
      </Pressable>
      {open && rows.map((s) => (
        <View key={`${s.pred_id}:${s.succ_id}`} style={{ gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.gray[100] }}>
          <Text onPress={() => onOpen(s.pred_id)} style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{s.pred.name}</Text>
          <Text style={{ fontSize: 12, color: colors.gray[500] }}>↓ should finish before</Text>
          <Text onPress={() => onOpen(s.succ_id)} style={{ fontSize: 13, color: colors.gray[900], fontWeight: '600' }}>{s.succ.name}</Text>
          <Text style={{ fontSize: 12, color: colors.gray[600] }}>{s.reason}{s.drop ? `. Approving also removes the wait for "${s.drop.name}".` : '.'}</Text>
          {may && <View style={{ flexDirection: 'row', gap: 8 }}><Button small tone="solid" label="Approve" disabled={busy} onPress={() => decide(s, true)} /><Button small label="Reject" disabled={busy} onPress={() => decide(s, false)} /></View>}
        </View>
      ))}
      {open && !may && <Text style={{ fontSize: 12, color: colors.gray[500] }}>Leadership or a department editor approves these.</Text>}
    </Card>
  );
}

function Column({ title, items, byId, onOpen, empty, stacked }) {
  const colors = useColors();
  return (
    <View style={{ width: stacked ? '100%' : 290, gap: 6 }}>
      <Text style={{ fontSize: 12, fontWeight: '800', color: colors.gray[600] }}>{title} ({items.length})</Text>
      <More items={items} first={8} empty={empty} render={(a) => <TaskCard key={a.id} a={a} byId={byId} onOpen={onOpen} />} />
    </View>
  );
}

/** Follow one task: what comes before it on the left, what comes after on the right, joined by arrows, across departments. */
function Follow({ acts, links, byId, onOpen }) {
  const colors = useColors();
  const [q, setQ] = useState('');
  const [id, setId] = useState(null);
  const stacked = useWindowDimensions().width < 1000; // top to bottom where three columns would not fit
  const first = useMemo(() => acts.find((a) => a.is_critical && a.can_work) || acts.find((a) => a.can_work), [acts]);
  const a = byId.get(id) || first;
  const hits = q.trim() ? acts.filter((x) => `${x.code || ''} ${x.name}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];
  const side = (from, to) => (a ? links.filter((l) => l[from] === a.id).map((l) => byId.get(l[to])).filter(Boolean) : []);
  return (
    <Card>
      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.gray[900] }}>Follow a task</Text>
      <Input value={q} onChangeText={setQ} placeholder="Search a code or a name" />
      {hits.map((h) => <Text key={h.id} onPress={() => { setId(h.id); setQ(''); }} style={{ fontSize: 13, color: BRAND, paddingVertical: 4 }}>{nameOf(h)}</Text>)}
      {!!a && (() => {
        const arrow = <Ionicons name={stacked ? 'arrow-down' : 'arrow-forward'} size={20} color={colors.gray[400]} style={stacked ? { alignSelf: 'center' } : { marginTop: 40 }} />;
        const chain = (
          <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 6, alignItems: stacked ? 'stretch' : 'flex-start' }}>
            <Column stacked={stacked} title="Before" items={side('succ', 'pred')} byId={byId} onOpen={setId} empty="Nothing comes before it." />
            {arrow}
            <View style={{ width: stacked ? '100%' : 290, gap: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: colors.gray[600] }}>This task</Text>
              <TaskCard key={a.id} a={a} byId={byId} onOpen={onOpen} note={a.impact} />
            </View>
            {arrow}
            <Column stacked={stacked} title="After" items={side('pred', 'succ')} byId={byId} onOpen={setId} empty="Nothing waits for it." />
          </View>
        );
        return stacked ? chain : <ScrollView horizontal>{chain}</ScrollView>;
      })()}
      <Text style={{ fontSize: 12, color: colors.gray[500] }}>Tap a card before or after to move along the chain; tap this task to open it.</Text>
    </Card>
  );
}

/** Dependency map: follow one task through the chain, then the whole build as connected work blocks. */
export default function MapTab(props) {
  const { programmeId, board, may, onOpen, onChanged } = props;
  return (
    <View style={{ gap: spacing.md }}>
      <Suggestions programmeId={programmeId} stamp={board} may={may} onOpen={onOpen} onChanged={onChanged} />
      <Follow acts={props.acts} links={props.links} byId={props.byId} onOpen={onOpen} />
      <ConnectionsTab {...props} />
    </View>
  );
}
