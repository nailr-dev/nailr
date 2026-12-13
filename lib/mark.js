// The Nailr mark (Pure Flush) from one pixel map (brand/mark.json): an inline SVG for the review file, and the terminal banner.
// svg() and banner() are pure. Cells: '.' empty, 'i' ink, 'h' hot head, '0'..'9' beam cell by its place on the beam (0 = tail end).
const MAP = require('../brand/mark.json');
const OBSIDIAN = { ink: '#F4F4F6', head: '#FFFFFF', stops: ['#00F5A0', '#3FD2FB', '#1D6BFF'] };
const drawn = MAP.rows.map((r, y) => /[^.]/.test(r) ? y : -1).filter(y => y >= 0);
const TOP = drawn[0], BOTTOM = drawn.at(-1);   // the drawn rows, from the map

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t));
function colour(c, k = OBSIDIAN) {
  if (c === '.') return null;
  if (c === 'i') return rgb(k.ink);
  if (c === 'h') return rgb(k.head);
  const t = +c < 3 ? 0 : +c / MAP.beamLength;
  return t < .5 ? mix(k.stops[0], k.stops[1], t * 2) : mix(k.stops[1], k.stops[2], (t - .5) * 2);
}
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');

// Inline SVG, cropped to the drawn rows. Runs of one colour on a row are one rect.
function svg(height = 18) {
  let s = '';
  for (let y = TOP; y <= BOTTOM; y++) {
    const r = MAP.rows[y];
    for (let x = 0; x < 16;) {
      const c = colour(r[x]); if (!c) { x++; continue; }
      let w = 1; while (x + w < 16 && hex(colour(r[x + w]) || [0]) === hex(c)) w++;
      s += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${hex(c)}"/>`; x += w;
    }
  }
  return `<svg viewBox="0 ${TOP} 16 ${BOTTOM - TOP + 1}" width="${Math.round(height * 16 / (BOTTOM - TOP + 1))}" height="${height}" shape-rendering="crispEdges" aria-hidden="true">${s}</svg>`;
}

// Terminal banner: two pixel rows per text row with half blocks and 24-bit colour. Empty when colour is off.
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

module.exports = { svg, banner, wantBanner, MAP, TOP, BOTTOM, colour, hex };
