// Nailr Terminal Mission Control powered by @json-render/tui + Vercel Labs tui.
// Launches a 60fps interactive TUI showing round history, pin status, broken Keeps, and live --stay bridge state.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { storeDir } = createRequire(import.meta.url)('./paths.js');

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
}

export function loadWorkspaceData(targetArg) {
  const cwd = process.cwd();
  const isUrl = targetArg && /^https?:\/\//.test(targetArg);
  const abs = targetArg && !isUrl ? path.resolve(targetArg) : null;
  const baseDir = abs ? path.dirname(abs) : cwd;
  const store = storeDir(baseDir);
  const filterName = targetArg ? (abs ? path.basename(abs) : targetArg.replace(/^https?:\/\//, '')).replace(/[^\w.-]/g, '_') : '';

  const ROUND_RE = /-\d{4}-\d\d-\d\dT[\d-]+Z$/;
  const dirs = fs.existsSync(store)
    ? fs.readdirSync(store).filter(d => {
        if (!ROUND_RE.test(d)) return false;
        return !filterName || d.startsWith(filterName + '-');
      }).sort()
    : [];

  const rounds = dirs.map(d => ({ dir: d, data: readJson(path.join(store, d, 'pins.json')), replies: readJson(path.join(store, d, 'replies.json')) || {} }))
    .filter(r => r.data?.pins);

  const latest = rounds.at(-1);
  const bridgeFiles = fs.existsSync(store)
    ? fs.readdirSync(store).filter(f => f.endsWith('.bridge.json') && (!filterName || f.startsWith(filterName + '.')))
    : [];
  const bridge = bridgeFiles.length ? readJson(path.join(store, bridgeFiles[0])) : null;

  const pins = latest ? (latest.data.pins || []).map(p => ({
    id: `R${latest.data.round}·${p.n}`,
    kind: (p.kind || 'fix').toUpperCase(),
    status: p.status || 'open',
    el: p.element?.tag ? `<${p.element.tag}>` : 'area',
    note: (p.note || '(no note)').slice(0, 64),
  })) : [];

  const carried = latest ? (latest.data.carried || []) : [];
  const counts = { fix: 0, ask: 0, keep: 0, accepted: 0, broken: 0 };
  for (const p of latest?.data?.pins || []) if (counts[p.kind] != null) counts[p.kind]++;
  for (const c of carried) {
    if (c.status === 'accepted') counts.accepted++;
    if (c.keepBroken) counts.broken++;
  }
  const trend = rounds.map(r => (r.data.pins || []).length);
  const totalTracked = pins.length + carried.length;
  const progress = totalTracked ? Math.min(1, (counts.accepted + counts.keep) / totalTracked) : 0;

  return {
    title: filterName || path.basename(baseDir),
    store,
    roundCount: rounds.length,
    latestRound: latest?.data?.round || 0,
    bridge,
    counts,
    trend: trend.length ? trend : [0],
    progress,
    pins,
  };
}

export function buildTuiSpec(data) {
  const rows = data.pins.length
    ? data.pins.map((p, i) => ({
        value: String(i),
        cells: [p.id, p.kind, p.el, p.note],
      }))
    : [{ value: 'empty', cells: ['—', 'IDLE', '—', 'No pins yet. Run `nailr <file> --watch --lint` to start.'] }];

  const bridgeLine = data.bridge
    ? `LIVE BRIDGE · ${data.bridge.url}${data.bridge.watch ? ' · watching file' : ''}`
    : `IDLE · ${data.roundCount} round${data.roundCount === 1 ? '' : 's'} in ${path.basename(data.store)}`;

  const summary = `Fix ${data.counts.fix}  ·  Explain ${data.counts.ask}  ·  Keep ${data.counts.keep}  ·  Accepted ${data.counts.accepted}${data.counts.broken ? `  ·  BROKEN KEEPS ${data.counts.broken}` : ''}`;

  return {
    root: 'root',
    elements: {
      root: {
        type: 'Stack',
        props: {
          direction: 'vertical',
          gap: 1,
          padding: 1,
          border: 'rounded',
          title: `Nailr · ${data.title} (R${data.latestRound || 1})`,
        },
        children: ['bridge', 'stats', 'meter', 'trend', 'table', 'footer'],
      },
      bridge: {
        type: 'Text',
        props: { content: bridgeLine, tone: data.bridge ? 'success' : 'muted', bold: !!data.bridge },
        children: [],
      },
      stats: {
        type: 'Text',
        props: { content: summary, tone: data.counts.broken ? 'danger' : 'default', bold: true },
        children: [],
      },
      meter: {
        type: 'Meter',
        props: {
          value: Math.round(data.progress * 100),
          label: `Review progress (${Math.round(data.progress * 100)}%)`,
          tone: data.counts.broken ? 'danger' : 'success',
        },
        children: [],
      },
      trend: {
        type: 'Sparkline',
        props: {
          values: data.trend,
          label: `Pins per round (${data.trend.join(', ')})`,
          tone: 'info',
        },
        children: [],
      },
      table: {
        type: 'Table',
        props: {
          label: 'Active pins',
          columns: [
            { title: 'Pin', width: 8 },
            { title: 'Kind', width: 9 },
            { title: 'Target', width: 12 },
            { title: 'Note' },
          ],
          rows,
        },
        children: [],
      },
      footer: {
        type: 'Stack',
        props: { direction: 'horizontal', gap: 2 },
        children: ['hint', 'quit'],
      },
      hint: {
        type: 'Text',
        props: { content: '↑/↓ navigate · Tab focus · Ctrl+C exit', tone: 'muted' },
        children: [],
      },
      quit: {
        type: 'Button',
        props: { label: 'Close', tone: 'primary' },
        on: { press: { action: 'exit', params: { code: 0 } } },
        children: [],
      },
    },
  };
}

export async function renderHeadless(targetArg, { width = 80, height = 24 } = {}) {
  const { createTestTui } = await import('@json-render/tui');
  const data = loadWorkspaceData(targetArg);
  const spec = buildTuiSpec(data);
  const app = createTestTui({ spec, width, height });
  const lines = Array.isArray(app.screen) ? app.screen : (app.agent().snapshot().screen || []);
  app.tui?.stop?.();
  return { data, spec, screen: lines.join('\n') };
}

export async function launchTui(targetArg, { specOnly = false } = {}) {
  const data = loadWorkspaceData(targetArg);
  const spec = buildTuiSpec(data);
  if (specOnly) {
    console.log(JSON.stringify(spec, null, 2));
    return;
  }
  const { runTui } = await import('@json-render/tui');
  const app = runTui({ spec });
  await app.done();
}
