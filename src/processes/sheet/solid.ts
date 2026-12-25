/**
 * 3D scenes of the sheet-metal variants. Geometry and motion are the tested frames of scene.ts and the tool outlines of
 * tools.ts, divided by the scale of the 2D view, so lengths are millimetres. Data strip, stages and the note on what is
 * enlarged come from the 2D drawing of the same state. Blank layout and the FLD test stay 2D (plane layout, diagram).
 */
import { strainScale } from '../../core/colormap';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { arcPts, offsetPath, type Pt } from '../../core/geometry2d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import {
  cylinderSolid,
  extrudePolygon,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  translateMesh,
  type ProfilePt,
  type SolidOptions,
  type SolidPart,
  type SolidRole,
  type SolidScene,
} from '../../core/solid3d';
import type { ComputeResult, Values } from '../../core/types';
import { outN, sheetDrawing } from './draw';
import { guillotineArea, type SheetParams } from './model';
import { HYDRO_DEPTH, VIEW, capRadius, guillotineFrame, hydroFrame, hydroTimeline, ironFrame, ironScene, mandrelR, shearFrame, shearTimeline, spinFrame, spinScene, stretchFrame, stretchShare } from './scene';
import { beadSolid, rollBendSolid, uBendSolid, vBendSolid, wipeSolid } from './solidBend';
import { cupState } from './tools';

const { cx } = VIEW;

/** What a variant adds to the common parts of the scene. */
export type Body = Pick<SolidScene, 'parts' | 'vectors' | 'labels' | 'clipBox' | 'viewDir' | 'uncut'> & { name: string; strainMax?: number; scaleNote?: string };

const force = (F: number) => fmtScaled(scaleForce(F), 3);
const P = (x: number, y: number): Pt => ({ x, y });

/** Part turned about the vertical axis from a half section in the px of the 2D view (y down, axis at x0). */
function turned(id: string, role: SolidRole, pts: readonly Pt[], o: SolidOptions, at: { x0: number; y0: number; k: number }, extra: Partial<SolidPart> & { whole?: boolean } = {}): SolidPart {
  const { whole, ...rest } = extra;
  const prof: ProfilePt[] = pts.map((q) => ({ x: -(q.y - at.y0) / at.k, r: (q.x - at.x0) / at.k }));
  const cut = o.cutaway && !whole;
  // without the cut the closed dies would hide the part: they are drawn as glass
  const glass = !o.cutaway && !whole && (role === 'die' || role === 'die2') ? { opacity: 0.35 } : {};
  return { id, role, mesh: revolveProfile(prof, { axis: 'y', cutaway: cut, segments: cut ? 54 : 72 }), ...glass, ...rest };
}

// ───────────────────────────── blanking and punching ─────────────────────────────

function shearSolid(p: SheetParams, Fmax: number, progress: number, o: SolidOptions): Body {
  const D = p.Dblank;
  const k0 = 240 / D;
  // same choice of scale as in the 2D view: thickness to scale if it can be, the clearance always visible
  const tPx = clamp(p.t * k0, 5, 24) < p.t * k0 ? 24 : p.t * k0 < 5 ? 6 : p.t * k0;
  const k = p.t * k0 > 24 ? 24 / p.t : k0;
  const slugW = p.t * k0 > 24 ? Math.max(60, D * k) : 240;
  const f = shearFrame(slugW, Math.max(p.aClear * p.t * k, 3), tPx, progress);
  const at = { x0: cx, y0: f.yTop + tPx, k };
  const yBot = f.yTop + tPx;
  const rp = f.punchR - cx;
  const rd = f.dieR - cx;
  const rim = Math.max(rp * 1.75, rp + 70);
  const half = (pts: readonly Pt[]) => pts.map((q) => P(Math.min(q.x, cx + rim), q.y));
  const parts: SolidPart[] = [];
  const pen = f.punchBottom - f.yTop;
  if (f.sheet) {
    const right = f.sheet.slice(3, 9); // punch corner … die corner of the right half
    parts.push(turned('sheet', 'work', [P(cx, right[0].y), ...half(right), P(cx, right[5].y)], o, at));
  }
  if (f.stock) parts.push(turned('strip', 'work', half(f.stock[1]), o, at));
  if (f.slug) parts.push(turned('blank', 'work', [P(cx, f.slug[1].y), f.slug[1], f.slug[2], f.slug[3], P(cx, f.slug[3].y)], o, at, { whole: true }));
  const land = Math.max(14, tPx * 1.6);
  const dieH = 70;
  const relief = (dieH - land) * Math.tan(3 * DEG);
  const R = (r: number) => cx + r;
  parts.push(
    turned('die', 'die', [P(R(rd), yBot), P(R(rd), yBot + land), P(R(rd + relief), yBot + dieH), P(R(rim), yBot + dieH), P(R(rim), yBot)], o, at),
    turned('base', 'die2', [P(R(rd + relief + 10), yBot + dieH), P(R(rim + 10), yBot + dieH), P(R(rim + 10), yBot + dieH + 22), P(R(rd + relief + 10), yBot + dieH + 22)], o, at),
  );
  const stripB = Math.min(f.yTop, f.punchBottom + 6);
  const shoeB = f.punchBottom - 92;
  parts.push(
    turned('stripper', 'die2', [P(R(rp + 4), stripB - 16), P(R(rim - 6), stripB - 16), P(R(rim - 6), stripB), P(R(rp + 4), stripB)], o, at),
    turned('punch', 'tool', [P(cx, shoeB), P(R(rp), shoeB), P(R(rp), f.punchBottom), P(cx, f.punchBottom)], o, at, { whole: true }),
    turned('shoe', 'ram', [P(cx, shoeB - 20), P(R(Math.min(rim - 10, rp + 60)), shoeB - 20), P(R(Math.min(rim - 10, rp + 60)), shoeB), P(cx, shoeB)], o, at),
  );
  const tl = shearTimeline.at(progress);
  const Fnow = tl.name === 'approach' ? 0 : tl.name === 'penetrate' ? Fmax * Math.min(1, pen / (0.3 * tPx)) : tl.name === 'fracture' ? lerp(0.97, 0.1, tl.u) * Fmax : 0.07 * Fmax;
  const y = (v: number) => -(v - at.y0) / k;
  const x = (v: number) => v / k;
  return {
    name: 'blanking in a die',
    parts,
    vectors: Fnow > 0 ? [{ from: { x: 0, y: y(shoeB - 92), z: 0 }, to: { x: 0, y: y(shoeB - 24), z: 0 }, kind: 'force', label: tl.name === 'push' ? 'Stripping and push-out' : `F_max = ${force(Fmax)}` }] : [],
    labels: [
      { at: { x: x(rp * 0.7), y: y(f.punchBottom - 50), z: x(rp * 0.7) }, text: 'Punch', tone: 'part' },
      { at: { x: x(rim - 20), y: y(stripB - 8), z: 0 }, text: 'Stripper', tone: 'part' },
      { at: { x: x(rim - 20), y: y(yBot + 40), z: 0 }, text: 'Die', tone: 'part' },
      { at: { x: x((rd + rim) / 2 + 10), y: y(f.yTop + tPx / 2), z: 0 }, text: `Strip, T = ${fmt(p.t, 3)} mm`, tone: 'dim' },
      ...(f.slug ? [{ at: { x: x(rd * 0.7), y: y(f.slug[3].y - 0.2 * tPx), z: x(rd * 0.7) }, text: `Blank Ø${fmt(D, 4)} mm`, tone: 'dim' as const }] : []),
    ],
    viewDir: { x: 0.62, y: 0.46, z: 0.74 },
  };
}

// ───────────────────────────── straight blade ─────────────────────────────

function guillotineSolid(p: SheetParams, Fmax: number, progress: number): Body {
  const f = guillotineFrame(p.lambda, p.t, progress);
  const k = (f.xR - f.xL) / p.Lline;
  const X = (x: number) => (x - cx) / k;
  const Y = (y: number) => -(y - f.yTop - f.tPx) / k;
  const poly = (pts: readonly Pt[], z0: number, z1: number) => extrudePolygon(pts.map((q) => P(X(q.x), Y(q.y))), { z0: z0 / k, z1: z1 / k });
  const xs = linspace(f.xL, f.xR, 90);
  const top = (x: number) => Math.max(f.yTop, f.edgeY(x));
  const yB = f.yTop + f.tPx;
  const [b0, b1] = [f.xL - 30, f.xR + 30];
  const blade = f.edgeY(b1) - 34;
  const keep = 150; // sheet that stays on the table
  const off = 90; // strip that is cut off
  const bt = 14;
  const rect = (x0: number, y0: number, x1: number, y1: number) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
  const parts: SolidPart[] = [
    { id: 'table', role: 'die2', mesh: poly(rect(b0 - 16, yB, b1 + 16, yB + 40), -keep - 10, -bt) },
    { id: 'lower-blade', role: 'tool', mesh: poly(rect(b0 - 16, yB, b1 + 16, yB + 26), -bt, 0) },
    { id: 'sheet', role: 'work', mesh: poly(rect(f.xL, f.yTop, f.xR, yB), -keep, 0), conserving: true },
    // the strip goes down with the blade as far as the blade has reached; ahead of the blade it is still part of the sheet
    { id: 'strip', role: 'work', mesh: poly([...xs.map((x) => P(x, top(x))), ...[...xs].reverse().map((x) => P(x, top(x) + f.tPx))], 0, off), conserving: true },
    { id: 'upper-blade', role: 'tool', mesh: poly([P(b0, f.edgeY(b0)), P(b1, f.edgeY(b1)), P(b1, blade), P(b0, blade)], 0, bt) },
    { id: 'ram', role: 'ram', mesh: poly(rect(b0 - 10, blade - 40, b1 + 10, blade), -4, bt + 16) },
    { id: 'hold-down', role: 'die', mesh: poly(rect(f.xL - 10, f.yTop - 12, f.xR + 10, f.yTop), -70, -40) },
  ];
  const ga = guillotineArea(p);
  const contact = f.contact;
  const y = (v: number) => Y(v);
  return {
    name: 'straight-blade shearing',
    uncut: true,
    parts,
    vectors: contact ? [{ from: { x: 0, y: y(blade - 120), z: 6 / k }, to: { x: 0, y: y(blade - 46), z: 6 / k }, kind: 'force', label: `F = ${force(Fmax)}` }] : [],
    labels: [
      ...(contact && p.lambda > 0 ? [{ at: { x: X((contact[0] + contact[1]) / 2), y: y(f.edgeY((contact[0] + contact[1]) / 2)), z: bt / k }, text: `Cut now: l = T/tan α = ${fmt(Math.min(ga.l, p.Lline), 3)} mm`, tone: 'dim' as const }] : []),
      { at: { x: X(b1 - 40), y: y(f.edgeY(b1 - 40) - 12), z: bt / k }, text: `Upper blade, α = ${fmt(p.lambda, 3)}°`, tone: 'part' },
      { at: { x: X(f.xL + 40), y: y(top(f.xL + 40)), z: (off * 0.7) / k }, text: 'Cut-off strip', tone: 'part' },
      { at: { x: X(b1 + 16), y: y(yB + 14), z: -bt / 2 / k }, text: 'Lower blade', tone: 'part' },
    ],
    viewDir: { x: 0.36, y: 0.42, z: 0.84 },
    scaleNote: 'sheet width shortened',
  };
}

// ───────────────────────────── deep drawing ─────────────────────────────

function cupSolid(p: SheetParams, result: ComputeResult, progress: number, o: SolidOptions): Body {
  const c = cupState(p, outN(result, 'F'), progress);
  const { tool, prof, s, tD, outer, dieDepth, yP, dr } = c;
  const eMax = strainScale(Math.log(c.DR));
  const ears = Math.abs(c.amp) > 1e-9;
  const at = { x0: 0, y0: 0, k: 1 };
  /** Sheet section around a piece of the centreline (mm), with the strain |ln(r₀/r)| and the ears at the rim. */
  const shell = (pts: readonly Pt[], from: readonly number[], dy = 0) => {
    const point = (side: readonly Pt[]) => side.map((q, i): ProfilePt => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const w = c.amp * (from[i] / tool.r0) ** 6;
      const r = pts[i].x;
      return { x: -(q.y + dy), r: Math.max(0, q.x), strain: r > 1e-6 && from[i] > 1e-6 ? Math.abs(Math.log(from[i] / r)) : 0, shift: { x: (-(b.y - a.y) / L) * w, r: ((b.x - a.x) / L) * w } };
    });
    const profile = [...point(offsetPath(pts, tD / 2)), ...point(offsetPath(pts, -tD / 2)).reverse()];
    return revolveProfile(profile, { axis: 'y', cutaway: o.cutaway, segments: o.cutaway ? 72 : 96, strainMax: o.strain ? eMax : undefined, ripple: ears ? (th) => Math.cos(4 * th) : undefined });
  };
  const parts: SolidPart[] = [];
  if (c.f.torn) {
    const yCut = prof.yPunch - tool.rc;
    const i = Math.max(2, prof.pts.findIndex((q) => q.y < yCut));
    parts.push({ id: 'torn-bottom', role: 'work', mesh: shell(prof.pts.slice(0, i), prof.from.slice(0, i), (c.u - c.tearAt) * c.stroke) }, { id: 'cup', role: 'work', mesh: shell(prof.pts.slice(i + 1), prof.from.slice(i + 1)) });
  } else parts.push({ id: 'cup', role: 'work', mesh: shell(prof.pts, prof.from), conserving: true });
  const dieIn = [P(tool.rDie + tool.Rd, 0), ...arcPts(tool.rDie + tool.Rd, tool.Rd, tool.Rd, -Math.PI / 2, -Math.PI, 12)];
  const hB = -tD - (c.f.holderDrop * 0.6) / s;
  const hIn = tool.rDie + tD * 0.6;
  const hT = 22 / s;
  const top = yP - 70 / s;
  parts.push(
    turned('die', 'die', [P(outer, 0), ...dieIn, P(tool.rDie, dieDepth), P(outer, dieDepth)], o, at),
    turned('base', 'die2', [P(0, dieDepth), P(outer + 6 / s, dieDepth), P(outer + 6 / s, dieDepth + 14 / s), P(0, dieDepth + 14 / s)], o, at),
    turned('blank-holder', 'die2', [P(hIn, hB - hT), P(outer - 6 / s, hB - hT), P(outer - 6 / s, hB), P(hIn, hB)], o, at),
    turned('punch', 'tool', [P(0, top), P(tool.rp, top), P(tool.rp, yP - tool.rc), ...arcPts(tool.rp - tool.rc, yP - tool.rc, tool.rc, 0, Math.PI / 2, 12), P(0, yP)], o, at, { whole: true }),
    turned('ram', 'ram', [P(0, top - 60 / s), P(tool.rp * 0.42, top - 60 / s), P(tool.rp * 0.42, top), P(0, top)], o, at, { whole: true }),
  );
  const Fh = outN(result, 'Fh');
  const len = 34 / s;
  const xh = outer * 0.86;
  return {
    name: 'deep drawing',
    parts,
    strainMax: eMax,
    vectors: [
      ...(c.Fnow > 0 && !(c.u >= 1) ? [{ from: { x: 0, y: -(top - 60 / s) + len * 1.1, z: 0 }, to: { x: 0, y: -(top - 60 / s) + 2 / s, z: 0 }, kind: 'force' as const, label: `F = ${force(c.Fnow)}` }] : []),
      { from: { x: -xh, y: -(hB - hT) + len, z: 0 }, to: { x: -xh, y: -(hB - hT) + 1 / s, z: 0 }, kind: 'force', label: `F_h = ${force(Fh)}` },
      { from: { x: xh, y: -(hB - hT) + len, z: 0 }, to: { x: xh, y: -(hB - hT) + 1 / s, z: 0 }, kind: 'force' },
    ],
    labels: [
      { at: { x: tool.rp * 0.7, y: -(yP - 45 / s), z: tool.rp * 0.7 }, text: `Punch Ø${fmt(p.Dp, 4)} mm`, tone: 'part' },
      { at: { x: outer * 0.92, y: -(hB - hT / 2), z: 0 }, text: 'Blank holder', tone: 'part' },
      { at: { x: outer * 0.92, y: -dieDepth * 0.5, z: 0 }, text: 'Draw die', tone: 'part' },
      ...(c.f.torn
        ? [{ at: { x: tool.rDie, y: -(prof.yPunch - tool.rc), z: 0 }, text: 'Wall torn at the punch radius', tone: 'part' as const }]
        : prof.flange && c.u > 0.02
          ? [{ at: { x: 0, y: tD / 2, z: lerp(tool.rDie + tool.Rd, prof.D / 2, 0.6) }, text: `Flange Ø${fmt(prof.D, 4)} mm`, tone: 'dim' as const }]
          : c.u > 0.02 && ears
            ? [{ at: { x: 0, y: -prof.pts[prof.pts.length - 1].y, z: tool.rDie }, text: `Ears at ${dr.dR > 0 ? '0° and 90°' : '45°'}, ΔR = ${fmt(dr.dR, 3)}`, tone: 'dim' as const }]
            : [{ at: { x: 0, y: tD / 2, z: tool.r0 * 0.9 }, text: `Blank Ø${fmt(p.Db, 4)} mm`, tone: 'dim' as const }]),
    ],
    viewDir: { x: 0.6, y: 0.5, z: 0.78 },
    scaleNote: ears ? 'ears exaggerated' : undefined,
  };
}

// ───────────────────────────── ironing ─────────────────────────────

function ironSolid(p: SheetParams, F: number, progress: number, o: SolidOptions): Body {
  const sc = ironScene(p.Dp, p.t, p.tIron, p.Hcup0);
  const f = ironFrame(sc, progress);
  const { k, rPunch: r, t0Px: t0, t1Px: t1, xRing: xR } = sc;
  const eps = Math.log(sc.A0 / sc.A1);
  const eMax = strainScale(eps);
  const q = (x: number, y: number, strain = 0): ProfilePt => ({ x: (x - xR) / k, r: y / k, strain });
  const xT = xR - (14 * (t0 - t1)) / (t0 + 3 - t1);
  const rOut = (x: number) => (x <= xT ? r + t0 : lerp(r + t0, r + t1, (x - xT) / Math.max(1e-6, xR - xT)));
  const rev = (pts: ProfilePt[], whole = false) => revolveProfile(pts, { axis: 'x', cutaway: o.cutaway && !whole, segments: 60, strainMax: o.strain ? eMax : undefined });
  const wall: ProfilePt[] = [];
  if (f.xRim < xR - 1e-6) {
    const xs = [f.xRim, ...linspace(Math.max(f.xRim, xT), xR, 7).slice(f.xRim < xT ? 0 : 1)];
    for (const x of xs) wall.push(q(x, rOut(x), x <= xT ? 0 : (eps * (x - xT)) / Math.max(1e-6, xR - xT)));
  } else wall.push(q(f.xRim, r + t1, eps));
  const cup: ProfilePt[] = [
    ...wall,
    q(Math.max(xR, f.xNose - 0.01), r + t1, eps),
    q(f.xNose, r + t1, 0),
    q(f.xNose + t0, r + t1, 0),
    q(f.xNose + t0, 0, 0),
    q(f.xNose, 0, 0),
    q(f.xNose, r, 0),
    q(Math.max(xR, f.xNose - 0.01), r, eps),
    ...[...wall].reverse().map((w) => ({ ...w, r: r / k })),
  ];
  const x0 = Math.min(f.xNose, xR - sc.H0 * k) - 40;
  const X = (x: number) => (x - xR) / k;
  const len = 46;
  return {
    name: 'ironing of a cup',
    strainMax: eMax,
    parts: [
      { id: 'cup', role: 'work', mesh: rev(cup), conserving: true },
      { id: 'ring', role: 'die', mesh: rev([q(xR - 18, r + t0 + 4), q(xT, r + t0 + 0.2), q(xR, r + t1), q(xR + 10, r + t1), q(xR + 18, r + t1 + 3), q(xR + 18, r + t0 + 44), q(xR - 18, r + t0 + 44)]), opacity: o.cutaway ? undefined : 0.4 },
      { id: 'punch', role: 'tool', mesh: rev([q(x0, 0), q(f.xNose, 0), q(f.xNose, r), q(x0, r)], true) },
      { id: 'ram', role: 'ram', mesh: rev([q(x0 - 36, 0), q(x0, 0), q(x0, r * 0.6), q(x0 - 36, r * 0.6)], true) },
    ],
    vectors: [
      { from: { x: X(x0 - 36 - len), y: 0, z: 0 }, to: { x: X(x0 - 38), y: 0, z: 0 }, kind: 'force', label: `F = ${force(F)}` },
      { from: { x: X(f.xNose + t0 + 6), y: 0, z: 0 }, to: { x: X(f.xNose + t0 + 6 + len), y: 0, z: 0 }, kind: 'velocity', label: 'v punch' },
    ],
    labels: [
      { at: { x: X(xR), y: (r + t0 + 30) / k, z: 0 }, text: `Ironing ring, gap T_f = ${fmt(p.tIron, 3)} mm`, tone: 'part' },
      ...(f.thickMm * k > 20 ? [{ at: { x: X((f.xRim + xR) / 2 - 8), y: -(r + t0) / k, z: 0 }, text: `Wall T₀ = ${fmt(p.t, 3)} mm`, tone: 'dim' as const }] : []),
      ...(f.ironedMm * k > 30 ? [{ at: { x: X((xR + f.xNose) / 2 + 10), y: -(r + t1) / k, z: 0 }, text: `Ironed wall ${fmt(p.tIron, 3)} mm`, tone: 'dim' as const }] : []),
      { at: { x: X(x0 + 12), y: r / k, z: 0 }, text: `Punch Ø${fmt(p.Dp, 4)} mm`, tone: 'part' },
    ],
    viewDir: { x: 0.36, y: 0.42, z: 0.84 },
  };
}

// ───────────────────────────── stretch forming ─────────────────────────────

function stretchSolid(p: SheetParams, progress: number, o: SolidOptions): Body {
  const tPx = clamp(5 + Math.sqrt(p.t) * 3, 6, 14);
  const f = stretchFrame(p.wS, p.l0s, p.l1s, tPx, progress);
  const k = 454 / p.l0s;
  const ratio = 1 + stretchShare(progress) * (p.l1s / p.l0s - 1);
  const eMax = strainScale(Math.log(p.l1s / p.l0s));
  const w = clamp(p.wS, 0.15 * p.l0s, 0.8 * p.l0s);
  const z = w / 2;
  const X = (x: number) => (x - cx) / k;
  const Y = (y: number) => -(y - f.blockBase) / k;
  const solid = (pts: readonly Pt[], z0: number, z1: number, strain?: number) => extrudePolygon(pts.map((q) => P(X(q.x), Y(q.y))), { z0, z1, strainAt: strain === undefined ? undefined : () => strain, strainMax: strain !== undefined && o.strain ? eMax : undefined });
  const front = o.cutaway ? z * 0.1 : z;
  const parts: SolidPart[] = [
    { id: 'sheet', role: 'work', mesh: solid([...offsetPath(f.sheet, f.thicknessPx / 2), ...offsetPath(f.sheet, -f.thicknessPx / 2).reverse()], -z, z, Math.log(ratio)) },
    { id: 'block', role: 'die', mesh: solid([...f.block, P(f.block[f.block.length - 1].x, f.blockBase + 26), P(f.block[0].x, f.blockBase + 26)], -z * 1.06, front * 1.06) },
    { id: 'ram', role: 'ram', mesh: translateMesh(cylinderSolid({ x0: -110 / k, x1: -26 / k, r: 30 / k, axis: 'y' }), 0, 0, 0) },
  ];
  const vectors: Body['vectors'] = [{ from: { x: 70 / k, y: -110 / k, z: 0 }, to: { x: 70 / k, y: -50 / k, z: 0 }, kind: 'velocity', label: 'block rises' }];
  const strainNow = Math.log(ratio);
  const F = p.wS * p.t * (p.l0s / (p.l0s * ratio)) * p.K * Math.pow(Math.max(strainNow, 0), p.n);
  for (const sg of [-1, 1]) {
    const end = sg < 0 ? f.sheet[0] : f.sheet[f.sheet.length - 1];
    const nxt = sg < 0 ? f.sheet[1] : f.sheet[f.sheet.length - 2];
    const a = Math.atan2(end.y - nxt.y, end.x - nxt.x); // outwards along the sheet
    const u = P(Math.cos(a), Math.sin(a));
    const n = P(-u.y, u.x);
    const q = (s: number, h: number) => P(end.x + u.x * s + n.x * h, end.y + u.y * s + n.y * h);
    parts.push(
      { id: `jaw${sg}`, role: 'tool', mesh: solid([q(-4, -16), q(34, -16), q(34, 16), q(-4, 16)], -z * 1.03, z * 1.03) },
      { id: `rod${sg}`, role: 'ram', mesh: solid([q(34, -7), q(80, -7), q(80, 7), q(34, 7)], -7 / k, 7 / k) },
    );
    if (F > 0) vectors.push({ from: { x: X(q(84, 0).x), y: Y(q(84, 0).y), z: 0 }, to: { x: X(q(128, 0).x), y: Y(q(128, 0).y), z: 0 }, kind: 'force', label: sg > 0 ? `F = ${force(F)}` : undefined });
  }
  const mid = f.sheet[Math.floor(f.sheet.length / 2)];
  return {
    name: 'stretch forming over a block',
    strainMax: eMax,
    parts,
    vectors,
    labels: [
      { at: { x: X(cx - 60), y: Y(f.blockBase + 12), z: front * 1.06 }, text: 'Form block', tone: 'part' },
      { at: { x: X(f.sheet[0].x) - 10 / k, y: Y(f.sheet[0].y), z: z * 1.03 }, text: 'Gripping jaw', tone: 'part' },
      { at: { x: X(mid.x) + 30 / k, y: Y(mid.y) + 4 / k, z: -z * 0.4 }, text: `l = ${fmt(p.l0s * ratio, 4)} mm, ε = ${fmt(strainNow, 3)}`, tone: 'dim' },
    ],
    viewDir: { x: 0.32, y: 0.46, z: 0.83 },
  };
}

// ───────────────────────────── hydroforming ─────────────────────────────

function hydroSolid(p: SheetParams, progress: number, o: SolidOptions): Body {
  const Db = Math.max(p.Db, p.Dp * 1.08);
  const k = Math.min(214 / (Db / 2), 150 / (p.Dp / 2));
  const a = (p.Dp / 2) * k;
  const rb = (Db / 2) * k;
  const tPx = clamp(p.t * k, 3, 12);
  const f = hydroFrame(a, tPx, progress);
  const { ySheet, hCav } = f;
  const at = { x0: cx, y0: ySheet, k };
  const Rc = capRadius(a, hCav);
  const half = Math.asin(Math.min(1, a / Rc));
  const outer = rb + 26;
  const yBot = ySheet + hCav + 46;
  const chamber = Math.max(a + 4, rb - 6);
  const yS = ySheet - tPx / 2;
  const eMax = strainScale(Math.log(1 + HYDRO_DEPTH ** 2));
  const eps = Math.log(f.areaRatio);
  const right = f.dome.filter((q) => q.x >= cx - 1e-9);
  const centre = [P(cx, right.length ? Math.max(...f.dome.map((q) => q.y)) : yS), ...right.filter((q) => q.x > cx + 0.5).sort((u, v) => u.x - v.x), P(cx + chamber, yS), P(cx + rb, yS)];
  const tAt = (q: Pt) => (q.x <= cx + a ? f.thicknessPx : tPx);
  const face = (sg: 1 | -1) => offsetPath(centre, 1).map((q, i): ProfilePt => {
    const c = centre[i];
    const h = (sg * tAt(c)) / 2;
    return { x: -(c.y + (q.y - c.y) * h - ySheet) / k, r: Math.max(0, c.x + (q.x - c.x) * h - cx) / k, strain: c.x <= cx + a ? eps : 0 };
  });
  const sheet = revolveProfile([...face(1), ...face(-1).reverse()], { axis: 'y', cutaway: o.cutaway, segments: 72, strainMax: o.strain ? eMax : undefined });
  const lift = (pts: Pt[], d: number) => offsetPath(pts, d).map((q) => P(Math.max(cx, q.x), q.y - f.lift));
  const inner = centre.filter((q) => q.x <= cx + chamber + 0.01);
  const dia = [...lift(inner, tPx / 2 + 0.5), ...lift(inner, tPx / 2 + 6).reverse()];
  const top = ySheet - tPx - f.lift;
  const yRoof = top - 96;
  const pNow = progress < hydroTimeline.end('clamp') ? 0 : f.u;
  const y = (v: number) => -(v - ySheet) / k;
  return {
    name: 'sheet hydroforming',
    strainMax: eMax,
    parts: [
      { id: 'sheet', role: 'work', mesh: sheet },
      turned('die', 'die', [P(cx + 3, ySheet + hCav + 0.1), ...arcPts(cx, ySheet + hCav - Rc, Rc, Math.PI / 2, Math.PI / 2 - half, 30).slice(1), P(cx + outer, ySheet), P(cx + outer, yBot), P(cx + 3, yBot)], o, at),
      turned('chamber', 'die2', [P(cx, yRoof), P(cx + outer, yRoof), P(cx + outer, top - 0.5), P(cx + chamber, top - 0.5), P(cx + chamber, yRoof + 16), P(cx, yRoof + 16)], o, at),
      turned('fluid', 'fluid', [P(cx, yRoof + 16), P(cx + chamber, yRoof + 16), ...lift(inner, tPx / 2 + 6).reverse()], o, at, { edges: false, opacity: 0.45 }),
      turned('diaphragm', 'rubber', dia, o, at),
      turned('ram', 'ram', [P(cx, yRoof - 46), P(cx + 30, yRoof - 46), P(cx + 30, yRoof), P(cx, yRoof)], o, at, { whole: true }),
    ],
    vectors: [
      { from: { x: 0, y: y(yRoof - 96), z: 0 }, to: { x: 0, y: y(yRoof - 49), z: 0 }, kind: 'force', label: 'Press force' },
      ...(pNow > 0.02 ? [0.2, 0.6].map((u) => ({ from: { x: (a * u * 0.72) / k, y: y(top - 70), z: (a * u * 0.72) / k }, to: { x: (a * u * 0.72) / k, y: y(top - 30), z: (a * u * 0.72) / k }, kind: 'velocity' as const })) : []),
    ],
    labels: [
      { at: { x: (outer * 0.7) / k, y: y(yRoof + 8), z: 0 }, text: 'Pressure chamber', tone: 'part' },
      { at: { x: (chamber * 0.6) / k, y: y(top - 50), z: 0 }, text: 'Pressurised fluid', tone: 'part' },
      { at: { x: (a * 0.5) / k, y: y(centre.reduce((m, q) => (Math.abs(q.x - cx - a * 0.5) < Math.abs(m.x - cx - a * 0.5) ? q : m)).y - 5), z: 0 }, text: 'Rubber diaphragm', tone: 'part' },
      { at: { x: (outer * 0.9) / k, y: y((ySheet + yBot) / 2), z: 0 }, text: `Die cavity Ø${fmt(p.Dp, 4)} mm`, tone: 'dim' },
    ],
    viewDir: { x: 0.62, y: 0.44, z: 0.76 },
  };
}

// ───────────────────────────── shear spinning ─────────────────────────────

function spinSolid(p: SheetParams, F: number, progress: number, o: SolidOptions): Body {
  const sc = spinScene(p.Db, p.Dp, p.alphaCone, p.t);
  const cy = 0;
  const f = spinFrame(sc, progress, cy);
  const k = sc.s;
  const eps = Math.log(p.t / (p.t * Math.sin(p.alphaCone * DEG)));
  const eMax = strainScale(eps);
  const X = (x: number) => (x - sc.xTip) / k;
  const strainMax = o.strain ? eMax : undefined;
  const shell = (pts: readonly Pt[], t: number, strain: number) => {
    const side = (d: number) => offsetPath(pts, d).map((q): ProfilePt => ({ x: X(q.x), r: Math.max(0, -q.y) / k, strain }));
    return revolveProfile([...side(t / 2), ...side(-t / 2).reverse()], { axis: 'x', cutaway: o.cutaway, segments: 72, strainMax });
  };
  const cyl = (x0: number, x1: number, r: number) => cylinderSolid({ x0: X(x0), x1: X(x1), r: r / k, axis: 'x', segments: 60 });
  const turn = 2 * Math.PI * f.revs * progress;
  const bolts = [0, 1, 2].map((i) => translateMesh(cylinderSolid({ x0: X(sc.xBase - 60), x1: X(sc.xBase - 50), r: 6 / k, axis: 'x', segments: 16 }), 0, ((sc.rb + 16) / k) * Math.cos((2 * Math.PI * i) / 3), ((sc.rb + 16) / k) * Math.sin((2 * Math.PI * i) / 3)));
  const xs = linspace(sc.xBase - 60, sc.xTip, 24);
  const mandrel = revolveProfile([{ x: X(xs[0]), r: 0 }, { x: X(sc.xTip), r: 0 }, ...[...xs].reverse().map((x) => ({ x: X(x), r: mandrelR(sc, x) / k }))], { axis: 'x', segments: 72 });
  // roller: disc whose rounded rim rides on the wall; its axis lies along the cone, behind the cut-open quarter
  const R = f.rollerR / k;
  const Rd = 32 / k;
  const n = P(Math.sin(sc.alpha), Math.cos(sc.alpha)); // outward normal of the cone (x, up)
  const mid = P(X(f.roller.x) + n.x * Rd, -f.roller.y / k + n.y * Rd);
  const disc = revolveProfile([{ x: -R, r: 0 }, { x: R, r: 0 }, ...arcPts(0, 0, R, 0, Math.PI, 16).map((q) => ({ x: q.x, r: Rd + q.y }))], { axis: 'x', segments: 60 });
  const shaft = cylinderSolid({ x0: -R * 3, x1: R * 3, r: Rd * 0.22, axis: 'x', segments: 24 });
  const tilt = Math.atan2(Math.sin(sc.alpha), -Math.cos(sc.alpha)); // direction of the cone line towards the base
  const roller = translateMesh(rotateMesh(mergeMeshes([disc, shaft]), 'z', tilt), mid.x, mid.y, 0);
  const back = o.cutaway ? -50 * DEG : 0;
  const about = (x: number, y: number) => ({ x, y: y * Math.cos(back), z: y * Math.sin(back) });
  const parts: SolidPart[] = [
    { id: 'mandrel', role: 'mandrel', mesh: mandrel },
    { id: 'faceplate', role: 'frame', mesh: rotateMesh(mergeMeshes([cyl(sc.xBase - 92, sc.xBase - 60, sc.rb + 30), ...bolts]), 'x', turn) },
    { id: 'wall', role: 'work', mesh: shell(f.wall, sc.tWallPx, eps) },
    { id: 'disc', role: 'work', mesh: revolveProfile([{ x: 0, r: 0 }, { x: sc.tPx / k, r: 0 }, { x: sc.tPx / k, r: sc.r0 / k }, { x: 0, r: sc.r0 / k }], { axis: 'x', cutaway: o.cutaway, segments: 60, strainMax }) },
    { id: 'tailstock', role: 'ram', mesh: mergeMeshes([cyl(sc.xTip + sc.tPx, sc.xTip + sc.tPx + 18, sc.r0 * 0.7), cyl(sc.xTip + sc.tPx + 18, sc.xTip + sc.tPx + 80, Math.min(13, sc.r0 * 0.5))]) },
    { id: 'roller', role: 'tool', mesh: rotateMesh(roller, 'x', back) },
  ];
  if (f.roller.y > -sc.rb) {
    // from the formed wall the sheet runs round the roller nose into the flat, unstrained flange
    const wrap = linspace(0, 1, 10).map((u) => {
      const ang = lerp(Math.atan2(-n.y, -n.x), -Math.PI, u);
      const rad = f.rollerR + lerp(sc.tWallPx, sc.tPx, u) / 2;
      return { c: P(f.roller.x + rad * Math.cos(ang), f.roller.y - rad * Math.sin(ang)), t: lerp(sc.tWallPx, sc.tPx, u), e: eps * (1 - u) };
    });
    const path = [...wrap, { c: P(wrap[9].c.x, -sc.rb), t: sc.tPx, e: 0 }];
    const side = (sg: number) => offsetPath(path.map((w) => w.c), 1).map((q, i): ProfilePt => {
      const { c, t, e } = path[i];
      return { x: X(c.x + (q.x - c.x) * ((sg * t) / 2)), r: Math.max(0, -(c.y + (q.y - c.y) * ((sg * t) / 2))) / k, strain: e };
    });
    parts.push({ id: 'flange', role: 'work', mesh: revolveProfile([...side(1), ...side(-1).reverse()], { axis: 'x', cutaway: o.cutaway, segments: 72, strainMax }) });
  }
  const tip = P(mid.x + n.x * (Rd + R) * 1.05, mid.y + n.y * (Rd + R) * 1.05);
  const tail = P(tip.x + (n.x * 40) / k, tip.y + (n.y * 40) / k);
  const mw = f.wall[Math.floor(f.wall.length / 2)];
  return {
    name: 'shear spinning of a cone',
    strainMax: eMax,
    parts,
    vectors: [{ from: about(tail.x, tail.y), to: about(tip.x, tip.y), kind: 'force', label: `F_t = ${force(F)}` }],
    labels: [
      { at: { x: X(sc.xBase - 30), y: -(sc.rb * 0.8) / k, z: (sc.rb * 0.6) / k }, text: 'Mandrel', tone: 'part' },
      { at: about(mid.x, mid.y), text: 'Roller', tone: 'part' },
      { at: { x: X(sc.xTip + sc.tPx + 60), y: 0, z: Math.min(13, sc.r0 * 0.5) / k }, text: 'Tailstock', tone: 'part' },
      ...(progress > 0.15 ? [{ at: { x: X(mw.x), y: mw.y / k, z: 0 }, text: `t_f = t₀ sin α = ${fmt(p.t * Math.sin(p.alphaCone * DEG), 3)} mm`, tone: 'dim' as const }] : []),
    ],
    viewDir: { x: 0.5, y: 0.36, z: 0.8 },
  };
}

// ───────────────────────────── all variants ─────────────────────────────

/** Variants with a 3D scene. */
export const hasSheetSolid = (mode: string) => mode !== 'nesting' && mode !== 'fld';

export function sheetSolid(p: SheetParams, values: Values, progress: number, o: SolidOptions, result: ComputeResult): SolidScene {
  const flat = sheetDrawing(p, values, progress, false, result);
  const Fmax = outN(result, 'F');
  const ctx = { p, progress, Fmax, tPx: clamp(5 + Math.sqrt(p.t) * 4.5, 6, 26), o };
  const body = ((): Body => {
    switch (p.mode) {
      case 'shearing': return shearSolid(p, Fmax, progress, o);
      case 'guillotine': return guillotineSolid(p, Fmax, progress);
      case 'bending': return vBendSolid(ctx);
      case 'u_bending': return uBendSolid(ctx);
      case 'wipe_bending': return wipeSolid(ctx);
      case 'roll_bending': return rollBendSolid(ctx);
      case 'beading': return beadSolid(ctx);
      case 'ironing': return ironSolid(p, Fmax, progress, o);
      case 'stretch_forming': return stretchSolid(p, progress, o);
      case 'hydroforming': return hydroSolid(p, progress, o);
      case 'spinning': return spinSolid(p, outN(result, 'Ft'), progress, o);
      default: return cupSolid(p, result, progress, o);
    }
  })();
  const { name, scaleNote, ...rest } = body;
  return {
    ...rest,
    hud: (flat.hud ?? []) as [string, string][],
    stages: flat.stages as [string, number][] | undefined,
    view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`,
    scale: scaleNote ? `${flat.scale}, ${scaleNote}` : flat.scale,
    strainNote: body.strainMax === undefined ? undefined : flat.strainNote,
  };
}
