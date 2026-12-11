import { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api/client';
import { useColors } from '../context/ThemeContext';
import { spacing, radius, fontSize } from '../theme/theme';
import { glass } from '../theme/glass';
import AnimatedPressable from '../components/AnimatedPressable';
import BackTitle from '../components/BackTitle';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import { SkeletonList } from '../components/Skeleton';
import { Avatar, Chip, EmptyHero } from '../components/kit';
import { PickerSheet } from '../components/todos/Pickers';
import { PoolTaskSheet, ScheduleSheet, InternSheet, PRIORITIES, whenText } from '../components/pool/PoolSheets';
import useDirectory from '../hooks/useDirectory';
import useIsDesktop from '../hooks/useBreakpoint';
import { showToast, confirmDialog } from '../utils/events';
import { firstName } from '../utils/names';

const TABS = [{ key: 'backlog', label: 'Backlog' }, { key: 'interns', label: 'Interns' }, { key: 'scheduled', label: 'Scheduled' }];
const SIZE_LABEL = { small: 'Small', medium: 'Medium', large: 'Large' };
const OUTCOME = {
  done: { label: 'Finished', tone: 'green' },
  open: { label: 'In progress', tone: 'gray' },
  handed_back: { label: 'Handed back', tone: 'red' },
  removed: { label: 'Removed', tone: 'gray' },
};
const METHOD = { ai: 'by the AI', rules: 'by the rules', hand: 'by hand' };

const first = (name) => firstName(name || '');

/**
 * Task pool: a backlog of work nobody owns yet, kept in a pool that tops interns up to their target number of open
 * tasks (the AI chooses who gets what), and tasks scheduled to appear on a person's board at a set time.
 */
export default function TaskPoolScreen() {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const desktop = useIsDesktop();
  const { people: directory } = useDirectory();
  const [tab, setTab] = useState('backlog');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [denied, setDenied] = useState(false); // 401/403: the person may not see this, so retrying is pointless
  const [tree, setTree] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(null);
  const [taskSheet, setTaskSheet] = useState(null); // { initial, review? } | {}
  const [scheduleSheet, setScheduleSheet] = useState(null);
  const [internSheet, setInternSheet] = useState(null); // pool person
  const [pickIntern, setPickIntern] = useState(false);
  const [giveTo, setGiveTo] = useState(null); // backlog task being handed to someone by hand

  const load = useCallback(async () => {
    try {
      const res = await api.get('/pool', { __skipOops: true });
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load'); setDenied([401, 403].includes(err.response?.status));
    }
  }, []);
  useFocusEffect(useCallback(() => {
    load();
    api.get('/org/tree', { __skipOops: true }).then((r) => setTree(r.data?.businesses || [])).catch(() => {});
  }, [load]));

  const act = async (key, fn, doneMessage) => {
    setBusy(key);
    try {
      const res = await fn();
      if (doneMessage) showToast({ message: typeof doneMessage === 'function' ? doneMessage(res) : doneMessage, tone: 'success' });
      await load();
      return res;
    } catch (err) {
      showToast({ message: err.response?.data?.error || 'That did not work', tone: 'error' });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const setSettings = (patch) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
    return act('settings', () => api.put('/pool/settings', patch));
  };

  const run = async (dry) => {
    const res = await act(dry ? 'preview' : 'run', () => api.post('/pool/run', { dry_run: dry }), (r) => {
      const d = r.data;
      if (dry) return null;
      if (d.skipped) return 'The pool is switched off';
      if (!d.people_below_target) return 'Everyone is at their target';
      if (!d.waiting) return 'The backlog is empty';
      return d.assigned ? `Handed out ${d.assigned} task${d.assigned === 1 ? '' : 's'}` : d.proposed ? `${d.proposed} ready for your OK` : 'Nothing fitted';
    });
    if (dry && res) setPreview(res.data);
  };

  const people = data?.people || [];
  const internIds = new Set(people.map((p) => p.user_id));
  const proposed = (data?.tasks || []).filter((t) => t.status === 'proposed');
  const waiting = (data?.tasks || []).filter((t) => t.status === 'waiting' || t.status === 'claimed');
  const handed = (data?.tasks || []).filter((t) => t.status === 'assigned');
  const upcoming = (data?.scheduled || []).filter((s) => s.status === 'scheduled' || s.status === 'releasing');
  const past = (data?.scheduled || []).filter((s) => s.status === 'released' || s.status === 'failed');
  const record = data?.record;

  const meta = (t) => [
    SIZE_LABEL[t.size], PRIORITIES.find((p) => p.key === t.priority)?.label, t.business_name,
    t.due_date ? `due ${t.due_date}` : t.due_in_days != null ? `due ${t.due_in_days}d after` : null,
  ].filter(Boolean).join(' · ');

  const renderTask = (t) => (
    <View key={t.id} {...glass('card')} style={styles.card}>
      <Text style={styles.name}>{t.title}</Text>
      <Text style={styles.meta}>{meta(t)}{t.skills ? ` · ${t.skills}` : ''}</Text>
      {!!t.last_error && <Text style={styles.err}>Could not hand out: {t.last_error}{t.fail_count >= 3 ? ' (stopped trying; edit it to try again)' : ''}</Text>}
      <View style={styles.btns}>
        <AnimatedPressable style={styles.small} onPress={() => setGiveTo(t)}><Text style={styles.smallText}>Give to...</Text></AnimatedPressable>
        <AnimatedPressable style={styles.small} onPress={() => setTaskSheet({ initial: t })}><Text style={styles.smallText}>Edit</Text></AnimatedPressable>
        <AnimatedPressable style={styles.small} onPress={async () => {
          if (await confirmDialog({ title: 'Remove from the backlog?', confirmLabel: 'Remove', destructive: true })) act(`del${t.id}`, () => api.delete(`/pool/tasks/${t.id}`));
        }}><Ionicons name="trash-outline" size={15} color={colors.red[600]} /></AnimatedPressable>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: desktop ? spacing.lg : insets.top }]}>
      <View style={styles.header}>
        <BackTitle title="Task pool" style={styles.title} />
        <Text style={styles.subtitle}>Keep your interns busy without assigning one by one, and schedule work for later</Text>
        <View style={styles.tabs}>
          {TABS.map((t) => <Chip key={t.key} small label={t.label} active={tab === t.key} onPress={() => setTab(t.key)} />)}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: 110 + insets.bottom }}
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        {!data && !error && <SkeletonList count={4} type="notification" />}
        {!!error && <EmptyHero icon="lock-closed" title={denied ? "Not available" : "Could not load"} message={error} onRetry={denied ? undefined : load} />}

        {!!data && tab === 'backlog' && (
          <>
            <View {...glass('card')} style={styles.card}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>Keep interns topped up</Text>
                  <Text style={styles.meta}>
                    {data.settings.enabled ? 'On. Every 10 minutes it checks who has fewer open tasks than their target and hands out backlog tasks.' : 'Off. Nothing is handed out until you switch it on.'}
                  </Text>
                </View>
                <Switch value={!!data.settings.enabled} onValueChange={(v) => setSettings({ enabled: v })} trackColor={{ true: colors.brand[600], false: colors.gray[300] }} />
              </View>
              <Text style={styles.label}>When it picks someone</Text>
              <View style={styles.chips}>
                <Chip small label="Ask me first" active={data.settings.mode === 'review'} onPress={() => setSettings({ mode: 'review' })} />
                <Chip small label="Hand out automatically" active={data.settings.mode === 'auto'} onPress={() => setSettings({ mode: 'auto' })} />
              </View>
              <View style={[styles.row, { marginTop: spacing.md, gap: 8 }]}>
                <Ionicons name={data.ai ? 'sparkles' : 'git-compare-outline'} size={16} color={data.ai ? colors.brand[600] : colors.gray[500]} />
                <Text style={[styles.meta, { flex: 1, marginTop: 0 }]}>
                  {data.ai ? 'AI chooses who gets what, from the skills, workload and recent work of each person.' : 'No OpenAI key on the server, so simple rules choose (skills match, then lightest workload).'}
                </Text>
              </View>
              <View style={styles.btns}>
                <AnimatedPressable style={styles.small} disabled={!!busy} onPress={() => run(true)}><Text style={styles.smallText}>{busy === 'preview' ? 'Looking...' : 'Preview what it would do'}</Text></AnimatedPressable>
                <AnimatedPressable style={styles.small} disabled={!!busy || !data.settings.enabled} onPress={() => run(false)}><Text style={[styles.smallText, !data.settings.enabled && { opacity: 0.4 }]}>{busy === 'run' ? 'Running...' : 'Run now'}</Text></AnimatedPressable>
              </View>
            </View>

            {!!preview && (
              <View {...glass('card')} style={styles.card}>
                <View style={styles.row}>
                  <Text style={[styles.name, { flex: 1 }]}>Preview {preview.method === 'ai' ? '(AI)' : '(rules)'}. Nothing was changed.</Text>
                  <AnimatedPressable onPress={() => setPreview(null)} hitSlop={8}><Ionicons name="close" size={18} color={colors.gray[500]} /></AnimatedPressable>
                </View>
                {!!preview.ai_error && <Text style={styles.err}>The AI could not answer ({preview.ai_error}), so rules were used.</Text>}
                {preview.proposals.length === 0 && <Text style={styles.meta}>{!preview.people_below_target ? 'Everyone is at their target.' : !preview.waiting ? 'The backlog is empty.' : 'Nothing in the backlog fits right now.'}</Text>}
                {preview.proposals.map((p) => (
                  <View key={p.item_id} style={styles.line}>
                    <Text style={styles.lineTitle}>{p.title}</Text>
                    <Text style={styles.meta}>to {p.name}: {p.reason}</Text>
                  </View>
                ))}
              </View>
            )}

            {!!record && record.assigned > 0 && (
              <View {...glass('card')} style={styles.card}>
                <Text style={styles.name}>How it has done (last 60 days)</Text>
                <Text style={styles.meta}>
                  {record.assigned} handed out by the pool: {record.done} finished, {record.open} in progress, {record.handed_back} handed back by the intern.
                  {record.handed_back > 0 ? ' Handed back means the intern gave it away, usually a poor fit.' : ''}
                </Text>
              </View>
            )}

            {proposed.length > 0 && (
              <>
                <Text style={styles.section}>Ready for your OK</Text>
                {proposed.map((t) => (
                  <AnimatedPressable key={t.id} {...glass('card')} style={styles.card} onPress={() => setTaskSheet({ initial: t, review: true })}>
                    <Text style={styles.name}>{t.title}</Text>
                    <View style={[styles.row, { gap: 8, marginTop: 6 }]}>
                      <Avatar name={t.proposed_name || '?'} size={24} />
                      <Text style={[styles.lineTitle, { flex: 1 }]}>{t.proposed_name}</Text>
                    </View>
                    {!!t.proposed_reason && <Text style={styles.meta}>{t.proposed_reason}</Text>}
                    <View style={styles.btns}>
                      <AnimatedPressable style={styles.primary} disabled={!!busy} onPress={() => setTaskSheet({ initial: t, review: true })}>
                        <Text style={styles.primaryText}>Review and send</Text>
                      </AnimatedPressable>
                      <AnimatedPressable style={styles.small} disabled={!!busy} onPress={() => act(`no${t.id}`, () => api.post(`/pool/tasks/${t.id}/reject`), 'Back in the backlog')}>
                        <Text style={styles.smallText}>Not them</Text>
                      </AnimatedPressable>
                    </View>
                  </AnimatedPressable>
                ))}
              </>
            )}

            <Text style={styles.section}>Backlog ({waiting.length})</Text>
            {waiting.length === 0 && <Text style={styles.empty}>Nothing waiting. Add work that nobody owns yet and the pool will hand it out.</Text>}
            {waiting.map(renderTask)}
            <AnimatedPressable style={styles.add} onPress={() => setTaskSheet({})}>
              <Ionicons name="add" size={19} color={colors.brand[600]} />
              <Text style={styles.addText}>Add to the backlog</Text>
            </AnimatedPressable>

            {handed.length > 0 && (
              <>
                <Text style={styles.section}>Handed out recently</Text>
                {handed.slice(0, 25).map((t) => {
                  const o = OUTCOME[t.outcome] || OUTCOME.open;
                  return (
                    <View key={t.id} {...glass('card')} style={styles.card}>
                      <View style={styles.row}>
                        <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>{t.title}</Text>
                        <Text style={[styles.tag, o.tone === 'green' && { color: colors.green[700] }, o.tone === 'red' && { color: colors.red[700] }]}>{o.label}</Text>
                      </View>
                      <Text style={styles.meta}>{t.assigned_name} · {METHOD[t.assigned_method] || ''}{t.assigned_reason ? `: ${t.assigned_reason}` : ''}</Text>
                    </View>
                  );
                })}
              </>
            )}
          </>
        )}

        {!!data && tab === 'interns' && (
          <>
            <Text style={styles.sub}>The people the pool keeps busy. When someone holds fewer open tasks than their target, the pool hands them more.</Text>
            {people.length === 0 && <Text style={styles.empty}>Nobody yet. Add your interns.</Text>}
            {people.map((p) => (
              <AnimatedPressable key={p.user_id} {...glass('card')} style={[styles.card, !p.enabled && { opacity: 0.55 }]} onPress={() => setInternSheet(p)}>
                <View style={styles.row}>
                  <Avatar name={p.name} uri={p.profile_picture} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{p.name}</Text>
                    <Text style={styles.meta}>{p.skills || 'No skills written yet. The AI picks better when it knows.'}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.count, p.open < p.target_open && { color: colors.brand[600] }]}>{p.open} / {p.target_open}</Text>
                    <Text style={styles.meta}>{p.proposed ? `${p.proposed} waiting for OK` : 'open tasks'}</Text>
                  </View>
                </View>
                {!p.enabled && <Text style={styles.meta}>Paused</Text>}
              </AnimatedPressable>
            ))}
            <AnimatedPressable style={styles.add} onPress={() => setPickIntern(true)}>
              <Ionicons name="person-add-outline" size={18} color={colors.brand[600]} />
              <Text style={styles.addText}>Add an intern</Text>
            </AnimatedPressable>
          </>
        )}

        {!!data && tab === 'scheduled' && (
          <>
            <Text style={styles.sub}>A scheduled task does not exist until its time. Then it appears on the person's board and they are told.</Text>
            <Text style={styles.section}>Coming up ({upcoming.length})</Text>
            {upcoming.length === 0 && <Text style={styles.empty}>Nothing scheduled.</Text>}
            {upcoming.map((s) => (
              <View key={s.id} {...glass('card')} style={styles.card}>
                <Text style={styles.name}>{s.title}</Text>
                <Text style={styles.meta}>For {s.assignee_name} · appears {whenText(s.release_at)}{s.business_name ? ` · ${s.business_name}` : ''}</Text>
                <View style={styles.btns}>
                  <AnimatedPressable style={styles.small} onPress={() => setScheduleSheet({ initial: s })}><Text style={styles.smallText}>Change</Text></AnimatedPressable>
                  <AnimatedPressable style={styles.small} disabled={!!busy} onPress={() => act(`rel${s.id}`, () => api.post(`/pool/scheduled/${s.id}/release`), 'It is on their board now')}><Text style={styles.smallText}>Give it now</Text></AnimatedPressable>
                  <AnimatedPressable style={styles.small} onPress={async () => {
                    if (await confirmDialog({ title: 'Cancel this scheduled task?', confirmLabel: 'Cancel it', cancelLabel: 'Keep', destructive: true })) act(`c${s.id}`, () => api.delete(`/pool/scheduled/${s.id}`));
                  }}><Ionicons name="trash-outline" size={15} color={colors.red[600]} /></AnimatedPressable>
                </View>
              </View>
            ))}
            <AnimatedPressable style={styles.add} onPress={() => setScheduleSheet({})}>
              <Ionicons name="add" size={19} color={colors.brand[600]} />
              <Text style={styles.addText}>Schedule a task</Text>
            </AnimatedPressable>
            {past.length > 0 && (
              <>
                <Text style={styles.section}>Recently appeared</Text>
                {past.map((s) => (
                  <View key={s.id} {...glass('card')} style={styles.card}>
                    <View style={styles.row}>
                      <Text style={[styles.name, { flex: 1 }]}>{s.title}</Text>
                      <Text style={[styles.tag, s.status === 'failed' && { color: colors.red[700] }]}>{s.status === 'failed' ? 'Failed' : 'On their board'}</Text>
                    </View>
                    <Text style={styles.meta}>For {s.assignee_name} · {whenText(s.released_at || s.release_at)}</Text>
                    {s.status === 'failed' && <Text style={styles.err}>{s.error}</Text>}
                    {s.status === 'failed' && (
                      <View style={styles.btns}>
                        <AnimatedPressable style={styles.small} onPress={() => setScheduleSheet({ initial: s })}><Text style={styles.smallText}>Fix and reschedule</Text></AnimatedPressable>
                      </View>
                    )}
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>

      <PoolTaskSheet visible={!!taskSheet} initial={taskSheet?.initial} review={!!taskSheet?.review} people={directory} businesses={tree} onClose={() => setTaskSheet(null)} onSaved={load} />
      <ScheduleSheet visible={!!scheduleSheet} initial={scheduleSheet?.initial} people={directory} businesses={tree} onClose={() => setScheduleSheet(null)} onSaved={load} />
      <InternSheet visible={!!internSheet} person={internSheet} onClose={() => setInternSheet(null)} onSaved={load} />
      <PickerSheet
        visible={pickIntern} onClose={() => setPickIntern(false)} title="Add an intern"
        options={directory.filter((p) => !internIds.has(p.id)).map((p) => ({ key: p.id, label: p.name, icon: 'person-outline' }))}
        onPick={async (id) => {
          await act('add', () => api.put(`/pool/people/${id}`, { enabled: true, target_open: 7 }));
          const added = directory.find((p) => p.id === id);
          if (added) setInternSheet({ user_id: id, name: added.name, target_open: 7, skills: '', notes: '', enabled: true });
        }}
      />
      <PickerSheet
        visible={!!giveTo} onClose={() => setGiveTo(null)} title={giveTo ? `Give "${giveTo.title}" to` : ''}
        options={directory.map((p) => ({ key: p.id, label: p.name, icon: 'person-outline' }))}
        onPick={(id) => giveTo && act(`give${giveTo.id}`, () => api.post(`/pool/tasks/${giveTo.id}/assign`, { user_id: id }), 'Given')}
      />
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { fontSize: fontSize.xxl, fontWeight: '800', color: colors.gray[900] },
  subtitle: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 2 },
  tabs: { flexDirection: 'row', gap: 8, marginTop: spacing.md },
  sub: { fontSize: fontSize.sm, color: colors.gray[500], marginBottom: spacing.md },
  section: { fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6, marginTop: spacing.lg, marginBottom: spacing.sm },
  label: { fontSize: 12, fontWeight: '700', color: colors.gray[500], textTransform: 'uppercase', letterSpacing: 0.6, marginTop: spacing.md, marginBottom: 6 },
  empty: { fontSize: fontSize.base, color: colors.gray[500], marginBottom: spacing.md },
  card: { borderRadius: radius.xl, padding: spacing.lg, marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { fontSize: fontSize.md, fontWeight: '800', color: colors.gray[900] },
  meta: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 3 },
  err: { fontSize: fontSize.sm, color: colors.red[600], marginTop: 4 },
  count: { fontSize: fontSize.lg, fontWeight: '800', color: colors.gray[900] },
  tag: { fontSize: 11, fontWeight: '700', color: colors.gray[600], backgroundColor: colors.gray[100], paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  line: { marginTop: spacing.sm },
  lineTitle: { fontSize: fontSize.base, fontWeight: '700', color: colors.gray[900] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  small: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.gray[100], flexDirection: 'row', alignItems: 'center' },
  smallText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.gray[800] },
  primary: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.brand[600] },
  primaryText: { fontSize: fontSize.sm, fontWeight: '700', color: '#fff' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: spacing.md },
  addText: { color: colors.brand[600], fontWeight: '700', fontSize: fontSize.base },
});
