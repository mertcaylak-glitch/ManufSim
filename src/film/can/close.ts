/** Last part of the can film: end and tab, filling, double seam, the finished can. */
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { Puffs, Sparks } from '../fx';
import { box, cyl, flat, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { blend, layer, outline, resample, type P2, type Station } from '../kit/path';
import { Liquid, type Room } from '../kit/liquid';
import { BACK, plate, Sheet } from '../kit/solids';
import { ease, lin, mix, pulse } from '../timing';
import type { FilmLabel } from '../types';
import type { Uniforms } from '../shading';
import { byHeight, canSkin } from './art';
import { mm } from './form';
import { C, DURATION, T, U } from './script';
import { bodyEdge, endEdge, endPath, PANEL, PANEL_Z, panelCenter, R_BODY, SEAM, shellPath, T_BODY, T_END } from './seam';
import { CAN, canBody, levelOf, ROOM } from './shape';

const PI = Math.PI;
const steady = (t: number) => (): number => t;
/** Sheet laid with its middle on the path. */
const middle = (path: readonly P2[], t: number): Station[] => layer(path, steady(t), 1e9).map((q) => ({ ...q, r: q.r - (q.nr * t) / 2, y: q.y - (q.ny * t) / 2 }));

// ───────────── end with score line and tab ─────────────
/** Height map of the panel (mm): recess, score line, second score line; opening towards +z. */
const PANEL_GLSL = /* glsl */ `
float ell(vec2 p, vec2 r) { float k0 = length(p / r); float k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-4); }
float egg(vec2 p) { p.y = -p.y; float h = 13.5; float r1 = 9.3; float r2 = 11.4; p.y += 9.4; p.y = p.y - 0.0; p.x = abs(p.x); vec2 q = vec2(p.x, -(p.y - h) + 0.0); q = vec2(p.x, p.y);
  q.y = 13.5 - q.y; float b = (r2 - r1) / h; float a = sqrt(1.0 - b * b); float k = dot(q, vec2(-b, a)); if (k < 0.0) return length(q) - r2; if (k > a * h) return length(q - vec2(0.0, h)) - r1; return dot(q, vec2(a, b)) - r2; }
float score(vec2 p) { float d = ell(p - vec2(0.0, 10.3), vec2(10.0, 8.2)); float hinge = smoothstep(0.35, 0.6, length(p - vec2(-8.2, 5.0)) - 2.6); return exp(-d * d / 0.055) * hinge; }
float relief2(vec2 p, float bead, float cut) {
  float e = egg(p);
  float d2 = ell(p - vec2(0.0, 10.3), vec2(8.7, 6.9));
  return -0.75 * bead * smoothstep(0.55, -0.55, e) - 0.42 * cut * score(p) + 0.16 * cut * exp(-d2 * d2 / 0.3) * smoothstep(-2.0, 1.0, p.y - 4.0);
}`;
interface EndUniforms extends Uniforms { uBead: { value: number }; uCutLine: { value: number } }
const endMat = (kit: Kit, bead = 1, cut = 1) => {
  const u: EndUniforms = { uBead: { value: bead }, uCutLine: { value: cut } };
  const mat = kit.alu('end', {
    rough: 0.3, uniforms: u, fragmentHead: PANEL_GLSL,
    after: `vec2 ep = vOP.xz * ${(1 / U).toFixed(3)}; rough = 1.0 + 0.25 * (fn3(vec3(vOP.x * 40.0, 1.0, vOP.z * 3.0)) - 0.5); if (on.y > 0.8 && dot(ep, ep) < 410.0) diffuseColor.rgb *= 1.0 - 0.88 * uCutLine * score(ep);`,
    bend: `vec2 eq = vOP.xz * ${(1 / U).toFixed(3)}; if (on.y > 0.8 && dot(eq, eq) < 410.0) { float h0 = relief2(eq, uBead, uCutLine); vec2 gr = vec2(relief2(eq + vec2(0.12, 0.0), uBead, uCutLine) - h0, relief2(eq + vec2(0.0, 0.12), uBead, uCutLine) - h0) / 0.12; bent = normalize(on - vec3(gr.x, 0.0, gr.y) * 0.9); }`,
  });
  return { mat, u };
};
/** Tab: rim with finger hole, island around the rivet; nose towards +z, real size. */
function tabGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const [r1, r2, h] = [7.8, 6.7, 10.4]; // nose, tail, distance of their centres; in the drawing plane y = −z
  const a = Math.asin((r1 - r2) / h);
  s.absarc(0, 0, r1 * U, PI - a, 2 * PI + a, false);
  s.absarc(0, h * U, r2 * U, a, PI - a, false);
  s.closePath();
  const finger = new THREE.Path();
  finger.absellipse(0, 10.9 * U, 4.5 * U, 4 * U, 0, 2 * PI, true);
  const ring = new THREE.Path();
  ring.absarc(0, 0.2 * U, 4.7 * U, 0, 2 * PI, true);
  s.holes.push(finger, ring);
  const island = new THREE.Shape();
  island.absarc(0, 0.2 * U, 4.75 * U, 0, 2 * PI, false);
  const eye = new THREE.Path();
  eye.absarc(0, 0, 1.95 * U, 0, 2 * PI, true);
  island.holes.push(eye);
  return merge([plate(s, 0.35 * U, 1.85 * U, 0.6 * U, 40), plate(island, 0.45 * U, 1.2 * U, 0.05 * U, 40)]);
}
const tabMat = (kit: Kit, cut = false) => kit.alu(cut ? 'tab-cut' : 'tab', { rough: 0.24, side: cut ? THREE.DoubleSide : THREE.FrontSide, ...(cut ? { cut: 'edge = -vOP.z;' } : {}) });
/** Finished or half finished end as a sheet of revolution. */
const endSheet = (path: readonly P2[]) => layer(path, steady(T_END), 1e9);

// ═════════════ end: pressing ═════════════
function shellPress(kit: Kit): FilmSet {
  const root = kit.group();
  const X = 4;
  const closed = shellPath(0);
  const len = resample(closed, 150);
  const area = (() => { const q = endSheet(closed); return q[q.length - 1].v / T_END; })();
  const Rf = Math.sqrt(area / PI);
  const TOP = closed[closed.length - 1][1];
  const flatPath = Array.from({ length: 151 }, (_, i): [number, number] => [(Rf * i) / 150, TOP]);
  const upper = kit.group(root);
  const inner = closed.slice(0, 46).filter(([, y]) => y <= PANEL.depth - PANEL.sink);
  kit.tool(mm(outline([...inner, [inner[inner.length - 1][0], 44], [0, 44]])), 'punch', upper, true);
  const under = endSheet(closed).filter((q) => q.y <= PANEL.depth - PANEL.sink && q.r <= SEAM.R_WALL).map((q) => [q.r + q.nr * T_END * X, q.y + q.ny * T_END * X] as const);
  const last = under[under.length - 1];
  kit.tool(mm(outline([...under, [last[0] + 0.4, TOP - T_END * X, 0.8], [Rf + 0.4, TOP - T_END * X], [Rf + 0.4, -22], [0, -22]])), 'die', root, true);
  const holder = kit.group(root);
  kit.tool(mm(outline([[last[0] - 0.4, 0, 0.8], [Rf, 0], [Rf, 14], [Rf + 9, 14], [Rf + 9, 30], [last[0] - 0.4, 30]])), 'die2', holder, true);
  kit.tool(mm(outline([[Rf + 0.8, TOP], [Rf + 24, TOP], [Rf + 24, -22], [Rf + 0.8, -22]])), 'ring', root, true);
  kit.mesh(box(10, 1, 4.6, 0, -1.62, -2, 0.08), 'blue', root);
  const sheet = new Sheet(240, 112, BACK);
  const g = kit.group(root);
  kit.mesh(sheet.skin, kit.alu('shell'), g);
  kit.mesh(sheet.cut, kit.cutFace(), g, { cast: false });
  const rolls = [-1, 1].map((s) => {
    const q = kit.group(root);
    kit.tool(mm(outline([[0, TOP - 7], [13, TOP - 7, 1], [13, TOP - 2.6, 0.4], [11.2, TOP - 1.4, 1.2], [11.2, TOP + 0.6, 1.2], [13, TOP + 1.8, 0.4], [13, TOP + 6, 1], [0, TOP + 6]])), 'ring', q);
    kit.mesh(cyl(0.2, 3, 0, 1.5, 0, 'y', 24), 'bright', q);
    return { q, s };
  });
  const A = C.end;
  const DOWN: [number, number] = [A + 0.3, A + 1.7];
  const CURL: [number, number] = [A + 2.65, A + 3.45];
  return {
    spans: [[C.end, T.convert]], root,
    rig: { at: [0, 0, 0], size: 4.4, floor: -3.2, dir: [-0.4, 0.9, 1.1], env: 0.9, key: 0.8 },
    update: (t) => {
      const go = ease(t, ...DOWN);
      const back = ease(t, A + 1.95, A + 2.6);
      const y = mix(TOP + 16, 0, go) + 24 * back;
      const u = clamp((TOP - y) / TOP, 0, 1);
      const pressed = back > 0 ? 1 : u;
      upper.position.y = y * U;
      holder.position.y = (TOP + 14 * (1 - ease(t, A + 0.1, A + 0.7)) + 26 * back) * U;
      const c = ease(t, ...CURL);
      const raw = resample(shellPath(0), 150);
      void len;
      const st = pressed < 1 ? endSheet(blend(flatPath, raw, pressed)) : endSheet(c > 0 ? shellPath(c) : shellPath(0));
      sheet.set(st, { scale: U, thick: X });
      g.position.y = 9 * U * ease(t, A + 2.05, A + 2.6);
      const near = ease(t, A + 2.3, CURL[0]) * (1 - ease(t, CURL[1] + 0.05, CURL[1] + 0.4));
      const edge = Math.max(...shellPath(c).map(([r]) => r)) + T_END * X;
      rolls.forEach(({ q, s }) => { q.visible = back > 0.5; q.position.set(s * (edge + 11.2 + 22 * (1 - near)) * U, 9 * U, 0); q.rotation.y = 20 * t; });
    },
    labels: (t) => {
      if (t > A + 0.5 && t < A + 2) return [L('Punch', [0.3, upper.position.y + 1.1, 0], 'l'), L('Sheet for the end', [Rf * U - 0.3, TOP * U, 0], 'r'), L('Die', [-0.5, -0.7, 0], 'l')];
      if (t > A + 2.6 && t < T.convert - 0.1) return [L('Panel', [0, 9 * U, 0], 'l'), L('Groove', [21.4 * U, 7 * U, 0], 'r'), L('Curled edge', [28.8 * U, 9 * U + TOP * U, 0], 'r')];
      return [];
    },
  };
}

// ═════════════ end: rivet, score, tab ═════════════
function converter(kit: Kit): FilmSet {
  const root = kit.group();
  const P = 4.6;
  const [T0, BEAT] = [T.convert + 0.2, 2.4];
  const tab = tabGeo();
  const tabM = tabMat(kit);
  const ends = [-2, -1, 0, 1, 2].map((lead) => {
    const g = kit.group(root);
    const sheet = new Sheet(240, 96);
    const { mat, u } = endMat(kit, 0, 0);
    kit.mesh(sheet.skin, mat, g);
    const tb = kit.mesh(tab, tabM, g);
    return { g, sheet, u, tb, lead, key: '' };
  });
  const beltU = { uGo: { value: 0 } };
  const belt = kit.mesh(box(44, 0.12, 3.7, 4, 0, 0, 0.03), kit.studio.steel('#23262b', { metal: 0.1, rough: 0.7, wear: 0.1, key: 'pocket', uniforms: beltU, after: `vec2 bq = vec2(mod(vOP.x - uGo + ${(P / 2).toFixed(2)}, ${P.toFixed(2)}) - ${(P / 2).toFixed(2)}, vOP.z); float br = length(bq); diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(1.52, 1.56, br)); if (abs(br - 1.6) < 0.05) { diffuseColor.rgb = vec3(0.16); shine = 0.6; }` }), root);
  belt.position.y = -3.1 * U - 0.06;
  kit.mesh(merge([box(44, 0.5, 0.25, 4, -0.3, -2, 0.04), box(44, 0.5, 0.25, 4, -0.3, 2, 0.04), box(44, 0.6, 3, 4, -0.75, 0, 0.05)]), 'frame', root);
  const press = kit.group(root);
  kit.mesh(merge([box(14.5, 1, 3.2, 4.6, 6.4, -0.6, 0.1), ...[-2.4, 2.3, 6.9, 11.6].map((x) => cyl(0.16, 8, x, 2.6, -2.6, 'y', 20))]), 'blue', press);
  const tool = (x: number, line: readonly P2[], paint: 'punch' | 'die2' | 'ring') => { const g = kit.group(root); g.position.x = x; kit.tool(mm(line), paint, g); return g; };
  const bubble = tool(0, outline([[0, 0], [4, 0.4, 1], [9, 5, 2], [9, 26], [16, 26, 1], [16, 90], [0, 90]]), 'punch');
  const scorer = tool(P, outline([[0, 0], [19.2, 0, 1], [19.2, 14, 1], [13, 18], [13, 90], [0, 90]]), 'die2');
  const staker = tool(2 * P, outline([[0, 0], [2.7, 0, 0.4], [3.4, 9], [6.5, 14], [6.5, 90], [0, 90]]), 'punch');
  const carrier = kit.group(root);
  carrier.position.x = 2 * P;
  kit.mesh(merge([box(0.24, 3.4, 0.5, -0.46, 1.8, -0.16, 0.03), box(0.24, 3.4, 0.5, 0.46, 1.8, -0.16, 0.03)]), 'yellow', carrier);
  /** Number of beats that are over, and the position inside a beat; the line stops after the hero has its tab. */
  const beat = (t: number) => { const q = clamp((t - T0) / BEAT, -0.99, 2.999); const k = Math.floor(q); return { k, u: q - k }; };
  const hit = (u: number) => pulse(u, 0.32, 0.52, 0.62, 0.82);
  const hero = (t: number) => { const { k, u } = beat(t); return P * (k - 1 + ease(u, 0, 0.25)); };
  return {
    spans: [[T.convert, C.fill]], root,
    rig: (t) => ({ at: [clamp(hero(t), 0, 2 * P), 0, 0], size: 6, floor: -4, dir: [-0.9, 0.8, 0.35], env: 0.7, key: 0.6 }),
    update: (t) => {
      const { k, u } = beat(t);
      const go = ease(u, 0, 0.25);
      beltU.uGo.value = P * go;
      const y = (h: number) => 3.6 * (1 - h) * U * 20;
      ends.forEach((e) => {
        const s = k + e.lead; // station of this end in this beat: 0 bubble, 1 score, 2 tab
        e.g.position.x = P * (s - 1 + go);
        const done = (at: number, a: number, b: number) => (s > at ? 1 : s < at ? 0 : ease(u, a, b));
        // drawn as a bubble by the first blow, narrowed to a button by the second
        const rise = done(0, 0.42, 0.52) + done(0, 0.66, 0.76);
        const riv = done(2, 0.66, 0.74);
        const c = rise + riv;
        const key = c.toFixed(3);
        if (key !== e.key) { e.sheet.set(endSheet(endPath(0, panelCenter(Math.min(2.999, c)))), { scale: U }); e.key = key; }
        e.u.uBead.value = e.u.uCutLine.value = done(1, 0.46, 0.54);
        e.tb.visible = s > 2 || (s === 2 && u > 0.3);
        e.tb.position.y = s === 2 ? y(ease(u, 0.32, 0.52)) * 0.7 : 0;
      });
      const b1 = Math.max(pulse(u, 0.32, 0.52, 0.53, 0.6), pulse(u, 0.6, 0.76, 0.78, 0.94));
      bubble.position.y = 2.5 * U + y(b1);
      scorer.position.y = 0.012 + y(hit(u));
      carrier.position.y = 0.06 + y(pulse(u, 0.32, 0.52, 0.56, 0.72));
      staker.position.y = 1.62 * U + y(pulse(u, 0.54, 0.72, 0.76, 0.94));
    },
    labels: (t): FilmLabel[] => {
      const { k, u } = beat(t);
      const x = hero(t);
      if (k === 0 && u > 0.25) return [L('Rivet from a bubble', [x, 0.13, 0], 'r')];
      if (k === 1 && u > 0.45) return [L('Score line', [x + 0.48, 0, 0.5], 'r')];
      if (k === 2 && u > 0.55) return [L('Rivet', [x, 0.09, 0], 'l'), L('Tab', [x + 0.24, 0.09, -0.72], 'r'), ...(u > 0.85 ? [L('Score line', [x + 0.42, 0, 0.72], 'r')] : [])];
      return [];
    },
  };
}

// ═════════════ filling ═════════════
/** Foot of the seam on the standing can (mm). */
const SEAT = CAN.H - 1.6 - 1.95;
const VOLUME = 330e3;
const POUR: readonly [number, number] = [C.fill + 1.1, C.fill + 6.1];
/** Liquid in the can (mm³) and its share of the greatest rate. */
const poured = (t: number) => { const u = lin(t, ...POUR); const a = 0.12; const f = u < a ? (u * u) / (2 * a) : u > 1 - a ? 1 - a - ((1 - u) * (1 - u)) / (2 * a) : u - a / 2; return { v: (VOLUME * f) / (1 - a), rate: Math.min(1, u / a, (1 - u) / a) }; };

/** Room for the drink: the bottom of the can, the wall, the neck. */
const DRINK: Room = (() => {
  const path = canBody({ neck: CAN.rNeck, flange: 1 }).filter((q) => q.y < 14);
  const wide = ROOM.at(40).hi;
  return {
    bottom: (r) => { let i = 1; while (i < path.length - 1 && path[i].r < r) i++; const [a, b] = [path[i - 1], path[i]]; return a.y + (b.y - a.y) * clamp((r - a.r) / (b.r - a.r || 1), 0, 1); },
    roof: (r, y) => (r > CAN.rNeck && y > 92 ? Math.min(y, 94.6 + (CAN.r - r) * 2.05) : y),
    span: (y) => { const { lo, hi } = ROOM.at(clamp(y, 0.3, CAN.H - 1)); return { lo, hi: y > 40 ? wide : hi }; },
    levelOf, scale: U,
  };
})();

function filler(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const st = canBody({ neck: CAN.rNeck, flange: 1 });
  const can = new Sheet(st.length, 112, BACK);
  can.set(st, { scale: U, thick: 3, mark: byHeight });
  const { mat } = canSkin(kit, 'coat');
  kit.mesh(can.skin, mat, root);
  kit.mesh(can.cut, kit.cutFace(), root, { cast: false });
  // drink
  const drink = new Liquid(DRINK);
  const BUBBLES = /* glsl */ `
float beads(vec2 p, float n, float v) { vec2 q = vec2(p.x * n, p.y * n - uTime * v); vec2 c = floor(q); vec2 f = fract(q) - 0.5; float a = fh(vec3(c, 3.0)); float b = fh(vec3(c, 8.0)); float r = 0.05 + 0.14 * b; float d = length(f - vec2(0.55 * (a - 0.5) + 0.06 * sin(uTime * 7.0 + a * 40.0), 0.5 * (b - 0.5))); return step(0.62, a) * (smoothstep(r, r * 0.6, d) * 0.35 + smoothstep(0.25 * r + 0.012, 0.0, abs(d - r * 0.8))); }`;
  const fizz = { uFizz: { value: 0 } };
  const cola = studio.steel('#2c0c05', {
    metal: 0, rough: 0.12, wear: 0, bump: 0, key: 'cola', uniforms: fizz, fragmentHead: BUBBLES,
    after: `rough = 1.0; float rim = smoothstep(0.9, 1.62, abs(vOP.x)); float cl = fbm3(vec3(vOP.x * 1.5, vOP.y * 1.1 - uTime * 0.5, uTime * 0.3));
      diffuseColor.rgb = mix(vec3(0.018, 0.0045, 0.002), vec3(0.085, 0.020, 0.006), 0.6 * rim + 0.5 * cl * uFizz); glowing += vec3(0.070, 0.0135, 0.0022) * (0.12 + 0.88 * rim * rim) * 0.6;
      if (on.z > 0.5) { float bb = beads(vOP.xy, 3.2, 2.6) + 0.8 * beads(vOP.xy + 7.3, 5.7, 3.6) + 0.6 * beads(vOP.xy + 3.1, 9.0, 4.2); glowing += vec3(0.50, 0.27, 0.13) * bb * (0.22 + 0.6 * uFizz); }`,
  });
  kit.mesh(drink.front, cola, root, { cast: false });
  const top = kit.mesh(drink.top, studio.steel('#2c0c05', { metal: 0, rough: 0.08, wear: 0, bump: 0, key: 'cola-top', after: 'rough = 1.0; diffuseColor.rgb = vec3(0.07, 0.018, 0.008); glowing += vec3(0.05, 0.012, 0.003);' }), root, { cast: false });
  const foamMat = (key: string) => studio.steel('#c99a68', { metal: 0, rough: 0.75, wear: 0, bump: 0, side: THREE.DoubleSide, key, after: `rough = 1.0; vec4 fc = cells(vec3(vOP.xy * vec2(9.0, 11.0), vOP.z * 9.0 + uTime * 0.5)); vec4 fd = cells(vec3(vOP.xy * 21.0, vOP.z * 21.0 + uTime * 0.4)); diffuseColor.rgb = mix(vec3(0.42, 0.23, 0.115), vec3(0.86, 0.67, 0.47), smoothstep(0.02, 0.3, fc.x) * 0.6 + smoothstep(0.02, 0.3, fd.x) * 0.4);` });
  const foam = kit.mesh(drink.foam, foamMat('foam'), root, { cast: false });
  const foamTop = kit.mesh(drink.foamTop, foamMat('foam'), root, { cast: false });
  // film of liquid that runs down the wall from the valve
  const film = new Sheet(240, 112, BACK);
  const filmU = { uHead: { value: 0 }, uTail: { value: 0 } };
  const runMat = studio.steel('#5a1c0a', {
    metal: 0, rough: 0.1, wear: 0, bump: 0, transparent: true, key: 'run', uniforms: filmU, vertexHead: 'attribute vec2 aS; varying vec2 vS;', vertexMain: 'vS = aS;', fragmentHead: 'varying vec2 vS;',
    after: `rough = 1.0; float ra = vS.x * 6.2831853; float n1 = fn3(vec3(ra * 5.0 + sin(vOP.y * 1.3) * 0.4, vOP.y * 0.8 + uTime * 9.0, 2.0)); float n2 = fn3(vec3(ra * 13.0, vOP.y * 1.7 + uTime * 13.0, 5.0));
      float body = 0.6 * n1 + 0.4 * n2; alpha = smoothstep(0.24, 0.6, body) * 0.85 * step(vOP.y, uTail) * step(uHead + 0.45 * n1, vOP.y); diffuseColor.rgb = mix(vec3(0.24, 0.065, 0.02), vec3(0.62, 0.32, 0.14), smoothstep(0.62, 0.9, body)); glowing += vec3(0.05, 0.012, 0.003);`,
    bend: 'vec3 rn = vec3(fn3(vec3(vOP.x * 9.0, vOP.y * 2.4 + uTime * 11.0, vOP.z * 9.0)) - 0.5, 0.0, fn3(vec3(vOP.x * 9.0 + 5.0, vOP.y * 2.4 + uTime * 11.0, vOP.z * 9.0)) - 0.5); bent = normalize(on + rn * 0.9);',
  });
  const run = kit.mesh(film.skin, runMat, root, { cast: false });
  // valve with vent tube and spreader
  const valve = kit.group(root);
  const H = CAN.H;
  kit.tool(mm(outline([[13.5, H - 6.8], [16.6, H - 8.4, 1], [22.6, H - 2.2, 1], [22.6, H + 2.4], [34, H + 2.4, 1], [34, H + 34, 2], [13.5, H + 34]])), 'die', valve, true);
  kit.tool(mm(outline([[22.8, H + 0.7], [30.8, H + 0.7], [30.8, H + 2.4], [22.8, H + 2.4]])), 'rubber', valve, true);
  kit.tool(mm(outline([[2.2, H - 11.5], [4, H - 11.5], [4, H - 6], [12.6, H - 6, 1], [12.6, H - 3.4], [5.4, H + 3], [5.4, H + 34], [2.2, H + 34]])), 'punch', valve, true);
  kit.tool(mm(outline([[0, H + 34], [44, H + 34, 2], [44, H + 52], [0, H + 52]])), 'blue', valve, true);
  // plate under the can
  const plateUnder = (cut: boolean) => kit.tool(mm(outline([[0, -0.6], [31, -0.6], [31, 3.4, 0.8], [40, 3.4, 1], [40, -16], [0, -16]])), 'die2', root, cut);
  plateUnder(true);
  kit.mesh(box(40, 0.7, 5.5, 0, -1.15, -2.2, 0.06), 'frame', root);
  // cans waiting beside it, whole
  const { mat: whole } = canSkin(kit, 'plain');
  const wg = new Sheet(st.length, 72);
  wg.set(st, { scale: U, mark: byHeight });
  [-9.6, -5, 5, 9.6].forEach((x, i) => { const m = kit.mesh(wg.skin, whole, root); m.position.set(x, 0, -2.4); m.rotation.y = 1.4 + i * 0.9; plateUnder(false).position.set(x, 0, -2.4); });
  const splash = kit.fx(root, new Sparks(studio, { n: 260, at: [0, 0.6, -0.5], dir: [0, 1, 0], spread: 0.9, speed: [2, 6.5], g: 26, life: 0.42, width: 0.02, streak: 0.008, jitter: [1.35, 0.04, 0.5], window: [POUR[0] + 0.35, POUR[1]], grain: '#8a4a22', bright: 1, drag: 0.6 }, 71));
  const gas = kit.fx(root, new Puffs(studio, { n: 46, at: [0, H * U + 0.25, -0.1], jitter: [1.5, 0.12, 0.3], kind: 'smoke', rise: 0.45, drift: [0.5, 0, 0.1], size: [0.25, 0.9], life: 1.3, window: [POUR[1] + 0.8, POUR[1] + 2.4], color: '#dfe7ee', strength: 0.22 }, 73));
  void gas;
  // the end is laid on
  const lid = kit.group(root);
  const lidSheet = new Sheet(240, 112, BACK);
  lidSheet.set(endSheet(endPath(0, panelCenter(2.999))), { scale: U, thick: 2.5 });
  kit.mesh(lidSheet.skin, endMat(kit).mat, lid);
  kit.mesh(lidSheet.cut, kit.cutFace('#2b8df0'), lid, { cast: false });
  kit.mesh(tabGeo(), tabMat(kit, true), lid);
  const seatY = (SEAT + PANEL_Z + 0.34) * U;
  return {
    spans: [[C.fill, C.seam]], root,
    rig: { at: [0, 3, 0], size: 7, floor: -4, dir: [-0.4, 0.8, 1.1], env: 0.8, key: 0.7 },
    update: (t) => {
      const { v, rate } = poured(t);
      const rest = Math.exp(-1.5 * Math.max(0, t - POUR[1]));
      const wave = (v > 0 ? 1 : 0) * (0.18 + 2.3 * Math.max(rate, t > POUR[1] - 0.6 ? rest : 0)) * (0.35 + 0.65 * lin(v, 0, 60e3));
      const foamH = (t < POUR[0] + 0.3 ? 0 : 6.2 * ease(t, POUR[0] + 0.3, POUR[0] + 2.2)) * (1 - 0.72 * ease(t, POUR[1] - 0.4, POUR[1] + 2.2));
      const has = v > 200;
      top.visible = foam.visible = foamTop.visible = has;
      const y = drink.set(Math.max(v, 60), wave, foamH, t);
      fizz.uFizz.value = Math.max(rate, 0.25);
      // wall film from the spreader down to the surface; it arrives at the bottom first
      const fall = t - POUR[0] + 0.32;
      run.visible = fall > 0 && t < POUR[1] + 0.9;
      const wet = st.filter((q) => q.y > Math.max(y - 1.5, 9) && q.y < H - 8.5 && q.r > 24).map((q) => ({ ...q, r: q.r - q.nr * 0.8, y: q.y - q.ny * 0.8, t: 0.7 }));
      if (wet.length > 2) film.set(wet, { scale: U }); else run.visible = false;
      filmU.uHead.value = (H - 9) * U - 6.5 * fall - 9 * fall * fall;
      filmU.uTail.value = t > POUR[1] - 0.1 ? (H - 8) * U - 5 * (t - POUR[1] + 0.1) - 9 * (t - POUR[1] + 0.1) ** 2 : 99;
      (splash.u.uO.value as THREE.Vector3).y = (y + foamH) * U;
      splash.mesh.visible = y < 84;
      const up = 1 - ease(t, C.fill + 0.15, C.fill + 0.9) + ease(t, POUR[1] + 0.55, POUR[1] + 1.3);
      valve.position.y = 5.2 * up;
      valve.visible = up < 0.999;
      const on = ease(t, POUR[1] + 1.5, POUR[1] + 3);
      lid.visible = t > POUR[1] + 1.3;
      lid.position.y = seatY + 3.4 * (1 - on);
    },
    labels: (t) => {
      const { v } = poured(t);
      const y = levelOf(Math.max(v, 60)) * U;
      if (t > C.fill + 0.9 && t < POUR[0] + 1) return [L('Filling valve', [1.3, (H + 12) * U, 0], 'r'), L('Dome', [0, 0.56, 0], 'l')];
      if (t > POUR[0] + 1.2 && t < POUR[1]) return [L('Foam', [-1, y + 0.16, 0], 'l'), ...(y < 4 ? [L('Film on the wall', [CAN.r * U - 0.05, Math.min(4.4, y + 1), 0], 'r'), L('Vent tube', [-0.16, (H - 9) * U, 0], 'l')] : [])];
      if (t > POUR[1] + 1.6 && t < C.seam - 0.2) return [L('End', [1.2, lid.position.y + 0.06, 0], 'r'), L('Head space', [-0.8, (H - 6) * U, 0], 'l')];
      return [];
    },
  };
}

// ═════════════ seaming: the whole can, then the seam from near ═════════════
const seamRoll = (first: boolean): [number, number][] => outline(first
  ? [[0, -5], [14, -5, 0.8], [14, -0.55, 0.35], [12.35, 0.25, 0.9], [12.1, 1.5, 1], [12.5, 2.62, 0.5], [14, 2.95, 0.3], [14, 7, 0.8], [0, 7]]
  : [[0, -5], [14, -5, 0.8], [14, -0.35, 0.3], [13.45, 0, 0.3], [13.4, 2.45, 0.35], [14, 2.8, 0.3], [14, 7, 0.8], [0, 7]], 8);
const BOTTOM = [12.1, 13.4] as const; // radius at the bottom of the groove
const chuckLine = (top: number): [number, number][] => {
  const r = SEAM.R_WALL - T_END / 2 - 0.02;
  return outline([[0, PANEL_Z + 0.5], [20.2, PANEL_Z + 0.5, 0.4], [20.8, PANEL_Z - PANEL.sink + T_END + 1.1, 0.7], [22.2, PANEL_Z - PANEL.sink + T_END + 1.1, 0.7], [r, 0.2, 0.5], [r, 2.35], [r - 0.6, 3.4, 0.5], [r - 0.6, top], [0, top]], 8);
};

function seamerWide(kit: Kit): FilmSet {
  const root = kit.group();
  const spin = kit.group(root);
  const st = canBody({ neck: CAN.rNeck, flange: 1 });
  const s = new Sheet(st.length, 112);
  s.set(st, { scale: U, mark: byHeight });
  kit.mesh(s.skin, canSkin(kit, 'plain').mat, spin);
  const lid = kit.group(spin);
  lid.position.y = (SEAT + PANEL_Z + 0.34) * U;
  const e = new Sheet(240, 112);
  e.set(endSheet(endPath(0, panelCenter(2.999))), { scale: U });
  kit.mesh(e.skin, endMat(kit).mat, lid);
  kit.mesh(tabGeo(), tabMat(kit), lid);
  kit.tool(mm(outline([[0, -0.4], [30, -0.4], [30, 3.4, 0.8], [38, 3.4, 1], [38, -14, 1], [16, -18], [16, -120], [0, -120]])), 'die', spin);
  const chuck = kit.group(root);
  kit.tool(mm(chuckLine(30).concat().map(([r, y]) => [r, y + SEAT] as const)), 'punch', chuck, false, { seg: 128 });
  kit.mesh(cyl(0.62, 6, 0, (SEAT + 30) * U + 3, 0, 'y', 40), 'die', chuck);
  const rolls = [0, 1].map((i) => {
    const g = kit.group(root);
    const q = kit.group(g);
    kit.tool(mm(seamRoll(i === 0).map(([r, y]) => [r * 1.7, y + SEAT] as const)), 'ring', q);
    kit.mesh(merge([cyl(0.3, 2.6, 0, (SEAT + 6) * U + 1.2, 0, 'y', 28)]), 'bright', q);
    kit.mesh(merge([box(5, 0.55, 1, 2.1, (SEAT + 34) * U + 0.7, 0, 0.12)]), 'blue', g);
    return { g, q };
  });
  kit.mesh(box(16, 0.8, 9, 0, -6.2, 0, 0.1), 'blue', root);
  return {
    spans: [[C.seam, T.close]], root,
    rig: { at: [0, 4, 0], size: 6.4, floor: -5.8, dir: [-0.5, 0.9, 0.9], env: 0.85, key: 0.75 },
    update: (t) => {
      const w = 11 * Math.max(0, t - C.seam - 1.1) ** 1.4;
      spin.rotation.y = 1.1 + w;
      chuck.rotation.y = w;
      chuck.position.y = 3.2 * (1 - ease(t, C.seam + 0.15, C.seam + 1.05)) + 0.34 * U;
      rolls.forEach(({ g, q }, i) => {
        const near = i === 0 ? ease(t, C.seam + 1.2, T.close - 0.2) : 0.25;
        const x = (29.2 + 12.1 * 1.7) * U + 1.5 * (1 - near);
        g.position.set(i ? x : -x, 0, 0);
        g.rotation.y = i ? 0 : PI;
        q.rotation.y = -w * 1.25;
      });
    },
    labels: (t) => (t > C.seam + 0.7 && t < T.close - 0.1 ? [L('Chuck', [0.8, chuck.position.y + (SEAT + 16) * U, 0.9], 'r'), L('First roller', [rolls[0].g.position.x, SEAT * U, 0.9], 'l'), L('Second roller', [rolls[1].g.position.x, SEAT * U, 0.9], 'r')] : []),
  };
}

function seamerClose(kit: Kit): FilmSet {
  const root = kit.group();
  const turn = { from: -0.8, to: 0 };
  const spinU = { uSpin: { value: 0 } };
  // fine marks that run past while the parts turn
  const marks = (k: number) => `float ma = atan(vOP.z, vOP.x) * ${k.toFixed(1)} + uSpin * ${k.toFixed(1)}; rough = 0.95 + 0.4 * fn3(vec3(ma, vOP.y * 0.25, 4.0)); diffuseColor.rgb *= 0.86 + 0.2 * fn3(vec3(ma * 0.35, vOP.y * 0.1, 9.0));`;
  const skin = kit.alu('seam', { rough: 0.3, uniforms: spinU, after: marks(90) });
  const sheets = [0, 1, 2].map((i) => {
    const s = new Sheet(260, 40, turn);
    kit.mesh(s.skin, i === 2 ? kit.paint('green') : skin, root);
    kit.mesh(s.cut, kit.cutFace(['#2b8df0', '#ff952a', '#4fd07a'][i]), root, { cast: false });
    return s;
  });
  const wall: P2[] = Array.from({ length: 14 }, (_, i) => [R_BODY, -9 + ((9 + 1.95) * i) / 14]);
  const chuck = kit.group(root);
  const chuckMat = kit.studio.steel('#a9afb8', { metal: 1, rough: 0.25, wear: 0.05, bump: 0, key: 'chuck-near', uniforms: spinU, after: marks(60) });
  const c = kit.tool(chuckLine(13), 'punch', chuck, turn, { seg: 48 });
  (c.children[0] as THREE.Mesh).material = chuckMat;
  const rolls = [true, false].map((first) => {
    const g = kit.group(root);
    const r = kit.tool(seamRoll(first), 'ring', g, BACK, { seg: 120 });
    (r.children[0] as THREE.Mesh).material = kit.studio.steel('#a58f63', { metal: 0.95, rough: 0.28, wear: 0.05, bump: 0, key: 'roll-near', uniforms: spinU, after: marks(-26) });
    return g;
  });
  const A = T.close;
  const F: [number, number] = [A + 1, A + 3.5];
  const S: [number, number] = [A + 4.6, A + 6.8];
  const stageAt = (t: number) => ease(t, ...F) * 0.999 + ease(t, ...S);
  let outer = 30;
  return {
    spans: [[T.close, C.done]], root,
    rig: { at: [27, 0.5, 0], size: 9, floor: null, dir: [-0.3, 0.7, 1.2], env: 0.9, key: 0.7, back: 0.7 },
    update: (t) => {
      const s = stageAt(t);
      const edge = endEdge(s);
      const top = edge[0][1];
      const path = endPath(s).map(([r, y]): P2 => [r, y + top - (PANEL.depth - PANEL.sink)]);
      sheets[0].set(middle(path.filter(([r]) => r > 12), T_END), { scale: 1 });
      sheets[1].set(middle([...wall, ...bodyEdge(s)], T_BODY), { scale: 1 });
      // sealing compound lies in the curl and fills the top of the seam
      const lining = layer(edge.slice(2, 30), steady(0.07), 1e9).map((q) => ({ ...q, r: q.r + (q.nr * T_END) / 2, y: q.y + (q.ny * T_END) / 2 }));
      sheets[2].set(lining, { scale: 1 });
      outer = Math.max(...edge.map(([r]) => r)) + T_END / 2;
      const near = [ease(t, A + 0.1, F[0]) * (1 - ease(t, F[1] + 0.1, F[1] + 0.9)), ease(t, S[0] - 0.8, S[0]) * (1 - ease(t, S[1] + 0.2, S[1] + 1.1))];
      rolls.forEach((g, i) => { g.position.set(outer + BOTTOM[i] + 8 * (1 - near[i]), 0, 0); g.visible = near[i] > 0.002; });
      chuck.position.y = top - 1.95;
      spinU.uSpin.value = (t - A) * (0.45 + 0.35 * near[0] + 0.35 * near[1]);
    },
    labels: (t) => {
      if (t > A + 0.5 && t < F[1]) return [L('Chuck', [25, 1.2, 0], 'l'), L('First roller', [outer + 1.6, -1.2, 0], 'r'), L('End', [26.2, endEdge(stageAt(t))[8][1] + 0.05, 0], 'r'), L('Body', [R_BODY, -1.6, 0], 'l')];
      if (t > S[0] - 0.2 && t < S[1] + 0.1) return [L('Chuck', [25, 1.2, 0], 'l'), L('Second roller', [outer + 1.6, -1.2, 0], 'r'), L('Body', [R_BODY, -1.6, 0], 'l')];
      if (t > S[1] + 0.9 && t < C.done - 0.2) return [L('End, folded', [26.84, 1.4, 0], 'r'), L('Flange of the body', [26.62, 0.8, 0], 'r'), L('Sealing compound', [26.4, 2.05, 0], 'l'), L('Body', [R_BODY, -1.2, 0], 'l')];
      return [];
    },
  };
}

// ═════════════ the finished can ═════════════
function hero(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const st = canBody({ neck: CAN.rNeck, flange: 1 }).filter((q) => q.y < SEAT + 0.6);
  const body = new Sheet(st.length, 144);
  body.set(st, { scale: U, thick: 1, mark: byHeight });
  // drops of dew: bumps that bend the light
  const DEW = /* glsl */ `
vec4 dew(vec3 p, float n, float share) { vec4 c = cells(p * n); vec3 d = p * n - c.yzw; float k = fh(c.yzw * 3.1); float r = 0.1 + 0.3 * k * k; float l = length(d); return k > share && l < r ? vec4(d / r, sqrt(max(0.0, 1.0 - l * l / (r * r)))) : vec4(0.0); }`;
  const { mat } = canSkin(kit, 'dew', {}, {
    fragmentHead: DEW,
    after: 'if (vS.y > 0.0) { vec4 w = dew(vOP, 5.5, 0.35); if (w.w == 0.0) w = dew(vOP + 3.7, 11.0, 0.25); if (w.w > 0.0) { rough = 0.22; diffuseColor.rgb *= 0.82 + 0.3 * w.y; } }',
    bend: 'if (vS.y > 0.0) { vec4 w = dew(vOP, 5.5, 0.35); if (w.w == 0.0) w = dew(vOP + 3.7, 11.0, 0.25); bent = normalize(on + w.xyz * 1.15 * step(0.001, w.w)); }',
  });
  const e = new Sheet(260, 144);
  e.set(middle(endPath(2, panelCenter(2.999)), T_END), { scale: U });
  const { mat: em } = endMat(kit);
  const [tg, tm] = [tabGeo(), tabMat(kit)];
  // the can and its reflection in the polished ground
  const both = [1, -1].map((k) => {
    const g = kit.group(root);
    g.scale.y = k;
    const turnG = kit.group(g);
    kit.mesh(body.skin, mat, turnG, { cast: k > 0 });
    const lid = kit.group(turnG);
    kit.mesh(e.skin, em, lid, { cast: k > 0 });
    const tab = kit.group(turnG);
    kit.mesh(tg, tm, tab, { cast: k > 0 });
    return { turnG, lid, tab };
  });
  const ground = kit.mesh(flat(90, 90, [0, 1, 0], [0, 0, 0]), studio.steel('#0d1013', { metal: 0.2, rough: 0.3, wear: 0, bump: 0, transparent: true, key: 'polished', after: 'float gf = length(vOP.xz); alpha = 0.86 * (1.0 - smoothstep(8.0, 26.0, gf)); rough = 1.6 + 0.2 * fbm3(vOP * 1.5); diffuseColor.rgb *= 0.6 + 1.2 * exp(-gf * gf / 40.0);' }), root, { cast: false });
  ground.renderOrder = 2;
  const seat = (SEAT + PANEL_Z) * U;
  const apart = (t: number) => pulse(t, 1.7, 2.8, 4.8, 5.9);
  return {
    spans: [[0, C.roll], [C.done, DURATION + 1]], root,
    rig: { at: [0, 2.6, 0], size: 6.2, floor: null, dir: [-0.7, 1, 0.8], env: 0.9, key: 0.8, rim: 1.3 },
    update: (t) => {
      const a = apart(t);
      both.forEach(({ turnG, lid, tab }) => {
        turnG.rotation.y = t < 10 ? -0.75 + t * 0.12 : 0.55 - (DURATION - t) * 0.16;
        lid.position.y = seat + 1.05 * a;
        tab.position.y = seat + 1.75 * a;
      });
    },
    labels: (t) => {
      const a = apart(t);
      const at = (x: number, y: number): [number, number, number] => { const v = new THREE.Vector3(x, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0); return [v.x, y, v.z]; };
      if (a > 0.6) return [L('Tab', at(0.3, seat + 1.8), 'r'), L('End', at(-1.2, seat + 1.12), 'l'), L('Body, one piece', at(1.6, 3.4), 'r')];
      if (t > C.done + 1.4 && t < DURATION - 0.1) return [L('Double seam', at(-1.34, (SEAT + 1.4) * U), 'l'), L('Neck', at(1.45, 5.05), 'r'), L('Wall, 0.1 mm', at(1.66, 3), 'r'), L('Print and varnish', at(-1.6, 2.2), 'l')];
      return [];
    },
  };
}

export const closing = (kit: Kit): FilmSet[] => [shellPress(kit), converter(kit), filler(kit), seamerWide(kit), seamerClose(kit), hero(kit)];
