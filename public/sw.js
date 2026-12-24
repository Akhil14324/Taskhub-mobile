// TaskHub service worker
// - Makes the app installable and gives the shell an offline fallback.
// - Receives Firebase Cloud Messaging web pushes (data-only messages sent by the backend)
//   and shows them as system notifications, or hands them to the open app.
// API, socket, and upload traffic always goes straight to the network.
const CACHE = 'taskhub-shell-v10';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io')) return;

  // Network first, fall back to cache so deploys are picked up immediately.
  event.respondWith(
    fetch(req)
      .then((res) => {
        // After a deploy an old file name is answered with the app page: never keep that as a script.
        const pageForFile = req.mode !== 'navigate' && (res.headers.get('content-type') || '').includes('text/html');
        if (res.ok && !pageForFile) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      // Offline: only a page may fall back to the app page; a script answered with HTML gives a blank screen.
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : Response.error())))
  );
});

// ---------------------------------------------------------------------------
// Push notifications
// ---------------------------------------------------------------------------

function parsePush(event) {
  if (!event.data) return null;
  let raw;
  try {
    raw = event.data.json();
  } catch (e) {
    return { title: 'TaskHub', body: event.data.text(), data: {} };
  }
  // FCM wraps our payload as { data: {...}, notification?: {...}, from, fcmMessageId }.
  const data = Object.assign({}, raw.data || {});
  const notification = raw.notification || {};
  return {
    title: data.title || notification.title || 'TaskHub',
    body: data.body || notification.body || '',
    data,
  };
}

// Safari (iOS/macOS) revokes push permission if a push doesn't show a notification,
// so there we always display it even when the app is open.
const mustAlwaysShow = /Safari/.test(self.navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(self.navigator.userAgent);

// How each kind of push looks and feels. `stay`: stays on screen until dismissed. `group`: later ones for the same task
// replace the earlier one and the title counts them. The title and text come from the server. A type that is not
// listed gets the plain short buzz.
// `banner`: the big cat picture under the text (Android and desktop; iPhone ignores it), a different mood and colour
// per kind. `icon`: the picture beside it (a clock, a flag, a chat bubble). `buttons`: shown only when the server sent the links
// for them (data.doneUrl, data.snoozeUrl), so an older or link-less push is just a plain notification.
const LOOKS = {
  todo_reminder: { vibrate: [200, 100, 200, 100, 500], stay: true, icon: '/notif-reminder.png', banner: '/banner-reminder.png', buttons: ['done', 'snooze'] },
  todo_deadline: { vibrate: [500, 150, 500, 150, 500, 150, 900], stay: true, icon: '/notif-deadline.png', banner: '/banner-deadline.png', buttons: ['done', 'open'] },
  todo_nudge: { vibrate: [120, 60, 120, 60, 120], stay: true },
  // Quiet ones: shown, but with no sound or buzz, so the only things that ring are chats, assignments and the loud ones.
  step_reviewed: { quiet: true },
  task_approved: { quiet: true, banner: '/banner-approved.png' },
  task_rejected: { quiet: true, banner: '/banner-rework.png' },
  automation: { quiet: true },
  todo_comment: { vibrate: [60, 40, 60], group: 'comments', icon: '/notif-comment.png', quiet: true },
  todo_reply: { vibrate: [60, 40, 60], group: 'comments', icon: '/notif-comment.png', quiet: true },
  todo_mention: { vibrate: [60, 40, 60, 40, 60], group: 'comments', icon: '/notif-comment.png', banner: '/banner-mention.png' },
  mention: { banner: '/banner-mention.png' },
  todo_assigned: { banner: '/banner-assigned.png' },
  task_rework: { banner: '/banner-rework.png' },
  task_pushed: { banner: '/banner-tomorrow.png' },
};

// Done and Snooze buttons for a notification, or undefined when there are none to show.
function buttonsFor(look, data) {
  if (data.type === 'step_review' && data.quickUrl) return [{ action: 'go', title: 'Go ahead' }, { action: 'open', title: 'Review' }];
  const actions = [];
  for (const kind of look.buttons || []) {
    if (kind === 'done' && data.doneUrl) actions.push({ action: 'done', title: 'Done' });
    else if (kind === 'snooze' && data.snoozeUrl) actions.push({ action: 'snooze', title: 'Snooze 10 min' });
    else if (kind === 'open') actions.push({ action: 'open', title: 'Open' });
  }
  // "Open" alone adds nothing: tapping the notification already opens it.
  return actions.some((a) => a.action === 'done' || a.action === 'snooze') ? actions : undefined;
}

self.addEventListener('push', (event) => {
  const msg = parsePush(event);
  if (!msg) return;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const visible = windows.filter((w) => w.visibilityState === 'visible');

    // App is open and on screen: let it show an in-app banner instead of a system popup.
    if (visible.length > 0) {
      visible.forEach((w) => w.postMessage({ source: 'taskhub-push', kind: 'received', payload: msg }));
      if (!mustAlwaysShow) return;
    }

    // Each kind looks and feels different (see LOOKS): reminders, deadlines and the bell stay until dismissed, each with
    // its own buzz; comments are quiet and fold into one notification per task.
    const look = LOOKS[msg.data.type] || {};
    const important = msg.data.important === '1' || msg.data.type === 'todo_reminder' || msg.data.type === 'todo_deadline';
    const taskId = msg.data.taskId || msg.data.todoId || msg.data.conversationId || '';
    const tag = look.group && taskId
      ? `${look.group}-${taskId}`
      : msg.data.tag || (msg.data.type ? `${msg.data.type}-${taskId}` : undefined);

    let title = msg.title;
    let count = 1;
    if (look.group && tag) {
      const earlier = await self.registration.getNotifications({ tag });
      count = earlier.reduce((most, n) => Math.max(most, (n.data && n.data.groupCount) || 1), 0) + 1;
      if (count > 1) title = `${count} new ${look.group} on this task`;
    }

    await self.registration.showNotification(title, {
      body: msg.body,
      icon: look.icon || '/icon-192.png',
      badge: '/badge-96.png',
      image: look.banner,
      tag,
      renotify: !!tag,
      data: Object.assign({}, msg.data, { groupCount: count }),
      // Loud = reminders and deadlines (the server also marks them important): long buzz, stay until dismissed, ring
      // again on every repeat. Quiet = no sound, no buzz. Android lets a web notification choose only silent or not,
      // so "different sound" here means the important ones ring and the small ones do not.
      silent: !!look.quiet && !important,
      vibrate: look.quiet && !important ? undefined : (look.vibrate || [80, 40, 80]),
      requireInteraction: !!look.stay,
      // A finished step waits for a decision ("Go ahead"); a reminder or deadline can be finished or snoozed.
      actions: buttonsFor(look, msg.data),
    });
  })());
});

// Show what a notification is about: focus an open window, or start the app on it. The one-tap links belong to the
// buttons only, so they are kept out of the address.
async function openFromNotification(data) {
  const safe = Object.assign({}, data);
  delete safe.doneUrl;
  delete safe.snoozeUrl;
  delete safe.quickUrl;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
  if (existing) {
    await existing.focus();
    existing.postMessage({ source: 'taskhub-push', kind: 'open', payload: { data: safe } });
    return;
  }
  // Cold start: the app reads ?notif= on launch and navigates there.
  await self.clients.openWindow(`/?notif=${encodeURIComponent(JSON.stringify(safe))}`);
}

// "Done" or "Snooze" tapped on a reminder or deadline. The server answers { ok, title, ... }. A short confirmation is
// shown and then closed. When it cannot be done from here (the link expired, no network, or the to-do needs a review)
// the app opens on the task instead, so the person can do it there; nothing fails silently.
async function quickTodoAction(action, url, data) {
  let result = null;
  try {
    const response = await fetch(url, { method: 'POST' });
    result = await response.json().catch(() => null);
  } catch (e) {
    result = null;
  }
  if (!result || !result.ok) {
    await openFromNotification(data);
    return;
  }
  await self.registration.showNotification(action === 'done' ? 'Done' : `Snoozed for ${result.minutes || 10} min`, {
    body: result.title || data.body || '',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: 'quick-result',
    silent: true,
    requireInteraction: false,
  });
  await new Promise((resolve) => setTimeout(resolve, 4000));
  (await self.registration.getNotifications({ tag: 'quick-result' })).forEach((n) => n.close());
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};

  if (event.action === 'go' && data.quickUrl) {
    event.waitUntil(
      fetch(data.quickUrl, { method: 'POST', mode: 'no-cors' })
        .then(() => self.registration.showNotification('Sent: go ahead', { body: data.body || '', icon: '/icon-192.png', tag: 'step-go', requireInteraction: false }))
        .catch(() => self.clients.openWindow(`/?notif=${encodeURIComponent(JSON.stringify(data))}`))
    );
    return;
  }

  // The Done and Snooze buttons: do it from here, without opening the app.
  const link = event.action === 'done' ? data.doneUrl : event.action === 'snooze' ? data.snoozeUrl : null;
  if (link) {
    event.waitUntil(quickTodoAction(event.action, link, data));
    return;
  }

  event.waitUntil(openFromNotification(data));
});

// Allows the page to activate an updated worker immediately.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
