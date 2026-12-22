#!/usr/bin/env node
// nailr <file | http://localhost url | --paste | -> : review it with pins, save notes an agent can read.
// This file is the CLI, the local server and the round lifecycle. The engine lives in lib/ and never touches ui.html.
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os');
const crypto = require('crypto'), { execFileSync, spawnSync } = require('child_process');
const { openUrl, readClipboardText, readClipboardPng, boostProcess } = require('./lib/platform');
const D = require('./lib/diff'), F = require('./lib/format'), C = require('./lib/capture'), S = require('./lib/suggest'), CFG = require('./lib/config'), A = require('./lib/agent'), SH = require('./lib/share'), X = require('./lib/facts'), MK = require('./lib/mark'), P = require('./lib/paths'), R = require('./lib/rules'), K = require('./lib/check'), M = require('./lib/motion'), { decodePng } = require('./lib/png');

const USAGE = `usage: nailr <what | check | doctor | init | tui | mcp> [--wait] [--stay] [--watch] [--json] [--no-open] [--mobile | --width=390] [--lint] [--live [--fresh-profile]]
  what: a file (html, md, txt, code, csv, json, pdf, docx, rtf, png, jpg, webp, gif, svg),
        a local address (http://localhost:3000/page),
        --paste (text or picture on the clipboard), or - (text piped in)
  check [what] [--save] [--base=https://preview.example] [--strict]: measure the approved Keep pins and "Done when" targets again, for CI.
        --save writes them to nailr.checks.json. Without <what>, every page in that file. Exit 0: all hold, 1: something broke, 2: could not check
  doctor: check Node, Chromium browser, skins, macros, config, and optional helpers
  init: scaffold a nailr.config.json in the current directory for custom skins, lint rules, macros, and plugins
  tui [what] [--spec]: open the 60fps @json-render/tui terminal mission control (or print its JSON spec)
  mcp: run as an MCP server on stdin/stdout, so a coding agent drives the review loop with tools (pin_open, pin_notes, pin_notify, pin_ask, pin_reload)
  --wait: exit once the pins are sent and print them, so the agent that started this gets them back
  --stay: keep the local server alive after Send with a warm browser so the agent can push live progress and hot-reload Round N+1
  --watch: imply --stay and auto-recapture whenever the reviewed file changes on disk
  --json: print machine-readable JSON output (works with doctor, --wait, --notify, --reload)
  --notify <what> "<status>": push live agent progress [--phase=reading|editing|checking|done] [--pin=N] [--file=name:+N:-M] [--suggest="..."]
  --ask <what> "<question>": ask the reviewer in the open --stay tab and print the answer [--pin=N] [--choice="..." up to 4] [--timeout=600]
  --reload <what>: re-capture <what> and hot-reload the next round in the open --stay tab
  --plugins: run the JS lint plugins named in a repo nailr.config.json (never loaded without it; ~/.nailr/config.json plugins always run)
  --lint: flag contrast, broken images, fallback fonts, pill overload, overflow, tap targets, missing alt, heading skips, text clipping, and type bloat
  --live: open a real Chrome window (logins stick); browse to the state you mean, then press Snap
  --fresh-profile: with --live, use a throwaway Chrome profile instead of ~/.nailr/chrome`;
const args = process.argv.slice(2), has = f => args.includes(f);
let target = args.find(a => a === '-' || !a.startsWith('--'));
const jsonOut = has('--json'), paste = has('--paste'), live = has('--live'), freshProfile = has('--fresh-profile');
const notifyMode = has('--notify'), reloadMode = has('--reload'), askMode = has('--ask');
const skinFlag = (args.find(a => a.startsWith('--skin=')) || '').slice(7);
if (has('--help') || (!target && !paste)) { console.log(USAGE); process.exit(has('--help') ? 0 : 1); }
const checkMode = target === 'check', fail = m => { console.error(checkMode ? K.out(C.redact(m, 2000), 2000) : m); process.exit(checkMode ? 2 : 1); };   // in CI a message can name a page from a repo file
boostProcess();
// The started agent may run pin.js only as --notify and --ask (lib/agent.js). Those only talk to an open --stay session, so
// with them no subcommand and no --reload may run: `mcp` and `--reload` lead to a capture, and a capture loads config plugins.
// A flag that only starts like one of them (--notifyX, --ask=...) fails too, so a looser rule match cannot reach a capture.
if (args.some(a => /^--(notify|ask)/.test(a) && a !== '--notify' && a !== '--ask') || ((notifyMode || askMode) && (reloadMode || ['init', 'tui', 'mcp', 'doctor', 'check'].includes(target)))) fail('--notify and --ask only talk to an open --stay session: nailr --notify <file|address> "<step>". They do not run with a subcommand or --reload.');

// Subcommand: `nailr init` -> scaffold nailr.config.json
if (target === 'init') {
  const res = CFG.initConfig(process.cwd());
  if (jsonOut) console.log(JSON.stringify(res, null, 2));
  else if (res.created) console.log(`Created ${res.path}\nEdit skins, lintRules, macros, or add custom JS lint plugins.`);
  else console.log(`Already exists: ${res.path}`);
  process.exit(0);
}

// Subcommand: `nailr tui [file] [--spec]` -> 60fps @json-render/tui terminal companion
if (target === 'tui') {
  const tuiTarget = args.filter(a => !a.startsWith('--'))[1] || '';
  import('./lib/tui.mjs')
    .then(m => m.launchTui(tuiTarget, { specOnly: has('--spec') || jsonOut }))
    .catch(e => fail('TUI failed (requires Node >= 24 and @json-render/tui): ' + e.message));
  return;
}

// Subcommand: `nailr mcp` -> MCP server on stdin/stdout (lib/mcp.js). It starts and talks to --stay sessions like the bridge flags do.
if (target === 'mcp') { require('./lib/mcp').serve({ pinJs: __filename }); return; }

// Subcommand: `nailr doctor [--json]`
if (target === 'doctor') {
  const home = P.homeDir();
  const cfg = CFG.loadConfig(process.cwd());
  const skinList = [...new Set([path.join(home, 'skins'), path.join(__dirname, 'skins')].flatMap(d => {
    try { return fs.readdirSync(d).filter(f => /^[a-z0-9-]+\.css$/.test(f)).map(f => f.slice(0, -4)); } catch { return []; }
  }))].sort();
  const browser = C.detectBrowser();
  const py = C.pdfPython(__dirname);
  // npx and global installs put dependencies beside the package, not inside it, so look where Node would.
  const hasTui = (require.resolve.paths('@json-render/tui') || []).some(d => fs.existsSync(path.join(d, '@json-render', 'tui', 'package.json')));
  const report = {
    ok: !!browser.exists,
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    browser,
    config: cfg._sources,
    plugins: cfg.plugins,
    skins: skinList,
    macros: fs.existsSync(path.join(home, 'macros.json')) ? path.join(home, 'macros.json') : path.join(__dirname, 'macros.json'),
    pdfHelper: fs.existsSync(py),
    tui: hasTui,
  };
  if (jsonOut) console.log(JSON.stringify(report, null, 2));
  else {
    const art = MK.banner(MK.wantBanner(process.stdout, jsonOut)); if (art) console.log(art + '\n');
    console.log(`Nailr doctor`);
    console.log(`  node      ${report.node} (${report.platform})`);
    console.log(`  browser   ${browser.exists ? `${browser.source} (${browser.path})` : 'not found (install Chrome/Edge/Brave or set PIN_CHROME_PATH)'}`);
    console.log(`  config    ${report.config.length ? report.config.join(', ') : 'defaults (run `nailr init` to create nailr.config.json)'}`);
    console.log(`  skins     ${skinList.join(', ') || 'none'}`);
    console.log(`  plugins   ${report.plugins.length ? report.plugins.join(', ') : 'none'}${cfg._blockedPlugins.length ? ` (${cfg._blockedPlugins.length} in nailr.config.json run only with --plugins)` : ''}`);
    console.log(`  macros    ${report.macros}`);
    console.log(`  pdf       ${report.pdfHelper ? 'pypdfium2 ready' : 'optional (not set up; opening a PDF prints the one-line setup)'}`);
    console.log(`  tui       ${report.tui ? '@json-render/tui ready (`nailr tui`)' : 'optional (not installed)'}`);
  }
  process.exit(0);
}

// Subcommand: `nailr check [what]`. With no page it runs itself once for each page in nailr.checks.json, one after the other.
// An address in the file is only a path: the host comes from --base, so a file in a repo cannot send the browser anywhere.
let checkEntry = null;
if (checkMode) {
  const baseUrl = (args.find(a => a.startsWith('--base=')) || '').slice(7), save = has('--save'); let book;
  try { book = K.load(process.cwd()); } catch (e) { fail(e.message); }
  if (baseUrl) { let b; try { b = new URL(baseUrl); } catch { /* said below */ }
    if (!b || !/^https?:$/.test(b.protocol) || b.pathname !== '/' || b.search) fail('--base takes the start of an http or https address, with no path: --base=https://preview.example'); }
  const no = ['--reload', '--live', '--paste'].find(has); if (no) fail(`nailr check does not take ${no}.`);
  if (args.filter(a => !a.startsWith('--')).length > 2) fail('nailr check takes one page, or none for every page in the file.');
  const at = key => (K.isPath(key) ? baseUrl && new URL(baseUrl).origin + key : './' + key);   // './': a file name never reads as a flag or an address
  target = args.filter(a => !a.startsWith('--'))[1];
  if (!target) {
    const keys = Object.keys(book.pages);
    if (save) fail('Say which page to save: nailr check <what> --save');
    if (!keys.length) fail(`Nothing to check: no pages in ${K.FILE}. Save some with: nailr check <what> --save`);
    if (keys.some(k => !at(k))) fail('These pages were saved from an address. Say where they run now: --base=https://preview.example');
    let worst = 0; const pagesOut = [];
    for (const k of keys) {
      const run = spawnSync(process.execPath, [__filename, 'check', at(k), ...args.filter(a => a.startsWith('--') && !a.startsWith('--base='))], { encoding: 'utf8', stdio: ['ignore', jsonOut ? 'pipe' : 'inherit', 'inherit'], maxBuffer: 64e6 });
      worst = Math.max(worst, run.status ?? 2);
      if (jsonOut) try { pagesOut.push(...JSON.parse(run.stdout).pages); } catch { pagesOut.push({ page: k, ok: false, error: 'could not check' }); }
    }
    process.stdout.write(jsonOut ? K.json({ ok: !worst, pages: pagesOut }) + '\n' : '', () => process.exit(worst));
    return;   // the last line leaves first: a pipe holds only 64 KB
  }
  const key = K.keyOf(target, process.cwd());
  if (!key) fail('Run nailr check from a folder above the file, so its path in the checks file is the same for everyone.');
  if (!K.okKey(key, process.cwd())) fail(`nailr check cannot name this page in its file: ${key}. Rename the file.`);
  checkEntry = { key, book, save, old: book.pages[key] || null };
  if (!save && !checkEntry.old) fail(`No saved pins for ${key} in ${K.FILE}. Save it with: nailr check ${/^https?:/i.test(target) ? '<address>' : target} --save`);
}

const cfgStartDir = (!paste && target && target !== '-' && !/^https?:\/\//.test(target) && fs.existsSync(path.resolve(target)))
  ? path.dirname(path.resolve(target))
  : process.cwd();
const cfg = CFG.loadConfig(cfgStartDir, { trustDirPlugins: has('--plugins') });
if (cfg._blockedPlugins.length && !notifyMode && !askMode && !reloadMode) console.error(`Skipped ${cfg._blockedPlugins.length} JS plugin(s) from nailr.config.json. A repo config can come from anyone: add --plugins to run them.`);
const wait = has('--wait');
const watch = has('--watch') || !!cfg.watch;
const stay = !checkMode && (has('--stay') || watch || !!cfg.stay);
const lint = has('--lint') || (has('--no-lint') ? false : !!cfg.lint);
const checkWidth = +checkEntry?.old?.width >= 200 && +checkEntry.old.width <= 5000 ? Math.round(+checkEntry.old.width) : 0;   // from a repo file, so only a real width
const asked = has('--mobile') ? 390 : +(args.find(a => a.startsWith('--width=')) || '').slice(8) || checkWidth || (+cfg.width || 0);
const defaultSkin = skinFlag || cfg.skin || '';

// Lightweight bridge CLI: --notify, --ask or --reload talks to an open --stay session over localhost.
if (notifyMode || reloadMode || askMode) {
  const isU = /^https?:\/\//.test(target), f = isU ? null : path.resolve(target);
  const bDir = f ? path.dirname(f) : process.cwd();
  const bName = (f ? path.basename(f) : target.replace(/^https?:\/\//, '')).replace(/[^\w.-]/g, '_');
  const bFile = path.join(P.storeDir(bDir), bName + '.bridge.json');
  let br; try { br = JSON.parse(fs.readFileSync(bFile, 'utf8')); } catch { fail('No live --stay session found at ' + bFile); }
  const postBridge = (endpoint, payload) => new Promise((ok, no) => {
    const data = JSON.stringify(payload || {});
    const req = http.request({ host: '127.0.0.1', port: br.port, path: `${endpoint}?t=${br.token}`, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, res => {
      let out = ''; res.on('data', c => out += c); res.on('end', () => res.statusCode < 300 ? ok(out) : no(new Error(out || 'HTTP ' + res.statusCode)));
    });
    req.on('error', no); req.write(data); req.end();
  });
  (async () => {
    if (reloadMode) { console.log(await postBridge('/reload', {})); return; }
    const pos = args.filter(a => !a.startsWith('--'));
    const pin = parseInt((args.find(a => a.startsWith('--pin=')) || '').slice(6), 10) || undefined;   // the pin this step works on: the tab lights it
    if (askMode) {   // the request stays open until the reviewer answers in the tab, or the time runs out
      if (!pos[1]) fail('--ask needs a question: nailr --ask <file> "question" [--pin=N] [--choice="..."]');
      const secs = +(args.find(a => a.startsWith('--timeout=')) || '').slice(10) || 600;
      const out = JSON.parse(await postBridge('/ask', { text: pos[1], pin, timeout: secs, choices: args.filter(a => a.startsWith('--choice=')).map(a => a.slice(9)) }));
      console.log(jsonOut ? JSON.stringify(out) : out.answer || 'No answer from the reviewer. Use your best judgement and say what you chose in replies.json.');
      return;
    }
    const step = pos[1] || 'Working on your notes';
    const phase = (args.find(a => a.startsWith('--phase=')) || '').slice(8) || 'editing';
    const suggest = args.filter(a => a.startsWith('--suggest=')).map(a => a.slice(10)).filter(Boolean);
    const files = args.filter(a => a.startsWith('--file=')).map(a => {
      const [name, add = '', del = ''] = a.slice(7).split(':');
      return { name, add: add ? +add.replace(/^\+/, '') : 0, del: del ? +del.replace(/^-/, '') : 0 };
    }).filter(f => f.name);
    const out = await postBridge('/agent', { step, phase, pin, suggest: suggest.length ? suggest : undefined, files: files.length ? files : undefined });
    console.log(jsonOut ? out : 'Notified live tab: ' + step);
  })().catch(e => fail('Bridge failed: ' + e.message));
  return;
}

// Clipboard or piped text becomes a real file, so the agent can open what was reviewed.
if (paste || target === '-') {
  const text = paste ? readClipboardText() : fs.readFileSync(0, 'utf8');
  if (!paste && !text.trim()) fail('Nothing to review: the text piped in was empty.');
  const dir = path.join(P.homeDir(), 'pasted'), stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(dir, { recursive: true });
  if (text.trim()) fs.writeFileSync(target = path.join(dir, `pasted-${stamp}.md`), text);
  else if (!readClipboardPng(target = path.join(dir, `pasted-${stamp}.png`))) fail('Nothing to review: no text and no picture on the clipboard.');
}

const isUrl = /^https?:\/\//.test(target);
const file = isUrl ? null : path.resolve(target);
if (file && !fs.existsSync(file)) fail('No such file: ' + file);
if (file && fs.statSync(file).isDirectory()) fail('That is a folder. Give one file.');
const ext = file ? path.extname(file).toLowerCase() : '';
if (live && !isUrl && !['.html', '.htm'].includes(ext)) fail('--live works with an address (http://localhost:3000) or an .html file.');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-'));
if (checkMode) process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif' };
const WORD = ['.docx', '.doc', '.rtf', '.odt'], MD = ['.md', '.markdown', '.mdx'], TABLE = { '.csv': ',', '.tsv': '\t' };
const NEEDS_PDF = ['.pptx', '.ppt', '.key', '.xlsx', '.xls', '.numbers', '.pages'];
if (NEEDS_PDF.includes(ext)) fail(`Can't open ${ext} files directly. Export it to PDF and pin the PDF.`);
if (WORD.includes(ext) && process.platform !== 'darwin') fail(`Can't open ${ext} files on this system. Export it to PDF and pin the PDF.`);
if (file && !IMAGES[ext] && ext !== '.pdf' && !WORD.includes(ext) && fs.readFileSync(file).subarray(0, 8000).includes(0)) fail(`Can't read ${ext || 'that'} file: it isn't text, a picture or a PDF.`);

const srcLines = file && !IMAGES[ext] && ext !== '.pdf' && !WORD.includes(ext) ? fs.readFileSync(file, 'utf8').split('\n') : [];
const lineMapped = srcLines.length && !['.html', '.htm'].includes(ext);   // boxes carry their own source line
const width = asked || (lineMapped || WORD.includes(ext) ? 820 : 1100);   // documents get a reading width, pages a desktop one

function rows(src, sep) {
  const out = []; let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c !== '"') cell += c; else if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

// Markdown, text, code and tables are laid out as a plain document. data-line ties each block to its source line.
function docHtml() {
  const src = srcLines.join('\n'); let body;
  if (MD.includes(ext)) {
    const { marked } = require('marked');
    const tokens = marked.lexer(src); let line = 1;
    body = tokens.map(t => {
      const at = line, one = [t]; one.links = tokens.links; line += (t.raw.match(/\n/g) || []).length;
      return t.type === 'space' ? '' : `<div data-line="${at}" data-span="${line - at + 1}">${marked.parser(one)}</div>`;
    }).join('');
  } else if (TABLE[ext]) {
    const [head = [], ...rest] = rows(src, TABLE[ext]), tr = (r, tag, n) => `<tr data-line="${n}">${r.map(c => `<${tag}>${esc(c)}</${tag}>`).join('')}</tr>`;
    body = `<table><thead>${tr(head, 'th', 1)}</thead><tbody>${rest.map((r, i) => tr(r, 'td', i + 2)).join('')}</tbody></table>`;
  } else body = `<div class="code">${srcLines.map((l, i) => `<div data-line="${i + 1}">${esc(l) || ' '}</div>`).join('')}</div>`;
  const css = `body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:2.5rem;background:#fff;color:#16181d;overflow-wrap:anywhere}
h1,h2,h3{line-height:1.25;margin:1.6em 0 .5em}img{max-width:100%}a{color:#1d4ed8}
blockquote{margin:1em 0;padding-left:1em;border-left:3px solid #d5d9e2;color:#4a5060}
code,.code{font:14px/1.6 ui-monospace,Menlo,monospace}pre{background:#f3f4f7;padding:1rem;border-radius:6px;white-space:pre-wrap}
.code{white-space:pre-wrap;counter-reset:n}.code div{counter-increment:n;padding-left:3.5rem;position:relative}
.code div::before{content:counter(n);position:absolute;left:0;width:2.75rem;text-align:right;color:#8a90a0}
table{border-collapse:collapse;font-size:15px}td,th{padding:.35rem .75rem;text-align:left;border-bottom:1px solid #e3e6ec;vertical-align:top}th{border-bottom-color:#9aa1b0}`;
  // <base> keeps pictures and links that sit beside the file working.
  fs.writeFileSync(`${tmp}/doc.html`, `<!doctype html><meta charset=utf-8><base href="file://${encodeURI(path.dirname(file))}/"><style>${css}</style>${body}`);
  return `file://${tmp}/doc.html`;
}

// Every kind of input becomes { pages, route, lint, timing }. See lib/capture.js for the page shape.
const browserPool = (stay && !live) ? C.createBrowserPool() : null;
// USE in the tab works on an address or an .html file: those run as a live app in our own browser.
const canUse = isUrl || ['.html', '.htm'].includes(ext);
async function render(given) {
  if (IMAGES[ext]) return { pages: [{ type: IMAGES[ext], data: fs.readFileSync(file), boxes: [] }] };
  if (ext === '.pdf') return { pages: C.renderPdf(file, tmp, __dirname) };
  let url = target;
  if (file && WORD.includes(ext)) { execFileSync('textutil', ['-convert', 'html', '-output', `${tmp}/doc.html`, file]); url = `file://${tmp}/doc.html`; }
  else if (file) {
    if (lineMapped) { srcLines.length = 0; srcLines.push(...fs.readFileSync(file, 'utf8').split('\n')); }
    url = ['.html', '.htm'].includes(ext) ? 'file://' + file : docHtml();
  }
  let out;
  if (given) out = given;                                                 // the USE page, read as it is now
  else if (live) {
    (jsonOut ? console.error : console.log)('A Chrome window is open. Go to the exact state you want reviewed, then press "Snap for Nailr" (or Ctrl+Shift+S).');
    out = await C.captureLive({ url, width: asked || undefined, lint, lintRules: cfg.lintRules, freshProfile });
  } else {
    // The pool is asked inside capture, so a browser that never starts falls under the same time limit.
    out = await C.capture({ url, width, lint, lintRules: cfg.lintRules, browser: browserPool ? Object.assign(() => browserPool.get(), { warm: browserPool.isWarm, reset: browserPool.reset }) : undefined });
  }
  if (cfg.plugins?.length) {
    const extra = CFG.runPlugins(cfg.plugins, { pages: out.pages, route: out.route, target: file || target, width });
    out.lint = [...(out.lint || []), ...extra];
  }
  return out;
}

// Source line for a box: exact for text and tables, searched inside its block for Markdown, searched everywhere for HTML.
const strip = s => s.replace(/<[^>]+>/g, '').replace(/[*_`#>[\]()|~\\]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const stripped = srcLines.map(strip);
function lineOf(b) {
  if (!srcLines.length || (lineMapped && !b.line)) return 0;
  if (lineMapped && b.span <= 1) return b.line;
  const from = lineMapped ? b.line - 1 : 0, to = lineMapped ? from + b.span : stripped.length, want = strip(b.text);
  for (const n of [40, 16]) { const key = want.slice(0, n); if (key.length < 4) break; for (let i = from; i < to; i++) if (stripped[i]?.includes(key)) return i + 1; }
  return lineMapped ? b.line : 0;
}

const base = file ? path.dirname(file) : process.cwd();
const name = (file ? path.basename(file) : target.replace(/^https?:\/\//, '')).replace(/[^\w.-]/g, '_');
// Pins of the round just sent, until the next round loads. They are never a draft: the tab still shows them after Send,
// so a new pin dropped then would bring them back. A new round clears this, so the same pin dropped again is kept.
let sent = { pins: new Set(), overall: '' };
const pinKey = p => JSON.stringify([p.page, p.kind, p.note, p.x, p.y]);
const store = P.storeDir(base), draftFile = path.join(store, name + '.draft.json'), reviewFile = path.join(store, name + '.review.html'), refsDir = path.join(store, name + '.refs');
const bridgeFile = path.join(store, name + '.bridge.json'), contextFile = path.join(store, name + '.context.md');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const rounds = () => (fs.existsSync(store) ? fs.readdirSync(store) : []).filter(d => d.startsWith(name + '-') && /^\d{4}-\d\d-\d\dT/.test(d.slice(name.length + 1))).sort();
const sh = v => `'${v.replace(/'/g, `'\\''`)}'`;
const again = stay
  ? `node ${sh(path.join(__dirname, 'pin.js'))} --reload ${sh(file || target)}`
  : `node ${sh(path.join(__dirname, 'pin.js'))} ${sh(file || target)}${asked ? ' --width=' + asked : ''}${live ? ' --live' : ''}${lint ? ' --lint' : ''} --wait`;
const png = s => Buffer.from(String(s).replace(/^data:image\/png;base64,/, ''), 'base64');
const isPng = b => b.length > 8 && b.readUInt32BE(0) === 0x89504e47;
const SAFE = /^[\w.-]+\.png$/;

// Skins and `/` macros: the user's ~/.nailr copies win over the built-in ones.
const home = P.homeDir();
const prefsFile = process.env.PIN_PREFS || path.join(home, 'prefs.json'), rulesFile = path.join(process.cwd(), 'DESIGN.md');
const savedFile = process.env.PIN_SAVED_RULES || path.join(home, 'saved-rules.json');   // tests point it elsewhere: a throwaway HOME stops Chrome on Windows
const sentFile = path.join(path.dirname(savedFile), 'sent-rounds.json');
// The rules in the file, and how many of them the reviewer saved through Nailr: only those open more room for the agent.
const rulesNow = (list = F.readRules(rulesFile)) => ({ path: path.relative(process.cwd(), rulesFile), list, saved: R.savedCount(savedFile, rulesFile, list) });
const readPrefs = () => readJson(prefsFile) || {};
const writePrefs = patch => {
  const next = { ...readPrefs(), ...patch };
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(prefsFile, JSON.stringify(next, null, 2));
  return next;
};
const readContextItems = () => {
  try {
    return fs.readFileSync(contextFile, 'utf8').split('\n').map(l => l.replace(/^\d+\.\s*/, '').trim()).filter(l => l && !l.startsWith('#'));
  } catch { return []; }
};
const skinDirs = [path.join(home, 'skins'), path.join(__dirname, 'skins')];
const skins = () => [...new Set(skinDirs.flatMap(d => { try { return fs.readdirSync(d).filter(f => /^[a-z0-9-]+\.css$/.test(f)).map(f => f.slice(0, -4)); } catch { return []; } }))].sort();
const macros = () => {
  const base = readJson(path.join(home, 'macros.json')) || readJson(path.join(__dirname, 'macros.json')) || [];
  const saved = Array.isArray(readPrefs().macros) ? readPrefs().macros : [];
  const extra = [...(cfg.macros || []), ...saved];
  if (!extra.length) return base;
  const seen = new Set(base.map(m => m.text || m.key));
  return [...base, ...extra.filter(m => !seen.has(m.text || m.key))];
};

(async () => {
  let pages = [], route = '', lintList = [], hash = '', timing = null, decoded = new Map(), runtime = [], view = null, status = 0;
  let all = [], lastR = null, lastDir = null, ledger = [], last = null, replyWarning = '', unrequested = [], hasOldPages = false, history = [];
  let agentState = { step: '', phase: 'idle', suggest: [], steps: [], files: [] };
  const sseClients = new Set();
  let moves = { moves: [], skipped: 0 }, tuned = [];   // USE: the moves seen in the live app, and the ones the reviewer tuned into a pin
  const motionSeen = new Map();                        // last-round pins about a move, by id: how that move played when the reviewer set it off again
  const broadcast = ev => {
    const msg = `data: ${JSON.stringify(ev)}\n\n`;
    for (const c of sseClients) try { c.write(msg); } catch { sseClients.delete(c); }
  };
  // A comment line every 15s: a dead stream fails the write and closes, so /bye does not wait on it forever.
  setInterval(() => { for (const c of sseClients) try { c.write(': ping\n\n'); } catch { sseClients.delete(c); } }, 15000).unref();

  const pixAt = (i, rect) => { if (!decoded.has(i)) decoded.set(i, pages[i]?.type === 'image/png' ? decodePng(pages[i].data) : null); return D.pixOf(decoded.get(i), rect); };
  const elementOf = p => { const b = D.primaryBox(pages[p.page]?.boxes || [], p); return b?.tag ? { tag: b.tag, cls: b.cls, attrs: b.attrs, component: b.component || '', css: b.css, tokens: b.tokens } : null; };
  const oldPage = i => lastDir && [`page-${i + 1}.png`, `marked-page-${i + 1}.png`].map(f => path.join(lastDir, f)).find(f => fs.existsSync(f));
  const labelOf = o => (o.originRound === lastR?.round ? String(o.origN) : `round ${o.originRound} pin ${o.origN}`);
  const r4 = v => +(+v).toFixed(4);
  // Review queue evidence for one result: the patch it judged in the old picture and in the new one, and the element's
  // style and text then and now. The old crop exists only for pins of the last round (its picture is the old page).
  const evidence = p => {
    const pg = pages[p.page], now = pg && D.primaryBox(pg.boxes, p), rect = r => r && { x: r4(r.x), y: r4(r.y), w: r4(r.w), h: r4(r.h) };
    const own = p.originRound === lastR?.round && p.was && hasOldPages;
    const oldBoxes = own ? (lastR.boxes || []).filter(b => b.page === p.was.page) : [];
    const ev = {
      was: own ? { page: p.was.page, ...rect(D.pinRect(oldBoxes, p.was, D.pageAspect(pg))) } : null,
      now: pg ? { page: p.page, ...rect(D.pinRect(pg.boxes, p, D.pageAspect(pg))) } : null,
      cssWas: p.element?.css || null, cssNow: now?.css || null,
      textWas: String(p.anchor?.text ?? '').slice(0, 600), textNow: String(now?.text ?? '').slice(0, 600),
    };
    return { ...ev, motionNow: motionSeen.get(p.id), facts: X.facts(ev), claims: X.check(p.changes, { ...ev, textNow: now ? ev.textNow : undefined }), want: p.kind === 'fix' ? [...X.measure(p.want, { cssNow: now?.css || null }), ...(p.motion ? M.motionRows(p.motion, motionSeen.get(p.id)) : [])] : [] };
  };

  async function loadState(given) {
    const res = await render(given);
    pages = res.pages; route = res.route || ''; lintList = res.lint || []; timing = res.timing || null;
    runtime = res.runtime || []; view = res.view || null; status = res.status || 0;   // what went wrong while the page loaded or was used, and the state it was seen in
    hash = D.roundHash(pages);
    decoded = new Map();
    all = rounds().map(d => ({ d, j: readJson(path.join(store, d, 'pins.json')) })).filter(r => r.j?.pins).map(r => ({ ...r.j, src: r.d }));
    lastR = all.at(-1); lastDir = lastR && path.join(store, lastR.src);
    ledger = []; last = null; replyWarning = ''; unrequested = [];
    let replySuggest = [];
    if (lastR) {
      const replies = readJson(lastDir + '/replies.json') || {};
      const own = new Set(lastR.pins.map(p => p.id || `r${lastR.round}-p${p.n}`));
      replyWarning = F.validateReplies(lastR.pins, lastDir + '/replies.json', lastR.overall);
      ledger = D.buildLedger(all, pages, pixAt).map(p => ({ ...p, reply: own.has(p.id) ? X.replyText(replies[p.origN]) : String(p.reply || ''), detail: own.has(p.id) ? X.replyDetail(replies[p.origN]) : String(p.detail || ''), changes: own.has(p.id) ? X.replyChanges(replies[p.origN]) : null }));
      last = { pins: ledger, overall: lastR.overall || '', overallReply: X.replyText(replies.overall), changed: lastR.hash !== hash };
      unrequested = D.unrequestedChanges(lastR.boxes, pages, ledger.filter(p => own.has(p.id)));
      if (Array.isArray(replies.suggest)) replySuggest = replies.suggest.map(String).filter(Boolean);
    }
    hasOldPages = pages.some((_, i) => oldPage(i));
    history = all.map(r => {
      const rep = readJson(path.join(store, r.src, 'replies.json')) || {};
      const counts = { fix: 0, ask: 0, keep: 0 };
      const items = (r.pins || []).map(p => {
        if (counts[p.kind] != null) counts[p.kind]++;
        return { n: p.n, kind: p.kind, note: p.note || '', reply: X.replyText(rep[p.n]), element: p.element?.tag || '' };
      });
      return { round: r.round, at: r.at || '', overall: r.overall || '', overallReply: String(rep.overall ?? ''), counts, pins: items };
    });
    agentState = { step: '', phase: 'idle', suggest: replySuggest, steps: [], files: [] };
  }
  await loadState();

  // `nailr check`: the page is read, so save or measure the approved pins and stop. No server, no tab.
  if (checkMode) {
    const { key, book, save, old } = checkEntry, done = code => { process.stdout.write('', () => process.exit(code)); };   // after the last line has left, which on Windows is later
    if (status >= 400) return fail(`The page answered ${status}, so there is nothing to measure.`);
    if (checkWidth && width !== checkWidth) return fail(`These pins were saved at ${checkWidth}px. Leave the width out, or remove the page from ${K.FILE} to start again at ${width}px.`);
    if (save) {
      // Pins of a round at another width were approved on another layout.
      const rounds = all.map(r => (r.width && r.width !== width ? { ...r, pins: [] } : r)), skipped = all.find(r => r.width && r.width !== width && r.pins.length);
      if (skipped) console.error(`Pins from rounds at ${skipped.width}px are left out: this page is saved at ${width}px.`);
      const { entry, saved, refused } = K.entryOf({ old, rounds, pages, pixAt, width, platform: process.platform });
      if (!entry.pins.length && !old) { console.error(`Nothing to save for ${K.out(key)}: no Keep pin and no "Done when" target holds on this page.${refused.length ? '\n' + K.report(key, refused) : ''}`); return done(2); }
      if (entry.pins.length) book.pages[key] = entry; else delete book.pages[key];
      K.store(process.cwd(), book);
      if (jsonOut) console.log(K.json({ page: key, saved, total: entry.pins.length, refused: refused.map(K.publicRow) }));
      else console.log(`Saved ${saved} for ${K.out(key)} in ${K.FILE}. Commit that file.${K.isPath(key) && /[\w-]{20,}/.test(key) ? ' The address in it has a long random part: make sure that it is not a secret link.' : ''}${refused.length ? `\nNot saved, because they do not hold now:\n${K.report(key, refused)}` : ''}`);
      return done(0);
    }
    const list = K.runEntry(old, pages, pixAt, process.platform), t = K.tally(list), ok = list.length > 0 && !t.bad && !(has('--strict') && t.look);
    if (jsonOut) console.log(K.json({ ok, pages: [{ page: key, ok, results: list.map(K.publicRow) }] }));
    else console.log(list.length ? K.report(key, list) : `No pin that nailr can read for ${K.out(key)} in ${K.FILE}.`);
    return done(ok ? 0 : list.length ? 1 : 2);
  }

  // Rule ideas look at the last 40 rounds of every page in this store that the reviewer sent: a wish that repeats across pages is the one worth a rule.
  // An idea is an extra, so nothing in the store may stop /info or /save.
  const ruleIdeas = () => {
    const at = d => d.slice(-24), dirs = (fs.existsSync(store) ? fs.readdirSync(store) : []).filter(d => /-\d{4}-\d\d-\d\dT[\dZ-]+$/.test(d)).sort((a, b) => (at(a) < at(b) ? -1 : 1)).slice(-40);
    const text = d => { try { return fs.readFileSync(path.join(store, d, 'pins.json'), 'utf8'); } catch { return ''; } };
    try { return S.ruleIdeas(R.sentRounds(sentFile, dirs.map(text)), rulesNow().list, macros().map(m => m.text)); } catch { return []; }
  };
  const suggest = () => S.buildSuggestions({ name: file ? path.basename(file) : target, width, lint, lintList, pages, ledger, unrequested, stay, watch, ideas: ruleIdeas() });
  const info = () => {
    const d = readJson(draftFile), draft = d && { ...d, pins: d.hash === hash ? d.pins : D.carry(d.pins, pages), moved: d.hash !== hash };
    const prefs = readPrefs(), agent = A.clean(prefs.agent);
    return {
      // The agent panel: what is installed, the saved choice, the exact command, and the reviewer's rules file.
      agent: { ...agent, chosen: !!readPrefs().agent, found: A.found(), can: stay, preview: A.preview(agent), efforts: Object.fromEntries(Object.entries(A.HARNESS).map(([k, h]) => [k, h.efforts])) },
      rules: rulesNow(),
      lastRoom: lastR?.room || 0,     // the room last round was sent with (0: a round from before rooms)
      name: file ? path.basename(file) : target, wait, stay, watch, lint, width, live, canUse: canUse && !live, route, round: rounds().length + 1,
      pages: pages.map(p => ({ w: p.w || 0, joined: !!p.joined, boxes: p.boxes.map(b => [...[b.x, b.y, b.w, b.h].map(r4), b.tag || '']) })),
      draft, last: last && { ...last, pins: last.pins.map(({ pix, anchor, was, ...p }) => ({ ...p, ev: evidence({ ...p, anchor, was }) })) }, history,
      unrequested, lint: lintList.map(l => ({ ...l, x: r4(l.x), y: r4(l.y), w: r4(l.w), h: r4(l.h) })), suggestions: suggest(), replyWarning,
      skins: skins(), defaultSkin: defaultSkin || prefs.skin || '', queuedContext: readContextItems(), macros: macros(), hasOldPages, agentState, timing,
    };
  };

  // A save that fails leaves no round folder, so it does not use up a round number.
  function save(d) {
    const round = rounds().length + 1, stamp = new Date().toISOString().replace(/[:.]/g, '-'), dir = path.join(store, `${name}-${stamp}`);
    fs.mkdirSync(dir, { recursive: true });
    try { return writeRound(d, round, dir); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  }
  function writeRound({ pins, marked: sheets = [], overall = '', checked = {} }, round, dir) {
    sheets.forEach((s, i) => s && fs.writeFileSync(`${dir}/marked-page-${i + 1}.png`, png(s)));
    pages.forEach((pg, i) => pg.type === 'image/png' && fs.writeFileSync(`${dir}/page-${i + 1}.png`, pg.data));   // unmarked, for next round's wipe
    const part = ext === '.pdf' || pages.length === 1 ? 'page' : 'part';
    const blocks = pins.map((p, i) => {
      const n = i + 1, all = pages[p.page].boxes, boxes = D.under(all, p), old = p.from && ledger.find(o => o.n === p.from);
      // A pin dropped on empty space still says what it is next to.
      const mid = b => Math.hypot(b.x + b.w / 2 - p.x - p.w / 2, b.y + b.h / 2 - p.y - p.h / 2), near = !boxes.length && all.length ? [all.reduce((a, c) => (mid(c) < mid(a) ? c : a))] : [];
      const lines = [...boxes, ...near].map(lineOf).filter(Boolean), from = Math.min(...lines), to = Math.max(...lines);
      fs.writeFileSync(`${dir}/pin-${n}.png`, png(p.crop));
      let ref = null;
      if (p.ref && SAFE.test(p.ref) && fs.existsSync(path.join(refsDir, p.ref))) { ref = `pin-${n}-ref.png`; fs.copyFileSync(path.join(refsDir, p.ref), path.join(dir, ref)); }
      const extraTargets = (p.extra || []).map(ex => {
        const ep = { page: p.page, x: ex.x, y: ex.y, w: ex.w || 0, h: ex.h || 0 };
        return {
          element: elementOf(ep),
          under: D.under(all, ep),
          position: `${ep.w ? 'area' : 'point'} at ${Math.round(ep.x * 100)}% across, ${Math.round(ep.y * 100)}% down`,
        };
      });
      return {
        n, kind: p.kind, note: p.note, want: p.kind === 'fix' ? X.cleanWant(p.want) : [], motion: p.kind === 'fix' ? M.cleanMotion(p.motion) : null, ref, element: elementOf(p), route, view: F.viewLine(view), extraTargets,
        followUp: old && { label: labelOf(old), note: old.note, reply: old.reply },
        source: lines.length ? `${from === to ? `line ${from}` : `lines ${from} to ${to}`} of ${path.basename(file)}` : '',
        under: boxes, near,
        position: `${pages.length > 1 ? `${part} ${p.page + 1} of ${pages.length}, ` : ''}${p.w ? 'area' : 'point'} at ${Math.round(p.x * 100)}% across, ${Math.round(p.y * 100)}% down`,
        picture: `pin-${n}.png (whole ${part}: marked-page-${p.page + 1}.png)`,
      };
    });
    const carried = D.settleLedger(ledger, checked, pins, pages);
    const ok = new Set(checked.ok || []), re = new Set(pins.map(p => p.from).filter(Boolean)), pick = f => ledger.filter(f).map(labelOf);
    const ctxItems = readContextItems();
    // Runtime errors go in a file of their own, with a two-line pointer in notes.md. A clean page writes neither.
    if (runtime.length) fs.writeFileSync(`${dir}/runtime.json`, JSON.stringify({ target: file || target, route, round, events: runtime }, null, 2));
    const md = F.formatNotesMd({
      runtime, runtimePath: path.join(dir, 'runtime.json'),
      ask: stay && A.runner(__filename, home) ? `node ${A.runner(__filename, home)} --ask ${A.sh(file || target)} "<question>" --pin=<n> --choice="<option>"` : '',   // same text as the started agent's permission rule
      rulesPath: rulesFile, rulesCount: rulesNow().list.length, rulesSaved: rulesNow().saved,
      title: file || target, round, overall, pins: blocks, again, repliesPath: path.join(dir, 'replies.json'),
      contextPath: stay ? contextFile : (ctxItems.length ? contextFile : ''),
      contextNote: ctxItems.length ? ctxItems.map((x, i) => `${i + 1}. ${x}`).join('\n') : '',
      ledger: ledger.length && { count: ledger.length, accepted: pick(o => ok.has(o.n) && !re.has(o.n)), followed: pick(o => re.has(o.n)), unchecked: pick(o => !ok.has(o.n) && !re.has(o.n)) },
      keeps: ledger.filter(o => o.kind === 'keep' && carried.find(c => c.id === o.id)?.status === 'locked').map(o => ({ label: labelOf(o), note: o.note, element: o.element, broken: o.keepBroken })),
    });
    fs.writeFileSync(`${dir}/notes.md`, md);
    const record = JSON.stringify({
      schema: 2, round, target: file || target, route, live, width, hash, overall,
      room: F.freedom(rulesNow().saved).level,     // the agent's room when these notes were sent: rules saved later do not change how this round is read
      boxes: D.boxesForRound(pages),
      pins: pins.map((p, i) => ({
        n: i + 1, id: `r${round}-p${i + 1}`, originRound: round, page: p.page, kind: p.kind, status: p.kind === 'keep' ? 'locked' : 'open', note: p.note, auto: p.auto && p.auto === p.note ? true : undefined,
        ref: blocks[i].ref, from: p.from || null, x: p.x, y: p.y, w: p.w, h: p.h, extra: p.extra?.length ? p.extra : undefined, want: blocks[i].want.length ? blocks[i].want : undefined, motion: blocks[i].motion || undefined,
        pix: pixAt(p.page, D.pinRect(pages[p.page].boxes, p, D.pageAspect(pages[p.page]))), element: blocks[i].element, anchor: D.anchorOf(pages, p),
      })),
      carried,
    });
    fs.writeFileSync(`${dir}/pins.json`, record); R.markSent(sentFile, record);
    fs.rmSync(draftFile, { force: true });
    sent = { pins: new Set(pins.map(pinKey)), overall };
    return { out: path.join(dir, 'notes.md'), md };
  }

  // Load the next round into the open tab. Used by --reload and when a started agent exits.
  async function reloadRound() { endAsk('', 'timeout'); motionSeen.clear(); await loadState(); saved = false; sentNotes = ''; sent = { pins: new Set(), overall: '' }; broadcast({ type: 'reload', round: rounds().length + 1 }); }
  // "Start the agent on Send": run the chosen harness on this round's notes. Only with --stay, only from the allowlist in lib/agent.js.
  // `Start` in the tab (POST /start) runs it once on notes that were already sent, with the switch left as it is.
  let agentChild = null, sentNotes = '';
  function startAgent(notes, a = A.clean(readPrefs().agent)) {
    if (!stay || !a.auto || !A.found()[a.harness] || agentChild) return false;
    const label = A.HARNESS[a.harness].label, logFile = path.join(store, name + '.agent.log');
    const say = (step, phase, failed = false) => { agentState = { ...agentState, step, phase, failed, steps: [...(agentState.steps || []).map(s => ({ ...s, done: true })), { text: step, phase, done: phase === 'done', pin: 0 }].slice(-8) }; broadcast({ type: 'agent', agentState }); };
    const runJs = A.runner(__filename, home);
    if (!runJs) { say(`${label} was not started: the paths to pin.js, to ${home} and to the temp folder all have a space or a shell character`, 'done', true); return false; }
    agentChild = A.start(a, { notes, pinJs: runJs, target: file || target, cwd: process.cwd(), logFile, onExit: async (code, err) => {
      agentChild = null;
      if (code === 0) { try { await reloadRound(); } catch (e) { say(`Reload failed: ${e.message}`, 'done'); } }
      else say(err ? `${label} did not start: ${err.code || err.message}` : `${label} stopped with exit ${code}. Log: ${path.relative(process.cwd(), logFile)}`, 'done', true);
    } });
    if (agentChild) say(`${label} started`, 'reading');
    return !!agentChild;
  }

  // One open question from the agent (`--ask`). Its HTTP reply is held until the reviewer answers in the tab.
  let asking = null;
  const pushStep = (text, phase, pin, more) => { agentState = { ...agentState, ...more, failed: false, step: text, phase, pin, steps: [...(agentState.steps || []).map(s => ({ ...s, done: true })), { text, phase, done: false, pin }].slice(-8) }; broadcast({ type: 'agent', agentState }); };
  function endAsk(answer, how) {
    if (!asking) return;
    const a = asking; asking = null; clearTimeout(a.timer);
    if (how !== 'gone') a.reply({ answer, timedOut: how === 'timeout' });
    pushStep(answer ? `Answer: ${answer}`.slice(0, 140) : how === 'gone' ? 'The agent stopped asking' : 'No answer. The agent goes on', 'editing', a.pin, { ask: null });
  }

  // The review file: every saved round, then the page as it is now with last round's pins and their results.
  // The tab sends the result words it shows. lib/share.js keeps only the known words.
  async function writeReview(d) {
    if (!all.length) throw new Error('Nothing to share yet. Send a round first.');
    const pics = d.pictures !== false, bufs = [], keep = [], url = (buf, cache) => (bufs.push(buf), keep.push(cache || ''), bufs.length - 1), two = n => String(n).padStart(2, '0');
    const views = all.map(r => {
      const dir = path.join(store, r.src), rep = readJson(dir + '/replies.json') || {}, n = fs.readdirSync(dir).filter(f => /^page-\d+\.png$/.test(f)).length;
      return { label: 'R' + r.round, title: 'Round ' + r.round, at: r.src.slice(name.length + 1, name.length + 17).replace('T', ' ').replace(/-(\d\d)$/, ':$1'), overall: r.overall || '', overallReply: X.replyText(rep.overall),
        pages: Array.from({ length: n }, (_, i) => (pics ? url(fs.readFileSync(`${dir}/page-${i + 1}.png`), `${dir}/page-${i + 1}.webp`) : '')),
        pins: r.pins.map(p => ({ label: two(p.n), kind: p.kind, note: p.note, reply: X.replyText(rep[p.n]), detail: X.replyDetail(rep[p.n]), page: p.page, x: p.x, y: p.y, w: p.w, h: p.h })) };
    });
    if (ledger.length) views.push({ label: 'NOW', title: `Round ${all.length + 1}, not sent yet`, at: '', overall: '', overallReply: '',
      pages: pages.map(pg => (pics && pg.type === 'image/png' ? url(pg.data) : '')),
      pins: ledger.map(o => ({ label: `R${o.originRound}·${o.origN}`, kind: o.kind, note: o.note, reply: o.reply, detail: o.detail, result: d.results !== false && d.results ? d.results[o.n] : '', ev: evidence(o), page: o.page, ...D.pinRect(pages[o.page]?.boxes, o, D.pageAspect(pages[o.page])) })) });
    // Pictures go in as WebP when a browser is at hand (the warm one with --stay), else as the PNG they were taken as.
    // A sent round never changes, so its WebP is saved next to its PNG and the next Share reuses it.
    const enc = keep.map(f => { try { return f && fs.existsSync(f) ? 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64') : ''; } catch { return ''; } });
    const todo = bufs.map((_, i) => i).filter(i => !enc[i]);
    if (todo.length) {
      // A browser that never answers must not hold Share: after PIN_SHARE_MS the pictures go in as PNG.
      const start = browserPool ? browserPool.get() : C.launchBrowser({ headless: true });
      const work = start.then(b => C.toWebp(b, todo.map(i => bufs[i]))).catch(() => null);
      let timer;
      const made = await Promise.race([work, new Promise(r => { timer = setTimeout(r, +process.env.PIN_SHARE_MS || 30000, 'late'); })]);
      clearTimeout(timer);
      if (made === 'late') browserPool?.reset();
      else if (made) todo.forEach((i, k) => { enc[i] = made[k]; if (made[k] && keep[i]) try { fs.writeFileSync(keep[i], Buffer.from(made[k].slice(made[k].indexOf(',') + 1), 'base64')); } catch {} });
      if (!browserPool) work.finally(() => start.then(b => b.close()).catch(() => {}));   // closed even when it starts late
    }
    const pic = i => enc[i] || 'data:image/png;base64,' + bufs[i].toString('base64');
    for (const v of views) v.pages = v.pages.map(i => (i === '' ? '' : pic(i)));
    const font = f => { try { return fs.readFileSync(path.join(__dirname, 'fonts', f)).toString('base64'); } catch { return ''; } };
    const html = SH.reviewHtml({ name: file ? path.basename(file) : target, made: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', views, rules: d.rules ? F.readRules(rulesFile) : [],
      fonts: { sans: font('hubot-sans-latin-var.woff2'), mono: font('geist-mono-latin-var.woff2') } });
    fs.mkdirSync(store, { recursive: true }); fs.writeFileSync(reviewFile, html);
    const rel = path.relative(process.cwd(), reviewFile);
    return { path: rel.startsWith('..') ? reviewFile : rel, bytes: Buffer.byteLength(html), rounds: all.length, pins: all.reduce((a, r) => a + r.pins.length, 0) };
  }

  // Taste Compiler: a last-round pin (by ledger n) or a pin on this page becomes one rule line.
  function rule(d) {
    const o = d.n && ledger.find(p => p.n === +d.n);
    const p = !o && d.pin && Number.isInteger(d.pin.page) && pages[d.pin.page] ? d.pin : null;
    if (!o && !p) throw new Error('rule needs n (a last-round pin) or pin {page, x, y, w, h, kind, note}');
    const el = o ? o.element : elementOf(p);
    const r = { kind: d.kind || (o || p).kind, note: d.note ?? (o || p).note, component: el?.component, element: el, css: el?.css,
      source: o ? path.relative(process.cwd(), path.join(store, o.src, `pin-${o.origN}.png`)) : '' };
    const where = d.target === 'design' ? rulesFile : path.join(store, 'suggested-rules.md');
    const res = F.appendDesignRule(where, r);
    if (where === rulesFile) R.markRules(savedFile, rulesFile, { add: res.line.slice(2) });
    return { ...res, saved: rulesNow().saved, path: path.relative(process.cwd(), res.path) };
  }

  // The live app reports a move. When it is one a last-round pin asked for, that pin is measured now: a picture cannot show motion.
  function onMoves(d) {
    const lost = d?.fresh ? tuned.length : 0; if (lost) tuned = [];     // another document: the elements they were about went with it
    moves = { moves: Array.isArray(d?.moves) ? d.moves.slice(0, 12).filter(m => m && Number.isFinite(m.id)) : [], skipped: +d?.skipped || 0 };
    const hits = [];
    for (const o of ledger) {
      const seen = o.kind === 'fix' && o.motion && moves.moves.find(m => M.sameMove(o.motion, m)); if (!seen) continue;
      const now = { dur: seen.dur, dist: seen.dist, ease: seen.ease }; if (JSON.stringify(motionSeen.get(o.id)) === JSON.stringify(now)) continue;
      motionSeen.set(o.id, now); const rows = M.motionRows(o.motion, now), miss = rows.find(r => r.ok === false);
      hits.push({ label: `R${o.originRound}·${o.origN}`, ok: !miss && rows.every(r => r.ok), say: (miss || rows[0]) && `${(miss || rows[0]).prop} ${(miss || rows[0]).seen || 'not measured'}`, goal: miss?.value || '' });
    }
    broadcast({ type: 'moves', ...moves, hits, fresh: !!d?.fresh, lost });
  }
  // Tuned moves become pins on the page USE just read: each on its element, or where that element was when it was tuned.
  // A move that already has an unsent pin gets the new numbers, not a second pin.
  function placeTuned(list) {
    const d = readJson(draftFile) || { hash, pins: [], overall: '', ghosts: {} }, G = D.geom(pages);
    const add = list.map(({ at, motion }) => {
      const i = Math.max(0, G.findLastIndex(g => at.y + at.h / 2 >= g.top)), g = G[i], x = D.clamp(at.x / g.W), y = D.clamp((at.y - g.top) / g.H);
      const p = { page: i, kind: 'fix', note: M.motionNote(motion), x: r4(x), y: r4(y), w: r4(Math.min(at.w / g.W, 1 - x)), h: r4(Math.min(at.h / g.H, 1 - y)), ref: null, motion };
      return { ...p, auto: p.note, anchor: D.anchorOf(pages, p) };
    });
    fs.mkdirSync(store, { recursive: true }); fs.writeFileSync(draftFile, JSON.stringify({ ...d, pins: [...d.pins.filter(p => !(p.motion && list.some(t => M.sameMove(t.motion, p.motion)))), ...add] }));
  }

  const token = crypto.randomBytes(16).toString('hex');
  let closing, saved = false;
  let use = null, useQ = Promise.resolve(), useBrowser = null;     // the USE page, its input queue, and a browser of its own when there is no pool
  const server = http.createServer((req, res) => {
    const port = server.address().port;
    const u = new URL(req.url, 'http://x');
    const file404 = () => { res.writeHead(404); res.end(); };
    if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    // Fonts and skins are public files, and CSS can't send the token.
    const font = u.pathname.match(/^\/fonts\/([a-z0-9-]+\.woff2)$/);
    if (font && fs.existsSync(path.join(__dirname, 'fonts', font[1]))) { res.writeHead(200, { 'content-type': 'font/woff2' }); return res.end(fs.readFileSync(path.join(__dirname, 'fonts', font[1]))); }
    const skin = u.pathname.match(/^\/skins\/([a-z0-9-]+)\.css$/);
    if (skin) { const f = skinDirs.map(d => path.join(d, skin[1] + '.css')).find(f => fs.existsSync(f)); if (!f) return file404(); res.writeHead(200, { 'content-type': 'text/css; charset=utf-8' }); return res.end(fs.readFileSync(f)); }
    if (req.headers.host !== `127.0.0.1:${port}` || u.searchParams.get('t') !== token) { res.writeHead(403); return res.end('forbidden'); }
    clearTimeout(closing);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    const body = then => { const chunks = []; let size = 0; req.on('data', c => { size += c.length; if (size > 120e6) req.destroy(); else chunks.push(c); }); req.on('end', () => { const fail = e => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(e.message); }; try { then(JSON.parse(Buffer.concat(chunks)))?.catch?.(fail); } catch (e) { fail(e); } }); };
    const m = u.pathname.match(/^\/page\/(\d+)$/), oldPg = u.pathname.match(/^\/old-page\/(\d+)$/), old = u.pathname.match(/^\/old\/(\d+)$/), ref = u.pathname.match(/^\/ref\/([^/]+)$/);
    if (u.pathname === '/') return send('text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, 'ui.html')));
    if (u.pathname === '/info') return send('application/json', JSON.stringify(info()));
    if (u.pathname === '/events' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'hello', stay, agentState })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (m && pages[m[1]]) return send(pages[m[1]].type, pages[m[1]].data);
    if (oldPg) { const f = oldPage(+oldPg[1]); return f ? send('image/png', fs.readFileSync(f)) : file404(); }
    if (old && req.method === 'GET') {   // last round's close-up, for the before/after view
      const o = ledger.find(p => p.n === +old[1]), f = o && all.some(r => r.src === o.src) && path.join(store, o.src, `pin-${o.origN}.png`);
      return f && fs.existsSync(f) ? send('image/png', fs.readFileSync(f)) : file404();
    }
    if (ref && req.method === 'GET') {
      const f = SAFE.test(ref[1]) && [refsDir, lastDir].filter(Boolean).map(d => path.join(d, ref[1])).find(f => fs.existsSync(f));
      return f ? send('image/png', fs.readFileSync(f)) : file404();
    }
    if (u.pathname === '/review' && req.method === 'GET') return fs.existsSync(reviewFile) ? send('text/html; charset=utf-8', fs.readFileSync(reviewFile)) : file404();
    if (req.method !== 'POST') return file404();
    // The tab closed. If it doesn't come back (a reload does), stop, so a waiting agent isn't left hanging.
    // A tab says goodbye when it closes. Stop only when no other tab is still open: each open tab holds an events stream.
    // Under --stay the agent still needs this server (--notify, --ask, --reload), so a closed tab does not end it.
    if (u.pathname === '/bye' && stay) return send('text/plain', '');
    if (u.pathname === '/bye') { closing = setTimeout(() => { if (sseClients.size) return; if (!saved) console.log('The reviewer closed the page without sending pins. Nothing new to act on.'); process.exit(0); }, +process.env.PIN_BYE_MS || 4000); return send('text/plain', ''); }
    if (u.pathname === '/draft') return body(d => {
      // Pins that were just sent are not a draft. Without this, touching the page after Send brings them back as new pins next round.
      d = { ...d, pins: (d.pins || []).filter(p => !sent.pins.has(pinKey(p))), overall: d.overall === sent.overall ? '' : d.overall };
      if (d.pins.length || d.overall || Object.keys(d.ghosts || {}).length) { fs.mkdirSync(store, { recursive: true }); fs.writeFileSync(draftFile, JSON.stringify({ hash, ...d, pins: d.pins.map(p => ({ ...p, anchor: D.anchorOf(pages, p) })) })); }
      else fs.rmSync(draftFile, { force: true });
      send('application/json', '{}');
    });
    // A pasted reference picture is uploaded once and named by its content; drafts then refer to it by name.
    if (u.pathname === '/ref') return body(d => {
      const buf = png(d.data || '');
      if (!isPng(buf) || buf.length > 20e6) { res.writeHead(400); return res.end('needs a PNG under 20 MB'); }
      const f = `ref-${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12)}.png`;
      fs.mkdirSync(refsDir, { recursive: true });
      if (!fs.existsSync(path.join(refsDir, f))) fs.writeFileSync(path.join(refsDir, f), buf);
      send('application/json', JSON.stringify({ file: f }));
    });
    if (u.pathname === '/rule') return body(d => send('application/json', JSON.stringify(rule(d))));
    if (u.pathname === '/agent') return body(d => {
      const stepText = String(d.step ?? agentState.step ?? '').slice(0, 140), pin = Math.max(0, Math.min(99, parseInt(d.pin, 10) || 0));
      const prevSteps = Array.isArray(agentState.steps) ? agentState.steps : [];
      const steps = stepText && prevSteps.at(-1)?.text !== stepText
        ? [...prevSteps.map(s => ({ ...s, done: true })), { text: stepText, phase: String(d.phase || 'editing'), done: d.phase === 'done', pin }]
        : prevSteps.map((s, i) => i === prevSteps.length - 1 && d.phase === 'done' ? { ...s, done: true } : s);
      const files = Array.isArray(d.files)
        ? d.files.slice(0, 8).map(f => ({
            name: String(f?.name || '').slice(0, 120),
            add: Math.max(0, parseInt(f?.add, 10) || 0),
            del: Math.max(0, parseInt(f?.del, 10) || 0),
          })).filter(f => f.name)
        : (agentState.files || []);
      agentState = {
        step: stepText,
        phase: asking ? 'asking' : String(d.phase || 'editing'), pin: asking ? asking.pin : pin, ask: agentState.ask || null,   // an open question stays open
        suggest: Array.isArray(d.suggest) ? d.suggest.map(String).filter(Boolean).slice(0, 6) : agentState.suggest,
        steps: steps.slice(-8),
        files,
      };
      broadcast({ type: 'agent', agentState });
      send('application/json', JSON.stringify({ ok: true, agentState }));
    });
    if (u.pathname === '/ask') return body(d => {
      const text = String(d.text || '').trim().slice(0, 240);
      if (!text) { res.writeHead(400); return res.end('--ask needs a question'); }
      if (asking) { res.writeHead(409); return res.end('The reviewer is still answering an earlier question.'); }
      const id = crypto.randomBytes(6).toString('hex'), pin = Math.max(0, Math.min(99, parseInt(d.pin, 10) || 0)), secs = Math.max(1, Math.min(3600, +d.timeout || 600));
      const choices = (Array.isArray(d.choices) ? d.choices : []).map(c => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 4);
      asking = { id, pin, reply: o => send('application/json', JSON.stringify(o)), timer: setTimeout(() => endAsk('', 'timeout'), secs * 1000) };
      res.on('close', () => { if (asking?.id === id) endAsk('', 'gone'); });   // the agent was stopped while it waited
      pushStep(`Asks: ${text}`.slice(0, 140), 'asking', pin, { ask: { id, text, pin, choices, at: Date.now() } });
    });
    if (u.pathname === '/answer') return body(d => {
      const text = String(d.text || '').trim().slice(0, 400);
      if (!asking || d.id !== asking.id || !text) { res.writeHead(409); return res.end('There is no open question.'); }
      endAsk(text); send('application/json', '{"ok":true}');
    });
    if (u.pathname === '/share') return body(async d => { try { send('application/json', JSON.stringify(await writeReview(d || {}))); } catch (e) { res.writeHead(500); res.end(e.message); } });
    if (u.pathname === '/prefs') return body(d => {
      const patch = {};
      if (typeof d.skin === 'string' && /^[a-z0-9-]+$/.test(d.skin)) patch.skin = d.skin;
      if (Array.isArray(d.macros)) patch.macros = d.macros.slice(0, 40).map(m => ({
        key: String(m?.key || '').slice(0, 24),
        label: String(m?.label || '').slice(0, 48),
        text: String(m?.text || '').slice(0, 240),
        kind: ['fix', 'ask', 'keep'].includes(m?.kind) ? m.kind : 'fix',
      })).filter(m => m.text);
      if (d.agent && typeof d.agent === 'object') patch.agent = A.clean({ ...readPrefs().agent, ...d.agent });
      const next = writePrefs(patch);
      const ag = A.clean(next.agent);
      send('application/json', JSON.stringify({ ok: true, prefs: next, agent: { ...ag, preview: A.preview(ag) } }));
    });
    if (u.pathname === '/rules') return body(d => {
      const op = d.add !== undefined ? { add: String(d.add) } : Number.isInteger(d.remove) ? { remove: d.remove, was: String(d.was ?? '') } : Number.isInteger(d.edit) ? { edit: d.edit, was: String(d.was ?? ''), text: String(d.text ?? '') } : null;
      const before = F.readRules(rulesFile), list = op ? F.editRules(rulesFile, op) : before;
      if (op) {
        // Record only what really changed: a stale tab's edit leaves the file alone, so it must not count either.
        const text = op.add ?? op.text, at = op.remove ?? op.edit, rule = text?.trim() ? F.ruleLine(text).slice(2) : undefined;
        const hit = op.add !== undefined || before[at] === op.was;
        if (hit) R.markRules(savedFile, rulesFile, { add: rule !== undefined && list.includes(rule) ? rule : undefined, drop: op.add === undefined && !list.includes(op.was) ? op.was : undefined });
      }
      send('application/json', JSON.stringify(rulesNow(list)));
    });
    if (u.pathname === '/context') return body(d => {
      const items = Array.isArray(d.items) ? d.items.map(s => String(s).trim()).filter(Boolean) : [];
      fs.mkdirSync(store, { recursive: true });
      if (items.length) fs.writeFileSync(contextFile, `# Extra context added while waiting\n\n${items.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n`);
      else fs.rmSync(contextFile, { force: true });
      send('application/json', JSON.stringify({ ok: true, count: items.length }));
    });
    // USE: the app runs in our own browser and streams to the tab as frames. Input comes back in order through
    // /use/input. Switching off reads the page as it is, and that becomes this round's page; unsent pins carry by anchor.
    if (u.pathname === '/use' && req.method === 'POST') return body(async d => {
      try {
        if (!canUse || live) { res.writeHead(400); return res.end('USE works with an address or an .html file.'); }
        if (d.on) {
          const h = Math.max(300, Math.min(2400, Math.round(+d.h) || 800));
          // The tab was loaded again while the app ran: the app goes on, and the tab gets the moves it has not heard of.
          if (use) try { await use.resize(h); await use.play(); } catch { use.close(); use = null; }
          if (!use) {
            tuned = []; moves = { moves: [], skipped: 0 };
            const b = browserPool ? await browserPool.get() : (useBrowser ||= await C.launchBrowser());
            use = await C.openUse({ url: isUrl ? target : 'file://' + file, width, height: h, browser: b,
              onFrame: (data, m) => broadcast({ type: 'frame', d: data, sy: Math.round(m.scrollOffsetY || 0) }), onMoves });
          }
          return send('application/json', JSON.stringify({ on: true, width, height: h, ...moves, tuned: tuned.map(t => t.id) }));
        }
        if (!use) return send('application/json', JSON.stringify({ on: false }));
        const was = use, mine = tuned; use = null;
        try {
          await was.stop(); await useQ;
          const read = await was.read({ lint, lintRules: cfg.lintRules });
          for (const t of mine) t.at = await was.spot(t.id) || t.at;      // after the read, which scrolls to the top: a fixed element moves with the window
          await loadState(read);
          if (mine.length) placeTuned(mine);
        } catch (e) { use = was; await was.play().catch(() => {}); throw e; }   // the app and the tuned moves stay, so PIN can be pressed again
        tuned = []; was.close();
        sentNotes = ''; broadcast({ type: 'reload', round: rounds().length + 1, snap: true });
        send('application/json', JSON.stringify({ on: false }));
      } catch (e) { res.writeHead(500); res.end(String(e.message || e).slice(0, 300)); }
    });
    // Motion tuning: the pictures of one move, then the pin the reviewer made from it. Both wait for the input sent before them.
    if (u.pathname === '/use/move' && req.method === 'POST') return body(async d => {
      const s = use, job = s ? useQ.then(() => s.shoot(+d.id)) : Promise.reject(new Error('The app is not running. Switch to USE first.'));
      if (s) useQ = job.catch(() => {});
      try { send('application/json', JSON.stringify(await job)); } catch (e) { res.writeHead(409); res.end(String(e.message || e).slice(0, 300)); }
    });
    if (u.pathname === '/use/tune' && req.method === 'POST') return body(async d => {
      const m = moves.moves.find(x => x.id === +d.id), motion = m && M.cleanMotion({ ...m, was: m, now: d.now }), at = motion && use && await use.spot(m.id);
      if (!at) { res.writeHead(409); return res.end(!m || !use ? 'That move is no longer in the list.' : motion ? `“${m.name}” is not on the page now. Bring it back in the app, then add the pin.` : 'Nothing is changed yet.'); }
      tuned = [...tuned.filter(t => t.id !== m.id), { id: m.id, at, motion }];
      send('application/json', JSON.stringify({ count: tuned.length }));
    });
    if (u.pathname === '/use/input' && req.method === 'POST') return body(d => {
      const s = use, evs = Array.isArray(d) ? d.slice(0, 200) : [];
      if (s) useQ = evs.reduce((p, e) => p.then(() => s.input(e)).catch(() => {}), useQ);
      send('application/json', JSON.stringify({ on: !!s }));
    });
    if (u.pathname === '/reload') return body(async () => {
      try {
        await reloadRound();
        // How the round landed, in the review queue's words, for the agent that asked (pin_reload, --reload --json).
        const landed = X.roundResults(ledger.map(o => { const ev = evidence(o); return { ...o, label: labelOf(o), claims: ev.claims, want: ev.want }; }), unrequested);
        send('application/json', JSON.stringify({ ok: true, round: rounds().length + 1, hash, timing, ...landed, room: { level: lastR?.room || F.freedom(rulesNow().saved).level }, replyWarning, runtime: F.runtimeSummary(runtime) }));
      } catch (e) { res.writeHead(500); res.end(e.message); }
    });
    if (u.pathname === '/start' && req.method === 'POST') return body(d => {
      const on = !!sentNotes && startAgent(sentNotes, A.clean({ ...readPrefs().agent, harness: d?.harness, auto: true }));
      send('application/json', JSON.stringify({ agent: on ? 'started' : 'none' }));
    });
    if (u.pathname === '/save') return body(d => {
      // An unknown kind would reach the agent as FIX and get changed. The tab only sends these three.
      const bad = (d.pins || []).find(p => !['fix', 'ask', 'keep'].includes(p?.kind));
      if (bad) { res.writeHead(400); return res.end(`Unknown pin kind "${String(bad?.kind).slice(0, 20)}". Use fix, ask or keep.`); }
      const lost = (d.pins || []).find(p => !Number.isInteger(p.page) || !pages[p.page]);
      if (lost) { res.writeHead(400); return res.end(`A pin is on page ${String(lost.page).slice(0, 10)}, but this target has ${pages.length}.`); }
      const { out, md } = save(d); saved = true; sentNotes = out;
      if (jsonOut) {
        console.log(JSON.stringify({
          path: out, round: rounds().length, hash, timing,
          pins: (d.pins || []).length,
          brokenKeeps: ledger.filter(o => o.keepBroken).length,
          lint: lintList.length, unrequested: unrequested.length,
        }));
      } else {
        console.log(wait ? `Saved ${out}\n\n${md}` : 'Saved ' + out);
      }
      send('application/json', JSON.stringify({ path: out, agent: startAgent(out) ? 'started' : 'none', suggestions: suggest() }));
      // Exit once the tab has the answer. Exiting on 'finish' alone can reset the socket on Windows before the reply is read,
      // and the tab then says the round was not sent. End the socket and exit when it closes, or after 1s.
      if (wait && !stay) res.on('finish', () => { const bye = () => process.exit(0); req.socket.once('close', bye); req.socket.end(); setTimeout(bye, 1000).unref(); });
    });
    file404();
  });
  let watcher = null, watchTimer = null, reloading = false, watchDirty = false;
  async function runWatchReload() {
    if (reloading) { watchDirty = true; return; }
    reloading = true;
    try {
      do {
        watchDirty = false;
        const prevHash = hash;
        agentState = { ...agentState, step: `File changed · re-capturing ${path.basename(file)}`, phase: 'checking' };
        broadcast({ type: 'agent', agentState });
        motionSeen.clear(); await loadState();
        if (hash !== prevHash || saved) {
          saved = false; sentNotes = ''; sent = { pins: new Set(), overall: '' };
          broadcast({ type: 'reload', round: rounds().length + 1 });
        }
      } while (watchDirty);
    } catch (e) { console.error('[watch] reload failed:', e.message); }
    finally { reloading = false; }
  }
  if (watch && file) {
    try {
      // Watch parent directory instead of file inode so atomic write-then-rename saves keep firing.
      const dirToWatch = path.dirname(file), baseName = path.basename(file);
      watcher = fs.watch(dirToWatch, (_ev, fn) => {
        if (fn && fn !== baseName) return;
        clearTimeout(watchTimer);
        watchTimer = setTimeout(runWatchReload, 300);
      });
    } catch (e) { console.error('[watch] unavailable:', e.message); }
  }
  const cleanBridge = () => {
    if (watcher) try { watcher.close(); } catch {}
    if (stay) try { fs.rmSync(bridgeFile, { force: true }); } catch {}
  };
  const shutdown = async () => { cleanBridge(); if (browserPool) await browserPool.close(); process.exit(0); };
  process.on('exit', () => { try { agentChild?.kill(); } catch {} });
  process.on('exit', cleanBridge); process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port, url = `http://127.0.0.1:${port}/?t=${token}`;
    if (stay) {
      fs.mkdirSync(store, { recursive: true });
      fs.writeFileSync(bridgeFile, JSON.stringify({ url, port, token, pid: process.pid, watch, target: file || target }, null, 2), { mode: 0o600 });
    }
    const logBanner = jsonOut ? console.error : console.log;
    const art = MK.banner(MK.wantBanner(process.stdout, jsonOut)); if (art) console.log(art + '\n');
    logBanner('Pin here: ' + url + (watch ? '\nWatching ' + path.basename(file) + ' for live reloads.' : '') + (wait && !stay ? '' : '\nCtrl+C when done.'));
    if (!has('--no-open')) openUrl(url);
  });
})().catch(e => fail('Could not open that: ' + (checkMode ? K.cutAddress(e.message) : e.message)));
