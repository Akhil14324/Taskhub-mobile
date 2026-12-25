// Pure helpers for the Drive documents shown in the assistants (links in answers, the Sources list, the admin panel).

const URL_RE = /https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?]/g;

/** Splits text into plain parts and web links: [{ text } | { url }]. A trailing full stop or comma stays outside the link. */
export function linkify(text) {
  const s = String(text ?? '');
  const parts = [];
  let last = 0;
  for (const m of s.matchAll(URL_RE)) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ url: m[0] });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  return parts.length ? parts : [{ text: s }];
}

/** Only http(s) links are ever opened. */
export const safeLink = (url) => (/^https?:\/\//i.test(String(url || '')) ? String(url) : null);

/** The files an answer used, once each, with a usable link first. */
export function cleanSources(list) {
  const seen = new Set();
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || !s.name) continue;
    const key = s.file_id || s.link || s.name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ file_id: s.file_id || null, name: String(s.name), link: safeLink(s.link), kind: s.kind || null });
  }
  return out.sort((a, b) => Number(!!b.link) - Number(!!a.link));
}

export function dollars(n) {
  const v = Number(n || 0);
  if (v === 0) return '$0';
  return v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`;
}

export function bytes(n) {
  const v = Number(n || 0);
  if (v < 1024) return `${v} B`;
  if (v < 1048576) return `${(v / 1024).toFixed(0)} KB`;
  return `${(v / 1048576).toFixed(1)} MB`;
}

export const STATUS_LABELS = { indexed: 'Searchable', pending: 'Waiting', failed: 'Failed', skipped: 'Skipped', deleted: 'Removed' };

/** One plain sentence about the library from GET /knowledge/status. */
export function libraryLine(status) {
  if (!status) return '';
  if (!status.enabled) return `Off: ${status.off_reason || 'not set up yet'}`;
  const f = status.files || {};
  const parts = [`${f.indexed || 0} files searchable`];
  if (f.pending) parts.push(`${f.pending} waiting`);
  if (f.failed) parts.push(`${f.failed} failed`);
  if (f.skipped) parts.push(`${f.skipped} skipped`);
  return parts.join(' · ');
}
