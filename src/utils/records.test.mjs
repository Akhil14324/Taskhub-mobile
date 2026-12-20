import test from 'node:test';
import assert from 'node:assert/strict';
import { splitRecords } from './records.js';

test('no block means no records', () => assert.deepEqual(splitRecords('Plain notes'), { records: [], rest: 'Plain notes' }));
test('the records block is lifted out and the other notes stay', () => {
  const t = 'Pour on Thursday.\n\n--- Records (moved from tasks, 20 Dec 2026) ---\nC11.01 Structural design: RR Associates\nC11.04 Next slab pour date\n';
  assert.deepEqual(splitRecords(t), { records: ['C11.01 Structural design: RR Associates', 'C11.04 Next slab pour date'], rest: 'Pour on Thursday.' });
});
test('a later heading ends the block', () => {
  const t = '--- Records (x) ---\nA\nB\n--- Planning notes ---\nC';
  assert.deepEqual(splitRecords(t), { records: ['A', 'B'], rest: '--- Planning notes ---\nC' });
});
test('empty input is safe', () => assert.deepEqual(splitRecords(null), { records: [], rest: '' }));
