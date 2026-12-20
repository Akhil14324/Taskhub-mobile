// Run: node --test src/components/departments/workModel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert';
import { buildWork, cardsForChip, treeOf } from './workModel.js';

const TODAY = '2026-12-19';
let n = 0;
const t = (title, extra = {}) => ({ id: (n += 1), title, status: 'todo', is_done: false, parent_id: null, workflow: null, ...extra });

function sample() {
  n = 0;
  const gas = t('Medical gas', { workflow: { next_action: 'Check the revised quote', last_response: 'Our read: Under way.' } });
  const s1 = t('Gas: vendor contact', { parent_id: gas.id, is_done: true, status: 'done' });
  const s2 = t('Gas: negotiation', { parent_id: gas.id, due_date: '2026-12-10', workflow: { vendor: 'Bharath', contact_status: 'awaiting_response' } });
  const s3 = t('Gas: outlet type', { parent_id: gas.id, due_date: '2026-12-22', workflow: { next_action: 'Decide', pending: [{ kind: 'decision', text: 'Outlet type', done: false }] } });
  const lift = t('Lifts');
  const l1 = t('Lifts: sizes', { parent_id: lift.id, status: 'blocked' });
  const fire = t('Fire', { workflow: { next_action: 'Sign' } });
  const f1 = t('Fire: sign', { parent_id: fire.id, due_date: '2026-12-24', workflow: { next_action: 'Sign it' } });
  return { items: [gas, s1, s2, s3, lift, l1, fire, f1], gas, s2, s3, lift, l1, fire };
}

test('buildWork makes one card per work category with its progress and next step', () => {
  const { items, gas } = sample();
  const m = buildWork(items, {}, {}, TODAY);
  assert.strictEqual(m.cards.length, 3);
  const card = m.cards.find((c) => c.id === gas.id);
  assert.deepStrictEqual([card.total, card.done, card.pct], [3, 1, 33]);
  assert.strictEqual(card.next.title, 'Gas: negotiation');
  assert.strictEqual(card.our_read, 'Our read: Under way.');
  assert.deepStrictEqual(m.progress, { done: 1, total: 5, pct: 20 });
});

test('cards that need attention come first and keep their order', () => {
  const { items, gas, lift, fire } = sample();
  const m = buildWork(items, {}, {}, TODAY);
  assert.deepStrictEqual(m.cards.map((c) => c.id), [gas.id, lift.id, fire.id]);
  assert.ok(m.cards[0].reasons.includes('overdue'));
});

test('chip counts and the lists they open agree', () => {
  const { items } = sample();
  const m = buildWork(items, { 1: { awaited: 2, received: 1, total: 3 } }, { 1: { open: 1, total: 1 } }, TODAY);
  const byId = new Map(items.map((x) => [x.id, x]));
  for (const key of ['overdue', 'week', 'nonext', 'decision', 'vendor', 'stuck']) {
    const listed = cardsForChip(m, key, byId).reduce((k, c) => k + c.items.length, 0);
    assert.strictEqual(listed, m.counts[key], key);
  }
  assert.strictEqual(m.counts.overdue, 1);
  assert.strictEqual(m.counts.decision, 1);
  assert.strictEqual(m.counts.vendor, 1);
  assert.strictEqual(m.counts.stuck, 1);
  assert.strictEqual(m.counts.quotes, 2);
  assert.deepStrictEqual(cardsForChip(m, 'quotes').map((c) => c.card.id), [1]);
});

test('"No next step" counts a bare open item once and ignores items with open steps', () => {
  const { items, lift } = sample();
  const m = buildWork(items, {}, {}, TODAY);
  // Lifts has an open step; its step is Stuck (blocked), so nothing is flagged there. Medical gas has a next action.
  assert.ok(!m.ids.nonext.includes(lift.id));
  assert.strictEqual(m.counts.nonext, 1); // "Gas: negotiation" has a vendor but nobody wrote what happens next
  const bare = [...items, t('Loose task')];
  assert.strictEqual(buildWork(bare, {}, {}, TODAY).counts.nonext, 2);
});

test('open decisions of a category add the table and the pending decision entries', () => {
  const { items, gas } = sample();
  const m = buildWork(items, {}, { [gas.id]: { open: 2, total: 3 } }, TODAY);
  assert.strictEqual(m.cards.find((c) => c.id === gas.id).open_decisions, 3);
});

test('treeOf treats a step with a missing parent as a root', () => {
  const { kids, roots } = treeOf([{ id: 1, parent_id: null }, { id: 2, parent_id: 1 }, { id: 3, parent_id: 99 }]);
  assert.deepStrictEqual(roots.map((r) => r.id), [1, 3]);
  assert.strictEqual(kids.get(1).length, 1);
});
