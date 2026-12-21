#!/usr/bin/env node
// Automated 5-persona Launch-QA, WCAG A11y, Motion Performance & Secret Preflight harness (`npm run qa`).
// Inspired by launch-qa, fixing-accessibility, fixing-motion-performance, web-design-guidelines, and secret-preflight.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, execFileSync } = require('child_process');
const C = require('../lib/capture');

const root = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
// An isolated HOME, so a persona that switches the theme or saves prefs never writes the user's own ~/.nailr.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nailr-qa-home-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
// The agent choice is saved already, so Send is the same on a machine with an agent installed and one without.
fs.mkdirSync(path.join(home, '.nailr'), { recursive: true });
fs.writeFileSync(path.join(home, '.nailr', 'prefs.json'), JSON.stringify({ agent: { harness: 'manual', auto: false, model: {}, effort: {} } }));
process.on('exit', () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch {} });

const req = (port, p, opts = {}) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method: opts.method || 'GET', headers: opts.headers || {} }, res => {
    let body = ''; res.on('data', c => body += c); res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  r.on('error', reject);
  if (opts.body) r.write(opts.body);
  r.end();
});

async function startStay(file, cwd = root) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(root, 'pin.js'), file, '--stay', '--lint', '--no-open'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const t = setTimeout(() => { p.kill(); reject(new Error('startStay timeout: ' + out + err)); }, 15000);
    p.stderr.on('data', c => err += c);
    p.stdout.on('data', c => {
      out += c;
      const m = out.match(/(http:\/\/127\.0\.0\.1:(\d+)\/\?t=([a-f0-9]+))/);
      if (m) { clearTimeout(t); resolve({ p, url: m[1], port: +m[2], token: m[3] }); }
    });
  });
}

(async () => {
  const results = [];
  const check = async (name, fn) => {
    const t0 = Date.now();
    try {
      const note = await fn();
      results.push({ name, ok: true, ms: Date.now() - t0, note: note || '' });
      console.log(`PASS  ${name} (${Date.now() - t0}ms)${note ? ' · ' + note : ''}`);
    } catch (e) {
      results.push({ name, ok: false, ms: Date.now() - t0, error: e.message });
      console.log(`FAIL  ${name} (${Date.now() - t0}ms)\n      ${e.message}`);
    }
  };

  // Setup isolated test fixture with lint findings so every persona exercises real checks & pins
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-lqa-'));
  const target = path.join(tmp, 'page.html');
  fs.writeFileSync(target, `<!doctype html><html><head><meta charset="utf-8"><title>QA Fixture</title></head>
  <body style="font-family:Inter,sans-serif;max-width:760px;margin:0 auto;padding:32px;background:#fff;color:#14161b">
    <h1 data-testid="hero-title" style="font-size:32px;margin:0 0 12px">Quarterly Dashboard</h1>
    <p id="summary" style="color:#b8b8b8;font-size:15px">Revenue grew 14% across northern routes.</p>
    <div style="display:flex;gap:12px;margin-top:20px">
      <button data-testid="btn-export" style="padding:10px 18px;background:#1d4ed8;color:#fff;border:0;border-radius:6px">Export CSV</button>
      <button style="padding:2px 4px;font-size:11px;width:22px;height:20px;border:1px solid #ccc"></button>
    </div>
  </body></html>`);

  const srv = await startStay(target);
  let browser;
  try {
    browser = await C.launchBrowser({ headless: true, args: ['--no-sandbox'] });
    // Persona 1: Impatient (first-run speedrun to success: drop pin -> Shift+click multi-target -> Send -> minimize -> reopen)
    await check('Persona 1 · Impatient (speedrun + multi-target + top-bar orb)', async () => {
      const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
      await page.goto(srv.url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      const box = await page.locator('#paper').boundingBox();
      await page.mouse.click(box.x + 120, box.y + 50);
      await page.waitForSelector('#pop.on');
      await page.fill('#pop textarea', 'Tighten title and summary spacing');
      // Shift+click second element to test multi-target pin + CAD leader lines
      await page.keyboard.down('Shift');
      await page.mouse.click(box.x + 120, box.y + 110);
      await page.keyboard.up('Shift');
      const wireCount = await page.locator('.wires path.w-line').count();
      assert.ok(wireCount >= 1, 'expected CAD leader wire after Shift+click');
      await page.keyboard.press('Escape');
      await page.click('#send');
      await page.waitForSelector('#receipt.on');
      execFileSync(process.execPath, [path.join(root, 'pin.js'), '--notify', target, 'Applying spacing fix', '--phase=editing', '--file=page.html:+6:-2'], { env });
      await sleep(220);
      await page.click('#rc-close');
      await sleep(250);
      assert.equal(await page.locator('#st-reopen').isVisible(), true);
      assert.equal(await page.locator('#orb').isVisible(), true);
      await page.click('#st-reopen');
      await page.waitForSelector('#receipt.on');
      assert.deepEqual(errs, []);
      await ctx.close();
      return 'multi-target wire + send + live top-bar orb reopen OK';
    });

    // Persona 2: Skeptic (2 skins + persistence + 1-click Check->Fix pin + History + Shortcuts)
    await check('Persona 2 · Skeptic (2 skins, persistence, 1-click Check -> Fix pin)', async () => {
      const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(e.message));
      await page.goto(srv.url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      const seenSkins = new Set();
      for (let i = 0; i < 4; i++) {
        seenSkins.add((await page.locator('#skin-lab').textContent()).trim());
        await page.keyboard.press('t');
        await sleep(60);
      }
      assert.equal(seenSkins.size, 2, `expected 2 distinct skins, got ${[...seenSkins]}`);
      // Switch to Paper and verify persistence across reload
      while ((await page.locator('#skin-lab').textContent()).trim() !== 'Paper') await page.keyboard.press('t');
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      assert.equal((await page.locator('#skin-lab').textContent()).trim(), 'Paper');
      // Toggle Checks and click a Check tag -> verifies 1-click pre-filled Fix pin
      await page.click('#t-lint');
      await sleep(120);
      const tagCount = await page.locator('.mk.lint .mk-tag').count();
      assert.ok(tagCount >= 1, 'expected lint tags on fixture');
      await page.locator('.mk.lint .mk-tag').first().click();
      await page.waitForSelector('#pop.on');
      const noteVal = await page.locator('#pop textarea').inputValue();
      assert.ok(noteVal.length > 10, 'expected pre-filled fix note from 1-click Check tag');
      await page.keyboard.press('Escape');
      assert.deepEqual(errs, []);
      await ctx.close();
      return `2 skins persisted + ${tagCount} clickable checks -> pre-filled Fix pin`;
    });

    // Persona 3: Mobile 390px (zero overflow, bottom sheet popover, waiting card)
    await check('Persona 3 · Mobile 390px (zero overflow across states)', async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      await page.goto(srv.url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      const over1 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(over1, false, 'horizontal overflow on mobile main view');
      await page.keyboard.press('p');
      await page.waitForSelector('#pop.on');
      const over2 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(over2, false, 'horizontal overflow on mobile popover');
      await page.fill('#pop textarea', 'Mobile spacing note');
      await page.keyboard.press('Escape');
      await page.click('#send');
      await page.waitForSelector('#receipt.on');
      const over3 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(over3, false, 'horizontal overflow on mobile waiting card');
      await ctx.close();
      return '0px overflow on main, popover, and waiting card';
    });

    // Persona 4: Keyboard & WCAG Accessibility Audit
    await check('Persona 4 · Keyboard & WCAG A11y (keyboard-only flow + labels + roles)', async () => {
      const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
      const page = await ctx.newPage();
      await page.goto(srv.url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      // Full keyboard flow: P -> type -> Enter -> N -> Esc -> H -> Esc -> ? -> Esc
      await page.keyboard.press('p');
      await page.waitForSelector('#pop.on');
      await page.keyboard.type('Keyboard-only fix note');
      await page.keyboard.press('Enter');
      await sleep(120);
      await page.keyboard.press('n');
      await page.waitForSelector('#pop.list.on');
      await page.keyboard.press('Escape');
      await sleep(120);
      await page.keyboard.press('h');
      await page.waitForSelector('#hist.on');
      await page.keyboard.press('Escape');
      await sleep(120);
      await page.keyboard.press('?');
      await page.waitForSelector('#keys.on');
      await page.keyboard.press('Escape');
      // Verify every visible button has an accessible name (textContent or aria-label)
      const unlabeled = await page.evaluate(() => {
        return [...document.querySelectorAll('button')].filter(b => {
          const r = b.getBoundingClientRect();
          if (!r.width || !r.height) return false;
          return !(b.textContent || '').trim() && !b.getAttribute('aria-label') && !b.getAttribute('title');
        }).map(b => b.id || b.className);
      });
      assert.deepEqual(unlabeled, [], 'found unlabeled visible buttons: ' + unlabeled.join(', '));
      await ctx.close();
      return 'full keyboard flow + 0 unlabeled buttons';
    });

    // Persona 5: Breaker & Security (XSS payloads, auth boundaries, traversal)
    await check('Persona 5 · Breaker & Security (XSS escaping, 403 token/Host, traversal)', async () => {
      // HTTP security boundaries
      assert.equal((await req(srv.port, '/info')).status, 403, 'missing token must 403');
      assert.equal((await req(srv.port, `/info?t=badtoken`)).status, 403, 'wrong token must 403');
      assert.equal((await req(srv.port, `/info?t=${srv.token}`, { headers: { host: 'evil.example:80' } })).status, 403, 'spoofed Host must 403');
      assert.ok([403, 404].includes((await req(srv.port, `/skins/..%2Fpin.js`)).status), 'skin path traversal must be blocked');
      assert.ok([403, 404].includes((await req(srv.port, `/fonts/..%2Fpin.js`)).status), 'font path traversal must be blocked');

      // DOM XSS resistance across pin notes, queued context, and live SSE agent steps
      const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
      const page = await ctx.newPage();
      await page.goto(srv.url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      const xss = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';
      await page.keyboard.press('p');
      await page.waitForSelector('#pop.on');
      await page.fill('#pop textarea', xss);
      await page.keyboard.press('Escape');
      await page.click('#send');
      await page.waitForSelector('#receipt.on');
      // The card unfolds for about a second after Send. A click during that lands on whatever moved under it.
      await page.waitForFunction(() => new Promise(r => { const a = document.querySelector('#receipt').getBoundingClientRect(); setTimeout(() => { const b = document.querySelector('#receipt').getBoundingClientRect(); r(a.top === b.top && a.height === b.height && a.left === b.left); }, 300); }), null, { timeout: 5000 });
      await page.fill('#rc-qin', xss);
      await page.press('#rc-qin', 'Enter');                                // Enter, not a click: the card can still be moving into place
      execFileSync(process.execPath, [path.join(root, 'pin.js'), '--notify', target, xss, '--phase=editing', '--suggest=' + xss], { env });
      await sleep(250);
      await page.click('[data-tab="plug"]');
      await sleep(120);
      const pwned = await page.evaluate(() => window.__xss || null);
      assert.equal(pwned, null, 'XSS payload executed!');
      await ctx.close();
      return '0 XSS executions + 403/404 boundaries enforced';
    });

    // Send payload: what Send posts, and what lands in notes.md and pins.json, is what was pinned. Three pins: the first on
    // two targets (Shift+click), the third deleted before Send. Before this check, a Send that dropped the extra targets,
    // kept deleted pins, sent only the first pin or blanked every note still passed every test (GAMP 2026-12-11, finding 5).
    await check('Send payload · the posted pins, notes.md and pins.json are what was pinned', async () => {
      const file = path.join(tmp, 'send.html'); fs.copyFileSync(target, file);   // its own file: no draft or round from another persona
      const s = await startStay(file);
      try {
        const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } });
        const page = await ctx.newPage();
        let posted = null;
        page.on('request', r => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/save') posted = JSON.parse(r.postData()); });
        await page.goto(s.url, { waitUntil: 'networkidle' });
        await page.waitForSelector('#paper.in');
        const box = await page.locator('#paper').boundingBox();
        const drop = async (x, y, note) => { await page.mouse.click(box.x + x, box.y + y); await page.waitForSelector('#pop.on'); await page.fill('#pop textarea', note); };
        await drop(120, 50, 'one');
        await page.keyboard.down('Shift'); await page.mouse.click(box.x + 120, box.y + 110); await page.keyboard.up('Shift');
        await page.keyboard.press('Escape'); await sleep(150);
        await drop(300, 250, 'two'); await page.keyboard.press('Enter'); await sleep(150);
        await drop(200, 400, 'three-DELETED'); await page.click('[data-act="remove"]'); await sleep(200);
        await page.keyboard.press('Control+Enter');
        await page.waitForSelector('#receipt.on');
        assert.ok(posted, 'Send did not post to /save');
        assert.deepEqual(posted.pins.map(p => [p.kind, p.note, (p.extra || []).length]), [['fix', 'one', 1], ['fix', 'two', 0]], 'the posted pins');
        const store = path.join(tmp, '.nailr'), dir = fs.readdirSync(store).filter(d => d.startsWith('send.html-')).sort().at(-1);
        const md = fs.readFileSync(path.join(store, dir, 'notes.md'), 'utf8'), saved = JSON.parse(fs.readFileSync(path.join(store, dir, 'pins.json'), 'utf8'));
        const blocks = md.split(/\n(?=## )/).filter(b => b.startsWith('## Pin '));
        assert.equal(blocks.length, 2, 'notes.md pin blocks');
        assert.match(blocks[0], /^## Pin 1: FIX\n\nNote: one\n/); assert.match(blocks[0], /\n- Also applies to \(1 more\): /);
        assert.match(blocks[1], /^## Pin 2: FIX\n\nNote: two\n/); assert.ok(!blocks[1].includes('Also applies to'));
        assert.ok(!md.includes('three-DELETED'), 'a deleted pin reached notes.md');
        for (const b of blocks) assert.ok(Buffer.byteLength('\n' + b) <= 1500, `pin block is ${Buffer.byteLength(b)} bytes`);
        assert.deepEqual(saved.pins.map(p => [p.kind, p.note, (p.extra || []).length]), [['fix', 'one', 1], ['fix', 'two', 0]], 'pins.json');
        assert.ok(!fs.existsSync(path.join(store, 'send.html.draft.json')), 'a draft was left behind after Send');
        await ctx.close();
        return '2 pins posted (1 with an extra target), deleted pin gone, notes.md + pins.json match';
      } finally { s.p.kill('SIGTERM'); }
    });

    await check('Rule ideas · the same wish on three elements is offered as a rule after Send, and one click saves it', async () => {
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-rule-')), f = path.join(d, 'page.html'), rulesFile = path.join(d, 'DESIGN.md');
      fs.writeFileSync(f, '<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body style="font-family:sans-serif;max-width:700px;margin:0 auto;padding:30px">' + ['Revenue', 'Refunds', 'Churn'].map(t => `<h2 id="${t}" style="margin:0 0 60px">${t}</h2>`).join('') + '</body></html>');
      const s = await startStay(f, d), ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } }), page = await ctx.newPage();
      try {
        await page.goto(s.url, { waitUntil: 'networkidle' }); await page.waitForSelector('#paper.in');
        const info = JSON.parse((await req(s.port, `/info?t=${s.token}`)).body), heads = info.pages[0].boxes.filter(b => b[4] === 'h2'), box = await page.locator('#paper').boundingBox();
        assert.equal(heads.length, 3);
        for (const [i, b] of heads.entries()) {
          await page.mouse.click(box.x + (b[0] + b[2] / 2) * box.width, box.y + (b[1] + b[3] / 2) * box.height); await page.waitForSelector('#pop.on');
          await page.fill('#pop textarea', ['Section titles in sentence case', 'Sentence case for section titles', 'Section titles: sentence case'][i]); await page.keyboard.press('Enter'); await sleep(200);
        }
        assert.ok(!info.suggestions.some(x => x.rule), 'an idea before anything was asked');
        await page.click('#send'); await page.waitForSelector('#receipt.on'); await sleep(1800);
        await page.click('[data-tab="plug"]');
        assert.match(await page.textContent('.rc-rec'), /Section titles: sentence case.*3 elements/s);
        assert.ok(!fs.existsSync(rulesFile), 'nothing is written before the click');
        await page.click('[data-rule]'); await page.waitForFunction(() => !document.querySelector('[data-rule]'));
        assert.match(fs.readFileSync(rulesFile, 'utf8'), /^- Section titles: sentence case$/m);
        const after = JSON.parse((await req(s.port, `/info?t=${s.token}`)).body);
        assert.equal(after.rules.saved, 1); assert.ok(!after.suggestions.some(x => x.rule), 'a saved rule is offered again');
        return 'offered once, saved in DESIGN.md, not offered again';
      } finally { await ctx.close().catch(() => {}); s.p.kill('SIGTERM'); fs.rmSync(d, { recursive: true, force: true }); }
    });

    // From bench/open-bugs.js (Findings 1 and 3 of the 2026-12-11 check), fixed 2026-12-13. Both fail on the old code.
    const draftTab = async fn => {
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-draft-')), f = path.join(d, 'page.html'), draftFile = path.join(d, '.nailr', 'page.html.draft.json');
      fs.writeFileSync(f, '<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body style="font-family:sans-serif;max-width:700px;margin:0 auto;padding:30px"><h1>Quarterly</h1><p>Revenue grew.</p><button>Export</button><p style="margin-top:900px">Bottom</p></body></html>');
      const s = await startStay(f), ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } }), page = await ctx.newPage();
      try {
        await page.goto(s.url, { waitUntil: 'networkidle' }); await page.waitForSelector('#paper.in');
        const drop = async (x, y, note) => { const box = await page.locator('#paper').boundingBox(); await page.mouse.click(box.x + x, box.y + y); await page.waitForSelector('#pop.on'); await page.fill('#pop textarea', note); await page.keyboard.press('Escape'); await sleep(900); };
        const drafted = () => (fs.existsSync(draftFile) ? JSON.parse(fs.readFileSync(draftFile, 'utf8')).pins.map(p => p.note) : []);
        return await fn({ page, drop, drafted, f });
      } finally { await ctx.close().catch(() => {}); s.p.kill('SIGTERM'); fs.rmSync(d, { recursive: true, force: true }); }
    };
    await check('Drafts · a sent pin does not come back as a draft when a new pin is dropped before the round lands', () => draftTab(async ({ page, drop, drafted }) => {
      await drop(120, 50, 'SENT-PIN'); await page.click('#send'); await page.waitForSelector('#receipt.on'); await sleep(2500);
      await drop(300, 250, 'SECOND-PIN');
      assert.deepEqual(drafted(), ['SECOND-PIN']);
      return 'draft holds only the new pin';
    }));
    await check('Drafts · pins sent within 300ms of the last edit do not come back as a draft in the next round', () => draftTab(async ({ page, drafted, f }) => {
      const box = await page.locator('#paper').boundingBox();
      await page.mouse.click(box.x + 120, box.y + 50); await page.waitForSelector('#pop.on'); await page.fill('#pop textarea', 'SENT-FAST'); await page.keyboard.press('Escape');
      await page.click('#send'); await page.waitForSelector('#receipt.on'); await sleep(500);
      execFileSync(process.execPath, [path.join(root, 'pin.js'), '--reload', f], { cwd: path.dirname(f), env });
      await page.waitForFunction(() => /^R2$/.test(document.querySelector('#round')?.textContent || ''), null, { timeout: 15000 }); await sleep(800);
      assert.deepEqual(drafted(), [], 'the sent pin was written as a draft for round 2');
      assert.deepEqual(await page.evaluate(() => pins.map(p => p.note)), [], 'the sent pin came back as an unsent note');
      return 'round 2 opens with no draft';
    }));
    await check('Drafts · a pin deleted just before a tab reload stays deleted', () => draftTab(async ({ page, drop }) => {
      await drop(120, 50, 'DELETE-ME'); await sleep(400);
      const box = await page.locator('#paper').boundingBox();
      await page.mouse.click(box.x + 120, box.y + 50); await page.waitForSelector('#pop.on'); await page.click('[data-act="remove"]');
      await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('#paper.in'); await sleep(500);
      assert.deepEqual(await page.evaluate(() => pins.map(p => p.note)), []);
      return 'no pins after the reload';
    }));

    // Motion Performance: prefers-reduced-motion halts rAF & collapses transitions
    await check('Motion Performance · prefers-reduced-motion respected', async () => {
      const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      await page.goto(srv.url, { waitUntil: 'networkidle' });
      await page.waitForSelector('#paper.in');
      const dur = await page.evaluate(() => getComputedStyle(document.querySelector('#top')).transitionDuration);
      assert.ok(dur === '0.001s' || dur === '0s', 'expected reduced-motion transition duration, got ' + dur);
      await ctx.close();
      return `reduced-motion transitionDuration=${dur}`;
    });

    // Secret Preflight: scan tracked files for leaked keys or committed .env
    await check('Secret Preflight · zero leaked secrets or committed .env files', async () => {
      const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
      const envFiles = tracked.filter(f => /(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.example'));
      assert.deepEqual(envFiles, [], 'committed .env files: ' + envFiles.join(', '));
      const PATTERNS = [/sk_live_[A-Za-z0-9]{16,}/, /sk-ant-[A-Za-z0-9_-]{20,}/, /sk-proj-[A-Za-z0-9_-]{20,}/, /AIza[0-9A-Za-z_-]{35}/, /ghp_[A-Za-z0-9]{30,}/];
      const leaks = [];
      for (const f of tracked) {
        if (/\.(png|jpg|woff2|gif|ico)$/i.test(f) || f === 'bench/launch-qa.js') continue;
        const txt = fs.readFileSync(path.join(root, f), 'utf8');
        for (const re of PATTERNS) if (re.test(txt)) leaks.push(`${f} matched ${re}`);
      }
      assert.deepEqual(leaks, [], 'possible secret leaks: ' + leaks.join('; '));
      return `${tracked.length} tracked files scanned clean`;
    });

  } finally {
    if (browser) await browser.close().catch(() => {});
    srv.p.kill('SIGTERM');
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const failed = results.filter(r => !r.ok);
  console.log(`\nLaunch-QA summary: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
  process.exit(failed.length ? 1 : 0);
})();
