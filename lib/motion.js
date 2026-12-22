// Motion tuning. The page side (`WATCH`) runs in USE mode, in an isolated world of the reviewed page: it sees each CSS
// transition, CSS animation and element.animate() that starts, and it can lay an element bare for a picture. The page's own
// scripts cannot see it or call it. The rest is pure: what a tuned move asks for, and whether a later move meets it.
// Motion that a script draws frame by frame (requestAnimationFrame) is not an Animation object, so it is not seen.


const WATCH = () => {
  if (window.top !== window || window.__nailr) return;
  // What a picture of the element can be moved by. Anything else (height, colour, a shadow) would need the page to lay out again.
  const PROPS = ['transform', 'translate', 'scale', 'rotate', 'opacity', 'filter', 'clipPath'], AT_REST = { opacity: '1' };
  const LAYOUT = /^(width|height|max|min|top|right|bottom|left|inset|margin|padding|flex|grid|gap|blockSize|inlineSize)/;
  const LIMIT = 12, moves = new Map(), known = new WeakSet(); let next = Math.round(performance.timeOrigin) % 1e10 * 1000, paused = false, until = 0, looping = false, skipped = 0, sheet = null, bare = null;
  const flat = s => String(s || '').replace(/\s+/g, ' ').trim(), cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const nameOf = el => {
    const t = flat(el.getAttribute('aria-label')) || flat(el.querySelector('h1, h2, h3, h4, strong, [role="heading"]')?.textContent) || flat(el.innerText);
    const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    return cut(t || el.tagName.toLowerCase() + (el.id ? '#' + el.id : c ? '.' + c : ''), 40);
  };
  // Lengths that hang on this page's window or font become px, so the tab can play them in a window of its own.
  const px = (el, v) => String(v).replace(/(-?[\d.]+)([dsl]?v(?:w|h|min|max)|rem|em)\b/g, (m, n, u) => {
    const w = innerWidth, h = innerHeight, f = e => parseFloat(getComputedStyle(e).fontSize) || 16;
    const k = { vw: w / 100, vh: h / 100, vmin: Math.min(w, h) / 100, vmax: Math.max(w, h) / 100, em: f(el), rem: f(document.documentElement) }[u.replace(/^[dsl](?=v)/, '')];
    return +(n * k).toFixed(3) + 'px';
  });
  // How far a keyframe holds the element from its place, in px. null when it cannot be worked out.
  const shift = (el, k) => {
    const W = el.offsetWidth, H = el.offsetHeight, pct = (s, a) => s.replace(/(-?[\d.]+)%/g, (m, n) => +(n / 100 * a).toFixed(3) + 'px');
    try {
      const T = (k.transform || 'none').replace(/translate(X|Y|3d)?\(([^)]*)\)/g, (m, ax, a) => `translate${ax || ''}(${a.split(',').map((s, i) => pct(s, ax === 'Y' || i === 1 ? H : W)).join(',')})`);
      const m = new DOMMatrix(T), t = (k.translate && k.translate !== 'none' ? k.translate : '0px').split(' ').map((s, i) => parseFloat(pct(s, i ? H : W)) || 0);
      return [+(m.m41 + t[0]).toFixed(2), +(m.m42 + (t[1] || 0)).toFixed(2)];
    } catch { return null; }
  };
  // Which way it goes: the sign of where it starts from, in place, size and turn. Opening and closing a drawer differ only here.
  const wayOf = (a, b) => {
    const at = k => { try { const m = new DOMMatrix((k.transform || 'none').replace(/%/g, 'px')), n = v => parseFloat(v) || 0; return [Math.hypot(m.a, m.b) * (k.scale && k.scale !== 'none' ? n(k.scale) : 1), Math.atan2(m.b, m.a) * 57.3 + n(k.rotate)]; } catch { return [1, 0]; } };
    const [s0, r0] = at(a), [s1, r1] = at(b), sign = (v, e) => (v > e ? '+' : v < -e ? '-' : '0');
    return sign((a.by?.[0] || 0) - (b.by?.[0] || 0), .5) + sign((a.by?.[1] || 0) - (b.by?.[1] || 0), .5) + sign(s0 - s1, .001) + sign(r0 - r1, .1);
  };
  // A transition that was turned round half way runs for less than its own time. It says nothing about how the element moves.
  const cutShort = (el, a) => {
    if (!(a instanceof CSSTransition)) return false;
    const cs = getComputedStyle(el), names = cs.transitionProperty.split(',').map(s => s.trim()), times = cs.transitionDuration.split(',').map(s => parseFloat(s) * (/ms\s*$/.test(s) ? 1 : 1000));
    const i = names.findLastIndex(n => n === a.transitionProperty || n === 'all');
    return i >= 0 && Math.abs(times[i % times.length] - a.effect.getTiming().duration) > 1;
  };
  function read(el, list) {
    const anims = [], other = new Set(), how = new Set(), props = new Set();
    for (const a of list) {
      const t = a.effect.getTiming(), now = getComputedStyle(el), frames = a.effect.getKeyframes();
      const all = new Set(frames.flatMap(k => Object.keys(k).filter(p => !['offset', 'computedOffset', 'easing', 'composite'].includes(p))));
      const changed = [...all].filter(p => new Set(frames.map(k => k[p] ?? now[p])).size > 1);
      const mine = changed.filter(p => PROPS.includes(p) && !frames.some(k => /url\(/i.test(k[p] || '')));
      changed.filter(p => LAYOUT.test(p)).forEach(p => other.add(p));
      if (!mine.length || frames.some(k => k.composite && !['auto', 'replace'].includes(k.composite)) || a.effect.composite !== 'replace') continue;
      mine.forEach(p => props.add(p)); how.add(a instanceof CSSTransition ? 'CSS transition' : a instanceof CSSAnimation ? 'CSS animation' : 'script');
      anims.push({ duration: +t.duration, delay: Math.max(0, +t.delay || 0), easing: t.easing, direction: t.direction,
        frames: frames.map(k => ({ offset: k.computedOffset, easing: k.easing, ...Object.fromEntries(mine.map(p => [p, px(el, k[p] ?? now[p] ?? 'none')])) })) });
    }
    if (!anims.length) return { other: [...other] };
    // In play order: an animation that runs in reverse starts from its last frame.
    const order = a => (/^(alternate-)?reverse$/.test(a.direction) ? [...a.frames].reverse() : a.frames);
    const fade = anims.map(order).map(f => [parseFloat(f[0].opacity), parseFloat(f.at(-1).opacity)]).find(f => f[0] !== f[1] && !f.some(Number.isNaN));
    const what = fade ? (fade[1] < fade[0] ? 'leaving' : 'arriving') : 'moving';
    let dist = 0;
    for (const a of anims) {
      const f = order(a), s = f.map(k => shift(el, k)), rest = what === 'leaving' ? s[0] : s.at(-1);
      if (s.includes(null)) { dist = null; break; }
      f.forEach((k, i) => { k.by = [s[i][0] - rest[0], s[i][1] - rest[1]]; dist = Math.max(dist, Math.hypot(...k.by)); });
    }
    const easeOf = a => { const k = new Set(order(a).slice(0, -1).map(f => f.easing)); return a.easing === 'linear' && k.size === 1 ? [...k][0] : k.size === 1 && k.has('linear') ? a.easing : ''; };
    const main = anims.reduce((a, b) => (b.duration > a.duration ? b : a)), eases = new Set(anims.map(easeOf));
    return { anims, what, way: wayOf(order(main)[0], order(main).at(-1)), props: [...props], how: [...how].join(' and '), other: [...other], dist: dist === null ? null : Math.round(dist),
      dur: Math.round(Math.max(...anims.map(a => a.delay + a.duration))), wait: Math.round(Math.max(...anims.map(a => a.delay))), ease: easeOf(main), bend: !eases.has('') && anims.every(a => a.frames.length === 2) };
  }
  const tell = () => window.nailrMoves(JSON.stringify({ skipped, moves: [...moves.values()].reverse().map(({ el, anims, ...m }) => m) }));
  function scan() {
    if (paused) return;
    const fresh = new Map();
    for (const a of document.getAnimations()) {
      if (known.has(a)) continue; known.add(a);
      const el = a.effect?.target, t = a.effect?.getTiming?.();
      if (!el?.isConnected || a.effect.pseudoElement || a.timeline !== document.timeline || t.iterations !== 1 || !(t.duration >= 60 && t.duration <= 10000)) continue;
      fresh.set(el, [...(fresh.get(el) || []), a]);
    }
    let news = false;
    for (const [el, list] of fresh) {
      if (list.some(a => cutShort(el, a))) continue;
      const r = el.getBoundingClientRect(), m = read(el, list);
      if (!m.anims) { if (m.other.length) { skipped++; news = true; } continue; }       // an accordion starts with no height, so it is counted before its size is looked at
      if (r.width < 8 || r.height < 8) continue;
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 12) : [];
      const like = JSON.stringify([el.tagName, m.what, m.way, m.ease, m.dist, m.props, m.anims.map(a => a.duration)]);
      const twin = [...moves.values()].find(o => o.el === el && o.what === m.what && o.way === m.way) || [...moves.values()].find(o => o.like === like && o.el.parentElement === el.parentElement);
      const id = twin?.el === el ? twin.id : next++, n = twin && twin.el !== el && twin.at > performance.now() - 1500 ? twin.n + 1 : 1;     // a list whose rows arrive one by one is one move
      if (twin) { moves.delete(twin.id); if (n > 1) { moves.set(twin.id, { ...twin, n }); news = true; continue; } }
      moves.set(id, { id, el, like, at: performance.now(), n, name: nameOf(el), tag: el.tagName.toLowerCase(), elId: el.id || '', testid: el.getAttribute('data-testid') || '', cls, w: Math.round(r.width), h: Math.round(r.height), ...m });
      while (moves.size > LIMIT) moves.delete(moves.keys().next().value);
      news = true;
    }
    if (news) tell();
  }
  // Transitions and CSS animations say when they start. element.animate() does not, so look on every frame for a while after an input.
  const loop = () => { scan(); if (performance.now() < until) requestAnimationFrame(loop); else looping = false; };
  const look = ms => { until = performance.now() + ms; if (!looping) { looping = true; requestAnimationFrame(loop); } };
  for (const e of ['transitionrun', 'animationstart']) document.addEventListener(e, scan, true);
  for (const e of ['pointerdown', 'pointerup', 'keydown', 'pointerover']) addEventListener(e, () => look(1500), { capture: true, passive: true });
  look(4000);

  // Pictures. prep() puts the element at rest (every property the move drives set aside) and works out the part of the page
  // it moves in. only() then shows either the element alone or the page without it. undo() puts everything back.
  const css = p => p.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  // Hiding must happen at once, but the page's own transitions must run on: a page may wait for the end of one. So only the
  // properties that hide are taken out of an element's transitions, and only the moving element stands still.
  const SAFE = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'backdrop-filter', 'clip-path', 'color', 'background-color', 'border-color', 'box-shadow', 'fill', 'stroke', 'width', 'height', 'max-height', 'max-width', 'top', 'right', 'bottom', 'left', 'margin', 'padding', 'font-size', 'letter-spacing', 'grid-template-rows', 'grid-template-columns'];
  const HIDES = ['visibility'], PAINT = ['opacity', 'background-color', 'border-color', 'box-shadow', 'outline-color'];
  let rules = '';
  const mark = (el, k, v) => { el.setAttribute(k, v); bare.marks.push([el, k]); };
  function hush(el) {
    const kinds = new Map(), F = document.activeElement, focus = F && F !== document.body && F !== document.documentElement && !el.contains(F) ? F : null;
    mark(el, 'data-nailr-move', ''); if (focus) mark(focus, 'data-nailr-focus', focus.contains(el) ? 'around' : 'away');
    for (const n of document.querySelectorAll('*')) {
      if (n === el) continue;
      const cs = getComputedStyle(n), names = cs.transitionProperty.split(',').map(s => s.trim()), ban = n === focus ? [...HIDES, ...PAINT] : HIDES;
      if (!/[1-9]/.test(cs.transitionDuration + cs.transitionDelay) || !names.some(p => p === 'all' || ban.includes(p))) continue;
      const v = (names.length === 1 && names[0] === 'all' ? SAFE.filter(p => !ban.includes(p)) : names.includes('all') ? ['none'] : names.map(p => (ban.includes(p) ? '--nailr' : p))).join(', ');
      if (!kinds.has(v)) kinds.set(v, kinds.size); mark(n, 'data-nailr-still', kinds.get(v));
    }
    rules = '[data-nailr-move], *::before, *::after, ::backdrop { transition:none !important; } ' + [...kinds].map(([v, i]) => `[data-nailr-still="${i}"] { transition-property:${v} !important; }`).join(' ');
    sheet.replaceSync(rules);
  }
  async function prep(id) {
    const m = moves.get(id), el = m?.el; if (!el) return { why: 'That move is no longer in the list. Set it off again in the app.' };
    if (!el.isConnected || !el.getClientRects().length) return { why: `“${m.name}” is not on the page now. Bring it back in the app, then tune it.` };
    // Still on its way: let it arrive, so the page hears the end of its own transition.
    const own = el.getAnimations().filter(a => a.effect.getComputedTiming().endTime < 1e4);
    await Promise.race([Promise.allSettled(own.map(a => a.finished)), new Promise(r => setTimeout(r, 2000))]); await frame();
    if (!el.isConnected || !el.getClientRects().length) return { why: `“${m.name}” is not on the page now. Bring it back in the app, then tune it.` };
    paused = true; bare = { el, style: el.getAttribute('style'), marks: [] }; sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; hush(el);
    const set = (p, v) => el.style.setProperty(css(p), v, 'important'), pose = k => { m.props.forEach(p => set(p, k?.[p] ?? AT_REST[p] ?? 'none')); return el.getBoundingClientRect(); };
    set('transition', 'none');
    const vw = innerWidth, vh = innerHeight, ends = m.anims.flatMap(a => a.frames.map(k => pose(k)));
    let rest = pose(null);
    const origin = getComputedStyle(el).transformOrigin, pad = 24, W = rest.width, H = rest.height;
    // The part of the page the lanes show: every pose of the move, some room, and no more than the window or a clipping parent shows.
    let x0 = Math.min(...ends.map(r => r.left)) - pad, y0 = Math.min(...ends.map(r => r.top)) - pad, x1 = Math.max(...ends.map(r => r.right)) + pad, y1 = Math.max(...ends.map(r => r.bottom)) + pad;
    const clip = r => { x0 = Math.max(x0, r.left); y0 = Math.max(y0, r.top); x1 = Math.min(x1, r.right); y1 = Math.min(y1, r.bottom); };
    clip({ left: 0, top: 0, right: vw, bottom: vh });
    if (getComputedStyle(el).position !== 'fixed') for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/hidden|clip|auto|scroll/.test(getComputedStyle(p).overflow)) clip(p.getBoundingClientRect());
    x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1);
    if (x1 - x0 < 8 || y1 - y0 < 8) return { why: `“${m.name}” is outside the window now. Scroll to it in the app, then tune it.` };
    const at = { x: rest.left - x0, y: rest.top - y0, w: W, h: H }, room = 40;          // room: for the element's own shadow
    // The element alone is photographed at rest. When rest is outside the window, it is slid in for the picture.
    const inside = rest.left >= 0 && rest.top >= 0 && rest.right <= vw && rest.bottom <= vh;
    if (!inside) { set('transform', `translate(${Math.round(Math.max(0, Math.min(room, vw - W)) - rest.left)}px, ${Math.round(Math.max(0, Math.min(room, vh - H)) - rest.top)}px)`); rest = el.getBoundingClientRect(); }
    const l = Math.max(0, Math.floor(rest.left - room)), t = Math.max(0, Math.floor(rest.top - room)), r = Math.min(vw, Math.ceil(rest.right + room)), b = Math.min(vh, Math.ceil(rest.bottom + room));
    return { region: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, shot: { x: l, y: t, width: r - l, height: b - t }, box: at, pic: { x: l - rest.left, y: t - rest.top, w: r - l, h: b - t }, origin, anims: m.anims };
  }
  async function only(part) {
    const el = bare.el; el.style.setProperty('visibility', 'visible', 'important');
    // What has the focus is made clear, not hidden: a hidden element loses focus, and a page may close its menu on that.
    if (part === 'back') el.style.setProperty('opacity', '0', 'important');
    sheet.replaceSync(rules + (part === 'el'
      ? ` html, body { background:transparent !important; } ::backdrop { background:transparent !important; backdrop-filter:none !important; } *:not([data-nailr-move], [data-nailr-move] *, [data-nailr-focus]) { visibility:hidden !important; }
        [data-nailr-focus] { visibility:visible !important; } [data-nailr-focus="away"] { opacity:0 !important; } [data-nailr-focus="around"] { background:transparent !important; border-color:transparent !important; box-shadow:none !important; outline-color:transparent !important; }` : ''));
    await frame();
  }
  async function undo() {
    if (bare) {
      const { el, style, marks } = bare;
      sheet.replaceSync(rules);                                                          // the old look comes back at once, and only then may things move again
      if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
      void el.offsetWidth; await frame();
      el.getAnimations().forEach(a => known.add(a)); marks.forEach(([n, k]) => n.removeAttribute(k));
    }
    if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet);
    if (bare) { await frame(); bare.el.getAnimations().forEach(a => known.add(a)); }      // what this did to the element is not a move of the page
    bare = sheet = null; paused = false; scan();                                          // what the page did meanwhile is
  }
  const spot = id => { const el = moves.get(id)?.el, r = el?.isConnected && el.getBoundingClientRect(); return r && r.width && r.height ? { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height } : null; };
  window.__nailr = { prep, only, undo, spot };
};

// Wires WATCH into a page through its CDP session. onMoves gets { moves, skipped } each time the list changes.
async function watchMoves(page, cdp, onMoves) {
  let ctx = 0; const world = 'nailr';
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
  const top = (await cdp.send('Page.getFrameTree')).frameTree.frame.id;
  cdp.on('Runtime.executionContextCreated', ({ context: c }) => { if (c.name === world && c.auxData?.frameId === top) { ctx = c.id; onMoves({ moves: [], skipped: 0, fresh: true }); } });   // a new document: the old moves went with it
  cdp.on('Runtime.bindingCalled', ({ name, payload, executionContextId }) => { if (name === 'nailrMoves' && executionContextId === ctx) try { onMoves(JSON.parse(payload)); } catch {} });
  await cdp.send('Runtime.addBinding', { name: 'nailrMoves', executionContextName: world });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${WATCH})()`, worldName: world });
  const run = async code => {
    const r = await cdp.send('Runtime.evaluate', { expression: code, contextId: ctx, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || 'The page stopped answering.');
    return r.result.value;
  };
  return {
    spot: id => run(`__nailr.spot(${+id})`).catch(() => null),
    // { anims, box, pic, origin, w, h, el, back }: everything the tab needs to play the move at any speed, with no page behind it.
    async shoot(id) {
      try {
        const g = await run(`__nailr.prep(${+id})`); if (g.why) throw new Error(g.why);
        const url = async (clip, bare) => 'data:image/png;base64,' + (await page.screenshot({ clip, omitBackground: bare })).toString('base64');
        await run('__nailr.only("el")'); const el = await url(g.shot, true);
        await run('__nailr.only("back")'); const back = await url(g.region, false);
        return { id: +id, anims: g.anims, box: g.box, pic: g.pic, origin: g.origin, w: g.region.width, h: g.region.height, el, back };
      } finally { await run('__nailr.undo()').catch(() => {}); }
    },
  };
}

// ---- Pure ----
const NAMED = { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
// [x1, y1, x2, y2], or null for a curve that is not a cubic-bezier (steps, a spring written as linear()).
function bezier(s) {
  const t = String(s ?? '').trim().toLowerCase(); if (Object.hasOwn(NAMED, t)) return NAMED[t];
  const m = /^cubic-bezier\(([^()]*)\)$/.exec(t), v = m ? m[1].split(',').map(x => (x.trim() ? +x : NaN)) : [];
  return v.length === 4 && v.every(Number.isFinite) && v[0] >= 0 && v[0] <= 1 && v[2] >= 0 && v[2] <= 1 && Math.abs(v[1]) <= 5 && Math.abs(v[3]) <= 5 ? v : null;
}
const curveAt = ([a, b, c, d], p) => { let lo = 0, hi = 1, t = p; const f = (m, n) => 3 * m * t * (1 - t) ** 2 + 3 * n * t * t * (1 - t) + t ** 3; for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (f(a, c) < p) lo = t; else hi = t; } return f(b, d); };
const sameCurve = (a, b) => { const x = bezier(a), y = bezier(b); return x && y ? [1, 2, 3, 4, 5, 6, 7, 8, 9].every(i => Math.abs(curveAt(x, i / 10) - curveAt(y, i / 10)) < 0.02) : String(a).replace(/\s/g, '') === String(b).replace(/\s/g, ''); };

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => (v !== null && v !== '' && Number.isFinite(+v) && +v >= lo && +v <= hi ? Math.round(+v) : null);
const curveOf = s => { const t = text(s, 60); return bezier(t) || /^[a-z-]+(\([\d\s.,%a-z-]*\))?$/i.test(t) ? t : ''; };
const setOf = m => ({ dur: num(m?.dur, 1, 20000), dist: num(m?.dist, 0, 20000), ease: curveOf(m?.ease) });
// What a tuned pin carries: the element and move it is about, how it moved (`was`) and how it must move (`now`).
// null when it asks for nothing, or for something that is not a time, a distance or a curve.
function cleanMotion(m) {
  if (!m || typeof m !== 'object' || !['arriving', 'leaving', 'moving'].includes(m.what)) return null;
  const was = setOf(m.was), now = setOf(m.now); if (!was.dur || !now.dur || (now.ease !== was.ease && !bezier(now.ease))) return null;
  const list = v => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string');
  const out = { name: text(m.name, 40), what: m.what, way: /^[-+0]{4}$/.test(m.way) ? m.way : '', tag: text(m.tag, 40), elId: text(m.elId, 80), testid: text(m.testid, 80), cls: list(m.cls).slice(0, 12).map(c => text(c, 60)),
    how: text(m.how, 60), props: list(m.props).slice(0, 7).map(p => text(p, 20)), wait: num(m.wait, 0, 20000) || 0, was, now };
  return asks(out).length ? out : null;
}
// The changes a tuned pin asks for: [{ prop, was, now }].
function asks({ was, now }) {
  const out = [];
  if (now.dur !== was.dur) out.push({ prop: 'time', was: `${was.dur} ms`, now: `${now.dur} ms` });
  if (now.dist !== null && was.dist && now.dist !== was.dist) out.push({ prop: 'travel', was: `${was.dist} px`, now: `${now.dist} px` });
  if (now.ease && !sameCurve(now.ease, was.ease)) out.push({ prop: 'curve', was: was.ease || 'mixed', now: now.ease });
  return out;
}
// The same words the tab puts in the note (`mtNote` in ui.html).
const motionNote = m => asks(m).map(a => (a.prop === 'time' ? `Take ${a.now}${m.wait ? ' in all, the delay included' : ''}, not ${a.was}.` : a.prop === 'travel' ? `Travel ${a.now}, not ${a.was}.` : `Use ${a.now}, not ${a.was}.`)).join(' ');

// Is this the element a tuned pin is about, doing the same thing? An id or a test id settles it. Else its name and most of
// its classes must agree: two cards with the same classes are not one card. A wrong match would say PASS about another element.
function sameMove(m, seen) {
  if (!m || !seen || m.tag !== seen.tag || m.what !== seen.what || (m.what === 'moving' && m.way !== seen.way)) return false;
  if (m.testid || seen.testid) return m.testid === seen.testid;
  if (m.elId || seen.elId) return m.elId === seen.elId;
  if (m.name !== seen.name) return false;
  const a = new Set(m.cls), b = new Set(seen.cls || []), both = [...a].filter(c => b.has(c)).length;
  return !(a.size || b.size) || both / Math.max(a.size, b.size) >= 0.5;
}
// Each thing the pin asked for against the move as it plays now, in the shape of a "Done when" target (lib/facts.js measure()).
// With no `seen` nothing was measured: ok is null. A clock rounds and a layout rounds, so 10 ms and 1 px are not a miss.
function motionRows(m, seen) {
  return asks(m).map(a => {
    const row = (v, ok) => ({ prop: `motion ${a.prop}`, op: 'is', value: a.now, goal: `exactly ${a.now}`, seen: v, ok });
    if (!seen) return row('', null);
    if (a.prop === 'time') return row(`${seen.dur} ms`, Math.abs(seen.dur - m.now.dur) <= 10);
    if (a.prop === 'travel') return seen.dist === null || seen.dist === undefined ? row('', null) : row(`${seen.dist} px`, Math.abs(seen.dist - m.now.dist) <= 1);
    return seen.ease ? row(seen.ease, sameCurve(seen.ease, m.now.ease)) : row('', null);
  });
}

module.exports = { WATCH, watchMoves, bezier, sameCurve, cleanMotion, asks, motionNote, sameMove, motionRows };
