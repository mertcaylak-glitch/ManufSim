/**
 * 3D scenes of the rolling variants. Geometry and motion are the tested frames of scene.ts (px) divided by the scale of the
 * 2D view, so the strip thickness is in millimetres; very wide strips are shown shortened. The cutaway of the mills is the
 * section at mid-width: it shows the roll bite. Data strip and scale note come from the 2D drawing of the same state.
 */
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import type { Pt } from '../../core/geometry2d';
import { flowMap, markerXs } from '../../core/kinematics';
import { DEG, clamp, linspace } from '../../core/numeric';
import {
  boxSolid,
  cylinderSolid,
  extrudePolygon,
  loftX,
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
  type SolidRole,
  type SolidScene,
  type SolidVector,
  type TriangleMesh,
  type Vec3,
} from '../../core/solid3d';
import { rollingDrawing } from './draw';
import type { RollingParams, RollingSolution } from './index';
import { VIEW, faceY, flatFrame, flatScene, flatStripOutline, piercingFrame, piercingScene, ringFrame, shapeFrame, shapeScene, tandemFrame, tandemScene, threadFrame, visualTravel } from './scene';

const { cy } = VIEW;
const P = (x: number, y: number): Pt => ({ x, y });
const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const force = (N: number) => fmtScaled(scaleForce(N), 3);
const mm = (v: number, s = 4) => `${fmt(v, s)} mm`;

type Body = Pick<SolidScene, 'parts' | 'vectors' | 'labels' | 'viewDir' | 'uncut'> & { name: string; note?: string };
interface Ctx { p: RollingParams; sol: RollingSolution; progress: number; o: SolidOptions; eMax: number; work: SolidRole }

/** Roll along z: barrel, necks and a painted line that shows the rotation. `deg` is the SVG angle of the 2D view. */
function rollZ(id: string, role: SolidRole, c: Pt, r: number, deg: number, z: { back: number; front: number; neck: number; cut: boolean }, neck = 0.5): SolidPart[] {
  const at = (m: TriangleMesh) => translateMesh(rotateMesh(m, 'z', -deg * DEG), c.x, c.y, 0);
  const cyl = (a: number, b: number, rr: number) => cylinderSolid({ x0: a, x1: b, r: rr, axis: 'z', segments: 64 });
  const w = r * 0.035;
  return [
    { id, role, mesh: at(mergeMeshes([cyl(z.back, z.front, r), cyl(z.back - z.neck, z.back, r * neck), ...(z.cut ? [] : [cyl(z.front, z.front + z.neck, r * neck)])])) },
    { id: `${id}-mark`, role: 'insert', edges: false, mesh: at(mergeMeshes([boxSolid({ x0: r * 0.985, x1: r * 1.004, y0: -w, y1: w, z0: z.back, z1: z.front }), boxSolid({ x0: r * (z.cut ? 0.08 : neck), x1: r * 1.004, y0: -w, y1: w, z0: z.front, z1: z.front + r * 0.008 })])) },
  ];
}

/** Width shown for a strip of w mm: `lo`–`hi` in px of the 2D view. */
function shown(w: number, k: number, lo: number, hi: number) {
  const s = clamp(w, lo / k, hi / k);
  return { w: s, note: s < w * 0.999 ? `width ${mm(w)} shortened` : s > w * 1.001 ? `width ${mm(w)} enlarged` : undefined };
}

// ───────────────────────────── flat mills ─────────────────────────────

function flatMill({ p, sol, progress, o, eMax, work }: Ctx): Body {
  const sc = flatScene(p, sol);
  const f = flatFrame(sc, visualTravel(p), progress);
  const k = (2 * sc.halfH0) / p.h0;
  const X = (x: number) => (x - sc.xExit) / k;
  const Y = (y: number) => (cy - y) / k;
  const { w, note } = shown(p.w, k, 60, 210);
  const z = w / 2;
  const zf = o.cutaway ? 0 : z;
  const over = 12 / k;
  const barrel = { back: -z - over, front: o.cutaway ? 0 : z + over, neck: 24 / k, cut: o.cutaway };
  const strain = { strainAt: (_: number, y: number) => Math.log(p.h0 / 2 / Math.max(1e-9, Math.abs(y))), strainMax: eMax };
  const tops = f.rolls.filter((r) => r.c.y < cy);
  const yTop = Math.min(...tops.map((r) => r.c.y - r.r));
  const parts: SolidPart[] = [
    { id: 'strip', role: work, mesh: extrudePolygon(flatStripOutline(sc).map((q) => P(X(q.x), Y(q.y))), { z0: -z, z1: zf, ...(o.strain ? strain : {}) }) },
    ...(f.markers.length ? [{ id: 'lines', role: 'tool' as const, edges: false, mesh: mergeMeshes(f.markers.map((q) => boxSolid({ x0: X(q.x - 0.5), x1: X(q.x + 0.5), y0: -(q.half + 0.35) / k, y1: (q.half + 0.35) / k, z0: -z - 0.3 / k, z1: zf + 0.3 / k }))) }] : []),
    ...f.rolls.flatMap((r, i) => rollZ(`${r.role}-${i}`, r.role === 'work' ? 'tool' : r.role === 'backup' ? 'frame' : 'ram', P(X(r.c.x), Y(r.c.y)), r.r / k, r.angle, barrel, r.role === 'work' ? 0.5 : 0.55)),
  ];
  const labels: SolidLabel[] = [
    { at: V(X(tops[0].c.x) + (sc.Rd * 0.5) / k, Y(tops[0].c.y) + (sc.Rd * 0.4) / k, barrel.front), text: `Work roll Ø${fmt(2 * p.R, 4)} mm`, tone: 'part' },
    { at: V(X(sc.xStart + 30), 0, zf), text: `h₀ = ${mm(p.h0)}`, tone: 'dim' },
  ];
  const back = tops.find((r) => r.role === 'backup');
  if (back) labels.push({ at: V(X(back.c.x) + (back.r * 0.5) / k, Y(back.c.y) + (back.r * 0.4) / k, barrel.front), text: 'Back-up roll', tone: 'part' });
  const mid = tops.find((r) => r.role === 'intermediate');
  if (mid) labels.push({ at: V(X(mid.c.x) - (mid.r * 0.4) / k, Y(mid.c.y), barrel.front), text: 'Intermediate roll', tone: 'part' });
  const vectors: SolidVector[] = [];
  if (sc.bites) {
    labels.push({ at: V(X(sc.xEnd - 40), 0, zf), text: `h_f = ${mm(p.hf)}`, tone: 'dim' });
    if (o.cutaway && sc.xNeutral !== null) {
      const x = X(sc.xNeutral);
      parts.push({ id: 'neutral', role: 'insert', edges: false, mesh: boxSolid({ x0: x - 0.8 / k, x1: x + 0.8 / k, y0: -sc.hnHalf / k, y1: sc.hnHalf / k, z0: -0.5 / k, z1: 0.7 / k }) });
      labels.push({ at: V(x, 0, 0), text: 'Neutral plane: strip as fast as the roll', tone: 'part' });
    }
    const ya = (sc.halfH0 + 14) / k;
    vectors.push(
      { from: V(X(sc.xStart + 20), ya, -z / 2), to: V(X(sc.xStart + 50), ya, -z / 2), kind: 'velocity', label: `v₀ = ${fmt(sol.v0, 3)} m/s` },
      { from: V(X(560), ya, -z / 2), to: V(X(560 + (30 * p.h0) / p.hf), ya, -z / 2), kind: 'velocity', label: `v_f = ${fmt(sol.vf, 3)} m/s` },
      { from: V(0, Y(yTop - 42), -z / 2), to: V(0, Y(yTop - 2), -z / 2), kind: 'force', label: `F = ${force(sol.F)}` },
    );
  } else labels.push({ at: V(X(sc.xEntry), sc.halfH0 / k, zf), text: 'No bite: Δh > μ²R, the rolls skid', tone: 'part' });
  return {
    name: sc.rt === 'flat_2high' ? 'two-high mill' : sc.rt === 'flat_4high' ? 'four-high mill' : 'cluster (Sendzimir) mill',
    note,
    parts,
    vectors,
    labels,
    viewDir: o.cutaway ? V(0.3, 0.26, 0.92) : V(0.5, 0.42, 0.76),
  };
}

function tandemMill({ p, sol, progress, o, eMax, work }: Ctx): Body {
  const sc = tandemScene(p);
  const f = tandemFrame(p, progress);
  const { ns, h: hMm, y0, R, Rb, hs } = sc;
  const k = (2 * hs[0]) / p.h0;
  const X = (x: number) => (x - 386) / k;
  const { w, note } = shown(p.w, k, 60, 130);
  const z = w / 2;
  const zf = o.cutaway ? 0 : z;
  const barrel = { back: -z - 8 / k, front: o.cutaway ? 0 : z + 8 / k, neck: 16 / k, cut: o.cutaway };
  const outline = [...sc.top.map((q) => P(X(q.x), (y0 - q.y) / k)), ...sc.top.map((q) => P(X(q.x), -(y0 - q.y) / k)).reverse()];
  const strain = { strainAt: (_: number, y: number) => Math.log(hs[0] / k / Math.max(1e-9, Math.abs(y))), strainMax: eMax };
  const marks = markerXs(sc.map, f.travel, 20, 18, 742);
  const labels: SolidLabel[] = [];
  const parts: SolidPart[] = [
    { id: 'strip', role: work, mesh: extrudePolygon(outline, { z0: -z, z1: zf, ...(o.strain ? strain : {}) }) },
    ...(marks.length ? [{ id: 'lines', role: 'tool' as const, edges: false, mesh: mergeMeshes(marks.map((x) => { const h = (sc.halfAt(x) + 0.35) / k; return boxSolid({ x0: X(x - 0.5), x1: X(x + 0.5), y0: -h, y1: h, z0: -z - 0.3 / k, z1: zf + 0.3 / k }); })) }] : []),
  ];
  sc.X.forEach((x, i) => {
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'top' : 'bottom';
      parts.push(
        ...rollZ(`work-${i}-${side}`, 'tool', P(X(x), (-s * (hs[i + 1] + R)) / k), R / k, s * f.deg[i], barrel),
        ...rollZ(`backup-${i}-${side}`, 'frame', P(X(x), (-s * (hs[i + 1] + 2 * R + Rb)) / k), Rb / k, -s * f.deg[i] * (R / Rb), barrel),
      );
    }
    // lower and upper side in turn, so four stands leave room for their labels
    labels.push({ at: V(X(x), ((i % 2 ? 1 : -1) * (hs[i + 1] + 2 * R + Rb * 1.6)) / k, barrel.front), text: `Stand ${i + 1}: ${mm(hMm[i + 1], 3)}, ${fmt((sol.v0 * hMm[0]) / hMm[i + 1], 3)} m/s`, tone: 'dim' });
  });
  const ya = (hs[0] + 12) / k;
  return {
    name: `${ns}-stand tandem mill`,
    note,
    parts,
    vectors: [{ from: V(X(24), ya, -z / 2), to: V(X(52), ya, -z / 2), kind: 'velocity', label: `v₀ = ${fmt(sol.v0, 3)} m/s` }],
    labels,
    viewDir: o.cutaway ? V(0.26, 0.3, 0.92) : V(0.42, 0.42, 0.8),
  };
}

// ───────────────────────────── ring rolling ─────────────────────────────

function ringMill({ p, sol, progress, o, eMax, work }: Ctx): Body {
  const f = ringFrame(p, progress);
  const k = f.wall0Px / p.h0;
  const x0 = f.main.c.x + f.main.r; // contact with the main roll
  const X = (x: number) => (x - x0) / k;
  const Z = (y: number) => (y - cy) / k;
  const { w: h, note } = shown(p.w, k, 36, 64);
  const { c, Ro, Ri } = f.ring;
  const cx = X(c.x);
  const hh = h / 2;
  const eps = o.strain ? Math.log(p.h0 / f.wallMm) : undefined;
  const ring = revolveProfile([{ x: -hh, r: Ri / k }, { x: hh, r: Ri / k }, { x: hh, r: Ro / k }, { x: -hh, r: Ro / k }].map((q) => ({ ...q, strain: eps })), { axis: 'y', cutaway: o.cutaway, segments: 96, strainMax: eps === undefined ? undefined : eMax });
  // painted lines on the top face, hidden where the ring is cut open
  const spokes = Array.from({ length: 12 }, (_, i) => ((f.ring.angle + 30 * i) % 360 + 360) % 360).filter((a) => !(o.cutaway && (a < 93 || a > 357)));
  const spoke = (a: number) => rotateMesh(boxSolid({ x0: (Ri + 1) / k, x1: (Ro - 1) / k, y0: hh, y1: hh + 0.5 / k, z0: -0.7 / k, z1: 0.7 / k }), 'y', -a * DEG);
  const post = (id: string, role: SolidRole, q: Pt, r: number, deg: number, a: number, b: number): SolidPart[] => {
    const at = (m: TriangleMesh) => translateMesh(rotateMesh(m, 'y', -deg * DEG), X(q.x), 0, Z(q.y));
    const cyl = (y0: number, y1: number, rr: number) => cylinderSolid({ x0: y0, x1: y1, r: rr / k, axis: 'y', segments: 56 });
    return [
      { id, role, mesh: at(cyl(a, b, r)) },
      { id: `${id}-mark`, role: 'insert', edges: false, mesh: at(boxSolid({ x0: (r * 0.25) / k, x1: (r * 1.004) / k, y0: b, y1: b + 0.5 / k, z0: -0.8 / k, z1: 0.8 / k })) },
    ];
  };
  // conical axial rolls on the far side of the ring: the generator next to the ring is horizontal, the tip points to its centre
  const beta = 17 * DEG;
  const AXIAL = 62; // towards the back, clear of the mandrel and of the cut quadrant
  const cone = (s: 1 | -1) => {
    const [a, b] = [(Ri - 10) / k, (Ro + 12) / k].map((x) => x * Math.cos(beta));
    const body = revolveProfile([{ x: a, r: 0 }, { x: a, r: a * Math.tan(beta) }, { x: b, r: b * Math.tan(beta) }, { x: b, r: 0 }], { axis: 'x', segments: 48 });
    return translateMesh(rotateMesh(rotateMesh(body, 'z', s * beta), 'y', AXIAL * DEG), cx, s * hh, 0);
  };
  const guide = [-1, 1].flatMap((s) => post(`guide-${s}`, 'frame', P(c.x + (Ro + 13) * 0.5, cy + s * (Ro + 13) * 0.866), 13, -(f.ring.angle * Ro) / 13, -hh * 0.9, hh * 0.9));
  const man = f.mandrel;
  return {
    name: 'ring rolling',
    note: note?.replace('width', 'ring height'),
    parts: [
      { id: 'ring', role: work, mesh: translateMesh(ring, cx, 0, 0), conserving: true },
      { id: 'lines', role: 'tool', edges: false, mesh: translateMesh(mergeMeshes(spokes.map(spoke)), cx, 0, 0) },
      ...post('main-roll', 'tool', f.main.c, f.main.r, f.main.angle, -hh * 1.25, hh * 1.25),
      ...post('mandrel', 'mandrel', man.c, man.r, man.angle, -hh * 1.9, hh * 1.9),
      { id: 'axial-top', role: 'ram', mesh: cone(1) },
      { id: 'axial-bottom', role: 'ram', mesh: cone(-1) },
      ...guide,
    ],
    vectors: [
      { from: V(X(man.c.x + man.r + 40), hh * 1.75, 0), to: V(X(man.c.x + man.r + 3), hh * 1.75, 0), kind: 'force', label: `F = ${force(sol.F)}` },
    ],
    labels: [
      { at: V(X(f.main.c.x - f.main.r * 0.4), hh * 1.25, Z(cy + f.main.r * 0.5)), text: 'Driven main roll', tone: 'part' },
      { at: V(X(man.c.x), hh * 1.9, 0), text: 'Mandrel (pressure roll)', tone: 'part' },
      { at: V(cx - ((Ri + Ro) / 2 / k) * 0.5, hh, ((Ri + Ro) / 2 / k) * 0.866), text: `Wall ${mm(f.wallMm, 3)}, mean Ø × ${fmt(p.h0 / f.wallMm, 3)}`, tone: 'dim' },
      { at: V(cx + ((Ro + 8) / k) * Math.cos(AXIAL * DEG), hh + 12 / k, -((Ro + 8) / k) * Math.sin(AXIAL * DEG)), text: 'Axial rolls hold the height', tone: 'part' },
    ],
    viewDir: V(0.36, 0.72, 0.62),
  };
}

// ───────────────────────────── thread rolling ─────────────────────────────

function threadMill({ p, progress, work }: Ctx): Body {
  const f = threadFrame(p, progress);
  const k = (2 * f.rBlank) / p.h0;
  const X = (x: number) => (x - 325) / k;
  const Y = (y: number) => (cy - y) / k;
  const { pitch } = f;
  const L = clamp(8 * pitch, 60, 130);
  const z = L / 2 / k;
  const depth = f.rMajorNow - f.rRootNow;
  const spin = -f.blankAngle * DEG;
  const at = (m: TriangleMesh) => translateMesh(rotateMesh(m, 'z', spin), X(f.c.x), Y(f.c.y), 0);
  const cyl = (a: number, b: number, r: number) => cylinderSolid({ x0: a, x1: b, r: r / k, axis: 'z', segments: 60 });
  const turns = L / pitch;
  const threaded = depth < 0.3
    ? cyl(-z, z, f.rBlank)
    : twistExtrude(threadSection(f.rMajorNow / k, depth / k, pitch / k), { x0: -z, x1: z, axis: 'z', twist: 2 * Math.PI * turns, slices: Math.ceil(turns * 40) });
  const body = 54;
  const back = (face: readonly Pt[], s: 1 | -1) => [...face, P(face[face.length - 1].x, cy + s * (f.rBlank + body)), P(face[0].x, cy + s * (f.rBlank + body))].map((q) => P(X(q.x), Y(q.y)));
  // grooves of the die faces, inclined by the lead angle of the thread
  const lead = pitch / (2 * Math.PI * f.rBlank);
  const grooves = (face: readonly Pt[], s: 1 | -1) =>
    Array.from({ length: Math.floor(turns) }, (_, i) => (i + 0.5) * pitch - L / 2).flatMap((z0) => {
      const path = linspace(face[0].x + 1, face[face.length - 1].x - 1, 13).map((x) => V(X(x), Y(faceY(face as Pt[], x) + s * 0.2), (z0 + s * lead * (x - f.c.x) * 0.5) / k)).filter((q) => Math.abs(q.z) < z);
      return path.length > 1 ? [wireAlong(path, 0.9 / k, 5)] : [];
    });
  const xTop = f.topFace[f.topFace.length - 1].x;
  return {
    name: 'thread rolling between flat dies',
    uncut: true,
    parts: [
      { id: 'thread', role: work, edges: false, mesh: at(threaded), conserving: true },
      { id: 'shank', role: work, mesh: at(mergeMeshes([cyl(z, z + 26 / k, f.rBlank * 0.985), cyl(z + 26 / k, z + (26 + f.rBlank * 0.8) / k, f.rBlank * 1.6)])) },
      { id: 'mark', role: 'insert', edges: false, mesh: at(boxSolid({ x0: (f.rBlank * 0.3) / k, x1: (f.rBlank * 1.5) / k, y0: -1.4 / k, y1: 1.4 / k, z0: z + (26 + f.rBlank * 0.8) / k, z1: z + (26.8 + f.rBlank * 0.8) / k })) },
      { id: 'moving-die', role: 'tool', opacity: 0.55, mesh: extrudePolygon(back(f.topFace, -1), { z0: -z, z1: z }) },
      { id: 'fixed-die', role: 'die2', mesh: extrudePolygon(back(f.botFace, 1), { z0: -z, z1: z }) },
      { id: 'grooves', role: 'frame', edges: false, mesh: mergeMeshes(grooves(f.botFace, 1)) },
    ],
    vectors: [
      { from: V(X(xTop - 60), Y(cy - f.rBlank - body - 14), 0), to: V(X(xTop - 10), Y(cy - f.rBlank - body - 14), 0), kind: 'velocity', label: 'moving die, v' },
      { from: V(X(f.c.x + 4), Y(cy), z + (40 + f.rBlank * 0.8) / k), to: V(X(f.c.x + 29), Y(cy), z + (40 + f.rBlank * 0.8) / k), kind: 'velocity', label: 'blank, v/2' },
    ],
    labels: [
      { at: V(X(f.botFace[3].x - 20), Y(cy + f.rBlank + 24), z), text: 'Fixed die', tone: 'part' },
      { at: V(X(f.c.x), Y(cy - f.rBlank * 1.2), z + 30 / k), text: `Root Ø${fmt((p.h0 * f.rRootNow) / f.rBlank, 3)}, crest Ø${fmt((p.h0 * f.rMajorNow) / f.rBlank, 3)} mm`, tone: 'dim' },
    ],
    viewDir: V(0.34, 0.5, 0.8),
  };
}

// ───────────────────────────── shape rolling ─────────────────────────────

/** Cross-sections of the groove pass (px): the tongue of each roll presses the web while the flanges spread into the groove. */
export function shapePass(p: RollingParams) {
  const sc = shapeScene(p);
  const s = sc.bloomHalf / 42; // the section drawing has a bloom of ±42 px
  const Hb = sc.bloomHalf;
  const [bW, fW] = [30 * s, 40 * s];
  const zi = 29 * s; // inner face of the flange
  const web = Math.abs(sc.inset.beam[2].y) * s;
  const dh = Hb - web;
  const Rt = Math.max(sc.rS, dh / 0.45);
  const xIn = -Math.sqrt(Rt * Rt - (Rt - dh) ** 2);
  const section = (x: number) => {
    const hw = x <= xIn ? Hb : x >= 0 ? web : web + Rt - Math.sqrt(Rt * Rt - x * x);
    const u = (Hb - hw) / dh;
    const out = bW + (fW - bW) * u;
    const q = (y: number, z: number) => ({ y, z });
    return { hw, out, area: 4 * (zi * hw + (out - zi) * Hb), pts: [q(Hb, -out), q(Hb, -zi), q(hw, -zi), q(hw, zi), q(Hb, zi), q(Hb, out), q(-Hb, out), q(-Hb, zi), q(-hw, zi), q(-hw, -zi), q(-Hb, -zi), q(-Hb, -out)] };
  };
  return { sc, s, Hb, bW, fW, zi, web, dh, Rt, xIn, section };
}

function shapeMill({ p, sol, progress, o, eMax, work }: Ctx): Body {
  const { sc, s, Hb, bW, fW, zi, web, dh, Rt, xIn, section } = shapePass(p);
  const f = shapeFrame(sc, visualTravel(p), progress);
  const k = (2 * Hb) / p.h0;
  const xa = xIn - 150;
  const xb = 190;
  const zone = linspace(xIn * 0.999, 0, 22);
  const A0 = section(xIn).area;
  const S = (x: number) => section(x).pts.map((q) => ({ y: q.y / k, z: q.z / k }));
  const eps = (x: number) => Math.log(A0 / section(x).area);
  const col = (e: number) => (o.strain ? { strainAt: () => e, strainMax: eMax } : {});
  const prism = (pts: { y: number; z: number }[], x0: number, x1: number, e: number) => rotateMesh(extrudePolygon(pts.map((q) => P(-q.z, q.y)), { z0: x0, z1: x1, ...col(e) }), 'y', Math.PI / 2);
  const bloom = [{ y: -Hb / k, z: -bW / k }, { y: Hb / k, z: -bW / k }, { y: Hb / k, z: bW / k }, { y: -Hb / k, z: bW / k }];
  const stock = mergeMeshes([prism(bloom, xa / k, zone[0] / k, 0), loftX(zone.map((x) => ({ x: x / k, pts: S(x), strain: eps(x) })), o.strain ? eMax : undefined), prism(S(0), 0, xb / k, eps(0))]);
  const map = flowMap({ pts: zone.map((x) => ({ x, a: section(x).area })) });
  const marks = markerXs(map, f.sEntry, 24, xa + 3, xb - 3).map((x) => {
    const grow = 0.45;
    const q = x < zone[0] ? bloom.map((c) => ({ y: c.y + (Math.sign(c.y) * grow) / k, z: c.z + (Math.sign(c.z) * grow) / k })) : section(x).pts.map((c) => ({ y: (c.y + Math.sign(c.y) * grow) / k, z: (Math.abs(c.z) > zi + 0.01 ? c.z + Math.sign(c.z) * grow : c.z - Math.sign(c.z) * grow) / k }));
    return rotateMesh(extrudePolygon(q.map((c) => P(-c.z, c.y)), { z0: (x - 0.5) / k, z1: (x + 0.5) / k }), 'y', Math.PI / 2);
  });
  // grooved rolls: tongue between the flanges, groove for the flanges, collars that close the pass at the sides
  const collar = Rt + web - 1.4 * s;
  const groove = Rt - dh;
  const half: [number, number][] = [[-fW - 60 * s, groove * 0.45], [-fW - 26 * s, groove * 0.45], [-fW - 26 * s, collar], [-fW, collar], [-fW, groove], [-zi, groove], [-zi, Rt], [zi, Rt], [zi, groove], [fW, groove], [fW, collar], [fW + 26 * s, collar], [fW + 26 * s, groove * 0.45], [fW + 60 * s, groove * 0.45]];
  const roll = revolveProfile([{ x: half[0][0] / k, r: 0 }, ...half.map(([z, r]) => ({ x: z / k, r: r / k })), { x: half[half.length - 1][0] / k, r: 0 }], { axis: 'z', segments: 72 });
  const mark = mergeMeshes([boxSolid({ x0: groove / k * 0.5, x1: (collar * 1.003) / k, y0: -0.9 / k, y1: 0.9 / k, z0: (fW + 26 * s) / k, z1: (fW + 26 * s + 0.6) / k }), boxSolid({ x0: (collar * 0.99) / k, x1: (collar * 1.004) / k, y0: -0.9 / k, y1: 0.9 / k, z0: fW / k, z1: (fW + 26 * s) / k })]);
  const turn = ((f.sEntry * sc.lambda) / 1.03 / Rt); // rad; slightly slower than the bar (forward slip)
  const yR = (web + Rt) / k;
  const put = (m: TriangleMesh, t: 1 | -1) => translateMesh(rotateMesh(m, 'z', t * turn), 0, t * yR, 0);
  return {
    name: 'shape rolling, groove pass',
    uncut: true,
    parts: [
      { id: 'bar', role: work, mesh: stock },
      ...(marks.length ? [{ id: 'lines', role: 'tool' as const, edges: false, mesh: mergeMeshes(marks) }] : []),
      ...([1, -1] as const).flatMap((t): SolidPart[] => [
        { id: t > 0 ? 'roll-top' : 'roll-bottom', role: 'tool', mesh: put(roll, t) },
        { id: t > 0 ? 'mark-top' : 'mark-bottom', role: 'insert', edges: false, mesh: put(mark, t) },
      ]),
    ],
    vectors: [
      { from: V((xa + 10) / k, (Hb + 14) / k, 0), to: V((xa + 38) / k, (Hb + 14) / k, 0), kind: 'velocity', label: 'v₀' },
      { from: V((xb - 60) / k, (Hb + 14) / k, 0), to: V((xb - 60 + 28 * sc.lambda) / k, (Hb + 14) / k, 0), kind: 'velocity', label: `v₁ = ${fmt(sc.lambda, 3)} v₀` },
      { from: V(0, yR + (collar + 46) / k, 0), to: V(0, yR + (collar + 4) / k, 0), kind: 'force', label: `F ≈ ${force(sol.F)}` },
    ],
    labels: [
      { at: V((xb - 2) / k, 0, (zi * 0.4) / k), text: 'Web', tone: 'part' },
      { at: V((xb - 2) / k, (Hb * 0.7) / k, ((zi + fW) / 2) / k), text: 'Flange', tone: 'part' },
      { at: V((xa + 40) / k, 0, bW / k), text: `Bloom, h₀ = ${mm(p.h0)}`, tone: 'dim' },
      { at: V(0, yR + (collar * 0.8) / k, (fW + 12 * s) / k), text: 'Grooved roll', tone: 'part' },
    ],
    viewDir: V(0.78, 0.42, 0.62),
  };
}

// ───────────────────────────── rotary tube piercing ─────────────────────────────

function piercingMill({ p, progress, o, eMax }: Ctx): Body {
  const sc = piercingScene(p);
  const f = piercingFrame(sc, progress);
  const end = piercingFrame(sc, 1).front;
  const k = (2 * sc.rB) / p.h0;
  const X = (x: number) => (x - sc.xGorge) / k;
  const inner = (x: number) => (x <= sc.xTip ? 0 : x >= sc.xOgiveEnd ? sc.rP : faceY(sc.ogive, x));
  const outer = (x: number) => faceY(f.outer, x);
  // strain from the local section; it only grows on the way through and ends at ln λ
  const grid = linspace(sc.xContact, sc.xZoneEnd, 60);
  const local = grid.map((x) => Math.log((sc.rB * sc.rB) / Math.max(1, outer(x) ** 2 - inner(x) ** 2)));
  const strainAt = (x: number) => clamp(Math.max(0, ...local.filter((_, i) => grid[i] <= x + 1e-6)), 0, Math.log(sc.lambda));
  const prof = [...f.outer, ...f.inner].map((q) => ({ x: X(q.x), r: q.y / k, strain: strainAt(q.x) }));
  const piece = revolveProfile(prof, { axis: 'x', cutaway: o.cutaway, segments: o.cutaway ? 54 : 72, strainMax: o.strain ? eMax : undefined });
  // painted lines: the piece turns while it advances
  const lines = Array.from({ length: 6 }, (_, i) => f.theta + (i * Math.PI) / 3)
    .filter((a) => !o.cutaway || Math.cos(a) < -0.05 || Math.sin(a) < -0.05)
    .map((a) => wireAlong(f.outer.filter((_, i) => i % 2 === 0 || i === f.outer.length - 1).map((q) => V(X(q.x), (q.y * Math.cos(a)) / k, (q.y * Math.sin(a)) / k)), 0.8 / k, 5));
  const Rr = 46; // roll radius at the gorge, as in the kinematics of the 2D view
  const axisR = sc.rollProfile[1].y + Rr;
  const xs = sc.rollProfile;
  const roll = revolveProfile(
    [P(xs[0].x - 34, 0), P(xs[0].x - 34, 16), P(xs[0].x, 16), ...xs.map((q) => P(q.x, axisR - q.y)), P(xs[3].x, 16), P(xs[3].x + 34, 16), P(xs[3].x + 34, 0)].map((q) => ({ x: X(q.x), r: q.y / k })),
    { axis: 'x', segments: 64 },
  );
  const rollMark = mergeMeshes([0, 1, 2].map((i) => rotateMesh(wireAlong(xs.map((q) => V(X(q.x), (axisR - q.y) / k, 0)), 0.9 / k, 5), 'x', (i * 2 * Math.PI) / 3)));
  const put = (m: TriangleMesh, t: 1 | -1) => translateMesh(rotateMesh(rotateMesh(m, 'x', f.rollAngle), 'y', t * sc.betaDeg * DEG), 0, (t * axisR) / k, 0);
  const bar = Math.min(8, sc.rP * 0.6);
  return {
    name: 'rotary tube piercing (Mannesmann)',
    parts: [
      { id: 'piece', role: 'hot', mesh: piece, conserving: true },
      ...(lines.length ? [{ id: 'lines', role: 'tool' as const, edges: false, mesh: mergeMeshes(lines) }] : []),
      { id: 'plug', role: 'insert', mesh: revolveProfile([...sc.ogive.map((q) => ({ x: X(q.x), r: q.y / k })), { x: X(sc.xOgiveEnd), r: 0 }], { axis: 'x', segments: 48 }) },
      { id: 'plug-bar', role: 'ram', mesh: cylinderSolid({ x0: X(sc.xOgiveEnd), x1: X(end + 30), r: bar / k, axis: 'x', segments: 32 }) },
      ...([1, -1] as const).flatMap((t): SolidPart[] => [
        { id: t > 0 ? 'roll-top' : 'roll-bottom', role: 'tool', mesh: put(roll, t) },
        { id: t > 0 ? 'mark-top' : 'mark-bottom', role: 'frame', edges: false, mesh: put(rollMark, t) },
      ]),
    ],
    vectors: [
      { from: V(X(f.tail - 34), 0, 0), to: V(X(f.tail - 6), 0, 0), kind: 'velocity', label: 'billet turns and advances' },
      { from: V(X(Math.max(f.front - 30, sc.xZoneEnd)), (sc.rO + 16) / k, 0), to: V(X(Math.max(f.front - 30, sc.xZoneEnd) + 28 * sc.lambda), (sc.rO + 16) / k, 0), kind: 'velocity', label: `${fmt(sc.lambda, 3)} × billet speed` },
    ],
    labels: [
      ...(o.cutaway ? [{ at: V(X(sc.xTip + 40), (sc.rP * 0.5) / k, (sc.rP * 0.5) / k), text: 'Plug on its bar', tone: 'part' as const }] : []),
      { at: V(X(sc.xGorge - 60), -(axisR + 26) / k, 24 / k), text: `Barrel roll, axis skewed ${sc.betaDeg}°`, tone: 'part' },
      { at: V(X((f.tail + 200) / 2), -sc.rB * 0.6 / k, (sc.rB * 0.8) / k), text: `Billet Ø${fmt(p.h0, 4)} mm`, tone: 'dim' },
    ],
    viewDir: V(0.34, 0.3, 0.9),
  };
}

// ───────────────────────────── all variants ─────────────────────────────

export function rollingSolid(p: RollingParams, sol: RollingSolution, progress: number, o: SolidOptions, hot: boolean): SolidScene {
  const flat = rollingDrawing(p, sol, progress, { hill: () => 1, strain: false, work: 'work' });
  const eMax = flat.eMax ?? 1;
  const c: Ctx = { p, sol, progress, o, eMax, work: hot ? 'hot' : 'work' };
  const rt = p.rollType ?? 'flat_2high';
  const b = rt === 'tandem' ? tandemMill(c) : rt === 'shape' ? shapeMill(c) : rt === 'ring' ? ringMill(c) : rt === 'thread' ? threadMill(c) : rt === 'piercing' ? piercingMill(c) : flatMill(c);
  const { name, note, ...scene } = b;
  return {
    ...scene,
    hud: (flat.hud ?? []) as [string, string][],
    stages: flat.stages as [string, number][] | undefined,
    view: `${o.cutaway && !b.uncut ? '3D cutaway' : '3D view'}, ${name}`,
    scale: [flat.scale, note].filter(Boolean).join(', '),
    strainMax: rt === 'thread' ? undefined : eMax,
    strainNote: rt === 'shape' ? `True strain ε = ln(A₀/A₁) = ${fmt(Math.log(shapeScene(p).lambda), 3)} at the exit` : rt === 'piercing' ? `True strain ε = ln(A₀/A₁) = ${fmt(Math.log(piercingScene(p).lambda), 3)} at the exit` : `True strain, ε = ln(h₀/h_f) = ${fmt(sol.eps, 3)} for the pass`,
  };
}
