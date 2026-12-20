import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import api from '../../api/client';
import { useChat } from '../../context/ChatContext';
import { useColors } from '../../context/ThemeContext';
import { showToast } from '../../utils/events';

/**
 * Task codes (backend services/taskCodes.js): <department letter><category number>.<step number>, e.g. C12.07. They are worked
 * out on the server from the positions, so they change when steps are moved; this keeps the last answer for each business
 * and asks again when a task changes. `codeOf(id)` is plain (no hook) so any row can use it; `useTaskCodes` re-renders the
 * screen that owns it when the codes arrive.
 */
const store = new Map();
export const codeOf = (id) => (id == null ? null : store.get(Number(id)) || null);

/**
 * Where a task stands among its siblings, from the codes: steps share the part before the dot (C12.03 among C12.*),
 * categories share a department letter (C12 among C*). Returns { index, count } counted from 0, or null when unknown.
 * Never read a position out of the number in a code: codes can skip numbers, and a category has no step number.
 */
export function placeOf(id) {
  const code = codeOf(id);
  if (!code) return null;
  const dot = code.indexOf('.');
  const isStep = dot > 0;
  const head = isStep ? code.slice(0, dot) : code.replace(/\d+$/, '');
  const key = (c) => parseInt(isStep ? c.slice(c.indexOf('.') + 1) : c.replace(/^\D+/, ''), 10) || 0;
  const mates = [];
  for (const [tid, c] of store) {
    if (isStep ? (c.startsWith(`${head}.`)) : (!c.includes('.') && c.replace(/\d+$/, '') === head)) mates.push({ tid, n: key(c) });
  }
  mates.sort((a, b) => a.n - b.n);
  const index = mates.findIndex((m) => m.tid === Number(id));
  return index < 0 ? null : { index, count: mates.length };
}

export function useTaskCodes(businessId) {
  const { subscribe } = useChat();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!businessId) return undefined;
    let live = true; let timer = null;
    const load = () => api.get('/department-tools/codes', { params: { business_id: businessId }, __skipOops: true })
      .then((r) => { if (!live) return; store.clear(); for (const [id, c] of Object.entries(r.data || {})) store.set(Number(id), c); setTick((t) => t + 1); })
      .catch(() => {});
    load();
    const later = () => { clearTimeout(timer); timer = setTimeout(load, 900); };
    // A linked task was ticked anywhere: say what it unblocked (the server sends the names with the event).
    const onProgramme = (p) => { if (p?.kind === 'done' && p.unblocked?.length) showToast({ message: `Unblocked: ${p.unblocked.slice(0, 3).join('; ')}${p.unblocked.length > 3 ? ` and ${p.unblocked.length - 3} more` : ''}` }); later(); };
    const off = [subscribe('todo:changed', later), subscribe('programme:changed', onProgramme)];
    return () => { live = false; clearTimeout(timer); off.forEach((f) => f && f()); };
  }, [businessId, subscribe]);
  return tick;
}

/** The code as small type before a title. Renders nothing when the task has no code. */
export function CodeTag({ id, style }) {
  const colors = useColors();
  const code = codeOf(id);
  if (!code) return null;
  return <Text accessibilityLabel={`Code ${code}`} style={[{ fontSize: 12, fontWeight: '800', color: colors.brand[700] || colors.gray[600], letterSpacing: 0.2 }, style]}>{code}</Text>;
}
