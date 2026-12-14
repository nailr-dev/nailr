// Fills site/ with the files the landing page reads, so site/ deploys as one static folder.
// Run from anywhere: node site/build.js. Then publish site/ as is (GitHub Pages, Cloudflare Pages, Vercel:
// build command `node site/build.js`, output folder `site`). No dependencies.
// The copies are gitignored: ui.html, skins/, fonts/, brand/ and docs/img/ stay the only sources, so Demo Mode
// on the site is always the ui.html of this commit.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = p => path.join(__dirname, p), src = p => path.join(root, p);

for (const d of ['demo', 'img', 'brand']) fs.rmSync(out(d), { recursive: true, force: true });

// Demo Mode: ui.html with no ?t= runs on Round 2 with no server. It loads fonts/ and skins/ next to itself.
// The landing page reads its fonts and theme tokens from the same copies.
fs.mkdirSync(out('demo'), { recursive: true });
fs.copyFileSync(src('ui.html'), out('demo/index.html'));
fs.cpSync(src('fonts'), out('demo/fonts'), { recursive: true });
fs.cpSync(src('skins'), out('demo/skins'), { recursive: true });

fs.mkdirSync(out('img'), { recursive: true });
for (const f of ['cables.png', 'working.png', 'round-lands.png', 'review-view.png']) fs.copyFileSync(src(`docs/img/${f}`), out(`img/${f}`));

fs.mkdirSync(out('brand'), { recursive: true });
for (const f of ['lockup-obsidian.svg', 'lockup-paper.svg', 'favicon.svg']) fs.copyFileSync(src(`brand/${f}`), out(`brand/${f}`));

let bytes = 0;
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else bytes += fs.statSync(p).size; } };
walk(__dirname);
console.log(`site/ ready: ${(bytes / 1024).toFixed(0)} KB. Serve it with any static server, for example: python3 -m http.server -d site`);
