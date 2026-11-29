// Text helpers: lesson strings support inline Markdown (**bold**, *italic*) and line breaks.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Inline Markdown → safe HTML. */
export function md(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>');
}

// Abbreviations that end in a period but don't end a sentence.
const ABBREV = /(?:^|\s)(?:e\.g|i\.e|etc|vs|c|ca|Dr|Mr|Mrs|Ms|St|No|U\.S|U\.K|[A-Z])\.$/;

/**
 * Splits text into sentences so a paragraph can be shown as short lines. Splits after . ! ? (and a
 * closing quote or bracket) when the next word starts a new sentence; never inside **bold**.
 */
export function sentences(text) {
  const s = String(text ?? '').trim();
  const out = [];
  let start = 0, bold = false;
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith('**', i)) { bold = !bold; i += 1; continue; }
    if (bold || !'.!?'.includes(s[i])) continue;
    let j = i + 1;
    while (j < s.length && '"”’)*'.includes(s[j])) j++;
    if (j >= s.length || s[j] !== ' ') continue;
    const next = s.slice(j + 1).match(/^[“"‘(]*\*{0,2}(.)/)?.[1] ?? '';
    if (!/[A-Z0-9]/.test(next)) continue;
    if (s[i] === '.' && ABBREV.test(s.slice(start, i + 1))) continue;
    out.push(s.slice(start, j).trim());
    start = j + 1;
  }
  out.push(s.slice(start).trim());
  return out.filter(Boolean);
}

/**
 * Groups sentences into chunks for slides: whole sentences only, the first chunk up to `first` words,
 * later ones up to `rest`. Text of `first` words or fewer stays in one chunk.
 */
export function chunkSentences(parts, { first = 30, rest = 32 } = {}) {
  const words = t => t.split(/\s+/).filter(Boolean).length;
  if (parts.reduce((n, t) => n + words(t), 0) <= Math.max(first, 30)) return parts.length ? [parts] : [];
  const out = [];
  let cur = [], n = 0;
  for (const t of parts) {
    const limit = out.length ? rest : first;
    if (cur.length && n + words(t) > limit) { out.push(cur); cur = []; n = 0; }
    cur.push(t); n += words(t);
  }
  if (cur.length) out.push(cur);
  // Don't leave a lonely short last slide: fold it back if it's tiny.
  if (out.length > 1 && words(out.at(-1).join(' ')) < 8) { const last = out.pop(); out.at(-1).push(...last); }
  return out;
}

/** Markdown markers removed, for screen-reader labels. */
export function plain(s) {
  return String(s ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
}

/** The same shuffle every time for the same seed, so choices don't jump around between visits. */
export function seededShuffle(items, seed) {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  let state = h >>> 0 || 1;
  const rand = () => { // mulberry32
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function plural(n, one, many = one + 's') { return `${n} ${n === 1 ? one : many}`; }
