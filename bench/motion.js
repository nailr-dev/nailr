#!/usr/bin/env node
// Motion test (`npm run motion`): plays the three moments on the real server in a headless browser and measures them.
// Send flight, working card, round landing, pins that land on scroll, the agent panel with auto-start, reduced motion.
// It samples frames, so a moment that stops drawing fails here. `--frames=<dir>` also saves the frames as PNGs to look at.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execFileSync } = require('child_process');
const C = require('../lib/capture');
const { languageLint, selfTest } = require('./lint-lang');

// Surfaces that follow design/LANGUAGE.md. Phase 3 adds each one here as it moves to the parts; the lint then holds it.
const MIGRATED_SURFACES = ['#status'];
// Surfaces that are only there in one state. Each opens its states, lints them, and closes again.
const MIGRATED_STATES = {
  // The note card: an earlier-round pin's card, then a new pin's composer.
  async '#pop'(pg, lint) {
    const out = [];
    await pg.evaluate(() => select(old[0], false)); await pg.waitForSelector('#pop.on.lang'); await pg.waitForFunction(() => !document.querySelector('#pop.ps'));
    out.push(...(await lint('#pop')).map(e => 'card ' + e));
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    const b = await pg.locator('#paper').boundingBox(); await pg.mouse.click(b.x + b.width * .3, b.y + b.width * .09);
    await pg.waitForSelector('#pop.on.lang #p-tabs:not([hidden])'); await pg.fill('#pop textarea', 'Shorter intro'); await pg.waitForFunction(() => !document.querySelector('#pop.ps'));
    out.push(...(await lint('#pop')).map(e => 'composer ' + e));
    await pg.evaluate(() => { remove(current); }); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    return out;
  },
  // The notes list, with earlier-round rows and one new pin, on every tab: by state, then by kind. A kind tab lists only that kind.
  async '#pop.list'(pg, lint) {
    const out = [], b = await pg.locator('#paper').boundingBox();
    await pg.mouse.click(b.x + b.width * .3, b.y + b.width * .09); await pg.waitForSelector('#pop.on #p-tabs:not([hidden])');
    await pg.fill('#pop textarea', 'Shorter intro'); await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    await pg.mouse.move(2, 2); await pg.keyboard.press('n'); await pg.waitForSelector('#pop.on.list.lang');
    await pg.waitForFunction(() => !document.querySelector('#pop.ps') && document.querySelector('#p-body .rw') && !document.querySelector('#p-body').getAnimations({ subtree: true }).length);
    out.push(...(await lint('#pop')).map(e => 'list ' + e));
    if (await pg.textContent('#p-head [data-act="copymd"]') !== 'Copy Markdown') out.push('list: the copy action does not read "Copy Markdown"');
    for (const f of ['todo', 'new', 'fix', 'ask', 'keep']) {
      if (!(await pg.$(`#p-tabs [data-f="${f}"]`))) { out.push(`list: no ${f} tab`); continue; }
      await pg.click(`#p-tabs [data-f="${f}"]`); await pg.mouse.move(2, 2);
      await pg.waitForFunction(() => !document.querySelector('#p-body').getAnimations({ subtree: true }).length);
      out.push(...(await lint('#pop')).map(e => `list ${f} ` + e));
      const got = await pg.evaluate(f => {
        const T = document.querySelector('#p-tabs'), on = T.querySelector('.on').getBoundingClientRect(), t = T.getBoundingClientRect(), tops = new Set([...T.children].map(b => b.offsetTop));
        return { kinds: [...document.querySelectorAll('#p-body .rw')].map(r => r.querySelector('.t-mono').textContent.split(/\s/)[0]), want: WHAT[f]?.toUpperCase(), shown: on.left >= t.left - 1 && on.right <= t.right + 1, rows: tops.size };
      }, f);
      if (!got.kinds.length) out.push(`list ${f}: no rows`);
      if (got.want && got.kinds.some(k => k !== got.want)) out.push(`list ${f}: rows of another kind: ${got.kinds.join(', ')}`);
      if (!got.shown) out.push(`list ${f}: the active tab is out of view`);
      if (got.rows > 1) out.push(`list ${f}: the tabs wrap onto ${got.rows} lines`);
    }
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    await pg.evaluate(() => { remove(pins[pins.length - 1]); listFilter = 'all'; }); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    return out;
  },
  // The review view. Demo Mode keeps it shut (demo results carry no evidence), so this gives each earlier pin evidence
  // cut from the demo pictures, opens the view past the gate, and lints an open result, a pin that failed, and an accepted one.
  async '#rq'(pg, lint) {
    const out = [];
    await pg.evaluate(() => {
      old.forEach((o, i) => { const r = { page: o.page, x: o.x - .04, y: o.y - .01, w: .2, h: .05 };
        o.ev = { was: r, now: r, facts: [['Colour', '#888888', '#222222'], ['Padding', '8px', '12px']],
          claims: [{ prop: 'color', was: '#888888', now: '#222222', ok: i !== 1, seenNow: '#333333' }, { prop: 'font-weight', now: '600', ok: null }] }; });
      toggleQueue(true); rqDraw(true);
    });
    await pg.waitForSelector('#rq.on.lang');
    const settle = () => pg.waitForFunction(() => !document.querySelector('#rq-side.ps') && !document.querySelector('#rq').getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity));
    await settle(); out.push(...(await lint('#rq')).map(e => 'open ' + e));
    await pg.evaluate(() => { rqStep(1); }); await settle(); out.push(...(await lint('#rq')).map(e => 'next ' + e));
    await pg.evaluate(() => { rqCur.state = 'ok'; rqDraw(false); }); await settle(); out.push(...(await lint('#rq')).map(e => 'accepted ' + e));
    if (!(await pg.$('#rq .wipe .fr'))) out.push('review: the element has no frame in the wipe');
    await pg.evaluate(() => { old.forEach(o => { o.state = null; delete o.ev; }); rqCur = null; toggleQueue(false); });
    await pg.waitForFunction(() => document.querySelector('#rq').hidden);
    return out;
  },
  // The motion view. It needs the live app, so this gives it two moves and two small pictures, and lints it as it opens,
  // with a version picked, with "More like this one", and with a typed number.
  async '#mt'(pg, lint) {
    const out = [];
    await pg.evaluate(() => {
      const pic = (w, h, c) => { const k = document.createElement('canvas'); k.width = w; k.height = h; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, w, h); return k.toDataURL(); };
      const by = [{ offset:0, easing:'ease', transform:'translateY(40px)', opacity:'0', by:[0, 40] }, { offset:1, easing:'ease', transform:'none', opacity:'1', by:[0, 0] }];
      const m = { id:1, name:'Your table is held', what:'arriving', how:'CSS transition', props:['transform', 'opacity'], n:1, dur:700, dist:40, wait:0, ease:'ease', bend:true };
      window.__call = call; window.call = async () => ({ id:1, w:360, h:200, box:{ x:24, y:24, w:280, h:112 }, pic:{ x:0, y:0, w:280, h:112 }, origin:'140px 56px', el:pic(280, 112, '#1f4d3d'), back:pic(360, 200, '#f7f5f0'), anims:[{ duration:700, delay:0, easing:'linear', direction:'normal', frames:by }] });
      using = true; mtMoves = [m, { ...m, id:2, name:'18:30', n:3, what:'leaving' }]; mtSkipped = 2; swShow(); toggleMt(true);
    });
    await pg.waitForSelector('#mt.on.lang #mt-lanes .lane:nth-child(4)');
    const settle = () => pg.waitForFunction(() => !document.querySelector('#mt-side.ps') && !document.querySelector('#mt').getAnimations({ subtree: true }).some(a => a.playState === 'running'));
    const look = async k => { await settle(); out.push(...(await lint('#mt')).map(e => k + ' ' + e)); const o = await pg.evaluate(() => { const M = document.querySelector('#mt-main'); return Math.max(M.scrollWidth - M.clientWidth, document.documentElement.scrollWidth - innerWidth); }); if (o > 0) out.push(`${k}: ${o}px wider than the window`); };
    await look('open');
    await pg.click('#mt .lane:nth-child(2)'); await pg.mouse.move(2, 2); await look('picked');
    await pg.keyboard.press('m'); await look('more');
    await pg.click('#mt .in[data-k="dur"]'); await pg.keyboard.type('320'); await pg.keyboard.press('Enter'); await look('typed');
    if (await pg.textContent('#mt-note') !== 'Take 320 ms, not 700 ms.') out.push('typed: the note reads ' + await pg.textContent('#mt-note'));
    await pg.evaluate(() => { toggleMt(false); using = false; mtMoves = []; mtSkipped = 0; swShow(); window.call = window.__call; });
    await pg.waitForFunction(() => document.querySelector('#mt').hidden);
    return out;
  },
  // The agent panel, docked on the left under the companion. On a wide window the page makes room.
  async '#agent'(pg, lint) {
    await pg.evaluate(() => toggleAgent(true)); await pg.waitForSelector('#agent.on.lang');
    await pg.waitForFunction(() => !document.querySelector('#agent.ps') && !document.querySelector('#agent').getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity));
    const out = (await lint('#agent')).map(e => 'agent ' + e);
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#agent').hidden && !document.querySelector('#stage').style.transform);
    return out;
  },
  // The review file panel, docked on the right under Share.
  async '#share'(pg, lint) {
    await pg.evaluate(() => toggleShare(true)); await pg.waitForSelector('#share.on.lang');
    await pg.waitForFunction(() => !document.querySelector('#share.ps') && !document.querySelector('#share').getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity));
    const out = (await lint('#share')).map(e => 'share ' + e);
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#share').hidden && !document.querySelector('#stage').style.transform);
    return out;
  },
  // The shortcuts sheet over the scrim.
  async '#keys'(pg, lint) {
    await pg.evaluate(() => toggleKeys(true)); await pg.waitForSelector('#keys.on.lang');
    await pg.waitForFunction(() => !document.querySelector('#keys.ps') && !document.querySelector('#keys').getAnimations({ subtree: true }).length);
    const out = (await lint('#keys')).map(e => 'keys ' + e);
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#keys').hidden);
    return out;
  },
  // Round history, with one new pin in this round and the earlier round's results. On a wide window the page makes room.
  async '#hist'(pg, lint) {
    const out = [], b = await pg.locator('#paper').boundingBox();
    await pg.mouse.click(b.x + b.width * .3, b.y + b.width * .09); await pg.waitForSelector('#pop.on #p-tabs:not([hidden])');
    await pg.fill('#pop textarea', 'Shorter intro'); await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    await pg.mouse.move(2, 2); await pg.keyboard.press('h'); await pg.waitForSelector('#hist.on.lang');
    await pg.waitForFunction(() => !document.querySelector('#hist.ps') && document.querySelector('#h-body .rw') && !document.querySelector('#hist').getAnimations({ subtree: true }).some(a => a.effect.getTiming().iterations !== Infinity));   // open cells breathe forever
    out.push(...(await lint('#hist')).map(e => 'history ' + e));
    if (await pg.evaluate(() => innerWidth > 760)) {
      const gap = await pg.evaluate(() => document.querySelector('#paper').getBoundingClientRect().left - document.querySelector('#hist').getBoundingClientRect().right);
      if (gap < 8) out.push(`history: the page sits under the panel (${Math.round(gap)}px)`);
    } else {   // a phone: full width, 16px from each edge, and nothing wider than the window
      const m = await pg.evaluate(() => { const r = document.querySelector('#hist').getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(innerWidth - r.right), over: document.documentElement.scrollWidth - innerWidth }; });
      if (m.l !== 16 || m.r !== 16 || m.over) out.push(`history on a phone: ${m.l}px left, ${m.r}px right, ${m.over}px wider than the window`);
    }
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => !document.querySelector('#hist.on') && !document.querySelector('#stage').style.transform);
    await pg.evaluate(() => { remove(pins[pins.length - 1]); }); await pg.waitForFunction(() => document.querySelector('#pop').hidden);
    return out;
  },
};

const root = path.join(__dirname, '..'), pinJs = path.join(root, 'pin.js');
const framesDir = (process.argv.find(a => a.startsWith('--frames=')) || '').slice(9);
// `--part=2/3` plays one third of the suite, so CI can spread it over three Macs. Each part starts from a fresh server or
// the demo file, so it needs nothing from the part before it. Without the flag every check runs.
const partArg = process.argv.find(a => a.startsWith('--part'));
if (partArg && !/^--part=[123]\/3$/.test(partArg)) { console.error(`${partArg}: use --part=1/3, --part=2/3 or --part=3/3`); process.exit(2); }
const only = partArg ? +partArg[7] : 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The frame budget (design/LANGUAGE.md §5): no task over 50ms during Send, Working and Round lands, held here at 50ms.
// Shared CI runners have 2 to 3 cores and no GPU, so canvas encoding and layout run in software, many times slower than
// a laptop: CI run 49234629768 saw Send tasks of 50 to 94ms on Ubuntu and 55 to 465ms on macOS for work that takes
// under 20ms here. On CI the check still fails a task that freezes the page; MOTION_BUDGET=<ms> sets it by hand.
const BUDGET = +process.env.MOTION_BUDGET || (process.env.CI ? 300 : 50);
// A new status line gets one 900ms light pass. Wait until it has settled.
const settled = pg => pg.waitForFunction(() => !document.querySelector('#status .ps'), null, { timeout: 5000 });

(async () => {
  const results = [], errs = [];
  let part = 1;
  const check = async (name, fn) => {
    if (only && part && part !== only) return;
    const t0 = Date.now();
    try { const note = await fn(); results.push(true); console.log(`PASS  ${name} (${Date.now() - t0}ms)${note ? ' · ' + note : ''}`); }
    catch (e) { results.push(false); console.log(`FAIL  ${name} (${Date.now() - t0}ms)\n      ${e.message}`); }
  };

  // An isolated folder, HOME and PATH: the user's prefs are not touched, and `claude` is a stand-in script.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-motion-')), file = path.join(tmp, 'report.html'), bin = path.join(tmp, 'bin');
  fs.copyFileSync(path.join(root, 'examples', 'report.html'), file);
  fs.mkdirSync(bin); fs.mkdirSync(path.join(tmp, 'home'));
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho "ARGV: $@"\nsleep 0.6\n"${process.execPath}" "${pinJs}" --notify "${file}" "Shortened the headline" --phase=editing --pin=1\nsleep 0.8\n"${process.execPath}" -e "const fs=require('fs'),f=process.argv[1];fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/<h1>[^<]*<\\/h1>/,'<h1>Q3 in short</h1>'))" "${file}"\nsleep 0.3\n`, { mode: 0o755 });
  const env = { ...process.env, HOME: path.join(tmp, 'home'), USERPROFILE: path.join(tmp, 'home'), PATH: bin + path.delimiter + process.env.PATH };
  const notify = (...a) => execFileSync(process.execPath, [pinJs, '--notify', file, ...a], { cwd: tmp, env });
  const start = (f = file) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [pinJs, f, '--stay', '--no-open'], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
    // 90s, like startPin in bench/run.js: a cold browser on a Windows runner is slow.
    let out = '', err = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server did not start: ' + out + err)); }, 90000);
    p.stderr.on('data', c => err += c);
    p.stdout.on('data', c => { out += c; const m = out.match(/http:\/\/127\.0\.0\.1:\d+\/\?t=[a-f0-9]+/); if (m) { clearTimeout(t); resolve({ p, url: m[0] }); } });
  });
  let shotN = 0;
  // VISUAL RULE 9: every gap between two items in a flex row is on the scale, and no visible text uses ' · ' as a gap.
  const offScale = (pg, roots) => pg.evaluate(roots => {
    const SCALE = [3, 4, 6, 8, 12, 16, 24], out = [], vis = n => { const r = n.getBoundingClientRect(), cs = getComputedStyle(n); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0'; };
    const box = k => { if (k.nodeType === 1) return k.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(k); return r.getBoundingClientRect(); };
    const name = n => n.id ? '#' + n.id : n.tagName.toLowerCase() + '.' + String(n.className).trim().split(/\s+/)[0];
    for (const root of document.querySelectorAll(roots)) for (const c of [root, ...root.querySelectorAll('*')]) {
      if (!vis(c)) continue;
      for (const t of c.childNodes) if (t.nodeType === 3 && / · /.test(t.textContent)) out.push(`${name(c)}: text dot "${t.textContent.trim().slice(0, 30)}"`);
      const cs = getComputedStyle(c); if (!/flex/.test(cs.display) || /space-|end/.test(cs.justifyContent) || /column/.test(cs.flexDirection)) continue;
      const kids = [...c.childNodes].filter(k => k.nodeType === 1 ? vis(k) && getComputedStyle(k).position !== 'absolute' && !getComputedStyle(k).marginLeft.startsWith('auto') : k.nodeType === 3 && k.textContent.trim());
      for (let i = 1; i < kids.length; i++) {
        const a = box(kids[i - 1]), z = box(kids[i]);
        if (Math.abs((a.top + a.bottom) / 2 - (z.top + z.bottom) / 2) > 6) continue;
        // Two elements: layout boxes, so an item that is still scaling in (a new cell) does not read as a wider gap.
        const x = kids[i - 1], y = kids[i], laid = x.nodeType === 1 && y.nodeType === 1 && x.offsetParent && x.offsetParent === y.offsetParent;
        const g = Math.round(laid ? y.offsetLeft - x.offsetLeft - x.offsetWidth : z.left - a.right);
        if (g >= 0 && g <= 24 && !SCALE.some(v => Math.abs(v - g) <= 1)) out.push(`${name(c)}: ${g}px before "${(kids[i].textContent || '').trim().slice(0, 20)}"`);
      }
    }
    return out;
  }, roots);
  const shot = async (pg, name) => { if (framesDir) { fs.mkdirSync(framesDir, { recursive: true }); await pg.screenshot({ path: path.join(framesDir, `${String(++shotN).padStart(2, '0')}-${name}.png`) }); } };
  // Sample a moment: on every frame the page draws for `ms`, read the effect layer and whatever `probe` returns.
  // It runs inside the page, so a slow runner gives fewer frames but never misses the ones that were drawn.
  // A string, not a function, so `probe` can be passed in as source. One picture is taken part way through.
  const sampler = (ms, probe) => `new Promise(done => {
      const c = document.querySelector('#fx'), probe = ${probe ? probe.toString() : 'null'}, out = [], t0 = performance.now();
      const lit = () => { if (!c.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };
      const tick = () => { out.push({ t: Math.round(performance.now() - t0), lit: lit(), ...(probe ? probe() : {}) }); if (performance.now() - t0 < ${ms}) requestAnimationFrame(tick); else done(out); };
      requestAnimationFrame(tick);
    })`;
  const sample = async (pg, name, ms, probe) => {
    const run = pg.evaluate(sampler(ms, probe));
    if (framesDir) { await sleep(ms * .4); await shot(pg, name); }
    return run;
  };
  // The same sampler, started inside the page when `landRound()` starts the sweep (`#round.roll`). Sampling after
  // Playwright sees `#paper.landing` costs round trips, and the class is set before the pictures decode, so on a slow
  // runner the 750ms sweep was mostly over, or not yet started, inside the window. Once per tab.
  const sampleLanding = async (pg, ms, probe) => {
    const src = `(() => { if (window.__landW || sessionStorage.getItem('landSampled')) return; window.__landW = 1;
      const mo = new MutationObserver(() => { if (!document.querySelector('#paper.landing') || !document.querySelector('#round.roll')) return; mo.disconnect(); sessionStorage.setItem('landSampled', '1');
        ${sampler(ms, probe)}.then(out => { window.__land = out; }); });
      mo.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); })()`;
    await pg.addInitScript(src); await pg.evaluate(src);
    return () => pg.waitForFunction(() => window.__land, null, { timeout: 15000 }).then(h => h.jsonValue());
  };
  const open = async (browser, url, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, ...opts }), pg = await ctx.newPage();
    // Long tasks (over 50ms) are kept from the first byte, for the frame budget check.
    await ctx.addInitScript(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push({ t: e.startTime, d: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true }); });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text() + ' ' + (m.location()?.url || '').replace(/\?t=\w+/, '')); });
    // MOTION_CPU=20 slows the page's CPU, to see a slow CI runner here.
    if (process.env.MOTION_CPU) await (await ctx.newCDPSession(pg)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.MOTION_CPU });
    await pg.goto(url, { waitUntil: 'networkidle' }); await pg.waitForSelector('#paper.in');
    return pg;
  };
  const pinAt = async (pg, fx, fy, note, gaps = false) => { const b = await pg.locator('#paper').boundingBox(); await pg.mouse.click(b.x + b.width * fx, b.y + b.width * fy); await pg.waitForSelector('#pop.on'); await pg.fill('#pop textarea', note); if (gaps) gapsSeen.push(...(await offScale(pg, '#pop')).map(g => 'composer ' + g)); await pg.keyboard.press('Escape'); await sleep(150); };
  const gapsSeen = [], moments = {};
  // A moment's window in the page's own clock. The round lands in a reloaded tab, so each window keeps its long tasks when it closes.
  const lap = async (pg, k) => {
    const t = await pg.evaluate(() => performance.now());
    if (!moments[k]) { moments[k] = { a: t }; return; }
    const { a } = moments[k]; moments[k].z = t;
    const all = (await pg.evaluate(() => window.__long)).filter(e => e.t + e.d > a && e.t < t);
    moments[k].worst = Math.max(0, ...all.map(e => e.d)); moments[k].tasks = all.map(e => `${e.d}ms at +${Math.round(e.t - a)}ms`);
    moments[k].over = all.filter(e => e.d > BUDGET).map(e => `${k}: ${e.d}ms at +${Math.round(e.t - a)}ms`);
  };

  let srv = await start(), browser;
  try {
    // MOTION_ARGS adds Chrome flags: "--use-angle=swiftshader --enable-unsafe-swiftshader" draws with no GPU, like a CI runner.
    browser = await C.launchBrowser({ headless: true, args: ['--no-sandbox', ...(process.env.MOTION_ARGS ? process.env.MOTION_ARGS.split(' ') : [])] });
    let pg = await open(browser, srv.url);
    // The GPU as the page sees it: ui.html leaves the glow out on a software or virtual one.
    console.log('GPU   ' + await pg.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl'), x = gl?.getExtension('WEBGL_debug_renderer_info'); return gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL'; }));

    await check('Cables and hover · each target plugs into its own port on the card, a light runs inside, a hovered note lights its spots', async () => {
      const cp = await open(browser, srv.url), b = await cp.locator('#paper').boundingBox();
      await settled(cp);
      // A new status line ("Fix noted") gets one light pass: a sheen on the text's ::after, transform and opacity only,
      // 900ms on the language curve. Then it is still. The line comes back to its rest text 1400ms after the pin.
      await cp.mouse.click(b.x + b.width * .15, b.y + b.width * .05); await cp.waitForSelector('#pop.on');
      await cp.waitForFunction(() => document.querySelector('#status .st-line.ps')?.textContent === 'Fix noted', null, { timeout: 5000 });   // the line decodes first, then the pass
      const ps = await cp.evaluate(() => { const l = document.querySelector('#status .st-line'), a = l?.getAnimations({ subtree: true }).find(x => x.effect.pseudoElement === '::after'), t = a?.effect.getTiming();
        return { text: l?.textContent, on: !!l?.classList.contains('ps'), dur: t?.duration, ease: t?.easing, props: a ? [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k).filter(p => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))].sort().join() : '' }; });
      assert.equal(ps.text, 'Fix noted'); assert.ok(ps.on, 'the new status line got no light pass');
      assert.equal(ps.dur, 900); assert.equal(ps.ease, 'cubic-bezier(0.23, 1, 0.32, 1)'); assert.equal(ps.props, 'opacity,transform', 'the pass animates more than transform and opacity: ' + ps.props);
      // 150ms after the pass's own end, timed from when the page started it (a slow runner starts it late), it has finished.
      // At 1400ms the line goes back to its rest text, which gets its own pass; on a slow runner the two can overlap, so the
      // check after this one waits for the rest text to settle too.
      const done = await cp.evaluate(async () => { const a = document.querySelector('#status .st-line')?.getAnimations({ subtree: true }).find(x => x.effect.pseudoElement === '::after'); if (!a) return 'no pass';
        await a.ready; const t = a.effect.getTiming(), end = a.startTime + t.delay + t.duration + 150;
        while (document.timeline.currentTime < end) await new Promise(r => setTimeout(r, 25));
        const l = document.querySelector('#status .st-line'); return a.playState + (l?.textContent === 'Fix noted' && l.classList.contains('ps') ? ' still lit' : ''); });
      // 'idle': the rest text's pass replaced it on the same line before it ended, which a slow runner does.
      assert.ok(['finished', 'idle'].includes(done), `the "Fix noted" pass did not end on time: ${done}`);
      // Settled: the same text, no pass and no animation for 600ms (longer than a decode).
      await cp.waitForFunction(() => { const s = document.querySelector('#status'), t = s.textContent, busy = !!s.querySelector('.ps') || s.getAnimations({ subtree: true }).length > 0;
        if (busy || t !== window.__st) { window.__st = t; window.__stT = performance.now(); return false; } return performance.now() - window.__stT > 600; }, null, { timeout: 8000, polling: 50 });
      assert.deepEqual(await cp.evaluate(() => [document.querySelector('#status .ps')?.className || '', document.querySelector('#status').getAnimations({ subtree: true }).length]), ['', 0], 'the status line did not settle after its pass');
      await cp.fill('#pop textarea', 'Same fix on all three');
      await cp.keyboard.down('Shift'); await cp.mouse.click(b.x + b.width * .35, b.y + b.width * .32); await cp.mouse.click(b.x + b.width * .12, b.y + b.width * .53); await cp.keyboard.up('Shift');
      await sleep(500); await shot(cp, 'cables');
      const w = await cp.evaluate(() => {
        const pop = document.querySelector('#pop').getBoundingClientRect(), ports = [...document.querySelectorAll('.wires rect.w-port')].map(r => r.getBoundingClientRect());
        const onEdge = ports.every(p => { const x = p.left + p.width / 2, y = p.top + p.height / 2; return Math.min(Math.abs(x - pop.left), Math.abs(x - pop.right), Math.abs(y - pop.top), Math.abs(y - pop.bottom)) < 1.5; });
        const key = ports.map(p => Math.round(p.top) + ':' + Math.round(p.left));
        return { strips: document.querySelectorAll('.wires path.w-line').length, ports: ports.length, onEdge, distinct: new Set(key).size, ends: document.querySelectorAll('.wires rect.w-end').length,
          pulses: [...document.querySelectorAll('.wires path.w-pulse')].filter(p => p.getAnimations().length).length, width: getComputedStyle(document.querySelector('.wires path.w-line')).strokeWidth,
          dither: document.querySelectorAll('.wires .w-side').length };
      });
      assert.equal(w.strips, 3, `expected one cable per target (3), saw ${w.strips}`); assert.equal(w.ports, 3); assert.ok(w.onEdge, 'a port is not on the card edge'); assert.equal(w.distinct, 3, 'two ports stack');
      assert.equal(w.ends, 3); assert.equal(w.pulses, 6, 'the light inside the cables does not run'); assert.equal(w.width, '6px'); assert.equal(w.dither, 0, 'the dotted trail is back');
      await cp.keyboard.press('Escape'); await sleep(200); await cp.click('#t-notes'); await cp.waitForSelector('#pop.on.list');
      await cp.hover('#p-body .rw'); await sleep(500); await shot(cp, 'hover-lit');
      const lit = await cp.evaluate(() => ({ n: document.querySelectorAll('.wash.lit').length, inset: getComputedStyle(document.querySelector('.wash.lit'), '::before').boxShadow }));
      assert.equal(lit.n, 3, `a hovered note with 3 targets lit ${lit.n} spots`); assert.match(lit.inset, /255, 255, 255/, 'the lit spot has no white inset line');
      await cp.mouse.move(5, 500); await sleep(200);
      assert.equal(await cp.evaluate(() => document.querySelectorAll('.wash.lit').length), 0, 'spots stay lit after the pointer leaves');
      // Two notes on one element: their badges sit side by side and read in order, left to right.
      await cp.keyboard.press('Escape'); await sleep(150);
      for (const [x, y] of [[.66, .3], [.665, .305]]) { await cp.mouse.click(b.x + b.width * x, b.y + b.width * y); await cp.waitForSelector('#pop.on'); await cp.fill('#pop textarea', 'Twin ' + x); await cp.keyboard.press('Escape'); await sleep(200); }
      const twins = await cp.evaluate(() => [...document.querySelectorAll('.pin:not(.old)')].filter(n => /^0[23]$/.test(n.textContent)).sort((a, z) => a.getBoundingClientRect().left - z.getBoundingClientRect().left).map(n => n.textContent));
      assert.deepEqual(twins, ['02', '03'], `badges on one element read ${twins.join(' ')}`);
      // Packed targets (the $2.8M label sits about 5px over its bar): one frame round both, one cable, the badge outside.
      await cp.keyboard.press('Escape'); await sleep(150);
      const [lab, bar] = await cp.evaluate(() => [boxes[0].find(q => q[4] === 'text' && q[0] > .6 && q[1] < .3), boxes[0].find(q => q[4] === 'rect' && q[0] > .6)]);
      await cp.mouse.click(b.x + b.width * (lab[0] + lab[2] / 2), b.y + b.height * (lab[1] + lab[3] / 2)); await cp.waitForSelector('#pop.on'); await cp.fill('#pop textarea', 'Packed');
      await cp.keyboard.down('Shift'); await cp.mouse.click(b.x + b.width * (bar[0] + bar[2] * .2), b.y + b.height * (bar[1] + bar[3] * .9)); await cp.keyboard.up('Shift'); await sleep(500); await shot(cp, 'packed');
      const pk = await cp.evaluate(() => ({ group: document.querySelectorAll('.wash.group').length, strips: document.querySelectorAll('.wires path.w-line').length }));
      assert.equal(pk.group, 1, 'two packed targets got no group frame'); assert.equal(pk.strips, 1, `two packed targets drew ${pk.strips} cables, expected 1`);
      await cp.keyboard.press('Escape'); await sleep(300);
      const cover = await cp.evaluate(() => { const g = document.querySelector('.wash.group').getBoundingClientRect(), m = [...document.querySelectorAll('.pin')].find(n => /×2/.test(n.textContent) && n.textContent.startsWith('04')).getBoundingClientRect();
        return m.right > g.left && m.left < g.right && m.bottom > g.top && m.top < g.bottom; });
      assert.ok(!cover, 'the badge of a packed group sits on the group');
      // Closing this second tab says goodbye to the server. The first tab is still open, so the server must keep running.
      await cp.context().close(); await sleep(4600);
      assert.equal((await fetch(srv.url.replace('/?', '/info?'))).status, 200, 'closing one of two tabs stopped the server');
      return `${w.strips} cables, ${w.ports} ports, ${lit.n} spots lit, packed pair: 1 frame, 1 cable`;
    });

    await check('Send · badges fly to the companion, then the card docks and the page makes room', async () => {
      await pinAt(pg, .3, .09, 'Shorter intro', true); await pinAt(pg, .4, .3, 'Calm this bar'); await pinAt(pg, .6, .52, 'Why is this empty?');
      // The first Send asks who fixes the notes. Esc cancels it and nothing is sent. The answer is saved, so it asks once.
      assert.equal(await pg.textContent('#orb-st'), 'NONE', 'the tile names an agent before one was chosen');
      await pg.click('#send'); await pg.waitForSelector('#choose.on'); await sleep(1100); await shot(pg, 'choose');
      assert.deepEqual(await pg.$$eval('#ch-opts b', l => l.map(n => n.textContent).filter(t => !/Codex|Gemini/.test(t))), ['Claude Code', 'My own agent']);
      // Nothing is picked yet, so a second Enter starts no agent. Tab stays inside.
      await pg.keyboard.press('Enter'); assert.deepEqual(await pg.evaluate(() => [document.activeElement.id, chooseOpen, sending || sent]), ['choose', true, false], 'Enter straight after Send chose for the reviewer');
      const tabs = []; for (let i = 0; i < 6; i++) { await pg.keyboard.press('Tab'); tabs.push(await pg.evaluate(() => !!document.activeElement.closest('#choose'))); }
      assert.ok(tabs.every(Boolean), 'Tab left the open chooser');
      assert.deepEqual([...await offScale(pg, '#choose'), ...await languageLint(pg, '#choose')], [], 'the chooser breaks the language');
      await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.querySelector('#choose').hidden);
      assert.equal(await pg.evaluate(() => sent || sending), false, 'Esc in the chooser sent the notes');
      await pg.click('#send'); await pg.waitForSelector('#choose.on'); await sleep(350);
      await lap(pg, 'send'); await pg.click('#ch-opts [data-h="manual"]');
      const f = await sample(pg, 'send', 1300, () => ({ flown: document.querySelectorAll('.pin.flown').length }));
      const drew = f.filter(x => x.lit > 20).length, a = moments.send.a;
      assert.ok(drew >= 4, `the flight drew on only ${drew} of ${f.length} sampled frames; long tasks: ${(await pg.evaluate(() => window.__long)).filter(e => e.t + e.d > a).map(e => `${e.d}ms at +${Math.round(e.t - a)}ms`).join(', ') || 'none'}`);
      assert.ok(Math.max(...f.map(x => x.flown)) >= 2, 'badges did not leave the page during the flight');
      await pg.waitForSelector('#receipt.live-work.on'); await sleep(700); await shot(pg, 'send-card');
      const g = await pg.evaluate(() => ({ sent: document.querySelector('#paper').classList.contains('sent'), flown: document.querySelectorAll('.pin.flown').length, tf: document.querySelector('#stage').style.transform,
        card: document.querySelector('#receipt').getBoundingClientRect().right, page: document.querySelector('#paper').getBoundingClientRect().left, scrim: document.querySelector('#scrim').hidden }));
      assert.ok(g.sent && !g.flown, 'badges did not come back as sent receipts');
      assert.match(g.tf, /translateX/, 'the page did not move aside');
      assert.ok(g.page >= g.card, `the card (right edge ${g.card}) covers the page (left edge ${g.page})`);
      assert.ok(g.scrim, 'the docked card must not dim the page');
      await lap(pg, 'send');
      // Nobody works on the notes yet, and the tab says so: no phase, no timer, no pulses.
      const idle = await sample(pg, 'no-agent', 700);
      assert.ok(idle.every(x => x.lit < 5), 'pulses ran while no agent was working');
      const no = await pg.evaluate(() => ({ none: document.querySelector('#rc-none').checkVisibility(), start: document.querySelector('#rc-start').textContent, flow: document.querySelector('#rc-flow').hidden, phase: document.querySelector('#rc-phase').hidden,
        tag: document.querySelector('#orb-st').textContent, time: !!document.querySelector('#status .st-time'), focus: document.activeElement.id, work: document.querySelector('#top').classList.contains('working') }));
      assert.deepEqual(no, { none: true, start: 'Start Claude CodeG', flow: true, phase: true, tag: 'NO AGENT', time: false, focus: 'rc-prompt', work: false });
      await settled(pg); assert.match(await pg.textContent('#status'), /No agent is working on your notes yet/);
      assert.deepEqual([...await offScale(pg, '#receipt'), ...await languageLint(pg, '#receipt')], [], 'the no-agent card breaks the language');
      return `${f.filter(x => x.lit > 20).length}/${f.length} frames drew beams`;
    });

    await check('Working · steps arrive as slabs, the named pin is lit, pulses run, cells fill', async () => {
      await lap(pg, 'working'); notify('Reading 3 pins', '--phase=reading');
      const r = await sample(pg, 'read', 1000);
      assert.ok(r.some(x => x.lit > 5), 'no pulse visited the pins while the agent was reading');
      assert.deepEqual(await pg.evaluate(() => [document.querySelector('#rc-none').hidden, document.querySelector('#rc-flow').hidden, !!document.querySelector('#status .st-time')]), [true, false, true], 'the first --notify did not start the working card and the timer');
      const before = await pg.evaluate(() => document.querySelectorAll('.rc-loop .cells s.on').length);
      notify('Calmed the bar', '--phase=editing', '--pin=2', '--file=report.html:+3:-1');
      await sleep(150);
      const st = await pg.evaluate(() => ({ slabs: document.querySelectorAll('.fl-row:not(.old) .fl-slab').length, live: [...document.querySelectorAll('.pin.live')].map(n => n.textContent), washLive: document.querySelectorAll('.wash.live').length,
        phase: document.querySelector('#rc-phase').textContent, beam: getComputedStyle(document.documentElement).getPropertyValue('--beam').trim(), pins: document.querySelector('#kv-pins').textContent, lines: document.querySelector('#kv-lines').textContent }));
      assert.ok(st.slabs >= 1, 'the new step did not arrive as a slab');
      assert.deepEqual(st.live, ['02'], 'the pin the agent named is not the lit one');
      assert.equal(st.washLive, 1); assert.equal(st.phase, 'Editing'); assert.equal(st.beam, '62%'); assert.equal(st.pins, '1/3'); assert.equal(st.lines, '+3 −1');
      const e = await sample(pg, 'edit', 1500, () => {
        // The ring's far side: the effect pixels in the 3 columns right of the badge, where nothing else draws.
        const m = document.querySelector('.pin.live'), cv = document.querySelector('#fx'); if (!m?.classList.contains('took')) return { took: 0, ring: 0 };
        const b = FX.box(m), d = cv.getContext('2d').getImageData(Math.round(b.x + b.w), Math.round(b.y), 3, Math.max(1, Math.round(b.h))).data;
        let ring = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) ring++;
        return { took: 1, ring };
      });
      assert.ok(e.filter(x => x.lit > 5).length >= 3, 'no pulses ran to the pin under edit');
      assert.ok(e.some(x => x.took), 'the pulse never arrived in the badge');
      assert.ok(e.some(x => x.ring > 3), 'the ring was not drawn round the badge');
      const after = await pg.evaluate(() => document.querySelectorAll('.rc-loop .cells s.on').length);
      assert.ok(after > before, `progress cells did not fill (${before} -> ${after})`);
      notify('Checking the page', '--phase=checking'); await sleep(300);
      assert.equal(await pg.evaluate(() => document.querySelectorAll('.pin.live').length), 0, 'a pin stayed lit after the agent moved on');
      await lap(pg, 'working');
      assert.deepEqual([...gapsSeen, ...await offScale(pg, '#receipt')], [], 'gaps off the spacing scale in the composer or the waiting card');
      assert.deepEqual(await languageLint(pg, '#receipt'), [], 'the live waiting card breaks the language');
      return `cells ${before} -> ${after}`;
    });

    await check('Agent asks · the question opens in the card, the pin waits in amber, the answer goes back to the agent', async () => {
      const ask = spawn(process.execPath, [pinJs, '--ask', file, 'Keep this blue, or use the brand cobalt?', '--pin=2', '--choice=Keep this blue', '--choice=Brand cobalt'], { cwd: tmp, env });
      let out = ''; ask.stdout.on('data', c => out += c); const done = new Promise(r => ask.on('exit', r));
      await pg.waitForSelector('#rc-ask.on'); await sleep(500); await settled(pg); await shot(pg, 'ask');
      const st = await pg.evaluate(() => ({ asks: [...document.querySelectorAll('.pin.asks')].map(n => n.textContent), wash: document.querySelectorAll('.wash.asks').length, phase: document.querySelector('#rc-phase').textContent,
        q: document.querySelector('.ask-q').textContent, ch: [...document.querySelectorAll('.ask-ch button')].map(b => b.textContent), cell: document.querySelectorAll('.rc-loop .cells s.q').length, status: document.querySelector('#status').textContent }));
      assert.deepEqual(st.asks, ['02']); assert.equal(st.wash, 1); assert.equal(st.phase, 'Asking'); assert.equal(st.cell, 1);
      assert.equal(st.q, 'Keep this blue, or use the brand cobalt?'); assert.deepEqual(st.ch, ['Keep this blue', 'Brand cobalt']); assert.match(st.status, /Asks: Keep this blue/);
      const w = await sample(pg, 'ask-wait', 500);
      assert.ok(w.every(x => x.lit < 5), 'pulses ran while the agent was waiting for an answer');
      await pg.fill('#ask-in', 'Use the cobalt'); notify('Still here'); await sleep(250);
      assert.equal(await pg.inputValue('#ask-in'), 'Use the cobalt', 'a new agent step wiped the typed answer');
      await pg.keyboard.press('Enter');
      assert.equal(await done, 0); assert.equal(out.trim(), 'Use the cobalt');
      const ask2 = spawn(process.execPath, [pinJs, '--ask', file, 'Blue or cobalt?', '--pin=2', '--choice=Blue', '--choice=Brand cobalt', '--json'], { cwd: tmp, env });
      let out2 = ''; ask2.stdout.on('data', c => out2 += c); const done2 = new Promise(r => ask2.on('exit', r));
      await pg.waitForSelector('#rc-ask.on .ask-ch button:nth-child(2)'); await pg.click('#rc-ask .ask-ch button:nth-child(2)');
      assert.equal(await done2, 0); assert.deepEqual(JSON.parse(out2), { answer: 'Brand cobalt', timedOut: false });
      await sleep(450); await shot(pg, 'answered');
      const en = await pg.evaluate(() => ({ asks: document.querySelectorAll('.asks').length, on: document.querySelector('#rc-ask').classList.contains('on'), rows: [...document.querySelectorAll('.fl-row .fl-txt')].map(n => n.textContent), phase: document.querySelector('#rc-phase').textContent }));
      assert.equal(en.asks, 0); assert.equal(en.on, false); assert.ok(en.rows.includes('Answer: Brand cobalt'), en.rows.join(' | ')); assert.equal(en.phase, 'Editing');
      // The tab is reloaded while the agent waits: the question comes back on its own, and the answer still reaches the agent.
      const ask3 = spawn(process.execPath, [pinJs, '--ask', file, 'Still there?', '--pin=2', '--choice=Yes'], { cwd: tmp, env });
      let out3 = ''; ask3.stdout.on('data', c => out3 += c); const done3 = new Promise(r => ask3.on('exit', r));
      await pg.waitForSelector('#rc-ask.on'); await pg.reload({ waitUntil: 'networkidle' }); await pg.waitForSelector('#ask-host:not([hidden]) #rc-ask.on'); await sleep(600); await shot(pg, 'ask-after-reload');
      const clear = await pg.evaluate(() => document.querySelector('#paper').getBoundingClientRect().left - document.querySelector('#ask-host').getBoundingClientRect().right);
      assert.ok(clear >= 16, `the page sits under the question (${Math.round(clear)}px)`);
      assert.equal(await pg.textContent('#ask-host .ask-q'), 'Still there?'); assert.match(await pg.textContent('#ask-host .ro'), /Pin:\s*02/);
      await pg.click('#ask-host .ask-ch button'); assert.equal(await done3, 0); assert.equal(out3.trim(), 'Yes');
      await sleep(450); assert.ok(await pg.$eval('#ask-host', n => n.hidden), 'the question frame stayed open after the answer');
      const t0 = Date.now(), late = execFileSync(process.execPath, [pinJs, '--ask', file, 'Anyone?', '--timeout=1'], { cwd: tmp, env }).toString();
      assert.match(late, /No answer from the reviewer/); assert.ok(Date.now() - t0 < 4000);
      return 'answer printed to the agent';
    });

    await check('Round lands · the sweep line runs down, frames are drawn, badges carry a measured result', async () => {
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('<p id="p">', '<p id="p">In short: '));
      const run = path.join(tmp, '.nailr', fs.readdirSync(path.join(tmp, '.nailr')).find(f => /^report\.html-/.test(f)));
      fs.writeFileSync(path.join(run, 'replies.json'), JSON.stringify({ 1: { reply: 'Shortened the intro.', detail: 'report.html:12, two words in front of the first sentence.', changes: { text: 'In short' } }, 2: { reply: 'Calmed the bar.', changes: { color: ['#ff0000', '#123456'] } }, 3: 'It has no data for Q1.' }));
      notify('Done', '--phase=done');
      const landed = await sampleLanding(pg, 2300, () => ({ ly: parseFloat(document.querySelector('.vel')?.style.getPropertyValue('--ly')) || 0, hit: document.querySelectorAll('.wash.old.hit, .pin.old.hit').length }));
      execFileSync(process.execPath, [pinJs, '--reload', file], { cwd: tmp, env });
      await pg.waitForSelector('#paper.landing', { timeout: 10000 }); await lap(pg, 'land');
      if (framesDir) { await sleep(900); await shot(pg, 'land'); }
      const f = await landed();
      // The window closes before any assert, so a failed sweep still lets Frame budget judge the long tasks.
      await pg.waitForFunction(() => !document.querySelector('#paper').classList.contains('landing'), null, { timeout: 8000 }); await lap(pg, 'land');
      const seen = `frames at ${f.map(x => '+' + x.t).join(' ')}ms; long tasks ${moments.land.tasks.join(', ') || 'none'}`;
      const ly = f.map(x => x.ly);
      assert.ok(Math.max(...ly) > 300, `the sweep line reached only ${Math.max(...ly)}px (${seen})`);
      assert.ok(ly.every((v, i) => !i || v >= ly[i - 1] || v === 0), 'the sweep line went backwards');
      // The sweep is one 1px line at half resolution (about 450 to 700 lit cells), drawn for 750ms: a slow runner may draw only a few frames of it.
      const drawn = f.filter(x => x.lit > 100).length;
      assert.ok(drawn >= 3, `the sweep line was drawn on ${drawn} of ${f.length} frames (lit: ${f.map(x => x.lit).slice(0, 40).join(' ')}; ${seen})`);
      assert.ok(Math.max(...f.map(x => x.hit)) >= 2, 'frames were not drawn as the sweep passed');
      await sleep(200); await shot(pg, 'landed');
      assert.deepEqual((await languageLint(pg, '.pin-reply')).filter(e => e.startsWith('centre')), [], 'a reply label is not in the middle of its box');
      const g = await pg.evaluate(() => ({ round: document.querySelector('#round').textContent, badges: [...document.querySelectorAll('.pin.old')].map(n => n.textContent), status: document.querySelector('#status').textContent,
        over: [...document.querySelectorAll('.pin.old')].some(b => { const r = b.getBoundingClientRect(); return [...document.querySelectorAll('.wash.old')].some(w => { const q = w.getBoundingClientRect(); return r.left < q.right - 1 && r.right > q.left + 1 && r.top < q.bottom - 1 && r.bottom > q.top + 1; }); }) }));
      assert.equal(g.round, 'R2'); assert.equal(g.badges.length, 3);
      assert.ok(g.badges.every(b => /^R1·\d(FIXED|UNCHANGED|ANSWERED|NO REPLY)$/.test(b)), 'badges: ' + g.badges.join(', '));
      assert.ok(g.badges.includes('R1·1FIXED'), 'the edited paragraph must read FIXED: ' + g.badges.join(', '));
      assert.ok(!g.over, 'a result badge covers a pinned element');
      assert.match(g.status, /Round 2/);
      // Clean page: once landed, the frames fade and rest hidden. The badge under the pointer brings its own frame back, and only that one.
      await sleep(950);
      const rest = await pg.evaluate(() => [...document.querySelectorAll('.wash.old:not(.sel)')].map(w => getComputedStyle(w).opacity));
      assert.ok(rest.length >= 2 && rest.every(o => +o === 0), 'frames stay drawn over the landed page: ' + rest.join(' '));
      const at = await pg.$eval('.pin.old:not(.sel)', n => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await pg.mouse.move(at.x, at.y); await sleep(150);
      const shown = await pg.evaluate(() => [...document.querySelectorAll('.wash.old:not(.sel)')].filter(w => +getComputedStyle(w).opacity === 1).length);
      assert.equal(shown, 1, `pointing at one result badge showed ${shown} frames, expected 1`);
      await pg.mouse.move(4, 4); await sleep(150); await shot(pg, 'landed-clean');
      return g.badges.join(' ');
    });
    await check(`Frame budget · no long task over ${BUDGET}ms during Send, Working and Round lands`, async () => {
      const done = Object.entries(moments).filter(([, m]) => m.over);
      assert.equal(done.length, 3, 'a moment did not finish: ' + Object.keys(moments).filter(k => !moments[k].over).join(', '));
      assert.deepEqual(done.flatMap(([, m]) => m.over), [], 'long tasks during the moments');
      return done.map(([k, m]) => `${k} ${Math.round(m.z - m.a)}ms (worst task ${m.worst ? m.worst + 'ms' : 'under 50ms'})`).join(', ');
    });

    await check('Review view · its own screen with evidence; decided results stay listed and can be undone; V shows one on the page', async () => {
      await sleep(400);
      assert.ok(!(await pg.isVisible('#rq')), 'the review view opened by itself over the round that just landed');
      assert.equal(await pg.textContent('#rv-count'), '03', 'the Review button does not count the 3 open results');
      await pg.keyboard.press('q'); await pg.waitForSelector('#rq.on'); await sleep(500); await shot(pg, 'queue');
      const q = await pg.evaluate(() => ({ h: document.querySelector('#rq-h').firstChild.textContent, all: document.querySelector('#rq-all span').textContent, card: !!document.querySelector('#rq .card'),
        crops: [...document.querySelectorAll('#rq .wipe img')].filter(i => i.complete && i.naturalWidth).length, facts: document.querySelector('#rq .card .facts').textContent, claim: [...document.querySelectorAll('#rq .card .claims .tag')].map(t => t.textContent),
        shrunk: getComputedStyle(document.querySelector('#stage')).transform, wipe: document.querySelector('#rq .wipe').getBoundingClientRect().width }));
      assert.equal(q.h, '3 open'); assert.equal(q.all, 'Accept 1 fixed'); assert.ok(q.card, 'no open card');
      assert.ok(q.crops >= 1, 'the card shows no picture of the element'); assert.ok(q.wipe >= 240, `the picture is only ${Math.round(q.wipe)}px wide`);
      assert.equal(q.shrunk, 'none', 'the page shrank behind the review view');
      assert.deepEqual(await offScale(pg, '#rq'), [], 'gaps off the spacing scale in the review view');
      await pg.waitForFunction(() => !document.querySelector('#rq-side.ps') && !document.querySelector('#rq-list').getAnimations({ subtree: true }).length);
      assert.deepEqual(await languageLint(pg, '#rq'), [], 'the review view breaks the language on real evidence');
      assert.deepEqual(q.claim, ['MATCHES'], 'the agent\'s text claim on R1·1 was not checked against the page');
      // The plain answer comes first. The files and lines are one key away, and the D stays out of a result with no detail.
      const det = () => pg.evaluate(() => { const n = document.querySelector('#rq .det'); return n && [n.querySelector('button').getAttribute('aria-expanded'), n.querySelector('p').checkVisibility(), n.querySelector('p').textContent]; });
      assert.deepEqual((await det()).slice(0, 2), ['false', false], 'the detail was open before anyone asked for it');
      await pg.keyboard.press('d'); assert.deepEqual(await det(), ['true', true, 'report.html:12, two words in front of the first sentence.']);
      assert.deepEqual([...await offScale(pg, '#rq'), ...await languageLint(pg, '#rq')], [], 'the open detail breaks the language');
      await pg.keyboard.press('d'); assert.equal((await det())[1], false, 'D did not close the detail');
      await pg.keyboard.press('j'); await sleep(200); assert.equal(await det(), null, 'a reply with no detail shows a Details button');
      const c2 = await pg.evaluate(() => [...document.querySelectorAll('#rq .card .claims .tag')].map(t => t.textContent));
      assert.ok(c2.length === 1 && /^MEASURED #[0-9a-f]{6}$/.test(c2[0]), 'a colour the page does not have was not flagged: ' + c2);
      assert.notEqual(await pg.evaluate(() => document.querySelector('#rq .card .bd').textContent), 'R1·1', 'J did not move to the next result');
      await pg.keyboard.press('Shift+A'); await sleep(600); await settled(pg); await shot(pg, 'accepted');
      const a = await pg.evaluate(() => ({ ok: [...document.querySelectorAll('.pin.old.ok')].map(n => Math.round(n.getBoundingClientRect().width)), open: document.querySelectorAll('.pin.old:not(.ok)').length,
        h: document.querySelector('#rq-h').firstChild.textContent, done: [...document.querySelectorAll('#rq .rw')].filter(r => /ACCEPTED/.test(r.textContent)).length, cells: document.querySelectorAll('#rq-h .cells s.on').length }));
      assert.ok(a.ok.length === 1 && a.ok[0] >= 7 && a.ok[0] <= 9, `accepted squares: ${a.ok}`); assert.equal(a.open, 2);
      assert.equal(a.h, '2 open'); assert.equal(a.done, 1, 'the accepted result is not listed under Decided'); assert.equal(a.cells, 1);
      await pg.click('#rq .rw:has-text("ACCEPTED")'); await sleep(200);
      assert.match(await pg.textContent('#rq .card'), /Undo/, 'a decided result does not open with Undo');
      assert.deepEqual(await languageLint(pg, '#rq'), [], 'the review view breaks the language on a decided result');
      await pg.keyboard.press('u'); await sleep(200);
      assert.equal(await pg.evaluate(() => document.querySelector('#rq-h').firstChild.textContent), '3 open', 'U did not open the result again');
      await pg.keyboard.press('Shift+A'); await sleep(400);
      assert.equal(await pg.evaluate(() => document.querySelector('#rq-h').firstChild.textContent), '2 open', 'Shift+A after an undo did not accept again');
      await pg.keyboard.press('v'); await sleep(450);
      assert.ok(!(await pg.isVisible('#rq')) && await pg.isVisible('#pop'), 'V did not show the result on the page');
      assert.deepEqual(await languageLint(pg, '#pop'), [], 'the note card shown by V breaks the language');
      await pg.keyboard.press('v'); await pg.waitForSelector('#rq.on'); await sleep(250);
      assert.equal(await pg.evaluate(() => document.querySelector('#rq-h').firstChild.textContent), '2 open', 'showing an accepted result on the page opened it again');
      await pg.keyboard.press('Escape'); await sleep(350);
      assert.ok(!(await pg.isVisible('#rq')), 'Esc does not close the review view');
      assert.ok(await pg.evaluate(() => document.querySelector('#file').classList.contains('lit')), 'the mark is not lit while 2 results wait');
      assert.equal(await pg.evaluate(() => getComputedStyle(document.querySelector('#mark .lit')).clipPath), 'inset(0px)', 'the lit nail does not fill the shaft while results wait');
      assert.equal(await pg.textContent('#rv-count'), '02', 'the Review button does not count the 2 open results');
      await pg.click('#t-review'); await pg.waitForSelector('#rq.on');
      await pg.click('#t-review'); await sleep(350);
      assert.ok(!(await pg.isVisible('#rq')), 'the Review button does not close the review view');
      await pg.click('#mark'); await pg.waitForSelector('#hist.on'); await sleep(500);
      assert.ok(!(await pg.isVisible('#rq')), 'a lit mark opened the review view, not round history');
      assert.deepEqual(await offScale(pg, '#hist'), [], 'gaps off the spacing scale in round history');
      await pg.keyboard.press('h'); await sleep(400);
      return `${q.h}, ${q.facts.slice(0, 60)}`;
    });

    await check('Review file · one static HTML file with rounds, pins, replies and results', async () => {
      await pg.keyboard.press('e'); await pg.waitForSelector('#share.on'); await sleep(750);
      const g = await pg.evaluate(() => ({ panel: document.querySelector('#share').getBoundingClientRect().left, page: document.querySelector('#paper').getBoundingClientRect().right }));
      assert.ok(g.page <= g.panel, `the Share panel (left ${g.panel}) covers the page (right ${g.page})`);
      await pg.route('**/share*', async r => { await sleep(900); r.continue(); });
      await pg.click('#sh-make'); await sleep(350); await shot(pg, 'share-busy');
      const busy = await pg.evaluate(() => ({ on: document.querySelector('#sh-make').classList.contains('busy'), lab: document.querySelector('#sh-lab').textContent, run: getComputedStyle(document.querySelector('#sh-make .fl-slab')).animationIterationCount }));
      assert.ok(busy.on && /^Making the file/.test(busy.lab) && busy.run === 'infinite', 'Share shows no work while it makes the file: ' + JSON.stringify(busy));
      await pg.waitForSelector('#sh-out b'); await pg.unroute('**/share*'); await shot(pg, 'share');
      assert.equal(await pg.textContent('#sh-lab'), 'Make again');
      assert.deepEqual(await offScale(pg, '#top, #share'), [], 'gaps off the spacing scale');
      const f = path.join(tmp, '.nailr', 'report.html.review.html'), html = fs.readFileSync(f, 'utf8');
      assert.match(await pg.textContent('#sh-out'), /report\.html\.review\.html\d+ KB1 round, 3 pins/);
      assert.ok(await pg.$$eval('#sh-out .sep', n => n.length) >= 2, 'the review file line has no square separators');
      assert.ok(!/(src|href)="https?:/.test(html) && /Content-Security-Policy/.test(html), 'the file must load nothing from the network');
      assert.ok(html.includes('data:image/webp') && !html.includes('data:image/png'), 'the pictures must go in as WebP');
      for (const t of ['Shorter intro', 'Shortened the intro.', 'R1·1', 'NOW', 'Agent says', 'MATCHES']) assert.ok(html.includes(t), 'missing in the file: ' + t);
      const v = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
      v.on('pageerror', e => errs.push(e.message)); v.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); await v.goto('file://' + f);
      await sleep(300); await shot(v, 'review-file');
      assert.deepEqual(await offScale(v, 'body'), [], 'gaps off the spacing scale in the review file');
      const r = await v.evaluate(() => ({ views: document.querySelectorAll('section').length, on: document.querySelector('section.on .lab span').textContent, words: [...document.querySelectorAll('section.on .row em')].map(e => e.textContent), img: [...document.querySelectorAll('section.on img')].every(i => i.naturalWidth > 0), crops: [...document.querySelectorAll('section.on canvas')].filter(c => c.width > 4 && c.height > 4).length }));
      assert.equal(r.views, 2); assert.equal(r.on, 'Round 2, not sent yet'); assert.deepEqual(r.words, ['ACCEPTED', 'UNCHANGED', 'UNCHANGED']); assert.ok(r.img, 'a page picture did not load'); assert.ok(r.crops >= 2, `the file drew ${r.crops} before/after crops`);
      await v.keyboard.press('ArrowLeft'); assert.equal(await v.textContent('section.on .lab span'), 'Round 1');
      await v.context().close(); await pg.keyboard.press('Escape');
      return `${Math.round(html.length / 1024)} KB`;
    });
    await pg.context().close();

    await check('Long page · a pin below the fold lands when it is first scrolled into view', async () => {
      const p2 = await open(browser, 'file://' + path.join(root, 'ui.html'), { viewport: { width: 1440, height: 420 } });
      await p2.waitForFunction(() => document.querySelector('#round').textContent === 'R2' && !document.querySelector('#paper').classList.contains('landing'), null, { timeout: 9000 });
      const wait = await p2.evaluate(() => document.querySelectorAll('.pin.old.wait').length);
      assert.ok(wait >= 1, 'no pin was left waiting below the fold');
      await p2.evaluate(() => document.querySelector('#canvas').scrollTo(0, 420)); await sleep(2300); await shot(p2, 'late');
      const g = await p2.evaluate(() => ({ wait: document.querySelectorAll('.pin.old.wait').length, words: [...document.querySelectorAll('.pin.old em')].map(e => e.textContent) }));
      assert.equal(g.wait, 0, 'a pin is still waiting after it was scrolled into view');
      assert.ok(g.words.every(Boolean), 'a badge has no result word: ' + JSON.stringify(g.words));
      await p2.context().close();
      return `${wait} landed on scroll`;
    });

    part = 2;
    await check('Agent panel · harness, settings and rules are saved; Send starts the agent; the round loads when it exits', async () => {
      srv.p.kill('SIGTERM'); await sleep(300); fs.rmSync(path.join(tmp, '.nailr'), { recursive: true, force: true }); fs.copyFileSync(path.join(root, 'examples', 'report.html'), file);
      srv = await start(); pg = await open(browser, srv.url);
      await pg.click('#orb'); await pg.waitForSelector('#agent.on'); await sleep(500);
      assert.deepEqual(await pg.$$eval('.ag-opt', n => n.map(x => x.disabled)), [false, await pg.$eval('.ag-opt[data-h="codex"]', n => n.disabled), await pg.$eval('.ag-opt[data-h="gemini"]', n => n.disabled), false]);
      // Slow saves, as on a busy machine: a late reply must not undo a newer change or clear a field being typed in.
      await pg.route('**/prefs*', async r => { await sleep(400); r.continue(); });
      await pg.click('.ag-opt[data-h="claude"]'); await pg.fill('#ag-model', 'x; rm -rf /'); await pg.keyboard.press('Enter');
      assert.equal(await pg.inputValue('#ag-model'), '', 'an unsafe model name was accepted');
      await pg.fill('#ag-model', 'claude-haiku-5-5'); await pg.keyboard.press('Enter'); await pg.click('#ag-eff button[data-e="low"]'); await pg.click('#ag-auto');
      await sleep(1200); await pg.unroute('**/prefs*');
      await pg.fill('#ag-rin', 'Never change the numbers'); await pg.keyboard.press('Enter'); await sleep(200);
      await pg.fill('#ag-rin', 'Temp rule'); await pg.keyboard.press('Enter'); await sleep(200); await pg.click('.ag-rule[data-i="1"] .rm'); await sleep(300); await shot(pg, 'agent-panel');
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'home', '.nailr', 'prefs.json'), 'utf8')).agent, { harness: 'claude', auto: true, model: { claude: 'claude-haiku-5-5' }, effort: { claude: 'low' } });
      assert.match(fs.readFileSync(path.join(tmp, 'DESIGN.md'), 'utf8'), /- Never change the numbers\n$/);
      assert.match(await pg.textContent('#ag-cmd'), /^claude -p .* --permission-mode acceptEdits .* --model claude-haiku-5-5 --effort low$/);
      // VISUAL RULE 9: a label and its value are 6px apart, and pairs are at least 16px apart.
      const gaps = await pg.$$eval('.ag-kv span', n => n.map(sp => { const r = document.createRange(), t = sp.firstChild; r.setStart(t, 0); r.setEnd(t, t.textContent.trimEnd().length); return Math.round(sp.querySelector('b').getBoundingClientRect().left - r.getBoundingClientRect().right); }));
      assert.deepEqual(gaps, [6, 6, 6, 6, 6, 6], 'label to value gaps in the two readouts (the agent\'s room, then this round): ' + gaps);
      // Pairs side by side in one readout: the panel has two (the agent's room, this round), and a pair that wrapped starts a new line.
      const pairs = await pg.$$eval('.ag-kv span', n => n.slice(1).map((sp, i) => { const a = n[i].getBoundingClientRect(), b = sp.getBoundingClientRect(); return sp.parentNode === n[i].parentNode && Math.abs(a.top - b.top) < 2 ? Math.round(b.left - a.right) : null; }).filter(g => g !== null));
      assert.ok(pairs.length >= 4 && pairs.every(g => g >= 16), 'readout pairs are too close: ' + pairs);
      assert.deepEqual(await offScale(pg, '#top, #agent'), [], 'gaps off the spacing scale');
      await pg.keyboard.press('Escape'); await sleep(300); await pg.keyboard.press('n'); await pg.waitForSelector('#pop.on'); await sleep(400);
      assert.deepEqual(await offScale(pg, '#pop'), [], 'gaps off the spacing scale in the notes card');
      assert.equal(new Set(await pg.$$eval('#p-tabs button', n => n.map(c => Math.round(c.getBoundingClientRect().top)))).size <= 1, true, 'the filter tabs wrap');
      await pg.keyboard.press('Escape'); await sleep(300);
      await pinAt(pg, .2, .045, 'Shorter headline');
      assert.match(await pg.textContent('#send'), /Send 1\s*CLAUDE CODE/);
      await pg.click('#send'); await pg.waitForSelector('#receipt.on');
      await pg.waitForSelector('#paper.landing', { timeout: 15000 });
      await pg.waitForFunction(() => !document.querySelector('#paper').classList.contains('landing'), null, { timeout: 8000 });
      const run = fs.readdirSync(path.join(tmp, '.nailr')).find(f => /^report\.html-/.test(f)), log = fs.readFileSync(path.join(tmp, '.nailr', 'report.html.agent.log'), 'utf8');
      assert.match(fs.readFileSync(path.join(tmp, '.nailr', run, 'notes.md'), 'utf8'), /## Standing rules from the reviewer[\s\S]*DESIGN\.md before you change anything\. It has 1 rule\./);
      assert.match(log, /^ARGV: -p Read .*notes\.md and act on each pin\..* --permission-mode acceptEdits --allowedTools Bash\(node .*pin\.js --notify:\*\),Bash\(node .*pin\.js --ask:\*\) --model claude-haiku-5-5 --effort low/);
      assert.deepEqual(await pg.$$eval('.pin.old', n => n.map(x => x.textContent)), ['R1·1FIXED']);
      await pg.context().close();
      // The saved skin applies in a new browser profile. Each run has a new port, so the tab starts with no saved skin of its own.
      const pf = path.join(tmp, 'home', '.nailr', 'prefs.json'); fs.writeFileSync(pf, JSON.stringify({ ...JSON.parse(fs.readFileSync(pf, 'utf8')), skin: 'alabaster' }));
      pg = await open(browser, srv.url); assert.ok(await pg.$eval('html', n => n.classList.contains('light')), 'the saved Paper skin did not apply'); await pg.context().close();
      return 'stand-in agent ran, round 2 loaded, saved skin applied';
    });

    await check('USE · the live app streams into the tab, clicks and keys reach it, PIN reads that state and notes move with it', async () => {
      // A small app with a hidden panel and a text field, so the read page shows that the clicks and keys arrived.
      const app = path.join(tmp, 'app.html');
      fs.writeFileSync(app, `<!doctype html><meta charset="utf-8"><style>body{font:16px system-ui;margin:40px}button,input{font:inherit;padding:8px}#panel{margin-top:16px;padding:16px;background:#eef}</style>
<h1>Settings</h1><button id="b" onclick="document.getElementById('panel').hidden=false">Open panel</button>
<section id="panel" hidden><input id="i" aria-label="Name" oninput="document.getElementById('o').textContent=this.value"><output id="o"></output></section>`);
      await pg.context().close().catch(() => {}); srv.p.kill('SIGTERM'); await sleep(300); srv = await start(app);
      pg = await open(browser, srv.url);
      // Every status text and page load, kept across the reload, so a failure shows what the line did (CI run 50063516204 read it mid-decode).
      const trail = () => { const k = '__motion_trail', log = m => { try { const a = JSON.parse(sessionStorage.getItem(k) || '[]'); a.push(Math.round(performance.now()) + ' ' + m); sessionStorage.setItem(k, JSON.stringify(a.slice(-60))); } catch {} };
        log('load ' + performance.getEntriesByType('navigation')[0]?.type);
        addEventListener('DOMContentLoaded', () => { const s = document.querySelector('#status'); if (!s) return; let last; new MutationObserver(() => { const t = s.textContent.trim(); if (t !== last) log('status ' + JSON.stringify(last = t)); }).observe(s, { subtree: true, childList: true, characterData: true }); }); };
      await pg.addInitScript(trail);
      const why = async e => { const t = await pg.evaluate(() => sessionStorage.getItem('__motion_trail')).catch(() => null); e.message += '\n      status trail: ' + (t ? JSON.parse(t).join('\n        ') : 'none'); throw e; };
      try {
      assert.ok(await pg.isVisible('#sw'), 'the PIN / USE switch is hidden for an .html file');
      const bp = await pg.locator('#paper').boundingBox();
      await pg.mouse.click(bp.x + bp.width * .1, bp.y + 50); await pg.waitForSelector('#pop.on'); await pg.fill('#pop textarea', 'Bigger title'); await pg.keyboard.press('Escape'); await sleep(600);
      await pg.keyboard.press('u');
      await pg.waitForFunction(() => document.body.classList.contains('using') && document.querySelector('#use-img').naturalWidth > 0, null, { timeout: 10000 });
      assert.ok(!(await pg.isVisible('#paper')), 'notes and the picture stay on screen in USE');
      await settled(pg); assert.match((await pg.textContent('#status')).trim(), /Using the app/);
      assert.equal(await pg.getAttribute('#sw-use', 'aria-pressed'), 'true');
      await shot(pg, 'use');
      // The app is 1100px wide; the tab shows it smaller, so clicks are scaled back.
      const ib = await pg.locator('#use-img').boundingBox(), k = ib.width / 1100;
      await pg.mouse.click(ib.x + 80 * k, ib.y + 118 * k); await sleep(400);
      await pg.mouse.click(ib.x + 120 * k, ib.y + 186 * k); await pg.keyboard.type('Ada'); await sleep(600); await shot(pg, 'use-typed');
      const reloaded = pg.waitForEvent('load', { timeout: 30000 });
      await pg.click('#sw-pin');
      await reloaded; await pg.waitForSelector('#paper.in');
      // The full text shows for a few ms before its 360ms decode starts (seen in the status trail), so a first match is not
      // the end. Wait until the text matches and has not changed for 500ms, then for its light pass.
      await pg.waitForFunction(() => { const t = document.querySelector('#status').textContent, w = window.__stHold;
        if (!w || w.t !== t) { window.__stHold = { t, at: performance.now() }; return false; }
        return /Snapped\. 1 note moved with its element\./.test(t) && performance.now() - w.at > 500; }, null, { timeout: 8000 }); await settled(pg);
      const st = (await pg.textContent('#status')).trim();
      assert.match(st, /Snapped\. 1 note moved with its element\./);
      const tags = await pg.evaluate(() => boxes[0].map(b => b[4]));
      assert.ok(tags.includes('input'), 'the click did not open the panel in the app: ' + tags.join(','));
      assert.ok(tags.includes('output'), 'the typed text did not reach the app: ' + tags.join(','));
      assert.ok(!(await pg.evaluate(() => document.body.classList.contains('using'))), 'the tab came back in USE');
      return st;
      } catch (e) { await why(e); }
      // Closed even on a failure: an open tab retries /events after the next check stops this server, and Console fails too.
      finally { await pg.context().close().catch(() => {}); }
    });

    await check('Motion tuning · a move seen in USE plays side by side, the pick is a pin, and the next round measures it', async () => {
      const app = path.join(tmp, 'move.html'), write = (ms, px) => fs.writeFileSync(app, `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px system-ui;background:#f7f5f0}button{position:absolute;left:20px;top:20px;width:120px;height:40px}
#held{position:absolute;left:300px;top:120px;width:280px;padding:20px;background:#1f4d3d;color:#fff;opacity:0;visibility:hidden;transform:translateY(${px}px);transition:transform ${ms}ms ease,opacity ${ms}ms ease,visibility ${ms}ms}#held.on{opacity:1;visibility:visible;transform:none}</style>
<button onclick="held.classList.add('on')">Hold it</button><section id="held"><h3>Your table is held</h3>Two people</section>`);
      write(700, 40); await pg.context().close().catch(() => {}); srv.p.kill('SIGTERM'); await sleep(300); fs.rmSync(path.join(tmp, 'home', '.nailr'), { recursive: true, force: true });   // the agent panel check left "start on Send" on: its stand-in would land a round of its own
      srv = await start(app); pg = await open(browser, srv.url);
      const useIt = async () => {
        await pg.click('#sw-use'); await pg.waitForFunction(() => document.body.classList.contains('using') && document.querySelector('#use-img').naturalWidth > 0, null, { timeout: 15000 });
        await sleep(500); const b = await pg.locator('#use-img').boundingBox(), k = b.width / 1100; await pg.mouse.click(b.x + 80 * k, b.y + 40 * k); await pg.waitForSelector('#sw-mt:not([hidden])', { timeout: 8000 });
      };
      const pinMode = async () => { const l = pg.waitForEvent('load', { timeout: 30000 }); await pg.click('#sw-pin'); await l; await pg.waitForSelector('#paper.in'); };
      try {
        await useIt(); await sleep(900); await pg.click('#sw-mt'); await pg.waitForSelector('#mt-lanes', { timeout: 15000 });
        assert.deepEqual(await pg.$$eval('#mt .nm', n => n.map(x => x.textContent)), ['Before', 'Faster', 'Softer landing', 'Shorter travel']);
        // Slow motion, so the lanes are caught part way on a slow runner too: at one moment the faster one is further on.
        const at = pg.evaluate(() => new Promise(done => { const T = i => { const m = new DOMMatrix(getComputedStyle(document.querySelectorAll('#mt .mv')[i]).transform); return m.m42; }, out = []; const f = () => { out.push([T(0), T(1), T(3)]); out.length < 400 && !(out.length > 9 && out.at(-1)[0] === 0) ? requestAnimationFrame(f) : done(out); }; mtDo.slow(); requestAnimationFrame(f); }));
        await sleep(500); await shot(pg, 'motion-lanes'); const rows = (await at).filter(r => r[0] > 2 && r[0] < 38);
        assert.ok(rows.length >= 3, `the lanes did not play: ${rows.length} frames part way`);
        assert.ok(rows.every(r => r[1] < r[0]), 'the faster version is not ahead of the one before'); assert.ok(rows.every(r => Math.abs(r[2] - r[0] * .4) < .6), 'the shorter version does not travel 40% of the way');
        await pg.keyboard.press('2'); await pg.click('#mt .in[data-k="dist"]'); await pg.keyboard.type('9'); await pg.keyboard.press('Escape'); assert.equal(await pg.textContent('#mt-note'), 'Take 390 ms, not 700 ms.', 'Esc does not put the number back');
        await pg.focus('#mt'); for (let i = 0; i < 4; i++) { await pg.keyboard.press('Shift+Tab'); assert.ok(!(await pg.evaluate(() => document.querySelector('#stage').contains(document.activeElement))), 'the app under the view can take the keys'); }
        await pg.click('#mt .in[data-k="dist"]'); await pg.keyboard.type('24');      // no Enter: one click on Add pin must be enough
        const note = await pg.textContent('#mt-note'); assert.equal(note, 'Take 390 ms, not 700 ms. Travel 24 px, not 40 px.');
        await shot(pg, 'motion-pick'); await pg.click('[data-mt="add"]'); await pg.waitForFunction(() => document.querySelector('#mt').hidden);
        await pinMode(); await pg.waitForSelector('.pin.fix');
        const near = await pg.evaluate(() => { const p = pins[0]; return [p.note, Math.round(p.x * 1100), p.motion.elId]; }); assert.deepEqual(near, [note, 300, 'held'], 'the pin is not on the element that moves');
        await pg.click('#send'); await pg.waitForSelector('#choose.on, #receipt.on'); if (await pg.isVisible('#ch-opts [data-h="manual"]')) await pg.click('#ch-opts [data-h="manual"]'); await pg.waitForSelector('#receipt.on');
        const dir = path.join(tmp, '.nailr', fs.readdirSync(path.join(tmp, '.nailr')).find(f => /^move\.html-/.test(f))), md = fs.readFileSync(path.join(dir, 'notes.md'), 'utf8');
        assert.match(md, /- Motion: .*Now: time 700 ms, travel 40 px, curve ease\. Done when: time 390 ms, travel 24 px\./);
        write(390, 24); const l = pg.waitForEvent('load', { timeout: 30000 }); execFileSync(process.execPath, [pinJs, '--reload', app], { cwd: tmp, env }); await l; await pg.waitForSelector('#paper.in');
        const word = () => pg.evaluate(() => verdictOf(old[0])); assert.equal(await word(), 'CHECK', 'two still pictures cannot say how it moves');
        assert.deepEqual(await pg.evaluate(() => { follow(old[0], 'Again'); const m = pins.at(-1).motion; remove(pins.at(-1)); old[0].state = null; return m.now.dur; }), 390, 'a re-pin lost what the pin asked for');
        await useIt(); await pg.waitForFunction(() => /moves the way you asked/.test(document.querySelector('#status').title), null, { timeout: 8000 });
        await pinMode(); assert.equal(await word(), 'PASS');
        // The card is closed in one picture and open in the other. With two equal pictures, as in a real round, the move alone must be enough.
        assert.equal(await pg.evaluate(() => { old[0].unchanged = true; old[0].visualChanged = false; return passedPins().length; }), 1, 'Accept all leaves out a move that was measured as asked');
        return `${rows.length} frames part way, then CHECK, then PASS`;
      } finally { await pg.context().close().catch(() => {}); }
    });

    await check('Reduced motion · no flight, no beams, the card still opens', async () => {
      srv.p.kill('SIGTERM'); await sleep(300); fs.rmSync(path.join(tmp, '.nailr'), { recursive: true, force: true }); fs.rmSync(path.join(tmp, 'home', '.nailr'), { recursive: true, force: true });
      srv = await start(); pg = await open(browser, srv.url, { reducedMotion: 'reduce' });
      try {
        await pinAt(pg, .3, .09, 'Shorter intro'); await pg.click('#send'); await pg.waitForSelector('#choose.on'); await pg.click('#ch-opts [data-h="manual"]');
        const f = await sample(pg, 'still', 600, () => ({ flown: document.querySelectorAll('.pin.flown').length }));
        assert.ok(f.every(x => !x.lit && !x.flown), 'beams were drawn with reduced motion on');
        await pg.waitForSelector('#receipt.on');
      } finally { await pg.context().close().catch(() => {}); }
    });

    await check('Who works on it · a step that comes while the badges fly is not lost; an agent that fails hands the notes back', async () => {
      const prefs = agent => { fs.mkdirSync(path.join(tmp, 'home', '.nailr'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'home', '.nailr', 'prefs.json'), JSON.stringify({ agent: { model: {}, effort: {}, ...agent } })); };
      const again = async agent => { await pg.context().close().catch(() => {}); srv.p.kill('SIGTERM'); await sleep(300); fs.rmSync(path.join(tmp, '.nailr'), { recursive: true, force: true }); prefs(agent); srv = await start(); pg = await open(browser, srv.url); await pinAt(pg, .3, .09, 'Shorter intro'); };
      const state = () => pg.evaluate(() => ({ on: agentOn, none: document.querySelector('#rc-none').checkVisibility(), tag: document.querySelector('#orb-st').textContent, time: !!document.querySelector('#status .st-time') }));
      // An agent that waits in pin_notes reports as soon as the round is on disk, before the tab shows it as sent.
      await again({ harness: 'manual', auto: false });
      await pg.evaluate(() => { const c = window.call; window.__early = null; window.call = async (p, b) => { const r = await c(p, b); if (p === '/save') { await c('/agent', { step: 'Reading your notes', phase: 'reading' }); window.__early = sending; } return r; }; });
      await pg.click('#send'); await pg.waitForSelector('#receipt.on'); await sleep(300);
      assert.equal(await pg.evaluate(() => window.__early), true, 'the step did not arrive while the badges flew, so this proves nothing');
      assert.deepEqual(await state(), { on: true, none: false, tag: 'READING', time: true }, 'the first step was lost');
      // The started agent stops with an error: no timer, the reason in the card, and Start again.
      const bin = path.join(tmp, 'bin', 'claude'), good = fs.readFileSync(bin, 'utf8'); fs.writeFileSync(bin, '#!/bin/sh\nsleep 2.5\nexit 1\n', { mode: 0o755 });
      try {
        await again({ harness: 'claude', auto: true }); await pg.click('#send'); await pg.waitForSelector('#receipt.on'); assert.equal((await state()).on, true, 'the agent did not start');
        await pg.waitForFunction(() => !agentOn, null, { timeout: 8000 }); await sleep(300);
        assert.deepEqual(await state(), { on: false, none: true, tag: 'NO AGENT', time: false });
        assert.match(await pg.textContent('#rc-none .t-body'), /Claude Code stopped with exit 1/); assert.equal(await pg.isVisible('#rc-start'), true);
      } finally { fs.writeFileSync(bin, good, { mode: 0o755 }); await pg.context().close().catch(() => {}); }
      return 'early step kept, exit 1 hands back';
    });

    part = 3;
    await check('Language lint · the parts pass on Obsidian, Paper and a phone, each rule catches its breach, migrated surfaces pass', async () => {
      const demo = 'file://' + path.join(root, 'ui.html'), notes = [];
      for (const [label, opts, skin] of [['Obsidian 1440', {}, 'default'], ['Paper 1440', {}, 'alabaster'], ['Obsidian 390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'default']]) {
        const lp = await open(browser, demo, opts);
        if (skin !== 'default') { await lp.evaluate(s => useSkin(s), skin); await lp.waitForFunction(() => document.documentElement.classList.contains('light') && document.querySelector('#skin').sheet); }
        const t = await selfTest(lp);
        assert.deepEqual(t.good, [], `${label}: the compliant surface breaks the language`);
        assert.deepEqual(t.missed, [], `${label}: a breach was not caught`);
        await settled(lp);
        assert.deepEqual(await languageLint(lp, MIGRATED_SURFACES.join(', ')), [], `${label}: a migrated surface breaks the language`);
        for (const [k, open] of Object.entries(MIGRATED_STATES)) assert.deepEqual(await open(lp, r => languageLint(lp, r)), [], `${label}: ${k} breaks the language`);
        notes.push(`${label} ${t.rules}/${t.rules} caught`);
        await lp.context().close();
      }
      return `${notes.join(', ')}; ${MIGRATED_SURFACES.length + Object.keys(MIGRATED_STATES).length} migrated surfaces`;
    });

    await check('Language motion · pass, stagger and rail run on compositor and the shared loop, and snap with reduced motion', async () => {
      const demo = 'file://' + path.join(root, 'ui.html'), runs = {};
      for (const reduced of [false, true]) {
        const lp = await open(browser, demo, reduced ? { reducedMotion: 'reduce' } : {});
        runs[reduced ? 'still' : 'live'] = await lp.evaluate(async () => {
          const box = document.createElement('section');
          box.className = 'pn lang'; box.style.cssText = 'position:fixed;left:8px;top:56px;width:320px;height:240px;z-index:9999';
          box.innerHTML = `<div class="pn-b">${'<div class="rw"><span class="bd">01</span><span>FIX</span><span class="tag">OPEN</span></div>'.repeat(12)}</div>`;
          document.body.append(box);
          const body = box.querySelector('.pn-b'), r = Lang.rail(body);
          Lang.pass(box); Lang.stagger(body);
          const anims = document.getAnimations().filter(a => a.constructor === Animation && box.contains(a.effect.target)).length, ps = box.classList.contains('ps');
          const order = [...body.children].map(n => n.style.getPropertyValue('--i')).join('');
          body.scrollTop = 200; await new Promise(z => setTimeout(z, 120));
          const shown = r.classList.contains('show') && !r.classList.contains('idle'), lit = r.querySelectorAll('s.on').length, first = r.firstElementChild.classList.contains('on');
          await new Promise(z => setTimeout(z, 1000));
          const out = { anims, ps, order, shown, lit, first, idle: r.classList.contains('idle') };
          box.remove(); return out;
        });
        await lp.context().close();
      }
      const { live, still } = runs;
      assert.equal(live.anims, 13, `expected 1 pass + 12 row entries, got ${live.anims}`); assert.ok(live.ps, 'the pass did not start');
      assert.equal(still.anims, 0, 'reduced motion queued animations'); assert.ok(!still.ps, 'reduced motion ran the pass');
      for (const [k, r] of Object.entries(runs)) {
        assert.equal(r.order, '01234567891011', `${k}: --i was not set in order`);
        assert.ok(r.shown && r.lit > 0 && !r.first, `${k}: the rail did not show the scrolled slice (${JSON.stringify(r)})`);
        assert.ok(r.idle, `${k}: the rail did not dim after scrolling stopped`);
      }
      return `live ${live.anims} animations, still 0; rail lit ${live.lit} cells`;
    });

    part = 0;   // every part
    await check('Console · zero errors across every moment', async () => { assert.deepEqual(errs, []); });
  } finally {
    if (browser) await browser.close().catch(() => {});
    srv.p.kill('SIGTERM');
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter(r => !r).length;
  console.log(`\nMotion summary${only ? ` (part ${only} of 3)` : ''}: ${results.length - failed}/${results.length} passed, ${failed} failed.${framesDir ? ` Frames: ${framesDir}` : ''}`);
  process.exit(failed ? 1 : 0);
})();
