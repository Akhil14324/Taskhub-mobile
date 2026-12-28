import { useState, useMemo, useEffect, useRef, useCallback, startTransition } from 'react';
import { ActivityIndicator, Text, View, StyleSheet, Platform } from 'react-native';
import { NavigationContainer, DefaultTheme, useNavigation, useFocusEffect, getStateFromPath, getActionFromState } from '@react-navigation/native';
import { syncNavigationBack } from '../utils/backStack';
import { navigationRef } from './navigationRef';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useTodos } from '../context/TodoContext';
import { useNotifications } from '../context/NotificationContext';
import { useLang } from '../context/LanguageContext';
import { useColors } from '../context/ThemeContext';
import AnimatedPressable from '../components/AnimatedPressable';
import AppSidebar from '../components/AppSidebar';
import GlobalHost from '../components/GlobalHost';
import CallSheet from '../components/CallSheet';
import { emit } from '../utils/events';
import '../utils/shareTarget';
import useIsDesktop from '../hooks/useBreakpoint';
import { MoreMenu } from '../components/UI';
import { featureOn } from '../utils/features';
import { addNotificationResponseListener } from '../services/notifications';
import { openNotificationTarget, openTimebox, whenReady } from './navigationRef';
import { todayYmd } from '../utils/dates';
import { glass } from '../theme/glass';
import { SPRING } from '../theme/motion';
import { withScreenTransition as T } from '../components/Reveal';
import { SlideGroup, SlideItem } from '../components/SlideGroup';

import LoginScreen from '../screens/Login';
import SignupScreen from '../screens/Signup';
import ForgotPasswordScreen from '../screens/ForgotPassword';
import TodosScreen from '../screens/TodosScreen';
import OrganizationScreen from '../screens/OrganizationScreen';
import TeamMonitorScreen from '../screens/TeamMonitorScreen';
import AssistantScreen from '../screens/AssistantScreen';
import VoiceAssistantScreen from '../screens/VoiceAssistantScreen';
import useAi from '../hooks/useAi';
import LeaderboardScreen from '../screens/LeaderboardScreen';
import AutomationScreen from '../screens/AutomationScreen';
import BoardScreen from '../screens/BoardScreen';
import PersonBoardScreen from '../screens/PersonBoardScreen';
import MyWorkScreen from '../screens/MyWorkScreen';
import MeetingsScreen from '../screens/MeetingsScreen';
import ReviewScreen from '../screens/ReviewScreen';
import RecycleBinScreen from '../screens/RecycleBinScreen';
import DumpScreen from '../screens/DumpScreen';
import DepartmentsScreen from '../screens/DepartmentsScreen';
import MeetingNotesScreen from '../screens/NotesScreen';
import AccessScreen from '../screens/AccessScreen';
import ReportSettingsScreen from '../screens/ReportSettingsScreen';
import TaskPoolScreen from '../screens/TaskPoolScreen';
import EverythingScreen from '../screens/EverythingScreen';
import PersonMonitorScreen from '../screens/PersonMonitorScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import NotificationsScreen from '../screens/Notifications';
import ProfileScreen from '../screens/Profile';
import ChatListScreen from '../screens/ChatListScreen';
import ChatThreadScreen from '../screens/ChatThreadScreen';
import ChatWorkspace from '../screens/ChatWorkspace';
import GroupInfoScreen from '../screens/GroupInfoScreen';
import LegalScreen from '../screens/Legal';
import OopsScreen from '../screens/Oops';

/**
 * On a wide window pages that were designed as a single column (profile, chat thread, approvals, ...)
 * sit in a centred column instead of stretching across the screen. Phones are untouched.
 */
function framed(Component, maxWidth = 920) {
  function Framed(props) {
    const desktop = useIsDesktop();
    if (!desktop) return <Component {...props} />;
    // Forms and chat stay a column; every page that holds lists, tables or boards uses the whole window.
    const cap = maxWidth > 760 ? undefined : maxWidth;
    return (
      <View style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: cap }}>
          <Component {...props} />
        </View>
      </View>
    );
  }
  Framed.displayName = `Framed(${Component.displayName || Component.name || 'Screen'})`;
  return Framed;
}

const FramedLogin = framed(LoginScreen, 480);
const FramedSignup = framed(SignupScreen, 480);
const FramedForgotPassword = framed(ForgotPasswordScreen, 480);
const FramedChangePassword = framed(ChangePasswordScreen, 480);
// Pages that have to fill a desktop window (like Home and To-do do) get a wide frame; only forms stay narrow.
const WIDE = 2200;
// Desktop shows list and conversation side by side; phones keep two screens.
function ChatThreadEntry(props) { return useIsDesktop() ? <ChatWorkspace /> : <ChatThreadScreen {...props} />; }
function ChatListEntry(props) { return useIsDesktop() ? <ChatWorkspace /> : <ChatListScreen {...props} />; }
const FramedChatThread = ChatThreadEntry;
const FramedChatList = ChatListEntry;
const FramedGroupInfo = framed(GroupInfoScreen, 1000);
const FramedOrganization = framed(OrganizationScreen, WIDE);
const FramedTeamMonitor = framed(TeamMonitorScreen, WIDE);
const FramedAssistant = framed(AssistantScreen, 760);
const FramedLeaderboard = framed(LeaderboardScreen, 1400);
const FramedAutomation = framed(AutomationScreen, 1500);
const FramedMeetingNotes = framed(MeetingNotesScreen, 1500);
const FramedRecycleBin = framed(RecycleBinScreen, 1400);
const FramedDump = framed(DumpScreen, 1400);
const FramedDepartments = framed(DepartmentsScreen, 1500);
const FramedAccess = framed(AccessScreen, 1600);
const FramedReportSettings = framed(ReportSettingsScreen, 720);
const FramedTaskPool = framed(TaskPoolScreen, 1200);
const FramedEverything = framed(EverythingScreen, 1600);
const FramedPersonMonitor = framed(PersonMonitorScreen, WIDE);
const FramedNotifications = framed(NotificationsScreen, 1400);
const FramedProfile = framed(ProfileScreen, 1300);

// The native stack does no transition in a browser, so every screen animates itself when it gains focus.
const TabTodos = T(TodosScreen, 'tab', 'Todos');
const TabBoards = T(BoardScreen, 'tab', 'BoardsTab');
const TabChat = T(FramedChatList, 'tab', 'ChatList');
const PushChatThread = T(FramedChatThread);
const PushGroupInfo = T(FramedGroupInfo);
const PushOrganization = T(FramedOrganization);
const PushTeamMonitor = T(FramedTeamMonitor);
const PushAssistant = T(FramedAssistant);
const PushVoice = T(VoiceAssistantScreen);
const PushLeaderboard = T(FramedLeaderboard);
const PushAutomation = T(FramedAutomation);
const PushBoard = T(BoardScreen);
const PushPersonBoard = T(PersonBoardScreen);
const PushMyWork = T(MyWorkScreen);
const PushMeetings = T(MeetingsScreen);
const PushReview = T(ReviewScreen);
const PushRecycleBin = T(FramedRecycleBin);
const PushDump = T(FramedDump);
const PushDepartments = T(FramedDepartments);
const PushMeetingNotes = T(FramedMeetingNotes);
const PushAccess = T(FramedAccess);
const PushReportSettings = T(FramedReportSettings);
const PushTaskPool = T(FramedTaskPool);
const PushEverything = T(FramedEverything);
const PushPersonMonitor = T(FramedPersonMonitor);
const PushNotifications = T(FramedNotifications);
const PushProfile = T(FramedProfile);

const Stack = createNativeStackNavigator();

// Every screen has its own address, so reloading the browser (or opening a link) stays on that screen instead of
// falling back to Home. Ids in the address are numbers.
const num = { parse: { id: Number, conversationId: Number, personId: Number }, stringify: {} };
// The address '/' opens the person's chosen start page (Boards unless they picked otherwise).
// On a phone the tabs are put under a screen opened straight from its address (a reload, a link or a tapped
// notification), so it has a back button: an installed app has no browser back and these screens have no tab bar.
// A wide window has the sidebar and stays as it was.
const linkingFor = (start, phone) => ({
  prefixes: [],
  config: {
    ...(phone ? { initialRouteName: 'Main' } : null),
    screens: {
      Main: { path: '', screens: { BoardsTab: start === 'boards' ? '' : 'boards-home', Todos: start === 'todos' ? '' : 'todos', ChatList: start === 'chat' ? '' : 'chat', More: 'more' } },
      ChatThread: { path: 'chat/:conversationId', ...num },
      GroupInfo: 'group-info',
      Organization: 'organization',
      TeamMonitor: 'team-monitor',
      PersonMonitor: { path: 'team-monitor/:personId/numbers', ...num },
      PersonBoard: { path: 'team-monitor/:personId', ...num },
      Assistant: 'assistant',
      Voice: 'voice',
      Leaderboard: 'leaderboard',
      Automations: 'automations',
      Board: { path: 'boards/:id', ...num },
      MyWork: 'my-work',
      Review: 'review',
      Meetings: 'meetings',
      RecycleBin: 'recycle-bin',
      Dump: 'dump',
      Departments: 'departments',
      MeetingNotes: 'notes',
      Access: 'access',
      ReportSettings: 'report-settings',
      TaskPool: 'task-pool',
      Everything: 'everything',
      Notifications: 'notifications',
      Profile: 'profile',
      Legal: 'legal',
      Login: 'login',
      Signup: 'signup',
      ForgotPassword: 'forgot-password',
      ChangePassword: 'change-password',
      Oops: 'oops',
    },
  },
});
const Tab = createBottomTabNavigator();

/**
 * Tab bar icon. A glass pill blooms behind the focused icon and the icon pops with a spring;
 * the badge springs in and bounces when its count changes.
 */
function AnimatedTabIcon({ name, focused, color, size = 22, badge }) {
  const pill = useSharedValue(focused ? 1 : 0);
  const badgeScale = useSharedValue(badge ? 1 : 0);
  const prevBadgeRef = useRef(badge);

  useEffect(() => {
    pill.value = withSpring(focused ? 1 : 0, SPRING.pop);
  }, [focused, pill]);

  // Badge pop animation when count changes
  useEffect(() => {
    if (badge && prevBadgeRef.current !== badge) {
      badgeScale.value = 0.6;
      badgeScale.value = withSpring(1, SPRING.pop);
    } else if (badge) {
      badgeScale.value = withSpring(1, SPRING.pop);
    } else {
      badgeScale.value = withTiming(0, { duration: 120 });
    }
    prevBadgeRef.current = badge;
  }, [badge, badgeScale]);

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pill.value * 0.08 }, { translateY: -pill.value * 0.5 }] }));
  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
    opacity: Math.min(1, badgeScale.value * 1.5),
  }));

  return (
    <View style={tabStyles.iconWrap}>
      <Animated.View style={iconStyle}>
        <Ionicons name={name} size={size} color={color} />
        {badge > 0 && (
          <Animated.View style={[tabStyles.badge, badgeStyle]} pointerEvents="none">
            <Text style={tabStyles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

/**
 * The floating tab island. One light-red highlight sits behind the current tab and slides (stretching toward
 * the new one) when you change module; each tab squishes like water under the finger.
 */
function GlassTabBar({ state, descriptors, navigation, onMore }) {
  const { user } = useAuth();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { t } = useLang();
  return (
    <View
      {...glass('capsule')}
      dataSet={{ buddyFloor: '1' }}
      style={{ height: 66, marginHorizontal: 14, marginBottom: Math.max(insets.bottom, 10), borderRadius: 33, backgroundColor: colors.white }}
    >
      <SlideGroup style={{ flex: 1, flexDirection: 'row', padding: 5, alignItems: 'stretch' }} pillStyle={{ borderRadius: 28 }}>
        {state.routes.map((route, index) => {
          if (route.name === 'Todos') return null; // To-do lives in Boards now
          const { options } = descriptors[route.key];
          const isMore = route.name === 'More';
          const focused = !isMore && state.index === index;
          const color = focused ? colors.brand[700] : colors.gray[500];
          const label = isMore ? t('more') : (typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name);
          // A tab switches the moment the finger lands (not on release), like a native tab bar; the release
          // then finds it already current and does nothing. Keyboard presses still arrive through onPress.
          const go = () => {
            if (navigation.getState().index === index) return;
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!event.defaultPrevented) navigation.navigate(route.name);
          };
          const onPress = isMore ? onMore : go;
          return (
            <SlideItem key={route.key} active={focused} style={{ flex: 1 }}>
              <AnimatedPressable onPress={onPress} onPressIn={isMore ? undefined : go} haptic="light" water accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 28, paddingVertical: 4 }}>
                {isMore
                  ? <Ionicons name="ellipsis-horizontal-outline" size={22} color={color} />
                  : options.tabBarIcon?.({ focused, color, size: 22 })}
                <Text style={{ fontSize: 10, fontWeight: focused ? '700' : '600', letterSpacing: 0.15, marginTop: 2, color }}>{label}</Text>
              </AnimatedPressable>
            </SlideItem>
          );
        })}
      </SlideGroup>
    </View>
  );
}

function MoreTabButton({ onPress, accessibilityState }) {
  const colors = useColors();
  const { t } = useLang();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const focused = accessibilityState?.selected;
  return (
    <AnimatedPressable onPress={onPress} style={styles.tabBtn} haptic="light">
      <Ionicons name="ellipsis-horizontal-outline" size={22} color={focused ? colors.brand[600] : colors.gray[400]} />
      <Text style={[styles.tabLabel, { color: focused ? colors.brand[600] : colors.gray[400] }]}>{t('more')}</Text>
    </AnimatedPressable>
  );
}

function MainTabs() {
  const { user, logout } = useAuth();
  const { t } = useLang();
  const colors = useColors();
  const { totalUnread: chatUnread } = useChat();
  const { todos } = useTodos();
  const { unreadCount } = useNotifications();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const desktop = useIsDesktop();
  const [moreVisible, setMoreVisible] = useState(false);
  // Closing removes the scrim on press; the browser's trailing click then lands on the "More" tab under it
  // and would reopen the menu. A click that belongs to a pointer-down from before the close is that ghost
  // click, whatever its delay, so it is ignored; a fresh tap (pointer-down after the close) opens normally.
  const closedAt = useRef(0);
  const lastDownAt = useRef(0);
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onDown = () => { lastDownAt.current = Date.now(); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('touchstart', onDown, true);
    document.addEventListener('mousedown', onDown, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('touchstart', onDown, true);
      document.removeEventListener('mousedown', onDown, true);
    };
  }, []);
  const openMore = () => {
    const sinceClose = Date.now() - closedAt.current;
    if (sinceClose < 1000 && lastDownAt.current <= closedAt.current) return;
    setMoreVisible(true);
  };
  const closeMore = () => { closedAt.current = Date.now(); setMoreVisible(false); };

  // Tabs that were never opened would mount (a large screen, in one go) on the first tap, which is the slow
  // switch. Instead each one is mounted in the background, hidden, once the app is idle after start-up, as an
  // interruptible transition so a tap meanwhile is never held up. Later switches only show what is there.
  const [warm, setWarm] = useState(() => new Set());
  useEffect(() => {
    let cancelled = false;
    const order = ['BoardsTab', 'ChatList'];
    const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 600));
    const next = (i) => {
      if (cancelled || i >= order.length) return;
      idle(() => {
        if (cancelled) return;
        startTransition(() => setWarm((w) => new Set(w).add(order[i])));
        setTimeout(() => next(i + 1), 700);
      });
    };
    const start = setTimeout(() => next(0), 1200);
    return () => { cancelled = true; clearTimeout(start); };
  }, []);

  const today = todayYmd();
  const todoBadge = todos.filter((td) => !td.is_done && td.due_date && td.due_date <= today && (!td.business_id || td.assignee_id === user?.id)).length;

  const ai = useAi();
  const moreItems = [
    ...(ai ? [{ group: 'Work', label: 'Voice assistant', icon: 'mic-outline', route: 'Voice' }] : []),
    ...(ai ? [{ group: 'Work', label: 'Assistant', icon: 'sparkles-outline', route: 'Assistant' }] : []),
    { group: 'Work', label: 'Today\'s report', icon: 'send-outline', action: 'report' },
    { group: 'Work', label: 'Log a call', icon: 'call-outline', action: 'call' },
    { group: 'Work', label: 'My work', icon: 'briefcase-outline', route: 'MyWork' },
    { group: 'Work', label: 'Review', icon: 'checkmark-done-circle-outline', route: 'Review' },
    { group: 'Work', label: 'Departments', icon: 'git-branch-outline', route: 'Departments' },
    { group: 'Work', label: 'Meetings', icon: 'videocam-outline', route: 'Meetings' },
    { group: 'Work', label: 'Dump', icon: 'archive-outline', route: 'Dump' },
    { group: 'Work', label: 'Recycle bin', icon: 'trash-outline', route: 'RecycleBin' },
    { group: 'Work', label: 'Notes', icon: 'document-text-outline', route: 'MeetingNotes' },
    ...(user?.can_monitor ? [{ group: 'Work', label: 'Team monitor', icon: 'speedometer-outline', route: 'TeamMonitor' }] : []),
    ...(featureOn(user?.preferences, 'leaderboard') ? [{ group: 'Work', label: 'Leaderboard', icon: 'trophy-outline', route: 'Leaderboard' }] : []),
    ...(featureOn(user?.preferences, 'automation') ? [{ group: 'Work', label: 'Automations', icon: 'flash-outline', route: 'Automations' }] : []),
    ...(user?.is_owner ? [{ group: 'Work', label: 'Task pool', icon: 'layers-outline', route: 'TaskPool' }] : []),
    ...(user?.is_leader || user?.is_owner ? [{ group: 'Organisation', label: 'Daily report settings', icon: 'settings-outline', route: 'ReportSettings' }] : []),
    ...(user?.permissions?.manage_access ? [{ group: 'Organisation', label: 'Who can do what', icon: 'key-outline', route: 'Access' }] : []),
    ...(user?.permissions?.view_all_todos || user?.permissions?.chat_audit ? [{ group: 'Organisation', label: user?.is_owner ? 'Super admin' : 'Everything', icon: 'eye-outline', route: 'Everything' }] : []),
    { group: 'Organisation', label: user?.is_portal ? 'Organisation & people' : 'Organisation', icon: 'git-network-outline', route: 'Organization' },
    { group: 'You', label: `${t('notifications')}${unreadCount ? ` · ${unreadCount}` : ''}`, icon: 'notifications-outline', route: 'Notifications' },
    { group: 'You', label: t('profile'), icon: 'person-outline', route: 'Profile' },
    { group: 'You', label: t('logout'), icon: 'log-out-outline', color: colors.red[600], action: 'logout' },
  ];

  const handleMoreItem = (item) => {
    if (item.action === 'logout') {
      logout();
    } else if (item.action === 'call') {
      emit('call:log');
    } else if (item.action === 'report') {
      openTimebox();
    } else {
      navigation.navigate(item.route);
    }
  };

  return (
    <>
      <Tab.Navigator
        initialRouteName={{ todos: 'Todos', chat: 'ChatList' }[user?.preferences?.startPage] || 'BoardsTab'}
        tabBar={desktop ? () => null : (props) => <GlassTabBar {...props} onMore={openMore} />}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.brand[600],
          tabBarInactiveTintColor: colors.gray[400],
          // A floating glass island instead of an edge-to-edge bar: translucent, blurred, specular rim.
          tabBarStyle: {
            height: 64,
            marginHorizontal: 14,
            marginBottom: Math.max(insets.bottom, 10),
            paddingTop: 7,
            paddingBottom: 7,
            borderRadius: 32,
            backgroundColor: 'transparent',
            borderTopColor: 'transparent',
            borderTopWidth: 0,
            elevation: 0,
          },
          tabBarBackground: () => <View {...glass('capsule')} style={[StyleSheet.absoluteFill, { borderRadius: 32, backgroundColor: colors.white }]} />,
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '600',
            letterSpacing: 0.15,
          },
        }}
      >
        <Tab.Screen
          name="BoardsTab"
          component={TabBoards}
          options={{
            lazy: !warm.has('BoardsTab'),
            tabBarLabel: 'Boards',
            tabBarIcon: ({ focused, color }) => (
              <AnimatedTabIcon name={focused ? 'grid' : 'grid-outline'} focused={focused} color={color} badge={todoBadge} />
            ),
          }}
        />
        <Tab.Screen
          name="Todos"
          component={TabTodos}
          options={{
            lazy: !warm.has('Todos'),
            tabBarLabel: 'To-do',
            tabBarIcon: ({ focused, color }) => (
              <AnimatedTabIcon name={focused ? 'checkbox' : 'checkbox-outline'} focused={focused} color={color} badge={todoBadge} />
            ),
          }}
        />
        <Tab.Screen
          name="ChatList"
          component={TabChat}
          options={{
            lazy: !warm.has('ChatList'),
            tabBarLabel: t('chat'),
            tabBarIcon: ({ focused, color }) => (
              <AnimatedTabIcon name={focused ? 'chatbubble' : 'chatbubble-outline'} focused={focused} color={color} badge={chatUnread} />
            ),
          }}
        />
        <Tab.Screen
          name="More"
          component={MorePlaceholder}
          options={{
            tabBarButton: (props) => (
              <MoreTabButton {...props} onPress={openMore} />
            ),
          }}
        />
      </Tab.Navigator>
      <MoreMenu visible={moreVisible} onClose={closeMore} title={t('more')} items={moreItems} onItemPress={handleMoreItem} />
    </>
  );
}

// "More" is a menu over the other tabs, never a page. Reloading or opening its address goes to Boards.
function MorePlaceholder() {
  const navigation = useNavigation();
  useFocusEffect(useCallback(() => { navigation.navigate('BoardsTab'); }, [navigation]));
  return null;
}

// Custom transition: soft slide + fade (spring-based on iOS, timing on Android)
const screenTransition = Platform.select({
  ios: {
    gestureEnabled: true,
    gestureResponseDistance: { horizontal: 50 },
    transitionSpec: {
      open: { animation: 'spring', config: { stiffness: 1000, damping: 500, mass: 3 } },
      close: { animation: 'spring', config: { stiffness: 1000, damping: 500, mass: 3 } },
    },
    cardStyleInterpolator: ({ current, next, layouts }) => {
      const translateX = current.progress.interpolate({
        inputRange: [0, 1],
        outputRange: [layouts.screen.width * 0.3, 0],
      });
      const opacity = current.progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1],
      });
      const nextScale = next?.progress?.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.92],
      });
      return {
        cardStyle: { opacity, transform: [{ translateX }] },
        nextCardStyle: { transform: [{ scale: nextScale }] },
      };
    },
  },
  android: {
    animation: 'fade',
    config: { duration: 250 },
  },
  default: {
    animation: 'fade',
    config: { duration: 250 },
  },
});

const createStyles = (colors) => StyleSheet.create({
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 4,
  },
  tabLabel: {
    fontSize: 10,
    marginTop: 2,
  },
});

const tabStyles = StyleSheet.create({
  iconWrap: { width: 52, height: 30, alignItems: 'center', justifyContent: 'center' },
  pill: { position: 'absolute', width: 52, height: 30, borderRadius: 15 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#e2445c',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 14,
  },
});

export default function AppNavigator() {
  const { user, loading } = useAuth();
  const colors = useColors();
  const desktop = useIsDesktop();
  const notificationListenerRef = useRef(null);
  const [routeName, setRouteName] = useState(null);
  const sp = user?.preferences?.startPage;
  const startPage = sp === 'todos' || sp === 'chat' ? sp : 'boards'; // 'home' is gone
  const linking = useMemo(() => linkingFor(startPage, !desktop), [startPage, desktop]);

  // The default navigation theme paints a pale grey behind screens that do not fill the window.
  const navTheme = useMemo(() => ({
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: 'transparent', card: 'transparent', border: 'transparent', text: colors.gray[900], primary: colors.brand[600] },
  }), [colors]);

  // Signed out by an expired session: after the next sign-in, go back to the screen the person was on.
  useEffect(() => {
    if (!user || user.must_change_password) return;
    let path = null;
    try { path = window.sessionStorage.getItem('taskhub:returnTo'); window.sessionStorage.removeItem('taskhub:returnTo'); } catch { /* not a browser */ }
    if (!path || path === '/') return;
    whenReady(() => {
      try {
        const state = getStateFromPath(path, linking.config);
        const action = state && getActionFromState(state, linking.config);
        if (action) navigationRef.dispatch(action);
      } catch { /* an address that no longer exists: stay on the start page */ }
    });
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // People flagged by the server (`voice_home`) open on the Voice assistant: on start and after signing in. A link or
  // notification that opens another screen, and a reload of one, still land there.
  const voiceOpenedFor = useRef(null);
  useEffect(() => {
    if (!user) { voiceOpenedFor.current = null; return; }
    if (!user.voice_home || user.must_change_password || voiceOpenedFor.current === user.id) return;
    voiceOpenedFor.current = user.id;
    const path = typeof window !== 'undefined' ? window.location?.pathname : '/';
    if (['/', '/login', '/change-password', '/boards-home'].includes(path)) whenReady(() => navigationRef.navigate('Voice'));
  }, [user?.id, user?.voice_home, user?.must_change_password]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) return;

    notificationListenerRef.current = addNotificationResponseListener((response) => {
      const data = response?.notification?.request?.content?.data;
      if (data) openNotificationTarget(data);
    });

    return () => {
      if (notificationListenerRef.current) {
        notificationListenerRef.current.remove();
        notificationListenerRef.current = null;
      }
    };
  }, [user]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.page }}>
        <ActivityIndicator size="large" color={colors.brand[600]} />
      </View>
    );
  }

  const showShell = desktop && !!user && !user.must_change_password;
  const syncRoute = () => {
    setRouteName(navigationRef.getCurrentRoute()?.name || null);
    syncNavigationBack();
  };

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.page }}>
      {showShell && <AppSidebar routeName={routeName} />}
      <View style={{ flex: 1, minWidth: 0 }}>
    <NavigationContainer ref={navigationRef} theme={navTheme} linking={linking} onReady={syncRoute} onStateChange={syncRoute}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
          ...screenTransition,
        }}
      >
        {!user ? (
          <>
            <Stack.Screen name="Login" component={FramedLogin} />
            <Stack.Screen name="Signup" component={FramedSignup} />
            <Stack.Screen name="ForgotPassword" component={FramedForgotPassword} />
          </>
        ) : user.must_change_password ? (
          <Stack.Screen name="ChangePassword" component={FramedChangePassword} />
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} />
            <Stack.Screen name="ChatThread" component={PushChatThread} />
            <Stack.Screen name="GroupInfo" component={PushGroupInfo} />
            <Stack.Screen name="Organization" component={PushOrganization} />
            <Stack.Screen name="TeamMonitor" component={PushTeamMonitor} />
            <Stack.Screen name="Assistant" component={PushAssistant} />
            <Stack.Screen name="Voice" component={PushVoice} />
            <Stack.Screen name="Leaderboard" component={PushLeaderboard} />
            <Stack.Screen name="Automations" component={PushAutomation} />
            <Stack.Screen name="Board" component={PushBoard} />
            <Stack.Screen name="MyWork" component={PushMyWork} />
            <Stack.Screen name="Review" component={PushReview} />
            <Stack.Screen name="Meetings" component={PushMeetings} />
            <Stack.Screen name="RecycleBin" component={PushRecycleBin} />
            <Stack.Screen name="Dump" component={PushDump} />
            <Stack.Screen name="Departments" component={PushDepartments} />
            <Stack.Screen name="MeetingNotes" component={PushMeetingNotes} />
            <Stack.Screen name="Access" component={PushAccess} />
            <Stack.Screen name="ReportSettings" component={PushReportSettings} />
            <Stack.Screen name="TaskPool" component={PushTaskPool} />
            <Stack.Screen name="Everything" component={PushEverything} />
            <Stack.Screen name="PersonMonitor" component={PushPersonMonitor} />
            <Stack.Screen name="PersonBoard" component={PushPersonBoard} />
            <Stack.Screen name="Notifications" component={PushNotifications} />
            <Stack.Screen name="Profile" component={PushProfile} />
          </>
        )}
        <Stack.Screen name="Legal" component={LegalScreen} />
        <Stack.Screen name="Oops" component={OopsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
      </View>
      {!!user && !user.must_change_password ? <><GlobalHost /><CallSheet /></> : null}
    </View>
  );
}
