// The review file: one static HTML page with every round's picture, pins, notes, replies and measured results.
// Pure. It makes no network request when opened (a CSP forbids it), and every string from a note or reply is escaped.
const { svg: markSvg } = require('./mark');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RESULTS = ['FIXED', 'PASS', 'ANSWERED', 'HELD', 'OK', 'BROKEN', 'FAIL', 'UNCHANGED', 'NO REPLY', 'CHECK'];
const GOOD = new Set(['FIXED', 'PASS', 'ANSWERED', 'HELD', 'OK']);
const KIND = { fix: 'Fix', ask: 'Explain', keep: 'Keep' };
const num = v => Math.max(0, Math.min(1, +v || 0));
const pc = v => +(num(v) * 100).toFixed(3) + '%';

// A result word from the tab is kept only when it is one of the known words.
const cleanResult = r => (RESULTS.includes(String(r || '').toUpperCase()) ? String(r).toUpperCase() : '');

const CSS = `
:root{--sans:"Hubot",system-ui,-apple-system,"Segoe UI",sans-serif;--mono:"GeistMono",ui-monospace,Menlo,Consolas,monospace;--ease:cubic-bezier(.23,1,.32,1);
--stage:#000;--bar:#09090C;--panel:#0B0B0D;--ink:#F2F2F2;--ink2:rgba(242,242,242,.64);--ink3:rgba(242,242,242,.4);--hair:rgba(255,255,255,.11);--line:rgba(255,255,255,.2);
--cyan:#3FD2FB;--mint:#00F5A0;--fix:#FF7121;--ask:#FFC53D;--keep:#00F5A0;--alarm:#FF3B5C}
*{box-sizing:border-box}html,body{margin:0;height:100%}body{background:var(--stage);color:var(--ink);font:450 13px/1.45 var(--sans);display:grid;grid-template-rows:48px 1fr;overflow:hidden}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.sep{display:inline-block;flex:none;width:2px;height:2px;margin:0 8px;vertical-align:middle;background:currentColor;opacity:.7}
header{display:flex;align-items:center;gap:16px;padding:0 16px;background:var(--bar);border-bottom:1px solid var(--hair);white-space:nowrap;min-width:0}
header .brand{display:inline-flex;align-items:center;gap:8px;flex:none}header b{font:600 10.5px/1 var(--mono);letter-spacing:.08em}header h1{margin:0;font-size:12.5px;font-weight:600;letter-spacing:-.015em;overflow:hidden;text-overflow:ellipsis}
.tag{height:18px;padding:0 5px;border-radius:2px;display:inline-flex;align-items:center;font:500 10.5px/1 var(--mono);color:var(--ink2);box-shadow:inset 0 0 0 1px var(--line);white-space:nowrap}
nav{margin-left:auto;display:flex;gap:16px}nav button{display:flex;align-items:center;gap:7px;font-weight:600;font-size:12.5px;color:var(--ink3);transition:color 200ms var(--ease)}
nav button i{width:7px;height:7px;background:currentColor;opacity:.5}nav button[aria-pressed=true]{color:var(--ink)}nav button[aria-pressed=true] i{background:var(--cyan);opacity:1;box-shadow:0 0 8px var(--cyan)}
header small{font:400 11px/1 var(--mono);color:var(--ink3)}
section{display:none;grid-template-columns:minmax(0,1fr) 380px;min-height:0}section.on{display:grid}
.stage{overflow:auto;padding:28px 36px 60px;background-image:linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px);background-size:36px 36px}
.sheet{position:relative;max-width:920px;margin:0 auto 20px;background:#fff}.sheet img{display:block;width:100%;height:auto}
.box{position:absolute;box-shadow:0 0 0 1px var(--c);background:color-mix(in srgb,var(--c) 7%,transparent);transition:background 200ms var(--ease),box-shadow 200ms var(--ease)}
.box i{position:absolute;width:5px;height:5px;margin:-2.5px;background:var(--c)}.box.pt{width:9px;height:9px;margin:-4.5px;background:var(--c)}
.box.hot{background:color-mix(in srgb,var(--c) 18%,transparent);box-shadow:0 0 0 1px var(--c),0 0 16px color-mix(in srgb,var(--c) 60%,transparent)}
.badge{position:absolute;transform:translate(-3px,-50%);height:15px;padding:0 4px;display:inline-flex;align-items:center;gap:5px;background:#0B0B0D;color:#F2F2F2;font:600 9.5px/1 var(--mono);box-shadow:inset 0 0 0 1px var(--c);white-space:nowrap}
.badge em,.row em{font-style:normal;color:var(--ink2)}.good{color:var(--mint)!important}.bad{color:var(--alarm)!important}
aside{overflow:auto;background:var(--panel);border-left:1px solid var(--hair)}
.sec{padding:14px 18px;border-bottom:1px solid var(--hair)}.lab{display:flex;justify-content:space-between;font-size:11.5px;color:var(--ink3);margin-bottom:8px}
.kv{display:flex;gap:16px;font-size:11.5px;color:var(--ink3)}.kv strong{font:500 11px/1 var(--mono);color:var(--ink);margin-left:6px}
.row{display:block;width:100%;text-align:left;padding:12px 18px;border-bottom:1px solid var(--hair);transition:background 200ms var(--ease)}.row:hover,.row.hot{background:rgba(255,255,255,.035)}
.row .h{display:flex;align-items:center;gap:8px;font:600 10.5px/1 var(--mono);margin-bottom:7px}.row .h i{width:7px;height:7px;background:var(--c)}.row .h .sep{margin:0}.row .h em{margin-left:auto}
.row p{margin:0;font-size:13px}.row .re{margin-top:7px;padding-left:10px;border-left:1px solid var(--line);color:var(--ink2);font-size:12.5px}.row .re span{display:block;font:500 10.5px/1.6 var(--mono);color:var(--ink3)}
.ev{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.ev.wide{grid-template-columns:1fr}.fig{display:grid;gap:6px;align-content:start}.cap{font:500 10.5px/1 var(--mono);color:var(--ink3)}
.fig canvas{display:block;width:100%;height:auto;max-height:120px;object-fit:contain;object-position:left top;background:#fff;box-shadow:0 0 0 1px var(--line)}
.fx{display:grid;gap:6px;margin-top:8px;font-size:12px}.fx>span{display:flex;align-items:baseline;gap:6px;color:var(--ink3);min-width:0}.fx code{font:500 11.5px/1.3 var(--mono);color:var(--ink);overflow-wrap:anywhere}
.fx .tag{margin-left:auto}.fx .lab{margin:4px 0 0}
.row:has(+details){border-bottom:0;padding-bottom:8px}details{padding:0 18px 12px;border-bottom:1px solid var(--hair);font-size:12.5px;color:var(--ink2)}summary{cursor:pointer;font-weight:600;color:var(--ink3)}details p{margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.none{padding:18px;color:var(--ink3);font-size:12.5px}ol{margin:0;padding-left:18px;color:var(--ink2);font-size:12.5px}
@media(max-width:860px){body{overflow:auto;display:block}section.on{display:block}aside{border-left:0}header small{display:none}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}`;

const JS = `(function(){var v=[].slice.call(document.querySelectorAll('section')),b=[].slice.call(document.querySelectorAll('nav button')),at=v.length-1;
function go(i){at=Math.max(0,Math.min(v.length-1,i));v.forEach(function(s,k){s.classList.toggle('on',k===at)});b.forEach(function(x,k){x.setAttribute('aria-pressed',k===at)})}
b.forEach(function(x,k){x.onclick=function(){go(k)}});addEventListener('keydown',function(e){if(e.key==='ArrowLeft')go(at-1);if(e.key==='ArrowRight')go(at+1)});
function hot(id,on){[].forEach.call(document.querySelectorAll('[data-p="'+id+'"]'),function(n){n.classList.toggle('hot',on)})}
[].forEach.call(document.querySelectorAll('[data-p]'),function(n){n.onmouseenter=function(){hot(n.dataset.p,true)};n.onmouseleave=function(){hot(n.dataset.p,false)};
if(n.classList.contains('row'))n.onclick=function(){var t=n.closest('section').querySelector('.box[data-p="'+n.dataset.p+'"]');if(t)t.scrollIntoView({block:'center',behavior:'smooth'})}});[].forEach.call(document.querySelectorAll('canvas[data-r]'),function(c){var s=v[+c.dataset.s],im=s&&s.querySelector('.sheet[data-pg="'+c.dataset.pg+'"] img');if(!im)return;
function draw(){var r=c.dataset.r.split(',').map(Number),W=im.naturalWidth,H=im.naturalHeight,p=.015,x=Math.max(0,r[0]-p),y=Math.max(0,r[1]-p*W/H),w=Math.min(1-x,r[2]+2*p),h=Math.min(1-y,r[3]+2*p*W/H);
c.width=Math.max(1,Math.round(w*W));c.height=Math.max(1,Math.round(h*H));if(c.width>2.5*c.height)c.closest('.ev').classList.add('wide');c.getContext('2d').drawImage(im,x*W,y*H,w*W,h*H,0,0,c.width,c.height)}if(im.complete&&im.naturalWidth)draw();else im.addEventListener('load',draw)});go(at)})();`;

// r: { name, made, views: [{ label, title, at, overall, overallReply, pages: [dataUrl | ''], pins: [{ label, kind, note, reply, result, page, x, y, w, h, ev }] }], rules: [text], fonts: { sans, mono } }
// ev (last round's pins only): { was: rect in the view before, now: rect in this view, facts: [[name, was, now]], claims: [{ prop, was, now, seenNow, ok }], want: [{ prop, goal, seen, ok }] }
const rect = r => [r.x, r.y, r.w, r.h].map(num).join(',');
const crop = (s, r, cap) => (r && r.w > 0 && r.h > 0 ? `<span class="fig"><canvas data-s="${s}" data-pg="${r.page | 0}" data-r="${rect(r)}"></canvas><span class="cap">${esc(cap)}</span></span>` : '');
// A claim with no before value shows only its after value.
const pair = (k, a, b, tail = '', only = false) => `<span><span>${esc(k)}:</span>${only ? '' : `<code>${esc(a || '(none)')}</code><span>→</span>`}<code>${esc(b || '(none)')}</code>${tail}</span>`;
function evHtml(ev, vi, before) {
  if (!ev) return '';
  const pics = crop(vi - 1, ev.was, before) + crop(vi, ev.now, 'Now');
  const facts = (ev.facts || []).map(f => pair(...f)).join('');
  const claims = (ev.claims || []).map(c => pair(c.prop, c.was, c.now, (c.ok === true ? '<span class="tag good">MATCHES</span>'
    : c.ok === false ? `<span class="tag bad">MEASURED ${esc(c.seenNow || '(none)')}</span>` : '<span class="tag">NOT MEASURED</span>'), !c.was)).join('');
  const want = (ev.want || []).map(w => pair(w.prop, '', w.goal, (w.ok === true ? `<span class="tag good">MEASURED ${esc(w.seen)}</span>`
    : w.ok === false ? `<span class="tag bad">MEASURED ${esc(w.seen || '(none)')}</span>` : '<span class="tag">NOT MEASURED</span>'), true)).join('');
  return (pics ? `<span class="ev">${pics}</span>` : '') + (want ? `<span class="fx"><span class="lab">Done when</span>${want}</span>` : '') + (facts ? `<span class="fx">${facts}</span>` : '') + (claims ? `<span class="fx"><span class="lab">Agent says</span>${claims}</span>` : '');
}
function reviewHtml(r) {
  const face = (fam, b64) => (b64 ? `@font-face{font-family:"${fam}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:100 900}` : '');
  const views = (r.views || []).map((v, vi) => {
    const pins = (v.pins || []).map((p, i) => ({ ...p, id: `${vi}-${i}`, result: cleanResult(p.result), c: `var(--${KIND[p.kind] ? p.kind : 'fix'})` }));
    const shown = w => (w === 'OK' ? 'ACCEPTED' : w);   // the tab's word for a pin the reviewer accepted
    const word = p => (p.result ? `<em class="${GOOD.has(p.result) ? 'good' : p.result === 'BROKEN' || p.result === 'FAIL' ? 'bad' : ''}">${shown(p.result)}</em>` : '');
    const sheets = (v.pages || []).map((src, pi) => src ? `<div class="sheet" data-pg="${pi}"><img src="${esc(src)}" alt="Page ${pi + 1} in ${esc(v.title)}">${pins.filter(p => (p.page || 0) === pi).map(p => {
      const area = p.w > 0 && p.h > 0, pos = `left:${pc(p.x)};top:${pc(p.y)}`;
      return `<div class="box${area ? '' : ' pt'}" data-p="${p.id}" style="--c:${p.c};${pos}${area ? `;width:${pc(p.w)};height:${pc(p.h)}` : ''}">${area ? '<i style="left:0;top:0"></i><i style="left:100%;top:0"></i><i style="left:0;top:100%"></i><i style="left:100%;top:100%"></i>' : ''}</div>`
        + `<span class="badge" data-p="${p.id}" style="--c:${p.c};${pos}">${esc(p.label)}</span>`;
    }).join('')}</div>` : '').join('');
    const tally = {}; pins.forEach(p => { if (p.result) tally[shown(p.result)] = (tally[shown(p.result)] || 0) + 1; });
    const rows = pins.map(p => `<button class="row" data-p="${p.id}" style="--c:${p.c}"><span class="h"><i></i>${esc(p.label)}<b class="sep"></b>${KIND[p.kind] || 'Fix'}${word(p)}</span><p>${esc(p.note) || 'No note'}</p>${p.reply ? `<p class="re"><span>Agent</span>${esc(p.reply)}</p>` : ''}${evHtml(p.ev, vi, (r.views[vi - 1] || {}).title || 'Before')}</button>${p.detail ? `<details><summary>Details</summary><p>${esc(p.detail)}</p></details>` : ''}`).join('');
    return `<section>${sheets ? `<div class="stage">${sheets}</div>` : '<div class="stage"><p class="none">Page pictures were left out of this file.</p></div>'}<aside>`
      + `<div class="sec"><div class="lab"><span>${esc(v.title)}</span><span>${esc(v.at || '')}</span></div><div class="kv"><span>Pins:<strong>${pins.length}</strong></span>${Object.entries(tally).map(([k, n]) => `<span>${k[0] + k.slice(1).toLowerCase()}:<strong>${n}</strong></span>`).join('')}</div></div>`
      + (v.overall ? `<div class="row" style="--c:var(--ink3)"><span class="h"><i></i>Overall note</span><p>${esc(v.overall)}</p>${v.overallReply ? `<p class="re"><span>Agent</span>${esc(v.overallReply)}</p>` : ''}</div>` : '')
      + (rows || '<p class="none">No pins in this round.</p>')
      + (r.rules?.length ? `<div class="sec"><div class="lab"><span>Rules the agent must follow</span><span>${r.rules.length}</span></div><ol>${r.rules.map(t => `<li>${esc(t)}</li>`).join('')}</ol></div>` : '')
      + `</aside></section>`;
  }).join('');
  return `<!doctype html>\n<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">`
    + `<title>${esc(r.name)} · review</title><style>${face('Hubot', r.fonts?.sans)}${face('GeistMono', r.fonts?.mono)}${CSS}</style>`
    + `<header><span class="brand">${markSvg(18)}<b>NAILR</b></span><h1>${esc(r.name)}</h1><span class="tag">READ ONLY</span><nav>${(r.views || []).map(v => `<button type="button" aria-pressed="false"><i></i>${esc(v.label)}</button>`).join('')}</nav><small>${esc(r.made || '')}</small></header>`
    + `${views}<script>${JS}</script></html>\n`;
}

module.exports = { reviewHtml, cleanResult, RESULTS };
