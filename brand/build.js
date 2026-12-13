// Draws every copy of the mark from lib/mark.js, so one geometry stays the only source:
// brand/mark-*.svg, brand/favicon.svg, the mark inside brand/lockup-*.svg, and the favicon and #mark in ui.html.
// Run after changing the mark: node brand/build.js
const fs = require('fs'), path = require('path');
const M = require('../lib/mark');
const root = path.join(__dirname, '..'), [, , VW, VH] = M.VB.split(' ').map(Number);
const file = (k, p, w) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${M.VB}" width="${w}" height="${+(w * VH / VW).toFixed(2)}" role="img" aria-label="Nailr"><title>Nailr</title>${M.body(k, p)}</svg>\n`;
fs.writeFileSync(path.join(__dirname, 'mark-obsidian.svg'), file(M.TONES.obsidian, 'o', 64));
fs.writeFileSync(path.join(__dirname, 'mark-paper.svg'), file(M.TONES.paper, 'p', 64));
const fav = M.favicon();
fs.writeFileSync(path.join(__dirname, 'favicon.svg'), fav + '\n');

// Lockups: swap only the mark; the wordmark (NAIL[R], Geist Mono 650) stays as drawn. The mark is 46 units tall
// and ends 15 units before the N.
for (const [f, k, p] of [['lockup-obsidian.svg', M.TONES.obsidian, 'lo'], ['lockup-paper.svg', M.TONES.paper, 'lp']]) {
  const fp = path.join(__dirname, f), s = fs.readFileSync(fp, 'utf8'), h = 46, w = h * VW / VH;
  const g = `<svg id="mark" x="${+(56 - w).toFixed(2)}" y="${(64 - h) / 2 + 1}" width="${+w.toFixed(2)}" height="${h}" viewBox="${M.VB}">${M.body(k, p)}</svg>`;
  const out = s.replace(/<g id="mark"[\s\S]*?<\/g>|<svg id="mark"[\s\S]*?<\/svg>/, g);
  if (out === s && !s.includes(g)) throw new Error(`no mark found in ${f}`);
  fs.writeFileSync(fp, out);
}

// ui.html: the favicon link and the live top-bar mark.
const ui = path.join(root, 'ui.html');
let html = fs.readFileSync(ui, 'utf8');
const before = html;
html = html.replace(/<svg id="mark"[\s\S]*?<\/svg>/, M.live(18))
  .replace(/<link rel="icon" type="image\/svg\+xml" href="[^"]*">/, `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(fav)}">`);
if (html === before) console.log('ui.html already up to date'); else fs.writeFileSync(ui, html);
console.log(`mark ${M.VB}: wrote brand/*.svg and ui.html`);
