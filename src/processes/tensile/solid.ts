/**
 * 3D scenes of the material tests. Specimens, indenters and motions are the tested frames of scene.ts (px) divided by the
 * scale k, so lengths are millimetres; the two indentation tests with a diamond and the rotating-beam machine keep the
 * sheet units, as each has its own magnification. Loads, data strip and stages come from the 2D drawing of the same state.
 */
import { fmt } from '../../core/format';
import type { Pt } from '../../core/geometry2d';
import { DEG, clamp, linspace } from '../../core/numeric';
import {
  boxSolid,
  cylinderSolid,
  extrudePolygon,
  loftX,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  sphereSolid,
  translateMesh,
  tubeSolid,
  wireAlong,
  type ProfilePt,
  type SolidLabel,
  type SolidOptions,
  type SolidPart,
  type SolidRole,
  type SolidScene,
  type SolidVector,
  type TriangleMesh,
  type Vec3,
} from '../../core/solid3d';
import { force, type TestDrawing } from './plot';
import {
  HOURGLASS,
  VICKERS_HALF,
  barOutline,
  barrelRadius,
  brinellSurface,
  compressionPlanes,
  hourglassRadius,
  rockwellCone,
  scribedRings,
  type TensionFrame,
  type compressionFrame,
  type creepFrame,
  type fatigueFrame,
  type hardnessFrame,
  type rockwellFrame,
  type torsionFrame,
  type vickersFrame,
} from './scene';

type Frame<F extends (...a: never[]) => unknown> = ReturnType<F>;

/** What is on the machine; the frames are those of the 2D drawing. */
export type TestSpec =
  | { kind: 'tension'; f: TensionFrame; measured: boolean; loadKnown: boolean }
  | { kind: 'press'; tests: { f: Frame<typeof compressionFrame>; name?: string; load: number; hot?: boolean }[]; mu: number }
  | { kind: 'torsion'; f: Frame<typeof torsionFrame>; r: number; t: number; l: number; T: number }
  | { kind: 'brinell'; f: Frame<typeof hardnessFrame>; D: number; d: number; P: number }
  | { kind: 'diamond'; v: Frame<typeof vickersFrame>; r: Frame<typeof rockwellFrame>; d: number; P: number }
  | { kind: 'fatigue'; f: Frame<typeof fatigueFrame> }
  | { kind: 'creep'; f: Frame<typeof creepFrame>; hot: boolean; W: number };

interface Kit {
  parts: SolidPart[];
  vectors: SolidVector[];
  labels: SolidLabel[];
  o: SolidOptions;
  /** Full scale of the strain colours. */
  eMax: number;
}
type Body = Pick<SolidScene, 'view' | 'scale' | 'uncut' | 'viewDir'>;

const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const P = (x: number, y: number): Pt => ({ x, y });
const TAU = 2 * Math.PI;

/** Box given by any two opposite corners. */
const box = (a: Vec3, b: Vec3) => boxSolid({ x0: a.x, x1: b.x, y0: a.y, y1: b.y, z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) });

// ───────────────────────────── tension ─────────────────────────────

/** Half sections (x, r) of the bar: one piece, or the cup and the cone after the fracture. The gage part keeps its volume. */
export function gagePieces(f: TensionFrame, x0: number): Pt[][] {
  const b = barOutline(f, x0);
  const top = b.top;
  if (f.gap <= 0) return [[P(x0, 0), ...top, P(b.xR, 0)]];
  const xLip = b.xN + b.lip;
  const rLip = b.rAt(xLip);
  return [
    [P(x0, 0), ...top.filter((q) => q.x < xLip - 1e-6), P(xLip, rLip), P(b.xN, b.rN - b.lip), P(b.xN, 0)],
    [P(b.xN, 0), P(b.xN, b.rN - b.lip), P(xLip, rLip), ...top.filter((q) => q.x > xLip + 1e-6), P(b.xR, 0)].map((q) => P(q.x + f.gap, q.y)),
  ];
}

function tension(k: Kit, s: Extract<TestSpec, { kind: 'tension' }>, load: number | undefined): Body {
  const { f } = s;
  const u = 1 / f.k;
  const b = barOutline(f, 0);
  const g = f.gap;
  const xR = b.xR + g; // right gage mark
  const { rg, rEnd } = b;
  const strain = (r: number) => (k.o.strain ? 2 * Math.log(f.r0 / Math.max(r, 1e-9)) : undefined);
  const sMax = k.o.strain ? k.eMax : undefined;
  const turn = (pts: readonly Pt[]): TriangleMesh => revolveProfile(pts.map((q) => ({ x: q.x * u, r: q.y * u })), { axis: 'x', cutaway: k.o.cutaway, segments: 60 });
  // points on the axis take the strain of their section
  const pieces = gagePieces(f, 0).map((pts) => {
    const n = pts.length;
    return revolveProfile(pts.map((q, i): ProfilePt => ({ x: q.x * u, r: q.y * u, strain: strain(q.y > 0 ? q.y : i === 0 ? pts[1].y : pts[n - 2].y) })), { axis: 'x', segments: 72, strainMax: sMax });
  });
  pieces.forEach((mesh, i) => k.parts.push({ id: i ? 'part-cone' : 'part', role: 'work', conserving: true, mesh }));
  const head = (d: 1 | -1): Pt[] => (d < 0 ? [P(-82, 0), P(-82, rg), ...b.filletL, P(0, rEnd), P(0, 0)] : [P(xR, 0), P(xR, rEnd), ...b.filletR.map((q) => P(q.x + g, q.y)), P(xR + 82, rg), P(xR + 82, 0)]);
  for (const d of [-1, 1] as const) k.parts.push({ id: d < 0 ? 'head-left' : 'head-right', role: 'work', mesh: revolveProfile(head(d).map((q) => ({ x: q.x * u, r: q.y * u, strain: 0 })), { axis: 'x', segments: 72, strainMax: sMax }) });
  // circumferential rings: every slice between two rings keeps its volume
  const xLip = b.xN + b.lip;
  const rings = scribedRings(f.profile, 10).map((x) => x + b.dx).filter((x) => g <= 0 || x < b.xN - 2 || x > xLip + 2);
  if (rings.length) k.parts.push({ id: 'rings', role: 'tool', edges: false, mesh: mergeMeshes(rings.map((x) => {
    const at = x + (g > 0 && x > b.xN ? g : 0);
    const w = Math.min(0.5, (f.xR - f.xL) / 60);
    return tubeSolid({ x0: (at - w) * u, x1: (at + w) * u, rInner: b.rAt(x) * 0.96 * u, rOuter: b.rAt(x) * 1.006 * u, segments: 72 });
  })) });

  // wedge grips: the cone presses the jaws on the head, harder the more the bar is pulled
  const grip = (face: number, d: 1 | -1) => {
    const q = (x: number, r: number) => P(face + d * x, r);
    k.parts.push(
      { id: `grip${d}`, role: 'die', mesh: turn([q(0, rg + 28), q(74, rg + 28), q(74, 0), q(56, 0), q(56, rg + 8), q(0, rg + 18)]) },
      { id: `jaws${d}`, role: 'tool', mesh: turn([q(2, rg), q(54, rg), q(54, rg + 8.4), q(2, rg + 17.6)]) },
    );
  };
  grip(-30, -1);
  grip(xR + 30, 1);
  const rod = (x0: number, x1: number, r: number) => cylinderSolid({ x0: x0 * u, x1: x1 * u, r: r * u, segments: 40 });
  const xc = xR + 104;
  const z = (rg + 34) * u;
  k.parts.push(
    { id: 'crosshead', role: 'frame', mesh: box(V(-130 * u, -z, -z), V(-116 * u, z, z)) },
    { id: 'rod-left', role: 'ram', mesh: rod(-116, -104, 13) },
    { id: 'rod-right', role: 'ram', mesh: rod(xc, xc + 12, 9) },
    { id: 'load-cell', role: 'frame', mesh: rod(xc + 12, xc + 50, 20) },
  );
  // clip-on extensometer
  const ye = Math.max(f.r0, 16) + 36;
  const len0 = ((f.xR - f.xL) / (1 + f.e)) * 0.46;
  const bar = (x0: number, x1: number, y0: number, y1: number, w: number) => box(V(x0 * u, y0 * u, -w * u), V(x1 * u, y1 * u, w * u));
  const knife = (x: number) => extrudePolygon([P(x - 4, ye - 12), P(x + 4, ye - 12), P(x + 1.6, rEnd + 4), P(x, rEnd), P(x - 1.6, rEnd + 4)].map((q) => P(q.x * u, q.y * u)), { z0: -5 * u, z1: 5 * u });
  const arm = xR - 8 > 9 ? [bar(8, xR - 8, ye - 8, ye - 4, 3)] : [];
  k.parts.push(
    { id: 'extensometer', role: 'insert', mesh: bar(-4, Math.max(5, len0 - 4), ye - 12, ye, 7) },
    { id: 'extensometer-arm', role: 'ram', mesh: mergeMeshes([...arm, knife(0), knife(xR), bar(xR - 4, xR + 4, ye - 12, ye - 1, 5)]) },
  );
  const pulled = load === undefined || load > 0;
  if (!s.loadKnown || pulled) k.vectors.push({ from: V((xc + 54) * u, 0, 0), to: V((xc + 98) * u, 0, 0), kind: 'force', label: s.loadKnown ? `P = ${force(load ?? 0)}` : 'P not given' });
  k.labels.push(
    { at: V((xR * 0.3) * u, -rEnd * u, 0), text: s.measured ? `${g > 0 ? 'pieces fitted together: l_f' : 'gage length l'} = ${fmt(f.l, 4)} mm` : 'elongation not measured', tone: 'dim' },
    { at: V(b.xN * u, -b.rN * 0.7 * u, b.rN * 0.7 * u), text: `Ø${fmt((2 * b.rN) * u, 3)} mm`, tone: 'dim' },
    { at: V(4 * u, ye * u, 0), text: s.measured ? `Extensometer, Δl = ${fmt(f.l - f.l / (1 + f.e), 3)} mm` : 'Extensometer', tone: 'part' },
    { at: V((xc + 31) * u, -20 * u, 0), text: 'Load cell', tone: 'part' },
    { at: V(-70 * u, (rg + 28) * u, 0), text: 'Wedge grip', tone: 'part' },
  );
  if (g > 0) k.labels.push({ at: V((b.xN + g * 0.6) * u, b.rN * 0.3 * u, b.rN * 0.5 * u), text: 'Cup and cone, 45° shear lips', tone: 'part' });
  return { view: 'tension test, grips in section', viewDir: V(0.34, 0.36, 0.87) };
}

// ───────────────────────────── compression ─────────────────────────────

function press(k: Kit, s: Extract<TestSpec, { kind: 'press' }>): Body {
  const cut = k.o.cutaway; // the platens are opened, the specimen stays whole to show its side
  const seg = cut ? 54 : 72;
  const two = s.tests.length > 1;
  s.tests.forEach(({ f, name, load, hot }, n) => {
    const id = (t: string) => (n ? `${t}-${n + 1}` : t);
    const u = 1 / f.scale;
    const rMid = barrelRadius(f.rEnd, f.ctrl, 0.5);
    const hw = Math.max(77, 1.18 * f.rEnd);
    const X = two ? (n ? 1 : -1) * hw * 1.22 * u : 0;
    const put = (m: TriangleMesh) => (X ? translateMesh(m, X, 0, 0) : m);
    const turn = (pts: readonly Pt[]) => put(revolveProfile(pts.map((q) => ({ x: q.y * u, r: q.x * u })), { axis: 'y', cutaway: cut, segments: seg }));
    const disc = (y0: number, y1: number, r: number) => turn([P(0, y0), P(r, y0), P(r, y1), P(0, y1)]);
    const strain = (r: number) => (k.o.strain ? Math.max(0, 2 * Math.log(r / (f.r0 || 1))) : undefined);
    const vs = linspace(0, 1, 25);
    const R = (v: number) => barrelRadius(f.rEnd, f.ctrl, v);
    k.parts.push({
      id: id('part'),
      role: hot ? 'hot' : 'work',
      conserving: true,
      mesh: put(revolveProfile([{ x: 0, r: 0, strain: strain(R(0)) }, ...vs.map((v) => ({ x: v * f.hPx * u, r: R(v) * u, strain: strain(R(v)) })), { x: f.hPx * u, r: 0, strain: strain(R(1)) }], { axis: 'y', segments: 72, strainMax: k.o.strain ? k.eMax : undefined })),
    });
    // scribed planes: equal slices of the undeformed cylinder
    const w = Math.min(0.35, f.hPx / 60);
    k.parts.push({ id: id('rings'), role: 'tool', edges: false, mesh: put(mergeMeshes(compressionPlanes(f.rEnd, f.ctrl, 8).map((v) => tubeSolid({ x0: (v * f.hPx - w) * u, x1: (v * f.hPx + w) * u, rInner: R(v) * 0.97 * u, rOuter: R(v) * 1.004 * u, axis: 'y', segments: 72 })))) });
    const y = f.hPx + f.approachGap * 0.9;
    const cap = (r: number, y0: number) => Array.from({ length: 13 }, (_, i) => P(r * Math.cos((i / 12) * (Math.PI / 2)), y0 + r * Math.sin((i / 12) * (Math.PI / 2))));
    const seat = cap(17.4, y + 15);
    k.parts.push(
      { id: id('platen'), role: 'tool', mesh: disc(y, y + 15, hw) },
      { id: id('seat'), role: 'insert', mesh: turn([P(0, y + 15), ...seat]) },
      { id: id('ram'), role: 'ram', mesh: turn([...seat.slice(4).map((q) => P(q.x * 1.02, q.y + 0.35)).reverse(), P(27, y + 23), P(27, y + 39), P(16, y + 39), P(16, y + 78), P(0, y + 78)]) },
      { id: id('base'), role: 'tool', mesh: disc(-15, 0, hw) },
      { id: id('bed'), role: 'frame', mesh: disc(-28, -15, hw * 0.72) },
    );
    const side = X - hw * 0.5 * u;
    const yTop = (y + 15) * u;
    if (f.inContact) k.vectors.push({ from: V(side, yTop + 34 * u, hw * 0.35 * u), to: V(side, yTop + 1.5 * u, hw * 0.35 * u), kind: 'force', label: `F = ${force(load)}` });
    else k.vectors.push({ from: V(side, yTop + 30 * u, hw * 0.35 * u), to: V(side, yTop + 8 * u, hw * 0.35 * u), kind: 'velocity' });
    k.labels.push(
      { at: V(X + rMid * u, f.hPx * 0.5 * u, 0), text: `h = ${fmt(f.h, 3)} mm, Ø${fmt(2 * rMid * u, 3)} mm`, tone: 'dim' },
      ...(name ? [{ at: V(X, (y + 78) * u, 0), text: name, tone: 'part' as const }] : []),
      ...(n === 0 ? [{ at: V(X + hw * 0.9 * u, (y + 8) * u, 0), text: 'Platen', tone: 'part' as const }, { at: V(X - 27 * u, (y + 30) * u, 0), text: 'Spherical seat', tone: 'part' as const }] : []),
    );
  });
  return { view: two ? 'two upsetting tests at equal strain' : 'upsetting test', viewDir: V(0.5, 0.3, 0.8) };
}

// ───────────────────────────── torsion ─────────────────────────────

function torsion(k: Kit, s: Extract<TestSpec, { kind: 'torsion' }>): Body {
  const { f } = s;
  const cut = k.o.cutaway; // only the chucks are opened: the lines on the tube show the twist
  const u = 1 / f.k;
  const seg = cut ? 54 : 72;
  const ro = (s.r + s.t / 2) * f.k;
  const ri = Math.max(0, s.r - s.t / 2) * f.k;
  const L = f.barL;
  const rg = ro + 10;
  const xB = L * 0.56;
  const strain = k.o.strain ? f.gamma : undefined;
  const tube = (x0: number, x1: number) => revolveProfile([P(x0, ri), P(x1, ri), P(x1, ro), P(x0, ro)].map((q) => ({ x: q.x * u, r: q.y * u, strain })), { axis: 'x', segments: 72, strainMax: k.o.strain ? k.eMax : undefined });
  const g = f.gap;
  if (f.broken) k.parts.push({ id: 'part', role: 'work', conserving: true, mesh: tube(0, xB) }, { id: 'part-right', role: 'work', conserving: true, mesh: tube(xB + g, L + g) });
  else k.parts.push({ id: 'part', role: 'work', conserving: true, mesh: tube(0, L) });
  // thicker ends, fixed head on the left, turning head on the right
  const end = (x: number, d: 1 | -1) => {
    const q = (a: number, r: number) => ({ x: (x + d * a) * u, r: r * u, strain: 0 });
    const fil = Array.from({ length: 9 }, (_, i) => q(13 * Math.sin((i / 8) * (Math.PI / 2)), ro + (rg - ro) * (1 - Math.cos((i / 8) * (Math.PI / 2)))));
    return revolveProfile([q(0, ri), ...fil, q(64, rg), q(64, ri)], { axis: 'x', segments: 72, strainMax: k.o.strain ? k.eMax : undefined });
  };
  k.parts.push({ id: 'end-left', role: 'work', mesh: end(0, -1) }, { id: 'end-right', role: 'work', mesh: end(L + g, 1) });
  const chuck = (x: number, d: 1 | -1, phi: number) => {
    const X = (a: number) => (x + d * a) * u;
    const jaw = box(V(X(20), (rg + 0.4) * u, -7 * u), V(X(52), (rg + 12) * u, 7 * u));
    const body = tubeSolid({ x0: Math.min(X(28), X(66)), x1: Math.max(X(28), X(66)), rInner: (rg + 12) * u, rOuter: (rg + 22) * u, axis: 'x', cutaway: cut, segments: seg });
    const back = cylinderSolid({ x0: Math.min(X(66), X(84)), x1: Math.max(X(66), X(84)), r: (rg + 22) * u, axis: 'x', segments: 60 });
    const name = d < 0 ? 'left' : 'right';
    // three jaws; a key on the rim shows the rotation
    const key = box(V(X(68), (rg + 21) * u, -4 * u), V(X(82), (rg + 26) * u, 4 * u));
    k.parts.push(
      { id: `chuck-${name}`, role: 'die', mesh: mergeMeshes([body, back]) },
      { id: `jaws-${name}`, role: 'tool', mesh: mergeMeshes([0, 1, 2].map((i) => rotateMesh(jaw, 'x', -phi + 0.9 + (i * TAU) / 3))) },
      { id: `spindle-${name}`, role: 'ram', mesh: mergeMeshes([cylinderSolid({ x0: Math.min(X(84), X(112)), x1: Math.max(X(84), X(112)), r: rg * 0.62 * u, axis: 'x', segments: 40 }), rotateMesh(key, 'x', -phi + 0.9)]) },
    );
  };
  chuck(0, -1, 0);
  chuck(L + g, 1, f.phi);
  const zf = (rg + 30) * u;
  k.parts.push({ id: 'crosshead', role: 'frame', mesh: box(V(-128 * u, -zf, -zf), V(-112 * u, zf, zf)) });
  // axial lines scribed on the tube become helices: the angle grows linearly from the fixed head
  const N = Math.min(400, Math.max(40, Math.ceil(Math.abs(f.phi) * 14)));
  const helix = (i: number, r: number): TriangleMesh[] => {
    const at = (x: number) => {
      const a = (i * TAU) / 12 + 0.12 - (f.phi * x) / L;
      const shift = f.broken && x > xB ? g : 0;
      return V((x + shift) * u, (ro + 0.1) * Math.cos(a) * u, (ro + 0.1) * Math.sin(a) * u);
    };
    const xs = linspace(0, L, N + 1);
    const runs = f.broken ? [xs.filter((x) => x <= xB), xs.filter((x) => x > xB)] : [xs];
    return runs.map((run) => wireAlong(run.map(at), r * u, 6));
  };
  const w = Math.min(0.55, ro / 30);
  k.parts.push(
    { id: 'lines', role: 'tool', edges: false, mesh: mergeMeshes(Array.from({ length: 11 }, (_, i) => helix(i + 1, w)).flat()) },
    { id: 'marked-line', role: 'chip', edges: false, mesh: mergeMeshes(helix(0, w * 2)) },
  );
  // the torque as a couple of forces on the rim of the turning chuck: the front moves up
  const xT = (L + g + 75) * u;
  const rT = (rg + 30) * u;
  const a = 26 * u;
  if (!f.broken) k.vectors.push(
    { from: V(xT, -a, rT), to: V(xT, a, rT), kind: 'force', label: f.plastic ? 'T past the reading' : `T = ${fmt(s.T * f.torque, 3)} N·m` },
    { from: V(xT, a, -rT), to: V(xT, -a, -rT), kind: 'force' },
  );
  const phi = f.phiTrue < Math.PI ? `${fmt(f.phiTrue / DEG, 3)}°` : `${fmt(f.phiTrue / TAU, 3)} turns`;
  k.labels.push(
    { at: V(L * 0.3 * u, -ro * u, 0), text: `l = ${fmt(s.l, 4)} mm, r = ${fmt(s.r, 3)} mm, t = ${fmt(s.t, 3)} mm`, tone: 'dim' },
    { at: V((L + g + 40) * u, (rg + 22) * u, 0), text: `Rotating head, φ = ${phi}${f.exaggerate > 1.01 ? `, drawn ×${fmt(f.exaggerate, 3)}` : ''}`, tone: 'part' },
    { at: V(-50 * u, (rg + 22) * u, 0), text: 'Fixed head', tone: 'part' },
  );
  return { view: 'torsion test of a thin-walled tube, chucks opened', viewDir: V(0.42, 0.36, 0.84) };
}

// ───────────────────────────── hardness ─────────────────────────────

function brinell(k: Kit, s: Extract<TestSpec, { kind: 'brinell' }>): Body {
  const { f } = s;
  const cut = k.o.cutaway;
  const seg = cut ? 72 : 96;
  const S = 86 / f.rBall;
  const R = 86;
  const u = s.D / 2 / R; // mm per px
  const a = f.a * S;
  const dep = f.depth * S;
  const h = brinellSurface(f, S);
  const turn = (pts: readonly Pt[]) => revolveProfile(pts.map((q) => ({ x: q.y * u, r: q.x * u })), { axis: 'y', cutaway: cut, segments: seg });
  const rs = f.depth > 0.01 ? [...linspace(0, a, 24), ...linspace(a, Math.min(190, a * 1.8 + 4), 14).slice(1), 200] : [0, 200];
  k.parts.push({ id: 'part', role: 'work', mesh: turn([P(0, -104), P(200, -104), ...rs.reverse().map((r) => P(r, r > a ? -h(r) : -h(Math.min(r, a - 1e-6))))]) });
  const bb = f.ballBottom < 0 ? f.ballBottom * 1.05 : f.ballBottom * S; // positive down
  const yc = R - bb;
  k.parts.push({ id: 'ball', role: 'insert', mesh: sphereSolid({ r: R * u, c: V(0, yc * u, 0), segments: 72, latSegments: 40 }) });
  const socket = Array.from({ length: 15 }, (_, i) => {
    const t = 0.78 + (i / 14) * (Math.PI / 2 - 0.78);
    return P((R + 0.5) * Math.cos(t), yc + (R + 0.5) * Math.sin(t));
  });
  const pl = yc + R * 0.62;
  k.parts.push(
    { id: 'holder', role: 'ram', mesh: turn([...socket.slice().reverse(), P(74, pl - 6), P(74, pl + 30), P(27, pl + 44), P(27, pl + 120), P(0, pl + 120)].map((q, i) => (i === 0 ? P(0, q.y) : q))) },
    { id: 'anvil', role: 'frame', mesh: turn([P(0, -126), P(150, -126), P(150, -104), P(0, -104)]) },
  );
  if (f.force > 0.02 && f.inContact) k.vectors.push({ from: V(-48 * u, (pl + 100) * u, 0), to: V(-48 * u, (pl + 100 - 20 - 40 * f.force) * u, 0), kind: 'force', label: `P = ${fmt(s.P * f.force, 4)} kgf` });
  k.labels.push(
    { at: V(-R * 0.8 * u, (yc + R * 0.3) * u, R * 0.5 * u), text: `Ball Ø${fmt(s.D, 3)} mm`, tone: 'part' },
    { at: V(-150 * u, 0, 100 * u), text: 'Test piece', tone: 'part' },
  );
  if (a > 3) k.labels.push({ at: V(a * u, dep * 0.14 * u, 0), text: `d = ${fmt(2 * a * u, 3)} mm${dep > 1.5 ? `, h = ${fmt(dep * u, 2)} mm` : ''}`, tone: 'dim' });
  return { view: 'Brinell test', scale: 'Ball and indentation to scale', viewDir: V(0.5, 0.42, 0.76) };
}

/** Flat-shaded mesh from triangles that are counter-clockwise seen from outside. */
function flatMesh(tris: readonly (readonly [Vec3, Vec3, Vec3])[]): TriangleMesh {
  const pos: number[] = [];
  const nrm: number[] = [];
  for (const [a, b, c] of tris) {
    const [ux, uy, uz, vx, vy, vz] = [b.x - a.x, b.y - a.y, b.z - a.z, c.x - a.x, c.y - a.y, c.z - a.z];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-12) continue;
    for (const q of [a, b, c]) {
      pos.push(q.x, q.y, q.z);
      nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: Uint32Array.from({ length: pos.length / 3 }, (_, i) => i) };
}

/**
 * Block [-B, B]² of height H (top at y = 0) with the square impression of a Vickers pyramid: depth `dep`, half-width `half`
 * between opposite faces. The cutaway opens the quadrant (+x, +z), so both section planes run through opposite faces.
 */
export function vickersBlock(B: number, H: number, half: number, dep: number, cutaway: boolean): TriangleMesh {
  const tris: [Vec3, Vec3, Vec3][] = [];
  const flat = half < 1e-6 || dep < 1e-9;
  const a = flat ? B / 2 : half;
  const O = V(0, flat ? 0 : -dep, 0);
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) {
    if (cutaway && sx > 0 && sz > 0) continue;
    const q = (x: number, y: number, z: number) => V(sx * x, y, sz * z);
    // counter-clockwise from outside in the quadrants where the reflection keeps the orientation
    const add = (A: Vec3, B2: Vec3, C: Vec3) => tris.push(sx * sz > 0 ? [A, B2, C] : [A, C, B2]);
    const quad = (A: Vec3, B2: Vec3, C: Vec3, D: Vec3) => { add(A, B2, C); add(A, C, D); };
    const [A, C, D] = [q(a, 0, 0), q(a, 0, a), q(0, 0, a)];
    const [E, F, G] = [q(B, 0, 0), q(B, 0, B), q(0, 0, B)];
    const [E1, F1, G1, O1] = [q(B, -H, 0), q(B, -H, B), q(0, -H, B), V(0, -H, 0)];
    add(O, C, A);
    add(O, D, C);
    quad(A, C, F, E);
    quad(C, D, G, F);
    quad(E, F, F1, E1);
    quad(F, G, G1, F1);
    quad(O1, E1, F1, G1);
    // section planes z = 0 (seen from the opened side) and x = 0
    if (cutaway && sx > 0) { quad(O, A, E, E1); add(O, E1, O1); }
    if (cutaway && sz > 0) { quad(O, O1, G1, G); add(O, G, D); }
  }
  return flatMesh(tris);
}

function diamond(k: Kit, s: Extract<TestSpec, { kind: 'diamond' }>): Body {
  const { v, r } = s;
  const cut = k.o.cutaway;
  const DX = 128; // half distance of the two tests (sheet units)
  // ── Vickers
  const kv = 118 / s.d;
  const half = v.half * kv;
  const dep = v.depth * kv;
  const yTip = -v.tip * kv;
  const t = Math.tan(VICKERS_HALF);
  const hp = 30;
  const square = (c: number) => [{ y: -c, z: -c }, { y: c, z: -c }, { y: c, z: c }, { y: -c, z: c }];
  const up = (m: TriangleMesh) => rotateMesh(m, 'z', Math.PI / 2);
  const pyramid = up(loftX([{ x: 0, pts: square(0.02) }, { x: hp, pts: square(hp * t) }, { x: hp + 9, pts: square(hp * t) }, { x: hp + 22, pts: square(26) }]));
  const at = (m: TriangleMesh, x: number, y: number) => translateMesh(m, x, y, 0);
  k.parts.push(
    { id: 'part', role: 'work', mesh: at(vickersBlock(104, 60, half, dep, cut), -DX, 0) },
    { id: 'pyramid', role: 'diamond', mesh: at(pyramid, -DX, yTip) },
    { id: 'holder', role: 'ram', mesh: at(cylinderSolid({ x0: hp + 22, x1: hp + 100, r: 24, axis: 'y', segments: 40 }), -DX, yTip) },
  );
  // ── Rockwell C: 120° cone with a 0.2 mm tip
  const ev = r.dh + r.h0 + r.spring;
  const kr = Math.min(32 / ev, 230);
  const cone = rockwellCone(0.2 * kr);
  const zs = [...linspace(0, cone.zT, 10), ...linspace(cone.zT, 38, 4).slice(1)];
  const tip = -r.depth * kr;
  const turn = (pts: readonly Pt[], cy = cut) => revolveProfile(pts.map((q) => ({ x: q.y, r: q.x })), { axis: 'y', cutaway: cy, segments: cy ? 54 : 72 });
  const deepest = (r.phase === 'reading' ? ev : Math.max(0, r.depth)) * kr;
  const w = cone.half(deepest);
  const bottom = Math.max(0, r.depth) * kr;
  // the indentation keeps the width of the deepest position, its bottom springs back
  const pit = w > 0.5 ? linspace(0, 1, 18).map((q) => P(q * w, Math.min(0, -bottom + (cone.height(q * w) * bottom) / Math.max(1e-6, deepest)))) : [P(0, 0)];
  k.parts.push(
    { id: 'part-2', role: 'work', mesh: at(turn([P(0, -60), P(104, -60), P(104, 0), ...pit.reverse()]), DX, 0) },
    { id: 'cone', role: 'diamond', mesh: at(turn([...zs.map((z) => P(cone.half(z), z)), P(cone.half(38), 45), P(27, 58), P(0, 58)], false), DX, tip) },
    { id: 'holder-2', role: 'ram', mesh: at(cylinderSolid({ x0: 58, x1: 126, r: 24, axis: 'y', segments: 40 }), DX, tip) },
  );
  if (v.force > 0.02) k.vectors.push({ from: V(-DX - 44, yTip + hp + 90, 0), to: V(-DX - 44, yTip + hp + 90 - 16 - 30 * v.force, 0), kind: 'force', label: `P = ${fmt(s.P * v.force, 3)} kgf` });
  if (r.force > 0.5) k.vectors.push({ from: V(DX + 46, tip + 128, 0), to: V(DX + 46, tip + 128 - 14 - 32 * (r.force / 150), 0), kind: 'force', label: `${fmt(r.force, 3)} kgf` });
  k.labels.push(
    { at: V(-DX - hp * t * 0.7, yTip + hp + 4, hp * t), text: 'Vickers, 136° pyramid', tone: 'part' },
    { at: V(DX - 30, tip + 42, 50), text: 'Rockwell C, 120° cone', tone: 'part' },
  );
  if (half > 4) k.labels.push({ at: V(-DX - half, 0, half), text: `diagonal d = ${fmt(v.diag, 3)} mm, h = ${fmt(v.depth * 1000, 3)} µm`, tone: 'dim' });
  if (r.depth > 0) k.labels.push({ at: V(DX + w, 0, 0), text: `depth ${fmt(r.depth * 1000, 3)} µm`, tone: 'dim' });
  return { view: 'Vickers and Rockwell C tests', scale: 'Each magnified to its own scale', viewDir: V(0.3, 0.42, 0.86) };
}

// ───────────────────────────── fatigue ─────────────────────────────

function fatigue(k: Kit, s: Extract<TestSpec, { kind: 'fatigue' }>): Body {
  const { f } = s;
  const { rMin, half } = HOURGLASS;
  const xe = half + 10;
  const th = f.deg * DEG;
  // the broken end hangs a little lower; the gap is drawn wider than in the 2D sheet to show the fracture surface
  const open = f.gap * 3.2;
  const move = (m: TriangleMesh) => translateMesh(m, open, -f.gap * 0.3, 0);
  const xs = linspace(-xe, xe, 61);
  const bar = (keep: number[]) => rotateMesh(revolveProfile([P(keep[0], 0), ...keep.map((x) => P(x, hourglassRadius(x))), P(keep[keep.length - 1], 0)].map((q) => ({ x: q.x, r: q.y })), { axis: 'x', segments: 64 }), 'x', th);
  const lines = (keep: number[], only: number[]) => mergeMeshes(only.map((i) => {
    const a = th + (i * TAU) / 8;
    return wireAlong(keep.map((x) => V(x, (hourglassRadius(x) + 0.05) * Math.cos(a), (hourglassRadius(x) + 0.05) * Math.sin(a))), i ? 0.3 : 0.75, 6);
  }));
  const rest = [1, 2, 3, 4, 5, 6, 7];
  const L = xs.filter((x) => x <= 1e-9);
  const R = xs.filter((x) => x >= -1e-9);
  k.parts.push({ id: 'part', role: 'work', conserving: true, mesh: bar(L) }, { id: 'part-right', role: 'work', conserving: true, mesh: move(bar(R)) });
  k.parts.push({ id: 'lines', role: 'tool', edges: false, mesh: mergeMeshes([lines(L, rest), move(lines(R, rest))]) }, { id: 'marked-line', role: 'chip', edges: false, mesh: mergeMeshes([lines(L, [0]), move(lines(R, [0]))]) });
  // crack: a segment that grows from one point of the surface; it turns with the specimen
  if (f.crack > 0) {
    const phi = Math.acos(clamp(1 - 4 * f.crack * rMin / (2 * rMin), -1, 1));
    const seg = (r: number, p: number) => Array.from({ length: 33 }, (_, i) => P(r * Math.cos(-p + (2 * p * i) / 32), r * Math.sin(-p + (2 * p * i) / 32)));
    // section (y, z) at x = 0, origin of the crack at the angle of the 2D drawing
    const slab = (pts: Pt[], x0: number, x1: number) => rotateMesh(loftX([{ x: x0, pts: pts.map((q) => ({ y: q.x, z: q.y })) }, { x: x1, pts: pts.map((q) => ({ y: q.x, z: q.y })) }]), 'x', th + Math.PI * 0.9);
    if (phi > 0.02) {
      k.parts.push({ id: 'crack', role: 'tool', edges: false, mesh: slab(seg(rMin + 0.12, phi), -0.35, 0.35) });
      // beach marks on the opened surface: fronts of earlier cycles
      if (f.broken) {
        const depth = 2 * f.crack * rMin;
        const marks = [1, 2, 3, 4, 5].flatMap((i) => {
          const d = (depth * i) / 6;
          const p = Math.acos(clamp(1 - d / rMin, -1, 1));
          const y = rMin - d;
          return [wireAlong(linspace(-1, 1, 9).map((q) => V(0.5, y - d * 0.12 * (1 - q * q), q * rMin * Math.sin(p) * 0.99)), 0.28, 6)];
        });
        k.parts.push({ id: 'beach-marks', role: 'ram', edges: false, mesh: rotateMesh(mergeMeshes(marks), 'x', th + Math.PI * 0.9) });
      }
    }
  }
  // spindles in their housings, supports, motor
  const cyl = (x0: number, x1: number, r: number, seg = 56) => cylinderSolid({ x0, x1, r, axis: 'x', segments: seg });
  const support = (x: number) => extrudePolygon([P(x - 14, -28), P(x + 14, -28), P(x + 24, -78), P(x - 24, -78)], { z0: -44, z1: 44 });
  const spindle = (x0: number, x1: number) => mergeMeshes([cyl(x0, x1, 30), rotateMesh(box(V(x0 + 28, 28, -3), V(x1 - 28, 32, 3)), 'x', th), cyl(Math.min(x0, x1) + 5, Math.min(x0, x1) + 19, 35), cyl(x1 - 19, x1 - 5, 35)]);
  k.parts.push(
    { id: 'spindle-left', role: 'die', mesh: spindle(-xe - 150, -xe) },
    { id: 'spindle-right', role: 'die', mesh: move(spindle(xe, xe + 150)) },
    { id: 'support-left', role: 'frame', mesh: support(-xe - 138) },
    { id: 'support-right', role: 'frame', mesh: translateMesh(support(xe + 138), open, 0, 0) },
    { id: 'motor', role: 'ram', mesh: mergeMeshes([cyl(-xe - 236, -xe - 176, 27), cyl(-xe - 176, -xe - 150, 8)]) },
    // two rails: the weight hangs between them
    { id: 'bed', role: 'frame', mesh: mergeMeshes([-1, 1].map((d) => box(V(-xe - 240, -88, d * 26), V(xe + 210, -78, d * 44)))) },
  );
  // yoke on the inner bearings carries the weight: constant moment over the specimen
  const xi = xe + 12;
  const strap = (x: number) => mergeMeshes([tubeSolid({ x0: x - 4, x1: x + 4, rInner: 35.2, rOuter: 40, axis: 'x', segments: 48 }), box(V(x - 2.5, -58, -2.5), V(x + 2.5, -39, 2.5))]);
  k.parts.push(
    { id: 'yoke', role: 'insert', mesh: mergeMeshes([strap(-xi), translateMesh(strap(xi), open, 0, 0), box(V(-xi - 6, -63, -4), V(xi + 6 + open, -58, 4)), box(V(-2, -98, -2), V(2, -63, 2))]) },
    { id: 'weight', role: 'ram', mesh: cylinderSolid({ x0: -124, x1: -98, r: 22, axis: 'y', segments: 48 }) },
  );
  if (!f.broken) k.vectors.push({ from: V(34, -92, 30), to: V(34, -128, 30), kind: 'force', label: 'W' });
  k.labels.push(
    { at: V(-half * 0.6, hourglassRadius(half * 0.6), 0), text: 'Hourglass specimen', tone: 'part' },
    { at: V(-xe - 80, 30, 0), text: 'Spindle', tone: 'part' },
    { at: V(-xe - 206, 27, 0), text: 'Motor', tone: 'part' },
    { at: V(xe + 138 + open, -50, 44), text: 'Support', tone: 'part' },
  );
  if (f.crack > 0) k.labels.push({ at: V(f.broken ? 0.5 : 0, rMin, 0), text: f.broken ? 'Beach marks, then sudden fracture' : 'Fatigue crack', tone: 'part' });
  return { view: 'rotating-beam fatigue test', uncut: true, viewDir: V(0.55, 0.34, 0.76) };
}

// ───────────────────────────── creep ─────────────────────────────

function creep(k: Kit, s: Extract<TestSpec, { kind: 'creep' }>): Body {
  const { f } = s;
  const cut = k.o.cutaway;
  const u = 1 / f.k;
  const q = 2; // the 2D sheet draws the frame at half size: rig dimensions in sheet px × 2
  const l = f.xR - f.xL;
  const rEnd = f.profile[0].y;
  const rg = f.r0 * 1.6;
  const gap = f.broken ? 8 * q : 0;
  const sMax = k.o.strain ? k.eMax : undefined;
  // y up, upper gage mark fixed at y = 0
  const turn = (pts: readonly Pt[], sect = false, seg = 64, strained = false) =>
    revolveProfile(pts.map((p, i, all) => ({ x: p.y * u, r: p.x * u, strain: strained && k.o.strain ? 2 * Math.log(f.r0 / (p.x > 0 ? p.x : i === 0 ? all[1].x : all[all.length - 2].x)) : 0 })), { axis: 'y', cutaway: sect && cut, segments: sect && cut ? 54 : seg, strainMax: strained ? sMax : undefined });
  const top = f.profile.map((p) => P(p.y, -(p.x - f.xL)));
  const role: SolidRole = s.hot ? 'hot' : 'work';
  if (gap > 0) {
    k.parts.push({ id: 'part', role, conserving: true, mesh: turn([P(0, 0), ...top.slice(0, 41), P(0, top[40].y)], false, 64, true) }, { id: 'part-low', role, conserving: true, mesh: translateMesh(turn([P(0, top[40].y), ...top.slice(40), P(0, -l)], false, 64, true), 0, -gap * u, 0) });
  } else k.parts.push({ id: 'part', role, conserving: true, mesh: turn([P(0, 0), ...top, P(0, -l)], false, 64, true) });
  const fil = Array.from({ length: 7 }, (_, i) => P(rEnd + (rg - rEnd) * (1 - Math.cos((i / 6) * (Math.PI / 2))), 14 * q * Math.sin((i / 6) * (Math.PI / 2))));
  const head = [P(0, 0), ...fil, P(rg, 34 * q), P(0, 34 * q)];
  const low = -l - gap;
  const flip = (pts: readonly Pt[], y: number) => pts.map((p) => P(p.x, y - p.y));
  k.parts.push({ id: 'head-top', role, mesh: turn(head) }, { id: 'head-low', role, mesh: turn(flip(head, low)) });
  const cyl = (y0: number, y1: number, r: number, seg = 48) => cylinderSolid({ x0: Math.min(y0, y1) * u, x1: Math.max(y0, y1) * u, r: r * u, axis: 'y', segments: seg });
  // couplings and rods; the frame carries the upper rod, the weight hangs on the lower one
  const rc = rg + 18;
  const yF1 = 100; // furnace ends: both couplings stay inside while the bar grows to its largest drawn length (300)
  const yF0 = -420;
  const rF0 = rc + 26;
  const rF1 = rF0 + 56;
  const yBeam = yF1 + 70;
  const yW = low - 320; // the weight hangs on the lower end and sinks with it
  k.parts.push(
    { id: 'coupling-top', role: 'die', mesh: turn([P(rg, 23 * q), P(rc, 23 * q), P(rc, 44 * q), P(0, 44 * q), P(0, 34 * q), P(rg, 34 * q)], true) },
    { id: 'coupling-low', role: 'die', mesh: turn(flip([P(rg, 23 * q), P(rc, 23 * q), P(rc, 44 * q), P(0, 44 * q), P(0, 34 * q), P(rg, 34 * q)], low), true) },
    { id: 'rods', role: 'ram', mesh: mergeMeshes([cyl(44 * q, yBeam, 12), cyl(low - 44 * q, yW - 94, 12)]) },
    { id: 'weights', role: 'frame', mesh: mergeMeshes([cyl(yW, yW - 30, 104), cyl(yW - 32, yW - 62, 92), cyl(yW - 64, yW - 94, 104)]) },
  );
  const wall = (y0: number, y1: number, r0: number, r1: number) => turn([P(r0, y0), P(r1, y0), P(r1, y1), P(r0, y1)], true, 72);
  const glass = cut ? undefined : 0.3;
  const coils = linspace(yF0 + 26, yF1 - 26, 11);
  k.parts.push(
    { id: 'furnace', role: 'ceramic', opacity: glass, mesh: wall(yF0, yF1, rF0, rF1) },
    { id: 'furnace-lids', role: 'ceramic', opacity: glass, mesh: mergeMeshes([wall(yF1, yF1 + 16, 18, rF1), wall(yF0 - 16, yF0, 18, rF1)]) },
    { id: 'heating-coils', role: 'hot', edges: false, mesh: mergeMeshes(coils.map((y) => wall(y - 4, y + 4, rF0 - 7, rF0 + 1))) },
  );
  const xC = rF1 + 34;
  const foot = -760;
  k.parts.push({ id: 'beam', role: 'frame', mesh: box(V(-(xC + 28) * u, yBeam * u, -44 * u), V((xC + 28) * u, (yBeam + 40) * u, 44 * u)) });
  k.parts.push({ id: 'columns', role: 'ram', mesh: mergeMeshes([-1, 1].map((d) => translateMesh(cyl(foot, yBeam, 14), d * xC * u, 0, 0))) });
  k.parts.push({ id: 'base', role: 'frame', mesh: box(V(-(xC + 28) * u, (foot - 30) * u, -70 * u), V((xC + 28) * u, foot * u, 70 * u)) });
  // thermocouple through the furnace wall, bead on the gage section
  const yT = -l * 0.36;
  const iT = clamp(Math.round(0.36 * 80), 0, 80);
  const rT = f.profile[iT].y;
  k.parts.push({ id: 'thermocouple', role: 'insert', mesh: mergeMeshes([cylinderSolid({ x0: -(rF1 + 30) * u, x1: -(rT + 3) * u, r: 3 * u, axis: 'x', segments: 16 }), sphereSolid({ r: 5 * u, c: V(-(rT + 4) * u, 0, 0), segments: 20, latSegments: 12 })].map((m) => translateMesh(m, 0, yT * u, 0))) });
  if (!f.broken) k.vectors.push({ from: V(130 * u, (yW - 8) * u, 0), to: V(130 * u, (yW - 92) * u, 0), kind: 'force', label: `W = ${force(s.W)}` });
  k.labels.push(
    { at: V(rEnd * u, -l * 0.7 * u, 0), text: `l = ${fmt(f.l, 4)} mm`, tone: 'dim' },
    { at: V(rF1 * u, (yF0 + 60) * u, 0), text: 'Furnace', tone: 'part' },
    { at: V(-(rF1 + 30) * u, yT * u, 0), text: 'Thermocouple', tone: 'part' },
    { at: V(-104 * u, (yW - 46) * u, 0), text: 'Dead weight', tone: 'part' },
  );
  return { view: 'creep test in the furnace', viewDir: V(0.5, 0.22, 0.84) };
}

// ───────────────────────────── scene ─────────────────────────────

export function testSolid(s: TestSpec, flat: TestDrawing, field: { eMax: number; current: string } | undefined, opts: SolidOptions): SolidScene {
  const k: Kit = { parts: [], vectors: [], labels: [], o: field ? opts : { ...opts, strain: false }, eMax: field?.eMax ?? 1 };
  const b =
    s.kind === 'tension' ? tension(k, s, flat.load)
    : s.kind === 'press' ? press(k, s)
    : s.kind === 'torsion' ? torsion(k, s)
    : s.kind === 'brinell' ? brinell(k, s)
    : s.kind === 'diamond' ? diamond(k, s)
    : s.kind === 'fatigue' ? fatigue(k, s)
    : creep(k, s);
  return {
    parts: k.parts,
    vectors: k.vectors,
    labels: k.labels,
    hud: flat.hud,
    stages: flat.stages,
    scale: b.scale ?? flat.scale,
    view: `${opts.cutaway && !b.uncut ? '3D cutaway' : '3D view'}, ${b.view}`,
    uncut: b.uncut,
    viewDir: b.viewDir,
    ...(field ? { strainMax: field.eMax, strainNote: field.current } : {}),
  };
}
