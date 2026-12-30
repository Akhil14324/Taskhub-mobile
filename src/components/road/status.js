// The five statuses of a step and the words that go with a step card (no React). The server works the status out
// (services/programmeInsights.js); these are its colours and labels.
import { PALETTE } from '../../theme/theme';
import { fmtDate } from './model';

export const STATES = {
  done: { label: 'Completed', color: PALETTE.green.hex, ink: PALETTE.green.ink, icon: 'checkmark-circle' },
  ready: { label: 'Ready to start', color: PALETTE.blue.hex, ink: PALETTE.blue.ink, icon: 'play-circle' },
  progress: { label: 'In progress', color: PALETTE.orange.hex, ink: PALETTE.orange.ink, icon: 'time' },
  blocked: { label: 'Blocked', color: PALETTE.grey.hex, ink: PALETTE.grey.ink, icon: 'lock-closed' },
  risk: { label: 'Overdue or at risk', color: PALETTE.red.hex, ink: PALETTE.red.ink, icon: 'alert-circle' },
};
export const STATE_ORDER = ['done', 'ready', 'progress', 'blocked', 'risk'];

const short = (d) => fmtDate(d, { weekday: false });
export const whoOf = (a) => a?.responsible?.name || 'No one assigned';
export const nameOf = (a) => `${a.code ? `${a.code}  ` : ''}${a.name}`;

/** Why a step cannot start: the step it waits for that finishes last, who has it and when it is expected. */
export function blockingReason(a, byId) {
  if (a.status === 'done') return '';
  const open = (a.waiting_on || []).map((id) => byId.get(id)).filter(Boolean);
  if (!open.length) return a.state === 'blocked' && a.snet ? `Cannot start before ${short(a.snet)}` : '';
  const b = open[0];
  const more = open.length > 1 ? ` (and ${open.length - 1} more)` : '';
  return `Waits for ${b.code || b.name}${more} · ${whoOf(b)} · expected ${short(b.early_finish)}`;
}

/** Blockers: unfinished steps that something is waiting on right now, the ones holding up the most first. */
export function blockersOf(acts, byId) {
  return acts
    .filter((a) => a.status !== 'done' && !a.switched_off && (a.dependents || []).some((id) => byId.get(id)?.waiting_on?.includes(a.id)))
    .sort((x, y) => y.holds_up - x.holds_up || Number(y.is_critical) - Number(x.is_critical) || (x.early_finish || '').localeCompare(y.early_finish || ''));
}
