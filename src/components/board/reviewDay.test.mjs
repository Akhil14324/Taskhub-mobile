// Run: node --test src/components/board/reviewDay.test.mjs
import { test } from 'node:test';
import assert from 'node:assert';
import { atEndOfDay } from './reviewDay.js';

const item = (id, extra = {}) => ({ id, status: 'in_progress', is_done: false, done_at: null, permissions: { can_edit: true, can_comment: true }, ...extra });

test('without an answer the board is untouched', () => {
  const data = { items: [item(1)] };
  assert.strictEqual(atEndOfDay(data, null), data);
});

test('each task takes the status it had that day', () => {
  const data = { items: [item(1), item(2, { status: 'done', is_done: true, done_at: '2026-12-11T10:00:00Z' })] };
  const out = atEndOfDay(data, { 1: 'in_review', 2: 'in_progress' });
  assert.deepStrictEqual(out.items.map((t) => [t.status, t.is_done, t.done_at]), [['in_review', false, null], ['in_progress', false, null]]);
});

test('a task finished that day counts as done even if it was entered a week earlier', () => {
  const out = atEndOfDay({ items: [item(1, { status: 'todo' })] }, { 1: 'done' });
  assert.strictEqual(out.items[0].is_done, true);
});

test('tasks that did not exist yet are left out', () => {
  const out = atEndOfDay({ items: [item(1), item(2)] }, { 1: 'todo', 2: null });
  assert.deepStrictEqual(out.items.map((t) => t.id), [1]);
});

test('nothing can be changed while reviewing, comments stay', () => {
  const out = atEndOfDay({ items: [item(1)] }, { 1: 'todo' });
  assert.deepStrictEqual(out.items[0].permissions, { can_edit: false, can_comment: true });
});
