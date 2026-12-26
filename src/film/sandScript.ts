/**
 * Script of the sand casting film: chapters, camera and the state of every actor as a pure function of the time.
 * The order is that of a foundry: pattern, mold, core, pouring, shakeout, finishing.
 */
import { BOX, FULL_Y, levelAt } from './elbow';
import { ease, fall, lin, mix, pulse, within, type Cam, type Shot } from './timing';
import type { Chapter } from './types';

export const DURATION = 102;
/** Level of the shop floor; the drag stands on a bottom board. */
export const FLOOR = -1.34;
/** Place where the cope is rammed. */
export const COPE_AT = { x: 6.2, z: -0.6 } as const;

/** Beginning of the vertical section and of the last shot. */
export const T_SECTION = 75.2;
export const T_HERO = 94.4;
/** Beginnings of the chapters. */
export const C = { part: 0, pattern: 6.5, ram: 14, draw: 26, core: 36, close: 44, pour: 49.5, solid: 68.5, shake: 82, finish: 90 } as const;

export const CHAPTERS: readonly Chapter[] = [
  { at: C.part, title: 'The part', text: 'A steel pipe elbow with two flanges. It is curved and hollow, so it is cast in one piece: outside in a sand mold, inside around a sand core.' },
  { at: C.pattern, title: 'Pattern', text: 'A wooden copy of the outside shape, slightly larger than the part because the metal shrinks. It is split at the parting plane and each half sits on a pattern plate. The red ends are core prints: they will make seats for the core.' },
  { at: C.ram, title: 'Ramming the sand', text: 'The flask is set around the pattern and filled with green sand: silica sand, clay and a little water. Ramming packs the sand so that it keeps the shape. The surplus is struck off level.' },
  { at: C.draw, title: 'Drawing the pattern', text: 'The drag (lower half) is rolled over and the pattern is drawn out: its shape stays in the sand. In the cope (upper half) wooden inserts leave the holes of the sprue and the two risers. Draft of about 1° lets everything slide out.' },
  { at: C.core, title: 'Setting the core', text: 'The core is made of bonded sand in a core box. It is set into its prints in the drag. Metal cannot go where the core is, so the core makes the bore of the pipe.' },
  { at: C.close, title: 'Closing the mold', text: 'Pins guide the cope onto the drag. Weights hold it down, because the melt pushes the cope up like a ship in water.', see: [['casting', 'sand']] },
  { at: C.pour, title: 'Pouring', text: 'Steel at about 1550 °C goes through the pouring cup, sprue, well, runner and gate into the cavity, and rises around the core up into the risers. Not too fast (it would wash away sand) and not too slow (it would freeze on the way).', see: [['casting', 'sand']] },
  { at: C.solid, title: 'Solidification', ref: 'Chvorinov’s rule', text: 'It takes minutes in reality, seconds here. The metal freezes from the mold wall inwards. The thin pipe is solid first, then the thick flanges. The risers freeze last: they feed liquid metal into the shrinking flanges, so the shrinkage cavity ends up in the riser.', see: [['casting', 'sand']] },
  { at: C.shake, title: 'Shakeout', text: 'On a vibrating grate the sand mold breaks up and falls away. The core crumbles too and leaves the bore open. The mold is used only once; the pattern makes the next one.' },
  { at: C.finish, title: 'Cutting off and finishing', text: 'Risers, sprue and runner are cut off and melted again. The casting is blasted clean, and only the flange faces and bolt holes are machined.' },
];

const cam = (x: number, y: number, z: number, az: number, el: number, d: number, fov = 30): Cam => ({ x, y, z, az, el, d, fov });

export const SHOTS: readonly Shot[] = [
  { keys: [[0, cam(0, -0.62, 0, 38, 13, 6.6)], [C.pattern, cam(0, -0.55, 0, 12, 20, 6)]] },
  { dip: 0.35, keys: [[C.pattern, cam(3.1, 0, -0.3, -14, 20, 13.5)], [C.ram, cam(3.1, -0.45, -0.3, 4, 25, 12.5)]] },
  { keys: [[C.ram, cam(0, -0.2, 0, 26, 33, 9.4)], [19.5, cam(0, -0.1, 0, 12, 37, 8.6)], [C.draw, cam(0, -0.2, 0, -10, 31, 8.8)]] },
  { keys: [[C.draw, cam(0, 0.3, 0, -36, 14, 11.4)], [28.8, cam(0, 0.1, 0, -30, 17, 10.6)], [30.3, cam(0, 0, 0, -24, 25, 9.6)], [31.6, cam(0, -0.25, 0, -16, 45, 8.2)], [32.5, cam(0, -0.25, 0, -13, 46, 8)]] },
  { keys: [[32.5, cam(COPE_AT.x, 0.75, COPE_AT.z, 22, 19, 9)], [34.2, cam(COPE_AT.x, 0.9, COPE_AT.z, 12, 11, 9.4)], [C.core, cam(COPE_AT.x, 1.45, COPE_AT.z, 4, 5, 8.6)]] },
  { dip: 0.3, keys: [[C.core, cam(-0.1, -0.35, -0.1, 24, 26, 7.6)], [39.6, cam(-0.1, -0.1, -0.1, 6, 30, 7.2)]] },
  { keys: [[39.6, cam(0, 0.2, 0, 14, 34, 9)], [C.close, cam(0, -0.1, 0, -12, 42, 7.8)]] },
  { keys: [[C.close, cam(0, 0.5, 0, -18, 13, 11.5)], [C.pour, cam(0, 0.6, 0, -30, 18, 11)]] },
  { keys: [[C.pour, cam(0.1, 0.5, 0.1, -24, 24, 11)], [52.4, cam(0.2, 0.15, 0.2, -14, 40, 9)], [54, cam(0.2, 0.05, 0.2, -10, 43, 8.6)]] },
  { dip: 0.25, keys: [[54, cam(1.3, 2.2, 0.9, -38, 4, 9.6)], [56.6, cam(1.6, 1.95, 1.1, -30, 8, 6.4)], [58.5, cam(1.55, 1.7, 1.1, -26, 13, 5.6)]] },
  { keys: [[58.5, cam(0.4, 0.45, 0.25, -6, 34, 10.2)], [62, cam(0.25, 0.1, 0.25, -14, 41, 8.6)], [C.solid, cam(0.1, 0.25, 0.2, -34, 37, 8.6)]] },
  { keys: [[C.solid, cam(0.1, 0.1, 0.2, -34, 40, 8.6)], [71, cam(0, 0, 0.2, -28, 58, 7.2)], [75.2, cam(-0.1, 0, 0.2, -18, 60, 6.6)]] },
  { dip: 0.25, keys: [[75.2, cam(-0.8, 0.35, 0.55, -58, 12, 8.6)], [78, cam(-0.8, 0.5, 0.65, -74, 9, 6.4)], [C.shake, cam(-0.8, 0.62, 0.68, -84, 7, 5.4)]] },
  { dip: 0.35, keys: [[C.shake, cam(0, -0.1, 0, 30, 15, 11)], [85.5, cam(0, -0.2, 0, 14, 16, 9.6)], [C.finish, cam(0.2, 0.1, 0, -4, 20, 8.4)]] },
  { dip: 0.3, keys: [[C.finish, cam(0.35, 0.15, 0, -14, 16, 7.6)], [91.3, cam(0.3, 0.35, -0.2, -26, 14, 6)], [T_HERO, cam(-0.1, 0.25, 0.1, -40, 17, 6)]] },
  { dip: 0.35, keys: [[T_HERO, cam(0, -0.5, 0, 20, 22, 6.4)], [DURATION, cam(0, -0.62, 0, -14, 13, 6)]] },
];

/** Temperature of the cooling steel (°C) at the solidification depth `front` (dm), used for the glow. */
export const POUR_T = 1550;

export interface Pose {
  sets: { hero: boolean; mold: boolean; box: boolean; shake: boolean; cut: boolean };
  /** Pattern halves: 0 = together in the middle, 1 = on their plates. */
  split: number;
  splitTurn: number;
  /** Height of the drag flask above its plate; sand; tools. */
  flaskDrop: number;
  sand: { fill: number; mound: number; rough: number; strike: number; chuteX: number; ram: number };
  chute: number;
  rammers: number;
  /** Rollover of the drag: angle (rad) and lift. */
  roll: number;
  rollLift: number;
  /** Pattern plate above the drag, sideways. */
  draw: number;
  drawAway: number;
  /** Inserts above their holes. */
  pins: number;
  copeLift: number;
  /** Turn about the trunnions that shows its cavity (rad). */
  copeTilt: number;
  /** Place of the cope: 0 = its own station, 1 = above the drag. */
  copeWay: number;
  copeHang: number;
  boxOpen: number;
  boxCore: number;
  coreLift: number;
  weights: number;
  ladle: { way: number; tilt: number };
  /** Beginning and end of the stream. */
  stream: [number, number];
  scan: number;
  melt: { cup: number; sprue: number; runner: number; level: number; temp: number };
  /** Height of the horizontal cut through metal and core, position of the vertical cut. */
  cutM: number;
  cutX: number;
  /** Solidified depth from the wall (dm), drop of the melt in the risers. */
  front: number;
  sink: number;
  /** Light of the hall 0..1, light of the melt 0..1. */
  hall: number;
  glow: number;
  shake: { open: number; breakUp: number; amp: number; temp: number };
  finish: { cut1: number; cut2: number; blast: number; machined: number };
}

export const STREAM: [number, number] = [56.1, 66.7];
/** The metal runs through the cavity. */
export const FILL: [number, number] = [60.35, 66.65];
export const SHAKE = { flask: 83.2, start: 84, end: 89 } as const;

/** Solid shell grows with the square root of the time (Chvorinov). */
const shell = (t: number, a: number, b: number, max: number) => max * Math.sqrt(lin(t, a, b));

export function pose(t: number): Pose {
  const ramming = lin(t, 19.4, 22.8);
  const fillU = lin(t, 15.9, 19.4);
  const second = t >= T_SECTION; // vertical section
  const fill = lin(t, FILL[0], FILL[1]);
  return {
    sets: { hero: t < C.pattern || t >= T_HERO, mold: within(t, C.pattern, C.core) || within(t, 39.6, C.shake), box: within(t, C.core, 39.6), shake: within(t, C.shake, C.finish), cut: within(t, C.finish, T_HERO) },
    split: ease(t, 8.6, 12.6),
    splitTurn: ease(t, 9, 11.8),
    flaskDrop: 2.6 * (1 - ease(t, 14, 15.7)),
    sand: {
      fill: fillU * (BOX.drag + 0.2) - 0.09 * ramming,
      mound: 0.55 * Math.min(1, fillU * 6) * (1 - 0.72 * fillU) * (1 - ramming),
      rough: 1 - 0.6 * ramming,
      strike: mix(-2.7, 2.7, lin(t, 23.4, 25.5)),
      chuteX: 1.25 * Math.sin((t - 15.9) * 2.1),
      ram: pulse(t, 19.3, 19.7, 22.6, 23),
    },
    chute: ease(t, 14.9, 15.8) * (1 - ease(t, 19.4, 20.2)),
    rammers: ease(t, 19.2, 19.8) * (1 - ease(t, 22.7, 23.3)),
    roll: Math.PI * (1 - ease(t, 26.5, 28.6)),
    rollLift: 1.95 * pulse(t, 26.1, 27.4, 27.7, 29),
    draw: 2.6 * ease(t, 29, 30.5),
    drawAway: ease(t, 30.1, 31.4),
    pins: 2.3 * ease(t, 32.7, 33.9),
    copeLift: 2.3 * ease(t, 33.9, 35.1),
    copeTilt: t < C.core ? -1.05 * ease(t, 34.7, 35.9) : 0,
    copeWay: t < C.core ? 0 : 1,
    copeHang: 3.6 * (1 - ease(t, 44.4, 47)),
    boxOpen: ease(t, 36.5, 38),
    boxCore: ease(t, 37.8, 39.4),
    coreLift: 2.4 * (1 - ease(t, 40.2, 42.9)),
    weights: 1 - fall(t, 47.2, 48.3),
    ladle: { way: 1 - ease(t, 53.6, 55.8) + ease(t, 67.1, 69), tilt: mix(8, 47, ease(t, 54.7, 56.2)) + 30 * lin(t, 56.2, 66.5) - 68 * ease(t, 66.6, 68) },
    stream: STREAM,
    // the cope becomes glass from the top down to the parting plane; it is whole again in the close view of the pour
    scan: within(t, 54, 58.5) || second ? 9 : mix(BOX.cope + 0.12, 0, ease(t, 50, 52.2)),
    melt: {
      cup: mix(1.4, FULL_Y, ease(t, 56.25, 57.2)),
      sprue: mix(FULL_Y, -0.36, fall(t, 58.7, 59.3)),
      runner: lin(t, 59.2, 60.3),
      level: levelAt(fill),
      temp: POUR_T,
    },
    cutM: second ? 9 : mix(FULL_Y + 0.1, 0, ease(t, 68.6, 70.4)),
    cutX: second ? -0.83 : -9,
    front: second ? shell(t, 75.9, 81.3, 0.27) : shell(t, 70.2, 75.4, 0.125),
    sink: ease(t, 75.9, 81.2),
    hall: 1 - 0.84 * pulse(t, 53.5, 55.6, 81.95, 82) - 0.42 * pulse(t, 81.95, 82, 89.95, 90),
    glow: pulse(t, 56.1, 56.7, 74, 82),
    shake: { open: ease(t, SHAKE.flask - 0.4, SHAKE.flask + 0.9), breakUp: SHAKE.start, amp: pulse(t, 82.6, 83, 88.4, 89.4), temp: mix(760, 560, lin(t, 82, 90)) },
    finish: { cut1: lin(t, 90.7, 92.3), cut2: lin(t, 92.7, 94), blast: ease(t, 95.2, 97.4), machined: ease(t, 97.6, 99.4) },
  };
}
