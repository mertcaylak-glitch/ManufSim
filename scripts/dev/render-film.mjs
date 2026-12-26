// Contact sheet of a film in headless Chrome with the real GPU: no window ever opens on the screen.
//   node scripts/dev/render-film.mjs <out.png> <film> <times: 1,2.5,10..20/2> [cols]
// env: W, H size of one frame (default 760×400), NOLABELS=1, PERF=<pixel ratio> prints frame times instead of a picture
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const [outArg, film = 'sand', spec, colsS = '2'] = process.argv.slice(2);
if (!spec) { console.error('usage: render-film.mjs <out.png> <film> <times> [cols]'); process.exit(1); }
const out = resolve(outArg);
process.chdir(ROOT);
const times = spec.split(',').flatMap((s) => {
  const m = /^([\d.]+)\.\.([\d.]+)\/([\d.]+)$/.exec(s);
  if (!m) return [Number(s)];
  const [a, b, d] = m.slice(1).map(Number);
  return Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
});
const work = `${out}.work`;
const site = join(work, 'site');
mkdirSync(dirname(out), { recursive: true });
const { build } = await import('vite');
await build({ root: ROOT, configFile: false, base: './', publicDir: false, logLevel: 'error', build: { outDir: site, emptyOutDir: true, chunkSizeWarningLimit: 1e5, minify: false, rollupOptions: { input: 'scripts/dev/film/index.html' } } });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
let finish;
const done = new Promise((ok) => { finish = ok; });
const server = createServer((q, r) => {
  if (q.method === 'POST') {
    const parts = [];
    q.on('data', (c) => parts.push(c)).on('end', () => {
      r.end();
      const b = Buffer.concat(parts);
      if (q.url === '/log') { console.log(b.toString()); if (b.toString().startsWith('ERROR')) finish(false); }
      else if (process.env.PERF) finish(true);
      else { writeFileSync(out, b); finish(true); }
    });
    return;
  }
  const f = join(site, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(site) || !existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const job = Buffer.from(JSON.stringify({ film, times, w: Number(process.env.W || 760), h: Number(process.env.H || 400), cols: Number(colsS), labels: !process.env.NOLABELS, perf: Number(process.env.PERF || 0) })).toString('base64');
const ch = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', `--user-data-dir=${work}/chrome`, '--remote-debugging-port=0', `http://127.0.0.1:${server.address().port}/scripts/dev/film/index.html#${job}`], { stdio: 'ignore' });
const ok = await Promise.race([done, new Promise((k) => setTimeout(() => k(false), 90000))]);
ch.kill();
server.close();
console.log(ok ? out : 'no picture');
setTimeout(() => { rmSync(work, { recursive: true, force: true }); process.exit(ok ? 0 : 1); }, 300);
