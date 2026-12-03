#!/usr/bin/env node
// Headless Chrome screenshot and page-check tool, CDP over WebSocket, no dependencies.
// Usage:
//   node shot.mjs --url URL --out out.png [--width 390] [--height 844] [--dpr 2] [--mobile]
//                 [--scheme dark|light] [--reduced-motion] [--wait 800] [--full] [--tiles]
//                 [--eval "expression"] [--storage key=value] [--scroll-to selector]
//                 [--media print]
// --full   one image of the whole page (can be very tall)
// --tiles  viewport-high slices of the whole page: out-01.png, out-02.png ...
// Prints console errors, failed requests and the --eval result as JSON on stdout.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  if (i === -1) return def;
  const v = args[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const url = opt('url');
const out = opt('out');
if (!url) { console.error('need --url'); process.exit(2); }
const width = Number(opt('width', 1440));
const height = Number(opt('height', 900));
const dpr = Number(opt('dpr', 1));
const mobile = !!opt('mobile', false);
const scheme = opt('scheme', null);
const reduced = !!opt('reduced-motion', false);
const wait = Number(opt('wait', 800));
const full = !!opt('full', false);
const tiles = !!opt('tiles', false);
const evalExpr = opt('eval', null);
const storage = opt('storage', null);
const scrollTo = opt('scroll-to', null);
const maxTiles = Number(opt('max-tiles', 12));
const overlap = Number(opt('overlap', 64));
const noJs = !!opt('no-js', false);
const pdf = opt('pdf', null);
const tabs = Number(opt('tab', 0));
const click = opt('click', null);
const axDump = !!opt('ax', false);
const initScript = opt('init', null);
const block = opt('block', null);
const media = opt('media', null); // 'print' lays the page out with its print styles

const profile = mkdtempSync(join(tmpdir(), 'shot-chrome-'));
const chrome = spawn('google-chrome', [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
  '--disable-background-networking', '--disable-sync', '--mute-audio',
  // Explicit software GL: the automatic fallback leaves part of a scrolled WebGL canvas black in screenshots.
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(' ').filter(Boolean) : []), 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const cleanup = () => { try { chrome.kill('SIGKILL'); } catch {} try { rmSync(profile, { recursive: true, force: true }); } catch {} };
const timer = setTimeout(() => { console.error('timeout'); cleanup(); process.exit(3); }, Number(opt('timeout', 60000)));

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d.toString();
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  chrome.on('exit', (c) => reject(new Error('chrome exited ' + c + '\n' + buf)));
});

const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1;
const pending = new Map();
const listeners = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  } else if (msg.method) {
    for (const l of listeners) l(msg);
  }
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);

const report = { url, console: [], failed: [], csp: [] };
listeners.push((msg) => {
  if (msg.sessionId !== sessionId) return;
  if (msg.method === 'Log.entryAdded') {
    const e = msg.params.entry;
    if (e.level === 'error' || e.level === 'warning') report.console.push(`${e.level}: ${e.text}${e.url ? ' @ ' + e.url : ''}`);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    report.console.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  } else if (msg.method === 'Runtime.consoleAPICalled') {
    if (['error', 'warning'].includes(msg.params.type)) report.console.push(`console.${msg.params.type}: ` + msg.params.args.map((a) => a.value ?? a.description).join(' '));
  } else if (msg.method === 'Network.loadingFailed') {
    report.failed.push(`${msg.params.errorText} ${msg.params.blockedReason || ''} (${msg.params.type})`);
  } else if (msg.method === 'Network.responseReceived') {
    const r = msg.params.response;
    if (r.status >= 400) report.failed.push(`${r.status} ${r.url}`);
  }
});

await S('Page.enable'); await S('Runtime.enable'); await S('Log.enable'); await S('Network.enable');
if (block) await S('Network.setBlockedURLs', { urls: String(block).split(',') });
await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
const features = [];
if (scheme) features.push({ name: 'prefers-color-scheme', value: scheme });
if (reduced) features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
if (features.length || media) await S('Emulation.setEmulatedMedia', { media: media || '', features });
if (mobile) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
if (noJs) await S('Emulation.setScriptExecutionDisabled', { value: true });
if (initScript) await S('Page.addScriptToEvaluateOnNewDocument', { source: String(initScript) });

const loaded = () => new Promise((resolve) => {
  const l = (msg) => { if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); resolve(); } };
  listeners.push(l);
});

if (storage) {
  // Set localStorage for the origin first, then reload so head scripts see it.
  let p = loaded();
  await S('Page.navigate', { url });
  await p;
  const [k, v] = String(storage).split('=');
  await S('Runtime.evaluate', { expression: `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)})` });
  report.console.length = 0; report.failed.length = 0;
}
const p = loaded();
await S('Page.navigate', { url });
await p;
await S('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });
await new Promise((r) => setTimeout(r, wait));
if (scrollTo) {
  await S('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(scrollTo)})?.scrollIntoView({block:'start'})` });
  await new Promise((r) => setTimeout(r, 400));
}

if (click) {
  await S('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(click)}).click()` });
  await new Promise((r) => setTimeout(r, 700));
}
for (let i = 0; i < tabs; i++) {
  await S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await new Promise((r) => setTimeout(r, 60));
}
if (tabs) await new Promise((r) => setTimeout(r, 300));
if (axDump) {
  await S('Accessibility.enable');
  const { nodes } = await S('Accessibility.getFullAXTree');
  report.ax = nodes.filter((n) => !n.ignored && n.role && !['none', 'generic', 'InlineTextBox', 'StaticText', 'LineBreak'].includes(n.role.value))
    .map((n) => `${n.role.value}${n.properties?.find((p) => p.name === 'level') ? ' ' + n.properties.find((p) => p.name === 'level').value.value : ''}: ${(n.name?.value || '').slice(0, 110)}`);
}
if (pdf) {
  const { data } = await S('Page.printToPDF', { printBackground: true, preferCSSPageSize: false, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.5, marginBottom: 0.5, marginLeft: 0.5, marginRight: 0.5 });
  writeFileSync(pdf, Buffer.from(data, 'base64'));
}
if (evalExpr) {
  const r = await S('Runtime.evaluate', { expression: evalExpr, awaitPromise: true, returnByValue: true });
  report.eval = r.exceptionDetails ? { error: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value;
}

const metrics = await S('Page.getLayoutMetrics');
const pageH = Math.ceil(metrics.cssContentSize.height);
const pageW = Math.ceil(metrics.cssContentSize.width);
report.page = { width: pageW, height: pageH, viewport: [width, height] };

if (out) {
  if (tiles) {
    // Scroll and capture the real viewport each time. Capturing beyond the viewport resizes the
    // layout for a moment, which flips media queries and restarts CSS animations.
    const step = height - overlap;
    const n = Math.min(maxTiles, Math.max(1, Math.ceil((pageH - overlap) / step)));
    report.tiles = [];
    await S('Runtime.evaluate', { expression: "document.documentElement.style.scrollBehavior = 'auto'" });
    for (let i = 0; i < n; i++) {
      await S('Runtime.evaluate', { expression: `window.scrollTo(0, ${i * step})` });
      await new Promise((r) => setTimeout(r, 180));
      const { data } = await S('Page.captureScreenshot', { format: 'png' });
      const f = out.replace(/\.png$/, '') + '-' + String(i + 1).padStart(2, '0') + '.png';
      writeFileSync(f, Buffer.from(data, 'base64'));
      report.tiles.push(f);
    }
  } else if (full) {
    const { data } = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: pageH, scale: 1 } });
    writeFileSync(out, Buffer.from(data, 'base64'));
  } else {
    const { data } = await S('Page.captureScreenshot', { format: 'png' });
    writeFileSync(out, Buffer.from(data, 'base64'));
  }
}
console.log(JSON.stringify(report, null, 1));
clearTimeout(timer);
ws.close();
cleanup();
process.exit(0);
