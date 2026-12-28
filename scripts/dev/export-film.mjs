// A film as an MP4 file (1920×1080, H.264, no sound) with names, chapter texts and progress bar. No window opens on the screen.
//   node scripts/dev/export-film.mjs <out base name> <film> [langs: en,tr] [card.json: {"en": {title, sub, foot}, …}]
// env: FPS (30), SCALE (1.5, drawn larger and made smaller), MBIT (6), JOBS (3 browsers at once), STILLS=2,4.4 (single pictures as JPG)
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const [outArg, film, langsArg = 'en', cardArg] = process.argv.slice(2);
if (!film) { console.error('usage: export-film.mjs <out> <film> [langs] [card.json]'); process.exit(1); }
const out = resolve(outArg);
const cards = cardArg ? JSON.parse(readFileSync(resolve(cardArg), 'utf8')) : {};
process.chdir(ROOT);
const langs = langsArg.split(',');
const FPS = Number(process.env.FPS || 30);
const cardFrames = cardArg ? Math.round(3.2 * FPS) : 0;
const work = `${out}.work`;
const site = join(work, 'site');
mkdirSync(dirname(out), { recursive: true });
const vite = await import('vite');
await vite.build({ root: ROOT, configFile: false, base: './', publicDir: false, logLevel: 'error', build: { outDir: site, emptyOutDir: true, chunkSizeWarningLimit: 1e5, minify: false, rollupOptions: { input: 'scripts/dev/film/video.html' } } });
// length of the film
const dev = await vite.createServer({ root: ROOT, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true } });
const { duration } = (await dev.ssrLoadModule('/src/film/films.ts')).FILMS[film];
await dev.close();
const total = cardFrames + Math.round(duration * FPS);
const stills = process.env.STILLS?.split(',').map(Number);
const JOBS = stills ? 1 : Number(process.env.JOBS || 3);
const edges = Array.from({ length: JOBS + 1 }, (_, i) => Math.round((total * i) / JOBS));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
const segments = [];
/** One browser that draws the frames from..to; gives its encoded parts by language. */
function segment(k, from, to, still) {
  return new Promise((ok, fail) => {
    const got = {};
    const server = createServer((q, r) => {
      const url = new URL(q.url, 'http://x');
      if (q.method === 'POST') {
        const bits = [];
        q.on('data', (c) => bits.push(c)).on('end', () => {
          r.end();
          const b = Buffer.concat(bits);
          if (url.pathname === '/log') { console.log(`[${k}] ${b}`); if (b.toString().startsWith('ERROR')) end(new Error(b.toString())); }
          else if (url.pathname === '/part') got[url.searchParams.get('lang')] = b;
          else if (url.pathname === '/still') writeFileSync(`${out}-${url.searchParams.get('lang')}-${((Number(url.searchParams.get('f')) - cardFrames) / FPS).toFixed(1)}.jpg`, b);
          else if (url.pathname === '/done') end();
        });
        return;
      }
      const f = join(site, decodeURIComponent(url.pathname));
      if (!f.startsWith(site) || !existsSync(f)) { r.writeHead(404).end(); return; }
      r.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
    });
    let ch;
    const end = (e) => { ch?.kill(); server.close(); if (e) fail(e); else ok(got); };
    server.listen(0, '127.0.0.1', () => {
      const job = Buffer.from(JSON.stringify({ film, langs, cards, from, to, fps: FPS, cardFrames, scale: Number(process.env.SCALE || 1.5), bitrate: Number(process.env.MBIT || 6) * 1e6, stills: still })).toString('base64');
      ch = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--disable-background-timer-throttling', `--user-data-dir=${work}/chrome${k}`, '--remote-debugging-port=0', `http://127.0.0.1:${server.address().port}/scripts/dev/film/video.html#${job}`], { stdio: 'ignore' });
    });
  });
}

// ───────────── MP4 container for one H.264 track ─────────────
const u32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, 4 * i)); return b; };
const u16 = (...v) => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16BE(x, 2 * i)); return b; };
const box = (type, ...body) => { const b = Buffer.concat(body); return Buffer.concat([u32(b.length + 8), Buffer.from(type, 'latin1'), b]); };
const full = (type, version, flags, ...body) => box(type, u32((version << 24) | flags), ...body);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
function mp4(desc, frames, w, h) {
  const SCALE = 30000;
  const step = Math.round(SCALE / FPS);
  const length = frames.length * step;
  const ftyp = box('ftyp', Buffer.from('isom'), u32(0x200), Buffer.from('isomiso2avc1mp41'));
  const colr = box('colr', Buffer.from('nclx'), u16(1, 1, 1), Buffer.from([0]));
  const avc1 = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xffff), box('avcC', desc), colr);
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : []));
  const make = (offset) => box('moov',
    full('mvhd', 0, 0, u32(0, 0, SCALE, length, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, 2)),
    box('trak',
      full('tkhd', 0, 3, u32(0, 0, 1, 0, length, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(w << 16, h << 16)),
      box('mdia',
        full('mdhd', 0, 0, u32(0, 0, SCALE, length), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), Buffer.from('vide'), u32(0, 0, 0), Buffer.from('Video\0')),
        box('minf', full('vmhd', 0, 1, u16(0, 0, 0, 0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1, frames.length, step)), full('stss', 0, 0, u32(keys.length, ...keys)),
            full('stsc', 0, 0, u32(1, 1, frames.length, 1)), full('stsz', 0, 0, u32(0, frames.length, ...frames.map((f) => f.data.length))), full('stco', 0, 0, u32(1, offset)))))));
  const size = make(0).length;
  return Buffer.concat([ftyp, make(ftyp.length + size + 8), box('mdat', ...frames.map((f) => f.data))]);
}

let failed;
try {
  if (stills) for (const t of stills) { const f = Math.round(t * FPS) + cardFrames; await segment(0, f, f + 1, true); }
  else {
    segments.push(...(await Promise.all(edges.slice(0, -1).map((a, k) => segment(k, a, edges[k + 1], false)))));
    for (const lang of langs) {
      const frames = [];
      let desc;
      for (const s of segments) {
        const b = s[lang];
        const n = b.readUInt32LE(0);
        const head = JSON.parse(b.subarray(4, 4 + n).toString());
        const d = Buffer.from(head.desc);
        if (desc && !desc.equals(d)) throw new Error('the parts were encoded with different settings');
        desc = d;
        let at = 4 + n;
        for (const [size, key, ts] of head.parts) { frames.push({ data: b.subarray(at, at + size), key: Boolean(key), ts }); at += size; }
      }
      frames.forEach((f, i) => { if (i && f.ts <= frames[i - 1].ts) throw new Error(`frame ${i} is out of order`); });
      if (frames.length !== total) throw new Error(`${frames.length} frames, expected ${total}`);
      const file = `${out}${langs.length > 1 ? `-${lang}` : ''}.mp4`;
      writeFileSync(file, mp4(desc, frames, 1920, 1080));
      console.log(`${file}: ${total} frames, ${(total / FPS).toFixed(1)} s, ${(frames.reduce((s, f) => s + f.data.length, 0) / 1e6).toFixed(0)} MB`);
    }
  }
} catch (e) { failed = e; console.error(String(e)); }
setTimeout(() => { rmSync(work, { recursive: true, force: true }); process.exit(failed ? 1 : 0); }, 400);
