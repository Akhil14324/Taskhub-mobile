// TaskHub service worker
// - Makes the app installable and gives the shell an offline fallback.
// - Receives Firebase Cloud Messaging web pushes (data-only messages sent by the backend)
//   and shows them as system notifications, or hands them to the open app.
// API, socket, and upload traffic always goes straight to the network.
const CACHE = 'taskhub-shell-v8';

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
const LOOKS = {
  todo_reminder: { vibrate: [200, 100, 200, 100, 500], stay: true },
  todo_deadline: { vibrate: [500, 150, 500, 150, 500, 150, 900], stay: true },
  todo_nudge: { vibrate: [120, 60, 120, 60, 120], stay: true },
  todo_comment: { vibrate: [60, 40, 60], group: 'comments' },
  todo_reply: { vibrate: [60, 40, 60], group: 'comments' },
  todo_mention: { vibrate: [60, 40, 60, 40, 60], group: 'comments' },
};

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
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag,
      renotify: !!tag,
      data: Object.assign({}, msg.data, { groupCount: count }),
      vibrate: look.vibrate || [80, 40, 80],
      requireInteraction: !!look.stay,
      // A finished step waits for a decision: "Go ahead" can be answered from the notification itself.
      actions: msg.data.type === 'step_review' && msg.data.quickUrl
        ? [{ action: 'go', title: 'Go ahead' }, { action: 'open', title: 'Review' }]
        : undefined,
    });
  })());
});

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

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
    if (existing) {
      await existing.focus();
      existing.postMessage({ source: 'taskhub-push', kind: 'open', payload: { data } });
      return;
    }
    // Cold start: the app reads ?notif= on launch and navigates there.
    const url = `/?notif=${encodeURIComponent(JSON.stringify(data))}`;
    await self.clients.openWindow(url);
  })());
});

// Allows the page to activate an updated worker immediately.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
