/** Defects of the filling: cold shut, cold shot, misrun. */
import { contour, rounded, type Grid } from '../../core/contour';
import { arcPts, clipBelow, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { P, box, circ, clipAll, clipTo, grain, hash, inset, lead, line, poly, txt, vec } from '../../core/tech';
import { runSection } from '../casting/section';
import { CRYSTAL, dendrite } from './castGas';
import { LIQUID, casting, flask, frozenMetal, gating, heated, openings, pouring, running, type Casting } from './foundry';
import { CH, CRACK, blob, pair, ramp, smooth } from './parts';

/** Rectangle with round corners. */
const rrect = (x: number, y: number, w: number, h: number, r: number): Pt[] => [...arcPts(x + r, y + r, r, Math.PI, 1.5 * Math.PI, 14), ...arcPts(x + w - r, y + r, r, 1.5 * Math.PI, 2 * Math.PI, 14), ...arcPts(x + w - r, y + h - r, r, 0, 0.5 * Math.PI, 14), ...arcPts(x + r, y + h - r, r, 0.5 * Math.PI, Math.PI, 14)];

/** Metal that has lost heat, from hot to nearly solid. */
const COOL: Fill[] = [LIQUID, '#f19e48', '#e18638', '#c96a2c', '#a8623c'];
const SKIN: Fill = '#6f4a35';
/** Colour of a drop on its way from liquid to solid. */
const cooling = (s: number): Fill => (s >= 1 ? 'work' : COOL[Math.min(4, Math.floor(clamp(s, 0, 0.999) * 5))]);

// ───────────────────────────── cold shut ─────────────────────────────

const YP = 190;
const RING = rrect(124, 92, 222, 134, 52);
const CORE = rrect(166, 124, 138, 34, 17);
const DECK = 124; // upper side of the core
const g = gating(46, YP + 12, 12, 124);
const BASE = clipBelow(RING, DECK);
const SEAM = 254;

/** Tongue of metal over the core: surface `h` above the core at the side, blunt nose at xn. dir = 1 from the left. */
function tongue(xn: number, h: number, dir: 1 | -1): Pt[] {
  const x0 = dir > 0 ? 122 : 348;
  const xr = xn - dir * Math.min(Math.abs(xn - x0), 2.6 * h);
  return [P(x0, DECK + 1), P(x0, DECK - h), ...Array.from({ length: 21 }, (_, i) => { const s = Math.sin((i / 20) * (Math.PI / 2)); return P(lerp(xr, xn, s), DECK - h * (1 - s ** 2.6) ** (1 / 2.2)); }), P(xn, DECK + 1)];
}

/** Notches and seam that stay between the two portions: v = share of the full height reached. */
const seamAt = (y: number) => SEAM + 2.2 * Math.sin((y - DECK) * 0.19);
const NOTCH_TOP = (d: number, y: number): Pt[] => [P(SEAM - 8, y - 1), P(SEAM - 3, y + d * 0.45), P(seamAt(y + d), y + d), P(SEAM + 4, y + d * 0.4), P(SEAM + 9, y - 1)];
const NOTCH_LOW: Pt[] = [P(SEAM - 7, DECK + 0.5), P(SEAM - 2, DECK - 3), P(seamAt(DECK - 7), DECK - 7), P(SEAM + 2, DECK - 3), P(SEAM + 7, DECK + 0.5)];

const shutCast = (good: boolean): Casting =>
  casting(`shut ${good}`, () => ({
    x0: 8, y0: 40, w: 352, h: 228, metal: [RING, g.metal], cores: [CORE], air: [g.air],
    start: good ? undefined : (x, y) => (y < DECK + 4 && x > 124 ? 0.965 - 0.09 * Math.exp(-(((x - SEAM) / 17) ** 2)) : 1),
  }));

export const SHUT = { YP, RING, CORE, DECK, SEAM, BASE, g, cast: shutCast, NOTCH_TOP, NOTCH_LOW, seamAt };
export const shutPose = (p: number) => ({
  run: ramp(p, 0, 0.12), fill: ramp(p, 0.09, 0.27), u: ramp(p, 0.52, 0.95), cold: ramp(p, 0.95, 1),
  near: smooth(ramp(p, 0.27, 0.42)) * 0.35 + 0.65 * ramp(p, 0.27, 0.42), rise: smooth(ramp(p, 0.41, 0.5)),
});
/** Metal over the core: two tongues, or one body once they have met. */
export function overCore(good: boolean, near: number, rise: number): { h: number; xl: number; xr: number; tongues: Pt[][]; body: Pt[] } {
  const h = lerp(lerp(2, good ? 17 : 14, Math.min(1, near * 1.6)), DECK - 91, rise);
  const [xl, xr] = [lerp(158, SEAM, near), lerp(312, SEAM, ramp(near, 0.12, 1))];
  // the good one swings up where the waves meet
  const swing = good ? 10 * Math.exp(-5 * rise) * Math.sin(1.2 + 9 * rise) : 0;
  const xs = Array.from({ length: 57 }, (_, i) => 122 + 4 * i);
  return { h, xl, xr, tongues: near < 1 ? [tongue(xl, h, 1), tongue(xr, h, -1)] : [], body: near < 1 ? [] : [P(122, DECK + 26), ...xs.map((x) => P(x, DECK - h - swing * Math.exp(-(((x - SEAM) / 22) ** 2)))), P(348, DECK + 26)] };
}

/** Two fronts seen from close by: they keep their skins, or they fuse. */
function meeting(good: boolean, near: number, u: number): Shape[] {
  const [x0, x1, y0, y1] = [8, 360, 302, 400];
  const [roof, deck] = [y0 + 12, y1 - 13];
  const ym = (roof + deck) / 2;
  const r = (deck - roof) / 2;
  const xs = 184;
  const gap = lerp(196, 0, near); // half distance of the noses
  const solid = ramp(u, 0.05, 0.4);
  const nose = (dir: 1 | -1, back: number): Pt[] => {
    // the noses flatten against each other
    const flat = r * (0.2 + 0.52 * ramp(near, 0.8, 1));
    const xn = xs - dir * (gap + back + 0.8);
    const e = r - flat;
    const a = Array.from({ length: 13 }, (_, i) => { const t = -Math.PI / 2 + (i / 12) * (Math.PI / 2); return P(xn - dir * e * (1 - Math.cos(t)), ym - flat + e * Math.sin(t)); });
    return [P(dir > 0 ? x0 : x1, roof), ...a, ...a.map((q) => P(q.x, 2 * ym - q.y)).reverse(), P(dir > 0 ? x0 : x1, deck)];
  };
  const metal: Shape[] = [];
  if (good) {
    const grid: Grid = { x0, y0, d: 4, nx: 88, ny: 25 };
    const f = new Float32Array(grid.nx * grid.ny);
    const k = 9;
    for (let j = 0; j < grid.ny; j++)
      for (let i = 0; i < grid.nx; i++) {
        const [x, y] = [x0 + (i + 0.5) * 4, y0 + (j + 0.5) * 4];
        const d = (dir: 1 | -1) => Math.hypot(Math.max(0, dir * (x - (xs - dir * (gap - 30 * ramp(near, 0.86, 1) + r)))), y - ym) - r - 5;
        f[j * grid.nx + i] = k * Math.log(Math.exp(-d(1) / k) + Math.exp(-d(-1) / k)) - 0.6 * k * Math.log(2) * ramp(near, 0.7, 1);
      }
    const l = near >= 1 ? [rect(x0, roof, x1 - x0, deck - roof)] : contour(f, grid, 0).map((q) => rounded(q));
    metal.push(...(l.length ? [poly(l[0], LIQUID, { holes: l.slice(1), stroke: '#c96a2c', w: 0.8 })] : []));
  } else {
    for (const dir of [1, -1] as const) {
      metal.push(poly(nose(dir, 0), COOL[3], { stroke: SKIN, w: 3.2 }), poly(nose(dir, 7), COOL[2]), poly(nose(dir, 16), COOL[1]), poly(nose(dir, 28), LIQUID));
      metal.push(...Array.from({ length: 9 }, (_, i) => { const y = roof + 9 + i * 8.4; const q = xs - dir * (gap + 3 + (r * 0.55) * (Math.abs(y - ym) / r) ** 3.4 * (1 - 0.7 * ramp(near, 0.8, 1))); return line([P(q, y), P(q - dir * (8 + 8 * hash(i, 3)), y + 2 * (hash(i, 4) - 0.5))], 'work', 2.2, { op: 0.85 }); }));
      if (solid > 0) metal.push(poly(nose(dir, 0), 'work', { stroke: 'edge', w: 1, op: solid }));
    }
    if (solid >= 1) metal.push(poly([P(xs - 13, roof - 0.5), ...nose(1, 0).slice(4, 13), P(xs - 1, ym), ...nose(1, 0).slice(13, 23), P(xs - 13, deck + 0.5), P(xs + 13, deck + 0.5), ...nose(-1, 0).slice(4, 22).reverse(), P(xs + 13, roof - 0.5)], 'bg', { stroke: CRACK, w: 1.3 }));
  }
  return inset(8, 284, 352, 116, good ? 'Close-up: hot fronts fuse' : 'Close-up: cold fronts with an oxide skin', [
    clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      ...metal,
      ...(good && solid > 0 ? [box(x0, roof, x1 - x0, deck - roof, 'work', { op: solid }), ...Array.from({ length: 44 }, (_, i) => line([P(x0 + 4 + 8 * i, roof), P(x0 + 5 + 8 * i, ym - 1)], 'shade', 0.6, { op: 0.6 * solid })), ...Array.from({ length: 44 }, (_, i) => line([P(x0 + 4 + 8 * i, deck), P(x0 + 5 + 8 * i, ym + 1)], 'shade', 0.6, { op: 0.6 * solid }))] : []),
      box(x0, y0, x1 - x0, roof - y0, 'sand', { stroke: 'edge', w: 0.9 }),
      box(x0, deck, x1 - x0, y1 - deck, 'sand', { stroke: 'edge', w: 0.9 }),
      ...(near > 0 && near < 0.98 ? [vec(P(xs - gap - 78, ym), P(xs - gap - 40, ym), 'velocity', undefined, 2), vec(P(xs + gap + 78, ym), P(xs + gap + 40, ym), 'velocity', undefined, 2)] : []),
    ]),
  ]);
}

export function coldShut(p: number): Scene {
  const { run, fill, u, cold, near, rise } = shutPose(p);
  const col = (good: boolean): Shape[] => {
    const c = shutCast(good);
    const { h, xl, xr, body } = overCore(good, near, rise);
    const over: Shape[] = [];
    if (near > 0) {
      over.push(poly(BASE, LIQUID));
      if (near < 1) for (const [x, dir] of [[xl, 1], [xr, -1]] as const) {
        const layers = good ? [0] : [0, 4, 9, 15].filter((b) => b < Math.abs(x - (dir > 0 ? 130 : 340)));
        layers.forEach((b, i) => over.push(poly(tongue(x - dir * b, Math.max(1, h - 0.28 * b), dir), good ? LIQUID : COOL[3 - i])));
          if (!good) over.push(line(tongue(x, h, dir).slice(1), SKIN, 1.3));
      }
      else {
        // one body of metal
        over.push(poly(body, LIQUID));
        if (!good) over.push(...[[14, 1], [8, 2], [4, 3]].map(([w, k]) => poly([P(SEAM - w, DECK + 1), P(SEAM - w * 0.8, DECK - h), P(SEAM + w, DECK - h), P(SEAM + w * 0.9, DECK + 1)], COOL[k], { op: 0.8 })), poly(NOTCH_TOP(lerp(h * 0.62, 9, rise), DECK - h), 'bg', { stroke: SKIN, w: 1.2 }), poly(NOTCH_LOW, 'bg', { stroke: SKIN, w: 1.2 }), line([P(seamAt(DECK - 7), DECK - 7), P(seamAt(DECK - 14), DECK - 14), P(seamAt(DECK - h + 8), DECK - h + 8)], SKIN, 1.8));
      }
    }
    return [
      ...flask(YP),
      ...heated(c, u, cold),
      ...openings([RING, g.open]),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...g.run(run), ...(near > 0 ? [clipAll([RING], over)] : running(BASE, { x: 124, gate: [g.low, g.high], cores: [CORE] }, fill)), poly(RING, 'none', { stroke: 'edge', w: 1.1 })]),
      ...(good || u <= 0 ? [] : [poly(NOTCH_TOP(9, 92), 'bg', { stroke: 'force', w: 1.3 }), poly(NOTCH_LOW, 'bg', { stroke: 'force', w: 1.3 }), line([P(seamAt(DECK - 7), DECK - 7), P(seamAt(DECK - 12), DECK - 12), P(seamAt(DECK - 18), DECK - 18), P(seamAt(101), 101)], 'force', 1.8)]),
      poly(CORE, 'sand', { stroke: 'edge', w: 1.1 }),
      ...pouring(46, ramp(p, 0, 0.5)),
      ...meeting(good, near, u),
    ];
  };
  return {
    shapes: pair(
      [...col(false), lead(P(210, 146), P(210, 252), 'Core', 'middle'), ...(p > 0.42 ? [lead(P(SEAM, 108), P(306, 40), 'Cold shut', 'middle')] : []), txt(184, 418, 'The two streams have lost their heat on the way round the core:'), txt(184, 433, 'they touch, but they do not fuse', 'middle', 'note')],
      [...col(true), lead(P(210, 146), P(210, 252), 'Core', 'middle'), txt(184, 418, 'Hotter metal, faster pouring, shorter way:'), txt(184, 433, 'both streams are still liquid and become one', 'middle', 'note')],
      'Cold melt', 'Hot melt', 92, CH,
    ),
    view: 'Section, sand mould with a core',
    phase: p < 0.27 ? 'the mould fills from below' : near < 1 ? 'two streams run over the core' : u <= 0 ? 'the streams meet' : u < 1 ? 'solidification' : 'solid casting',
    stages: [['Fill', 0.27], ['Two streams', 0.42], ['Meet', 0.52], ['Freeze', 0.95], ['Cold', 1]],
    hud: [['Defect class', 'discontinuity: seam without fusion'], ['Cause', 'streams freeze before they meet'], ['Remedy', 'higher pouring temperature, better gating']],
  };
}

// ───────────────────────────── cold shot ─────────────────────────────

const YS = 164;
const PILL = rrect(112, 104, 236, 116, 48);
const gs = gating(46, YS + 12, 12, 112);
/** Drops: rest place, radius, leaves the jet at, flies for, highest point above the straight way; the first ones stick to the roof. */
const SHOTS: [number, number, number, number, number, number][] = [
  [166, 109, 4.6, 0.115, 0.05, 6], [194, 108.5, 5.4, 0.13, 0.055, 8], [228, 108, 4.4, 0.15, 0.06, 8], [146, 122, 4.8, 0.14, 0.045, 4], [252, 128, 5, 0.165, 0.085, 46], [212, 136, 5.6, 0.185, 0.08, 44], [178, 134, 4.8, 0.205, 0.07, 36], [280, 118, 4.2, 0.175, 0.09, 40], [158, 146, 4.4, 0.225, 0.06, 26],
];
const JET = P(140, 182);
const shotCast = (good: boolean): Casting =>
  casting(`shot ${good}`, () => ({ x0: 8, y0: 40, w: 352, h: 228, metal: [PILL, gs.metal], air: [gs.air], start: good ? undefined : (x, y) => { const s = SHOTS.find((q) => Math.hypot(q[0] - x, q[1] - y) < q[2]); return s ? 0.5 : 1; } }));

export const SHOT = { YS, PILL, g: gs, cast: shotCast, JET, entry: (good: boolean) => (good ? { x: 112, gate: [gs.low, gs.high] as [number, number], v: 260, T: 3 } : { x: 112, gate: [gs.low, gs.high] as [number, number] }) };
export const shotPose = (p: number) => ({ run: ramp(p, 0, 0.12), fill: ramp(p, 0.09, 0.42), u: ramp(p, 0.46, 0.95), cold: ramp(p, 0.95, 1) });
/** Drops of the splattering metal: s = flight, k = how far they are frozen; `top` = surface of the melt. */
export const shotDrops = (p: number, top?: (x: number) => number) => SHOTS.flatMap(([x, y, r, t0, tf, up], i) => {
  const s = ramp(p, t0, t0 + tf);
  if (s <= 0) return [];
  // flight, then at rest on the roof, or carried by the surface until it lies in its place
  const land = up < 10 ? y : Math.max(y, Math.min(200, top ? top(x) : y));
  return [{ q: P(lerp(JET.x, x, s), lerp(JET.y, land, s) - 4 * up * s * (1 - s)), r, s, i, k: clamp(0.1 + 1.05 * ramp(p, t0, t0 + tf + 0.03), 0, 1) }];
});

function shotDetail(good: boolean, p: number, u: number): Shape[] {
  const [x0, x1, y0, y1] = [8, 360, 302, 400];
  const solid = ramp(u, 0.1, 0.7);
  const c = P(184, 352);
  if (good) {
    // calm surface that rises with the metal below it
    const y = lerp(y1 - 14, y0 + 10, ramp(p, 0.09, 0.4));
    const top = Array.from({ length: 45 }, (_, i) => P(x0 + 8 * i, y + 1.6 * Math.sin(i * 0.42 - p * 60) * (1 - ramp(p, 0.38, 0.46))));
    return inset(8, 284, 352, 116, 'Close-up: calm surface', [clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      ...(p > 0.08 ? [poly([...top, P(x1, y1), P(x0, y1)], LIQUID), line(top, '#ffe6b8', 1.8), ...(u > 0 ? [poly([...top, P(x1, y1), P(x0, y1)], 'work', { stroke: 'edge', w: 1, op: solid }), clipTo([...top, P(x1, y1), P(x0, y1)], grainsIn(x0, y0, x1, y1, solid))] : []), ...(u <= 0 && p < 0.42 ? [56, 126, 196, 266, 324].map((x) => vec(P(x - 14, y + 20), P(x + 14, y + 20), 'velocity', undefined, 1.8)) : [])] : []),
    ])]);
  }
  const fly = ramp(p, 0.1, 0.24); // the drop comes in
  const sunk = ramp(p, 0.24, 0.34);
  const s = clamp(ramp(p, 0.1, 0.3) * 1.2, 0, 1);
  const q = P(lerp(60, c.x, fly), lerp(366, c.y, fly) - 4 * 30 * fly * (1 - fly));
  const y = lerp(y1 + 6, y0 - 6, ramp(p, 0.2, 0.38));
  const ball = blob(q, 26, 25, 5, 0.05, 26);
  return inset(8, 284, 352, 116, 'Close-up: solid globule in the melt', [clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
    ...(p > 0.2 ? [poly([...Array.from({ length: 45 }, (_, i) => { const x = x0 + 8 * i; return P(x, y + 1.8 * Math.sin(i * 0.5 - p * 70) - 7 * Math.exp(-(((x - c.x) / 34) ** 2)) * (1 - sunk)); }), P(x1, y1), P(x0, y1)], LIQUID)] : []),
    ...(sunk > 0 ? [38, 33, 29].map((r, i) => circ(q, 24 + (r - 24) * sunk, COOL[i + 1], { op: 0.7 })) : []),
    ...(u > 0 ? [box(x0, y0, x1 - x0, y1 - y0, 'work', { op: solid }), ...grainsIn(x0, y0, x1, y1, solid)] : []),
    poly(ball, cooling(s), { stroke: SKIN, w: 3.4 }),
    ...(s >= 1 ? Array.from({ length: 11 }, (_, i) => { const a = i * 0.571; return line([P(q.x + 23 * Math.cos(a), q.y + 23 * Math.sin(a)), P(q.x + 5 * Math.cos(a + 0.2), q.y + 5 * Math.sin(a + 0.2))], 'shade', 0.9); }) : []),
    ...(sunk >= 1 ? [line(arcPts(q.x, q.y, 27.5, 0.5, 5.4, 40), CRACK, 1.8)] : []),
  ]), ...(sunk >= 1 ? [lead(P(q.x + 19, q.y - 19), P(258, 316), 'oxide shell', 'start')] : [])]);
}
/** Equiaxed grains of the frozen melt. */
const grainsIn = (x0: number, y0: number, x1: number, y1: number, op: number): Shape[] => (op <= 0 ? [] : Array.from({ length: Math.floor((x1 - x0) / 20) + 1 }, (_, i) => Array.from({ length: Math.floor((y1 - y0) / 18) + 1 }, (_, j) => poly(grain(P(x0 + 20 * (i + (j % 2) / 2), y0 + 18 * j + 6), 11.5, i * 13 + j), 'none', { stroke: 'shade', w: 0.7, op: 0.8 * op }))).flat());

export function coldShot(p: number): Scene {
  const { run, fill, u, cold } = shotPose(p);
  const col = (good: boolean): Shape[] => {
    const c = shotCast(good);
    const e = SHOT.entry(good);
    const top = !good && u <= 0 && fill > 0 ? runSection(PILL, e, fill).top : undefined;
    const drops: Shape[] = good ? [] : shotDrops(p, top).flatMap(({ q, r, s, i, k }) => {
      const wet = u <= 0 && top && s >= 1 && top(q.x) < q.y - r;
      const ball = blob(q, r * (1 + 0.25 * Math.sin(Math.PI * s) * (s < 1 ? 1 : 0)), r, i + 3, 0.09, 14);
      return [...(wet ? [circ(q, r + 4, COOL[2], { op: 0.45 }), circ(q, r + 2, COOL[3], { op: 0.5 })] : []), poly(ball, cooling(k), { stroke: s < 1 ? SKIN : 'force', w: s < 1 ? 0.8 : 1.3 })];
    });
    return [
      ...flask(YS),
      ...heated(c, u, cold),
      ...openings([PILL, gs.open]),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...gs.run(run), ...running(PILL, e, fill)]),
      clipTo(PILL, drops),
      // spray of the hard jet
      ...(!good && p > 0.1 && p < 0.27 ? [clipTo(PILL, Array.from({ length: 16 }, (_, i) => { const s = (p * 26 + hash(i, 1)) % 1; const a = -0.25 - 1.15 * hash(i, 2); const v = 62 + 40 * hash(i, 3); return circ(P(JET.x + v * Math.cos(a) * s, JET.y + v * Math.sin(a) * s + 60 * s * s), 0.8 + 0.9 * hash(i, 4), COOL[Math.floor(3 * s)], { op: 1 - s * s }); }))] : []),
      ...pouring(46, ramp(p, 0, 0.42)),
      ...shotDetail(good, p, u),
    ];
  };
  return {
    shapes: pair(
      [...col(false), ...(p > 0.22 ? [lead(P(194, 108.5), P(306, 40), 'Cold shots', 'middle')] : []), txt(184, 418, 'The metal splatters when it enters the mould:'), txt(184, 433, 'drops freeze in the air and are caught in the casting', 'middle', 'note')],
      [...col(true), txt(184, 418, 'Slow, smooth entry of the metal:'), txt(184, 433, 'no splashing, no early solid globules', 'middle', 'note')],
      'Metal splatters', 'Calm filling', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: p < 0.24 ? 'the metal enters the mould' : p < 0.46 ? 'the level rises over the globules' : u < 1 ? 'solidification' : 'solid casting',
    stages: [['Pour', 0.24], ['Fill', 0.46], ['Freeze', 0.95], ['Cold', 1]],
    hud: [['Defect class', 'discontinuity: globules without bond'], ['Cause', 'splattering during pouring'], ['Remedy', 'gating system without splashing, lower drop height']],
  };
}

// ───────────────────────────── misrun ─────────────────────────────

const YM = 170;
const [A0, A1] = [218, 348]; // thin arm
const [H0, H1] = [162, 178];
const gm = gating(46, YM + 12, 12, 106);
const BODY = rrect(106, 122, 114, 96, 10);
const STOP = 300;
const ARM = [P(A0 + 2.5, H0), P(A1 - 4, H0), P(A1, H0 + 4), P(A1, H1 - 4), P(A1 - 4, H1), P(A0 + 2.5, H1)];
/** Body with the arm filled up to x, blunt nose. */
const withArm = (x: number): Pt[] => {
  const i = BODY.findIndex((q, k) => q.x > A0 && q.y > 126 && BODY[(k + 1) % BODY.length].y > q.y + 20);
  const nose = x >= A1 ? [P(A1 - 4, H0), P(A1, H0 + 4), P(A1, H1 - 4), P(A1 - 4, H1)] : arcPts(x - 8, YM, 8, -Math.PI / 2, Math.PI / 2, 10);
  return [...BODY.slice(0, i + 1), P(BODY[i].x, H0), ...nose, P(BODY[i].x, H1), ...BODY.slice(i + 1)];
};
const runCast = (good: boolean): Casting =>
  casting(`misrun ${good}`, () => ({ x0: 8, y0: 40, w: 352, h: 228, metal: [withArm(good ? A1 : STOP), gm.metal], air: [gm.air], start: (x) => (good ? 1 - 0.03 * ramp(x, A0, A1) : 0.99 - 0.115 * ramp(x, A0, STOP)) }));

export const MIS = { YP: YM, BODY, ARM, STOP, A0, A1, H0, H1, g: gm, withArm, cast: runCast };
export function misPose(p: number) {
  const fill = ramp(p, 0.09, 0.44);
  const e = { x: 106, gate: [gm.low, gm.high] as [number, number] };
  // the arm starts when the level in the body reaches it
  return { run: ramp(p, 0, 0.12), fill, u: ramp(p, 0.47, 0.95), cold: ramp(p, 0.95, 1), e, level: fill > 0 ? runSection(BODY, e, fill).top(206) : 999, s: ramp(p, 0.235, 0.44) };
}
/** Metal in the thin arm: tip at xn, height h; `nose` = its outline, b behind the tip. */
export function armAt(good: boolean, s: number, level: number) {
  const xn = good ? lerp(A0 - 6, A1 + 6, s ** 0.9) : lerp(A0 - 6, STOP, 1 - (1 - s) ** 2.4);
  const h = clamp(lerp(5, 15.5, Math.max(ramp(s, 0, 0.4), ramp(H1 - level, 0, 20))), 2, H1 - H0);
  const nose = (b: number, th: number): Pt[] => [P(A0 - 8, H1), P(A0 - 8, H1 - th), P(xn - b - th * 0.8, H1 - th), ...Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2 + 0.35); return P(xn - b - th * 0.8 + th * 0.8 * Math.cos(a), H1 - th * 0.52 + th * 0.48 * Math.sin(a)); }), P(xn - b - 1, H1)];
  return { xn, h, nose };
}

/** Tip of the metal in the thin arm from close by. */
function tip(good: boolean, s: number, u: number): Shape[] {
  const [x0, x1, y0, y1] = [8, 360, 302, 400];
  const [roof, deck] = [y0 + 14, y1 - 15];
  const ym = (roof + deck) / 2;
  const r = (deck - roof) / 2;
  const xn = good ? lerp(x0 - 20, x1 + 50, s) : lerp(x0 - 20, 262, 1 - (1 - s) ** 2.2);
  const jam = good ? 0 : ramp(s, 0.3, 1);
  const metal = [P(x0 - 40, roof), P(xn - r, roof), ...arcPts(xn - r, ym, r, -Math.PI / 2, Math.PI / 2, 16), P(xn - r, deck), P(x0 - 40, deck)];
  const solid = ramp(u, 0, good ? 0.6 : 0.16);
  const stems = Array.from({ length: 24 }, (_, i) => x0 + 4 + i * 15);
  const long = (x: number) => (good ? 0 : clamp((xn - 14 - x) / 90, 0, 1) ** 0.6 * jam * r * 0.98);
  return inset(8, 284, 352, 116, good ? 'Close-up: the tip is still liquid' : 'Close-up: crystals block the tip', [
    clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      ...(s > 0 ? [clipTo(metal, [
        box(x0, roof, x1 - x0, deck - roof, good ? LIQUID : COOL[Math.min(2, Math.floor(jam * 3))]),
        ...(solid > 0 ? [box(x0, roof, x1 - x0, deck - roof, 'work', { op: solid })] : []),
        ...(good ? [] : stems.flatMap((x, i) => [...dendrite(x, roof, long(x) * (0.8 + 0.25 * hash(i, 1)), 1, 7, i, 2.4), ...dendrite(x + 7, deck, long(x) * (0.8 + 0.25 * hash(i, 2)), -1, 7, i + 40, 2.4)])),
        // loose crystals are carried to the tip and pile up there
        ...(good ? [] : Array.from({ length: 34 }, (_, i) => { const t = ramp(jam, hash(i, 5) * 0.7, hash(i, 5) * 0.7 + 0.3); const d = 5 + 46 * hash(i, 6) ** 1.3; const w = Math.sqrt(Math.max(0, 1 - ((r - Math.min(r, d)) / r) ** 2)); return t > 0 ? poly(blob(P(lerp(x0, xn - d, t), ym + (2 * hash(i, 7) - 1) * (r * w - 4)), 4.6, 4.2, i, 0.3, 8), 'work', { stroke: CRYSTAL, w: 0.7 }) : box(0, 0, 0, 0, 'none'); })),
        ...(good && solid > 0 ? Array.from({ length: 46 }, (_, i) => [line([P(x0 + 4 + 8 * i, roof), P(x0 + 5 + 8 * i, ym - 1)], 'shade', 0.6, { op: 0.6 * solid }), line([P(x0 + 4 + 8 * i, deck), P(x0 + 5 + 8 * i, ym + 1)], 'shade', 0.6, { op: 0.6 * solid })]).flat() : []),
      ]), line(metal.slice(1, -1), good ? '#c96a2c' : SKIN, good ? 1 : 1 + 2.2 * jam)] : []),
      box(x0, y0, x1 - x0, roof - y0, 'sand', { stroke: 'edge', w: 0.9 }),
      box(x0, deck, x1 - x0, y1 - deck, 'sand', { stroke: 'edge', w: 0.9 }),
      ...(s > 0.02 && s < 0.97 && xn - r > 70 ? [vec(P(Math.min(xn, x1) - r - 40, ym), P(Math.min(xn, x1) - r - 40 + (good ? 44 : lerp(44, 14, jam)), ym), 'velocity', undefined, 2.2)] : []),
    ]),
  ]);
}

export function misrun(p: number): Scene {
  const { run, fill, u, cold, e, level, s } = misPose(p);
  const col = (good: boolean): Shape[] => {
    const c = runCast(good);
    const { xn, h, nose } = armAt(good, s, level);
    const arm: Shape[] = s > 0 ? (good ? [0] : [0, 7, 18, 34]).filter((b) => xn - b > A0 - 2).map((b, i) => poly(nose(b, h - (b ? 1.2 + 0.05 * b : 0)), good ? LIQUID : COOL[Math.max(0, Math.min(3, Math.round(1 + 2.4 * s)) - i)], good || i ? {} : { stroke: SKIN, w: 0.6 + 0.9 * s })) : [];
    return [
      ...flask(YM),
      ...heated(c, u, cold),
      ...openings([withArm(A1), gm.open]),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...gm.run(run), ...running(BODY, e, fill), clipTo(ARM, arm)]),
      ...(!good && s >= 1 ? [poly([...arcPts(STOP - 8, YM, 8, -Math.PI / 2, Math.PI / 2, 10), ...[P(A1 - 4, H1), P(A1, H1 - 4), P(A1, H0 + 4), P(A1 - 4, H0)]], 'bg', { stroke: 'force', w: 1.6 })] : []),
      ...pouring(46, ramp(p, 0, 0.44)),
      ...tip(good, s, u),
    ];
  };
  return {
    shapes: pair(
      [...col(false), ...(s >= 1 ? [lead(P(326, YM), P(306, 40), 'Misrun', 'middle')] : []), txt(184, 418, 'The thin section takes the heat out of the metal:'), txt(184, 433, 'it is solid before the cavity is full', 'middle', 'note')],
      [...col(true), txt(184, 418, 'Higher pouring temperature and fluidity:'), txt(184, 433, 'the metal reaches the end of the thin section', 'middle', 'note')],
      'Cold melt, low fluidity', 'Hot melt, high fluidity', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: s <= 0 ? 'the thick part fills' : s < 1 ? 'the metal runs into the thin section' : u < 1 ? 'solidification' : 'solid casting',
    stages: [['Thick part fills', 0.235], ['Thin section', 0.46], ['Freeze', 0.95], ['Cold', 1]],
    hud: [['Defect class', 'incomplete casting'], ['Cause', 'solid before the cavity is full'], ['Remedy', 'hotter melt, faster pouring, thicker section']],
  };
}

