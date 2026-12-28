/** Draws a part of a film frame by frame, with names, chapter texts and progress bar, and encodes it for scripts/dev/export-film.mjs. */
import * as THREE from 'three';
import { clamp } from '../../../src/core/numeric';
import { FILMS } from '../../../src/film/films';
import { loadAssets, Studio } from '../../../src/film/studio';
import type { FilmLabel } from '../../../src/film/types';
import { find } from '../../../src/i18n';
import dict from '../../../src/i18n/tr';

interface Card { title: string; sub: string; foot: string }
interface Job { film: string; langs: ('en' | 'tr')[]; cards: Record<string, Card | undefined>; from: number; to: number; fps: number; cardFrames: number; scale: number; bitrate: number; stills: boolean }
const job = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(location.hash.slice(1)), (c) => c.charCodeAt(0)))) as Job;
const say = (s: string) => fetch('/log', { method: 'POST', body: s });
window.addEventListener('error', (e) => void say(`ERROR ${e.message}`));
window.addEventListener('unhandledrejection', (e) => void say(`ERROR ${String((e.reason as Error)?.stack ?? e.reason)}`));

let lang: 'en' | 'tr' = 'en';
const tr = (s: string) => (lang === 'tr' ? find(s, 'film', dict) ?? s : s);

const [W, H, PH] = [1920, 1080, 900];
const FONT = '-apple-system, system-ui, "Helvetica Neue", sans-serif';
type Ctx = CanvasRenderingContext2D;

/** Lines of a text that fit into a width. */
function wrap(g: Ctx, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (line && g.measureText(next).width > width) { out.push(line); line = w; } else line = next;
  }
  return [...out, line];
}
function names(g: Ctx, list: readonly FilmLabel[], camera: THREE.Camera) {
  const v = new THREE.Vector3();
  g.font = `600 25px ${FONT}`;
  g.textBaseline = 'middle';
  for (const side of ['l', 'r'] as const) {
    const rows = list.filter((l) => l.side === side).map((l) => { v.set(...l.at).project(camera); return { name: tr(l.text), x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * PH }; }).sort((a, b) => a.y - b.y);
    let y = 0;
    const ys = rows.map((r) => (y = Math.max(y + 46, clamp(r.y, 38, PH - 38))));
    const over = ys.length ? Math.max(0, ys[ys.length - 1] - (PH - 34)) : 0;
    rows.forEach((r, i) => {
      const w = g.measureText(r.name).width;
      const ty = ys[i] - over;
      const x0 = side === 'l' ? 30 + w + 10 : W - 30 - w - 10;
      const x1 = side === 'l' ? Math.max(r.x, x0) : Math.min(r.x, x0);
      g.shadowColor = 'transparent';
      g.strokeStyle = 'rgb(255 255 255 / 0.6)';
      g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(x0, ty); g.lineTo(x1, r.y); g.stroke();
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(x1, r.y, 4.6, 0, 7); g.fill();
      g.shadowColor = '#000';
      for (const blur of [12, 4]) { g.shadowBlur = blur; g.fillText(r.name, side === 'l' ? 30 : W - 30 - w, ty); }
      g.shadowColor = 'transparent'; g.shadowBlur = 0;
    });
  }
}

const run = async () => {
  const film = FILMS[job.film];
  const pic = document.createElement('canvas');
  const studio = new Studio(pic, await loadAssets());
  const actor = film.create(studio);
  actor.update(film.warm[0]);
  await studio.compile();
  studio.resize(W, PH, job.scale);
  const outs = job.langs.map((own) => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { alpha: false })!;
    g.imageSmoothingQuality = 'high';
    const parts: { data: Uint8Array; key: boolean; ts: number }[] = [];
    let desc: Uint8Array | undefined;
    const enc = new VideoEncoder({
      output: (chunk, meta) => {
        const d = meta?.decoderConfig?.description;
        if (d) desc = d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array((d as ArrayBufferView).buffer.slice((d as ArrayBufferView).byteOffset, (d as ArrayBufferView).byteOffset + (d as ArrayBufferView).byteLength) as ArrayBuffer);
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        parts.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
      },
      error: (e) => void say(`ERROR ${e.message}`),
    });
    enc.configure({ codec: 'avc1.640028', width: W, height: H, framerate: job.fps, bitrate: job.bitrate, bitrateMode: 'variable', latencyMode: 'quality', avc: { format: 'avc' } });
    return { lang: own, c, g, enc, parts, desc: () => desc };
  });

  const strip = (g: Ctx, t: number) => {
    const ch = film.chapters;
    let i = ch.length - 1;
    while (i > 0 && t < ch[i].at) i--;
    g.fillStyle = '#0d1015';
    g.fillRect(0, PH, W, H - PH);
    ch.forEach((c, k) => {
      const [a, b] = [c.at, ch[k + 1]?.at ?? film.duration];
      const [x0, x1] = [(a / film.duration) * W + (k ? 2 : 0), (b / film.duration) * W - (k === ch.length - 1 ? 0 : 2)];
      g.fillStyle = '#2b313b'; g.fillRect(x0, PH, x1 - x0, 6);
      g.fillStyle = '#ff952a'; g.fillRect(x0, PH, (x1 - x0) * clamp((t - a) / (b - a), 0, 1), 6);
    });
    g.globalAlpha = clamp((t - ch[i].at) / 0.35, 0, 1);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ff952a';
    g.font = `700 34px ${FONT}`;
    const no = String(i + 1);
    g.fillText(no, 40, PH + 62);
    const nw = g.measureText('13').width + 16;
    g.fillStyle = '#fff';
    wrap(g, tr(ch[i].title), 440 - nw).forEach((l, k) => g.fillText(l, 40 + nw, PH + 62 + k * 42));
    let size = 28;
    let lines: string[];
    do { g.font = `400 ${size}px ${FONT}`; lines = wrap(g, tr(ch[i].text), W - 540 - 40); size -= 1; } while (lines.length * (size + 1) * 1.32 > H - PH - 36);
    const step = (size + 1) * 1.32;
    g.fillStyle = '#d8dde5';
    const top = Math.min(PH + 60, PH + 6 + (H - PH - 6 - lines.length * step) / 2 + size);
    lines.forEach((l, k) => g.fillText(l, 540, top + k * step));
    g.globalAlpha = 1;
  };
  const card = (g: Ctx, o: Card, u: number) => {
    // out of the black and back into it: the film begins black
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.globalAlpha = clamp(Math.min(u / 0.1, (1 - u) / 0.1), 0, 1);
    g.fillStyle = '#0d1015'; g.fillRect(0, 0, W, H);
    g.globalAlpha = clamp(Math.min(u / 0.18, (1 - u) / 0.14), 0, 1);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ff952a'; g.fillRect(200, 430, 90, 8);
    g.fillStyle = '#fff'; g.font = `700 92px ${FONT}`; g.fillText(o.title, 194, 550);
    g.fillStyle = '#c3cad5'; g.font = `400 42px ${FONT}`; g.fillText(o.sub, 200, 620);
    g.fillStyle = '#7f8896'; g.font = `400 30px ${FONT}`; g.fillText(o.foot, 200, 940);
    g.globalAlpha = 1;
  };

  const t0 = performance.now();
  for (let f = job.from; f < job.to; f++) {
    const t = (f - job.cardFrames) / job.fps;
    if (t >= 0) { actor.update(t); studio.render(); }
    for (const o of outs) {
      lang = o.lang;
      const c = job.cards[o.lang];
      if (t < 0 && c) card(o.g, c, f / job.cardFrames);
      else {
        o.g.drawImage(pic, 0, 0, W, PH);
        names(o.g, actor.labels(t), studio.camera);
        strip(o.g, t);
        const out = clamp((film.duration - t) / 0.9, 0, 1);
        if (out < 1) { o.g.globalAlpha = 1 - out; o.g.fillStyle = '#000'; o.g.fillRect(0, 0, W, H); o.g.globalAlpha = 1; }
      }
      if (job.stills) {
        const blob = await new Promise<Blob>((ok) => o.c.toBlob((b) => ok(b!), 'image/jpeg', 0.9));
        await fetch(`/still?f=${f}&lang=${o.lang}`, { method: 'POST', body: blob });
        continue;
      }
      const frame = new VideoFrame(o.c, { timestamp: Math.round((f * 1e6) / job.fps), duration: Math.round(1e6 / job.fps) });
      o.enc.encode(frame, { keyFrame: (f - job.from) % (2 * job.fps) === 0 });
      frame.close();
      while (o.enc.encodeQueueSize > 6) await new Promise((ok) => setTimeout(ok, 2));
    }
    if ((f - job.from) % 150 === 149) await say(`${f + 1 - job.from}/${job.to - job.from} frames, ${((performance.now() - t0) / (f + 1 - job.from)).toFixed(0)} ms each`);
  }
  if (!job.stills) for (const o of outs) {
    await o.enc.flush();
    const head = new TextEncoder().encode(JSON.stringify({ desc: Array.from(o.desc()!), parts: o.parts.map((p) => [p.data.length, p.key ? 1 : 0, p.ts]) }));
    await fetch(`/part?lang=${o.lang}`, { method: 'POST', body: new Blob([new Uint32Array([head.length]), head, ...o.parts.map((p) => p.data as BlobPart)]) });
  }
  await fetch('/done', { method: 'POST', body: 'x' });
};
void run();
