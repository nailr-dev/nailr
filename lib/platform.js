// Cross-platform shell glue: open a URL, read the clipboard as text or as a PNG. Nothing here throws.
const fs = require('fs'), os = require('os'), { execFileSync, spawn } = require('child_process');

const run = (cmd, args, opts = {}) => { try { return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'], ...opts }); } catch { return null; } };

function openUrl(url, platform = process.platform) {
  const [cmd, args] = platform === 'darwin' ? ['open', [url]]
    : platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]   // no cmd.exe, so & in the token query is safe
    : ['xdg-open', [url]];
  try { const p = spawn(cmd, args, { stdio: 'ignore', detached: true }); p.on('error', () => {}); p.unref(); return true; } catch { return false; }
}

function readClipboardText(platform = process.platform) {
  const tries = platform === 'darwin' ? [['pbpaste', []]]
    : platform === 'win32' ? [['powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw']]]
    : [['wl-paste', ['--no-newline']], ['xclip', ['-selection', 'clipboard', '-o']], ['xsel', ['--clipboard', '--output']]];
  for (const [cmd, args] of tries) { const out = run(cmd, args, { encoding: 'utf8' }); if (out != null) return out; }
  return '';
}

// Writes the clipboard picture to dest as a PNG. Returns true only when a non-empty PNG landed there.
function readClipboardPng(dest, platform = process.platform) {
  const ok = () => { try { const b = fs.readFileSync(dest); return b.length > 8 && b.readUInt32BE(0) === 0x89504e47; } catch { return false; } };
  if (platform === 'darwin') {
    run('osascript', ['-e', `set f to open for access POSIX file ${JSON.stringify(dest)} with write permission`, '-e', 'write (the clipboard as «class PNGf») to f', '-e', 'close access f']);
  } else if (platform === 'win32') {
    const ps = `Add-Type -AssemblyName System.Windows.Forms; $i = [System.Windows.Forms.Clipboard]::GetImage(); if ($i) { $i.Save('${dest.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png) }`;
    run('powershell', ['-NoProfile', '-STA', '-Command', ps]);
  } else {
    for (const [cmd, args] of [['wl-paste', ['--type', 'image/png']], ['xclip', ['-selection', 'clipboard', '-t', 'image/png', '-o']]]) {
      const out = run(cmd, args, { maxBuffer: 200e6 });
      if (out && out.length) { fs.writeFileSync(dest, out); break; }
    }
  }
  if (ok()) return true;
  fs.rmSync(dest, { force: true });
  return false;
}

// Raise this process to top latency/throughput tiers so background builds do not starve captures or MCP. Never throws.
function boostProcess(pid = process.pid, platform = process.platform, env = process.env) {
  if (env?.NAILR_NO_BOOST === '1' || env?.PIN_NO_BOOST === '1') return false;
  if (platform === 'darwin') return run('taskpolicy', ['-B', '-t', '0', '-l', '0', '-p', String(pid)]) !== null;
  try { os.setPriority(pid, -5); return true; } catch { return false; }
}

module.exports = { openUrl, readClipboardText, readClipboardPng, boostProcess };
