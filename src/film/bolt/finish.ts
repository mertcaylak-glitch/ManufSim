/** Second half of the bolt film: hardening furnace and oil bath, zinc barrel, the finished bolt whole and cut open. */
import * as THREE from 'three';
import { Puffs, rng, Sparks } from '../fx';
import { box, cyl, flat, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { prism, type Turn } from '../kit/solids';
import { ease } from '../timing';
import type { FilmLabel } from '../types';
import { blankGeo, fiberFace, fibers, hexHead, pinGeo, plainAttr, threadOpts } from './geo';
import { C, DURATION, T, U } from './script';
import { BOLT } from './shape';

const PI = Math.PI;
const TALL = (BOLT.L + BOLT.k) * U;
/** Shader code: the thread as relief on the plain blank, for many small bolts. */
const RELIEF = {
  head: 'varying vec3 vL;', main: 'vL = position;',
  bend: `bent = on; if (vL.y < ${(BOLT.thread * U - 0.15).toFixed(3)} && vL.y > 0.03 && abs(on.y) < 0.6) { float ph = vL.y / ${(BOLT.pitch * U).toFixed(4)} + atan(vL.z, vL.x) / 6.2831853; float pw = fwidth(vL.y) / ${(BOLT.pitch * U).toFixed(4)}; bent = normalize(on + vec3(0.0, 0.95 * sin(6.2831853 * ph) * (1.0 - smoothstep(0.3, 0.8, pw)), 0.0)); diffuseColor.rgb *= 1.0; }`,
};
/** Many bolts as instances; `put(i, matrix)` places one. */
function swarm(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, parent: THREE.Object3D): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
/** Bolt with its middle in the origin. */
const middle = (seg: number) => blankGeo(undefined, seg).translate(0, -TALL / 2, 0);

// ═════════════ furnace, oil bath, tempering ═════════════
function heat(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const SCALE = 0.42;
  const [X0, X1, V] = [-19, 3, 1.35]; // belt and its speed
  const LEVEL = -3.6;
  const BED = -7.6;
  const G = 15;
  const FALL = Math.sqrt((2 * (0.3 - LEVEL)) / G);
  const SINK = 1.7;
  const ROWS = 62;
  const DX = 0.56;
  const LOOP = ROWS * DX;
  const LANES = 4;
  const n = ROWS * LANES;
  const rnd = rng(41);
  const own = Array.from({ length: n }, (_, i) => ({ lane: ((i % LANES) - 1.5) * 1.18 + (rnd() - 0.5) * 0.5, off: Math.floor(i / LANES) * DX + (rnd() - 0.5) * 0.4, yaw: rnd() * 2 * PI, spin: (rnd() - 0.5) * 9, tip: rnd() < 0.5 ? 1 : -1, bed: rnd() * 0.5 }));
  const geo = middle(18);
  const temp = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aTemp', temp);
  const bolts = swarm(geo, studio.steel('#6d7076', {
    metal: 0.75, rough: 0.5, wear: 0.35, bump: 0.05, key: 'hot-bolt', vertexHead: `attribute float aTemp; varying float vTemp; ${RELIEF.head}`, vertexMain: `vTemp = aTemp; ${RELIEF.main}`, fragmentHead: `varying float vTemp; ${RELIEF.head}`,
    after: 'float hs = 0.45 + 0.55 * smoothstep(-0.7, 1.0, vIN.y + 0.6 * vIN.z); glowing += heatGlow(vTemp) * vec3(1.25, 0.95, 0.9) * hs; diffuseColor.rgb *= mix(1.0, 0.35, smoothstep(300.0, 700.0, vTemp));', bend: RELIEF.bend,
  }), n, root);
  // belt of wire mesh
  const hot = { value: 1 };
  const run = { uRun: { value: 0 }, uHot: hot };
  const beltMat = studio.steel('#6b6660', { metal: 0.8, rough: 0.55, wear: 0.3, key: 'mesh-belt', uniforms: run, after: 'vec2 bq = vec2((vOP.x - uRun) * 3.0, vOP.z * 3.0); float bw = min(abs(fract(bq.x) - 0.5), abs(fract(bq.y + 0.5 * floor(bq.x)) - 0.5)); diffuseColor.rgb *= mix(0.25, 1.0, smoothstep(0.02, 0.16, bw)); glowing += heatGlow(mix(20.0, 800.0, smoothstep(-15.0, -4.0, vOP.x) * step(vOP.y, 9.0)) * uHot) * 0.8;' });
  kit.mesh(merge([box(X1 - X0, 0.16, 6, (X0 + X1) / 2, -0.08, 0, 0.03), box(X1 - X0, 0.12, 6, (X0 + X1) / 2, -1.5, 0, 0.03)]), beltMat, root);
  const drums = [X0, X1].map((x) => { const g = kit.group(root); g.position.set(x, -0.79, 0); kit.mesh(merge([cyl(0.7, 6.1, 0, 0, 0, 'z', 48), cyl(0.24, 7.6, 0, 0, 0, 'z', 24)]), 'frame', g); return g; });
  // furnace: brick lining, open at the front
  const brick = studio.steel('#75584b', {
    metal: 0, rough: 0.95, wear: 0.45, bump: 0.3, key: 'brick', uniforms: { uHot: hot },
    after: 'rough = 1.0; vec2 bp = abs(on.y) > 0.5 ? vOP.xz : vOP.xy; bp *= vec2(0.9, 1.7); bp.x += 0.5 * mod(floor(bp.y), 2.0); vec2 bf = abs(fract(bp) - 0.5); float jt = smoothstep(0.44, 0.47, max(bf.x, bf.y * 0.97)); diffuseColor.rgb *= mix(0.8 + 0.35 * fh(vec3(floor(bp), 1.0)), 0.45, jt); float in1 = smoothstep(-15.5, -7.0, vOP.x) * step(-3.7, vOP.z) * step(vOP.y, 3.35); if (on.z > 0.5 && vOP.z > 0.0) in1 = 0.0; glowing += heatGlow(mix(380.0, 880.0, in1) * uHot) * 0.34 * in1;',
  });
  const [F0, F1] = [-16, 0.4];
  const len = F1 - F0;
  const mid = (F0 + F1) / 2;
  kit.mesh(merge([box(len, 1, 7.4, mid, 3.8, 0.1, 0.02), box(len, 4.6, 0.8, mid, 1.1, -3.9, 0.02), box(len, 0.7, 6.4, mid, -0.72, -0.2, 0.02)]), brick, root);
  const shells = (['blue', 'green'] as const).map((p) => {
    const g = kit.group(root);
    kit.mesh(merge([box(len + 0.6, 0.5, 8.2, mid, 4.55, 0, 0.08), box(len + 0.6, 6.4, 0.5, mid, 1.4, -4.5, 0.08), box(0.5, 1.7, 8.2, F0 - 0.05, 3.7, 0, 0.06), box(0.5, 1.7, 8.2, F1 + 0.05, 3.7, 0, 0.06), box(0.6, 6.4, 0.9, F0 - 0.05, 1.4, -4, 0.06), box(0.6, 6.4, 0.9, F1 + 0.05, 1.4, -4, 0.06), box(len, 0.5, 7.6, mid, -2.2, 0, 0.06), ...[0, 1, 2, 3].flatMap((k) => [-3.2, 3.2].map((z) => box(0.6, 7, 0.6, F0 + 1 + (k * (len - 2)) / 3, -5.7, z, 0.05)))]), p, g);
    kit.mesh(merge([0, 1, 2].map((k) => cyl(0.5, 1.6, F0 + 3 + k * 5.2, 5.5, -1.5, 'y', 32))), 'frame', g);
    return g;
  });
  const rods = kit.mesh(merge(Array.from({ length: 11 }, (_, i) => cyl(0.14, 6.6, F0 + 2.6 + i * 1.28, 2.75, -0.4, 'z', 16))), studio.steel('#5a4038', { metal: 0.2, rough: 0.8, wear: 0, key: 'heater', uniforms: { uHot: hot }, after: 'glowing += heatGlow(1080.0 * uHot) * 1.3;' }), root);
  rods.castShadow = false;
  // oil bath, cut open at the front
  const tank = kit.group(root);
  const [A0, A1] = [1.4, 15];
  kit.mesh(merge([box(0.3, 6.6, 7, A0, -5.9, 0, 0.03), box(0.3, 6.6, 7, A1, -5.9, 0, 0.03), box(A1 - A0, 6.6, 0.3, (A0 + A1) / 2, -5.9, -3.5, 0.03), box(A1 - A0 + 0.3, 0.3, 7, (A0 + A1) / 2, -9.1, 0, 0.03)]), 'die2', tank);
  kit.mesh(merge([box(11.6, 0.14, 5.8, 8.6, BED - 0.36, 0, 0.03), cyl(0.3, 6, 2.9, BED - 0.6, 0, 'z', 24), cyl(0.3, 6, 14.3, BED - 0.6, 0, 'z', 24)]), 'dark', tank);
  const oilMat = (alpha: number, key: string, top: boolean) => studio.steel('#4a2a08', {
    metal: 0, rough: top ? 0.09 : 1, wear: 0, bump: 0, transparent: true, key,
    after: `rough = 1.0; alpha = ${alpha.toFixed(2)}; diffuseColor.rgb = ${top ? 'vec3(0.10, 0.045, 0.008)' : 'vec3(0.045, 0.019, 0.003)'}; glowing += vec3(0.022, 0.008, 0.001);`,
    bend: top ? 'float ww = length(vOP.xz - vec2(4.6, 0.0)); vec2 dw = (vOP.xz - vec2(4.6, 0.0)) / max(ww, 0.2); float sw = 0.22 * cos(ww * 4.2 - uTime * 11.0) * exp(-ww * 0.22) + 0.1 * (fn3(vec3(vOP.xz * 2.4, uTime * 2.0)) - 0.5); bent = normalize(on + vec3(dw.x * sw, 0.0, dw.y * sw));' : undefined,
  });
  const front = kit.mesh(flat(A1 - A0 - 0.3, LEVEL - BED + 1.4, [0, 0, 1], [(A0 + A1) / 2, (LEVEL + BED - 1.4) / 2, 3.3]), oilMat(0.6, 'oil-front', false), tank, { cast: false });
  const surface = kit.mesh(flat(A1 - A0 - 0.3, 6.8, [0, 1, 0], [(A0 + A1) / 2, LEVEL, 0]), oilMat(0.72, 'oil-top', true), tank, { cast: false });
  front.renderOrder = 4; surface.renderOrder = 3;
  const on: [number, number] = [T.quench - 3.4, T.temper + 0.2];
  const IN: [number, number, number] = [X1 + 1.6, LEVEL + 0.05, 0];
  const fx = [
    kit.fx(root, new Sparks(studio, { n: 190, at: IN, dir: [0.2, 1, 0], spread: 0.55, speed: [2, 6], g: 15, life: 0.75, width: 0.045, streak: 0.012, jitter: [0.7, 0.05, 2], window: on, grain: '#6a4312', bright: 1.1 }, 31)),
    kit.fx(root, new Sparks(studio, { n: 240, at: [X1 + 2.1, LEVEL - 1.6, 0], dir: [0, 1, 0], spread: 0.5, speed: [0.4, 1.4], g: -2.2, life: 1.1, width: 0.05, streak: 0, jitter: [0.9, 1.3, 2.2], window: on, grain: '#c79a55', bright: 1 }, 33)),
    kit.fx(root, new Puffs(studio, { n: 60, at: [IN[0], LEVEL + 0.5, 0], jitter: [0.9, 0.2, 2.2], kind: 'smoke', rise: 1.7, drift: [0.4, 0, 0], size: [0.5, 2.1], life: 2.4, window: on, color: '#8f8a84', strength: 0.34 }, 35)),
    kit.fx(root, new Puffs(studio, { n: 42, at: [IN[0], LEVEL + 0.25, 0], jitter: [0.6, 0.1, 2], kind: 'flame', rise: 2.4, size: [0.3, 0.55], life: 0.5, window: on, strength: 0.6 }, 37)),
  ];
  const lamp = new THREE.PointLight('#ff7a2a', 0, 14, 1.4);
  lamp.position.set(-5, 1.8, 0.5);
  root.add(lamp);
  const [m, q, e, p, sc] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3(SCALE, SCALE, SCALE)];
  const lie = Math.atan(((BOLT.s - 3.6) * U) / TALL);
  return {
    spans: [[C.heat, C.zinc]], root,
    rig: (t) => (t < T.quench ? { at: [-4, 0, 0], size: 15, floor: -9.2, dir: [0.5, 1, 0.9], env: 0.75, key: 0.75, bloom: 0.28 }
      : t < T.temper ? { at: [6, -4, 0], size: 11, floor: -9.2, dir: [0.4, 1, 1], env: 0.75, key: 0.8, bloom: 0.26 }
        : { at: [-8, 0, 0], size: 13, floor: -9.2, dir: [0.4, 1, 0.9], env: 0.95, key: 1, bloom: 0.12 }),
    update: (t) => {
      const temper = t >= T.temper;
      const max = temper ? 450 : 870;
      hot.value = temper ? 0.56 : 1;
      lamp.intensity = temper ? 1.2 : 16;
      shells[0].visible = !temper; shells[1].visible = temper;
      tank.visible = !temper;
      for (const f of fx) f.mesh.visible = !temper;
      const way = V * (t - C.heat);
      run.uRun.value = way;
      drums.forEach((d) => { d.rotation.z = -way / 0.7; });
      own.forEach((b, i) => {
        const s = (((way + b.off) % LOOP) + LOOP) % LOOP;
        const on = X1 - X0;
        const tau = (s - on) / V;
        let T0 = 20 + (max - 20) * ease(X0 + s, -17, -4);
        e.set(0, b.yaw, PI / 2 + lie, 'YXZ');
        if (tau <= 0) p.set(X0 + s, BOLT.s * U * SCALE * 0.86, b.lane);
        else {
          const f = Math.min(tau, FALL);
          p.set(X1 + V * 1.7 * f, BOLT.s * U * SCALE * 0.86 - 0.5 * G * f * f, b.lane);
          const w = tau - FALL;
          e.z += b.spin * f * 0.5; e.x += b.spin * 0.3 * f;
          if (w > 0) {
            const k = 1 - Math.exp(-w * 4);
            const down = Math.min(1, w / SINK);
            p.y = LEVEL - (LEVEL - BED - 0.1 - b.bed * 0.4) * (down * 0.8 + 0.2 * Math.min(1, k * down * 1.2 + down * 0.2));
            p.x += 0.7 * k + V * 0.75 * Math.max(0, w - SINK);
            e.z += b.spin * 0.12 * Math.min(w, SINK);
            T0 = 60 + (T0 - 60) * Math.exp(-w / 0.55);
          }
        }
        temp.setX(i, T0);
        m.compose(p, q.setFromEuler(e), sc);
        bolts.setMatrixAt(i, m);
      });
      bolts.instanceMatrix.needsUpdate = true;
      temp.needsUpdate = true;
    },
    labels: (t): FilmLabel[] => {
      if (t < C.heat + 0.5) return [];
      if (t < T.quench - 0.2) return [L('Furnace, 870 °C', [-9, 2.6, 0], 'l'), L('Mesh belt', [1.6, 0, 3], 'r'), L('Oil bath', [8, LEVEL, 2], 'r')];
      if (t < T.temper - 0.2) return t > T.quench + 0.3 ? [L('Red-hot bolts', [X1 - 0.4, 0.3, 1.6], 'l'), L('Oil bath', [11, -5.4, 3.3], 'r'), L('Hardened bolts', [9, BED, 2], 'l')] : [];
      return t > T.temper + 0.3 ? [L('Tempering furnace, 450 °C', [-8, 2.6, 0], 'l'), L('Hardened bolts', [-2, 0.3, 1.6], 'r')] : [];
    },
  };
}

// ═════════════ zinc barrel ═════════════
function barrel(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const SCALE = 0.33;
  const [RI, LEN, W] = [3.7, 7.4, 0.62]; // inner radius, length, angular speed
  const TILT = (31 * PI) / 180; // the heap leans to the side that rises
  const H = 0.75; // distance of its surface from the axis
  const n = 300;
  const rnd = rng(59);
  const quat = () => { const [a, b, c] = [rnd(), rnd() * 2 * PI, rnd() * 2 * PI]; return new THREE.Quaternion(Math.sqrt(1 - a) * Math.sin(b), Math.sqrt(1 - a) * Math.cos(b), Math.sqrt(a) * Math.sin(c), Math.sqrt(a) * Math.cos(c)); };
  const own = Array.from({ length: n }, () => {
    const r = Math.sqrt((H + 0.25) ** 2 + rnd() * ((RI - 0.4) ** 2 - (H + 0.25) ** 2));
    const half = Math.acos((H + 0.15) / r);
    const climb = (2 * half) / W;
    const slide = (2 * r * Math.sin(half)) / (W * RI * 3.4);
    return { r, half, climb, all: climb + slide, off: rnd() * 60, z: -0.35 - rnd() * (LEN - 1), q: [quat(), quat(), quat(), quat(), quat()] };
  });
  const cover = { value: 0 };
  const bolts = swarm(middle(16), studio.steel('#ffffff', {
    metal: 0.95, rough: 0.34, wear: 0.1, bump: 0.03, key: 'plated', uniforms: { uZinc: cover }, vertexHead: RELIEF.head, vertexMain: RELIEF.main, fragmentHead: RELIEF.head,
    after: 'float zi = smoothstep(0.0, 1.0, uZinc * 1.35 - 0.35 * fbm3(vOP * 1.3)); diffuseColor.rgb *= mix(vec3(0.075, 0.075, 0.085), vec3(0.40, 0.45, 0.51), zi); rough *= mix(1.6, 0.85, zi);', bend: RELIEF.bend,
  }), n, root);
  // hexagonal barrel with perforated walls, open in front
  const drum = kit.group(root);
  const hexagon = (r: number) => Array.from({ length: 6 }, (_, i) => new THREE.Vector2((r / Math.cos(PI / 6)) * Math.cos((i * PI) / 3), (r / Math.cos(PI / 6)) * Math.sin((i * PI) / 3)));
  const ring = (a: number, b: number) => { const s = new THREE.Shape(hexagon(b)); s.holes.push(new THREE.Path(hexagon(a).reverse())); return s; };
  kit.mesh(prism(ring(RI + 0.05, RI + 0.3), -LEN, -0.1), studio.steel('#4a7f95', {
    metal: 0.05, rough: 0.4, wear: 0.1, side: THREE.DoubleSide, key: 'perforated',
    cut: 'vec3 hn = normalize(vON); if (abs(hn.z) < 0.5) { float along = dot(vOP.xy, vec2(-hn.y, hn.x)); vec2 hq = vec2(along, vOP.z) * 2.6; hq.x += 0.5 * mod(floor(hq.y), 2.0); edge = length(fract(hq) - 0.5) - 0.27; }',
  }), drum);
  kit.mesh(merge([prism(ring(RI - 0.02, RI + 0.55), -0.4, 0), prism(new THREE.Shape(hexagon(RI + 0.55)), -LEN - 0.4, -LEN)]), 'die', drum);
  kit.mesh(merge([0, 1, 2, 3, 4, 5].map((i) => { const a = (i * PI) / 3 + PI / 6; return cyl(0.16, LEN, (RI + 0.42) * Math.cos(a), (RI + 0.42) * Math.sin(a), -LEN / 2, 'z', 16); })), 'bright', drum);
  // rollers that turn it, frame, anodes, tank
  const [WALL, FLOOR, LEVEL] = [7.4, -6.6, 2.3];
  const gears = [-1, 1].map((s) => { const g = kit.group(root); g.position.set(s * 2.9, -4.55, -LEN / 2); kit.mesh(cyl(0.55, LEN + 1, 0, 0, 0, 'z', 40), 'dark', g); return g; });
  kit.mesh(merge([box(2 * WALL + 0.6, 0.35, LEN + 3, 0, FLOOR, -LEN / 2 - 0.4, 0.04), box(0.35, 10.4, LEN + 3, -WALL, -1.6, -LEN / 2 - 0.4, 0.04), box(0.35, 10.4, LEN + 3, WALL, -1.6, -LEN / 2 - 0.4, 0.04), box(2 * WALL + 0.6, 10.4, 0.35, 0, -1.6, -LEN - 1.7, 0.04)]), studio.steel('#77828a', { metal: 0.1, rough: 0.55, wear: 0.2, key: 'tank' }), root);
  kit.mesh(merge([-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) => box(0.4, 6.8, 1.3, s * 6.1, -1.3, -1 - k * 1.8, 0.08)))), studio.steel('#a9b4be', { metal: 0.9, rough: 0.6, wear: 0.4, bump: 0.2, key: 'anode' }), root);
  kit.mesh(merge([-1, 1].map((s) => box(0.3, 0.3, LEN + 2.4, s * 6.1, 3, -LEN / 2, 0.04))), studio.steel('#c98a4a', { metal: 1, rough: 0.3, wear: 0.2, key: 'copper' }), root);
  const bath = (alpha: number, key: string, top: boolean) => studio.steel('#8fa86a', {
    metal: 0, rough: 0.08, wear: 0, bump: 0, transparent: true, key,
    after: `rough = 1.0; alpha = ${alpha}; diffuseColor.rgb = vec3(0.13, 0.19, 0.075); glowing += vec3(0.014, 0.024, 0.008);`,
    bend: top ? 'float w1x = fn3(vec3(vOP.xz * 1.8, uTime * 1.4)) - 0.5; float w2x = fn3(vec3(vOP.zx * 2.1 + 9.0, uTime * 1.2)) - 0.5; bent = normalize(on + vec3(w1x, 0.0, w2x) * 0.3);' : undefined,
  });
  const front = kit.mesh(flat(2 * WALL - 0.35, LEVEL - FLOOR - 0.2, [0, 0, 1], [0, (LEVEL + FLOOR + 0.2) / 2, 0.9]), bath(0.3, 'bath-front', false), root, { cast: false });
  const top = kit.mesh(flat(2 * WALL - 0.35, LEN + 2.4, [0, 1, 0], [0, LEVEL, -LEN / 2 - 0.2]), bath(0.55, 'bath-top', true), root, { cast: false });
  front.renderOrder = 4; top.renderOrder = 3;
  kit.fx(root, new Sparks(studio, { n: 420, at: [0.4, -1.2, -3], dir: [0, 1, 0], spread: 0.35, speed: [0.5, 1.6], g: -2.4, life: 1.5, width: 0.026, streak: 0, jitter: [2.6, 1.2, 3], window: [C.zinc, C.done], grain: '#e8f2d8', bright: 1 }, 61));
  // contact that carries the current into the heap
  const cable = new THREE.CatmullRomCurve3([[0, 0, -LEN - 0.4], [0, 0.2, -6.4], [0.35, -0.7, -5.2], [0.9, -2, -4.4], [1, -2.6, -3.9]].map((q) => new THREE.Vector3(...(q as [number, number, number]))));
  kit.mesh(new THREE.TubeGeometry(cable, 40, 0.16, 12), 'rubber', root);
  const [m, q, p, sc, z] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(SCALE, SCALE, SCALE), new THREE.Vector3(0, 0, 1)];
  const turnQ = new THREE.Quaternion();
  // surface of the heap: direction along it and into the heap
  const [ax, ay, dx, dy] = [Math.cos(TILT), Math.sin(TILT), Math.sin(TILT), -Math.cos(TILT)];
  return {
    spans: [[C.zinc, C.done]], root,
    rig: { at: [0, -0.8, -2.5], size: 11, floor: -6.9, dir: [-0.3, 1, 1.2], env: 0.95, key: 0.95 },
    update: (t) => {
      const s = t - C.zinc;
      drum.rotation.z = W * s;
      gears.forEach((g) => { g.rotation.z = (-W * s * (RI + 0.6)) / 0.55; });
      cover.value = ease(t, C.zinc + 1.5, C.done - 1.2);
      own.forEach((b, i) => {
        const c = (s + b.off) / b.all;
        const k = Math.floor(c);
        const tau = (c - k) * b.all;
        const [q0, q1] = [b.q[k % 5], b.q[(k + 1) % 5]];
        let [along, deep] = [0, 0];
        if (tau < b.climb) {
          // carried up by the wall
          const a = -b.half + W * tau;
          along = b.r * Math.sin(a); deep = b.r * Math.cos(a);
          q.copy(turnQ.setFromAxisAngle(z, W * tau)).multiply(q0);
        } else {
          // rolls down over the surface
          const u = (tau - b.climb) / (b.all - b.climb);
          along = b.r * Math.sin(b.half) * (1 - 2 * u);
          deep = H + 0.15 - 0.3 * Math.sin(PI * u);
          q.copy(turnQ.setFromAxisAngle(z, 2 * b.half)).multiply(q0).slerp(q1, u);
        }
        p.set(ax * along + dx * deep, ay * along + dy * deep, b.z);
        m.compose(p, q, sc);
        bolts.setMatrixAt(i, m);
      });
      bolts.instanceMatrix.needsUpdate = true;
    },
    labels: (t): FilmLabel[] => (t < C.zinc + 0.6 || t > C.done - 0.2 ? [] : [L('Barrel with holes', [-2.6, 3.3, -0.2], 'l'), L('Zinc anode', [6.1, 0.6, -1], 'r'), L('Zinc bath', [5, -5, 0.9], 'r'), L('Bolts', [0.8, -2.4, -0.3], 'l')]),
  };
}

// ═════════════ the finished bolt ═════════════
function hero(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const zinc = studio.steel('#c4ccd4', { metal: 1, rough: 0.27, wear: 0.12, key: 'zinc', ...threadOpts({ value: 1 }) });
  const etched = fibers(kit, true);
  const PIVOT = 1.4;
  const halves: { turn: Turn; g: THREE.BufferGeometry[] }[] = [{ from: 0, to: PI }, { from: PI, to: 2 * PI }].map((turn) => ({ turn, g: [pinGeo(turn, 72), plainAttr(hexHead(turn)).translate(0, BOLT.L * U, 0)] }));
  const faces = [fiberFace(0), fiberFace(1)];
  // the bolt stands on its head; under it its reflection in the polished ground
  const both = [1, -1].map((k) => {
    const g = kit.group(root);
    g.scale.y = k;
    const spin = kit.group(g);
    const parts = halves.map(({ g: list }, front) => {
      const hinge = kit.group(spin);
      hinge.position.x = PIVOT;
      const stand = kit.group(hinge);
      stand.position.set(-PIVOT, TALL, 0);
      stand.rotation.z = PI;
      for (const q of list) kit.mesh(q, zinc, stand, { cast: k > 0 });
      const cut = kit.group(stand);
      for (const f of faces) kit.mesh(f, etched, cut, { cast: false });
      return { hinge, cut, front: front === 0 };
    });
    return { spin, parts };
  });
  const ground = kit.mesh(flat(90, 90, [0, 1, 0], [0, 0, 0]), studio.steel('#0d1013', { metal: 0.2, rough: 0.3, wear: 0, bump: 0, transparent: true, key: 'polished', after: 'float gf = length(vOP.xz); alpha = 0.86 * (1.0 - smoothstep(8.0, 26.0, gf)); rough = 1.6 + 0.2 * fbm3(vOP * 1.5); diffuseColor.rgb *= 0.6 + 1.2 * exp(-gf * gf / 40.0);' }), root, { cast: false });
  ground.renderOrder = 2;
  const y = (mm: number) => (BOLT.L + BOLT.k - mm) * U;
  return {
    spans: [[0, C.draw], [C.done, DURATION + 1]], root,
    rig: { at: [0, 2.6, 0], size: 6, floor: null, dir: [-0.7, 1, 0.8], env: 0.95, key: 0.8, rim: 0.9 },
    update: (t) => {
      const end = t > C.done - 1;
      const open = end ? ease(t, T.open + 0.3, T.open + 2.3) : 0;
      for (const { spin, parts } of both) {
        spin.rotation.y = end ? -1.5 * (1 - ease(t, C.done - 1.5, T.open + 0.3)) : -0.5 + 0.32 * t;
        for (const { hinge, cut, front } of parts) { hinge.rotation.y = front ? PI * open : 0; cut.visible = open > 0.001; }
      }
    },
    labels: (t): FilmLabel[] => {
      if (t < C.draw) return t > 1.2 ? [L('Thread', [0.5, y(12), 0], 'r'), L('Shank', [-0.49, y(37), 0], 'l'), L('Head', [0.85, y(53), 0], 'r')] : [];
      if (t > T.open + 2.6) return [L('Fibers follow the thread', [-0.42, y(12.6), 0], 'l'), L('Fibers bend into the head', [-0.62, y(51.4), 0], 'l'), L('Other half', [2 * PIVOT + 0.4, y(36), 0], 'r')];
      return [];
    },
  };
}

export const finishing = (kit: Kit): FilmSet[] => [heat(kit), barrel(kit), hero(kit)];
