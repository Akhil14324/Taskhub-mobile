// Run: node --test src/utils/workflow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert';
import { noNextStep, waitingOnDecisionOrDocument, waitingOnVendor, flagsOf } from './workflow.js';

const TODAY = '2026-12-19';
const task = (extra = {}) => ({ id: 1, title: 'Task', status: 'todo', is_done: false, workflow: null, ...extra });

test('noNextStep: an open task with nothing planned has no next step', () => {
  assert.strictEqual(noNextStep(task(), TODAY, false), true);
  assert.strictEqual(noNextStep(task({ workflow: {} }), TODAY, false), true);
});

test('noNextStep: a next action, open steps or a follow-up from today on count as a next step', () => {
  assert.strictEqual(noNextStep(task({ workflow: { next_action: 'Call the vendor' } }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ workflow: { next_action: '   ' } }), TODAY, false), true);
  assert.strictEqual(noNextStep(task(), TODAY, true), false);
  assert.strictEqual(noNextStep(task({ workflow: { follow_up: TODAY } }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ workflow: { follow_up: '2026-12-30' } }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ workflow: { follow_up: '2026-12-18' } }), TODAY, false), true);
});

test('noNextStep: finished, in review and blocked work is not flagged', () => {
  assert.strictEqual(noNextStep(task({ is_done: true }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ status: 'done' }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ status: 'in_review' }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ dep_state: 'blocked' }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ status: 'blocked' }), TODAY, false), false);
  assert.strictEqual(noNextStep(task({ open_blocker_count: 1 }), TODAY, false), false);
});

test('flagsOf shows the red chip only when the caller says whether steps are open', () => {
  assert.ok(!flagsOf(task(), TODAY).some((f) => f.key === 'nonext'));
  const chip = flagsOf(task(), TODAY, { hasOpenSteps: false }).find((f) => f.key === 'nonext');
  assert.strictEqual(chip.tone, 'red');
  assert.ok(!flagsOf(task(), TODAY, { hasOpenSteps: true }).some((f) => f.key === 'nonext'));
});

test('waitingOnDecisionOrDocument: any open item with an unticked pending entry', () => {
  const pend = (done) => ({ workflow: { pending: [{ kind: 'decision', text: 'Pour date', done }] } });
  assert.strictEqual(waitingOnDecisionOrDocument(task(pend(false))), true);
  assert.strictEqual(waitingOnDecisionOrDocument(task(pend(true))), false);
  assert.strictEqual(waitingOnDecisionOrDocument(task({ is_done: true, ...pend(false) })), false);
  assert.strictEqual(waitingOnDecisionOrDocument(task()), false);
  assert.strictEqual(waitingOnDecisionOrDocument(task({ workflow: { pending: [{ kind: 'document', text: 'a', done: true }, { kind: 'drawing', text: 'b', done: false }] } })), true);
});

test('waitingOnVendor needs a vendor and an unanswered contact', () => {
  assert.strictEqual(waitingOnVendor(task({ workflow: { vendor: 'Bharath', contact_status: 'awaiting_response' } })), true);
  assert.strictEqual(waitingOnVendor(task({ workflow: { vendor: 'Bharath', contact_status: 'confirmed' } })), false);
  assert.strictEqual(waitingOnVendor(task({ workflow: { contact_status: 'awaiting_response' } })), false);
});
