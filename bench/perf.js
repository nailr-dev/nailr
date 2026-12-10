#!/usr/bin/env node
// Deterministic engine performance benchmark (`npm run perf`).
const fs = require('fs'), path = require('path'), { performance } = require('perf_hooks');
const C = require('../lib/capture'), D = require('../lib/diff'), { decodePng } = require('../lib/png');

(async () => {
  const url = 'file://' + path.resolve(__dirname, '..', 'examples', 'report.html');
  const pool = C.createBrowserPool();
  try {
    // 1. Cold single-shot capture (launches + closes its own browser)
    const tCold = performance.now();
    const cold = await C.capture({ url, width: 1100, lint: true });
    const coldMs = +(performance.now() - tCold).toFixed(1);

    // 2. Warm pool captures (what --stay / --watch / --reload runs)
    await pool.get();
    const warmTimes = [];
    let last;
    for (let i = 0; i < 3; i++) {
      const t = performance.now();
      last = await C.capture({ url, width: 1100, lint: true, browser: await pool.get() });
      warmTimes.push(+(performance.now() - t).toFixed(1));
    }
    const warmMedianMs = warmTimes.sort((a, b) => a - b)[1];

    // 3. Pure-Node PNG decode throughput
    const buf = cold.pages[0].data;
    let dec;
    const tPng = performance.now();
    for (let i = 0; i < 10; i++) dec = decodePng(buf);
    const pngMs = +((performance.now() - tPng) / 10).toFixed(1);

    // 4. KEEP pixOf & diff throughput
    const tPix = performance.now();
    for (let i = 0; i < 100; i++) D.pixOf(dec, { x: 0.1, y: 0.1, w: 0.3, h: 0.2 });
    const pixMs = +((performance.now() - tPix) / 100).toFixed(3);

    // 5. Carry + Drift Radar on 200 synthetic boxes
    const boxes = Array.from({ length: 200 }, (_, i) => ({
      text: `Metric row ${i} value ${i * 17}`, x: 0.05, y: i / 210, w: 0.4, h: 0.004,
      sum: D.textSum(`Metric row ${i} value ${i * 17}`), tag: 'div', cssHash: 'a1b2', attrs: { 'data-testid': `row-${i}` },
    }));
    const pg = [{ boxes, w: 1100, h: 3000, top: 0 }];
    const prev = D.boxesForRound(pg);
    const tRadar = performance.now();
    for (let i = 0; i < 20; i++) D.unrequestedChanges(prev, pg, []);
    const radarMs = +((performance.now() - tRadar) / 20).toFixed(2);

    const report = {
      coldCaptureMs: coldMs,
      warmReloadMs: warmMedianMs,
      reloadSpeedup: +(coldMs / warmMedianMs).toFixed(2),
      pngDecodeMs: pngMs,
      pngBytes: buf.length,
      pixOfMs: pixMs,
      radar200BoxesMs: radarMs,
      warmBreakdown: last.timing,
    };

    console.log('Pin Quiver Engine Benchmarks');
    console.log('────────────────────────────────────────────');
    console.log(`  Cold capture (1100px + lint) : ${report.coldCaptureMs} ms`);
    console.log(`  Warm reload  (--stay/--watch): ${report.warmReloadMs} ms (${report.reloadSpeedup}x faster)`);
    console.log(`  Pure-Node PNG decode (${(buf.length / 1024).toFixed(0)} KB): ${report.pngDecodeMs} ms`);
    console.log(`  KEEP 16x16 pixOf sampling    : ${report.pixOfMs} ms`);
    console.log(`  Drift radar (200 boxes)      : ${report.radar200BoxesMs} ms`);
    if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  } finally {
    await pool.close();
  }
})();
