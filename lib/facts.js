// Pure. What changed on a pinned element between two rounds, and whether the agent's own before -> after claims match it.
// The review queue in the tab and the review file both show these, so both read them from here.

// One reply in replies.json: "what I did", or { reply: "what I did", detail: "files, lines and values", changes: { "color": ["#888", "#222"] } }.
const replyText = v => (v && typeof v === 'object' && !Array.isArray(v) ? String(v.reply ?? '') : String(v ?? ''));
const replyDetail = v => (v && typeof v === 'object' && !Array.isArray(v) && typeof v.detail === 'string' ? v.detail.trim().slice(0, 4000) : '');
const replyChanges = v => (v && typeof v === 'object' && v.changes && typeof v.changes === 'object' && !Array.isArray(v.changes) ? v.changes : null);

const hexRgb = h => (/^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) : null);
const lum = c => c.map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (fg, bg) => { const a = hexRgb(fg), b = hexRgb(bg); if (!a || !b) return null; const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function contrast(fg, bg) { const r = ratio(fg, bg); return r == null ? '' : r.toFixed(1) + ':1'; }

// Only the words that changed, with a little of what is around them, so a long paragraph does not hide the change.
function textDiff(a, b) {
  const A = a.split(/\s+/), B = b.split(/\s+/); let i = 0, j = 0;
  while (i < A.length && i < B.length && A[i] === B[i]) i++;
  while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++;
  const part = W => { const s = Math.max(0, i - 2), e = Math.min(W.length, W.length - j + 2), t = W.slice(s, Math.max(s, e)).join(' ') || '(none)'; return (s ? '…' : '') + (t.length > 60 ? t.slice(0, 59) + '…' : t) + (e < W.length ? '…' : ''); };
  return [part(A), part(B)];
}

// ev: { cssWas, cssNow, textWas, textNow }. Returns [[name, was, now]] for each measured change.
function facts(ev = {}) {
  const a = ev.cssWas || {}, b = ev.cssNow || {}, out = [];
  if (ev.textWas && ev.textNow && ev.textWas !== ev.textNow) out.push(['text', ...textDiff(ev.textWas, ev.textNow)]);
  for (const k of ['color', 'bg', 'font', 'pad', 'size', 'display']) if (a[k] && b[k] && a[k] !== b[k]) out.push([k, a[k], b[k]]);
  const c1 = contrast(a.color, a.bg), c2 = contrast(b.color, b.bg);
  if (c1 && c2 && c1 !== c2) out.splice(out.findIndex(f => f[0] === 'bg') + 1 || out.length, 0, ['contrast', c1, c2]);
  return out;
}

// A claim names a CSS property the way the agent wrote it. Each maps to one part of the measured style.
const box = s => { const v = s.split(' ').map(x => (x === '0' ? '0px' : x)); const [t, r = t, bo = t, l = r] = v; return t === r && r === bo && bo === l ? (t === '0px' ? '' : t) : t === bo && r === l ? `${t} ${r}` : `${t} ${r} ${bo} ${l}`; };
const font = (css, i) => { const m = /^(\S+)\/(\S+) (.*)$/.exec(css.font || ''); return m ? m[i] : undefined; };
const PROPS = {
  color: { get: c => c.color }, background: { get: c => c.bg }, 'background-color': { get: c => c.bg },
  padding: { get: c => c.pad ?? '', box }, margin: { get: c => c.margin ?? '', box }, gap: { get: c => c.gap ?? '' },
  'border-radius': { get: c => c.radius ?? '', box }, display: { get: c => c.display },
  'font-size': { get: c => font(c, 1) }, 'font-weight': { get: c => font(c, 2), norm: v => ({ normal: '400', bold: '700' }[v] || v) }, 'font-family': { get: c => font(c, 3) },
  width: { get: c => c.size && c.size.split('x')[0] + 'px', tol: true }, height: { get: c => c.size && c.size.split('x')[1] + 'px', tol: true },
};
const clean = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, '#$1$1$2$2$3$3');
const same = (p, claimed, seen) => {
  const n = v => { let s = clean(v); if (p.box) s = p.box(s); if (p.norm) s = p.norm(s); return s.replace(/^(\d+(?:\.\d+)?)$/, '$1px'); };
  if (p.tol) return Math.abs(parseFloat(claimed) - parseFloat(seen)) <= 1;   // sizes may round by a pixel
  return n(claimed) === n(seen);
};

// claims: { prop: [was, now] | now }. Returns up to 8 rows: { prop, was, now, seenWas, seenNow, ok } where ok is
// true (what was measured agrees), false (it does not), or null (this property is not measured, so it is not checked).
function check(claims, ev = {}) {
  if (!claims) return [];
  const cut = v => (v == null ? '' : String(v).slice(0, 80));
  return Object.entries(claims).slice(0, 8).map(([k, v]) => {
    const prop = cut(k).toLowerCase(), pair = Array.isArray(v) ? v : [null, v], was = cut(pair.length > 1 ? pair[0] : null), now = cut(pair.at(-1));
    if (prop === 'text') {
      const seenNow = String(ev.textNow ?? '');
      return { prop, was, now, seenWas: '', seenNow: '', ok: ev.textNow == null || !now ? null : seenNow.toLowerCase().includes(now.toLowerCase()) };
    }
    const p = PROPS[prop], seenNow = p && ev.cssNow ? p.get(ev.cssNow) : undefined, seenWas = p && ev.cssWas ? p.get(ev.cssWas) : undefined;
    if (!p || seenNow === undefined || !now) return { prop, was, now, seenWas: seenWas ?? '', seenNow: seenNow ?? '', ok: null };
    const ok = same(p, now, seenNow) && (!was || seenWas === undefined || same(p, was, seenWas));
    return { prop, was, now, seenWas: seenWas ?? '', seenNow, ok };
  });
}

// "Done when" targets. A Fix pin can say what done looks like as something the page can be measured against:
// want: [{ prop, op, value }], op is min (at least), max (at most) or is (exactly). The tab reads them out of the note
// (`wantOf` in ui.html) and shows them before Send. cleanWant keeps only what measure() can test, three at most.
const OPS = { min: 'at least', max: 'at most', is: 'exactly' };
const PX = ['font-size', 'width', 'height', 'padding', 'margin', 'gap', 'border-radius'];
function wantValue(prop, op, v) {
  const t = String(v ?? '').trim().toLowerCase(); let m;
  if (prop === 'contrast') return (m = /^(\d{1,2}(?:\.\d{1,2})?)(?::1)?$/.exec(t)) && +m[1] >= 1 && +m[1] <= 21 ? `${+m[1]}:1` : '';
  if (prop === 'font-weight') return /^[1-9]00$/.test(t) ? t : '';
  if (prop === 'color' || prop === 'background') return op === 'is' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(t) ? clean(t) : '';
  return PX.includes(prop) && (m = /^(\d{1,4}(?:\.\d{1,2})?)px$/.exec(t)) ? `${+m[1]}px` : '';
}
function cleanWant(list) {
  const out = [];
  for (const w of Array.isArray(list) ? list : []) {
    const prop = String(w?.prop ?? ''), op = String(w?.op ?? ''), value = Object.hasOwn(OPS, op) ? wantValue(prop, op, w.value) : '';
    if (value && !out.some(o => o.prop === prop && o.op === op)) out.push({ prop, op, value });
  }
  return out.slice(0, 3);
}
// One line for notes.md and the tab: "contrast at least 4.5:1".
const wantLine = w => `${w.prop} ${OPS[w.op]} ${w.value}`;
// Each target against the element as it is now. Returns [{ prop, op, value, goal, seen, ok }]: ok is true (met), false
// (not met), or null when the element or the property cannot be measured, so nothing is claimed about it.
function measure(want, ev = {}) {
  const css = ev.cssNow, cut2 = (n, up) => (up ? Math.ceil(n * 100 - 1e-9) : Math.floor(n * 100 + 1e-9)) / 100;
  return cleanWant(want).map(w => {
    const row = (seen, ok) => ({ ...w, goal: `${OPS[w.op]} ${w.value}`, seen, ok }), n = parseFloat(w.value);
    const cmp = v => (w.op === 'min' ? v >= n : w.op === 'max' ? v <= n : Math.abs(v - n) < 0.005);
    if (!css) return row('', null);
    if (w.prop === 'contrast') {
      const r = ratio(css.color, css.bg); if (r == null) return row('', null);
      const ok = w.op === 'is' ? Math.abs(r - n) < 0.05 : cmp(r);
      return row(`${cut2(r, w.op === 'max')}:1`, ok);   // rounded toward the failing side, so a miss never prints as the target
    }
    const p = PROPS[w.prop], raw = p.get(css);
    if (raw === undefined) return row('', null);
    const seen = p.box ? p.box(clean(raw)) || '0px' : clean(raw) || (PX.includes(w.prop) ? '0px' : '');
    if (!seen) return row('', null);
    if (w.op === 'is') return row(seen, same(p, w.value, seen));
    const sides = seen.split(' ').map(parseFloat);
    return sides.some(Number.isNaN) ? row(seen, null) : row(seen, sides.every(cmp));
  });
}
// PASS or FAIL when every target of a Fix pin was measured, '' when there is none or one could not be measured.
const wanted = o => { const w = (o.want || []).filter(x => x && 'ok' in x); return w.some(x => x.ok === false) ? 'FAIL' : w.length && w.every(x => x.ok === true) ? 'PASS' : ''; };

// The measured result of one last-round pin, in the words the review queue shows (`verdictOf` in ui.html, minus the
// reviewer's own "OK"). Here so the server can tell an agent how its round landed. A Fix pin with measured targets
// (o.want from measure()) reads PASS or FAIL: "something changed here" is not enough once the note says what done is.
// A pin about motion that was not set off again reads CHECK: two still pictures say nothing about how the element moves.
const verdict = o => (o.keepBroken ? 'BROKEN' : o.kind === 'keep' ? (o.visualChanged === false ? 'HELD' : 'CHECK')
  : o.kind === 'ask' ? (o.reply ? 'ANSWERED' : 'NO REPLY') : wanted(o) || (o.motion ? 'CHECK' : o.unchanged === false || o.visualChanged ? 'FIXED' : 'UNCHANGED'));
// items: last round's ledger pins, each with a label, its checked claims and its measured targets. unrequested: the radar's list.
// A drift item that sits beside a last-round FIX pin carries `beside`: that pin's label.
// Returns { results: [{ pin, kind, result, mismatches: [{ prop, claimed, measured }], targets: [{ target, measured, met }] }], counts: { FIXED: 2 }, drift: { count, kinds, items } }.
function roundResults(items = [], unrequested = []) {
  const counts = {}, kinds = {};
  const results = items.map(o => {
    const result = verdict(o); counts[result] = (counts[result] || 0) + 1;
    const mismatches = (o.claims || []).filter(c => c.ok === false).map(c => ({ prop: c.prop, claimed: c.now, measured: c.seenNow || '(none)' }));
    const targets = o.kind === 'fix' ? (o.want || []).filter(w => w && 'ok' in w).map(w => ({ target: wantLine(w), measured: w.seen || '(not measured)', met: w.ok })) : [];
    return { pin: String(o.label ?? o.n), kind: o.kind, result, ...(mismatches.length ? { mismatches } : {}), ...(targets.length ? { targets } : {}) };
  });
  for (const u of unrequested) kinds[u.kind] = (kinds[u.kind] || 0) + 1;
  return { results, counts, drift: { count: unrequested.length, kinds, items: unrequested.slice(0, 8).map(u => { const by = u.near != null && items.find(o => o.n === u.near); return { kind: u.kind, tag: u.tag || '', text: u.text || '', ...(by ? { beside: String(by.label ?? by.n) } : {}) }; }) } };
}

module.exports = { replyText, replyDetail, replyChanges, contrast, textDiff, facts, check, verdict, roundResults, cleanWant, wantLine, measure };
