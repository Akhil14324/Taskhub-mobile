import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';

/** The programme id for a business (null when it has none). */
export function useProgrammeId(businessId) {
  const [state, setState] = useState({ id: undefined, businessId: null });
  useEffect(() => {
    let live = true;
    if (!businessId) { setState({ id: null, businessId }); return undefined; }
    api.get('/programmes/current', { params: { businessId }, __skipOops: true })
      .then((r) => { if (live) setState({ id: r.data?.id || null, businessId }); })
      .catch(() => { if (live) setState({ id: null, businessId }); });
    return () => { live = false; };
  }, [businessId]);
  return state.businessId === businessId ? state.id : undefined;
}

/**
 * Everything the road to opening screens draw from: the road summary, every activity and every link. Reloads when the
 * server says the programme changed (a tick anywhere, a recalculation) and when a to-do changes.
 */
export default function useRoad(programmeId) {
  const { subscribe } = useChat();
  const [road, setRoad] = useState(null);
  const [acts, setActs] = useState(null);
  const [links, setLinks] = useState([]);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const timer = useRef(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!programmeId) return;
    const mine = ++seq.current;
    try {
      const [r, a, l, b] = await Promise.all([
        api.get(`/programmes/${programmeId}/road`, { __skipOops: true }),
        api.get(`/programmes/${programmeId}/activities`, { __skipOops: true }),
        api.get(`/programmes/${programmeId}/links`, { __skipOops: true }),
        api.get(`/programmes/${programmeId}/board`, { __skipOops: true }),
      ]);
      if (mine !== seq.current) return;
      // Every list row also carries what the board knows: status, blockers, who, planned dates and impact.
      const more = new Map(b.data.activities.map((x) => [x.id, x]));
      setRoad(r.data); setActs({ ...a.data, activities: a.data.activities.map((x) => ({ ...x, ...more.get(x.id) })) }); setLinks(l.data); setBoard(b.data); setError('');
    } catch (e) {
      if (mine === seq.current) setError(e?.response?.status === 404 ? 'The road to opening is not available to you.' : e?.response?.data?.error || 'Could not load the road to opening.');
    }
  }, [programmeId]);
  const later = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 700); }, [load]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe('programme:changed', later), [subscribe, later]);
  useEffect(() => subscribe('todo:changed', later), [subscribe, later]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const byId = useMemo(() => new Map((acts?.activities || []).map((a) => [a.id, a])), [acts]);
  const today = useMemo(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, []);
  return { board, road, acts: acts?.activities || null, floors: acts?.floors || [], departments: acts?.departments || [], blocks: acts?.blocks || [], links, byId, today, error, reload: load };
}
