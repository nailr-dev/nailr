// Pure, deterministic suggestion engine: turns captured page metrics, lint findings, drift, and ledger state
// into tailored, high-signal recommendations for the reviewer and coding agent. No I/O, no browser.

const D = require('./diff'), X = require('./facts');

// A rule the reviewer keeps asking for by hand: the same wish on 3 different elements, over every page and round.
// The words are always the reviewer's own: a "Done when" target they set, or their latest note. Nothing is written until
// they save it. rounds: pins.json files, oldest first, each with `src`. rules: the lines of DESIGN.md. Returns [{ text, count }].
const REPEAT = 3, FILLER = new Set('a an and are as at be by for from in is it its make of on or please should so that the these this to too use with'.split(' '));
const sizes = s => (String(s).match(/\d[\d.]*/g) || []).sort().join(' ');   // 16px and 24px are two wishes
const words = s => (String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => !FILLER.has(w)).join(' ');
function ruleIdeas(rounds, rules = []) {
  const gone = new Set(rounds.flatMap(r => (r.carried || []).filter(c => c.status === 'deleted').map(c => `${c.src}#${c.origN}`)));
  // A follow-up asks again about one element, so it says nothing new about taste. Only first asks count.
  const asks = rounds.flatMap(r => (r.pins || []).filter(p => p.kind === 'fix' && !p.from && !gone.has(`${r.src}#${p.n}`)).map(p => ({
    note: String(p.note || '').trim(), want: X.cleanWant(p.want), tag: p.element?.tag || p.anchor?.tag || '',
    el: JSON.stringify([String(r.target || ''), p.page, p.anchor ? [p.anchor.tag, p.anchor.elId, p.anchor.text] : [p.x, p.y]]) })));
  const has = text => { const w = words(text).split(' '); return rules.some(r => { const in_ = new Set(words(r).split(' ')); return w.every(x => in_.has(x)); }); };
  const elements = list => new Set(list.map(a => a.el)).size, ideas = [];
  const byTarget = new Map();
  for (const a of asks) for (const w of a.want) { const k = X.wantLine(w); byTarget.set(k, [...(byTarget.get(k) || []), a]); }
  const told = new Set();
  for (const [line, list] of byTarget) {
    if (elements(list) < REPEAT) continue;
    list.forEach(a => told.add(a));
    const tags = new Set(list.map(a => a.tag)), text = tags.size === 1 && list[0].tag ? `\`<${list[0].tag}>\`: ${line}` : line[0].toUpperCase() + line.slice(1);
    if (!has(line)) ideas.push({ text, count: elements(list) });
  }
  const groups = [];
  for (const a of asks.filter(a => !told.has(a) && words(a.note).includes(' '))) {
    const g = groups.find(g => sizes(g[0].note) === sizes(a.note) && D.jaccard(words(g[0].note), words(a.note)) >= 0.6);
    if (g) g.push(a); else groups.push([a]);
  }
  for (const g of groups) if (elements(g) >= REPEAT && !g.some(a => has(a.note))) ideas.push({ text: g.at(-1).note.replace(/\s+/g, ' ').slice(0, 400), count: elements(g) });
  return ideas.sort((a, b) => b.count - a.count).slice(0, 2);
}

function hexLum(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length < 7) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) return null;
  const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.7152 * 0 + 0.0722 * f(b);
}

function buildSuggestions({ name = 'page.html', width = 1100, lint = false, lintList = [], pages = [], ledger = [], unrequested = [], stay = false, watch = false, ideas = [] } = {}) {
  const out = [];
  const seen = new Set();
  const push = (id, title, sub, cmd = '', priority = 50) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, title, sub, cmd, priority });
  };

  // 1. Broken KEEP invariants always surface first.
  const broken = (ledger || []).filter(o => o.keepBroken);
  if (broken.length) {
    push('broken-keep', `Fix ${broken.length} broken Keep ${broken.length === 1 ? 'area' : 'areas'} first`,
      'A locked region changed visually or in copy since last round. Restore it before new tweaks.', '', 100);
  }

  // The reviewer asked for the same thing on several elements: offer it as a rule. `rule` is the text the button saves.
  ideas.forEach((r, i) => push('rule-' + i, r.text, `You asked for this on ${r.count} elements. As a rule, the agent reads it in every round.`, '', 95 - i));
  out.forEach(s => { const r = s.id.startsWith('rule-') && ideas[+s.id.slice(5)]; if (r) s.rule = r.text; });

  // 2. Summarize actionable lint clusters.
  const byRule = {};
  for (const f of lintList || []) byRule[f.rule] = (byRule[f.rule] || 0) + 1;
  if (byRule.contrast) {
    push('lint-contrast', `Raise contrast on ${byRule.contrast} text ${byRule.contrast === 1 ? 'node' : 'nodes'}`,
      'Click any Checks tag on the page to convert it directly into a pre-filled Fix pin.', '', 92);
  }
  if (byRule.overflow) {
    push('lint-overflow', `Fix sideways overflow at ${width}px`,
      `${byRule.overflow} element${byRule.overflow === 1 ? '' : 's'} extend past the viewport edge.`, '', 90);
  }
  if (byRule['missing-alt']) {
    push('lint-alt', `Label ${byRule['missing-alt']} unlabeled ${byRule['missing-alt'] === 1 ? 'control or image' : 'controls/images'}`,
      'Add alt text on images and aria-label on icon-only buttons for accessibility.', '', 85);
  }
  if (byRule['tap-target']) {
    push('lint-tap', `Enlarge ${byRule['tap-target']} tiny click/tap ${byRule['tap-target'] === 1 ? 'target' : 'targets'}`,
      'Interactive controls under 32px (40px on mobile) cause mis-taps.', '', 82);
  }
  if (byRule['text-clip']) {
    push('lint-clip', `Unclip ${byRule['text-clip']} truncated text ${byRule['text-clip'] === 1 ? 'block' : 'blocks'}`,
      'Text exceeds its container width while overflow is hidden.', '', 80);
  }
  if (byRule['type-bloat']) {
    push('lint-type', 'Tighten the type scale',
      'More than 6 distinct font sizes appear on one screen. Group headings and labels into fewer steps.', '', 74);
  }

  // 3. Unrequested drift alert.
  if ((unrequested || []).length >= 3) {
    push('drift-cluster', `Look over ${unrequested.length} changes outside the pins`,
      'Press D to mark them. Click a tag to ask for one to be put back.', '', 78);
  }

  // 4. Smart dark-canvas detection -> suggest Studio Paper contrast frame.
  const boxes = (pages || []).flatMap(p => p.boxes || []).slice(0, 40);
  const lums = boxes.map(b => hexLum(b.css?.bg)).filter(v => v !== null);
  if (lums.length >= 4) {
    const darkCount = lums.filter(v => v < 0.16).length;
    if (darkCount / lums.length > 0.65) {
      push('dark-page-skin', 'Reviewing a dark interface',
        'Press T to try Studio Paper so dark edges separate clearly from the desk.', '', 64);
    }
  }

  // 5. High-leverage CLI workflows.
  if (/\.html?$/i.test(name) && !lint) {
    push('cli-lint', 'Enable 10-rule automatic UI checks',
      'Catch contrast, tap targets, missing alt, heading skips, text clipping, and overflow.', `node pin.js ${name} --lint`, 60);
  }
  if (width > 500 && /\.html?$/i.test(name)) {
    push('cli-mobile', 'Audit mobile layout at 390px',
      'Check tap targets, spacing, and horizontal overflow at phone width.', `node pin.js ${name} --mobile --lint`, 55);
  }
  if (!watch && /\.html?$/i.test(name)) {
    push('cli-watch', 'Auto-reload on every file save',
      'Keep one warm browser tab that re-captures in ~250ms whenever the agent edits the file.', `node pin.js ${name} --watch --lint`, 52);
  }

  return out.sort((a, b) => b.priority - a.priority).slice(0, 6);
}

module.exports = { buildSuggestions, ruleIdeas, hexLum };
