import axios from 'axios';
import * as SecureStore from '../utils/secureStorage';
import { showToast, emit, askGate } from '../utils/events';
import { API_URL } from '../config';
import { busyStart, busyEnd } from '../utils/busy';

const MAX_RETRIES = 2;
const NETWORK_TOAST_GAP_MS = 10000;
let lastNetworkToast = 0;

const api = axios.create({
  baseURL: API_URL,
  timeout: 20000,
});


/**
 * One 401 is not proof that the sign-in is over (a request that raced a token renewal, a hiccup behind the
 * proxy). Ask the server about the session itself before signing the person out and wiping their screen.
 * Only a clear "401 for the session" counts; a network failure or any other answer keeps them signed in.
 */
async function sessionIsDead(token) {
  if (!token) return true;
  try {
    await axios.get(`${API_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` }, timeout: 10000 });
    return false;
  } catch (e) {
    return e.response?.status === 401;
  }
}

/** A request counts as "busy" for the loading bar until it finally settles (retries do not count twice). */
function settle(config) {
  if (config?.__busy) {
    config.__busy = false;
    busyEnd();
  }
}

api.interceptors.request.use(async (config) => {
  if (!config.__skipOops && !config.__busy) {
    config.__busy = true;
    busyStart();
  }
  try {
    const token = await SecureStore.getItemAsync('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      config.__token = token;
    }
  } catch (e) {
    // ignore
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    settle(response.config);
    return response;
  },
  async (error) => {
    // A 401 about a password (a wrong current password, a failed sign-in) says nothing about the session.
    if (error.response?.status === 401 && !/password/i.test(error.response.data?.error || '')) {
      try {
        // Only drop the session if the rejected request used the token that is still stored. A slow request
        // sent with the OLD token (or with none) must not wipe the one saved by a login that happened meanwhile.
        const current = await SecureStore.getItemAsync('token');
        if ((current || null) === (error.config?.__token || null) && (await sessionIsDead(current))) {
          await SecureStore.deleteItemAsync('token');
          await SecureStore.deleteItemAsync('user');
          // Tell the app at once, or it stays on its screens with nothing able to load (blank pages).
          emit('auth:expired');
        }
      } catch (e) {
        // ignore
      }
    }

    const config = error.config;
    const status = error.response?.status;
    const isCanceled = error.code === 'ERR_CANCELED' || error.name === 'CanceledError';
    const isNetworkError = error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
    const isTransient = isNetworkError || status === 502 || status === 503 || status === 504;

    // The gate on finishing a department task (backend 409 gate_open): predecessors are still open. Ask once, with a
    // reason box, and send the same request again with `override_reason`. Every tick, status change and Kanban move
    // comes through here, so no screen has to handle it itself. "Not yet" rejects with the original error.
    if (config && status === 409 && error.response?.data?.code === 'gate_open' && !config.__gateAsked) {
      config.__gateAsked = true;
      const reason = await askGate(error.response.data.blocking || []);
      if (reason) {
        let body = config.data;
        try { body = typeof body === 'string' ? JSON.parse(body || '{}') : (body || {}); } catch { body = {}; }
        config.data = JSON.stringify({ ...body, override_reason: reason });
        return api(config);
      }
    }

    // Transient failures (flaky connection, server waking up, a deploy in progress) on
    // read requests are retried quietly so the user never notices them.
    if (config && !isCanceled && isTransient && (config.method || 'get').toLowerCase() === 'get') {
      config.__retryCount = (config.__retryCount || 0) + 1;
      if (config.__retryCount <= MAX_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 600 * config.__retryCount));
        return api(config);
      }
    }
    settle(config);

    // Never throw the user onto a full-screen error page; callers handle their own errors.
    // For user-initiated requests show one throttled toast instead.
    if (isTransient && !isCanceled && !config?.__skipOops) {
      const now = Date.now();
      if (now - lastNetworkToast > NETWORK_TOAST_GAP_MS) {
        lastNetworkToast = now;
        showToast('Connection problem. Please check your internet and try again.');
      }
    }

    return Promise.reject(error);
  }
);

export { API_URL };
// One click = one create. While a POST is on its way, the same POST (same address, same body) is not sent again:
// the repeat gets the first one's answer. This is what stops "New group" pressed five times making five groups.
// Toggles and reactions are left out (pressing them twice on purpose means "undo"), and so are uploads.
const inflight = new Map();
const REPEATABLE = /\/(toggle|react|vote)(\/|$|\?)/;
const rawPost = api.post.bind(api);
api.post = (url, data, config) => {
  const isForm = typeof FormData !== 'undefined' && data instanceof FormData;
  if (isForm || config?.__allowRepeat || REPEATABLE.test(url)) return rawPost(url, data, config);
  let key;
  try { key = `${url}\n${JSON.stringify(data ?? null)}`; } catch { return rawPost(url, data, config); }
  if (inflight.has(key)) return inflight.get(key);
  const p = rawPost(url, data, config).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
};

export default api;
