/** Pressure casting: cold-chamber and hot-chamber die casting, squeeze casting. */
import { offsetPath, type Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { lerp } from '../../core/numeric';
import { rect, shift, type Shape } from '../../core/shapes';
import { P, axis, box, circ, clipTo, flow, group, inset, lead, line, partial, poly, scaleBar, txt, vec } from '../../core/tech';
import { H, PW, PX, bar, freezeDisc, freezeRect, growthPanel, ladle, melt, partDims, pct, plot, ramp, smooth, stream, type CastCtx, type CastDrawing } from './parts';
import { squeezePool, wetRuns } from './pour';
import { frozen } from './scene';
import { dieShot, shotOutlines } from './shot';
import { RUN, dieCastDies, dieCastLayout, dieSetLayout, hotChamberDies, hotChamberLayout, squeezeLayout, type DieSet } from './layout';

const CLIP = rect(0, 0, 494, H);

/** Metal pressure as a fraction of the final pressure: slow shot, cavity filling, intensification, hold (shape qualitative). */
function pressureFrac(c: CastCtx, u: number, approach: number): number {
  const f = c.tm.fillShare;
  if (u <= f * approach) return 0.02 * (u / (f * approach));
  if (u <= f) return c.p.castType === 'squeeze' ? 0.02 : lerp(0.02, 0.28, Math.sqrt((u - f * approach) / (f * (1 - approach))));
  const up = ramp(u, f, f + 0.025);
  const down = ramp(u, 0.745, 0.765);
  return lerp(c.p.castType === 'squeeze' ? 0.02 : 0.28, 1, smooth(up)) * (1 - down);
}

function pressurePanels(c: CastCtx, approach: number, closed: boolean): Shape[] {
  const { p, sol, progress } = c;
  const pd = p.pDie ?? 0;
  const A = p.AprojDie ?? 0;
  const now = pressureFrac(c, progress, approach) * pd;
  const us = Array.from({ length: 121 }, (_, i) => i / 120);
  const F = pd * A;
  const Fm = F * (1 + (p.clampMargin ?? 0) / 100);
  const sq = p.castType === 'squeeze';
  const txtF = (v: number) => fmtScaled(scaleForce(v), 3);
  return [
    ...plot(PX, 8, PW, 124, sq ? 'Punch pressure over the cycle' : 'Metal pressure over the shot cycle', {
      X: 1,
      Y: pd * 1.22,
      xl: 'cycle, curve shape qualitative',
      curves: [{ pts: us.map((u) => [u, pressureFrac(c, u, approach) * pd]), c: 'force', area: true }],
      extra: (m) => [line([m(0, pd), m(1, pd)], 'muted', 0.7, { dash: '2 3' }), txt(m(0.52, 0).x, m(0, pd).y + 14, `p = ${fmt(pd, 3)} MPa`, 'middle'), circ(m(progress, now), 3.6, 'force')],
    }),
    ...inset(PX, 138, PW, 112, sq ? 'Press force F = p·A_proj' : 'Opening and clamping force', [
      ...bar(PX + 12, 176, PW - 24, now / pd / (1 + (p.clampMargin ?? 0) / 100) / 1.08, sq ? 'On the punch now' : 'Opening p·A_proj now', txtF(now * A), 'force'),
      ...bar(PX + 12, 208, PW - 24, closed ? 1 / 1.08 : 0, sq ? `Press capacity, ${fmt(p.clampMargin ?? 0, 3)} % margin` : `Clamping, ${fmt(p.clampMargin ?? 0, 3)} % margin`, txtF(Fm), 'velocity'),
      txt(PX + 12, 240, `A_proj = ${fmt(A / 100, 4)} cm², machine ${fmt(Fm / 9810, 3)} t`, 'start', 'note'),
    ]),
    ...growthPanel(PX, 256, PW, 116, c, false, sol.tsCast),
  ];
}

// ───────────────────────────── die set ─────────────────────────────



/** Two die halves with cavity, runner, overflow, cooling channels and the ejector system. */
function dieSet(c: CastCtx, d: DieSet, scale: number): { back: Shape[]; shot: Shape[]; top: Shape[] } {
  const { xp, ex, cx, yB, disc, cav, runner, over, xE, pins, xFace } = dieSetLayout(d);
  const eHalf = (q: Pt[]) => shift(q, -d.open, 0);
  const open = d.open > 0.5;
  const chan = (x: number, y: number) => circ(P(x, y), 4.6, 'water', { stroke: 'edge', w: 0.9 });
  const ys = [d.yCav + d.al * 0.08, d.yCav + d.al * 0.5, d.yCav + d.al * 0.92];
  const back: Shape[] = [
    // moving platen, ejector plate, ejector die
    box(ex(xE - 46), d.yTop, 12, d.yBot - d.yTop, 'frame', { stroke: 'edge' }),
    box(ex(xE - 34), d.yTop, 34, 11, 'frame', { stroke: 'edge', w: 0.8 }),
    box(ex(xE - 34), d.yBot - 11, 34, 11, 'frame', { stroke: 'edge', w: 0.8 }),
    box(ex(xE), d.yTop, d.wE, d.yBot - d.yTop, 'die', { stroke: 'edge', w: 1.2, at: P(ex(xE), d.yTop) }),
    box(xp, d.yTop, d.wC, d.yBot - d.yTop, 'die2', { stroke: 'edge', w: 1.2 }),
    poly(d.port, 'bg', { stroke: 'edge', w: 1 }),
    ...[eHalf(cav), eHalf(runner), eHalf(over)].map((q) => poly(q, 'bg', { stroke: 'edge', w: 1.8 })),
    ...(d.round ? [poly(clipHalf(disc, xp), 'bg', { stroke: 'edge', w: 1 })] : []),
    ...[eHalf(cav), eHalf(runner), eHalf(over)].map((q) => poly(q, 'bg')),
    ...(d.round && open ? [box(xp - d.open, d.yTop + 1, d.open, d.yBot - d.yTop - 2, 'bg')] : []),
    ...ys.map((y) => chan(ex(Math.min(xp - d.ac - 16, xp - d.al * (d.round ? 0.5 : 0) - 14)), y)).filter(() => d.wE - Math.max(d.ac, d.round ? d.al / 2 : 0) > 24),
    ...ys.map((y) => chan(xp + Math.min(d.wC * 0.5, 30) + (d.round ? d.al * 0.28 : 0), y)).filter(() => d.wC - (d.round ? d.al / 2 : 0) > 14),
  ];
  // ejector plate and pins travel in the die
  const xPl = ex(xE - 30) + Math.min(d.push, 20);
  back.push(box(xPl, d.yCav + d.al * 0.08, 8, d.al * 0.84, 'steel', { stroke: 'edge', w: 0.9 }), ...pins.map((y) => box(xPl + 8, y - 2.5, ex(xFace) - (ex(xE - 30) + 8) + (d.push > 20 ? 0 : 0), 5, 'steel', { stroke: 'edge', w: 0.8 })));
  // the casting with runner, overflow and slug: moves with the ejector die, is pushed off and falls
  const dx = -d.open + d.push;
  const mv = (q: Pt[]) => shift(q, dx, d.drop);
  const shot: Shape[] = [];
  const u = d.fill;
  if (u > 0) {
    if (!d.solidifying) {
      // the jet shoots to the far end along the cover die, the cavity fills back from there
      const { run, over: o, geo, metal } = dieShot(c, d, scale);
      const yr = lerp(d.yFeed, yB - 1, run);
      shot.push(clipTo(rect(xp - RUN - 1, yr, RUN + 1, d.yFeed - yr), [poly(runner, 'melt')]));
      if (metal) shot.push(
        clipTo(cav, [...shotOutlines(geo, metal, xp, yB).map((q) => poly(q, 'melt')), ...flow([P(xp - 3, yB), P(xp - 3, d.yCav + 2)], d.travel, { stroke: '#fff2cf', gap: 16, len: 8, w: 1.6, op: 0.7 * (1 - ramp(u, 0.7, 0.95)) })]),
        ...metal.drops.filter((q) => Math.abs(q.z) < 0.35 * d.al).map((q) => circ(P(d.round ? xp - q.x / 2 : xp - q.x, yB - q.s), q.r, 'melt')),
      );
      if (o > 0) shot.push(poly(over.map((q) => P(Math.max(q.x, lerp(xp, xp - 12, o)), q.y)), 'melt'));
    } else {
      const parts: Shape[] = [poly(mv(runner), 'work', { stroke: 'edge', w: 0.8 }), poly(mv(over), 'work', { stroke: 'edge', w: 0.8 })];
      if (d.fC < 0.85) parts.push(line([P(xp - RUN / 2, d.yFeed), P(xp - RUN / 2, yB + 6)].map((q) => P(q.x + dx, q.y + d.drop)), 'melt', RUN * (1 - d.fC / 0.85) * 0.8));
      const ox = cx + dx;
      const oy = d.yCav + d.drop;
      if (d.round) parts.push(...freezeDisc(P(ox, oy + d.al / 2), d.al / 2, d.fC));
      else if (d.hole > 0) {
        const l = (d.al - d.hole) / 2;
        parts.push(...freezeRect(ox - d.ac / 2, oy, d.ac, l, d.fC), ...freezeRect(ox - d.ac / 2, oy + d.al - l, d.ac, l, d.fC));
      } else parts.push(...freezeRect(ox - d.ac / 2, oy, d.ac, d.al, d.fC));
      if (open) parts.push(poly(mv(cav), 'none', { stroke: 'edge', w: 1 }));
      shot.push(...parts);
    }
  }
  const top: Shape[] = [];
  if (d.hole > 0) top.push(box(ex(xp - d.ac - 6), d.yCav + (d.al - d.hole) / 2, d.ac + 6, d.hole, 'tool', { stroke: 'edge', w: 1 }));
  return { back, shot, top };
}

/** Right half of a closed outline (the recess in the cover die). */
const clipHalf = (pts: Pt[], x: number): Pt[] => pts.map((q) => P(Math.max(q.x, x), q.y));

// ───────────────────────────── cold chamber ─────────────────────────────

export function dieCastingDrawing(c: CastCtx): CastDrawing {
  const { p, tm } = c;
  const { s, alMm, acMm, k, al, xp, yCav, ySl, biscuit, Dtrue, D, u, pourU, shot, depth, ej, open, push, drop, solidifying, slug, xPl, yB } = dieCastLayout(c);
  const ds = dieSet(c, dieCastDies(c), k);
  const g: Shape[] = [
    ...ds.back,
    // shot sleeve with pouring hole
    box(xp, ySl - D / 2 - 7, 178, 7, 'tool', { stroke: 'edge' }),
    box(xp + 206, ySl - D / 2 - 7, 60, 7, 'tool', { stroke: 'edge' }),
    box(xp, yB, 266, 7, 'tool2', { stroke: 'edge' }),
    ...(solidifying
      ? [group([poly(shift(slug, -open + push, drop), 'work', { stroke: 'edge', w: 1 }), ...(tm.castSolidFrac < 0.97 ? freezeRect(xp, ySl - D / 2, biscuit, D, tm.castSolidFrac) : [])])]
      : depth > 0.4
        ? [poly(rect(xp, yB - depth, xPl - xp, depth), 'melt')]
        : []),
    ...ds.shot,
    ...ds.top,
    box(xPl, ySl - D / 2 + 0.6, 22, D - 1.2, 'copper', { cyl: 'x', stroke: 'edge' }),
    box(xPl + 22, ySl - D * 0.22, 320, D * 0.44, 'steel', { cyl: 'x', stroke: 'edge' }),
    axis(P(xp - 6, ySl), P(490, ySl)),
    line([P(xp, 26), P(xp, 326)], 'ink', 0.8, { dash: '10 3 2 3' }),
  ];
  if (u < 0.36) {
    const lip = P(xp + 189, ySl - D / 2 - 26);
    const away = smooth(ramp(u, 0.32, 0.36));
    if (pourU > 0 && pourU < 1) g.push(stream(lip.x - 2, lip.y, yB - depth, 7));
    g.push(group(ladle(lip, lerp(-30, -66, pourU) * (1 - away), 0.75 - 0.7 * pourU, 0.62), { op: 1 - away }));
  }
  const nowP = pressureFrac(c, c.progress, 0.36 + 0.64 * 0.5);
  const xL = xp - 84 - 46 - open;
  if (ej <= 0) g.push(vec(P(xL - 40, 176), P(xL - 4, 176), 'force', undefined, 2.6), txt(xL - 22, 166, 'Clamp', 'middle'));
  if (shot.phase === 'fast' && u >= 0.36 && u < 1) g.push(vec(P(xPl + 34, ySl - D / 2 - 18), P(xPl + 4, ySl - D / 2 - 18), 'velocity', undefined, 2.2), txt(xPl + 40, ySl - D / 2 - 14, 'fast shot', 'start', 'note'));
  else if (u >= 0.36 && u < 1) g.push(vec(P(xPl + 18, ySl - D / 2 - 18), P(xPl + 4, ySl - D / 2 - 18), 'velocity', undefined, 1.6), txt(xPl + 24, ySl - D / 2 - 14, 'slow shot', 'start', 'note'));
  else if (solidifying && ej <= 0) g.push(vec(P(xPl + 60, ySl), P(xPl + 24, ySl), 'force', undefined, 2.4), txt(xPl + 64, ySl - D / 2 - 14, `intensified to ${fmt((p.pDie ?? 0) * nowP, 3)} MPa`, 'start'));
  g.push(
    lead(P(xp + 60, 60), P(xp + 104, 30), 'Cover die (fixed)', 'start'),
    lead(P(xp - 70 - open, 48), P(xp - 92 - open * 0.4, 22), 'Ejector die (moving)', 'middle'),
    lead(P(xp + 130, yB + 4), P(xp + 140, yB + 34), 'Shot sleeve', 'middle'),
    txt(xp + 92, yCav + 24, `Part ${s.round ? `Ø${fmt(alMm, 3)}` : `${fmt(alMm, 3)} × ${fmt(acMm, 3)}`} mm`, 'start'),
    lead(P(xp - 6 - open, yCav - 14), P(xp + 92, yCav + 4), 'Overflow and vent', 'start'),
    lead(P(xp - 84 - 26 + Math.min(push, 20) - open, yCav + al * 0.84), P(Math.max(50, xp - 150 - open * 0.5), 344), 'Ejector plate and pins', 'middle'),
  );
  return {
    shapes: [clipTo(CLIP, g), ...scaleBar(484, 372, k, 70), ...pressurePanels(c, 0.36 + 0.64 * 0.5, ej <= 0)],
    view: 'Section, cold-chamber die casting machine',
    scale: Math.abs(D / Dtrue - 1) < 0.02 ? 'Part and shot volume to scale' : 'Part to scale, shot sleeve schematic',
    phase: ej > 0 ? 'die opens, casting ejected' : solidifying ? 'solidifies under pressure' : u < 0.36 ? 'metered shot ladled into the sleeve' : shot.phase === 'slow' ? 'slow shot' : 'fast shot',
    stages: [
      ['Ladle', tm.fillShare * 0.36],
      ['Slow shot', tm.fillShare * 0.68],
      ['Fill', tm.fillShare],
      ['Solidify under pressure', 0.75],
      ['Open, eject', 1],
    ],
    hud: [
      ['Plunger', solidifying ? (ej > 0 ? 'returns' : `holds ${fmt((p.pDie ?? 0) * nowP, 3)} MPa`) : shot.phase === 'fast' ? 'fast shot, cavity filling' : 'slow shot, air leaves the sleeve'],
      ['Cavity filled', pct(solidifying ? 1 : shot.cavity)],
      ['Solid layer', `${pct(tm.castSolidFrac)} at ${fmt(tm.tNow, 3)} s`],
      ['Solid volume', pct(frozen(partDims(p), tm.castSolidFrac))],
    ],
  };
}

// ───────────────────────────── hot chamber ─────────────────────────────

export function hotChamberDrawing(c: CastCtx): CastDrawing {
  const { p, tm } = c;
  const { s, alMm, acMm, k, xp, wC, yn, u, ej, solidifying, stroke, ret, xb, D, yLevel, yBore, channel, yFace, nozzleU, sMetal, fill, slug, open, push, drop, potL, potR, cyl, bodyPath, bodyPath2 } = hotChamberLayout(c);
  const ds = dieSet(c, hotChamberDies(c), k);
  const body = [[...bodyPath, ...bodyPath2], cyl];
  const portOpen = yFace < 272;
  const g: Shape[] = [
    ...ds.back,
    // furnace and bath
    poly([P(potL, 238), P(potL + 12, 238), P(potL + 12, 356), P(potR - 12, 356), P(potR - 12, 238), P(potR, 238), P(potR, 370), P(potL, 370)], 'refractory', { stroke: 'edge', w: 1.1 }),
    poly(rect(potL + 12, yLevel, potR - potL - 24, 356 - yLevel), 'melt'),
    // gooseneck casting around channel and shot cylinder
    ...body.map((q) => poly(q, 'tool', { stroke: 'edge', w: 2 })),
    ...body.map((q) => poly(q, 'tool', { at: P(xb, 244) })),
    poly([...offsetPath(channel, 4.5), ...offsetPath(channel, -4.5).reverse()], 'bg', { stroke: 'edge', w: 0.8 }),
    box(xb - D / 2, 244, D, yBore - 244, 'bg', { stroke: 'edge', w: 0.8 }),
    box(xb + D / 2 - 0.5, 272, 11, 10, 'melt', { stroke: 'edge', w: 0.7 }),
    line(partial(channel, sMetal), 'melt' as const, 8.4),
    box(xb - D / 2 + 0.5, yFace, D - 1, yBore - yFace, 'melt'),
    ...(solidifying ? [poly(shift(slug, -open + push, drop), 'work', { stroke: 'edge', w: 1 })] : nozzleU >= 1 ? [poly(slug, 'melt')] : []),
    ...ds.shot,
    ...ds.top,
    // plunger and actuator
    box(xb - D / 2 + 0.6, yFace - 20, D - 1.2, 20, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(xb - 6, 96, 12, yFace - 20 - 96, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(xb - 20, 74, 40, 80, 'die', { stroke: 'edge' }),
    box(xb - 14, 80, 28, 68, 'oil', { stroke: 'edge', w: 0.8 }),
    box(xb - 14, yFace - 180, 28, 8, 'steel', { stroke: 'edge' }),
    box(xb - 5, yFace - 172, 10, 152, 'steel', { cyl: 'y', stroke: 'edge', w: 0.9 }),
    axis(P(xb, 62), P(xb, 350)),
    line([P(xp, 20), P(xp, 258)], 'ink', 0.8, { dash: '10 3 2 3' }),
  ];
  if (stroke > 0 && stroke < 1) g.push(vec(P(xb + 32, 178), P(xb + 32, 208), 'velocity', undefined, 2.2), ...flow(partial(channel, sMetal), u * 900, { stroke: '#fff2cf', gap: 20, len: 8, w: 1.8 }));
  else if (solidifying && ej <= 0) g.push(vec(P(xb + 32, 174), P(xb + 32, 208), 'force', undefined, 2.4));
  else if (ej > 0 && ret < 1) g.push(vec(P(xb + 32, 208), P(xb + 32, 180), 'velocity', undefined, 2));
  g.push(
    lead(P(xb - 24, 300), P(326, 190), 'Gooseneck', 'start'),
    lead(P(xb + D / 2 + 6, 277), P(xb + 42, 230), portOpen ? 'Port open' : 'Port closed', 'middle'),
    lead(P(potR - 26, 330), P(potR - 60, 366), '', 'middle'),
    txt(380, 60, 'Hydraulic shot cylinder', 'middle'),
    lead(P(xp + wC - 12, 40), P(xp + wC + 18, 24), 'Cover die', 'start'),
    lead(P(xp - 40 - open, 40), P(Math.max(46, xp - 60 - open), 16), 'Ejector die', 'middle'),
    lead(P(xp + wC + 20, yn), P(xp + wC + 30, yn - 46), 'Nozzle', 'middle'),
    txt(150, 290, `Part ${s.round ? `Ø${fmt(alMm, 3)}` : `${fmt(alMm, 3)} × ${fmt(acMm, 3)}`} mm`, 'middle'),
    txt(150, 306, 'Furnace is part of the machine:', 'middle', 'note'),
    txt(150, 319, 'low-melting alloys (Zn, Sn, Pb, Mg)', 'middle', 'note'),
  );
  return {
    shapes: [clipTo(CLIP, g.filter((q) => !(q.k === 'leader' && q.text === ''))), ...scaleBar(120, 366, k, 70), ...pressurePanels(c, 0.1 + 0.9 * 0.3, ej <= 0)],
    view: 'Section, hot-chamber die casting machine',
    scale: 'Part to scale, gooseneck schematic',
    phase: ej > 0 ? 'plunger returns, die opens, casting ejected' : solidifying ? 'solidifies under pressure' : stroke > 0 ? 'plunger closes the port and injects' : 'cylinder filled through the port',
    stages: [
      ['Inject', tm.fillShare],
      ['Solidify under pressure', 0.75],
      ['Return', 0.85],
      ['Eject', 1],
    ],
    hud: [
      ['Plunger', ej > 0 ? 'returns, the nozzle drains back' : solidifying ? `holds ${fmt(p.pDie ?? 0, 3)} MPa` : `stroke ${pct(stroke)}`],
      ['Cavity filled', pct(solidifying ? 1 : fill)],
      ['Solid layer', `${pct(tm.castSolidFrac)} at ${fmt(tm.tNow, 3)} s`],
      ['Solid volume', pct(frozen(partDims(p), tm.castSolidFrac))],
    ],
  };
}

// ───────────────────────────── squeeze casting ─────────────────────────────

export function squeezeDrawing(c: CastCtx): CastDrawing {
  const { p, sol, tm } = c;
  const L = squeezeLayout(c);
  const pool = squeezePool(c, L);
  const { s, k, w, h, hMelt, cx, yF, yDie, u, solidifying, ej, pourU, hNow, yP, lift, xL, hole, xPour } = L;
  const g: Shape[] = [
    box(cx - 190, 348, 380, 22, 'frame', { stroke: 'edge' }),
    ...[-1, 1].map((q) => box(cx + q * 172 - 8, 34, 16, 314, 'steel', { cyl: 'y', stroke: 'edge' })),
    poly([P(xL - 42, yDie), P(xL, yDie), P(xL, yF), P(xL + w, yF), P(xL + w, yDie), P(xL + w + 42, yDie), P(xL + w + 42, 348), P(xL - 42, 348)], 'die', { stroke: 'edge', w: 1.2 }),
    ...[-1, 1].map((q) => circ(P(cx + q * (w / 2 + 20), yF - 10), 4.6, 'water', { stroke: 'edge', w: 0.9 })),
    ...[-0.3, 0.3].map((q) => circ(P(cx + q * w, yF + 24), 4.6, 'water', { stroke: 'edge', w: 0.9 })),
    box(cx - 11, yF - lift, 22, 52 + lift, 'steel', { cyl: 'y', stroke: 'edge' }),
  ];
  if (solidifying) g.push(...freezeRect(xL, yF - hNow - lift, w, hNow, tm.castSolidFrac), box(xL, yF - hNow - lift, w, hNow, 'none', { stroke: 'edge', w: 1 }));
  else if (pool) {
    for (const [a, b] of hole > 0 ? [[xL, cx - hole / 2], [cx + hole / 2, xL + w]] : [[xL, xL + w]]) g.push(...wetRuns(a, b, (x) => pool.top(x, 0), (x) => pool.floor(x, 0)).map((q) => melt(q)));
    g.push(...pool.drops.map((q) => circ(P(q.x, q.y), q.r, 'melt')));
  } else if (hNow > 0.3) g.push(melt(rect(xL, yF - hNow, w, hNow)));
  // crosshead, ram and punch
  g.push(
    box(cx - 186, yP - 92, 372, 22, 'frame', { stroke: 'edge' }),
    box(cx - 26, yP - 292, 52, 200, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(xL - 14, yP - 70, w + 28, 14, 'die2', { stroke: 'edge' }),
    box(xL + 0.6, yP - 56, w - 1.2, 56, 'tool', { stroke: 'edge', w: 1.2 }),
  );
  if (hole > 0) g.push(...(yP > yF - hMelt - 16 ? [box(cx - hole / 2 - 1, yF - hMelt - 14, hole + 2, 14, 'bg', { stroke: 'edge', w: 0.8 })] : []), box(cx - hole / 2, yF - hMelt - 8, hole, hMelt + 8, 'tool2', { stroke: 'edge', w: 1 }));
  if (u < 0.62) {
    const away = smooth(ramp(u, 0.48, 0.6));
    const lip = P(xPour + 2 - away * 210, yDie - 8);
    if (pourU > 0 && pourU < 1) g.push(stream(xPour, lip.y + 1, pool ? pool.top(xPour, 0) + 1 : yF, 8));
    g.push(...ladle(lip, lerp(-24, -66, pourU) * (1 - away), 0.75 - 0.72 * pourU, 0.66));
  }
  if (solidifying && ej <= 0) {
    const Ft = fmtScaled(scaleForce((p.pDie ?? 0) * (p.AprojDie ?? 0)), 3);
    g.push(vec(P(cx + 44, yP - 136), P(cx + 44, yP - 96), 'force', undefined, 3), txt(cx + 56, yP - 112, `F = ${Ft}`, 'start'));
    for (const q of [0.15, 0.35, 0.65, 0.85]) g.push(vec(P(xL + w * q, yP - 16), P(xL + w * q, yP - 1), 'force', undefined, 1.2));
  }
  g.push(
    axis(P(cx, 20), P(cx, 360)),
    lead(P(xL + w * 0.72, yP - 34), P(xL + w + 60, Math.max(22, yP - 112)), 'Punch', 'start'),
    lead(P(xL - 30, yDie + 14), P(32, yDie + 44), 'Die', 'middle'),
    lead(P(cx + 8, 338), P(cx + 74, 340), 'Ejector', 'start'),
  );
  return {
    shapes: [clipTo(CLIP, g), ...scaleBar(484, 340, k, 60), ...pressurePanels(c, 0.98, ej <= 0.02)],
    view: 'Section, squeeze casting (liquid-metal forging)',
    scale: w > s.w * k + 0.5 || h > s.h * k + 0.5 ? 'Thin section enlarged' : 'Part to scale',
    phase: ej > 0 ? 'punch up, part ejected' : solidifying ? 'solidifies under pressure' : u < 0.5 ? 'metered melt poured into the die' : 'punch closes on the melt',
    stages: [
      ['Pour', tm.fillShare * 0.5],
      ['Close', tm.fillShare],
      ['Solidify under pressure', 0.75],
      ['Punch up', 0.87],
      ['Eject', 1],
    ],
    hud: [
      ['Pressure', ej > 0 ? 'released' : solidifying ? `${fmt((p.pDie ?? 0) * pressureFrac(c, c.progress, 0.98), 3)} MPa on the melt` : 'none yet'],
      ['Solid layer', `${pct(tm.castSolidFrac)} at ${fmt(tm.tNow, 3)} of ${fmt(sol.tsCast, 3)} s`],
      ['Punch follows shrinkage', `${fmt((solidifying ? hMelt - hNow : 0) / k, 2)} of ${fmt((hMelt - h) / k, 2)} mm`],
      ['Result', 'fine grain, no shrinkage porosity'],
    ],
  };
}
