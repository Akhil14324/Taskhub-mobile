import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import { useChat } from '../context/ChatContext';

// The boards the person may see (GET /api/boards), shared by the sidebar and the Boards home, refreshed when
// any board changes shape (board:changed).
let cache = null;
const listeners = new Set();
let inflight = null;
let failed = false;
const failListeners = new Set();
const setFailed = (v) => { failed = v; failListeners.forEach((fn) => fn(v)); };

// A failed list (server waking up, a dropped connection) is asked again a few times before giving up, so the
// boards panel is never left empty with nothing to click.
async function fetchBoards(tries = 3) {
  for (let i = 0; ; i += 1) {
    try {
      return await api.get('/boards', { __skipOops: true });
    } catch (err) {
      const status = err?.response?.status;
      if (i >= tries - 1 || status === 401 || status === 403) throw err;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
}

async function load() {
  if (!inflight) {
    inflight = fetchBoards()
      .then((res) => {
        cache = res.data.boards || [];
        setFailed(false);
        listeners.forEach((fn) => fn(cache));
        return cache;
      })
      .catch((err) => { if (!cache) setFailed(true); throw err; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

export function refreshBoards() {
  return load().catch(() => cache);
}

// The catalog of column types (GET /api/boards/catalog) changes only with a deploy: fetched once per session.
let catalog = null;
let catalogInflight = null;
export function loadCatalog() {
  if (catalog) return Promise.resolve(catalog);
  if (!catalogInflight) {
    catalogInflight = api.get('/boards/catalog', { __skipOops: true })
      .then((res) => { catalog = res.data; return catalog; })
      .finally(() => { catalogInflight = null; });
  }
  return catalogInflight;
}

export function useCatalog() {
  const [value, setValue] = useState(catalog);
  useEffect(() => {
    let alive = true;
    if (!catalog) loadCatalog().then((c) => alive && setValue(c)).catch(() => {});
    return () => { alive = false; };
  }, []);
  return value;
}

export default function useBoards() {
  const { subscribe } = useChat();
  const [boards, setBoards] = useState(cache || []);
  const [loading, setLoading] = useState(!cache);
  const [error, setError] = useState(failed);

  useEffect(() => {
    listeners.add(setBoards);
    failListeners.add(setError);
    load().catch(() => {}).finally(() => setLoading(false));
    return () => { listeners.delete(setBoards); failListeners.delete(setError); };
  }, []);

  useEffect(() => subscribe('board:changed', () => { load().catch(() => {}); }), [subscribe]);

  // A list that failed (server down, no network) loads again by itself when the live connection comes
  // back, the network returns or the app is brought back into view, so the boards panel never stays empty.
  const { connected } = useChat();
  useEffect(() => { if (connected && failed) load().catch(() => {}); }, [connected]);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return undefined;
    const again = () => { if (failed && document.visibilityState !== 'hidden') load().catch(() => {}); };
    window.addEventListener('online', again);
    document.addEventListener?.('visibilitychange', again);
    return () => { window.removeEventListener('online', again); document.removeEventListener?.('visibilitychange', again); };
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    return refreshBoards().finally(() => setLoading(false));
  }, []);
  return { boards, loading, error: error && !boards.length, refresh };
}
