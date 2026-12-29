/** Counter-gravity vacuum, slush, true centrifugal and continuous casting. */
import { arcPts, offsetPath, polygonArea, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, clipTo, dim, flow, group, inset, lead, line, mod, poly, roll, rotArrow, scaleBar, txt, vec } from '../../core/tech';
import { H, PW, PX, bar, freezeDisc, freezeRect, growthPanel, ladle, melt, mushWidth, partArea, pct, plot, ramp, smooth, stream, type CastCtx, type CastDrawing } from './parts';
import slushFlow from '../flow/liquid/slush.json';
import { liquid } from '../flow/liquid';
import { vacuumPool, wetRuns } from './pour';
import { SLUSH_FILLED, SLUSH_JET, SLUSH_OPEN } from './slushPour';
import { SLUSH_BORE, SLUSH_R, fillLevel, strandShell } from './scene';
import { centrifugalLayout, continuousLayout, slushLayout, vacuumLayout } from './layout';

const CLIP = rect(0, 0, 494, H);
/** Unit normal of a path at its point i. */
const across = (l: readonly { x: number; y: number }[], i: number): Pt => {
  const [a, b] = [l[Math.max(0, i - 1)], l[Math.min(l.length - 1, i + 1)]];
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return P((b.y - a.y) / d, -(b.x - a.x) / d);
};
const G = 9.81;

// ───────────────────────────── vacuum (counter-gravity) ─────────────────────────────

export function vacuumDrawing(c: CastCtx): CastDrawing {
  const { p, sol, tm, out } = c;
  const L = vacuumLayout(c);
  const pool = vacuumPool(c, L);
  const { s, Dp, Dr, k, w, h, hole, cp, dp, dr, cx, yCB, yCT, yMB, yBath0, bathW, u, solid, cavU, zTop, yL, bathA, release, drainU, yBath, yChan } = L;
  const rhoGz = (z: number) => (p.density * G * z) / 1e6; // kPa for z in mm
  // height of the melt surface: in the channel, then in the cavity; the vacuum holds it until it is released
  const ySurf = solid ? yCT : cavU > 0 ? yL : yChan;
  const zNow = ((yBath - ySurf) / k) * (1 - drainU);
  const cavity = s.round ? arcPts(cp, yCT + h / 2, w / 2, 0, TAU, 48) : rect(cp - w / 2, yCT, w, h);
  const shapes: Shape[] = [
    // crucible and bath
    poly([P(cx - bathW / 2 - 14, 276), P(cx - bathW / 2, 276), P(cx - bathW / 2, 360), P(cx + bathW / 2, 360), P(cx + bathW / 2, 276), P(cx + bathW / 2 + 14, 276), P(cx + bathW / 2 + 14, 374), P(cx - bathW / 2 - 14, 374)], 'refractory', { stroke: 'edge', w: 1.1 }),
    melt(rect(cx - bathW / 2, yBath, bathW, 360 - yBath)),
    // chamber
    poly([P(96, 30), P(400, 30), P(400, 234), P(96, 234)], 'frame', { holes: [rect(104, 38, 288, 188)], stroke: 'edge', w: 1.1 }),
    box(104, 38, 288, 188, 'var(--t-sheet)'),
    box(126, 58, 244, yMB - 58, 'sand', { stroke: 'edge', w: 1 }),
    line([P(126, yCT - 12), P(370, yCT - 12)], 'edge', 1.1),
    // cavity, runner, pouring channel
    ...[cavity, rect(cx - dr / 2, yCB - 1, dr, yMB - yCB + 1)].map((q) => poly(q, 'bg', { stroke: 'edge', w: 1.6 })),
    poly(rect(cx - dr / 2, yCB - 2, dr, yMB - yCB + 2), 'bg'),
    poly(cavity, 'bg'),
    box(cx - dp / 2 - 7, yMB, 7, 344 - yMB, 'ceramic', { stroke: 'edge' }),
    box(cx + dp / 2, yMB, 7, 344 - yMB, 'ceramic', { stroke: 'edge' }),
    box(cx - dp / 2, yMB, dp, 344 - yMB, 'bg'),
  ];
  // metal in the channel and the cavity
  const chanTop = Math.max(yChan, yMB);
  shapes.push(poly(rect(cx - dp / 2, chanTop, dp, 344 - chanTop), 'melt'));
  if (yChan < yMB && !solid) shapes.push(poly(rect(cx - dr / 2, Math.max(yChan, yCB), dr, yMB - Math.max(yChan, yCB) + 1), 'melt'));
  if (solid) {
    if (drainU < 1) shapes.push(poly(rect(cx - dr / 2, yCB, dr, yMB - yCB + 1), tm.tNow >= release ? 'work' : 'melt'));
    else shapes.push(poly(rect(cx - dr / 2, yCB, dr, 6), 'work'));
    shapes.push(...(s.round ? freezeDisc(P(cp, yCT + h / 2), w / 2, tm.castSolidFrac) : hole > 0 ? [cp - w / 2, cp + hole / 2].flatMap((x) => freezeRect(x, yCT, (w - hole) / 2, h, tm.castSolidFrac)) : freezeRect(cp - w / 2, yCT, w, h, tm.castSolidFrac)));
  } else if (pool) {
    for (const [a, b] of hole > 0 ? [[cp - w / 2, cp - hole / 2], [cp + hole / 2, cp + w / 2]] : [[cp - w / 2, cp + w / 2]]) shapes.push(...wetRuns(a, b, (x) => pool.top(x, 0), (x) => pool.floor(x, 0)).map((q) => melt(q)));
  } else if (cavU > 0) shapes.push(clipTo(s.round ? arcPts(cp, yCT + h / 2, w / 2, 0, TAU, 48) : rect(cp - w / 2, yCT, w, h), [melt(rect(cp - w / 2 - 2, yL, w + 4, yCB - yL + 1))]));
  if (s.round) shapes.push(poly(arcPts(cp, yCT + h / 2, w / 2, 0, TAU, 48), 'none', { stroke: 'edge', w: 1 }));
  if (hole > 0) shapes.push(box(cp - hole / 2, yCT, hole, h, 'sandcore', { stroke: 'edge', w: 1 }));
  if (!solid && u > 0 && u < 1) shapes.push(...flow([P(cx, yBath + 30), P(cx, Math.max(yChan, yL) + 4)], u * 600, { stroke: '#fff2cf', gap: 18, len: 8, w: 1.8 }));
  // vacuum line and gauge
  const dpNow = rhoGz(Math.max(0, zNow));
  const dpMax = rhoGz((yBath0 - yCT) / k) * 1.15 || 1;
  const gc = P(446, 120);
  const ga = (-210 + 240 * clamp(dpNow / dpMax, 0, 1)) * DEG;
  shapes.push(
    line([P(300, 30), P(300, 16), P(470, 16), P(470, 92)], 'edge', 3),
    line([P(300, 30), P(300, 16), P(470, 16), P(470, 92)], 'var(--t-sheet)', 1.2),
    box(452, 92, 36, 52, 'frame', { stroke: 'edge' }),
    circ(gc, 17, 'var(--t-sheet)', { stroke: 'edge', w: 1.2 }),
    line([gc, P(gc.x + 14 * Math.cos(ga), gc.y + 14 * Math.sin(ga))], 'force', 1.6),
    txt(464, 70, 'Vacuum', 'end', 'note'), txt(464, 83, 'pump', 'end', 'note'),
    ...(drainU <= 0 && u > 0 ? [vec(P(381, 130), P(381, 74), 'velocity', undefined, 1.6)] : []),
    axis(P(cx, 46), P(cx, 368)),
    lead(P(cx - dp / 2 - 4, 262), P(156, 270), `Pouring channel Ø${fmt(Dp, 3)}`, 'end'),
    lead(P(cx - dr / 2, (yCB + yMB) / 2 + 4), P(156, 252), `Runner Ø${fmt(Dr, 3)}, Re ≤ ${fmt(p.ReTarget ?? 2000, 3)}`, 'end'),
    lead(P(cx + bathW / 2 - 20, 344), P(cx + bathW / 2 + 24, 350), 'Melt', 'start'),
    txt(120, 52, 'Gas-permeable sand mould in the vacuum chamber', 'start', 'note'),
  );
  if (!(drainU > 0) && zNow > 8) shapes.push(dim(P(400, yBath), P(400, ySurf), -18, `z = ${fmt(Math.max(0, zNow), 3)} mm`));
  const tf = out('tFill');
  const us = Array.from({ length: 41 }, (_, i) => i / 40);
  const zAt = (q: number) => {
    const yc = lerp(yBath0, yCB, clamp(q / 0.2, 0, 1));
    const zl = fillLevel([{ z0: 0, z1: zTop, area: (z) => partArea(p, z) }], ramp(q, 0.2, 1), 80);
    const yb = yBath0 + ((sol.Vcast / (1 - p.shrinkage / 100)) * q * k) / bathA;
    return Math.max(0, (yb - Math.min(yc, q > 0.2 ? yCB - zl * k : yc)) / k);
  };
  const panels: Shape[] = [
    ...plot(PX, 8, PW, 120, 'Vacuum needed to lift the melt: ρ g z', {
      X: tf * 1.03,
      Y: dpMax,
      xl: `t_pour = ${fmt(tf, 3)} s`,
      yl: 'kPa',
      curves: [{ pts: us.map((q) => [q * tf, rhoGz(zAt(q))]), c: 'velocity', area: true }],
      extra: (m) => [circ(m(clamp(u, 0, 1) * tf, dpNow), 3.6, 'force'), txt(m(tf, 0).x - 4, m(0, dpMax * 0.4).y, `${fmt(rhoGz(zAt(1)), 3)} kPa below p_atm`, 'end')],
    }),
    ...inset(PX, 134, PW, 116, 'Bernoulli: channel (1) to runner (2)', [
      ...bar(PX + 12, 168, PW - 24, out('vPour') / Math.max(out('vRun'), out('vPour')), 'v₁ in the channel', `${fmt(out('vPour'), 3)} m/s`, 'velocity'),
      ...bar(PX + 12, 198, PW - 24, out('vRun') / Math.max(out('vRun'), out('vPour')), 'v₂ in the runner', `${fmt(out('vRun'), 3)} m/s`, 'velocity'),
      txt(PX + 12, 226, `P₁ = ½ρ(v₂² − v₁²) = ${fmt(out('P1'), 4)} kPa`, 'start'),
      txt(PX + 12, 241, `Q = ${fmt(out('Q'), 3)} cm³/s, D_r ≤ 4ρQ/(πη·Re)`, 'start', 'note'),
    ]),
    ...growthPanel(PX, 256, PW, 116, c, false, sol.tsCast),
  ];
  return {
    shapes: [clipTo(CLIP, shapes), ...scaleBar(484, 372, k, 60), ...panels],
    view: 'Section, counter-gravity vacuum casting',
    scale: Math.abs(dp / (Dp * k) - 1) < 0.02 && Math.abs(dr / (Dr * k) - 1) < 0.02 ? 'To scale' : 'Part to scale, channels enlarged',
    phase: drainU > 0 ? 'vacuum released, the channel drains back' : solid ? 'solidifies' : 'melt drawn up into the mould',
    stages: [
      ['Draw up', tm.fillShare],
      ['Solidify', tm.fillShare + (1 - tm.fillShare) * (release / tm.tMax)],
      ...(release < tm.tMax * 0.95 ? ([['Release, casting freezes', 1]] as [string, number][]) : []),
    ],
    hud: [
      ['Time', solid ? `${fmt(tm.tNow, 3)} of ${fmt(tm.tMax, 3)} s freezing` : `${fmt(u * tf, 3)} of ${fmt(tf, 3)} s pouring`],
      ['Chamber pressure', `${fmt(dpNow, 3)} kPa below atmospheric`],
      ['Filled', pct(solid ? 1 : cavU)],
      ['Solid layer', pct(tm.castSolidFrac)],
    ],
  };
}

// ───────────────────────────── slush casting ─────────────────────────────

export function slushDrawing(c: CastCtx): CastDrawing {
  const { p } = c;
  const { fd, fillU, dwell, tilt, x, O, fr, cru, lvl, outer, out } = slushLayout(c);
  const at = (q: Pt[]) => q.map((v) => P(v.x + O.x, v.y + O.y));
  const ring = [...outer, ...[...SLUSH_BORE].reverse()];
  const tf = `translate(${O.x} ${O.y}) rotate(${fr.angle})`;
  const half = (s: number) => clipTo(s < 0 ? rect(-120, -120, 120, 240) : rect(0, -120, 120, 240), [poly(ring, s < 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.2 })]);
  const skinPoly = [...SLUSH_BORE, ...[...fr.inner].reverse().map((q) => {
    const a = -fr.angle * DEG;
    return P(q.x * Math.cos(a) - q.y * Math.sin(a), q.x * Math.sin(a) + q.y * Math.cos(a));
  })];
  // crucible collects the poured-out melt (same drawn area)
  const g: Shape[] = [
    poly([P(cru.x - 10, cru.y), P(cru.x, cru.y), P(cru.x, cru.y + cru.h), P(cru.x + cru.w, cru.y + cru.h), P(cru.x + cru.w, cru.y), P(cru.x + cru.w + 10, cru.y), P(cru.x + cru.w + 10, cru.y + cru.h + 10), P(cru.x - 10, cru.y + cru.h + 10)], 'refractory', { stroke: 'edge' }),
    ...(lvl > 0.3 ? [melt(rect(cru.x, cru.y + cru.h - lvl, cru.w, lvl))] : []),
    // trunnion stand
    box(O.x - 7, O.y, 14, 214, 'frame', { stroke: 'edge' }),
    box(O.x - 72, 360, 110, 12, 'frame', { stroke: 'edge' }),
    group([poly(SLUSH_BORE, 'bg'), ...(x > 0 ? [poly(skinPoly, 'work', { stroke: 'shade', w: 0.7 })] : [])], { tf }),
    ...(fillU < 1 ? liquid(slushFlow, fillU, [at(SLUSH_OPEN)], 'melt', { map: (q) => P(q.x + O.x, q.y + O.y) }) : fr.liquid.length > 2 ? [melt(at(fr.liquid))] : []),
    group([half(-1), half(1), line([P(0, -86), P(0, 96)], 'ink', 0.8, { dash: '10 3 2 3' })], { tf }),
    circ(O, 8, 'steel', { stroke: 'edge', ball: true }),
  ];
  if (x > 0 && fr.liquid.length > 2 && tilt < 0.01) {
    const m = mushWidth(x) * SLUSH_R * 0.5;
    // crystals and melt side by side at the front
    g.push(clipTo(at(fr.liquid), [group([line(offsetPath(SLUSH_BORE, x * SLUSH_R), 'mush', m * 2, { op: 0.9 })], { tf })]));
  }
  const pour = fillU / SLUSH_FILLED;
  if (pour > 0 && pour < 1) {
    const lip = P(O.x + 12, O.y - 128);
    g.push(stream(lip.x - 2, lip.y + 1, O.y + SLUSH_JET.y, 9), ...ladle(lip, lerp(-30, -64, pour), 0.75 - 0.6 * pour, 0.62));
  }
  if (out.length) g.push(poly([...out.map((q, i) => { const n = across(out, i); return P(q.x + n.x * q.t, q.y + n.y * q.t); }), ...out.map((q, i) => { const n = across(out, i); return P(q.x - n.x * q.t, q.y - n.y * q.t); }).reverse()], 'melt'));
  if (tilt > 0 && tilt < 1) g.push(...rotArrow(O, 128, -1.0, -1.0 + 1.0 * tilt + 0.3));
  g.push(
    lead(P(O.x - 64, O.y + 30), P(14, 300), 'Split metal mould', 'start'),
    ...(x > 0.05 ? [lead(at([P(SLUSH_BORE[4].x + x * SLUSH_R * 0.5, SLUSH_BORE[4].y)].map((q) => { const a = fr.angle * DEG; return P(q.x * Math.cos(a) - q.y * Math.sin(a), q.x * Math.sin(a) + q.y * Math.cos(a)); }))[0], P(70, 70), 'Solid skin', 'middle')] : []),
    lead(P(O.x - 3, O.y + 150), P(92, 340), 'Trunnion stand', 'end'),
  );
  const ts = c.sol.tsCast;
  const t = dwell * fd * ts;
  const us = Array.from({ length: 61 }, (_, i) => i / 60);
  const shellArea = (q: number) => 1 - (1 - q) ** 2;
  const full = smooth(ramp(fillU, 0.3, 0.6)) * (1 - smooth(ramp(tilt, 0.3, 0.7))); // melt at the height of the section
  const panels: Shape[] = [
    ...plot(PX, 8, PW, 168, 'Skin x/R = (t/tₛ)^(1/n), poured out at t_d', {
      X: ts,
      Y: 1.14,
      xl: `t to tₛ = ${fmt(ts, 3)} s`,
      curves: [{ pts: us.map((q) => [q * q * ts, Math.pow(q * q, 1 / p.nChv)]), c: 'force' }],
      extra: (m) => [
        line([m(fd * ts, 0), m(fd * ts, 1.06)], 'velocity', 1.2, { dash: '5 3' }),
        txt(m(fd * ts, 0).x + 4, m(0, 1.04).y, `t_d = ${fmt(fd, 2)} tₛ = ${fmt(fd * ts, 3)} s`, 'start'),
        circ(m(t, x), 3.6, 'force'),
        txt(m(ts, 0).x, m(0, 0.15).y, `skin ${fmt(x * 100, 3)} % of R`, 'end'),
      ],
    }),
    ...inset(PX, 182, PW, 190, 'Hollow casting, wall to scale', [
      ...[0, 1].map((i) => {
        const cc = P(PX + 70 + i * 110, 290);
        const R = 46;
        const xr = i === 0 ? x : Math.pow(fd, 1 / p.nChv);
        return group([
          circ(cc, R, 'work', { stroke: 'edge', w: 1 }),
          circ(cc, Math.max(0.5, R * (1 - xr)), 'bg', { stroke: 'edge', w: 0.8 }),
          ...(i === 0 && full > 0 ? [circ(cc, Math.max(0.5, R * (1 - xr)), 'melt', { stroke: 'edge', w: 0.8, op: full })] : []),
          axis(P(cc.x - R - 6, cc.y), P(cc.x + R + 6, cc.y)),
          txt(cc.x, cc.y + R + 16, i === 0 ? 'now' : 'final', 'middle', 'note'),
        ]);
      }),
      txt(PX + 12, 216, `Skin x/R = ${fmt(Math.pow(fd, 1 / p.nChv) * 100, 3)} % at the pour-out`, 'start'),
      ...(Number.isFinite(c.out('wall')) ? [txt(PX + 12, 230, `Wall ${fmt(c.out('wall'), 3)} mm, ${fmt(c.out('shellV'), 3)} % of the volume`, 'start', 'note')] : []),
    ]),
  ];
  return {
    shapes: [clipTo(CLIP, g), ...panels],
    view: 'Section, slush casting',
    scale: 'Schematic mould, skin to scale with the wall',
    phase: tilt > 0 ? 'mould inverted, liquid core poured out' : dwell > 0 ? 'skin freezes inward from the mould wall' : 'mould filled with melt',
    stages: [
      ['Fill', 0.25],
      ['Dwell, skin grows', 0.7],
      ['Invert, drain', 1],
    ],
    hud: [
      ['Dwell time', `${fmt(t, 3)} of ${fmt(fd * ts, 3)} s`],
      ['Skin', `${fmt(x * 100, 3)} % of the half thickness`],
      ['Solid share of the section', pct(shellArea(x))],
      ['Melt poured back', `${pct(fr.drained / Math.max(1, polygonArea(fr.inner) * 0.94))} of the liquid core`],
    ],
  };
}

// ───────────────────────────── true centrifugal ─────────────────────────────

export function centrifugalDrawing(c: CastCtx): CastDrawing {
  const { p, sol, tm, tube } = c;
  const N = p.Ncent ?? 0;
  const w = (2 * Math.PI * N) / 60;
  const { xin, bore, R, r, k, Rp, rp, Lp, t, yc, ri, solid, fS, wall, turns, xL, xR, E, kE, Re, te, rie, rr } = centrifugalLayout(c);
  const ring = (ro: number, rin: number, cc: Pt) => poly(arcPts(cc.x, cc.y, ro, 0, TAU, 60), 'none', { holes: [arcPts(cc.x, cc.y, Math.max(0.1, rin), 0, TAU, 60)] });
  const ringF = (ro: number, rin: number, cc: Pt, f: Fill): Shape => ({ ...(ring(ro, rin, cc) as Extract<Shape, { k: 'poly' }>), fill: f });
  const g: Shape[] = [];
  // longitudinal section
  g.push(
    box(xL - 6, yc - Rp - t, Lp + 12, t, 'die', { stroke: 'edge' }),
    box(xL - 6, yc + Rp, Lp + 12, t, 'die2', { stroke: 'edge' }),
    box(xL - 12, yc - Rp - t, 6, Rp + t - rp * 0.7, 'die2', { stroke: 'edge' }),
    box(xL - 12, yc + rp * 0.7, 6, Rp + t - rp * 0.7, 'die', { stroke: 'edge' }),
    box(xR + 6, yc - Rp - t, 6, Rp + t - rp * 0.92, 'die2', { stroke: 'edge' }),
    box(xR + 6, yc + rp * 0.92, 6, Rp + t - rp * 0.92, 'die', { stroke: 'edge' }),
  );
  for (const sg of [-1, 1]) {
    if (wall > (solid ? 0.3 : 0)) {
      if (!solid) {
        const at = (x: number) => yc + sg * bore(x);
        g.push(...wetRuns(xL - 6, xR + 6, (x) => (sg < 0 ? yc - Rp : at(x)), (x) => (sg < 0 ? at(x) : yc + Rp)).map((q) => melt(q)));
      }
      else {
        const d = wall * fS;
        g.push(box(xL - 6, sg < 0 ? yc - Rp : yc + Rp - d, Lp + 12, d, 'work'));
        if (fS < 1) {
          const m = wall * mushWidth(fS);
          g.push(box(xL - 6, sg < 0 ? yc - Rp + d : yc + Rp - wall, Lp + 12, wall - d, 'mush'), box(xL - 6, sg < 0 ? yc - Rp + d + m : yc + Rp - wall, Lp + 12, Math.max(0, wall - d - m), 'melt'));
        }
      }
    }
  }
  // pouring spout through the open end
  if (tm.fillPhase < 1) {
    g.push(poly([P(xL - 52, yc - 22), P(xin, yc - 8), P(xin, yc + 2), P(xL - 52, yc - 12)], 'refractory', { stroke: 'edge' }));
    if (tm.fillPhase > 0) g.push(stream(xin - 4, yc + 2, yc + bore(xin - 4) + 1, 7), ...flow([P(xL - 44, yc - 15), P(xin - 1, yc - 4)], c.progress * 900, { stroke: '#fff2cf', gap: 18, len: 7, w: 1.5 }));
  }
  g.push(axis(P(xL - 24, yc), P(xR + 24, yc)));
  // drive rollers (side view)
  for (const xr of [xL + Lp * 0.18, xL + Lp * 0.82]) g.push(box(xr - 14, yc + Rp + t, 28, 18, 'steel', { cyl: 'x', stroke: 'edge' }));
  // end view
  const end: Shape[] = [];
  for (const sg of [-1, 1]) {
    const a = Math.PI / 2 - sg * 0.62;
    const cr = P(E.x + (Re + te + rr) * Math.cos(a), E.y + (Re + te + rr) * Math.sin(a));
    end.push(box(cr.x - 10, cr.y, 20, 24, 'frame', { stroke: 'edge', w: 0.8 }), ...roll(cr, rr, (-turns * 360 * (Re + te)) / rr, { fill: 'steel' }));
  }
  end.push(ringF(Re + te, Re, E, 'die'), circ(E, Re + te, 'none', { stroke: 'edge', w: 1.2 }), circ(E, Re, 'bg', { stroke: 'edge', w: 1 }));
  if (Re - rie > 0.3) {
    if (!solid) end.push(ringF(Re, rie, E, 'melt'));
    else {
      const d = (Re - rie) * fS;
      end.push(ringF(Re, Re - d, E, 'work'));
      if (fS < 1) end.push(ringF(Re - d, rie, E, 'mush'), ringF(Re - d - (Re - rie) * mushWidth(fS), rie, E, 'melt'));
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = turns * TAU + (i * TAU) / 4;
    end.push(line([P(E.x + (Re + 2) * Math.cos(a), E.y + (Re + 2) * Math.sin(a)), P(E.x + (Re + te - 2) * Math.cos(a), E.y + (Re + te - 2) * Math.sin(a))], i === 0 ? 'accent' : 'edge', i === 0 ? 2.4 : 1));
  }
  end.push(...rotArrow(E, Re + te + 8, -2.2, -0.9), axis(P(E.x - Re - te - 8, E.y), P(E.x + Re + te + 8, E.y)), axis(P(E.x, E.y - Re - te - 8), P(E.x, E.y + Re + te + 8)));
  if (Re - rie > 4) for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8 + 0.2;
    end.push(vec(P(E.x + (rie + 1) * Math.cos(a), E.y + (rie + 1) * Math.sin(a)), P(E.x + (Re - 1) * Math.cos(a), E.y + (Re - 1) * Math.sin(a)), 'force', undefined, 1));
  }
  g.push(
    ...end,
    lead(P(xL + Lp * 0.6, yc - Rp - t / 2), P(xL + Lp * 0.6 + 20, Math.max(16, yc - Rp - t - 22)), 'Spinning mould', 'start'),
    lead(P(xL + Lp * 0.82, yc + Rp + t + 10), P(xL + Lp * 0.82 + 24, yc + Rp + t + 32), 'Drive rollers', 'start'),
    txt(E.x, E.y - Re - te - 30, 'End view', 'middle', 'title'),
    dim(P(xL - 6, yc + Rp + t + 46), P(xR + 6, yc + Rp + t + 46), 0.1, `L = ${fmt(tube.L, 3)} mm`),
    ...(Re - rie > 3
      ? [rie > 34 ? txt(E.x, E.y - 8, `bore Ø${fmt((2 * ri) / k, 3)}`, 'middle') : lead(P(E.x - rie * 0.7, E.y + rie * 0.7), P(E.x - Re - te - 6, E.y + Re + te + 6), `bore Ø${fmt((2 * ri) / k, 3)}`, 'end')]
      : []),
  );
  // panels: pressure from the spinning melt, G factor
  const rho = p.density;
  const pr = (rr0: number) => (0.5 * rho * w * w * ((rr0 / 1000) ** 2 - (r / 1000) ** 2)) / 1000; // kPa
  const rs = Array.from({ length: 31 }, (_, i) => lerp(r, R, i / 30));
  const pMax = pr(R) || 1;
  const GF = (n: number) => ((2 * Math.PI * n) / 60) ** 2 * (R / 1000) / G;
  const Nreq = c.out('Nreq');
  const Nx = Math.max(N, Nreq) * 1.3 || 1;
  const ns = Array.from({ length: 41 }, (_, i) => (i / 40) * Nx);
  const panels: Shape[] = [
    ...plot(PX, 8, PW, 120, 'Melt pressure p = ½ρω²(r² − rᵢ²)', {
      X: R - r,
      Y: pMax * 1.22,
      xl: 'r from bore to wall',
      yl: 'kPa',
      curves: [{ pts: rs.map((q) => [q - r, pr(q)]), c: 'force', area: true }],
      extra: (m) => [txt(m(R - r, 0).x, m(0, pMax * 1.1).y, `${fmt(pMax, 3)} kPa at the wall`, 'end')],
    }),
    ...plot(PX, 134, PW, 116, 'G factor GF = ω²(D/2)/g', {
      X: Nx,
      Y: Math.max(GF(Nx), (p.GFtarget ?? 60) * 1.2),
      xl: 'N, rpm',
      curves: [{ pts: ns.map((n) => [n, GF(n)]), c: 'velocity' }],
      extra: (m) => [
        line([m(0, p.GFtarget ?? 60), m(Nx, p.GFtarget ?? 60)], 'muted', 0.8, { dash: '4 3' }),
        circ(m(Nreq, p.GFtarget ?? 60), 3, 'velocity'),
        circ(m(N, GF(N)), 3.6, 'force'),
        txt(m(N, GF(N)).x - 6, m(N, GF(N)).y - 6, `GF = ${fmt(GF(N), 3)} at ${fmt(N, 4)} rpm`, 'end'),
        txt(m(0, 0).x + 6, m(0, Math.max(GF(Nx), (p.GFtarget ?? 60) * 1.2) * 0.9).y, `target GF ${fmt(p.GFtarget ?? 60, 3)}: N = ${fmt(Nreq, 4)} rpm`, 'start', 'note'),
      ],
    }),
    ...growthPanel(PX, 256, PW, 116, c, false, sol.tsCast),
  ];
  return {
    shapes: [clipTo(CLIP, g), ...scaleBar(330, 372, k, 70), ...panels],
    view: 'Section and end view, true centrifugal casting',
    scale: kE < 1 ? 'To scale, end view reduced, spin slowed' : 'To scale, spin slowed',
    phase: solid ? 'solidifies from the mould wall inward' : 'metal poured into the spinning mould',
    stages: [
      ['Pour', tm.fillShare],
      ['Solidify outside-in', 1],
    ],
    hud: [
      ['Speed', `${fmt(N, 4)} rpm, GF = ${fmt(GF(N), 3)}`],
      ['Wall', `${fmt((Rp - ri) / k, 3)} of ${fmt(R - r, 3)} mm${tube.assumedBore ? ' (bore assumed)' : ''}`],
      ['Solid layer', `${pct(fS)} at ${fmt(tm.tNow, 3)} s`],
      ['Inner surface', 'free surface: no core needed, impurities collect at the bore'],
    ],
  };
}

// ───────────────────────────── continuous casting ─────────────────────────────

export function continuousDrawing(c: CastCtx): CastDrawing {
  const { p, strand } = c;
  const { a, b, half, kz, path, kl, xTorch, sTorch, T, travel, sHead, n, shell, side, band, Ls, cuts, yMen, osc, sEnd, sPool, liq } = continuousLayout(c);
  const g: Shape[] = [];
  // strand: solid shell, mush, liquid pool
  g.push(poly(band(0, sEnd, () => -half, () => half), 'work', { stroke: 'edge', w: 1 }));
  g.push(poly(band(0, sPool, (q) => -half * (1 - shell(q)), (q) => half * (1 - shell(q))), 'mush'));
  g.push(poly(band(0, sPool, (q) => -liq(q), liq), 'melt'));
  // oscillation marks travel with the strand
  for (let q = mod(travel, 33); q < sEnd; q += 33) g.push(line([side(q, -half), side(q, -half + 3)], 'edge', 0.8, { op: 0.6 }), line([side(q, half), side(q, half - 3)], 'edge', 0.8, { op: 0.6 }));
  // slabs already cut: they run off 35 % faster on the table
  cuts.forEach((cu, i) => {
    if (!cu.done) return;
    const extra = (travel - (sTorch + (i + 1) * Ls - 4 + 46)) * 0.35;
    const s0 = cu.sMat + 3 + extra;
    const s1 = i === 0 ? sHead + extra : cuts[0].sMat - 3 + (travel - (sTorch + Ls - 4 + 46)) * 0.35;
    if (s1 > s0) g.push(poly(band(s0, Math.min(s1, 2000), () => -half, () => half), 'work', { stroke: 'edge', w: 1 }));
  });
  // dummy bar ahead of the head while it still is in the machine
  if (!cuts[0].done) g.push(poly(band(sHead, sHead + 110, () => -half * 0.7, () => half * 0.7), 'steel', { stroke: 'edge', w: 1 }));
  // support and withdrawal rolls (turn without slip)
  for (let q = 150; q < sTorch - 20; q += q < path.sFlat ? 34 : 44) {
    const big = q >= path.sFlat - 30 && q < path.sFlat + 60;
    const rr = big ? 11 : 8;
    for (const sg of [-1, 1]) {
      const cpos = side(q, sg * (half + rr));
      g.push(...roll(cpos, rr, (sg * travel * 180) / (Math.PI * rr), { fill: big ? 'steel' : 'frame' }));
    }
  }
  // spray cooling below the mould
  for (let q = 168; q < 300; q += 34)
    for (const sg of [-1, 1]) {
      const o = side(q + 17, sg * (half + 16));
      const i0 = side(q + 17, sg * (half + 1));
      g.push(poly([o, P(i0.x + (q < path.sArc ? 0 : 4), i0.y - 6), P(i0.x, i0.y + 6)], 'water', { op: 0.55 }));
    }
  // mould, tundish, nozzle
  const mx = path.at(0).p.x;
  g.push(
    box(mx - half - 14, yMen - 6 + osc, 14, 74, 'copper', { stroke: 'edge' }),
    box(mx + half, yMen - 6 + osc, 14, 74, 'copper', { stroke: 'edge' }),
    ...[0, 1].map((i) => box(mx - half - 10 + i * (2 * half + 6), yMen + 4 + osc, 4, 54, 'water', { op: 0.9 })),
    box(mx - half, yMen - 3, 2 * half, 3, 'slurry'),
    poly([P(mx - 70, 22), P(mx + 70, 22), P(mx + 58, 62), P(mx - 58, 62)], 'refractory', { stroke: 'edge' }),
    melt([P(mx - 60, 30), P(mx + 60, 30), P(mx + 52, 56), P(mx - 52, 56)]),
    box(mx - 5, 50, 10, yMen + 28 - 50, 'ceramic', { stroke: 'edge' }),
    box(mx - 2, 56, 4, yMen + 26 - 56, 'melt'),
    box(mx - 4, 4, 8, 44, 'refractory', { stroke: 'edge' }),
  );
  // speed of the strand, drawn along its outer side
  const castingSpeed = (): Shape[] => {
    if (sHead < 130) return [];
    const a = side(Math.min(sHead - 30, 700), half + 30);
    const b = side(Math.min(sHead, 730), half + 30);
    const flat = Math.abs(b.y - a.y) < 8;
    return [vec(a, b, 'velocity', undefined, 1.6), flat ? txt(a.x - 6, a.y + 4, `v_c = ${fmt(p.vc ?? 1, 3)} m/min`, 'end') : txt(Math.max(6, b.x - 90), b.y + 16, `v_c = ${fmt(p.vc ?? 1, 3)} m/min`, 'start')];
  };
  // torch
  const active = cuts.find((q) => q.cutting);
  const xt = xTorch + (active ? active.u * 46 : 0);
  g.push(box(xt - 5, path.c.y + 150 - half - 46, 10, 30, 'steel', { cyl: 'y', stroke: 'edge' }));
  if (active) g.push(poly([P(xt - 3, path.c.y + 150 - half - 16), P(xt + 3, path.c.y + 150 - half - 16), P(xt, path.c.y + 150 - half - 16 + (2 * half + 12) * active.u)], 'spark'));
  const slice = clamp(travel - 0, 0, sHead);
  const sl = Math.min(slice, sEnd);
  g.push(line([side(sl, -half), side(sl, half)], 'force', 1.6));
  g.push(
    lead(P(mx + half + 7, yMen + 34), P(mx + half + 28, yMen + 18), 'Water-cooled', 'start'),
    txt(mx + half + 32, yMen + 36, 'Cu mould', 'start'),
    lead(P(mx + 48, 44), P(mx + 84, 32), 'Tundish', 'start'),
    ...(sPool > 200 ? [lead(side(Math.min(sPool - 20, 250), 0), P(250, 236), `Liquid pool, L_met = ${fmt(strand.Lmet, 3)} m`, 'start')] : []),
    lead(side(186, -half - 10), P(mx + half + 28, yMen + 92), 'Spray cooling', 'start'),
    lead(P(xt + 3, path.c.y + 150 - half - 40), P(xt + 20, path.c.y + 150 - half - 58), 'Torch', 'start'),
    ...castingSpeed(),
  );
  // panels
  const zMax = strand.Lmet * 1.2;
  const zs = Array.from({ length: 61 }, (_, i) => (i / 60) * zMax);
  const zSlice = sl / kl / 1000;
  const fSlice = strandShell(zSlice * 1000, strand.Lmet * 1000, n);
  const kp = Math.min(150 / a, 80 / b);
  const pw = a * kp;
  const ph = b * kp;
  const pc = P(626, 120);
  const d = (Math.min(pw, ph) / 2) * fSlice;
  const panels: Shape[] = [
    ...plot(264, 8, 234, 190, 'Shell d/(b/2) = (z/L_met)^(1/n)', {
      X: zMax,
      Y: 1.16,
      xl: 'z below the meniscus, m',
      curves: [{ pts: zs.map((z) => [z, strandShell(z, strand.Lmet, n)]), c: 'force' }],
      extra: (m) => [line([m(strand.Lmet, 0), m(strand.Lmet, 1.08)], 'muted', 0.8, { dash: '4 3' }), txt(m(strand.Lmet, 0).x, m(0, 1.1).y, `L_met = v_c·tₛ = ${fmt(strand.Lmet, 3)} m`, 'end'), circ(m(Math.min(zSlice, zMax), fSlice), 3.6, 'force'), txt(m(zMax, 0).x, m(0, 0.14).y, `tₛ = C(A/P)ⁿ = ${fmt(strand.ts, 4)} s`, 'end', 'note')],
    }),
    ...inset(506, 8, 244, 190, 'Section at the red line, to scale', [
      ...freezeRect(pc.x - pw / 2, pc.y - ph / 2, pw, ph, fSlice),
      box(pc.x - pw / 2, pc.y - ph / 2, pw, ph, 'none', { stroke: 'edge', w: 1 }),
      ...(d > 3 ? [dim(P(pc.x + pw / 2, pc.y - ph / 2), P(pc.x + pw / 2, pc.y - ph / 2 + d), -12, `d = ${fmt(d / kp, 3)} mm`)] : []),
      txt(pc.x, pc.y + ph / 2 + 18, `${fmt(a, 3)} × ${fmt(b, 3)} mm, z = ${fmt(zSlice, 3)} m`, 'middle'),
      txt(pc.x, pc.y + ph / 2 + 32, `t = z/v_c = ${fmt((zSlice / ((p.vc ?? 1) / 60)), 3)} s`, 'middle', 'note'),
    ]),
  ];
  return {
    shapes: [...g, ...panels],
    view: 'Section along a bow-type continuous caster',
    scale: `Strand thickness to scale, length shortened ${fmt(kz / kl, 2)}×`,
    phase: !cuts[0].done ? 'start-up: dummy bar pulls the strand' : 'steady casting, torch cuts slabs',
    stages: [
      ['Start-up, dummy bar', (sTorch + Ls) / T],
      ['Steady casting, cut to length', 1],
    ],
    hud: [
      ['Casting speed', `v_c = ${fmt(p.vc ?? 1, 3)} m/min, Q = ${fmt(strand.Q, 3)} cm³/s`],
      ['Metallurgical length', `${fmt(strand.Lmet, 3)} m (tₛ = ${fmt(strand.ts, 4)} s)`],
      ['Red slice', `z = ${fmt(zSlice, 3)} m, shell ${pct(fSlice)}`],
      ['Section', `${fmt(a, 3)} × ${fmt(b, 3)} mm, A/P = ${fmt(strand.mod, 3)} mm`],
    ],
  };
}
