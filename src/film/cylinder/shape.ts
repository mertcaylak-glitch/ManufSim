/**
 * Hydraulic cylinder 220/140 − 1625: outlines of its parts and of the tools, without three.js. Lengths in mm, points are (x, radius);
 * x = 0 is the weld between barrel and base, the rod comes out at the other end. The positions belong to the retracted cylinder.
 */
import { clamp } from '../../core/numeric';

export type XR = readonly [x: number, r: number, round?: number];

export const D = {
  bore: 110, rod: 70, stroke: 1625, od: 135, length: 1829,
  /** Hot finished tube and the bore after roughing and finishing (radii). */
  raw: { od: 136.5, bore: 105 }, rough: 108.85, fine: 109.85, sawn: 1836,
  thread: { pitch: 4, depth: 2.45, from: 1749, groove: 12, grooveR: 131.5 },
  flange: { r: 180, circle: 160, hole: 13, t: 80 }, base: { t: 80, spigot: 20 },
  plate: { r: 225, circle: 205, hole: 11, n: 7, t: 30, at: 1319, pipe: 22.5, pipeAt: 185 },
  head: { body: 150, boss: 60, bossR: 140, pilot: 74, port: 75 },
  piston: 110, nut: { r: 107.5, flat: 92.5, round: 125, hex: 65 }, exposed: 225, bar: 40,
} as const;
export const X = (() => {
  const piston = D.base.spigot;
  const flange = D.length - D.flange.t;
  const joint = D.length;
  const headEnd = joint + D.head.body + D.head.boss;
  const shoulder = headEnd + D.exposed;
  const nut = shoulder + 25;
  const end = nut + D.nut.round + D.nut.hex;
  return { piston, flange, joint, headEnd, shoulder, nut, end } as const;
})();
/** The 20 screws between flange and head stand at 20 of 24 places. */
export const SCREWS = Array.from({ length: 4 }, (_, g) => [1, 2, 3, 4, 5].map((k) => ((g * 90 + k * 15) * Math.PI) / 180)).flat();

export const BASE: readonly XR[] = [[-80, 0], [-80, 180, 3], [0, 180, 3], [0, 110], [20, 110, 3], [20, 80], [15, 80], [15, 0]];
export const WELD: readonly XR[] = [[0, 120], [15, 135], [19, 135], [14, 141], [7, 148], [0, 153]];
export const BARREL: readonly XR[] = [[0, 110], [0, 120], [15, 135], [1737, 135], [1737, 131.5], [1749, 131.5], [1749, 135], [1826, 135], [1829, 132], [1829, 112], [1821.5, 110]];
export const BARREL_FLANGE: readonly XR[] = [[X.flange, 135], [X.flange, 180, 2], [X.joint, 180, 2], [X.joint, 135]];
export const HEAD: readonly XR[] = [
  [-74, 82.5], [-74, 108, 2], [-42, 110], [-42, 104.25], [-32.5, 104.25], [-32.5, 110], [0, 110], [0, 180, 2], [150, 180, 3], [150, 140], [210, 140, 3], [210, 74.5], [208.5, 76], [203, 76], [203, 70.3],
  [175.2, 70.3], [175.2, 72.5], [160, 72.5], [160, 70.3], [143, 70.3], [143, 80], [127, 80], [127, 70.3], [118.2, 70.3], [118.2, 72.5], [103, 72.5], [103, 70.3], [95, 70.3], [95, 82.5],
].map(([x, r, q]) => [x + D.length, r, q ?? 0] as const);
const P = X.piston;
export const PISTON: readonly XR[] = ([[0, 62], [0, 109.7, 3], [12, 109.7], [12, 107], [31.2, 107], [31.2, 109.7], [50.95, 109.7], [50.95, 99.5], [59.05, 99.5], [59.05, 109.7], [78.8, 109.7], [78.8, 107], [98, 107], [98, 109.7], [110, 109.7, 3], [110, 62.5], [80, 62.5], [80, 60], [2, 60]] as const)
  .map(([x, r, q]) => [x + P, r, q ?? 0] as const);
export const ROD: readonly XR[] = [
  [P, 0], [P, 57], [P + 3, 60], [P + 80, 60], [P + 80, 57], [P + 88, 57], [P + 88, 62.5], [P + 110, 62.5], [P + 110, 69], [P + 111, 70], [X.shoulder - 10, 70], [X.shoulder, 66.4], [X.shoulder, 62], [X.shoulder + 8, 62], [X.shoulder + 8, 65], [X.end - 3, 65], [X.end, 62], [X.end, 0],
];
/** Rod before the grooves and threads are cut. */
export const ROD_BLANK: readonly XR[] = [[P, 0], [P, 60, 2], [P + 110, 62.5], [P + 110, 69], [P + 111, 70], [X.shoulder - 10, 70], [X.shoulder, 66.4], [X.end, 65, 2], [X.end, 0]];
export const NUT_ROUND: readonly XR[] = [[X.nut, 65], [X.nut, 107.5, 3], [X.nut + D.nut.round, 107.5], [X.nut + D.nut.round, 65]];
/** Seals in their grooves: guide rings, piston seal, rod seal, wiper. */
export const SEALS: readonly { on: 'piston' | 'head'; kind: 'guide' | 'seal' | 'wiper'; line: readonly XR[] }[] = [
  ...[[12.1, 31.1], [78.9, 97.9]].map(([a, b]) => ({ on: 'piston' as const, kind: 'guide' as const, line: [[P + a, 107], [P + a, 109.95], [P + b, 109.95], [P + b, 107]] as const })),
  { on: 'piston', kind: 'seal', line: [[P + 51.1, 99.6], [P + 51.1, 109.95], [P + 58.9, 109.95], [P + 58.9, 99.6]] },
  ...[[103.1, 118.1], [160.1, 175.1]].map(([a, b]) => ({ on: 'head' as const, kind: 'guide' as const, line: [[X.joint + a, 70.05], [X.joint + a, 72.4], [X.joint + b, 72.4], [X.joint + b, 70.05]] as const })),
  { on: 'head', kind: 'seal', line: [[X.joint + 127.5, 70.05], [X.joint + 127.5, 80], [X.joint + 142.5, 80], [X.joint + 142.5, 70.05]] },
  { on: 'head', kind: 'wiper', line: [[X.joint + 203.1, 70.05], [X.joint + 203.1, 75.9], [X.joint + 208.4, 75.9], [X.joint + 212.9, 70.05]] },
];

// ───────────────────────────── the tube on the lathe; x = 0 at the chuck, L at the free end ─────────────────────────────
export const L = D.length;
/** Turning the outside: the tool stands at x, everything to its right is turned. */
export const turnedOutside = (x: number): XR[] => {
  const q = clamp(x, 0, L - 3.2);
  const [R, r] = [D.raw.od, D.od];
  return [[0, D.raw.bore], [0, R], [q, R], [Math.min(q + 1.5, L - 3.1), r], [L - 3, r], [L, r - 3], [L, D.raw.bore]];
};
/** Boring: roughing tool at `a`, finishing tool at `b` ≥ a; to their right the bore is wider. Always nine points. */
export const bored = (a: number, b: number): XR[] => {
  const [p, q] = [clamp(a, 0, L), clamp(b, 0, L)];
  return [[0, D.raw.bore], [0, D.od], [L - 3, D.od], [L, D.od - 3], [L, b < L ? D.fine : a < L ? D.rough : D.raw.bore], [q, b < L ? D.fine : a < L ? D.rough : D.raw.bore], [q, a < L ? D.rough : D.raw.bore], [p, a < L ? D.rough : D.raw.bore], [p, D.raw.bore]];
};
/** Volume of a turned body (mm³). */
export function volume(line: readonly XR[]): number {
  let v = 0;
  line.forEach(([x, r], i) => { const [x2, r2] = line[(i + 1) % line.length]; v += ((r * r + r * r2 + r2 * r2) / 3) * (x2 - x); });
  return Math.abs(Math.PI * v);
}

// ───────────────────────────── piercing of the hot billet; x = 0 in the narrowest place between the rolls ─────────────────────────────
export const BILLET = 140;
export const PIERCE = {
  /** Radius of the hot metal and of the hole along the way. */
  outer: (x: number): number => {
    const k: readonly (readonly [number, number])[] = [[-210, BILLET], [0, 122], [190, D.raw.od], [260, D.raw.od]];
    if (x <= k[0][0]) return BILLET;
    for (let i = 1; i < k.length; i++) if (x <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (x - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
    return D.raw.od;
  },
  nose: -45, plug: 190,
  inner: (x: number): number => {
    const { nose, plug } = PIERCE;
    if (x <= nose) return 0;
    return D.raw.bore * Math.sqrt(1 - (1 - Math.min(1, (x - nose) / (plug - nose))) ** 2.1);
  },
} as const;
/** Cross section of the metal at x (mm²), and how much faster it runs there than the billet. */
export const area = (x: number) => Math.PI * (PIERCE.outer(x) ** 2 - PIERCE.inner(x) ** 2);
export const faster = (x: number) => (Math.PI * BILLET ** 2) / area(x);
