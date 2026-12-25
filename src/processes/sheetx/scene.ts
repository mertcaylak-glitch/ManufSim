/**
 * Drawings of the sheet-forming gallery. The geometry comes from frames.ts (length, area and volume
 * conserving, tested); this file turns it into sections with real sheet thickness, tooling and process data.
 */
import { arcPts, offsetPath, polylineLength, type Pt } from '../../core/geometry2d';
import { EASE } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import { gearPts, mirrorX, mirrorY, rect, rotate, shift, type Fill, type Scene, type Shape } from '../../core/shapes';
import { P, TAU, along, axis, box, circ, clipTo, dim, flow, hash, inset, lead, line, mod, pathLen, place, poly, roll, rotArrow, sheetBody, spring, txt, vec } from '../../core/tech';
import * as F from './frames';

export * from './frames';

export const VW = 760;
export const VH = 320;
const { cx } = F;
const r3 = (v: number) => Number(v.toPrecision(3));
const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
const smooth = (u: number) => u * u * (3 - 2 * u);
const deg = (r: number) => `${Math.round(r / DEG)}°`;
/** Both mirror halves of a drawing about x = x0. */
const both = (f: (s: 1 | -1) => Shape[]): Shape[] => [...f(1), ...f(-1)];

// ───────────────────────────── progressive die ─────────────────────────────

function progressiveScene(p: number): Scene {
  const { pitch, x1, strokes, wS } = F.PROG;
  const f = F.progressiveFrame(p);
  const yT = 186; // plan view of the strip
  const yMid = yT + wS / 2;
  const st = [0, 1, 2, 3].map((s) => x1 + s * pitch);
  let lastParted = -1;
  for (let j = 0; j < strokes; j++) if (f.done(j, 3)) lastParted = j;
  const front = lastParted >= 0 ? f.partX(lastParted) - pitch / 2 : x1 + pitch / 2 + f.advance;
  const features = (j: number, dx = 0): Shape[] => {
    const xc = f.partX(j) + dx;
    const out: Shape[] = [];
    if (f.done(j, 0)) out.push(circ(P(xc - 18, yMid), 13, 'bg', { stroke: 'edge' }));
    if (f.done(j, 1)) for (const y of [yT - 1, yT + wS - 13]) out.push(box(xc + pitch / 2 - 14, y, 28, 14, 'bg', { stroke: 'edge', w: 0.9 }));
    if (f.done(j, 2)) out.push(box(xc + 8, yMid - 11, 30, 22, 'shade', { op: 0.55 }), line([P(xc + 8, yMid - 11), P(xc + 38, yMid - 11), P(xc + 38, yMid + 11), P(xc + 8, yMid + 11)], 'edge', 1.3));
    return out;
  };
  const down = f.down;
  const yS = 118; // strip in the elevation
  const yP = yS - 24 + 26 * down; // punch faces
  const punch = (x: number, w: number, fill: 'tool' | 'tool2' = 'tool'): Shape => box(x - w / 2, yP - 44, w, 44, fill, { stroke: 'edge' });
  const elev: Shape[] = [
    box(90, yP - 66, 450, 22, 'steel', { stroke: 'edge' }),
    box(286, yP - 110, 60, 44, 'steel', { cyl: 'y', stroke: 'edge' }),
    ...[104, 526].map((x) => box(x - 7, 20, 14, 118, 'steel', { cyl: 'y', stroke: 'edge' })),
    // stripper plate on springs
    ...[190, 300, 420].map((x) => spring(x + 14, yP - 44, yS - 9 - 9 * (1 - Math.min(1, down * 1.6)) - 8, 12, 4)),
    box(118, yS - 16 - 9 * (1 - Math.min(1, down * 1.6)), 394, 8, 'frame', { stroke: 'edge' }),
    punch(st[0] - 18, 24),
    punch(st[1] + pitch / 2, 26, 'tool2'),
    poly([P(st[2] + 8, yP - 44), P(st[2] + 38, yP - 44), P(st[2] + 38, yP - 9), P(st[2] + 8, yP)], 'tool', { stroke: 'edge' }),
    punch(st[3] - pitch / 2, 7, 'tool2'),
    poly([P(96, yS + 4), P(536, yS + 4), P(536, yS + 40), P(96, yS + 40)], 'die', { holes: [rect(st[0] - 31, yS + 4, 26, 36), rect(st[1] + pitch / 2 - 14, yS + 4, 28, 36), rect(st[2] + 7, yS + 4, 32, 14), rect(st[3] - pitch / 2 - 4, yS + 4, 8, 36)], stroke: 'edge', w: 1.1 }),
    box(8, yS, Math.max(0, front - 8), 4, 'work', { stroke: 'edge', w: 0.8 }),
  ];
  if (down > 0.5) elev.push(box(st[0] - 30, yS + 6 + 26 * (down - 0.5), 24, 4, 'work', { stroke: 'edge', w: 0.7 }));
  const plan: Shape[] = [
    box(-10, yT, front + 10, wS, 'work', { stroke: 'edge', w: 1 }),
    ...Array.from({ length: strokes }, (_, j) => j).flatMap((j) => (f.done(j, 3) ? [] : features(j))),
  ];
  for (let j = 0; j <= lastParted; j++) {
    const since = clamp((f.advance - (j + 3) * pitch) / pitch, 0, 2);
    const dx = 10 + 46 * since;
    if (f.partX(j) + dx < VW + 60) plan.push(box(f.partX(j) - pitch / 2 + dx, yT, pitch - 4, wS, 'fresh', { stroke: 'edge' }), ...features(j, dx));
  }
  for (const [s, name] of ['1 pierce', '2 notch', '3 lance', '4 part off'].entries()) {
    const x = st[s] + (s === 0 ? -18 : s === 1 ? pitch / 2 : s === 2 ? 23 : -pitch / 2);
    plan.push(line([P(x, yS + 44), P(x, yT - 4)], 'muted', 0.8, { dash: '9 3 2 3' }), txt(x + (s === 2 ? 12 : s === 3 ? -6 : 0), yT + wS + 17, name, s === 2 ? 'end' : s === 3 ? 'start' : 'middle'));
  }
  const pilot = [0, 1, 2, 3, 4, 5].filter((j) => f.done(j, 0)).length;
  return {
    shapes: [...plan, ...elev, vec(P(26, yMid), P(78, yMid), 'velocity'), dim(P(st[0] - 18, yT + wS + 26), P(st[1] - 18, yT + wS + 26), -8, 'pitch'), lead(P(170, yS - 12), P(52, 70), 'Stripper', 'middle'), lead(P(516, yS + 30), P(620, 150), 'Die block', 'middle'), lead(P(440, yP - 56), P(620, 60), 'Punch plate', 'middle')],
    view: 'Elevation of the die (top) and plan of the strip (bottom)',
    phase: f.down > 0.05 ? 'press stroke' : 'feed one pitch',
    stages: Array.from({ length: strokes }, (_, i) => [`Stroke ${i + 1}`, (i + 1) / strokes] as [string, number]),
    hud: [
      ['Finished parts', `${lastParted + 1}`],
      ['Stroke', `${f.punched} of ${strokes}, every station works in each stroke`],
      ['Output', 'one part per stroke once the strip is full'],
      ['Registration', `pilots enter the ${pilot > 0 ? 'pierced holes' : 'first hole'}`],
    ],
    probe: { front: f.advance, rigid: { pitch } },
  };
}

// ───────────────────────────── compound die ─────────────────────────────

function compoundDieScene(p: number): Scene {
  const x0 = 290;
  const yS = 168;
  const t = 12;
  const Ro = 92;
  const Ri = 26;
  const c = 1.6;
  const down = smooth(ramp(p, 0.04, 0.4));
  const up = smooth(ramp(p, 0.52, 0.8));
  const eject = smooth(ramp(p, 0.78, 0.88));
  const yU = yS - 34 + 34 * down + 22 * down - 70 * up; // face of the upper die and the piercing punch
  const strain = clamp((yU - yS) / (0.45 * t), 0, 1);
  const done = yU - yS >= 0.45 * t || p > 0.4;
  // the die pushes the strip down, the piercing punch pushes the slug down; the washer stays on the blanking punch
  const sY = Math.max(yS, yU);
  const deep = 22;
  const slugY = yS + (up > 0 ? deep : Math.max(0, yU - yS)) + 150 * ramp(p, 0.36, 0.62) ** 2;
  const blow = 330 * ramp(p, 0.88, 1) ** 1.5; // an air jet takes the finished washer away
  const washerY = up > 0 ? yU - deep + (deep + 5) * eject : yS;
  const knock = up > 0 ? washerY : Math.min(yU, yS);
  const shapes: Shape[] = [
    // lower die: blanking punch with the piercing hole, spring stripper
    poly([P(x0 - Ro + c, yS + t), P(x0 + Ro - c, yS + t), P(x0 + Ro - c, 262), P(x0 - Ro + c, 262)], 'tool', { holes: [[P(x0 - Ri - c, yS + t), P(x0 + Ri + c, yS + t), P(x0 + Ri + c + 5, 262), P(x0 - Ri - c - 5, 262)]], stroke: 'edge', w: 1.1 }),
    poly(rect(x0 - 180, 262, 360, 28), 'die', { holes: [rect(x0 - Ri - 8, 262, 2 * Ri + 16, 28)], stroke: 'edge' }),
    ...both((s) => [spring(x0 + s * 132, yS + t + 14 + (sY - yS), 262, 20, 5), box(x0 + s * 134 - 36, sY + t, 72, 14, 'frame', { stroke: 'edge' })]),
    // strip skeleton
    ...both((s) => [poly(rect(s > 0 ? x0 + Ro : x0 - 210, sY, 210 - Ro, t), 'work', { stroke: 'edge' })]),
  ];
  shapes.push(poly(rect(x0 - Ri, slugY, 2 * Ri, t), 'work', { stroke: 'edge' }));
  if (done) shapes.push(...both((s) => [poly(rect((s > 0 ? x0 + Ri : x0 - Ro) - blow, washerY, Ro - Ri, t), 'fresh', { stroke: 'edge' })]));
  else {
    // sheared bands grow from the cutting edges until the sheet breaks through
    shapes.push(poly(rect(x0 - Ro, yS, Ro - Ri, t), 'work', { stroke: 'edge' }), poly(rect(x0 + Ri, yS, Ro - Ri, t), 'work', { stroke: 'edge' }));
    if (strain > 0) shapes.push(...both((s) => [line([P(x0 + s * Ro, sY), P(x0 + s * (Ro - strain * 2.4), yS + t)], 'force', 1.2 * strain + 1), line([P(x0 + s * Ri, slugY), P(x0 + s * (Ri + strain * 1.6), yS + t)], 'force', 1.2 * strain + 1)]));
  }
  // upper die: blanking ring, piercing punch, knock-out
  shapes.push(
    ...both((s) => [poly([P(x0 + s * (Ro + 0.5), yU), P(x0 + s * 170, yU), P(x0 + s * 170, yU - 62), P(x0 + s * (Ro + 0.5), yU - 62)], s > 0 ? 'tool2' : 'tool', { stroke: 'edge', w: 1.1 }), box(s > 0 ? x0 + Ri + 2 : x0 - Ro + 2, knock - 16, Ro - Ri - 4, 16, 'frame', { stroke: 'edge' }), line([P(x0 + s * 58, knock - 16), P(x0 + s * 58, yU - 66)], 'edge', 3.4)]),
    box(x0 - Ri, yU - 62, 2 * Ri, 62, 'brass', { stroke: 'edge', w: 1.1 }),
    box(x0 - 180, yU - 88, 360, 26, 'die', { stroke: 'edge' }),
    box(x0 - 34, yU - 190, 68, 102, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(x0, 6), P(x0, 314)),
    ...(down > 0 && up === 0 ? [vec(P(x0 + 60, yU - 130), P(x0 + 60, yU - 94), 'force', undefined, 2.2)] : []),
    lead(P(x0 + 150, yU - 30), P(560, 70), 'Blanking die (outer edge)', 'start'),
    lead(P(x0 + Ri - 4, yU - 40), P(560, 102), 'Piercing punch (hole)', 'start'),
    lead(P(x0 + 70, knock - 8), P(560, 134), 'Knock-out', 'start'),
    lead(P(x0 + 70, 222), P(560, 222), 'Blanking punch, also the piercing die', 'start'),
    lead(P(x0 + 134, 246), P(560, 254), 'Spring stripper', 'start'),
  );
  return {
    shapes,
    view: 'Axial section, inverted compound die',
    phase: !done ? (down < 0.4 ? 'ram descends' : 'both edges shear at the same moment') : up < 1 && eject <= 0 ? 'washer carried up in the die' : eject < 1 ? 'knock-out ejects the washer' : 'air jet takes the washer away',
    stages: [
      ['Descend', 0.24],
      ['Blank + pierce', 0.5],
      ['Return', 0.78],
      ['Knock out', 1],
    ],
    hud: [
      ['Operations', 'outer blanking and inner piercing in one stroke'],
      ['Concentricity', 'fixed by the die set, independent of strip feed'],
      ['Shear length', 'L = π(D_o + D_i), so the force adds up'],
    ],
    probe: { rigid: { punch: Ro } },
  };
}

// ───────────────────────────── transfer die ─────────────────────────────

function transferDieScene(p: number): Scene {
  const n = 3;
  const { u } = F.cyc(p, n);
  const press = Math.sin(Math.PI * clamp(u / 0.56, 0, 1));
  const move = smooth(ramp(u, 0.6, 1));
  const X = [120, 290, 460, 630];
  const yD = 196;
  const t = 5;
  // volume/area constant: D0² = d1² + 4 d1 h1 = d2² + 4 d2 h2
  const D0 = 128;
  const d1 = 74;
  const h1 = (D0 * D0 - d1 * d1) / (4 * d1);
  const d2 = 50;
  const h2 = (D0 * D0 - d2 * d2) / (4 * d2);
  const cup = (x: number, y: number, d: number, h: number, flange: number, hole = 0): Shape[] => {
    const R = d / 2;
    const half = (s: 1 | -1): Pt[] => [P(x + s * hole, y + h), P(x + s * (R - 5), y + h), P(x + s * R, y + h - 5), P(x + s * R, y + (flange > R ? 4 : 0)), ...(flange > R ? [P(x + s * (R + 4), y), P(x + s * flange, y)] : [])];
    if (hole > 0) return both((s) => [sheetBody(half(s), t, 'fresh')]);
    return [sheetBody([...half(-1).slice(1).reverse(), ...half(1).slice(1)], t, 'fresh')];
  };
  const stage = (k: number, x: number, y: number, q: number): Shape[] => {
    // k = station where the part is being worked, q = progress of that operation
    if (k === 0) {
      const h = h1 * q;
      const fl = Math.sqrt(Math.max((d1 / 2) ** 2, (D0 * D0) / 4 - d1 * h));
      return q < 0.02 ? [box(x - D0 / 2, y - t / 2, D0, t, 'work', { stroke: 'edge' })] : cup(x, y, d1, h, fl);
    }
    if (k === 1) {
      const d = lerp(d1, d2, smooth(q));
      return cup(x, y, d, (D0 * D0 - d * d) / (4 * d), 0);
    }
    if (k === 2) return cup(x, y, d2, h2, 0, q > 0.5 ? 12 : 0);
    return cup(x, y, d2, h2, 0, 12);
  };
  const q = u < 0.28 ? smooth(u / 0.28) : 1;
  const shapes: Shape[] = [box(40, 290, 680, 16, 'steel', { stroke: 'edge' })];
  const Ds = [d1, d2, d2];
  const Hs = [h1, h2, h2];
  // dies
  for (let k = 0; k < 3; k++) {
    const R = Ds[k] / 2 + t / 2 + 1;
    shapes.push(...both((s) => [poly([P(X[k] + s * R, yD + t / 2 + 4), P(X[k] + s * (R + 5), yD + t / 2), P(X[k] + s * 76, yD + t / 2), P(X[k] + s * 76, 290), P(X[k] + s * R, 290)], s > 0 ? 'die' : 'die2', { stroke: 'edge' })]));
    if (k === 2) shapes.push(...both((s) => [box(s > 0 ? X[k] + 13 : X[k] - R, yD + Hs[k] + t / 2 + 1, R - 13, Math.max(2, 290 - yD - Hs[k] - t / 2 - 1), 'tool', { stroke: 'edge' })]));
  }
  // parts: one in every station
  for (let k = 0; k < 4; k++) {
    const working = k < 3 ? stage(k, X[k], yD, q) : stage(3, X[3], yD - 0, 1);
    if (move <= 0) {
      shapes.push(...(k === 3 ? [place(working, 0, 84 - h2)] : working));
    } else if (k < 3) {
      const lift = Math.sin(Math.PI * Math.min(1, move)) * 10 + (move < 1 ? 58 * (1 - Math.abs(2 * clamp(move, 0, 1) - 1) ** 3) : 0);
      const after = stage(k, X[k], yD, 1);
      const dyEnd = k === 2 ? 84 - h2 : 0;
      shapes.push(place(after, (X[k + 1] - X[k]) * move, -lift + dyEnd * smooth(move)));
    }
  }
  if (move > 0.55) shapes.push(place(stage(0, X[0], yD, 0), -150 * (1 - ramp(move, 0.55, 1)), 0));
  // punches on a common slide
  const yB = yD - 92;
  for (let k = 0; k < 3; k++) {
    const R = Ds[k] / 2 - t / 2 - 1;
    const depth = press * (92 + Hs[k] - t / 2);
    const y = yB + depth;
    if (k === 2) shapes.push(box(X[k] - 11, y - 20 - 150, 22, 172, 'brass', { stroke: 'edge' }), box(X[k] - R, y - 170 - 6, 2 * R, 120, 'tool', { stroke: 'edge' }));
    else shapes.push(poly([P(X[k] - R, y - 170), P(X[k] + R, y - 170), P(X[k] + R, y - 5), P(X[k] + R - 5, y), P(X[k] - R + 5, y), P(X[k] - R, y - 5)], k % 2 ? 'tool2' : 'tool', { stroke: 'edge', w: 1.1 }));
  }
  shapes.push(box(50, 14 + press * 60, 500, 22, 'steel', { stroke: 'edge' }));
  // transfer rails with fingers
  const xr = move > 0 ? 170 * move : 0;
  const yr = yD - 12 - (move > 0 ? 60 * (1 - Math.abs(2 * move - 1) ** 3) : 0);
  if (u >= 0.5) for (let k = 0; k < 3; k++) shapes.push(...both((s) => [box(X[k] + xr + s * (k === 0 ? 46 : 36) - 8, yr, 16, 8, 'brass', { stroke: 'edge' })]));
  shapes.push(...['1  Draw', '2  Redraw', '3  Pierce', 'Finished'].map((s, k) => txt(X[k], 316, s, 'middle')));
  return {
    shapes,
    view: 'Sections at the press stations',
    phase: move > 0 ? 'transfer fingers move all parts one station' : 'all stations work in the same stroke',
    stages: Array.from({ length: n }, (_, k) => [[`Stroke ${k + 1}`, (k + 0.6) / n] as [string, number], ['Transfer', (k + 1) / n] as [string, number]]).flat(),
    hud: [
      ['Draw ratio', `D₀/d₁ = ${r3(D0 / d1)}, then d₁/d₂ = ${r3(d1 / d2)}`],
      ['Cup height', `h₁ = (D₀² − d₁²)/4d₁, h₂/h₁ = ${r3(h2 / h1)}`],
      ['Versus progressive', 'parts are loose, so deep and large shapes are possible'],
    ],
    probe: { rigid: { pitch: 170 } },
  };
}

// ───────────────────────────── fine blanking ─────────────────────────────

/** Sheared edge zones drawn on a vertical edge at x: rollover, burnish, fracture, burr. */
function edgeProfile(x: number, y: number, t: number, s: 1 | -1, fine: boolean): Pt[] {
  return fine
    ? [P(x - s * 1.6, y), P(x, y + 2), P(x, y + t)]
    : [P(x - s * 7, y), P(x - s * 2, y + t * 0.05), P(x, y + t * 0.12), P(x, y + t * 0.42), P(x - s * 2.6, y + t * 0.6), P(x - s * 4.2, y + t * 0.8), P(x - s * 5, y + t), P(x - s * 5.6, y + t + 4), P(x - s * 7, y + t)];
}

function fineBlankingScene(p: number): Scene {
  const { fineTl } = F;
  const at = fineTl.at(p);
  const t = 18;
  const yS = 130;
  const half = 84;
  const c = 0.9;
  const x0 = 270;
  const eC = fineTl.e(p, 'clamp');
  const hb = yS - 22 * (1 - eC);
  const vr = 7 * eC;
  const dyCut = (t + 5) * fineTl.u(p, 'blank');
  const eject = fineTl.e(p, 'eject');
  const dy = dyCut * (1 - eject) - 4 * eject;
  const yPunch = at.name === 'eject' ? yS + dy - 40 * eject : at.name === 'clamp' || at.name === 'support' ? yS - 26 * (1 - eC) : yS + dy;
  const cpTop = yS + t + dy + 22 * (1 - fineTl.e(p, 'support'));
  const shapes: Shape[] = [];
  for (const s of [-1, 1] as const) {
    const X = (d: number) => x0 + s * d;
    const xv = half + 24;
    shapes.push(
      poly([P(X(230), yS + t), P(X(half + c), yS + t), P(X(half + c), 296), P(X(230), 296)], s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 }),
      poly([P(X(230), yS), P(X(xv + 7), yS), P(X(xv), yS + vr), P(X(xv - 7), yS), P(X(half + c), yS), P(X(half + c), yS + t), P(X(230), yS + t)], 'work', { stroke: 'edge' }),
      poly([P(X(half + c + 1), hb - 40), P(X(230), hb - 40), P(X(230), hb), P(X(xv + 7), hb), P(X(xv), hb + 7), P(X(xv - 7), hb), P(X(half + c + 1), hb)], s > 0 ? 'tool2' : 'tool', { stroke: 'edge', w: 1.1 }),
      ...(eC > 0.6 && eject === 0 ? [vec(P(X(170), hb - 68), P(X(170), hb - 43), 'force')] : []),
    );
  }
  shapes.push(
    box(x0 - half, yS + dy, 2 * half, t, 'work', { stroke: 'edge' }),
    box(x0 - half + 1, cpTop, 2 * half - 2, 320 - cpTop, 'steel', { stroke: 'edge' }),
    box(x0 - half, yPunch - 180, 2 * half, 180, 'tool', { stroke: 'edge', w: 1.1 }),
    ...(dyCut > 0.5 ? both((s) => [line([P(x0 + s * half, yS + dy), P(x0 + s * half, yS + dy + Math.min(t, dyCut))], 'velocity', 2)]) : []),
    ...(fineTl.u(p, 'support') > 0.5 && eject === 0 ? [vec(P(x0, 312), P(x0, 280), 'force', undefined, 2.2)] : []),
    ...(at.name === 'blank' ? [vec(P(x0, 20), P(x0, 50), 'force', undefined, 2.4)] : []),
    lead(P(x0 + half + 24, yS + 1), P(x0 + 214, 40), 'V-ring (stinger)', 'middle'),
    lead(P(x0 - 40, 284), P(60, 310), 'Counter-punch', 'middle'),
  );
  // comparison of the sheared edges
  const ex = 604;
  const T = 74;
  const edge = (y: number, fine: boolean, name: string): Shape[] => {
    const pr = edgeProfile(ex + 40, y, T, 1, fine);
    return [
      poly([P(ex - 50, y), ...pr, P(ex - 50, y + T)], 'fresh', { stroke: 'edge', w: 1.2 }),
      txt(ex + 52, y - 10, name, 'middle', 'title'),
      ...(fine
        ? [lead(P(ex + 40, y + 36), P(ex + 62, y + 40), 'burnish 100 %', 'start')]
        : [lead(P(ex + 36, y + 3), P(ex + 64, y + 6), 'rollover', 'start'), lead(P(ex + 40, y + 20), P(ex + 64, y + 24), 'burnish', 'start'), lead(P(ex + 37, y + 52), P(ex + 64, y + 52), 'fracture', 'start'), lead(P(ex + 34, y + T + 3), P(ex + 64, y + T + 4), 'burr', 'start')]),
    ];
  };
  shapes.push(...edge(60, false, 'Conventional'), ...edge(192, true, 'Fine blanked'));
  return {
    shapes,
    view: 'Axial section, triple-action press',
    phase: at.name === 'clamp' ? 'V-ring indents and clamps the sheet' : at.name === 'support' ? 'counter-punch supports the blank' : at.name === 'blank' ? 'plastic shear under compression, no cracks' : 'blank ejected, strip stripped',
    stages: [
      ['Clamp', 0.15],
      ['Support', 0.25],
      ['Shear', 0.7],
      ['Eject', 1],
    ],
    hud: [
      ['Clearance', '≈ 1 % of t (conventional 5–10 %)'],
      ['Penetration', `${Math.round(clamp(dyCut / t, 0, 1) * 100)} % of t`],
      ['Edge', 'burnished over the whole thickness, square, tight tolerance'],
    ],
    probe: { rigid: { punch: 2 * half }, gaps: {} },
  };
}

// ───────────────────────────── shaving ─────────────────────────────

function shavingScene(p: number): Scene {
  const t = 64;
  const yD = 168; // die top
  const xd = 330; // die opening edge (right side of the part)
  const allow = 13;
  const z = smooth(ramp(p, 0.12, 0.8)) * (t + 16);
  const app = 1 - smooth(ramp(p, 0, 0.12)) + 1.6 * smooth(ramp(p, 0.84, 1)); // punch comes down, and goes up again
  const yT = yD - t - 2 + z; // part top
  const prof = edgeProfile(xd + allow, yT, t, 1, false);
  const cutY = clamp(yD, yT, yT + t);
  // part outline: rough edge above the die edge, shaved edge below it
  const roughUp = prof.filter((q) => q.y < cutY);
  const part = [P(60, yT), ...(z > 2 ? [...roughUp, P(xd + allow - 3, cutY), P(xd, cutY), P(xd, yT + t)] : prof), P(60, yT + t)];
  const L = Math.max(0, yT + t - yD);
  const chip: Pt[] = [];
  const turns = L / 78;
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.max(0.02, turns) * TAU;
    const r = 15 - 5 * (i / 60) * Math.min(1.4, turns);
    chip.push(P(xd + 22 + 1 * a - r * Math.cos(a) + 0, yD - 7 - r * Math.sin(a) - 0));
  }
  const shapes: Shape[] = [
    poly([P(xd + 0.5, yD), P(xd + 190, yD), P(xd + 190, 300), P(xd + 5, 300), P(xd + 0.5, yD + 26)], 'tool', { stroke: 'edge', w: 1.2 }),
    poly(part, 'work', { stroke: 'edge', w: 1.2 }),
    ...(L > 2 ? [line([P(xd, yD), P(xd, yT + t)], 'velocity', 2.2), line(chip, 'edge', 8.4, { cap: 'round' }), line(chip, 'chip', 6.6, { cap: 'round' })] : []),
    box(60, yT - 110 - app * 40, xd - 60 - 3, 110, 'tool2', { stroke: 'edge', w: 1.1 }),
    box(120, yT - 190 - app * 40, 130, 80, 'steel', { stroke: 'edge' }),
    ...(z > 0 && p < 0.8 ? [vec(P(186, yT - 60), P(186, yT - 16), 'force', undefined, 2.4)] : []),
    dim(P(xd, yD - t - 44), P(xd + allow, yD - t - 44), 8, ''),
    txt(xd + allow + 22, yD - t - 48, 'allowance', 'start'),
    lead(P(xd + 2, yD + 2), P(xd + 130, 144), 'Cutting edge of the shaving die', 'middle'),
    lead(P(xd - 1, Math.min(290, yT + t - 8)), P(250, 302), 'Shaved, square edge', 'middle'),
  ];
  // before / after
  const ex = 616;
  shapes.push(
    poly([P(ex - 50, 60), ...edgeProfile(ex + 30, 60, 70, 1, false), P(ex - 50, 130)], 'work', { stroke: 'edge' }),
    txt(ex, 50, 'As blanked', 'middle'),
    poly([P(ex - 50, 206), P(ex + 18, 206), P(ex + 18, 276), P(ex - 50, 276)], 'fresh', { stroke: 'edge' }),
    line([P(ex + 18, 206), P(ex + 18, 276)], 'velocity', 2),
    txt(ex, 196, 'After shaving', 'middle'),
    lead(P(ex + 26, 112), P(ex + 52, 112), 'fracture + burr', 'start'),
    vec(P(ex, 142), P(ex, 174), 'ink'),
  );
  return {
    shapes,
    view: 'Section at one edge of the part (enlarged)',
    phase: z <= 0 ? 'blank placed on the shaving die' : p < 0.8 ? 'die edge peels off the rough layer' : 'punch goes up, the edge is finished',
    stages: [
      ['Load', 0.12],
      ['Shave', 0.8],
      ['Done', 1],
    ],
    hud: [
      ['Allowance', 'a few % of t, removed as a thin chip'],
      ['Edge shaved', `${Math.round(clamp(L / t, 0, 1) * 100)} %`],
      ['Result', 'removes the fracture zone and the burr of the blanked edge'],
    ],
    probe: { front: L, rigid: { die: 190 } },
  };
}

// ───────────────────────────── slitting ─────────────────────────────

function slittingScene(p: number): Scene {
  const { w, xK, travelMax } = F.SLIT;
  const yT = 34;
  const travel = clamp(p, 0, 1) * travelMax;
  const head = 250 + travel;
  const r = 35;
  const knives = [1, 2, 3].map((k) => yT + (k * w) / 4);
  const xe = 620;
  const shapes: Shape[] = [box(-10, yT, Math.min(head, xK) + 10, w, 'work', { stroke: 'edge' })];
  if (head > xK)
    for (let s = 0; s < 4; s++) {
      const y0 = yT + (s * w) / 4;
      const sp = (k: number) => (Math.min(k, xe) - xK) * 0.03 * (s - 1.5);
      const h = Math.min(head, xe);
      shapes.push(poly([P(xK, y0 + 0.8), P(h, y0 + 0.8 + sp(h)), P(h, y0 + w / 4 - 0.8 + sp(h)), P(xK, y0 + w / 4 - 0.8)], 'fresh', { stroke: 'edge', w: 0.9 }));
    }
  for (let k = -20; k < 30; k++) {
    const x = k * 36 + (travel % 36);
    if (x > 2 && x < Math.min(head, xK) - 1) shapes.push(line([P(x, yT + 1), P(x, yT + w - 1)], 'shade', 0.7, { op: 0.45 }));
  }
  // arbor with knives and spacers, plan view
  shapes.push(box(xK - 6, yT - 22, 12, w + 44, 'steel', { cyl: 'y', stroke: 'edge' }));
  for (const [i, y] of knives.entries()) shapes.push(box(xK - r * 0.82, y - (i % 2 ? 0 : 4), r * 1.64, 4, 'tool', { stroke: 'edge' }));
  for (const [a, b] of [[yT - 14, knives[0] - 5], [knives[0] + 5, knives[1] - 5], [knives[1] + 5, knives[2] - 5], [knives[2] + 5, yT + w + 14]]) shapes.push(box(xK - 11, a, 22, b - a, 'rubber', { stroke: 'edge', w: 0.8 }));
  // the recoiler waits for the strips; the coils grow by the length wound up
  {
    const rc = Math.sqrt(14 ** 2 + (Math.max(0, head - xe) * 5) / Math.PI);
    shapes.push(box(xe - 8, yT - 20, 16, w + 40, 'steel', { cyl: 'y', stroke: 'edge' }), box(xe - rc, yT - 6, 2 * rc, w + 12, head > xe ? 'fresh' : 'steel', { cyl: 'y', stroke: 'edge' }), lead(P(xe + 8, yT + 20), P(xe + 48, yT + 4), 'Recoiler', 'start'), ...[1, 2, 3].map((k) => line([P(xe - rc, yT - 6 + (k * (w + 12)) / 4), P(xe + rc, yT - 6 + (k * (w + 12)) / 4)], 'edge', 1.4)));
  }
  // side view: knives overlap, strip speed = rim speed
  const yc = 238;
  const t = 8;
  const a = travel / r;
  const ov = 4;
  shapes.push(
    box(30, yc - t / 2, Math.min(head, 560) - 30, t, 'work', { stroke: 'edge', w: 0.9 }),
    ...roll(P(xK, yc - r + ov - 0), r, -a / DEG, { neck: 12 }),
    ...roll(P(xK, yc + r - ov), r, a / DEG, { neck: 12 }),
    ...rotArrow(P(xK, yc - r + ov), r + 9, -0.8, -1.7),
    vec(P(70, yc + 26), P(116, yc + 26), 'velocity'),
    txt(90, yc + 42, 'v_strip = ωR', 'middle', 'note'),
  );
  // section through a knife pair
  shapes.push(
    ...inset(584, 176, 162, 130, 'Knife pair (front view)', [
      box(584, 240, 81, 12, 'work', { stroke: 'edge' }),
      box(667, 244, 81, 12, 'fresh', { stroke: 'edge' }),
      box(642, 197, 24, 47, 'tool', { stroke: 'edge' }),
      box(667, 252, 24, 47, 'tool2', { stroke: 'edge' }),
      box(667, 212, 70, 31, 'rubber', { stroke: 'edge' }),
      box(596, 253, 69, 31, 'rubber', { stroke: 'edge' }),
    ]),
  );
  return {
    shapes,
    view: 'Plan (top) and side view (bottom)',
    phase: head > xK ? 'slitting' : 'strip feeds into the knives',
    stages: [
      ['Thread', (xK - 250) / travelMax],
      ['Slit and rewind', 1],
    ],
    hud: [
      ['Strips', '3 knife pairs give 4 strips'],
      ['Horizontal clearance', '≈ 5–10 % of t per pair'],
      ['Knives', 'driven at strip speed or pulled through by the recoiler'],
    ],
    probe: { front: head, rigid: { knife: r } },
  };
}

// ───────────────────────────── four-slide ─────────────────────────────

function fourSlideScene(p: number): Scene {
  const { half, yB, yF, tp } = F.FOUR;
  const f = F.fourSlideFrame(p);
  const notch = half + tp + 1;
  const n = f.at.name;
  const g: Shape[] = [
    box(cx - half, yB, 2 * half, yF - yB, 'die', { stroke: 'edge', w: 1.2 }),
    sheetBody(f.strip, tp, 'work'),
    poly([P(cx - 110, f.ySlide), P(cx - notch, f.ySlide), P(cx - notch, f.notchFloor), P(cx + notch, f.notchFloor), P(cx + notch, f.ySlide), P(cx + 110, f.ySlide), P(cx + 110, f.notchFloor + 34), P(cx - 110, f.notchFloor + 34)], 'tool', { stroke: 'edge', w: 1.1 }),
    box(cx - 22, f.notchFloor + 34, 44, 70, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(f.xL - 120, yB - tp - 30, 120, 30, 'tool2', { stroke: 'edge', w: 1.1 }),
    box(f.xR, yB - tp - 30, 120, 30, 'tool2', { stroke: 'edge', w: 1.1 }),
    ...(n === 'front' ? [vec(P(cx + 64, f.notchFloor + 70), P(cx + 64, f.notchFloor + 40), 'velocity')] : []),
    ...(n === 'left' ? [vec(P(f.xL - 96, yB - tp - 42), P(f.xL - 50, yB - tp - 42), 'velocity')] : []),
    ...(n === 'right' ? [vec(P(f.xR + 96, yB - tp - 42), P(f.xR + 50, yB - tp - 42), 'velocity')] : []),
    txt(cx, (yB + yF) / 2 + 4, 'centre post', 'middle'),
    lead(P(f.xL - 90, yB - tp - 10), P(70, 92), 'Left slide', 'middle'),
    lead(P(f.xR + 90, yB - tp - 10), P(650, 92), 'Right slide', 'middle'),
    lead(P(cx - 90, f.ySlide + 26), P(140, 190), 'Front slide', 'middle'),
  ];
  // cam timing
  const names = ['front', 'left', 'right'] as const;
  const gx = 590;
  const tm: Shape[] = names.flatMap((k, i) => {
    const y = 214 + i * 24;
    const pts = Array.from({ length: 51 }, (_, j) => P(gx + (130 * j) / 50, y - 14 * F.fourTl.u(j / 50, k) * (1 - F.fourTl.e(j / 50, 'retract'))));
    return [line(pts, 'velocity', 1.4), txt(gx - 6, y, k, 'end', 'note')];
  });
  return {
    shapes: [place(g, 20, 26, 1.0), ...tm, line([P(gx + 130 * p, 190), P(gx + 130 * p, 268)], 'force', 1), txt(gx + 65, 284, 'cam timing', 'middle', 'note')],
    view: 'Plan view of the slides',
    phase: n === 'feed' ? 'strip fed in front of the post' : n === 'front' ? 'front slide wipes both legs' : n === 'left' ? 'left slide folds the left end' : n === 'right' ? 'right slide closes the part' : 'slides retract',
    stages: [
      ['Feed', 0.12],
      ['Front slide', 0.45],
      ['Left', 0.63],
      ['Right', 0.81],
      ['Retract', 1],
    ],
    hud: [
      ['Leg bend', deg(f.th1)],
      ['End folds', `${deg(f.th2L)} / ${deg(f.th2R)}`],
      ['Strip length', 'constant on the neutral axis'],
      ['Drive', 'four cam-operated slides at 90° to each other'],
    ],
    probe: { rigid: { post: 2 * half } },
  };
}

// ───────────────────────────── flanging ─────────────────────────────

function flangingScene(p: number): Scene {
  const { R1, R2, h } = F.FLANGE;
  const phi = (Math.PI / 2) * EASE.inOut(clamp((p - 0.08) / 0.84, 0, 1));
  const shapes: Shape[] = [];
  const C1 = P(190, 258);
  const a0 = -150 * DEG;
  const a1 = -30 * DEG;
  const eS = F.flangeEdgeStrain(R1, h, phi, true);
  const eT = F.flangeEdgeStrain(R2, h, phi, false);
  const pct = (e: number) => (Math.round(e * 1000) / 10 || 0).toFixed(1).replace('-', '−');
  const amp = 24 * Math.sqrt(Math.max(0, -eS));
  const outer = Array.from({ length: 181 }, (_, i) => {
    const a = lerp(a0, a1, i / 180);
    const r = R1 + h * Math.cos(phi) + amp * Math.sin(i * 0.63) * 0.32;
    return P(C1.x + r * Math.cos(a), C1.y + r * Math.sin(a));
  });
  const shadeC = (e: number) => (e < 0 ? `rgb(${Math.round(205 + e * 600)} ${Math.round(213 + e * 320)} 226)` : `rgb(${Math.round(205 + 25 * Math.min(1, e / 0.12))} ${Math.round(213 - e * 420)} ${Math.round(226 - e * 700)})`) as `rgb${string}`;
  shapes.push(
    poly([C1, ...arcPts(C1.x, C1.y, R1, a0, a1, 40)], 'work', { stroke: 'edge', w: 1.1 }),
    poly([...arcPts(C1.x, C1.y, R1, a0, a1, 40), ...[...outer].reverse()], { g: 'rad', c: C1, r: R1 + h, stops: [[R1 / (R1 + h), shadeC(0)], [1, shadeC(eS * 3)]] }, { stroke: 'edge', w: 1.1 }),
  );
  const C2 = P(560, -24);
  const b0 = 38 * DEG;
  const b1 = 142 * DEG;
  const ri = R2 - h * Math.cos(phi);
  shapes.push(
    poly([...arcPts(C2.x, C2.y, R2, b0, b1, 40), ...arcPts(C2.x, C2.y, R2 + 78, b1, b0, 40)], 'work', { stroke: 'edge', w: 1.1 }),
    poly([...arcPts(C2.x, C2.y, R2, b0, b1, 40), ...arcPts(C2.x, C2.y, ri, b1, b0, 40)], { g: 'rad', c: C2, r: R2, stops: [[Math.max(0, ri / R2 - 0.01), shadeC(eT * 1.4)], [1, shadeC(0)]] }, { stroke: 'edge', w: 1.1 }),
  );
  if (eT > 0.2)
    for (let k = 1; k < 6; k++) {
      const a = lerp(b0, b1, k / 6);
      const d = 12 * clamp((eT - 0.2) / 0.25, 0, 1);
      shapes.push(poly([P(C2.x + ri * Math.cos(a - 0.012), C2.y + ri * Math.sin(a - 0.012)), P(C2.x + (ri + d) * Math.cos(a), C2.y + (ri + d) * Math.sin(a)), P(C2.x + ri * Math.cos(a + 0.012), C2.y + ri * Math.sin(a + 0.012))], 'force'));
    }
  // hoop stress arrows along the free edge
  const hoop = (c: Pt, r: number, a: number, s: 1 | -1): Shape[] => {
    const q = P(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
    const t = P(-Math.sin(a), Math.cos(a));
    return s < 0 ? [vec(P(q.x - t.x * 34, q.y - t.y * 34), P(q.x - t.x * 6, q.y - t.y * 6), 'velocity'), vec(P(q.x + t.x * 34, q.y + t.y * 34), P(q.x + t.x * 6, q.y + t.y * 6), 'velocity')] : [vec(P(q.x + t.x * 4, q.y + t.y * 4), P(q.x + t.x * 32, q.y + t.y * 32), 'force'), vec(P(q.x - t.x * 4, q.y - t.y * 4), P(q.x - t.x * 32, q.y - t.y * 32), 'force')];
  };
  if (phi > 0.1) shapes.push(...hoop(C1, R1 + h * Math.cos(phi) + 12, -Math.PI / 2, -1), ...hoop(C2, ri - 12, Math.PI / 2, 1));
  // radial sections
  const sec = (x: number, y: number, s: 1 | -1): Shape[] => [sheetBody([P(x - s * 52, y), P(x - s * 5, y), P(x, y - 0), ...(phi > 0.02 ? [P(x + s * 5 * Math.cos(phi / 2), y - 5 * Math.sin(phi / 2))] : []), P(x + s * (5 * Math.cos(phi / 2) + (h - 5) * Math.cos(phi)), y - 5 * Math.sin(phi / 2) - (h - 5) * Math.sin(phi))], 6, 'work')];
  shapes.push(...sec(82, 76, 1), txt(70, 100, 'radial section', 'middle', 'note'), ...sec(700, 250, -1), txt(712, 274, 'radial section', 'middle', 'note'), txt(190, 286, `Shrink flange: edge strain ${pct(eS)} %`, 'middle'), txt(190, 301, 'compression, may wrinkle', 'middle', 'note'), txt(560, 286, `Stretch flange: edge strain ${eT > 5e-4 ? '+' : ''}${pct(eT)} %`, 'middle'), txt(560, 301, 'tension, may split', 'middle', 'note'));
  return {
    shapes,
    view: 'Plan views: convex edge (left), concave edge (right)',
    phase: phi < 1e-6 ? 'flat blank' : phi < 1.55 ? 'flange turned up' : 'finished flange',
    stages: [
      ['Flat', 0.08],
      ['Flanging', 0.92],
      ['Done', 1],
    ],
    hud: [
      ['Flange angle', deg(phi)],
      ['Edge strain', 'e = (R_edge,final − R_edge,0)/R_edge,0'],
      ['Straight edge', 'no hoop strain: ordinary bending'],
    ],
    probe: { rigid: { bendLine: R1 } },
  };
}

// ───────────────────────────── roll forming ─────────────────────────────

function rollFormingScene(p: number): Scene {
  const { stands, tp } = F.ROLLF;
  const X = stands.map((x) => x * 1.08 - 6);
  const r = 34;
  const yW = 104;
  const hF = 34;
  const travel = clamp(p, 0, 1) * 720;
  const head = 60 + travel;
  const ang = (k: number) => (90 * (k + 1)) / X.length;
  const flangeAt = (x: number) => {
    for (let k = 0; k < X.length; k++) {
      const xa = k === 0 ? X[0] - 60 : X[k - 1];
      if (x <= X[k]) return hF * Math.sin(lerp(k === 0 ? 0 : ang(k - 1), ang(k), smooth(clamp((x - xa) / (X[k] - xa), 0, 1))) * DEG);
    }
    return hF;
  };
  const xe = Math.min(head, VW);
  const xs = Array.from({ length: 121 }, (_, i) => lerp(0, xe, i / 120));
  const shapes: Shape[] = [
    ...X.flatMap((x) => roll(P(x, yW - tp / 2 - r), r, -travel / r / DEG, { neck: 9 })),
    poly([...xs.map((x) => P(x, yW - tp / 2 - flangeAt(x))), P(xe, yW + tp / 2), P(0, yW + tp / 2)], 'work', { stroke: 'edge', w: 1, op: 0.94 }),
    line(xs.map((x) => P(x, yW - tp / 2)), 'edge', 0.8),
    ...Array.from({ length: 32 }, (_, k) => (k - 2) * 30 + (travel % 30)).filter((x) => x > 2 && x < xe - 2).map((x) => line([P(x, yW - tp / 2 - flangeAt(x) + 1), P(x, yW + tp / 2)], 'shade', 0.7, { op: 0.5 })),
    ...X.flatMap((x) => roll(P(x, yW + tp / 2 + r), r, travel / r / DEG, { neck: 9 })),
    vec(P(16, yW + 34), P(56, yW + 34), 'velocity'),
  ];
  // forming rolls in section with the strip between them
  const web = 22;
  const fl = 26;
  X.forEach((x, k) => {
    const th = ang(k) * DEG;
    const y0 = 248;
    const t = 5;
    const path = (o: number): Pt[] => offsetPath([P(x - web - fl * Math.cos(th), y0 - fl * Math.sin(th)), P(x - web, y0), P(x + web, y0), P(x + web + fl * Math.cos(th), y0 - fl * Math.sin(th))], o);
    const inn = path(t / 2 + 0.6);
    const out = path(-t / 2 - 0.6);
    const reached = head >= x;
    shapes.push(
      poly([...inn, P(Math.max(inn[3].x, x + 8), y0 - 40), P(Math.min(inn[0].x, x - 8), y0 - 40)], 'tool', { stroke: 'edge' }),
      box(x - 8, y0 - 58, 16, 18, 'steel', { cyl: 'x', stroke: 'edge' }),
      poly([P(x - web - fl - 10, out[0].y), ...out, P(x + web + fl + 10, out[3].y), P(x + web + fl + 10, y0 + 22), P(x - web - fl - 10, y0 + 22)], 'die', { stroke: 'edge' }),
      box(x - 8, y0 + 22, 16, 14, 'steel', { cyl: 'x', stroke: 'edge' }),
      ...(reached ? [sheetBody(path(0), t, 'fresh')] : []),
      txt(x, 304, `${Math.round(ang(k))}°`, 'middle', 'note'),
      line([P(x, yW + tp / 2 + 2 * r + 4), P(x, y0 - 62)], 'muted', 0.8, { dash: '8 3 2 3' }),
    );
  });
  return {
    shapes,
    view: 'Side view (top) and roll sections (bottom)',
    phase: head < X[X.length - 1] ? 'strip threads through the stands' : 'continuous forming',
    stages: [
      ['Thread the stands', (X[X.length - 1] - 60) / 720],
      ['Continuous channel', 1],
    ],
    hud: [
      ['Bend per stand', '18°, small steps avoid edge stretching and bow'],
      ['Strip speed', 'v = ωR at every stand, no slip'],
      ['Thickness', 'stays t₀: it is bending, not rolling'],
      ['Products', 'channels, gutters, panels, tubes before welding'],
    ],
    probe: { front: head, gaps: { rolls: 0 }, rigid: { roll: r } },
  };
}

// ───────────────────────────── rotary-draw tube bending ─────────────────────────────

function tubeBendingScene(p: number): Scene {
  const { C, Rc, d } = F.TUBE;
  const f = F.tubeBendFrame(p);
  const T0 = P(C.x, C.y - Rc);
  const tw = 4;
  const wall = (o0: number, o1: number) => poly([...offsetPath(f.centre, o0), ...offsetPath(f.centre, o1).reverse()], 'work', { stroke: 'edge', w: 1 });
  const b = -f.b / DEG;
  const clampIn = rotate([P(C.x, C.y - Rc + d / 2), P(C.x - 60, C.y - Rc + d / 2), P(C.x - 60, C.y - Rc + 34), P(C.x, C.y - Rc + 34)], C, -f.b);
  const clampOut = rotate(rect(C.x - 58, C.y - Rc - d / 2 - 26, 56, 26), C, -f.b);
  const balls = [0, 1, 2].map((i) => {
    const a = -Math.PI / 2 - i * 0.2;
    return i === 0 ? P(T0.x - 4, T0.y) : P(C.x + Rc * Math.cos(a), C.y + Rc * Math.sin(a));
  });
  const g: Shape[] = [
    circ(C, Rc - d / 2, 'steel', { stroke: 'edge', w: 1.2, ball: true }),
    circ(C, 16, 'frame', { stroke: 'edge' }),
    line([P(C.x + 20 * Math.cos(-f.b), C.y + 20 * Math.sin(-f.b)), P(C.x + (Rc - d / 2 - 8) * Math.cos(-f.b), C.y + (Rc - d / 2 - 8) * Math.sin(-f.b))], 'accent', 2.4, { cap: 'round' }),
    poly(clampIn, 'die', { stroke: 'edge', at: C, rot: b }),
    poly([...offsetPath(f.centre, d / 2), ...offsetPath(f.centre, -d / 2).reverse()], 'bg'),
    // mandrel with flexible balls inside the tube
    box(T0.x + 6, T0.y - d / 2 + tw + 0.5, 380, d - 2 * tw - 1, 'brass', { stroke: 'edge' }),
    ...balls.map((q) => circ(q, d / 2 - tw - 0.5, 'brass', { stroke: 'edge', ball: true })),
    wall(d / 2, d / 2 - tw * (1 - 0.0)),
    wall(-d / 2, -d / 2 + tw),
    poly(clampOut, 'tool', { stroke: 'edge', at: C, rot: b }),
    box(T0.x + 4, T0.y - d / 2 - 26, 226, 26, 'tool2', { stroke: 'edge' }),
    poly([P(T0.x + 2, T0.y + d / 2), P(T0.x + 120, T0.y + d / 2), P(T0.x + 120, T0.y + d / 2 + 22), P(T0.x + 26, T0.y + d / 2 + 22)], 'die2', { stroke: 'edge' }),
    ...rotArrow(C, 40, -0.4, -1.6),
    vec(P(T0.x + 320, T0.y - 34), P(T0.x + 270, T0.y - 34), 'velocity'),
    lead(P(T0.x + 170, T0.y - d / 2 - 16), P(T0.x + 170, 8), 'Pressure die', 'middle'),
    lead(P(T0.x + 90, T0.y + d / 2 + 14), P(T0.x + 150, T0.y + 76), 'Wiper die', 'middle'),
    lead(P(T0.x + 240, T0.y), P(T0.x + 290, T0.y + 56), 'Mandrel with balls', 'middle'),
    lead(P(C.x + 20, C.y + 34), P(C.x + 110, C.y + 84), 'Bend die', 'middle'),
  ];
  // wall thickness change over the section: ε = ±d/2R
  const e = d / 2 / Rc;
  const k = clamp(f.b / 0.5, 0, 1);
  const q = P(664, 236);
  const ring = (n: number) => Array.from({ length: n + 1 }, (_, i) => (i * TAU) / n);
  const ro = 44;
  const inner = ring(60).map((a) => {
    const th = 9 * (1 + e * 1.6 * k * Math.sin(a));
    return P(q.x + (ro - th) * Math.cos(a), q.y + (ro - th) * Math.sin(a));
  });
  return {
    shapes: [place(g, 20, 48), circ(q, ro, 'work', { stroke: 'edge' }), poly(inner, 'var(--t-sheet)', { stroke: 'edge', w: 0.9 }), txt(q.x, q.y - ro - 8, 'outer wall thins', 'middle', 'note'), txt(q.x, q.y + ro + 16, 'inner wall thickens', 'middle', 'note')],
    view: 'Section in the plane of the bend',
    phase: f.b <= 0 ? 'tube clamped to the bend die' : f.b < 1.7 ? 'tube drawn around the rotating die' : 'bend complete',
    stages: [
      ['Clamp', 0.05],
      ['Draw bend', 0.95],
      ['Done', 1],
    ],
    hud: [
      ['Bend angle', `${deg(f.b)} of 100°`],
      ['Extrados strain', `ε ≈ d/2R = ${Math.round(e * 100)} %`],
      ['Centreline length', 'constant'],
      ['Mandrel', 'prevents flattening and wrinkling at the tangent point'],
    ],
    probe: { rigid: { bendDie: Rc }, front: f.b },
  };
}

// ───────────────────────────── dimpling ─────────────────────────────

function dimplingScene(p: number): Scene {
  const { y0, Rd, r0, t } = F.DIMPLE;
  const Lf = Rd - r0;
  const Rp = Rd - t / 2 - 1;
  const { N, th } = F.dimpleFrame(p);
  const rEdge = Rd - Lf * Math.cos(th);
  const eH = rEdge / r0 - 1;
  const half = [P(60, y0), P(cx - Rd - 5, y0), P(cx - Rd, y0 + 2 * Math.sin(th)), P(cx - Rd + Lf * Math.cos(th), y0 + Lf * Math.sin(th))];
  const g: Shape[] = [
    ...both((s) => [poly([P(cx + s * 300, y0 + t / 2), P(cx + s * (Rd + t / 2 + 6), y0 + t / 2), P(cx + s * (Rd + t / 2), y0 + t / 2 + 6), P(cx + s * (Rd + t / 2), 246), P(cx + s * 300, 246)], s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 }), box(s > 0 ? cx + Rd + 26 : cx - 290, y0 - t / 2 - 16, 264 - Rd, 16, 'frame', { stroke: 'edge' })]),
    sheetBody(half, t),
    sheetBody(mirrorX(half, cx), t),
    poly([P(cx - Rp, N.y - 190), ...arcPts(N.x, N.y, Rp, Math.PI, 0, 40), P(cx + Rp, N.y - 190)], 'tool', { stroke: 'edge', w: 1.1 }),
    axis(P(cx, -30), P(cx, 260)),
    ...(th > 0.02 && p < 0.97 ? [vec(P(cx + 26, N.y - 70), P(cx + 26, N.y - 30), 'force', undefined, 2.2)] : []),
    dim(P(cx - rEdge, 252), P(cx + rEdge, 252), -4, `Ø ${r3(rEdge / r0)} d₀`),
    lead(P(cx + Rp - 8, N.y - 34), P(cx + 150, 12), 'Punch', 'start'),
    lead(P(cx + 230, y0 - t / 2 - 8), P(cx + 262, 52), 'Blank holder', 'middle'),
    lead(P(cx + 270, 200), P(cx + 322, 200), 'Die', 'start'),
    lead(P(80, y0 + 1), P(44, 60), 'Pierced sheet', 'middle'),
  ];
  return {
    shapes: [place(g, 20, 36)],
    view: 'Axial section',
    phase: th < 1e-6 ? 'pierced hole, punch approaches' : th < 1.4 ? 'hole edge flanged into the die' : 'finished dimple',
    stages: [
      ['Approach', 0.25],
      ['Flange', 0.95],
      ['Done', 1],
    ],
    hud: [
      ['Flange angle', deg(th)],
      ['Hoop strain at the edge', `e = d/d₀ − 1 = ${Math.round(eH * 100)} %`],
      ['Limit', 'splits at the edge: ream or deburr the pierced hole first'],
      ['Use', 'extruded holes for tapping, countersunk rivets in thin skin'],
    ],
    probe: { rigid: { punch: 2 * Rp }, front: th },
  };
}

// ───────────────────────────── flaring ─────────────────────────────

function flaringScene(p: number): Scene {
  const { Rt, t, alpha } = F.FLARE;
  const f = F.flareFrame(p);
  const right = [P(cx + Rt, 250), P(cx + Rt, f.yh + 4), P(cx + Rt + Math.min(3, f.Lfl) * Math.sin(alpha), f.yh - Math.min(3, f.Lfl) * Math.cos(alpha)), f.tip];
  const big = 108;
  const tw = Math.tan(alpha);
  const rTip = f.tip.x - cx;
  const g: Shape[] = [
    ...both((s) => [poly([P(cx + s * (Rt + t / 2), 150), P(cx + s * 200, 150), P(cx + s * 200, 250), P(cx + s * (Rt + t / 2), 250)], s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 }), vec(P(cx + s * 236, 200), P(cx + s * 204, 200), 'force')]),
    sheetBody(right, t),
    sheetBody(mirrorX(right, cx), t),
    poly([P(cx, f.ya), P(cx + big * tw, f.ya - big), P(cx - big * tw, f.ya - big)], 'tool', { stroke: 'edge', w: 1.1 }),
    box(cx - 24, f.ya - big - 120, 48, 120, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx, -30), P(cx, 270)),
    ...(p > 0.02 && p < 0.98 ? [vec(P(cx + 36, f.ya - big + 8), P(cx + 36, f.ya - big + 42), 'force', undefined, 2.2)] : []),
    lead(P(cx + 150, 190), P(cx + 290, 120), 'Split clamping die', 'middle'),
    dim(P(cx - rTip, f.tip.y), P(cx + rTip, f.tip.y), f.tip.y - f.ya + big + 14, ''),
    txt(cx - rTip - 8, f.ya - big - 10, 'flare Ø', 'end'),
  ];
  return {
    shapes: [place(g, 10, 42)],
    view: 'Axial section',
    phase: f.Lfl <= 0.5 ? 'cone touches the tube end' : 'cone spreads the tube end',
    stages: [['Conical punch advances', 1]],
    hud: [
      ['Cone half-angle', deg(alpha)],
      ['End diameter', `${r3(rTip / Rt)} × tube diameter`],
      ['Hoop strain', `${Math.round((rTip / Rt - 1) * 100)} %, tension at the rim`],
      ['Use', 'flared fittings for hydraulic and brake lines'],
    ],
    probe: { front: f.Lfl, rigid: { tube: Rt } },
  };
}

// ───────────────────────────── hemming ─────────────────────────────

function hemmingScene(p: number): Scene {
  const { y0, xb, t, ti } = F.HEM;
  const at = F.hemTl.at(p);
  const f = F.hemFrame(p);
  const yIn = y0 - t / 2 - ti / 2;
  const tools = F.hemTools(p);
  const g: Shape[] = [
    box(80, y0 + t / 2, 530, 66, 'die', { stroke: 'edge', w: 1.1 }),
    sheetBody([P(130, yIn), P(xb - 2, yIn)], ti, 'fresh'),
    sheetBody(f.outer, t),
  ];
  // pre-hem steel: 45° face, pushes the flange inwards from outside
  const b = tools.pre * Math.SQRT1_2;
  const steel = [P(535.3, 149.2), P(586, 149.2), P(600, 135), P(600, 58), P(510, 58), P(472.3, 86.3)].map((q) => P(q.x + b, q.y - b));
  g.push(box(600 + b, 76 - b, 150, 44, 'steel', { cyl: 'x', stroke: 'edge' }), poly(steel, 'tool', { stroke: 'edge', w: 1.1 }));
  if (at.name === 'pre-hem') g.push(vec(P(592 + b, 18 - b), P(562 + b, 48 - b), 'force', undefined, 2.2));
  // hem punch: flat face, presses the flange onto the inner panel
  g.push(box(xb - 80, tools.yPunch - 200, 60, 148, 'steel', { cyl: 'y', stroke: 'edge' }), box(xb - 140, tools.yPunch - 52, 180, 52, 'tool', { stroke: 'edge', w: 1.1 }));
  if (at.name === 'hem') g.push(vec(P(xb + 66, tools.yPunch - 60), P(xb + 66, tools.yPunch - 14), 'force', undefined, 2.4));
  g.push(lead(P(230, yIn), P(230, yIn - 40), 'Inner panel', 'middle'), lead(P(150, y0), P(110, y0 + 92), 'Outer panel', 'middle'), lead(P(330, y0 + 40), P(330, y0 + 92), 'Anvil', 'middle'));
  // hem types
  const ins: Shape[] = [];
  const hem = (x: number, gap: number, name: string) => {
    const y = 62;
    ins.push(sheetBody([P(x - 34, y), P(x + 16, y), ...arcPts(x + 16, y - gap, gap, Math.PI / 2, -Math.PI / 2, 10), P(x - 14, y - 2 * gap)], 5, 'work'), txt(x - 4, 88, name, 'middle', 'note'));
  };
  hem(62, 3, 'flat');
  hem(142, 7, 'open');
  ins.push(sheetBody([P(188, 62), P(236, 62), ...arcPts(236, 52, 10, Math.PI / 2, -Math.PI * 0.85, 14)], 5, 'work'), txt(220, 88, 'tear-drop', 'middle', 'note'));
  return {
    shapes: [place(g, 10, 62), ...inset(14, 10, 244, 88, 'Hem types', ins)],
    view: 'Section at the panel edge',
    phase: at.name === 'approach' ? 'pre-hem steel comes in from outside' : at.name === 'pre-hem' ? 'pre-hemming to 135°' : at.name === 'change' ? 'steel goes back, flat punch comes down' : at.name === 'hem' ? 'final hemming to 180°' : 'punch goes up',
    stages: [
      ['Pre-hem 90 → 135°', 0.38],
      ['Change tool', 0.51],
      ['Hem 135 → 180°', 0.86],
      ['Release', 1],
    ],
    hud: [
      ['Fold', deg(f.psi)],
      ['Outer-fibre strain', `≈ t/(2R + t) = ${Math.round((100 * t) / (2 * ((t + ti) / 2 + 0.5)))} %`],
      ['Use', 'car doors and bonnets: no sharp edge, higher stiffness'],
    ],
    probe: { rigid: { inner: ti }, front: f.psi },
  };
}

// ───────────────────────────── segmented die ─────────────────────────────

function segmentedScene(p: number): Scene {
  const { R0, rIn, n, tr } = F.SEG;
  const c = P(200, 172);
  const f = F.segFrame(p);
  const k = 1.42;
  const S = (r: number) => r * k;
  const span = TAU / n;
  const shapes: Shape[] = [poly(arcPts(c.x, c.y, S(f.R + f.thick), 0, TAU, 90), 'work', { holes: [arcPts(c.x, c.y, S(f.R), 0, TAU, 90)], stroke: 'edge', w: 1.1 })];
  for (let i = 0; i < n; i++) {
    const mid = i * span;
    const w = span / 2 - 0.035;
    const seg = [...arcPts(c.x, c.y, S(R0), mid - w, mid + w, 12), ...arcPts(c.x, c.y, S(rIn), mid + w, mid - w, 4)];
    const pts = shift(seg, S(f.delta) * Math.cos(mid), S(f.delta) * Math.sin(mid));
    shapes.push(poly(pts, i % 2 ? 'tool' : 'tool2', { stroke: 'edge', w: 1 }));
  }
  const ap = S(rIn + f.delta - 1);
  shapes.push(
    poly(Array.from({ length: n }, (_, i) => P(c.x + (ap / Math.cos(Math.PI / n)) * Math.cos((i + 0.5) * span), c.y + (ap / Math.cos(Math.PI / n)) * Math.sin((i + 0.5) * span))), 'steel', { stroke: 'edge', w: 1.1 }),
    ...[0, 2, 4, 6].map((i) => { const a = i * span; return vec(P(c.x + S(R0 + f.delta - 30) * Math.cos(a), c.y + S(R0 + f.delta - 30) * Math.sin(a)), P(c.x + S(R0 + f.delta - 8) * Math.cos(a), c.y + S(R0 + f.delta - 8) * Math.sin(a)), 'velocity'); }),
    txt(c.x, c.y + 4, 'cone', 'middle'),
  );
  // axial section: cone drives the segments outwards (wedge action)
  const x0 = 560;
  const yT = 96;
  const yB = 250;
  const ta = Math.tan(14 * DEG);
  const dz = S(f.delta) / ta;
  const yMid = (yT + yB) / 2;
  const rc = (y: number) => S(rIn) - 1 + S(f.delta) - (y - yMid) * ta;
  const zTop = yT - 70;
  shapes.push(
    ...both((s) => [
      poly([P(x0 + s * rc(yT), yT), P(x0 + s * S(R0 + f.delta), yT), P(x0 + s * S(R0 + f.delta), yB), P(x0 + s * rc(yB), yB)], s > 0 ? 'tool' : 'tool2', { stroke: 'edge', w: 1.1 }),
      box(s > 0 ? x0 + S(f.R) : x0 - S(f.R + f.thick), yT + 10, S(f.thick), yB - yT - 20, 'work', { stroke: 'edge', w: 1.1 }),
    ]),
    poly([P(x0 - rc(zTop), zTop), P(x0 + rc(zTop), zTop), P(x0 + rc(yB + 16), yB + 16), P(x0 - rc(yB + 16), yB + 16)].map((q) => P(q.x, q.y)), 'steel', { stroke: 'edge', w: 1.1 }),
    box(x0 - 130, yB, 260, 12, 'die', { stroke: 'edge', op: 1 }),
    axis(P(x0, 8), P(x0, 304)),
    vec(P(x0 + 70, 22), P(x0 + 70, 22 + 16 + Math.min(40, dz * 0.4)), 'force', undefined, 2.2),
    txt(x0, 292, 'Axial section: cone moves down, segments move out', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Plan view and axial section',
    phase: f.delta <= 0 ? 'ring placed over the closed segments' : f.delta < 0.2 * R0 - 0.1 ? 'segments expand the ring' : 'full expansion',
    stages: [
      ['Load', 0.1],
      ['Expand', 0.9],
      ['Hold', 1],
    ],
    hud: [
      ['Radial travel', `δ = z·tan θ = ${r3((f.delta / R0) * 100)} % of R₀`],
      ['Hoop strain', `${r3((f.R / R0 - 1) * 100)} %`],
      ['Wall thickness', `${r3((f.thick / tr) * 100)} % of t₀ (volume constant)`],
      ['Removal', 'segments collapse, so undercut shapes can be taken off'],
    ],
    probe: { material: [{ pts: [...arcPts(0, 0, f.R + f.thick, 0, TAU, 72), ...arcPts(0, 0, f.R, TAU, 0, 72)], kind: 'plane' }], rigid: { segment: R0 - rIn } },
  };
}

// ───────────────────────────── conventional spinning ─────────────────────────────

const turnMarks = (x0: number, x1: number, y: number, R: number, rev: number): Shape[] =>
  [0, 1, 2].flatMap((k) => {
    const ph = TAU * (rev + k / 3);
    return Math.sin(ph) > 0.05 ? [line([P(x0, y - R * Math.cos(ph)), P(x1, y - R * Math.cos(ph))], k === 0 ? 'accent' : 'edge', k === 0 ? 1.4 : 0.8, { op: 0.6 })] : [];
  });

function convSpinScene(p: number): Scene {
  const { cy, xb, Rm, Rb, t, passes } = F.CSPIN;
  const f = F.convSpinFrame(p);
  const S = (q: Pt) => P(q.x, cy - q.y);
  const up = f.mer.map(S);
  const full = [...mirrorY([...up].reverse().slice(0, -1), cy), P(up[0].x, cy), ...up.slice(1)];
  const tool = S(f.tool);
  const rev = 7 * p;
  const g: Shape[] = [
    box(86, cy - 74, 44, 148, 'steel', { cyl: 'x', stroke: 'edge' }),
    box(130, cy - Rm, xb - 130, 2 * Rm, 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    ...turnMarks(134, xb - 2, cy, Rm, rev),
    sheetBody(full, t),
    box(xb + t, cy - 32, 26, 64, 'steel', { cyl: 'x', stroke: 'edge' }),
    box(xb + t + 26, cy - 12, 140, 24, 'frame', { cyl: 'x', stroke: 'edge' }),
    axis(P(50, cy), P(690, cy)),
    poly([P(tool.x + 2, tool.y - 8), P(tool.x + 92, tool.y - 98), P(tool.x + 104, tool.y - 86), P(tool.x + 12, tool.y + 4)], 'steel', { stroke: 'edge' }),
    circ(tool, 10, 'brass', { stroke: 'edge', w: 1.1, ball: true }),
    vec(P(xb + t + 190, cy), P(xb + t + 170, cy), 'force'),
    line(Array.from({ length: passes }, (_, i) => i).flatMap((i) => { const a = 90 * (1 - i / passes) * DEG; return [P(xb - 60 * Math.cos(a) * 0, cy + Rm + 4), P(xb - (Rb - Rm) * Math.cos(a), cy + Rm + (Rb - Rm) * Math.sin(a)), P(xb, cy + Rm + 4)]; }), 'muted', 0.7, { dash: '3 3', op: 0.8 }),
    lead(P(180, cy + Rm - 8), P(160, cy + 122), 'Mandrel (form block)', 'middle'),
    lead(P(xb + t + 12, cy + 20), P(560, cy + 96), 'Tailstock pressure pad', 'middle'),
    lead(P(tool.x + 60, tool.y - 60), P(Math.min(640, tool.x + 170), 14), 'Spinning roller', 'middle'),
  ];
  return {
    shapes: [place(g, 30, 46)],
    view: 'Axial section, sheet rotating with the mandrel',
    phase: f.back > 0 ? (f.i === passes - 1 ? 'roller moves away' : 'roller lifts off and returns') : `pass ${f.i + 1} of ${passes}`,
    stages: Array.from({ length: passes }, (_, i) => [`Pass ${i + 1}`, (i + 1) / passes] as [string, number]),
    hud: [
      ['Blank diameter', `${Math.round((f.rEdge / Rb) * 100)} % of D₀`],
      ['Wall', 't ≈ t₀: the diameter shrinks instead of the thickness'],
      ['Flange angle', deg(f.gamma)],
      ['Contrast', 'shear spinning keeps D₀ and thins to t₀·sin α'],
    ],
    probe: { rigid: { mandrel: Rm } },
  };
}

// ───────────────────────────── tube spinning ─────────────────────────────

function tubeSpinScene(p: number): Scene {
  const { cy, Rm, t0, t1, x0, L0 } = F.TSPIN;
  const f = F.tubeSpinFrame(p);
  const rr = 24;
  const rampL = 12;
  const pts: Pt[] = [P(x0, cy - Rm), P(x0, cy - Rm - t1), P(Math.max(x0, f.xr), cy - Rm - t1), ...(f.Lrem > 0.5 ? [P(Math.min(f.front, f.xr + rampL), cy - Rm - t0)] : []), P(f.front, cy - Rm - (f.Lrem > 0.5 ? t0 : t1)), P(f.front, cy - Rm)];
  const rev = p * 9;
  const g: Shape[] = [
    box(x0 - 40, cy - 76, 40, 152, 'steel', { cyl: 'x', stroke: 'edge' }),
    box(x0, cy - Rm, 540, 2 * Rm, 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    ...turnMarks(f.front + 4, x0 + 536, cy, Rm, rev),
    poly(pts, 'work', { stroke: 'edge', w: 1.1 }),
    poly(mirrorY(pts, cy), 'work', { stroke: 'edge', w: 1.1 }),
    ...(f.xr > x0 + 2 ? both((s) => [line([P(x0, cy + s * (Rm + t1)), P(f.xr, cy + s * (Rm + t1))], 'velocity', 1.5)]) : []),
    ...both((s) => [...roll(P(f.xr - 2, cy + s * (Rm + t1 + rr)), rr, s * p * 5200, { neck: 7 }), vec(P(f.xr - 2, cy + s * (Rm + t1 + 2 * rr + 34)), P(f.xr - 2, cy + s * (Rm + t1 + 2 * rr + 6)), 'force')]),
    vec(P(f.xr + 36, cy - Rm - t1 - rr), P(f.xr + 74, cy - Rm - t1 - rr), 'velocity'),
    axis(P(50, cy), P(700, cy)),
    ...(f.Lrem > 20 ? [dim(P(f.front - 4, cy + Rm), P(f.front - 4, cy + Rm + t0), 12, 't₀')] : []),
    ...(f.xr > x0 + 76 ? [dim(P(x0 + 46, cy + Rm + t1), P(x0 + 46, cy + Rm), 12, 't')] : []),
  ];
  return {
    shapes: [place(g, 10, 42)],
    view: 'Axial section, external flow forming',
    phase: f.Lrem > 1 ? 'rollers thin the wall, the free end moves ahead' : 'tube finished',
    stages: [['Roller traverse', 1]],
    hud: [
      ['Wall reduction', `${Math.round((1 - t1 / t0) * 100)} %`],
      ['Length', `${r3((f.front - x0) / L0)} × L₀ (volume constant)`],
      ['Inside diameter', 'fixed by the mandrel'],
      ['Use', 'pressure vessels, rocket and missile casings'],
    ],
    probe: { material: [{ pts, kind: 'revolve', axisY: cy }], front: f.front, gaps: { roller: 0 }, rigid: { roller: rr } },
  };
}

// ───────────────────────────── incremental forming ─────────────────────────────

function incrementalScene(p: number): Scene {
  const { y0, R0, Z, psi, turns, t0 } = F.INC;
  const pp = clamp(p, 0, 1);
  const z = Z * pp;
  const rC = R0 - z / Math.tan(psi);
  const phi = TAU * turns * pp;
  const x0 = 270;
  const tw = t0 * Math.cos(psi);
  const xt = x0 + rC * Math.cos(phi);
  const op = 0.3 + 0.7 * Math.abs(Math.cos(phi)) ** 4;
  const tipY = y0 + z - t0 / 2 - 9;
  const shapes: Shape[] = [
    ...both((s) => [
      box(s > 0 ? x0 + R0 - 0 : x0 - R0 - 64, y0 - 24, 64, 21, 'die', { stroke: 'edge' }),
      box(s > 0 ? x0 + R0 + 4 : x0 - R0 - 64, y0 + 3, 60, 21, 'die2', { stroke: 'edge' }),
      box(s > 0 ? x0 + R0 + 20 : x0 - R0 - 48, y0 + 24, 28, 180, 'frame', { stroke: 'edge' }),
      poly([P(x0 + s * (R0 + 60), y0 - t0 / 2), P(x0 + s * (R0 + 60), y0 + t0 / 2), P(x0 + s * R0, y0 + t0 / 2), P(x0 + s * R0, y0 - t0 / 2)], 'work', { stroke: 'edge' }),
      ...(z > 1 ? [poly([P(x0 + s * R0, y0 - t0 / 2), P(x0 + s * R0, y0 + t0 / 2), P(x0 + s * rC, y0 + z + t0 / 2), P(x0 + s * (rC - 0), y0 + z - t0 / 2)].map((q, i) => (i === 1 ? P(q.x - s * 1, y0 - t0 / 2 + tw * 1.5) : i === 2 ? P(q.x - s * 2, y0 + z + t0 / 2) : q)), 'fresh', { stroke: 'edge' })] : []),
    ]),
    box(x0 - rC, y0 + z - t0 / 2, 2 * rC, t0, 'work', { stroke: 'edge' }),
    box(60, y0 + 204, 420, 14, 'steel', { stroke: 'edge' }),
    { k: 'group', op, shapes: [box(xt - 7, tipY - 160, 14, 160, 'steel', { cyl: 'y', stroke: 'edge' }), circ(P(xt, tipY), 9, 'brass', { stroke: 'edge', ball: true })] },
    ...(z > 16 ? [dim(P(x0 + R0 + 70, y0), P(x0 + R0 + 70, y0 + z), 8, 'h')] : []),
  ];
  // plan of the tool path, coloured by depth
  const ic = P(650, 120);
  const s = 84 / R0;
  const path: Pt[] = [];
  const n = Math.max(2, Math.ceil(turns * pp * 60));
  for (let k = 0; k <= n; k++) {
    const q = (k / n) * pp;
    const rr = (R0 - (Z * q) / Math.tan(psi)) * s;
    path.push(P(ic.x + rr * Math.cos(TAU * turns * q), ic.y + rr * Math.sin(TAU * turns * q)));
  }
  shapes.push(circ(ic, 89, 'work', { stroke: 'edge' }), circ(ic, rC * s, 'fresh', { stroke: 'edge', w: 0.6 }), line(path, 'velocity', 1.4), circ(path[path.length - 1], 4.5, 'brass', { stroke: 'edge' }), txt(ic.x, 232, 'Tool path (plan)', 'middle', 'note'), txt(ic.x, 264, `t = t₀·cos ψ = ${r3(Math.cos(psi))} t₀ on the wall`, 'middle'), txt(ic.x, 280, '(wall angle ψ from the horizontal)', 'middle', 'note'));
  return {
    shapes,
    view: 'Axial section and plan of the tool path',
    phase: `contour ${Math.min(turns, Math.floor(pp * turns) + 1)} of ${turns}`,
    stages: Array.from({ length: turns }, (_, i) => [`Contour ${i + 1}`, (i + 1) / turns] as [string, number]),
    hud: [
      ['Depth', `${Math.round(pp * 100)} %`],
      ['Wall angle ψ', deg(psi)],
      ['Wall thickness', 'sine law: thinning depends only on the wall angle'],
      ['Tooling', 'one hemispherical tool and a frame, no dedicated die'],
    ],
    probe: { front: z, rigid: { tool: 9 } },
  };
}

// ───────────────────────────── tube hydroforming ─────────────────────────────

function tubeHydroScene(p: number): Scene {
  const { cy, R0, t, Rc, xa, xb, feed, x0, x1 } = F.THYD;
  const e = EASE.inOut(clamp((p - 0.12) / 0.8, 0, 1));
  const fd = feed * e;
  const xl = x0 + fd;
  const xr = x1 - fd;
  const rDie = (x: number) => R0 + t / 2 + (Rc - R0) * F.bumpG(x, xa, xb);
  const rTube = (x: number) => R0 + e * (Rc - R0) * F.bumpG(x, xa, xb);
  const xs = Array.from({ length: 121 }, (_, i) => lerp(xl, xr, i / 120));
  // wall from volume constancy of the tube (feed shortens it, the bulge stretches it)
  const V0 = (x1 - x0) * R0 * t;
  const area = xs.slice(1).reduce((s, x, i) => s + ((rTube(x) + rTube(xs[i])) / 2) * Math.hypot(x - xs[i], rTube(x) - rTube(xs[i])), 0);
  const tn = V0 / area;
  const wall = [...xs.map((x) => P(x, cy - rDie(x) * 0 - (rTube(x) + t / 2))), ...[...xs].reverse().map((x) => P(x, cy - (rTube(x) + t / 2 - tn)))];
  const dieXs = Array.from({ length: 121 }, (_, i) => lerp(40, 680, i / 120));
  const dieUp = [P(40, 2), P(680, 2), ...[...dieXs].reverse().map((x) => P(x, cy - rDie(x)))];
  const fluid = [...xs.map((x) => P(x, cy - rTube(x) + t / 2)), ...[...xs].reverse().map((x) => P(x, cy + rTube(x) - t / 2))];
  const g: Shape[] = [
    poly(dieUp, 'die', { stroke: 'edge', w: 1.2 }),
    poly(mirrorY(dieUp, cy), 'die2', { stroke: 'edge', w: 1.2 }),
    poly(fluid, 'water'),
    poly(fluid, 'fluid', { op: 0.55 * e }),
    poly(wall, 'work', { stroke: 'edge' }),
    poly(mirrorY(wall, cy), 'work', { stroke: 'edge' }),
    ...both((s) => {
      const X = s < 0 ? xl : xr;
      return [
        poly([P(X + s * 120, cy - R0 - t / 2), P(X, cy - R0 - t / 2), P(X, cy - R0 + t / 2), P(X - s * 14, cy - R0 + t / 2 + 4), P(X - s * 14, cy + R0 - t / 2 - 4), P(X, cy + R0 - t / 2), P(X, cy + R0 + t / 2), P(X + s * 120, cy + R0 + t / 2)], 'steel', { stroke: 'edge', cyl: 'x' }),
        vec(P(X + s * 104, cy), P(X + s * 58, cy), 'force', undefined, 2.4),
      ];
    }),
    axis(P(20, cy), P(700, cy)),
    line([P(xl - 60, cy + 12), P(xl + 12, cy + 12)], 'edge', 6),
    line([P(xl - 60, cy + 12), P(xl + 12, cy + 12)], 'fluid', 3.4),
  ];
  if (e > 0.02) for (const x of [300, 330, 360, 390, 420]) g.push(...both((s) => [vec(P(x, cy + s * (rTube(x) - t / 2 - 10 - 14 * e)), P(x, cy + s * (rTube(x) - t / 2 - 3)), 'velocity', undefined, 1.2)]));
  return {
    shapes: [place(g, 20, 44), txt(380, 24, `p_i: ${Math.round(e * 100)} % of the maximum`, 'middle')],
    view: 'Axial section',
    phase: e <= 0 ? 'die closed, tube filled and sealed' : e < 1 ? 'pressure rises while the punches feed material' : 'calibration against the die',
    stages: [
      ['Close, fill', 0.12],
      ['Pressurise + axial feed', 0.92],
      ['Calibrate', 1],
    ],
    hud: [
      ['Axial feed', `${r3((fd / (x1 - x0)) * 100)} % of L₀ per side`],
      ['Bulge', `${Math.round((rTube(360) / R0 - 1) * 100)} % hoop expansion`],
      ['Mean wall', `${Math.round((tn / t) * 100)} % of t₀ (volume constant)`],
      ['Failure modes', 'too little feed: burst; too much: buckling or wrinkling'],
    ],
    probe: { rigid: { punch: 2 * R0 }, front: fd },
  };
}

// ───────────────────────────── superplastic forming ─────────────────────────────

function superplasticScene(p: number): Scene {
  const { y0, xa, xb, D, t0 } = F.SPF;
  const prof = F.spfProfile(p);
  const L = polylineLength(prof);
  const tNow = (t0 * (xb - xa)) / L;
  const eps = Math.log(L / (xb - xa));
  const g: Shape[] = [
    poly([P(140, y0 + t0 / 2), P(xa, y0 + t0 / 2), P(xa, y0 + D + t0 / 2), P(xb, y0 + D + t0 / 2), P(xb, y0 + t0 / 2), P(580, y0 + t0 / 2), P(580, 246), P(140, 246)], 'die', { stroke: 'edge', w: 1.2 }),
    ...Array.from({ length: 9 }, (_, i) => circ(P(172 + i * 47, 228), 5.5, 'heat', { stroke: 'edge' })),
    poly([P(140, 10), P(580, 10), P(580, y0 - t0 / 2), P(548, y0 - t0 / 2), P(548, 34), P(172, 34), P(172, y0 - t0 / 2), P(140, y0 - t0 / 2)], 'tool', { stroke: 'edge', w: 1.1 }),
    ...Array.from({ length: 8 }, (_, i) => circ(P(190 + i * 48, 22), 4.6, 'heat', { stroke: 'edge' })),
    poly([P(172, 34), P(548, 34), P(548, y0 - t0 / 2), P(xb, y0 - t0 / 2), ...[...prof].reverse(), P(xa, y0 - t0 / 2), P(172, y0 - t0 / 2)], 'gas', { op: 0.2 }),
    sheetBody([P(140, y0), P(xa, y0)], t0, 'hot'),
    sheetBody([P(xb, y0), P(580, y0)], t0, 'hot'),
    sheetBody(prof.filter((_, i) => i % 2 === 0), tNow, '#d9773a'),
    line([P(600, 50), P(548, 50)], 'edge', 5),
    line([P(600, 50), P(548, 50)], 'gas', 2.8),
    ...flow([P(650, 50), P(540, 50)], p * 900, { stroke: 'velocity', gap: 18 }),
    line([P(300, y0 + D + t0 / 2), P(300, 262)], 'edge', 2),
    line([P(420, y0 + D + t0 / 2), P(420, 262)], 'edge', 2),
    txt(656, 54, 'argon', 'start', 'note'),
    lead(P(420, 254), P(500, 268), 'Vent', 'start'),
  ];
  for (let k = 0; k < 6; k++) {
    const i = 16 + k * 25;
    const q = prof[i];
    const d = along(prof, pathLen(prof.slice(0, i + 1)));
    const n = P(d.t.y, -d.t.x);
    g.push(vec(P(q.x + n.x * 30, q.y + n.y * 30), P(q.x + n.x * (tNow / 2 + 3), q.y + n.y * (tNow / 2 + 3)), 'velocity', undefined, 1.3));
  }
  return {
    shapes: [place(g, 16, 36)],
    view: 'Section of the heated tool',
    phase: p < 0.645 ? 'free bulging' : p < 0.98 ? 'sheet touches the die, corners fill slowly' : 'part formed',
    stages: [
      ['Free bulge', 0.645],
      ['Corner filling', 1],
    ],
    hud: [
      ['Mean thickness', `${Math.round((tNow / t0) * 100)} % of t₀`],
      ['True strain', r3(eps).toString()],
      ['Strain rate', '10⁻⁴–10⁻² /s, m ≈ 0.5: necks stabilise themselves'],
      ['Materials', 'Ti-6Al-4V at 900 °C, fine-grained Al, Zn–22Al'],
    ],
    probe: { front: L, final: [{ name: 'sheet area', drawnMm: tNow * L, expectedMm: t0 * (xb - xa) }], rigid: { die: xb - xa } },
  };
}

// ───────────────────────────── SPF / diffusion bonding ─────────────────────────────

function spfDbScene(p: number): Scene {
  const heat = smooth(ramp(p, 0.02, 0.2));
  const bond = ramp(p, 0.1, 0.32);
  const e = smooth(ramp(p, 0.34, 0.96));
  const x0 = 90;
  const L = 540;
  const n = 6; // bonds along the panel
  const t = 8;
  const H = 96 * e; // extra height
  const yB = 226;
  const pitch = L / n;
  const yBot = yB - t / 2;
  const yTop = yB - 2.5 * t - H;
  const bw = 20; // bonded land
  // core bonded alternately to the bottom and the top face sheet
  const core: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * pitch;
    const y = i % 2 === 0 ? yB - 1.5 * t : yTop + t;
    core.push(P(x - bw / 2, y), P(x + bw / 2, y));
  }
  const L0 = L + bw;
  const Lc = polylineLength(core);
  const tc = (t * L0) / Lc;
  const hot = 0.2 + 0.8 * heat;
  /** The sheet, glowing more and more while the press heats up. */
  const warm = (f: (fill: Fill, op: number) => Shape, glow: `#${string}`): Shape[] => [f('work', 1), ...(heat > 0 ? [f(glow, heat)] : [])];
  const gasA: Pt[] = [P(x0, yB - 2 * t), ...core, P(x0 + L, yB - 2 * t)];
  const shapes: Shape[] = [
    box(x0 - 46, 66, L + 92, yB - 2.5 * t - 96 - t / 2 - 66, 'die', { stroke: 'edge', w: 1.1 }),
    box(x0 - 46, yB + t / 2, L + 92, 44, 'die2', { stroke: 'edge', w: 1.1 }),
    ...Array.from({ length: 10 }, (_, i) => circ(P(x0 + 10 + i * 58, 80), 5, 'heat', { stroke: 'edge', op: 0.4 + 0.6 * hot })),
    ...Array.from({ length: 10 }, (_, i) => circ(P(x0 + 10 + i * 58, yB + 30), 5, 'heat', { stroke: 'edge', op: 0.4 + 0.6 * hot })),
    ...(e > 0 ? [poly([...gasA, P(x0 + L, yTop + t / 2), P(x0, yTop + t / 2)], 'gas', { op: 0.18 }), poly([...gasA, P(x0 + L, yB - t), P(x0, yB - t)], 'gas', { op: 0.18 })] : []),
    ...warm((fill, op) => box(x0 - 30, yBot - t / 2, L + 60, t, fill, { stroke: 'edge', op }), '#cf6a33'),
    ...warm((fill, op) => sheetBody(core, tc, fill, { op }), '#e08b4a'),
    poly([P(x0 - 30, yB - 2 * t), P(x0 - 8, yB - 2 * t), P(x0, yTop - t / 2 + (H > 1 ? 0 : 0)), P(x0 + L, yTop - t / 2), P(x0 + L + 8, yB - 2 * t), P(x0 + L + 30, yB - 2 * t), P(x0 + L + 30, yB - 3 * t), P(x0 + L + 6, yB - 3 * t), P(x0 + L - 2, yTop + t / 2), P(x0 + 2, yTop + t / 2), P(x0 - 6, yB - 3 * t), P(x0 - 30, yB - 3 * t)].map((q) => q), 'none'),
    ...warm((fill, op) => sheetBody([P(x0 - 30, yB - 2.5 * t), P(x0 - 4, yB - 2.5 * t), P(x0 + 4, yTop), P(x0 + L - 4, yTop), P(x0 + L + 4, yB - 2.5 * t), P(x0 + L + 30, yB - 2.5 * t)], t, fill, { op }), '#cf6a33'),
    // diffusion bonds
    ...Array.from({ length: n + 1 }, (_, i) => line([P(x0 + i * pitch - bw / 2, i % 2 === 0 ? yB - t : yTop + t / 2), P(x0 + i * pitch + bw / 2, i % 2 === 0 ? yB - t : yTop + t / 2)], 'velocity', 1 + 2 * bond)),
  ];
  if (bond > 0 && e === 0) shapes.push(...[150, 270, 390, 510, 600].map((x) => vec(P(x, yTop - 46), P(x, yTop - 8), 'force')));
  if (e > 0 && e < 1) for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * pitch; shapes.push({ k: 'vec', a: P(x, (yTop + yB) / 2 - H * 0.36 - 2), b: P(x, (yTop + yB) / 2 + H * 0.3 + 2), both: true, stroke: 'velocity', w: 1.2 }); }
  shapes.push(
    lead(P(x0 + pitch / 2, yB - t), P(150, 304), 'Stop-off: not bonded', 'middle'),
    lead(P(x0 + 2 * pitch, yB - t), P(x0 + 2 * pitch + 60, 304), 'Diffusion bond', 'middle'),
    lead(P(x0 + 2.5 * pitch, lerp(yB - 1.5 * t, (yTop + yB) / 2, 0.9)), P(430, 40), 'Core sheet stretches into a truss', 'middle'),
  );
  return {
    shapes,
    view: 'Section, three-sheet panel',
    phase: p < 0.02 ? 'stack loaded, stop-off applied' : bond <= 0 ? 'press heats the stack' : p < 0.34 ? 'diffusion bonding under heat and pressure' : e < 1 ? 'gas inflates the unbonded cells' : 'stiffened panel finished',
    stages: [
      ['Heat up', 0.1],
      ['Diffusion bond', 0.34],
      ['Superplastic expansion', 0.96],
      ['Done', 1],
    ],
    hud: [
      ['Core thickness', `${Math.round((tc / t) * 100)} % of t₀ (length × thickness constant)`],
      ['Bonding', '≈ 900 °C, 2–4 MPa, 1–3 h (titanium)'],
      ['Gain', 'one hot cycle replaces many fasteners, high stiffness per weight'],
    ],
    probe: { front: H, final: [{ name: 'core area', drawnMm: tc * Lc, expectedMm: t * L0 }] },
  };
}

// ───────────────────────────── explosive & electrohydraulic ─────────────────────────────

function explosiveScene(p: number, spark: boolean): Scene {
  const { yd, xa, xb, depth, t, charge } = F.EXPL;
  const at = F.expTl.at(p);
  const e = F.expTl.e(p, 'form');
  const blank = F.explosiveBlank(e);
  const half = (xb - xa) / 2;
  const R = (half * half + depth * depth) / (2 * depth);
  const a = Math.asin(half / R);
  const cav = arcPts(cx, yd + depth - R, R, Math.PI / 2 + a, Math.PI / 2 - a, 40);
  const g: Shape[] = [
    poly([P(90, 14), P(630, 14), P(630, 250), P(90, 250)], 'water', { stroke: 'none' }),
    line([P(90, 0), P(90, 252), P(630, 252), P(630, 0)], 'edge', 5),
    line([P(90, 14), P(630, 14)], 'fluid', 1.4),
    poly([P(170, yd), P(xa, yd), ...cav, P(xb, yd), P(550, yd), P(550, 248), P(170, 248)], 'die', { stroke: 'edge', w: 1.2 }),
    line([P(cx, yd + depth), P(cx, 230), P(660, 230)], 'edge', 5),
    line([P(cx, yd + depth), P(cx, 230), P(660, 230)], 'bg', 2.8),
    sheetBody(blank.filter((_, i) => i % 3 === 0), t),
    ...both((s) => [box(cx + s * 134 - 30, yd - t - 20, 60, 20, 'tool', { stroke: 'edge' }), box(cx + s * 134 - 5, yd - t - 34, 10, 14, 'steel', { stroke: 'edge' })]),
  ];
  const shock = F.expTl.u(p, 'shock') * (yd - charge.y + 6);
  if (at.name === 'shock' || at.name === 'form') {
    const r = shock + (at.name === 'form' ? 40 * F.expTl.u(p, 'form') : 0);
    const fade = at.name === 'form' ? 1 - F.expTl.u(p, 'form') : 1;
    g.push(clipTo([P(93, 14), P(627, 14), P(627, 250), P(93, 250)], [circ(charge, r, undefined, { stroke: 'force', w: 2.4, op: 0.85 * fade }), circ(charge, r * 0.9, undefined, { stroke: 'force', w: 1.2, op: 0.5 * fade }), circ(charge, r * 0.8, undefined, { stroke: 'force', w: 0.7, op: 0.3 * fade })]));
  }
  // the charge (or the pair of electrodes) is lowered into the water first
  const low = 74 * (1 - smooth(ramp(F.expTl.u(p, 'set-up'), 0, 0.8)));
  // gas bubble grows, then collapses
  const bub = at.name === 'shock' ? 18 * F.expTl.u(p, 'shock') : at.name === 'form' ? 18 + 12 * F.expTl.u(p, 'form') : at.name === 'settle' ? 30 * (1 - F.expTl.u(p, 'settle')) : 0;
  if (bub > 0.5) g.push(circ(charge, bub, { g: 'rad', c: charge, r: bub, stops: [[0, '#fff3d6'], [0.6, '#f3c27a'], [1, '#d98a3c', 0.5]] }, { stroke: 'edge', w: 0.7 }));
  if (spark) g.push(line([P(charge.x - 60, -44 - low), P(charge.x - 60, 22 - low), P(charge.x - 7, charge.y - low)], 'edge', 4), line([P(charge.x + 60, -44 - low), P(charge.x + 60, 22 - low), P(charge.x + 7, charge.y - low)], 'edge', 4), ...(at.name === 'shock' && F.expTl.u(p, 'shock') < 0.5 ? [line([P(charge.x - 7, charge.y), P(charge.x - 2, charge.y - 4), P(charge.x + 2, charge.y + 3), P(charge.x + 7, charge.y)], '#f7d56b', 2)] : []));
  else if (at.name === 'set-up') g.push(line([P(charge.x, -44 - low), P(charge.x, charge.y - 8 - low)], 'edge', 1.6), box(charge.x - 9, charge.y - 9 - low, 18, 18, 'brass', { stroke: 'edge' }));
  if (low < 0.5) g.push(dim(P(228, charge.y), P(228, yd - t), 60, 'stand-off'));
  // pressure history on the blank: the shock wave, then the smaller push of the collapsing bubble
  const press = (u: number) => (u < 0.12 ? 0 : 48 * Math.exp(-(u - 0.12) * 9)) + (u > 0.55 ? 12 * Math.exp(-(((u - 0.74) / 0.06) ** 2)) : 0);
  const now = at.name === 'set-up' ? 0 : at.name === 'shock' ? 0.12 * F.expTl.u(p, 'shock') : at.name === 'form' ? 0.12 + 0.5 * F.expTl.u(p, 'form') : 0.62 + 0.38 * F.expTl.u(p, 'settle');
  const ins: Shape[] = [
    line([P(604, 44), P(604, 98), P(738, 98)], 'ink', 1),
    line([0, 0.119, ...Array.from({ length: 56 }, (_, i) => 0.12 + (0.88 * i) / 55)].map((u) => P(604 + 130 * u, 98 - press(u))), 'force', 1.5),
    ...(at.name === 'set-up' ? [] : [circ(P(604 + 130 * now, 98 - press(now)), 3.2, 'accent', { stroke: 'bg', w: 1 })]),
    txt(738, 92, 't', 'end', 'note'),
  ];
  return {
    shapes: [place(g, 10, 46), ...inset(596, 12, 152, 98, 'Pressure on the blank', ins), lead(P(670, 276), P(700, 306), 'Vacuum line', 'middle')],
    view: 'Section of the tank',
    phase: at.name === 'set-up' ? (low > 0.5 ? (spark ? 'electrodes lowered into the water' : 'charge lowered into the water') : spark ? 'capacitors charged, gap under water' : 'charge at the stand-off distance') : at.name === 'shock' ? 'shock wave travels through the water' : at.name === 'form' ? 'blank driven into the evacuated die' : 'bubble collapses, part formed',
    stages: [
      ['Set up', 0.2],
      [spark ? 'Discharge' : 'Detonation', 0.4],
      ['Form', 0.75],
      ['Bubble collapse', 1],
    ],
    hud: [
      ['Peak pressure', spark ? 'p rises with the stored energy ½CV²' : 'p = K·(∛W/R)ᵃ, a ≈ 1.15 (W charge, R stand-off)'],
      ['Draw depth', `${Math.round(e * 100)} %`],
      ['Why vacuum', 'trapped air would compress and burn the sheet'],
      ['Use', spark ? 'smaller parts, repeatable, automatable' : 'large plates up to 25 mm thick, one die half'],
    ],
    probe: { rigid: { die: xb - xa }, front: e },
  };
}

// ───────────────────────────── electromagnetic forming ─────────────────────────────

function empScene(p: number): Scene {
  const { cy, Rf, t, xa, xb, grooves } = F.EMP;
  const at = F.empTl.at(p);
  const e = F.empTl.e(p, 'form');
  const rT = F.empTube(e);
  const xs = Array.from({ length: 121 }, (_, i) => lerp(220, 640, i / 120));
  const tube = [...xs.map((x) => P(x, cy - rT(x) - t / 2)), ...[...xs].reverse().map((x) => P(x, cy - rT(x) + t / 2))];
  const fitR = (x: number) => Rf - grooves.reduce((s, g) => s + 7 * F.bumpG(x, g - 6, g + 6, 6), 0);
  const fx = Array.from({ length: 121 }, (_, i) => lerp(120, 640, i / 120));
  const fitting = [...fx.map((x) => P(x, cy - fitR(x))), ...[...fx].reverse().map((x) => P(x, cy + fitR(x)))];
  const on = at.name === 'discharge' || at.name === 'form';
  const I = at.name === 'discharge' ? F.empTl.u(p, 'discharge') : at.name === 'form' ? 1 - 0.7 * F.empTl.u(p, 'form') : 0;
  const V = at.name === 'charge' ? F.empTl.u(p, 'charge') : at.name === 'hold' ? 0 : Math.max(0, 1 - F.empTl.u(p, 'discharge'));
  const g: Shape[] = [
    poly(fitting, 'die', { stroke: 'edge', w: 1.2 }),
    poly(tube, 'work', { stroke: 'edge' }),
    poly(mirrorY(tube, cy), 'work', { stroke: 'edge' }),
    axis(P(90, cy), P(690, cy)),
  ];
  for (const s of [-1, 1]) {
    g.push(box(xa - 8, cy + s * 86 - 14, xb - xa + 16, 28, 'ceramic', { stroke: 'edge' }));
    for (let k = 0; k < 9; k++) {
      const q = P(lerp(xa + 8, xb - 8, k / 8), cy + s * 84);
      g.push(circ(q, 7, 'copper', { stroke: 'edge', w: 0.9 }));
      if (I > 0.05) g.push(s < 0 ? circ(q, 2, 'ink') : line([P(q.x - 3, q.y - 3), P(q.x + 3, q.y + 3)], 'ink', 1.2), ...(s > 0 ? [line([P(q.x - 3, q.y + 3), P(q.x + 3, q.y - 3)], 'ink', 1.2)] : []));
    }
    if (on) {
      for (const k of [0, 1, 2]) g.push(line(arcPts(cx, cy + s * 84, 1, 0, TAU, 44).map((q) => P(cx + (q.x - cx) * (104 + 15 * k), cy + s * 84 + (q.y - cy - s * 84) * (21 + 8 * k))), 'velocity', 1.1, { op: (0.85 - 0.2 * k) * I, dash: '6 3' }));
      for (const x of [310, 360, 410]) g.push(vec(P(x, cy + s * (rT(x) + 26)), P(x, cy + s * (rT(x) + 5)), 'force', undefined, 1.4));
    }
  }
  // circuit
  g.push(lead(P(xb - 8, cy - 84), P(520, 2), 'Coil', 'middle'), lead(P(600, cy - 62), P(660, 40), 'Tube (good conductor)', 'middle'));
  const s0 = 92;
  const ring = (u: number) => 82 - 28 * Math.exp(-u * 4) * Math.sin(u * 19);
  const now = 0.12 * F.empTl.u(p, 'discharge') + 0.5 * F.empTl.u(p, 'form') + 0.38 * F.empTl.u(p, 'hold');
  const plot: Shape[] = [
    line([P(s0, 52), P(s0, 112), P(s0 + 130, 112)], 'ink', 1),
    line(Array.from({ length: 61 }, (_, i) => { const u = i / 60; return P(s0 + 126 * u, ring(u)); }), 'force', 1.5),
    circ(P(s0 + 126 * now, ring(now)), 3.2, 'accent', { stroke: 'bg', w: 1 }),
    line([P(s0, 82), P(s0 + 128, 82)], 'muted', 0.7, { dash: '3 3' }),
    txt(s0 + 126, 108, 't (µs)', 'end', 'note'),
  ];
  return {
    shapes: [place(g, 60, 62, 0.95), ...inset(14, 14, 220, 104, 'Discharge current (damped RLC)', plot), box(26, 46, 44, 60, 'bg', { stroke: 'edge' }), box(28, 104 - 56 * V, 40, 56 * V, 'velocity', { op: 0.7 }), txt(48, 42, 'U²C/2', 'middle', 'note')],
    view: 'Axial section, tube swaged onto a grooved fitting',
    phase: at.name === 'charge' ? 'capacitor bank charging' : at.name === 'discharge' ? 'coil current induces eddy currents in the tube' : at.name === 'form' ? 'magnetic pressure collapses the tube' : 'tube locked in the grooves',
    stages: [
      ['Charge', 0.25],
      ['Discharge', 0.4],
      ['Collapse', 0.8],
      ['Joint', 1],
    ],
    hud: [
      ['Magnetic pressure', 'p = B²/2µ₀ (40 T gives ≈ 640 MPa)'],
      ['Condition', 'high electrical conductivity: Al, Cu; steel needs a driver'],
      ['Contact', 'no tool touches the outside of the tube'],
    ],
    probe: { rigid: { fitting: Rf }, front: e },
  };
}

// ───────────────────────────── peen forming ─────────────────────────────

function peenScene(p: number): Scene {
  const { x0, y0, t } = F.PEEN;
  const f = F.peenSheet(p);
  const yAt = (x: number) => f.pts.reduce((b, q) => (Math.abs(q.x - x) < Math.abs(b.x - x) ? q : b), f.pts[0]).y;
  const nz = P(f.xn, 22);
  const g: Shape[] = [box(x0 - 46, y0 - t / 2 - 20, 78, 20, 'tool', { stroke: 'edge' }), box(x0 - 46, y0 + t / 2, 78, 20, 'tool2', { stroke: 'edge' }), line([P(x0, y0), P(570, y0)], 'muted', 0.9, { dash: '5 4' }), sheetBody(f.pts.filter((_, i) => i % 3 === 0 || i === f.pts.length - 1), t)];
  const pe = f.pts.filter((q) => q.x > x0 + 40 && q.x < f.xn);
  if (pe.length > 2) g.push(line(offsetPath(pe, t / 2 - 1.2), 'velocity', 2.4), ...pe.filter((_, i) => i % 3 === 0).map((q) => circ(P(q.x, q.y - t / 2), 1.5, 'bg', { stroke: 'edge', w: 0.5 })));
  g.push(poly([P(nz.x - 13, nz.y - 40), P(nz.x + 13, nz.y - 40), P(nz.x + 7, nz.y), P(nz.x - 7, nz.y)], 'steel', { stroke: 'edge', cyl: 'y' }), vec(P(nz.x + 24, nz.y - 18), P(nz.x + 58, nz.y - 18), 'velocity'));
  if (p < 0.999)
    for (let k = 0; k < 26; k++) {
      const u = mod(p * 46 + hash(k), 1);
      const ex = (hash(k, 3) - 0.5) * 34;
      const yS = yAt(nz.x + ex) - t / 2 - 2.4;
      if (u < 0.7) g.push(circ(P(nz.x + ex * (u / 0.7), lerp(nz.y, yS, u / 0.7)), 2.3, 'steel', { stroke: 'edge', w: 0.6 }));
      else { const w = (u - 0.7) / 0.3; g.push(circ(P(nz.x + ex + (ex > 0 ? 1 : -1) * 30 * w, yS - 34 * w + 26 * w * w), 2.1, 'steel', { stroke: 'edge', w: 0.5, op: 1 - w })); }
    }
  // residual stress through the thickness
  const gx = 110;
  const gy = 226;
  const h = 62;
  const sig = (u: number) => (u < 0.2 ? -1 + u * 5.6 : 0.12 + 0.34 * Math.sin(((u - 0.2) / 0.8) * Math.PI) - (u > 0.8 ? (u - 0.8) * 2.2 : 0));
  const pts = Array.from({ length: 31 }, (_, i) => P(gx + 58 * sig(i / 30), gy + (h * i) / 30));
  const st: Shape[] = [box(gx - 78, gy, 156, h, 'work', { op: 0.35, stroke: 'edge', w: 0.8 }), poly([P(gx, gy), ...pts, P(gx, gy + h)], 'velocity', { op: 0.25 }), line(pts, 'velocity', 1.6), line([P(gx, gy - 8), P(gx, gy + h + 6)], 'ink', 1), txt(gx - 44, gy - 6, 'compression', 'middle', 'note'), txt(gx + 46, gy - 6, 'tension', 'middle', 'note'), txt(gx, gy + h + 20, 'Residual stress σ_x through t', 'middle', 'note')];
  return {
    shapes: [place(g, 110, 60), ...st],
    view: 'Side view, curvature enlarged',
    phase: p < 0.999 ? 'shot stream traverses the sheet' : 'formed panel',
    stages: [['Peening pass', 1]],
    hud: [
      ['Curvature so far', `${r3(f.angle / DEG)}°`],
      ['Shot', 'steel balls up to 2.5 mm, about 60 m/s'],
      ['Mechanism', 'peened side stretches, so it becomes convex'],
      ['Bonus', 'surface compression raises the fatigue life (wing skins)'],
    ],
    probe: { front: f.angle, rigid: { sheet: t } },
  };
}

// ───────────────────────────── laser forming ─────────────────────────────

function laserScene(p: number): Scene {
  const { x0, xb, x1, y0, t, scans } = F.LASER;
  const f = F.laserAngle(p);
  const free = rotate([P(xb, y0), P(x1, y0)], P(xb, y0), -f.angle);
  const glow = f.heat ? Math.sin((Math.PI * f.u) / 0.4) : Math.max(0, 1 - (f.u - 0.4) / 0.3);
  const g: Shape[] = [
    box(x0 - 76, y0 - t / 2 - 22, 86, 22, 'tool', { stroke: 'edge' }),
    box(x0 - 76, y0 + t / 2, 86, 22, 'tool2', { stroke: 'edge' }),
    line([P(xb, y0), P(x1, y0)], 'muted', 0.9, { dash: '5 4' }),
    sheetBody([P(x0 - 60, y0), P(xb - 4, y0), P(xb + 4, y0 - 4 * Math.sin(f.angle)), free[1]], t),
    ...(glow > 0.02 ? [circ(P(xb, y0 - 2), 15, { g: 'rad', c: P(xb, y0 - 3), r: 15, stops: [[0, '#ffe2a8', glow], [0.35, '#ef7d2b', 0.8 * glow], [1, '#ef7d2b', 0]] })] : []),
    box(xb - 18, -8, 36, 34, 'steel', { stroke: 'edge', cyl: 'y' }),
    poly([P(xb - 18, 26), P(xb + 18, 26), P(xb + 8, 44), P(xb - 8, 44)], 'steel', { stroke: 'edge' }),
    ...(f.heat ? [poly([P(xb - 7, 44), P(xb + 7, 44), P(xb + 2, y0 - t / 2), P(xb - 2, y0 - t / 2)], 'force', { op: 0.4 })] : []),
    ...(f.angle > 0.03 ? [{ k: 'line' as const, pts: arcPts(xb, y0, 150, -f.angle, 0, 10), stroke: 'ink' as const, w: 0.9 }, txt(xb + 166, y0 - 10, `${r3(f.angle / DEG)}°`, 'start')] : []),
  ];
  // temperature-gradient mechanism: heated side yields in compression, then contracts
  const dx = 110;
  const dy = 232;
  const steps: Shape[] = [
    ...inset(14, 190, 352, 118, 'Temperature-gradient mechanism', [
      sheetBody([P(36, 250), P(dx - 8, 250), P(dx + 2, 251), P(176, 258)], 18, 'work'),
      circ(P(dx - 2, 243), 20, { g: 'rad', c: P(dx - 2, 241), r: 20, stops: [[0, '#ffe2a8'], [0.4, '#ef7d2b', 0.8], [1, '#ef7d2b', 0]] }),
      vec(P(dx - 34, dy), P(dx - 12, dy), 'force'),
      vec(P(dx + 30, dy), P(dx + 8, dy), 'force'),
      txt(dx - 2, 288, 'heating: top yields in compression', 'middle', 'note'),
      sheetBody([P(212, 258), P(278, 258), P(288, 256), P(346, 238)], 18, 'work'),
      vec(P(276, 238), P(254, 240), 'velocity'),
      vec(P(292, 237), P(314, 230), 'velocity'),
      txt(282, 288, 'cooling: top contracts, bends up', 'middle', 'note'),
    ]),
    line([P(430, 212), P(430, 284), P(730, 284)], 'ink', 1),
    line(Array.from({ length: 121 }, (_, i) => P(430 + 2.45 * i, 284 - (64 * F.laserAngle(i / 120).angle) / (scans * F.LASER.dAlpha))), 'velocity', 1.6),
    circ(P(430 + 294 * p, 284 - (64 * f.angle) / (scans * F.LASER.dAlpha)), 3.4, 'force'),
    txt(436, 208, 'bend angle', 'start', 'note'),
    txt(730, 300, 'scans', 'end', 'note'),
  ];
  return {
    shapes: [place(g, 40, 20), ...steps],
    view: 'Side view along the scan line',
    phase: f.heat ? `scan ${f.scan + 1}: surface heated` : `scan ${f.scan + 1}: cooling and contraction`,
    stages: Array.from({ length: scans }, (_, i) => [`Scan ${i + 1}`, (i + 1) / scans] as [string, number]),
    hud: [
      ['Bend angle', `${r3(f.angle / DEG)}° (≈ ${r3(F.LASER.dAlpha / DEG)}° per scan, enlarged)`],
      ['Direction', 'towards the beam; a small counter-bend appears while heating'],
      ['Forces', 'none from tools: suits prototypes and adjustment'],
    ],
    probe: { rigid: { sheet: t } },
  };
}

// ───────────────────────────── embossing ─────────────────────────────

function embossingScene(p: number): Scene {
  const f = F.embossFrame(p);
  const xs = Array.from({ length: 141 }, (_, i) => lerp(100, 620, i / 140));
  const mid = xs.map((x) => P(x, f.S(x)));
  const st = polylineLength(mid) / 520 - 1;
  const g: Shape[] = [
    poly([...xs.map((x) => P(x, f.L(x))), P(620, 236), P(100, 236)], 'die', { stroke: 'edge', w: 1.2 }),
    sheetBody(mid, F.EMB.t),
    poly([...xs.map((x) => P(x, f.U(x))), P(620, f.gap * 0 + 20 - f.gap * 0.6), P(100, 20 - f.gap * 0.6)], 'tool', { stroke: 'edge', w: 1.2, at: P(100, 20 - f.gap) }),
    box(250, -30 - f.gap * 0.6, 220, 50, 'steel', { stroke: 'edge' }),
    ...(p > 0.2 && p < 0.88 ? [vec(P(360, -50), P(360, -14), 'force', undefined, 2.4)] : []),
    lead(P(140, 60), P(64, 20), 'Male die', 'middle'),
    lead(P(130, 190), P(56, 200), 'Female die', 'middle'),
  ];
  return {
    shapes: [place(g, 20, 66)],
    view: 'Section through the beads',
    phase: p < 0.85 ? 'matched dies close on the sheet' : p < 0.88 ? 'full pressure' : 'dies open',
    stages: [
      ['Close and form', 0.85],
      ['Dwell', 0.88],
      ['Open', 1],
    ],
    hud: [
      ['Line length increase', `${r3(st * 100)} %, taken from the thickness`],
      ['Bead depth', `${r3(F.EMB.A / F.EMB.t)} t`],
      ['Purpose', 'stiffness: second moment of area rises with bead depth'],
    ],
    probe: { rigid: { die: 520 } },
  };
}

// ───────────────────────────── redrawing ─────────────────────────────

function redrawScene(p: number): Scene {
  const { yd, D1, D2, t, H1 } = F.REDRAW;
  const f = F.redrawFrame(p);
  const r2 = D2 / 2 + t / 2;
  const yb = yd + f.h - (t / 2) * (1 - clamp(f.h / 8, 0, 1)); // mid-plane of the cup bottom: flat on the die at first
  const half = (s: number): Pt[] => {
    const pts: Pt[] = [P(cx + s * (r2 - 6), yb), P(cx + s * r2, yb - Math.min(6, f.h * 0.5)), P(cx + s * r2, yd - t / 2 + Math.min(5, f.h * 0.4)), P(cx + s * (r2 + 5), yd - t / 2), P(cx + s * Math.max(r2 + 6, f.Ro - (f.Hold > 0 ? 8 : 0)), yd - t / 2)];
    if (f.Hold > 2) pts.push(P(cx + s * (D1 / 2 - t / 2), yd - t / 2 - 5), P(cx + s * (D1 / 2 - t / 2), yd - t / 2 - f.Hold));
    return pts;
  };
  const sIn = D2 / 2 + t + 1;
  const sOut = D1 / 2 - t - 1;
  const g: Shape[] = [
    ...both((s) => [poly([P(cx + s * (D2 / 2 + t), yd + 8), P(cx + s * (D2 / 2 + t + 8), yd), P(cx + s * 230, yd), P(cx + s * 230, 246), P(cx + s * (D2 / 2 + t), 246)], s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 })]),
    sheetBody([...half(-1).reverse(), ...half(1)], t),
    ...both((s) => [box(s > 0 ? cx + sIn : cx - sOut, yd - t - 130, sOut - sIn, 130, s > 0 ? 'tool2' : 'tool', { stroke: 'edge' })]),
    poly([P(cx - D2 / 2 + 1, yb - t / 2 - 230), P(cx + D2 / 2 - 1, yb - t / 2 - 230), P(cx + D2 / 2 - 1, yb - t / 2 - 6), P(cx + D2 / 2 - 7, yb - t / 2), P(cx - D2 / 2 + 7, yb - t / 2), P(cx - D2 / 2 + 1, yb - t / 2 - 6)], 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }),
    axis(P(cx, -30), P(cx, 262)),
    ...(p > 0.06 && p < 0.94 ? [vec(P(cx + 18, yd + f.h - 140), P(cx + 18, yd + f.h - 96), 'force', undefined, 2.4)] : []),
    lead(P(cx + (sIn + sOut) / 2, yd - 80), P(cx + 190, 30), 'Holding sleeve', 'middle'),
    ...(f.h > 14 ? [dim(P(cx - r2 - 4, yd), P(cx - r2 - 4, yd + f.h), -64, 'h₂')] : []),
  ];
  // area balance
  const bar = (x: number, v: number, name: string, fill: 'work' | 'velocity'): Shape[] => [box(x, 250 - 130 * v, 30, 130 * v, fill, { stroke: 'edge', op: 0.85 }), txt(x + 15, 266, name, 'middle', 'note')];
  const A2 = (Math.PI * D2 * D2) / 4 + Math.PI * D2 * f.h;
  return {
    shapes: [place(g, 20, 42), line([P(560 + 46, 250), P(740, 250)], 'ink', 1), ...bar(624, 1 - A2 / f.Atot, 'old cup', 'work'), ...bar(684, A2 / f.Atot, 'new cup', 'velocity'), txt(670, 92, 'Share of the', 'middle', 'note'), txt(670, 104, 'surface area', 'middle', 'note')],
    view: 'Axial section, direct redrawing',
    phase: f.h <= 0 ? 'first-draw cup placed over the sleeve' : f.Hold > 0 ? 'wall is drawn in over the die radius' : f.h < f.H2 ? 'last of the flange drawn in' : 'redrawn cup',
    stages: [
      ['Locate', 0.06],
      ['Redraw', 0.94],
      ['Done', 1],
    ],
    hud: [
      ['Redraw ratio', `d₁/d₂ = ${r3(D1 / D2)} (limit ≈ 1.2–1.4)`],
      ['Final height', `h₂/h₁ = ${r3(f.H2 / H1)} (area constant)`],
      ['Anneal', 'needed when the total ratio exceeds the LDR'],
    ],
    probe: { rigid: { punch: D2 }, front: f.h },
  };
}

// ───────────────────────────── honeycomb: expansion ─────────────────────────────

function honeycombScene(p: number): Scene {
  const { a, foils, yBase } = F.HONEY;
  const th = lerp(2, 60, EASE.inOut(clamp((p - 0.12) / 0.8, 0, 1))) * DEG;
  const g: Shape[] = [];
  for (let i = 0; i < foils; i++) {
    const pts = F.honeyFoil(i, th);
    g.push(line(pts, 'edge', 3.4, { join: 'miter' }), line(pts, i % 2 ? 'fresh' : 'work', 2, { join: 'miter' }));
    if (i < foils - 1)
      for (let k = 0; k + 1 < pts.length; k++) {
        const seg = k === pts.length - 2 ? 0 : k % 5; // five points per period, the last one repeats as the first of the next
        if (i % 2 === 0 ? seg === 2 : seg === 0) g.push(line([pts[k], pts[k + 1]], 'glue', 3.2));
      }
  }
  const top = F.honeyFoil(foils - 1, th);
  const yT = Math.min(...top.map((q) => q.y));
  // the block gets shorter as it opens: it stays centred between the pulling bars
  const xEnd = top[top.length - 1].x;
  const core = place(g.splice(0), 320 - (F.HONEY.x0 + xEnd) / 2, 0);
  g.push(core, box(100, yT - 18, 440, 13, 'steel', { stroke: 'edge' }), box(100, yBase + 5, 440, 13, 'steel', { stroke: 'edge' }), ...[190, 320, 450].flatMap((x) => [vec(P(x, yT - 22), P(x, yT - 44), 'force'), vec(P(x, yBase + 22), P(x, yBase + 42), 'force')]));
  // relative density of a regular cell: ρ*/ρ = (8/3)(t/a)·… shown for equal walls with doubled bonds
  const dens = (tt: number) => ((2 * tt) / a) * (1 / (Math.sin(th) * (1 + Math.cos(th))));
  const ins: Shape[] = [
    ...[0, 1, 2, 3].map((i) => box(604, 52 + i * 12, 130, 3, 'work', { stroke: 'edge', w: 0.6 })),
    ...[0, 1, 2].flatMap((i) => Array.from({ length: 3 }, (_, k) => box(609 + k * 42 + (i % 2) * 21, 55 + i * 12, 16, 9, 'glue', { stroke: 'none' }))),
    txt(669, 108, 'staggered adhesive lines', 'middle', 'note'),
  ];
  return {
    shapes: [place(g, 0, 46), ...inset(594, 24, 152, 92, 'Bonded stack before pulling', ins), txt(670, 160, `cell angle ${deg(th)}`, 'middle'), txt(670, 178, '60° = regular hexagon', 'middle', 'note')],
    view: 'Plan view of the core',
    phase: th < 3 * DEG ? 'foils stacked and bonded in lines' : th < 59 * DEG ? 'block pulled open' : 'regular hexagonal core',
    stages: [
      ['Stack, bond', 0.12],
      ['Expand', 0.92],
      ['Finished core', 1],
    ],
    hud: [
      ['Foil length', 'constant, so the block gets shorter as it opens'],
      ['Relative density', `≈ ${r3(clamp(dens(0.4) * 100, 0, 100))} % for t/a = 1/60`],
      ['Process', 'expansion: bond first, then stretch (most common)'],
    ],
    probe: { front: th, rigid: { cellWall: a } },
  };
}

// ───────────────────────────── honeycomb: corrugation ─────────────────────────────

function honeycombCorrugationScene(p: number): Scene {
  // the rolls make the profile, the strip runs on over the table, is cut to length and laid on the stack
  const n = 8;
  const rp = 46;
  const pitch = (TAU * rp) / n;
  const A = pitch / 3; // cell wall
  const h = A * 0.866;
  const W = 7 * pitch; // length of one sheet
  const sheets = 6;
  const sx = 482;
  const first = sx + W - 176; // travel until the first sheet is complete
  const fall = 0.62 * W;
  const total = first + (sheets - 1) * W + fall + 0.3 * W;
  const travel = p * total;
  const cuts = Math.max(0, Math.floor((travel - first) / W) + 1);
  const y0 = 118;
  const c1 = P(176, y0 - rp);
  const c2 = P(176, y0 + rp);
  const a = travel / rp;
  /** Trapezoidal profile between two stations; `lead` is the position of a trough. */
  const profile = (xa: number, xb: number, lead: number, y: number, grow = false): Pt[] => {
    const at = (x: number) => {
      const u = mod((x - lead) / pitch, 1);
      return (h / 2) * clamp((Math.abs(u - 0.5) * 4 - 1) * 3, -1, 1);
    };
    const xs = [xa, xb];
    for (let k = Math.floor((xa - lead) / pitch) - 1; lead + k * pitch < xb; k++) for (const u of [1 / 6, 1 / 3, 2 / 3, 5 / 6]) { const x = lead + (k + u) * pitch; if (x > xa && x < xb) xs.push(x); }
    return xs.sort((q, r) => q - r).map((x) => P(x, y + at(x) * (grow ? clamp((x - 160) / 16, 0, 1) : 1)));
  };
  const xEnd = 176 + travel - cuts * W;
  const foil = [P(40, y0), P(161, y0), ...(xEnd > 162 ? profile(162, xEnd, 176 + travel, y0, true) : [])];
  const shapes: Shape[] = [
    poly(gearPts(c1, rp - h * 0.62, h * 1.1, n, a * -1 + Math.PI / 2 - Math.PI / n / 2, 0.46).map((q) => q), 'steel', { stroke: 'edge', w: 1.1 }),
    poly(gearPts(c2, rp - h * 0.62, h * 1.1, n, a - Math.PI / 2 + Math.PI / n / 2, 0.46), 'steel', { stroke: 'edge', w: 1.1 }),
    ...roll(c1, 15, (-a / DEG) % 360, { neck: 5 }),
    ...roll(c2, 15, (a / DEG) % 360, { neck: 5 }),
    ...rotArrow(c1, 28, -0.6, -2.4),
    ...rotArrow(c2, 28, 0.6, 2.4),
    line(foil, 'edge', 3.4, { join: 'miter' }),
    line(foil, 'work', 2, { join: 'miter' }),
    circ(P(40, 118 + 30), 30, 'work', { stroke: 'edge', ball: true }),
    circ(P(40, 118 + 30), 9, 'frame', { stroke: 'edge' }),
    vec(P(74, 100), P(110, 100), 'velocity'),
    lead(P(66, 118), P(66, 60), 'Foil', 'middle'),
    lead(P(c2.x + 34, c2.y + 20), P(258, 252), 'Corrugating rolls in mesh', 'middle'),
    vec(P(sx, 60), P(sx, 96), 'force'),
    txt(sx, 50, 'Cut to length', 'middle'),
  ];
  // stacking with adhesive at the nodes
  const table = 292;
  const yOf = (i: number) => table - 2 - h / 2 - i * (h + 2.4);
  let laid = 0;
  for (let i = 0; i < cuts && i < sheets; i++) {
    const u = clamp((travel - first - i * W) / fall, 0, 1);
    if (u >= 1) laid++;
    const y = lerp(y0, yOf(i), smooth(u));
    // every second sheet is laid half a pitch further, so that crest meets trough
    const slip = (i % 2) * (pitch / 2) * smooth(clamp(u * 1.6, 0, 1));
    const pts = profile(sx + slip, sx + W + slip, sx + slip, y);
    shapes.push(line(pts, 'edge', 3.4, { join: 'miter' }), line(pts, i % 2 ? 'fresh' : 'work', 2, { join: 'miter' }));
    if (u >= 1 && i > 0) for (let k = 0; k <= 7; k++) {
      const xm = sx + slip + k * pitch;
      const xa = Math.max(sx + pitch / 2, xm - A / 2);
      const xb = Math.min(sx + W, xm + A / 2);
      if (xb > xa) shapes.push(line([P(xa, y + h / 2 + 1.2), P(xb, y + h / 2 + 1.2)], 'glue', 2.6));
    }
  }
  shapes.push(box(sx - 24, table, W + 62, 10, 'steel', { stroke: 'edge' }));
  shapes.push(txt(618, 316, 'stacked and bonded at the nodes', 'middle', 'note'));
  return {
    shapes,
    view: 'Corrugating rolls (left) and core build-up (right)',
    phase: cuts === 0 ? 'foil runs through the corrugating rolls' : laid < sheets ? `sheet ${Math.min(sheets, laid + 1)} ${cuts > laid ? 'laid on the stack' : 'corrugated'}` : 'bonded core',
    stages: Array.from({ length: sheets }, (_, i) => [`Sheet ${i + 1}`, (first + i * W + fall) / total] as [string, number]).concat([['Cure', 1]]),
    hud: [
      ['Roll pitch', 'p = 2πR/N fits the hexagon geometry'],
      ['Process', 'corrugate first, then bond: for thick or stiff foils'],
      ['Compare', 'expansion bonds first and stretches afterwards'],
    ],
    probe: { front: travel, rigid: { pitch } },
  };
}

// ───────────────────────────── tailor-welded blanks ─────────────────────────────

function tailorScene(p: number): Scene {
  const weld = ramp(p, 0.04, 0.62);
  const form = smooth(ramp(p, 0.7, 0.98));
  const y0 = 34;
  const y1 = 240;
  const yL = lerp(y0, y1, weld);
  const xw = 170;
  const shapes: Shape[] = [
    box(40, y0, xw - 40, y1 - y0, 'work', { stroke: 'edge', w: 1.1 }),
    box(xw, y0, 130, y1 - y0, 'fresh', { stroke: 'edge', w: 1.1 }),
    ...Array.from({ length: 40 }, (_, k) => lerp(y0, yL, k / 40)).map((y, k) => line(arcPts(xw, y, 3.6, 0.2, Math.PI - 0.2, 6), k / 40 > 0.82 && weld < 1 ? 'heat' : 'edge', 1)),
    ...(weld > 0 && weld < 1 ? [circ(P(xw, yL), 16, { g: 'rad', c: P(xw, yL), r: 16, stops: [[0, '#fff4d8'], [0.3, '#f6b04d', 0.9], [1, '#ef7d2b', 0]] }), vec(P(xw + 34, yL - 20), P(xw + 34, yL + 12), 'velocity')] : []),
    txt(104, y1 + 18, 't₁ (thick)', 'middle'),
    txt(236, y1 + 18, 't₂ (thin)', 'middle'),
    txt(xw, 24, 'Laser butt weld', 'middle'),
  ];
  // keyhole section
  const sx = 420;
  const sy = 96;
  shapes.push(
    box(sx - 90, sy - 12, 90, 24, 'work', { stroke: 'edge', w: 1.1 }),
    box(sx, sy - 4, 90, 16, 'fresh', { stroke: 'edge', w: 1.1 }),
    ...(weld > 0.1 ? [poly([P(sx - 10, sy - 13), P(sx + 8, sy - 5), P(sx + 4, sy + 13), P(sx - 5, sy + 13)], weld < 1 ? 'heat' : 'shade', { stroke: 'edge', w: 0.8 })] : []),
    ...(weld > 0 && weld < 1 ? [poly([P(sx - 9, 34), P(sx + 9, 34), P(sx + 1.5, sy - 9), P(sx - 1.5, sy - 9)], 'force', { op: 0.35 }), box(sx - 12, 16, 24, 18, 'steel', { stroke: 'edge' })] : []),
    txt(sx, sy + 34, 'Section: narrow keyhole weld, small HAZ', 'middle', 'note'),
  );
  // stamped panel: weld line shifts towards the thick side because the thin side strains more
  const py = 232;
  const D = 46 * form;
  const bend = (x: number) => P(x, py + D * smooth(clamp((x - 350) / 40, 0, 1)) * (1 - smooth(clamp((x - 640) / 40, 0, 1))));
  const xsh = 500 - 14 * form;
  const xsA = Array.from({ length: 30 }, (_, i) => lerp(310, xsh, i / 29));
  const xsB = Array.from({ length: 30 }, (_, i) => lerp(xsh, 730, i / 29));
  shapes.push(
    sheetBody(xsA.map(bend), 12, 'work'),
    sheetBody(xsB.map(bend), 7.4, 'fresh'),
    circ(bend(xsh), 5, 'shade', { stroke: 'edge' }),
    ...(form > 0 ? [line([P(500, py - 22), P(500, py + D + 22)], 'muted', 0.9, { dash: '4 3' }), vec(P(500, py - 14), P(xsh - 6, py - 14), 'velocity')] : []),
    txt(520, 306, form > 0 ? 'Stamped blank: the weld line moves to the thick side' : 'Blank ready for stamping', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Plan of the blank, weld section, stamped part',
    phase: weld < 1 ? 'laser butt welding' : form < 1 ? 'stamping the welded blank' : 'finished panel',
    stages: [
      ['Weld', 0.62],
      ['Transfer', 0.7],
      ['Stamp', 1],
    ],
    hud: [
      ['Weld length', `${Math.round(weld * 100)} %`],
      ['Thickness where needed', 'thick at hinges and pillars, thin elsewhere'],
      ['Benefits', 'fewer parts, dies and spot welds, less weight and scrap'],
    ],
    probe: { front: weld + form },
  };
}

export type SheetXMode =
  | 'progressive'
  | 'compound_die'
  | 'transfer_die'
  | 'fine_blanking'
  | 'shaving'
  | 'slitting'
  | 'four_slide'
  | 'flanging'
  | 'roll_forming'
  | 'tube_bending'
  | 'dimpling'
  | 'flaring'
  | 'hemming'
  | 'segmented'
  | 'conv_spinning'
  | 'tube_spinning'
  | 'incremental'
  | 'tube_hydroforming'
  | 'superplastic'
  | 'spf_db'
  | 'explosive'
  | 'electrohydraulic'
  | 'magnetic_pulse'
  | 'peen_forming'
  | 'laser_forming'
  | 'embossing'
  | 'redrawing'
  | 'honeycomb'
  | 'honeycomb_corrugation'
  | 'tailor_welded';

export const SHEETX_SCENES: Record<SheetXMode, (p: number) => Scene> = {
  progressive: progressiveScene,
  compound_die: compoundDieScene,
  transfer_die: transferDieScene,
  fine_blanking: fineBlankingScene,
  shaving: shavingScene,
  slitting: slittingScene,
  four_slide: fourSlideScene,
  flanging: flangingScene,
  roll_forming: rollFormingScene,
  tube_bending: tubeBendingScene,
  dimpling: dimplingScene,
  flaring: flaringScene,
  hemming: hemmingScene,
  segmented: segmentedScene,
  conv_spinning: convSpinScene,
  tube_spinning: tubeSpinScene,
  incremental: incrementalScene,
  tube_hydroforming: tubeHydroScene,
  superplastic: superplasticScene,
  spf_db: spfDbScene,
  explosive: (p) => explosiveScene(p, false),
  electrohydraulic: (p) => explosiveScene(p, true),
  magnetic_pulse: empScene,
  peen_forming: peenScene,
  laser_forming: laserScene,
  embossing: embossingScene,
  redrawing: redrawScene,
  honeycomb: honeycombScene,
  honeycomb_corrugation: honeycombCorrugationScene,
  tailor_welded: tailorScene,
};
