// DEBUG BRANCH ONLY (debug-macos-motion). Never merge.
// Measures, on a CI runner: Chrome's graphics mode, the frame rate of the Demo Mode round landing with each suspect
// effect switched off, and how long a PNG encode blocks the main thread (toBlob vs a Worker's convertToBlob).
const path = require('path');
const C = require('../lib/capture.js');
const url = 'file://' + path.resolve(__dirname, '..', 'ui.html');
const VARIANTS = {
  base: '',
  'no-glow': '#fx-glow{display:none!important}',
  'no-blend': '*,*::before,*::after{mix-blend-mode:normal!important;background-blend-mode:normal!important}',
  'no-grain': ':root,:root *{--grain-rich:none!important}',
  'all-off': '#fx-glow{display:none!important} *,*::before,*::after{mix-blend-mode:normal!important;background-blend-mode:normal!important} :root,:root *{--grain-rich:none!important}',
};
const ENCODE = `async () => {
  const W = 1440, H = 3000, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); for (let y = 0; y < H; y += 20) for (let x = 0; x < W; x += 20) { g.fillStyle = 'hsl(' + ((x * 7 + y * 3) % 360) + ',60%,50%)'; g.fillRect(x, y, 20, 20); }
  const long = []; const ob = new PerformanceObserver(l => { for (const e of l.getEntries()) long.push(Math.round(e.duration)); }); ob.observe({ type: 'longtask' });
  let t = performance.now(); await new Promise(ok => c.toBlob(ok, 'image/png')); const tb = Math.round(performance.now() - t);
  await new Promise(r => setTimeout(r, 100)); const tbLong = long.splice(0);
  const bmp = await createImageBitmap(c);
  const w = new Worker(URL.createObjectURL(new Blob(['onmessage = async e => { const o = new OffscreenCanvas(e.data.width, e.data.height); o.getContext("2d").drawImage(e.data, 0, 0); postMessage(await o.convertToBlob({ type: "image/png" })); }'], { type: 'text/javascript' })));
  t = performance.now(); await new Promise(ok => { w.onmessage = ok; w.postMessage(bmp, [bmp]); }); const wk = Math.round(performance.now() - t);
  await new Promise(r => setTimeout(r, 100)); ob.disconnect();
  return { toBlobMs: tb, toBlobLongTasks: tbLong, workerMs: wk, workerLongTasks: long };
}`;

(async () => {
  const b = await C.launchBrowser({ headless: true, args: ['--no-sandbox', ...(process.env.MOTION_ARGS ? process.env.MOTION_ARGS.split(' ') : [])] });
  const info = await (await b.newBrowserCDPSession()).send('SystemInfo.getInfo').catch(e => ({ err: e.message }));
  console.log('[gfx] browser', b.version());
  console.log('[gfx] gpu', JSON.stringify(info.gpu ? { devices: info.gpu.devices.map(d => d.deviceString || d.vendorString), status: info.gpu.featureStatus } : info));
  for (const [name, css] of Object.entries(VARIANTS)) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 860 } }), pg = await ctx.newPage();
    // Count frames from the first script, so the Demo Mode round landing (it plays on open) is measured from its start.
    await ctx.addInitScript(() => { window.__f = []; const t0 = performance.now(); const tick = now => { window.__f.push(now); if (now - t0 < 4000) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    if (css) await ctx.addInitScript(s => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = s; document.head.append(st); }), css);
    await pg.goto(url); await pg.waitForTimeout(4200);
    const f = await pg.evaluate(() => window.__f);
    const gaps = f.slice(1).map((v, i) => v - f[i]);
    console.log(`[gfx] landing ${name.padEnd(8)} frames in 4s: ${f.length}, worst gap ${Math.round(Math.max(0, ...gaps))}ms, median gap ${Math.round(gaps.sort((a, z) => a - z)[gaps.length >> 1] || 0)}ms`);
    if (name === 'base') console.log('[gfx] encode 1440x3000 PNG', JSON.stringify(await pg.evaluate(`(${ENCODE})()`)));
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.error('[gfx] failed', e); process.exit(1); });
