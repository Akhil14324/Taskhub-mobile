import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import * as SecureStore from '../utils/secureStorage';
import api from '../api/client';
import { on, showToast } from '../utils/events';
import { setupPushNotifications, teardownPushNotifications } from '../services/notifications';
import { setCacheOwner } from '../utils/screenCache';

const AuthContext = createContext(null);

const STORAGE_READ_MS = 1500;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Set while a super admin has the app open as someone else: their own name, to offer the way back.
  const [actingFrom, setActingFrom] = useState(null);

  const fetchMe = useCallback(async () => {
    let token;
    try {
      token = await SecureStore.getItemAsync('token');
    } catch {
      token = null;
    }
    if (!token) return;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await api.get('/auth/me', { signal: controller.signal, __skipOops: true });
      // The server renews a sign-in older than a day (sliding session): keep the new token, unless another
      // sign-in replaced the one this check was made with.
      if (res.data.token) {
        try {
          const now = await SecureStore.getItemAsync('token');
          if (now === token) await SecureStore.setItemAsync('token', res.data.token);
        } catch {}
      }
      setUser(res.data.user);
      try {
        await SecureStore.setItemAsync('user', JSON.stringify(res.data.user));
      } catch {}
    } catch (err) {
      const status = err.response?.status;
      if (err.code === 'ERR_CANCELED' || err.name === 'CanceledError' || err.name === 'AbortError') {
        console.warn('[auth] session validation timed out');
      } else if (![401, 403, 404].includes(status)) {
        // Offline, the server waking up, or too many requests — keep the cached session.
        console.warn('[auth] could not validate session:', err.message);
      } else {
        // Skip when a newer login replaced the token while this check was running.
        let stillSame = true;
        // (No token at all means the API client has already dropped this one.)
        try { const now = await SecureStore.getItemAsync('token'); stillSame = !now || now === token; } catch {}
        if (stillSame) {
          try {
            await SecureStore.deleteItemAsync('token');
            await SecureStore.deleteItemAsync('user');
          } catch {}
          setUser(null);
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }, []);

  const restoreSession = useCallback(async () => {
    const readStorage = async () => {
      try {
        const token = await SecureStore.getItemAsync('token');
        const stored = await SecureStore.getItemAsync('user');
        return { token, user: stored ? JSON.parse(stored) : null };
      } catch {
        return { token: null, user: null };
      }
    };

    // A slow storage read (a busy phone at start-up) used to count as "no session" and sent people to the
    // sign-in screen; it now waits for the read, which finishes on its own, instead of guessing.
    const timeout = new Promise((resolve) =>
      setTimeout(() => resolve(null), STORAGE_READ_MS)
    );

    let { token, user: storedUser } = (await Promise.race([readStorage(), timeout])) || (await readStorage());
    // A super admin looking at the app as someone else keeps their own session aside (see loginAs below).
    let adminName = null;
    try {
      const adminToken = await SecureStore.getItemAsync('admin_token');
      const adminUser = await SecureStore.getItemAsync('admin_user');
      if (adminToken && !token) {
        // The borrowed session ended (it lasts four hours): go back to their own.
        await SecureStore.setItemAsync('token', adminToken);
        if (adminUser) await SecureStore.setItemAsync('user', adminUser);
        await SecureStore.deleteItemAsync('admin_token');
        await SecureStore.deleteItemAsync('admin_user');
        token = adminToken;
        storedUser = adminUser ? JSON.parse(adminUser) : null;
      } else if (adminToken) {
        adminName = (adminUser ? JSON.parse(adminUser)?.name : null) || 'your account';
      }
    } catch { /* storage not readable: an ordinary session */ }
    setActingFrom(adminName);
    // A remembered person without a token cannot load anything: show the sign-in screen, not empty pages.
    setUser(token ? storedUser : null);
    setLoading(false);

    if (token) {
      fetchMe();
      // Never while acting as someone else: it would move this device's notifications to that person.
      if (!adminName) {
        setupPushNotifications().catch((err) => {
          console.warn('[auth] Push notification setup failed on session restore:', err.message);
        });
      }
    }
  }, [fetchMe]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  // A tab left open for days still renews its sign-in: check every 6 hours and whenever the app comes back
  // into view (at most once an hour), so the 7-day token never runs out under someone using the app.
  useEffect(() => {
    if (!user || typeof window === 'undefined') return undefined;
    let last = Date.now();
    const check = () => { last = Date.now(); fetchMe(); };
    const timer = setInterval(check, 6 * 3600 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 3600 * 1000) check();
    };
    document.addEventListener?.('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener?.('visibilitychange', onVisible); };
  }, [user ? user.id : null, fetchMe]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server refused the session (see api/client.js): leave the signed-in screens straight away.
  const userRef = useRef(null);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => on('auth:expired', async () => {
    try {
      if (await SecureStore.getItemAsync('token')) return; // someone signed in again meanwhile
      // A borrowed session (super admin acting as someone) ended: starting again restores their own.
      if (await SecureStore.getItemAsync('admin_token')) {
        if (typeof window !== 'undefined') window.location.reload();
        return;
      }
    } catch { /* storage not readable: sign out */ }
    if (userRef.current) {
      showToast('You were signed out. Please sign in again.');
      // Remember the screen so signing in again brings the person back to it, not to the start page.
      try {
        const here = window.location.pathname + window.location.search;
        if (!/^\/(login|signup|forgot-password|legal|oops)/.test(here)) window.sessionStorage.setItem('taskhub:returnTo', here);
      } catch { /* not a browser */ }
    }
    userRef.current = null;
    setUser(null);
  }), []);

  const login = async (token, userData) => {
    try {
      await SecureStore.deleteItemAsync('admin_token');
      await SecureStore.deleteItemAsync('admin_user');
    } catch {}
    setActingFrom(null);
    await SecureStore.setItemAsync('token', token);
    await SecureStore.setItemAsync('user', JSON.stringify(userData));
    setUser(userData);
    setupPushNotifications().catch((err) => {
      console.warn('[auth] Push notification setup failed:', err.message);
    });
  };

  // Personal settings: applied at once, then saved to the account so they follow it to other devices.
  const updatePreferences = useCallback(async (patch) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, preferences: { ...(prev.preferences || {}), ...patch } };
      SecureStore.setItemAsync('user', JSON.stringify(next)).catch(() => {});
      return next;
    });
    try {
      await api.put('/users/me/preferences', patch, { __skipOops: true });
    } catch (err) {
      console.warn('[auth] could not save preferences:', err.message);
    }
  }, []);

  // Super admin only: open the app as another person. Their own session is put aside and the page starts again,
  // so every list, board and chat loads as that person. The server checks who may do this and writes it down.
  const loginAs = async (userId) => {
    const res = await api.post(`/access/login-as/${userId}`);
    const myToken = await SecureStore.getItemAsync('token');
    const myUser = await SecureStore.getItemAsync('user');
    await SecureStore.setItemAsync('admin_token', myToken);
    await SecureStore.setItemAsync('admin_user', myUser || '');
    await SecureStore.setItemAsync('token', res.data.token);
    await SecureStore.setItemAsync('user', JSON.stringify(res.data.user));
    if (typeof window !== 'undefined') window.location.reload();
  };

  const returnToMine = async () => {
    const adminToken = await SecureStore.getItemAsync('admin_token');
    const adminUser = await SecureStore.getItemAsync('admin_user');
    if (!adminToken) return;
    await SecureStore.setItemAsync('token', adminToken);
    if (adminUser) await SecureStore.setItemAsync('user', adminUser);
    await SecureStore.deleteItemAsync('admin_token');
    await SecureStore.deleteItemAsync('admin_user');
    if (typeof window !== 'undefined') window.location.reload();
  };

  const logout = async () => {
    // Signing out while acting as someone else just goes back to the super admin's own account.
    if (actingFrom) { await returnToMine(); return; }
    await teardownPushNotifications();
    await SecureStore.deleteItemAsync('token');
    await SecureStore.deleteItemAsync('user');
    setUser(null);
  };

  // Before any screen below renders: what one person saw is never shown to another.
  setCacheOwner(user?.id);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser: fetchMe, updatePreferences, loginAs, returnToMine, actingFrom }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
