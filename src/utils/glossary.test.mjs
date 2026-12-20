import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileGlossary, findTerms, splitTerms, nameMilestones, milestoneName } from './glossary.js';

const seed = JSON.parse(readFileSync(new URL('../data/glossarySeed.json', import.meta.url), 'utf8'));
const g = compileGlossary(seed);
const found = (t) => findTerms(t, g).map((h) => h.text);

test('the seed loads all 119 short forms', () => assert.equal(seed.length, 119));
test('PESO licence for oxygen storage', () => assert.deepEqual(found('PESO licence for oxygen storage'), ['PESO']));
test('Fire NOC (final)', () => assert.deepEqual(found('Fire NOC (final)'), ['NOC']));
test('AERB layout', () => assert.deepEqual(found('AERB layout'), ['AERB']));
test('FS link', () => assert.deepEqual(found('FS link'), ['FS']));
test('C12.07 waits for M1', () => assert.deepEqual(found('C12.07 waits for M1'), ['C12.07', 'M1']));
test('capital keys need capitals, lower-case keys do not', () => {
  assert.deepEqual(found('the noc and float'), ['float']);
  assert.deepEqual(found('Casualty and ER'), ['Casualty', 'ER']);
});
test('a single letter is never a term and parts of words are not matched', () => {
  assert.deepEqual(found('A new plan for Ottawa'), []);
  assert.deepEqual(found('OTHER, SOFT, ITEM'), []);
});
test('longest key wins and aliases map to their term', () => {
  const t = findTerms('DPR loan and DPR, also Aarogyasri', g);
  assert.deepEqual(t.map((h) => [h.text, h.term.abbr]), [['DPR loan', 'DPR loan'], ['DPR', 'DPR'], ['Aarogyasri', 'NTR Vaidya Seva']]);
});
test('splitTerms keeps all the text', () => {
  const parts = splitTerms('Get the PESO NOC, then C3.04.', g);
  assert.equal(parts.map((p) => p.text).join(''), 'Get the PESO NOC, then C3.04.');
  assert.deepEqual(parts.filter((p) => p.term).map((p) => p.text), ['PESO', 'NOC', 'C3.04']);
});
test('milestone names replace codes', () => {
  assert.equal(milestoneName('M3'), 'HT power on');
  assert.equal(nameMilestones('Waits for: M1, C12.14'), 'Waits for: Plan starts, C12.14');
  assert.equal(nameMilestones('M12 stays'), 'M12 stays');
});
test('an empty glossary finds nothing', () => assert.deepEqual(findTerms('PESO', compileGlossary([])), []));
