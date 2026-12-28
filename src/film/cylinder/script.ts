/**
 * Script of the film "Hydraulic cylinder". Lengths of the film scene: 1 unit = 100 mm. Cylinder with 220 mm bore, 140 mm rod and 1,625 mm stroke.
 */
import { clamp } from '../../core/numeric';
import { ease, lin, mix, type Cam, type Shot } from '../timing';
import type { Chapter } from '../types';
import { D, L, X } from './shape';

export const U = 1 / 100;
export const C = { part: 0, tube: 9, saw: 19, turn: 28, bore: 37, thread: 55, hone: 65.4, weld: 75.4, rod: 85.4, drill: 96.4, join: 105.4, test: 121.4, done: 132.4 } as const;
export const DURATION = 142;
/** Second shots inside a chapter. */
export const T = { cut: 41.2, fine: 46.8, half: 51.6, thread: 57.4, cross: 70.6, arc: 78, chrome: 91.2, inside: 111.6, push: 124.8 } as const;

export const CHAPTERS: readonly Chapter[] = [
  { at: C.part, title: 'The hydraulic cylinder', text: 'Oil pressure pushes a piston and its rod: 220 mm bore, 140 mm rod, 1625 mm stroke. The most demanding part is the barrel, because its bore must be exact and smooth.', see: [] },
  { at: C.tube, title: 'The seamless tube', text: 'The barrel starts as a hot steel billet. Two slanted rolls turn it and pull it over a plug, which opens the hole. The tube has no weld seam. Rolling then gives it 273 mm outside and 210 mm inside.', see: [['rolling', 'piercing'], ['bulkx', 'tube_rolling'], ['casting', 'continuous']] },
  { at: C.saw, title: 'Cutting to length', text: 'An automatic band saw cuts the tube to 1836 mm. The finished barrel is 1829 mm long: the other 7 mm are left for machining the ends. One cut takes about 15 minutes.', see: [['machx', 'sawing']] },
  { at: C.turn, title: 'Turning the outside', text: 'A CNC lathe turns the tube at 350 rpm. The tool takes 1.5 mm off the surface: the rough skin of hot rolling goes away and the diameter becomes 270 mm.', see: [['machining', 'turning']] },
  { at: C.bore, title: 'Boring', text: 'The most important step. The tube turns at 300 rpm and a carbide insert on a long bar opens the bore: first from 210 to 217.7 mm, then with a fine cut to 219.7 mm. Both passes take about 40 minutes. The bar only reaches the middle, so the tube is turned around and bored from the other end too. A long bar bends easily, and this limits the feed.', see: [['machining', 'boring'], ['machining', 'passes'], ['machining', 'economics']] },
  { at: C.thread, title: 'Groove and thread', text: 'At the free end a narrow tool cuts a groove. Then a pointed insert cuts the thread for the barrel flange in several passes: one turn of the tube moves the tool by one pitch.', see: [['machining', 'grooving'], ['machining', 'threading']] },
  { at: C.hone, title: 'Honing', text: 'Abrasive stones turn and move back and forth in the bore. They remove only the last 0.15 mm per side, up to 220 mm, and leave a fine cross pattern that is smooth enough for the seals.', see: [['abrasivex', 'honing']] },
  { at: C.weld, title: 'Welding the base', text: 'The base closes the barrel. It is tacked by hand, then the parts turn slowly under a fixed torch. A wire melts in an arc protected by gas, and layer by layer the groove is filled.', see: [] },
  { at: C.rod, title: 'The piston rod', text: 'The rod slides through the seals, so it must be hard and smooth. After turning, a bath with electric current deposits a hard chrome layer of 50 to 60 µm on the diameter. The grooves and threads are cut afterwards.', see: [['machining', 'turning']] },
  { at: C.drill, title: 'Drilling the flange', text: 'Flanges, head, base and piston are turned too. A machining centre then drills the holes: in the barrel flange twenty holes of 26 mm at 1850 rpm, for the screws that hold the head.', see: [['machining', 'drilling']] },
  { at: C.join, title: 'Assembly', text: 'The barrel flange is screwed onto the thread. The piston with its seals is mounted on the rod and both slide into the clean barrel. The head closes it from the other side and is held by twenty M24 screws. At the end the rod nut is screwed on.', see: [] },
  { at: C.test, title: 'Pressure test', text: 'Cut open: oil under pressure (red) pushes the piston and the rod out, the other oil (blue) flows back to the tank. Then the sides change. Every cylinder is tested for pressure and leakage. At 250 bar it pushes with about 950 kN, the weight of almost 100 tonnes.', see: [] },
  { at: C.done, title: 'The finished cylinder', text: 'From the tube to the tested cylinder it takes about one week. Now it can work, for example in a grab that unloads ships.', see: [] },
];

const TAU = 2 * Math.PI;
/** Constant speed with soft start and end, 0..1. */
const run = (t: number, a: number, b: number, s = 0.06): number => {
  const u = lin(t, a, b);
  const k = u < s ? (u * u) / (2 * s) : u > 1 - s ? 1 - s - (1 - u) ** 2 / (2 * s) : u - s / 2;
  return k / (1 - s);
};
/** Outside turning: place of the tool tip (mm from the chuck). */
export const TURN = { x: (t: number) => mix(L + 90, L + 1, ease(t, C.turn - 0.2, C.turn + 1.3)) - (L - 520) * run(t, C.turn + 1.3, C.bore + 0.4, 0.03) } as const;
export const BORE = {
  /** The bar goes as far as the middle of the tube. */
  reach: L / 2,
  rough: (t: number) => mix(L + 420, L + 1, ease(t, C.bore + 0.3, C.bore + 2.3)) - (L / 2 + 1) * run(t, C.bore + 2.3, T.fine + 0.2, 0.03),
  fine: (t: number) => mix(L + 220, L + 1, ease(t, T.fine - 0.6, T.fine + 0.7)) - (L / 2 + 1) * run(t, T.fine + 0.7, T.half + 1.2, 0.03) + (L / 2 + 300) * ease(t, T.half + 1.4, C.thread + 0.4),
} as const;
/** Turns of the tube on the lathe, slower than in the workshop so that the eye can follow. */
export const SPIN = (t: number) => -TAU * 1.15 * t;
const RATE = 3.4;
const CUT = T.thread + 0.5;
const WAY = L + 4 - 1744;
export const THREAD = {
  /** Depth of the grooving tool (mm). */
  /** Depth of the groove itself: it stays when the tool leaves. */
  sunk: (t: number) => (D.od - D.thread.grooveR) * lin(t, C.thread + 0.8, C.thread + 1.9),
  groove: (t: number) => -14 * (1 - ease(t, C.thread, C.thread + 0.7)) + (D.od - D.thread.grooveR) * lin(t, C.thread + 0.8, C.thread + 1.9) - 16 * ease(t, C.thread + 1.95, C.thread + 2.5),
  cut: [CUT, CUT + WAY / (D.thread.pitch * RATE)] as const,
  x: (t: number) => L + 4 - D.thread.pitch * RATE * (clamp(t, CUT, CUT + WAY / (D.thread.pitch * RATE)) - CUT),
  spin: (t: number) => -TAU * RATE * t,
} as const;
export const HONE = {
  /** Middle of the stones (mm): long strokes with short soft turns. */
  x: (t: number) => {
    const [a, b, one] = [60, L - 60, 3.1];
    const q = Math.max(0, t - C.hone + 1.4) / one;
    const k = Math.floor(q);
    const u = run(q - k, 0, 1, 0.12);
    return k % 2 ? mix(a, b, u) : mix(b, a, u);
  },
  spin: (t: number) => -TAU * 0.9 * t,
  /** How far the bore is finished. */
  done: (t: number) => ease(t, C.hone + 0.5, C.weld - 2),
} as const;
/** Turns of the workpiece under the torch. */
export const WELDING = { from: C.weld + 1.6, turn: (t: number) => (TAU * 1.12 * Math.max(0, t - C.weld - 1.6)) / (C.rod - C.weld - 1.6) } as const;
/** Way of the rod out of the barrel (mm). */
export const STROKE = (t: number): number => {
  if (t < C.tube) return 980 * ease(t, 0.9, 4.6) * (1 - ease(t, 5.4, 9.4));
  if (t < C.done) return D.stroke * ease(t, C.test + 1.8, C.test + 5.8) * (1 - ease(t, C.test + 7, C.done - 0.2));
  return 700 * ease(t, C.done + 0.8, C.done + 6.5);
};

/** Assembly: every part has its own time. Shares 0..1 of the way that is done. */
export const JOIN = {
  plate: (t: number) => ease(t, C.join + 0.3, C.join + 2),
  flange: (t: number) => ease(t, C.join + 1.5, C.join + 4),
  piston: (t: number) => ease(t, C.join + 2.9, C.join + 5.8),
  rod: (t: number) => ease(t, T.inside - 0.6, T.inside + 2.9),
  head: (t: number) => ease(t, T.inside + 1.2, T.inside + 4.7),
  /** Screw number i of 20. */
  screw: (t: number, i: number) => ease(t, T.inside + 4.9 + i * 0.07, T.inside + 6.2 + i * 0.07),
  nut: (t: number) => ease(t, T.inside + 6.2, T.inside + 8.6),
} as const;
/** The flange is drilled: number of the hole and share of its cycle. The first hole is slow. */
export const DRILL = (t: number): { n: number; u: number } => {
  const s = t - C.drill - 0.4;
  if (s < 0) return { n: 0, u: 0 };
  if (s < 3.4) return { n: 0, u: s / 3.4 };
  const q = (s - 3.4) / 0.27;
  return q >= 19 ? { n: 19, u: 1 } : { n: 1 + Math.floor(q), u: q - Math.floor(q) };
};

const cam = (x: number, y: number, z: number, az: number, el: number, d: number, fov = 28): Cam => ({ x, y, z, az, el, d, fov });
const mid = X.end * U * 0.5;
export const SHOTS: readonly Shot[] = [
  { keys: [[0, cam(mid - 1.4, 1.8, 0, -36, 13, 31)], [4.6, cam(mid + 2.8, 1.9, 0, -12, 12, 40)], [C.tube, cam(mid + 2, 1.8, 0, 12, 14, 36)]] },
  { dip: 0.35, keys: [[C.tube, cam(-1, 0, 0, 34, 17, 30)], [13, cam(0.2, 0, 0, 12, 10, 15)], [16, cam(1.6, 0, 0, 5, 9, 13)], [C.saw, cam(4, 0, 0, 14, 12, 22)]] },
  { dip: 0.35, keys: [[C.saw, cam(1.4, 0.6, 0, 42, 19, 28)], [23, cam(1, 0.2, 0, 36, 19, 15)], [C.turn, cam(1, 0, 0, 40, 17, 20)]] },
  { dip: 0.35, keys: [[C.turn, cam(12, 0.6, 0, 26, 12, 31)], [30.6, cam(14.6, 0.9, 0, 18, 12, 11)], [C.bore, cam(6, 0.9, 0, 8, 12, 12.5)]] },
  { dip: 0.35, keys: [[C.bore, cam(11, 0.2, 0, 20, 14, 38)], [T.cut, cam(13.4, 0.2, 0, 12, 10, 22)]] },
  { dip: 0.2, keys: [[T.cut, cam(TURNX(T.cut) + 0.3, 0.75, 0, 10, 5, 5.4)], [44, cam(TURNX(44) + 0.2, 0.8, 0, 4, 3, 3.9)], [T.fine, cam(TURNX(T.fine) + 0.2, 0.8, 0, -4, 3, 3.6)]] },
  { dip: 0.2, keys: [[T.fine, cam(17.6, 0.7, 0, 8, 5, 5.6)], [T.fine + 0.8, cam(17.7, 0.75, 0, 7, 4, 4.8)], [T.half, cam(9.9, 0.8, 0, 0, 3, 4.6)]] },
  { dip: 0.2, keys: [[T.half, cam(11.4, 0.2, 0, 8, 11, 34)], [C.thread, cam(10.6, 0.2, 0, 16, 13, 37)]] },
  { dip: 0.35, keys: [[C.thread, cam(17.9, 0.9, 0, 26, 18, 9)], [T.thread, cam(17.7, 1, 0, 20, 14, 6.4)]] },
  { dip: 0.2, keys: [[T.thread, cam(18, 1, 0, 20, 16, 5)], [61, cam(17.9, 1.05, 0, 10, 13, 3.9)], [C.hone, cam(17.8, 0.9, 0, 24, 16, 6.4)]] },
  { dip: 0.35, keys: [[C.hone, cam(9.8, -0.3, 0, 24, 15, 30)], [T.cross, cam(8.8, -0.2, 0, 8, 11, 23)]] },
  { dip: 0.2, keys: [[T.cross, cam(8.4, -0.25, -0.4, 10, 14, 8)], [C.weld, cam(9, -0.3, -0.5, -3, 12, 5.6)]] },
  { dip: 0.35, keys: [[C.weld, cam(1.4, 1, 0, 32, 14, 23)], [T.arc, cam(0.3, 1.2, 0, 30, 13, 13)]] },
  { dip: 0.2, keys: [[T.arc, cam(0.15, 1.25, 0.1, 38, 17, 7)], [82, cam(0.1, 1.15, 0.2, 28, 14, 6)], [C.rod, cam(0.8, 0.9, 0, 44, 13, 10)]] },
  { dip: 0.35, keys: [[C.rod, cam(0, -3, 0, 30, 14, 33)], [T.chrome, cam(0, -4, 0, 10, 8, 23)]] },
  { dip: 0.2, keys: [[T.chrome, cam(17, 1.6, 0, 40, 12, 17)], [C.drill, cam(12, 1.6, 0, 14, 12, 33)]] },
  { dip: 0.35, keys: [[C.drill, cam(0.4, 0.6, 0.4, 32, 24, 15)], [99.6, cam(0.8, 0.5, 0.5, 24, 26, 9.6)], [C.join, cam(0, 0.2, 0, 4, 38, 11.5)]] },
  { dip: 0.35, keys: [[C.join, cam(13, 1, 0, 30, 17, 32)], [107.6, cam(18, 1, 0, 24, 15, 25)], [108.5, cam(18.6, 1, 0, 22, 15, 24)], [110.6, cam(33, 0.8, 0, 14, 13, 20)], [T.inside, cam(33.4, 0.7, 0, 11, 12, 18)]] },
  { dip: 0.2, keys: [[T.inside, cam(17, 1, 0, 26, 15, 46)], [114.6, cam(18.6, 1, 0, 16, 14, 32)], [117, cam(18.6, 1, 0, -22, 13, 13)], [C.test, cam(21, 1, 0, 24, 13, 18)]] },
  { dip: 0.35, keys: [[C.test, cam(3.2, 1.5, 0, 14, 10, 18)], [T.push, cam(4.6, 1.4, 0, 6, 8, 18)]] },
  { dip: 0.2, keys: [[T.push, cam(16.4, 0.8, 0, 11, 10, 42)], [C.test + 5, cam(20.4, 0.6, 0, 7, 9, 49.5)], [C.test + 7.4, cam(20.2, 0.6, 0, 5, 9, 49)], [C.done, cam(12.4, 0.8, 0, 12, 10, 36)]] },
  { dip: 0.35, keys: [[C.done, cam(18, 2, 0, 54, 10, 17)], [137, cam(13.5, 2, 0, 34, 12, 35)], [DURATION, cam(14.4, 2, 0, 22, 13, 40)]] },
];
/** The camera follows the roughing insert. */
function TURNX(t: number) { return BORE.rough(t) * U; }
