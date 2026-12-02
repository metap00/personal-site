#!/usr/bin/env node
// Label layout check for the 3D route, across widths, in one browser session.
// For every width it turns the view to each position the turn buttons can reach (read from the
// scene itself, so the test follows the code) and reports which waypoint labels are hidden,
// which come closer than 2 px to the screen edge, and which overlap. Every position is looked at
// with the slow drift of the view at both of its ends.
// Usage: node labels.mjs --url URL [--widths 320,360,...] [--turns stops | --turns 0,-18.33,...]
//        [--between N]      N more angles between neighbouring stops (what a drag can reach)
//        [--max-hidden N --from W]   fail when more than N labels are hidden at widths of W px and up
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); if (i === -1) return d; const v = args[i + 1]; return v === undefined || v.startsWith('--') ? true : v; };
const url = opt('url');
if (!url || url === true) { console.error('usage: node labels.mjs --url URL [--widths ...] [--turns stops|a,b,c] [--between N] [--max-hidden N --from W]'); process.exit(2); }
const widths = String(opt('widths', '320,340,360,375,390,393,402,412,430,440,480,540,599,600,700,768,820,900,991,992,1024,1100,1180,1280,1366,1440,1536,1680,1920')).split(',').map(Number);
const turnsArg = String(opt('turns', 'stops'));
const between = Number(opt('between', 0));
const maxHidden = opt('max-hidden', null) === null ? null : Number(opt('max-hidden'));
const fromWidth = Number(opt('from', 0));
// The drift of the resting view is sin(clock * 0.24). These two moments are its two ends.
const CLOCKS = [Math.PI / 2 / 0.24, 3 * Math.PI / 2 / 0.24];
const profile = mkdtempSync(join(tmpdir(), 'labels-chrome-'));
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); }); chrome.on('exit', () => rej(new Error('chrome exited'))); });
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const listeners = [];
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } else for (const l of listeners) l(m); };
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const i = id++; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Page.enable'); await S('Runtime.enable');
await S('Emulation.setDeviceMetricsOverride', { width: widths[0], height: 800, deviceScaleFactor: 1, mobile: false });
await S('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__sceneTest = true;' });
const loaded = new Promise((r) => listeners.push((m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') r(); }));
await S('Page.navigate', { url }); await loaded;
const ev = async (expression) => { const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
await ev('document.fonts.ready.then(() => true)');
await new Promise((r) => setTimeout(r, 1200));
const names = await ev(`Array.prototype.map.call(document.querySelectorAll('.pt .pt-t'), function (e) { return e.textContent.replace(/\\s+/g, ' ').trim(); })`);
const short = (i) => `${i}=${(names[i - 1] || '?').split(' ').slice(0, 2).join(' ')}`;
const deg = (rad) => Math.round(rad * 180 / Math.PI * 100) / 100;
// The positions the buttons reach: whole steps from the resting view, held inside the limits.
function stops(info) {
  const out = new Set();
  for (let k = -12; k <= 12; k++) out.add(deg(Math.min(info.turnMax, Math.max(info.turnMin, k * info.turnStep))));
  let list = [...out].sort((a, b) => a - b);
  if (between > 0) {
    const more = [];
    for (let i = 0; i < list.length - 1; i++) for (let j = 1; j <= between; j++) more.push(Math.round((list[i] + (list[i + 1] - list[i]) * j / (between + 1)) * 100) / 100);
    list = [...list, ...more].sort((a, b) => a - b);
  }
  return list;
}
let bad = 0;
const worst = new Map(); // width -> most labels hidden at any tested position
for (const w of widths) {
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: w >= 992 ? 800 : 780, deviceScaleFactor: 1, mobile: false });
  await new Promise((r) => setTimeout(r, 260));
  const info = await ev('window.__scene.at(8, 0), window.__scene.info()');
  const turns = turnsArg === 'stops' ? stops(info) : turnsArg.split(',').map(Number);
  for (const turn of turns) {
    const r = { hidden: [], off: [], clash: [], sides: '', overflowX: 0 };
    for (const clock of CLOCKS) {
      const one = await ev(`new Promise(function (done) { window.__scene.at(${clock}, ${turn}); requestAnimationFrame(function () { setTimeout(function () {
        var W = innerWidth, pts = Array.prototype.slice.call(document.querySelectorAll('.pt')), hidden = [], off = [], boxes = [], clash = [];
        pts.forEach(function (p, i) {
          var l = p.querySelector('.pt-label').getBoundingClientRect();
          if (p.classList.contains('pt-bare') || !p.classList.contains('pt-on')) { hidden.push(i + 1); return; }
          if (l.left < 2 || l.right > W - 2) off.push((i + 1) + '@' + Math.round(l.left) + '..' + Math.round(l.right));
          boxes.push([i + 1, l.left, l.top, l.right, l.bottom]);
        });
        for (var a = 0; a < boxes.length; a++) for (var b = a + 1; b < boxes.length; b++) {
          var x = boxes[a], y = boxes[b];
          if (x[1] < y[3] && x[3] > y[1] && x[2] < y[4] && x[4] > y[2]) clash.push(x[0] + '+' + y[0]);
        }
        var p = window.__scene.probe();
        done({ hidden: hidden, off: off, clash: clash, sides: (p.side || []).join(''), overflowX: document.documentElement.scrollWidth - W });
      }, 60); }); })`);
      for (const h of one.hidden) if (!r.hidden.includes(h)) r.hidden.push(h);
      for (const o of one.off) if (!r.off.includes(o)) r.off.push(o);
      for (const c of one.clash) if (!r.clash.includes(c)) r.clash.push(c);
      r.sides = one.sides; r.overflowX = Math.max(r.overflowX, one.overflowX);
    }
    r.hidden.sort((a, b) => a - b);
    worst.set(w, Math.max(worst.get(w) || 0, r.hidden.length));
    const tooMany = maxHidden !== null && w >= fromWidth && r.hidden.length > maxHidden;
    const ok = !r.off.length && !r.clash.length && r.overflowX <= 0 && !tooMany;
    if (!ok) bad++;
    console.log(`${ok ? (r.hidden.length ? 'note' : 'ok  ') : 'FAIL'} ${String(w).padStart(4)}px turn ${String(turn).padStart(6)}  hidden [${r.hidden.map(short).join(', ')}] near edge [${r.off}] overlapping [${r.clash}] sides ${r.sides}`);
  }
}
console.log('most labels hidden at one position, by width: ' + [...worst].map(([w, n]) => `${w}:${n}`).join(' '));
ws.close(); chrome.kill('SIGKILL'); rmSync(profile, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
