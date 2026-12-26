/** Draws frames of a film and sends them back to scripts/dev/render-film.mjs. */
import { FILMS } from '../../../src/film/films';
import { loadAssets, Studio } from '../../../src/film/studio';

interface Job { film: string; times: number[]; w: number; h: number; cols: number; labels: boolean; perf: number }
const job = JSON.parse(atob(location.hash.slice(1))) as Job;
const say = (s: string) => fetch('/log', { method: 'POST', body: s });
window.addEventListener('error', (e) => void say(`ERROR ${e.message}`));
window.addEventListener('unhandledrejection', (e) => void say(`ERROR ${String((e.reason as Error)?.stack ?? e.reason)}`));
const warn = console.error;
console.error = (...a: unknown[]) => { void say(`console: ${a.map(String).join(' ').slice(0, 1500)}`); warn(...a); };

const run = async () => {
  const canvas = document.createElement('canvas');
  const studio = new Studio(canvas, await loadAssets());
  studio.resize(job.w, job.h, 1);
  const film = FILMS[job.film];
  const t0 = performance.now();
  const actor = film.create(studio);
  const built = performance.now();
  if (job.perf) {
    // steady frame time while playing 1 s from every given time, at the given pixel ratio
    studio.resize(job.w, job.h, job.perf);
    const gl = studio.renderer.getContext();
    const px = new Uint8Array(4);
    for (const t of job.times) {
      const ms: number[] = [];
      for (let i = 0; i < 24; i++) {
        const a = performance.now();
        actor.update(t + i / 30);
        const b = performance.now();
        studio.render();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        ms.push(performance.now() - a);
        if (i === 23) await say(`${t} s: median ${[...ms.slice(4)].sort((p, q) => p - q)[10].toFixed(1)} ms, script ${(b - a).toFixed(1)} ms, worst after start ${Math.max(...ms.slice(4)).toFixed(0)} ms`);
      }
    }
    await fetch('/done', { method: 'POST', body: 'x' });
    return;
  }
  const rows = Math.ceil(job.times.length / job.cols);
  const sheet = document.createElement('canvas');
  sheet.width = job.cols * job.w;
  sheet.height = rows * job.h;
  const g = sheet.getContext('2d')!;
  const gl = studio.renderer.getContext();
  const px = new Uint8Array(4);
  const ms: number[] = [];
  job.times.forEach((t, i) => {
    const a = performance.now();
    actor.update(t);
    studio.render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    ms.push(performance.now() - a);
    const [x, y] = [(i % job.cols) * job.w, Math.floor(i / job.cols) * job.h];
    g.drawImage(canvas, x, y);
    g.font = '15px sans-serif';
    g.fillStyle = '#fff';
    g.fillText(`${t.toFixed(1)} s`, x + 8, y + job.h - 10);
    if (job.labels) for (const l of actor.labels(t)) {
      const v = studio.camera.position.clone().set(...l.at).project(studio.camera);
      const [lx, ly] = [x + (v.x * 0.5 + 0.5) * job.w, y + (0.5 - v.y * 0.5) * job.h];
      g.fillStyle = '#5cf';
      g.fillRect(lx - 2, ly - 2, 5, 5);
      g.fillText(l.text, l.side === 'l' ? lx - 8 - g.measureText(l.text).width : lx + 8, ly + 5);
    }
  });
  await say(`built in ${(built - t0).toFixed(0)} ms, first frame ${ms[0].toFixed(0)} ms, median ${[...ms].sort((p, q) => p - q)[ms.length >> 1].toFixed(0)} ms, triangles ${studio.renderer.info.render.triangles}, programs ${studio.renderer.info.programs?.length}`);
  const blob = await new Promise<Blob>((ok) => sheet.toBlob((b) => ok(b!), 'image/png'));
  await fetch('/done', { method: 'POST', body: blob });
};
void run();
