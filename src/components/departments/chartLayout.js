// Sizes of the timeline charts for the screen they are on (no React).

/** The width of the names column for a chart this wide: never more than about half of a phone. */
export const namesWidth = (w) => (!w ? 220 : w < 480 ? Math.round(w * 0.45) : w < 900 ? 220 : w < 1300 ? 280 : 360);

/** A name in at most `lines` lines of `chars` characters, broken between words, the last one cut with an ellipsis. */
export function wrapName(text, chars, lines = 1) {
  const out = [];
  let rest = String(text || '').trim();
  while (rest && out.length < lines) {
    if (rest.length <= chars) { out.push(rest); rest = ''; break; }
    if (out.length === lines - 1) { out.push(`${rest.slice(0, Math.max(1, chars - 1)).trimEnd()}…`); rest = ''; break; }
    const space = rest.lastIndexOf(' ', chars);
    const cut = space > chars * 0.4 ? space : chars;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trim();
  }
  return out;
}
