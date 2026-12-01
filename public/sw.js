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

    // Reminders and the bell on a task stay on screen until dismissed and buzz longer.
    const loud = ['todo_reminder', 'todo_nudge', 'todo_deadline'].includes(msg.data.type);
    const tag = msg.data.tag || (msg.data.type ? `${msg.data.type}-${msg.data.taskId || msg.data.todoId || msg.data.conversationId || ''}` : undefined);
    await self.registration.showNotification(msg.title, {
      body: msg.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag,
      renotify: !!tag,
      data: msg.data,
      // A reminder buzzes longer and stays on screen until it is dismissed, so it is not missed.
      vibrate: loud ? [250, 120, 250, 120, 500, 120, 500] : [80, 40, 80],
      requireInteraction: loud,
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
