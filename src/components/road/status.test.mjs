import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// status.js imports the theme (React Native), so the test loads it beside stand-ins.
const dir = mkdtempSync(join(tmpdir(), 'road-status-'));
const here = (f) => new URL(f, import.meta.url);
writeFileSync(join(dir, 'theme.mjs'), 'export const PALETTE = { green: {}, blue: {}, orange: {}, grey: {}, red: {} };');
writeFileSync(join(dir, 'model.mjs'), readFileSync(here('./model.js'), 'utf8'));
writeFileSync(join(dir, 'status.mjs'), readFileSync(here('./status.js'), 'utf8').replace('../../theme/theme', './theme.mjs').replace('./model', './model.mjs'));
const { blockingReason, blockersOf } = await import(pathToFileURL(join(dir, 'status.mjs')));

const acts = [
  { id: 1, code: 'C1', name: 'Slab', status: 'open', waiting_on: [], dependents: [2], holds_up: 2, early_finish: '2027-01-15', responsible: { name: 'Akhil' } },
  { id: 2, code: 'C2', name: 'Walls', status: 'open', state: 'blocked', waiting_on: [1], dependents: [3], holds_up: 1, early_finish: '2027-02-01' },
  { id: 3, code: 'C3', name: 'Paint', status: 'open', state: 'blocked', waiting_on: [2], dependents: [], holds_up: 0 },
];
const byId = new Map(acts.map((a) => [a.id, a]));

test('the blocking reason names the step, the person and the expected date', () => {
  assert.equal(blockingReason(acts[1], byId), 'Waits for C1 · Akhil · expected 15 Jan 2027');
  assert.match(blockingReason(acts[2], byId), /No one assigned/);
  assert.equal(blockingReason(acts[0], byId), '');
});

test('blockers are the steps others wait on, biggest first', () => {
  assert.deepEqual(blockersOf(acts, byId).map((a) => a.id), [1, 2]);
});
