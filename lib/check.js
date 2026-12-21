// `nailr check`: what the reviewer already approved, replayed on the page as it is now, so CI can fail on a regression.
// `nailr check <what> --save` writes the approved pins to nailr.checks.json, a file that is committed with the app.
// `nailr check <what>` reads that file, finds each pin's element again and measures it. Pure except load() and store().
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const D = require('./diff'), X = require('./facts');

const FILE = 'nailr.checks.json';
const LOST = new Set(['followed_up', 'deleted']);

// The name of a target in the file: a path from the folder nailr runs in, or the path part of an address, so a page
// saved on http://localhost:3000/pricing is the same page on a preview deploy. The file is committed and CI prints the key,
// so a query value that looks like a secret (by its name, or 20 or more characters) is left out.
const SECRET = /pass(word|wd)?|pwd|secret|token|api[-_]?key|auth|session|cookie|credential|signature|bypass|share|invite|jwt|otp|hmac|ticket|hash|signed|expires|^(sig|sid|code|key|state|nonce|pin)$/i;
function keyOf(target, cwd) {
  if (/^https?:\/\//.test(target)) {
    const u = new URL(target), drop = [...u.searchParams].filter(([k, v]) => SECRET.test(k) || v.length >= 20).map(([k]) => k);
    drop.forEach(k => u.searchParams.delete(k));
    return u.pathname + u.search;
  }
  const rel = path.relative(cwd, path.resolve(cwd, target)).split(path.sep).join('/');
  return !rel || rel.startsWith('..') || path.isAbsolute(rel) ? null : rel;
}
const isPath = key => key.startsWith('/');       // an address key; a file key is always relative
// A key becomes an argument, an address or a path, so only the exact shapes keyOf() writes are read: not a flag, a host or a way out.
const okKey = (k, cwd) => plain(k, 2000) === k && (isPath(k) ? keyOf('http://x' + k, cwd) === k : !/^-|^[a-z][a-z0-9+.-]*:/i.test(k) && keyOf(k, cwd) === k);

// A link in the file's place could make --save write somewhere else.
function ownFile(cwd) {
  const f = path.join(cwd, FILE);
  if (fs.lstatSync(f, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${FILE} is a link. Put the real file here.`);
  return f;
}
function load(cwd) {
  const f = ownFile(cwd); if (!fs.existsSync(f)) return { pages: Object.create(null) };
  let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${FILE} is not valid JSON: ${e.message}`); }
  if (j?.version !== 1 || !j.pages || typeof j.pages !== 'object' || Array.isArray(j.pages)) throw new Error(`${FILE} is not a file this version of nailr can read.`);
  const odd = Object.keys(j.pages).find(k => !okKey(k, cwd));
  if (odd !== undefined) throw new Error(`${FILE} names a page that nailr did not write: "${plain(odd)}".`);
  return { pages: Object.assign(Object.create(null), j.pages) };
}
const store = (cwd, book) => fs.writeFileSync(ownFile(cwd), JSON.stringify({ version: 1, pages: book.pages }, null, 2) + '\n');

// 768 colour values as base64: 1 KB a pin in the file, not 4.
const pack = pix => (Array.isArray(pix) && pix.length === 768 ? Buffer.from(pix).toString('base64') : null);
const unpack = s => { const b = Buffer.from(String(s || ''), 'base64'); return b.length === 768 ? [...b] : null; };

// Every pin of every round that still stands, in its latest place: Keep pins, and Fix pins with a "Done when" target,
// because only those can be measured again. rounds: pins.json files, oldest first, each with `src`.
// The id holds the round's folder name, so two people's first rounds do not share ids. Returns { list, ended: [id] }.
function standing(rounds) {
  const live = new Map(), ended = new Set(), idOf = (src, n) => crypto.createHash('sha1').update(`${src}#${n}`).digest('hex').slice(0, 10);
  for (const r of rounds) {
    for (const c of r.carried || []) {
      const id = idOf(c.src, c.origN);
      if (LOST.has(c.status)) { live.delete(id); ended.add(id); } else if (live.has(id)) {
        // A round re-anchors what it carries to the page of that round. For a Keep that would take a broken text as the approved one,
        // so only its place moves on. A Fix pin's text is expected to change, so it takes the new anchor too.
        const p = live.get(id), at = { page: c.page, x: c.x, y: c.y, w: c.w, h: c.h };
        live.set(id, { ...p, ...at, ...(p.kind === 'fix' && c.anchor ? { anchor: c.anchor } : {}) });
      }
    }
    for (const p of r.pins || []) if (p.kind === 'keep' || (p.kind === 'fix' && X.cleanWant(p.want).length)) { const id = idOf(r.src, p.n); live.set(id, { ...p, id }); }
  }
  return { list: [...live.values()], ended: [...ended] };
}

// One result for each pin. pixAt(page, rect) -> pix | null. same: saved on this kind of machine, so pictures can be compared.
// HELD and PASS are good. BROKEN, FAIL and MISSING are regressions. CHECK could not be decided: a person has to look.
function judge(pins, pages, pixAt, same = true) {
  return D.carry(pins.map(p => ({ ...p, on: undefined })), pages).map(p => {
    const box = D.primaryBox(pages[p.page]?.boxes || [], p), had = p.element?.css || null, out = { id: p.id, kind: p.kind, note: p.note, pin: p };
    if (p.anchor && ['prev', 'next', 'none'].includes(p.via)) return { ...out, result: 'MISSING', why: ['the element is not on the page'] };
    const pix = pixAt(p.page, D.pinRect(pages[p.page]?.boxes, p, D.pageAspect(pages[p.page])));
    out.now = { page: p.page, x: p.x, y: p.y, w: p.w || 0, h: p.h || 0, pix, anchor: D.anchorOf(pages, p) || p.anchor || null, css: box?.css || null };
    if (p.kind === 'fix') {
      const want = X.measure(p.want, { cssNow: box?.css || null }), missed = want.filter(w => w.ok === false), open = want.filter(w => w.ok == null);
      return { ...out, result: missed.length ? 'FAIL' : open.length || !want.length ? 'CHECK' : 'PASS', why: (missed.length ? missed : open).map(w => `${X.wantLine(w)}, ${w.ok == null ? 'not measured' : 'measured ' + w.seen}`) };
    }
    // A Keep breaks when its text, its measured style or its picture changed. The picture is 16x16, so a small change can pass it:
    // the style is read too. Another system draws fonts in another way, so there a changed picture alone, or a changed size, says nothing.
    const text = p.unchanged === false, pic = D.pixChanged(p.pix, pix);
    const facts = X.facts({ cssWas: had, cssNow: box?.css, textWas: p.anchor?.text, textNow: box?.text }).filter(f => same || f[0] !== 'size');
    const style = facts.some(f => f[0] !== 'text' && f[0] !== 'size'), why = facts.map(([k, a, b]) => `${k} ${a} -> ${b}`);
    if (text || style || (same && pic === true)) return { ...out, result: 'BROKEN', why: why.length ? why : ['the picture changed'] };
    if (pic === false) return { ...out, result: 'HELD', why: [] };
    return { ...out, result: 'CHECK', why: [pic === null ? 'the picture could not be compared' : 'the picture looks different, and it was saved on another system'] };
  });
}
const BAD = new Set(['BROKEN', 'FAIL', 'MISSING']), GOOD = new Set(['HELD', 'PASS']);

const pinsOf = entry => (Array.isArray(entry?.pins) ? entry.pins : []).filter(p => p && ['keep', 'fix'].includes(p.kind));
// The entry to save for one page: every standing pin that holds now, at its place now. A pin that does not hold is left as
// the file had it (so CI stays red until someone decides) or stays out. Pins from someone else's rounds are kept.
// Returns { entry, saved, refused }.
function entryOf({ old, rounds, pages, pixAt, width, platform }) {
  const { list, ended } = standing(rounds), next = new Map(pinsOf(old).map(p => [p.id, p])), refused = [];
  let saved = 0;
  for (const id of ended) next.delete(id);
  for (const r of judge(list, pages, pixAt)) {
    if (!GOOD.has(r.result)) { refused.push(r); continue; }
    saved++;
    next.set(r.id, { id: r.id, kind: r.kind, note: r.note, page: r.now.page, x: r.now.x, y: r.now.y, w: r.now.w, h: r.now.h,
      ...(r.kind === 'fix' ? { want: X.cleanWant(r.pin.want) } : { pix: pack(r.now.pix) }), platform, element: { css: r.now.css }, anchor: r.now.anchor });
  }
  return { entry: { width, pins: [...next.values()] }, saved, refused };
}
// The file can come from anyone, so every field that reaches the engine is given its type first.
const runEntry = (entry, pages, pixAt, platform) => pinsOf(entry)
  .flatMap(p => judge([{ ...p, pix: unpack(p.pix), page: +p.page || 0, x: +p.x || 0, y: +p.y || 0, w: +p.w || 0, h: +p.h || 0 }], pages, pixAt, p.platform === platform));

// Notes come from a file in a repo, so nothing in them may move the cursor or colour the terminal.
const plain = (s, n = 90) => { const t = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
// What check prints: plain text, with no part that a CI service reads as a command (`::error`, `##[...]`, `##vso[...]`).
const out = (s, n) => plain(s, n).replace(/:(?=:)/g, ': ').replace(/#(?=#)/g, '# ');
// The same for --json, as escapes, so the data stays exact.
const json = o => JSON.stringify(o, null, 2).replace(/:(?=:)/g, '\\u003a').replace(/#(?=#)/g, '\\u0023');
// An error from the browser repeats the address, which can hold a secret. The message is cut where an address starts, because
// finding where one ends is a guess.
const cutAddress = s => String(s ?? '').replace(/(?:https?|file|wss?):[\s\S]*$/i, '(address)');
const tally = list => ({ total: list.length, bad: list.filter(r => BAD.has(r.result)).length, look: list.filter(r => r.result === 'CHECK').length });
function report(name, list) {
  const t = tally(list), head = t.bad ? `${t.bad} of ${t.total} broken` : t.look ? `${t.total - t.look} of ${t.total} hold, ${t.look} to look at` : `all ${t.total} hold`;
  return [`nailr check ${out(name)}: ${head}`, ...list.map(r => `  ${r.result.padEnd(8)}${r.kind === 'keep' ? 'Keep' : 'Fix'} "${out(r.note) || 'no note'}"${r.why.map(w => `\n          - ${out(w, 160)}`).join('')}`)].join('\n');
}
const publicRow = r => ({ id: plain(r.id), kind: r.kind, note: plain(r.note, 2000), result: r.result, why: r.why.map(w => plain(w, 500)) });

module.exports = { FILE, keyOf, okKey, isPath, load, store, standing, judge, entryOf, runEntry, report, tally, publicRow, plain, out, json, cutAddress, pack, unpack };
