// Draws every copy of the mark from brand/mark.json, so one pixel map stays the only source:
// brand/mark-*.svg, brand/favicon.svg, the mark inside brand/lockup-*.svg, and the favicon and #mark in ui.html.
// Run after changing mark.json: node brand/build.js
const fs = require('fs'), path = require('path');
const { MAP, TOP, BOTTOM, colour, hex } = require('../lib/mark');
const root = path.join(__dirname, '..'), H = BOTTOM - TOP + 1;
const PAPER = { ink: '#0F1115', head: '#0F1115', stops: ['#0D8A46', '#0085C7', '#1D3FBF'] };

// Runs of one colour on a row become one rect. `attr(cell, x)` returns the rect's extra attributes.
function rects(attr) {
  let s = '';
  for (let y = TOP; y <= BOTTOM; y++) {
    const r = MAP.rows[y];
    for (let x = 0; x < 16;) {
      if (r[x] === '.') { x++; continue; }
      let w = 1; while (x + w < 16 && r[x + w] === r[x] && r[x] === 'i') w++;   // only ink merges: beam cells keep their own delay
      s += `<rect x="${x}" y="${y}" width="${w}" height="1"${attr(r[x], x)}/>`; x += w;
    }
  }
  return s;
}
const fill = k => c => ` fill="${hex(colour(c, k))}"`;
const svgFile = (k, w) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${TOP} 16 ${H}" width="${w}" height="${Math.round(w * H / 16)}" shape-rendering="crispEdges" role="img" aria-label="Nailr"><title>Nailr</title>${rects(fill(k))}</svg>\n`;
fs.writeFileSync(path.join(__dirname, 'mark-obsidian.svg'), svgFile(undefined, 64));
fs.writeFileSync(path.join(__dirname, 'mark-paper.svg'), svgFile(PAPER, 64));

// Favicon: ink and head follow the system theme; the beam keeps its colours.
const fav = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><style>.i{fill:#F4F4F6}.h{fill:#FFF}@media (prefers-color-scheme:light){.i,.h{fill:#0F1115}}</style>${
  rects(c => c === 'i' ? ' class="i"' : c === 'h' ? ' class="h"' : ` fill="${hex(colour(c))}"`)}</svg>`;
fs.writeFileSync(path.join(__dirname, 'favicon.svg'), fav + '\n');

// Lockups: swap only the mark group; the wordmark (NAIL[R], Geist Mono 650) stays as drawn.
for (const [f, k] of [['lockup-obsidian.svg'], ['lockup-paper.svg', PAPER]]) {
  const p = path.join(__dirname, f), s = fs.readFileSync(p, 'utf8');
  const g = `<g id="mark" transform="translate(2 ${32 - (TOP + H / 2) * 3.5}) scale(3.5)" shape-rendering="crispEdges">${rects(fill(k))}</g>`;
  const out = s.replace(/<g id="mark"[\s\S]*?<\/g>|<g transform="translate\(2, 4\) scale\(0\.875\)">[\s\S]*?<\/g>/, g);
  if (out === s && !s.includes(g)) throw new Error(`no mark group found in ${f}`);
  fs.writeFileSync(p, out);
}

// ui.html: the favicon link and the top-bar mark. Beam cells fire tail to head (--d) and take their place on the gradient (--mk).
const ui = path.join(root, 'ui.html');
let html = fs.readFileSync(ui, 'utf8');
const mk = c => { const t = +c < 3 ? 0 : +c / MAP.beamLength; return t < .5 ? `color-mix(in srgb,var(--mark-b) ${Math.round(t * 200)}%,var(--mark-a))` : `color-mix(in srgb,var(--mark-c) ${Math.round((t - .5) * 200)}%,var(--mark-b))`; };
const top = `<svg id="mark" viewBox="0 ${TOP} 16 ${H}" width="${Math.round(18 * 16 / H)}" height="18" shape-rendering="crispEdges" aria-hidden="true">${
  rects((c, x) => c === 'i' ? '' : c === 'h' ? ` class="hd" style="--d:${x * 28}ms"` : ` class="bm" style="--d:${x * 28}ms;--mk:${mk(c)}"`)}</svg>`;
const before = html;
html = html.replace(/<svg id="mark"[\s\S]*?<\/svg>/, top)
  .replace(/<link rel="icon" type="image\/svg\+xml" href="[^"]*">/, `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(fav)}">`);
if (html === before) console.log('ui.html already up to date'); else fs.writeFileSync(ui, html);
console.log(`mark ${MAP.name}: rows ${TOP}-${BOTTOM}, wrote brand/*.svg and ui.html`);
