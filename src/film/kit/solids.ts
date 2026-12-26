/** Meshes of the product films: turned tools (whole or cut open), sheet metal that changes its shape every frame, plates. */
import * as THREE from 'three';
import type { P2, Station } from './path';

const TAU = Math.PI * 2;
/** Turning range of a body that is cut along the plane z = 0: the half behind it stays. */
export const BACK = { from: Math.PI, to: TAU } as const;
export interface Turn { from?: number; to?: number; seg?: number }

/** Turns every triangle so that it faces the way its normals point. */
export function facing(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const [p, n, idx] = [g.getAttribute('position'), g.getAttribute('normal'), g.index!];
  const [a, b, c, q] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < idx.count; i += 3) {
    const [i0, i1, i2] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1).sub(a); c.fromBufferAttribute(p, i2).sub(a);
    b.cross(c);
    q.fromBufferAttribute(n, i0); a.fromBufferAttribute(n, i1); q.add(a); a.fromBufferAttribute(n, i2); q.add(a);
    if (b.dot(q) < 0) { idx.setX(i + 1, i2); idx.setX(i + 2, i1); }
  }
  return g;
}
const make = (pos: number[], nor: number[], idx: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
};

/** Skin of a body turned about the y axis from a closed outline (r, y); corners sharper than about 32° stay sharp. */
export function turned(line: readonly P2[], o: Turn = {}): THREE.BufferGeometry {
  const { from = 0, to = TAU, seg = 96 } = o;
  const n = line.length;
  let area = 0;
  line.forEach(([r, y], i) => { const [r2, y2] = line[(i + 1) % n]; area += r * y2 - r2 * y; });
  const k = area > 0 ? 1 : -1;
  const nor = line.map(([r, y], i) => {
    const [r2, y2] = line[(i + 1) % n];
    const l = Math.hypot(r2 - r, y2 - y) || 1;
    return [(k * (y2 - y)) / l, (-k * (r2 - r)) / l] as const;
  });
  const [pos, norm, idx]: [number[], number[], number[]] = [[], [], []];
  const soft = (i: number, j: number) => {
    const [a, b] = [nor[i], nor[j]];
    if (a[0] * b[0] + a[1] * b[1] < 0.85) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l] as const;
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = [line[i], line[(i + 1) % n]];
    if ((a[0] < 1e-6 && b[0] < 1e-6) || Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9) continue;
    const base = pos.length / 3;
    for (const [q, m] of [[a, soft(i, (i + n - 1) % n)], [b, soft(i, (i + 1) % n)]] as const)
      for (let j = 0; j <= seg; j++) {
        const th = from + ((to - from) * j) / seg;
        const [c, s] = [Math.cos(th), Math.sin(th)];
        pos.push(q[0] * c, q[1], q[0] * s);
        norm.push(m[0] * c, m[1], m[0] * s);
      }
    for (let j = 0; j < seg; j++) { const [p, q] = [base + j, base + j + seg + 1]; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  }
  return facing(make(pos, norm, idx));
}
/** The two cut faces of a body that is not turned all the way round. */
export function sections(line: readonly P2[], o: Turn = BACK): THREE.BufferGeometry {
  const tri = THREE.ShapeUtils.triangulateShape(line.map(([r, y]) => new THREE.Vector2(r, y)), []);
  const [pos, norm, idx]: [number[], number[], number[]] = [[], [], []];
  for (const [th, k] of [[o.from ?? 0, 1], [o.to ?? TAU, -1]] as const) {
    const base = pos.length / 3;
    const [c, s] = [Math.cos(th), Math.sin(th)];
    for (const [r, y] of line) { pos.push(r * c, y, r * s); norm.push(k * s, 0, -k * c); }
    for (const [a, b, d] of tri) idx.push(base + a, base + b, base + d);
  }
  return facing(make(pos, norm, idx));
}

export interface SheetOpts {
  /** The sheet is drawn this many times thicker than it is. */
  thick?: number;
  /** Changes a point: height added at an angle and volume (ears, wrinkles). */
  lift?: (angle: number, q: Station) => number;
  /** What `aS.y` tells the shader about a point; default its volume. The inner side has it negative. */
  mark?: (q: Station) => number;
  /** Units per mm. */
  scale: number;
}
/** Sheet metal of revolution whose shape changes every frame; the cut faces are a mesh of their own. `aS` = angle (0..1) and mark (volume in mm³). */
export class Sheet {
  readonly skin = new THREE.BufferGeometry();
  readonly cut = new THREE.BufferGeometry();
  private readonly cs: Float32Array;
  private readonly open: boolean;
  /** `max` = most stations of a shape. */
  constructor(readonly max: number, readonly seg = 96, readonly turn: { from: number; to: number } = { from: 0, to: TAU }) {
    this.open = turn.to - turn.from < TAU - 1e-6;
    this.cs = new Float32Array((seg + 1) * 3);
    for (let j = 0; j <= seg; j++) { const a = turn.from + ((turn.to - turn.from) * j) / seg; this.cs.set([Math.cos(a), Math.sin(a), a], j * 3); }
    const w = seg + 1;
    // outer side, inner side, rim at both ends
    const rows = 2 * max + 4;
    const attr = (g: THREE.BufferGeometry, name: string, n: number, size: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    attr(this.skin, 'position', rows * w, 3); attr(this.skin, 'normal', rows * w, 3); attr(this.skin, 'aS', rows * w, 2);
    const idx: number[] = [];
    const quad = (a: number, b: number) => { for (let j = 0; j < seg; j++) { const [p, q] = [a * w + j, b * w + j]; idx.push(p, p + 1, q, q, p + 1, q + 1); } };
    for (let i = 0; i < max - 1; i++) { quad(i + 1, i); quad(max + i, max + i + 1); }
    quad(2 * max + 1, 2 * max);
    quad(2 * max + 2, 2 * max + 3);
    this.skin.setIndex(idx);
    const far = new THREE.Sphere(new THREE.Vector3(), 1e3);
    this.skin.boundingSphere = far;
    attr(this.cut, 'position', 4 * max, 3); attr(this.cut, 'normal', 4 * max, 3);
    const c: number[] = [];
    if (this.open) for (const [side, k] of [[0, 1], [2 * max, -1]] as const) for (let i = 0; i < max - 1; i++) {
      const [p, q] = [side + 2 * i, side + 2 * i + 2];
      if (k > 0) c.push(p, p + 1, q, q, p + 1, q + 1); else c.push(p, q, p + 1, q, q + 1, p + 1);
    }
    this.cut.setIndex(c);
    this.cut.boundingSphere = far;
  }
  set(st: readonly Station[], o: SheetOpts): this {
    const { max, seg, cs } = this;
    const [w, k, x] = [seg + 1, o.scale, o.thick ?? 1];
    if (st.length > max) throw new Error(`sheet with ${st.length} stations, room for ${max}`);
    const [pos, nor, as] = ['position', 'normal', 'aS'].map((n) => this.skin.getAttribute(n).array as Float32Array);
    const [cp, cn] = ['position', 'normal'].map((n) => this.cut.getAttribute(n).array as Float32Array);
    const end = st.length - 1;
    const row = (at: number, r: number, y: number, nr: number, ny: number, q: Station, inside = false) => {
      const mark = (o.mark ? o.mark(q) : q.v) + 0.01;
      let i = at * w * 3;
      let a = at * w * 2;
      for (let j = 0; j <= seg; j++, i += 3, a += 2) {
        const [c, s] = [cs[j * 3], cs[j * 3 + 1]];
        pos[i] = r * k * c; pos[i + 1] = (y + (o.lift ? o.lift(cs[j * 3 + 2], q) : 0)) * k; pos[i + 2] = r * k * s;
        nor[i] = nr * c; nor[i + 1] = ny; nor[i + 2] = nr * s;
        as[a] = cs[j * 3 + 2] / TAU; as[a + 1] = inside ? -mark : mark;
      }
    };
    for (let i = 0; i < max; i++) {
      const q = st[Math.min(i, end)];
      const d = q.t * x;
      row(i, q.r + q.nr * d, q.y + q.ny * d, q.nr, q.ny, q);
      row(max + i, q.r, q.y, -q.nr, -q.ny, q, true);
      if (this.open) for (const [side, j, sign] of [[0, 0, 1], [2 * max, seg, -1]] as const) {
        const [c, s, a] = [cs[j * 3], cs[j * 3 + 1], cs[j * 3 + 2]];
        const up = o.lift ? o.lift(a, q) : 0;
        for (const [e, f] of [[0, 0], [1, d]] as const) {
          const v = (side + 2 * i + e) * 3;
          const r = q.r + q.nr * f;
          cp[v] = r * k * c; cp[v + 1] = (q.y + q.ny * f + up) * k; cp[v + 2] = r * k * s;
          cn[v] = sign * s; cn[v + 1] = 0; cn[v + 2] = -sign * c;
        }
      }
    }
    // rims: at the end along the path, at the start against it
    const [a, b] = [st[0], st[end]];
    const rim = (at: number, q: Station, sign: number) => {
      const [tr, ty] = [-q.ny * sign, q.nr * sign];
      row(at, q.r, q.y, tr, ty, q);
      row(at + 1, q.r + q.nr * q.t * x, q.y + q.ny * q.t * x, tr, ty, q);
    };
    rim(2 * max, b, 1);
    rim(2 * max + 2, a, -1);
    for (const n of ['position', 'normal', 'aS']) this.skin.getAttribute(n).needsUpdate = true;
    if (this.open) for (const n of ['position', 'normal']) this.cut.getAttribute(n).needsUpdate = true;
    return this;
  }
}

/** Flat plate from a contour with holes, lying in the plane y; upper side at y1, lower at y0. */
export function plate(shape: THREE.Shape, y0: number, y1: number, bevel = 0, curve = 48): THREE.BufferGeometry {
  const b = Math.min(bevel, (y1 - y0) / 2.05);
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: curve });
  // the drawing plane (x, y) becomes (x, −z)
  return g.rotateX(-Math.PI / 2).translate(0, y0 + b, 0);
}
/** Prism along z from a contour in the plane (x, y), between z0 and z1. */
export const prism = (shape: THREE.Shape, z0: number, z1: number, curve = 32): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: curve }).translate(0, 0, z0);
export const shapeOf = (pts: readonly P2[]): THREE.Shape => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

/** Slice of a solid round body: height along the axis, radius, mark of the material (its volume from the foot). */
export interface Disc { y: number; r: number; m: number }
/** Slices from pairs (radius, height), with the volume below each as their mark. */
export function discs(pts: readonly P2[], from = 0): Disc[] {
  let m = from;
  return pts.map(([r, y], i) => {
    if (i) { const [r0, y0] = pts[i - 1]; m += (Math.PI * (y - y0) * (r * r + r * r0 + r0 * r0)) / 3; }
    return { y, r, m };
  });
}
/** Smooth radius that the fibers near the axis follow. */
export function fiberRadius(st: readonly Disc[], soft: number): number[] {
  const n = st.length;
  return st.map((q) => {
    let [sum, all] = [0, 0];
    for (let i = 0; i < n - 1; i++) {
      const [a, b] = [st[i], st[i + 1]];
      const len = b.y - a.y;
      if (len < 1e-9) continue;
      const parts = Math.min(6, Math.max(1, Math.ceil(len / (soft * 0.5))));
      for (let p = 0; p < parts; p++) {
        const u = (p + 0.5) / parts;
        const d = (a.y + len * u - q.y) / soft;
        const g = (Math.exp(-d * d) * len) / parts;
        sum += g * (a.r + (b.r - a.r) * u) ** 2; all += g;
      }
    }
    return all > 1e-12 ? Math.sqrt(sum / all) : q.r;
  });
}
/** Place of a fiber (0 = axis, 1 = surface) in a body with the radius `r` and the smooth radius `f`. */
export const fiberAt = (u: number, r: number, f: number) => Math.min(r, f * u + (r - f) * u ** 5);
/** Columns of a cut face from the axis to the surface. */
const COLS = 12;
/**
 * Solid round body whose shape changes every frame. The columns of its cut face follow the fibers of the metal: straight at the axis,
 * along the surface outside. `aS` on the skin = angle (0..1) and mark; on the cut face = fiber (0..1) and mark.
 */
export class Billet {
  readonly skin = new THREE.BufferGeometry();
  readonly cut = new THREE.BufferGeometry();
  private readonly cs: Float32Array;
  constructor(readonly max: number, readonly seg = 64, readonly turn: { from: number; to: number } = BACK) {
    this.cs = new Float32Array((seg + 1) * 2);
    for (let j = 0; j <= seg; j++) { const a = turn.from + ((turn.to - turn.from) * j) / seg; this.cs.set([Math.cos(a), Math.sin(a)], j * 2); }
    const w = seg + 1;
    const attr = (g: THREE.BufferGeometry, n: number) => { for (const [k, s] of [['position', 3], ['normal', 3], ['aS', 2]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage)); };
    // two rows per piece between slices, two for each end
    attr(this.skin, (2 * (max - 1) + 4) * w);
    const idx: number[] = [];
    const quad = (a: number, b: number) => { for (let j = 0; j < seg; j++) { const [p, q] = [a * w + j, b * w + j]; idx.push(p, q, p + 1, q, q + 1, p + 1); } };
    for (let i = 0; i < max - 1; i++) quad(2 * i, 2 * i + 1);
    quad(2 * max - 2, 2 * max - 1);
    quad(2 * max, 2 * max + 1);
    this.skin.setIndex(idx);
    const c = COLS + 1;
    attr(this.cut, 2 * max * c);
    const cut: number[] = [];
    for (let i = 0; i < max - 1; i++) for (let j = 0; j < COLS; j++) {
      const p = i * c + j;
      cut.push(p, p + c, p + 1, p + c, p + c + 1, p + 1);
      const q = (max + i) * c + j;
      cut.push(q, q + 1, q + c, q + c, q + 1, q + c + 1);
    }
    this.cut.setIndex(cut);
    this.skin.boundingSphere = this.cut.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
  }
  /** `soft` = distance over which the fibers follow a change of the radius. */
  set(st: readonly Disc[], scale: number, soft = 4): this {
    const { max, seg, cs, turn } = this;
    if (st.length > max) throw new Error(`billet with ${st.length} slices, room for ${max}`);
    const [w, n, k] = [seg + 1, st.length, scale];
    const [pos, nor, as] = ['position', 'normal', 'aS'].map((q) => this.skin.getAttribute(q).array as Float32Array);
    const row = (at: number, q: Disc, r: number, nr: number, ny: number) => {
      let [i, a] = [at * w * 3, at * w * 2];
      for (let j = 0; j <= seg; j++, i += 3, a += 2) {
        const [c, s] = [cs[j * 2], cs[j * 2 + 1]];
        pos[i] = r * k * c; pos[i + 1] = q.y * k; pos[i + 2] = r * k * s;
        nor[i] = nr * c; nor[i + 1] = ny; nor[i + 2] = nr * s;
        as[a] = j / seg; as[a + 1] = q.m;
      }
    };
    const dir = (i: number): P2 => {
      const [a, b] = [st[i], st[i + 1]];
      const l = Math.hypot(b.r - a.r, b.y - a.y);
      return l < 1e-9 ? [0, 0] : [(b.y - a.y) / l, -(b.r - a.r) / l];
    };
    const soften = (a: P2, b: P2 | undefined): P2 => {
      if (!b || a[0] * b[0] + a[1] * b[1] < 0.85) return a;
      const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    };
    for (let i = 0; i < max - 1; i++) {
      if (i > n - 2) { row(2 * i, st[n - 1], st[n - 1].r, 1, 0); row(2 * i + 1, st[n - 1], st[n - 1].r, 1, 0); continue; }
      const d = dir(i);
      const [a, b] = [soften(d, i ? dir(i - 1) : undefined), soften(d, i < n - 2 ? dir(i + 1) : undefined)];
      row(2 * i, st[i], st[i].r, a[0], a[1]);
      row(2 * i + 1, st[i + 1], st[i + 1].r, b[0], b[1]);
    }
    row(2 * max - 2, st[0], 0, 0, -1); row(2 * max - 1, st[0], st[0].r, 0, -1);
    row(2 * max, st[n - 1], st[n - 1].r, 0, 1); row(2 * max + 1, st[n - 1], 0, 0, 1);
    const mean = fiberRadius(st, soft);
    const [cp, cn, ca] = ['position', 'normal', 'aS'].map((q) => this.cut.getAttribute(q).array as Float32Array);
    for (const [side, th, sign] of [[0, turn.from, 1], [max, turn.to, -1]] as const) {
      const [c, s] = [Math.cos(th), Math.sin(th)];
      for (let i = 0; i < max; i++) {
        const q = st[Math.min(i, n - 1)];
        const f = mean[Math.min(i, n - 1)];
        for (let j = 0; j <= COLS; j++) {
          const u = j / COLS;
          const r = fiberAt(u, q.r, f) * k;
          const v = (side + i) * (COLS + 1) + j;
          cp[v * 3] = r * c; cp[v * 3 + 1] = q.y * k; cp[v * 3 + 2] = r * s;
          cn[v * 3] = sign * s; cn[v * 3 + 1] = 0; cn[v * 3 + 2] = -sign * c;
          ca[v * 2] = u; ca[v * 2 + 1] = q.m;
        }
      }
    }
    for (const g of [this.skin, this.cut]) for (const q of ['position', 'normal', 'aS']) g.getAttribute(q).needsUpdate = true;
    return this;
  }
}
