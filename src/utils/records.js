// A category's notes can end with a block of facts that were once written as tasks ("Structural design: RR Associates",
// "Next slab pour date"). The server moves them under this heading; the Notes tab shows them first, as a short list.
const HEAD = /^-{3}\s*Records\b[^\n]*-{3}\s*$/m;

/** { records, rest }: the lines under the "--- Records ... ---" heading, and the notes without them. */
export function splitRecords(text) {
  const s = String(text ?? '');
  const m = HEAD.exec(s);
  if (!m) return { records: [], rest: s.trim() };
  const after = s.slice(m.index + m[0].length);
  const next = /^-{3}[^\n]*-{3}\s*$/m.exec(after); // another heading ends the block
  const body = next ? after.slice(0, next.index) : after;
  const rest = (s.slice(0, m.index) + (next ? after.slice(next.index) : '')).trim();
  const records = body.split('\n').map((l) => l.trim()).filter(Boolean);
  return { records, rest };
}
