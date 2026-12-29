// Page behind scripts/dev/watch.mjs: plays every variant frame by frame, measures what changes and draws film strips.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import '../../../src/styles.css';
import SolidView from '../../../src/components/three/SolidView';
import { TechDefs } from '../../../src/components/svg/TechDefs';
import { extentPoints } from '../../../src/core/solidView';
import { startMaterial, startValues, usesMaterial } from '../../../src/core/values';
import { getMaterial } from '../../../src/materials/materials';
import { PROCESS_MODULES } from '../../../src/processes/registry';

interface Job { mod: string; key: string; opt: string; extra?: Record<string, number | string> }
interface Spec { jobs: Job[]; steps: number; strip: number; cols: number; cell: number; per: number; name: string; solid?: boolean; theme: string; measure: boolean; from: number; to: number }

const post = (path: string, body: BodyInit) => fetch(path, { method: 'POST', body });
const wait = () => new Promise((ok) => requestAnimationFrame(() => ok(0)));

async function main() {
  const spec = (await (await fetch(`/spec${location.search}`)).json()) as Spec;
  document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!.content = spec.theme;
  if (spec.solid) {
    // keep the last picture of the 3D canvas, so that it can be copied after the frame is over
    const get = HTMLCanvasElement.prototype.getContext as (k: string, o?: object) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, o?: object) { return get.call(this, k, /webgl/.test(k) ? { ...o, preserveDrawingBuffer: true } : o); } as typeof HTMLCanvasElement.prototype.getContext;
  }
  const defsBox = document.getElementById('defs')!;
  flushSync(() => createRoot(defsBox).render(<TechDefs />));
  const defs = defsBox.querySelector('svg')!.innerHTML;
  const host = document.getElementById('root')!;
  const MW = 380;
  let made = 0;
  // only what the drawings use: colour variables and the rules of the annotation
  const css = [...document.styleSheets].flatMap((q) => [...q.cssRules]).filter((q) => q instanceof CSSStyleRule && /^:root|^html|\.tk-/.test(q.selectorText)).map((q) => q.cssText).join('');

  /** The drawing as a picture; without labels for measuring. */
  const picture = async (svg: SVGSVGElement, W: number, plain: boolean): Promise<HTMLImageElement> => {
    const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    const hide = plain ? '.tk-text,.tk-dim,.tk-lead,.tk-pointer,.tk-axis{display:none}' : '';
    const src = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${W}" height="${Math.round((W * h) / w)}" style="color-scheme:${spec.theme};background:var(--t-sheet)"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}${hide}</style>${defs}${svg.innerHTML}</svg>`;
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    const im = new Image();
    im.src = url;
    await im.decode();
    URL.revokeObjectURL(url);
    // every SVG picture is a document of its own: collect them, or the memory runs full
    if (++made % 20 === 0) await (window as { gc?: (o: object) => Promise<void> }).gc?.({ type: 'major', execution: 'async' });
    return im;
  };

  const rows: unknown[] = [];
  let sheet: { c: HTMLCanvasElement; y: number; n: number; id: number } | undefined;
  const flush = async () => {
    if (!sheet) return;
    const crop = document.createElement('canvas');
    crop.width = sheet.c.width; crop.height = sheet.y;
    crop.getContext('2d')!.drawImage(sheet.c, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => crop.toBlob(ok, 'image/png'));
    await post(`/image?name=${encodeURIComponent(`${spec.name}-${sheet.id}`)}`, blob!);
    const id = sheet.id + 1;
    sheet = { c: sheet.c, y: 0, n: 0, id };
    sheet.c.getContext('2d')!.clearRect(0, 0, sheet.c.width, sheet.c.height);
  };

  for (const job of spec.jobs) {
    const mod = PROCESS_MODULES.find((m) => m.id === job.mod)!;
    const v = { ...startValues(mod, job.opt), ...job.extra };
    const m = getMaterial(startMaterial(mod, job.opt));
    const r = mod.compute(v, m);
    if (!r.ok) { rows.push({ job, bad: 'not ok' }); continue; }
    if (spec.solid && !(mod.solid && (mod.hasSolid?.(v) ?? true))) continue;
    host.innerHTML = '';
    const box = document.createElement('div');
    box.style.width = `${spec.solid ? spec.cell : 760}px`;
    box.className = 'view';
    host.append(box);
    const root = createRoot(box);
    const extent = spec.solid ? extentPoints([0, 0.5, 1].map((p) => mod.solid!(v, m, p, { strain: false, cutaway: false }))) : undefined;
    const no = () => {};
    const show = (p: number) => flushSync(() => root.render(spec.solid
      ? <SolidView sceneKey={job.opt} scene={mod.solid!(v, m, p, { cutaway: true, strain: false })} extent={extent!} preset="iso" material={m} named={usesMaterial(mod, v)} progress={p} cutaway onToggleCutaway={no} strain={false} onToggleStrain={no} labels />
      : <mod.View values={v} material={m} progress={p} result={r} />));
    show(spec.from);
    if (spec.solid) { for (let i = 0; i < 400 && !box.querySelector('canvas'); i++) await wait(); for (let i = 0; i < 8; i++) await wait(); }
    /** Draws the moment p into the context at (x, y), W wide; returns the height. */
    const paint = async (g: CanvasRenderingContext2D, p: number, x: number, y: number, W: number, plain: boolean): Promise<number> => {
      show(p);
      if (spec.solid) {
        await wait(); await wait();
        const c = box.querySelector('canvas')!;
        const h = Math.round((W * c.height) / c.width);
        g.drawImage(c, x, y, W, h);
        if (!plain) {
          const o = c.getBoundingClientRect();
          const k = W / o.width;
          g.font = `600 ${Math.round(10 * k)}px sans-serif`;
          g.strokeStyle = 'rgba(60,70,90,.8)';
          for (const l of box.querySelectorAll('.solid-leads line')) {
            const q = ['x1', 'y1', 'x2', 'y2'].map((n) => Number(l.getAttribute(n)) * k);
            g.beginPath(); g.moveTo(x + q[0], y + q[1]); g.lineTo(x + q[2], y + q[3]); g.stroke();
          }
          for (const el of box.querySelectorAll<HTMLElement>('.solid-tag')) {
            const r = el.getBoundingClientRect();
            if (!r.width) continue;
            g.fillStyle = 'rgba(255,255,255,.85)';
            g.fillRect(x + (r.left - o.left) * k, y + (r.top - o.top) * k, r.width * k, r.height * k);
            g.strokeStyle = 'rgba(120,120,120,.5)';
            g.strokeRect(x + (r.left - o.left) * k, y + (r.top - o.top) * k, r.width * k, r.height * k);
            g.fillStyle = '#223';
            g.fillText(el.textContent ?? '', x + (r.left - o.left) * k + 2, y + (r.bottom - o.top) * k - 4, r.width * k - 4);
          }
        }
        return h;
      }
      const im = await picture(box.querySelector('.sheet svg')!, W, plain);
      g.drawImage(im, x, y);
      return im.height;
    };

    const row: Record<string, unknown> = { job };
    if (spec.measure) {
      const c = document.createElement('canvas');
      c.width = MW; c.height = 260;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      let old: Uint8ClampedArray | undefined;
      let tagsAt = new Map<string, readonly [number, number, HTMLElement]>();
      const hops: string[] = [];
      const T = 5;
      const tx = Math.floor(MW / T);
      const area: number[] = [];
      const moved: number[] = [];
      const err: string[] = [];
      for (let k = 0; k <= spec.steps; k++) {
        const p = spec.from + ((spec.to - spec.from) * k) / spec.steps;
        g.clearRect(0, 0, MW, 260);
        try { await paint(g, p, 0, 0, MW, true); } catch (e) { err.push(`${p}: ${String(e).slice(0, 80)}`); }
        if (spec.solid) {
          // labels that change their place from one moment to the next
          const at = new Map([...box.querySelectorAll<HTMLElement>('.solid-tag')].map((el) => [(el.textContent ?? '').replace(/[-\d.,×]+/g, '#'), [parseFloat(el.style.left), parseFloat(el.style.top), el] as const]));
          for (const [key, q] of at) { const o = tagsAt.get(key); if (o && o[2] !== q[2] && Math.hypot(q[0] - o[0], q[1] - o[1]) > 40) hops.push(`${p.toFixed(3)} ${key}`); }
          tagsAt = at;
        }
        const now = g.getImageData(0, 0, MW, 260).data;
        if (old) {
          let n = 0;
          let any = 0;
          for (let j = 0; j < 260 / T; j++) for (let i = 0; i < tx; i++) {
            let s = 0;
            for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) { const q = 4 * ((j * T + b) * MW + i * T + a); const e = Math.abs(now[q] - old[q]) + Math.abs(now[q + 1] - old[q + 1]) + Math.abs(now[q + 2] - old[q + 2]); s += e; if (e > 9) any++; }
            if (s > T * T * 60) n++;
          }
          area.push(n);
          moved.push(any);
        }
        old = now;
      }
      row.area = area;
      row.moved = moved;
      if (spec.solid) row.hops = hops;
      if (err.length) row.err = err.slice(0, 5);
    }
    if (spec.strip > 0) {
      const ctxOf = () => sheet!.c.getContext('2d')!;
      if (!sheet) { const c = document.createElement('canvas'); c.width = spec.cols * spec.cell; c.height = 4000; sheet = { c, y: 0, n: 0, id: 0 }; }
      const g = ctxOf();
      g.fillStyle = spec.theme === 'dark' ? '#0b0f19' : '#fff';
      g.fillRect(0, sheet.y, sheet.c.width, 1400);
      g.fillStyle = '#d02020'; g.font = '600 15px sans-serif';
      g.fillText(`${job.mod} / ${job.opt}${job.extra ? ` ${JSON.stringify(job.extra)}` : ''}`, 6, sheet.y + 15);
      let y = sheet.y + 20;
      let h = 0;
      for (let k = 0; k < spec.strip; k++) {
        const p = spec.from + ((spec.to - spec.from) * k) / (spec.strip - 1);
        const i = k % spec.cols;
        if (i === 0 && k) { y += h + 4; h = 0; }
        h = Math.max(h, await paint(g, p, i * spec.cell, y, spec.cell - 5, false));
        g.fillStyle = '#d02020'; g.font = '12px sans-serif';
        g.fillText(p.toFixed(2), i * spec.cell + 4, y + h - 4);
      }
      sheet.y = y + h + 8;
      if (++sheet.n >= spec.per) await flush();
    }
    root.unmount();
    rows.push(row);
  }
  if (sheet && sheet.n) await flush();
  await post('/done', JSON.stringify(rows));
}
main().catch((e) => post('/done', JSON.stringify({ error: String(e?.stack ?? e) })));
