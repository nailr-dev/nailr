// The UI language lint (design/LANGUAGE.md §6). `languageLint(pg, roots)` checks every visible element under `roots`
// in the open page and returns one line per breach, each starting with its rule key. `npm run motion` runs it.
// `FIXTURE` holds one surface built only from the parts, and one small surface per rule that breaks that rule.

// Runs in the page. Keys: size, weight, radius, gap, filled, dot, dashed, glow, scrollbar, clipped, centre.
function lintIn(roots) {
  const SIZES = [10.5, 12.5, 15, 17], WEIGHTS = [450, 600], RADII = [0, 2, 6], GAPS = [4, 6, 8, 12, 16, 24], CELL_GAP = 3;
  const out = [], on = (v, set) => set.some(s => Math.abs(s - v) < .01);
  const name = n => n.id ? '#' + n.id : n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/).join('.') : '');
  const vis = n => { if (!n.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // A box-shadow or drop-shadow list, split on the commas between shadows (not the ones inside rgb()).
  const shadows = v => v === 'none' ? [] : v.split(/,(?![^(]*\))/).map(s => s.trim());
  const glows = s => {
    if (/\binset\b/.test(s)) return false;
    const c = (s.match(/rgba?\(([^)]+)\)/) || [, '0,0,0'])[1].split(',').map(Number), px = (s.replace(/rgba?\([^)]+\)/, '').match(/-?[\d.]+px/g) || []).map(parseFloat);
    if (!(px[2] > 0) || c[3] === 0) return false;                       // no blur: an outline ring, not light
    return Math.max(c[0], c[1], c[2]) > 90;                             // a dark blur is elevation; a light or coloured one is glow
  };
  const live = n => n.matches('.live, .on, .cur, .focus, .show, [aria-selected="true"], :focus-visible');
  // B+ colour planes (LANGUAGE.md §1) carry a tight backlit bloom on purpose. Matte surfaces never do.
  const plane = n => n.matches('.bd, #send:not(:disabled)');
  for (const root of document.querySelectorAll(roots)) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (!vis(el)) continue;
    const cs = getComputedStyle(el), at = name(el);
    const text = [...el.childNodes].filter(t => t.nodeType === 3 && t.textContent.trim());
    if (text.length) {
      if (!on(parseFloat(cs.fontSize), SIZES)) out.push(`size: ${at} ${cs.fontSize}`);
      if (!on(parseFloat(cs.fontWeight), WEIGHTS)) out.push(`weight: ${at} ${cs.fontWeight}`);
      for (const t of text) if (/ · /.test(t.textContent)) out.push(`dot: ${at} "${t.textContent.trim().slice(0, 30)}"`);
    }
    for (const k of ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']) {
      const v = cs[`border${k}Radius`];
      if (v.includes('%') || !v.split(' ').every(x => on(parseFloat(x), RADII))) { out.push(`radius: ${at} ${v}`); break; }
    }
    if (/flex|grid/.test(cs.display)) for (const k of ['rowGap', 'columnGap']) {
      const g = parseFloat(cs[k]);
      if (g > 0 && !on(g, GAPS) && !(g === CELL_GAP && el.matches('.cells, .rail'))) out.push(`gap: ${at} ${k} ${cs[k]}`);
    }
    // The gap you see: between two neighbours in a flex row, whatever made it (gap, margin, padding), as in `offScale`.
    if (/flex/.test(cs.display) && !/column/.test(cs.flexDirection) && !/space-|end/.test(cs.justifyContent)) {
      const kids = [...el.childNodes].filter(k => k.nodeType === 1 ? vis(k) && getComputedStyle(k).position !== 'absolute' && !getComputedStyle(k).marginLeft.startsWith('auto') && el.style.marginLeft !== 'auto' : k.nodeType === 3 && k.textContent.trim());
      const box = k => { if (k.nodeType === 1) return k.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(k); return r.getBoundingClientRect(); };
      for (let i = 1; i < kids.length; i++) {
        const a = box(kids[i - 1]), z = box(kids[i]);
        if (Math.abs((a.top + a.bottom) / 2 - (z.top + z.bottom) / 2) > 6) continue;
        const g = Math.round(z.left - a.right);
        if (g >= 0 && g <= 24 && !on(g, GAPS) && !(g === CELL_GAP && el.matches('.cells, .rail'))) out.push(`gap: ${at} ${g}px before "${(kids[i].textContent || '').trim().slice(0, 20)}"`);
      }
    }
    if (el.matches('button, [role="button"], input[type="button"], input[type="submit"], a[href], .act') && !el.matches('#send')) {
      const bg = cs.backgroundColor.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0];
      if ((bg[3] ?? 1) > 0 || cs.backgroundImage !== 'none') out.push(`filled: ${at} ${cs.backgroundColor}`);
    }
    if (['Top', 'Right', 'Bottom', 'Left'].some(k => cs[`border${k}Style`] === 'dashed') || cs.outlineStyle === 'dashed') out.push(`dashed: ${at}`);
    if (!live(el) && !plane(el) && (shadows(cs.boxShadow).some(glows) || (cs.filter.match(/drop-shadow\([^)]*\)[^)]*\)/g) || []).some(glows))) out.push(`glow: ${at} ${cs.boxShadow !== 'none' ? cs.boxShadow : cs.filter}`);
    const scrolls = /auto|scroll/.test(cs.overflowY + cs.overflowX) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    const bar = el.offsetWidth - el.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) > 0 || el.offsetHeight - el.clientHeight - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth) > 0;
    if (scrolls && (cs.scrollbarWidth !== 'none' || bar)) out.push(`scrollbar: ${at}`);
    // A label sits in the middle of its box: a line height or an alignment that another rule overrides leaves it at the top.
    if (text.length && el.matches('.tag, .bd, .pin-reply')) {
      const r = document.createRange(); r.selectNodeContents(el); const a = r.getBoundingClientRect(), b = el.getBoundingClientRect(), d = (a.top + a.bottom - b.top - b.bottom) / 2;
      if (Math.abs(d) > 1.5) out.push(`centre: ${at} text ${d.toFixed(1)}px off the middle`);
    }
    if (el.matches('#status, .st-line') && el.scrollWidth > el.clientWidth + 1) out.push(`clipped: ${at} ${el.scrollWidth} > ${el.clientWidth}`);
  }
  return out;
}
const languageLint = (pg, roots) => roots ? pg.evaluate(lintIn, roots) : Promise.resolve([]);

const T = 'Fixed the header spacing so the label and value read as one pair.';
// The compliant surface: a focused panel with every part. Sized to fit a 390px phone.
const GOOD = `<section class="pn lang focus" id="lx-good" style="--c:var(--fix);width:352px;height:520px">
  <div class="pn-h"><h2 class="t-title">Notes</h2><span class="cells"><s class="on"></s><s class="on"></s><s class="open"></s><s></s></span><span class="tag live">R2</span><span class="acts"><button class="act dim" type="button">Close<kbd>Esc</kbd></button></span></div>
  <div class="tabs"><button class="on" type="button">Open<b>3</b></button><button type="button">Done<b>2</b></button></div>
  <div class="pn-b" id="lx-body">
    ${[1, 2, 3, 4, 5, 6].map(i => `<div class="rw${i === 1 ? ' cur' : ''}"><span class="bd">0${i}</span><span class="t-mono">FIX<span class="sep"></span>h2.title</span><span class="tag ${i % 2 ? 'ok' : 'bad'}">${i % 2 ? 'FIXED' : 'UNCHANGED'}</span><p class="t-body" style="margin:0">${T}</p></div>`).join('')}
    <div class="sec">Evidence<span class="sep"></span>Round 1 to now</div>
    <div style="padding:0 16px 16px"><div class="wipe" style="height:60px"><i class="wb"></i><div class="fr" style="left:24px;top:16px;width:80px;height:24px"></div></div><div class="cap"><span>Round 1</span><span>Now</span></div>
      <div class="ro" style="margin-top:12px"><span>Colour:<b>#222</b></span><span>Size:<b>15px</b></span><span class="tag ok">MATCHES</span></div><span class="beam" style="margin-top:12px"></span></div>
  </div>
  <div class="pn-f"><span class="st-line">Round 2 landed</span><span class="acts" style="margin-left:auto"><button class="act go" type="button">Accept<kbd>A</kbd></button><button class="act fix" type="button">Re-pin<kbd>R</kbd></button></span></div>
</section>`;
// One breach per surface. The key is the rule it must trip.
const BAD = {
  size: '<p style="margin:0;font:450 13px/1 var(--sans)">Thirteen pixels</p>',
  weight: '<p class="t-body" style="margin:0;font-weight:500">Weight 500</p>',
  radius: '<div style="width:12px;height:12px;border-radius:4px;background:var(--cell)"></div>',
  circle: '<div style="width:12px;height:12px;border-radius:50%;background:var(--cell)"></div>',
  gap: '<div style="display:flex;gap:10px"><span class="t-body">a</span><span class="t-body">b</span></div>',
  filled: '<button class="act" type="button" style="background:var(--cell)">Undo</button>',
  dot: '<span class="t-body">FIXED · R2</span>',
  dashed: '<div style="height:12px;border:1px dashed var(--line)"></div>',
  glow: '<div style="width:12px;height:12px;background:var(--cell);box-shadow:0 0 8px var(--cyan)"></div>',
  scrollbar: '<div style="height:24px;overflow:auto;scrollbar-width:auto"><p class="t-body" style="margin:0;height:80px">Tall</p></div>',
  clipped: `<div class="st-line" style="width:60px;overflow:hidden;white-space:nowrap">${T}</div>`,
  centre: '<span class="tag" style="align-items:flex-start">FIXED</span>',
};
const RULE = { circle: 'radius' };
const FIXTURE = `<div id="lx" style="position:fixed;left:8px;top:56px;z-index:9999;display:flex;flex-direction:column;gap:8px">${GOOD}
  ${Object.entries(BAD).map(([k, h]) => `<div class="lang" data-bad="${k}" style="width:120px">${h}</div>`).join('')}</div>`;

// Put the fixture in the page, lint the good surface and each bad one, take the fixture out.
async function selfTest(pg) {
  await pg.evaluate(h => { document.querySelector('#lx')?.remove(); document.body.insertAdjacentHTML('beforeend', h); Lang.rail(document.querySelector('#lx-body')); }, FIXTURE);
  const good = await languageLint(pg, '#lx-good'), missed = [];
  for (const k of Object.keys(BAD)) {
    const errs = await languageLint(pg, `[data-bad="${k}"]`);
    if (!errs.some(e => e.startsWith((RULE[k] || k) + ':'))) missed.push(`${k} (got: ${errs.join('; ') || 'nothing'})`);
  }
  await pg.evaluate(() => document.querySelector('#lx').remove());
  return { good, missed, rules: Object.keys(BAD).length };
}

module.exports = { languageLint, selfTest, FIXTURE };
