import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import { useAuth } from './AuthContext';
import { compileGlossary } from '../utils/glossary';
import seed from '../data/glossarySeed.json';

/**
 * The short forms (backend glossary_terms, GET /api/glossary) loaded once and kept here, compiled for matching.
 * Until the server answers, or when it has no glossary yet, the bundled list (the same 119 terms) is used so the
 * app never shows an empty card. Leadership and department editors add, change and remove terms (`save`, `remove`).
 */
const GlossaryContext = createContext({ terms: seed, matcher: compileGlossary(seed), reload: () => {}, save: async () => {}, remove: async () => {}, canEdit: false });
export const useGlossary = () => useContext(GlossaryContext);

export function GlossaryProvider({ children }) {
  const { user } = useAuth();
  const [terms, setTerms] = useState(seed);
  const [canEdit, setCanEdit] = useState(false);
  const reload = useCallback(async () => {
    try {
      const r = await api.get('/glossary', { __skipOops: true });
      const list = Array.isArray(r.data) ? r.data : r.data?.terms;
      if (Array.isArray(list) && list.length) setTerms(list.map((t) => ({ ...t, aliases: Array.isArray(t.aliases) ? t.aliases : [] })));
      if (typeof r.data?.can_edit === 'boolean') setCanEdit(r.data.can_edit);
    } catch { /* the bundled list stays */ }
  }, []);
  useEffect(() => { if (user?.id) reload(); }, [user?.id, reload]);
  const save = useCallback(async (term) => {
    const body = { abbr: term.abbr.trim(), full_form: term.full_form.trim(), meaning: (term.meaning || '').trim(), aliases: term.aliases || [] };
    if (term.id && term.id > 0) await api.patch(`/glossary/${term.id}`, body, { __skipOops: true });
    else await api.post('/glossary', body, { __skipOops: true });
    await reload();
  }, [reload]);
  const remove = useCallback(async (term) => { await api.delete(`/glossary/${term.id}`, { __skipOops: true }); await reload(); }, [reload]);
  const matcher = useMemo(() => compileGlossary(terms), [terms]);
  const value = useMemo(() => ({ terms, matcher, reload, save, remove, canEdit: canEdit || !!user?.is_leader || !!user?.is_owner }), [terms, matcher, reload, save, remove, canEdit, user?.is_leader, user?.is_owner]);
  return <GlossaryContext.Provider value={value}>{children}</GlossaryContext.Provider>;
}
