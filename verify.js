#!/usr/bin/env node
// Checks that `pin.js -` rejects empty piped text on its own, and that `--paste` still tries the clipboard picture.
// Runs a copy of pin.js in a throwaway folder (pin.js writes to `pasted/` beside itself), with stub
// `osascript` and `pbpaste` first on PATH, so the real clipboard and the real `pasted/` are never touched.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');

const box = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-verify-'));
const app = path.join(box, 'app'), bin = path.join(box, 'bin'), tmp = path.join(box, 'tmp');
const calls = path.join(box, 'osascript.calls'), pasted = path.join(app, 'pasted');
const problems = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) problems.push(what); };

try {
  for (const d of [app, bin, tmp]) fs.mkdirSync(d);
  fs.copyFileSync(path.join(__dirname, 'pin.js'), path.join(app, 'pin.js'));
  fs.cpSync(path.join(__dirname, 'lib'), path.join(app, 'lib'), { recursive: true });   // pin.js needs lib/ since the engine split
  fs.cpSync(path.join(__dirname, 'brand'), path.join(app, 'brand'), { recursive: true });   // lib/mark.js reads brand/mark.json
  fs.writeFileSync(path.join(bin, 'osascript'), '#!/bin/sh\necho "$@" >> "$PIN_VERIFY_CALLS"\nexit 0\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'pbpaste'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, PIN_VERIFY_CALLS: calls, TMPDIR: tmp };
  delete env.NODE_PATH;

  const run = (args, input) => spawnSync(process.execPath, [path.join(app, 'pin.js'), ...args, '--no-open'], { input, env, cwd: app, encoding: 'utf8', timeout: 20000 });
  const called = () => fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '';
  const made = () => fs.existsSync(pasted) ? fs.readdirSync(pasted) : [];
  const reset = () => { fs.rmSync(calls, { force: true }); fs.rmSync(pasted, { recursive: true, force: true }); };

  // 1. Empty or blank piped text: its own error, exit 1, no clipboard, nothing written.
  for (const input of ['', '  \n\t ']) {
    reset();
    const r = run(['-'], input), label = `piped ${JSON.stringify(input)}`;
    check(r.status === 1, `${label}: exits 1 (got ${r.status}${r.error ? ', ' + r.error.code : ''})`);
    check(/piped/i.test(r.stderr), `${label}: error is about the piped text (got ${JSON.stringify(r.stderr.trim())})`);
    check(!/clipboard|picture/i.test(r.stderr), `${label}: error does not mention the clipboard`);
    check(!called(), `${label}: osascript is never run`);
    check(!fs.existsSync(pasted), `${label}: pasted/ is not created and nothing is written to it (found ${fs.existsSync(pasted) ? JSON.stringify(made()) : 'no folder'})`);
  }

  // 2. --paste with no text on the clipboard still tries the clipboard picture.
  reset();
  const p = run(['--paste'], '');
  check(/PNGf/.test(called()), `--paste, empty clipboard text: osascript is asked for the clipboard picture (got ${JSON.stringify(called().trim())})`);
  check(/pasted-.*\.png/.test(called()), '--paste, empty clipboard text: the picture is aimed at pasted/pasted-<stamp>.png');
  check(p.status === 1 && !/piped/i.test(p.stderr), `--paste, empty clipboard text: does not get the piped-text error (exit ${p.status}, ${JSON.stringify(p.stderr.trim().split('\n')[0])})`);

  // 3. Text piped in is still saved as pasted/pasted-<stamp>.md, without touching the clipboard.
  //    (The copy has no node_modules, so the run stops at rendering, after the file is written.)
  reset();
  run(['-'], '# hello\n\nsome text\n');
  const md = made().filter(f => /^pasted-.*\.md$/.test(f));
  check(md.length === 1 && fs.readFileSync(path.join(pasted, md[0]), 'utf8') === '# hello\n\nsome text\n', `piped text: saved as pasted/pasted-<stamp>.md (found ${JSON.stringify(made())})`);
  check(!called(), 'piped text: osascript is never run');
} catch (e) {
  check(false, 'verify.js itself ran cleanly: ' + (e.stack || e));
} finally {
  fs.rmSync(box, { recursive: true, force: true });
}

if (problems.length) { console.log(`\nFAIL (${problems.length})`); process.exit(1); }
console.log('\nPASS');
