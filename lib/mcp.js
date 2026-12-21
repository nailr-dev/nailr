// `nailr mcp`: a Model Context Protocol server on stdin/stdout, so a coding agent (Claude Code, Cursor, Codex, ...) runs
// the review loop with five tools instead of shell flags. A thin adapter: every tool goes through the same bridge file
// (.nailr/<name>.bridge.json) and local routes as `nailr --notify`, `--ask` and `--reload`. No dependencies, no state.
const fs = require('fs'), path = require('path'), http = require('http');
const { storeDir } = require('./paths');
const { FREEDOM } = require('./format');
const { spawn } = require('child_process');

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];   // protocol versions this server speaks, newest first
const HOW = `Nailr is a visual review loop. The reviewer points at what to change on the rendered page; you get each note with its element, style, source line and any runtime errors.
1. pin_open the file or local address you changed. 2. pin_notes with wait_seconds to get the reviewer's pins. 3. Act on every pin by number; pin_notify as you go; pin_ask once when a wrong guess would waste the round. 4. Write replies.json at the path the notes give. 5. pin_reload to show the result and read how each pin measured.
Inside a .nailr folder (or an old .pins folder), write only replies.json.`;

const sleep = (ms, signal) => new Promise(done => { const t = setTimeout(done, ms); signal?.addEventListener('abort', () => { clearTimeout(t); done(); }, { once: true }); });
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// The same names as pin.js: a file's rounds live beside it, an address's in the folder the agent works in.
function where(target, cwd) {
  if (typeof target !== 'string' || !target.trim()) throw new Error('target is required: a file path, or a local address like http://localhost:3000/page');
  const isUrl = /^https?:\/\//.test(target), file = isUrl ? null : path.resolve(cwd, target);
  const store = storeDir(file ? path.dirname(file) : cwd), name = (file ? path.basename(file) : target.replace(/^https?:\/\//, '')).replace(/[^\w.-]/g, '_');
  return { file, arg: file || target, store, name, bridge: path.join(store, name + '.bridge.json') };
}
function call(br, method, route, body, { ms = 15000, signal } = {}) {
  return new Promise((ok, no) => {
    const data = method === 'POST' ? JSON.stringify(body || {}) : null;
    const req = http.request({ host: '127.0.0.1', port: br.port, path: `${route}?t=${br.token}`, method, headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {} }, res => {
      let out = ''; res.setEncoding('utf8'); res.on('data', c => { out += c; }); res.on('end', () => (res.statusCode < 300 ? ok(out) : no(new Error(out || 'HTTP ' + res.statusCode))));
    });
    req.setTimeout(ms, () => req.destroy(new Error('The Nailr session did not answer in time.')));
    signal?.addEventListener('abort', () => req.destroy(new Error('Cancelled.')), { once: true });
    req.on('error', no); if (data) req.write(data); req.end();
  });
}
// The live --stay session for a target: its bridge file, and proof that the server behind it still answers.
async function session(w) {
  const br = readJson(w.bridge); if (!br?.port || !br.token) return null;
  try { return { br, info: JSON.parse(await call(br, 'GET', '/info', null, { ms: 5000 })) }; } catch { return null; }
}
async function need(w) {
  const s = await session(w);
  if (!s) throw new Error(`No live Nailr session for ${w.arg}. Call pin_open first (a session ends when the reviewer closes its tab).`);
  return s;
}
const rounds = w => (fs.existsSync(w.store) ? fs.readdirSync(w.store) : []).filter(d => d.startsWith(w.name + '-') && /^\d{4}-\d\d-\d\dT/.test(d.slice(w.name.length + 1)) && fs.existsSync(path.join(w.store, d, 'pins.json'))).sort();
const state = info => ({ round: info.round, lastRoundPins: info.last?.pins?.length || 0, drift: info.unrequested?.length || 0, lint: info.lint?.length || 0, replyWarning: info.replyWarning || undefined });

const DRIFT = { text: 'new text', style: 'restyled', moved: 'moved', deleted: 'deleted' };
const str = description => ({ type: 'string', description }), TARGET = str('The file or local address under review, exactly as given to pin_open.');
const TOOLS = [
  { name: 'pin_open',
    description: 'Open a file or a local address (http://localhost:3000/page) in Nailr for the reviewer to pin, or reuse the session that is already open on it. Returns the tab address and the round state. Call this after you build or change something the reviewer should look at.',
    inputSchema: { type: 'object', required: ['target'], properties: { target: str('A file path (html, md, code, pdf, picture) or a local address.'), lint: { type: 'boolean', description: 'Also run the visual checks (contrast, tap targets, overflow and more).' },
      width: { type: 'integer', description: 'Window width in px, for example 390 for a phone. Default 1100.' }, open: { type: 'boolean', description: 'false: do not open a browser tab (for tests). Default true.' } } },
    async run(a, o) {
      const w = where(a.target, o.cwd);
      if (w.file && !fs.existsSync(w.file)) throw new Error('No such file: ' + w.file);
      let s = await session(w); const reused = !!s;
      if (!s) {
        fs.mkdirSync(w.store, { recursive: true });
        const log = path.join(w.store, w.name + '.server.log'), fd = fs.openSync(log, 'w');
        const flags = [...(a.lint ? ['--lint'] : []), ...(Number.isInteger(a.width) && a.width >= 200 && a.width <= 4000 ? ['--width=' + a.width] : []), ...(a.open === false ? ['--no-open'] : [])];
        // Its own process group and a log file: the session outlives this server, so the next agent run reuses it.
        const child = spawn(process.execPath, [o.pinJs, w.arg, '--stay', ...flags], { cwd: o.cwd, detached: true, stdio: ['ignore', fd, fd] });
        fs.closeSync(fd); child.unref();
        let exit = null; child.on('exit', c => { exit = c ?? 1; });
        for (const until = Date.now() + 90000; Date.now() < until && exit === null && !o.signal?.aborted; await sleep(150, o.signal)) { s = await session(w); if (s?.br.pid === child.pid) break; s = null; }
        if (!s) { if (exit === null) child.kill(); throw new Error(`Nailr did not start for ${w.arg}: ${fs.readFileSync(log, 'utf8').trim().split('\n').slice(-3).join(' ') || 'no answer in 90s'}`); }
      }
      return `Nailr is open at ${s.br.url} (round ${s.info.round}, ${reused ? 'session reused' : 'session started'}). The reviewer drops pins there and presses Send. Call pin_notes with wait_seconds to get them.\n${JSON.stringify({ url: s.br.url, reused, ...state(s.info) })}`;
    } },
  { name: 'pin_notes',
    description: 'Get the reviewer\'s latest pins: the full notes.md (one block per pin with its note, element, style, tokens, source line, position and picture), then a JSON summary with the paths of pins.json, the runtime error log when there is one, and the replies.json you must write. With wait_seconds it waits for the reviewer to press Send.',
    inputSchema: { type: 'object', required: ['target'], properties: { target: TARGET, wait_seconds: { type: 'integer', description: 'How long to wait for new pins when the latest round is already answered or none exists (0 to 3600). Default 0.' } } },
    async run(a, o) {
      const w = where(a.target, o.cwd), wait = Math.max(0, Math.min(3600, +a.wait_seconds || 0)), fresh = d => d && !fs.existsSync(path.join(w.store, d, 'replies.json'));
      let dir = rounds(w).at(-1);
      for (const until = Date.now() + wait * 1000; !fresh(dir) && Date.now() < until && !o.signal?.aborted; dir = rounds(w).at(-1)) await sleep(400, o.signal);
      if (!dir) return `No pins yet for ${w.arg}: the reviewer has not pressed Send. Call pin_notes again with wait_seconds, or pin_open if no tab is open.`;
      const at = f => path.join(w.store, dir, f), j = readJson(at('pins.json')) || {}, has = f => (fs.existsSync(f) ? f : null);
      const summary = { round: j.round, status: fresh(dir) ? 'new' : 'already answered (replies.json exists)', dir: path.join(w.store, dir), notes: at('notes.md'), pinsJson: at('pins.json'), replies: at('replies.json'),
        runtime: has(at('runtime.json')), context: has(path.join(w.store, w.name + '.context.md')),
        pins: (j.pins || []).map(p => ({ n: p.n, kind: p.kind, note: String(p.note || '').slice(0, 200), element: p.element?.tag ? `<${p.element.tag}${p.element.cls ? '.' + String(p.element.cls).split(' ').slice(0, 3).join('.') : ''}>` : '', component: p.element?.component || undefined, picture: at(`pin-${p.n}.png`) })) };
      // The tab says no agent is working until one reports. This agent has the notes now, so say so once.
      if (fresh(dir)) { const s = await session(w); if (s && !s.info.agentState?.steps?.length) await call(s.br, 'POST', '/agent', { step: 'Reading your notes', phase: 'reading' }).catch(() => {}); }
      return `${fs.readFileSync(at('notes.md'), 'utf8')}\n---\n${JSON.stringify(summary, null, 1)}`;
    } },
  { name: 'pin_notify',
    description: 'Show the reviewer what you are doing, live in their tab: one short step, the phase, the pin you are on and the files you changed. Call it when you start a pin and when you finish.',
    inputSchema: { type: 'object', required: ['target', 'step'], properties: { target: TARGET, step: str('What you are doing now, under 140 characters.'), phase: { type: 'string', enum: ['reading', 'editing', 'checking', 'done'] }, pin: { type: 'integer', description: 'The pin number this step works on.' },
      files: { type: 'array', description: 'Files changed so far.', items: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, add: { type: 'integer' }, del: { type: 'integer' } } } }, suggest: { type: 'array', items: { type: 'string' }, description: 'Up to 6 short follow-up ideas for the reviewer.' } } },
    async run(a, o) {
      const { br } = await need(where(a.target, o.cwd));
      await call(br, 'POST', '/agent', { step: String(a.step || ''), phase: a.phase || 'editing', pin: a.pin, files: Array.isArray(a.files) ? a.files : undefined, suggest: Array.isArray(a.suggest) ? a.suggest : undefined });
      return 'Shown in the reviewer\'s tab: ' + String(a.step || '').slice(0, 140);
    } },
  { name: 'pin_ask',
    description: 'Ask the reviewer one question in their tab and wait for the answer. Use it once, when a note is unclear and a wrong guess would waste the round. Only one question can be open at a time.',
    inputSchema: { type: 'object', required: ['target', 'question'], properties: { target: TARGET, question: str('The question, under 240 characters.'), pin: { type: 'integer', description: 'The pin the question is about.' },
      choices: { type: 'array', items: { type: 'string' }, description: 'Up to 4 short answers to offer as buttons.' }, timeout_seconds: { type: 'integer', description: 'How long to wait for an answer (1 to 3600). Default 600.' } } },
    async run(a, o) {
      const { br } = await need(where(a.target, o.cwd)), secs = Math.max(1, Math.min(3600, +a.timeout_seconds || 600));
      const out = JSON.parse(await call(br, 'POST', '/ask', { text: String(a.question || ''), pin: a.pin, timeout: secs, choices: Array.isArray(a.choices) ? a.choices : [] }, { ms: (secs + 10) * 1000, signal: o.signal }));
      return out.answer ? `The reviewer answered: ${out.answer}` : 'No answer from the reviewer. Use your best judgement and say what you chose in replies.json.';
    } },
  { name: 'pin_reload',
    description: 'After your edits and replies.json: re-capture the target in the open tab as the next round, and get the measured result of each pin of the last round (FIXED, UNCHANGED, ANSWERED, NO REPLY, HELD, BROKEN, CHECK, and PASS or FAIL with the measured value for a pin whose note set a "Done when" target), any claim in replies.json that the page contradicts, the changes no pin asked for, and runtime errors on the new page.',
    inputSchema: { type: 'object', required: ['target'], properties: { target: TARGET } },
    async run(a, o) {
      const { br } = await need(where(a.target, o.cwd)), r = JSON.parse(await call(br, 'POST', '/reload', {}, { ms: 120000, signal: o.signal }));
      const lines = [`Round ${r.round} is in the reviewer's tab${r.timing?.totalMs ? ` (captured in ${Math.round(r.timing.totalMs)} ms)` : ''}.`];
      for (const p of r.results || []) {
        lines.push(`Pin ${p.pin} (${p.kind}): ${p.result}${p.result === 'UNCHANGED' ? ': nothing measurable changed where this pin sits' : p.result === 'BROKEN' ? ': a KEEP area changed' : p.result === 'NO REPLY' ? ': replies.json has no answer for it' : ''}`);
        for (const m of p.mismatches || []) lines.push(`  Claim not met: ${m.prop} was claimed as ${m.claimed}, the page measures ${m.measured}`);
        for (const t of p.targets || []) lines.push(`  Done when ${t.target}: ${t.met === true ? 'met' : t.met === false ? 'NOT met' : 'could not be measured'}, the page measures ${t.measured}`);
      }
      // Drift is measured, not judged: a fix often adds or moves something beside its pin. The agent sees which, and decides.
      if (r.drift?.count) {
        lines.push(`Drift: ${r.drift.count} change${r.drift.count === 1 ? '' : 's'} outside the pinned spots (${Object.entries(r.drift.kinds || {}).map(([k, n]) => `${n} ${DRIFT[k] || k}`).join(', ')}):`);
        for (const d of r.drift.items || []) lines.push(`  ${DRIFT[d.kind] || d.kind}${d.tag ? ` <${d.tag}>` : ''}${d.text ? ' ' + JSON.stringify(d.text) : ''}${d.beside ? ` (beside pin ${d.beside})` : ' (away from every FIX pin)'}`);
        if (r.drift.count > (r.drift.items || []).length) lines.push(`  and ${r.drift.count - r.drift.items.length} more`);
        lines.push((FREEDOM[(r.room?.level || 1) - 1] || FREEDOM[0]).drift);   // the room this round was sent with
      } else lines.push('Drift: none.');
      lines.push(r.runtime ? `Runtime errors on the new page: ${r.runtime}` : 'Runtime errors on the new page: none.');
      if (r.replyWarning) lines.push(r.replyWarning);
      return `${lines.join('\n')}\n${JSON.stringify({ round: r.round, counts: r.counts, drift: r.drift, results: r.results })}`;
    } },
];

// One JSON-RPC message per line, in and out. Tool calls run side by side, so a waiting pin_ask does not hold a pin_notify.
function serve({ pinJs, input = process.stdin, output = process.stdout, cwd = process.cwd() } = {}) {
  const version = require('../package.json').version, running = new Map();
  let ended = false, busy = 0, buf = '';
  const write = m => output.write(JSON.stringify(m) + '\n');
  async function handle(m) {
    if (!m || typeof m !== 'object' || typeof m.method !== 'string') { if (m?.result === undefined && m?.error === undefined) write({ jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Invalid Request' } }); return; }
    const reply = result => { if (m.id !== undefined) write({ jsonrpc: '2.0', id: m.id, result }); };
    const fail = (code, message) => { if (m.id !== undefined) write({ jsonrpc: '2.0', id: m.id, error: { code, message } }); };
    if (m.method === 'initialize') return reply({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'nailr', version }, instructions: HOW });
    if (m.method === 'ping') return reply({});
    if (m.method === 'tools/list') return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    if (m.method === 'notifications/cancelled') return void running.get(m.params?.requestId)?.abort();
    if (m.method !== 'tools/call') return m.method.startsWith('notifications/') ? undefined : fail(-32601, 'Method not found: ' + m.method);
    const tool = TOOLS.find(t => t.name === m.params?.name);
    if (!tool) return fail(-32602, 'Unknown tool: ' + m.params?.name);
    const stop = new AbortController(); running.set(m.id, stop);
    try { reply({ content: [{ type: 'text', text: await tool.run(m.params.arguments || {}, { pinJs, cwd, signal: stop.signal }) }] }); }
    catch (e) { reply({ content: [{ type: 'text', text: String(e.message || e) }], isError: true }); }
    finally { running.delete(m.id); }
  }
  const take = line => {
    let m; try { m = JSON.parse(line); } catch { return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    for (const one of Array.isArray(m) ? m : [m]) { busy++; handle(one).catch(e => console.error('[nailr mcp]', e)).finally(() => { busy--; if (ended && !busy) process.exit(0); }); }
  };
  input.setEncoding('utf8');
  input.on('data', c => { buf += c; for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) { const line = buf.slice(0, i).trim(); if (line) take(line); } });
  input.on('end', () => { ended = true; if (!busy) process.exit(0); });   // sessions it started stay up for the next run
}

module.exports = { serve, TOOLS, where, VERSIONS };
