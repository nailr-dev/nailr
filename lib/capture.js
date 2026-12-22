// Turns a page into pictures plus boxes: [{type, data, w, h, top, joined, boxes:[{x,y,w,h,text,where,line,span,sum,
// tag,cls,attrs,css,cssHash,component}]}], boxes as fractions of their page. Also the opt-in lint and --live capture.
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { performance } = require('perf_hooks');
const { watchMoves } = require('./motion');

// Installed browsers only, never a 300 MB download: PIN_CHROME_PATH first, then Chrome, Edge, and Brave on macOS.
const BRAVE_MAC = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
const CHROME_MAC = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const EDGE_MAC = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const channels = () => [
  ...(process.env.PIN_CHROME_PATH ? [{ executablePath: process.env.PIN_CHROME_PATH }] : []),
  { channel: 'chrome' }, { channel: 'msedge' },
  ...(process.platform === 'darwin' && fs.existsSync(BRAVE_MAC) ? [{ executablePath: BRAVE_MAC }] : []),
];
const NO_BROWSER = 'Needs Google Chrome, Microsoft Edge, or Brave installed to take the snapshot. Another Chromium browser works too: set PIN_CHROME_PATH to its program file.';

function detectBrowser() {
  if (process.env.PIN_CHROME_PATH) return { source: 'PIN_CHROME_PATH', path: process.env.PIN_CHROME_PATH, exists: fs.existsSync(process.env.PIN_CHROME_PATH) };
  if (process.platform === 'darwin') {
    if (fs.existsSync(CHROME_MAC)) return { source: 'chrome', path: CHROME_MAC, exists: true };
    if (fs.existsSync(EDGE_MAC)) return { source: 'msedge', path: EDGE_MAC, exists: true };
    if (fs.existsSync(BRAVE_MAC)) return { source: 'brave', path: BRAVE_MAC, exists: true };
    return { source: 'none', path: '', exists: false };
  }
  const bins = process.platform === 'win32'
    ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
    : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  const hit = bins.find(p => fs.existsSync(p));
  return hit ? { source: path.basename(hit), path: hit, exists: true } : { source: 'none', path: '', exists: false };
}

async function launchBrowser(opts = {}) {
  const { chromium } = require('playwright-core');
  let lastErr;
  for (const c of channels()) { try { return await chromium.launch({ ...opts, ...c }); } catch (e) { lastErr = e; } }
  throw new Error(NO_BROWSER + (lastErr ? ` (${lastErr.message.split('\n')[0]})` : ''));
}

// Warm persistent browser pool for --stay / --watch / multi-round reloads: avoids cold-booting Chromium every round.
function createBrowserPool(opts = {}) {
  let browser = null, pending = null;
  async function get() {
    if (browser && browser.isConnected()) return browser;
    if (!pending) {
      const mine = pending = launchBrowser(opts).then(b => {
        if (pending !== mine) { b.close().catch(() => {}); throw new Error('browser start was abandoned'); }   // reset() gave up on this start
        browser = b; pending = null;
        b.on('disconnected', () => { if (browser === b) browser = null; });
        return b;
      }, err => { if (pending === mine) pending = null; throw err; });
    }
    return pending;
  }
  async function close() {
    const b = browser; browser = null; pending = null;
    if (b) await b.close().catch(() => {});
  }
  // A start that never finishes, or a wedged browser, must not block the next capture: drop it, and the next get() starts again.
  const reset = () => { browser = null; pending = null; };
  return { get, close, reset, isWarm: () => !!(browser && browser.isConnected()) };
}

const LOCKED = /SingletonLock|ProcessSingleton|profile (appears to be )?in use|user data directory is already in use|Failed to create a ProcessSingleton/i;
// Chrome on Windows gives a locked profile to the window that holds it and exits, so Playwright only sees the browser
// close. That message is generic, so it counts as a lock only while the profile's lock file is there.
const CLOSED = /Target page, context or browser has been closed/i;
const lockedProfile = (dir, msg) => LOCKED.test(msg) || (CLOSED.test(msg) && ['SingletonLock', 'lockfile'].some(f => { try { fs.lstatSync(path.join(dir, f)); return true; } catch { return false; } }));
async function launchProfile(dir, opts) {
  const { chromium } = require('playwright-core');
  let lastErr;
  for (const c of channels()) {
    try { return await chromium.launchPersistentContext(dir, { ...opts, ...c }); }
    catch (e) {
      if (lockedProfile(dir, e.message)) throw new Error(`Another Nailr capture window is still open (the Chrome profile at ${dir} is in use). Close that window and try again, or add --fresh-profile.`);
      lastErr = e;
    }
  }
  throw new Error(NO_BROWSER + (lastErr ? ` (${lastErr.message.split('\n')[0]})` : ''));
}

// Runs inside the page. Everything the agent can search for comes from here; framework hints fail closed to ''.
function extract({ lint, viewport, lintRules }) {
  const ox = viewport ? 0 : scrollX, oy = viewport ? 0 : scrollY;
  const sum = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h; };
  const sel = el => {
    const parts = [];
    for (; el && el !== document.body && el.parentElement; el = el.parentElement) {
      if (el.id) { parts.unshift('#' + el.id); break; }
      const i = [...el.parentElement.children].filter(c => c.tagName === el.tagName).indexOf(el) + 1;
      parts.unshift(`${el.tagName.toLowerCase()}:nth-of-type(${i})`);
    }
    return parts.join(' > ');
  };
  const rgba = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const v = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
  const hex = c => { const v = rgba(c); if (!v) return c || ''; if (!v[3]) return 'transparent'; const h = '#' + v.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join(''); return v[3] < 1 ? h + Math.round(v[3] * 255).toString(16).padStart(2, '0') : h; };
  const four = (a, b, c, d) => (a === b && b === c && c === d ? (a === '0px' ? '' : a) : a === c && b === d ? `${a} ${b}` : `${a} ${b} ${c} ${d}`);
  // The colour behind an element: its own, else the nearest painted ancestor's, else the white canvas. `img` = a picture is in the way.
  const bgMemo = new Map();
  const bgOf = el => {
    if (!el || el.nodeType !== 1) return { c: [255, 255, 255, 1], img: false };
    if (bgMemo.has(el)) return bgMemo.get(el);
    const cs = getComputedStyle(el), v = rgba(cs.backgroundColor), up = v && v[3] >= 0.99 ? null : bgOf(el.parentElement);
    const r = up ? { c: v && v[3] > 0 ? v.slice(0, 3).map((n, i) => n * v[3] + up.c[i] * (1 - v[3])).concat(1) : up.c, img: up.img || cs.backgroundImage !== 'none' } : { c: v, img: cs.backgroundImage !== 'none' };
    bgMemo.set(el, r); return r;
  };
  const toHex = c => '#' + c.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
  // Passive component hints: React fiber names, Vue instance names, Svelte/Astro dev source. Never throws.
  const compMemo = new Map();
  // Where the JSX for a React element was written, on a dev build. React 18 and older: `_debugSource`, the true file and
  // line. React 19: the first frame of `_debugStack` that is the app's own code; that frame's line is a line of the
  // built module, not of the source file, so only the file is given. A production build has neither, so this is ''.
  const srcPath = p => { p = String(p).replace(/^[a-z-]+:\/\/[^/]*/i, '').split(/[?#]/)[0]; const i = p.lastIndexOf('/src/'); return i >= 0 ? p.slice(i + 1) : p.split('/').filter(Boolean).slice(-3).join('/'); };
  const LIB = /node_modules|\/@vite\/|@react-refresh|\/(react|react-dom|scheduler)@|jsx-(dev-)?runtime|react-stack-(top|bottom)-frame/;
  const reactSource = fiber => {
    for (let f = fiber, i = 0; f && i < 6; f = f.return, i++) {
      const d = f._debugSource; if (d?.fileName) return `${srcPath(d.fileName)}:${d.lineNumber}`.slice(0, 80);
      const stack = f._debugStack?.stack;
      if (typeof stack === 'string') for (const l of stack.split('\n').slice(0, 12)) {
        const m = /((?:https?|file|webpack-internal):\/\/[^\s)]+?):\d+:\d+\)?\s*$/.exec(l);
        if (m && !LIB.test(l)) return srcPath(m[1]).slice(0, 80);
      }
    }
    return '';
  };
  // Design tokens: the CSS variables that the rules matching an element read, per property ({ color: 'var(--muted)' }).
  // Rules are indexed by the last class, id or tag of their selector, so an element tests only rules that could match.
  // Colour and font tokens are inherited, so they are also looked up on ancestors. Stops after 40ms: tokens are a hint.
  const TOKEN = [[/^color$/, 'color'], [/^background(-color)?$/, 'bg'], [/^padding/, 'pad'], [/^margin/, 'margin'], [/^(row-|column-)?gap$/, 'gap'], [/^border(-[a-z]+)*-radius$/, 'radius'],
    [/^font-size$/, 'font-size'], [/^font-family$/, 'font-family'], [/^font-weight$/, 'font-weight'], [/^border(-color)?$/, 'border'], [/^box-shadow$/, 'shadow']];
  const INHERITED = ['color', 'font-size', 'font-family', 'font-weight'];
  let tokIdx = null, tokSpent = 0; const tokMemo = new Map();
  const tokIndex = () => {
    const idx = new Map(); let n = 0;
    const walk = rules => { for (const r of rules) {
      if (n > 20000) return;
      if (r.style && r.selectorText) {
        n++; const decls = [], re = /(?:^|;)\s*([a-z-]+)\s*:\s*([^;]*var\(\s*--(?!tw-)[^;]*)/g; let m;
        while ((m = re.exec(r.style.cssText))) { const k = TOKEN.find(([t]) => t.test(m[1])); if (k) decls.push([k[1], m[2].trim().replace(/\s*!important$/, '').slice(0, 60)]); }
        if (decls.length) for (const part of r.selectorText.split(',')) {
          const last = part.trim().split(/[\s>+~]+/).pop() || '', c = /\.((?:\\.|[\w-])+)/.exec(last), id = /#([\w-]+)/.exec(last), tag = /^[a-z][\w-]*/i.exec(last);
          const key = c ? '.' + c[1].replace(/\\(.)/g, '$1') : id ? '#' + id[1] : tag ? tag[0].toLowerCase() : '*';
          if (!idx.has(key)) idx.set(key, []); idx.get(key).push({ n, sel: r.selectorText, decls });
        }
      }
      if (r.cssRules && (!r.media || matchMedia(r.media.mediaText).matches) && !/^@container/.test(r.cssText)) walk(r.cssRules);
    } };
    for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* a sheet from another origin cannot be read */ } }
    return idx;
  };
  const ownTokens = el => {
    if (tokMemo.has(el)) return tokMemo.get(el);
    const hits = [], out = {};
    for (const k of ['*', el.tagName.toLowerCase(), el.id && '#' + el.id, ...[...el.classList].map(c => '.' + c)]) if (k) for (const r of tokIdx.get(k) || []) hits.push(r);
    for (const r of hits.sort((a, b) => a.n - b.n)) { try { if (el.matches(r.sel)) for (const [k, v] of r.decls) out[k] = v; } catch { /* a selector this browser cannot test */ } }
    tokMemo.set(el, out); return out;
  };
  const tokensOf = el => {
    try {
      tokIdx ||= tokIndex();
      if (!tokIdx.size || tokSpent > 40) return undefined;
      const t = performance.now(), out = { ...ownTokens(el) };
      for (let p = el.parentElement, i = 0; p && i < 8 && INHERITED.some(k => !out[k]); p = p.parentElement, i++) { const up = ownTokens(p); for (const k of INHERITED) if (!out[k] && up[k]) out[k] = up[k]; }
      tokSpent += performance.now() - t;
      return Object.keys(out).length ? out : undefined;
    } catch { return undefined; }
  };
  const component = el => {
    try {
      for (let n = el, depth = 0; n && n.nodeType === 1 && depth < 40; n = n.parentElement, depth++) {
        if (compMemo.has(n)) return compMemo.get(n);
        const fk = Object.keys(n).find(k => k.startsWith('__reactFiber$'));
        let out = '';
        if (fk) { const names = []; for (let f = n[fk], i = 0; f && i < 60 && names.length < 4; f = f.return, i++) { const t = f.type; const nm = t && typeof t !== 'string' && (t.displayName || t.name || t.render?.displayName || t.render?.name || t.type?.displayName || t.type?.name); if (nm && names[0] !== nm) names.unshift(nm); } const at = reactSource(n[fk]); out = names.join(' > ') + (at ? `${names.length ? ' ' : ''}(${at})` : ''); }
        else if (n.__vueParentComponent) { const names = []; for (let c = n.__vueParentComponent; c && names.length < 4; c = c.parent) { const nm = c.type?.name || c.type?.__name; if (nm && names[0] !== nm) names.unshift(nm); } out = names.join(' > '); }
        else if (n.__vue__) out = n.__vue__.$options?.name || '';
        else if (n.__svelte_meta?.loc) out = `${String(n.__svelte_meta.loc.file).split('/').pop()}:${n.__svelte_meta.loc.line + 1}`;
        else if (n.getAttribute('data-astro-source-file')) out = `${n.getAttribute('data-astro-source-file').split('/').pop()}${n.getAttribute('data-astro-source-loc') ? ':' + n.getAttribute('data-astro-source-loc') : ''}`;
        if (out || fk || n.__vueParentComponent) { compMemo.set(el, out); return out; }
      }
    } catch { /* fail closed */ }
    return '';
  };
  const attrsOf = el => {
    const a = {};
    for (const k of ['id', 'data-testid', 'role', 'aria-label', 'name', 'href']) { const v = el.getAttribute(k); if (v) a[k] = v.slice(0, 120); }
    const src = el.getAttribute('src'); if (src) a.src = src.startsWith('data:') ? 'data:' : src.split(/[?#]/)[0].split('/').pop().slice(0, 120);
    return a;
  };
  const cssOf = (el, r) => {
    const cs = getComputedStyle(el), fam = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
    const css = { font: `${cs.fontSize}/${cs.fontWeight} ${fam}`, color: hex(cs.color), bg: toHex(bgOf(el).c),
      pad: four(cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft), margin: four(cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft),
      gap: cs.gap && cs.gap !== 'normal' && cs.gap !== 'normal normal' ? cs.gap : '', radius: four(cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius),
      display: cs.display };
    for (const k of Object.keys(css)) if (!css[k]) delete css[k];
    const cssHash = sum(JSON.stringify(css)).toString(16);   // size is left out: a resize is "moved", not "restyled"
    css.size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    return { css, cssHash };
  };
  const inView = r => !viewport || (r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth);

  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if (!own && !el.matches('img,svg,canvas,video,input,select,textarea,button,rect,path')) continue;
    if (el.tagName.toLowerCase() === 'path' && /^(none|transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i.test(getComputedStyle(el).fill || '')) continue;
    if (el.closest('[data-nailr]')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || !inView(r)) continue;
    const safeVal = el.tagName === 'INPUT' && el.type === 'password' ? '' : (el.value || '');
    const block = el.closest('[data-line]'), it = el.innerText, whole = (it || el.getAttribute('alt') || safeVal).replace(/\s+/g, ' ').trim();
    const { css, cssHash } = cssOf(el, r);
    out.push({ x: r.x + ox, y: r.y + oy, w: r.width, h: r.height, where: block ? '' : sel(el), line: block ? +block.dataset.line : 0, span: block ? +block.dataset.span || 1 : 0, sum: sum(whole),
      text: (it || el.getAttribute('alt') || el.getAttribute('aria-label') || safeVal).replace(/\s+/g, ' ').trim().slice(0, 240),
      tag: el.tagName.toLowerCase(), cls: (el.getAttribute('class') || '').replace(/\s+/g, ' ').trim().slice(0, 160), attrs: attrsOf(el), css, cssHash, component: component(el), tokens: tokensOf(el) });
  }

  const found = [];
  if (lint) {
    const disabled = new Set(Array.isArray(lintRules?.disable) ? lintRules.disable : []);
    const only = Array.isArray(lintRules?.only) && lintRules.only.length ? new Set(lintRules.only) : null;
    const allow = rule => !disabled.has(rule) && (!only || only.has(rule));
    const put = (r, rule, detail, fix = '') => {
      if (!allow(rule)) return;
      found.push({ x: r.x + ox, y: r.y + oy, w: Math.max(1, r.width), h: Math.max(1, r.height), rule, detail, fix });
    };
    const lum = c => { const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-\w+|-apple-system|blinkmacsystemfont|emoji|math|fangsong|inherit)$/i;
    const DEFAULT = /^(times|times new roman|arial)$/i;
    const ctx = document.createElement('canvas').getContext('2d'), probe = 'mmmmmmmmmmlli1WQ@#';
    const width = f => { ctx.font = `72px ${f}`; return ctx.measureText(probe).width; };
    const fonts = new Map(), pills = new Map(), sizesByScreen = new Map();
    const minTap = innerWidth <= 500 ? 40 : 32;
    let contrast = 0, tapCount = 0, altCount = 0, clipCount = 0, lastHeading = 0;
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('[data-nailr]')) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || !inView(r)) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const tag = el.tagName.toLowerCase();
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (own) {
        const bg = bgOf(el), fg = rgba(cs.color);
        if (fg && !bg.img && contrast < 20) {
          const c = fg.slice(0, 3).map((n, i) => n * fg[3] + bg.c[i] * (1 - fg[3])), a = lum(c), b = lum(bg.c), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
          if (ratio < (large ? 3 : 4.5)) {
            contrast++;
            put(r, 'contrast', `Text contrast ${ratio.toFixed(2)}:1 (${toHex(c)} on ${toHex(bg.c)}), below ${large ? '3' : '4.5'}:1`,
              `Raise text contrast to at least ${large ? '3' : '4.5'}:1 against ${toHex(bg.c)}.`);
          }
        }
        const fam = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
        if (!fonts.has(fam)) fonts.set(fam, { r, n: 0, stack: cs.fontFamily }); fonts.get(fam).n++;
        const screen = Math.floor((r.top + oy) / innerHeight);
        if (!sizesByScreen.has(screen)) sizesByScreen.set(screen, new Map());
        const sz = Math.round(parseFloat(cs.fontSize) || 0);
        if (sz > 0) { const m = sizesByScreen.get(screen); if (!m.has(sz)) m.set(sz, r); }
        // Silent horizontal text clipping (overflow: hidden + scrollWidth > clientWidth)
        if (clipCount < 8 && (cs.overflowX === 'hidden' || cs.overflow === 'hidden') && el.clientWidth > 16 && el.scrollWidth > el.clientWidth + 3 && cs.textOverflow !== 'ellipsis') {
          clipCount++;
          put(r, 'text-clip', `Text overflows its box by ${Math.round(el.scrollWidth - el.clientWidth)}px and is silently clipped`,
            'Widen the container, allow wrapping, or shorten the label so text is not cut off.');
        }
      }
      if (tag === 'img' && el.getAttribute('src') && el.complete && el.naturalWidth === 0) {
        put(r, 'broken-img', `Picture did not load: ${el.getAttribute('src').slice(0, 120)}`,
          'Fix the broken image path or provide a valid asset.');
      }
      // Missing alt / aria-label on images and icon-only controls
      if (altCount < 10 && el.getAttribute('aria-hidden') !== 'true' && el.getAttribute('role') !== 'presentation') {
        if (tag === 'img' && el.getAttribute('alt') === null) {
          altCount++;
          put(r, 'missing-alt', 'Image is missing an alt attribute', 'Add a concise alt description (or alt="" if purely decorative).');
        } else if ((tag === 'button' || (tag === 'a' && el.hasAttribute('href'))) && !(el.innerText || '').trim() && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.getAttribute('title')) {
          altCount++;
          put(r, 'missing-alt', `Icon-only <${tag}> has no accessible label`, `Add aria-label to describe what this ${tag} does.`);
        }
      }
      // Small interactive click/tap targets
      if (tapCount < 10 && el.matches('button, a[href], input:not([type="hidden"]), select, summary, [role="button"]')) {
        if (r.width >= 6 && r.height >= 6 && (r.width < minTap || r.height < minTap) && cs.display !== 'inline') {
          tapCount++;
          put(r, 'tap-target', `Interactive <${tag}> is ${Math.round(r.width)}×${Math.round(r.height)}px (below ${minTap}px target)`,
            `Increase padding or min-size to at least ${minTap}×${minTap}px.`);
        }
      }
      // Heading hierarchy skips (e.g., h1 -> h4)
      if (/^h[1-6]$/.test(tag)) {
        const lvl = +tag[1];
        if (lastHeading > 0 && lvl > lastHeading + 1) {
          put(r, 'heading-skip', `Heading jumps from <h${lastHeading}> directly to <h${lvl}>`,
            `Change <h${lvl}> to <h${lastHeading + 1}> (keep visual styling via CSS) so heading order is sequential.`);
        }
        lastHeading = lvl;
      }
      if (parseFloat(cs.borderTopLeftRadius) >= 999 && r.height <= 48 && r.width > r.height) {
        const screen = Math.floor((r.top + oy) / innerHeight), p = pills.get(screen) || []; p.push(r); pills.set(screen, p);
      }
    }
    for (const [fam, f] of fonts) {
      if (GENERIC.test(fam)) continue;
      const missing = !DEFAULT.test(fam) && width(`"${fam}", monospace`) === width('monospace') && width(`"${fam}", serif`) === width('serif');
      if (DEFAULT.test(fam)) put(f.r, 'font-fallback', `Text is set in ${fam}, a browser default, on ${f.n} element${f.n === 1 ? '' : 's'}`,
        'Replace browser-default font with your intentional display/body font stack.');
      else if (missing) put(f.r, 'font-fallback', `Font "${fam}" is not available, so ${f.n} element${f.n === 1 ? '' : 's'} fall back to ${f.stack.split(',')[1]?.trim() || 'the browser default (Times)'}`,
        `Load "${fam}" via @font-face or remove it from the font-family stack.`);
    }
    for (const list of pills.values()) if (list.length > 6) {
      const x = Math.min(...list.map(r => r.left)), y = Math.min(...list.map(r => r.top));
      put({ x, y, width: Math.max(...list.map(r => r.right)) - x, height: Math.max(...list.map(r => r.bottom)) - y }, 'pill-overload',
        `${list.length} pill-shaped badges on one screen (more than 6)`,
        'Reduce decorative pill badges to at most 4–6 per screen or render metadata as plain text.');
    }
    for (const szMap of sizesByScreen.values()) if (szMap.size > 6) {
      const firstR = szMap.values().next().value;
      put(firstR, 'type-bloat', `${szMap.size} distinct font sizes on one screen (${[...szMap.keys()].sort((a, b) => a - b).join(', ')}px)`,
        'Consolidate typography into 4–5 clear type steps.');
    }
    const W = innerWidth;
    if (document.documentElement.scrollWidth > W + 1) {
      const culprits = [...document.body.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(), p = el.parentElement?.getBoundingClientRect(); return r.width && r.right > W + 1 && (!p || p.right <= W + 1 || el.parentElement === document.body); }).slice(0, 3);
      if (!culprits.length) put({ x: 0, y: 0, width: W, height: innerHeight }, 'overflow', `Page scrolls sideways: ${document.documentElement.scrollWidth}px wide in a ${W}px window`,
        `Constrain layout width to max-width: 100% so the page fits cleanly within ${W}px.`);
      for (const el of culprits) put(el.getBoundingClientRect(), 'overflow', `Sticks out ${Math.round(el.getBoundingClientRect().right - W)}px past the ${W}px window, so the page scrolls sideways`,
        'Prevent this element from overflowing horizontally (check fixed widths, min-width: 0, or overflow-wrap).');
    }
  }
  // The state the reviewer saw: window width, the colour scheme the page was offered, and the theme the page says it is in.
  const themed = n => n && (['data-theme', 'data-mode', 'data-color-scheme'].map(a => n.getAttribute(a) && `${a}="${n.getAttribute(a)}"`).find(Boolean) || [...n.classList].find(c => /^(dark|light)(-mode|-theme)?$|^theme-[\w-]+$/.test(c)));
  const view = { w: innerWidth, scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', theme: String(themed(document.documentElement) || themed(document.body) || '').slice(0, 60) };
  return { W: viewport ? innerWidth : document.documentElement.scrollWidth, H: viewport ? innerHeight : document.documentElement.scrollHeight, out, lint: found, route: /^https?:$/.test(location.protocol) ? location.pathname : '', url: location.href, view };
}

// The boxes come back as one JSON string: Playwright's own value transfer took about 130ms for 1,200 boxes, JSON about 2ms.
// A page that replaced JSON.stringify or added a toJSON (old Prototype.js) gets Playwright's transfer instead.
const readBoxes = (page, args) => page.evaluate(`(() => {
  const r = (${extract})(${JSON.stringify(args)});
  const plain = /\\[native code\\]/.test(Function.prototype.toString.call(JSON.stringify)) && ![Object, Array, String, Number, Boolean].some(T => 'toJSON' in T.prototype);
  return plain ? JSON.stringify(r) : r;
})()`).then(r => (typeof r === 'string' ? JSON.parse(r) : r));

// Passive runtime telemetry: console errors, uncaught exceptions, failed requests and HTTP >= 400 answers seen while the
// page loaded (capture) or was used (USE). Only the last 50 are kept, and a repeat counts up instead of filling the list.
// Secrets do not reach disk: no headers are stored, and tokens, keys and passwords in addresses and bodies are blanked.
const SECRET = /pass(word|wd)?|pwd|secret|token|api[-_]?key|auth|session|cookie|credential|signature|^sig$|^code$|^key$/i;
function redact(text, max = 2000) {
  return String(text ?? '').slice(0, max * 2)
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, '[redacted]')
    .replace(/\b(sk|pk|rk|ghp|gho|ghs|xox[abp])[-_][\w-]{16,}/g, '[redacted]')
    // A key can sit in brackets, as Rails and PHP forms send it: user[password]=, user%5Bpassword%5D=, {"user[password]": ...}.
    // A key is tried only from the start of its run of letters, so a long run of repeated secret words cannot stall the server.
    .replace(/(?<![\w.[\]%-])(["']?)([\w.[\]%-]*?(?:pass(?:word|wd)?|pwd|secret|token|api[-_]?key|authorization|session|cookie|credential)[\w.[\]%-]*)\1(\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s&,;}"']+)/gi, '$1$2$1$3"[redacted]"')
    // A multipart form part (FormData): its value is the line after the blank line that ends the part's headers.
    .replace(/(name="[^"\r\n]*?(?:pass(?:word|wd)?|pwd|secret|token|api[-_]?key|authorization|session|cookie|credential)[^"\r\n]*"[^\r\n]*(?:\r?\n[^\r\n]+)*\r?\n\r?\n)[^\r\n]*/gi, '$1[redacted]')
    .slice(0, max);
}
function cleanUrl(u) {
  try {
    const x = new URL(u); x.username = x.password = '';
    for (const k of [...new Set(x.searchParams.keys())]) if (SECRET.test(k)) x.searchParams.set(k, 'redacted');
    return x.href.slice(0, 300);
  } catch { return redact(u, 300); }
}
async function watchRuntime(page, phase = 'load', max = 50) {
  const list = [], waits = new Set(), answers = new Map(), t0 = Date.now(); let dropped = 0;
  const add = e => {
    const same = list.find(x => x.kind === e.kind && x.text === e.text && x.url === e.url && x.status === e.status && x.method === e.method);
    if (same) { same.count++; return null; }
    const row = { kind: e.kind, phase, at: Date.now() - t0, count: 1, ...e };
    list.push(row); if (list.length > max) { list.shift(); dropped++; }
    return row;
  };
  page.on('console', m => {
    try {
      // Chrome also logs every failed request as a console error. Those are recorded once, as the request itself.
      if (m.type() !== 'error' || /^Failed to load resource:/.test(m.text())) return;
      const at = m.location() || {};
      add({ kind: 'console', text: redact(m.text(), 1000), url: at.url ? cleanUrl(at.url) : '', line: at.lineNumber ? at.lineNumber + 1 : 0 });
    } catch { /* a message from a page that is closing */ }
  });
  page.on('pageerror', e => add({ kind: 'exception', text: redact(`${e?.name || 'Error'}: ${e?.message ?? e}`, 1000), url: '', stack: redact(e?.stack || '', 4000) }));
  page.on('requestfailed', r => {
    const why = r.failure()?.errorText || 'failed';
    if (/ERR_ABORTED/.test(why)) return;                                  // a request the page itself gave up on
    add({ kind: 'request', text: why, method: r.method(), url: cleanUrl(r.url()), type: r.resourceType() });
  });
  const key = (status, url) => `${status} ${url}`;
  page.on('response', r => {
    if (r.status() < 400) return;
    const q = r.request(), sent = q.postData(), url = cleanUrl(r.url());
    const row = add({ kind: 'http', status: r.status(), text: r.statusText() || '', method: q.method(), url, type: q.resourceType(), ...(sent ? { sent: redact(sent, 1000) } : {}) });
    if (row && answers.has(key(row.status, url))) row.answer = answers.get(key(row.status, url));
  });
  // What the server said, when it is text. Playwright's response.text() waits for the response to finish, and a fetch whose
  // body the app never reads (`if (!res.ok) return`) never does. The debugging protocol hands over what has arrived.
  try {
    const cdp = await page.context().newCDPSession(page), pause = ms => new Promise(done => setTimeout(done, ms));
    cdp.on('Network.responseReceived', e => {
      if (e.response.status < 400 || !/json|text|xml/.test(e.response.mimeType || '')) return;
      const w = (async () => {
        let text = '';
        for (const ms of [60, 250]) {
          await pause(ms);
          try { const r = await cdp.send('Network.getResponseBody', { requestId: e.requestId }); text = r.base64Encoded ? Buffer.from(r.body, 'base64').toString() : r.body; }
          catch { try { text = Buffer.from((await cdp.send('Network.streamResourceContent', { requestId: e.requestId })).bufferedData || '', 'base64').toString(); } catch { /* gone */ } }
          if (text) break;
        }
        if (!text) return;
        const url = cleanUrl(e.response.url), answer = redact(text, 2000), row = list.find(x => x.kind === 'http' && x.status === e.response.status && x.url === url);
        if (row) row.answer ||= answer; else answers.set(key(e.response.status, url), answer);
      })().catch(() => {}).finally(() => waits.delete(w));
      waits.add(w);
    });
    await cdp.send('Network.enable');
  } catch { /* no debugging session: the errors are still listed, without the server's words */ }
  // A capture waits at most half a second for answers that are still being read.
  const events = async () => {
    if (waits.size) await Promise.race([Promise.all([...waits]), new Promise(done => setTimeout(done, 500))]);
    return list.map(e => ({ ...e }));
  };
  return { events, dropped: () => dropped };
}

// A rect in page px -> the part it falls in, as fractions of that part.
const inPart = (list, parts, W) => list.map(b => {
  const mid = b.y + b.h / 2, i = Math.max(0, parts.findIndex(p => mid >= p.top && mid < p.top + p.h));
  return { i, b: { ...b, x: b.x / W, w: b.w / W, y: (b.y - parts[i].top) / parts[i].h, h: b.h / parts[i].h } };
});

async function settle(page) {
  // Smart settle: skip unnecessary scroll walks on single-viewport pages, wait on real fonts/images + paint frames.
  await page.evaluate(async () => {
    // A page with no script and no inline handler cannot change after 'load', so it has nothing to wait for. Without lazy
    // loading or CSS that reacts to the viewport, a scroll wakes nothing either. A sheet that cannot be read counts as one that does.
    const still = !document.querySelector('script') && ![...document.querySelectorAll('*')].some(el => [...el.attributes].some(a => /^on/i.test(a.name)));
    const VIEWPORT_CSS = /content-visibility|view-timeline|scroll-timeline|animation-timeline/i;
    const reacts = () => document.querySelector('[loading="lazy" i], [style*="content-visibility" i]') || [...document.styleSheets].some(sh => { try { return [...sh.cssRules].some(r => VIEWPORT_CSS.test(r.cssText)); } catch { return true; } });
    // An app on a dev server can draw after 'load' (Vite + React did: 0 boxes read, then a full screenshot).
    // Wait until the page has visible text and the DOM has been quiet for 200ms, at most 4s.
    if (!still) await new Promise(done => {
      const t0 = Date.now(); let last = t0;
      const mo = new MutationObserver(() => { last = Date.now(); });
      mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      const tick = () => {
        const now = Date.now(), drawn = (document.body?.innerText || '').trim() !== '' || now - t0 > 1500;
        if ((drawn && now - last >= 200) || now - t0 > 4000) { mo.disconnect(); done(); }
        else setTimeout(tick, drawn ? Math.max(5, last + 200 - now) : 50);   // wake when the 200ms can have passed, not on the next 50ms step
      };
      tick();
    });
    const tall = document.documentElement.scrollHeight > innerHeight + 40;
    if (tall && (!still || reacts())) {
      for (let y = innerHeight, n = 0; y < document.documentElement.scrollHeight && n < 80; y += innerHeight, n++) {
        scrollTo(0, y);
        await new Promise(r => setTimeout(r, 25));
      }
      scrollTo(0, 0);
    }
    await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3000))]);   // a broken font must not hold the capture
    const pending = [...document.images].filter(img => img.getAttribute('src') && !img.complete);
    if (pending.length) {
      await Promise.race([
        Promise.all(pending.map(img => new Promise(r => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); }))),
        new Promise(r => setTimeout(r, 1200)),
      ]);
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

// A capture that stops answering must fail with a clear message, never hang. PIN_CAPTURE_MS sets the limit.
const CAPTURE_MS = () => +process.env.PIN_CAPTURE_MS || 60000;
const STUCK = (stage, ms) => `The page capture stopped answering while it was ${stage}, after ${Math.round(ms / 1000)}s. Run the command again. If it stops again, run \`nailr doctor\`, or set PIN_CHROME_PATH to another Chrome, Edge or Brave.`;

// Full-page snapshot, cut into sharp parts. Returns { pages, route, lint, timing }.
// Measured: a start takes about 0.3 to 1.5s and a tab opens in under 1.1s, even with 5 browsers at once. About 1 tab
// in 24 never opens (Playwright and Brave, cause not found). A step that passes its limit here means a wedged browser:
// it is dropped and the capture runs once more on a fresh one, instead of waiting out the full limit.
const EARLY = () => ({ 'starting the browser': +process.env.PIN_START_MS || 15000, 'opening a tab': +process.env.PIN_TAB_MS || 5000 });
async function capture(opts = {}) {
  try { return await attempt(opts, true); }
  catch (e) {
    if (e.code !== 'CAPTURE_STUCK' || !e.early) throw e;
    console.error(`The browser stopped answering while it was ${e.stage}. Trying once more with a fresh one.`);
    // A pool getter hands out a new browser after reset(); a browser object that was passed in is closed, so launch one.
    return attempt(typeof opts.browser === 'function' ? opts : { ...opts, browser: undefined }, false);
  }
}
async function attempt(opts, early) {
  const at = { stage: 'starting the browser', browser: null, ctx: null }, ms = CAPTURE_MS(), limit = EARLY();
  const stuck = (wait, isEarly) => Object.assign(new Error(STUCK(at.stage, wait)), { code: 'CAPTURE_STUCK', early: isEarly, stage: at.stage });
  let timer, watch;
  const limits = new Promise((_, reject) => {
    timer = setTimeout(() => reject(stuck(ms, false)), ms);
    // Each early step is timed from when it starts.
    let seen = at.stage, since = Date.now();
    if (early) watch = setInterval(() => {
      if (at.stage !== seen) { seen = at.stage; since = Date.now(); }
      const max = limit[seen];
      if (max && max < ms && Date.now() - since > max) reject(stuck(max, true));
    }, 100);
  });
  const work = captureOnce(opts, at);
  try { return await Promise.race([work, limits]); }
  catch (e) {
    if (e.code === 'CAPTURE_STUCK') {
      work.catch(() => {});                                   // the stuck call may still settle later; nobody waits for it
      opts.browser?.reset?.();                                // the pool must not hand out the stuck start or the wedged browser again
      // A wedged browser is closed, even a warm one. Close can hang too. A retry does not wait for it.
      const closing = Promise.race([Promise.all([at.ctx?.close(), at.browser?.close()].map(p => p?.catch(() => {}))), new Promise(r => setTimeout(r, 3000))]);
      if (!e.early) await closing;
    }
    throw e;
  } finally { clearTimeout(timer); clearInterval(watch); }
}
// A browser that was handed in (a warm pool) keeps one new tab ready for its next capture, because a tab takes about
// 90 to 170ms to open. Each tab still has its own new context, so no cookie, storage or cache carries from one round to the next.
const spares = new WeakMap();
async function openTab(browser, width, at = {}) {
  // Reduced motion: a still picture wants the page at rest, so intros and splash screens that honour it are skipped.
  const ctx = at.ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 800 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  try { return { ctx, page: await ctx.newPage() }; } catch (e) { await ctx.close().catch(() => {}); throw e; }
}
function keepSpare(browser, width) {
  if (!browser.isConnected?.()) return;
  const tab = openTab(browser, width); tab.catch(() => {});
  spares.set(browser, { width, tab });
}
async function takeTab(browser, width, at) {
  const s = spares.get(browser); spares.delete(browser);
  const t = s && await s.tab.catch(() => null);
  if (t && s.width === width && !t.page.isClosed()) { at.ctx = t.ctx; return t; }
  if (t) t.ctx.close().catch(() => {});
  return openTab(browser, width, at);
}
async function captureOnce({ url, width = 1100, lint = false, lintRules, browser: g } = {}, at = {}) {
  const t0 = performance.now();
  const pooled = typeof g === 'function', warm = pooled ? !!g.warm?.() : !!(g && g.isConnected && g.isConnected());
  const given = pooled ? await g() : g;                                 // a pool getter or a browser
  const browser = at.browser = given || await launchBrowser();
  at.stage = 'opening a tab';
  const tTab = performance.now();
  const { ctx, page } = await (given ? takeTab(browser, width, at) : openTab(browser, width, at));
  const tabMs = +(performance.now() - tTab).toFixed(1);
  try {
    const seen = await watchRuntime(page, 'load');
    at.stage = 'loading the page';
    const tGoto = performance.now();
    const answer = await page.goto(url, { waitUntil: 'load' });
    const gotoMs = +(performance.now() - tGoto).toFixed(1);
    const { pages, route, view, lint: found, ms } = await readPage(page, { lint, lintRules }, at);
    return { pages, route, view, lint: found, status: answer?.status() || 0, runtime: await seen.events(), timing: { totalMs: +(performance.now() - t0).toFixed(1), tabMs, gotoMs, ...ms, warm } };
  } finally {
    await ctx.close().catch(() => {});
    if (!given) await browser.close(); else keepSpare(browser, width);
  }
}

// Reads an open page into { pages, route, lint }: wait until it is at rest, read the boxes, then take the picture in parts.
async function readPage(page, { lint = false, lintRules } = {}, at = {}) {
  at.stage = 'waiting for fonts and images';
  const tSettle = performance.now();
  await settle(page);
  const settleMs = +(performance.now() - tSettle).toFixed(1);
  at.stage = 'reading the page';
  const tExt = performance.now();
  const found = await readBoxes(page, { lint, viewport: false, lintRules });
  const extractMs = +(performance.now() - tExt).toFixed(1);
  // A long page is cut into parts so every part stays sharp. Cuts fall between lines, never through one.
  const PART = 3000, cuts = [0];
  while (found.H - cuts.at(-1) > PART * 1.25) {
    let c = cuts.at(-1) + PART;
    for (let i = 0; i < 20; i++) { const b = found.out.find(b => b.h < 600 && b.y < c && b.y + b.h > c); if (!b) break; c = Math.floor(b.y) - 1; }
    cuts.push(c > cuts.at(-1) + 500 ? c : cuts.at(-1) + PART);
  }
  const parts = cuts.map((top, i) => ({ top, h: (cuts[i + 1] ?? found.H) - top }));
  const pages = [];
  at.stage = 'taking the picture';
  const tShot = performance.now();
  for (const [i, { top, h }] of parts.entries()) {
    const data = await page.screenshot({ fullPage: true, clip: { x: 0, y: top, width: found.W, height: h }, animations: 'disabled' });
    pages.push({ type: 'image/png', data, boxes: [], w: found.W, h, top, joined: i < parts.length - 1 });
  }
  const shotMs = +(performance.now() - tShot).toFixed(1);
  for (const { i, b } of inPart(found.out, parts, found.W)) pages[i].boxes.push(b);
  return { pages, route: found.route, view: found.view, lint: inPart(found.lint, parts, found.W).map(({ i, b }) => ({ page: i, ...b })), ms: { settleMs, extractMs, shotMs } };
}

// USE mode: the app runs in Nailr's own browser, and the tab sees it as a screencast. Input from the tab is played
// into the page in the order it came. read() takes the page as it is now, the same way a capture does.
const BUTTON = { 0: 'left', 1: 'middle', 2: 'right' };
async function openUse({ url, width = 1100, height = 800, browser, onFrame, onMoves }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  try {
    const page = await ctx.newPage(), seen = await watchRuntime(page, 'use');   // everything that goes wrong while the reviewer uses the app
    const cdp = await ctx.newCDPSession(page);
    const moves = onMoves && await watchMoves(page, cdp, onMoves);              // before the page loads, so its first moves are seen too
    await page.goto(url, { waitUntil: 'load' });
    let streaming = false;
    cdp.on('Page.screencastFrame', ({ data, sessionId, metadata }) => { if (streaming) onFrame(data, metadata); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); });
    const play = async () => { await cdp.send('Page.stopScreencast').catch(() => {}); streaming = true; return cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: width * 2, maxHeight: 4000 }); };
    await play();
    const n = v => (Number.isFinite(+v) ? +v : 0), at = e => page.mouse.move(n(e.x), n(e.y));
    const input = async e => {
      if (!e || typeof e !== 'object') return;
      if (e.t === 'move') return at(e);
      if (e.t === 'down' || e.t === 'up') { await at(e); return page.mouse[e.t]({ button: BUTTON[e.b] || 'left', clickCount: Math.min(3, Math.max(1, n(e.c) || 1)) }); }
      if (e.t === 'wheel') { await at(e); return page.mouse.wheel(n(e.dx), n(e.dy)); }
      if (e.t === 'kd' || e.t === 'ku') return page.keyboard[e.t === 'kd' ? 'down' : 'up'](String(e.k || '').slice(0, 32)).catch(() => {});   // a key name Playwright does not know is dropped
      if (e.t === 'text') return page.keyboard.insertText(String(e.s || '').slice(0, 5000));
    };
    const resize = h => page.setViewportSize({ width, height: Math.round(h) });
    const read = async opts => ({ ...await readPage(page, opts), runtime: await seen.events() });
    // stop() before read: no frame may reach the tab while it reloads, or the half-sent frame shows as a console error.
    const stop = () => { streaming = false; return cdp.send('Page.stopScreencast').catch(() => {}); };
    // The pictures for motion tuning. The page is laid bare for a moment, and the tab must not see that.
    const shoot = async id => { streaming = false; try { return await moves.shoot(id); } finally { streaming = true; } };
    return { input, resize, read, stop, play, shoot, spot: id => moves.spot(id), close: () => ctx.close().catch(() => {}) };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}

// The corner button a reviewer presses in --live mode. Lives in the page, outside every box we extract.
const SNAP_SCRIPT = () => {
  if (window.top !== window) return;
  const add = () => {
    if (window.__pinSnapped || !document.body || document.querySelector('[data-nailr]')) return;
    const b = document.createElement('button');
    b.setAttribute('data-nailr', ''); b.type = 'button'; b.textContent = 'Snap for Nailr (Ctrl+Shift+S)';
    b.style.cssText = 'all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;padding:10px 16px;border-radius:999px;background:#05202b;color:#7fe0ff;font:600 13px system-ui,sans-serif;box-shadow:0 2px 10px #0006;cursor:pointer';
    b.onclick = () => window.__pinSnap();
    document.body.append(b);
  };
  window.__pinSnap = () => { window.__pinSnapped = true; document.querySelectorAll('[data-nailr]').forEach(n => n.remove()); window.pinSnap?.(); };
  addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && (e.key === 'S' || e.key === 's')) { e.preventDefault(); window.__pinSnap(); } }, true);
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', add); else add();
  new MutationObserver(add).observe(document.documentElement, { childList: true, subtree: true });
};

// --live: a real Chrome window with its own lasting profile (logins stick). The reviewer browses, opens the popup they
// mean, presses Snap; we take exactly what is on screen (fixed modals included) with viewport-relative boxes.
async function captureLive({ url, width, lint = false, lintRules, freshProfile = false, headless = false, profileDir, onPage } = {}) {
  const dir = profileDir || (freshProfile ? fs.mkdtempSync(path.join(os.tmpdir(), 'pin-chrome-')) : path.join(require('./paths').homeDir(), 'chrome'));
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await launchProfile(dir, { headless, viewport: width ? { width, height: width < 600 ? 844 : 800 } : null });
  try {
    let snapped;
    const snap = new Promise((resolve, reject) => {
      snapped = resolve;
      const gone = () => reject(new Error('The capture window closed before Snap was pressed. Nothing to review.'));
      ctx.on('close', gone);
      // On macOS closing the last window leaves the browser running, so the context never closes. Count tabs instead.
      const watch = pg => pg.on('close', () => setTimeout(() => { if (!ctx.pages().length) gone(); }, 300));
      ctx.pages().forEach(watch); ctx.on('page', watch);
    });
    snap.catch(() => {});   // a close during page load must not crash the process before we await it
    await ctx.exposeBinding('pinSnap', ({ page }) => { snapped(page); });
    await ctx.addInitScript(SNAP_SCRIPT);
    const first = ctx.pages()[0] || await ctx.newPage();
    await first.goto(url, { waitUntil: 'load' });
    if (onPage) await onPage(first);
    const page = await snap;
    await page.evaluate(() => document.fonts.ready);
    const found = await readBoxes(page, { lint, viewport: true, lintRules });
    const data = await page.screenshot({ animations: 'disabled' });
    const part = { top: 0, h: found.H }, pages = [{ type: 'image/png', data, boxes: [], w: found.W, h: found.H, top: 0, joined: false }];
    for (const { b } of inPart(found.out, [part], found.W)) pages[0].boxes.push(b);
    return { pages, route: found.route, url: found.url, lint: inPart(found.lint, [part], found.W).map(({ b }) => ({ page: 0, ...b })) };
  } finally {
    await ctx.close().catch(() => {});
    if (freshProfile && !profileDir) fs.rmSync(dir, { recursive: true, force: true });
  }
}

// PDF: the pypdfium2 fast path when a Python helper exists. No native npm packages.
// A clone keeps it in <repo>/.venv; an npm or npx install cannot write there, so it lives in ~/.nailr/venv.
const venvPy = d => path.join(d, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const pdfPython = root => [path.join(root, '.venv'), path.join(require('./paths').homeDir(), 'venv')].map(venvPy).find(f => fs.existsSync(f)) || venvPy(path.join(require('./paths').homeDir(), 'venv'));
function renderPdf(file, tmp, root) {
  const py = pdfPython(root), venv = path.dirname(path.dirname(py));
  if (!fs.existsSync(py)) throw new Error(`PDF needs the optional Python helper. Run: python3 -m venv ${venv} && ${path.join(venv, 'bin/pip')} install pypdfium2`);
  execFileSync(py, [path.join(root, 'pdf.py'), file, tmp]);
  const { textSum } = require('./diff');
  const pages = [];
  for (let n = 1; fs.existsSync(`${tmp}/page-${n}.png`); n++) {
    const data = fs.readFileSync(`${tmp}/page-${n}.png`), pw = data.readUInt32BE(16), ph = data.readUInt32BE(20);
    const boxes = fs.readFileSync(`${tmp}/page-${n}.txt`, 'utf8').split('\n').filter(Boolean).map(l => {
      const [x, y, w, h, ...t] = l.split('\t'), text = t.join(' ');
      return { x: +x, y: +y, w: +w, h: +h, text, where: `page ${n}`, sum: textSum(text) };
    });
    pages.push({ type: 'image/png', data, boxes, w: 900, h: Math.round(900 * ph / pw) });
  }
  return pages;
}

// Re-encode PNG pictures as WebP in the browser, at the same pixel size. For the review file: about 5x smaller
// for a page with photos, about half for a text page, and text stays sharp. '' for a picture that did not encode.
async function toWebp(browser, pngs, quality = 0.82, lanes = 4) {
  const out = new Array(pngs.length).fill(''); let next = 0;
  const lane = async () => {
    const page = await browser.newPage();
    try {
      while (next < pngs.length) {
        const i = next++;
        out[i] = await page.evaluate(async ([src, q]) => {
          const im = new Image(); im.src = src; await im.decode();
          const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0);
          const d = c.toDataURL('image/webp', q); return d.startsWith('data:image/webp') ? d : '';
        }, ['data:image/png;base64,' + pngs[i].toString('base64'), quality]).catch(() => '');
      }
    } finally { await page.close().catch(() => {}); }
  };
  await Promise.all(Array.from({ length: Math.min(lanes, pngs.length) }, lane));
  return out;
}

module.exports = { capture, captureLive, openUse, renderPdf, pdfPython, launchBrowser, createBrowserPool, detectBrowser, extract, toWebp, watchRuntime, redact, cleanUrl, lockedProfile, NO_BROWSER };
