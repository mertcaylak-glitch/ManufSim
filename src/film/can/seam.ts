/**
 * End, tab and double seam of the can in mm. The edge of the end and the flange of the body are strips that are only bent:
 * their lengths stay the same from the loose end to the finished seam.
 */
import { bendMix, bent, blend, Pen, resample, type Bend, type P2 } from '../kit/path';
import { CAN } from './shape';

const PI = Math.PI;
/** Real thickness of end sheet and body edge. */
export const T_END = 0.22, T_BODY = CAN.tTop;
/** Middle lines of the layers of the finished seam (radius): chuck wall, body, end hook, body hook, seaming wall. */
const GAP = 0.03;
export const R_BODY = CAN.rNeck + T_BODY / 2;
const R_WALL = R_BODY - T_BODY / 2 - GAP - T_END / 2;
export const SEAM = { R_WALL, R_OUT: R_WALL + 2 * (T_END + T_BODY + 2 * GAP), H: 2.5 } as const;
const ARC_END = (SEAM.R_OUT - R_WALL) / 2;
const ARC_BODY = 0.22;
/** Height where the bends begin; the seam stands on z = 0. */
export const Z0 = SEAM.H - ARC_END - T_END / 2;

// pieces: over the top, seaming wall, lower bend, hook
const LE = [ARC_END * PI, 1.62, 0.22 * PI, 1.45] as const;
const LB = [ARC_BODY * PI, 1.4] as const;
const end = (a: number, b: number, c: number, d: number): Bend => [[LE[0], -a], [LE[1], -b], [LE[2], -c], [LE[3], -d]];
const flange = (a: number, b: number): Bend => [[LB[0], -a], [LB[1], -b]];
/**
 * States from the loose end (0) over the first roller (1) to the finished seam (2). The angles were fitted so that the
 * layers never cut into each other; `up` = height by which the end still stands above its final place.
 */
const KEYS: readonly { s: number; end: Bend; body: Bend; up: number }[] = [
  { s: 0, end: end(1.484, 0.198, 0.754, 1.903), body: flange(1.036, 0.312), up: 0.34 },
  { s: 0.33, end: end(1.791, 0.449, 1.206, 1.599), body: flange(1.444, 0.501), up: 0.22 },
  { s: 0.66, end: end(2.162, 0.534, 1.762, 1.006), body: flange(1.879, 0.725), up: 0.1 },
  { s: 0.83, end: end(2.301, 0.493, 2.076, 0.977), body: flange(2.03, 0.767), up: 0.065 },
  { s: 1, end: end(2.44, 0.452, 2.291, 0.847), body: flange(2.18, 0.809), up: 0.03 },
  { s: 1.5, end: end(2.721, 0.219, 2.73, 0.387), body: flange(2.512, 0.809), up: 0 },
  { s: 2, end: end(PI, 0, PI, 0), body: flange(PI, 0), up: 0 },
];
const key = (s: number) => {
  let i = 0;
  while (i < KEYS.length - 2 && s > KEYS[i + 1].s) i++;
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const u = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s)));
  return { end: bendMix(a.end, b.end, u), body: bendMix(a.body, b.body, u), up: a.up + (b.up - a.up) * u };
};
/** Height by which the end stands above its final place. */
export const lifted = (stage: number): number => key(stage).up;

/** Middle line of the edge of the end from the chuck wall outward. */
export const endEdge = (stage: number): [number, number][] => { const k = key(stage); return bent([R_WALL, Z0 + k.up], PI / 2, k.end); };
export const bodyEdge = (stage: number): [number, number][] => bent([R_BODY, Z0], PI / 2, key(stage).body);

/** Edge of the end before it is curled (0) and curled (1). */
export const curl = (c: number): [number, number][] => bent([R_WALL, Z0], PI / 2, bendMix(end(1.5, 0, 0, 0), KEYS[0].end, c));

/** Panel, groove (countersink) and chuck wall of the end, from the axis to the beginning of the edge; panel on y = 0. */
export const PANEL = { r: 20.6, sink: 2.3, depth: 6.6 } as const;
export function shell(center: readonly P2[] = [[0, 0]]): [number, number][] {
  const c0 = center[center.length - 1];
  const p = new Pen(c0[0], c0[1]);
  p.line(PANEL.r - c0[0], 12).arc(0.8, -PI / 2, 6).line(PANEL.sink - 1.3, 2).arc(0.75, PI * 0.93, 8);
  // chuck wall up to the edge of the end
  const [r, y] = p.at;
  const [r1, y1] = [R_WALL, PANEL.depth - PANEL.sink];
  const lean = Math.atan2(y1 - 1.4 - y, r1 - r - 0.1);
  p.h = lean;
  p.line(Math.hypot(y1 - 1.4 - y, r1 - r - 0.1), 10);
  p.pts.push([r1, y1 - 0.4], [r1, y1]);
  return [...center.slice(0, -1).map(([a, b]): [number, number] => [a, b]), ...p.pts];
}
/** Whole end: `stage` of the seam; the edge begins at the top of the chuck wall. */
export function endPath(stage: number, center?: readonly P2[]): [number, number][] {
  const s = shell(center);
  const top = s[s.length - 1];
  return [...s, ...endEdge(stage).slice(1).map(([r, z]): [number, number] => [r, z - Z0 - lifted(stage) + top[1]])];
}
/** End as it leaves the press, with its edge curled by `c`. */
export function shellPath(c: number, center?: readonly P2[]): [number, number][] {
  const s = shell(center);
  const top = s[s.length - 1];
  return [...s, ...curl(c).slice(1).map(([r, z]): [number, number] => [r, z - Z0 + top[1]])];
}
/** Height of the panel above the seam's foot. */
export const PANEL_Z = Z0 - (PANEL.depth - PANEL.sink);

const N = 26;
const row = (f: (r: number) => number, to = 9): [number, number][] => Array.from({ length: N + 1 }, (_, i) => { const r = (to * i) / N; return [r, f(r)]; });
const FLAT = row(() => 0);
const BUBBLE = row((r) => (r < 8 ? 1.15 * (1 + Math.cos((PI * r) / 8)) : 0));
/** Hollow button, drawn from the bubble. */
const BUTTON = resample([[0, 2.5], [1.4, 2.5], [1.75, 2.3], [1.85, 1.9], [1.9, 0.5], [2.1, 0.12], [2.6, 0], [9, 0]], N);
/** Rivet: the button pressed flat over the tab. */
const RIVET = resample([[0, 1.62], [2.5, 1.62], [2.85, 1.5], [2.7, 1.36], [2, 1.32], [1.9, 1.1], [1.9, 0.4], [2.1, 0.1], [2.6, 0], [9, 0]], N);
/** Middle of the panel: 0 flat, 1 bubble, 2 button, 3 rivet. */
export function panelCenter(s: number): [number, number][] {
  const list = [FLAT, BUBBLE, BUTTON, RIVET];
  const i = Math.min(2, Math.max(0, Math.floor(s)));
  return blend(list[i], list[i + 1], Math.min(1, Math.max(0, s - i)));
}
