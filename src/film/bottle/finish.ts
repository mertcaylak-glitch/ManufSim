/** Last part of the bottle film: filling, cap and label, the finished bottle. */
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { Sparks } from '../fx';
import { box, cyl, flat, merge } from '../geo';
import { clear } from '../kit/clear';
import { Liquid, type Room } from '../kit/liquid';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { outline } from '../kit/path';
import { BACK, turned } from '../kit/solids';
import { ease, lin } from '../timing';
import type { FilmLabel } from '../types';
import { capGeo, capMat, LABEL, labelGeo, labelMat, mm, neckGeo, neckLine, petCut, petMat, preformGeo, sheetOf, wholeBottle } from './parts';
import { faceGeo } from '../kit/block';
import { C, CAP, DURATION, POUR, poured, TALL, U, VOLUME } from './script';
import { BOTTLE, levelOf, PET, ROOM } from './shape';

const PI = Math.PI;
const FULL = levelOf(VOLUME);

const VESSEL: Room = (() => {
  const base = ROOM.inner.filter((q) => q[1] < -170);
  const wide = ROOM.span(-160).hi;
  const N = 600;
  const walls = Array.from({ length: N + 1 }, (_, i) => ROOM.span(ROOM.low + 0.2 + ((PET.top - 1.2 - ROOM.low) * i) / N).hi);
  return {
    bottom: (r) => { let i = 1; while (i < base.length - 1 && base[i][0] < r) i++; const [a, b] = [base[i - 1], base[i]]; return a[1] + (b[1] - a[1]) * clamp((r - a[0]) / (b[0] - a[0] || 1), 0, 1); },
    roof: (_r, y) => y,
    span: (y) => { const { lo, hi } = ROOM.span(clamp(y, ROOM.low + 0.2, PET.top - 1)); return { lo, hi: y > -175 ? Math.max(hi, wide) : hi }; },
    wall: (y) => { const u = clamp(((y - ROOM.low - 0.2) / (PET.top - 1.2 - ROOM.low)) * N, 0, N - 1e-6); const i = Math.floor(u); return walls[i] + (walls[i + 1] - walls[i]) * (u - i); },
    levelOf, scale: U,
  };
})();

// ═════════════ filling ═════════════
function filler(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const all = kit.group(root);
  all.position.y = TALL;
  const wall = sheetOf(BOTTLE, BACK, 1.6, 96);
  const pet = petMat(kit);
  kit.mesh(wall.skin, pet, all, { cast: false }).renderOrder = 6;
  kit.mesh(wall.cut, petCut(kit), all, { cast: false });
  kit.mesh(neckGeo(BACK), pet, all, { cast: false }).renderOrder = 6;
  const nl = neckLine();
  for (const k of [-1, 1]) kit.mesh(faceGeo(nl.map(([r, y]) => [k * r, y] as const)), petCut(kit), all, { cast: false });
  // water: front, surface, jet with its air bubbles
  const drink = new Liquid(VESSEL, 80, 56);
  const flow = { uRate: { value: 0 }, uTop: { value: 0 }, uDeep: { value: 0 } };
  const BEADS = /* glsl */ `float bead(vec2 p, float n, float v) { vec2 q = vec2(p.x * n, p.y * n - uTime * v); vec2 c = floor(q); vec2 f = fract(q) - 0.5; float a = fh(vec3(c, 3.0)); float b = fh(vec3(c, 8.0)); float r = 0.08 + 0.22 * b; float d = length(f - vec2(0.5 * (a - 0.5) + 0.08 * sin(uTime * 9.0 + a * 40.0), 0.4 * (b - 0.5))); return step(0.45, a) * (0.5 * smoothstep(r, r * 0.6, d) + smoothstep(0.03, 0.0, abs(d - r * 0.8))); }`;
  const body = clear(kit, 'pour-front', {
    tint: [0.10, 0.36, 0.55], body: 0.34, edge: 0.34, rough: 0.1, uniforms: flow, fragmentHead: BEADS,
    // plume of bubbles below the jet
    more: `float dp = uTop - vOP.y; float wd = 0.16 + 0.42 * dp; float pl = exp(-vOP.x * vOP.x / (wd * wd)) * smoothstep(0.0, 0.08, dp) * smoothstep(uDeep, uDeep * 0.35, dp) * uRate; float bb = (bead(vOP.xy, 6.0, 1.2) + bead(vOP.xy + 4.1, 10.0, 0.6) + 0.8 * bead(vOP.xy + 9.7, 16.0, -0.4)); float cl = pl * (0.55 * fbm3(vec3(vOP.xy * 3.0, uTime * 2.2)) + 0.5 * bb); body = clamp(body + cl * 0.8, 0.0, 0.92); edge2 = body; tone = mix(tone, vec3(0.82, 0.92, 0.97), clamp(cl * 1.3, 0.0, 0.9)); glowing += vec3(0.02, 0.05, 0.07);`,
  });
  const front = kit.mesh(drink.front, body, all, { cast: false });
  front.renderOrder = 7;
  const top = kit.mesh(drink.top, clear(kit, 'pour-top', { tint: [0.36, 0.66, 0.82], body: 0.32, edge: 0.6, rough: 0.05, side: THREE.DoubleSide }), all, { cast: false });
  top.renderOrder = 7;
  const NOZZLE = 31; // lower end of the valve while it fills (mm)
  const jetMat = clear(kit, 'jet', {
    tint: [0.5, 0.78, 0.92], body: 0.24, edge: 0.9, rough: 0.05,
    bend: 'bent = normalize(on + vec3(fn3(vec3(vOP.x * 9.0, vOP.y * 1.6 + uTime * 13.0, vOP.z * 9.0)) - 0.5, 0.0, fn3(vec3(vOP.x * 9.0 + 5.0, vOP.y * 1.6 + uTime * 13.0, vOP.z * 9.0)) - 0.5) * 1.1);',
    more: 'float st = fn3(vec3(atan(vOP.z, vOP.x) * 2.0, vOP.y * 1.2 + uTime * 11.0, 2.0)); body += 0.35 * smoothstep(0.55, 0.8, st); tone = mix(tone, vec3(0.9, 0.97, 1.0), smoothstep(0.55, 0.8, st));',
  });
  const jet = new THREE.BufferGeometry();
  const [JN, JS] = [60, 24];
  jet.setAttribute('position', new THREE.BufferAttribute(new Float32Array((JN + 1) * (JS + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
  jet.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((JN + 1) * (JS + 1) * 3), 3));
  const ji: number[] = [];
  for (let i = 0; i < JN; i++) for (let j = 0; j < JS; j++) { const [p, q] = [i * (JS + 1) + j, (i + 1) * (JS + 1) + j]; ji.push(p, p + 1, q, q, p + 1, q + 1); }
  jet.setIndex(ji);
  jet.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  for (let i = 0; i <= JN; i++) for (let j = 0; j <= JS; j++) { const a = (2 * PI * j) / JS; jet.getAttribute('normal').setXYZ(i * (JS + 1) + j, Math.cos(a), 0, Math.sin(a)); }
  const jetMesh = kit.mesh(jet, jetMat, all, { cast: false });
  jetMesh.renderOrder = 5;
  /** Falling jet: gets thinner as it gets faster; its head and its tail fall freely. */
  const setJet = (from: number, to: number, t: number) => {
    const p = jet.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= JN; i++) {
      const y = from + ((to - from) * i) / JN;
      const fall = Math.max(0, NOZZLE - y);
      const r = 4.6 * (1 + fall / 42) ** -0.25 * (1 + 0.07 * Math.sin(y * 0.21 + t * 34) * Math.min(1, fall / 60));
      const [sx, sz] = [0.35 * Math.sin(y * 0.05 + t * 9), 0.3 * Math.cos(y * 0.06 + t * 8)];
      for (let j = 0; j <= JS; j++) { const a = (2 * PI * j) / JS; p.setXYZ(i * (JS + 1) + j, (r * Math.cos(a) + sx) * U, y * U, (r * Math.sin(a) + sz) * U); }
    }
    p.needsUpdate = true;
  };
  const splash = kit.fx(all, new Sparks(studio, { n: 240, at: [0, 0, 0], dir: [0, 1, 0], spread: 0.75, speed: [1.2, 4.2], g: 17, life: 0.5, width: 0.022, streak: 0.01, jitter: [0.2, 0.03, 0.2], window: [POUR[0] + 0.45, POUR[1] + 0.1], grain: '#c9e6f3', bright: 1.1, drag: 0.5 }, 95));
  // valve
  const valve = kit.group(all);
  kit.tool(mm(outline([[4.7, NOZZLE], [8, NOZZLE], [9.5, NOZZLE + 6, 1], [9.5, NOZZLE + 14], [21, NOZZLE + 22, 2], [21, NOZZLE + 60], [4.7, NOZZLE + 60]])), 'punch', valve, true);
  kit.tool(mm([[0, NOZZLE + 60], [34, NOZZLE + 60], [34, NOZZLE + 92], [0, NOZZLE + 92]]), 'blue', valve, true);
  const inValve = kit.mesh(turned(mm([[0, NOZZLE], [4.6, NOZZLE], [4.6, NOZZLE + 60], [0, NOZZLE + 60]]), { ...BACK, seg: 32 }), jetMat, valve, { cast: false });
  inValve.renderOrder = 5;
  // neighbours: empty ones wait, full ones leave
  [-3, -6, -9].forEach((x) => { const g = wholeBottle(kit, all, { water: FULL }); g.position.set(x, 0, -1.6); });
  [3, 6, 9].forEach((x) => { const g = wholeBottle(kit, all); g.position.set(x, 0, -1.6); });
  kit.mesh(merge([box(34, 0.3, 4.4, 0, -0.16, -1, 0.04)]), 'die2', root);
  kit.mesh(merge([box(34, 0.9, 3.4, 0, -0.8, -1, 0.05), ...[-9, 0, 9].map((x) => box(0.5, 3, 3, x, -2.6, -1.2, 0.05))]), 'frame', root);
  const drop = (s: number) => (NOZZLE - (6.5 * s + 14 * s * s) / U);
  return {
    spans: [[C.fill, C.cap]], root,
    rig: { at: [0, 3.2, 0], size: 7, floor: -4.2, dir: [-0.4, 0.8, 1.1], env: 0.95, key: 0.8 },
    update: (t) => {
      const { v, rate } = poured(Math.max(C.fill, t - 0.38));
      const has = v > 150;
      front.visible = top.visible = has;
      const calm = Math.exp(-1.6 * Math.max(0, t - POUR[1] - 0.38));
      const wave = (0.05 + 2.1 * Math.max(rate, t > POUR[1] ? calm : 0)) * (0.3 + 0.7 * lin(v, 0, 9e4));
      const y = drink.set(Math.max(v, 100), wave, 0, t * 0.8);
      flow.uRate.value = t > POUR[1] ? calm * 0.8 : rate;
      flow.uTop.value = y * U;
      flow.uDeep.value = 0.6 + 2.4 * lin(v, 0, 2.2e5);
      const head = Math.max(y, drop(Math.max(0, t - POUR[0] + 0.02)));
      const tail = t > POUR[1] ? Math.max(y, drop(t - POUR[1])) : NOZZLE;
      jetMesh.visible = t > POUR[0] - 0.02 && tail - head > 0.5;
      if (jetMesh.visible) setJet(tail, head, t);
      (splash.u.uO.value as THREE.Vector3).y = y * U + 0.03;
      splash.mesh.visible = y < -30;
      valve.position.y = 1.4 * (1 - ease(t, C.fill + 0.2, C.fill + 0.95) + ease(t, POUR[1] + 0.7, POUR[1] + 1.6));
      inValve.visible = t > POUR[0] - 0.1 && t < POUR[1] + 0.1;
    },
    labels: (t): FilmLabel[] => {
      const y = TALL + levelOf(Math.max(100, poured(Math.max(C.fill, t - 0.38)).v)) * U;
      if (t < C.fill + 0.6) return [];
      if (t < POUR[1] - 0.2) return [L('Filling valve', [0.5, TALL + (NOZZLE + 30) * U + valve.position.y, 0], 'r'), ...(t > POUR[0] + 0.6 && y < TALL - 2 ? [L('Free jet', [0.1, (y + TALL) / 2, 0.1], 'r')] : []), ...(t > POUR[0] + 2 ? [L('Air bubbles', [-0.25, y - 0.5, 0], 'l')] : [])];
      return t < C.cap - 0.2 ? [L('Free space', [0.1, TALL - 0.2, 0], 'r'), L('Water level', [-0.4, y, 0], 'l')] : [];
    },
  };
}

// ═════════════ cap and label ═════════════
function closer(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const all = kit.group(root);
  all.position.y = TALL;
  const spin = kit.group(all);
  wholeBottle(kit, spin, { water: FULL });
  const cap = kit.group(all);
  kit.mesh(capGeo(), capMat(kit), cap);
  // turning head with its jaws
  const head = kit.group(all);
  kit.tool(mm(outline([[15.3, 9], [22, 9, 1], [24, 24, 2], [24, 46, 2], [12, 52], [12, 130], [0, 130], [0, 24.5], [15.3, 24.5]])), 'bright', head, { from: PI * 0.62, to: PI * 2.38 }, { seg: 80 });
  // label: wound part on the bottle, free part to the drum
  const mat = labelMat(kit);
  const wound = kit.group(spin);
  const N = 40;
  const strips = Array.from({ length: N }, (_, i) => kit.mesh(labelGeo((2 * PI * i) / N, (2 * PI) / N, 1 - i / N, 1 - (i + 1) / N, 4), mat, wound));
  const drum = kit.group(root);
  const DR = 1.7;
  const DX = LABEL.r * U + DR + 0.012;
  drum.position.set(DX, 0, -0.25);
  const wheel = kit.group(drum);
  kit.mesh(merge([cyl(DR, (LABEL.y1 - LABEL.y0) * U + 0.3, 0, TALL + ((LABEL.y0 + LABEL.y1) / 2) * U, 0, 'y', 96), cyl(0.4, 7.6, 0, 3.2, 0, 'y', 32)]), studio.steel('#3a4046', { metal: 0.2, rough: 0.6, wear: 0.1, key: 'drum', after: 'float da = atan(vOP.z, vOP.x) * 6.0; diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.02, 0.09, abs(fract(da / 6.2831853) - 0.5)));' }), wheel);
  const carried = Array.from({ length: N }, (_, i) => {
    // the piece that touches the bottle at the same moment, on the drum
    const seg = ((2 * PI) / N) * LABEL.r * U / DR;
    const g = labelGeo(0, seg, 1 - i / N, 1 - (i + 1) / N, 3);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const k = (DR + 0.008) / (LABEL.r * U);
    for (let j = 0; j < p.count; j++) { p.setX(j, p.getX(j) * k); p.setZ(j, p.getZ(j) * k); n.setX(j, n.getX(j)); }
    const m = kit.mesh(g, mat, wheel);
    m.position.y = TALL;
    m.rotation.y = i * seg;
    return m;
  });
  kit.mesh(merge([box(34, 0.3, 4.4, 0, -0.16, -1, 0.04)]), 'die2', root);
  kit.mesh(merge([box(34, 0.9, 3.4, 0, -0.8, -1, 0.05), ...[-9, 0, 9].map((x) => box(0.5, 3, 3, x, -2.6, -1.2, 0.05))]), 'frame', root);
  const WAY = 1.05 * 2 * PI;
  return {
    spans: [[C.cap, C.done]], root,
    rig: { at: [0.4, 3.2, 0], size: 6.4, floor: -4.2, dir: [-0.5, 0.9, 1.1], env: 0.95, key: 0.8 },
    update: (t) => {
      const down = ease(t, ...CAP.down);
      const tight = ease(t, ...CAP.turn);
      const away = ease(t, ...CAP.up);
      const lift = (4.4 * (1 - tight) + 26 * (1 - down)) * U;
      cap.position.y = lift;
      cap.rotation.y = -2 * PI * 1.6 * tight; // clockwise seen from above
      head.position.y = lift + 3.4 * away;
      head.visible = away < 0.999;
      const w = WAY * ease(t, ...CAP.wrap);
      // the bottle turns at the drum; the label passes over where both touch
      spin.rotation.y = w;
      wheel.rotation.y = (-w * LABEL.r * U) / DR;
      const passed = (w / (2 * PI)) * N;
      strips.forEach((m, i) => { m.visible = i < passed; });
      carried.forEach((m, i) => { m.visible = i >= passed && t > CAP.up[0] - 1; });
      drum.position.x = DX + 5 * (1 - ease(t, CAP.up[0] + 0.3, CAP.wrap[0])) + 5 * ease(t, CAP.wrap[1] + 0.2, CAP.wrap[1] + 1.4);
    },
    labels: (t): FilmLabel[] => {
      if (t < C.cap + 0.5) return [];
      if (t < CAP.turn[1]) return [L('Turning head', [-0.6, TALL + 1.1 + head.position.y, 0.2], 'l'), L('Screw cap', [0.4, TALL + cap.position.y + 0.3, 0], 'r')];
      if (t < CAP.wrap[0]) return [L('Ring that breaks at opening', [0.4, TALL + 0.13, 0.1], 'r')];
      return t < CAP.wrap[1] + 0.3 ? [L('Label', [-0.5, TALL - 2.4, 0.7], 'l'), L('Drum', [DX + 1.2, TALL - 3, 1], 'r')] : [];
    },
  };
}

// ═════════════ the finished bottle ═════════════
function hero(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const mat = labelMat(kit);
  const full = labelGeo(0, 2 * PI, 1, 0, 128);
  const [cg, cm] = [capGeo(), capMat(kit)];
  const small = preformGeo();
  const pet = petMat(kit);
  const both = [1, -1].map((k) => {
    const g = kit.group(root);
    g.scale.y = k;
    const spin = kit.group(g);
    spin.position.y = TALL;
    wholeBottle(kit, spin, { water: FULL });
    kit.mesh(cg, cm, spin, { cast: k > 0 });
    kit.mesh(full, mat, spin, { cast: k > 0 });
    // preform beside it, standing on its thread
    const p = kit.group(g);
    p.position.set(2.1, PET.top * U, 0.2);
    p.rotation.z = PI;
    kit.mesh(small, pet, p, { cast: false }).renderOrder = 4;
    return { spin, p };
  });
  const ground = kit.mesh(flat(90, 90, [0, 1, 0], [0, 0, 0]), studio.steel('#0d1013', { metal: 0.2, rough: 0.3, wear: 0, bump: 0, transparent: true, key: 'polished', after: 'float gf = length(vOP.xz); alpha = 0.86 * (1.0 - smoothstep(8.0, 26.0, gf)); rough = 1.6 + 0.2 * fbm3(vOP * 1.5); diffuseColor.rgb *= 0.6 + 1.2 * exp(-gf * gf / 40.0);' }), root, { cast: false });
  ground.renderOrder = 1;
  return {
    spans: [[0, C.dry], [C.done, DURATION + 1]], root,
    rig: { at: [0.4, 2.8, 0], size: 6.4, floor: null, dir: [-0.7, 1, 0.8], env: 1.05, key: 0.85, rim: 1.1, back: 1.3 },
    update: (t) => {
      for (const { spin, p } of both) { spin.rotation.y = t < 20 ? -2.75 - 0.03 * t : -2.85 - 0.12 * (DURATION - t); p.visible = t < 20; }
    },
    labels: (t): FilmLabel[] => {
      if (t < C.dry) return t > 1.2 ? [L('Preform', [2.4, 1.5, 0.2], 'r'), L('Blown bottle', [-0.9, 2.2, 0], 'l')] : [];
      return t > C.done + 1.2 ? [L('Cap', [0.42, TALL + 0.4, 0], 'r'), L('Neck of the preform', [0.45, TALL - 0.02, 0], 'r'), L('Wall, 0.3 mm', [0.93, 1.1, 0], 'r'), L('Label', [-0.93, 3.4, 0], 'l')] : [];
    },
  };
}

export const finishing = (kit: Kit): FilmSet[] => [filler(kit), closer(kit), hero(kit)];
