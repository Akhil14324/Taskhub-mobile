// Short forms (FSSAI, PESO, FS, wd ...) found inside plain text. Pure and tested (glossary.test.mjs); the backend's
// findTerms follows the same rules, so a term lights up the same way on the server and on screen.
//
// Rules: whole words only. A key written in capitals (FSSAI, NOC, O2) must match in capitals; a key with lower-case letters
// (Float, wd, Casualty) matches in any case. Single letters are never matched on their own ("A" is also a word); they only
// count inside a task code such as C12.07, whose letter is a department. Longest key wins (DPR loan before DPR). No regex
// lookbehind anywhere: older iPhone Safari cannot parse it.

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
const CODE = /^[ACFPSD]\d{1,2}(\.\d{2})?$/;
const MILESTONE = /^M[1-6]$/;
export const MILESTONE_NAMES = { M1: 'Plan starts', M2: 'Structure complete', M3: 'HT power on', M4: 'Building complete', M5: 'Licences in hand', M6: 'Hospital opens' };

/** Compile a list of terms ({ abbr, full_form, meaning, aliases }) into a matcher. Keep the result and reuse it. */
export function compileGlossary(terms = []) {
  const keys = new Map(); // lower-cased key -> { key, term, strict }
  const byAbbr = new Map();
  for (const t of terms) {
    if (!t?.abbr) continue;
    byAbbr.set(t.abbr, t);
    for (const k of [t.abbr, ...(t.aliases || [])]) {
      const key = String(k || '').trim();
      if (key.length < 2) continue; // never a single letter
      if (/^[A-Z]\d*-[A-Z]\d+$/.test(key) || /^M1-M6$/.test(key)) continue; // ranges such as M1-M6 and F1-F4 are matched by their own rules
      if (!keys.has(key.toLowerCase())) keys.set(key.toLowerCase(), { key, term: t, strict: key === key.toUpperCase() && /[A-Z]/.test(key) });
    }
  }
  const list = [...keys.values()].sort((a, b) => b.key.length - a.key.length);
  const re = list.length ? new RegExp(`(^|[^A-Za-z0-9])(${list.map((e) => esc(e.key)).join('|')})(?![A-Za-z0-9])`, 'gi') : null;
  const lookup = new Map(list.map((e) => [e.key.toLowerCase(), e]));
  return { re, lookup, byAbbr, size: terms.length };
}

/** Which term a code-like token stands for, or null: C12.07 is a task code, M1 to M6 a milestone. */
function special(token, g) {
  if (CODE.test(token)) return g.byAbbr.get('Task code') || null;
  if (MILESTONE.test(token)) return g.byAbbr.get('M1-M6') || null;
  return null;
}

/** [{ start, end, text, term }] for every short form in `text`, in order, none overlapping. */
export function findTerms(text, g) {
  const s = String(text ?? '');
  if (!s || !g) return [];
  const hits = [];
  if (g.re) {
    g.re.lastIndex = 0;
    let m;
    while ((m = g.re.exec(s))) {
      const start = m.index + m[1].length; const word = m[2];
      const e = g.lookup.get(word.toLowerCase());
      if (e && (!e.strict || word === e.key)) hits.push({ start, end: start + word.length, text: word, term: e.term });
      if (g.re.lastIndex === m.index) g.re.lastIndex += 1;
    }
  }
  const codes = /(^|[^A-Za-z0-9.])([ACFPSD]\d{1,2}(?:\.\d{2})?|M[1-6])(?![A-Za-z0-9]|\.\d)/g;
  let c;
  while ((c = codes.exec(s))) {
    const start = c.index + c[1].length; const word = c[2]; const term = special(word, g);
    if (term && !hits.some((h) => start < h.end && start + word.length > h.start)) hits.push({ start, end: start + word.length, text: word, term });
  }
  return hits.sort((a, b) => a.start - b.start);
}

/** Cut text into [{ text, term? }] pieces, a piece with a term being a short form. */
export function splitTerms(text, g) {
  const s = String(text ?? ''); const hits = findTerms(s, g);
  if (!hits.length) return [{ text: s }];
  const out = []; let at = 0;
  for (const h of hits) { if (h.start > at) out.push({ text: s.slice(at, h.start) }); out.push({ text: h.text, term: h.term }); at = h.end; }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

/** A milestone code written as its name ("M1" -> "Plan starts"); anything else is left as it is. */
export const milestoneName = (code) => MILESTONE_NAMES[String(code || '').toUpperCase()] || code;
/** "Waits for M1" -> "Waits for Plan starts": milestone codes inside a sentence become names. */
export const nameMilestones = (text) => String(text ?? '').replace(/(^|[^A-Za-z0-9.])(M[1-6])(?![A-Za-z0-9]|\.\d)/g, (_, pre, code) => `${pre}${MILESTONE_NAMES[code]}`);
