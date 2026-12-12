#!/usr/bin/env node
// Bugs that are found, reproduced and not fixed yet, each as a check that fails while the bug is live (`npm run bugs`).
// From the GAMP check of 2026-12-11, re-run on main@16136ee on 2026-12-12. All five are in pin.js / ui.html.
// When a fix lands its check prints FIXED: move it into bench/run.js (or launch-qa.js) so it guards the fix, and delete
// it here. Exit code is 0 unless --strict is given: this file is a to-do list, not a gate.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn, spawnSync } = require('child_process');
const C = require('../lib/capture');
const root = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const tiny = 'data:image/png;base64,' + require('../lib/png').encodePng(2, 2, Buffer.alloc(12, 255)).toString('base64');

function fixture() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-bugs-')), f = path.join(d, 'page.html');
  fs.writeFileSync(f, '<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body style="font-family:sans-serif;max-width:700px;margin:0 auto;padding:30px"><h1>Quarterly</h1><p>Revenue grew.</p><button>Export</button><p style="margin-top:900px">Bottom</p></body></html>');
  return { d, f, draft: path.join(d, '.pins', 'page.html.draft.json') };
}
const start = (file, env = {}) => new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [path.join(root, 'pin.js'), file, '--stay', '--no-open'], { cwd: path.dirname(file), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  let out = '', err = '';
  const t = setTimeout(() => { p.kill(); reject(new Error('pin did not start: ' + out + err)); }, 20000);
  p.stderr.on('data', c => { err += c; });
  p.stdout.on('data', c => { out += c; const m = out.match(/(http:\/\/127\.0\.0\.1:(\d+)\/\?t=([a-f0-9]+))/); if (m) { clearTimeout(t); resolve({ p, url: m[1], port: +m[2], token: m[3] }); } });
});
const call = (s, method, route, body) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: s.port, method, path: `${route}?t=${s.token}` }, res => { let o = ''; res.on('data', c => { o += c; }); res.on('end', () => resolve({ status: res.statusCode, body: o })); });
  req.on('error', reject); if (body !== undefined) req.write(JSON.stringify(body)); req.end();
});
const draftNotes = fx => (fs.existsSync(fx.draft) ? JSON.parse(fs.readFileSync(fx.draft, 'utf8')).pins.map(p => p.note) : []);

(async () => {
  const browser = await C.launchBrowser({ headless: true, args: ['--no-sandbox'] }), open = [];
  // One tab on a fresh --stay session. drop(x, y, note) clicks the page there and types the note.
  const withTab = async fn => {
    const fx = fixture(), s = await start(fx.f), ctx = await browser.newContext({ viewport: { width: 1360, height: 860 } }), page = await ctx.newPage();
    try {
      await page.goto(s.url, { waitUntil: 'networkidle' }); await page.waitForSelector('#paper.in');
      const drop = async (x, y, note) => { const box = await page.locator('#paper').boundingBox(); await page.mouse.click(box.x + x, box.y + y); await page.waitForSelector('#pop.on'); await page.fill('#pop textarea', note); await page.keyboard.press('Escape'); await sleep(900); };
      return await fn({ fx, s, page, drop });
    } finally { await ctx.close().catch(() => {}); s.p.kill('SIGTERM'); fs.rmSync(fx.d, { recursive: true, force: true }); }
  };
  const check = async (name, fn) => {
    try { await fn(); console.log(`FIXED  ${name}\n       Move this check into bench/run.js and delete it here.`); }
    catch (e) { open.push(name); console.log(`OPEN   ${name}\n       ${String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 260)}`); }
  };

  await check('Finding 1 (P0) · a pin that was sent does not come back as a draft when a second pin is dropped under --stay', () => withTab(async ({ fx, page, drop }) => {
    await drop(120, 50, 'SENT-PIN'); await page.click('#send'); await page.waitForSelector('#receipt.on'); await sleep(2500);
    await drop(300, 250, 'SECOND-PIN');
    const got = draftNotes(fx); assert.deepEqual(got, ['SECOND-PIN'], `the round 2 draft holds ${JSON.stringify(got)}, expected only the new pin`);
  }));
  // Asked of the server directly: in the tab, round 2 moves the page aside for the review queue, so the same click lands elsewhere.
  await check('Finding 2 (P0) · the same pin with the same note, dropped again next round, is kept as a draft', async () => {
    const fx = fixture(), s = await start(fx.f), pin = { page: 0, kind: 'fix', note: 'Make the heading bigger', x: 0.1, y: 0.05, w: 0, h: 0 };
    try {
      await call(s, 'POST', '/save', { marked: [tiny], overall: '', checked: {}, pins: [{ ...pin, crop: tiny }] });
      await call(s, 'POST', '/reload', {});                                   // the agent did not fix it, so the reviewer pins it again
      await call(s, 'POST', '/draft', { pins: [pin], overall: '', ghosts: {} });
      const got = draftNotes(fx); assert.deepEqual(got, [pin.note], `the round 2 draft holds ${JSON.stringify(got)}, expected the re-dropped pin`);
    } finally { s.p.kill('SIGTERM'); fs.rmSync(fx.d, { recursive: true, force: true }); }
  });
  await check('Finding 3 (P0) · a pin deleted just before a tab reload stays deleted', () => withTab(async ({ page, drop }) => {
    await drop(120, 50, 'DELETE-ME'); await sleep(400);
    const box = await page.locator('#paper').boundingBox();
    await page.mouse.click(box.x + 120, box.y + 50); await page.waitForSelector('#pop.on'); await page.click('[data-act="remove"]');
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('#paper.in'); await sleep(500);
    const got = await page.evaluate(() => pins.map(p => p.note)); assert.deepEqual(got, [], `after the reload the tab holds ${JSON.stringify(got)}, expected no pins`);
  }));
  await check('Finding 6 (P1) · closing the last tab does not end a --stay session while the agent still needs it', async () => {
    const fx = fixture(), s = await start(fx.f, { PIN_BYE_MS: '300' });
    try { await call(s, 'POST', '/bye', {}); await sleep(1500); assert.equal(s.p.exitCode, null, 'the --stay server exited after the tab closed, so --notify, --ask and --reload now fail'); }
    finally { s.p.kill('SIGTERM'); fs.rmSync(fx.d, { recursive: true, force: true }); }
  });
  await check('Finding 8 (P1) · a /save that fails leaves no round folder and does not use up a round number', async () => {
    const fx = fixture(), s = await start(fx.f), dirs = () => fs.readdirSync(path.join(fx.d, '.pins')).filter(x => /^page\.html-\d/.test(x)).length;
    try {
      const bad = await call(s, 'POST', '/save', { marked: [tiny], pins: [{ page: 5, kind: 'fix', note: 'x', x: 0.1, y: 0.1, w: 0, h: 0, crop: tiny }] });
      assert.ok(bad.status >= 400, 'a pin on a page that does not exist was accepted');
      assert.equal(dirs(), 0, `the failed save left ${dirs()} round folder behind`);
      const ok = JSON.parse((await call(s, 'POST', '/save', { marked: [tiny], pins: [{ page: 0, kind: 'fix', note: 'real', x: 0.1, y: 0.1, w: 0, h: 0, crop: tiny }] })).body);
      assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(ok.path), 'pins.json'), 'utf8')).round, 1, 'the first real save');
    } finally { s.p.kill('SIGTERM'); fs.rmSync(fx.d, { recursive: true, force: true }); }
  });

  await browser.close();
  console.log(`\n${open.length} of 5 still open.`);
  process.exit(open.length && process.argv.includes('--strict') ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
