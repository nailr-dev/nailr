// Pure round-to-round logic: hashing a round, carrying pins to where their content moved, the KEEP picture
// check, the open-pin ledger and the unrequested-change radar. No I/O, no browser, so bench/ tests it all.
const crypto = require('crypto');

const sha1 = s => crypto.createHash('sha1').update(s).digest('hex');
const r4 = v => +(+v || 0).toFixed(4);
const clamp = v => Math.min(1, Math.max(0, v));
// The same djb2 text checksum the page computes for each box, so Node-made boxes (PDF) compare the same way.
function textSum(s) { let sum = 5381; s = String(s || ''); for (let i = 0; i < s.length; i++) sum = ((sum * 33) ^ s.charCodeAt(i)) >>> 0; return sum; }

// A round's fingerprint: what each box says, where it sits and how it is styled; picture bytes when there are no boxes.
function roundHash(pages) {
  return sha1(pages.map(p => (p.boxes?.length
    ? JSON.stringify(p.boxes.map(b => [b.text, r4(b.x), r4(b.y), r4(b.w), r4(b.h), b.cssHash || '']))
    : sha1(p.data || ''))).join('|'));
}

// What sits under a pin: the smallest box at a point, or every box an area touches (at most 6).
function under(boxes, p) {
  const hit = p.w
    ? boxes.filter(b => b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y)
    : boxes.filter(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h).sort((a, b) => a.w * a.h - b.w * b.h).slice(0, 1);
  return hit.slice(0, 6);
}
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
// The one element a pin is about: the smallest box at a point, or the box an area covers best (IoU).
// `p.on` is the box a carried pin was matched to, when a smaller box now sits at its point.
const onBox = (boxes, p) => (p.on && (boxes || []).find(b => b.x === p.on.x && b.y === p.on.y && b.w === p.on.w && b.h === p.on.h)) || null;
function primaryBox(boxes, p) {
  const on = onBox(boxes, p); if (on) return on;
  if (!p.w) return under(boxes, p)[0] || null;
  let best = null, score = 0;
  for (const b of boxes) { const o = overlap(b, p), s = o / (b.w * b.h + p.w * p.h - o || 1); if (s > score) { best = b; score = s; } }
  return best;
}
// The patch of page a pin judges: its area, else the box under its point (unless that box is most of the page), else a small square.
function pinRect(boxes, p, aspect = 1) {
  if (p.w && p.h) return { x: p.x, y: p.y, w: p.w, h: p.h };
  const b = onBox(boxes, p) || under(boxes || [], p)[0];
  if (b && b.w * b.h < 0.35) return { x: b.x, y: b.y, w: b.w, h: b.h };
  const w = 0.04, h = Math.min(0.5, 0.04 * aspect);
  return { x: clamp(p.x - w / 2), y: clamp(p.y - h / 2), w, h };
}

// A pin remembers the semantic IDs, text, element and neighbours it sat on, so it follows its content after edits.
function anchorOf(pages, p) {
  const boxes = pages[p.page]?.boxes || []; if (!boxes.length) return null;
  const mid = b => Math.hypot(b.x + b.w / 2 - p.x, b.y + b.h / 2 - p.y);
  const b = onBox(boxes, p) || under(boxes, p)[0] || boxes.reduce((a, c) => (mid(c) < mid(a) ? c : a)), i = boxes.indexOf(b);
  const attrs = b.attrs || {};
  return {
    text: b.text, sum: b.sum ?? textSum(b.text), tag: b.tag || '', cls: b.cls || '',
    testid: attrs['data-testid'] || '', elId: attrs.id || '', aria: attrs['aria-label'] || '', component: b.component || '',
    fx: (p.x - b.x) / b.w, fy: (p.y - b.y) / b.h, prev: boxes[i - 1]?.text || '', next: boxes[i + 1]?.text || '',
  };
}

const tokens = s => new Set(String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
function jaccard(a, b) {
  const A = tokens(a), B = tokens(b); if (!A.size || !B.size) return 0;
  let n = 0; for (const t of A) if (B.has(t)) n++;
  return n / (A.size + B.size - n);
}

// Move each pin to where its content is now: exact text -> semantic ID (data-testid / #id / aria-label)
// -> similar text (Jaccard >= 0.6) -> same tag and class -> a neighbour's text -> where it was.
// `via` says which rule found it; `unchanged` is null when there was no text.
function carry(pins, pages) {
  const all = []; pages.forEach((pg, i) => (pg.boxes || []).forEach(b => all.push({ i, b })));
  const dist = (c, p) => Math.abs(c.i + c.b.y - (p.page + p.y)) + 0.5 * Math.abs(c.b.x - p.x);
  const nearest = (list, p) => list.reduce((best, c) => (!best || dist(c, p) < dist(best, p) ? c : best), null);
  const exact = (text, p) => (text ? nearest(all.filter(c => c.b.text === text), p) : null);
  const byAttr = (attr, val, p) => (val ? nearest(all.filter(c => c.b.attrs && c.b.attrs[attr] === val), p) : null);
  const similar = (text, p) => {
    if (!text) return null; let best = null, score = 0;
    for (const c of all) { const s = jaccard(text, c.b.text); if (s >= 0.6 && (s > score || (s === score && dist(c, p) < dist(best, p)))) { best = c; score = s; } }
    return best;
  };
  const sameKind = (a, p) => {
    if (!a.tag) return null;
    const c = nearest(all.filter(c => c.b.tag === a.tag && (c.b.cls || '') === (a.cls || '')), p);
    if (!c || a.cls) return c;
    // A bare tag is a weak clue, so it must also be close: how far the pin itself would move, not how far it sits from
    // the box's corner (a pin in the middle of a full-width heading is 0.25 from that corner before anything changes).
    const q = at(c, a), far = Math.abs(q.page + q.y - (p.page + p.y)) + 0.5 * Math.abs(q.x - p.x);
    return (Number.isFinite(far) ? far : dist(c, p)) < 0.2 ? c : null;
  };
  const at = (c, a, dy) => ({ page: c.i, x: clamp(c.b.x + a.fx * c.b.w), y: clamp(dy === undefined ? c.b.y + a.fy * c.b.h : c.b.y + c.b.h * dy) });
  return pins.map(p => {
    const a = p.anchor || {};
    let found = exact(a.text, p), via = 'text';
    if (!found && a.testid) { found = byAttr('data-testid', a.testid, p); if (found) via = 'testid'; }
    if (!found && a.elId) { found = byAttr('id', a.elId, p); if (found) via = 'id'; }
    if (!found && a.aria) { found = byAttr('aria-label', a.aria, p); if (found) via = 'aria'; }
    if (!found) { found = similar(a.text, p); via = 'fuzzy'; }
    if (!found) { found = sameKind(a, p); via = 'style'; }
    const unchanged = !a.text || a.sum === undefined ? null : !!found && (found.b.sum ?? textSum(found.b.text)) === a.sum && (via === 'text' || via === 'testid' || via === 'id' || via === 'aria');
    if (found) {
      // The match is the element, but a smaller one can now sit at the same point (a rect drawn inside a pinned svg).
      // Judge the pin by the element it was matched to, not by what lies on top of it.
      const spot = at(found, a), b = found.b, top = p.w ? b : under(pages[found.i].boxes, spot)[0];
      return { ...p, unchanged, via, ...spot, on: top && top !== b ? { x: b.x, y: b.y, w: b.w, h: b.h } : undefined };
    }
    const prev = exact(a.prev, p) || similar(a.prev, p);
    if (prev) return { ...p, unchanged, via: 'prev', ...at(prev, a, 1.6) };
    const next = exact(a.next, p) || similar(a.next, p);
    if (next) return { ...p, unchanged, via: 'next', ...at(next, a, -0.6) };
    return { ...p, unchanged, via: 'none', page: Math.min(p.page, Math.max(0, pages.length - 1)) };
  });
}

// 16x16 average RGB of a page patch, quantized to steps of 8: the unmarked picture a KEEP pin promises.
function pixOf(img, rect) {
  if (!img || !rect) return null;
  const { width: W, height: H, rgb } = img, out = new Array(768);
  const x0 = Math.floor(clamp(rect.x) * W), y0 = Math.floor(clamp(rect.y) * H);
  const x1 = Math.max(x0 + 1, Math.ceil(clamp(rect.x + rect.w) * W)), y1 = Math.max(y0 + 1, Math.ceil(clamp(rect.y + rect.h) * H));
  for (let cy = 0; cy < 16; cy++) for (let cx = 0; cx < 16; cx++) {
    const ax = x0 + (x1 - x0) * cx / 16, bx = x0 + (x1 - x0) * (cx + 1) / 16, ay = y0 + (y1 - y0) * cy / 16, by = y0 + (y1 - y0) * (cy + 1) / 16;
    let r = 0, g = 0, b = 0, n = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {   // 4x4 samples per cell keeps a 6000px page fast
      const px = Math.min(W - 1, Math.floor(ax + (bx - ax) * (sx + 0.5) / 4)), py = Math.min(H - 1, Math.floor(ay + (by - ay) * (sy + 0.5) / 4)), o = (py * W + px) * 3;
      r += rgb[o]; g += rgb[o + 1]; b += rgb[o + 2]; n++;
    }
    const k = (cy * 16 + cx) * 3, q = v => Math.min(255, Math.round(v / n / 8) * 8);
    out[k] = q(r); out[k + 1] = q(g); out[k + 2] = q(b);
  }
  return out;
}

// Did the picture under a pin change? Mean colour shift, or a cluster of cells that changed hard (a recolour, a moved edge).
// null when either side is missing: unknown is never reported as "unchanged".
function pixChanged(oldPix, newPix) {
  if (!Array.isArray(oldPix) || !Array.isArray(newPix) || oldPix.length !== 768 || newPix.length !== 768) return null;
  let total = 0, hard = 0;
  for (let i = 0; i < 768; i += 3) {
    const d = Math.abs(oldPix[i] - newPix[i]) + Math.abs(oldPix[i + 1] - newPix[i + 1]) + Math.abs(oldPix[i + 2] - newPix[i + 2]);
    total += d; if (d > 60) hard++;
  }
  return total / 256 > 10 || hard >= 8;
}

// The pins Round N must show: every pin Round N-1 sent, everything Round N-1 left unchecked, and every KEEP from any
// earlier round that was not followed up or deleted. rounds: parsed pins.json, oldest first (each may carry `src`).
// pixAt(page, rect) -> pix | null is optional; with it each item says whether its picture changed.
function buildLedger(rounds, pages, pixAt) {
  const last = rounds.at(-1); if (!last?.pins) return [];
  const ended = new Set(), items = [], seen = new Set();
  for (const r of rounds) for (const c of r.carried || []) if (['followed_up', 'deleted'].includes(c.status) || (c.status === 'accepted' && c.kind !== 'keep')) ended.add(c.id);
  const norm = (p, r) => ({ ...p, id: p.id || `r${r.round}-p${p.n}`, originRound: p.originRound || r.round, origN: p.origN ?? p.n, src: p.src || r.src });
  const push = (p, status) => { if (seen.has(p.id)) return; seen.add(p.id); items.push({ ...p, status }); };
  for (const p of last.pins) push(norm(p, last), p.kind === 'keep' ? 'locked' : 'open');
  for (const c of last.carried || []) if (c.status === 'open' || c.status === 'locked') push(c, c.status);
  for (const r of rounds.slice(0, -1)) for (const p of r.pins || []) if (p.kind === 'keep') { const q = norm(p, r); if (!ended.has(q.id)) push(q, 'locked'); }
  // was: where the pin sat in its own round, before it moved with its element. The review queue crops the old picture there.
  return carry(items.map((p, i) => ({ ...p, n: i + 1, was: { page: p.page, x: p.x, y: p.y, w: p.w || 0, h: p.h || 0 } })), pages).map(p => {
    const now = pixAt && p.pix ? pixAt(p.page, pinRect(pages[p.page]?.boxes, p, pageAspect(pages[p.page]))) : null;
    const visualChanged = pixChanged(p.pix, now), textChanged = p.unchanged === false;
    return { ...p, visualChanged, textChanged, keepBroken: p.kind === 'keep' && (visualChanged === true || textChanged) };
  });
}
const pageAspect = pg => (pg?.w && pg?.h ? pg.w / pg.h : 1);

// What Round N decided about each ledger item, ready to store as `carried` in this round's pins.json.
function settleLedger(ledger, checked = {}, pins = [], pages = []) {
  const ok = new Set(checked.ok || []), del = new Set(checked.deleted || []), re = new Set(pins.map(p => p.from).filter(Boolean));
  return ledger.map(o => ({
    id: o.id, originRound: o.originRound, origN: o.origN, src: o.src, kind: o.kind, note: o.note, reply: o.reply || '', detail: o.detail || undefined,
    status: del.has(o.n) ? 'deleted' : re.has(o.n) ? 'followed_up' : o.kind === 'keep' ? 'locked' : ok.has(o.n) ? 'accepted' : 'open',
    keepBroken: !!o.keepBroken,
    page: o.page, x: o.x, y: o.y, w: o.w, h: o.h, pix: o.pix || null, element: o.element || null, want: o.want?.length ? o.want : undefined, motion: o.motion || undefined,
    anchor: (pages.length && anchorOf(pages, o)) || o.anchor || null,   // re-anchored where it sits now
  }));
}

// Page geometry in CSS px, with fallbacks for pages that have none, so boxes compare on one long strip.
function geom(pages) {
  let top = 0;
  return pages.map(pg => { const W = pg.w || 1000, H = pg.h || W, g = { W, H, top: pg.top ?? top }; top = g.top + H; return g; });
}
const absBoxes = pages => { const G = geom(pages), out = []; pages.forEach((pg, i) => (pg.boxes || []).forEach(b => out.push({ i, b, ax: b.x * G[i].W, ay: G[i].top + b.y * G[i].H, aw: b.w * G[i].W, ah: b.h * G[i].H }))); return out; };
// The boxes to store with a round so the next round can find what changed.
const boxesForRound = pages => absBoxes(pages).map(({ i, b, ax, ay, aw, ah }) => ({ page: i, x: r4(b.x), y: r4(b.y), w: r4(b.w), h: r4(b.h), sum: b.sum ?? textSum(b.text), tag: b.tag || '', cssHash: b.cssHash || '', ax: Math.round(ax), ay: Math.round(ay), aw: Math.round(aw), ah: Math.round(ah) }));

// Unrequested-change radar: boxes whose text, size, place (relative to the box before them, so one inserted
// paragraph does not flag everything below it) or style changed, minus those a last-round FIX pin asked about.
// Then the boxes of the last round that are gone: kind 'deleted', drawn where they would sit now.
// `near`: the number of the last-round FIX pin a change sits beside (the nearest within REACH pixels, edge to edge).
// A fix often adds, moves or restyles something next to its pin, and the notes allow it, so the reviewer is told which
// pin a change came with. It is a measure of distance, not of intent: a change with no `near` sits away from every FIX pin.
const REACH = 120;
function unrequestedChanges(prevBoxes, pages, prevFixPins = [], limit = 60) {
  if (!prevBoxes?.length) return [];
  const key = b => `${b.sum ?? textSum(b.text)}|${b.tag || ''}`, pool = new Map(), used = new Map(), out = [], fresh = [];
  prevBoxes.forEach((p, k) => { const list = pool.get(key(p)) || []; list.push(k); pool.set(key(p), list); });
  const fixes = prevFixPins.filter(f => f.kind === 'fix');
  const covers = pages.map((pg, i) => fixes.filter(f => f.page === i).map(f => { const r = pinRect(pg.boxes, f, pageAspect(pg)), m = 0.01; return { n: f.n, x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m }; }));
  const G = geom(pages);
  const nearOf = (i, b) => {
    let best = null, least = REACH;
    for (const f of covers[i] || []) {
      if (f.n == null) continue;
      const d = Math.hypot(Math.max(0, Math.max(f.x, b.x) - Math.min(f.x + f.w, b.x + b.w)) * G[i].W, Math.max(0, Math.max(f.y, b.y) - Math.min(f.y + f.h, b.y + b.h)) * G[i].H);
      if (d <= least) { least = d; best = f.n; }
    }
    return best == null ? {} : { near: best };
  };
  let lastDelta = [0, 0], afterNew = false, full = false;
  for (const c of absBoxes(pages)) {
    const cands = (pool.get(key(c.b)) || []).filter(k => !used.has(k));
    let kind = null;
    if (cands.length) {
      const d2 = k => Math.hypot(prevBoxes[k].ax - c.ax, prevBoxes[k].ay - c.ay);
      const k = cands.reduce((a, b) => (d2(b) < d2(a) ? b : a)), p = prevBoxes[k];
      const d = [c.ax - p.ax, c.ay - p.ay]; used.set(k, d);
      const resized = Math.abs(c.aw - p.aw) > 8 || Math.abs(c.ah - p.ah) > 8;
      const shifted = Math.abs(d[0] - lastDelta[0]) > 8 || Math.abs(d[1] - lastDelta[1]) > 8;
      if (resized || (shifted && !afterNew)) kind = 'moved';
      else if (p.cssHash && c.b.cssHash && p.cssHash !== c.b.cssHash) kind = 'style';
      lastDelta = d; afterNew = false;
    } else { kind = 'text'; afterNew = true; fresh.push(c); }
    if (!kind || covers[c.i].some(f => overlap(f, c.b) > 0)) continue;
    out.push({ page: c.i, x: r4(c.b.x), y: r4(c.b.y), w: r4(c.b.w), h: r4(c.b.h), kind, tag: c.b.tag || '', text: String(c.b.text || '').slice(0, 80), ...nearOf(c.i, c.b) });   // tag and text: so an agent can tell which change this is
    if (out.length >= limit) { full = true; break; }
  }
  if (full || !pages.length) return out;   // a cut-short first pass has not matched every box, so "gone" is not known

  // Gone: a last-round box that nothing matches now. Not gone: one whose text was edited in place (a new box sits where
  // it would be), and one a last-round FIX pin sat on (the note asked for it). Compared in last round's own coordinates.
  const gone = [], taken = new Set();
  const asked = fixes.map(f => {
    const w = f.was || f, on = prevBoxes.filter(b => b.page === w.page), b0 = on[0];
    return { page: w.page, ...pinRect(on, w, b0?.w && b0?.h && b0.ah ? (b0.aw / b0.w) / (b0.ah / b0.h) : 1) };
  });
  prevBoxes.forEach((p, k) => {
    if (used.has(k) || asked.some(f => f.page === p.page && overlap(f, p) > 0)) return;
    let d;   // it would have moved with its nearest surviving neighbour: the one before it, else the one after
    for (let i = k - 1; i >= 0 && !d; i--) d = used.get(i);
    for (let i = k + 1; i < prevBoxes.length && !d; i++) d = used.get(i);
    d = d || [0, 0];
    const e = { x: p.ax + d[0], y: p.ay + d[1], w: p.aw, h: p.ah }, my = Math.max(16, p.ah), near = { x: e.x - 8, y: e.y - my, w: e.w + 16, h: e.h + 2 * my };
    const swap = fresh.find(c => !taken.has(c) && overlap(near, { x: c.ax, y: c.ay, w: c.aw, h: c.ah }) > 0);
    if (swap) { taken.add(swap); return; }
    gone.push({ ...e, tag: p.tag || '' });
  });
  for (const e of gone) {
    if (gone.some(o => o !== e && o.x <= e.x && o.y <= e.y && o.x + o.w >= e.x + e.w && o.y + o.h >= e.y + e.h && o.w * o.h > e.w * e.h)) continue;   // inside a bigger deleted box: one mark is enough
    const mid = e.y + e.h / 2, i = Math.max(0, G.findIndex((g, n) => mid < g.top + g.H || n === G.length - 1)), g = G[i];
    const x = clamp(e.x / g.W), y = clamp((e.y - g.top) / g.H);
    const w = Math.min(e.w / g.W, 1 - x), h = Math.min(e.h / g.H, 1 - y);
    out.push({ page: i, x: r4(x), y: r4(y), w: r4(w), h: r4(h), kind: 'deleted', tag: e.tag, text: '', ...nearOf(i, { x, y, w, h }) });   // last round stored no text, only its checksum
    if (out.length >= limit) break;
  }
  return out;
}

module.exports = { textSum, roundHash, under, primaryBox, pinRect, anchorOf, jaccard, carry, pixOf, pixChanged, buildLedger, settleLedger, boxesForRound, unrequestedChanges, geom, pageAspect, clamp };
