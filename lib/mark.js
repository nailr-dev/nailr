// The Nailr mark: a lowercase n whose left stem is a nail. One vector source for every surface (brand files, the
// favicon, the top-bar mark, the review file), and one 16x16 pixel map (brand/mark.json) for the terminal banner only.
// The nail is a flat light plane: a hue ramp down the shaft, a white bleach from its left edge, a hot point, and a
// white line set in from its edges (dropped at small sizes, where it cannot be seen). All functions are pure.
const MAP = require('../brand/mark.json');

// Tones. a -> b -> c is the ramp down the shaft, tip is the point, edge is the colour the bleach fades to.
const TONES = {
  obsidian: { ink: '#F4F4F6', a: '#00F5A0', b: '#7CF7FF', c: '#FFFFFF', tip: '#FFFFFF', edge: '#00C8FF', bleach: .85 },
  paper:    { ink: '#0F1115', a: '#0D8A46', b: '#0085C7', c: '#1D3FBF', tip: '#1D3FBF', edge: '#1D3FBF', bleach: .55 },
};

// Geometry in a 100-unit box. t is the one stroke width for nail and arch. The head is raised above the arch
// and overhangs only to the left, so the n never reads as a T. The point ends on the baseline.
const t = 13, y0 = 24, yb = 79, aw = 30, x0 = 30.5, xr = x0 + t, right = xr + aw, r = aw * .62, ri = r - t;
const hy = y0 - 3.2, hh = 4.6, over = 2.6, sTop = hy + hh, cx = x0 + t / 2, tz = yb - t * 1.05, sh = 2.4;
const n = v => +v.toFixed(2);
const NAIL = `M${n(x0)} ${n(sTop)}H${n(xr)}V${n(tz - sh)}Q${n(xr)} ${n(tz + .4)} ${n(xr - 1.1)} ${n(tz + 1.9)}L${n(cx + .35)} ${n(yb - .35)}Q${n(cx)} ${n(yb + .15)} ${n(cx - .35)} ${n(yb - .35)}L${n(x0 + 1.1)} ${n(tz + 1.9)}Q${n(x0)} ${n(tz + .4)} ${n(x0)} ${n(tz - sh)}Z`;
const ARCH = `M${n(xr)} ${y0}H${n(right - r)}A${n(r)} ${n(r)} 0 0 1 ${n(right)} ${n(y0 + r)}V${yb}H${n(right - t)}V${n(y0 + t + ri)}A${n(ri)} ${n(ri)} 0 0 0 ${n(right - t - ri)} ${n(y0 + t)}H${n(xr)}Z`;
const HEAD = `<rect x="${n(x0 - over)}" y="${n(hy)}" width="${n(t + over)}" height="${hh}" rx=".8"`;
const INSET = `M${n(x0 + 1.7)} ${n(sTop + 1.7)}H${n(xr - 1.7)}V${n(tz - sh)}L${n(cx)} ${n(yb - 4.2)}L${n(x0 + 1.7)} ${n(tz - sh)}Z`;
const VB = `${n(x0 - over - 2)} ${n(hy - 2)} ${n(right - x0 + over + 4)} ${n(yb - hy + 4)}`;   // the drawn box plus 2 units of air
const [, , VW, VH] = VB.split(' ').map(Number);
const SQUARE = (() => { const [x, y] = VB.split(' ').map(Number), s = Math.max(VW, VH); return `${n(x - (s - VW) / 2)} ${n(y - (s - VH) / 2)} ${n(s)} ${n(s)}`; })();

// The three gradients of the plane. c(k) gives a colour: a literal hex, or a CSS var() for the live top-bar mark.
function planeDefs(p, k) {
  return `<linearGradient id="${p}r" gradientUnits="userSpaceOnUse" x1="0" y1="${n(sTop)}" x2="0" y2="${yb}">${stop(0, k.a)}${stop(.55, k.b)}${stop(.92, k.c)}${stop(1, k.tip)}</linearGradient>`
    + `<linearGradient id="${p}w" gradientUnits="userSpaceOnUse" x1="${n(x0)}" y1="0" x2="${n(xr)}" y2="0">${stop(0, '#FFFFFF', k.bleach)}${stop(.45, '#FFFFFF', .12)}${stop(1, k.edge, .55)}</linearGradient>`
    + `<linearGradient id="${p}t" gradientUnits="userSpaceOnUse" x1="0" y1="${n(tz - 4)}" x2="0" y2="${yb}">${stop(0, k.tip, 0)}${stop(1, k.tip)}</linearGradient>`;
}
function stop(o, c, a) {
  const op = a == null ? '' : ` stop-opacity="${a}"`;
  return c.startsWith('var(') ? `<stop offset="${o}" style="stop-color:${c}"${op}/>` : `<stop offset="${o}" stop-color="${c}"${op}/>`;
}
const plane = p => `<path d="${NAIL}" fill="url(#${p}r)"/><path d="${NAIL}" fill="url(#${p}w)"/><path d="${NAIL}" fill="url(#${p}t)"/>`;

// The mark's inner drawing. p: a gradient id prefix, unique in its document. small: no inset line.
function body(k = TONES.obsidian, p = 'nm', small = false) {
  return `<defs>${planeDefs(p, k)}</defs>${plane(p)}`
    + (small ? '' : `<path d="${INSET}" fill="none" stroke="#FFFFFF" stroke-opacity=".8" stroke-width=".55"/>`)
    + `<path d="${ARCH}" fill="${k.ink}"/>${HEAD} fill="${k.ink}"/>`;
}

// Inline SVG for the review file header, `height` px tall.
function svg(height = 18, k = TONES.obsidian, p = 'nm') {
  return `<svg viewBox="${VB}" width="${n(height * VW / VH)}" height="${height}" aria-hidden="true">${body(k, p, height < 32)}</svg>`;
}

// The live top-bar mark for ui.html. The idle nail is ink grey. The lit nail is drawn over it from the skin's
// --mark-* tokens and is clipped from the head down, so lighting it fills the shaft toward the point.
function live(height = 18) {
  const k = { a: 'var(--mark-a)', b: 'var(--mark-b)', c: 'var(--mark-c)', tip: 'var(--mark-c)', edge: 'var(--mark-e)', bleach: .85 };
  return `<svg id="mark" viewBox="${VB}" width="${n(height * VW / VH)}" height="${height}" aria-hidden="true"><defs>${planeDefs('mk', k)}</defs>`
    + `<path class="idle" d="${NAIL}"/><g class="lit">${plane('mk')}</g><path class="ink" d="${ARCH}"/>${HEAD} class="ink"/></svg>`;
}

// Favicon: square, no inset line; a light system theme gets the Paper tones.
function favicon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SQUARE}"><style>.l{display:none}@media (prefers-color-scheme:light){.d{display:none}.l{display:inline}}</style>`
    + `<g class="d">${body(TONES.obsidian, 'd', true)}</g><g class="l">${body(TONES.paper, 'l', true)}</g></svg>`;
}

// Terminal banner from the pixel map: two pixel rows per text row with half blocks and 24-bit colour. Empty when colour is off.
const drawn = MAP.rows.map((row, y) => /[^.]/.test(row) ? y : -1).filter(y => y >= 0);
const TOP = drawn[0], BOTTOM = drawn.at(-1);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, u) => rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * u));
function colour(c, k = TONES.obsidian) {
  if (c === '.') return null;
  if (c === 'i') return rgb(k.ink);
  if (c === 'h') return rgb(k.tip);
  const u = (+c - 3) / 6;   // cells 3..9 run down the shaft
  return u < .6 ? mix(k.a, k.b, u / .6) : mix(k.b, k.c, (u - .6) / .4);
}
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
function banner(on) {
  if (!on) return '';
  const out = [];
  for (let y = TOP; y <= BOTTOM; y += 2) {
    const next = MAP.rows[y + 1] || '.'.repeat(16);
    let line = '';
    for (let x = 0; x < 16; x++) {
      const a = colour(MAP.rows[y][x]), b = colour(next[x]);
      if (!a && !b) line += ' ';
      else if (a && !b) line += `\x1b[38;2;${a.join(';')}m▀\x1b[0m`;
      else if (!a && b) line += `\x1b[38;2;${b.join(';')}m▄\x1b[0m`;
      else line += `\x1b[38;2;${a.join(';')};48;2;${b.join(';')}m▀\x1b[0m`;
    }
    out.push(line.replace(/ +$/, ''));
  }
  return out.join('\n');
}
// Colour only for a person at a terminal: never in --json, never into a pipe or a file, never with NO_COLOR.
const wantBanner = (stream, jsonOut) => !!stream.isTTY && !jsonOut && !process.env.NO_COLOR && process.env.TERM !== 'dumb';

module.exports = { svg, body, live, favicon, banner, wantBanner, MAP, TOP, BOTTOM, colour, hex, TONES, VB };
