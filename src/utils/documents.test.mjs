import test from 'node:test';
import assert from 'node:assert/strict';
import { linkify, safeLink, cleanSources, dollars, bytes, libraryLine } from './documents.js';

test('links in an answer are found and a trailing full stop stays outside the link', () => {
  assert.deepEqual(linkify('See https://drive.google.com/file/d/abc/view. Done'), [
    { text: 'See ' }, { url: 'https://drive.google.com/file/d/abc/view' }, { text: '. Done' },
  ]);
  assert.deepEqual(linkify('no links here'), [{ text: 'no links here' }]);
  assert.deepEqual(linkify('(https://a.example/x), then https://b.example/y'), [
    { text: '(' }, { url: 'https://a.example/x' }, { text: '), then ' }, { url: 'https://b.example/y' },
  ]);
  assert.deepEqual(linkify(''), [{ text: '' }]);
});

test('only web links are opened', () => {
  assert.equal(safeLink('https://drive.google.com/x'), 'https://drive.google.com/x');
  assert.equal(safeLink('javascript:alert(1)'), null);
  assert.equal(safeLink(null), null);
});

test('sources are listed once each, files with a link first', () => {
  const out = cleanSources([
    { file_id: 'a', name: 'Quote A.pdf', link: null },
    { file_id: 'b', name: 'Quote B.pdf', link: 'https://drive.google.com/b' },
    { file_id: 'b', name: 'Quote B.pdf', link: 'https://drive.google.com/b' },
    { file_id: 'c', name: 'Bad.pdf', link: 'javascript:1' },
    null,
  ]);
  assert.deepEqual(out.map((s) => s.name), ['Quote B.pdf', 'Quote A.pdf', 'Bad.pdf']);
  assert.equal(out[2].link, null);
  assert.deepEqual(cleanSources(undefined), []);
});

test('money, sizes and the library line', () => {
  assert.equal(dollars(0), '$0');
  assert.equal(dollars(0.000439), '$0.0004');
  assert.equal(dollars(3.456), '$3.46');
  assert.equal(bytes(512), '512 B');
  assert.equal(bytes(960 * 1024), '960 KB');
  assert.equal(bytes(5 * 1048576), '5.0 MB');
  assert.equal(libraryLine({ enabled: true, files: { indexed: 80, pending: 4, failed: 1, skipped: 0 } }), '80 files searchable · 4 waiting · 1 failed');
  assert.equal(libraryLine({ enabled: false, off_reason: 'GOOGLE_DRIVE_SA_JSON is not set' }), 'Off: GOOGLE_DRIVE_SA_JSON is not set');
});
