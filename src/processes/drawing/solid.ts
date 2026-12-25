/**
 * 3D scenes of the wire, rod and tube drawing variants. Sections and motion are those of the 2D view (scene.ts, px),
 * divided by its scale k, so lengths are millimetres and both views always show the same state. The data strip, the
 * stages and the note on what is enlarged are taken from the 2D drawing as well.
 */
import { markerXs } from '../../core/kinematics';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import type { Pt } from '../../core/geometry2d';
import { clamp } from '../../core/numeric';
import {
  boxSolid,
  cylinderSolid,
  extrudePolygon,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  translateMesh,
  tubeSolid,
  type ProfilePt,
  type SolidLabel,
  type SolidOptions,
  type SolidPart,
  type SolidScene,
  type SolidVector,
  type TriangleMesh,
} from '../../core/solid3d';
import { drawingDrawing } from './draw';
import type { DrawParams, DrawProcessType, DrawSolution, PassResult } from './index';
import { T_LOAD, dieProfile, passFrame, passScene, productPieces, productRadius, strainAt, tandemFrame, tandemScene, type PassFrame, type PassScene, type Station } from './scene';

const NAMES: Record<DrawProcessType, string> = {
  wire_single: 'rod and wire drawing',
  wire_tandem: 'tandem wire drawing',
  tube_sinking: 'tube sinking',
  tube_fixed_plug: 'tube drawing on a fixed plug',
  tube_floating_plug: 'tube drawing on a floating plug',
  tube_moving_mandrel: 'tube drawing on a moving mandrel',
};

const title = (o: SolidOptions, kind: DrawProcessType) => `${o.cutaway ? '3D cutaway' : '3D view'}, ${NAMES[kind]}`;

/** Thin rings scribed on the stock: equal volume between them, so they move apart where the stock speeds up. */
function scribed(xs: readonly number[], w: number, radius: (x: number) => number, toX: (x: number) => number, k: number, cutaway: boolean): TriangleMesh {
  return mergeMeshes(xs.map((x) => {
    const r = radius(x) / k;
    return tubeSolid({ x0: toX(x - w / 2), x1: toX(x + w / 2), rInner: r * 0.97, rOuter: r * 1.008, axis: 'x', cutaway, segments: cutaway ? 36 : 48 });
  }));
}

// ───────────────────────────── one die ─────────────────────────────

function internalTool(sc: PassScene, f: PassFrame, rev: (pts: readonly Pt[], cut: boolean) => TriangleMesh): { parts: SolidPart[]; label?: { x: number; r: number; text: string } } {
  const { riF, xE, xL } = sc;
  const r = Math.min(riF, sc.ri0);
  const q = (x: number, y: number): Pt => ({ x, y });
  if (sc.kind === 'tube_fixed_plug') {
    const x1 = Math.min(sc.xTouch, xE - 4) - 10;
    const rod = Math.max(1.6, r * 0.42);
    const x0 = Math.min(sc.back0, 18) - 22;
    return {
      parts: [
        { id: 'tie-rod', role: 'ram', mesh: rev([q(x0, 0), q(x1 - 12, 0), q(x1 - 12, rod), q(x0, rod)], false) },
        { id: 'anchor', role: 'frame', mesh: rev([q(x0 - 12, 0), q(x0, 0), q(x0, sc.h0 * 1.15), q(x0 - 12, sc.h0 * 1.15)], false) },
        { id: 'plug', role: 'mandrel', mesh: rev([q(x1 - 14, 0), q(xL + 5, 0), q(xL + 5, Math.max(0.4 * r, r - 2)), q(xL + 3, r), q(x1, r), q(x1 - 10, Math.max(rod, r - 2)), q(x1 - 14, rod)], false) },
      ],
      label: { x: x1 - 4, r, text: 'Fixed plug on a tie rod' },
    };
  }
  if (sc.kind === 'tube_floating_plug') {
    const cap = sc.tool(-1e4);
    const beta = sc.tool(xE - 1) - sc.tool(xE) || 0.05;
    const xq = cap > r + 0.3 ? xE - (cap - r) / beta : xE - 20;
    const b = clamp(cap * 1.3, 16, 44);
    const n = Math.min(2.5, cap * 0.3);
    return {
      parts: [{ id: 'plug', role: 'mandrel', mesh: rev([q(xq - b, 0), q(xL + 5, 0), q(xL + 5, Math.max(0.4 * r, r - 2)), q(xL + 3, r), q(xE, r), q(xq, cap), q(xq - b + 3, cap), q(xq - b, cap - n)], false) }],
      label: { x: xq - b * 0.5, r: cap, text: 'Floating plug, held by the cone' },
    };
  }
  if (sc.kind === 'tube_moving_mandrel') {
    const a = sc.mandrel0 + f.outTravel + f.gap;
    return {
      parts: [{ id: 'mandrel', role: 'mandrel', mesh: rev([q(a, 0), q(f.front + 4, 0), q(f.front + 4, r), q(a, r)], false) }],
      label: { x: a + 10, r, text: 'Mandrel moves with the drawn tube' },
    };
  }
  return { parts: [] };
}

function singleDie(p: DrawParams, sol: DrawSolution, progress: number, o: SolidOptions, eMax: number): SolidScene {
  const sc = passScene(p, sol);
  const f = passFrame(sc, progress);
  const { k, xC, xE, xL, h0, hf, tube, kind } = sc;
  const X = (x: number) => (x - xE) / k;
  const half = (pts: readonly Pt[]): ProfilePt[] => pts.map((v) => ({ x: X(v.x), r: v.y / k }));
  const rev = (pts: readonly Pt[], cut = o.cutaway) => revolveProfile(half(pts), { axis: 'x', cutaway: cut, segments: cut ? 45 : 60 });
  const parts: SolidPart[] = [];

  productPieces(sc, f).forEach((piece, i) => {
    const profile = piece.map((v): ProfilePt => ({ x: X(v.x), r: v.y / k, strain: strainAt(sc, v.x, sol.eps) }));
    parts.push({ id: `stock-${i}`, role: 'work', mesh: revolveProfile(profile, { axis: 'x', cutaway: o.cutaway, segments: o.cutaway ? 45 : 60, strainMax: o.strain ? eMax : undefined }), conserving: true });
  });
  const pitch = clamp(h0 / 2, 12, 24);
  const shown = (x: number) => x + (f.parted && f.neck && x > f.neck.x ? f.gap : 0);
  const xs = markerXs(sc.map, f.inTravel + sc.back0 + pitch * 0.5, pitch, f.back + 1, f.front - f.gap - 1).filter((x) => !f.neck || Math.abs(x - f.neck.x) > 2.5 * f.neck.w);
  if (xs.length > 0) parts.push({ id: 'scribed-rings', role: 'tool', edges: false, mesh: scribed(xs.map(shown), 1.1, (x) => sc.ro(x), X, k, o.cutaway) });

  const d = dieProfile(xC, xE, xL, h0, hf, sc.alpha, 1);
  const seeThrough = o.cutaway ? undefined : 0.35;
  parts.push(
    { id: 'lubricant', role: 'fluid', edges: false, opacity: 0.5, mesh: rev(d.oil) },
    { id: 'nib', role: 'tool', mesh: rev(d.nib), opacity: seeThrough },
    { id: 'casing', role: 'die', mesh: rev(d.casing), opacity: seeThrough },
    { id: 'bolster', role: 'die2', opacity: seeThrough, mesh: rev([{ x: d.xBack, y: hf + 18 }, { x: d.xBack + 15, y: hf + 18 }, { x: d.xBack + 15, y: d.rOut + 8 }, { x: d.xBack, y: d.rOut + 8 }]) },
  );
  const tool = internalTool(sc, f, rev);
  parts.push(...tool.parts);

  // draw-bench carriage: two wedge jaws that grip tighter the harder the product pulls
  const b = (hf + 18) / k;
  const jaw = (q: number) => extrudePolygon(
    [{ x: -24, y: hf }, { x: 2, y: hf }, { x: 2, y: hf + 6 }, { x: -24, y: hf + 20 }].map((v) => ({ x: X(f.front + v.x), y: (q * v.y) / k })),
    { z0: -b * 0.6, z1: b * 0.6 },
  );
  parts.push(
    { id: 'jaws', role: 'tool', mesh: mergeMeshes([jaw(1), jaw(-1)]) },
    { id: 'carriage', role: 'frame', mesh: boxSolid({ x0: X(f.front + 4.5), x1: X(f.front + 30), y0: -b, y1: b, z0: -b, z1: b }) },
  );

  const ref = sc.broken ? sol.YfExit * sol.Af : sol.F;
  const vectors: SolidVector[] = [];
  if (f.load > 0.02) vectors.push({ from: { x: X(f.front + 32), y: 0, z: 0 }, to: { x: X(f.front + 32 + 16 + 34 * f.load), y: 0, z: 0 }, kind: 'force', label: `F = ${fmtScaled(scaleForce(ref * f.load), 3)}` });
  if (!sc.broken && progress > T_LOAD) {
    const y = (h0 + 20) / k;
    vectors.push({ from: { x: X(f.back), y, z: 0 }, to: { x: X(f.back + 26), y, z: 0 }, kind: 'velocity', label: `v₀ = ${fmt(sol.vEntry, 3)} m/s` });
    const x0 = f.front - 14;
    const yo = (hf + 32) / k;
    vectors.push({ from: { x: X(x0), y: yo, z: 0 }, to: { x: X(x0 + clamp(26 * sc.R, 26, 70)), y: yo, z: 0 }, kind: 'velocity', label: `v = ${fmt(p.vExit, 3)} m/s` });
  }
  const size = (D: number, t?: number) => (tube ? `Ø${fmt(D, 3)} × ${fmt(t ?? 0, 3)} mm` : `Ø${fmt(D, 3)} mm`);
  const at = (x: number, y: number, z = 0) => ({ x: X(x), y: y / k, z: z / k });
  const labels: SolidLabel[] = [
    { at: at((f.back + d.xFace) / 2, -h0), text: size(p.D0, p.t0), tone: 'dim' },
    { at: at((xC + xL) / 2, (hf + d.rB + 10) / 2, 0), text: `Carbide die, 2α = ${fmt(2 * p.alpha, 3)}°`, tone: 'part' },
  ];
  if (f.neck) labels.push({ at: at(f.neck.x + f.gap / 2, productRadius(sc, f, f.neck.x - 0.01)), text: f.parted ? 'Ductile fracture' : 'Necking: σ reaches Y_f', tone: 'part' });
  else labels.push({ at: at((d.xBack + f.front) / 2 + 4, -hf), text: size(p.Df, p.tf), tone: 'dim' });
  if (tool.label) labels.push({ at: at(tool.label.x, tool.label.r * 0.7, tool.label.r * 0.7), text: tool.label.text, tone: 'part' });

  return { parts, vectors, labels, hud: [], view: title(o, kind), viewDir: { x: 0.34, y: 0.42, z: 0.84 } };
}

// ───────────────────────────── tandem machine ─────────────────────────────

function tandem(p: DrawParams, passes: readonly PassResult[], progress: number, o: SolidOptions, eMax: number): SolidScene {
  const sc = tandemScene(p, passes);
  const f = tandemFrame(sc, progress);
  const { k, y0, stations, map } = sc;
  const last = stations[stations.length - 1];
  const fail = sc.fail >= 0 ? (stations.find((s) => s.pass.index === sc.fail + 1) as Station) : undefined;
  const X = (x: number) => x / k;
  const eOut = (s: Station) => (p.anneal ? s.pass.eps : s.pass.epsPre + s.pass.eps);
  const strainMax = o.strain ? eMax : undefined;
  const parts: SolidPart[] = [];
  const x0 = 4;

  // wire between the cut-outs of the picture and the fracture
  const cuts: [number, number][] = stations.flatMap((s) => (s.gap ? [s.gap] : []));
  if (f.parted && fail) cuts.push([sc.xFailTail, f.tail]);
  cuts.sort((a, b) => a[0] - b[0]);
  const ends = [x0, ...cuts.flat(), last.c.x];
  for (let i = 0; i + 1 < ends.length; i += 2) {
    const [a, b] = [ends[i], ends[i + 1]];
    if (b - a < 0.5) continue;
    const xs = new Set([a, b]);
    for (const s of stations) for (let j = 0; j <= 8; j++) { const x = s.x0 + ((s.x1 - s.x0) * j) / 8; if (x > a && x < b) xs.add(x); }
    for (const s of stations) for (const x of [s.x0 - 0.01, s.x1 + 0.01]) if (x > a && x < b) xs.add(x);
    const l = [...xs].sort((u, v) => u - v);
    const prof: ProfilePt[] = [{ x: X(a), r: 0, strain: sc.eps(a + 0.01) }, { x: X(b), r: 0, strain: sc.eps(b - 0.01) }, ...l.reverse().map((x) => ({ x: X(x), r: sc.half(x === b ? x - 0.01 : x + 0.001) / k, strain: sc.eps(x === b ? x - 0.01 : x + 0.001) }))];
    parts.push({ id: `wire-${i / 2}`, role: 'work', mesh: revolveProfile(prof, { axis: 'x', segments: 28, strainMax }) });
    const travel = fail && a < sc.xFailTail && a < fail.x1 ? f.up : f.down;
    const marks = markerXs(map, travel, 30, a + 2, b - 2);
    if (marks.length > 0) parts.push({ id: `marks-${i / 2}`, role: 'tool', edges: false, mesh: scribed(marks, 1.6, (x) => sc.half(x), X, k, false) });
  }

  const labels: SolidLabel[] = [];
  const vectors: SolidVector[] = [];
  stations.forEach((s, j) => {
    const c = { x: X(s.c.x), y: -(s.c.y - y0) / k };
    const r = s.r / k;
    const w = s.hout / k;
    const turns = 3;
    const wid = Math.max(turns * 2.1 * w + 2 * w, r * 0.3);
    const flange = r * 0.12;
    const drum = (z0: number, z1: number, rr: number) => cylinderSolid({ x0: z0, x1: z1, r: rr, axis: 'z', segments: 56 });
    const bolts = [0, 1, 2].map((i) => translateMesh(cylinderSolid({ x0: 0, x1: flange * 1.8, r: r * 0.13, axis: 'z', segments: 18 }), r * 0.6 * Math.cos((2 * Math.PI * i) / 3), r * 0.6 * Math.sin((2 * Math.PI * i) / 3), w * 1.3));
    // the wire turns on the drum without slip; seen from the front the top moves with the wire, i.e. clockwise
    const turn = rotateMesh(mergeMeshes([drum(w * 1.3 - wid, w * 1.3, r), drum(w * 1.3, w * 1.3 + flange, r * 0.94), drum(w * 1.3 - wid - flange, w * 1.3 - wid, r + 2.2 * w), ...bolts]), 'z', (-f.spin[j].deg * Math.PI) / 180);
    parts.push({ id: `drum-${s.pass.index}`, role: s.last ? 'ram' : 'die', mesh: translateMesh(turn, c.x, c.y, 0) });
    const circle = Array.from({ length: 14 }, (_, i) => ({ x: w * Math.cos((2 * Math.PI * i) / 14), r: r + w + w * Math.sin((2 * Math.PI * i) / 14), strain: eOut(s) }));
    const coils = Array.from({ length: turns }, (_, i) => revolveProfile(circle.map((q) => ({ ...q, x: q.x - i * 2.1 * w })), { axis: 'z', segments: 60, strainMax }));
    parts.push({ id: `coil-${s.pass.index}`, role: 'work', edges: false, mesh: translateMesh(mergeMeshes(coils), c.x, c.y, 0) });

    const d = dieProfile(s.x0, s.x1, s.x1 + 7, s.hin, s.hout, Math.atan2(s.hin - s.hout, s.x1 - s.x0), 0.62);
    const rev = (pts: readonly Pt[]) => revolveProfile(pts.map((v) => ({ x: X(v.x), r: v.y / k })), { axis: 'x', cutaway: o.cutaway, segments: 36 });
    const seeThrough = o.cutaway ? undefined : 0.45;
    parts.push({ id: `nib-${s.pass.index}`, role: 'tool', mesh: rev(d.nib), opacity: seeThrough }, { id: `casing-${s.pass.index}`, role: 'die2', mesh: rev(d.casing), opacity: seeThrough });
    labels.push({ at: { x: X((d.xFace + d.xBack) / 2), y: d.rOut / k, z: 0 }, text: `Die ${s.pass.index}: Ø${fmt(s.pass.Dout, 3)} mm`, tone: 'dim' });
    labels.push({ at: { x: c.x, y: c.y - r * 0.45, z: w * 1.3 + flange }, text: `${s.last ? 'Bull block' : `Capstan ${s.pass.index}`}, ${fmt(s.pass.vOut, 3)} m/s`, tone: 'part' });
    if (s.gap) labels.push({ at: { x: X((s.gap[0] + s.gap[1]) / 2), y: 0, z: 0 }, text: `${s.skipped} ${s.skipped > 1 ? 'dies' : 'die'} not shown`, tone: 'muted' });
  });
  const yv = (stations[0].hin + 16) / k;
  if (!(fail && f.parted)) vectors.push({ from: { x: X(x0), y: yv, z: 0 }, to: { x: X(x0 + 24), y: yv, z: 0 }, kind: 'velocity', label: `v₀ = ${fmt(passes[0].vEntry, 3)} m/s` });
  if (fail && f.parted) labels.push({ at: { x: X(sc.xFailTail + 2), y: 0, z: 0 }, text: `Wire breaks behind die ${fail.pass.index}`, tone: 'part' });
  return { parts, vectors, labels, hud: [], view: title(o, 'wire_tandem'), viewDir: { x: 0.22, y: 0.3, z: 0.92 } };
}

// ───────────────────────────── all variants ─────────────────────────────

export function drawingSolid(p: DrawParams, sol: DrawSolution, tan: { passes: PassResult[]; Ptotal: number } | null, progress: number, o: SolidOptions, eMax: number): SolidScene {
  const flat = drawingDrawing(p, sol, tan, progress, { strain: false, eMax });
  const s = tan ? tandem(p, tan.passes, progress, o, eMax) : singleDie(p, sol, progress, o, eMax);
  return {
    ...s,
    hud: (flat.hud ?? []) as [string, string][],
    stages: flat.stages as [string, number][] | undefined,
    scale: flat.scale,
    strainMax: eMax,
    strainNote: `Homogeneous strain ε = ln(A₀/A_f) = ${fmt(sol.eps, 3)}`,
  };
}
