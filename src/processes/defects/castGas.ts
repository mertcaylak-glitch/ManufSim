/** Gas defects: sand blow and pin holes. */
import type { Pt } from '../../core/geometry2d';
import { lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { P, TAU, box, circ, clipTo, hash, inset, lead, line, poly, scatter, txt, vec } from '../../core/tech';
import { rrect } from '../casting/parts';
import { LIQUID, casting, drift, flask, frozenMetal, gating, heated, openings, pouring, running, type Casting } from './foundry';
import { CH, blob, pair, ramp, smooth } from './parts';

// ───────────────────────────── sand blow ─────────────────────────────

const XB = 236; // axis of the block
const TOP = 98;
const YP = 198;
const BLOCK = rrect(150, TOP, 172, 134, 8);
const g = gating(46, YP + 12, 12, 150);
/** Vent holes of the dry mould. */
const VENTS = [186, 236, 286].map((x) => rect(x - 2.2, 50, 4.4, 42));

/** Gas balloon under the top wall: a circle cut by the wall, wobbling when it takes up a bubble. */
function balloon(r: number, wobble = 0): Pt[] {
  const [a, b] = [r * (1 + wobble), r * (1 - wobble)];
  const cy = TOP + 0.8 * b;
  const c0 = Math.asin(0.8);
  return Array.from({ length: 41 }, (_, i) => {
    const t = -c0 + (i / 40) * (Math.PI + 2 * c0);
    return P(XB + a * Math.cos(t), Math.max(TOP - 0.5, cy + b * Math.sin(t)));
  });
}
const BALLOON = balloon(23);

/** Bubbles that form at the sand walls, let go and rise into the balloon: [x, y, size, appears, lets go, arrives]. */
const BUBBLES: [number, number, number, number, number, number][] = [
  [196, 232, 6.5, 0.24, 0.31, 0.4], [280, 232, 5.5, 0.27, 0.34, 0.43], [322, 172, 5, 0.29, 0.355, 0.42], [222, 232, 6, 0.33, 0.385, 0.46], [150, 150, 4.6, 0.31, 0.37, 0.44], [262, 232, 5, 0.36, 0.41, 0.485],
];

const blowCast = (good: boolean): Casting =>
  casting(`blow ${good}`, () => ({ x0: 8, y0: 40, w: 352, h: 228, metal: [BLOCK, g.metal], cores: good ? [] : [BALLOON], air: [g.air, ...(good ? [] : [BALLOON])] }));

export const BLOW = { YP, TOP, XB, BLOCK, BALLOON, VENTS, g, cast: blowCast, balloon };

/** State at the time p: filling, freezing, size and wobble of the balloon, steam. */
export function blowPose(p: number) {
  // the balloon grows with every bubble and with the gas of the cope
  const taken = BUBBLES.reduce((s, b) => s + b[2] ** 2 * smooth(ramp(p, b[5] - 0.01, b[5] + 0.02)), 0) / BUBBLES.reduce((s, b) => s + b[2] ** 2, 0);
  const size = Math.sqrt(0.35 * ramp(p, 0.35, 0.46) + 0.65 * taken);
  const u = ramp(p, 0.46, 0.95);
  const shake = u > 0 ? 0 : BUBBLES.reduce((s, b) => { const t = (p - b[5]) * 60; return s + (t > 0 ? 0.13 * Math.exp(-0.9 * t) * Math.sin(5 * t) : 0); }, 0);
  const bubbles = u > 0 ? [] : BUBBLES.filter((b) => p > b[3] && p < b[5] + 0.004).map((b) => {
    const s = smooth(ramp(p, b[3], b[4]));
    const q = ramp(p, b[4], b[5]) ** 1.25;
    const rise = q > 0 ? 1 : 0;
    const y = lerp(b[1] - (b[1] > 200 ? 0.7 : 0) * b[2] * s, TOP + 34 * size + 3, q);
    const x = lerp(b[0] + (b[0] < 160 ? b[2] : b[0] > 320 ? -b[2] : 0), XB + 6 * (hash(b[0], 1) - 0.5), q) + rise * 5 * Math.sin(16 * q + b[0]) * (1 - q);
    return { x, y, a: b[2] * s * (1 + 0.22 * rise), b: b[2] * s * (1 - 0.18 * rise) };
  });
  return { run: ramp(p, 0, 0.12), fill: ramp(p, 0.09, 0.36), u, cold: ramp(p, 0.95, 1), size, shake, bubbles, steam: p > 0.14 && p < 0.62 };
}

/** Sand grains around a pore opening, seen from close by. */
function pores(good: boolean, t: number, p: number, u: number): Shape[] {
  const [x0, x1, y0, ym, y1] = [8, 360, 302, 360, 400];
  const r = good ? 9.5 : 10.5;
  const pitch = good ? 25 : 21.6;
  const rows = 4;
  const grains = Array.from({ length: rows }, (_, j) => Array.from({ length: 19 }, (_, i) => P(x0 - 6 + (i + (j % 2) / 2) * pitch + 2.4 * (hash(i, j) - 0.5), ym - r * 0.55 - j * pitch * 0.82 + 2 * (hash(i, j + 9) - 0.5)))).flat();
  const swell = (i: number) => smooth(((t * 1.4 + i * 0.37) % 1) ** 0.8);
  const wet = p > 0.2 && u < 0.3;
  const caps = good || p < 0.2 ? [] : [42, 106, 170, 234, 298, 340].map((x, i) => { const s = lerp(swell(i), 1, ramp(u, 0, 0.3)) * ramp(p, 0.2, 0.3); return P(x, 2 + 15 * s); });
  const meniscus = [P(x0, y1), P(x0, ym), ...caps.flatMap((c) => Array.from({ length: 9 }, (_, i) => P(c.x - 11 * Math.cos((i * Math.PI) / 8), ym + c.y * Math.sin((i * Math.PI) / 8)))), P(x1, ym), P(x1, y1)];
  return inset(8, 284, 352, 116, good ? 'Close-up: dry sand with open pores' : 'Close-up: wet, dense sand', [
    clipTo(rect(x0 + 1, y0, x1 - x0 - 2, y1 - y0 - 1), [
      box(x0, y0, x1 - x0, y1 - y0, good ? 'bg' : '#9ccbe6', good ? {} : { op: 0.55 }),
      poly(meniscus, LIQUID, { stroke: '#8f4514', w: 0.8 }),
      ...(u > 0 ? [poly(meniscus, 'work', { stroke: 'edge', w: 1, op: ramp(u, 0, 0.45) })] : []),
      ...(good ? [] : grains.map((q) => circ(q, r + 2.1, 'none', { stroke: '#4f9fd0', w: 2.4, op: 0.75 }))),
      ...grains.map((q, i) => poly(blob(q, r, r * 0.95, i, 0.1, 11), 'sand', { stroke: 'edge', w: 0.8 })),
      ...(good && wet ? [30, 92, 155, 217, 280, 330].flatMap((x, i) => drift(P(x, ym - 2), P(x + 6, y0 - 4), t * 1.6, 5, i, 1.9)) : []),
      ...(!good && wet ? caps.map((c, i) => vec(P(c.x, ym - 30), P(c.x, ym - 6 + 5 * swell(i)), 'velocity', undefined, 1.8)) : []),
    ]),
    txt(x1 - 8, y1 - 8, u > 0.45 ? 'casting' : 'melt', 'end', 'on'),
  ]);
}

export function sandBlow(p: number): Scene {
  const { run, fill, u, cold, size, shake, bubbles, steam } = blowPose(p);
  const col = (good: boolean): Shape[] => {
    const c = blowCast(good);
    const open = [BLOCK, g.open];
    return [
      ...flask(YP, { damp: !good }),
      ...(good ? VENTS.map((v) => poly(v, 'bg', { stroke: 'edge', w: 0.9 })) : []),
      ...heated(c, u, cold),
      ...openings(open),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...g.run(run), ...running(BLOCK, { x: 150, gate: [g.low, g.high] }, fill)]),
      ...(good
        ? steam ? VENTS.flatMap((v, i) => [...drift(P(v[0].x + 2.2, 94), P(v[0].x + 2.2, 38), p * 9, 6, i + 3, 1.9), vec(P(v[0].x + 2.2, 44), P(v[0].x + 2.2, 28), 'velocity', undefined, 1.8)]) : []
        : [
            // steam is held in the sand and presses on the walls
            ...(steam ? [...drift(P(XB - 60, 66), P(XB - 20, 94), p * 5, 6, 1), ...drift(P(XB + 60, 64), P(XB + 18, 94), p * 5, 6, 2), ...drift(P(346, 150), P(325, 160), p * 5, 4, 5), ...drift(P(230, 256), P(230, 236), p * 5, 4, 6), vec(P(XB, 60), P(XB, 92), 'velocity', undefined, 2.2)] : []),
            ...bubbles.map((q) => poly(Array.from({ length: 20 }, (_, i) => P(q.x + q.a * Math.cos((i * TAU) / 20), q.y + q.b * Math.sin((i * TAU) / 20))), 'bg', { stroke: 'edge', w: 1 })),
            ...(size > 0.12 ? [poly(u > 0 ? BALLOON : balloon(23 * size, shake), 'bg', { stroke: 'force', w: 1.5 })] : []),
          ]),
      ...pouring(46, ramp(p, 0, 0.36)),
      ...pores(good, p * 6, p, u),
    ];
  };
  return {
    shapes: pair(
      [...col(false), ...(size > 0.6 ? [lead(P(XB + 8, TOP + 18), P(306, 40), 'Sand blow', 'middle')] : []), txt(184, 418, 'The water in the sand turns to steam that cannot leave:'), txt(184, 433, 'it blows into the melt and collects under the top surface', 'middle', 'note')],
      [...col(true), lead(P(286, 70), P(326, 40), 'Vents', 'middle'), txt(184, 418, 'Permeable sand and vent holes, little moisture:'), txt(184, 433, 'steam and gas leave through the mould, not the metal', 'middle', 'note')],
      'Wet, dense sand', 'Dry, vented sand', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: p < 0.2 ? 'the mould fills' : p < 0.46 ? 'mould gas is released' : u < 1 ? 'solidification' : 'solid casting',
    stages: [['Fill', 0.24], ['Mould gas is released', 0.46], ['Freeze', 0.95], ['Cold', 1]],
    hud: [['Defect class', 'cavity: one balloon-shaped gas hole'], ['Cause', 'mould gases released during pouring'], ['Remedy', 'permeability, vents, less moisture and binder']],
  };
}

// ───────────────────────────── pin holes ─────────────────────────────

const PY = 172;
const SLAB = rrect(116, 100, 228, 124, 16);
const g2 = gating(46, PY + 12, 12, 116);
const pinCast = (): Casting => casting('pin', () => ({ x0: 8, y0: 40, w: 352, h: 228, metal: [SLAB, g2.metal], air: [g2.air] }));

interface Pore { c: Pt; a: number; r: number; u: number }
/** Pores between the crystals, a little below the surface; each one is closed in when the front has passed. */
function poresOf(c: Casting): Pore[] {
  return c.f.grains.filter((q) => q[0].p.x > 112 && q.length > 8).flatMap((q, i) => {
    if (hash(i, 4) < 0.45) return [];
    const k = Math.min(q.length - 2, 3 + Math.floor(3.2 * hash(i, 6)));
    const [a, b] = [q[k - 1].p, q[k + 1].p];
    return [{ c: q[k].p, a: Math.atan2(b.y - a.y, b.x - a.x), r: 1.5 + 2 * hash(i, 8), u: q[k].u }];
  });
}
export const PIN = { YP: PY, SLAB, g: g2, cast: pinCast, poresOf };
export const pinPose = (p: number) => ({ run: ramp(p, 0, 0.12), fill: ramp(p, 0.09, 0.36), u: ramp(p, 0.38, 0.95), cold: ramp(p, 0.95, 1) });
const oval = (c: Pt, a: number, l: number, w: number, n = 16): Pt[] => Array.from({ length: n }, (_, i) => { const t = (i * TAU) / n; return P(c.x + l * Math.cos(t) * Math.cos(a) - w * Math.sin(t) * Math.sin(a), c.y + l * Math.cos(t) * Math.sin(a) + w * Math.sin(t) * Math.cos(a)); });
const GAS: Fill = '#2b6f9e';

/** Outline of the crystals, readable on the metal in both themes. */
export const CRYSTAL = '#4b5a6b';

/** Crystal that grows from a wall: stem with side arms, L long. */
export function dendrite(x: number, y: number, L: number, dir: 1 | -1, reach: number, seed: number, w = 3): Shape[] {
  if (L < 2) return [];
  const out: Shape[] = [];
  const n = Math.floor(L / 6.2);
  for (let i = 1; i <= n; i++) {
    const s = i * 6.2;
    const arm = Math.min(reach * (0.8 + 0.2 * hash(i, seed)), (L - s) * 0.62);
    if (arm < 1.2) continue;
    for (const k of [-1, 1]) out.push(poly([P(x, y + dir * (s - 1.5)), P(x + k * arm, y + dir * (s + arm * 0.42)), P(x + k * arm * 0.94, y + dir * (s + arm * 0.42 + 1.6)), P(x, y + dir * (s + 1.7))], 'work', { stroke: CRYSTAL, w: 0.55 }));
  }
  return [...out, poly([P(x - w, y), P(x - w * 0.62, y + dir * L * 0.8), P(x, y + dir * L), P(x + w * 0.62, y + dir * L * 0.8), P(x + w, y)], 'work', { stroke: CRYSTAL, w: 0.6 })];
}

function crystals(good: boolean, u: number, t: number): Shape[] {
  const [x0, x1, y0, y1] = [8, 236, 302, 400];
  const wall = y0 + 13;
  const L = 82 * Math.min(1, u * 1.25) ** 0.6;
  const pitch = 25;
  const stems = Array.from({ length: 10 }, (_, i) => x0 + 4 + i * pitch);
  const front = wall + L;
  const gas = scatter(x0 + 4, wall + 6, x1 - x0 - 8, y1 - wall - 8, good ? 34 : 13, 7).map((q, i) => P(q.x + 3 * Math.sin(t * 5 + i), q.y + 2.5 * Math.cos(t * 4 + 2 * i)));
  // gas in front of the crystals is pushed into the gaps between them
  const gap = (x: number) => x0 + 4 + pitch * (Math.floor((x - x0 - 4) / pitch) + 0.5);
  const holes = good ? [] : stems.slice(0, 9).map((x, i) => ({ c: P(x + pitch / 2, wall + 15 + 9 * hash(i, 3)), k: smooth(ramp(L, 12 + 9 * hash(i, 3), 46)) }));
  // solubility of the gas over the temperature
  const [gx, gy, gw, gh] = [262, 384, 84, 60];
  const sol = (s: number) => (s > 0.62 ? 0.62 + 0.55 * (s - 0.62) : 0.16 * (s / 0.62) + 0.02);
  const now = 1 - 0.75 * u;
  return inset(8, 284, 352, 116, good ? 'Close-up: degassed melt' : 'Close-up: gas between the crystals', [
    clipTo(rect(x0 + 1, y0, x1 - x0, y1 - y0 - 1), [
      box(x0, y0, x1 - x0, y1 - y0, LIQUID),
      ...(u > 0.72 ? [box(x0, wall, x1 - x0, y1 - wall, 'work', { op: ramp(u, 0.72, 1) })] : []),
      ...stems.flatMap((x, i) => dendrite(x, wall, L * (0.9 + 0.2 * hash(i, 5)), 1, pitch * 0.46, i)),
      ...gas.filter((q) => q.y > front - 26 || L < 4).map((q) => { const s = ramp(front - q.y, -12, 20); return circ(P(lerp(q.x, gap(q.x), s), q.y), 1.5, GAS, { op: (1 - ramp(s, 0.7, 1)) * (1 - ramp(u, 0.7, 0.95)) }); }),
      ...holes.filter((h) => h.k > 0.05).map((h) => poly(oval(h.c, Math.PI / 2, 9.5 * h.k, 4.6 * h.k), 'bg', { stroke: 'force', w: 1.3 })),
      box(x0, y0, x1 - x0, wall - y0, 'sand', { stroke: 'edge', w: 0.9 }),
    ]),
    line([P(x1 + 1, y0), P(x1 + 1, y1)], 'muted', 0.7),
    txt(gx - 14, y0 + 9, 'Gas solubility', 'start', 'note'),
    line([P(gx, gy - gh), P(gx, gy), P(gx + gw, gy)], 'ink', 1),
    line([0, 0.3, 0.619, 0.621, 0.8, 1].map((s) => P(gx + gw * s, gy - gh * sol(s))), 'velocity', 1.8),
    circ(P(gx + gw * now, gy - gh * sol(now)), 3.4, 'force'),
    txt(gx + gw * 0.3, gy + 11, 'solid', 'middle', 'note'), txt(gx + gw * 0.82, gy + 11, 'liquid', 'middle', 'note'),
  ]);
}

export function pinHoles(p: number): Scene {
  const { run, fill, u, cold } = pinPose(p);
  const c = pinCast();
  const pores = poresOf(c);
  const col = (good: boolean): Shape[] => {
    const atoms = scatter(122, 106, 216, 112, good ? 42 : 15.5, 11).flatMap((q, i) => {
      const w = c.f.when(q.x, q.y);
      const k = 1 - ramp(u, w - 0.09, w);
      if (w < 0 || k <= 0) return [];
      const s = P(q.x + 4 * Math.sin(p * 40 + 1.7 * i), q.y + 4 * Math.cos(p * 34 + 2.3 * i));
      // the pore that forms close by takes the gas
      const o = good ? undefined : pores.find((z) => Math.hypot(z.c.x - q.x, z.c.y - q.y) < 13);
      const m = o ? smooth(ramp(u, o.u - 0.1, o.u)) : 0;
      return [circ(o ? P(lerp(s.x, o.c.x, m), lerp(s.y, o.c.y, m)) : s, 1.35, GAS, { op: k * ramp(p, 0.3, 0.37) })];
    });
    return [
      ...flask(PY),
      ...heated(c, u, cold),
      ...openings([SLAB, g2.open]),
      ...(u > 0 ? frozenMetal(c, u, { cold }) : [...g2.run(run), ...running(SLAB, { x: 116, gate: [g2.low, g2.high] }, fill)]),
      ...(fill >= 1 ? atoms : []),
      ...(good ? [] : pores.map((o) => ({ o, k: smooth(ramp(u, o.u - 0.1, o.u + 0.03)) })).filter((q) => q.k > 0.05).map(({ o, k }) => poly(oval(o.c, o.a, 1.75 * o.r * k, o.r * k), 'bg', { stroke: 'force', w: 1 }))),
      ...pouring(46, ramp(p, 0, 0.36)),
      ...crystals(good, u, p * 6),
    ];
  };
  const mark = pores.reduce((a, b) => (Math.hypot(b.c.x - 262, b.c.y - 108) < Math.hypot(a.c.x - 262, a.c.y - 108) ? b : a), pores[0]);
  return {
    shapes: pair(
      [...col(false), ...(u > 0.35 && mark ? [lead(mark.c, P(306, 40), 'Pin holes', 'middle')] : []), txt(184, 418, 'The liquid holds much more gas than the solid:'), txt(184, 433, 'hydrogen comes out while the skin freezes and stays as pores', 'middle', 'note')],
      [...col(true), txt(184, 418, 'Degassed and fluxed melt, dry mould:'), txt(184, 433, 'too little gas is left to form pores', 'middle', 'note')],
      'Gassy melt', 'Degassed melt', 92, CH,
    ),
    view: 'Section, sand mould',
    phase: u <= 0 ? 'the mould fills' : u < 0.5 ? 'gas pores form just below the surface' : u < 1 ? 'solidification' : 'solid casting',
    stages: [['Fill', 0.37], ['Freeze: gas comes out', 0.95], ['Cold', 1]],
    hud: [['Defect class', 'cavities: many small gas holes'], ['Where', 'at or slightly below the surface'], ['Remedy', 'degas and flux the melt, dry the mould']],
  };
}
