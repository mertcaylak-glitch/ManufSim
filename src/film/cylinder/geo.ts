/** Meshes and materials of the cylinder film: turned bodies that change while they are machined, bare steel, chips, cutting inserts. */
import * as THREE from 'three';
import { outline, type P2 } from '../kit/path';
import { rng, Sparks } from '../fx';
import { cyl, merge } from '../geo';
import { clear } from '../kit/clear';
import type { Kit, Paint } from '../kit/set';
import { lin } from '../timing';
import { BACK, prism, sections, shapeOf, turned, type Turn } from '../kit/solids';
import type { Uniforms } from '../shading';
import type { MatOpts } from '../studio';
import { U } from './script';
import type { XR } from './shape';

const PI = Math.PI;
const TAU = 2 * PI;
export const FULL: Turn = { from: 0, to: TAU };
/** Outline (x, radius) in mm → (radius, height) in units. */
export const prof = (pts: readonly XR[]): P2[] => outline(pts.map(([x, r, q]) => [r, x, q ?? 0] as const)).map(([r, y]) => [r * U, y * U] as const);
/** Group whose y axis lies along x: a radius with the angle π points up. */
export function lying(kit: Kit, parent?: THREE.Object3D, x = 0): THREE.Group {
  const g = kit.group(parent);
  g.rotation.z = -PI / 2;
  g.position.x = x;
  return g;
}
/** Turned part of the cylinder: whole, or its back half with cut faces. */
export function part(kit: Kit, line: readonly XR[], skin: THREE.Material | Paint, parent: THREE.Object3D, cut: THREE.Material | false = false, seg = 120): void {
  const p = prof(line);
  kit.mesh(turned(p, cut ? { ...BACK, seg: seg / 2 } : { seg }), skin, parent);
  if (cut) kit.mesh(sections(p, BACK), cut, parent, { cast: false });
}

/** Turned body whose outline changes every frame; the number of its points stays the same. */
export class Live {
  readonly skin = new THREE.BufferGeometry();
  readonly cut = new THREE.BufferGeometry();
  private readonly cs: Float32Array;
  private readonly open: boolean;
  constructor(readonly n: number, readonly turn: { from: number; to: number } = BACK, readonly seg = 72) {
    this.open = turn.to - turn.from < TAU - 1e-6;
    const w = seg + 1;
    this.cs = new Float32Array(w * 2);
    for (let j = 0; j < w; j++) { const a = turn.from + ((turn.to - turn.from) * j) / seg; this.cs.set([Math.cos(a), Math.sin(a)], j * 2); }
    const attr = (g: THREE.BufferGeometry, m: number) => { for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(m * 3), 3).setUsage(THREE.DynamicDrawUsage)); };
    attr(this.skin, 2 * n * w);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const [p, q] = [2 * i * w + j, (2 * i + 1) * w + j]; idx.push(p, q, p + 1, q, q + 1, p + 1); }
    this.skin.setIndex(idx);
    attr(this.cut, 2 * n);
    this.cut.setIndex(new THREE.BufferAttribute(new Uint16Array(6 * n), 1).setUsage(THREE.DynamicDrawUsage));
    this.skin.boundingSphere = this.cut.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
  }
  set(points: readonly XR[]): this {
    const { n, seg, cs } = this;
    if (points.length !== n) throw new Error(`${points.length} points, expected ${n}`);
    let l = points.map(([x, r]) => [r * U, x * U] as const);
    let area = 0;
    l.forEach(([r, y], i) => { const [r2, y2] = l[(i + 1) % n]; area += r * y2 - r2 * y; });
    if (area < 0) l = l.reverse();
    const w = seg + 1;
    const [pos, nor] = ['position', 'normal'].map((k) => this.skin.getAttribute(k).array as Float32Array);
    for (let i = 0; i < n; i++) {
      const [a, b] = [l[i], l[(i + 1) % n]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nr, ny] = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
      for (const [e, q] of [[0, a], [1, b]] as const) {
        let v = (2 * i + e) * w * 3;
        for (let j = 0; j < w; j++, v += 3) {
          const [c, s] = [cs[j * 2], cs[j * 2 + 1]];
          pos[v] = q[0] * c; pos[v + 1] = q[1]; pos[v + 2] = q[0] * s;
          nor[v] = nr * c; nor[v + 1] = ny; nor[v + 2] = nr * s;
        }
      }
    }
    for (const k of ['position', 'normal']) this.skin.getAttribute(k).needsUpdate = true;
    if (!this.open) return this;
    const [cp, cn] = ['position', 'normal'].map((k) => this.cut.getAttribute(k).array as Float32Array);
    const idx = this.cut.index!;
    idx.array.fill(0);
    const tri = THREE.ShapeUtils.triangulateShape(l.map(([r, y]) => new THREE.Vector2(r, y)), []);
    let k = 0;
    for (const [side, j] of [[0, 0], [1, seg]] as const) {
      const [c, s] = [cs[j * 2], cs[j * 2 + 1]];
      l.forEach(([r, y], i) => { const v = (side * n + i) * 3; cp.set([r * c, y, r * s], v); cn.set([0, 0, 1], v); });
      for (const [a, b, d] of tri) { idx.array.set([side * n + a, side * n + b, side * n + d], k); k += 3; }
    }
    idx.needsUpdate = true;
    for (const q of ['position', 'normal']) this.cut.getAttribute(q).needsUpdate = true;
    return this;
  }
}

// ───────────────────────────── steel of the parts ─────────────────────────────
const f = (x: number) => x.toFixed(5);
/** Turns the pattern of a skin about its axis: a cut body stays where it is and still seems to turn. */
export const TURNING = '{ float sc0 = cos(uSpin); float ss0 = sin(uSpin); vOP.xz = mat2(sc0, ss0, -ss0, sc0) * vOP.xz; vON.xz = mat2(sc0, ss0, -ss0, sc0) * vON.xz; }';
/** Fine lines that the turning tool leaves. */
export const LINES = '{ float lw = fwidth(vOP.y * 85.0); float l1 = mix(fn3(vec3(vOP.y * 85.0, 0.5, 1.0)), 0.5, smoothstep(0.35, 1.1, lw)); float l2 = mix(fn3(vec3(vOP.y * 31.0, 0.5, 7.0)), 0.5, smoothstep(1.0, 3.0, lw)); rough *= (0.85 + 0.3 * l1) * mix(1.0, 1.0 / mix(0.8, 1.35, w1), 0.8); diffuseColor.rgb *= 0.95 + 0.1 * l2; }';
/** Machined steel. */
export const machined = (kit: Kit, key = 'machined', o: MatOpts & { wear?: number; bump?: number } = {}, color = '#aeb4bb') => kit.studio.steel(color, { metal: 1, rough: 0.33, wear: 0.12, bump: 0.015, ...o, key: `cyl-${key}`, after: `${LINES} ${o.after ?? ''}` });
export const chrome = (kit: Kit) => kit.studio.steel('#dfe5ec', { metal: 1, rough: 0.085, wear: 0.02, bump: 0, key: 'cyl-chrome' });

/**
 * Skin of the barrel. The radius tells what has happened to a place: brown rolling skin, rough or fine cut, honed bore with its cross
 * pattern (`uHoned` 0..1).
 */
export function barrelSkin(kit: Kit, key: string, u: { spin: { value: number }; honed?: { value: number } }, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const uniforms: Uniforms = { uSpin: u.spin, uHoned: u.honed ?? { value: 0 }, ...o.uniforms };
  return kit.studio.steel('#b3b9c0', {
    metal: 0.3, rough: 0.34, wear: 0.1, bump: 0.03, ...o, uniforms, key: `barrel-${key}`,
    vertexMain: `${TURNING} ${o.vertexMain ?? ''}`,
    after: `float rr = length(vOP.xz); float side = 1.0 - abs(normalize(vON).y);
      float raw = max(step(${f(1.3575)}, rr), step(rr, ${f(1.066)})) * step(0.4, side);
      float sc = fbm3(vOP * vec3(2.0, 0.8, 2.0)); float sp = fbm3(vOP * 8.0);
      vec3 rust = mix(vec3(0.062, 0.052, 0.05), vec3(0.27, 0.115, 0.05), smoothstep(0.34, 0.62, sc + 0.3 * (sp - 0.47)));
      float inner = step(rr, 1.2) * (1.0 - raw) * step(0.4, side);
      float first = inner * step(rr, ${f(1.0935)});
      ${LINES}
      rough *= mix(1.0, 1.55, first); diffuseColor.rgb *= mix(1.0, 0.8, first);
      float ang = atan(vOP.z, vOP.x) * 1.1;
      float h1 = abs(fract((vOP.y * 0.82 + ang * 0.57) * 16.0) - 0.5); float h2 = abs(fract((vOP.y * 0.82 - ang * 0.57) * 16.0) - 0.5);
      float hw = fwidth(vOP.y * 16.0) + fwidth(ang) * 9.0; float hn = inner * uHoned;
      float cross0 = (smoothstep(0.12 + hw, 0.02, h1) * fn3(vec3(vOP.y * 9.0, ang * 4.0, 1.0)) + smoothstep(0.12 + hw, 0.02, h2) * fn3(vec3(vOP.y * 9.0, ang * 4.0, 5.0))) * (1.0 - smoothstep(0.3, 1.2, hw));
      rough *= mix(1.0, 0.62, hn); rough += hn * cross0 * 0.45; diffuseColor.rgb *= 1.0 + hn * (0.18 - 0.42 * cross0);
      diffuseColor.rgb = mix(diffuseColor.rgb, rust, raw); rough *= mix(1.0, 2.5, raw); shine = 1.0 - raw; relief = mix(1.0, 5.0, raw);
      ${o.after ?? ''}`,
  });
}
/** Part of the cylinder that is cut open: warm like the workpiece in all films. */
export const cutSteel = (kit: Kit) => kit.cutFace();

// ───────────────────────────── cutting tools ─────────────────────────────
/** Rhombic insert with 55° (DNMG 150608): its tip at the origin, cutting to the left; `up` = the tip points up. */
export function insertGeo(up: boolean): THREE.BufferGeometry {
  const [len, a, b] = [0.155, (3 * PI) / 180, (58 * PI) / 180];
  const [d1, d2] = [[Math.sin(a) * len, -Math.cos(a) * len], [Math.sin(b) * len, -Math.cos(b) * len]] as const;
  const k = up ? 1 : -1;
  const pts = outline([[0, 0, 0.008], [d1[0], d1[1], 0.008], [d1[0] + d2[0], d1[1] + d2[1], 0.008], [d2[0], d2[1], 0.008]].map(([x, y, r]) => [x, y * k, r] as const));
  const s = shapeOf(pts);
  const c = new THREE.Path();
  c.absarc((d1[0] + d2[0]) / 2, ((d1[1] + d2[1]) / 2) * k, 0.026, 0, TAU, true);
  s.holes.push(c);
  return prism(s, -0.0635, 0, 20);
}
/** Middle of the insert, where its screw sits. */
export const INSERT_MID = [0.0698, -0.1185] as const;
export const gold = (kit: Kit) => kit.studio.steel('#d9ab3f', { metal: 1, rough: 0.3, wear: 0.12, bump: 0.02, key: 'cyl-insert' });
/** Triangular insert for the thread; its tip at the origin, pointing down. */
export function threadInsertGeo(): THREE.BufferGeometry {
  const pts = outline([[0, 0, 0.004], [0.13, 0.225, 0.02], [-0.13, 0.225, 0.02]]);
  return prism(shapeOf(pts), -0.05, 0);
}

/** Curled chips that fly off a moving tool, fall and stay for a while. Every chip is a pure function of the time. */
export interface ChipOpts {
  n: number; life: number; window: readonly [number, number];
  at: (t: number) => readonly [number, number, number];
  /** Speed (units/s), its scatter, gravity. */
  v: readonly [number, number, number]; spread: number; g: number;
  floor: (x: number, z: number) => number;
  size: number;
  /** False while the tool does not cut. */
  on?: (t: number) => boolean;
  color?: string;
}
export class Chips {
  private readonly mesh: THREE.InstancedMesh;
  private readonly own: { off: number; d: readonly [number, number, number]; e: THREE.Euler; w: number; s: number }[];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly k = new THREE.Vector3();
  constructor(kit: Kit, parent: THREE.Object3D, private readonly o: ChipOpts, seed = 5) {
    const r = rng(seed);
    this.own = Array.from({ length: o.n }, (_, i) => ({ off: (i + r() * 0.8) / o.n, d: [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1] as const, e: new THREE.Euler(r() * TAU, r() * TAU, r() * TAU), w: 4 + r() * 12, s: 0.6 + r() * 0.8 }));
    this.mesh = new THREE.InstancedMesh(chipGeo(4.6), chipSteel(kit, o.color), o.n);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  update(t: number) {
    const { life, window: [a, b], at, v, spread, g, floor, size, on } = this.o;
    this.own.forEach((c, i) => {
      const k = Math.floor((t - a) / life - c.off);
      const born = a + (k + c.off) * life;
      const age = t - born;
      let s = 0;
      if (k >= 0 && born < b && (!on || on(born))) {
        const from = at(born);
        const w = c.d.map((q, j) => v[j] + q * spread);
        const ground = (q: number) => floor(from[0] + w[0] * q, from[2] + w[2] * q) + size * 0.3;
        // time of the landing: searched in small steps
        let hit = age;
        for (let q = 0.04; q < age; q += 0.04) if (from[1] + w[1] * q - 0.5 * g * q * q < ground(q)) { hit = q; break; }
        this.p.set(from[0] + w[0] * hit, Math.max(ground(hit), from[1] + w[1] * hit - 0.5 * g * hit * hit), from[2] + w[2] * hit);
        this.e.set(c.e.x + c.w * hit, c.e.y + c.w * 0.6 * hit, c.e.z);
        s = size * c.s * Math.min(1, age * 14) * Math.min(1, (life - age) * 3);
      }
      this.m.compose(this.p, this.q.setFromEuler(this.e), this.k.setScalar(Math.max(1e-5, s)));
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
/** Ribbon of a chip, curled into a flat helix with `turn` radians; size about 1. */
export function chipGeo(turn: number, r0 = 0.32): THREE.BufferGeometry {
  const n = Math.max(3, Math.ceil(turn * 5));
  const [pos, nor, idx]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    const a = (turn * i) / n;
    const r = r0 * (1 + 0.06 * a);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const [z, dr] of [[-0.2, 0], [0.2, 0], [0.2, 0.05], [-0.2, 0.05]] as const) { pos.push((r + dr) * c, (r + dr) * s, z + a * 0.09); const k = dr ? 1 : -1; nor.push(c * k, s * k, 0); }
  }
  for (let i = 0; i < n; i++) { const a = i * 4; const b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 2, a + 3, b + 2, a + 3, b + 3, b + 2, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1, a, b, a + 3, b, b + 3, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
/** Hot steel chips turn straw yellow, brown and blue. */
export const chipSteel = (kit: Kit, color = '#8f8a86') => kit.studio.steel(color, {
  metal: 0.95, rough: 0.34, wear: 0, bump: 0, side: THREE.DoubleSide, key: 'cyl-chip',
  after: 'float cc = fn3(vOP * 1.9); diffuseColor.rgb = mix(mix(vec3(0.42, 0.33, 0.17), vec3(0.2, 0.16, 0.2), smoothstep(0.3, 0.5, cc)), vec3(0.13, 0.19, 0.36), smoothstep(0.5, 0.75, cc)) * 1.25;',
});
/** Thread as a function of height and angle on a rod or tube: `uDeep` at the free end, `uBefore` further in, border at `uAt`. */
export function threadSkin(o: { from: number; to: number; r: number; pitch: number; depth: number; inner?: boolean }, u: { deep: { value: number }; before: { value: number }; at: { value: number } }): Pick<MatOpts, 'uniforms' | 'vertexHead' | 'vertexMain' | 'fragmentHead' | 'bend'> {
  const p = o.pitch * U;
  const fn = `float tooth(float q) { float d = abs(fract(q) - 0.5) * 2.0; return 1.0 - clamp((d - 0.12) / 0.76, 0.0, 1.0); }
    float sunk(float y, float th) { float on0 = smoothstep(${f(o.from * U - 0.002)}, ${f(o.from * U + 0.01)}, y) * (1.0 - smoothstep(${f(o.to * U - 0.012)}, ${f(o.to * U + 0.002)}, y));
      return on0 * mix(uBefore, uDeep, smoothstep(uAt - ${f(p * 0.4)}, uAt + ${f(p * 0.4)}, y)) * ${f(o.depth * U)} * tooth(y / ${f(p)} + th / 6.2831853); }`;
  return {
    uniforms: { uDeep: u.deep, uBefore: u.before, uAt: u.at },
    vertexHead: fn,
    vertexMain: `{ float r0 = length(position.xz); if (abs(r0 - ${f(o.r * U)}) < 0.004) { float th = atan(position.z, position.x); transformed.xz *= (r0 - sunk(position.y, th)) / r0; } }`,
    fragmentHead: fn,
    bend: `if (abs(length(vOP.xz) - ${f(o.r * U)}) < 0.004 && abs(vON.y) < 0.5) { float th = atan(vOP.z, vOP.x); float e = ${f(p * 0.02)}; float pw = fwidth(vOP.y) / ${f(p)};
      float sl = (sunk(vOP.y + e, th) - sunk(vOP.y - e, th)) / (2.0 * e) * (1.0 - smoothstep(0.3, 0.9, pw)); bent = normalize(on + vec3(0.0, sl, 0.0)); }`,
  };
}
/** Tube wall with rows fine enough for a thread between `from` and `to` (mm). */
export function threadedWall(from: number, to: number, r: number, pitch: number, per = 10, seg = 128, turn: Turn = FULL): THREE.BufferGeometry {
  const rows = Math.ceil(((to - from) / pitch) * per);
  const { from: t0 = 0, to: t1 = TAU } = turn;
  const [pos, nor, idx]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= seg; j++) {
    const a = t0 + ((t1 - t0) * j) / seg;
    pos.push(r * U * Math.cos(a), (from + ((to - from) * i) / rows) * U, r * U * Math.sin(a));
    nor.push(Math.cos(a), 0, Math.sin(a));
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const [p, q] = [i * (seg + 1) + j, (i + 1) * (seg + 1) + j]; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// ───────────────────────────── liquid and hoist ─────────────────────────────
type P3 = readonly [number, number, number];
export interface JetOpts {
  /** Speed at the nozzle, gravity, time of flight: the stream is a parabola. */
  v: P3; g: number; time: number; r: number;
  window: readonly [number, number];
  tint?: readonly [number, number, number]; drops?: number; dropColor?: string;
  /** Points of the hose behind the nozzle, seen from the mouth; none = the liquid comes out of the part itself. */
  hose?: readonly P3[]; hosePaint?: Paint;
}
/** Closed stream of cooling liquid or oil that ripples on its way and breaks into drops where it lands. */
export class Jet {
  readonly root: THREE.Group;
  private readonly head = { value: 0 };
  private readonly tail = { value: 0 };
  private readonly drops?: Sparks;
  private readonly end: THREE.Vector3;
  constructor(kit: Kit, parent: THREE.Object3D, private readonly o: JetOpts, seed = 5) {
    const { v, g, time, r } = o;
    this.root = kit.group(parent);
    const at = (s: number) => { const q = s * time; return new THREE.Vector3(v[0] * q, v[1] * q - 0.5 * g * q * q, v[2] * q); };
    this.end = at(1);
    const [n, m] = [48, 14];
    const [pos, nor, way, idx]: [number[], number[], number[], number[]] = [[], [], [], []];
    const side = new THREE.Vector3(v[2], 0, -v[0]);
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1);
    side.normalize();
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const p = at(s);
      const d = new THREE.Vector3(v[0], v[1] - g * s * time, v[2]).normalize();
      const up = new THREE.Vector3().crossVectors(d, side).normalize();
      for (let j = 0; j <= m; j++) {
        const a = (TAU * j) / m;
        const q = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        pos.push(p.x + q.x * r, p.y + q.y * r, p.z + q.z * r);
        nor.push(q.x, q.y, q.z);
        way.push(s, a);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const [a, b] = [i * (m + 1) + j, (i + 1) * (m + 1) + j]; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('aWay', new THREE.Float32BufferAttribute(way, 2));
    geo.setIndex(idx);
    const len = this.end.length() / r;
    const wave = `float swell(vec2 w) { float s = w.x * ${f(len * 0.16)} - uTime * ${f((len * 0.16) / time)}; return (0.55 * sin(s * 1.9 + 1.3 * sin(w.y)) + 0.45 * sin(s * 4.3 + 2.0 * cos(w.y) + 1.0)) * (0.25 + 0.75 * w.x); }`;
    const skin = clear(kit, `cyl-jet-${seed}`, {
      tint: o.tint ?? [0.7, 0.8, 0.79], body: 0.42, edge: 0.95, rough: 0.09, side: THREE.DoubleSide,
      uniforms: { uHead: this.head, uTail: this.tail },
      vertexHead: `attribute vec2 aWay; varying vec2 vWay; ${wave}`,
      vertexMain: `vWay = aWay; transformed += normal * ${f(r)} * (0.34 * swell(aWay) - 0.18 * aWay.x + 0.9 * smoothstep(0.9, 1.0, aWay.x));`,
      fragmentHead: `varying vec2 vWay; ${wave}`,
      cut: 'edge = min(uHead - vWay.x, vWay.x - uTail);',
      more: `float st = fn3(vec3(vWay.x * ${f(len * 0.3)} - uTime * ${f((len * 0.3) / time)}, cos(vWay.y) * 1.6, sin(vWay.y) * 1.6)); body += 0.4 * smoothstep(0.42, 0.75, st); tone *= 0.8 + 0.5 * st; alpha *= 1.0 - 0.7 * smoothstep(0.93, 1.0, vWay.x);`,
      bend: 'float e1 = swell(vWay + vec2(0.012, 0.0)) - swell(vWay - vec2(0.012, 0.0)); float e2 = swell(vWay + vec2(0.0, 0.25)) - swell(vWay - vec2(0.0, 0.25)); bent = normalize(on + vec3(e2, e1, -e2) * 0.42);',
    });
    kit.mesh(geo, skin, this.root, { cast: false }).renderOrder = 5;
    if (o.hose) {
      const back = new THREE.Vector3(...v).normalize();
      const pts = [[0, 0, 0] as P3, back.clone().multiplyScalar(-0.3).toArray() as unknown as P3, ...o.hose].map((p) => new THREE.Vector3(...p));
      kit.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r * 2.1, 14), o.hosePaint ?? 'dark', this.root);
      const mouth = cyl(r * 1.5, 0.22, 0, 0, 0, 'y', 20, r * 2.4);
      mouth.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), back)).translate(-back.x * 0.08, -back.y * 0.08, -back.z * 0.08);
      kit.mesh(mouth, 'bright', this.root);
    }
    if (o.drops !== 0) this.drops = kit.fx(parent, new Sparks(kit.studio, { n: o.drops ?? 90, at: [0, 0, 0], dir: [-v[0] * 0.2, 1, -v[2] * 0.2 + 0.2], spread: 0.9, speed: [0.5, 2.1], g: 10, life: 0.4, width: r * 0.1, streak: 0.007, jitter: [r, r * 0.5, r], window: [o.window[0] + time, o.window[1] + time], grain: o.dropColor ?? '#aebfc0', bright: 0.8 }, seed));
  }
  /** The mouth of the nozzle stands at `p` (coordinates of the set). */
  update(t: number, p: P3) {
    const { time, window: [a, b] } = this.o;
    this.root.position.set(...p);
    this.head.value = lin(t, a, a + time) * 1.02;
    this.tail.value = t < b ? -0.02 : lin(t, b, b + time) * 1.04;
    if (this.drops) (this.drops.u.uO.value as THREE.Vector3).copy(this.end).add(this.root.position);
  }
}

/** Crane hook with an eye bolt: the eye sits at the origin, the rope goes up out of the picture. */
export function hoist(kit: Kit, parent: THREE.Object3D): THREE.Group {
  const g = kit.group(parent);
  kit.mesh(merge([new THREE.TorusGeometry(0.17, 0.05, 12, 32).translate(0, 0.24, 0), cyl(0.13, 0.08, 0, 0.03, 0, 'y', 28)]), 'bright', g);
  const hook = new THREE.CatmullRomCurve3([[0.02, 0.62, -0.3], [0, 0.42, -0.26], [0, 0.31, -0.06], [0, 0.4, 0.17], [0, 0.66, 0.2], [0, 0.94, 0.06], [0, 1.16, 0]].map((q) => new THREE.Vector3(...(q as [number, number, number]))));
  kit.mesh(new THREE.TubeGeometry(hook, 48, 0.075, 12), 'yellow', g);
  kit.mesh(merge([cyl(0.2, 0.34, 0, 1.28, 0, 'y', 28), cyl(0.12, 0.2, 0, 1.54, 0, 'y', 24)]), 'yellow', g);
  kit.mesh(cyl(0.05, 16, 0, 9.6, 0, 'y', 12), 'frame', g);
  return g;
}
