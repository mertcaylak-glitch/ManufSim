/** Gear cutting and the boring mill of the gallery in 3D (px of the drawings). */
import type { Pt } from '../../core/geometry2d';
import { cutterTeeth } from '../../core/cutting';
import { kit3d, type Kit } from '../../core/kit3d';
import { curl, helixSkin, loopBody } from '../../core/machine3d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { hexa, V, label, post, quad, slab, type Body } from '../../core/pieces3d';
import { Q, ringZ, spoke } from '../../core/parts3d';
import { mergeMeshes, rotateMesh, translateMesh, twistExtrude, type SolidOptions, type TriangleMesh } from '../../core/solid3d';
import { P, TAU, mod } from '../../core/tech';
import { GSHAPE, HOB, VBM, boringMillFrame, gearShapingFrame, hobbingFrame, rackGearFrame } from './frames';

/** Upright gear: outline seen from above (its y = depth), between two heights. */
const upright = (k: Kit, pts: readonly Pt[], zc: number, y0: number, y1: number) => loopBody([y1, y0].map((y) => pts.map((q) => k.at(q.x, y, q.y - zc))), true);
/** Mark on the upper face of a turning body with an upright axis. */
const dash = (k: Kit, x: number, z: number, r0: number, r1: number, a: number, w: number, y: number): TriangleMesh => {
  const c = (r: number, s: number) => ({ x: x + r * Math.cos(a) - s * Math.sin(a), z: z + r * Math.sin(a) + s * Math.cos(a) });
  const ring = [c(r0, -w / 2), c(r1, -w / 2), c(r1, w / 2), c(r0, w / 2)];
  return hexa(k, ring.map((q) => Q(q.x, y, q.z)), ring.map((q) => Q(q.x, y - 0.7, q.z)));
};

export function gearShapingBody(p: number): Body {
  const { Cb, rp } = GSHAPE;
  const { f, blank, Cc, cutter, stroke } = gearShapingFrame(p);
  const k = kit3d(1, 300, 180, false);
  const [y0, y1] = [156, 182]; // faces of the blank
  const down = Math.cos(TAU * 40 * p) > 0;
  const yE = 168 + 26 * stroke; // cutting edges
  // on the way back the cutter is lifted off the teeth
  const relief = down ? 0 : 3 * Math.abs(Math.cos(TAU * 40 * p));
  const moved = cutter.map((q) => P(q.x + relief, q.y));
  const xc = Cc.x + relief;
  const floor = 250;
  return {
    name: 'gear shaping with a pinion cutter',
    uncut: true,
    parts: [
      { id: 'blank', role: 'work', mesh: upright(k, blank, Cb.y, y0, y1) },
      { id: 'cutter', role: 'insert', mesh: upright(k, moved, Cb.y, yE - 20, yE) },
      { id: 'spindle', role: 'ram', mesh: mergeMeshes([post(k, xc, 0, 14, yE - 150, yE - 18), post(k, xc, 0, 21, yE - 28, yE - 20)]) },
      { id: 'guide', role: 'frame', mesh: mergeMeshes([slab(k, Cc.x - 34, -30, Cc.x + 34, 44, -34, 34), slab(k, Cc.x - 26, -30, Cc.x + 120, 30, -30, 30), slab(k, Cc.x + 78, -30, Cc.x + 130, floor, -46, 46)]) },
      { id: 'arbor', role: 'ram', mesh: mergeMeshes([post(k, Cb.x, 0, 34, y1, y1 + 26), post(k, Cb.x, 0, 30, y0 - 10, y0), post(k, Cb.x, 0, 12, y0 - 22, y0 - 10)]) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([post(k, Cb.x, 0, 84, y1 + 26, y1 + 44), slab(k, Cb.x - 130, floor - 24, Cc.x + 130, floor, -100, 100)]) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes([dash(k, Cb.x, 0, 40, 86, f.phiB, 4, y0), dash(k, xc, 0, 23, 33, f.phiC, 3, yE - 20)]) },
      ...(down && yE > y0 && yE < y1 + 2 && f.infeed > 0.1 ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([-1, 1].map((s) => curl(k.at(Cb.x + rp - 2, yE + 2, s * 5), V(0.9, -0.5, s * 0.7), yE / 9, { len: 14, r: 2.2, w: 1.1 }))) }] : []),
    ],
    vectors: [{ from: k.at(Cc.x + 56, down ? 96 : 146, 40), to: k.at(Cc.x + 56, down ? 146 : 96, 40), kind: 'velocity' }],
    labels: [
      label(k.at(xc + 12, yE - 60, 10), 'Pinion cutter, cuts on the down stroke'),
      label(k.at(Cb.x - 60, y1 - 4, Math.sqrt(rp * rp - 3600)), 'Gear blank'),
      ...(f.infeed >= 1 ? [label(k.at(Cb.x + rp, y0, 0), 'Pitch circles roll without slip')] : []),
    ],
    viewDir: V(-0.1, 0.66, 0.74),
  };
}

export function hobbingBody(p: number): Body {
  const { cx, rb, yA, yB, nT } = HOB;
  const { yh, phi, hw, hl, hx, tilt } = hobbingFrame(p);
  const k = kit3d(1, cx, 160, false);
  const depth = 13.6;
  const pitch = (TAU * (rb - 6)) / nT; // rack pitch on the pitch circle
  const zh = rb + hw - depth;
  // depth of the spaces at a height: full above the hob axis, running out along the hob below it
  const cutAt = (y: number) => { const s = y - yh; if (s <= 0) return depth; const e = hw * hw - s * s; return e <= 0 ? 0 : Math.max(0, Math.sqrt(e) - (hw - depth)); };
  const run = Math.sqrt(hw * hw - (hw - depth) ** 2);
  const outline = (y: number) => {
    const d = cutAt(y);
    return Array.from({ length: nT }, (_, i) => {
      const a = Math.PI / 2 - (TAU * i) / nT - phi; // middle of a space; +z looks at the hob
      const step = TAU / nT;
      return ([[-0.5, 0], [-0.36, 0], [-0.13, 1], [0.13, 1], [0.36, 0]] as const).map(([u, v]) => { const r = rb - v * d; return k.at(cx + r * Math.cos(a + u * step), y, r * Math.sin(a + u * step)); });
    }).flat();
  };
  const levels = [...new Set([yA, ...linspace(yh, yh + run, 8).map((y) => clamp(y, yA, yB)), yB].map((y) => Math.round(y * 1e3) / 1e3))].sort((a, b) => b - a);
  // the hob: a worm with gashes; one thread passes at the blank for every tooth
  const turn = -phi * nT;
  const gashes = 8;
  const crest = (s: number) => { const u = Math.abs(mod(s + 0.5, 1) - 0.5) * 2; return clamp((0.74 - u) / 0.46, 0, 1); };
  const hobR = (d: number, a: number) => {
    const s = (d - hl / 2) / pitch - (a + Math.PI / 2) / TAU; // on the side of the blank a = −90° in space
    const g = mod((a * gashes) / TAU, 1);
    return hw - 1 - (depth + 1) * (1 - crest(s)) - (g < 0.42 ? (depth + 1) * crest(s) + 2 : 0);
  };
  const skin = helixSkin({ len: hl, pitch, hand: 1, per: 8, a0: 0, a1: TAU, cols: 64, r: hobR, at: (d, r, a) => k.at(hx - hl / 2 + d, yh - r * Math.sin(a + turn), zh + r * Math.cos(a + turn)), caps: true });
  const lean = (m: TriangleMesh) => { const [X, Y] = [k.X(hx), k.Y(yh)]; return translateMesh(rotateMesh(translateMesh(m, -X, -Y, 0), 'z', -tilt * DEG), X, Y, 0); };
  const rod = (a: number, b: number, r: number) => k.rod('x', a, b, r, { y: yh, z: zh });
  const live = yh + run > yA && yh < yB;
  return {
    name: 'gear hobbing',
    uncut: true,
    parts: [
      { id: 'blank', role: 'work', mesh: loopBody(levels.map(outline), true) },
      { id: 'arbor', role: 'ram', mesh: mergeMeshes([post(k, cx, 0, 46, yB, yB + 22), post(k, cx, 0, 30, yA - 12, yA), post(k, cx, 0, 12, yA - 62, yA - 12)]) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([post(k, cx, 0, 76, yB + 22, yB + 84), slab(k, cx - 140, yB + 84, cx + 260, yB + 100, -120, 170)]) },
      { id: 'mark', role: 'insert', edges: false, mesh: dash(k, cx, 0, 36, 78, Math.PI / 2 - phi, 4, yA) },
      { id: 'hob', role: 'insert', edges: false, mesh: lean(skin) },
      { id: 'hob-arbor', role: 'ram', mesh: lean(mergeMeshes([rod(hx - hl / 2 - 44, hx + hl / 2 + 60, 11), rod(hx - hl / 2 - 10, hx - hl / 2, 19), rod(hx + hl / 2, hx + hl / 2 + 10, 19)])) },
      { id: 'hob-head', role: 'frame', mesh: mergeMeshes([lean(mergeMeshes([slab(k, hx - hl / 2 - 58, yh - 24, hx - hl / 2 - 30, yh + 24, zh - 22, zh + 60), slab(k, hx + hl / 2 + 34, yh - 30, hx + hl / 2 + 74, yh + 30, zh - 26, zh + 60)])), slab(k, cx + 196, yA - 70, cx + 246, yB + 84, zh - 40, zh + 40)]) },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([-1, 0, 1].map((i) => curl(k.at(cx + i * pitch, Math.max(yA, yh) + hw * 0.7, rb + 6), V(0.3 * i, -1, 0.7), phi * 6 + i / 3, { len: 16, r: 2.4, w: 1.2 }))) }] : []),
    ],
    vectors: [{ from: k.at(cx + 170, yh - 78, zh), to: k.at(cx + 170, yh - 38, zh), kind: 'velocity', label: 'axial feed' }],
    labels: [
      label(k.at(hx - hl / 4, yh - hw * 0.6, zh + hw * 0.7), 'Hob: worm with gashes, tilted by its lead angle'),
      label(k.at(cx - 88, (yA + yB) / 2, 42), 'Gear blank'),
      ...(yh > yA + 60 ? [label(k.at(cx - 64, yA + 16, 72), 'Finished teeth')] : []),
    ],
    viewDir: V(-0.42, 0.5, 0.76),
  };
}

/** Metal still standing in a tooth space: levels with their half width, cut away on the +z side by a disc about (yC, zC). */
function spaceFill(k: Kit, xc: number, levels: readonly { y: number; w: number }[], z0: number, z1: number, yC: number, zC: number, r: number): TriangleMesh {
  const rows = levels.map(({ y, w }) => {
    const s = r * r - (y - yC) ** 2;
    const zf = clamp(s <= 0 ? z1 : Math.min(z1, zC - Math.sqrt(s)), z0, z1);
    return [k.at(xc - w, y, z0), k.at(xc + w, y, z0), k.at(xc + w, y, zf), k.at(xc - w, y, zf)];
  });
  return loopBody(rows, true);
}
/** Form cutter whose teeth have the shape of the space; its axis is parallel to x. */
function spaceCutter(k: Kit, x: number, y: number, z: number, r: number, h: number, w0: number, w1: number, phase: number): TriangleMesh {
  const n = Math.round(2 * w1);
  const b = w1 - w0;
  const sec = cutterTeeth(r, 0, 12, true, { depth: 0.3 }).outline.map((q) => P(q.x * k.u, q.y * k.u));
  return translateMesh(twistExtrude(sec, { x0: -w1 * k.u, x1: w1 * k.u, axis: 'x', twist: 0, phase, slices: n, scaleAt: (u) => { const s = Math.abs(2 * u - 1) * w1; return s <= w0 ? 1 : 1 - (h * (s - w0)) / b / r; } }), k.X(x), k.Y(y), z * k.u);
}

export function rackGearBody(p: number): Body {
  const { nT, pitch, k: n, pass, eIdx, h, top, x0, off, xL, len, space, r, lift, yTip, turns, c, N, step, ra, hh, a0, yG } = rackGearFrame(p);
  const k = kit3d(1, 400, 200, false);
  const Z = 46;
  // the cutter travels through the blank from the front and comes back lifted
  const back = lift > 0 || pass >= 1;
  const A = Math.sqrt(r * r - (r - h) ** 2) + 4;
  const zEnd = -Z - A;
  const travel = lerp(Z + A, zEnd, pass);
  const ret = clamp((mod(p * nT, 1) - 0.6) / 0.4, 0, 1);
  const zC = back ? lerp(zEnd, Z + A, ret * ret * (3 - 2 * ret)) : travel;
  const cutNow = pass > 0;
  const prof = [P(xL, top)];
  for (let i = 0; i < nT; i++) if (i < n || (i === n && cutNow)) prof.push(...space(x0 + i * pitch + off));
  prof.push(P(xL + len, top), P(xL + len, top + 74), P(xL, top + 74));
  const levels = linspace(0, 1, 13).map((u) => ({ y: top + h * u, w: lerp(15, 7, u) }));
  // spur gear on the dividing head
  const zg = 24;
  const Ag = Math.sqrt(Math.max(0, 40 * 40 - (40 - hh) ** 2)) + 3;
  const zCg = lerp(zg + Ag, -zg - Ag, back ? 1 - ret * ret * (3 - 2 * ret) : pass);
  const gear: Pt[] = [];
  for (let i = 0; i < N; i++) {
    const a = a0 + i * step;
    const at = (rr: number, u: number) => P(c.x + rr * Math.cos(a + step * u), c.y + rr * Math.sin(a + step * u));
    if (i < n || (i === n && cutNow)) gear.push(at(ra, -0.36), at(ra - hh, -0.16), at(ra - hh, 0.16), at(ra, 0.36));
    else gear.push(at(ra, -0.36), at(ra, -0.12), at(ra, 0.12), at(ra, 0.36));
  }
  const gearLevels = linspace(0, 1, 9).map((u) => ({ y: c.y - ra * Math.cos(step * 0.36) + (hh - ra * (1 - Math.cos(step * 0.36))) * u, w: lerp(ra * Math.sin(step * 0.36), (ra - hh) * Math.sin(step * 0.16), u) }));
  const floor = 290;
  const w = 30;
  return {
    name: 'gear teeth with a form cutter',
    uncut: true,
    parts: [
      { id: 'rack', role: 'work', mesh: k.plate(prof, -Z, Z) },
      ...(cutNow && pass < 1 ? [{ id: 'space', role: 'work' as const, edges: false, mesh: spaceFill(k, x0, levels, -Z, Z, yTip - r, zC, r) }] : []),
      { id: 'cutter', role: 'insert', mesh: spaceCutter(k, x0, yTip - r, zC, r, h, 7, 15, turns * TAU) },
      { id: 'cutter-arbor', role: 'ram', mesh: mergeMeshes([k.rod('x', x0 - 96, x0 + 60, 9, { y: yTip - r, z: zC }), k.rod('x', x0 - 40, x0 - 15, 17, { y: yTip - r, z: zC }), k.rod('x', x0 + 15, x0 + 40, 17, { y: yTip - r, z: zC })]) },
      { id: 'cutter-head', role: 'frame', mesh: mergeMeshes([k.rod('x', x0 - 130, x0 - 60, 27, { y: yTip - r, z: zC })]) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([slab(k, 40, top + 74, 510, top + 92, -Z - 24, Z + 24), slab(k, 556, floor - 24, 712, top + 92, -60, 50)].filter((m) => m.indices.length)) },
      { id: 'clamps', role: 'die', mesh: mergeMeshes([slab(k, xL - 16, top + 40, xL, top + 74, -w, w), slab(k, xL + len, top + 40, xL + len + 16, top + 74, -w, w)]) },
      { id: 'gear', role: 'work', mesh: loopBody([-zg, zg].map((z) => gear.map((q) => k.at(q.x, q.y, z))), true) },
      ...(cutNow && pass < 1 ? [{ id: 'gear-space', role: 'work' as const, edges: false, mesh: spaceFill(k, c.x, gearLevels, -zg, zg, yG - 40, zCg, 40) }] : []),
      { id: 'gear-cutter', role: 'insert', mesh: spaceCutter(k, c.x, yG - 40, zCg, 40, hh, 4, 8.8, turns * TAU) },
      { id: 'gear-arbor', role: 'ram', mesh: mergeMeshes([k.rod('x', c.x - 50, c.x + 60, 7, { y: yG - 40, z: zCg }), ringZ(k, c, 0, 11, -70, zg + 12), ringZ(k, c, 0, 24, zg, zg + 6)]) },
      { id: 'dividing-head', role: 'frame', mesh: mergeMeshes([ringZ(k, c, 0, 34, -76, -zg - 8), slab(k, c.x - 34, c.y, c.x + 34, top + 74, -76, -zg - 12), slab(k, 556, top + 74, 712, top + 92, -80, 60)]) },
      { id: 'mark', role: 'insert', edges: false, mesh: spoke(k, c, 28, 48, (a0 + Math.PI / 2) / DEG, 3, zg, zg + 0.7) },
      ...(cutNow && pass < 1 && zC - A < Z && zC > -Z ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([-1, 1].map((s) => curl(k.at(x0 + s * 8, top - 2, clamp(zC - A + 8, -Z, Z)), V(s * 0.7, 1, -0.5), turns * 2 + s / 4, { len: 22, r: 3.6, w: 1.7 }))) }] : []),
    ],
    vectors: eIdx > 0 && eIdx < 1 ? [{ from: k.at(150, top + 60, Z + 36), to: k.at(104, top + 60, Z + 36), kind: 'velocity', label: 'index' }] : [],
    labels: [
      label(k.at(x0 + 10, yTip - r * 1.5, zC + r * 0.4), 'Form cutter'),
      ...(n > 0 ? [label(k.at(x0 + off + (n - 1) * pitch, top + 20, Z), 'Tooth space')] : []),
      label(k.at(c.x + 30, c.y + 50, zg), 'Spur gear on the dividing head'),
    ],
    viewDir: V(-0.3, 0.5, 0.81),
  };
}

export function boringMillBody(p: number, o: SolidOptions): Body {
  const { yTop, yBot, xi, d } = VBM;
  const { cx, y, ro, cutY, turns, wall, raw, tx } = boringMillFrame(p);
  const k = kit3d(1, cx, 160, o.cutaway);
  const w = kit3d(1, cx, 160, false);
  const e = 1.2;
  const cut = cutY > yTop + 0.3;
  const ring = (cut ? wall(1) : raw(1)).map((q) => P(q.x - cx, q.y));
  const body = cut ? ring.map((q) => (Math.abs(q.x - xi - d) < 1e-6 ? P(q.x + e, q.y) : q)) : ring;
  const a = TAU * turns;
  // what turns behind the section plane keeps turning there
  const seen = (g: number) => !o.cutaway || Math.sin(g) < -0.12;
  const at = [0, 1, 2, 3].map((i) => a + (i * TAU) / 4).filter(seen);
  const live = y > yTop && p < 0.99;
  const floor = yBot + 58;
  const col = (x: number) => slab(w, x, -26, x + 40, floor, -96, -34);
  return {
    name: 'vertical boring mill',
    parts: [
      { id: 'ring', role: 'work', mesh: k.turn(cx, body, 120) },
      ...(cut ? [{ id: 'bore', role: 'fresh' as const, mesh: k.turn(cx, quad(xi + d, yTop, xi + d + e, cutY), 120) }] : []),
      { id: 'table', role: 'frame', mesh: k.turn(cx, quad(0, yBot, 226, yBot + 20), 120) },
      { id: 'table-base', role: 'die', mesh: k.turn(cx, quad(0, yBot + 20, 150, yBot + 46), 96) },
      { id: 'jaws', role: 'tool', mesh: mergeMeshes(at.map((g) => { const c = (r: number, s: number) => ({ x: cx + r * Math.cos(g) - s * Math.sin(g), z: r * Math.sin(g) + s * Math.cos(g) }); const q = [c(ro, -11), c(ro + 26, -11), c(ro + 26, 11), c(ro, 11)]; return hexa(w, q.map((v) => Q(v.x, yBot, v.z)), q.map((v, i) => Q(v.x, i === 1 || i === 2 ? yBot - 22 : yBot - 40, v.z))); })) },
      { id: 'slots', role: 'rubber', edges: false, mesh: mergeMeshes([0, 1, 2, 3].map((i) => a + ((i + 0.5) * TAU) / 4).filter(seen).map((g) => dash(w, cx, 0, 30, 220, g, 6, yBot))) },
      { id: 'mark', role: 'insert', edges: false, mesh: mergeMeshes([a + 0.4].filter(seen).map((g) => dash(w, cx, 0, xi + d + 8, ro - 6, g, 4, yTop))) },
      { id: 'columns', role: 'frame', mesh: mergeMeshes([col(20), col(580), slab(w, 20, -44, 620, -20, -96, -34), slab(w, 0, floor, 640, floor + 14, -130, o.cutaway ? 0 : 130)]) },
      { id: 'rail', role: 'ram', mesh: slab(w, 50, 18, 590, 48, -34, -18) },
      { id: 'saddle', role: 'die', mesh: slab(w, tx - 58, 10, tx + 14, 56, -18, 18) },
      { id: 'ram', role: 'ram', mesh: slab(w, tx - 42, Math.min(12, y - 150), tx - 8, y - 8, -13, 13) },
      { id: 'tool', role: 'insert', mesh: w.plate([P(tx - 42, y - 22), P(tx - 8, y - 22), P(tx, y), P(tx - 14, y + 8), P(tx - 42, y - 4)], -8, 0) },
      ...(live ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(w.at(tx - 4, y - 2, 2), V(-0.7, 0.5, 0.6), turns * 2, { len: 46, r: 5, w: 2.2 }) }] : []),
    ],
    vectors: [{ from: w.at(tx + 34, 66, 10), to: w.at(tx + 34, 98, 10), kind: 'velocity' }],
    labels: [
      label(w.at(470, 33, -18), 'Cross rail'),
      label(k.at(cx + 214, yBot + 10, o.cutaway ? 0 : 60), 'Rotary table'),
      ...(cutY > yTop + 24 ? [label(k.at(cx + xi + d, (yTop + cutY) / 2, 0), 'Bored surface')] : []),
      label(w.at(tx - 25, y - 60, 13), 'Ram with tool'),
    ],
    viewDir: V(-0.24, 0.42, 0.88),
  };
}
