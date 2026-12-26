/** First half of the can film: rolling mill, cupping press, body maker, trimmer. */
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { Puffs, Sparks } from '../fx';
import { box, cyl, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { outline, type P2, type Station } from '../kit/path';
import { BACK, plate, Sheet } from '../kit/solids';
import { ease, fall, lin, mix, pulse } from '../timing';
import { C, press, ram, stroke, T, U } from './script';
import { CAN, CUP, canBody, cupping, H_TRIM, ironing, ramNose, RINGS, TRAVEL, V0, V_TRIM } from './shape';

const PI = Math.PI;
/** Outline in mm → units. */
export const mm = (pts: readonly P2[]): P2[] => pts.map(([r, y]) => [r * U, y * U] as const);
/** The sheet is drawn this many times thicker in the sections. */
export const THICK = 5;
const TH = CAN.t0 * THICK;
/** Wavy edge of a drawn cup: four ears, growing towards the edge. */
const ears = (size: number) => (a: number, q: Station) => size * Math.cos(4 * a) * (q.v / V0) ** 8;

/** Band that follows a line in the plane (x, y); thickness and pattern may change along it. */
class Band {
  readonly geo = new THREE.BufferGeometry();
  constructor(private readonly n: number, private readonly half: number) {
    for (const [k, s] of [['position', 3], ['normal', 3], ['aS', 2]] as const) this.geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 8 * s), s).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    const v = (row: number, i: number) => row * n + i;
    for (let i = 0; i < n - 1; i++) for (const [a, b] of [[0, 1], [3, 2], [5, 4], [6, 7]]) idx.push(v(a, i), v(b, i), v(a, i + 1), v(b, i), v(b, i + 1), v(a, i + 1));
    this.geo.setIndex(idx);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e3);
  }
  /** Points with the thickness and the mark of the pattern; the line is the middle of the band. */
  set(pts: readonly (readonly [x: number, y: number, h: number, mark: number])[]) {
    const { n, half: z } = this;
    const [p, q, a] = ['position', 'normal', 'aS'].map((k) => this.geo.getAttribute(k).array as Float32Array);
    for (let i = 0; i < n; i++) {
      const j = Math.min(i, pts.length - 1);
      const [b, c] = [pts[Math.max(0, j - 1)], pts[Math.min(pts.length - 1, j + 1)]];
      const l = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      const [nx, ny] = [-(c[1] - b[1]) / l, (c[0] - b[0]) / l];
      const [x, y, h, m] = pts[j];
      const put = (row: number, s: number, zz: number, N: readonly [number, number, number]) => {
        const k = (row * n + i) * 3;
        p[k] = x + (nx * h * s) / 2; p[k + 1] = y + (ny * h * s) / 2; p[k + 2] = zz;
        q[k] = N[0]; q[k + 1] = N[1]; q[k + 2] = N[2];
        a[(row * n + i) * 2] = m; a[(row * n + i) * 2 + 1] = zz;
      };
      put(0, 1, -z, [nx, ny, 0]); put(1, 1, z, [nx, ny, 0]);
      put(2, -1, z, [-nx, -ny, 0]); put(3, -1, -z, [-nx, -ny, 0]);
      put(4, -1, z, [0, 0, 1]); put(5, 1, z, [0, 0, 1]);
      put(6, 1, -z, [0, 0, -1]); put(7, -1, -z, [0, 0, -1]);
    }
    for (const k of ['position', 'normal', 'aS']) this.geo.getAttribute(k).needsUpdate = true;
  }
}

// ═════════════ rolling ═════════════
function mill(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const W = 2.2; // half width
  const [RW, RB] = [0.86, 1.75];
  const FLOOR = -5.7;
  const roll = (r: number, half: number, neck: number, paint: 'punch' | 'die') => {
    const g = kit.group(root);
    const spin = kit.group(g);
    kit.mesh(merge([cyl(r, 2 * half, 0, 0, 0, 'z', 80), cyl(neck, 2 * half + 1.5, 0, 0, 0, 'z', 40)]), studio.steel(paint === 'punch' ? '#c0c5cc' : '#8d949e', {
      metal: 1, rough: paint === 'punch' ? 0.2 : 0.34, wear: 0.08, key: 'roll', uniforms: { uBolt: { value: (r + neck) / 2 + 0.02 } },
      // marks of the grinding, and one line on the face so that the turning is seen
      after: 'float ra = atan(vOP.y, vOP.x); rough *= 1.0 + 0.25 * fn3(vec3(ra * 30.0, vOP.z * 9.0, 0.0)); if (abs(on.z) > 0.9) { float rl = length(vOP.xy); float rw = (fract(ra / 1.0471976) - 0.5) * 1.0471976 * rl; float rk = length(vec2(rw, rl - uBolt)); diffuseColor.rgb *= mix(0.12, 1.0, smoothstep(0.05, 0.075, rk)); }',
    }), spin);
    return { g, spin };
  };
  const work = [roll(RW, W + 0.35, 0.42, 'punch'), roll(RW, W + 0.35, 0.42, 'punch')];
  const back = [roll(RB, W + 0.3, 0.8, 'die'), roll(RB, W + 0.3, 0.8, 'die')];
  // housing: a window frame behind the rolls, chocks on both sides
  const frame = kit.group(root);
  kit.mesh(merge([-1, 1].map((s) => box(1.15, 12.4, 0.9, s * 2.35, 0.35, -W - 1.35, 0.06)).concat([box(5.85, 1.2, 0.9, 0, 6.2, -W - 1.35, 0.08), box(5.85, 0.9, 0.9, 0, -5.2, -W - 1.35, 0.06)])), 'blue', frame);
  const chocks = [0, 1].map(() => {
    const g = kit.group(root);
    kit.mesh(merge([box(2.9, 2, 0.75, 0, 0, -W - 1.2, 0.08), cyl(0.95, 0.12, 0, 0, -W - 0.8, 'z', 40)]), 'frame', g);
    return g;
  });
  // strip or slab with the marks of the rolling direction; a cross line every unit of metal shows how the marks move apart
  const stripMat = kit.alu('strip', {
    rough: 0.42, vertexHead: 'attribute vec2 aS; varying vec2 vS;', vertexMain: 'vS = aS;', fragmentHead: 'varying vec2 vS;',
    after: 'float gl = fn3(vec3(vS.y * 26.0, vS.x * 0.35, 3.0)); rough *= 0.9 + 0.25 * gl; float mk = abs(fract(vS.x) - 0.5); float mw = fwidth(vS.x); diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(0.5 - 0.03 - mw, 0.5 - 0.02, mk) * step(0.5, abs(on.y));',
  });
  const strip = new Band(230, W);
  const stripMesh = kit.mesh(strip.geo, stripMat, root);
  stripMesh.frustumCulled = false;
  // coils
  const coilMat = studio.steel('#cfd3d9', { metal: 1, rough: 0.32, wear: 0.08, key: 'coil', uniforms: { uR: { value: 2 } }, after: 'if (abs(on.z) > 0.5) { float cr = length(vOP.xy); float cw = fract(cr * 11.0 - atan(vOP.y, vOP.x) / 6.2831853); diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.0, 0.28, cw) * smoothstep(1.0, 0.72, cw)); rough *= 1.5; } else { rough *= 0.8 + 0.5 * fn3(vec3(vOP.z * 26.0, 1.0, 2.0)); }' });
  const coils = [-1, 1].map((s) => {
    const g = kit.group(root);
    g.position.set(s * 10.4, -2.35, 0);
    const spin = kit.group(g);
    const body = kit.mesh(cyl(1, 2 * W, 0, 0, 0, 'z', 128), coilMat, spin);
    kit.mesh(merge([cyl(1.02, 2 * W + 0.5, 0, 0, 0, 'z', 48), cyl(0.5, 2 * W + 2.6, 0, 0, 0, 'z', 32), ...[0, 1, 2, 3].map((k) => box(0.16, 0.5, 2 * W + 0.56, 0.86 * Math.cos((k * PI) / 2), 0.86 * Math.sin((k * PI) / 2), 0, 0.03))]), 'dark', spin);
    kit.mesh(merge([box(1.5, 3.6, 0.7, 0, -1.5, -W - 1.1, 0.06), box(2.6, 0.4, 1.4, 0, -3.15, -W - 1.1, 0.05)]), 'blue', g);
    return { g, spin, body };
  });
  const guides = [-1, 1].map((s) => {
    const g = kit.group(root);
    g.position.set(s * 5.3, 0, 0);
    kit.mesh(cyl(0.34, 2 * W + 0.7, 0, 0, 0, 'z', 40), 'bright', g);
    return g;
  });
  const guidePosts = kit.group(root);
  kit.mesh(merge([-5.3, 5.3].flatMap((x) => [box(0.5, 5.4, 0.4, x, -3, -W - 0.6, 0.04)])), 'frame', guidePosts);
  // roller table of the hot mill
  const table = kit.group(root);
  const rollers = [-11, -9.6, -8.2, -6.8, -5.4, -4, 4, 5.4, 6.8, 8.2, 9.6, 11].map((x) => { const m = kit.mesh(cyl(0.42, 2 * W + 0.8, 0, 0, 0, 'z', 32), 'frame', table); m.position.x = x; return m; });
  kit.mesh(merge([-1, 1].flatMap((s) => [box(8, 0.6, 0.3, s * 7.5, -1.2, -W - 0.75, 0.04), box(8, 0.6, 0.3, s * 7.5, -1.2, W + 0.75, 0.04), ...[-1, 0, 1].map((k) => box(0.4, 4.4, 0.4, s * 7.5 + k * 3.4, -3.5, -W - 0.75, 0.04)), ...[-1, 0, 1].map((k) => box(0.4, 4.4, 0.4, s * 7.5 + k * 3.4, -3.5, W + 0.75, 0.04))])), 'blue', table);
  // coolant on the entry side
  const spray = [1, -1].map((s, i) => kit.fx(root, new Sparks(studio, { n: 520, at: [-2.4, s * 0.95, 0], dir: [1, -s * 0.42, 0], spread: 0.16, speed: [7, 11], g: 14, life: 0.3, width: 0.011, streak: 0.012, jitter: [0.05, 0.03, W], window: [C.roll, C.cup], grain: '#c9d8e4', bright: 1.1, drag: 1 }, 31 + i)));
  const steam = kit.fx(root, new Puffs(studio, { n: 34, at: [0.6, 0.9, 0], jitter: [1.2, 0.3, W], kind: 'smoke', rise: 1.5, drift: [0.3, 0, 0], size: [0.4, 1.7], life: 2.2, window: [C.roll - 2, T.cold], color: '#aeb7c0', strength: 0.15 }, 35));
  kit.mesh(merge([1, -1].flatMap((s) => [cyl(0.09, 2 * W + 0.5, -2.45, s * 1.0, 0, 'z', 20)])), 'bright', root);

  /** Half thickness in the roll gap: the arc of the roll. */
  const gap = (x: number, h1: number, h2: number) => (x >= 0 ? h2 : Math.min(h1, h2 + 2 * (RW - Math.sqrt(Math.max(0, RW * RW - Math.min(x * x, RW * RW))))));
  const HOT = { h1: 1.25, h2: 0.8, v: 2.3, L: 7.5 };
  const COLD = { h1: 0.3, h2: 0.17, v: 4.6 };
  return {
    spans: [[C.roll, C.cup]], root,
    rig: (t) => ({ at: [0, -0.5, 0], size: t < T.cold ? 10 : 13, floor: FLOOR, dir: [-0.35, 1, 0.75], env: 0.95, exposure: 1 }),
    update: (t) => {
      const hot = t < T.cold;
      const { h1, h2, v } = hot ? HOT : COLD;
      const v1 = (v * h2) / h1;
      const tau = t - (hot ? C.roll + 1.1 : T.cold);
      const yw = h2 / 2 + RW;
      const turnBy = ((hot ? Math.max(0, tau + 1.1) : tau) * v * 0.97) / RW;
      work.forEach(({ g, spin }, i) => { g.position.y = i ? -yw : yw; spin.rotation.z = (i ? 1 : -1) * turnBy + 0.3; });
      back.forEach(({ g, spin }, i) => { g.position.y = (i ? -1 : 1) * (yw + RW + RB); spin.rotation.z = ((i ? -1 : 1) * turnBy * RW) / RB + 0.6; });
      chocks.forEach((g, i) => { g.position.y = (i ? -1 : 1) * (yw + RW + RB); });
      coils.forEach(({ g }) => { g.visible = !hot; });
      guides.forEach((g) => { g.visible = !hot; });
      guidePosts.visible = !hot;
      table.visible = hot;
      steam.mesh.visible = hot;
      const pts: [number, number, number, number][] = [];
      if (hot) {
        // slab of the length L before the rolls: the same area of metal on both sides
        const head = tau < 0 ? tau * v1 - 0 : tau * v;
        const inside = Math.max(0, tau * v1);
        const tail = -HOT.L + tau * v1;
        table.position.y = -h1 / 2 - 0.42;
        const at = (x: number) => (x < 0 ? (x - tau * v1) * h1 : (x - tau * v) * h2);
        for (let i = 0; i <= 200; i++) {
          const x = mix(tail, head, i / 200);
          pts.push([x, 0, gap(x, h1, h2), at(x) * 0.8]);
        }
        void inside;
        rollers.forEach((m) => { m.rotation.z = -((m.position.x < 0 ? v1 : v) * Math.max(-1, tau)) / 0.42; });
      } else {
        const area = v * h2 * tau; // metal that has passed
        const grow = area / PI;
        const R = [Math.sqrt(2.55 ** 2 - grow), Math.sqrt(1.75 ** 2 + grow)];
        coils.forEach(({ body, spin }, i) => { body.scale.set(R[i], R[i], 1); spin.rotation.z = -((i ? v : v1) * tau) / R[i]; });
        guides.forEach((g, i) => { g.position.y = -(i ? h2 : h1) / 2 - 0.34; g.rotation.z = -((i ? v : v1) * tau) / 0.34; });
        // coil → guide roll → gap → guide roll → coil
        const side = (s: -1 | 1): [number, number][] => {
          const r = R[s < 0 ? 0 : 1] + (s < 0 ? h1 : h2) / 2;
          const [cx, cy, gx] = [10.4, -2.35, 5.3];
          const a = Math.atan2(cy, cx - gx) + Math.asin(clamp(r / Math.hypot(cx - gx, cy), -1, 1));
          const [tx, ty] = [cx - r * Math.sin(a), cy + r * Math.cos(a)];
          return [[gx, 0], ...Array.from({ length: 12 }, (_, i): [number, number] => [mix(gx, tx, (i + 1) / 12), mix(0, ty, (i + 1) / 12)]), ...Array.from({ length: 10 }, (_, i): [number, number] => { const w = a - ((i + 1) / 10) * 1.3; return [cx - r * Math.sin(w), cy + r * Math.cos(w)]; })].map(([x, y]) => [s * x, y]);
        };
        const line: [number, number][] = [...side(-1).reverse(), ...Array.from({ length: 101 }, (_, i): [number, number] => [-5.2 + (5.2 + 5.2) * (i / 100), 0]), ...side(1)];
        let q = 0;
        const raw = line.map(([x, y], i) => {
          if (i) q += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]) * gap((x + line[i - 1][0]) / 2, h1, h2);
          return [x, y, gap(x, h1, h2), q] as [number, number, number, number];
        });
        raw.forEach((p) => pts.push([p[0], p[1], p[2], (p[3] - v * h2 * tau) * 1.7]));
      }
      strip.set(pts);
      spray.forEach((s) => { s.mesh.visible = !hot || (tau > -0.1 && tau * v1 < HOT.L); });
    },
    labels: (t) => {
      if (t > C.roll + 0.8 && t < T.cold - 0.3) return [L('Slab', [-3.4, 0.5, 1.8], 'l'), L('Work roll', [0.5, 1.6, W + 0.35], 'r'), L('Backup roll', [1, 4, W + 0.3], 'r')];
      if (t > T.cold + 0.6 && t < C.cup - 0.3) return t < 13.6 ? [L('Coil', [-10.4, -1, W], 'l'), L('Finished strip', [10.4, -1, W], 'r')] : [L('Thick strip, slow', [-1.6, 0.1, W], 'l'), L('Thin strip, fast', [1.8, 0.05, W], 'r'), L('Work roll', [0.4, 1.1, W + 0.35], 'r')];
      return [];
    },
  };
}

// ═════════════ cupping press ═════════════
function cupper(kit: Kit): FilmSet {
  const root = kit.group();
  const PITCH = 142 * U;
  const YD = -6; // face of the draw die (mm); the strip lies on the plane 0
  const FLOOR = -12;
  const BELT = -118;
  const RB = CAN.D0 / 2;
  const station = (cut: boolean) => {
    const g = kit.group(root);
    const { rCup } = CAN;
    const lower = kit.group(g);
    kit.tool(mm(outline([[RB + 0.15, 0], [RB + 0.15, -46], [104, -46], [104, 0]])), 'die', lower, cut);
    kit.tool(mm(outline([[rCup + TH, YD, 4], [rCup + TH, -30], [rCup + TH + 2.5, -36], [rCup + TH + 2.5, -46], [RB - 0.2, -46], [RB - 0.2, YD]])), 'ring', lower, cut);
    const bed = new THREE.Shape();
    bed.moveTo(-9, cut ? 0 : -5.4); bed.lineTo(9, cut ? 0 : -5.4); bed.lineTo(9, 5.4); bed.lineTo(-9, 5.4); bed.closePath();
    if (!cut) bed.holes.push(new THREE.Path().absarc(0, 0, 52 * U, 0, PI * 2, true) as THREE.Path);
    else { bed.curves.length = 0; bed.moveTo(-9, 0); bed.lineTo(-52 * U, 0); bed.absarc(0, 0, 52 * U, PI, 0, true); bed.lineTo(9, 0); bed.lineTo(9, 5.4); bed.lineTo(-9, 5.4); bed.closePath(); }
    kit.mesh(plate(bed, -66 * U, -46 * U, 0), 'frame', lower);
    // upper tools: cutting and holding punch, drawing punch
    const outer = kit.group(g);
    kit.tool(mm(outline([[rCup + 0.6, 0, 1], [RB - 0.1, 0], [RB - 0.1, 30], [92, 30], [92, 52], [rCup + 0.6, 52]])), 'die2', outer, cut);
    const inner = kit.group(g);
    kit.tool(mm(outline([[0, 0], [rCup, 0, CAN.rPunch], [rCup, 150], [0, 150]])), 'punch', inner, cut);
    // strip: holes behind the station, the next blank is filled by the sheet itself
    const s = new THREE.Shape();
    const [x0, x1, w] = [-3.6 * PITCH, 3.5 * PITCH, 79 * U];
    const near = cut ? 0 : -w;
    s.moveTo(x0, near);
    if (cut) for (let k = 0; k <= 3; k++) { s.lineTo(k * PITCH - RB * U, 0); s.absarc(k * PITCH, 0, RB * U, PI, 0, true); }
    s.lineTo(x1, near); s.lineTo(x1, w); s.lineTo(x0, w); s.closePath();
    if (!cut) for (let k = 0; k <= 3; k++) s.holes.push(new THREE.Path().absarc(k * PITCH, 0, RB * U, 0, PI * 2, true) as THREE.Path);
    const strip = kit.group(g);
    kit.mesh(plate(s, 0, TH * U, 0, 64), kit.alu('plate', { side: THREE.DoubleSide, after: 'rough *= 1.35 + 0.25 * fn3(vec3(vOP.x * 0.6, 1.0, vOP.z * 24.0));' }), strip);
    if (cut) {
      const face = new THREE.Group();
      strip.add(face);
      const bars: [number, number][] = [[x0, -RB * U], ...[0, 1, 2].map((k): [number, number] => [k * PITCH + RB * U, (k + 1) * PITCH - RB * U]), [3 * PITCH + RB * U, x1]];
      for (const [a, b] of bars) kit.mesh(box(b - a, TH * U, 0.012, (a + b) / 2, (TH * U) / 2, 0.004, 0.001), kit.cutFace(), face, { cast: false });
    }
    const sheet = new Sheet(80, 96, cut ? BACK : undefined);
    const blank = kit.group(g);
    kit.mesh(sheet.skin, kit.alu('cup'), blank);
    if (cut) kit.mesh(sheet.cut, kit.cutFace(), blank, { cast: false });
    return { g, outer, inner, strip, blank, sheet };
  };
  const half = station(true);
  const whole = station(false);
  // press frame, belt for the cups
  const frame = kit.group(root);
  kit.mesh(merge([[-8.2, -4.7], [8.2, -4.7]].map(([x, z]) => cyl(0.42, 18, x, 1, z, 'y', 32))), 'bright', frame);
  const slide = kit.group(root);
  kit.mesh(merge([box(18.6, 1.6, 6.6, 0, 0, -2.1, 0.1)]), 'blue', slide);
  const slideFull = kit.group(root);
  kit.mesh(merge([box(18.6, 1.6, 11.2, 0, 0, 0, 0.1)]), 'blue', slideFull);
  const belt = kit.group(root);
  kit.mesh(merge([box(34, 0.16, 5.6, 9, BELT * U - 0.08 - 0.02, 0, 0.03), box(34, 0.5, 0.2, 9, BELT * U - 0.1, -3, 0.03), box(34, 0.5, 0.2, 9, BELT * U - 0.1, 3, 0.03), ...[-6, 2, 10, 18].flatMap((x) => [box(0.4, 6, 0.4, x, BELT * U - 3.2, -3, 0.03), box(0.4, 6, 0.4, x, BELT * U - 3.2, 3, 0.03)])]), 'rubber', belt);
  // cups that wait on the belt
  const cupGeo = new Sheet(40, 72);
  cupGeo.set(CUP.filter((_, i) => i % 2 === 0 || i > CUP.length - 3), { scale: U, thick: 3, lift: ears(1.2) });
  const cups = Array.from({ length: 6 }, () => kit.mesh(cupGeo.skin, kit.alu('cup'), root));
  const SPEED = 5.6;

  return {
    spans: [[C.cup, C.iron]], root,
    rig: (t) => ({ at: [t < T.press ? 0 : 2, -1.2, 0], size: t < T.press ? 8 : 13, floor: FLOOR, dir: [-0.5, 1, t < T.press ? 0.9 : 0.6], env: 1 }),
    update: (t) => {
      const cut = t < T.press;
      const S = cut ? half : whole;
      half.g.visible = cut;
      whole.g.visible = !cut;
      slide.visible = cut;
      slideFull.visible = !cut;
      const { n, u } = press(t);
      const p = stroke(u);
      const hold = TH; // the punch rests on the upper side of the blank
      const down = mix(TH + 0, YD + hold, p.cut);
      const up = 26 * (1 - ease(u, 0.1, 0.2)) + 0;
      S.outer.position.y = (down + (u < 0.2 ? up : 0) + 26 * p.lift) * U;
      const reach = u < 0.3 ? 20 * (1 - ease(u, 0.2, 0.3)) : 0;
      S.inner.position.y = (u < 0.3 ? down + up + reach : YD + hold - p.depth * (1 - p.lift) + 46 * p.lift) * U;
      const top = (YD + hold + 152 + 14 * Math.cos(PI * 2 * u)) * U;
      slide.position.y = slideFull.position.y = top + 0.6;
      S.strip.position.x = -PITCH * (1 - p.feed);
      const fresh = u < 0.2;
      // blank, drawn cup, falling cup
      const land = BELT + 0;
      const drop = cut ? fall(u, 0.72, 0.92) : fall(u, 0.7, 0.98);
      const st = p.depth <= 0.02 ? cupping(0.02, TH) : cupping(p.depth, TH);
      S.sheet.set(u > 0.72 ? CUP : st, { scale: U, thick: THICK, lift: ears(1.2 * clamp(p.depth / 40, 0, 1)) });
      const yFree = YD + hold - DEEPEST;
      S.blank.position.set(fresh ? S.strip.position.x : 0, (u > 0.72 ? mix(yFree, land + TH, drop) : mix(TH, YD + hold, p.cut)) * U, 0);
      const ride = cut ? ease(u, 0.93, 1) * 1.2 : 0;
      S.blank.position.x += ride;
      cups.forEach((m, i) => {
        const age = n - 1 - i + u + (cut ? 0 : 0);
        m.visible = !cut && age >= 0;
        m.position.set(((age + 0.02) * 1.35 * SPEED) + 0, (land + CAN.t0 * 3) * U, 0);
      });
      belt.visible = true;
    },
    labels: (t) => {
      const { u } = press(t);
      if (t < T.press) {
        if (u > 0.04 && u < 0.24) return [L('Aluminum strip', [-6.4, 0.07, -0.4], 'l'), L('Blanking punch', [RB * U - 0.3, half.outer.position.y + 0.8, 0], 'r'), L('Cutting ring', [4.4, -1, 0], 'r'), L('Drawing punch', [-1.2, half.inner.position.y + 1.8, 0], 'l')];
        if (u > 0.27 && u < 0.72) return [L('Blank holder', [RB * U - 0.4, half.outer.position.y + 0.9, 0], 'r'), L('Drawing die', [-2.9, -1.2, 0], 'l'), L('Drawing punch', [-1.2, half.inner.position.y + 1.6, 0], 'l'), L('Cup', [CAN.rCup * U + 0.03, half.inner.position.y + 0.7, 0], 'r')];
        return [];
      }
      return t > T.press + 1 ? [L('Skeleton (scrap)', [PITCH * 1.5, 0.07, 3.3], 'r'), L('Cups', [8, BELT * U + 0.8, 1.6], 'r')] : [];
    },
  };
}
const DEEPEST = 58;

// ═════════════ body maker: redrawing, ironing, doming ═════════════
function bodyMaker(kit: Kit): FilmSet {
  const root = kit.group();
  const g = kit.group(root); // the axis of the tools lies along +x: height −y of the outlines
  g.rotation.z = PI / 2;
  const { r, walls } = CAN;
  const FLOOR = -6.4;
  const R2 = 74;
  kit.tool(mm(outline([[r + TH, -TH, 3], [r + TH, -14], [r + TH + 2, -20], [r + TH + 2, -30], [R2, -30], [R2, -TH]])), 'die', g, true);
  RINGS.forEach((q, i) => {
    const land = r + walls[i] * THICK;
    const before = r + (i ? walls[i - 1] : CAN.t0) * THICK;
    kit.tool(mm(outline([[before + 1.6, -q + 14, 1], [before, -q + 5], [land, -q], [land, -q - 3], [land + 4, -q - 13], [R2 - 14, -q - 13], [R2 - 14, -q + 14]])), 'ring', g, true);
    kit.tool(mm(outline([[R2 - 13.8, -q + 18], [R2 - 13.8, -q - 17], [R2, -q - 17], [R2, -q + 18]])), 'die2', g, true);
  });
  // tool pack: half pipe behind the rings
  kit.tool(mm(outline([[R2 + 0.2, 0], [R2 + 0.2, -318], [R2 + 9, -318], [R2 + 9, 0]])), 'frame', g, true).traverse((o) => { o.receiveShadow = false; });
  // doming die on its post
  const cap = (k: number) => { const q = canBody().filter((s) => s.r < 20.4); return q.map((s) => [s.r + s.nr * CAN.t0 * k, s.y + s.ny * CAN.t0 * k] as const); };
  const dome = cap(THICK);
  kit.tool(mm(outline([...dome.map(([a, b]) => [a, b - TRAVEL] as const), [20.2, -TRAVEL - 26], [30, -TRAVEL - 26], [30, -TRAVEL - 70], [0, -TRAVEL - 70]])), 'die', g, true);
  // spring-loaded ring around it that supports the edge of the base
  const ringSeat = kit.group(g);
  kit.tool(mm(outline([[27.5, 3.2], [32.5, 9.4], [36.5, 14], [44, 14], [44, -22], [24.6, -22], [24.6, 0.2]])), 'die2', ringSeat, true);
  // ram with the hollow nose, sleeve that holds the base of the cup
  const punch = kit.group(g);
  const rn = ramNose();
  kit.tool(mm(outline([[0, 13], [9, 12.4], [15, 11, 6], [20.8, 7.6, 2.5], [20.9, 0.3, 0.3], ...rn.filter(([a]) => a > 21.4), [r, 560], [0, 560]])), 'punch', punch, true);
  const sleeve = kit.group(g);
  kit.tool(mm(outline([[r + 0.5, 0], [CAN.rCup, 0, 5], [CAN.rCup, 86], [58, 86], [58, 112], [r + 0.5, 112]])), 'die2', sleeve, true);
  const sheet = new Sheet(260, 96, BACK);
  const can = kit.group(g);
  kit.mesh(sheet.skin, kit.alu('body', { after: 'float wa = atan(vOP.z, vOP.x); rough = 1.0 + 0.3 * fn3(vec3(wa * 40.0, vOP.y * 0.9, 5.0));' }), can);
  kit.mesh(sheet.cut, kit.cutFace(), can, { cast: false });
  // bed of the machine
  kit.mesh(merge([box(46, 0.9, 6, 7, -5.4, -1.5, 0.08), ...[0.4, 4.6, 9, 13.6].map((x) => box(0.7, 1.2, 3.4, x, -4.6, -2, 0.05)), box(1.2, 5.2, 3, (TRAVEL + 82) * U, -2.6, -1.4, 0.08), box(1.2, 5.4, 3, -9.6, -2.6, -1.6, 0.08)]), 'blue', root);
  // cooling liquid between the rings
  const flood = [110, 212].map((x, i) => kit.fx(root, new Sparks(kit.studio, { n: 260, at: [x * U, 3.3, -0.6], dir: [0, -1, 0], spread: 0.14, speed: [2, 5], g: 22, life: 0.42, width: 0.016, streak: 0.014, jitter: [0.35, 0.05, 0.5], window: [33, 44], grain: '#cfe0ea', bright: 1, drag: 0.4 }, 41 + i)));
  void flood;

  return {
    spans: [[C.iron, C.trim]], root,
    rig: (t) => { const x = clamp(ram(t) * U, 0, TRAVEL * U) + (t < 33 ? 1 : 0); return { at: [t < C.dome ? x : TRAVEL * U - 0.8, 0, 0], size: t < C.dome ? 9 : 6.5, floor: FLOOR, dir: [-0.35, 0.9, 1], env: 0.9, key: 0.7 }; },
    update: (t) => {
      const x = ram(t);
      punch.position.y = -x * U;
      // cup comes from above, is pushed onto the die by the sleeve, which follows the edge of the cup
      const inPlace = ease(t, C.iron + 0.2, C.iron + 1.3);
      const pressed = ease(t, C.iron + 1.2, C.iron + 1.9);
      sleeve.position.y = (mix(95, 0, pressed) + 120 * ease(t, 36, 37.4)) * U;
      if (t < C.dome) {
        sheet.set(ironing(Math.max(0, x), TH), { scale: U, thick: THICK, lift: ears(mix(1.2, 2.4, lin(x, 0, TRAVEL))) });
        can.position.set(mix(6, 0, inPlace), 0, 0);
      } else {
        const d = clamp((x - (TRAVEL - CAN.dome)) / CAN.dome, 0, 1);
        const back = t > C.dome + 3.2;
        sheet.set(canBody({ dome: back ? 1 : Math.max(0.001, d), to: V0 }), { scale: U, thick: THICK, lift: ears(2.4) });
        can.position.set(0, -(back ? TRAVEL - 7 * ease(t, C.dome + 3.4, C.dome + 4) : x) * U, 0);
      }
      ringSeat.position.y = -Math.max(TRAVEL - 9 * (1 - ease(t, C.dome + 1.4, C.dome + 2.6)), t < C.dome + 1 ? TRAVEL - 9 : 0) * U + (t > C.dome + 3.2 ? 7 * ease(t, C.dome + 3.4, C.dome + 4) * U : 0);
    },
    labels: (t) => {
      const x = ram(t) * U;
      if (t > 31 && t < 32.6) return [L('Cup', [0.8 - 1.2, CAN.rCup * U, 0], 'l'), L('Ram', [Math.min(-1.2, x - 1), 0.6, 0], 'l'), L('Redraw die', [0.8, 2.8, 0], 'r'), L('Sleeve', [-2, -2, 0], 'l')];
      if (t > 33.2 && t < 35.8) return [L('Sleeve', [-1.6, 1.95, 0], 'l'), L('Redraw die', [0.8, 2.7, 0], 'r'), L('Ram', [x - 1.2, 0.4, 0], 'l')];
      if (t > 36.8 && t < 43.6) {
        const k = x > 11.6 ? 2 : x > 6 ? 1 : 0;
        return [L(['First ironing ring', 'Second ironing ring', 'Third ironing ring'][k], [RINGS[k] * U, 2.5, 0], 'r'), L('Ram', [x - 1.2, 0.3, 0], 'l'), L('Wall', [x - 2, -CAN.r * U - 0.03, 0], 'l')];
      }
      if (t > 44.4 && t < 47.4) return [L('Doming die', [(TRAVEL + 6) * U, 0.4, 0], 'r'), L('Base', [x + 0.02, -0.9, 0], 'r'), L('Ram', [x - 1.6, 0.6, 0], 'l'), L('Wall', [x - 2.2, CAN.r * U, 0], 'l')];
      return [];
    },
  };
}

// ═════════════ trimmer ═════════════
function trimmer(kit: Kit): FilmSet {
  const root = kit.group();
  const g = kit.group(root); // open end of the can towards +x
  g.rotation.z = -PI / 2;
  const spin = kit.group(g);
  const FLOOR = -5;
  const body = new Sheet(120, 112);
  body.set(canBody(), { scale: U, thick: 2 });
  const brushed = 'float wa = atan(vOP.z, vOP.x); rough = 1.05 + 0.35 * fn3(vec3(wa * 44.0, vOP.y * 0.5, 5.0));';
  const mat = kit.alu('body', { after: brushed });
  kit.mesh(body.skin, mat, spin);
  const waste = new Sheet(40, 112);
  const rest = canBody({ from: V_TRIM, to: V0 });
  waste.set(rest, { scale: U, thick: 2, lift: (a, q) => 2.6 * Math.cos(4 * a) * lin(q.v, V_TRIM, V0) });
  const scrap = kit.group(root);
  const scrapSpin = kit.group(scrap);
  scrap.rotation.z = -PI / 2;
  kit.mesh(waste.skin, mat, scrapSpin);
  // vacuum chuck at the base, mandrel inside, two round knives
  const chuck = kit.group(g);
  kit.tool(mm(outline([[0, 9.4], [15, 8, 2], [21, 0.8], [26, -0.6], [36, 11], [40, 11, 1.5], [40, -26, 2], [18, -26], [18, -90], [0, -90]])), 'die', chuck);
  const mandrel = kit.group(g);
  kit.tool(mm(outline([[0, H_TRIM - 22], [30, H_TRIM - 22, 2], [30.6, H_TRIM - 0.4], [28.4, H_TRIM], [28.4, H_TRIM + 4], [30.6, H_TRIM + 4], [30.6, H_TRIM + 9, 1], [14, H_TRIM + 12], [14, H_TRIM + 110], [0, H_TRIM + 110]])), 'dark', mandrel);
  const knife = kit.group(root);
  const knifeSpin = kit.group(knife);
  kit.tool(mm(outline([[0, -2.2], [26, -2.2], [31, 0], [26, 2.2], [0, 2.2]])), 'punch', knifeSpin, false, { seg: 80 });
  kit.tool(mm(outline([[0, -7], [12, -7, 1], [12, 7, 1], [0, 7]])), 'dark', knifeSpin, false, { seg: 40 });
  kit.mesh(merge([cyl(0.28, 7, 0, -3.8, 0, 'y', 32), box(1.6, 1.6, 1.6, 0, -6.4, 0, 0.1)]), 'frame', knifeSpin);
  knife.rotation.z = PI / 2;
  kit.mesh(merge([box(2.2, 6.4, 3.4, -5.2, -1.9, 0, 0.12), box(2.2, 6.4, 3.4, 12.2, -1.9, 0, 0.12), box(22, 0.7, 5, 3.6, FLOOR + 0.35, 0, 0.08)]), 'blue', root);
  const CUTTING: [number, number] = [51.6, 53.2];
  return {
    spans: [[C.trim, C.wash]], root,
    rig: { at: [3.4, 0, 0], size: 7.5, floor: FLOOR, dir: [-0.3, 1, 0.8], env: 0.9, key: 0.75 },
    update: (t) => {
      const w = 15 * (t - C.trim);
      spin.rotation.y = w;
      chuck.rotation.y = mandrel.rotation.y = w;
      const inn = ease(t, C.trim + 0.6, CUTTING[0]) * 0.93 + 0.07 * lin(t, CUTTING[0], CUTTING[1]);
      const away = ease(t, CUTTING[1] + 0.1, CUTTING[1] + 0.9);
      const gap = mix(26, -0.9, inn) + 30 * away;
      knife.position.set((H_TRIM + 0.3) * U, 0, 0);
      const R = (CAN.r + 0.3 + 31 + gap) * U;
      // the knife comes from above, a little to the front
      knife.position.y = R * 0.9;
      knife.position.z = R * 0.436;
      knifeSpin.rotation.y = -w * (CAN.r / 31);
      const tau = Math.max(0, t - CUTTING[1]);
      scrapSpin.rotation.y = 15 * (Math.min(t, CUTTING[1]) - C.trim) + 9 * tau * (1 - 0.4 * lin(tau, 0, 1));
      // the ring comes off the mandrel, drops onto its shaft and leaves with it when the mandrel is pulled out
      const pull = 7.5 * ease(t, CUTTING[1] + 0.5, CUTTING[1] + 2.6);
      const off = 0.75 * ease(tau, 0.05, 0.5);
      const hang = (30.6 - 14) * U;
      const fallen = Math.max(0, tau - 0.38);
      const swing = Math.exp(-3.2 * fallen) * Math.abs(Math.cos(9 * fallen));
      const drop = fallen > 0 ? hang * (1 - swing * (1 - Math.min(1, fallen * 0))) : 0;
      scrap.position.set(off + pull, -drop, 0);
      mandrel.position.y = pull;
    },
    labels: (t) => {
      if (t > C.trim + 0.5 && t < CUTTING[1]) return [L('Ears', [H_TRIM * U + 0.42, 1.2, 0.9], 'r'), L('Round knife', [knife.position.x, knife.position.y + 0.5, knife.position.z], 'l'), L('Chuck', [-0.9, 0.8, 1.6], 'l')];
      if (t > CUTTING[1] + 0.8 && t < C.wash - 0.2) return [L('Straight edge', [H_TRIM * U, 0.4, 1.6], 'r'), L('Scrap ring', [H_TRIM * U + scrap.position.x + 0.2, scrap.position.y - 1.3, 1], 'r')];
      return [];
    },
  };
}

export const forming = (kit: Kit): FilmSet[] => [mill(kit), cupper(kit), bodyMaker(kit), trimmer(kit)];
void pulse;
