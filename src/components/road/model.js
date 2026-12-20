// Pure helpers for the road to opening (no React): dates, chains, the flowchart layout and the Gantt scale.
// Dates are 'YYYY-MM-DD' strings and never go through `new Date('YYYY-MM-DD')` (that shifts with the time zone).

const DAY = 86400000;
export const toNum = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY); };
export const toStr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Sat 9 Oct 2027" (weekday) or "9 Oct 2027". */
export function fmtDate(s, { weekday = true, year = true } = {}) {
  if (!s) return '';
  const n = toNum(s); const d = new Date(n * DAY);
  return `${weekday ? `${WEEKDAYS[d.getUTCDay()]} ` : ''}${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ''}`;
}
export const monthLabel = (s) => `${MONTHS[new Date(toNum(s) * DAY).getUTCMonth()]} ${String(new Date(toNum(s) * DAY).getUTCFullYear()).slice(2)}`;

export const KIND_LABEL = { work: 'Work', decision: 'Decision', approval: 'Approval', order: 'Order', delivery: 'Delivery', gate: 'Gate', milestone: 'Milestone' };
export const STATUS_LABEL = { open: 'Not started', in_progress: 'Under way', done: 'Done' };

/** How a step looks on the chart: done, under way, late, critical, waiting on others, or plain. */
export function stateOf(a, today, waiting = false) {
  if (a.status === 'done') return 'done';
  if (a.status === 'in_progress') return 'progress';
  if (a.late_start && a.late_start < today && a.status === 'open') return 'late';
  if (waiting) return 'waiting';
  if (a.is_critical) return 'critical';
  return 'open';
}

/** Everything that must finish first (dir 'up') or everything it holds up (dir 'down'), across departments, as a Set of ids. */
export function chainOf(id, links, dir) {
  const next = new Map();
  for (const l of links) {
    const [from, to] = dir === 'up' ? [l.succ, l.pred] : [l.pred, l.succ];
    if (!next.has(from)) next.set(from, []);
    next.get(from).push(to);
  }
  const seen = new Set();
  const stack = [...(next.get(id) || [])];
  while (stack.length) { const x = stack.pop(); if (seen.has(x)) continue; seen.add(x); for (const n of next.get(x) || []) stack.push(n); }
  return seen;
}

/** Longest-path levels for the steps of one block (left to right in dependency order). */
export function stepLevels(ids, links) {
  const inBlock = new Set(ids);
  const preds = new Map(ids.map((i) => [i, []]));
  for (const l of links) if (inBlock.has(l.pred) && inBlock.has(l.succ)) preds.get(l.succ).push(l.pred);
  const level = new Map();
  const visit = (i, stack = new Set()) => {
    if (level.has(i)) return level.get(i);
    if (stack.has(i)) return 0;
    stack.add(i);
    const v = preds.get(i).length ? 1 + Math.max(...preds.get(i).map((p) => visit(p, stack))) : 0;
    stack.delete(i); level.set(i, v); return v;
  };
  ids.forEach((i) => visit(i));
  return level;
}

export const DEPT_COLOR = { A: 'purple', C: 'dark_orange', F: 'green', P: 'blue', S: 'aquamarine', D: 'lipstick' };

/**
 * Level 1 of the Connections chart: one lane per department, a box per block placed left to right by the month most of
 * its steps start. Returns { width, height, lanes: [{ dept, y, h }], boxes: Map(blockId -> {x,y,w,h}) }.
 */
export function layoutBlocks({ blocks, departments, from, to, box = { w: 150, h: 64 }, gap = 14, lanePad = 18, monthW = 150 }) {
  const m0 = toNum(from);
  const months = Math.max(1, Math.round((toNum(to) - m0) / 30.4) + 1);
  const width = months * monthW + 120;
  const lanes = []; const boxes = new Map();
  let y = 40;
  for (const dept of departments) {
    const mine = blocks.filter((b) => b.department_id === dept.id).sort((a, b) => (a.first_start || '').localeCompare(b.first_start || '') || a.sort - b.sort);
    const rows = []; // right edge of the last box per row
    for (const b of mine) {
      const mid = b.first_start && b.last_finish ? (toNum(b.first_start) + toNum(b.last_finish)) / 2 : m0;
      const x = Math.max(110, 110 + ((mid - m0) / 30.4) * monthW - box.w / 2);
      let r = rows.findIndex((edge) => x >= edge + gap);
      if (r < 0) { rows.push(0); r = rows.length - 1; }
      rows[r] = x + box.w;
      boxes.set(b.id, { x, y: y + lanePad + r * (box.h + gap), w: box.w, h: box.h });
    }
    const h = lanePad * 2 + Math.max(1, rows.length) * (box.h + gap) - gap;
    lanes.push({ dept, y, h });
    y += h + 10;
  }
  return { width, height: y + 20, lanes, boxes, months, m0, monthW };
}

/** Level 2: the steps of one block laid out left to right by dependency level. */
export function layoutSteps(steps, links, { w = 190, h = 46, gx = 36, gy = 12 } = {}) {
  const level = stepLevels(steps.map((s) => s.id), links);
  const cols = new Map();
  for (const s of [...steps].sort((a, b) => (a.early_start || '').localeCompare(b.early_start || ''))) {
    const l = level.get(s.id) || 0;
    if (!cols.has(l)) cols.set(l, []);
    cols.get(l).push(s);
  }
  const pos = new Map();
  let maxRows = 0;
  for (const [l, list] of cols) { list.forEach((s, i) => pos.set(s.id, { x: 12 + l * (w + gx), y: 12 + i * (h + gy), w, h })); maxRows = Math.max(maxRows, list.length); }
  return { pos, width: 24 + (Math.max(0, ...cols.keys()) + 1) * (w + gx), height: 24 + maxRows * (h + gy) };
}

/** A smooth connector from the right of one box to the left of another. */
export function curve(a, b) {
  const x1 = a.x + a.w; const y1 = a.y + a.h / 2; const x2 = b.x; const y2 = b.y + b.h / 2;
  const dx = Math.max(24, Math.abs(x2 - x1) / 2);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}

/** The Gantt scale: pixels per day for a zoom, and the x of a date. */
export function ganttScale({ from, to, zoom = 'weeks' }) {
  const pxPerDay = zoom === 'months' ? 2.2 : zoom === 'weeks' ? 7 : 22;
  const start = toNum(from);
  return { pxPerDay, start, width: Math.max(600, (toNum(to) - start + 14) * pxPerDay), x: (d) => (toNum(d) - start) * pxPerDay };
}

/** Rows grouped by floor or department, each group's rows in start order. Returns [{ key, label, rows }]. */
export function groupRows(activities, by, { floors = [], departments = [] } = {}) {
  const groups = new Map();
  const labelOf = by === 'floor' ? (a) => a.floor || 'Whole building' : (a) => a.department || 'Other';
  for (const a of activities) { const k = labelOf(a); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
  const order = by === 'floor' ? ['Cellar', 'CEL', 'GF', 'F1', 'F2', 'F3', 'F4', 'ROOF', 'Whole building'] : departments.map((d) => d.name);
  const keys = [...groups.keys()].sort((x, y) => (order.indexOf(x) + 1 || 99) - (order.indexOf(y) + 1 || 99) || x.localeCompare(y));
  const floorName = new Map(floors.map((f) => [f.code, f.name]));
  return keys.map((k) => ({ key: k, label: by === 'floor' ? floorName.get(k) || k : k, rows: groups.get(k).sort((a, b) => (a.early_start || '').localeCompare(b.early_start || '') || a.id - b.id) }));
}

/** The Floors grid columns an activity falls under, from its words. */
export const FLOOR_STAGES = ['Slab', 'Walls', 'First fix', 'Ceiling', 'Finishes', 'Ready'];
export function floorStage(a) {
  const n = `${a.name} ${a.area || ''}`.toLowerCase();
  if (/ready|handover|snag|commission|certif/.test(n)) return 'Ready';
  if (/finish|paint|flooring|tiles?\b|furniture|fit-?out|joinery|glazing/.test(n)) return 'Finishes';
  if (/ceiling|false ceiling/.test(n)) return 'Ceiling';
  if (/first fix|conduit|piping|duct|cable|sleeve|embed|plumb|sprinkler|wiring|mep/.test(n)) return 'First fix';
  if (/wall|brick|plaster|block/.test(n)) return 'Walls';
  return 'Slab';
}

/** Today's amber / red rule for the opening card. */
export const openingTone = (float) => (float == null ? 'grey' : float < 0 ? 'red' : float < 10 ? 'amber' : 'green');
export const rupees = (n) => (n == null ? '' : `Rs ${Math.round(n).toLocaleString('en-IN')}`);
