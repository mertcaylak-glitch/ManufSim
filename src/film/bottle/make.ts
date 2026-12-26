/** First part of the bottle film: dryer, injection unit with its screw, mold with four cavities. */
import * as THREE from 'three';
import { Puffs, Sparks } from '../fx';
import { box, cyl, merge } from '../geo';
import { block, faceGeo, rectPts, slab } from '../kit/block';
import { clear } from '../kit/clear';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { outline, type P2 } from '../kit/path';
import { BACK, facing, Sheet, turned } from '../kit/solids';
import { ease, mix } from '../timing';
import type { FilmLabel } from '../types';
import { mm, petCut, petMat } from './parts';
import { C, MOLD, pour, SCREW, screwBack, U } from './script';
import { filled, INSIDE, OUTSIDE, PET, V_PREFORM } from './shape';

const PI = Math.PI;
const line = (pts: Parameters<typeof outline>[0]) => outline(pts);
/** Shader code: pellets, each a rounded grain with its own shade. `gp` = place in the bulk. */
const GRAIN = /* glsl */ `
vec4 pellet(vec3 p) { vec4 c = cells(p); vec3 d = p - c.yzw; float k = fh(c.yzw * 1.7); float l = length(d); return vec4(normalize(d + 1e-4), l + 0.12 * k); }`;

// ═════════════ dryer ═════════════
function dryer(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const [R, H, D] = [3.1, 4.6, -3.4]; // radius, height of the cylinder, lower end of the cone
  const flow = { value: 0 };
  const inside: P2[] = [[0.62, -5.6], [0.62, D], [R, 0], [R, H]];
  const bulkMat = studio.steel('#e9eef0', {
    metal: 0, rough: 0.35, wear: 0, bump: 0, side: THREE.DoubleSide, key: 'bulk', uniforms: { uFlow: flow }, fragmentHead: GRAIN,
    after: 'vec4 pl = pellet(vec3(vOP.x, vOP.y + uFlow, vOP.z) * 3.4); rough = 1.0; float pr = smoothstep(0.80, 0.42, pl.w); diffuseColor.rgb = mix(vec3(0.10, 0.125, 0.14), mix(vec3(0.42, 0.50, 0.55), vec3(0.72, 0.78, 0.80), fh(floor(vec3(vOP.x, vOP.y + uFlow, vOP.z) * 3.4))), pr);',
    bend: 'vec4 pq = pellet(vec3(vOP.x, vOP.y + uFlow, vOP.z) * 3.4); bent = normalize(on * 0.75 + pq.xyz * smoothstep(0.05, 0.6, pq.w) * 0.55);',
  });
  const top = H - 0.9;
  const heap = [[0, -5.6], [0.62, -5.6], [0.62, D], [R - 0.01, -0.01], [R - 0.01, top - 0.8], [0.9, top], [0, top + 0.12]] as const;
  kit.mesh(turned(heap, { ...BACK, seg: 80 }), bulkMat, root);
  const cutFace = new THREE.ShapeGeometry(new THREE.Shape([...heap.map(([r, y]) => new THREE.Vector2(r, y)), ...[...heap].reverse().filter(([r]) => r > 0).map(([r, y]) => new THREE.Vector2(-r, y))]));
  kit.mesh(cutFace, bulkMat, root, { cast: false }).position.z = 0.004;
  // double wall with insulation, lid, outlet, legs
  const shell = outline([...inside, [R + 0.55, H], [R + 0.55, -0.15], [1.15, D - 0.2], [1.15, -5.6]] as [number, number][]);
  kit.tool(shell, 'white', root, true, { seg: 96 });
  kit.tool(line([[0, H + 0.02], [R + 0.7, H + 0.02], [R + 0.7, H + 0.35, 0.1], [0.75, H + 0.75], [0.75, H + 2.2], [0.6, H + 2.2], [0.6, H + 0.6], [0, H + 0.6]]), 'frame', root, true);
  kit.mesh(merge([[-3, -2.2], [3, -2.2], [-3, -0.2], [3, -0.2]].map(([x, z]) => box(0.28, 7.6, 0.28, x * 1.08, -3.6, z, 0.03)).concat([box(6.9, 0.3, 3, 0, 0.1, -2.4, 0.04), box(8.4, 0.35, 5, 0, -7.4, -1, 0.05)])), 'blue', root);
  // pipe for the dry air and its cone in the pellets
  const pipe = new THREE.CatmullRomCurve3([[7, 2.6, -1.4], [5.4, 2.6, -1.4], [4.4, 1.6, -1.2], [3.6, -0.4, -0.7], [2.2, -1.4, -0.35]].map((q) => new THREE.Vector3(...(q as [number, number, number]))));
  kit.mesh(new THREE.TubeGeometry(pipe, 60, 0.36, 24), studio.steel('#c0632a', { metal: 0.3, rough: 0.5, wear: 0.12, key: 'hot-pipe' }), root);
  kit.tool(line([[0, -1.1], [1.15, -2], [1.02, -2.1], [0, -1.35]]), 'bright', root, true);
  kit.mesh(cyl(1.7, 4.4, 8.4, 2.6, -1.6, 'y', 48), 'white', root);
  kit.mesh(merge([box(3.8, 0.4, 3.6, 8.4, -7.4, -1.6, 0.05), cyl(1.45, 7.6, 8.4, -3.4, -1.6, 'y', 40)]), 'frame', root);
  // warm air rises between the pellets
  kit.fx(root, new Sparks(studio, { n: 170, at: [0, -0.6, 0.06], dir: [0, 1, 0], spread: 0.42, speed: [0.7, 1.7], g: -0.5, life: 2.4, width: 0.018, streak: 0.16, jitter: [2.1, 1.4, 0.02], window: [C.dry, C.melt], bright: 0.42, drag: 0.1 }, 81));
  kit.fx(root, new Sparks(studio, { n: 150, at: [0, H + 0.4, -0.5], dir: [0, -1, 0], spread: 0.22, speed: [0.5, 1.4], g: 16, life: 0.42, width: 0.07, streak: 0, jitter: [0.35, 0.1, 0.35], window: [C.dry, C.melt], grain: '#dfe7ea', bright: 1, drag: 0.4 }, 83));
  kit.fx(root, new Puffs(studio, { n: 26, at: [0, H + 2.3, -0.4], jitter: [0.35, 0.1, 0.35], kind: 'smoke', rise: 1.1, size: [0.3, 0.9], life: 1.8, window: [C.dry, C.melt], color: '#cfd8de', strength: 0.13 }, 85));
  return {
    spans: [[C.dry, C.melt]], root,
    rig: { at: [0.5, 0, 0], size: 9, floor: -7.6, dir: [-0.4, 0.9, 1.1], env: 0.85, key: 0.8 },
    update: (t) => { flow.value = 0.42 * (t - C.dry); },
    labels: (t): FilmLabel[] => (t < C.dry + 0.5 ? [] : [L('Pellets', [-1.4, 1.6, 0], 'l'), L('Dry air, 170 °C', [3.4, -0.2, -0.4], 'r'), L('Air rises', [1.2, 2.2, 0], 'r'), L('To the screw', [0.3, -5, 0], 'l')]),
  };
}

// ═════════════ injection unit ═════════════
function injector(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const RB = 0.92; // bore of the barrel
  const PITCH = 1.55;
  const STROKE = 1.7;
  const LEN = 13.2;
  const [FEED, METER] = [6.2, 0.6]; // ends of the feed and the metering zone along the screw (from its tip)
  const core = (x: number) => mix(0.72, 0.46, ease(x, METER + 1.6, FEED + 1.4));
  // screw: tip at x = 0, axis along +x
  const screw = kit.group(root);
  const spin = kit.group(screw);
  const helix = (() => {
    const [n, seg] = [660, 72];
    const [pos, nor, idx]: [number[], number[], number[]] = [[], [], []];
    const rad = (x: number, a: number) => {
      const ph = x / PITCH + a / (2 * PI);
      const d = Math.abs(ph - Math.round(ph)) * PITCH;
      return mix(core(x), RB - 0.012, 1 - ease(d, 0.085, 0.13));
    };
    for (let i = 0; i <= n; i++) for (let j = 0; j <= seg; j++) {
      const x = 0.85 + ((LEN - 0.85) * i) / n;
      const a = (2 * PI * j) / seg;
      const r = rad(x, a);
      const dx = (rad(x + 0.012, a) - rad(x - 0.012, a)) / 0.024;
      const da = (rad(x, a + 0.02) - rad(x, a - 0.02)) / (0.04 * r);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const l = Math.hypot(1, dx, da);
      pos.push(x, r * c, r * s);
      nor.push(-dx / l, (c + da * s) / l, (s - da * c) / l);
      if (i && j) { const w = seg + 1; const [p, q] = [(i - 1) * w + j - 1, i * w + j - 1]; idx.push(p, q, p + 1, q, q + 1, p + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return facing(g);
  })();
  kit.mesh(helix, studio.steel('#c3c8cf', { metal: 1, rough: 0.24, wear: 0.06, key: 'screw' }), spin);
  const alongX = (pts: readonly P2[], seg = 72) => turned(pts, { seg }).rotateZ(-PI / 2);
  kit.mesh(alongX([[0, 0], [0.5, 0.62], [0.42, 0.66], [0.42, 0.72], [0.72, 0.76], [0.72, 0.9], [0, 0.9]]), 'bright', spin);
  kit.mesh(alongX([[0, LEN - 0.05], [0.7, LEN - 0.05], [0.7, LEN + 3], [0, LEN + 3]]), 'bright', spin);
  // plastic in the channel: pellets, then melt
  const go = { uRun: { value: 0 } };
  const fillMat = clear(kit, 'channel', {
    tint: [1, 0.36, 0.07], body: 0.6, edge: 0.75, rough: 0.12, uniforms: go, fragmentHead: GRAIN,
    more: `float melted = 1.0 - smoothstep(${(METER + 1).toFixed(1)}, ${FEED.toFixed(1)}, vOP.x + 0.8 * (fbm3(vOP * vec3(1.2, 2.0, 2.0)) - 0.5)); vec4 pl = pellet(vec3(vOP.x + uRun, vOP.y, vOP.z) * mix(4.6, 3.6, melted));
      float pr = smoothstep(0.74, 0.46, pl.w); vec3 solid = mix(vec3(0.08), vec3(0.62, 0.70, 0.73), pr); tone = mix(mix(solid, vec3(1.0, 0.55, 0.22), smoothstep(0.1, 0.5, melted)), vec3(1.0, 0.33, 0.05), smoothstep(0.45, 1.0, melted));
      body = mix(mix(0.12, 1.0, pr), 0.52, smoothstep(0.35, 0.9, melted)); edge2 = mix(body, 0.8, melted); glowing += vec3(0.42, 0.11, 0.015) * melted * 0.32;`,
    bend: 'vec4 pq = pellet(vec3(vOP.x + uRun, vOP.y, vOP.z) * 3.6); bent = normalize(on + pq.xyz * smoothstep(0.05, 0.5, pq.w) * 0.8 * smoothstep(2.0, 5.0, vOP.x));',
  });
  const fill = kit.mesh(new THREE.CylinderGeometry(RB - 0.03, RB - 0.03, LEN - 0.95, 72, 1, true).rotateZ(PI / 2).translate(0.95 + (LEN - 0.95) / 2, 0, 0), fillMat, spin, { cast: false });
  fill.renderOrder = 3;
  // barrel, cut open; x runs from the nozzle to the drive
  const X0 = -4.6; // front end of the bore
  const barrel = kit.group(root);
  barrel.rotation.z = -PI / 2;
  const IN = [5.4, 7]; // opening for the pellets
  const wall = (a: number, b: number, front: boolean): P2[] => (front ? line([[0.13, X0 - 2.1], [0.13, X0 - 0.5], [RB, X0 + 0.25], [RB, b], [1.55, b], [1.55, X0 - 0.35, 0.1], [0.62, X0 - 0.8], [0.62, X0 - 1.8, 0.2]]) : [[RB, a], [RB, b], [1.55, b], [1.55, a]]);
  kit.tool(wall(X0, IN[0], true), 'die', barrel, true);
  kit.tool(wall(IN[1], 9.4, false), 'die', barrel, true);
  // ring around the feed opening: open at the top
  kit.mesh(turned([[RB, IN[0]], [RB, IN[1]], [1.55, IN[1]], [1.55, IN[0]]], { from: PI, to: 2 * PI - 0.62, seg: 60 }), 'die', barrel);
  kit.mesh(faceGeo(rectPts(IN[0], IN[1], -1.55, -RB)), kit.face('die'), root, { cast: false }).position.z = 0.002;
  const heaters = kit.group(root);
  const hot = studio.steel('#b9703a', { metal: 0.85, rough: 0.34, wear: 0.15, key: 'heater-band', after: 'float hb = abs(fract(vOP.x * 2.2) - 0.5); diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.03, 0.08, hb)); glowing += vec3(0.16, 0.025, 0.004) * 0.5;' });
  for (const x of [-3.7, -2.1, -0.5, 1.1, 2.7, 4.3]) {
    kit.mesh(turned([[1.56, -0.62], [1.86, -0.62], [1.86, 0.62], [1.56, 0.62]], { ...BACK, seg: 60 }).rotateZ(-PI / 2).translate(x, 0, 0), hot, heaters);
    for (const k of [-1, 1]) kit.mesh(faceGeo(rectPts(x - 0.62, x + 0.62, Math.min(k * 1.56, k * 1.86), Math.max(k * 1.56, k * 1.86))), studio.steel('#a24a20', { metal: 0, rough: 0.6, wear: 0, key: 'heater-cut', after: 'glowing += vec3(0.20, 0.035, 0.005) * 0.5;' }), heaters, { cast: false }).position.z = 0.003;
  }
  // melt in front of the screw and in the nozzle
  const heat = { value: 1 };
  const [mSkin, mCut] = [petMat(kit, heat), petCut(kit, heat)];
  const pool = kit.group(root);
  const unit = kit.mesh(turned([[0, 0], [RB - 0.015, 0], [RB - 0.015, 1], [0, 1]], { ...BACK, seg: 60 }).rotateZ(-PI / 2), mSkin, pool, { cast: false });
  const unitCut = kit.mesh(faceGeo(rectPts(0, 1, -RB + 0.015, RB - 0.015)), mCut, pool, { cast: false });
  const tip: P2[] = [[0, X0 - 2.1], [0.12, X0 - 2.1], [0.12, X0 - 0.5], [RB - 0.015, X0 + 0.25], [0, X0 + 0.25]];
  kit.mesh(faceGeo([...tip.map(([r, y]) => [y, r] as const), ...[...tip].reverse().filter(([r]) => r > 0).map(([r, y]) => [y, -r] as const)]), mCut, root, { cast: false }).position.z = -0.002;
  // hopper with pellets above the opening
  const mid = (IN[0] + IN[1]) / 2;
  const hopper = kit.group(root);
  hopper.position.set(mid, 0, 0);
  kit.tool([[0.74, 1], [0.74, 2.6], [2.3, 5], [2.3, 7], [2.45, 7], [2.45, 4.95], [0.9, 2.5], [0.9, 1]], 'white', hopper, true);
  const flow = { value: 0 };
  const bulk = studio.steel('#e9eef0', {
    metal: 0, rough: 0.35, wear: 0, bump: 0, side: THREE.DoubleSide, key: 'bulk-2', uniforms: { uFlow: flow }, fragmentHead: GRAIN,
    after: 'vec4 pl = pellet(vec3(vOP.x, vOP.y + uFlow, vOP.z) * 4.2); rough = 1.0; float pr = smoothstep(0.80, 0.42, pl.w); diffuseColor.rgb = mix(vec3(0.10, 0.125, 0.14), mix(vec3(0.42, 0.50, 0.55), vec3(0.72, 0.78, 0.80), fh(floor(vec3(vOP.x, vOP.y + uFlow, vOP.z) * 4.2))), pr);',
    bend: 'vec4 pq = pellet(vec3(vOP.x, vOP.y + uFlow, vOP.z) * 4.2); bent = normalize(on * 0.75 + pq.xyz * smoothstep(0.05, 0.6, pq.w) * 0.55);',
  });
  const feed: P2[] = [[0, 0.95], [0.73, 0.95], [0.73, 2.6], [2.28, 5], [2.28, 5.7], [0, 6]];
  kit.mesh(turned(feed, { ...BACK, seg: 60 }), bulk, hopper);
  kit.mesh(faceGeo([...feed, ...[...feed].reverse().filter(([r]) => r > 0).map(([r, y]) => [-r, y] as const)]), bulk, hopper, { cast: false }).position.z = 0.003;
  // drive, bed, mold on the left
  const drive = kit.group(root);
  kit.mesh(merge([box(3.4, 3.4, 3.4, 15.4, 0, -0.4, 0.2), cyl(1.1, 2.6, 18.2, 0, -0.4, 'x', 48)]), 'blue', drive);
  kit.mesh(merge([box(3.2, 4, 3.6, 9.6, -0.3, -1.9, 0.12)]), 'blue', root);
  kit.mesh(merge([box(27, 0.8, 5, 5.6, -3.6, -1, 0.1), box(1.4, 2.4, 2.4, 1.5, -2.6, -1.6, 0.08), box(1.2, 5, 4.4, -7.4, -0.8, -1.6, 0.1)]), 'frame', root);
  block(kit, rectPts(-10.4, X0 - 2.14, -3.1, 3.1), [rectPts(-10.4, X0 - 2.14, -0.13, 0.13)], 3.4, 'die2', root);
  kit.mesh(faceGeo(rectPts(-10.4, X0 - 2.14, -0.13, 0.13)), mCut, root, { cast: false });
  return {
    spans: [[C.melt, C.mold]], root,
    rig: { at: [1, 0, 0], size: 12, floor: -4.05, dir: [-0.35, 0.9, 1.1], env: 0.9, key: 0.85 },
    update: (t) => {
      const b = screwBack(t);
      const tipX = X0 + 0.32 + STROKE * b;
      screw.position.x = tipX;
      drive.position.x = STROKE * b;
      const turns = 1.05 * (Math.min(t, SCREW.back[1]) - C.melt);
      spin.rotation.x = 2 * PI * turns;
      go.uRun.value = turns * PITCH * 0.42;
      flow.value = 0.5 * turns;
      const [a, z] = [X0 + 0.25, tipX + 0.62];
      pool.position.x = a;
      unit.scale.x = unitCut.scale.x = Math.max(0.01, z - a);
    },
    labels: (t): FilmLabel[] => {
      if (t < C.melt + 0.5) return [];
      if (t < 17.4) return [L('Pellets', [mid - 0.6, 4.8, 0], 'l'), L('Barrel', [3.4, 1.24, 0], 'l'), L('Drive', [15, 1.2, 1], 'r')];
      if (t < 21) return [L('Screw', [screw.position.x + 6, -0.3, 0.6], 'l'), L('Heater band', [2.7, 1.72, 0], 'r')];
      if (t < SCREW.push[0]) return [L('Melt, 280 °C', [X0 + 0.7, 0.3, 0], 'l'), L('Screw moves back', [screw.position.x + 1.2, -0.4, 0.5], 'r')];
      return [L('Nozzle', [X0 - 1.2, 0.4, 0], 'l'), L('Screw pushes', [screw.position.x + 1.2, -0.4, 0.5], 'r')];
    },
  };
}

// ═════════════ mold ═════════════
function mold(kit: Kit): FilmSet {
  const root = kit.group();
  const STEP = 1.62;
  const N = 4;
  const Y = (i: number) => (1.5 - i) * STEP;
  const X = (y: number) => -y * U; // along the axis: gate on the right
  const station = (i: number, parent: THREE.Object3D) => { const g = kit.group(parent); g.position.y = Y(i); g.rotation.z = PI / 2; return g; };
  const [TOP, LOW] = [Y(0) + 1.3, Y(3) - 1.3];
  // ── cavity side, fixed ──
  const out = OUTSIDE.filter(([, y]) => y <= 0);
  const DEEP = 104;
  const INS = 21;
  const cavity: P2[] = [[1.5, -DEEP], [1.5, out[0][1] - 0.4], ...out.filter(([r]) => r > 1.5).map(([r, y]) => [r + 0.02, y] as const), [PET.ring + 0.3, 0], [INS, 0], [INS, -DEEP]];
  const water = kit.studio.steel('#1c7fd0', { metal: 0, rough: 0.2, wear: 0, bump: 0, key: 'coolant', after: 'float cw = fn3(vec3(vOP.xy * 9.0, uTime * 3.0)); diffuseColor.rgb = mix(vec3(0.02, 0.20, 0.52), vec3(0.10, 0.52, 0.86), cw); glowing += diffuseColor.rgb * 0.35; rough = 1.0;' });
  for (let i = 0; i < N; i++) kit.tool(mm(cavity), 'carbide', station(i, root), true, { seg: 80 });
  const outer: P2[] = [[0, LOW]];
  for (let i = N - 1; i >= 0; i--) { const a = INS * U + 0.003; outer.push([0, Y(i) - a], [X(-DEEP), Y(i) - a], [X(-DEEP), Y(i) - 0.045], [X(-DEEP) + 0.4, Y(i) - 0.045], [X(-DEEP) + 0.4, Y(i) + 0.045], [X(-DEEP), Y(i) + 0.045], [X(-DEEP), Y(i) + a], [0, Y(i) + a]); }
  outer.push([0, TOP], [X(-DEEP) + 0.4, TOP], [X(-DEEP) + 0.4, LOW]);
  block(kit, outer, [], 2.2, 'die', root);
  // cooling water around the cavities
  const holes = Array.from({ length: N }, (_, i) => [-1, 1].flatMap((s) => [14, 34, 54, 74].map((y) => new THREE.CircleGeometry(0.078, 20).translate(X(-y), Y(i) + s * (INS - 4.5) * U, 0.006))));
  kit.mesh(merge(holes.flat().map((g) => { g.deleteAttribute('uv'); return g; })), water, root, { cast: false });
  // hot runner plate: melt channel to every gate
  const heat = { value: 1 };
  const hotCut = petCut(kit, heat);
  const RX = X(-DEEP) + 0.4;
  const [CH, CW] = [RX + 0.75, 0.13];
  block(kit, rectPts(RX, RX + 1.7, LOW, TOP), [], 2.2, 'die2', root);
  const channel = [rectPts(CH - CW / 2, CH + CW / 2, Y(3) - 0.045, Y(0) + 0.045), rectPts(CH, RX + 2.6, -0.075, 0.075), ...Array.from({ length: N }, (_, i) => rectPts(X(-PET.deep - 0.5), CH, Y(i) - 0.04, Y(i) + 0.04))];
  for (const c of channel) kit.mesh(faceGeo(c), hotCut, root, { cast: false }).position.z = 0.006;
  kit.mesh(merge([cyl(0.5, 1.4, RX + 2.35, 0, -0.1, 'x', 40), box(0.8, TOP - LOW + 0.8, 3, RX + 2.1, 0, -1.9, 0.05)]), 'frame', root);
  // ── core side, moves ──
  const ram = kit.group(root);
  const inside = INSIDE.map(([r, y]) => [Math.max(0, r - 0.02), y] as const);
  const TAIL = 70;
  for (let i = 0; i < N; i++) {
    const g = station(i, ram);
    kit.tool(mm([...inside, [PET.bore - 0.02, 22], [15, 26], [15, TAIL], [4.4, TAIL], [4.4, -58], [3.1, -62], [0, -63.4]]), 'punch', g, true, { seg: 72 });
    kit.mesh(turned(mm([[0, -63.2], [3, -61.9], [4.3, -58], [4.3, TAIL], [0, TAIL]]), { ...BACK, seg: 24 }), water, g, { cast: false });
    kit.mesh(faceGeo(mm([[-4.3, TAIL], [-4.3, -58], [-3, -61.9], [0, -63.2], [3, -61.9], [4.3, -58], [4.3, TAIL]])), water, g, { cast: false });
    kit.mesh(faceGeo(mm([[-2.2, TAIL], [-2.2, -54], [-1.7, -54], [-1.7, TAIL]])), kit.face('bright'), g, { cast: false }).position.z = 0.004;
    kit.mesh(faceGeo(mm([[2.2, TAIL], [2.2, -54], [1.7, -54], [1.7, TAIL]])), kit.face('bright'), g, { cast: false }).position.z = 0.004;
  }
  const rows = Array.from({ length: N }, (_, i) => Y(i));
  slab(kit, X(TAIL), X(48), LOW, TOP, rows, 15 * U + 0.003, 2.2, 'die', ram);
  block(kit, rectPts(X(TAIL) - 1.4, X(TAIL) - 0.003, LOW, TOP), [], 2.2, 'die', ram);
  // ── neck rings: two halves each, on a plate that strips ──
  const strip = kit.group(root);
  const neck = OUTSIDE.filter(([, y]) => y >= 0);
  const ringLine: P2[] = [...neck.map(([r, y]) => [r + 0.02, y] as const), [PET.neck, 21.4], [15.3, 26], [15.3, 30], [24, 30], [24, 0.02], [PET.ring + 0.02, 0.02]];
  const jaws = [-1, 1].map((s) => {
    const g = kit.group(strip);
    for (let i = 0; i < N; i++) {
      const h = station(i, g);
      // station: local x points up on the picture
      kit.tool(mm(ringLine), 'ring', h, s > 0 ? { from: 1.5 * PI, to: 2 * PI } : { from: PI, to: 1.5 * PI }, { seg: 40 });
    }
    return { g, s };
  });
  slab(kit, X(46), X(31), LOW, TOP, rows, 16 * U, 2.2, 'die2', strip);
  kit.mesh(box(X(0.6) - X(31), TOP - LOW, 1.3, (X(0.6) + X(31)) / 2, 0, -1.5, 0.02), 'die2', strip);
  // ── plastic ──
  const cool = { value: 1 };
  const shell = new Sheet(240, 72, BACK);
  const [pet, cut] = [petMat(kit, cool), petCut(kit, cool)];
  const finished = kit.group(root);
  finished.visible = false;
  const shots = Array.from({ length: N }, (_, i) => {
    const g = station(i, root);
    kit.mesh(shell.skin, pet, g, { cast: false }).renderOrder = 4;
    kit.mesh(shell.cut, cut, g, { cast: false });
    return g;
  });
  // tie bars and bed
  kit.mesh(merge([TOP + 0.35, LOW - 0.35].map((y) => cyl(0.2, 17, -2.4, y, -1.6, 'x', 24)).concat([box(17, 0.5, 4, -2.4, LOW - 1.2, -1.2, 0.05)])), 'bright', root);
  const clampPlate = kit.group(ram);
  kit.mesh(merge([box(0.9, TOP - LOW + 1.4, 3.2, X(TAIL) - 1.85, 0, -1.4, 0.06), cyl(0.9, 6, X(TAIL) - 5.2, 0, -1, 'x', 48)]), 'blue', clampPlate);
  const OPEN = 5.9;
  const PUSH = 3.1;
  let key = '';
  return {
    spans: [[C.mold, C.heat]], root,
    rig: { at: [-0.8, 0, 0], size: 7.4, floor: null, dir: [-0.35, 0.8, 1.15], env: 0.9, key: 0.85 },
    update: (t) => {
      const v = Math.max(30, V_PREFORM * pour(t));
      const k = v.toFixed(0);
      if (k !== key) { key = k; shell.set(filled(v), { scale: U }); }
      const freeze = ease(t, MOLD.cool[0], MOLD.cool[1]);
      cool.value = 1 - freeze;
      const away = OPEN * (1 - ease(t, ...MOLD.close)) + OPEN * ease(t, ...MOLD.open);
      ram.position.x = -away;
      const off = PUSH * ease(t, ...MOLD.strip);
      strip.position.x = -away + off;
      const part = 0.42 * (1 - ease(t, MOLD.close[0], MOLD.close[0] + 0.9)) + 0.42 * ease(t, MOLD.strip[1] - 0.1, MOLD.strip[1] + 0.35);
      jaws.forEach(({ g, s }) => { g.position.y = s * part; });
      shots.forEach((g, i) => {
        g.visible = t > MOLD.fill[0];
        const f = Math.max(0, t - MOLD.drop - 0.05 * (3 - i));
        g.position.set(t > MOLD.open[0] ? -away + off + 0.25 * f : 0, Y(i) - 9 * f * f, 0.9 * Math.min(1, f * 2.5));
        g.rotation.z = PI / 2 - 0.5 * f * (1 + 0.3 * i);
      });
    },
    labels: (t): FilmLabel[] => {
      const y = Y(1);
      if (t < MOLD.close[1]) return t > C.mold + 0.4 ? [L('Core', [ram.position.x + 0.6, y, 0], 'l'), L('Cavity', [1.4, y + 0.5, 0], 'r')] : [];
      if (t < MOLD.fill[0] + 0.3) return [L('Core', [0.6, y + 0.17, 0], 'l'), L('Gate', [X(-PET.deep), y, 0], 'r')];
      if (t < MOLD.fill[1] + 0.2) return [L('Hot melt', [CH, y - 0.5, 0], 'r'), L('Flow front', front(t, y), 'l')];
      if (t < MOLD.open[0]) return [L('Cooling water', [X(-34), y + (INS - 4.5) * U, 0], 'r'), L('Water in the core', [0.9, y + 0.09, 0], 'l'), L('Plastic freezes', [1.2, y - 0.28, 0], 'r')];
      if (t < MOLD.drop) return [L('Preform', [shots[1].position.x + 1.2, y + 0.3, 0], 'r'), L('Neck rings', [strip.position.x - 0.4, Y(0) + 0.55, 0], 'l')];
      return t < C.heat - 0.6 ? [L('Core', [ram.position.x + 1.4, y, 0], 'l')] : [];
    },
  };
}
const front = (t: number, y: number): [number, number, number] => { const st = filled(Math.max(30, V_PREFORM * pour(t))); const q = st[st.length - 1]; return [-q.y * U, y + (q.r + (q.nr * q.t) / 2) * U, 0]; };

export const making = (kit: Kit): FilmSet[] => [dryer(kit), injector(kit), mold(kit)];
