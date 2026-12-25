// Contact sheets of the 3D views in headless Chrome: no window ever opens on the screen.
//   node scripts/dev/render-solids.mjs <outdir> <light|dark> <progressCSV> <cols> <module[:v1+v2[:JSON]]>...
// env: CW cell width, CH cell height, PER cells per image (max 12, WebGL contexts), FULL=1 no cutaway, STRAIN=1,
//      NOLABELS=1, PRESET=iso|front|right, FLAT=1 adds the 2D drawing of every state (FLAT=only: just that), TAG file suffix, MAT material id, UI_LANG=tr
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
process.chdir(ROOT);
const { build } = await import('vite');
const react = (await import('@vitejs/plugin-react')).default;
const [outArg, theme, pcsv, colsS, ...specs] = process.argv.slice(2);
if (!specs.length) { console.error('usage: render-solids.mjs <outdir> <light|dark> <progressCSV> <cols> <module[:v1+v2[:JSON]]>...'); process.exit(1); }
const out = resolve(outArg);
mkdirSync(out, { recursive: true });
const E = process.env;
const site = join(out, '.site');
await build({ root: ROOT, configFile: false, base: './', publicDir: false, logLevel: 'error', plugins: [react()], build: { outDir: site, emptyOutDir: true, chunkSizeWarningLimit: 1e5, rollupOptions: { input: 'scripts/dev/solids/index.html' } } });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const server = createServer((q, r) => {
  const f = join(site, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(site) || !existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/scripts/dev/solids/index.html`;

/** The select field of a module and its options, read from the source through the built-in SSR loader. */
const { createServer: vite } = await import('vite');
const ssr = await vite({ root: ROOT, configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, cacheDir: `node_modules/.vite-dev/${process.pid}` });
const { PROCESS_MODULES } = await ssr.ssrLoadModule('/src/processes/registry.ts');

const shot = (hash, file, w, h) => new Promise((ok, bad) => {
  rmSync(file, { force: true });
  const ch = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', ...(process.env.GPU ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--hide-scrollbars', '--no-first-run', `--user-data-dir=${out}/.chrome-${process.pid}`, `--window-size=${w},${h}`, '--virtual-time-budget=6000', `--screenshot=${file}`, `${url}#${hash}`], { stdio: 'ignore' });
  const t0 = Date.now();
  let last = -1;
  const t = setInterval(() => {
    const size = existsSync(file) ? statSync(file).size : 0;
    if (size > 0 && size === last) { clearInterval(t); ch.kill(); ok(); } // written completely
    else if (Date.now() - t0 > 60000) { clearInterval(t); ch.kill(); bad(new Error(`no screenshot after 60 s: ${file}`)); }
    last = size;
  }, 250);
});

const cols = Number(colsS);
// LIST=[[module, values, progress, {cutaway, strain, preset}?], …] (JSON) puts any states on one sheet; the specs are then ignored
const LIST = E.LIST ? JSON.parse(E.LIST) : undefined;
const CW = Number(E.CW || 620);
const CH = Number(E.CH || Math.round(CW * 0.5 + 190));
const sheet = async (cells, name) => {
  const per = Math.min(12, Number(E.PER || cols * 3));
  for (let i = 0; i < cells.length; i += per) {
    const part = cells.slice(i, i + per);
    const hash = Buffer.from(JSON.stringify({ cells: part, cols, width: CW, theme, labels: !E.NOLABELS, lang: E.UI_LANG }), 'utf8').toString('base64');
    const file = `${out}/${name}${E.TAG || ''}-${i / per}.png`;
    await shot(hash, file, cols * CW, Math.ceil(part.length / cols) * CH);
    console.log(file);
  }
};
if (LIST) await sheet(LIST.map(([mod, values, progress, o = {}]) => ({ mod, values, progress, cutaway: !E.FULL, strain: Boolean(E.STRAIN), preset: E.PRESET || 'iso', mat: E.MAT, ...o })), 'list');
for (const s of LIST ? [] : specs) {
  const [id, only, ...rest] = s.split(':');
  const mod = PROCESS_MODULES.find((m) => m.id === id);
  if (!mod) throw new Error(`unknown module ${id}`);
  const extra = rest.length ? JSON.parse(rest.join(':')) : {};
  const sel = mod.inputs.find((f) => f.kind === 'select');
  const opts = sel.options.map((o) => o.value).filter((o) => !only || only.split('+').includes(o));
  const cells = [];
  for (const o of opts) for (const p of pcsv.split(',').map(Number)) {
    const c = { mod: id, values: { [sel.key]: o, ...extra }, progress: p, cutaway: !E.FULL, strain: Boolean(E.STRAIN), preset: E.PRESET || 'iso', mat: E.MAT };
    if (E.FLAT !== 'only') cells.push(c);
    if (E.FLAT) cells.push({ ...c, flat: true });
  }
  await sheet(cells, `${id}${only ? `-${only.replace(/\+/g, '_')}` : ''}`);
}
await ssr.close();
server.close();
process.exit(0);
