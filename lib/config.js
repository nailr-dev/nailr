// Layered open-source configuration + custom JS lint plugin loader.
// Precedence: CLI flags > repo nailr.config.json > ~/.nailr/config.json > built-in defaults (old names still read, see lib/paths.js).
const fs = require('fs'), path = require('path'), os = require('os');
const P = require('./paths'), { configFile } = P;

const DEFAULTS = {
  skin: '',
  width: 0,
  lint: false,
  lintRules: { disable: [], only: [] },
  watch: false,
  stay: false,
  macros: [],
  plugins: [],
};

const readJsonSafe = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

function findProjectConfig(startDir) {
  let dir = path.resolve(startDir || process.cwd());
  for (let i = 0; i < 20; i++) {
    const candidate = configFile(dir);
    if (fs.existsSync(candidate)) return candidate;
    if (fs.existsSync(path.join(dir, '.git'))) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function loadConfig(startDir, { trustDirPlugins = false } = {}) {
  const homeDir = P.homeDir();
  const globalPath = path.join(homeDir, 'config.json');
  // Real paths, so one config reached by two spellings (macOS /var and /private/var) is one config.
  const real = f => f && fs.realpathSync(f);
  const cwdPath = real(findProjectConfig(process.cwd()));
  const projectPath = real(findProjectConfig(startDir));
  const g = readJsonSafe(globalPath) || {};
  const p = projectPath ? (readJsonSafe(projectPath) || {}) : {};
  const c = cwdPath && cwdPath !== projectPath ? (readJsonSafe(cwdPath) || {}) : {};

  // Security: a repo config is untrusted (a cloned repo can ship one), so its JS plugins load only with --plugins.
  // That covers the cwd config and the reviewed target's folder config alike. Only ~/.nailr/config.json is trusted.
  const repoPlugins = [[cwdPath, cwdPath === projectPath ? p : c], [projectPath !== cwdPath && projectPath, p]]
    .filter(([f, o]) => f && Array.isArray(o.plugins))
    .flatMap(([f, o]) => o.plugins.map(x => path.resolve(path.dirname(f), x)));
  const trustedPlugins = [
    ...(Array.isArray(g.plugins) ? g.plugins.map(x => path.resolve(homeDir, x)) : []),
    ...(trustDirPlugins ? repoPlugins : []),
  ];

  const merged = {
    ...DEFAULTS,
    ...g,
    ...c,
    ...p,
    lintRules: {
      disable: [...new Set([...(g.lintRules?.disable || []), ...(c.lintRules?.disable || []), ...(p.lintRules?.disable || [])])],
      only: (p.lintRules?.only?.length ? p.lintRules.only : c.lintRules?.only?.length ? c.lintRules.only : g.lintRules?.only) || [],
    },
    macros: [...(Array.isArray(g.macros) ? g.macros : []), ...(Array.isArray(c.macros) ? c.macros : []), ...(Array.isArray(p.macros) ? p.macros : [])],
    plugins: [...new Set(trustedPlugins)],
    _blockedPlugins: trustDirPlugins ? [] : [...new Set(repoPlugins)],
    _sources: [...new Set([fs.existsSync(globalPath) ? globalPath : null, cwdPath, projectPath].filter(Boolean))],
  };
  return merged;
}

// Run custom JS lint plugins safely. Each plugin exports { name, run({ pages, route, target, width }) } -> findings[].
function runPlugins(pluginPaths, ctx) {
  const findings = [];
  for (const p of pluginPaths || []) {
    try {
      delete require.cache[require.resolve(p)];
      const mod = require(p);
      const fn = typeof mod === 'function' ? mod : mod?.run;
      if (typeof fn !== 'function') continue;
      const res = fn(ctx);
      if (!Array.isArray(res)) continue;
      for (const f of res) {
        if (!f || typeof f !== 'object') continue;
        findings.push({
          page: Number.isInteger(f.page) ? f.page : 0,
          x: Math.max(0, Math.min(1, +f.x || 0)),
          y: Math.max(0, Math.min(1, +f.y || 0)),
          w: Math.max(0.01, Math.min(1, +f.w || 0.1)),
          h: Math.max(0.01, Math.min(1, +f.h || 0.04)),
          rule: String(f.rule || mod.name || 'plugin').slice(0, 32),
          detail: String(f.detail || 'Plugin check triggered').slice(0, 200),
          fix: String(f.fix || '').slice(0, 200),
        });
      }
    } catch (e) {
      console.error(`[plugin] ${path.basename(p)} failed: ${e.message}`);
    }
  }
  return findings;
}

const STARTER_CONFIG = {
  skin: 'default',
  width: 1100,
  lint: true,
  lintRules: { disable: [] },
  watch: false,
  macros: [
    { key: 'tighten', label: 'Tighten spacing', text: 'Tighten vertical spacing here so related items feel grouped.', kind: 'fix' },
    { key: 'contrast', label: 'Raise contrast', text: 'Darken this text so contrast passes 4.5:1 cleanly.', kind: 'fix' },
  ],
  plugins: [],
};

function initConfig(dir = process.cwd()) {
  const out = configFile(dir);
  if (fs.existsSync(out)) return { created: false, path: out };
  fs.writeFileSync(out, JSON.stringify(STARTER_CONFIG, null, 2) + '\n');
  return { created: true, path: out };
}

module.exports = { loadConfig, findProjectConfig, runPlugins, initConfig, DEFAULTS, STARTER_CONFIG };
