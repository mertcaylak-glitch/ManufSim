/**
 * Tool outlines and process states shared by the section views (draw*.ts) and the 3D views (solid.ts), so that both show
 * the same tools. Outlines are in the px of scene.ts with y pointing down; the cup state is in mm.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { mirrorX } from '../../core/shapes';
import { P } from '../../core/tech';
import { drawability, type SheetParams } from './model';
import { VIEW, cupForceShape, cupProfile, cupStroke, cupTool, deepFrame, deepScene, type UFrame, type UScene, type VBendFrame, type VBendScene, type WipeFrame } from './scene';

const { cx } = VIEW;

/** V-die: block with radiused shoulders, flanks and relief slot; punch with nose arc and steep flanks. */
export function vTools(sc: VBendScene, f: VBendFrame) {
  const { halfSpan: hs, rs, yDie, dieAngle: fd } = sc;
  const slot = Math.min(6, hs * 0.2);
  const yV = yDie + rs - rs * Math.cos(fd) + (hs - rs * Math.sin(fd) - slot) * Math.tan(fd);
  const yB = yV + 34;
  const half = Math.max(hs + 62, 170);
  const left: Pt[] = [P(cx - half, yDie), ...arcPts(cx - hs, yDie + rs, rs, -Math.PI / 2, -Math.PI / 2 + fd, 8), P(cx - slot, yV), P(cx - slot, yV + 10)];
  const die = [...left, ...mirrorX(left, cx).reverse(), P(cx + half, yB), P(cx - half, yB)];
  // punch: nose arc, flanks steeper than the sheet at the end of the stroke
  const fl = clamp(sc.thetaMax + 5 * DEG, 40 * DEG, 87 * DEG);
  const r = sc.rNose;
  const N = f.nose;
  const B = Math.max(20, r * Math.sin(fl) + 5);
  const e0 = P(N.x + r * Math.sin(fl), N.y + r * Math.cos(fl));
  const yK = e0.y - (B - r * Math.sin(fl)) * Math.tan(fl);
  const yTop = Math.min(N.y - 62, yK - 8);
  const right = [P(cx + B, yTop), P(cx + B, yK), ...arcPts(N.x, N.y, r, Math.PI / 2 - fl, Math.PI / 2, 14)];
  return { die, punch: [...right, ...mirrorX(right, cx).reverse()], yB, yTop, half, B };
}

/** U-die: left die block (the right one mirrors it), punch, half-width of the pressure pad. */
/** Height of the punch body: the finished legs must fit beside it, below its mounting plate. */
export const uPunchH = (sc: UScene) => Math.max(92, sc.sEnd - sc.rd - sc.tPx - 4 + 10);

export function uTools(sc: UScene, f: UFrame) {
  const { wp, c, rp, rd, tPx: t, y0 } = sc;
  const xw = cx - wp / 2 - c;
  const yB = y0 + sc.sEnd + t + 30;
  const left: Pt[] = [P(cx - 226, y0), ...arcPts(xw - rd, y0 + rd, rd, -Math.PI / 2, 0, 8), P(xw, yB), P(cx - 226, yB)];
  const yP = f.yPunch;
  const pr = [P(cx + wp / 2, yP - uPunchH(sc)), ...arcPts(cx + wp / 2 - rp, yP - rp, rp, 0, Math.PI / 2, 12)];
  return { left, punch: [...pr, ...mirrorX(pr, cx).reverse()], xw, yB, padW: wp / 2 - 3 };
}

/** Wiping die: radius and thickness share one scale (px per mm) as long as the corner fits the drawing. */
export function wipeScale(p: SheetParams, tPx: number) {
  const k0 = Math.min(62 / Math.max(p.Ri, 1e-9), 24 / p.t);
  const trueScale = p.t * k0 >= 5;
  const t = trueScale ? p.t * k0 : tPx;
  return { k0, trueScale, t, rc: trueScale ? p.Ri * k0 : clamp((p.Ri / Math.max(p.t, 1e-6)) * t, 3, 62) };
}

export function wipeTools(f: WipeFrame, rc: number) {
  const { xFace, yDie, corner, toolX, toolBottom, toolR } = f;
  return {
    die: [P(118, yDie), ...arcPts(corner.x, corner.y, rc, -Math.PI / 2, 0, 14), P(xFace, yDie + 168), P(118, yDie + 168)],
    tool: [P(toolX, toolBottom - 96), ...arcPts(toolX + toolR, toolBottom - toolR, toolR, Math.PI, Math.PI / 2, 8), ...arcPts(toolX + 74 - toolR, toolBottom - toolR, toolR, Math.PI / 2, 0, 8), P(toolX + 74, toolBottom - 96)],
    padR: corner.x - 4,
  };
}

/** Deep drawing at one instant: section of the cup, punch force, tearing above the LDR, ears (mm, y down from the die face). */
export function cupState(p: SheetParams, Fmax: number, progress: number) {
  const dr = drawability(p);
  const DR = p.Db / p.Dp;
  const sc0 = deepScene(p.Db, p.Dp, p.t, dr.LDR);
  const s = sc0.s;
  const tD = sc0.tPx / s; // drawn thickness in mm (enlarged for very thin sheet)
  const tool = cupTool(p.Db, p.Dp, tD, p.Rd);
  const stroke = cupStroke(tool);
  // punch force over the stroke, peak = solved F_max; the wall breaks where it reaches the load of a cup drawn at the LDR
  const us = linspace(0, 1, 49);
  const raw = us.map((u) => cupForceShape(tool, p.n, u * stroke));
  const peak = Math.max(...raw, 1e-12);
  const Fcrit = Math.PI * p.Dp * p.t * p.UTS * (dr.LDR - 0.7);
  const Fu = raw.map((v) => (v / peak) * Fmax);
  let tearAt = 1;
  if (DR > dr.LDR) {
    const i = Fu.findIndex((v) => v >= Fcrit);
    if (i > 0) tearAt = lerp(us[i - 1], us[i], (Fcrit - Fu[i - 1]) / Math.max(1e-9, Fu[i] - Fu[i - 1]));
  }
  const sc = deepScene(p.Db, p.Dp, p.t, dr.LDR, tearAt);
  const f = deepFrame(sc, p.Db, p.Dp, progress);
  const u = sc0.Hcup > 0 ? f.travel / sc0.Hcup : 0;
  const uWall = f.torn ? tearAt : u;
  const prof = cupProfile(tool, uWall * stroke);
  // the rim leaves the die corner at the end of the stroke: nothing is left to draw
  const Fnow = f.torn || u <= 0 || u >= 1 - 1e-9 ? 0 : lerp(Fu[Math.floor(u * 48)], Fu[Math.min(48, Math.floor(u * 48) + 1)], u * 48 - Math.floor(u * 48));
  const drawn = clamp(u / Math.max(tearAt, 1e-9), 0, 1);
  /** Ears at 0°/90° (ΔR > 0) or 45°: rim offset amp·cos 4φ, exaggerated. */
  const amp = Math.sign(dr.dR) * clamp(Math.abs(dr.dR) * 2.4, 0, 0.5) * (tool.r0 - prof.D / 2) * 0.35 * drawn;
  return {
    dr, DR, sc0, sc, s, tD, tool, stroke, us, Fu, Fcrit, tearAt, f, u, prof, Fnow, amp,
    dieDepth: sc0.Hcup * 1.08 + tool.Rd + 10 / s,
    outer: tool.r0 + 18 / s,
    yP: prof.yPunch + (f.torn ? (u - tearAt) * stroke : 0),
  };
}
