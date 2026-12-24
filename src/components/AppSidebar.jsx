import { useEffect, useState } from 'react';
import useAi from '../hooks/useAi';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import BrandMark from './BrandMark';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { featureOn } from '../utils/features';
import { useChat } from '../context/ChatContext';
import { useNotifications } from '../context/NotificationContext';
import { spacing, radius, type, sidebar, BRAND } from '../theme/theme';
import AnimatedPressable from './AnimatedPressable';
import ShortcutsSheet from './ShortcutsSheet';
import { Avatar } from './kit';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { usePanel } from './Panel';
import { openPalette, openQuickAdd, on } from '../utils/events';
import { navigationRef, openTab, openTimebox } from '../navigation/navigationRef';
import useShortcuts from '../hooks/useShortcuts';
import { useHint } from '../utils/shortcutRegistry';
import { getItemAsync, setItemAsync, deleteItemAsync } from '../utils/secureStorage';

// Which sidebar entry owns which route.
const SECTION_OF = {
  Home: 'home',
  Notifications: 'inbox',
  Todos: 'tasks',
  Boards: 'boards',
  BoardsTab: 'boards',
  Board: 'boards',
  Departments: 'departments',
  Review: 'review',
  ChatList: 'chat',
  ChatThread: 'chat',
  GroupInfo: 'chat',
  Meetings: 'meetings',
  MeetingNotes: 'notes',
  Progress: 'progress',
  Leaderboard: 'progress',
  TeamMonitor: 'team',
  PersonMonitor: 'team',
  PersonBoard: 'team',
  Automations: 'automations',
  Assistant: 'assistant',
  Voice: 'voice',
  MyWork: 'mywork',
  Organization: 'organisation',
  TaskPool: 'taskpool',
  Access: 'whocandowhat',
  Everything: 'everything',
  Dump: 'dump',
  RecycleBin: 'recycle',
  Profile: 'profile',
};

const TABS = new Set(['Home', 'Todos', 'ChatList', 'BoardsTab']);

function go(name) {
  if (!navigationRef.isReady()) return;
  if (TABS.has(name)) openTab(name);
  else navigationRef.navigate(name);
}

const FULL = 232;
const RAIL = 64;
const LINE = '#2E3252';

function Entry({ icon, activeIcon, label, badge, active, onPress, hint, p }) {
  // Labels fade out before the sidebar is narrow enough to clip them; the count becomes a dot on the icon.
  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (p.value - 0.4) / 0.6)) }));
  const dot = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (0.6 - p.value) / 0.6)) }));
  const ink = active ? '#FFFFFF' : sidebar.text;
  return (
    <AnimatedPressable
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityState={active ? { selected: true } : undefined}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 10, height: 32, paddingHorizontal: 10, borderRadius: radius.md, overflow: 'hidden',
        backgroundColor: active ? sidebar.active : 'transparent',
      }}
    >
      <View style={{ width: 24, alignItems: 'center' }}>
        <Ionicons name={active ? activeIcon || icon : icon} size={17} color={ink} />
        {badge > 0 && <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -2, right: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: '#8B85F5' }, dot]} />}
      </View>
      <Animated.Text style={[{ flex: 1, ...type.callout, fontWeight: active ? '600' : '500', color: ink }, fade]} numberOfLines={1}>
        {label}
      </Animated.Text>
      <Animated.View style={fade}>
        {badge > 0 ? (
          <View style={{ minWidth: 18, height: 16, borderRadius: 8, paddingHorizontal: 5, backgroundColor: LINE, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : !!hint && (
          <Text style={{ ...type.label, color: sidebar.heading }}>{hint}</Text>
        )}
      </Animated.View>
    </AnimatedPressable>
  );
}

/**
 * Desktop navigation: one dark column instead of the bottom tab bar, in named groups (the daily pages, Work,
 * Talk, Company) with the pages used less often under "More". It also owns the "go to" keyboard shortcuts and
 * the "?" help.
 */
export default function AppSidebar({ routeName }) {
  const ai = useAi();
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const { totalUnread } = useChat();
  const { unreadCount } = useNotifications();
  const [help, setHelp] = useState(false);
  const panel = usePanel('app.sidebar');
  const p = panel.p;
  const hint = useHint();
  useEffect(() => on('shortcuts:open', () => setHelp(true)), []);
  const section = SECTION_OF[routeName] || null;

  useShortcuts({
    'nav.mywork': () => go('MyWork'),
    'nav.timebox': () => openTimebox(),
    'nav.boards': () => go('BoardsTab'),
    'nav.todos': () => go('Todos'),
    'nav.chat': () => go('ChatList'),
    'nav.monitor': () => (user?.can_monitor ? go('TeamMonitor') : false),
    'nav.notifications': () => go('Notifications'),
    'nav.org': () => go('Organization'),
    'nav.profile': () => go('Profile'),
    'app.help': () => setHelp(true),
    'app.sidebar': () => panel.toggle(),
  }, true);

  // Each person can reorder the entries inside their groups.
  const orderKey = `sidebar.order.${user?.id || 0}`;
  const [order, setOrder] = useState(null);
  const [arrange, setArrange] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => { getItemAsync('sidebar.more').then((v) => setMore(v === '1')).catch(() => {}); }, []);
  const flipMore = () => setMore((open) => { setItemAsync('sidebar.more', open ? '0' : '1'); return !open; });
  useEffect(() => { getItemAsync(orderKey).then((v) => { try { setOrder(v ? JSON.parse(v) : null); } catch (e) { setOrder(null); } }); }, [orderKey]);

  const entry = (id, icon, label, route, extra = {}) => ({ id, icon: `${icon}-outline`, activeIcon: icon, label, onPress: () => go(route), ...extra });
  const groups = [
    { title: null, items: [
      entry('home', 'home', 'Home', 'Home'),
      entry('inbox', 'notifications', 'Inbox', 'Notifications', { badge: unreadCount }),
      entry('tasks', 'checkmark-circle', 'My tasks', 'Todos', { hint: hint('nav.todos') }),
    ] },
    { title: 'Work', items: [
      entry('boards', 'grid', 'Boards', 'BoardsTab', { hint: hint('nav.boards') }),
      entry('departments', 'git-branch', 'Departments', 'Departments'),
      entry('review', 'checkmark-done-circle', 'Review', 'Review'),
      { id: 'timebox', icon: 'time-outline', label: 'Timebox', onPress: () => openTimebox(), hint: hint('nav.timebox') },
    ] },
    { title: 'Talk', items: [
      entry('chat', 'chatbubble', 'Chat', 'ChatList', { badge: totalUnread }),
      entry('meetings', 'videocam', 'Meetings', 'Meetings'),
      entry('notes', 'document-text', 'Notes', 'MeetingNotes'),
    ] },
    { title: 'Company', items: [
      entry('progress', 'trending-up', 'Progress', 'Progress'),
      ...(user?.can_monitor ? [entry('team', 'speedometer', 'Team', 'TeamMonitor')] : []),
      ...(featureOn(user?.preferences, 'automation') ? [entry('automations', 'flash', 'Automations', 'Automations')] : []),
    ] },
  ];
  const extra = [
    ...(ai ? [entry('assistant', 'sparkles', 'Assistant', 'Assistant'), entry('voice', 'mic', 'Voice assistant', 'Voice')] : []),
    entry('mywork', 'briefcase', 'My work', 'MyWork', { hint: hint('nav.mywork') }),
    entry('organisation', 'git-network', 'Organisation', 'Organization'),
    ...(user?.is_owner ? [entry('taskpool', 'layers', 'Task pool', 'TaskPool')] : []),
    ...(user?.permissions?.manage_access ? [entry('whocandowhat', 'key', 'Who can do what', 'Access')] : []),
    ...((user?.permissions?.view_all_todos || user?.permissions?.chat_audit) ? [entry('everything', 'eye', user?.is_owner ? 'Super admin' : 'Everything', 'Everything')] : []),
    entry('dump', 'archive', 'Dump', 'Dump'),
    entry('recycle', 'trash', 'Recycle bin', 'RecycleBin'),
  ];

  const sorted = (items) => {
    if (!order) return items;
    const rank = (id) => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
    return [...items].sort((a, b) => rank(a.id) - rank(b.id));
  };
  // Swap an entry with its neighbour in the same group and remember the whole order.
  const move = (items, id, dir) => {
    const ids = sorted(items).map((e) => e.id);
    const i = ids.indexOf(id); const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const next = [...(order || []).filter((x) => !ids.includes(x)), ...ids];
    setOrder(next); setItemAsync(orderKey, JSON.stringify(next));
  };
  const resetOrder = () => { setOrder(null); deleteItemAsync(orderKey); };

  const row = (e) => <Entry key={e.id} p={p} {...e} active={section === e.id} />;
  const list = (items) => (arrange ? sorted(items).map((e, i) => (
    <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View pointerEvents="none" style={{ flex: 1 }}>{row(e)}</View>
      <AnimatedPressable onPress={() => move(items, e.id, -1)} disabled={i === 0} accessibilityLabel={`Move ${e.label} up`} style={{ padding: 6, opacity: i === 0 ? 0.3 : 1 }}><Ionicons name="chevron-up" size={15} color={sidebar.text} /></AnimatedPressable>
      <AnimatedPressable onPress={() => move(items, e.id, 1)} disabled={i === items.length - 1} accessibilityLabel={`Move ${e.label} down`} style={{ padding: 6, opacity: i === items.length - 1 ? 0.3 : 1 }}><Ionicons name="chevron-down" size={15} color={sidebar.text} /></AnimatedPressable>
    </View>
  )) : sorted(items).map(row));

  // The sidebar narrows to an icon rail (not away: it is how you move around) and widens again, as one spring.
  const widthStyle = useAnimatedStyle(() => ({ width: RAIL + (FULL - RAIL) * Math.min(1.02, p.value) }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (p.value - 0.4) / 0.6)) }));

  return (
    <Animated.View style={[{ zIndex: 6, backgroundColor: sidebar.bg, overflow: 'hidden' }, widthStyle]}>
      <View style={styles.inner}>
        <AnimatedPressable style={styles.brand} onPress={panel.toggle} accessibilityLabel={panel.open ? 'Collapse sidebar' : 'Expand sidebar'}>
          <BrandMark size={28} />
          <Animated.Text style={[styles.brandText, fadeStyle]} numberOfLines={1}>TaskHub</Animated.Text>
        </AnimatedPressable>

        <AnimatedPressable style={styles.add} onPress={() => openQuickAdd()} accessibilityLabel="New task">
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Animated.Text style={[{ flex: 1, ...type.callout, fontWeight: '600', color: '#FFFFFF' }, fadeStyle]} numberOfLines={1}>New task</Animated.Text>
          <Animated.Text style={[{ ...type.label, color: '#E4E2FF' }, fadeStyle]}>{hint('todo.quickAdd')}</Animated.Text>
        </AnimatedPressable>
        <AnimatedPressable style={styles.search} onPress={openPalette} accessibilityLabel="Search">
          <Ionicons name="search-outline" size={16} color={sidebar.text} />
          <Animated.Text style={[{ flex: 1, ...type.callout, color: sidebar.text }, fadeStyle]} numberOfLines={1}>Search</Animated.Text>
          <Animated.Text style={[{ ...type.label, color: sidebar.heading }, fadeStyle]}>{hint('app.palette')}</Animated.Text>
        </AnimatedPressable>

        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: 2, paddingTop: spacing.sm }}>
          {groups.filter((g) => g.items.length).map((g, i) => (
            <View key={g.title || i} style={{ gap: 2 }}>
              {!!g.title && <Animated.Text style={[styles.heading, fadeStyle]} numberOfLines={1}>{g.title}</Animated.Text>}
              {list(g.items)}
            </View>
          ))}
          <View style={{ height: spacing.sm }} />
          <Entry p={p} icon={more ? 'chevron-up-outline' : 'ellipsis-horizontal'} label={more ? 'Less' : 'More'} onPress={flipMore} />
          {/* The page you are on always shows, also when "More" is closed. */}
          {more ? list(extra) : extra.filter((e) => section === e.id).map(row)}
          {more && (
            <View style={{ gap: 2 }}>
              <Entry p={p} icon={theme === 'dark' ? 'sunny-outline' : 'moon-outline'} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onPress={toggleTheme} />
              <Entry p={p} icon="keypad-outline" label="Keyboard shortcuts" hint={hint('app.help')} onPress={() => setHelp(true)} />
              <Entry p={p} icon={arrange ? 'checkmark-outline' : 'reorder-three-outline'} label={arrange ? 'Done arranging' : 'Arrange sidebar'} onPress={() => setArrange((a) => !a)} />
              {arrange && !!order && <Entry p={p} icon="refresh-outline" label="Reset order" onPress={resetOrder} />}
              <Entry p={p} icon={panel.open ? 'chevron-back-outline' : 'chevron-forward-outline'} label={panel.open ? 'Collapse sidebar' : 'Expand sidebar'} hint={hint('app.sidebar')} onPress={panel.toggle} />
            </View>
          )}
        </ScrollView>

        <AnimatedPressable style={styles.me} onPress={() => go('Profile')} accessibilityLabel="Profile and settings">
          <Avatar name={user?.name} uri={user?.profile_picture} size={28} />
          <Animated.View style={[{ flex: 1 }, fadeStyle]}>
            <Text style={styles.meName} numberOfLines={1}>{user?.name}</Text>
            <Text style={styles.meRole} numberOfLines={1}>{user?.display_title || `@${user?.username}`}</Text>
          </Animated.View>
          <Animated.View style={fadeStyle}>
            <AnimatedPressable onPress={logout} hitSlop={8} accessibilityLabel="Log out">
              <Ionicons name="log-out-outline" size={17} color={sidebar.heading} />
            </AnimatedPressable>
          </Animated.View>
        </AnimatedPressable>
        <ShortcutsSheet visible={help} onClose={() => setHelp(false)} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  inner: { flex: 1, paddingHorizontal: 10, paddingTop: 14, paddingBottom: 10, gap: 2 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingBottom: spacing.md, overflow: 'hidden' },
  brandText: { ...type.headline, color: '#FFFFFF' },
  add: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 36, paddingHorizontal: 13, borderRadius: 9, backgroundColor: BRAND, overflow: 'hidden', marginBottom: 6 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 32, paddingHorizontal: 13, borderRadius: 9, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  heading: { ...type.label, color: sidebar.heading, paddingHorizontal: 10, paddingTop: spacing.md, paddingBottom: 4 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 6, marginTop: spacing.sm, borderRadius: radius.md, overflow: 'hidden' },
  meName: { ...type.callout, fontWeight: '600', color: '#FFFFFF' },
  meRole: { fontSize: 11, color: sidebar.heading },
});
