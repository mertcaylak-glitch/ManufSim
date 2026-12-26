/** First half of the bolt film: wire drawing, the bolt former with its four dies, thread rolling. */
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { Sparks } from '../fx';
import { box, cyl, merge } from '../geo';
import { label as L, type FilmSet, type Kit, type Paint } from '../kit/set';
import { block, faceGeo, rectPts } from '../kit/block';
import type { P2 } from '../kit/path';
import { BACK, Billet, discs, plate, prism } from '../kit/solids';
import { ease, mix } from '../timing';
import type { FilmLabel } from '../types';
import type { Uniforms } from '../shading';
import { blankGeo, fibers, hexHead, line, piece, pinGeo, ringGeo, threadOpts, trimmedDiscs } from './geo';
import { C, cycle, INSIDE, machine, place, rolled, ROLL, STEP, T, U } from './script';
import { BLANK, BOLT, CONE_H, coneR, extruded, FOOT, FREE, HEAD_DROP, hexR, preformed, SLUG, TRIM_FACE, upset } from './shape';

const PI = Math.PI;
const HALF = { from: BACK.from, to: BACK.to };
// ═════════════ wire drawing ═════════════
function drawing(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const half = Math.tan((8 * PI) / 180);
  const reduce = (BOLT.rod - BOLT.r) / half;
  const X = 165; // half length of the wire on the picture (mm)
  const ratio = (BOLT.rod / BOLT.r) ** 2;
  // wire: runs along +x, cut open, marks move with the metal
  const pts: P2[] = [[BOLT.rod, -X], [BOLT.rod, -reduce], [BOLT.r, 0], [BOLT.r, X]];
  const st = discs(pts).map((q) => ({ ...q, m: q.m / (PI * BOLT.rod ** 2) }));
  const shift = st[2].m;
  const go: Uniforms = { uRun: { value: 0 } };
  const mark = 'float mk = abs(fract(vS.y / 20.0) - 0.5); float mw = fwidth(vS.y / 20.0); float ring = smoothstep(0.5 - 0.035 - mw, 0.5 - 0.02, mk);';
  const wire = kit.group(root);
  wire.rotation.z = -PI / 2;
  const b = new Billet(12, 64);
  b.set(st.map((q) => ({ ...q, m: q.m - shift })), U);
  const whole = new Billet(12, 64, { from: 0, to: 2 * PI });
  whole.set(st.map((q) => ({ ...q, m: q.m - shift })), U);
  const skin = kit.mesh(b.skin, studio.steel('#a3a8af', {
    metal: 1, rough: 0.36, wear: 0.1, bump: 0.03, key: 'wire', uniforms: go, vertexHead: 'attribute vec2 aS; varying vec2 vS;', vertexMain: 'vS = vec2(aS.x, aS.y - uRun);', fragmentHead: 'varying vec2 vS;',
    after: `${mark} float raw = smoothstep(-0.05, -0.42, vOP.y); float sc = fbm3(vec3(atan(vOP.z, vOP.x) * 2.0, vS.y * 0.35, 1.0)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.045, 0.045), vec3(0.16, 0.10, 0.075), sc), raw * 0.9); rough *= mix(0.62, 1.9, raw); diffuseColor.rgb *= 1.0 - 0.85 * ring;`,
  }), wire);
  const face = studio.steel('#dc6f22', {
    metal: 0.1, rough: 0.5, wear: 0, bump: 0, key: 'wire-cut', uniforms: go, side: THREE.DoubleSide, vertexHead: 'attribute vec2 aS; varying vec2 vS;', vertexMain: 'vS = vec2(aS.x, aS.y - uRun);', fragmentHead: 'varying vec2 vS;',
    after: `${mark} rough = 1.0; float fq = vS.x * 6.0; float fw = fwidth(fq); float ln = smoothstep(0.4 - fw, 0.47, abs(fract(fq) - 0.5)) * (1.0 - smoothstep(0.35, 0.9, fw)); diffuseColor.rgb *= (1.0 - 0.45 * ln) * (1.0 - 0.6 * ring); glowing += diffuseColor.rgb * 0.22;`,
  });
  const open = kit.mesh(b.cut, face, wire, { cast: false });
  const round = kit.mesh(whole.skin, skin.material as THREE.Material, wire);
  // die: carbide core in a steel case
  const die = kit.group(root);
  die.rotation.z = -PI / 2;
  const gap = 0.03;
  kit.tool(line([[11, -13, 1], [7.4, -7.5, 3], [BOLT.rod + gap, -reduce, 1], [BOLT.r + gap, 0], [BOLT.r + gap, 3.4, 1], [8.5, 10, 1], [15, 10], [15, -13]]), 'carbide', die, true);
  kit.tool(line([[15.05, -13], [15.05, 10], [11, 10], [11, 15, 1], [32, 15, 2], [32, -17, 2], [15.05, -17]]), 'die', die, true);
  // stand, box with drawing soap in front of the die
  kit.mesh(merge([box(3.4, 5.4, 0.9, -0.1, -2.2, -3.6, 0.08), box(3.4, 1.4, 3.4, -0.1, -4.1, -1.9, 0.08), box(9, 0.7, 5.4, -1.5, -5.1, -1.6, 0.08)]), 'blue', root);
  kit.mesh(merge([box(4.2, 0.16, 2.6, -4.2, -1.75, -1.35, 0.03), box(4.2, 2.6, 0.14, -4.2, -0.5, -2.6, 0.03), box(0.14, 2.6, 2.6, -6.3, -0.52, -1.35, 0.03), box(0.5, 3.2, 1.4, -4.2, -3.3, -1.4, 0.04)]), 'frame', root);
  const soap = kit.mesh(box(4, 1.68, 2.44, -4.2, -0.86, -1.27, 0.04), studio.steel('#d8cfa4', { metal: 0, rough: 0.95, wear: 0.2, bump: 0.5, key: 'soap', after: 'rough = 1.0; diffuseColor.rgb *= 0.75 + 0.4 * fbm3(vOP * 5.0);' }), root);
  soap.receiveShadow = true;
  // reel and drawing drum: the wire runs tangentially at their top
  const reels = [-1, 1].map((s) => {
    const R = s < 0 ? 4.6 : 5.2;
    const g = kit.group(root);
    g.position.set(s * 13.4, -R, -0.02);
    const spin = kit.group(g);
    const r = (s < 0 ? BOLT.rod : BOLT.r) * U;
    const rings: THREE.BufferGeometry[] = [];
    for (let layer = 0; layer < (s < 0 ? 3 : 1); layer++) for (let i = 0; i < 7; i++) rings.push(new THREE.TorusGeometry(R - layer * r * 1.8, r, 14, 96).translate(0, 0, -i * r * 2.06 - (layer % 2) * r));
    kit.mesh(merge(rings.map((q) => { q.deleteAttribute('uv'); return q; })), s < 0 ? studio.steel('#3a302c', { metal: 0.7, rough: 0.62, wear: 0.5, bump: 0.12, key: 'rod' }) : piece(kit), spin);
    const core = s < 0 ? R - 3.1 : R - r;
    const disc = (z: number) => { const c = new THREE.Shape(); c.absarc(0, 0, R + (s < 0 ? -0.9 : 0.55), 0, 2 * PI, false); for (let k = 0; k < 6; k++) { const h = new THREE.Path(); h.absarc(R * 0.52 * Math.cos((k * PI) / 3), R * 0.52 * Math.sin((k * PI) / 3), 0.72, 0, 2 * PI, true); c.holes.push(h); } return prism(c, z - 0.12, z + 0.12, 48); };
    kit.mesh(merge([cyl(core, 7.6, 0, 0, -3.3, 'z', 64), cyl(0.6, 10, 0, 0, -4, 'z', 32)]), s < 0 ? 'frame' : 'die', spin);
    kit.mesh(merge(s < 0 ? [disc(-7.4)] : [disc(0.75), disc(-7.4)]), s < 0 ? 'blue' : 'die2', spin);
    kit.mesh(merge([box(2, 7.2, 1, 0, -2.4, -8.6, 0.1), box(5, 0.6, 3, 0, R - 11.1, -8, 0.08)]), 'blue', g);
    return { spin, R, s };
  });
  kit.fx(root, new Sparks(studio, { n: 60, at: [-2, 0, -0.2], dir: [0.4, 0.2, 0.2], spread: 0.9, speed: [0.3, 1.4], g: 5, life: 0.8, width: 0.016, streak: 0.01, jitter: [0.5, 0.45, 0.2], window: [C.draw, C.cut], grain: '#d8cfa4', bright: 1 }, 17));
  const V = 15; // mm/s before the die
  return {
    spans: [[C.draw, C.cut]], root,
    rig: (t) => (t < T.die ? { at: [0, -1.5, 0], size: 19, floor: -10.6, dir: [-0.4, 1, 0.8], env: 0.95 } : { at: [0, 0, 0], size: 6, floor: -5.4, dir: [-0.4, 0.9, 1], env: 0.95, key: 0.85 }),
    update: (t) => {
      const run = V * (t - C.draw) * (t < T.die ? 2.4 : 1) + (t < T.die ? 0 : V * (T.die - C.draw) * 1.4);
      go.uRun.value = run;
      round.visible = t < T.die;
      skin.visible = open.visible = !round.visible;
      reels.forEach(({ spin, R, s }) => { spin.rotation.z = -((s < 0 ? 1 : ratio) * run * U) / R; });
    },
    labels: (t): FilmLabel[] => {
      if (t < T.die - 0.2) return t < C.draw + 0.4 ? [] : [L('Wire rod', [-13.4, -0.2, 0.3], 'l'), L('Drawing soap', [-4.6, -0.1, -0.6], 'l'), L('Drawing die', [0, 2.6, 0], 'r'), L('Drum pulls the wire', [13.4, -0.6, 1], 'r')];
      return [L('Carbide core', [0.2, 1.1, 0], 'r'), L('Steel case', [0.2, -2.3, 0], 'r'), L('11 mm', [-1.6, 0.1, 0], 'l'), L('9.85 mm', [1.5, -0.1, 0], 'r')];
    },
  };
}

// ═════════════ bolt former ═════════════
/** Height of a station on the picture. */
const Y = (n: number) => -n * STEP * U;
function former(kit: Kit): FilmSet {
  const root = kit.group();
  const station = (n: number, parent: THREE.Object3D = root) => { const g = kit.group(parent); g.position.y = Y(n); g.rotation.z = PI / 2; return g; };
  // ── dies ──
  const [R0, R1] = [BOLT.r + 0.05, BLANK + 0.05];
  const cone = (at: number): [number, number][] => [[R0, at], [R1, at - (R0 - R1) / Math.tan(PI / 9)]];
  const bore = (top: number): [number, number][] => [[R0, 0], ...cone(top - BOLT.shank), [R1, top - BOLT.L + BLANK - BOLT.tip], [BOLT.tip + 0.05, top - BOLT.L], [BOLT.tip + 0.05, -66]];
  const DIE = 17;
  const dies = station(0);
  kit.tool(line([[R0 + 0.03, 0], [R0 + 0.03, -66], [DIE, -66], [DIE, 0, 0.8]]), 'carbide', dies, true);
  for (const n of [1, 2, 3, 4]) kit.tool(line([...bore(n === 4 ? BOLT.L + FOOT.trim : 0), [DIE, -66], [DIE, 0, 0.8]]), 'carbide', station(n), true);
  const [top, low] = [3.2, Y(4) - 3.2];
  // the rooms are open towards the ram: the outline of the block runs around them
  const outer: P2[] = [[0, low]];
  for (const n of [4, 3, 2, 1, 0]) { const a = DIE * U + 0.005; const b = n ? 0.37 : 0.53; const y = Y(n); outer.push([0, y - a], [6.62, y - a], [6.62, y - b], [8.6, y - b], [8.6, y + b], [6.62, y + b], [6.62, y + a], [0, y + a]); }
  outer.push([0, top], [8.6, top], [8.6, low]);
  block(kit, outer, [], 3.4, 'die', root);
  // pins that push the pieces out
  const pins = [1, 2, 3, 4].map((n) => { const g = station(n); kit.tool(line([[0, 0], [BOLT.tip, 0], [BOLT.tip, -110], [0, -110]]), 'punch', g, true); return g; });
  // ── ram with its punches ──
  const ram = kit.group(root);
  const D = 104;
  const punch = (n: number, pts: Parameters<typeof line>[0], paint: Paint = 'punch') => { const g = station(n, ram); kit.tool(line(pts), paint, g, true); return g; };
  punch(1, [[0, FREE], [R0, FREE], [R0, 0.1], [14, 0.1, 1], [14, 46], [18, 50], [18, D], [0, D]]);
  punch(2, [[0, CONE_H], [coneR(CONE_H) + 0.05, CONE_H], [coneR(0.4) + 0.05, 0.4, 0.3], [15, 0.4, 1], [15, 46], [18, 50], [18, D], [0, D]]);
  punch(3, [[0, BOLT.k], [BOLT.top, BOLT.k], [BOLT.round + 0.04, BOLT.k - HEAD_DROP], [BOLT.round + 0.04, 0.4], [16, 0.4, 1], [16, 46], [18, 50], [18, D], [0, D]]);
  // hollow hexagonal tool
  const trimmer = station(4, ram);
  const hexTool = (r: number) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r * U, 0, PI, false);
    for (let i = 60; i >= 0; i--) { const a = (PI * i) / 60; s.lineTo((hexR(a) + 0.02) * U * Math.cos(a), (hexR(a) + 0.02) * U * Math.sin(a)); }
    s.closePath();
    return s;
  };
  kit.mesh(merge([plate(hexTool(14.5), TRIM_FACE * U, 5, 0, 60), plate(hexTool(18), 5, D * U, 0, 60)]), 'punch', trimmer);
  for (const k of [-1, 1]) kit.mesh(faceGeo(([[8.02, TRIM_FACE], [14.5, TRIM_FACE], [14.5, 50], [18, 50], [18, D], [8.02, D]] as const).map(([r, y]) => [k * r * U, y * U] as const)), kit.face('punch'), trimmer, { cast: false }).position.z = 0.004;
  const ramBlock = kit.group(ram);
  block(kit, rectPts(-D * U - 7, -D * U + 0.02, Y(4) - 2.6, Y(1) + 2.6), [], 3, 'die2', ramBlock);
  // ── wire, knife, stop ──
  const steel = piece(kit);
  const cut = fibers(kit);
  const solid = (g: THREE.Object3D, max: number) => { const q = new Billet(max, 48); kit.mesh(q.skin, steel, g); kit.mesh(q.cut, cut, g, { cast: false }); return q; };
  const wire = station(0);
  const wireB = solid(wire, 4);
  wireB.set(discs([[BOLT.r, -130], [BOLT.r, 0]]), U);
  kit.mesh(cyl(BOLT.r * U, 14, 16 - 0.01, 0, 0, 'x', 48), steel, root).position.y = 0;
  const knife = kit.group(root);
  const notch = new THREE.Shape();
  notch.moveTo(0, BOLT.r * U); notch.lineTo(0, 3.4); notch.lineTo(1.5, 3.4); notch.lineTo(1.5, 0);
  notch.lineTo(BOLT.r * U, 0); notch.absarc(0, 0, BOLT.r * U, 0, PI / 2, false);
  kit.mesh(new THREE.ExtrudeGeometry(notch, { depth: 1.4, bevelEnabled: false, curveSegments: 24 }).rotateY(PI / 2).translate(-1.5, 0, 0), 'bright', knife);
  kit.mesh(faceGeo(rectPts(-1.5, -0.1, BOLT.r * U, 3.4)), kit.face('bright'), knife, { cast: false }).position.z = 0.003;
  const holder = kit.group(root);
  kit.mesh(merge([box(0.7, 0.4, 1.3, -0.95, -BOLT.r * U - 0.2, -0.6, 0.05), box(0.7, 1.6, 0.3, -0.95, 0.2, -1.35, 0.05)]), 'yellow', holder);
  const stop = station(0);
  kit.tool(line([[0, SLUG + 1.05], [7, SLUG + 1.05, 0.6], [7, SLUG + 9], [3.4, SLUG + 12], [3.4, SLUG + 60], [0, SLUG + 60]]), 'die2', stop, true);
  // ── fingers ──
  const fingers = [1, 2, 3].map(() => {
    const g = kit.group(root);
    kit.mesh(merge([-1, 1].flatMap((s) => [box(0.8, 0.34, 3.4, 0, s * 0.72, -1.64, 0.06), box(0.8, 0.2, 0.7, 0, s * 0.6, -0.1, 0.04)]).concat([box(0.8, 1.9, 0.4, 0, 0, -3.5, 0.06)])), 'yellow', g);
    return g;
  });
  const bar = kit.mesh(box(0.8, 14, 0.4, 0, 0, 0, 0.06), 'yellow', root);
  // ── pieces ──
  const p1 = station(1); const b1 = solid(p1, 12);
  const p2 = station(2); const b2 = solid(p2, 64);
  const p3 = station(3); const b3 = solid(p3, 64);
  const p4 = station(4);
  const round = kit.group(p4);
  const rb = solid(round, 64);
  rb.set(upset(BOLT.k), U);
  const blank = blankGeo(HALF, 48);
  const hexCut = new Billet(24, 4);
  hexCut.set(trimmedDiscs(), U);
  const bolt = (parent: THREE.Object3D) => { const g = kit.group(parent); kit.mesh(blank, steel, g); kit.mesh(hexCut.cut, cut, g, { cast: false }); return g; };
  const hexes = [bolt(p4), bolt(p4), bolt(p4)];
  const ring = kit.group(p4);
  kit.mesh(ringGeo(HALF), steel, ring);
  for (const k of [-1, 1]) kit.mesh(faceGeo(([[8, 0], [BOLT.round, 0], [BOLT.round, BOLT.k - HEAD_DROP], [8, BOLT.k - (8 - BOLT.top) * Math.tan(PI / 6)]] as const).map(([r, y]) => [k * r * U, y * U] as const)), cut, ring, { cast: false });
  // ── surroundings: housing behind the ram, bed, belt with finished blanks ──
  const FLOOR = -24.5;
  kit.mesh(merge([box(12, 24, 9, -30.5, -9, -3.4, 0.3), box(34, 1.4, 8, -8, -22.4, -3.6, 0.12), box(3.4, 26, 1.2, 9.6, -9.4, -4.4, 0.1), box(34, 1.2, 1.4, -8, 4.6, -4.6, 0.12)]), 'blue', root);
  kit.mesh(merge([box(30, 0.3, 0.6, -9, Y(0) - 0.4, -4.6, 0.05), box(30, 0.3, 0.6, -9, Y(4) - 1, -4.6, 0.05)]), 'frame', root);
  const belt = kit.group(root);
  kit.mesh(merge([box(40, 0.24, 3.4, -10, -20.9, 3.4, 0.05), cyl(0.34, 3.4, 10, -21, 3.4, 'z', 32)]), 'rubber', belt);
  kit.mesh(merge([-24, -14, -4, 6].map((x) => box(0.4, 3.4, 3, x, -22.7, 3.4, 0.04))), 'frame', belt);
  const lying = merge([blankGeo(undefined, 32)]);
  const done = Array.from({ length: 11 }, () => { const m = kit.mesh(lying, steel, belt); m.rotation.set(0, 0, PI / 2); return m; });
  const oil = kit.fx(root, new Sparks(kit.studio, { n: 120, at: [-0.6, Y(2) + 2.4, -0.5], dir: [0, -1, 0], spread: 0.16, speed: [1.5, 4], g: 22, life: 0.6, width: 0.02, streak: 0.014, jitter: [0.5, 0.1, 0.4], window: [C.extrude + 1, C.trim + 3], grain: '#7a5a1c', bright: 0.9 }, 23));
  const KEY = ['', '', '', ''];
  const only = (i: number, key: string, set: () => void) => { if (KEY[i] !== key) { KEY[i] = key; set(); } };
  const state = (t: number) => { const { n, u } = cycle(t); return { n, u, m: machine(u) }; };
  return {
    spans: [[C.cut, C.thread]], root,
    rig: (t) => {
      if (t >= T.run) return { at: [-6, -9, 0], size: 22, floor: FLOOR, dir: [-0.35, 0.8, 1], env: 0.95, key: 0.95 };
      const y = -4.4 * clamp((t - C.cut - 3.5) / 6, 0, 4);
      return { at: [-1, y, 0], size: t < C.cut + 4 ? 9 : 6.5, floor: null, dir: [-0.35, 0.75, 1.1], env: 0.9, key: 0.85 };
    },
    update: (t) => {
      const { u, m } = state(t);
      ram.position.x = -m.ram * U;
      const carried = STEP * U * (1 - m.carry);
      // pieces
      const q1 = place(1, m, u);
      const top1 = u > 0.63 ? FREE : Math.min(q1.tool, q1.foot + SLUG);
      only(0, top1.toFixed(3), () => b1.set(extruded(top1), U));
      p1.position.set(u > 0.63 ? -(q1.foot + BOLT.L) * U : 0, Y(1) + carried, 0);
      const q2 = place(2, m, u);
      const h2 = u > 0.63 ? CONE_H : clamp(q2.tool, CONE_H, FREE);
      only(1, h2.toFixed(3), () => b2.set(preformed(h2), U));
      p2.position.set(-(q2.foot + BOLT.L) * U, Y(2) + carried, 0);
      const q3 = place(3, m, u);
      const h3 = u > 0.63 ? BOLT.k : clamp(q3.tool, BOLT.k, CONE_H);
      only(2, h3.toFixed(3), () => b3.set(upset(h3), U));
      p3.position.set(-(q3.foot + BOLT.L) * U, Y(3) + carried, 0);
      // trimming: the ring is pushed off by the face of the tool
      const q4 = place(4, m, u);
      const head = q4.foot + BOLT.L + BOLT.k;
      const cutting = q4.tool < head - 0.01 || u > 0.5;
      round.visible = !cutting;
      round.position.set(0, (q4.foot + BOLT.L) * U, 0);
      p4.position.y = Y(4) + carried;
      ring.visible = cutting && u < 0.99;
      const free = u > 0.7 ? (u - 0.7) * (t > T.run + 1 ? 1.05 : 6) : 0;
      const lip = (u > 0.63 ? TRIM_FACE : q4.tool) - BOLT.k;
      ring.position.set(-24 * free * free, lip * U + 0.5 * free, 0);
      ring.rotation.z = -1.4 * free;
      hexes[0].visible = cutting;
      hexes[0].position.y = q4.foot * U;
      // blanks already in the hollow tool are pushed on by the next one
      let y = Math.max(q4.tool + INSIDE, cutting ? head + 0.3 : 0);
      for (const h of [hexes[1], hexes[2]]) { h.position.y = y * U; h.visible = y < q4.tool + D - 58; y += BOLT.L + BOLT.k + 0.3; }
      if (m.carry < 1) { hexes[1].position.y = (q4.tool + INSIDE) * U; }
      pins.forEach((g, i) => { const f = [q1, q2, q3, q4][i].foot; const hold = i === 3 ? FOOT.trim : FOOT.in; g.position.x = -(u > 0.63 ? (i === 3 ? mix(Math.min(f, 13), hold, ease(u, 0.76, 0.9)) : f) : u < 0.1 ? mix(FOOT.out, hold, ease(u, 0, 0.1)) * Number(i < 3) + hold * Number(i === 3) : hold) * U; });
      // wire and knife
      wire.position.x = -(1 + SLUG * m.feed) * U;
      knife.position.y = Y(m.knife);
      holder.position.set(0, Y(m.knife), -2.2 * (ease(u, 0.2, 0.28) - ease(u, 0.86, 0.96)));
      const f = u < 0.33 ? m.carry : 1 - ease(u, 0.38, 0.66);
      fingers.forEach((g, i) => g.position.set(-2.6, Y(i + 1 + f), -2.4 * (1 - m.grip)));
      bar.position.set(-2.6, Y(2 + f), -3.75 - 2.4 * (1 - m.grip));
      oil.mesh.visible = t < T.run;
      belt.visible = t > T.run - 3;
      done.forEach((b, i) => { const s = (((t - T.run) / 1.05 + i) % 11 + 11) % 11; b.position.set(-24 + s * 3.1 + 2.8, -20.3, 3.4 + 0.5 * Math.sin(i * 2.4)); b.rotation.y = 0.5 * Math.sin(i * 1.7); });
    },
    labels: (t): FilmLabel[] => {
      const { n, u, m } = state(t);
      const x = -m.ram * U;
      if (n < 0) return [L('Wire', [4, 0, 0], 'r'), L('Stop', [-(SLUG + 5) * U, 0.3, 0], 'l'), L('Knife', [-0.8, 1.6, 0], 'l')];
      if (t >= T.run) return t < C.thread - 0.2 && t > T.run + 0.4 ? [L('Ram with the punches', [x - 12, Y(2.5), 0], 'l'), L('Dies', [3.4, Y(2), 0], 'r'), L('Wire', [12, 0, 0.4], 'r')] : [];
      if (n === 0) return u < 0.25 ? [L('Wire', [4, 0, 0], 'r'), L('Knife', [-0.8, Y(m.knife) + 1.6, 0], 'l'), L('Piece for one bolt', [-5, Y(m.carry), 0], 'l')] : [L('First die', [2, Y(1) - 1.2, 0], 'r')];
      if (n === 1) return u > 0.3 && u < 0.68 ? [L('Punch', [x - 3.4, Y(1) + 0.9, 0], 'l'), L('Narrow bore', [3.6, Y(1) + 0.46, 0], 'r'), L('Die', [2, Y(1) - 1.2, 0], 'r')] : u > 0.72 ? [L('Fingers', [-2.6, Y(1) + 0.9, -0.2], 'l')] : [];
      if (n === 2) return u > 0.3 && u < 0.68 ? [L('Cone punch', [x - 2.8, Y(2) + 1, 0], 'l'), L('Fibers', [-0.6, Y(2) + 0.1, 0], 'r')] : [];
      if (n === 3) return u > 0.3 && u < 0.68 ? [L('Heading punch', [x - 2.2, Y(3) + 1.2, 0], 'l'), L('Fibers', [-0.3, Y(3) + 0.5, 0], 'r')] : [];
      if (u > 0.3 && u < 0.71) return [L('Hollow tool', [x - 3, Y(4) + 1.1, 0], 'l'), L('Ring (scrap)', [ring.position.x - 0.3 - lipX(ring), Y(4) + 0.88, 0], 'r'), L('Hexagon', [-hexes[0].position.y - 5.3, Y(4) - 0.3, 0], 'l')];
      return u > 0.74 && u < 0.86 ? [L('Finished blank', [-hexes[0].position.y - 3, Y(4), 0], 'l')] : [];
    },
  };
}
const lipX = (g: THREE.Object3D) => g.position.y;

// ═════════════ thread rolling ═════════════
function roller(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const FOOT_Y = -1.4;
  const depth = { value: 0 };
  // the bolt stays in the middle of the picture; both dies move past it
  const bolt = kit.group(root);
  const spin = kit.group(bolt);
  const mat = studio.steel('#a3a8af', { metal: 1, rough: 0.32, wear: 0.1, key: 'thread', ...threadOpts(depth) });
  kit.mesh(pinGeo({}, 128), mat, spin);
  // a line of paint on the head shows that it turns
  kit.mesh(hexHead().translate(0, BOLT.L * U, 0), studio.steel('#a3a8af', { metal: 1, rough: 0.33, wear: 0.14, bump: 0.02, key: 'head-mark', after: 'if (on.y > 0.9 && abs(vOP.x) < 0.07 && vOP.z > 0.1) { diffuseColor.rgb = vec3(0.75, 0.12, 0.06); rough = 1.8; }' }), spin);
  // dies: teeth fit the thread exactly and run at its lead angle
  const [y0, y1, back] = [-1.62, 1.32, 2.4];
  const DEEP = 9;
  const P = BOLT.pitch * U;
  const Rm = BLANK * U;
  const dieGeo = (() => {
    const n = 300;
    const [pos, nor, a, idx]: [number[], number[], number[], number[]] = [[], [], [], []];
    for (let i = 0; i <= n; i++) {
      const y = y0 + ((y1 - y0) * i) / n;
      // working face (2 columns along z), cut face (surface and back)
      for (const [x, z, tooth, nx, nz] of [[0, -DEEP, 1, -1, 0], [0, 0, 1, -1, 0], [0, 0, 1, 0, 1], [back, 0, 0, 0, 1]] as const) { pos.push(x, y, z); nor.push(nx, 0, nz); a.push(tooth); }
      if (i) { const [p, q] = [(i - 1) * 4, i * 4]; for (const c of [0, 2]) idx.push(p + c, q + c, p + c + 1, q + c, q + c + 1, p + c + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aW', new THREE.Float32BufferAttribute(a, 1));
    g.setIndex(idx);
    return g;
  })();
  const top = kit.group(root);
  const dies = [0, 1].map((left) => {
    const u = { uTurn: { value: 0 } } as Uniforms;
    const k = left ? -1 : 1;
    const g = kit.group(root);
    const f = (x: number) => x.toFixed(5);
    const teeth = `float ridge(float p) { float d = abs(fract(p) - 0.5); float h = 1.0 - clamp((d - 0.0625) / 0.3125, 0.0, 1.0); return h < 0.22 ? h * h / 0.44 + 0.5 * h : h; }
      float tooth(float y, float z) { return ${f(BOLT.root * U)} + ${f((BOLT.r - BOLT.root) * U)} * ridge((y - ${f(FOOT_Y)}) / ${f(P)} + ${left ? '0.5' : '0.0'} + uTurn ${left ? '-' : '+'} z / ${f(2 * PI * Rm)}); }`;
    const mirrored = left ? dieGeo.clone().applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)) : dieGeo;
    if (left) { const ix = mirrored.index!; for (let i = 0; i < ix.count; i += 3) { const q = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, q); } }
    kit.mesh(mirrored, studio.steel('#8f9298', {
      metal: 0.9, rough: 0.34, wear: 0.1, bump: 0, key: `teeth${left}`, uniforms: u, side: THREE.DoubleSide,
      vertexHead: `attribute float aW; ${teeth}`, vertexMain: `if (aW > 0.5) transformed.x = ${f(k)} * tooth(position.y, position.z); vOP = transformed;`, fragmentHead: teeth,
      after: `if (on.z > 0.5) { shine = 0.0; rough = 2.0; float ht = (vOP.x + vOP.y) * 5.0; float hd = abs(fract(ht) - 0.5); float hw = fwidth(ht); diffuseColor.rgb = vec3(0.40, 0.27, 0.10) * (1.0 - 0.3 * smoothstep(0.42 - hw, 0.42 + hw, hd)); }`,
      bend: `if (on.z < 0.5) { float e = 0.003; float sy = (tooth(vOP.y + e, vOP.z) - tooth(vOP.y - e, vOP.z)) / (2.0 * e) * (1.0 - smoothstep(0.03, 0.09, fwidth(vOP.y))); bent = normalize(vec3(${left ? '1.0' : '-1.0'}, sy, 0.0)); }`,
    }), g);
    kit.mesh(merge([box(back - 0.5, 0.02, DEEP, k * (0.5 + (back - 0.5) / 2), y1, -DEEP / 2, 0.005)]), 'bright', g);
    kit.mesh(merge([box(2.6, 3.7, DEEP, k * (back + 1.3), -0.4, -DEEP / 2 - 0.004, 0.02), box(back + 2.2, 0.8, DEEP, k * (0.7 + (back + 2.2) / 2), y0 - 0.42, -DEEP / 2 - 0.004, 0.02)]), left ? 'die' : 'die2', g);
    kit.mesh(faceGeo(rectPts(Math.min(k * back, k * (back + 2.6)), Math.max(k * back, k * (back + 2.6)), y0, 1.45)), kit.face(left ? 'die' : 'die2'), g, { cast: false }).position.z = 0.003;
    // screws on top travel with the die
    const screws = Array.from({ length: 7 }, () => kit.mesh(merge([cyl(0.3, 0.24, 0, 0, 0, 'y', 24)]), 'dark', g));
    return { g, u, k, screws, left };
  });
  // pusher that sets the blank between the dies
  kit.mesh(merge([cyl(0.34, 5, 0, 7.15, 0, 'y', 32), cyl(0.62, 0.3, 0, 4.8, 0, 'y', 32)]), 'bright', top);
  kit.fx(root, new Sparks(studio, { n: 150, at: [0, 1.5, -0.3], dir: [0, -1, 0.4], spread: 0.4, speed: [0.6, 2.6], g: 22, life: 0.6, width: 0.016, streak: 0.012, jitter: [0.5, 0.2, 0.4], window: [ROLL.run[0], ROLL.run[1]], grain: '#8a6a24', bright: 0.9 }, 29));
  const OUT: [number, number] = [ROLL.run[1] + 0.35, ROLL.run[1] + 1.2];
  return {
    spans: [[C.thread, C.heat]], root,
    rig: { at: [0, 0, 0], size: 5.4, floor: null, dir: [-0.4, 0.9, 1.1], env: 0.95, key: 0.85, rim: 1.2 },
    update: (t) => {
      const { turn, depth: d } = rolled(t);
      depth.value = d;
      const enter = ease(t, ROLL.in[0], ROLL.in[1]);
      const out = ease(t, ...OUT);
      const fall = Math.max(0, t - OUT[1]);
      bolt.position.set(0, FOOT_Y + 5.2 * (1 - enter) - 12 * fall * fall, 2.4 * out);
      bolt.rotation.x = 0.5 * fall;
      spin.rotation.y = 2 * PI * turn;
      top.position.y = FOOT_Y + 1.4 + 5.2 * (1 - enter) + 4.4 * ease(t, ROLL.in[1] + 0.05, ROLL.in[1] + 0.8) - 1.4;
      // tips of the teeth lie on the bottom of the thread that exists so far
      const bottom = Math.sqrt(BLANK ** 2 + d * (BOLT.root ** 2 - BLANK ** 2));
      const open = 0.25 * (1 - ease(t, ROLL.in[1], ROLL.run[0] + 0.1)) + 0.7 * ease(t, ROLL.run[1] + 0.05, ROLL.run[1] + 0.4);
      dies.forEach(({ g, u, k, screws, left }) => {
        g.position.x = k * ((bottom - BOLT.root) * U + open);
        u.uTurn.value = turn;
        const way = (left ? 1 : -1) * 2 * PI * Rm * turn;
        screws.forEach((s, i) => { const z = ((((i * 1.5 + way) % 10.5) + 10.5) % 10.5) - 10.5 + 0.9; s.position.set(k * 1.6, y1 + 0.12, z); s.visible = z < -0.31 && z > -DEEP + 0.3; });
      });
    },
    labels: (t): FilmLabel[] => {
      if (t < ROLL.in[1] || t > ROLL.run[1] + 0.1) return t > ROLL.run[1] + 0.5 && t < OUT[1] ? [L('Rolled thread', [0.4, FOOT_Y + 1, bolt.position.z], 'r')] : [];
      const d = rolled(t).depth;
      return [L('Moving die', [-1.7, -0.6, 0], 'l'), L('Fixed die', [1.7, -0.6, 0], 'r'), ...(d > 0.35 ? [L('Metal rises', [-0.49, 0.42, 0.05], 'l'), L('Tooth presses in', [0.43, 0.1, 0.02], 'r')] : [])];
    },
  };
}

export const forming = (kit: Kit): FilmSet[] => [drawing(kit), former(kit), roller(kit)];
