/**
 * Technical drawing of the casting variants. This file: entry point and the gravity processes (sand, investment,
 * permanent mould) with sprue, gate and riser. Motion comes from scene.ts (tested), numbers from the solved case.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Shape } from '../../core/shapes';
import { P, axis, box, circ, clipTo, dim, flow, group, inset, lead, line, poly, scaleBar, txt, vec } from '../../core/tech';
import { centrifugalDrawing, continuousDrawing, slushDrawing, vacuumDrawing } from './drawSpecial';
import { dieCastingDrawing, hotChamberDrawing, squeezeDrawing } from './drawPress';
import { H, PW, PX, W, freezeCup, freezeDisc, freezeRect, growthPanel, ladle, pct, plot, ramp, shrinkCavity, smooth, stream, type CastCtx, type CastDrawing } from './parts';
import { fillLevel } from './scene';
import { SAND_L, gravityLayout } from './layout';
import { gatingMetal, jetOutline, pourView, wetRuns } from './pour';

export { H, W };
export type { CastCtx } from './parts';

export function castingDrawing(c: CastCtx): CastDrawing {
  switch (c.p.castType) {
    case 'die_casting':
      return dieCastingDrawing(c);
    case 'hot_chamber':
      return hotChamberDrawing(c);
    case 'squeeze':
      return squeezeDrawing(c);
    case 'vacuum':
      return vacuumDrawing(c);
    case 'slush':
      return slushDrawing(c);
    case 'centrifugal':
      return centrifugalDrawing(c);
    case 'continuous':
      return continuousDrawing(c);
    default:
      return gravityDrawing(c);
  }
}

// ───────────────────────────── panels ─────────────────────────────

/** Velocity and gauge pressure over the depth h below the metal surface, depth axis downwards like the sprue. */
function spruePanel(x: number, y: number, w: number, h: number, { p, sol, tm }: CastCtx): Shape[] {
  const top = y + 40;
  const bot = y + h - 14;
  const Y = (z: number) => top + ((bot - top) * z) / p.h2;
  const v = (z: number) => sol.vGate * Math.sqrt(z / p.h2);
  const xv = x + 26;
  const wv = 52;
  const us = Array.from({ length: 31 }, (_, i) => i / 30);
  const V = (z: number) => P(xv + (wv * v(z)) / sol.vGate, Y(z));
  const pt = sol.pTopStraight;
  const xp = x + w - 22;
  const wp = 66;
  const Q = (z: number) => P(xp + wp * Math.sign(pt) * clamp((p.h2 - z) / (p.h2 - p.h1), 0, 1), Y(z));
  const run = clamp(tm.fillPhase / 0.09, 0, 1);
  return inset(x, y, w, h, 'Sprue: velocity and gauge pressure', [
    poly([P(xv, top), ...us.map((u) => V(u * p.h2)), P(xv, bot)], 'velocity', { op: 0.12 }),
    ...[0.35, 0.55, 0.75, 1].map((u) => vec(P(xv, Y(u * p.h2)), V(u * p.h2), 'velocity', undefined, 1)),
    line(us.map((u) => V(u * p.h2)), 'velocity', 1.6),
    line([P(xv, top - 4), P(xv, bot)], 'ink', 1),
    line([P(xv - 4, Y(p.h1)), P(x + w - 8, Y(p.h1))], 'muted', 0.7, { dash: '3 3' }),
    line([P(xv - 4, Y(p.h2)), P(x + w - 8, Y(p.h2))], 'muted', 0.7, { dash: '3 3' }),
    txt(xv - 5, Y(p.h1) + 4, 'h₁', 'end'),
    txt(xv - 5, Y(p.h2) + 4, 'h₂', 'end'),
    txt(xv + wv + 5, Y(p.h1) - 4, `${fmt(v(p.h1), 3)} m/s`, 'start'),
    txt(xv + wv + 5, Y(p.h2) - 4, `${fmt(sol.vGate, 3)} m/s`, 'start'),
    txt(xv, top - 8, 'v = c√(2gh)', 'start', 'note'),
    // pressure: the taper keeps the jet at atmospheric pressure, a straight sprue would suck air
    line([P(xp, top - 4), P(xp, bot)], 'velocity', 1.8),
    poly([P(xp, Y(p.h1)), Q(p.h1), P(xp, Y(p.h2))], 'force', { op: 0.12 }),
    line([Q(p.h1), Q(p.h2)], 'force', 1.6, { dash: '5 3' }),
    txt(xp, top - 8, 'tapered: p = 0', 'end', 'note'),
    txt(Math.min(Q(p.h1).x, xp) - 4, Y(p.h1) + 13, `${fmt(pt / 1000, 3)} kPa`, 'end'),
    txt(Math.min(Q(p.h1).x, xp) - 4, Y(p.h1) + 26, 'if straight', 'end', 'note'),
    ...(run > 0 && run < 1 ? [circ(V(lerp(p.h1, p.h2, run)), 3.4, 'force')] : []),
  ]);
}

// ───────────────────────────── gravity casting ─────────────────────────────


function gravityDrawing(ctx: CastCtx): CastDrawing {
  const { p, sol, tm } = ctx;
  const L = gravityLayout(ctx);
  const { round, invest, metalMould, top, below, yTop, single, k, boreTrue, yP, bw, xs, xC, cW, cT, cB, cH, cc, hRun, xGate, rW, rH, core, wall, hl, blind, hNeck, xR, zR0, rT, rB, right, yBot, ySp, sprue, neck, body, riser, sag, joint, pieces, vessels, zL, pour, freezingNow, fg, fC, fR, feed, unfed } = L;

  // ── mould
  const g: Shape[] = [];
  const fillMould: Fill = metalMould ? 'die' : 'sand';
  if (invest) {
    const ceramic: Shape[] = pieces.map((q) => poly(q, 'ceramic', { stroke: 'edge', w: 21 }));
    const skin: Shape[] = pieces.map((q) => poly(q, 'ceramic', { stroke: 'ceramic', w: 18.5 }));
    g.push(
      poly([P(14, yTop + 26), P(14, yBot + 22), P(right + 9, yBot + 22), P(right + 9, yTop + 26)], 'powder', { stroke: 'none' }),
      ...ceramic,
      ...skin,
      line([P(14, yTop + 12), P(14, yBot + 22), P(right + 9, yBot + 22), P(right + 9, yTop + 12)], 'edge', 3),
    );
  } else {
    const m2: Fill = metalMould ? 'die2' : 'sand';
    g.push(box(SAND_L, yTop - 4, right - SAND_L, yP - yTop + 4, fillMould, { at: P(SAND_L, yP), stroke: 'edge', w: 1 }), box(SAND_L, yP, right - SAND_L, yBot - yP, m2, { at: P(SAND_L, yP), stroke: 'edge', w: 1 }));
    if (metalMould) {
      for (const [x, y] of [[right - 12, yP - 30], [right - 12, yP - 80], [(xC + cW * 0.3), yBot - 9], [(xC + cW * 0.7), yBot - 9]] as const) if (y > yTop + 12) g.push(circ(P(x, y), 4.4, 'water', { stroke: 'edge', w: 0.9 }));
    } else {
      for (const [y, h] of [[yTop - 4, yP - yTop + 4], [yP, yBot - yP]] as const) g.push(box(SAND_L - 9, y, 9, h, 'frame', { stroke: 'edge' }), box(right, y, 9, h, 'frame', { stroke: 'edge' }));
    }
    for (const x of metalMould ? [] : [SAND_L - 9, right + 9]) g.push(box(x - 5, yP - 5, 10, 10, 'steel', { stroke: 'edge', w: 0.9 }));
    g.push(line([P(SAND_L - (metalMould ? 0 : 9), yP), P(right + (metalMould ? 0 : 9), yP)], 'edge', 1.4));
  }
  // union of the cavity pieces: outlines first, then the openings
  g.push(...pieces.map((q) => poly(q, 'bg', { stroke: 'edge', w: 2 })), ...pieces.map((q) => poly(q, 'bg')));

  // ── filling
  const metal: Shape[] = [];
  if (pour > 0.003) {
    const m = gatingMetal(L);
    const gating: Pt[][] = [m.basin, m.sprue, m.well, m.runner].filter((q): q is Pt[] => q !== undefined);
    metal.push(...gating.map((q) => poly(q, 'melt')));
    if (fg > 0) {
      // the thin gating freezes first
      metal.push(...gating.map((q) => poly(q, 'work')));
      const l = 1 - fg;
      if (l > 0.03) metal.push(poly(sprue(l), 'melt'), poly(rect(xs, yP + (hRun / 2) * fg, xGate - xs, hRun * l), 'melt'), poly(rect(xs - bw / 2 + 2 + (bw / 2 - 4) * fg, yTop + 3, (bw - 4) * l, ySp - yTop), 'melt'));
    }
  }
  const flowing = pourView(ctx, L);
  if (flowing) {
    // the metal runs in: jet from the gate, front along the floor, waves; see flow.ts
    const { top: surf, floor, jet, drops } = flowing;
    const [T, F] = [(x: number) => surf(x, 0), (x: number) => floor(x, 0)];
    const lids: [number, number, number][] = [[xC, xC + cW, cT], ...(top ? [] : [[neck[0].x, xR, yP] as [number, number, number]])];
    const wet = lids.map(([a, b, lid]) => wetRuns(a, b, T, F, lid));
    metal.push(clipTo(body, wet[0].map((q) => poly(q, 'melt'))), ...wet.slice(1).flat().map((q) => poly(q, 'melt')));
    metal.push(...wetRuns(xR, xR + rW, T, (x) => (top ? Math.min(rB, F(x)) : F(x)), rT).map((q) => poly(q, 'melt')));
    if (joint) metal.push(...wetRuns(joint[0].x, joint[1].x, (x) => T(x), () => rB + sag, rB).map((q) => clipTo(joint, [poly(q, 'melt')])));
    // light edge of the free surface
    for (const q of wet[0]) { const n = q.length / 2; const e = q.slice(0, n).filter((v) => v.y > cT + 1.2); if (e.length > 2 && e.length === n) metal.push(clipTo(body, [line(e, '#b4601c', 1)])); }
    if (jet.length > 1) metal.push(poly(jetOutline(jet), 'melt'));
    metal.push(...drops.map((d) => circ(P(d.x, d.y), d.r, 'melt')));
  }

  // ── solidification and feeding
  if (freezingNow) {
    if (!top) {
      const fn = tm.frac(Math.min(sol.tsCast, sol.tsRiser));
      metal.push(poly(neck, 'work'));
      if (fn < 1) metal.push(poly(rect(neck[0].x, yP + (hNeck / 2) * fn, neck[1].x - neck[0].x, hNeck * (1 - fn)), 'melt'));
    }
    if (joint) metal.push(poly(joint, 'work'));
    metal.push(...(round ? freezeDisc(cc, cW / 2, fC) : blind ? freezeCup(xC, cT, cW, cH, wall, hl, fC) : core ? [...freezeRect(xC, cT, wall, cH, fC), ...freezeRect(xC + cW - wall, cT, wall, cH, fC)] : freezeRect(xC, cT, cW, cH, fC)));
    if (feed.Vcav > 0) {
      const area = (feed.Vcav / sol.Vcast) * cW * cH;
      const l = (Math.min(wall, cH) / 2) * (1 - tm.frac(sol.tsCast) * 0.5);
      for (const x of core ? [xC + wall / 2, xC + cW - wall / 2] : [cc.x]) metal.push(...shrinkCavity(P(x, cc.y - l * 0.1), area / (core ? 2 : 1), l * 1.4));
    }
    // riser: the pipe keeps the level at which each layer froze
    const xr = xR + rW / 2;
    const rl = feed.rl * k;
    const yS = rT + feed.depth * k;
    metal.push(poly(riser, 'work'));
    const yB = top ? rB : rB - Math.min(rH * 0.4, (rW / 2) * fR);
    if (fR < 1 && yB - yS > 1) {
      const rm = rl * (1 - 0.3 * Math.min(1, fR * 4));
      if (joint) metal.push(poly(rect(xr - Math.min(rm, joint[1].x - xr), rB - 1, 2 * Math.min(rm, joint[1].x - xr), sag + 1), 'melt'));
      metal.push(poly(rect(xr - rl, yS, 2 * rl, yB - yS), 'mush'), poly(rect(xr - rm, yS, 2 * rm, yB - yS - (top ? 0 : rl - rm)), 'melt'));
    }
    const pipe = feed.profile.map(([r, d]) => P(xr + r * k, rT + d * k));
    if (feed.depth * k > 0.6) metal.push(poly([...pipe, P(xr, rT + feed.depth * k), ...pipe.map((q) => P(2 * xr - q.x, q.y)).reverse()], 'bg', { stroke: 'edge', w: 0.9 }));
    if (!unfed && fC < 1 && fC > 0.02) {
      const y = top ? (rB + cc.y) / 2 : yP + hNeck / 2;
      metal.push(...flow(top ? [P(xr, yS + 4), P(xr, cc.y)] : [P(xr, yS + 6), P(xr, y), P(neck[0].x - Math.min(40, cW * 0.2), y)], tm.tNow * 400 / tm.tMax, { stroke: 'velocity', gap: 14, len: 6, w: 1.2 }));
    }
  }
  if (core) {
    const cf: Fill = metalMould ? 'tool' : invest ? 'ceramic' : 'sandcore';
    const pr = invest ? 0 : 9;
    metal.push(box(xC + wall, cT - (top ? 0 : pr), cW - 2 * wall, blind ? hl + (top ? 0 : pr) : cH + pr + (top ? 0 : pr), cf, { stroke: 'edge', w: 1 }));
  }
  g.push(...metal);

  // ── ladle and stream
  const leave = smooth(ramp(tm.solidPhase, 0, 0.1));
  if (leave < 1) {
    const lip = P(xs + 5, yTop - 18);
    const tilt = pour <= 0 ? -20 : lerp(-34, -66, pour) * (1 - leave);
    if (pour > 0.004 && pour < 1) g.push(stream(xs + 2, lip.y + 1, yTop + 1, 8));
    g.push(group(ladle(lip, tilt, 0.72 - 0.62 * pour, 0.62), { op: 1 - leave }));
  }

  // ── annotation
    const clear = Math.min(cT, top ? rT : cT) - yTop > 70;
  if (clear && single) g.push(dim(P(xs + bw / 2, yTop), P(xs + bw / 2, yP), 26, `h₂ = ${fmt(p.h2, 3)}`));
  if (clear && ySp - yTop > 14 && single) g.push(dim(P(xs + bw / 2, yTop), P(xs + bw / 2 - 4, ySp), 10, `h₁ = ${fmt(p.h1, 3)}`));
  const label = (x: number, y: number, t: string) => txt(x, y, t, 'middle');
  const yName = yBot + (invest ? 36 : 14);
  g.push(
    label(Math.min(Math.max(cc.x, 190), 400), yName, `${p.shape === 'custom' ? 'Part' : `${p.shape === 'plate' ? `${fmt(p.a, 3)} × ${fmt(p.b, 3)} × ${fmt(p.cDim, 3)}` : p.shape === 'cylinder' ? `Ø${fmt(p.Dcast, 3)} × ${fmt(p.cDim, 3)}` : p.shape === 'sphere' ? `Sphere Ø${fmt(p.Dcast, 3)}` : `Cube ${fmt(p.a, 3)}`} mm`}, V/A = ${fmt(sol.modCast, 3)} mm`),
    lead(P(xs, yP + hRun + 3), P(Math.max(54, xs - 4), yName), `Choke Ø${fmt(sol.D2, 3)}`, 'middle'),
  );
  const rLab = `Riser Ø${fmt(p.Driser, 3)} × ${fmt(p.Hriser, 3)}`;
  const yrl = Math.max(yTop + 12, rT - 14);
  const rRight = xR + rW / 2 + 130 < 490;
  g.push(lead(P(xR + rW / 2, rT + 1), P(xR + rW / 2 + (rRight ? 14 : -14), yrl), rLab, rRight ? 'start' : 'end'));
  if (!invest && !metalMould) g.push(txt(right - 6, yTop + 12, 'Cope', 'end', 'note'), txt(right - 6, yBot - 6, 'Drag', 'end', 'note'));
  if (metalMould) g.push(txt(right - 8, yTop + 12, 'Metal mould, water cooled', 'end', 'note'));
  if (invest) g.push(lead(P(right + 2, yTop + 40), P(right - 4, yTop + 18), 'Fired ceramic shell in support sand', 'end'));
  if (feed.Vcav > 0 && fC > 0.6) g.push(lead(P(core ? xC + cW - wall / 2 : cc.x, cc.y), P(cc.x + 8, Math.min(cB + 16, yBot + 10)), 'Shrinkage cavity: riser froze first', 'start'));
  if (freezingNow && feed.depth * k > 12) g.push(lead(P(xR + rW / 2, rT + feed.depth * k * 0.6), P(Math.min(right - 34, xR + rW / 2 + 30), rB + 22 > yBot - 4 ? rT - 8 : rB + 18), 'Pipe', 'middle'));
  if (top) g.push(axis(P(xR + rW / 2, rT - 10), P(xR + rW / 2, cB + 8)));
  else g.push(axis(P(xR + rW / 2, rT - 8), P(xR + rW / 2, rB + 8)));
  if (pour > 0.1 && pour < 1) g.push(vec(P(xs, yP - 42), P(xs, yP - 8), 'velocity', undefined, 1.5));

  // ── panels
  const tf = sol.tFill;
  const zOff = -Math.min(-below, zR0);
  const lvl = Array.from({ length: 41 }, (_, i): [number, number] => [(i / 40) * tf, fillLevel(vessels, i / 40, 120) + zOff]);
  const span = lvl[40][1];
  const panels: Shape[] = [
    ...spruePanel(PX, 8, PW, 124, ctx),
    ...plot(PX, 138, PW, 112, 'Mean metal level at constant Q', {
      X: tf * 1.03,
      Y: span * 1.18,
      xl: `t_fill = V/Q = ${fmt(tf, 3)} s`,
      yl: 'z',
      curves: [{ pts: lvl, c: 'velocity', area: true }],
      extra: (m) => [circ(m(tm.cavityRiseFrac * tf, zL + zOff), 3.6, 'force'), txt(m(0, 0).x + 12, m(0, span * 1.02).y, `Q = ${fmt(sol.Q_cm3s, 3)} cm³/s`, 'start')],
    }),
    ...growthPanel(PX, 256, PW, 116, ctx, true),
  ];

  const share = 1 - tm.fillShare;
  const tEnd1 = Math.min(sol.tsCast, sol.tsRiser);
  const e1 = tm.fillShare + share * (tEnd1 / tm.tMax);
  const stages: [string, number][] = [
    ['Gating', tm.fillShare * 0.15],
    ['Cavity fills', tm.fillShare],
    [unfed ? 'Riser feeds, freezes' : 'Riser feeds the casting', e1 > 0.96 ? 1 : e1],
    ...(e1 > 0.96 ? [] : ([[unfed ? 'Casting unfed' : 'Riser freezes', 1]] as [string, number][])),
  ];
  return {
    shapes: [clipTo(rect(0, 0, 494, H), g), ...(single ? scaleBar(484, 372, k, 80) : []), ...panels],
    view: invest ? 'Section, investment shell mould' : metalMould ? 'Section, permanent (gravity die) mould' : 'Section, sand mould',
    scale: single ? (boreTrue ? 'To scale' : 'To scale, sprue bore enlarged') : 'Part and riser to one scale, sprue to its own',
    phase: freezingNow ? `solidification, ${fmt(tm.tNow, 3)} s` : 'mould filling',
    stages,
    hud: [
      ['Time', freezingNow ? `${fmt(tm.tNow, 3)} of ${fmt(tm.tMax, 3)} s freezing` : `${fmt(tm.cavityRiseFrac * tf, 3)} of ${fmt(tf, 3)} s pouring`],
      ['Flow in the choke', `Re = ${fmt(sol.Re, 3)}, ${sol.regime.split(' ')[0].toLowerCase()}`],
      ['Solid layer', `casting ${pct(fC)}, riser ${pct(fR)}`],
      ['Fed by the riser', `${fmt(feed.Vpipe / 1000, 3)} cm³ (shrinkage ${fmt(p.shrinkage, 2)} %)`],
      ['Casting yield', `${fmt(sol.yieldPct, 3)} %`],
    ],
  };
}
