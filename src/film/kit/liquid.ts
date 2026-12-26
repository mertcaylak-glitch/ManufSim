/** Liquid that fills a vessel: the volume decides the level, waves run over the surface, foam lies on it. */
import * as THREE from 'three';

const PI = Math.PI;

/** Room that is filled, a body of revolution (mm). */
export interface Room {
  /** Height of the floor at a radius; highest place of the liquid under a neck. */
  bottom(r: number): number;
  roof(r: number, y: number): number;
  /** Radii between which the liquid lies when it stands at the height y. */
  span(y: number): { lo: number; hi: number };
  /** Radius of the wall at a height; needed where the wall has grooves or a shoulder. */
  wall?(y: number): number;
  levelOf(volume: number): number;
  /** Units per mm. */
  scale: number;
}

/** Liquid in a vessel that is cut open along z = 0: front face, moving surface, foam. */
export class Liquid {
  readonly front = new THREE.BufferGeometry();
  readonly top = new THREE.BufferGeometry();
  readonly foam = new THREE.BufferGeometry();
  readonly foamTop = new THREE.BufferGeometry();
  /** Rows of the front face: one, or many when it has to follow the wall. */
  private readonly rows: number;
  constructor(private readonly room: Room, private readonly n = 90, private readonly seg = 64) {
    const m = (this.rows = room.wall ? 70 : 1);
    const f = this.front;
    f.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    f.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 2 * 3).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    const tri: number[] = [];
    for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = (s * (n + 1) + i) * (m + 1) + j; const b = a + m + 1; if (s) tri.push(a, b, a + 1, a + 1, b, b + 1); else tri.push(a, a + 1, b, a + 1, b + 1, b); }
    f.setIndex(tri);
    f.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 9);
    for (const g of [this.foam]) {
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((n + 1) * 4 * 3).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
      const idx: number[] = [];
      for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { const a = s * 2 * (n + 1) + 2 * i; if (s) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 9);
    }
    for (const g of [this.top, this.foamTop]) {
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (seg + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((n + 1) * (seg + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const idx: number[] = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; idx.push(a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1); }
      g.setIndex(idx);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 9);
    }
  }
  /** Volume (mm³), height of the waves (mm), thickness of the foam (mm). */
  set(volume: number, wave: number, foam: number, t: number) {
    const { n, seg, rows } = this;
    const { bottom, roof, wall, scale: U } = this.room;
    const y0 = this.room.levelOf(volume);
    const { lo, hi } = this.room.span(y0);
    const inner = lo > 0.5 ? lo : 0;
    // the liquid arrives at the wall: rings run inward from there and meet waves that go round
    const w = (r: number, a: number) => wave * (0.5 * Math.sin(r * 0.42 + t * 11) * (0.35 + r / 50) + 0.42 * Math.sin(r * 0.21 - t * 7 + 2 * a) + 0.34 * Math.sin(0.33 * r * Math.cos(a) + t * 5.3 + 1) + 0.26 * Math.sin(0.61 * r * Math.sin(a) - t * 8.1));
    const level = (r: number, a: number) => roof(r, Math.max(bottom(r) + 0.05, y0 + w(r, a)));
    const cover = (r: number, a: number) => roof(r, level(r, a) + foam * (0.82 + 0.18 * Math.sin(r * 0.9 + a * 5 + t * 3)));
    const f = this.front.getAttribute('position') as THREE.BufferAttribute;
    const g = this.foam.getAttribute('position') as THREE.BufferAttribute;
    for (let s = 0; s < 2; s++) for (let i = 0; i <= n; i++) {
      const r = inner + ((hi - inner) * i) / n;
      const a = s ? 2 * PI : PI;
      const x = (s ? r : -r) * U;
      const k = s * 2 * (n + 1) + 2 * i;
      const y = level(r, a);
      const low = Math.min(bottom(r), y);
      for (let j = 0; j <= rows; j++) {
        const h = low + ((y - low) * j) / rows;
        const q = wall ? Math.min(r, wall(h)) : r;
        f.setXYZ((s * (n + 1) + i) * (rows + 1) + j, (s ? q : -q) * U, h * U, 0);
      }
      g.setXYZ(k, x, y * U, 0.002); g.setXYZ(k + 1, x, cover(r, a) * U, 0.002);
    }
    f.needsUpdate = g.needsUpdate = true;
    const edge = wall ? Math.min(hi, wall(y0)) : hi;
    for (const [geo, h] of [[this.top, level], [this.foamTop, cover]] as const) {
      const [p, q] = [geo.getAttribute('position') as THREE.BufferAttribute, geo.getAttribute('normal') as THREE.BufferAttribute];
      for (let i = 0; i <= n; i++) for (let j = 0; j <= seg; j++) {
        const r = inner + ((edge - inner) * i) / n;
        const a = PI + (PI * j) / seg;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const y = h(r, a);
        const dr = (h(r + 0.4, a) - y) / 0.4;
        const da = (h(r, a + 0.03) - y) / (0.03 * Math.max(3, r));
        const l = Math.hypot(dr, da, 1);
        const k = i * (seg + 1) + j;
        p.setXYZ(k, r * c * U, y * U, r * s * U);
        q.setXYZ(k, (-dr * c + da * s) / l, 1 / l, (-dr * s - da * c) / l);
      }
      p.needsUpdate = q.needsUpdate = true;
    }
    return y0;
  }
}
