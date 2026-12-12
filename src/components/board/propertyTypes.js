// The types offered by "+ Add property" in the task window. Each one is a board column: a property of a task and
// a column of its board are the same record (board_columns), so there is nothing to keep in step.

export const CURRENCY_FORMAT = { format: 'currency', unit: '₹', unit_side: 'left', decimals: 2 };
export const PERCENT_FORMAT = { format: 'percent', unit: '%', unit_side: 'right' };

export const PROPERTY_TYPES = [
  { key: 'text', label: 'Text', icon: 'text-outline', kind: 'text' },
  { key: 'number', label: 'Number', icon: 'calculator-outline', kind: 'numbers' },
  { key: 'status', label: 'Status', icon: 'ellipse-outline', kind: 'status' },
  { key: 'dropdown', label: 'Dropdown', icon: 'chevron-down-circle-outline', kind: 'dropdown' },
  { key: 'multi', label: 'Multi-select', icon: 'list-outline', kind: 'dropdown', settings: { multiple: true } },
  { key: 'date', label: 'Date', icon: 'calendar-outline', kind: 'date' },
  { key: 'timeline', label: 'Timeline', icon: 'git-commit-outline', kind: 'timeline' },
  { key: 'person', label: 'Person', icon: 'person-circle-outline', kind: 'person' },
  { key: 'checkbox', label: 'Checkbox', icon: 'checkbox-outline', kind: 'checkbox' },
  // Priority is a field every task already has: the property is the board's built-in Priority column.
  { key: 'priority', label: 'Priority', icon: 'flag-outline', kind: 'priority', systemKey: 'priority' },
  { key: 'email', label: 'Email', icon: 'mail-outline', kind: 'email' },
  { key: 'phone', label: 'Phone number', icon: 'call-outline', kind: 'phone' },
  { key: 'url', label: 'URL', icon: 'link-outline', kind: 'link' },
  { key: 'files', label: 'File attachment', icon: 'attach-outline', kind: 'files' },
  { key: 'currency', label: 'Currency', icon: 'cash-outline', kind: 'numbers', settings: CURRENCY_FORMAT },
  { key: 'percent', label: 'Percentage', icon: 'pie-chart-outline', kind: 'numbers', settings: PERCENT_FORMAT },
];

/** The statuses a new status property starts with (the server makes the same four). */
export const NEW_STATUS_LABELS = [
  { label: 'Not started', color: 'grey' }, { label: 'Working on it', color: 'orange' },
  { label: 'Stuck', color: 'red' }, { label: 'Done', color: 'green' },
];

// A property with the name and type of one of the task's own fields IS that field (never a second copy of it).
const OWN_FIELDS = [
  { systemKey: 'priority', kind: 'priority', name: 'priority' },
  { systemKey: 'timeline', kind: 'timeline', name: 'timeline' },
  { systemKey: 'deadline', kind: 'date', name: 'deadline' },
];

export const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

export const ownFieldFor = (kind, name) => OWN_FIELDS.find((f) => f.kind === kind && sameName(f.name, name))?.systemKey || null;

/** Kinds that can start with a value. */
export const DEFAULTABLE = new Set(['text', 'long_text', 'numbers', 'status', 'dropdown', 'date', 'timeline', 'person', 'checkbox', 'email', 'phone', 'link']);

/** A typed default put in the shape the server stores; undefined when there is none. */
export function readyDefault(kind, value) {
  if (value === undefined || value === null || value === '' || value === false) return undefined;
  if (Array.isArray(value)) return value.length ? value : undefined;
  if (kind === 'link') {
    const url = String(value.url || '').trim();
    if (!url) return undefined;
    return { url: /^(https?:\/\/|mailto:)/i.test(url) ? url : `https://${url}` };
  }
  if (kind === 'timeline') return value.start && value.end ? value : undefined;
  if (kind === 'date') return value.date ? value : undefined;
  if (typeof value === 'string') return value.trim() || undefined;
  return value;
}
