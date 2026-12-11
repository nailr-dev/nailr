// Which coding agents are on this machine, and the fixed command that starts one on a round's notes.
// Nothing here takes free text from the browser tab: the harness comes from an allowlist, the model name and
// effort are checked against a pattern, and the prompt is built here from paths the server made.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');

const HARNESS = {
  claude: { label: 'Claude Code', bin: 'claude', efforts: ['low', 'medium', 'high'] },
  codex:  { label: 'Codex',       bin: 'codex',  efforts: ['low', 'medium', 'high'] },
  gemini: { label: 'Gemini CLI',  bin: 'gemini', efforts: [] },
};
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,63}$/;

// Is the harness binary on PATH? A file check only: nothing is run.
function found(env = process.env) {
  const dirs = String(env.PATH || '').split(path.delimiter).filter(Boolean), ext = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];
  const has = bin => dirs.some(d => ext.some(e => { try { return fs.statSync(path.join(d, bin + e)).isFile(); } catch { return false; } }));
  return Object.fromEntries(Object.entries(HARNESS).map(([k, h]) => [k, has(h.bin)]));
}

// Saved choice -> a safe one. Unknown harness means Manual (Send only saves the notes).
function clean(a = {}) {
  const harness = HARNESS[a.harness] ? a.harness : 'manual', model = {}, effort = {};
  for (const k of Object.keys(HARNESS)) {
    if (typeof a.model?.[k] === 'string' && MODEL.test(a.model[k])) model[k] = a.model[k];
    if (HARNESS[k].efforts.includes(a.effort?.[k])) effort[k] = a.effort[k];
  }
  return { harness, auto: !!a.auto && harness !== 'manual', model, effort };
}

// The agent runs the commands in its prompt through a shell, so every path in them is quoted unless it is plainly safe.
const sh = v => (/^[A-Za-z0-9._\/:@%+=,-]+$/.test(v) ? v : `'${String(v).replace(/'/g, `'\\''`)}'`);
// pin.js's own path is not quoted: the permission rule `Bash(node <path>:*)` must match the command text. An unsafe path means no auto-start.
const safePath = v => (process.platform === 'win32' ? /^[A-Za-z0-9._\/\\:-]+$/ : /^[A-Za-z0-9._\/-]+$/).test(String(v));

// What the started agent is told. It reports steps to the open tab; the server loads the next round when it exits.
function prompt({ notes, pinJs, target }) {
  notes = sh(notes); target = sh(target);
  return `Read ${notes} and act on each pin. Before each real step, report it to the reviewer's open tab with: `
    + `node ${pinJs} --notify ${target} "<short step>" --phase=<reading|editing|checking|done> --pin=<pin number, when the step is for one pin>. `
    + `If a pin is unclear and a wrong guess would waste the round, ask once with: node ${pinJs} --ask ${target} "<question>" --pin=<n> --choice="<option>" (up to 4 choices); it prints the reviewer's answer. `
    + `Do not run --reload: the next round loads when you finish. Write replies.json as the notes say, then stop.`;
}

// [bin, argv]: edits are allowed, nothing else is unlocked. No shell is used.
function command(a, text, pinJs) {
  const h = a.harness, m = a.model[h], e = a.effort[h];
  if (h === 'claude') return ['claude', ['-p', text, '--permission-mode', 'acceptEdits', '--allowedTools', `Bash(node ${pinJs}:*)`, ...(m ? ['--model', m] : []), ...(e ? ['--effort', e] : [])]];
  if (h === 'codex') return ['codex', ['exec', text, '--sandbox', 'workspace-write', '--skip-git-repo-check', ...(m ? ['--model', m] : []), ...(e ? ['--config', `model_reasoning_effort="${e}"`] : [])]];
  if (h === 'gemini') return ['gemini', ['-p', text, '--approval-mode', 'auto_edit', ...(m ? ['--model', m] : [])]];
  return null;
}
// The command as the panel shows it, with the prompt cut short.
const preview = a => { const c = command(a, '…', 'pin.js'); return c ? [c[0], ...c[1].map(x => x === '…' ? '"Read notes.md and act on each pin."' : /[\s"()]/.test(x) ? `'${x}'` : x)].join(' ') : ''; };

// Start the agent in `cwd`. Output goes to logFile. onExit(code, error) runs once.
function start(a, { notes, pinJs, target, cwd, logFile, onExit }) {
  const c = safePath(pinJs) && command(a, prompt({ notes, pinJs, target }), pinJs);
  if (!c) return null;
  let done = false; const end = (code, err) => { if (!done) { done = true; onExit?.(code, err); } };
  const log = fs.openSync(logFile, 'w');
  const child = spawn(c[0], c[1], { cwd, stdio: ['ignore', log, log], env: process.env });
  child.on('error', err => { fs.closeSync(log); end(-1, err); });
  child.on('exit', code => { try { fs.closeSync(log); } catch {} end(code ?? -1); });
  return child;
}

module.exports = { HARNESS, found, clean, prompt, command, preview, start, sh, safePath };
