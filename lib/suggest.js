// Pure, deterministic suggestion engine: turns captured page metrics, lint findings, drift, and ledger state
// into tailored, high-signal recommendations for the reviewer and coding agent. No I/O, no browser.

function hexLum(hex) {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length < 7) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  if ([r, g, b].some(Number.isNaN)) return null;
  const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.7152 * 0 + 0.0722 * f(b);
}

function buildSuggestions({ name = 'page.html', width = 1100, lint = false, lintList = [], pages = [], ledger = [], unrequested = [], stay = false, watch = false } = {}) {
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
    push('drift-cluster', `Inspect ${unrequested.length} unrequested changes`,
      'Press D to highlight drifted elements and click any tag to pin a revert.', '', 78);
  }

  // 4. Smart dark-canvas detection -> suggest Studio Paper contrast frame.
  const boxes = (pages || []).flatMap(p => p.boxes || []).slice(0, 40);
  const lums = boxes.map(b => hexLum(b.css?.bg)).filter(v => v !== null);
  if (lums.length >= 4) {
    const darkCount = lums.filter(v => v < 0.16).length;
    if (darkCount / lums.length > 0.65) {
      push('dark-page-skin', 'Reviewing a dark interface',
        'Press T to try Studio Paper or Warm Vellum so dark edges separate clearly from the desk.', '', 64);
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

module.exports = { buildSuggestions, hexLum };
