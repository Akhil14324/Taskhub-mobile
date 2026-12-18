// Ready-made plans for a department: a tree of tasks and steps made in one go by "Start from a plan".
// A node: { title, days?, parallel?, alongside?, children? }. `days` is a suggested length; `parallel` lays a node's
// steps side by side instead of one after another; `alongside` runs a step next to the one before it (both wait for
// the same earlier step, and the next step waits for both). A plan with `parallel: true` runs its top-level parts side
// by side. The dates are only suggestions; with "Each step waits for the one before it" the steps are also linked
// (Dependent on), so a step is Blocked until what it waits for is done (see linksOf). A node may also carry `key` and
// `after: [keys]` to wait for steps elsewhere in the plan (another trade, civil works).
import { addDays } from '../../utils/dates';

// The ten steps of one service (fire, oxygen, plumbing ...) on a hospital site; `who` names the vendor's trade and
// `key` links it to civil works: the civil contractor makes the service openings once every trade has coordinated
// with them, and a trade's site is ready only after those openings. A trade's drawings start from the architect's
// working drawings (`arch_working`, see ARCHITECTURE).
const TRADES = [['Fire Safety', 'Fire safety', 'fire'], ['Medical Oxygen', 'Medical oxygen', 'oxygen'], ['Plumbing', 'Plumbing', 'plumbing'], ['Electrical', 'Electrical', 'electrical'], ['HVAC', 'HVAC', 'hvac']];
const serviceSteps = (who, key) => [
  { title: `${who}: vendor identification`, days: 5 },
  { title: `${who}: vendor contact`, days: 2 },
  { title: `${who}: requirement discussion`, days: 3 },
  { title: `${who}: vendor negotiation`, days: 5 },
  { title: `${who}: vendor finalization`, days: 3 },
  { title: `${who}: coordination with the civil contractor`, days: 5, key: key && `${key}_coord` },
  { title: `${who}: drawing preparation and approval`, days: 10, alongside: true, after: key ? ['arch_working'] : undefined },
  { title: `${who}: site readiness`, days: 5, after: key ? ['civil_openings'] : undefined },
  { title: `${who}: execution`, days: 30 },
  { title: `${who}: inspection and final approval`, days: 5 },
];

// The architect's part of a hospital: the layout comes first, and civil's structural drawings and every trade's
// drawings wait for the working drawings (`arch_working`).
const ARCHITECTURE = { title: 'Architecture', children: [
  { title: 'Architecture: brief and space requirements (OT, ICU, wards, OPD)', days: 5 },
  { title: 'Architecture: concept design and layout (zoning, patient and staff flow)', days: 10 },
  { title: 'Architecture: design approval by management', days: 3 },
  { title: 'Architecture: approval drawings for the building plan', days: 7 },
  { title: 'Architecture: working drawings (plans, sections, elevations)', days: 14, key: 'arch_working' },
  { title: 'Architecture: coordination with the structural and services drawings', days: 7 },
  { title: 'Architecture: interior and finish drawings', days: 10 },
] };

export const PLANS = [
  {
    id: 'hospital_workflow',
    name: 'Hospital construction workflow',
    description: 'Architecture first, then one work category per service, each with its own steps from finding the vendor to the final inspection. The categories run side by side; inside each, a step waits for the one before it (coordination with the civil contractor and the drawings run together). Civil\'s structural drawings and every service\'s drawings wait for the architect\'s working drawings.',
    parallel: true,
    goal: 'Construction',
    tree: () => [
      ARCHITECTURE,
      ...TRADES.map(([title, who, key]) => ({ title, children: serviceSteps(who, key) })),
      { title: 'Civil Construction', children: [
        { title: 'Civil: contractor identification', days: 7 },
        { title: 'Civil: contractor negotiation and finalization', days: 7 },
        { title: 'Civil: structural drawings approval', days: 14, after: ['arch_working'] },
        { title: 'Civil: site preparation', days: 10 },
        { title: 'Civil: foundation', days: 25 },
        { title: 'Civil: structure', days: 60 },
        { title: 'Civil: service openings for the other vendors', days: 10, alongside: true, key: 'civil_openings', after: TRADES.map(([, , k]) => `${k}_coord`) },
        { title: 'Civil: masonry and plastering', days: 35 },
        { title: 'Civil: inspection and handover to services', days: 5 },
      ] },
    ],
  },
  {
    id: 'construction',
    name: 'Construction: drawings and vendors',
    description: 'The service drawings, then the vendors: finding them, agreeing terms, signing them up, their timelines, and coordinating each one\'s work on site.',
    vendors: true,
    tree: ({ vendors }) => [
      {
        title: 'Drawings',
        parallel: true,
        children: [
          { title: 'Oxygen (medical gas) drawing', days: 10 },
          { title: 'Fire fighting drawing', days: 10 },
          { title: 'Plumbing drawing', days: 10 },
          { title: 'Electrical drawing', days: 10 },
          { title: 'HVAC (heating, ventilation and air conditioning) drawing', days: 10 },
        ],
      },
      {
        title: 'Vendors',
        children: [
          { title: 'Identification', days: 7 },
          { title: 'Negotiation', days: 7 },
          { title: 'Finalization', days: 5 },
          { title: 'Execution timelines', days: 5 },
          {
            title: 'Coordination',
            parallel: true,
            children: vendors.map((v) => ({ title: `Execution: ${v}`, days: 30 })),
          },
        ],
      },
    ],
  },
  {
    id: 'civil',
    name: 'Civil works: site to structure',
    description: 'From surveying the site and testing the soil to the foundation, each floor slab, brickwork and plastering.',
    tree: () => [
      { title: 'Site preparation', children: [
        { title: 'Site survey and levels', days: 3 },
        { title: 'Soil test report', days: 5 },
        { title: 'Site clearing and fencing', days: 4 },
      ] },
      { title: 'Foundation', children: [
        { title: 'Excavation', days: 7 },
        { title: 'PCC and footing reinforcement', days: 6 },
        { title: 'Footing and column concrete', days: 5 },
        { title: 'Plinth beam and backfilling', days: 6 },
      ] },
      { title: 'Structure', children: [
        { title: 'Ground floor columns and slab', days: 14 },
        { title: 'First floor columns and slab', days: 14 },
        { title: 'Second floor columns and slab', days: 14 },
        { title: 'Terrace slab and water tank', days: 10 },
      ] },
      { title: 'Masonry and plastering', parallel: true, children: [
        { title: 'Brickwork', days: 20 },
        { title: 'Internal plastering', days: 18 },
        { title: 'External plastering', days: 15 },
      ] },
    ],
  },
  {
    id: 'approvals',
    name: 'Approvals and licences',
    description: 'Every permission a hospital building needs, from the building permit to the occupancy certificate.',
    tree: () => [
      { title: 'Approvals and licences', parallel: true, children: [
        { title: 'Building plan approval', days: 30 },
        { title: 'Fire NOC', days: 21 },
        { title: 'Pollution control board consent', days: 30 },
        { title: 'Electrical safety approval', days: 14 },
        { title: 'Lift licence', days: 14 },
        { title: 'Biomedical waste authorisation', days: 21 },
        { title: 'Occupancy certificate', days: 30 },
      ] },
    ],
  },
  {
    id: 'equipment',
    name: 'Medical equipment purchase',
    description: 'What each area needs, quotes and comparison, the order, then delivery, installation, testing and staff training.',
    tree: () => [
      { title: 'Requirement list', parallel: true, children: [
        { title: 'Operation theatre equipment', days: 5 },
        { title: 'ICU equipment', days: 5 },
        { title: 'Radiology (X-ray, CT, ultrasound)', days: 5 },
        { title: 'Laboratory equipment', days: 5 },
      ] },
      { title: 'Quotes and comparison', children: [
        { title: 'Collect at least three quotes', days: 10 },
        { title: 'Compare price, warranty and service', days: 4 },
        { title: 'Management approval', days: 3 },
      ] },
      { title: 'Purchase order', days: 2 },
      { title: 'Delivery and installation', children: [
        { title: 'Delivery and inspection', days: 21 },
        { title: 'Installation', days: 7 },
        { title: 'Testing and calibration', days: 4 },
        { title: 'Staff training', days: 3 },
      ] },
    ],
  },
  {
    id: 'interiors',
    name: 'Interiors and handover',
    description: 'Finishing work, then the snag list, fixes, final inspection and handing the building to operations.',
    tree: () => [
      { title: 'Interiors', parallel: true, children: [
        { title: 'Flooring (vinyl in wards, epoxy in OT)', days: 15 },
        { title: 'False ceiling', days: 12 },
        { title: 'Painting', days: 12 },
        { title: 'Doors and windows', days: 10 },
        { title: 'Signage and wayfinding', days: 6 },
        { title: 'Furniture', days: 8 },
      ] },
      { title: 'Handover', children: [
        { title: 'Snag list walk-through', days: 2 },
        { title: 'Fix the snags', days: 10 },
        { title: 'Final inspection', days: 2 },
        { title: 'Drawings, manuals and warranties handed over', days: 3 },
        { title: 'Handover to hospital operations', days: 1 },
      ] },
    ],
  },
];

/** Vendor names from "A, B; C" (one per line works too). */
export const vendorNames = (text) => [...new Set(String(text || '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean))].slice(0, 20);

/** Gives every node a path id ("0", "0.1" ...) so the window can leave parts out. */
export function withPaths(nodes, prefix = '') {
  return nodes.map((n, i) => {
    const path = prefix ? `${prefix}.${i}` : String(i);
    return { ...n, path, children: n.children ? withPaths(n.children, path) : undefined };
  });
}

/** The tree without the nodes left out (a node left out takes its steps with it). */
export function keep(nodes, skipped) {
  return nodes.filter((n) => !skipped.has(n.path)).map((n) => ({ ...n, children: n.children ? keep(n.children, skipped) : undefined }));
}

export const countNodes = (nodes) => nodes.reduce((sum, n) => sum + 1 + countNodes(n.children || []), 0);

/**
 * Suggested dates, from `start`: steps one after another (or side by side when `parallel`); a node with steps spans
 * them. Top-level parts follow each other. A node with `after` starts the day after the latest of those keyed steps
 * ends, and the steps after it move with it. Two passes, so a step may wait for one placed later in the plan (a
 * trade's site readiness waits for civil's service openings). Returns a new tree with start_date / due_date on every
 * node.
 */
export function schedule(nodes, start, parallel = false) {
  const ends = new Map();
  place(nodes, start, parallel, ends);
  return place(nodes, start, parallel, ends);
}

function place(nodes, start, parallel, ends) {
  let cursor = start;
  let groupStart = start; // where the last step group began (an `alongside` step starts with it)
  let groupEnd = null;
  return nodes.map((n) => {
    const together = !parallel && n.alongside && groupEnd;
    let begin = parallel ? start : together ? groupStart : cursor;
    const waits = (n.after || []).map((k) => ends.get(k)).filter(Boolean).sort();
    if (waits.length) {
      const next = addDays(waits[waits.length - 1], 1);
      if (next > begin) begin = next;
    }
    let out;
    if (n.children?.length) {
      const children = place(n.children, begin, !!n.parallel, ends);
      const end = children.map((c) => c.due_date).sort().pop();
      out = { ...n, children, start_date: begin, due_date: end };
    } else {
      out = { ...n, start_date: begin, due_date: addDays(begin, Math.max(1, n.days || 1) - 1) };
    }
    if (n.key) ends.set(n.key, out.due_date);
    if (!parallel) {
      groupEnd = together && groupEnd > out.due_date ? groupEnd : out.due_date;
      if (!together) groupStart = begin;
      cursor = addDays(groupEnd, 1);
    }
    return out;
  });
}

/**
 * The "waits for" links of a plan: for steps one after another, each group waits for the whole group before it
 * (an `alongside` step joins the group of the one before it). Steps of a `parallel` node wait for nothing among
 * themselves. Returns [[path, [paths it waits for]]].
 */
export function linksOf(nodes, parallel = false, top = true) {
  const out = [];
  if (!parallel) {
    let prev = [];
    let group = [];
    for (const n of nodes) {
      if (n.alongside && group.length) group.push(n.path);
      else { if (group.length) prev = group; group = [n.path]; }
      if (prev.length) out.push([n.path, prev]);
    }
  }
  for (const n of nodes) if (n.children?.length) out.push(...linksOf(n.children, !!n.parallel, false));
  if (!top) return out;
  // Named links across the plan (`key` / `after`), for the nodes that were kept; one entry per step.
  const byKey = new Map();
  const walk = (list) => list.forEach((n) => { if (n.key) byKey.set(n.key, n.path); if (n.children) walk(n.children); });
  walk(nodes);
  const merged = new Map(out.map(([p, w]) => [p, [...w]]));
  const addAfter = (list) => list.forEach((n) => {
    const extra = (n.after || []).map((k) => byKey.get(k)).filter(Boolean);
    if (extra.length) merged.set(n.path, [...new Set([...(merged.get(n.path) || []), ...extra])]);
    if (n.children) addAfter(n.children);
  });
  addAfter(nodes);
  return [...merged.entries()];
}
