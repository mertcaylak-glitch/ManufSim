/**
 * Playback of the metal flow calculated by scripts/sim (material point method, rigid tools, von Mises metal). The data
 * hold the paths of points of the metal: its surface, fibre lines, and lines marked during the stroke.
 */
import type { Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';

export interface FlowFile {
  kind: string;
  frames: number;
  /** Points per line; the first line is the surface. */
  sizes: number[];
  /** Tool force over the stroke, 1 = largest. */
  load: number[];
  /** Upper die (forging) or die (extrusion); y = 0 is the parting plane or the axis. */
  die: number[][];
  /** Share of the stroke at which the late lines were marked. */
  late: number[];
  q: string;
  /** Forging: distance of each die from its closed position at the start. */
  open?: number;
  /** Extrusion: container and product radius, die face, start of the billet, ram travel. */
  R?: number;
  r?: number;
  xIn?: number;
  x0?: number;
  travel?: number;
  /** Half angle of the die, degrees. */
  angle?: number;
  /** Axial stress along the axis in the second half of the stroke: [x, σx / Y]. */
  axis?: number[][];
}

const SCALE = 1 / 80;
const decoded = new WeakMap<FlowFile, Int16Array>();
function numbers(f: FlowFile): Int16Array {
  let q = decoded.get(f);
  if (!q) {
    const s = atob(f.q);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    q = new Int16Array(b.buffer);
    decoded.set(f, q);
  }
  return q;
}

/** Lines of the metal at the share u of the stroke: [surface, fibres..., late lines...]. */
export function linesAt(f: FlowFile, u: number): Pt[][] {
  const q = numbers(f);
  const total = f.sizes.reduce((a, b) => a + b, 0) * 2;
  const s = clamp(u, 0, 1) * (f.frames - 1);
  const i = Math.min(f.frames - 2, Math.floor(s));
  const t = s - i;
  let k = i * total;
  return f.sizes.map((n) =>
    Array.from({ length: n }, () => {
      const p = { x: lerp(q[k], q[k + total], t) * SCALE, y: lerp(q[k + 1], q[k + 1 + total], t) * SCALE };
      k += 2;
      return p;
    }),
  );
}

/** Parts of a line whose points still lie together (a sheared line is cut where it is torn out). */
export function pieces(l: readonly Pt[], gap: number): Pt[][] {
  const out: Pt[][] = [];
  let part: Pt[] = [];
  l.forEach((p, i) => {
    if (i && Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) > gap) { if (part.length > 1) out.push(part); part = []; }
    part.push(p);
  });
  if (part.length > 1) out.push(part);
  return out;
}

/** Stretches of a line that satisfy `is`, without single points. `keep` leaves out points of the symmetry plane. */
export function runs(l: readonly Pt[], is: (p: Pt) => boolean, keep: (p: Pt) => boolean = () => true): Pt[][] {
  const out: Pt[][] = [];
  let part: Pt[] = [];
  l.forEach((p, i) => {
    const h = is(p) && keep(p);
    if (h) part.push(p);
    if ((!h || i === l.length - 1) && part.length) { if (part.length > 2) out.push(part); part = []; }
  });
  return out;
}
