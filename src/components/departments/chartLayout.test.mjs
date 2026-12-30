import test from 'node:test';
import assert from 'node:assert/strict';
import { namesWidth, wrapName } from './chartLayout.js';

test('the names column leaves a phone room for the chart', () => {
  assert.ok(namesWidth(343) < 343 / 2);
  assert.ok(namesWidth(1600) > namesWidth(800));
});

test('names wrap between words and end with an ellipsis when cut', () => {
  assert.deepEqual(wrapName('Floor plans', 20, 2), ['Floor plans']);
  assert.deepEqual(wrapName('Ground floor slab beam and slab shuttering', 18, 2), ['Ground floor slab', 'beam and slab shu…']);
});
