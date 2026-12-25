// Uses the built app like a person would, in headless Chrome (no window opens): picks options, types numbers, reads results.
//   node scripts/dev/drive-ui.mjs <webdir> <outdir> <script.json>
// script: [{ "open": "#m=machining" }, { "op": ["machining", "passes"] }, { "select": ["Speed given as", "V"] }, { "type": ["Final diameter", 60] },
//          { "click": "Step-by-step solution" }, { "read": ".outputs" }, { "shot": "name", "size": [1440, 900], "full": true },
//          { "file": "scripts/dev/check-turkish.js", "set": "globalThis.PART = [0, 4]", "to": "result.json" }]
// GPU=1 uses the real graphics card (needed for the films).
// Labels are matched by their beginning. The web folder can be dist/ or the one inside ManufSim.app.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const [web, outArg, file] = process.argv.slice(2);
const site = resolve(web);
const out = resolve(outArg);
mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  const f = join(site, decodeURIComponent(p === '/' ? '/index.html' : p));
  if (!f.startsWith(site) || !existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'manufsim-ui-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', ...(process.env.GPU ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = await new Promise((ok, bad) => {
  let s = '';
  const t = setTimeout(() => bad(new Error('Chrome did not start')), 20000);
  chrome.stderr.on('data', (d) => { s += d; const m = s.match(/DevTools listening on (ws:\S+)/); if (m) { clearTimeout(t); ok(m[1]); } });
});
const port = new URL(ws).port;
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const sock = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => { sock.onopen = ok; });
let id = 0;
const wait = new Map();
const errors = [];
sock.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise((ok) => { const i = ++id; wait.set(i, ok); sock.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'evaluate failed');
  return r.result.result.value;
};
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
await send('Runtime.enable');
await send('Page.enable');
const field = (label) => `(() => { const l = [...document.querySelectorAll('.inputs label')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); if (!l) throw new Error('no field ' + ${JSON.stringify(label)}); const d = l.closest('.fold:not(.open)'); if (d) d.querySelector('.fold-head').click(); return document.getElementById(l.htmlFor) ?? l.parentElement.querySelector('input,select'); })()`;
const setter = (proto, value) => `Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(String(value))})`;
let failed = false;
for (const step of JSON.parse(readFileSync(file, 'utf8'))) {
  try {
    if (step.open !== undefined) { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: base + step.open }); await sleep(900); }
    if (step.select) await evaluate(`(() => { const el = ${field(step.select[0])}; ${setter('HTMLSelectElement', step.select[1])}; el.dispatchEvent(new Event('change', { bubbles: true })); if (el.value !== ${JSON.stringify(step.select[1])}) throw new Error('no option ' + ${JSON.stringify(step.select[1])}); })()`);
    if (step.op) await evaluate(`(() => { const b = document.querySelector('.nav-item[data-mod="${step.op[0]}"][data-op="${step.op[1]}"]'); if (!b) throw new Error('no operation'); b.click(); })()`);
    if (step.type) await evaluate(`(() => { const el = ${field(step.type[0])}; el.focus(); ${setter('HTMLInputElement', step.type[1])}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); })()`);
    if (step.click) await evaluate(`(() => { const b = [...document.querySelectorAll('button,summary,[role=tab]')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(step.click)}) || x.title.startsWith(${JSON.stringify(step.click)})); if (!b) throw new Error('no button ' + ${JSON.stringify(step.click)}); b.click(); })()`);
    if (step.seek !== undefined) await evaluate(`(() => { const el = document.querySelector('input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(${step.seek} * Number(el.max || 1))); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(step.wait ?? 120);
    if (step.eval) console.log(step.eval.slice(0, 60), '→', await evaluate(step.eval));
    if (step.file) { const r = await evaluate(`(async () => { ${step.set ?? ''}; ${readFileSync(step.file, 'utf8')} })()`); if (step.to) writeFileSync(join(out, step.to), r); else console.log(r); }
    if (step.read) console.log(`── ${step.read}\n${await evaluate(`[...document.querySelectorAll(${JSON.stringify(step.read)})].map((e) => e.innerText).join('\\n')`)}`);
    if (step.shot) {
      const [w, h] = step.size ?? [1440, 900];
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: step.dpr ?? 1, mobile: false });
      await sleep(step.settle ?? 500);
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: Boolean(step.full) });
      const name = join(out, `${step.shot}.png`);
      writeFileSync(name, Buffer.from(r.result.data, 'base64'));
      console.log(name);
    }
  } catch (e) { failed = true; console.error('FAILED', JSON.stringify(step), String(e.message ?? e).split('\n')[0]); }
}
if (errors.length) { failed = true; console.error('PAGE ERRORS\n' + errors.join('\n')); }
sock.close();
chrome.kill();
server.close();
await sleep(300);
rmSync(profile, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
