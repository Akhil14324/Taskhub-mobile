import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';

// Businesses and their departments (GET /api/departments/structure), shared by every place that shows them.
let cache = { user: null, data: null };
let inflight = null;
const listeners = new Set();

/** What was last loaded, for code outside React (null until then). */
export const cachedStructure = () => cache.data;

export function loadStructure(userId) {
  if (!inflight || inflight.user !== userId) {
    const promise = api.get('/departments/structure', { __skipOops: true })
      .then((res) => { cache = { user: userId, data: res.data }; listeners.forEach((fn) => fn(cache)); return res.data; })
      .finally(() => { if (inflight?.promise === promise) inflight = null; });
    inflight = { user: userId, promise };
  }
  return inflight.promise;
}

/** { structure, reload }. `structure` is null until it arrives (or on a server without departments). */
export default function useStructure(enabled = true) {
  const { user } = useAuth();
  const id = user?.id;
  const [state, setState] = useState(cache);
  useEffect(() => {
    listeners.add(setState);
    return () => { listeners.delete(setState); };
  }, []);
  useEffect(() => { if (enabled && id) loadStructure(id).catch(() => {}); }, [enabled, id]);
  const reload = useCallback(() => (id ? loadStructure(id).catch(() => null) : null), [id]);
  return { structure: state.user === id ? state.data : null, reload };
}

/** "VGrand Infra › Finance & Accounts" for a placement. */
export function placeName(structure, businessId, departmentId) {
  const business = structure?.businesses.find((b) => b.id === businessId);
  if (!business) return 'Unclassified';
  return `${business.name} › ${business.departments.find((d) => d.id === departmentId)?.name || 'Unclassified'}`;
}
