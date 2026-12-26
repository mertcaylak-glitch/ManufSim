/**
 * Script of the film "Hexagon bolt". Lengths of the film scene: 1 unit = 10 mm. Bolt M10 × 50, property class 8.8.
 */
import { clamp } from '../../core/numeric';
import { ease, lin, mix, type Cam, type Shot } from '../timing';
import type { Chapter } from '../types';
import { BOLT, CONE_H, FOOT, FREE, LENGTH, RAM, TRIM_FACE } from './shape';

export const U = 1 / 10;
export const C = { part: 0, draw: 6.5, cut: 16.5, extrude: 25, head: 31, trim: 43, thread: 52.5, heat: 64.5, zinc: 78, done: 88 } as const;
export const DURATION = 103;
/** Second shots inside a chapter: the die from near, the first stroke of the machine, the machine at full speed, the oil bath, the bolt cut open. */
export const T = { die: 10.4, first: 19, run: 48.6, quench: 69.8, temper: 74, open: 92 } as const;
/** Distance of the stations (mm). */
export const STEP = 44;

export const CHAPTERS: readonly Chapter[] = [
  { at: C.part, title: 'The bolt', text: 'An M10 bolt, 50 mm long. Its head and its thread are not cut out of a thick bar: a wire is drawn, upset and rolled into shape. Almost no metal is lost, and the forming makes the bolt stronger.', see: [] },
  { at: C.draw, title: 'Drawing the wire', text: 'Hot rolled wire rod is rough and not exactly round. Pulled through a carbide die it gets thinner, 11 to 9.85 mm, longer, smooth and exact. The marks on the wire move apart behind the die: it leaves faster than it enters, because the volume stays.', see: [['drawing', 'wire_single'], ['drawing', 'wire_tandem']] },
  { at: C.cut, title: 'Cutting off', text: 'The bolt former is fed from the wire. A stop sets the length, a knife shears off one piece and carries it to the first die. The volume of this piece is exactly the volume of the bolt and of a small ring of scrap.', see: [['sheet', 'shearing']] },
  { at: C.extrude, title: 'Extruding the thread end', text: 'The punch presses the piece into a die with a narrower bore. The front end flows through it and gets the diameter for thread rolling, about 8.9 mm. All dies work at the same time: every stroke of the machine finishes one bolt.', see: [['extrusion', 'direct']] },
  { at: C.head, title: 'Heading in two blows', text: 'The free end would buckle if it were upset in one blow: it is about 2.4 diameters long. The first punch forms a cone, the second the round head. The lines in the cut are the fibers of the metal: they bend into the head and are not cut.', see: [['forging', 'heading'], ['forging', 'open_cyl']] },
  { at: C.trim, title: 'Trimming the hexagon', text: 'A hollow hexagonal tool shears a thin ring off the round head. The finished blank leaves through the tool. Fast machines make several bolts every second.', see: [['sheet', 'shearing']] },
  { at: C.thread, title: 'Thread rolling', text: 'The blank rolls between two grooved dies. Their teeth press the metal down at the root and let it rise at the crest. Nothing is cut away: the thread becomes thicker than the blank, its fibers follow the profile, and the rolled root resists fatigue better than a cut one.', see: [['rolling', 'thread']] },
  { at: C.heat, title: 'Hardening and tempering', text: 'On a belt the bolts pass through a furnace at about 870 °C and fall into oil. The quick cooling makes the steel hard but brittle. Heating it again to about 450 °C, called tempering, makes it tough: 800 MPa tensile strength for class 8.8.', see: [] },
  { at: C.zinc, title: 'Zinc coating', text: 'Thousands of bolts tumble in a slowly turning barrel in a zinc bath. A current deposits a layer of a few thousandths of a millimeter. Zinc corrodes instead of the steel, even where the layer is scratched.', see: [] },
  { at: C.done, title: 'The finished bolt', text: 'Cut open and etched, the bolt shows its history: the fibers run from the shank into the head and along the thread. In a bolt cut from bar they would end at the surface, and there cracks could start.', see: [] },
];

/** Position in the working cycle of the machine: number of the stroke and share of it. The first strokes are slow, then it runs. */
const PERIOD = 6;
const FAST = 1.05;
export function cycle(t: number): { n: number; u: number } {
  const slow = (Math.min(t, T.run) - T.first) / PERIOD;
  const s = Math.max(0, t - T.run);
  // speeds up within one second
  const more = s <= 0 ? 0 : s < 1 ? (s * (1 - s / 2)) / PERIOD + (s * s) / 2 / FAST : 0.5 / PERIOD + 0.5 / FAST + (s - 1) / FAST;
  const q = slow + more;
  return { n: Math.floor(q), u: q - Math.floor(q) };
}
export interface Machine {
  /** Distance of the ram from its front end (mm); way of the transfer (0..1); how far the pieces are pushed out. */
  ram: number; carry: number; push: number;
  /** Fingers closed; knife down; new wire fed. */
  grip: number; knife: number; feed: number;
}
export function machine(u: number): Machine {
  const back = RAM.back;
  const ram = u < 0.36 ? mix(back, RAM.slow, ease(u, 0.14, 0.37)) : u < 0.62 ? mix(RAM.slow, 0, ease(u, 0.355, 0.62)) : back * ease(u, 0.71, 0.89);
  return {
    ram, carry: ease(u, 0, 0.14), push: ease(u, 0.75, 0.93),
    grip: 1 - ease(u, 0.24, 0.31) + ease(u, 0.93, 0.985), knife: ease(u, 0, 0.14) * (1 - ease(u, 0.3, 0.46)), feed: ease(u, 0.52, 0.86),
  };
}
/** Depth of a finished bolt in the trimming tool. */
export const INSIDE = 9.6;
/** Top of the piece in a station (mm above the die): pushed by the punch, then out by the pin. */
export function place(station: 1 | 2 | 3 | 4, m: Machine, u: number): { foot: number; tool: number } {
  const tool = m.ram + [0, FREE, CONE_H, BOLT.k, TRIM_FACE][station];
  const seat = station === 4 ? FOOT.trim : FOOT.in;
  // the trimmed bolt leaves through the hollow tool and goes back with it
  if (u > 0.63) return { foot: station === 4 ? mix(seat, TRIM_FACE + INSIDE, ease(u, 0.63, 0.71)) + m.ram * Number(u > 0.71) : mix(seat, FOOT.out, m.push), tool };
  const len = LENGTH[station];
  if (station === 4) return { foot: clamp(tool - len, seat, FOOT.out), tool };
  return { foot: clamp(tool - len, station === 1 ? -BOLT.shank : seat, FOOT.out), tool };
}

/** Thread rolling: turns of the bolt and depth of the thread. */
export const ROLL = { in: [C.thread + 0.7, C.thread + 2], run: [C.thread + 2.4, C.thread + 9.4], turns: 5.5 } as const;
export const rolled = (t: number) => { const u = lin(t, ROLL.run[0], ROLL.run[1]); const s = u < 0.1 ? (u * u) / 0.2 : u > 0.9 ? 0.9 - (1 - u) ** 2 / 0.2 : u - 0.05; return { turn: (s / 0.9) * ROLL.turns, depth: ease(u, 0.02, 0.72) }; };

const cam = (x: number, y: number, z: number, az: number, el: number, d: number, fov = 28): Cam => ({ x, y, z, az, el, d, fov });
/** The camera goes down with the piece from station to station. */
const st = (n: number) => -n * STEP * U;
export const SHOTS: readonly Shot[] = [
  { keys: [[0, cam(0, 2.7, 0, -30, 12, 15.5)], [C.draw, cam(0, 2.9, 0, 12, 20, 12.5)]] },
  { dip: 0.35, keys: [[C.draw, cam(1.6, -0.9, 0, 26, 17, 53)], [T.die, cam(0.8, -0.4, 0, 17, 14, 41)]] },
  { dip: 0.2, keys: [[T.die, cam(0, 0, 0, 14, 13, 11)], [C.cut, cam(0.3, 0, 0, -3, 7, 6.6)]] },
  { dip: 0.35, keys: [[C.cut, cam(-2.4, -0.8, 0, 24, 14, 27)], [T.first, cam(-2.8, -0.3, 0, 15, 11, 19)], [20.6, cam(-2.4, st(0.7), 0, 12, 10, 16.5)], [22.4, cam(-2.2, st(0.95), 0, 10, 10, 15.5)], [C.extrude, cam(-0.8, st(1), 0, 8, 10, 15)]] },
  { keys: [[C.extrude, cam(-0.8, st(1), 0, 8, 10, 15)], [26.6, cam(0.9, st(1), 0, 6, 10, 14)], [29, cam(1.4, st(1), 0, 3, 9, 12.6)], [30.6, cam(-0.4, st(1.25), 0, 3, 10, 15)], [C.head, cam(-0.4, st(1.7), 0, 4, 10, 15)]] },
  { keys: [[C.head, cam(-0.4, st(1.7), 0, 4, 10, 15)], [32.8, cam(-0.1, st(2), 0, 6, 10, 11.5)], [34.8, cam(-0.3, st(2), 0, 4, 9, 8.6)], [36.5, cam(-1.4, st(2.25), 0, 4, 10, 14)], [38.8, cam(-0.1, st(3), 0, 6, 10, 10.5)], [40.8, cam(0.1, st(3), 0, 8, 9, 7.8)], [42.4, cam(-1.4, st(3.25), 0, 6, 10, 14)], [C.trim, cam(-1.2, st(3.7), 0, 6, 10, 14)]] },
  { keys: [[C.trim, cam(-1.2, st(3.7), 0, 6, 10, 14)], [44.8, cam(-0.6, st(4), 0, 10, 11, 10)], [47, cam(-0.9, st(4), 0, 14, 12, 9)], [T.run, cam(-2, st(4), 0, 18, 13, 15)]] },
  { dip: 0.2, keys: [[T.run, cam(-2, st(2.2), 0, 36, 10, 56)], [C.thread, cam(-2, st(2.3), 0, 26, 12, 50)]] },
  { dip: 0.35, keys: [[C.thread, cam(0, 1.7, 0, 24, 22, 27)], [55.4, cam(0, 0.3, 0, 12, 13, 16)], [60, cam(0, -0.6, 0, 5, 7, 10)], [62, cam(0, -0.6, 0, -3, 6, 10)], [C.heat, cam(0, 0, 0, -12, 10, 18)]] },
  { dip: 0.35, keys: [[C.heat, cam(-7, 0.4, 0, 36, 18, 34)], [T.quench, cam(-1.5, 0.2, 0, 28, 15, 26)]] },
  { dip: 0.2, keys: [[T.quench, cam(5, -2.6, 0, 20, 11, 24)], [T.temper, cam(6, -4, 0, 8, 9, 19)]] },
  { dip: 0.2, keys: [[T.temper, cam(-9, 0.6, 0, 32, 15, 27)], [C.zinc, cam(-7, 0.6, 0, 24, 13, 23)]] },
  { dip: 0.35, keys: [[C.zinc, cam(0, 0.6, -2, 34, 16, 30)], [82.5, cam(0, 0, -1, 14, 11, 22)], [C.done, cam(0, -0.4, 0, 6, 8, 17)]] },
  { dip: 0.35, keys: [[C.done, cam(0, 2.8, 0, -26, 16, 13.5)], [T.open, cam(0.5, 2.8, 0, -6, 10, 14)], [94.6, cam(1.35, 2.85, 0, 1, 5, 13.5)], [97.4, cam(0.6, 1.05, 0, -5, 7, 6.6)], [99.6, cam(0.7, 4.3, 0, 4, 4, 6.4)], [102, cam(1.35, 2.85, 0, 8, 8, 13.5)], [DURATION, cam(1.35, 2.85, 0, 9, 8, 13.6)]] },
];
