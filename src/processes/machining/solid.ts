/**
 * 3D scenes of the machining operations. Every position comes from the tested frames of scene.ts (px), divided by the
 * scale k, so lengths are millimetres. Lathe scenes: work axis = x, y up, the operator (and the tool) on the +z side, the
 * rake face level with the axis; the top of the work turns towards the operator and runs down onto the tool.
 * Data strip, stages and the note on what is enlarged come from the 2D drawing of the same state.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { DEG, clamp, lerp } from '../../core/numeric';
import {
  boxSolid,
  cylinderSolid,
  extrudePolygon,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  threadSection,
  translateMesh,
  twistExtrude,
  wireAlong,
  type SolidLabel,
  type SolidOptions,
  type SolidPart,
  type SolidScene,
  type SolidVector,
  type TriangleMesh,
  type Vec3,
} from '../../core/solid3d';
import { cutterTeeth } from '../../core/cutting';
import { broachEdge, machiningDrawing, sweepTurns, type EconInputs } from './draw';
import { passForce, type MachParams, type MachSolution, type PassPlan } from './model';
import { LATHE, boreFrame, broachFrame, drillFrame, endMillFrame, faceFrame, faceMillFrame, grooveFrame, millFrame, passFrame, revolutions, taperFrame, threadFrame, turnFrame } from './scene';

const TAU = 2 * Math.PI;
const P = (x: number, y: number): Pt => ({ x, y });
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const mm = (v: number, s = 3) => `${fmt(v, s)} mm`;
const force = (N: number) => fmtScaled(scaleForce(N), 3);

type Body = Pick<SolidScene, 'parts' | 'vectors' | 'labels' | 'viewDir' | 'uncut'> & { name: string; scaleNote?: string };

/** Flat piece seen from above: outline in (x, z), thickness from y0 to y1. */
const plate = (pts: readonly Pt[], y0: number, y1: number): TriangleMesh => rotateMesh(extrudePolygon(pts, { z0: -y1, z1: -y0 }), 'x', Math.PI / 2);

/** Curled chip that leaves `from` along `dir` and winds with `phase` (turns). */
function curl(from: Vec3, dir: Vec3, phase: number, o: { len: number; r: number; w: number; pitch?: number }): TriangleMesh {
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const u = V(dir.x / l, dir.y / l, dir.z / l);
  const h = Math.hypot(u.x, u.z) || 1;
  const a = h > 0.2 ? V(u.z / h, 0, -u.x / h) : V(1, 0, 0);
  const b = V(u.y * a.z - u.z * a.y, u.z * a.x - u.x * a.z, u.x * a.y - u.y * a.x);
  const pitch = o.pitch ?? Math.max(3.2 * o.w, o.r * 1.1);
  const n = Math.round((o.len / pitch) * 14);
  return wireAlong(
    Array.from({ length: n + 1 }, (_, i) => {
      const s = (i / n) * o.len;
      const t = (s / pitch) * TAU - phase * TAU;
      const r = o.r * Math.min(1, s / (2 * o.r));
      const [c, d] = [r * Math.cos(t), r * Math.sin(t)];
      return V(from.x + u.x * s + a.x * c + b.x * d, from.y + u.y * s + a.y * c + b.y * d - (s / o.len) ** 2 * o.len * 0.18, from.z + u.z * s + a.z * c + b.z * d);
    }),
    o.w / 2,
    6,
  );
}

// ───────────────────────────── lathe ─────────────────────────────

/** Builder for lathe scenes: px of the plan view to mm, x measured from the chuck face. */
function lathe(k: number, xFace: number, turns: number) {
  const X = (x: number) => (x - xFace) / k;
  const R = (r: number) => r / k;
  const spin = (m: TriangleMesh) => rotateMesh(m, 'x', TAU * turns);
  const cyl = (x0: number, x1: number, r: number, seg = 60) => cylinderSolid({ x0: X(x0), x1: X(x1), r: R(r), axis: 'x', segments: seg });
  return {
    X, R, spin, cyl,
    /** Solid of revolution from (x, r) points in px. */
    rev: (pts: readonly Pt[], cutaway = false) => revolveProfile(pts.map((q) => ({ x: X(q.x), r: R(q.y) })), { axis: 'x', cutaway, segments: cutaway ? 54 : 72 }),
    plan: (pts: readonly Pt[], y0: number, y1: number) => plate(pts.map((q) => P(X(q.x), R(q.y))), R(y0), R(y1)),
    /** Three-jaw chuck: the jaws hold a bar of radius rb. */
    chuck: (rb: number, Rc: number): SolidPart[] => {
      const jaw = Math.max(8, Rc * 0.24);
      const w = Math.max(7, rb * 0.22);
      const jaws = [0, 1, 2].map((i) => {
        const side = extrudePolygon([P(xFace, rb), P(xFace + 18, rb), P(xFace + 18, rb + jaw * 0.55), P(xFace + 8, rb + jaw), P(xFace, rb + jaw)].map((q) => P(X(q.x), R(q.y))), { z0: -R(w), z1: R(w) });
        return rotateMesh(side, 'x', (i * TAU) / 3);
      });
      const sockets = [0, 1, 2].map((i) => rotateMesh(boxSolid({ x0: X(xFace - 35), x1: X(xFace - 23), y0: R(Rc * 0.9), y1: R(Rc * 1.03), z0: -R(5), z1: R(5) }), 'x', ((i + 0.5) * TAU) / 3));
      return [
        { id: 'chuck', role: 'frame', mesh: spin(mergeMeshes([cyl(xFace - 46, xFace - 12, Rc), cyl(xFace - 12, xFace, Rc * 0.9), ...sockets])) },
        { id: 'jaws', role: 'die', mesh: spin(mergeMeshes(jaws)) },
      ];
    },
    /** Chalk line along the bar: makes the rotation visible. */
    chalk: (id: string, x0: number, x1: number, r: number): SolidPart[] =>
      x1 - x0 < 3 || r < 2 ? [] : [{ id, role: 'tool', edges: false, mesh: spin(mergeMeshes([0, 1].map((i) => rotateMesh(boxSolid({ x0: X(x0), x1: X(x1), y0: R(r * 0.97), y1: R(r * 1.006), z0: -R(0.9), z1: R(0.9) }), 'x', i * Math.PI)))) }],
    centre: (x: number, r: number): SolidPart => ({ id: 'tailstock', role: 'ram', mesh: revolveProfile([P(x, 0), P(x + r * 1.35, r * 0.78), P(x + r * 1.35, r), P(x + r * 2.25, r), P(x + r * 2.25, r * 0.8), P(x + r * 4.2, r * 0.8), P(x + r * 4.2, 0)].map((q) => ({ x: X(q.x), r: R(q.y) })), { axis: 'x', segments: 40 }) }),
    /** Cutting force on the tool tip (down), surface speed over the top of the bar (towards the operator). */
    forceAt: (x: number, r: number, Fc: number): SolidVector => ({ from: V(X(x + 4), R(50), R(r + 5)), to: V(X(x + 4), R(3), R(r + 5)), kind: 'force', label: `F_c = ${force(Fc)}` }),
    speedAt: (x: number, r: number, v: number): SolidVector => ({ from: V(X(x), R(r + 6), -R(26)), to: V(X(x), R(r + 6), R(26)), kind: 'velocity', label: `V = ${fmt(v, 4)} m/min` }),
    at: (x: number, y: number, z: number) => V(X(x), R(y), R(z)),
  };
}
type Lathe = ReturnType<typeof lathe>;

/** Insert holder for turning: nose at (x, r), main edge at κ_r = 90°. */
const turningTool = (L: Lathe, x: number, r: number): SolidPart[] => {
  const q = (a: number, b: number) => P(x + a, r + b);
  return [
    { id: 'insert', role: 'insert', mesh: L.plan([q(0, 0), q(0, 21), q(21.5, 24), q(21.5, 3)], -6, 0) },
    { id: 'holder', role: 'ram', mesh: mergeMeshes([L.plan([q(2, 4), q(20, 6), q(29, 14), q(32, 30), q(32, 80), q(1, 80), q(1, 26)], -26, -6), L.plan([q(1, 25), q(29, 27), q(32, 32), q(32, 80), q(1, 80)], -6, 2)]) },
  ];
};

const cutting = (progress: number) => progress > 0.005 && progress < 0.999;
const chipW = (p: MachParams) => clamp(1.4 + p.f * 3, 1.4, 4.5);

function turningScene(p: MachParams, sol: MachSolution, progress: number, turns: number, opt: { maxR?: number; maxLen?: number; xFace?: number } = {}): Body {
  const f = turnFrame(p, progress, opt);
  const L = lathe(f.k, f.xFace, turns);
  const { R0, Rf, xTool } = f;
  return {
    name: p.mode === 'economics' ? 'turning pass of the speed study' : 'straight turning',
    uncut: true,
    parts: [
      ...L.chuck(R0, R0 + 22),
      { id: 'bar', role: 'work', mesh: L.cyl(f.xFace, xTool, R0), conserving: true },
      ...(f.xStart - xTool > 0.01 ? [{ id: 'machined', role: 'fresh' as const, mesh: L.cyl(xTool, f.xStart, Rf), conserving: true }] : []),
      ...L.chalk('mark', f.xFace + 20, xTool, R0),
      ...L.chalk('mark-cut', xTool, f.xStart, Rf),
      L.centre(f.xStart, Math.min(14, Rf * 0.7)),
      ...turningTool(L, xTool, Rf),
      ...(cutting(progress) ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xTool + 5, 1, Rf + 3), V(0.75, 0.75, 0.6), turns, { len: L.R(58), r: L.R(6), w: L.R(chipW(p)) }) }] : []),
    ],
    vectors: [
      L.forceAt(xTool, Rf, sol.Fc),
      { from: L.at(xTool - 6, 0, R0 + 26), to: L.at(xTool - 46, 0, R0 + 26), kind: 'velocity', label: `f = ${fmt(p.f, 3)} mm/rev` },
      ...(p.mode === 'economics' ? [] : [L.speedAt((f.xFace + 18 + Math.max(xTool, f.xFace + 40)) / 2, R0, sol.V_mmin)]),
    ],
    labels: [
      { at: L.at(f.xFace + 26, R0 * 0.7, R0 * 0.7), text: `Ø${fmt(p.D, 4)} work`, tone: 'dim' },
      ...(progress > 0.08 ? [{ at: L.at((xTool + 34 + f.xStart) / 2, -Rf * 0.2, Rf * 0.98), text: `Ø${fmt(p.D - 2 * p.d, 4)} machined`, tone: 'dim' as const }] : []),
      { at: L.at(xTool + 18, 2, Rf + 60), text: `Tool, depth of cut d = ${mm(p.d)}`, tone: 'part' },
    ],
    viewDir: V(0.3, 0.52, 0.8),
  };
}

function passesScene(p: MachParams, progress: number, turns: number): Body {
  const f = passFrame(p, progress);
  const L = lathe(f.k, f.xFace, turns);
  const { R, rAhead, rNow, rTool, xTool, pass } = f;
  const n = (p.plan as PassPlan).passes.length;
  const split = f.cutting ? Math.min(xTool, f.xStart) : f.xEnd;
  const Fc = passForce(p, pass);
  const kind = pass.kind === 'rough' ? 'roughing' : 'finishing';
  const free = (f.xStart + split) / 2;
  return {
    name: 'roughing and finishing passes',
    uncut: true,
    parts: [
      ...L.chuck(R, R + 22),
      { id: 'bar', role: 'work', mesh: L.cyl(f.xFace, f.xEnd, R), conserving: true },
      ...(split - f.xEnd > 0.01 ? [{ id: 'ahead', role: f.index === f.shown[0] ? ('work' as const) : ('fresh' as const), mesh: L.cyl(f.xEnd, split, rAhead), conserving: true }] : []),
      ...(f.xStart - split > 0.01 ? [{ id: 'machined', role: 'fresh' as const, mesh: L.cyl(split, f.xStart, rNow), conserving: true }] : []),
      ...L.chalk('mark', f.xFace + 20, f.xEnd, R),
      ...L.chalk('mark-ahead', f.xEnd, split, rAhead),
      ...L.chalk('mark-cut', split, f.xStart, rNow),
      L.centre(f.xStart, Math.min(14, ((f.k * (p.plan as PassPlan).passes[n - 1].D1) / 2) * 0.7)),
      ...turningTool(L, xTool, rTool),
      ...(f.cutting && f.u > 0.01 && f.u < 0.99 ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xTool + 5, 1, rNow + 3), V(0.75, 0.75, 0.6), turns, { len: L.R(58), r: L.R(6), w: L.R(clamp(1.4 + pass.f * 3, 1.4, 4.5)) }) }] : []),
    ],
    vectors: [
      ...(f.cutting ? [L.forceAt(xTool, rNow, Fc)] : []),
      { from: L.at(xTool + (f.cutting ? -6 : 34), 0, R + 26), to: L.at(xTool + (f.cutting ? -46 : 74), 0, R + 26), kind: 'velocity', label: f.cutting ? `f = ${fmt(pass.f, 3)} mm/rev` : 'return' },
    ],
    labels: [
      { at: L.at(f.xFace + 26, R * 0.7, R * 0.7), text: `Ø${fmt(p.D, 4)} stock`, tone: 'dim' },
      ...(f.xStart - split > 30 ? [{ at: L.at(free, rNow * 0.72, rNow * 0.69), text: `Ø${fmt(pass.D1, 4)} after pass ${f.index + 1} of ${n}`, tone: 'dim' as const }] : []),
      { at: L.at(xTool + 18, 2, rTool + 60), text: `Tool, ${kind}, d = ${mm(pass.d)}`, tone: 'part' },
    ],
    viewDir: V(0.3, 0.52, 0.8),
  };
}

function taperScene(p: MachParams, sol: MachSolution, progress: number, turns: number): Body {
  const f = taperFrame(p, progress);
  const L = lathe(f.k, LATHE.xFace, turns);
  const { halfR0: R0, xTool } = f;
  const half = (f.halfR0 - f.halfR1) / f.len;
  return {
    name: 'taper turning',
    uncut: true,
    parts: [
      ...L.chuck(R0, R0 + 22),
      { id: 'bar', role: 'work', mesh: L.cyl(LATHE.xFace, xTool, R0), conserving: true },
      ...(f.xStart - xTool > 0.01 ? [{ id: 'machined', role: 'fresh' as const, mesh: L.rev([P(xTool, 0), P(f.xStart, 0), P(f.xStart, f.halfR1), P(xTool, f.rTool)]), conserving: true }] : []),
      ...L.chalk('mark', LATHE.xFace + 20, xTool, R0),
      L.centre(f.xStart, Math.min(12, f.halfR1 * 0.7)),
      ...turningTool(L, xTool, f.rTool),
      ...(cutting(progress) ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xTool + 5, 1, f.rTool + 3), V(0.75, 0.75, 0.6), turns, { len: L.R(54), r: L.R(6), w: L.R(chipW(p)) }) }] : []),
    ],
    vectors: [
      L.forceAt(xTool, f.rTool, sol.Fc),
      { from: L.at(xTool - 6, 0, R0 + 26), to: L.at(xTool - 46, 0, R0 + 26 + 40 * half), kind: 'velocity', label: 'feed along the taper' },
      L.speedAt((LATHE.xFace + 18 + Math.max(xTool, LATHE.xFace + 40)) / 2, R0, sol.V_mmin),
    ],
    labels: [
      { at: L.at(LATHE.xFace + 26, R0 * 0.7, R0 * 0.7), text: `D₀ = Ø${fmt(p.D, 4)} mm`, tone: 'dim' },
      { at: L.at(f.xStart - 2, f.halfR1 * 0.7, f.halfR1 * 0.7), text: `D₁ = Ø${fmt(p.Dsmall, 4)} mm`, tone: 'dim' },
      ...(progress > 0.3 ? [{ at: L.at((xTool + 40 + f.xStart) / 2, 0, f.rAt((xTool + 40 + f.xStart) / 2)), text: `Half angle θ = ${fmt(sol.taperDeg, 3)}°`, tone: 'part' as const }] : []),
    ],
    viewDir: V(0.3, 0.52, 0.8),
  };
}

function facingScene(p: MachParams, sol: MachSolution, progress: number, turns: number): Body {
  const f = faceFrame(p, progress);
  const L = lathe(f.k, f.xFace, turns);
  const { R0, r, xCut, dPx } = f;
  const q = (a: number, b: number) => P(xCut + a, r + b);
  const skin = 0.4;
  return {
    name: 'facing',
    uncut: true,
    parts: [
      ...L.chuck(R0, R0 + 22),
      { id: 'bar', role: 'work', mesh: L.cyl(f.xFace, xCut - skin, R0), conserving: true },
      ...(R0 - r > 0.05
        ? [{ id: 'machined', role: 'fresh' as const, mesh: L.cyl(xCut - skin, xCut, R0), conserving: true }]
        : [{ id: 'skin', role: 'work' as const, mesh: L.cyl(xCut - skin, xCut, R0), conserving: true }]),
      ...(r > 0.4 ? [{ id: 'uncut', role: 'work' as const, mesh: L.cyl(xCut, xCut + dPx, r), conserving: true }] : []),
      ...L.chalk('mark', f.xFace + 20, xCut, R0),
      { id: 'insert', role: 'insert', mesh: L.plan([q(0.3, 0), q(21, 0), q(24, 21.5), q(3, 21.5)], -6, 0) },
      { id: 'holder', role: 'ram', mesh: mergeMeshes([L.plan([q(4, 4), q(20, 4), q(26, 22), q(32, 34), q(32, 92), q(5, 92), q(5, 22)], -26, -6), L.plan([q(5, 23), q(26, 23), q(32, 34), q(32, 92), q(5, 92)], -6, 2)]) },
      ...(cutting(progress) ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xCut + 5, 1, r + 2), V(0.8, 0.8, 0.2), turns, { len: L.R(50), r: L.R(5.5), w: L.R(chipW(p)) }) }] : []),
    ],
    vectors: [
      { from: L.at(xCut + 9, 50, r + 4), to: L.at(xCut + 9, 3, r + 4), kind: 'force', label: `F_c = ${force(sol.Fc)}` },
      { from: L.at(xCut + 46, 0, r + 66), to: L.at(xCut + 46, 0, r + 26), kind: 'velocity', label: `f = ${fmt(p.f, 3)} mm/rev` },
      L.speedAt((f.xFace + 18 + xCut) / 2, R0, sol.V_mmin),
    ],
    labels: [
      { at: L.at(f.xFace + 40, R0 * 0.7, R0 * 0.7), text: `Bar Ø${fmt(p.D, 4)} mm`, tone: 'dim' },
      ...(r > 6 ? [{ at: L.at(xCut + dPx, r * 0.5, 0), text: `Layer d = ${mm(p.d)}`, tone: 'dim' as const }] : []),
      ...(R0 - r > 12 ? [{ at: L.at(xCut, (R0 + r) / 2, 0), text: 'Faced surface', tone: 'part' as const }] : []),
    ],
    viewDir: V(0.72, 0.42, 0.6),
  };
}

function groovingScene(p: MachParams, sol: MachSolution, progress: number, turns: number): Body {
  const f = grooveFrame(p, progress);
  const L = lathe(f.k, LATHE.xFace, turns);
  const R0 = f.halfR0;
  const rIn = Math.max(0, R0 - f.depthPx);
  const [xG, xR] = [f.xG, f.xG + f.wPx];
  const skin = Math.min(0.5, rIn * 0.3);
  const head = Math.min(R0, f.k * p.d) + 16; // blade longer than the groove is deep
  const tip = xG + f.wPx / 2;
  const sw = Math.max(f.wPx + 12, 28) / 2;
  const t = (a: number, b: number) => P(tip + a, rIn + b);
  const bl = f.wPx / 2;
  const ease = Math.min(1.6, f.wPx * 0.05);
  const piece = L.cyl(xR, f.xBarR, R0);
  return {
    name: f.cutOff ? 'cutting off' : 'grooving',
    uncut: true,
    parts: [
      ...L.chuck(R0, R0 + 22),
      { id: 'bar', role: 'work', mesh: L.cyl(LATHE.xFace, xG, R0), conserving: true },
      ...(rIn > 0.4 ? [{ id: 'groove', role: progress > 0.005 ? ('fresh' as const) : ('work' as const), mesh: L.cyl(xG, xR, rIn), conserving: true }] : []),
      { id: 'end-piece', role: 'work', mesh: f.separated ? translateMesh(rotateMesh(piece, 'z', -0.16, L.at(xR, -R0, 0)), L.R(8), -L.R(22), 0) : piece, conserving: true },
      ...L.chalk('mark', LATHE.xFace + 20, xG, R0),
      ...(f.separated ? [] : L.chalk('mark-end', xR, f.xBarR, R0)),
      { id: 'insert', role: 'insert', mesh: L.plan([t(-bl, 0), t(bl, 0), t(bl - ease, 14), t(-bl + ease, 14)], -8, 0) },
      { id: 'holder', role: 'ram', mesh: mergeMeshes([L.plan([t(-bl + ease, 14), t(bl - ease, 14), t(bl - ease, head + 1), t(-bl + ease, head + 1)], -22, 0), L.plan([t(-sw, head), t(sw, head), t(sw, head + 66), t(-sw, head + 66)], -26, 2)]) },
      ...(cutting(progress) ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(tip, 1, rIn + skin + 4), V(0.15, 1, 0.75), turns, { len: L.R(44), r: L.R(clamp(f.wPx * 0.3, 3, 8)), w: L.R(chipW(p)) }) }] : []),
    ],
    vectors: [
      { from: L.at(tip + bl + 8, 50, rIn + 8), to: L.at(tip + bl + 8, 3, rIn + 8), kind: 'force', label: `F_c = ${force(sol.Fc)}` },
      { from: L.at(tip + sw + 12, 0, R0 + 70), to: L.at(tip + sw + 12, 0, R0 + 30), kind: 'velocity', label: `f = ${fmt(p.f, 3)} mm/rev` },
      L.speedAt((LATHE.xFace + 18 + xG) / 2, R0, sol.V_mmin),
    ],
    labels: [
      { at: L.at(LATHE.xFace + 36, R0 * 0.7, R0 * 0.7), text: `Bar Ø${fmt(p.D, 4)} mm`, tone: 'dim' },
      { at: L.at(tip, 0, rIn + head + 30), text: `Blade, w = ${mm(p.wMill)}`, tone: 'part' },
      ...(f.separated ? [{ at: L.at(f.xBarR, -16, 0), text: 'Part cut off', tone: 'part' as const }] : f.depthPx > 4 ? [{ at: L.at(tip, rIn * 0.98, rIn * 0.2), text: `Groove Ø${fmt(Math.max(0, p.D - 2 * p.d * progress), 4)} mm now`, tone: 'dim' as const }] : []),
    ],
    viewDir: V(0.36, 0.5, 0.8),
  };
}

function threadingScene(p: MachParams, sol: MachSolution, progress: number): Body {
  const f = threadFrame(p, progress);
  const L = lathe(f.k, LATHE.xFace, f.turns);
  const { R, pitchPx: pp, hPx, xTool } = f;
  const relief = [f.xEnd - 0.8 * pp, f.xEnd + 0.12 * pp];
  // the groove root passes the tool side (+z, 90°) at rootPhase + n·pitch and turns by one revolution per pitch
  const rootAngle = (x: number) => Math.PI / 2 + (TAU * (x - f.rootPhase)) / pp;
  const piece = (id: string, x0: number, x1: number, h: number): SolidPart[] => {
    if (x1 - x0 < 0.05) return [];
    if (h < 0.05) return [{ id, role: 'work', mesh: L.cyl(x0, x1, R), conserving: true }];
    const twist = (TAU * (x1 - x0)) / pp;
    return [{ id, role: 'fresh', edges: false, conserving: true, mesh: twistExtrude(threadSection(R / f.k, h / f.k, pp / f.k), { x0: L.X(x0), x1: L.X(x1), axis: 'x', twist, phase: rootAngle(x0), slices: Math.max(2, Math.ceil((twist / TAU) * 20)) }) }];
  };
  const split = f.cutting ? clamp(xTool, relief[1], f.xStart) : relief[1];
  const t = (a: number, b: number) => P(xTool + a, f.rTool + b);
  const v = 14 * Math.tan(30 * DEG);
  return {
    name: 'single-point threading',
    uncut: true,
    parts: [
      ...L.chuck(R, R + 22),
      { id: 'bar', role: 'work', mesh: L.cyl(LATHE.xFace, relief[0], R), conserving: true },
      { id: 'run-out', role: 'fresh', mesh: L.cyl(relief[0], relief[1], R - hPx - 2), conserving: true },
      ...piece('thread-ahead', relief[1], split, f.cutting ? f.hAhead : f.hNow),
      ...piece('thread', split, f.xStart, f.hNow),
      ...L.chalk('mark', LATHE.xFace + 20, relief[0], R),
      L.centre(f.xStart, Math.min(12, R * 0.6)),
      { id: 'insert', role: 'insert', mesh: L.plan([t(0, 0), t(v, 14), t(v + 3, 30), t(-v - 3, 30), t(-v, 14)], -7, 0) },
      { id: 'holder', role: 'ram', mesh: L.plan([t(-15, 28), t(15, 28), t(15, 96), t(-15, 96)], -26, 2) },
      ...(f.cutting && progress > 0.003 && progress < 0.999 ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xTool + 2, 1, f.rTool + 5), V(0.6, 0.9, 0.6), f.turns, { len: L.R(34), r: L.R(4), w: L.R(1.8) }) }] : []),
    ],
    vectors: [
      ...(f.cutting ? [L.forceAt(xTool, f.rTool, sol.Fc)] : []),
      { from: L.at(xTool + (f.cutting ? -20 : 20), 0, R + 42), to: L.at(xTool + (f.cutting ? -58 : 58), 0, R + 42), kind: 'velocity', label: f.cutting ? `p = ${fmt(p.threadPitch, 3)} mm/rev` : 'rapid return' },
    ],
    labels: [
      { at: L.at(f.xStart - 10, -R * 0.5, R * 0.8), text: `Thread Ø${fmt(p.D, 4)} × ${fmt(p.threadPitch, 3)} mm, h = ${mm(sol.threadDepth)}`, tone: 'dim' },
      { at: L.at((relief[0] + relief[1]) / 2, R - hPx - 2, 0), text: 'Run-out groove', tone: 'part' },
    ],
    viewDir: V(0.26, 0.5, 0.82),
  };
}

function boringScene(p: MachParams, sol: MachSolution, progress: number, turns: number, o: SolidOptions): Body {
  const f = boreFrame(p, progress);
  const xF = LATHE.xFace;
  const L = lathe(f.k, xF, turns);
  const { r0, r1, Rout, xTool } = f;
  const q = (x: number, z: number) => P(x, z);
  return {
    name: 'boring',
    parts: [
      ...L.chuck(Rout, Rout + 16),
      { id: 'part', role: 'work', mesh: L.rev([P(xF, r0), P(xTool, r0), P(xTool, r1), P(f.xStart, r1), P(f.xStart, Rout), P(xF, Rout)], o.cutaway), conserving: true, opacity: o.cutaway ? undefined : 0.4 },
      { id: 'bar', role: 'ram', mesh: L.cyl(xTool + 5, f.xStart + 96, f.barR) },
      { id: 'holder', role: 'frame', mesh: L.cyl(f.xStart + 52, f.xStart + 96, f.barR + 12) },
      { id: 'insert', role: 'insert', mesh: L.plan([q(xTool, r1), q(xTool + 18, r1 - 5), q(xTool + 20, f.barR * 0.2), q(xTool, f.barR * 0.2)], -6, 0.2) },
      ...(cutting(progress) ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xTool + 6, 2, r1 - 5), V(1, 0.75, -0.1), turns, { len: L.R(40), r: L.R(4.5), w: L.R(chipW(p)) }) }] : []),
    ],
    vectors: [
      { from: L.at(xTool + 8, 46, r1 - 5), to: L.at(xTool + 8, 3, r1 - 5), kind: 'force', label: `F_c = ${force(sol.Fc)}` },
      { from: L.at(f.xStart + 46, f.barR + 12, 0), to: L.at(f.xStart + 8, f.barR + 12, 0), kind: 'velocity', label: `f = ${fmt(p.f, 3)} mm/rev` },
    ],
    labels: [
      { at: L.at((xF + 24 + xTool) / 2, -2, (r0 + Rout) / 2), text: `Bore Ø${fmt(p.D, 4)} mm`, tone: 'dim' },
      ...(f.xStart - xTool > 30 ? [{ at: L.at((xTool + f.xStart) / 2 + 8, -1, (r1 + Rout) / 2), text: `Ø${fmt(p.D + 2 * p.d, 4)} mm after the pass`, tone: 'dim' as const }] : []),
      { at: L.at(f.xStart + 30, f.barR * 0.5, f.barR * 0.8), text: 'Boring bar', tone: 'part' },
    ],
    viewDir: V(0.42, 0.56, 0.72),
  };
}

// ───────────────────────────── drilling ─────────────────────────────

/** Section of a two-flute drill of radius 1. */
const fluteSection = (): Pt[] =>
  Array.from({ length: 44 }, (_, i) => {
    const a = (i / 44) * TAU;
    const b = a % Math.PI;
    const land = 42 * DEG;
    const r = b <= land ? 1 : 1 - 0.6 * Math.sin((Math.PI * (b - land)) / (Math.PI - land)) ** 0.75;
    return P(r * Math.cos(a), r * Math.sin(a));
  });

function drillingScene(p: MachParams, sol: MachSolution, progress: number, turns: number, o: SolidOptions): Body {
  const f = drillFrame(p, progress);
  const { halfW: hw, coneH, shift, travel } = f;
  const k = (2 * hw) / p.D;
  const ts = hw / coneH;
  const y = (v: number) => -v / k; // v = depth below the top face (px)
  const Rw = Math.max(86, hw * 2.4);
  const depth = travel + 34;
  const rho = Math.min(hw, shift * ts);
  const hole = shift < 0.01 ? [P(0, 0)] : shift < coneH ? [P(0, shift), P(rho, 0)] : [P(0, shift), P(hw, shift - coneH), P(hw, 0)];
  const prof = [...hole, P(Rw, 0), P(Rw, depth), P(0, depth)];
  const body = travel + 16; // fluted length above the point
  const lead = Math.max(20, hw * 4.2);
  const unit = fluteSection().map((q) => P((q.x * hw) / k, (q.y * hw) / k));
  // right-hand helix, turning clockwise seen from above: the flutes carry the chips up
  const spin = -TAU * turns;
  const yTip = y(shift);
  const point = twistExtrude(unit, { x0: yTip, x1: yTip + coneH / k, axis: 'y', twist: (TAU * coneH) / lead, phase: spin, slices: 10, scaleAt: (u) => u });
  const flutes = twistExtrude(unit, { x0: yTip + coneH / k, x1: yTip + (coneH + body) / k, axis: 'y', twist: (TAU * body) / lead, phase: spin + (TAU * coneH) / lead, slices: Math.ceil((body / lead) * 26) + 2 });
  const top = shift - coneH - body;
  const cyl = (a: number, b: number, r: number) => cylinderSolid({ x0: y(Math.max(a, b)), x1: y(Math.min(a, b)), r: r / k, axis: 'y', segments: 48 });
  const keys = [0, 1, 2].map((i) => rotateMesh(boxSolid({ x0: ((hw + 12) * 0.8) / k, x1: (hw + 14) / k, y0: y(top - 18), y1: y(top - 26), z0: -3 / k, z1: 3 / k }), 'y', spin + (i * TAU) / 3));
  const chips = shift > 3 && progress < 0.999 ? [1, -1].map((s) => curl(V((s * hw * 0.75) / k, y(-2), 0), V(s * 0.8, 1, 0.35 * s), turns + (s > 0 ? 0 : 0.5), { len: 40 / k, r: 5 / k, w: clamp(1.4 + p.f * 3, 1.4, 4) / k })) : [];
  return {
    name: 'drilling',
    parts: [
      { id: 'part', role: 'work', mesh: revolveProfile(prof.map((q) => ({ x: y(q.y), r: q.x / k })), { axis: 'y', cutaway: o.cutaway, segments: 72 }), conserving: true, opacity: o.cutaway ? undefined : 0.4 },
      { id: 'table', role: 'frame', mesh: cyl(depth, depth + 14, Rw + 18) },
      { id: 'drill', role: 'tool', mesh: mergeMeshes([point, flutes]), edges: false },
      { id: 'drill-chuck', role: 'ram', mesh: mergeMeshes([cyl(top, top - 10, hw * 0.92), cyl(top - 10, top - 36, hw + 12), cyl(top - 36, top - 52, hw * 0.8 + 4), ...keys]) },
      ...(chips.length ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(chips) }] : []),
    ],
    vectors: [{ from: V(0, y(top - 100), 0), to: V(0, y(top - 56), 0), kind: 'velocity', label: `feed ${fmt(sol.feedRate_mmmin, 4)} mm/min` }],
    labels: [
      { at: V((hw * 0.6) / k, y(-18), (hw * 0.6) / k), text: `Twist drill Ø${fmt(p.D, 4)} mm, ${fmt(p.point, 3)}°`, tone: 'part' },
      ...(shift > coneH + 6 ? [{ at: V((hw * 1.02) / k, y((shift - coneH) * 0.6), 0), text: p.drillPath === 'clearance' ? `Hole, drill point ${mm(shift / k)} deep` : `Hole, depth now ${mm(Math.max(0, (shift - coneH) / k))}`, tone: 'dim' as const }] : []),
      ...(shift < -2 ? [{ at: V(0, yTip, 0), text: `${mm((-shift / f.gap) * sol.clear)} above the surface`, tone: 'dim' as const }] : []),
      { at: V((Rw * 0.8) / k, y(depth * 0.8), 0), text: 'Workpiece', tone: 'part' },
    ],
    viewDir: V(0.6, 0.42, 0.76),
  };
}

// ───────────────────────────── milling ─────────────────────────────

/** Width across the picture: very wide or narrow cuts are shown shortened or enlarged. */
const shownWidth = (w: number, ref: number) => {
  const s = clamp(w, ref * 0.12, ref * 0.9);
  return { w: s, note: s < w * 0.999 ? `width ${mm(w, 4)} shortened` : s > w * 1.001 ? 'width enlarged' : undefined };
};

function millingScene(p: MachParams, sol: MachSolution, progress: number): Body {
  const revs = revolutions(p, sol);
  const f = millFrame(p, revs.vis, progress);
  const { k, r } = f;
  const { w, note } = shownWidth(p.wMill, (f.x1 - f.x0 + r) / k);
  const X = (x: number) => (x - f.x0) / k;
  const Y = (y: number) => -(y - f.ySurfCut) / k;
  const z = w / 2;
  const yBot = f.ySurfCut + 40;
  const n = clamp(Math.round(p.zTeeth), 1, 24);
  const sg = p.climb ? 1 : -1;
  const section = cutterTeeth(r / k, f.angle, n, p.climb).outline.map((q) => P(q.x, -q.y));
  const ext = Math.max(0.06 * w, 6 / k);
  const at = (m: TriangleMesh) => translateMesh(m, X(f.xC), Y(f.yC), 0);
  const rod = (a: number, b: number, rr: number) => cylinderSolid({ x0: a, x1: b, r: rr / k, axis: 'z', segments: 40 });
  const box = (x0: number, x1: number, ya: number, yb: number, zz: number) => boxSolid({ x0: X(x0), x1: X(x1), y0: Y(yb), y1: Y(ya), z0: -zz, z1: zz });
  const engaged = f.xC + f.A > f.x0 && f.xC < f.x1 && progress < 0.999;
  const xOut = p.climb ? f.xC : f.xC + f.A;
  const chips = engaged ? [-0.3, 0.05, 0.36].map((u, i) => curl(V(X(xOut) + (p.climb ? -6 : 4) / k, Y(p.climb ? f.ySurfCut : f.ySurfUncut) + 3 / k, u * w), V(p.climb ? -1 : 0.9, 0.75 + 0.2 * i, u), revs.vis * progress * 2 + i * 0.3, { len: 22 / k, r: 4.5 / k, w: 2 / k })) : [];
  return {
    name: p.climb ? 'climb (down) milling' : 'conventional (up) milling',
    scaleNote: note,
    uncut: true,
    parts: [
      { id: 'part', role: 'work', mesh: extrudePolygon([P(f.x0, yBot), ...f.surface, P(f.x1, yBot)].map((q) => P(X(q.x), Y(q.y))), { z0: -z, z1: z }), conserving: true },
      { id: 'table', role: 'frame', mesh: box(f.x0 - 60, f.x1 + 60, yBot, yBot + 20, z * 1.25) },
      { id: 'vice', role: 'die', mesh: mergeMeshes([box(f.x0 - 16, f.x0, yBot - 26, yBot, z * 1.1), box(f.x1, f.x1 + 16, yBot - 26, yBot, z * 1.1)]) },
      { id: 'cutter', role: 'tool', mesh: at(twistExtrude(section, { x0: -z - ext, x1: z + ext, axis: 'z', twist: 0.35 * sg, phase: -0.175 * sg, slices: 10 })) },
      { id: 'arbor', role: 'ram', mesh: at(mergeMeshes([rod(-z * 1.5 - 30 / k, z * 1.25 + 14 / k, Math.max(6, r * 0.26)), rod(z + ext, z + ext + 5 / k, r * 0.46), rod(-z - ext - 5 / k, -z - ext, r * 0.46)])) },
      ...(chips.length ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(chips) }] : []),
    ],
    vectors: [
      { from: V(X(f.xC - 20), Y(f.yC - r - 16), z), to: V(X(f.xC + 24), Y(f.yC - r - 16), z), kind: 'velocity', label: `feed ${fmt(sol.feedRate_mmmin, 4)} mm/min, relative to the work` },
      { from: V(X(f.xC + (p.climb ? r + 10 : -r - 10)), Y(f.yC) + 22 / k, z), to: V(X(f.xC + (p.climb ? r + 10 : -r - 10)), Y(f.yC) - 22 / k, z), kind: 'velocity', label: `V = ${fmt(sol.V_mmin, 4)} m/min` },
    ],
    labels: [
      { at: V(X(f.xC), Y(f.yC), z * 1.25 + 14 / k), text: `Slab mill Ø${fmt(p.D, 4)} mm, ${p.zTeeth} teeth`, tone: 'part' },
      { at: V(X(f.x1) - 8 / k, Y((f.ySurfUncut + f.ySurfCut) / 2), z), text: `d = ${mm(p.d)}`, tone: 'dim' },
      { at: V(X(f.x1), Y(yBot - 32), 0), text: `w = ${mm(p.wMill)}`, tone: 'dim' },
    ],
    viewDir: V(0.4, 0.46, 0.8),
  };
}

/** End mill at the side of the part: the plan view of the 2D drawing, z towards its lower edge. */
function endMillingScene(p: MachParams, sol: MachSolution, progress: number): Body {
  const revs = revolutions(p, sol);
  const f = endMillFrame(p, revs.vis, progress);
  const { k, r, w } = f;
  const R = r / k;
  const D = 2 * R;
  const sg = p.climb ? 1 : -1; // side of the stock, as in the plan view
  const X = (x: number) => (x - f.x0) / k;
  const Z = (q: number) => (sg * (r - q)) / k;
  const Lp = X(f.x1);
  const h = clamp(p.d, 0.06 * D, 2.2 * D);
  const note = h < p.d * 0.999 ? `axial depth ${mm(p.d, 4)} shortened` : h > p.d * 1.001 ? 'axial depth enlarged' : undefined;
  const floor = Math.max(0.32 * D, 0.4 * h);
  const body = 44 / k;
  const zOut = sg * (R + body);
  // L-section of the part (z, y), swept along the feed
  const section = [P(Z(w), -floor), P(zOut, -floor), P(zOut, h), P(Z(0), h), P(Z(0), 0), P(Z(w), 0)].map((q) => P(-q.x, q.y));
  const part = rotateMesh(extrudePolygon(section, { z0: 0, z1: Lp }), 'y', Math.PI / 2);
  const left = f.front.some((q) => q.x < f.x1 - 1e-3 * r);
  const n = clamp(Math.round(p.zTeeth), 1, 12);
  // right-hand cutter, clockwise seen from above: every tooth has its gullet ahead of it
  const flute = cutterTeeth(R, 0, n, true, { depth: 0.36, rake: 12 }).outline.map((q) => P(q.x, -q.y));
  const cx = X(f.xC);
  const top = h + Math.max(0.35 * D, 0.25 * h);
  const cutter = twistExtrude(flute, { x0: 0, x1: top, axis: 'y', twist: (top / (Math.PI * D * 1.75)) * TAU, phase: -f.turn, slices: Math.max(8, Math.ceil((top / D) * 12)) });
  const cyl = (a: number, b: number, rr: number) => cylinderSolid({ x0: a, x1: b, r: rr, axis: 'y', segments: 48 });
  const cutNow = f.xC + r > f.x0 && f.xC < f.x1 && progress > 0.002 && progress < 0.998;
  const reach = Math.sqrt(Math.max(0, r * r - (r - w) ** 2));
  const out = p.climb ? V(cx, h, Z(0)) : V(X(f.xC + reach), h, Z(w));
  const chips = cutNow ? [0, 1, 2].map((i) => curl(V(out.x + (p.climb ? -4 : 4) / k, h * (0.4 + 0.3 * i) + 2 / k, out.z - (sg * 4) / k), V(p.climb ? -0.9 : 0.8, 0.7 + 0.2 * i, -sg * 0.6), (f.turn / TAU) * 2 + i * 0.3, { len: 22 / k, r: 4.5 / k, w: 2 / k })) : [];
  const jaw = boxSolid({ x0: -8 / k, x1: Lp + 8 / k, y0: -floor, y1: h * 0.55, z0: Math.min(zOut, zOut + (sg * 14) / k), z1: Math.max(zOut, zOut + (sg * 14) / k) });
  return {
    name: p.climb ? 'end milling, climb (down) milling' : 'end milling, conventional (up) milling',
    scaleNote: note,
    uncut: true,
    parts: [
      { id: 'part', role: 'work', mesh: part, conserving: true },
      ...(left ? [{ id: 'layer', role: 'work' as const, conserving: true, mesh: plate([...f.front.map((q) => P(X(q.x), Z(q.y))), P(Lp, Z(w)), P(Lp, Z(0))], 0, h) }] : []),
      { id: 'jaw', role: 'die', mesh: jaw },
      { id: 'cutter', role: 'tool', mesh: translateMesh(cutter, cx, 0, 0) },
      { id: 'shank', role: 'ram', mesh: translateMesh(mergeMeshes([cyl(top, top + 0.85 * D, R * 0.86), cyl(top + 0.85 * D, top + 1.15 * D, R * 1.12)]), cx, 0, 0) },
      ...(chips.length ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(chips) }] : []),
    ],
    vectors: [
      { from: V(cx - 22 / k, top + 1.3 * D, 0), to: V(cx + 22 / k, top + 1.3 * D, 0), kind: 'velocity', label: `feed ${fmt(sol.feedRate_mmmin, 4)} mm/min, relative to the work` },
    ],
    labels: [
      { at: V(cx + R * 0.6, top + 0.25 * D, -sg * R * 0.6), text: `End mill Ø${fmt(p.D, 4)} mm, ${p.zTeeth} teeth`, tone: 'part' },
      ...(left ? [{ at: V(Lp, h / 2, Z(w)), text: `d = ${mm(p.d)} (axial)`, tone: 'dim' as const }, { at: V(Lp, h, Z(w / 2)), text: `w = ${mm(p.wMill)} (radial)`, tone: 'dim' as const }] : []),
      ...(X(f.front[0].x) - R > 0.22 * Lp ? [{ at: V((X(f.front[0].x) - R) * 0.4, h * 0.5, Z(0)), text: 'Finished wall', tone: 'part' as const }] : []),
    ],
    viewDir: V(0.45, 0.62, -sg * 0.64),
  };
}

function faceMillingScene(p: MachParams, sol: MachSolution, progress: number): Body {
  const revs = revolutions(p, sol);
  const f = faceMillFrame(p, revs.vis, progress);
  const { k, R } = f;
  const X = (x: number) => (x - f.x0) / k;
  const Y = (y: number) => -(y - f.yCut) / k;
  const { w, note } = shownWidth(p.wMill, (f.x1 - f.x0 + 2 * R) / k);
  const z = w / 2;
  const Rm = R / k;
  const yBot = f.yCut + 36;
  const n = clamp(Math.round(p.zTeeth), 1, 24);
  // the layer still to be cut ends at the arc swept by the cutter
  const rim = Array.from({ length: 49 }, (_, i) => {
    const zz = lerp(z, -z, i / 48);
    const x = Math.abs(zz) < Rm ? X(f.xMill) + Math.sqrt(Rm * Rm - zz * zz) : 0;
    return P(clamp(x, 0, X(f.x1)), zz);
  });
  const left = rim.some((q) => q.x < X(f.x1) - 1e-3);
  const cx = X(f.xMill);
  const turn = -f.theta; // clockwise seen from above
  const cyl = (a: number, b: number, r: number) => cylinderSolid({ x0: Y(Math.max(a, b)), x1: Y(Math.min(a, b)), r: r / k, axis: 'y', segments: 56 });
  const yb = f.yCut - 8;
  const body = revolveProfile([P(0, yb), P(R, yb), P(R - 2, yb - 38), P(R * 0.45, yb - 38), P(R * 0.45, yb - 50), P(0, yb - 50)].map((q) => ({ x: Y(q.y), r: q.x / k })), { axis: 'y', segments: 64 });
  const inserts = Array.from({ length: n }, (_, i) => rotateMesh(boxSolid({ x0: (R - Math.min(13, R * 0.3)) / k, x1: (R - 0.4) / k, y0: Y(f.yCut), y1: Y(yb - 9), z0: -4 / k, z1: 4 / k }), 'y', turn - (TAU * i) / n));
  const fresh = X(f.xCut);
  const box = (x0: number, x1: number, ya: number, yb_: number, zz: number) => boxSolid({ x0: X(x0), x1: X(x1), y0: Y(yb_), y1: Y(ya), z0: -zz, z1: zz });
  const cutNow = f.xMill + R > f.x0 && f.xMill - R * Math.cos(f.half) < f.x1 && progress < 0.999;
  const chips = cutNow ? [-0.5, 0, 0.5].map((u, i) => {
    const a = u * f.half;
    return curl(V(cx + (Rm + 5 / k) * Math.cos(a), Y(f.yUncut) + 3 / k, (Rm + 5 / k) * Math.sin(a)), V(Math.cos(a), 0.8, Math.sin(a) + 0.3), revs.vis * progress * 2 + i * 0.3, { len: 22 / k, r: 4.5 / k, w: 2 / k });
  }) : [];
  return {
    name: 'face milling',
    scaleNote: note,
    uncut: true,
    parts: [
      { id: 'part', role: fresh > 0.5 ? 'fresh' : 'work', mesh: box(f.x0, f.x1, f.yCut, yBot, z), conserving: true },
      ...(left ? [{ id: 'layer', role: 'work' as const, conserving: true, mesh: plate([P(X(f.x1), -z), P(X(f.x1), z), ...rim], 0, Y(f.yUncut)) }] : []),
      { id: 'table', role: 'frame', mesh: box(f.x0 - 60, f.x1 + 60, yBot, yBot + 18, z * 1.25) },
      { id: 'vice', role: 'die', mesh: mergeMeshes([box(f.x0 - 16, f.x0, yBot - 24, yBot, z * 1.1), box(f.x1, f.x1 + 16, yBot - 24, yBot, z * 1.1)]) },
      { id: 'cutter', role: 'tool', mesh: translateMesh(body, cx, 0, 0) },
      { id: 'inserts', role: 'insert', mesh: translateMesh(mergeMeshes(inserts), cx, 0, 0) },
      { id: 'spindle', role: 'ram', mesh: translateMesh(cyl(yb - 50, yb - 96, Math.min(18, R * 0.5)), cx, 0, 0) },
      ...(chips.length ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(chips) }] : []),
    ],
    vectors: [{ from: V(cx - 22 / k, Y(yb - 112), 0), to: V(cx + 22 / k, Y(yb - 112), 0), kind: 'velocity', label: `feed ${fmt(sol.feedRate_mmmin, 4)} mm/min, relative to the work` }],
    labels: [
      { at: V(cx + Rm * 0.7, Y(yb - 22), Rm * 0.7), text: `Face mill Ø${fmt(p.D, 4)} mm, ${p.zTeeth} inserts`, tone: 'part' },
      ...(left ? [{ at: V(X(f.x1), Y((f.yCut + f.yUncut) / 2), 0), text: `d = ${mm(p.d)}`, tone: 'dim' as const }] : []),
      { at: V(X(f.x1), Y(f.yCut + 22), z * 0.5), text: `w = ${mm(p.wMill)}`, tone: 'dim' },
    ],
    viewDir: V(0.42, 0.6, 0.7),
  };
}

// ───────────────────────────── broaching ─────────────────────────────

function broachingScene(p: MachParams, sol: MachSolution, progress: number): Body {
  const f = broachFrame(p, sol, progress);
  const k = f.spacing / p.pitch;
  const X = (x: number) => (x - 380) / k;
  const Y = (y: number) => -(y - f.ySurf) / k;
  const { w, note } = shownWidth(p.wMill, (f.xPartR - f.xPartL + 60) / k);
  const z = w / 2;
  const sp = f.spacing;
  const tips = [...f.teeth].reverse().map((t) => P(t.x, f.ySurf + t.depth));
  const yRoot = f.ySurf + f.teeth[0].depth - Math.max(sp * 0.5, f.rise * 2);
  const yTop = yRoot - 30;
  const edge = broachEdge(tips, sp, yRoot, f.xB, f.xB + f.len);
  const ext = (pts: readonly Pt[], zz: number) => extrudePolygon(pts.map((q) => P(X(q.x), Y(q.y))), { z0: -zz, z1: zz });
  const yBot = f.ySurf + 64;
  const chips = f.teeth.flatMap((t) => {
    const cut = clamp(Math.min(t.x, f.xPartR) - f.xPartL, 0, f.xPartR - f.xPartL);
    if (cut <= 0) return [];
    const r = Math.min(sp * 0.18, 1 + Math.sqrt((cut * f.rise) / Math.PI) * 0.4);
    return [translateMesh(cylinderSolid({ x0: -z * 0.96, x1: z * 0.96, r: r / k, axis: 'z', segments: 18 }), X(t.x + sp * 0.2), Y(yRoot + sp * 0.22), 0)];
  });
  const rod = (a: number, b: number) => translateMesh(cylinderSolid({ x0: X(a), x1: X(b), r: Math.min(11 / k, z * 0.8), axis: 'x', segments: 32 }), 0, Y((yTop + yRoot) / 2), 0);
  return {
    name: 'surface broaching',
    scaleNote: note,
    uncut: true,
    parts: [
      { id: 'part', role: 'work', mesh: ext([P(f.xPartL, yBot), ...f.surface, P(f.xPartR, yBot)], z), conserving: true },
      { id: 'fixture', role: 'die', mesh: mergeMeshes([ext([P(f.xPartL - 30, yBot), P(f.xPartR + 48, yBot), P(f.xPartR + 48, yBot + 18), P(f.xPartL - 30, yBot + 18)], z * 1.2), ext([P(f.xPartR, f.ySurf + 42), P(f.xPartR + 20, f.ySurf + 42), P(f.xPartR + 20, yBot), P(f.xPartR, yBot)], z * 1.1)]) },
      { id: 'broach', role: 'tool', mesh: ext([P(f.xB, yTop), P(f.xB + f.len, yTop), ...edge.slice().reverse()], z * 1.04) },
      { id: 'pull-rods', role: 'ram', mesh: mergeMeshes([rod(f.xB - 40, f.xB), rod(f.xB + f.len, f.xB + f.len + 56)]) },
      ...(chips.length ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes(chips) }] : []),
    ],
    vectors: [
      { from: V(X(f.xB + f.len + 60), Y((yTop + yRoot) / 2), 0), to: V(X(f.xB + f.len + 108), Y((yTop + yRoot) / 2), 0), kind: 'force', label: `Pull F = ${force(sol.Fc)}` },
      { from: V(X(f.xB + f.len * 0.4), Y(yTop - 14), 0), to: V(X(f.xB + f.len * 0.4 + 44), Y(yTop - 14), 0), kind: 'velocity', label: `V = ${fmt(p.Vbroach, 3)} m/min` },
    ],
    labels: [
      { at: V(X(f.xB + f.len * 0.75), Y((yTop + yRoot) / 2), z * 1.04), text: `Broach, pitch ${mm(p.pitch)}, rise ${mm(p.f)} per tooth`, tone: 'part' },
      { at: V(X((f.xPartL + f.xPartR) / 2), Y(f.ySurf + 48), z), text: `Workpiece, l = ${mm(p.Lcut, 4)}`, tone: 'dim' },
    ],
    viewDir: V(0.3, 0.32, 0.88),
  };
}

// ───────────────────────────── all operations ─────────────────────────────

export function machiningSolid(p: MachParams, sol: MachSolution, progress: number, o: SolidOptions, e: EconInputs): SolidScene {
  const flat = machiningDrawing(p, sol, progress, e);
  const turns = p.mode === 'economics' ? sweepTurns(p, sol, e, progress) : revolutions(p, sol).vis * progress;
  const body = ((): Body => {
    switch (p.mode) {
      case 'passes': return passesScene(p, progress, turns);
      case 'taper': return taperScene(p, sol, progress, turns);
      case 'facing': return facingScene(p, sol, progress, turns);
      case 'grooving': return groovingScene(p, sol, progress, turns);
      case 'threading': return threadingScene(p, sol, progress);
      case 'boring': return boringScene(p, sol, progress, turns, o);
      case 'drilling': return drillingScene(p, sol, progress, turns, o);
      case 'milling': return millingScene(p, sol, progress);
      case 'end_milling': return endMillingScene(p, sol, progress);
      case 'face_milling': return faceMillingScene(p, sol, progress);
      case 'broaching': return broachingScene(p, sol, progress);
      case 'economics': return turningScene(p, sol, progress, turns, { maxR: 44, maxLen: 200, xFace: 64 });
      default: return turningScene(p, sol, progress, turns);
    }
  })();
  const { name, scaleNote, ...rest } = body;
  // the tool has left the cut at the end of the pass
  const vectors = body.vectors?.filter((v) => progress < 0.999 || v.kind !== 'force');
  const labels: SolidLabel[] = body.labels ?? [];
  return {
    ...rest,
    vectors,
    labels,
    hud: (flat.hud ?? []) as [string, string][],
    stages: flat.stages as [string, number][] | undefined,
    view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`,
    scale: scaleNote ? `${flat.scale}, ${scaleNote}` : flat.scale,
  };
}
