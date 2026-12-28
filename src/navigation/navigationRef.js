import { createNavigationContainerRef, StackActions } from '@react-navigation/native';
import { emit } from '../utils/events';
import { todayYmd } from '../utils/dates';

export const navigationRef = createNavigationContainerRef();

export function navigate(name, params) {
  if (navigationRef.isReady()) {
    navigationRef.navigate(name, params);
  }
}

export function getCurrentRouteName() {
  return navigationRef.getCurrentRoute()?.name;
}

export function getCurrentRoute() {
  return navigationRef.getCurrentRoute();
}

/**
 * Go to one of the main tabs (Dashboard, BoardsTab, Todos, ChatList). From a pushed screen (Notes, Team monitor ...)
 * a single navigate('Main', { screen }) pops back to the tab shell but resets it to the person's start tab, which
 * is why clicking a module in the sidebar landed on the start page. So pop first, then pick the tab.
 */
export function openTab(name, params) {
  if (!navigationRef.isReady()) return;
  if (name === 'Dashboard') name = 'BoardsTab'; // Home is gone: old links and notifications land on Boards
  const go = () => navigationRef.navigate('Main', { initial: false, screen: name, params });
  if (navigationRef.getCurrentRoute() && navigationRef.getRootState()?.routes?.length > 1) {
    // Pop to the tab shell and pick the tab in the same tick: container actions apply synchronously, so there is no
    // timer for a quick second tap or a Back press to race against.
    navigationRef.dispatch(StackActions.popToTop());
    go();
  } else go();
}

/** The Timebox: the tab of the person's board (last opened, else My to-dos), on `date`, else today. */
export function openTimebox(date) {
  whenReady(() => openTab('BoardsTab', { view: 'timebox', date: date || todayYmd(), ts: Date.now() }));
}

/** Run `fn` once the container is mounted. */
export function whenReady(fn, attempts = 40) {
  if (navigationRef.isReady()) { fn(); return; }
  if (attempts > 0) setTimeout(() => whenReady(fn, attempts - 1), 150);
}

/** Navigate once the container is mounted (e.g. from a notification tap on cold start). */
export function navigateWhenReady(name, params, attempts = 40) {
  if (navigationRef.isReady()) {
    navigationRef.navigate(name, params);
    return;
  }
  if (attempts > 0) setTimeout(() => navigateWhenReady(name, params, attempts - 1), 150);
}

/**
 * Open whatever a notification points at: a chat, a task, a to-do, approvals…
 * `data` is the push / notification payload ({ type, conversationId, todoId, approvalId }).
 */
export function openNotificationTarget(data = {}) {
  const conversationId = Number(data.conversationId);
  // Old notifications may still carry a taskId; the migration rewrote them to todoId, but be safe.
  const todoId = Number(data.todoId) || Number(data.taskId);
  if (conversationId) return navigateWhenReady('ChatThread', { conversationId });
  // Tapping the push of a bell press opens the app into the full-screen alert (delayed so a cold start has mounted it).
  if (data.type === 'todo_nudge' && !data.noAlert) {
    setTimeout(() => emit('alert:show', { todoId, title: data.title, message: data.body, overdue: data.overdue === '1' }), 1200);
  }
  if ((data.type === 'todo_reminder' || data.type === 'todo_deadline') && !data.noAlert && data.alarm !== '0') {
    setTimeout(() => emit('alert:show', { todoId, title: data.title, message: data.body, alarm: true }), 1200);
  }
  // A batch of tasks from a meeting ("Akhil gave you 34 tasks") opens My work, not one task.
  // A review notification opens that review's window on the Review page, or (inList) points it out in the list.
  // `openTask` goes to the task itself instead, where its description and files can be changed.
  if (data.screen === 'Review' && !(data.openTask && todoId)) {
    const id = Number(data.reviewId);
    return navigateWhenReady('Review', id ? (data.inList ? { focusId: id } : { reviewId: id }) : undefined);
  }
  if (data.screen === 'MyWork') return navigateWhenReady('MyWork');
  // A goal notification opens its department (goals live in Departments); a vendor alert opens the department's
  // Vendors view with the task (`view: 'vendors'`; older alerts said screen 'VendorCentre').
  if (data.screen === 'VendorCentre' || (data.screen === 'Departments' && data.view === 'vendors')) {
    return navigateWhenReady('Departments', data.businessId ? { businessId: data.businessId, departmentId: data.departmentId || undefined, view: 'vendors', todoId: todoId || undefined } : undefined);
  }
  // "Number N in your top 3" opens My to-dos (where the three stand first) with that task's window.
  if (data.screen === 'Board' && Number(data.boardId)) {
    return navigateWhenReady('Board', { id: Number(data.boardId), ...(todoId ? { openItem: todoId, ts: Date.now() } : {}) });
  }
  // A carry-forward reminder (`quick: 'carried'`) opens the department's carried work, and the task when it is one.
  if (data.screen === 'Departments') {
    return navigateWhenReady('Departments', data.departmentId
      ? { businessId: data.businessId, departmentId: data.departmentId, ...(data.quick ? { quick: data.quick } : {}), ...(data.quick && todoId ? { todoId } : {}) }
      : undefined);
  }
  if (data.screen === 'TaskPool') return navigateWhenReady('TaskPool');
  if (data.screen === 'Meetings') return navigateWhenReady('Meetings');
  // Old stand-up reminders open the Timebox too: it is the one daily report.
  if (data.screen === 'Timebox' || data.type === 'timebox' || data.type === 'standup_nudge' || data.standup) return openTimebox(data.date);
  if (data.type === 'weekly_recap') return navigateWhenReady('Recap');
  if (todoId) return whenReady(() => openTab('Todos', { highlightId: todoId }));
  if (data.type === 'user_joined') return navigateWhenReady('Organization');
  return navigateWhenReady('Notifications');
}

// Development only: lets a browser console (and automated checks) move between screens.
if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof window !== 'undefined') window.__nav = navigationRef;
