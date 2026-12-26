/** Meshes and materials of the bolt film: hexagon head, thread that rises in the shader, cut faces with the fibers of the metal. */
import * as THREE from 'three';
import { merge } from '../geo';
import type { Kit } from '../kit/set';
import { outline, type P2 } from '../kit/path';
import { discs, facing, fiberAt, fiberRadius, turned, type Disc, type Turn } from '../kit/solids';
import type { Uniforms } from '../shading';
import { BLANK, BOLT, hexR, PIN, rolledR, topAt } from './shape';
import { U } from './script';

const PI = Math.PI;
const TAU = 2 * PI;
export const mm = (pts: readonly P2[]): P2[] => pts.map(([r, y]) => [r * U, y * U] as const);
/** Outline in mm with round corners → units. */
export const line = (pts: Parameters<typeof outline>[0]) => mm(outline(pts));

/** Hexagon head with the chamfer of its top, standing on y = 0. */
export function hexHead({ from = 0, to = TAU }: Turn = {}, seg = 12): THREE.BufferGeometry {
  const [pos, nor, idx]: [number[], number[], number[]] = [[], [], []];
  const slope = Math.tan(PI / 6);
  const put = (th: number, r: number, y: number, n: readonly [number, number, number]) => { pos.push(r * U * Math.cos(th), y * U, r * U * Math.sin(th)); nor.push(...n); return pos.length / 3 - 1; };
  // half sides: from the middle of a flat to a corner or back
  const n = Math.round((to - from) / (PI / 6));
  for (let k = 0; k < n; k++) {
    const a0 = from + (k * PI) / 6;
    const flat = (PI / 3) * Math.round((a0 + PI / 12) / (PI / 3));
    for (let j = 0; j < seg; j++) {
      const [a, b] = [a0 + (PI / 6) * (j / seg), a0 + (PI / 6) * ((j + 1) / seg)];
      const [ra, rb] = [hexR(a), hexR(b)];
      const side = [Math.cos(flat), 0, Math.sin(flat)] as const;
      const cone = (t: number) => { const l = Math.hypot(1, slope); return [(Math.cos(t) * slope) / l, 1 / l, (Math.sin(t) * slope) / l] as const; };
      const quad = (p: number, q: number, s: number, t: number) => idx.push(p, q, s, q, t, s);
      quad(put(a, ra, 0, side), put(a, ra, topAt(ra), side), put(b, rb, 0, side), put(b, rb, topAt(rb), side));
      quad(put(a, ra, topAt(ra), cone(a)), put(a, BOLT.top, BOLT.k, cone(a)), put(b, rb, topAt(rb), cone(b)), put(b, BOLT.top, BOLT.k, cone(b)));
      idx.push(put(a, BOLT.top, BOLT.k, [0, 1, 0]), put(b, BOLT.top, BOLT.k, [0, 1, 0]), put(0, 0, BOLT.k, [0, 1, 0]));
      quad(put(a, ra, 0, [0, -1, 0]), put(a, 1, 0, [0, -1, 0]), put(b, rb, 0, [0, -1, 0]), put(b, 1, 0, [0, -1, 0]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return facing(g);
}
/** Blank before the thread is rolled: pin and hexagon head; the foot is at y = 0. */
export const blankGeo = (turn?: Turn, seg = 64) => merge([turned(mm([[0, 0], ...PIN, [0, BOLT.L]]), { ...turn, seg }), hexHead(turn).translate(0, BOLT.L * U, 0)]);
/** Ring that the trimming tool shears off: from the round head to the hexagon. */
export function ringGeo(turn: { from: number; to: number }, seg = 96): THREE.BufferGeometry {
  const [pos, nor, idx]: [number[], number[], number[]] = [[], [], []];
  const w = 5;
  for (let j = 0; j <= seg; j++) {
    const th = turn.from + ((turn.to - turn.from) * j) / seg;
    const [c, s] = [Math.cos(th), Math.sin(th)];
    const h = hexR(th);
    const loop: readonly (readonly [number, number, number, number])[] = [[h, 0, 0, -1], [BOLT.round, 0, 1, -0.3], [BOLT.round, topAt(BOLT.round), 1, 0.4], [h, topAt(h), 0, 1], [h, 0, -1, 0]];
    for (const [r, y, nr, ny] of loop) { const l = Math.hypot(nr, ny); pos.push(r * U * c, y * U, r * U * s); nor.push((nr / l) * c, ny / l, (nr / l) * s); }
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < w - 1; i++) { const [p, q] = [j * w + i, (j + 1) * w + i]; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return facing(g);
}
/** Profile of the finished head in the cut (a flat side lies in the cutting plane). */
export const HEAD_CUT: readonly P2[] = [[BOLT.s, 0], [BOLT.s, topAt(BOLT.s)], [BOLT.top, BOLT.k]];
/** Slices of the trimmed blank with its foot at 0. */
export const trimmedDiscs = (): Disc[] => discs([...PIN, ...HEAD_CUT.map(([r, y]) => [r, y + BOLT.L] as const)]);

const f = (x: number) => x.toFixed(5);
/** Thread as a function of the height and the angle; `aT` = base radius, share of the depth, limit (chamfer at the tip). */
const THREAD_GLSL = /* glsl */ `
float ridge(float p) { float d = abs(fract(p) - 0.5); float h = 1.0 - clamp((d - 0.0625) / 0.3125, 0.0, 1.0); return h < 0.22 ? h * h / 0.44 + 0.5 * h : h; }
float threadR(float p) { return ${f(BOLT.root * U)} + ${f((BOLT.r - BOLT.root) * U)} * ridge(p); }
float rolledR(float p, vec3 a) { float q = threadR(p); return min(a.z, sqrt(max(1e-6, a.x * a.x + a.y * uDepth * (q * q - ${f((BLANK * U) ** 2)})))); }`;
const PITCH = BOLT.pitch * U;
/** Material options that raise a thread on `pinGeo`. */
export const threadOpts = (depth: { value: number }) => ({
  uniforms: { uDepth: depth } as Uniforms,
  vertexHead: `attribute vec3 aT; varying vec3 vT; ${THREAD_GLSL}`,
  vertexMain: `vT = aT; { float th = atan(position.z, position.x); float rr = rolledR(position.y / ${f(PITCH)} + th / 6.2831853, aT); if (aT.x > 0.0) transformed.xz = vec2(cos(th), sin(th)) * rr; } vOP = transformed;`,
  fragmentHead: `varying vec3 vT; ${THREAD_GLSL}`,
  bend: `if (vT.y > 0.001) { float th = atan(vOP.z, vOP.x); float ph = vOP.y / ${f(PITCH)} + th / 6.2831853; float e = 0.02; float pw = fwidth(vOP.y) / ${f(PITCH)};
    float sl = (rolledR(ph + e, vT) - rolledR(ph - e, vT)) / (2.0 * e * ${f(PITCH)}) * (1.0 - smoothstep(0.25, 0.7, pw)); bent = normalize(on - vec3(0.0, sl, 0.0)); }`,
});
/** Pin with rows fine enough for the thread; foot at y = 0. The radius is set by the shader. */
export function pinGeo(turn: Turn = {}, seg = 96, per = 14): THREE.BufferGeometry {
  const { from = 0, to = TAU } = turn;
  const ys: number[] = [];
  for (let y = 0; y < BOLT.thread + 0.2; y += BOLT.pitch / per) ys.push(y);
  for (let y = BOLT.thread + 1; y <= BOLT.L + 1e-6; y += 3) ys.push(Math.min(y, BOLT.L));
  ys.push(BOLT.L);
  const [pos, nor, a, idx]: [number[], number[], number[], number[]] = [[], [], [], []];
  const w = seg + 1;
  for (const y of ys) for (let j = 0; j <= seg; j++) {
    const th = from + ((to - from) * j) / seg;
    const q = threadBase(y);
    pos.push(q[0] * U * Math.cos(th), y * U, q[0] * U * Math.sin(th));
    nor.push(Math.cos(th), 0, Math.sin(th));
    a.push(q[0] * U, q[1], q[2] * U);
  }
  for (let i = 0; i < ys.length - 1; i++) for (let j = 0; j < seg; j++) { const [p, q] = [i * w + j, (i + 1) * w + j]; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  // face of the tip
  const base = pos.length / 3;
  pos.push(0, 0, 0); nor.push(0, -1, 0); a.push(0, 0, 9);
  for (let j = 0; j <= seg; j++) { const th = from + ((to - from) * j) / seg; pos.push(BOLT.tip * U * Math.cos(th), 0, BOLT.tip * U * Math.sin(th)); nor.push(0, -1, 0); a.push(0, 0, 9); }
  for (let j = 0; j < seg; j++) idx.push(base, base + 1 + j, base + 2 + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(a, 3));
  g.setIndex(idx);
  return facing(g);
}
const smooth = (x: number) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
/** Base radius, share of the thread depth and limit at a height (mm). */
export function threadBase(y: number): [number, number, number] {
  let i = 1;
  while (i < PIN.length - 1 && PIN[i][1] < y) i++;
  const [a, b] = [PIN[i - 1], PIN[i]];
  const r = a[0] + ((b[0] - a[0]) * Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1]))));
  const end = PIN[2][1];
  const share = smooth(y / 0.9) * smooth((end - y) / 1.4);
  return [r, share, y < 2 ? BOLT.tip + y * 1.05 : 99];
}
/** Hexagon head with the attribute that the thread shader expects. */
export function plainAttr(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a[i * 3 + 2] = 9;
  g.setAttribute('aT', new THREE.BufferAttribute(a, 3));
  return g;
}
/** Cut face of the finished bolt on one side of the axis: fibers follow head and thread. `aS` = fiber and height. */
export function fiberFace(angle: 0 | 1, soft = 4.5): THREE.BufferGeometry {
  const ys: P2[] = [];
  for (let y = 0; y < PIN[2][1]; y += BOLT.pitch / 24) { const [r, share, lim] = threadBase(y); ys.push([Math.min(lim, Math.sqrt(r * r + share * (rolledR(y / BOLT.pitch + angle / 2, 1) ** 2 - BLANK ** 2))), y]); }
  for (let y = PIN[2][1]; y <= BOLT.L + 1e-6; y += 0.4) ys.push([threadBase(y)[0], y]);
  ys.push([BOLT.r, BOLT.L]);
  for (const [r, y] of HEAD_CUT.slice(0, 1)) ys.push([r, y + BOLT.L]);
  for (let i = 1; i <= 14; i++) ys.push([BOLT.s, BOLT.L + (topAt(BOLT.s) * i) / 14]);
  ys.push([BOLT.top, BOLT.L + BOLT.k]);
  const st = discs(ys);
  const mean = fiberRadius(st, soft);
  const cols = 20;
  const [pos, nor, a, idx]: [number[], number[], number[], number[]] = [[], [], [], []];
  st.forEach((q, i) => {
    for (let j = 0; j <= cols; j++) { const u = j / cols; pos.push((angle ? -1 : 1) * fiberAt(u, q.r, mean[i]) * U, q.y * U, 0); nor.push(0, 0, 1); a.push(u, q.y); }
    if (i) for (let j = 0; j < cols; j++) { const [p, r] = [(i - 1) * (cols + 1) + j, i * (cols + 1) + j]; idx.push(p, r, p + 1, r, r + 1, p + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(a, 2));
  g.setIndex(idx);
  return facing(g);
}

const FIBER_HEAD = 'attribute vec2 aS; varying vec2 vS;';
/** Cut metal with its fibers. `etched`: gray like a polished and etched sample. */
export const fibers = (kit: Kit, etched = false, uniforms: Uniforms = {}) => kit.studio.steel(etched ? '#a3a7ad' : '#dc6f22', {
  metal: etched ? 0.5 : 0.1, rough: 0.5, wear: 0, bump: 0, side: THREE.DoubleSide, key: `fibers${etched ? '-etched' : ''}`, uniforms,
  vertexHead: FIBER_HEAD, vertexMain: 'vS = aS;', fragmentHead: 'varying vec2 vS;',
  after: `rough = 1.0; float fq = vS.x * ${etched ? '9.0' : '8.0'}; float fw = fwidth(fq); float ln = smoothstep(0.5 - 0.1 - fw, 0.5 - 0.03, abs(fract(fq) - 0.5)) * (1.0 - smoothstep(0.35, 0.9, fw));
    float gr = fn3(vec3(vS.x * 70.0, vS.y * ${etched ? '0.3' : '0.02'}, 3.0)); diffuseColor.rgb *= (0.86 + 0.24 * gr) * (1.0 - ${etched ? '0.62' : '0.5'} * ln); glowing += diffuseColor.rgb * ${etched ? '0.12' : '0.22'};`,
});
/** Bare steel of the piece: fine lines along the wire, gray soap of the drawing. */
export const piece = (kit: Kit) => kit.studio.steel('#a3a8af', {
  metal: 1, rough: 0.33, wear: 0.14, bump: 0.02, key: 'piece', after: 'rough *= 0.85 + 0.4 * fn3(vec3(atan(vOP.z, vOP.x) * 22.0, vOP.y * 0.7, 2.0));',
});
