// Watches animations from start to end in headless Chrome (no window): film strips to look at and a jump detector.
//   node scripts/dev/watch.mjs <outdir> <module[:v1+v2[:JSON]]>...
// env: STRIP frames per variant on the film strip (default 12, 0 = none), COLS (6), CELL width (400), PER variants per picture (3),
//      MEASURE=1 compares STEPS (240) moments of the 8 s animation and writes jumps to <outdir>/<name>.json, SOLID=1 the 3D views,
//      FROM, TO part of the animation (0..1), THEME, NAME
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
process.chdir(ROOT);
const { build, createServer: vite } = await import('vite');
const react = (await import('@vitejs/plugin-react')).default;
const E = process.env;
const [outArg, ...specs] = process.argv.slice(2);
if (!specs.length) { console.error('usage: watch.mjs <outdir> <module[:v1+v2[:JSON]]>...'); process.exit(1); }
const out = resolve(outArg);
mkdirSync(out, { recursive: true });
const name = E.NAME || specs.map((s) => s.split(':')[0]).join('_') + (E.SOLID ? '-3d' : '');
const site = E.SITE ? resolve(E.SITE) : join(out, `.site-${process.pid}`);
if (!E.SITE || !existsSync(join(site, 'scripts/dev/watch/index.html'))) await build({ root: ROOT, configFile: false, base: './', publicDir: false, logLevel: 'error', plugins: [react()], build: { outDir: site, emptyOutDir: true, chunkSizeWarningLimit: 1e5, rollupOptions: { input: 'scripts/dev/watch/index.html' } } });
const ssr = await vite({ root: ROOT, configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true }, cacheDir: `node_modules/.vite-dev/${process.pid}` });
const { PROCESS_MODULES } = await ssr.ssrLoadModule('/src/processes/registry.ts');
const jobs = specs.flatMap((s) => {
  const [id, only, ...rest] = s.split(':');
  const mod = PROCESS_MODULES.find((m) => m.id === id);
  if (!mod) throw new Error(`unknown module ${id}`);
  const sel = mod.inputs.find((f) => f.kind === 'select');
  return sel.options.map((o) => o.value).filter((o) => !only || only.split('+').includes(o)).map((opt) => ({ mod: id, key: sel.key, opt, extra: rest.length ? JSON.parse(rest.join(':')) : undefined }));
});
await ssr.close();
const spec = { jobs, name, steps: Number(E.STEPS || 240), strip: Number(E.STRIP ?? 12), cols: Number(E.COLS || 6), cell: Number(E.CELL || 400), per: Number(E.PER || 3), solid: Boolean(E.SOLID), theme: E.THEME || 'light', measure: Boolean(E.MEASURE), from: Number(E.FROM || 0), to: Number(E.TO || 1) };

/** Moments at which far more changes than just before and after: things that jump, appear or vanish. */
const jumps = (a) => a.map((n, k) => {
  const near = [...a.slice(Math.max(0, k - 6), k), ...a.slice(k + 1, k + 7)].sort((x, y) => x - y);
  return { p: +(spec.from + ((spec.to - spec.from) * (k + 0.5)) / spec.steps).toFixed(4), n, over: n - (near[Math.floor(near.length * 0.75)] ?? 0) };
}).filter((q) => q.over > 12).sort((x, y) => y.over - x.over);
/** Longest stretch without any change, as a share of the animation. */
const still = (a) => { let best = 0, run = 0, end = 0; a.forEach((n, k) => { run = n < 3 ? run + 1 : 0; if (run > best) { best = run; end = k + 1; } }); return { share: +(best / a.length).toFixed(3), to: +(end / a.length).toFixed(3) }; };

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let finish;
const done = new Promise((ok) => (finish = ok));
const server = createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (q.method === 'POST') {
    const parts = [];
    q.on('data', (d) => parts.push(d)).on('end', () => {
      const body = Buffer.concat(parts);
      if (u.pathname === '/image') { const f = join(out, `${u.searchParams.get('name').replace(/[^\w.-]/g, '_')}.png`); writeFileSync(f, body); console.log(f); }
      r.end();
      if (u.pathname === '/done') finish(JSON.parse(body.toString()));
    });
    return;
  }
  if (u.pathname === '/spec') { r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(spec)); return; }
  const f = join(site, decodeURIComponent(u.pathname));
  if (!f.startsWith(site) || !existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const prof = join(out, `.chrome-${process.pid}`);
const ch = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', ...(E.SOLID ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--disable-gpu']), '--hide-scrollbars', '--js-flags=--expose-gc', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--window-size=1000,800', `http://127.0.0.1:${server.address().port}/scripts/dev/watch/index.html`], { stdio: 'ignore' });
const limit = setTimeout(() => finish({ error: 'no answer in time' }), Number(E.LIMIT || 900) * 1000);
const rows = await done;
clearTimeout(limit);
ch.kill();
server.close();
if (rows.error) { console.error(rows.error); process.exitCode = 1; } else if (spec.measure) {
  const res = rows.map((q) => ({ variant: `${q.job.mod}/${q.job.opt}`, bad: q.bad, err: q.err, jumps: q.area ? jumps(q.area).slice(0, 8) : [], still: q.moved ? still(q.moved) : undefined, area: q.area, moved: q.moved, hops: q.hops }));
  writeFileSync(join(out, `${name}.json`), JSON.stringify(res));
  for (const q of res) if (q.bad || q.err || q.jumps.length || q.still?.share > 0.12 || q.hops?.length) console.log(q.variant, q.hops?.length ? `labels hop ${q.hops.length}×` : '', q.bad ?? '', q.err?.join(' ') ?? '', q.jumps.map((j) => `${j.p}:+${j.over}`).join(' '), q.still?.share > 0.12 ? `still ${q.still.share} to ${q.still.to}` : '');
}
setTimeout(() => { rmSync(prof, { recursive: true, force: true }); if (!E.SITE) rmSync(site, { recursive: true, force: true }); process.exit(); }, 400);
