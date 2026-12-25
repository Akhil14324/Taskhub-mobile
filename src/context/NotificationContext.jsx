import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import api from '../api/client';
import { useAuth } from './AuthContext';
import { useChat } from './ChatContext';
import { showToast, emit } from '../utils/events';
import { playReminder } from '../utils/feedback';
import { isFocusActive } from '../utils/focus';
import { featureOn } from '../utils/features';
import { openNotificationTarget, getCurrentRoute } from '../navigation/navigationRef';
import {
  getPushState,
  enablePush as enableWebPush,
  addPushMessageListener,
  consumeLaunchNotification,
} from '../services/webPush';

const NotificationContext = createContext(null);

const APPROVAL_TYPES = new Set([
  'approval_request', 'review_reminder', 'task_rework', 'task_pushed', 'review_comment', 'review_reply', 'approval_approved', 'approval_rejected', 'task_approved', 'task_rejected', 'todo_proposed', 'todo_review',
  'erp_approval',
]);

const TYPE_ICONS = {
  mention: 'at',
  meeting_invite: 'videocam',
  meeting_changed: 'videocam',
  meeting_cancelled: 'videocam-off',
  google_account: 'warning',
  task_assigned: 'person-add',
  task_added: 'add-circle',
  task_completed: 'checkmark-done-circle',
  task_comment: 'chatbubble-ellipses',
  approval_request: 'shield-checkmark',
  review_reminder: 'alarm',
  task_rework: 'arrow-undo',
  task_pushed: 'calendar',
  task_approved: 'ribbon',
  review_comment: 'chatbubble-ellipses',
  review_reply: 'return-down-forward',
  erp_approval: 'business',
  warning: 'warning',
  overdue: 'alarm',
  todo_shared: 'list',
  todo_reminder: 'alarm',
  todo_nudge: 'notifications',
  todo_roast: 'flame',
  todo_deadline: 'alert-circle',
  todo_done: 'checkmark-circle',
  todo_comment: 'chatbubble-ellipses',
  todo_mention: 'at',
  todo_reply: 'return-down-forward',
  standup_posted: 'megaphone',
  standup_nudge: 'alarm',
  todo_assigned: 'person-add',
  todo_blocked: 'hand-left',
  todo_unblocked: 'checkmark-done',
  todo_update: 'document-text',
  todo_declined: 'arrow-undo',
  todo_transferred: 'person-add',
  todo_question: 'help-circle',
  kudos: 'heart',
  goal_new: 'flag',
  daily_digest: 'sunny',
  weekly_recap: 'stats-chart',
  blocker_nudge: 'hourglass',
  todo_proposed: 'git-pull-request',
  todo_review: 'checkmark-circle',
  todo_added: 'add-circle',
  task_rejected: 'arrow-undo',
  task_deleted: 'trash',
  process_stalled: 'hourglass',
  vendor_followup: 'call',
  work_carried: 'arrow-redo',
  carry_followup: 'arrow-redo',
  carry_escalated: 'alert-circle',
  task_escalated: 'alert-circle',
  follow_up_due: 'call',
  todo_ready: 'play-circle',
  focus_next: 'flash',
  chat: 'chatbubble',
};

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { subscribe, activeConversationId, totalUnread: chatUnread } = useChat();
  const [unreadCount, setUnreadCount] = useState(0);
  const [pushState, setPushState] = useState('unsupported');
  const activeConvRef = useRef(activeConversationId);
  useEffect(() => { activeConvRef.current = activeConversationId; }, [activeConversationId]);

  const refreshCounts = useCallback(async () => {
    try {
      const n = await api.get('/notifications/unread-count', { __skipOops: true });
      setUnreadCount(n.data.unread_count || 0);
    } catch {
      // offline — keep last known counts
    }
  }, []);

  const refreshPushState = useCallback(async () => {
    try {
      setPushState(await getPushState());
    } catch {
      setPushState('unsupported');
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    refreshCounts();
    refreshPushState();
  }, [user, refreshCounts, refreshPushState]);

  // Refresh when the app comes back to the foreground.
  useEffect(() => {
    if (!user) return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshCounts();
        refreshPushState();
      }
    });
    return () => sub?.remove();
  }, [user, refreshCounts, refreshPushState]);

  // Live notifications from the socket → badge + in-app banner.
  useEffect(() => {
    if (!user) return undefined;
    return subscribe('notification:new', (n) => {
      setUnreadCount((c) => c + 1);
      // With the alarm on, a reminder or deadline takes over the screen and rings until dismissed (unless Focus mode is running).
      if ((n.type === 'todo_reminder' || n.type === 'todo_deadline') && featureOn(user.preferences, 'alarm')) {
        if (!isFocusActive()) emit('alert:show', { todoId: n.data?.todoId, title: n.title, message: n.message, alarm: true });
        return;
      }
      if (n.type === 'todo_reminder') playReminder();
      if (n.type === 'todo_nudge') {
        emit('alert:show', { todoId: n.data?.todoId, title: n.title, message: n.message, overdue: n.data?.overdue === '1' });
        return;
      }
      if (APPROVAL_TYPES.has(n.type)) refreshCounts();
      const data = n.data || {};
      const route = getCurrentRoute();
      if (isFocusActive()) return; // focus mode holds banners until the timer ends
      const viewingSame = route?.name === 'Main' && data.todoId && Number(route.params?.highlightId) === Number(data.todoId);
      if (viewingSame) return;
      showToast({
        title: n.title || 'TaskHub',
        message: n.message,
        icon: TYPE_ICONS[n.type] || 'notifications',
        onPress: () => openNotificationTarget({ type: n.type, ...data }),
      });
    });
  }, [user, subscribe, refreshCounts]);

  // To-do changes can create/resolve reviews.
  useEffect(() => {
    if (!user) return undefined;
    let timer;
    const off = subscribe('todo:changed', () => {
      clearTimeout(timer);
      timer = setTimeout(refreshCounts, 800);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [user, subscribe, refreshCounts]);

  // Web push relayed by the service worker (chat messages only produce pushes, not
  // stored notifications, so their in-app banner comes from here).
  useEffect(() => {
    if (!user || Platform.OS !== 'web') return undefined;
    const launch = consumeLaunchNotification();
    if (launch) openNotificationTarget(launch);
    return addPushMessageListener(({ kind, payload }) => {
      const data = payload?.data || {};
      if (kind === 'open') {
        openNotificationTarget(data);
        return;
      }
      if (data.type !== 'chat') return;
      if (Number(data.conversationId) === Number(activeConvRef.current)) return;
      showToast({
        title: payload.title,
        message: payload.body,
        icon: 'chatbubble',
        onPress: () => openNotificationTarget(data),
      });
    });
  }, [user]);

  // App icon badge (installed PWA) + tab title.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const total = (user ? unreadCount + (chatUnread || 0) : 0);
    try {
      document.title = total > 0 ? `(${total > 99 ? '99+' : total}) TaskHub` : 'TaskHub';
      if (navigator.setAppBadge) {
        if (total > 0) navigator.setAppBadge(total).catch(() => {});
        else navigator.clearAppBadge?.().catch(() => {});
      }
    } catch {
      // ignore
    }
  }, [user, unreadCount, chatUnread]);

  const enablePush = useCallback(async () => {
    const result = await enableWebPush();
    setPushState(result === 'granted' ? 'granted' : await getPushState());
    return result;
  }, []);

  // Notifications are on by default: browsers (iOS Safari especially) only show the permission
  // prompt from a tap, so ask on the first tap after sign-in. Once per session; the Home card
  // and Profile button stay as the fallback if the person dismisses it.
  const autoAskedRef = useRef(false);
  useEffect(() => {
    if (!user || Platform.OS !== 'web' || pushState !== 'default' || autoAskedRef.current) return undefined;
    const ask = () => {
      if (autoAskedRef.current) return;
      autoAskedRef.current = true;
      document.removeEventListener('pointerup', ask, true);
      enablePush().catch(() => {});
    };
    document.addEventListener('pointerup', ask, true);
    return () => document.removeEventListener('pointerup', ask, true);
  }, [user, pushState, enablePush]);

  const markAllRead = useCallback(() => setUnreadCount(0), []);
  const decrementUnread = useCallback((by = 1) => setUnreadCount((c) => Math.max(0, c - by)), []);

  const value = useMemo(() => ({
    unreadCount,
    pushState,
    refreshCounts,
    enablePush,
    markAllRead,
    decrementUnread,
  }), [unreadCount, pushState, refreshCounts, enablePush, markAllRead, decrementUnread]);

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
}
