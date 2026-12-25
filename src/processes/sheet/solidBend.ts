/** 3D scenes of the bending variants: the plane section of the 2D view extended along the bend line. */
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { arcPts, offsetPath, type Pt } from '../../core/geometry2d';
import { DEG, clamp, linspace } from '../../core/numeric';
import { cylinderSolid, extrudePolygon, mergeMeshes, rotateMesh, translateMesh, type SolidOptions, type SolidPart, type SolidRole, type SolidVector } from '../../core/solid3d';
import { mirrorX } from '../../core/shapes';
import { springback, type SheetParams } from './model';
import { VIEW, beadFrame, beadScene, rollBendFrame, uFrame, uScene, vbendFrame, vbendScene, wipeFrame } from './scene';
import type { Body } from './solid';
import { uPunchH, uTools, vTools, wipeScale, wipeTools } from './tools';

const { cx } = VIEW;
const P = (x: number, y: number): Pt => ({ x, y });
const force = (F: number) => fmtScaled(scaleForce(F), 3);

export interface BendSolidCtx {
  p: SheetParams;
  progress: number;
  Fmax: number;
  tPx: number;
  o: SolidOptions;
}

/**
 * Builder for one plane section: px of the 2D view (y down) to mm, extended along the bend line. The sheet keeps its full
 * length; in the cutaway the tools end behind the front part of the sheet, so that the bend stays visible.
 */
function section(p: SheetParams, o: SolidOptions, k: number, y0: number, span: number) {
  const full = clamp(p.wBend, span * 0.25, span * 1.1);
  const z = full / 2;
  const cut = o.cutaway ? z - Math.min(0.45 * full, 0.3 * span) : z * 1.04;
  const X = (x: number) => (x - cx) / k;
  const Y = (y: number) => -(y - y0) / k;
  const map = (pts: readonly Pt[]) => pts.map((q) => P(X(q.x), Y(q.y)));
  const rect = (x: number, y: number, w: number, h: number) => [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)];
  return {
    z, cut, X, Y, rect,
    tool: (id: string, role: SolidRole, pts: readonly Pt[]): SolidPart => ({ id, role, mesh: extrudePolygon(map(pts), { z0: -z * 1.04, z1: cut }) }),
    sheet: (centre: readonly Pt[], t: number): SolidPart => {
      const c = centre.filter((q, i) => i === 0 || Math.hypot(q.x - centre[i - 1].x, q.y - centre[i - 1].y) > 0.05);
      return { id: 'sheet', role: 'work', mesh: extrudePolygon(map([...offsetPath(c, t / 2), ...offsetPath(c, -t / 2).reverse()]), { z0: -z, z1: z }), conserving: true };
    },
    down: (x: number, yTop: number, label?: string, len = 46): SolidVector => ({ from: { x: X(x), y: Y(yTop - len), z: (cut - z) / 2 }, to: { x: X(x), y: Y(yTop - 2), z: (cut - z) / 2 }, kind: 'force', label }),
    note: p.wBend > full * 1.001 ? `bend length ${fmt(p.wBend, 4)} mm shortened` : p.wBend < full * 0.999 ? 'bend length enlarged' : undefined,
  };
}

const finite = (v: number, max: number) => (Number.isFinite(v) ? clamp(v, 0, max) : max);

export function vBendSolid({ p, progress, Fmax, tPx, o }: BendSolidCtx): Body {
  const sc = vbendScene(p.alphaBend, finite(springback(p).dAlpha, p.alphaBend), p.Wdie, p.Ri, p.t, tPx);
  const f = vbendFrame(sc, progress);
  const { die, punch, yB, yTop, half, B } = vTools(sc, f);
  const k = sc.k ?? (2 * sc.halfSpan) / Math.max(p.Wdie, 1e-9);
  const s = section(p, o, k, sc.yDie, (2 * half) / k);
  const end = f.sheet[f.sheet.length - 1];
  const W = Math.max(B, 30);
  const nose = P(f.nose.x, f.nose.y);
  return {
    name: 'V-die bending',
    scaleNote: s.note,
    parts: [
      s.tool('die', 'die', die),
      s.tool('bed', 'die2', s.rect(cx - half - 14, yB, 2 * half + 28, 22)),
      s.sheet(f.sheet, sc.tPx),
      s.tool('punch', 'tool', punch),
      s.tool('ram', 'ram', s.rect(cx - W, yTop - 30, 2 * W, 31)),
    ],
    vectors: f.phase === 'bend' ? [s.down(cx, yTop - 30, `F_max = ${force(Fmax)}`)] : [],
    labels: [
      { at: { x: s.X(nose.x), y: s.Y(nose.y - 20), z: s.cut }, text: `Punch, R = ${fmt(p.Ri, 3)} mm`, tone: 'part' },
      { at: { x: s.X(cx + half - 24), y: s.Y((sc.yDie + yB) / 2 + 6), z: s.cut }, text: `V-die, W = ${fmt(p.Wdie, 4)} mm`, tone: 'part' },
      { at: { x: s.X(end.x - 10), y: s.Y(end.y), z: s.z }, text: f.theta > 0.01 ? `Bend angle α = ${fmt((2 * f.theta) / DEG, 3)}°` : `Sheet, T = ${fmt(p.t, 3)} mm`, tone: 'dim' },
    ],
    viewDir: { x: 0.42, y: 0.36, z: 0.84 },
  };
}

export function uBendSolid({ p, progress, Fmax, tPx, o }: BendSolidCtx): Body {
  const sc = uScene(p.Wdie, p.Ri, p.t, tPx, finite(springback(p).dAlpha, 90));
  const f = uFrame(sc, progress);
  const { left, punch, yB, padW } = uTools(sc, f);
  const k = sc.k ?? (sc.wp + 2 * sc.c) / Math.max(p.Wdie, 1e-9);
  const s = section(p, o, k, sc.y0, 452 / k);
  const yP = f.yPunch;
  const rod = cylinderSolid({ x0: s.Y(yB + 30), x1: s.Y(f.yPad + 20), r: 9 / k, axis: 'y', segments: 28 });
  const tip = f.sheet[f.sheet.length - 1];
  return {
    name: 'U-die bending',
    scaleNote: s.note,
    parts: [
      s.tool('die-left', 'die', left),
      s.tool('die-right', 'die', mirrorX(left, cx)),
      s.tool('pad', 'die2', s.rect(cx - padW, f.yPad, 2 * padW, 20)),
      { id: 'pad-rod', role: 'ram', mesh: translateMesh(rod, 0, 0, (s.cut - s.z) / 2) },
      s.sheet(f.sheet, sc.tPx),
      s.tool('punch', 'tool', punch),
      s.tool('ram', 'ram', s.rect(cx - sc.wp / 2 - 8, yP - uPunchH(sc) - 26, sc.wp + 16, 27)),
    ],
    vectors: f.phase === 'bend' && f.theta < 89.9 * DEG ? [s.down(cx, yP - uPunchH(sc) - 26, `F_max = ${force(Fmax)}`)] : [],
    labels: [
      { at: { x: s.X(cx), y: s.Y(yP - 40), z: s.cut }, text: 'Punch', tone: 'part' },
      { at: { x: s.X(cx + 190), y: s.Y(sc.y0 + 50), z: s.cut }, text: `U-die, W = ${fmt(p.Wdie, 4)} mm`, tone: 'part' },
      { at: { x: s.X(cx + padW * 0.6), y: s.Y(f.yPad + 10), z: s.cut }, text: 'Pressure pad', tone: 'part' },
      { at: { x: s.X(tip.x), y: s.Y(tip.y), z: s.z }, text: `Leg angle ${fmt(f.theta / DEG, 3)}°`, tone: 'dim' },
    ],
    viewDir: { x: 0.42, y: 0.4, z: 0.82 },
  };
}

export function wipeSolid({ p, progress, Fmax, tPx, o }: BendSolidCtx): Body {
  const { trueScale, k0, t, rc } = wipeScale(p, tPx);
  const f = wipeFrame(p.alphaBend, finite(springback(p).dAlpha, p.alphaBend), p.Wdie, rc, t, progress);
  const { die, tool, padR } = wipeTools(f, rc);
  const k = trueScale ? k0 : t / p.t;
  const s = section(p, o, k, f.yDie, 290 / k);
  const ySheet = f.yDie - t;
  const tip = f.sheet[f.sheet.length - 1];
  const padL = 124;
  const padW = Math.max(30, padR - padL);
  return {
    name: 'wiping-die bending',
    scaleNote: s.note,
    parts: [
      s.tool('die', 'die', die),
      s.tool('bed', 'die2', s.rect(106, f.yDie + 168, f.xFace - 106 + 14, 20)),
      s.sheet(f.sheet, t),
      s.tool('pad', 'die2', s.rect(padL, ySheet - 26, padW, 26)),
      s.tool('punch', 'tool', tool),
      s.tool('ram', 'ram', s.rect(f.toolX + 6, f.toolBottom - 130, 62, 35)),
    ],
    vectors: [
      { from: { x: s.X(padL + padW / 2), y: s.Y(ySheet - 72), z: (s.cut - s.z) / 2 }, to: { x: s.X(padL + padW / 2), y: s.Y(ySheet - 28), z: (s.cut - s.z) / 2 }, kind: 'force', label: 'F_h' },
      ...(f.phase === 'bend' && f.phi < 89.9 * DEG ? [s.down(f.toolX + 37, f.toolBottom - 130, `F_max = ${force(Fmax)}`)] : []),
    ],
    labels: [
      { at: { x: s.X(padL + padW * 0.3), y: s.Y(ySheet - 13), z: s.cut }, text: 'Pad', tone: 'part' },
      { at: { x: s.X(170), y: s.Y(f.yDie + 120), z: s.cut }, text: `Die, R = ${fmt(p.Ri, 3)} mm`, tone: 'part' },
      { at: { x: s.X(f.toolX + 50), y: s.Y(f.toolBottom - 50), z: s.cut }, text: 'Wiping punch', tone: 'part' },
      { at: { x: s.X(tip.x), y: s.Y(tip.y), z: s.z }, text: `Flange angle ${fmt(f.phi / DEG, 3)}°`, tone: 'dim' },
    ],
    viewDir: { x: 0.5, y: 0.34, z: 0.8 },
  };
}

export function rollBendSolid({ p, progress, Fmax, o }: BendSolidCtx): Body {
  const sb = springback(p);
  const hs = clamp(65 + Math.sqrt(p.Wdie) * 7, 88, 128);
  const k = hs / Math.max(1e-6, p.Wdie / 2);
  const t = clamp(p.t * k, 5, 18);
  const f = rollBendFrame(hs, (p.Ri + p.t / 2) * k, Number.isFinite(sb.Rf) ? (sb.Rf + p.t / 2) * k : Infinity, t, progress);
  const [a, b] = f.bottomRolls;
  const s = section(p, o, k, a.c.y + a.r, (2 * hs + 140) / k);
  /** Roll with a bolted end face, so that its rotation can be seen. */
  const roll = (id: string, role: SolidRole, r: { c: Pt; r: number; angle: number }): SolidPart => {
    const R = r.r / k;
    const zE = s.z * 1.08;
    const bolts = [0, 1, 2].map((i) => translateMesh(cylinderSolid({ x0: zE, x1: zE + R * 0.16, r: R * 0.15, axis: 'z', segments: 16 }), R * 0.55 * Math.cos((2 * Math.PI * i) / 3), R * 0.55 * Math.sin((2 * Math.PI * i) / 3), 0));
    const body = mergeMeshes([cylinderSolid({ x0: -zE, x1: zE, r: R, axis: 'z', segments: 60 }), ...bolts]);
    return { id, role, mesh: translateMesh(rotateMesh(body, 'z', -r.angle * DEG), s.X(r.c.x), s.Y(r.c.y), 0) };
  };
  const top = f.topRoll;
  const feeding = f.phase === 'feed';
  const zA = s.z * 1.08;
  const mid = f.plate[Math.floor(f.plate.length * 0.8)];
  return {
    name: 'three-roll bending',
    uncut: true,
    scaleNote: s.note,
    parts: [
      s.sheet(f.plate, t),
      roll('roll-left', 'die', a),
      roll('roll-right', 'die', b),
      roll('roll-top', 'tool', top),
      { id: 'bed', role: 'frame', mesh: extrudePolygon([P(cx - hs - 60, a.c.y + a.r + 14), P(cx + hs + 60, a.c.y + a.r + 14), P(cx + hs + 60, a.c.y + a.r + 30), P(cx - hs - 60, a.c.y + a.r + 30)].map((q) => P(s.X(q.x), s.Y(q.y))), { z0: -s.z * 1.15, z1: s.z * 1.15 }) },
    ],
    vectors: f.phase === 'approach' || f.phase === 'unload' ? [] : [
      { from: { x: 0, y: s.Y(top.c.y - top.r - 46), z: 0 }, to: { x: 0, y: s.Y(top.c.y - top.r - 2), z: 0 }, kind: 'force', label: `F = ${force(Fmax)}` },
      ...(feeding ? [{ from: { x: s.X(f.plate[0].x + 6), y: s.Y(f.plate[0].y + 26), z: zA }, to: { x: s.X(f.plate[0].x + 52), y: s.Y(f.plate[0].y + 26), z: zA }, kind: 'velocity' as const, label: 'feed' }] : []),
    ],
    labels: [
      { at: { x: s.X(top.c.x), y: s.Y(top.c.y), z: zA }, text: 'Centre roll', tone: 'part' },
      { at: { x: s.X(b.c.x), y: s.Y(b.c.y), z: zA }, text: `Driven rolls, span W = ${fmt(p.Wdie, 4)} mm`, tone: 'part' },
      { at: { x: s.X(mid.x), y: s.Y(mid.y), z: s.z }, text: `Plate, R = ${fmt(p.Ri, 3)} mm`, tone: 'dim' },
    ],
    viewDir: { x: 0.4, y: 0.34, z: 0.85 },
  };
}

export function beadSolid({ p, progress, o }: BendSolidCtx): Body {
  const Ri = p.Dcav / 2 - p.t;
  const sb = springback(p, Ri, 180);
  const sc = beadScene(p.Dcav, p.t, sb.Ks);
  const f = beadFrame(sc, progress);
  const { Rg, re, y0, tPx: t, rp, s: k } = sc;
  const half = 130;
  const s = section(p, o, k, y0, (2 * half) / k);
  const yB = y0 + re + Rg + 28;
  const die = [P(cx - half, y0), ...arcPts(cx - Rg - re, y0 + re, re, -Math.PI / 2, 0, 6), ...arcPts(cx, y0 + re, Rg, Math.PI, 0, 40), ...arcPts(cx + Rg + re, y0 + re, re, Math.PI, 1.5 * Math.PI, 6), P(cx + half, y0), P(cx + half, yB), P(cx - half, yB)];
  const yTop = f.nose.y - 52 - rp * 0.3;
  const punch = [P(cx - rp, yTop), ...[...arcPts(cx, f.nose.y, rp, Math.PI, 0, 30)], P(cx + rp, yTop)];
  // the flat sheet beyond the block is left out
  const edge = linspace(-half + 6, half - 6, 2);
  const inside = f.sheet.filter((q) => q.x > cx + edge[0] && q.x < cx + edge[1]);
  const sheet = [P(cx + edge[0], f.sheet[0].y), ...inside, P(cx + edge[1], f.sheet[f.sheet.length - 1].y)];
  const part = s.sheet(sheet, t);
  part.conserving = false;
  const low = f.sheet.reduce((m, q) => (q.y > m.y ? q : m));
  return {
    name: 'bead forming',
    scaleNote: s.note,
    parts: [s.tool('die', 'die', die), s.tool('bed', 'die2', s.rect(cx - half - 8, yB, 2 * half + 16, 16)), part, s.tool('punch', 'tool', punch), s.tool('ram', 'ram', s.rect(cx - rp * 1.3, yTop - 24, rp * 2.6, 25))],
    vectors: f.phase === 'form' ? [s.down(cx, yTop - 24, 'Punch force')] : [],
    labels: [
      { at: { x: 0, y: s.Y(f.nose.y - 20), z: s.cut }, text: 'Punch', tone: 'part' },
      { at: { x: s.X(cx + half - 20), y: s.Y(y0 + Rg * 0.7), z: s.cut }, text: `Cavity Ø${fmt(p.Dcav, 4)} mm`, tone: 'part' },
      { at: { x: s.X(low.x), y: s.Y(low.y), z: s.z }, text: f.phase === 'approach' ? `Sheet, T = ${fmt(p.t, 3)} mm` : `Outside Ø ${fmt((2 * f.rho + t) / k, 4)} mm now`, tone: 'dim' },
    ],
    viewDir: { x: 0.42, y: 0.4, z: 0.82 },
  };
}
