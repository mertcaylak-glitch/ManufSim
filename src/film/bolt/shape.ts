/**
 * Geometry of the bolt M10 × 50 in mm, without three.js: every forming step keeps the volume of the piece that was cut off.
 * Heights are measured along the axis; in the machine 0 is the face of the die and the thread end lies inside (negative).
 */
import { clamp } from '../../core/numeric';
import type { P2 } from '../kit/path';
import { discs, type Disc } from '../kit/solids';

const PI = Math.PI;
export const BOLT = {
  /** Radius of the rolled wire rod and of the drawn wire (= shank). */
  rod: 5.5, r: 4.925,
  /** Thread: root radius, pitch. */
  root: 4.08, pitch: 1.5,
  /** Length under the head, of the plain shank and of the threaded part. */
  L: 50, shank: 24, thread: 26,
  /** Head: height, half width across flats, radius before trimming, radius of the flat top. */
  k: 6.4, s: 8, round: 9.5, top: 7.6,
  /** Radius of the tip. */
  tip: 3.55,
} as const;
const SLOPE = Math.tan(PI / 6);

/** Form of a turn of the thread: 0 = root, 1 = crest; the crest is in the middle of the period. */
export function ridge(phase: number): number {
  const d = Math.abs(phase - Math.floor(phase) - 0.5);
  const h = 1 - clamp((d - 0.0625) / 0.3125, 0, 1);
  return h < 0.22 ? (h * h) / 0.44 + 0.11 * (h / 0.22) : h; // round root
}
export const threadR = (phase: number) => BOLT.root + (BOLT.r - BOLT.root) * ridge(phase);
/** Radius of the blank with the same volume as the finished thread. */
export const BLANK = (() => { let s = 0; for (let i = 0; i < 4000; i++) s += threadR((i + 0.5) / 4000) ** 2; return Math.sqrt(s / 4000); })();
/** Radius while the thread is rolled: 0 = blank, 1 = finished. The volume stays at every depth. */
export const rolledR = (phase: number, depth: number) => Math.sqrt(BLANK ** 2 + depth * (threadR(phase) ** 2 - BLANK ** 2));
export const LEAD = Math.atan(BOLT.pitch / (2 * PI * BLANK));

const CONE = (BOLT.r - BLANK) / Math.tan(PI / 9);
/** Pin side of the blank from the tip (0) up to the head (50). */
export const PIN: readonly P2[] = [[BOLT.tip, 0], [BLANK, BLANK - BOLT.tip], [BLANK, BOLT.thread - CONE], [BOLT.r, BOLT.thread], [BOLT.r, BOLT.L]];
/** Volume between two points of a list (radius, height). */
export const volume = (pts: readonly P2[]) => { const d = discs(pts); return d[d.length - 1].m; };
const area = (r: number) => PI * r * r;

/** Radius squared of the head zone over its height (0 = die face, 1 = punch). */
type Zone = (u: number) => number;
const N = 40;
const mean = (f: Zone) => { let s = 0; for (let i = 0; i < 400; i++) s += f((i + 0.5) / 400); return s / 400; };
const drop = (BOLT.round - BOLT.top) * SLOPE;
const straight: Zone = () => BOLT.r ** 2;
const coned: Zone = (u) => (7.15 - 2.05 * u) ** 2;
const cheese: Zone = (u) => (u * BOLT.k > BOLT.k - drop ? BOLT.top + (BOLT.k - u * BOLT.k) / SLOPE : BOLT.round) ** 2;
export const V_HEAD = PI * mean(cheese) * BOLT.k;
export const V_BOLT = V_HEAD + volume(PIN);
/** Free length of wire for the head, height of the cone, length of the cut piece. */
export const FREE = V_HEAD / area(BOLT.r);
export const CONE_H = V_HEAD / (PI * mean(coned));
export const SLUG = V_BOLT / area(BOLT.r);

/** Pin and head zone of height h: between two forms, the share follows from the volume. */
function headed(a: Zone, b: Zone, h: number): Disc[] {
  const [ia, ib] = [mean(a), mean(b)];
  const w = clamp((V_HEAD / (PI * h) - ia) / (ib - ia), 0, 1);
  const pts: P2[] = PIN.map(([r, y]) => [r, y - BOLT.L] as const);
  for (let i = 0; i <= N; i++) { const u = i / N; pts.push([Math.sqrt(a(u) + w * (b(u) - a(u))), h * u]); }
  return discs(pts);
}
/** The piece in the first die while its top is `top` above the face: pressed through the narrow bore. */
export function extruded(top: number): Disc[] {
  const inside = PIN.slice(0, 4).map(([r, y]) => [r, y - BOLT.L] as const);
  const want = V_BOLT - area(BOLT.r) * (top + BOLT.shank);
  if (want <= 1e-6) return discs([[BOLT.r, top - SLUG], [BOLT.r, top]]);
  // how deep the tip has come
  const filled = (y: number) => { const p: P2[] = [[at(inside, y), y], ...inside.filter((q) => q[1] > y)]; return volume(p); };
  let [lo, hi] = [-BOLT.L, -BOLT.shank];
  for (let i = 0; i < 40; i++) { const c = (lo + hi) / 2; if (filled(c) > want) lo = c; else hi = c; }
  const y = (lo + hi) / 2;
  return discs([[at(inside, y), y], ...inside.filter((q) => q[1] > y + 1e-6), [BOLT.r, top]]);
}
const at = (pts: readonly P2[], y: number) => { let i = 1; while (i < pts.length - 1 && pts[i][1] < y) i++; const [a, b] = [pts[i - 1], pts[i]]; return a[0] + ((b[0] - a[0]) * clamp((y - a[1]) / (b[1] - a[1]), 0, 1)); };
export const preformed = (h: number) => headed(straight, coned, clamp(h, CONE_H, FREE));
export const upset = (h: number) => headed(coned, cheese, clamp(h, BOLT.k, CONE_H));
/** Radius of the cone in the first heading punch at the height y above the die. */
export const coneR = (y: number) => Math.sqrt(coned(clamp(y / CONE_H, 0, 1)));
export const HEAD_DROP = drop;
/** Distance from the axis to the side of the hexagon at an angle; a flat side lies at angle 0. */
export const hexR = (angle: number) => { const s = PI / 3; const a = angle - s * Math.round(angle / s); return BOLT.s / Math.cos(a); };
/** Height of the chamfered top at a radius. */
export const topAt = (r: number) => BOLT.k - Math.max(0, r - BOLT.top) * SLOPE;

/** Positions in the machine (mm). Distance of the ram from its front end decides the shape in every die. */
export const RAM = { back: 86, slow: 23 } as const;
/** Foot of the piece in front of the dies, seated in dies 1 to 3 and in the trimming die. */
export const FOOT = { out: 1, in: -BOLT.L, trim: -41 } as const;
/** Face of the trimming tool at the front end of the ram. */
export const TRIM_FACE = 7.4;
/** Length of the piece before each station. */
export const LENGTH = [SLUG, SLUG, BOLT.L + FREE, BOLT.L + CONE_H, BOLT.L + BOLT.k] as const;
