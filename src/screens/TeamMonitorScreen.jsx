import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import api from '../api/client';
import { useColors, useTheme } from '../context/ThemeContext';
import { spacing, radius, fontSize } from '../theme/theme';
import AnimatedPressable from '../components/AnimatedPressable';
import BackTitle from '../components/BackTitle';
import { BrandedRefresh } from '../components/BrandedRefreshControl';
import { SkeletonList } from '../components/Skeleton';
import { Avatar, Chip, EmptyHero } from '../components/kit';
import { healthColor } from '../utils/timeline';
import { glass } from '../theme/glass';
import useIsDesktop from '../hooks/useBreakpoint';
import PeriodChips, { periodParams } from '../components/todos/PeriodChips';
import MonitorTodoSheet from '../components/todos/MonitorTodoSheet';
import { NeedsYou, CarriedOver, Stuck, Flow, WeekDots } from '../components/monitor/Insights';

/** Higher = look at this person first. */
export function attentionScore(stats) {
  return stats.health.red * 3 + stats.blocked * 2 + stats.overdue * 2 + stats.health.orange;
}

/** Green / orange / red bar showing how their open work is doing. */
export function HealthBar({ health, height = 8 }) {
  const { theme } = useTheme();
  const colors = useColors();
  const total = health.green + health.orange + health.red;
  if (!total) return <View style={{ height, borderRadius: height / 2, backgroundColor: colors.gray[200] }} />;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: colors.gray[200], flexDirection: 'row', overflow: 'hidden' }}>
      {['green', 'orange', 'red'].map((level) => (health[level] ? (
        <View key={level} style={{ flex: health[level], backgroundColor: healthColor(level, theme) }} />
      ) : null))}
    </View>
  );
}

/**
 * The team at a glance: what needs the manager first, then each person's day. A person opens their board. Numbers come
 * from GET /monitor/overview (`insights`); picked up, promises kept and report days appear while daily accountability
 * is on.
 */
export default function TeamMonitorScreen() {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [denied, setDenied] = useState(false); // 401/403: the person may not see this, so retrying is pointless
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [biz, setBiz] = useState(null);
  const [openId, setOpenId] = useState(null);
  const desktop = useIsDesktop();
  const win = useWindowDimensions();

  const load = useCallback(async (range = days) => {
    try {
      const res = await api.get('/monitor/overview', { params: periodParams(range), __skipOops: true });
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load the team'); setDenied([401, 403].includes(err.response?.status));
    }
  }, [days]);
  useFocusEffect(useCallback(() => { load(days); }, [load, days]));

  const info = data?.insights;
  const per = info?.per_person || {};
  const businesses = useMemo(() => {
    const m = new Map();
    for (const p of data?.people || []) (p.business_ids || []).forEach((id, i) => m.set(id, p.businesses[i]));
    return [...m.entries()];
  }, [data]);
  const inBiz = useCallback((p) => !biz || (p.business_ids || []).includes(biz), [biz]);
  const shownIds = useMemo(() => new Set((data?.people || []).filter(inBiz).map((p) => p.id)), [data, inBiz]);
  const mine = (list) => (list || []).filter((x) => shownIds.has(x.person_id));
  const people = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.people || [])
      .filter(inBiz)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.username.toLowerCase().includes(q) || (p.display_title || '').toLowerCase().includes(q))
      .sort((a, b) => attentionScore(b.stats) - attentionScore(a.stats) || a.name.localeCompare(b.name));
  }, [data, query, inBiz]);

  const openPerson = (p) => navigation.navigate('PersonBoard', { personId: p.id, name: p.name });
  const openById = (id) => { const p = data?.people.find((x) => x.id === id); if (p) openPerson(p); };
  const cols = desktop ? (win.width > 1750 ? 3 : win.width > 1350 ? 2 : 1) : 1;
  const railed = desktop && win.width > 1250;

  // The headline numbers, for the business picked.
  const sum = (key) => (data?.people || []).filter(inBiz).reduce((n, p) => n + (p.stats[key] || 0), 0);
  const perSum = (key) => [...shownIds].reduce((n, id) => n + (per[id]?.[key] || 0), 0);
  const doneToday = [...shownIds].reduce((n, id) => n + (info?.today.done_by[id] || 0), 0);
  const overdue = sum('overdue');
  const stuckCount = sum('blocked');

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[{ paddingBottom: 60 + insets.bottom }, desktop && { paddingHorizontal: spacing.xl, maxWidth: 2200, width: '100%', alignSelf: 'center' }]}
        refreshControl={<BrandedRefresh refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(days); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.header, desktop && { paddingHorizontal: 0, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }]}>
          <View>
            <BackTitle title="Team monitor" style={styles.title} />
            <Text style={styles.subtitle}>What needs you today, and how each person is doing</Text>
          </View>
          <View style={[styles.ranges, desktop && { paddingHorizontal: 0, paddingVertical: 0 }]}>
            <PeriodChips value={days} ranges={[7, 30, 90]} onChange={(v) => { setDays(v); load(v); }} />
          </View>
        </View>

        {!data && !error && <SkeletonList count={5} type="notification" />}
        {!!error && <EmptyHero icon="lock-closed" title={denied ? 'Not available' : 'Could not load'} message={error} onRetry={denied ? undefined : () => load(days)} />}

        {!!info && (
          <View style={{ gap: spacing.md, paddingHorizontal: desktop ? 0 : spacing.lg, marginTop: desktop ? spacing.sm : 0 }}>
            {businesses.length > 1 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Chip small label="Everyone" active={!biz} onPress={() => setBiz(null)} />
                {businesses.map(([id, name]) => <Chip key={id} small label={name} active={biz === id} onPress={() => setBiz(biz === id ? null : id)} />)}
              </View>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {info.today.plate !== undefined && <Kpi label="Picked up today" value={`${perSum('picked')}/${perSum('plate')}`} alert={perSum('picked') < perSum('plate')} small={!desktop} />}
              <Kpi label="Done today" value={doneToday} small={!desktop} />
              <Kpi label="Overdue" value={overdue} alert={overdue > 0} small={!desktop} />
              <Kpi label="Stuck" value={stuckCount} alert={stuckCount > 0} small={!desktop} />
              {info.accountability
                ? <Kpi label={`Promises kept (${days}d)`} value={info.kept === null || info.kept === undefined ? '–' : `${info.kept}%`} small={!desktop} />
                : <Kpi label="On time" value={data.team.on_time_rate === null ? '–' : `${data.team.on_time_rate}%`} small={!desktop} />}
            </View>

            <View style={{ flexDirection: railed ? 'row' : 'column', gap: spacing.lg, alignItems: railed ? 'flex-start' : 'stretch' }}>
              <View style={{ flex: railed ? 1 : undefined, gap: spacing.md }}>
                <Panel title="Needs you">
                  <NeedsYou items={mine(info.needs_you)} onPerson={openById} onTask={setOpenId} />
                </Panel>
                <View {...glass('card')} style={[styles.searchBox, { marginHorizontal: 0, marginTop: 0 }]}>
                  <Ionicons name="search" size={16} color={colors.gray[400]} />
                  <TextInput value={query} onChangeText={setQuery} placeholder="Search people" placeholderTextColor={colors.gray[400]} style={styles.searchInput} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: desktop ? -6 : 0 }}>
                  {people.map((p) => (
                    <View key={p.id} style={{ width: `${100 / cols}%` }}>
                      <PersonRow person={p} info={per[p.id]} done={info.today.done_by[p.id] || 0} grid={desktop} onPress={() => openPerson(p)} />
                    </View>
                  ))}
                </View>
                {!people.length && <EmptyHero icon="people" title="Nobody here" message={data.people.length ? 'No one matches this search.' : 'There is nobody below you in the hierarchy yet.'} />}
              </View>
              <View style={{ width: railed ? 380 : undefined, gap: spacing.md }}>
                <Panel title="Finished against added"><Flow weeks={info.flow} /></Panel>
                {info.accountability && <Panel title="Keeps carrying over"><CarriedOver items={mine(info.carried)} people={data.people} onTask={setOpenId} /></Panel>}
                <Panel title="Stuck, and on whom"><Stuck items={mine(info.stuck)} people={data.people} onTask={setOpenId} /></Panel>
              </View>
            </View>
          </View>
        )}
      </ScrollView>
      <MonitorTodoSheet todoId={openId} onClose={() => setOpenId(null)} />
    </View>
  );
}

/** One number with a label. It is a button when it opens something; the only colour is red for what is late or stuck. */
function Kpi({ label, value, alert, onPress, small }) {
  const colors = useColors();
  const Box = onPress ? AnimatedPressable : View;
  return (
    <Box onPress={onPress} accessibilityLabel={onPress ? `${label}: show the tasks` : undefined} style={{ flexGrow: 1, flexBasis: small ? '30%' : 140, minWidth: small ? 90 : 130, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200], padding: small ? 6 : spacing.md, paddingHorizontal: small ? 10 : spacing.md, gap: small ? 0 : 2 }}>
      <Text numberOfLines={1} style={{ fontSize: small ? 11 : fontSize.xs, color: colors.gray[600] }}>{label}</Text>
      <Text style={{ fontSize: small ? 17 : 28, fontWeight: '700', color: alert ? colors.brand[700] : colors.gray[900] }}>{value}</Text>
    </Box>
  );
}

/** A titled card in the side rail (stacked above or below the list on a phone). */
function Panel({ title, children }) {
  const colors = useColors();
  return (
    <View style={{ borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200], padding: spacing.md, gap: spacing.xs }}>
      <Text style={{ fontSize: fontSize.md, fontWeight: '700', color: colors.gray[900], paddingBottom: 4 }}>{title}</Text>
      {children}
    </View>
  );
}

function PersonRow({ person, info, done, onPress, grid }) {
  const colors = useColors();
  const s = person.stats;
  return (
    <AnimatedPressable onPress={onPress} haptic="light" accessibilityLabel={`Open ${person.name}'s board`} style={{
      marginHorizontal: grid ? 6 : 0, marginTop: grid ? 0 : spacing.sm, marginBottom: grid ? 12 : 0, padding: spacing.md, borderRadius: radius.xl, backgroundColor: colors.white,
      borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200], gap: spacing.sm,
    }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Avatar name={person.name} uri={person.profile_picture} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: fontSize.md, fontWeight: '700', color: colors.gray[900] }} numberOfLines={1}>{person.name}</Text>
          <Text style={{ fontSize: fontSize.xs, color: colors.gray[500] }} numberOfLines={1}>{[person.display_title, person.businesses?.[0]].filter(Boolean).join(' · ')}</Text>
        </View>
        <WeekDots days={info?.days} />
        <Ionicons name="chevron-forward" size={16} color={colors.gray[400]} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }}>
        {info?.plate !== undefined && <Mini label="picked up" value={`${info.picked}/${info.plate}`} alert={info.picked < info.plate} />}
        <Mini label="done today" value={done} />
        <Mini label="open" value={s.open} />
        {s.overdue > 0 && <Mini label="overdue" value={s.overdue} alert />}
        {s.blocked > 0 && <Mini label="stuck" value={s.blocked} alert />}
        {info?.kept !== null && info?.kept !== undefined && <Mini label="kept" value={`${info.kept}%`} />}
      </View>
    </AnimatedPressable>
  );
}

function Mini({ label, value, alert }) {
  const colors = useColors();
  return (
    <Text style={{ fontSize: fontSize.sm, color: colors.gray[500] }}>
      <Text style={{ fontWeight: '700', color: alert ? colors.brand[700] : colors.gray[900] }}>{value}</Text> {label}
    </Text>
  );
}

export function Stat({ label, value, level }) {
  const colors = useColors();
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ fontSize: fontSize.xxl, fontWeight: '800', color: level ? healthColor(level, theme) : colors.gray[900] }}>{value}</Text>
      <Text style={{ fontSize: 11, color: colors.gray[500], fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function Avg({ label, value, level }) {
  const colors = useColors();
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: fontSize.md, fontWeight: '800', color: level ? healthColor(level, theme) : colors.gray[900] }}>{value}</Text>
      <Text style={{ fontSize: 10, color: colors.gray[500] }}>{label}</Text>
    </View>
  );
}

const createStyles = (colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.page },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  title: { fontSize: fontSize.xxxl, fontWeight: '800', color: colors.gray[900], letterSpacing: -0.5 },
  subtitle: { fontSize: fontSize.sm, color: colors.gray[500], marginTop: 2 },
  ranges: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  teamCard: {
    marginHorizontal: spacing.lg, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.white, gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200],
  },
  teamTop: { flexDirection: 'row' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  avgRow: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.gray[200] },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.lg, paddingHorizontal: spacing.md,
    backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gray[200],
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: fontSize.base, color: colors.gray[900], outlineStyle: 'none' },
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
