/**
 * 3D scenes of the grinding variants. Positions and motion are the tested frames of scene.ts (px), divided by their scale
 * k, so lengths are millimetres; data strip, stages and the note on what is enlarged come from the 2D drawing.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { kit3d, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { GRAIN, Q, STREAK, abrasiveWheel, field, many, nozzleJet, planPrism, polar, ringZ, spoke, spray, turnZ, wheelGuard, type Px } from '../../core/parts3d';
import { mergeMeshes, type SolidLabel, type SolidOptions, type SolidPart, type SolidScene, type SolidVector, type Vec3 } from '../../core/solid3d';
import { DEG, P, TAU, mod } from '../../core/tech';
import { abrasiveDrawing, type WheelCode } from './draw';
import { BLANCHARD, blanchardFrame, centerlessFrame, cylExternalFrame, cylInternalFrame, grindFrame, tableFrame, type GrindValues, type TableFrame } from './scene';

type Body = Pick<SolidScene, 'parts' | 'vectors' | 'labels' | 'viewDir' | 'uncut'> & { name: string; note?: string };

const mm = (v: number) => `${fmt(v, 3)} mm`;
const D3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
/** Wheel width on the sheet: true to scale as far as it stays recognisable. */
const widthPx = (g: GrindValues, k: number, lo = 16, hi = 64) => clamp(g.w * k, lo, hi);
const sparks = (k: Kit, id: string, on: boolean, from: ReturnType<typeof Q>, dir: ReturnType<typeof Q>, t: number, width: number, o: Parameters<typeof spray>[4] = {}): SolidPart[] =>
  on ? [many(id, 'spark', STREAK, spray(k, from, dir, t, { n: 60, reach: 130, spread: 0.24, fall: 34, size: 8, width, ...o }))] : [];

// ───────────────────────────── table grinding ─────────────────────────────

/** Strip of the work between two depths: the part with the finished level is bright. */
function strip(k: Kit, id: string, f: TableFrame, surface: readonly Pt[], z0: number, z1: number, low: number, split?: number): SolidPart[] {
  const piece = (pts: readonly Pt[]) => k.plate([P(pts[0].x, low), ...pts, P(pts[pts.length - 1].x, low)], z0, z1);
  if (split === undefined) return [{ id, role: 'work', mesh: piece(surface) }];
  const at = (x: number) => { const i = clamp(surface.findIndex((q) => q.x >= x), 1, surface.length - 1); const [a, b] = [surface[i - 1], surface[i]]; return P(x, lerp(a.y, b.y, clamp((x - a.x) / (b.x - a.x || 1), 0, 1))); };
  const s = at(split);
  const [L, R] = [[...surface.filter((q) => q.x < split - 0.01), s], [s, ...surface.filter((q) => q.x > split + 0.01)]];
  const [done, rest] = f.dir > 0 ? [R, L] : [L, R];
  const len = (q: Pt[]) => q[q.length - 1].x - q[0].x;
  return [
    ...(len(done) > 0.3 ? [{ id: `${id}-ground`, role: 'fresh' as const, mesh: piece(done) }] : []),
    ...(len(rest) > 0.3 ? [{ id, role: 'work' as const, mesh: piece(rest) }] : []),
  ];
}

function table(f: TableFrame, g: GrindValues, kind: 'traverse' | 'plunge' | 'single', progress: number): Body {
  const k = kit3d(1 / f.k, f.xWheel, f.yTop, false);
  const yBot = f.yTop + 44;
  const xEnd = f.xWork + f.wWork;
  const w = widthPx(g, f.k, kind === 'traverse' ? 18 : 20, kind === 'traverse' ? 40 : 60);
  const flat = [P(f.xWork, f.yTop), P(xEnd, f.yTop)];
  const low = Math.min(yBot - 6, (kind === 'plunge' ? f.yTop + (f.yGround - f.yUncut) * f.strokes : f.yGround) + 4);
  const done = f.u >= 1 || f.dwell;
  const split = done ? (f.dir > 0 ? f.xWork : xEnd) : f.groundFrom;
  const touched = f.contact || done || f.groundFrom > f.xWork + 0.01 && f.groundFrom < xEnd - 0.01;
  let half = 1.5 * w; // half depth of the work
  let zWheel = 0;
  const work: SolidPart[] = [];
  let form: ((s: number) => number) | undefined;
  if (kind === 'traverse') {
    const row = (j: number) => (1 - j) * w; // the first track is the front one
    zWheel = row(f.stroke) - f.cross * w;
    for (let j = 0; j < f.strokes; j++) {
      const [a, b] = [row(j) - w / 2, row(j) + w / 2];
      if (j < f.stroke || (j === f.stroke && done)) work.push(...strip(k, `track-${j}`, { ...f, dir: 1 }, [P(f.xWork, f.yGround), P(xEnd, f.yGround)], a, b, low, f.xWork));
      else if (j === f.stroke && touched) work.push(...strip(k, `track-${j}`, f, f.surface, a, b, low, split));
      else work.push(...strip(k, `track-${j}`, f, flat, a, b, low));
    }
  } else {
    half = w / 2 + 26;
    const level = f.stroke > 0 || touched;
    if (kind === 'plunge') work.push(...strip(k, 'groove', f, level ? f.surface : flat, -w / 2, w / 2, low, touched ? split : f.stroke > 0 ? (f.dir > 0 ? xEnd : f.xWork) : undefined));
    else {
      // wheel dressed to a round form: the slot has its profile
      const R = Math.max(w / 2, (f.yGround - f.yTop) * 0.9);
      form = (s) => R - Math.sqrt(Math.max(0, R * R - s * s));
      const zs = linspace(-w / 2, w / 2, 21);
      const y = (x: number, z: number) => {
        const r = f.rW - (form as (s: number) => number)(z);
        const dx = x < f.xWheel === f.dir > 0 ? x - f.xWheel : 0;
        return Math.max(f.yTop, f.yCenter + (Math.abs(dx) < r ? Math.sqrt(r * r - dx * dx) : 0));
      };
      const xs = (a: number, b: number) => linspace(a, b, Math.max(2, Math.round((b - a) / 4)));
      const c = clamp(f.xWheel, f.xWork, xEnd);
      if (c - f.xWork > 0.3) work.push({ id: 'slot', role: f.dir > 0 ? 'work' : 'fresh', edges: false, mesh: field(k, xs(f.xWork, c), zs, y, low) });
      if (xEnd - c > 0.3) work.push({ id: 'slot-ground', role: f.dir > 0 ? 'fresh' : 'work', edges: false, mesh: field(k, xs(c, xEnd), zs, y, low) });
    }
    for (const s of [-1, 1]) work.push({ id: s < 0 ? 'land-back' : 'land-front', role: 'work', mesh: k.plate([P(f.xWork, f.yTop), P(xEnd, f.yTop), P(xEnd, low), P(f.xWork, low)], s < 0 ? -half : w / 2, s < 0 ? -w / 2 : half) });
  }
  const c = P(f.xWheel, f.yCenter);
  const inlet = f.dir > 0 ? Q(f.xWheel + 8, f.yGround - 3, zWheel) : Q(f.xWheel + f.a + 6, f.yUncut - 3, zWheel);
  const mid = clamp(f.xWork + f.wWork / 2, f.xWheel - 70, f.xWheel + 70);
  return {
    name: kind === 'traverse' ? 'surface grinding with cross-feed' : kind === 'plunge' ? 'plunge grinding of a groove' : 'creep-feed grinding of a slot',
    uncut: true,
    parts: [
      { id: 'table', role: 'frame', mesh: k.plate([P(f.xWork - 62, yBot + 16), P(xEnd + 62, yBot + 16), P(xEnd + 62, yBot + 34), P(f.xWork - 62, yBot + 34)], -half - 24, half + 24) },
      { id: 'chuck', role: 'die2', mesh: k.plate([P(f.xWork - 14, yBot), P(xEnd + 14, yBot), P(xEnd + 14, yBot + 16), P(f.xWork - 14, yBot + 16)], -half - 10, half + 10) },
      { id: 'poles', role: 'brass', edges: false, mesh: mergeMeshes(linspace(f.xWork - 6, xEnd + 6, 19).map((x) => k.plate([P(x - 1, yBot + 2), P(x + 1, yBot + 2), P(x + 1, yBot + 14), P(x - 1, yBot + 14)], half + 9.8, half + 10.4))) },
      { id: 'base', role: 'work', mesh: k.plate([P(f.xWork, low), P(xEnd, low), P(xEnd, yBot), P(f.xWork, yBot)], -half, half) },
      ...work,
      ...abrasiveWheel(k, 'wheel', c, f.rW, w, zWheel, f.angle, { form, back: 70 }),
      wheelGuard(k, 'guard', c, f.rW, w, zWheel, 198, 318),
      ...nozzleJet(k, 'coolant', Q(f.xWheel + f.rW * 0.95 + 26, f.yUncut - 38, zWheel), inlet, progress * 700, { r: 3.4, end: 4.5, width: w, body: 26, hose: Q(f.xWheel + f.rW + 90, f.yCenter - f.rW - 20, zWheel - 40) }),
      ...sparks(k, 'sparks', f.contact, Q(f.sparkFrom.x, f.sparkFrom.y, zWheel), Q(Math.cos(f.sparkDir), Math.sin(f.sparkDir) - 0.1, 0), progress * 26, w * 0.8),
    ],
    vectors: [
      ...(f.dwell
        ? kind === 'plunge'
          ? [{ from: k.at(c.x, c.y - f.rW - 62, zWheel), to: k.at(c.x, c.y - f.rW - 26, zWheel), kind: 'velocity' as const, label: 'down-feed d' }]
          : [{ from: k.at(c.x, c.y - f.rW - 30, zWheel + 24), to: k.at(c.x, c.y - f.rW - 30, zWheel - 24), kind: 'velocity' as const, label: 'cross-feed f' }]
        : [{ from: k.at(mid - f.dir * 28, yBot + 25, half + 40), to: k.at(mid + f.dir * 28, yBot + 25, half + 40), kind: 'velocity' as const, label: `v_w = ${fmt(g.vw, 3)} m/min` }]),
      { from: k.at(c.x - 34, c.y - f.rW - 20, zWheel + w / 2 + 14), to: k.at(c.x + 34, c.y - f.rW - 20, zWheel + w / 2 + 14), kind: 'velocity', label: `V = ${fmt(g.V, 3)} m/s` },
    ],
    labels: [
      { at: k.at(c.x - f.rW * 0.6, c.y + f.rW * 0.3, zWheel + w / 2), text: `Wheel Ø${fmt(g.D, 3)} × ${mm(g.w)}`, tone: 'part' },
      { at: k.at(xEnd + 10, yBot + 8, half), text: 'Magnetic chuck', tone: 'part' },
      { at: k.at(f.xWheel + f.rW * 0.95 + 34, f.yUncut - 46, zWheel), text: 'Coolant', tone: 'part' },
      ...(f.contact ? [{ at: k.at(f.dir > 0 ? f.xWheel - f.a - 8 : f.xWheel + f.a + 8, f.yUncut, zWheel + w / 2), text: `d = ${mm(g.d)}, drawn ×${fmt(f.enlarge, 2)}`, tone: 'dim' as const }] : []),
    ],
    viewDir: D3(-0.42, 0.42, 0.8),
  };
}

// ───────────────────────────── rotary table ─────────────────────────────

function blanchard(g: GrindValues, progress: number, o: SolidOptions): Body {
  const f = blanchardFrame(g.N, progress);
  const [x0, Rt, rp, yT, hF, al, Rw, rim] = [200, 150, 100, 296, 26, 12, 64, 46];
  const xw = x0 + rp + Rw - rim / 2;
  const yF = yT - hF - al * f.face;
  const k = kit3d(g.D / 2 / Rw, x0 + 40, yT, false);
  const h = kit3d(g.D / 2 / Rw, x0 + 40, yT, o.cutaway); // the wheel is opened at the section plane
  const parts = f.heights.map((hh, i) => {
    const a = f.table + (i * TAU) / BLANCHARD.parts;
    return { x: x0 + rp * Math.cos(a), z: rp * Math.sin(a), top: yT - hF - al * hh, i };
  });
  const T = (x: number, z: number, pts: Pt[], seg = 36) => { const m = k.turn(x, pts, seg); const p = m.positions; for (let i = 2; i < p.length; i += 3) p[i] += z * k.u; return m; };
  const at = (r: number, a: number) => Q(x0 + r * Math.cos(a), yT, r * Math.sin(a));
  return {
    name: 'rotary table and cup wheel',
    parts: [
      { id: 'bed', role: 'frame', mesh: k.turn(x0, [P(0, yT + 20), P(66, yT + 20), P(74, yT + 60), P(0, yT + 60)]) },
      { id: 'table', role: 'die2', mesh: k.turn(x0, [P(0, yT), P(Rt, yT), P(Rt, yT + 20), P(0, yT + 20)], 96) },
      { id: 'poles', role: 'brass', edges: false, mesh: mergeMeshes(Array.from({ length: 24 }, (_, i) => {
        const a = f.table + (i * TAU) / 24;
        const [p, q] = [at(34, a), at(146, a)];
        const n = [-Math.sin(a) * 1.2, Math.cos(a) * 1.2];
        return planPrism(k, [[p, 1], [q, 1], [q, -1], [p, -1]].map(([e, sg]) => ({ x: (e as Px).x + (sg as number) * n[0], z: (e as Px).z + (sg as number) * n[1] })), yT - 0.8, yT);
      })) },
      ...parts.map((q) => ({ id: `part-${q.i}`, role: f.ground[q.i] ? ('fresh' as const) : ('work' as const), mesh: T(q.x, q.z, [P(0, q.top), P(20, q.top), P(20, yT), P(0, yT)]) })),
      { id: 'cup', role: 'wheel', mesh: h.turn(xw, [P(Rw - rim, yF - 34), P(Rw, yF - 34), P(Rw, yF), P(Rw - rim, yF)], 88) },
      { id: 'back-plate', role: 'die', mesh: h.turn(xw, [P(0, yF - 46), P(Rw + 4, yF - 46), P(Rw + 4, yF - 34), P(0, yF - 34)], 88) },
      { id: 'spindle', role: 'ram', mesh: h.turn(xw, [P(0, yF - 150), P(14, yF - 150), P(14, yF - 46), P(0, yF - 46)]) },
      { id: 'screws', role: 'tool', mesh: mergeMeshes([0, 1, 2, 3, 4, 5].flatMap((i) => {
        const a = f.wheelDeg * DEG + (i * TAU) / 6;
        const z = 40 * Math.sin(a);
        return o.cutaway && z > -4 ? [] : [T(xw + 40 * Math.cos(a), z, [P(0, yF - 50), P(4, yF - 50), P(4, yF - 46), P(0, yF - 46)], 12)];
      })) },
      { id: 'head', role: 'frame', mesh: h.turn(xw, [P(14.5, yF - 176), P(40, yF - 176), P(40, yF - 118), P(14.5, yF - 118)]) },
      ...sparks(k, 'sparks', f.face < 1 && f.face > 0, Q(xw - Rw + 6, yF, -10), Q(-1, 0.05, 0.25), progress * 30, 60, { fall: 26, reach: 100, floor: yT }),
      ...sparks(k, 'sparks-2', f.face < 1 && f.face > 0, Q(xw - Rw + 14, yF, -46), Q(-0.7, 0.05, -0.7), progress * 30 + 0.4, 30, { fall: 26, reach: 90, floor: yT, n: 22 }),
    ],
    vectors: [
      ...(f.face > 0 ? [{ from: k.at(xw + 58, yF - 118, 0), to: k.at(xw + 58, yF - 76, 0), kind: 'velocity' as const, label: 'down-feed' }] : []),
      // the front of the table moves to the left: the table turns clockwise on the sheet of the plan view
      { from: k.at(x0 + 34, yT + 8, Rt + 16), to: k.at(x0 - 34, yT + 8, Rt + 16), kind: 'velocity', label: `v_w = ${fmt(g.vw, 3)} m/min` },
    ],
    labels: [
      { at: k.at(xw + Rw - 4, yF - 16, 0), text: `Cup wheel Ø${mm(g.D)}, V = ${fmt(g.V, 3)} m/s`, tone: 'part' },
      { at: k.at(x0 - Rt + 6, yT + 10, 20), text: 'Rotary magnetic table', tone: 'part' },
      { at: k.at(x0 - rp, yT - hF - 6, 0), text: `${BLANCHARD.parts} parts per load`, tone: 'dim' },
    ],
    viewDir: D3(0.1, 0.62, 0.8),
  };
}

// ───────────────────────────── cylindrical ─────────────────────────────

function external(g: GrindValues, progress: number): Body {
  const f = cylExternalFrame(g.D, g.Dw, g.N, progress, g.vw);
  const k = kit3d(1 / f.k, f.contactX, f.yC, false);
  const [cW, cK] = [P(f.xW, f.yC), P(f.xWk, f.yC)];
  const w = widthPx(g, f.k, 18, 56);
  const L = Math.max(120, f.rWk * 3.2); // half length of the work
  const z = lerp(L - w / 2 - 4, -L + w / 2 + 4, clamp(progress, 0, 1));
  const r = f.rWk;
  const cen = Math.min(12, r * 0.55);
  const post = (s: 1 | -1) => {
    const [a, b] = [s * L, s * (L + 20)];
    const m = [P(cK.x - 16, f.yC - 20), P(cK.x + 16, f.yC - 20), P(cK.x + 24, f.yC + f.rW * 0.9 + 20), P(cK.x - 24, f.yC + f.rW * 0.9 + 20)];
    return [turnZ(k, cK, s > 0 ? [{ z: a - 4, r: 0 }, { z: b + 4, r: 0 }, { z: b + 4, r: cen }, { z: a + 12, r: cen }] : [{ z: b - 4, r: 0 }, { z: a + 4, r: 0 }, { z: a - 12, r: cen }, { z: b - 4, r: cen }], { seg: 32 }), k.plate(m, Math.min(b, b + s * 26), Math.max(b, b + s * 26))];
  };
  return {
    name: 'external cylindrical grinding between centres',
    uncut: true,
    parts: [
      { id: 'work', role: 'work', mesh: ringZ(k, cK, 0, r + 0.6, -L, z - w / 2) },
      { id: 'ground', role: 'fresh', mesh: ringZ(k, cK, 0, r, z - w / 2, L) },
      { id: 'marks', role: 'tool', edges: false, mesh: mergeMeshes([0, 1, 2].map((i) => spoke(k, cK, r * 0.4, r * 0.92, f.angleWk + i * 120, Math.max(1.6, r * 0.05), L, L + 0.7))) },
      { id: 'dog', role: 'die', mesh: mergeMeshes([ringZ(k, cK, r + 0.8, r + 9, -L + 4, -L + 16), spoke(k, cK, r + 6, r + 26, f.angleWk, 8, -L + 4, -L + 16)]) },
      { id: 'centre-tail', role: 'ram', mesh: post(1)[0] },
      { id: 'centre-head', role: 'ram', mesh: post(-1)[0] },
      { id: 'tailstock', role: 'frame', mesh: post(1)[1] },
      { id: 'headstock', role: 'frame', mesh: post(-1)[1] },
      ...abrasiveWheel(k, 'wheel', cW, f.rW, w, z, f.angleW, { back: 60 }),
      wheelGuard(k, 'guard', cW, f.rW, w, z, 112, 306),
      ...nozzleJet(k, 'coolant', Q(f.contactX + 40, f.yC - 92, z), Q(f.contactX + 1, f.yC - 8, z), progress * 700, { r: 3, end: 3.6, width: w, body: 26, hose: Q(f.contactX + 120, f.yC - 130, z - 30) }),
      ...sparks(k, 'sparks', progress > 0.002 && progress < 0.998, Q(f.contactX, f.yC + 3, z), Q(0.25, 1, 0), progress * 26, w * 0.8, { fall: 20 }),
    ],
    vectors: [
      { from: k.at(f.xW, f.yC - f.rW - 34, z + 26), to: k.at(f.xW, f.yC - f.rW - 34, z - 26), kind: 'velocity', label: 'traverse' },
      { from: k.at(cK.x + r + 12, f.yC - 22, L * 0.4), to: k.at(cK.x + r + 12, f.yC + 22, L * 0.4), kind: 'velocity', label: `v_w = ${fmt(g.vw, 3)} m/min` },
    ],
    labels: [
      { at: k.at(cW.x - f.rW * 0.6, cW.y + f.rW * 0.5, z + w / 2), text: `Wheel Ø${mm(g.D)}, V = ${fmt(g.V, 3)} m/s`, tone: 'part' },
      { at: k.at(cK.x + r * 0.7, cK.y + r * 0.7, L * 0.7), text: `Work Ø${mm(g.Dw)} between centres`, tone: 'dim' },
      { at: k.at(cK.x, cK.y - r - 8.5, -L + 10), text: 'Driving dog', tone: 'part' },
    ],
    viewDir: D3(0.42, 0.42, 0.8),
  };
}

function internal(g: GrindValues, progress: number, o: SolidOptions): Body {
  const f = cylInternalFrame(g.D, g.Dw, g.N, progress, g.vw);
  const k = kit3d(1 / f.k, f.xBore, f.yC, false);
  const [cB, cW] = [P(f.xBore, f.yC), P(f.xW, f.yC)];
  const rO = f.rBore + 30;
  const L = clamp(f.rBore * 1.3, 96, 150);
  const w = Math.min(widthPx(g, f.k, 18, 60), L * 0.5);
  // the wheel moves in and out three times, as in the axial section
  const osc = (1 - Math.cos(progress * TAU * 3)) / 2;
  const z = lerp(-w / 2 - 6, -L + w / 2 + 6, osc);
  const jaws = [0, 1, 2].map((i) => f.angleBore + i * 120 - 90);
  const q = Math.max(3, f.rW * 0.3);
  const [n, len] = [Math.round(clamp(f.rW * 1.6, 24, 110)), 86];
  return {
    name: 'internal grinding of a bore',
    parts: [
      { id: 'chuck', role: 'frame', mesh: ringZ(k, cB, 0, rO + 40, -L - 46, -L - 12) },
      { id: 'jaws', role: 'die', mesh: mergeMeshes(jaws.flatMap((a) => {
        // a jaw that would stand in the opened quarter is only drawn behind it
        const t = mod(a, 360);
        const open = o.cutaway && t > 262 && t <= 360;
        return [spoke(k, cB, rO, rO + 32, a, 24, -L - 12, open ? -L - 2 : -L + 34), spoke(k, cB, rO * 0.55, rO + 32, a, 24, -L - 12, -L - 2)];
      })) },
      { id: 'work', role: 'work', mesh: ringZ(k, cB, f.rBore, rO, -L, 0, { cutaway: o.cutaway }) },
      { id: 'bore', role: 'fresh', edges: false, mesh: ringZ(k, cB, f.rBore - 0.35, f.rBore + 0.4, -L + 0.3, 0.3, { cutaway: o.cutaway }) },
      { id: 'mark', role: 'tool', edges: false, mesh: mergeMeshes([0, 180].flatMap((s) => { const t = mod(f.angleBore + s, 360); return o.cutaway && t > 268 && t <= 360 ? [] : [spoke(k, cB, f.rBore + 5, rO - 5, t, 2.4, 0, 0.8)]; })) },
      { id: 'wheel', role: 'wheel', mesh: ringZ(k, cW, 0, f.rW - 0.35, z - w / 2, z + w / 2) },
      { id: 'quill', role: 'ram', mesh: mergeMeshes([ringZ(k, cW, 0, q, z + w / 2, z + w / 2 + len), ringZ(k, cW, 0, q * 1.7, z + w / 2, z + w / 2 + 4)]) },
      { id: 'quill-mark', role: 'insert', edges: false, mesh: spoke(k, cW, q * 1.8, f.rW * 0.92, f.angleW, Math.max(1.4, f.rW * 0.08), z + w / 2, z + w / 2 + 0.8) },
      { id: 'spindle', role: 'frame', mesh: ringZ(k, cW, 0, Math.max(q * 2.4, 14), z + w / 2 + len, z + w / 2 + len + 60) },
      many('grains', 'grit', GRAIN, Array.from({ length: n }, (_, i) => {
        const p = polar(cW, f.rW - 0.9, f.angleW + (i * 360) / n);
        return { at: k.at(p.x, p.y, z + (((i * 0.618) % 1) - 0.5) * w * 0.94), s: k.u * 0.9 };
      })),
      ...sparks(k, 'sparks', progress > 0.002 && progress < 0.998, Q(f.contactX - 3, f.yC + 3, z), Q(-0.7, 1, 0.5), progress * 26, w * 0.7, { reach: Math.min(80, f.rBore * 0.8), n: 40, fall: 12, size: 5 }),
    ],
    vectors: [
      { from: k.at(cB.x - 30, cB.y - rO - 12, -L / 2), to: k.at(cB.x - 70, cB.y - rO * 0.86, -L / 2), kind: 'velocity', label: `v_w = ${fmt(g.vw, 3)} m/min` },
      { from: k.at(cW.x, cW.y - Math.max(q * 2.4, 14) - 14, z + w / 2 + len + 62), to: k.at(cW.x, cW.y - Math.max(q * 2.4, 14) - 14, z + w / 2 + len + 6), kind: 'velocity', label: 'traverse' },
    ],
    labels: [
      { at: k.at(cW.x - f.rW * 0.5, cW.y - f.rW * 0.6, z + w / 2), text: `Wheel Ø${mm(g.D)}, V = ${fmt(g.V, 3)} m/s`, tone: 'part' },
      { at: k.at(cB.x - rO + 8, cB.y + 18, 0), text: `Bore Ø${mm(g.Dw)}`, tone: 'dim' },
      { at: k.at(cB.x - (rO + 34) * 0.7, cB.y + (rO + 34) * 0.7, -L - 14), text: 'Three-jaw chuck', tone: 'part' },
    ],
    viewDir: D3(-0.5, 0.42, 0.78),
  };
}

function centreless(g: GrindValues, progress: number): Body {
  const f = centerlessFrame(g.D, g.N, progress, g.Dw);
  const k = kit3d(1 / f.k, f.xw, f.yw, false);
  const [cG, cR, cw] = [P(f.xG, f.yG), P(f.xR, f.yG), P(f.xw, f.yw)];
  const w = clamp(g.w * f.k, 90, 130);
  const [pitch, len] = [w * 0.84, w * 0.74];
  const reach = 2.2 * pitch;
  // the parts run through one behind the other, from the front to the back; they are ground between the wheels
  const parts = Array.from({ length: 6 }, (_, i) => {
    const a = reach + len - mod(i * pitch + progress * 3 * pitch, pitch * 6); // front end of the part i
    return { i, a, b: a - len };
  });
  const body: SolidPart[] = parts.flatMap(({ i, a, b }): SolidPart[] => {
    const [z1, z0] = [Math.min(a, reach), Math.max(b, -reach)];
    if (z1 - z0 < 0.3) return [];
    const cut = clamp(w / 2, z0, z1);
    return [
      ...(z1 - cut > 0.05 ? [{ id: `raw-${i}`, role: 'work' as const, mesh: ringZ(k, cw, 0, f.rWk + 1.2, cut, z1, { seg: 56 }) }] : []),
      ...(cut - z0 > 0.05 ? [{ id: `part-${i}`, role: 'fresh' as const, mesh: ringZ(k, cw, 0, f.rWk, z0, cut, { seg: 56 }) }] : []),
      // a line along the part shows that it turns
      ...(z1 - z0 > 6 ? [{ id: `mark-${i}`, role: 'insert' as const, edges: false, mesh: mergeMeshes([0, 120, 240].map((s) => spoke(k, cw, f.rWk * 0.9, f.rWk + (z0 > w / 2 ? 1.5 : 0.35), f.angleW + s, Math.max(1.4, f.rWk * 0.07), z0 + 2, z1 - 2))) }] : []),
    ];
  });
  const rest = [P(f.blade[0].x, f.blade[0].y), P(f.blade[1].x, f.blade[1].y), P(f.blade[2].x, f.blade[2].y), P(f.blade[3].x, f.blade[3].y)];
  return {
    name: 'centreless grinding with through-feed',
    uncut: true,
    parts: [
      ...abrasiveWheel(k, 'wheel', cG, f.rW, w, 0, f.angleG, { back: 50 }),
      wheelGuard(k, 'guard', cG, f.rW, w, 0, 112, 300),
      { id: 'regulating', role: 'rubber', mesh: ringZ(k, cR, 0, f.rR, -w / 2, w / 2) },
      { id: 'regulating-hub', role: 'frame', mesh: mergeMeshes([ringZ(k, cR, 0, f.rR * 0.4, w / 2, w / 2 + 7), ringZ(k, cR, 0, f.rR * 0.16, w / 2 + 7, w / 2 + 15), ringZ(k, cR, 0, f.rR * 0.2, -w / 2 - 50, -w / 2)]) },
      { id: 'regulating-mark', role: 'insert', edges: false, mesh: mergeMeshes([0, 90, 180, 270].map((s) => spoke(k, cR, f.rR * 0.5, f.rR * 0.92, f.angleR + s, 3, w / 2, w / 2 + 0.8))) },
      { id: 'blade', role: 'die', mesh: k.plate(rest, -w / 2 - 30, w / 2 + 30) },
      ...body,
      { id: 'feeder', role: 'die2', mesh: mergeMeshes([ringZ(k, cw, f.rWk + 2, f.rWk + 7, reach - 0.42 * pitch, reach + 4), ringZ(k, cw, 0, f.rWk + 7, reach + 4, reach + 9)]) },
      { id: 'receiver', role: 'die2', mesh: mergeMeshes([ringZ(k, cw, f.rWk + 2, f.rWk + 7, -reach - 4, 0.42 * pitch - reach), ringZ(k, cw, 0, f.rWk + 7, -reach - 9, -reach - 4)]) },
      ...nozzleJet(k, 'coolant', Q(f.contactG.x + 8, f.contactG.y - 84, 0), Q(f.contactG.x - 1, f.contactG.y - 8, 0), progress * 700, { r: 3, end: 3.4, width: w * 0.8, body: 22, hose: Q(f.contactG.x + 60, f.contactG.y - 150, -60) }),
      ...sparks(k, 'sparks', progress > 0.002 && progress < 0.998, Q(f.contactG.x, f.contactG.y + 4, 0), Q(-0.12, 1, 0.1), progress * 26, w * 0.8, { reach: 90, fall: 20 }),
    ],
    vectors: [
      { from: k.at(f.xw, f.yw - f.rWk - 16, reach), to: k.at(f.xw, f.yw - f.rWk - 16, reach - 54), kind: 'velocity', label: 'through-feed' },
      { from: k.at(cG.x - 34, cG.y - f.rW - 26, w / 2 + 10), to: k.at(cG.x + 34, cG.y - f.rW - 26, w / 2 + 10), kind: 'velocity', label: `V = ${fmt(g.V, 3)} m/s` },
    ],
    labels: [
      { at: k.at(cG.x - f.rW * 0.6, cG.y + f.rW * 0.55, w / 2), text: `Grinding wheel Ø${mm(g.D)}`, tone: 'part' },
      { at: k.at(cR.x + f.rR * 0.7, cR.y + f.rR * 0.4, w / 2), text: 'Regulating wheel (rubber bond)', tone: 'part' },
      { at: k.at(f.xw, f.blade[2].y - 10, w / 2 + 30), text: 'Work rest blade', tone: 'part' },
      { at: k.at(f.xw, f.yw - f.rWk, reach - 0.62 * pitch), text: `Work Ø${mm(g.Dw)}`, tone: 'dim' },
    ],
    viewDir: D3(0.34, 0.46, 0.82),
  };
}

// ───────────────────────────── all variants ─────────────────────────────

export function abrasiveSolid(g: GrindValues, code: WheelCode, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const flat = abrasiveDrawing(g, code, p);
  const body = ((): Body => {
    switch (g.mode) {
      case 'surface_plunge': return table(tableFrame('plunge', g.D, g.d, g.N, p), g, 'plunge', p);
      case 'creep_feed': return table(grindFrame(g.D, g.d, g.N, p, true), g, 'single', p);
      case 'blanchard': return blanchard(g, p, o);
      case 'cyl_external': return external(g, p);
      case 'cyl_internal': return internal(g, p, o);
      case 'centerless': return centreless(g, p);
      default: return table(tableFrame('traverse', g.D, g.d, g.N, p), g, 'traverse', p);
    }
  })();
  const { name, note, ...rest } = body;
  const running = p > 0.001 && p < 0.999;
  return {
    ...rest,
    vectors: running ? (rest.vectors as SolidVector[]) : [],
    labels: rest.labels as SolidLabel[],
    hud: flat.hud,
    stages: flat.stages,
    view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`,
    scale: note ? `${flat.scale}, ${note}` : flat.scale,
  };
}
