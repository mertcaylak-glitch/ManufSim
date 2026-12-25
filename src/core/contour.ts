/** Contours of a field given at the centres of square cells, as closed loops (even-odd fill). */
import type { Pt } from './geometry2d';

export interface Grid {
  /** Left and upper edge of the first cell, cell size, number of cells. */
  x0: number;
  y0: number;
  d: number;
  nx: number;
  ny: number;
}

export const centreX = (g: Grid, i: number): number => g.x0 + (i + 0.5) * g.d;
export const centreY = (g: Grid, j: number): number => g.y0 + (j + 0.5) * g.d;

let links = new Int32Array(0);

/** Outlines of the region where f > level. The field ends at the edge of the grid. */
export function contour(f: ArrayLike<number>, g: Grid, level: number): Pt[][] {
  const { nx, ny } = g;
  // crossing points on the edges of the lattice of cell centres; key = 2 · node + (0 horizontal, 1 vertical)
  const K = 2 * (nx + 2);
  const size = K * (ny + 2);
  if (links.length < size) links = new Int32Array(size);
  const next = links.fill(-1, 0, size);
  const starts: number[] = [];
  const up = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && f[j * nx + i] > level;
  const link = (a: number, b: number) => { next[a] = b; starts.push(a); };
  for (let j = -1; j < ny; j++) {
    let a = false;
    let d = false;
    for (let i = -1; i < nx; i++) {
      const b = up(i + 1, j);
      const c = up(i + 1, j + 1);
      const m = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      a = b;
      d = c;
      if (m === 0 || m === 15) continue;
      const N = (j + 1) * K + 2 * (i + 1);
      const O = N + 1;
      const E = N + 3;
      const S = N + K;
      // the inside lies to the right of every segment
      switch (m) {
        case 1: link(N, O); break;
        case 2: link(E, N); break;
        case 3: link(E, O); break;
        case 4: link(S, E); break;
        case 5: if (saddle(i, j)) { link(N, E); link(S, O); } else { link(N, O); link(S, E); } break;
        case 6: link(S, N); break;
        case 7: link(S, O); break;
        case 8: link(O, S); break;
        case 9: link(N, S); break;
        case 10: if (saddle(i, j)) { link(O, N); link(E, S); } else { link(E, N); link(O, S); } break;
        case 11: link(E, S); break;
        case 12: link(O, E); break;
        case 13: link(N, E); break;
        case 14: link(O, N); break;
      }
    }
  }
  /** The middle of four cells lies inside: only between cells of the grid. */
  function saddle(i: number, j: number): boolean {
    const n = j * nx + i;
    return f[n] + f[n + 1] + f[n + nx] + f[n + nx + 1] > 4 * level;
  }
  const point = (k: number): Pt => {
    const j = Math.floor(k / K) - 1;
    const i = ((k % K) >> 1) - 1;
    const vert = k % 2 === 1;
    const [i1, j1] = vert ? [i, j + 1] : [i + 1, j];
    const t = i < 0 || j < 0 || i1 >= nx || j1 >= ny ? 0.5 : (f[j * nx + i] - level) / (f[j * nx + i] - f[j1 * nx + i1]);
    return { x: centreX(g, i + (vert ? 0 : t)), y: centreY(g, j + (vert ? t : 0)) };
  };
  const loops: Pt[][] = [];
  for (const start of starts) {
    if (next[start] < 0) continue;
    const loop: Pt[] = [];
    let k = start;
    while (next[k] >= 0) {
      loop.push(point(k));
      const n = next[k];
      next[k] = -1;
      k = n;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/** Rounds the corners of a closed loop (Chaikin); n halvings. */
export function rounded(loop: readonly Pt[], n = 1): Pt[] {
  let q = loop.slice();
  for (let k = 0; k < n; k++)
    q = q.flatMap((a, i) => {
      const b = q[(i + 1) % q.length];
      return [{ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y }, { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y }];
    });
  return q;
}

/** Point inside a polygon (even-odd). */
export function inside(pts: readonly Pt[], x: number, y: number): boolean {
  let s = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = [pts[i], pts[j]];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) s = !s;
  }
  return s;
}
