/**
 * Script of the film "Beverage can": chapters, camera and the times of all movements. Lengths of the film scene: 1 unit = 20 mm.
 * Sizes and order of the steps: TALAT 3710 (Case study on can making) and data sheets of 330 ml cans.
 */
import { CAN, CUP_H, H_RAW, TRAVEL } from './shape';
import { ease, lin, mix, type Cam, type Shot } from '../timing';
import type { Chapter } from '../types';

/** Units per mm. */
export const U = 1 / 20;
/** Beginnings of the chapters. */
export const C = { part: 0, roll: 7, cup: 18, iron: 30, dome: 44, trim: 50, wash: 56.5, print: 63, spray: 75, neck: 81.5, end: 92, fill: 105.5, seam: 115, done: 127.5 } as const;
export const DURATION = 135;
/** Second shots inside a chapter. */
export const T = { cold: 11.4, press: 25.4, oven: 71.4, convert: 95.6, close: 118.2 } as const;

export const CHAPTERS: readonly Chapter[] = [
  { at: C.part, title: 'The can', text: 'A 330 ml can is made of only three pieces: body, end and tab. The body is one piece of aluminum without a seam. Its wall is about 0.1 mm thick, not much more than a hair, and still holds more than 6 bar.', see: [] },
  { at: C.roll, title: 'Rolling the sheet', text: 'A cast slab about half a meter thick is hot rolled to a few millimeters and then cold rolled to a strip of about 0.3 mm. The volume stays, so the strip leaves the rolls faster than it enters. Cold rolling also hardens the metal. (Strip drawn thicker than it is.)', see: [['rolling', 'flat_4high'], ['rolling', 'tandem']] },
  { at: C.cup, title: 'Blanking and cupping', text: 'The press cuts a round blank of about 140 mm and draws it into a cup of 90 mm in the same stroke. The outer punch cuts and then holds the blank, the inner punch draws. The skeleton that remains is melted again. (Sheet drawn 5 times thicker.)', see: [['sheet', 'shearing'], ['sheet', 'deep_drawing']] },
  { at: C.iron, title: 'Redrawing and ironing', text: 'A ram pushes the cup through a redraw die, 90 to 66 mm, and then through three ironing rings. Each ring is a little narrower, so the wall becomes thinner, from 0.28 to 0.1 mm, and longer. The base keeps its thickness. A real stroke takes a fifth of a second.', see: [['sheet', 'ironing'], ['sheet', 'deep_drawing']] },
  { at: C.dome, title: 'Doming the base', text: 'At the end of the stroke the ram presses the base against a dome-shaped die. The dome carries the pressure of the drink like an arch carries a bridge; a flat base this thin would bulge and the can would not stand.', see: [['sheet', 'stretch_forming']] },
  { at: C.trim, title: 'Trimming', text: 'The edge is wavy: rolled sheet is not equally strong in all directions, so drawing leaves four ears. The can turns against a round knife, which cuts it to an exact height.', see: [['sheet', 'shearing']] },
  { at: C.wash, title: 'Washing and drying', text: 'Upside down on a wire belt the cans pass through acid, rinsing water and hot air. The oil of the drawing is removed, and a thin treated layer remains on which paint and lacquer hold.', see: [] },
  { at: C.print, title: 'Printing', text: 'Each ink roller puts one color on a rubber blanket. The can rolls over the blanket once and takes all colors at the same time, more than a thousand cans a minute. A clear varnish follows and an oven dries both.', see: [] },
  { at: C.spray, title: 'Lacquer inside', text: 'While the can spins, a nozzle sprays a thin lacquer onto the inside and an oven cures it. The drink never touches the metal: the acid would attack the aluminum and spoil the taste.', see: [] },
  { at: C.neck, title: 'Necking and flanging', text: 'A smaller mouth needs a smaller and cheaper end. The edge is pushed into about a dozen dies, each a little narrower, because one large step would wrinkle the thin wall. Then rollers bend the edge outward: the flange for the seam.', see: [['sheetx', 'flanging']] },
  { at: C.end, title: 'The end and the tab', text: 'The end is pressed from a harder, slightly thicker alloy. A bubble in its middle becomes a rivet that holds the tab, so no hole is needed. A knife scores the opening until less than half of the thickness remains: there it tears when the tab is lifted.', see: [['sheet', 'shearing'], ['sheetx', 'embossing']] },
  { at: C.fill, title: 'Filling', text: 'The cold drink runs down the wall under pressure, so that the gas stays in it. The liquid first fills the ring around the dome, then the can. A little space is left at the top, and carbon dioxide drives out the air before the end is set on.', see: [] },
  { at: C.seam, title: 'Double seaming', text: 'The can turns between a chuck and two rollers. The first roller curls the edge of the end under the flange, the second presses the folds together: three layers of the end and two of the body. A soft compound in between makes the seam tight.', see: [['sheetx', 'hemming']] },
  { at: C.done, title: 'The finished can', text: 'About 13 g of aluminum. From the coil to the filled can the metal was only formed and never machined. It can be melted down and rolled again as often as needed.', see: [] },
];

const cam = (x: number, y: number, z: number, az: number, el: number, d: number, fov = 28): Cam => ({ x, y, z, az, el, d, fov });
/** Place of the ram on the picture (units). */
export const ramAt = (t: number) => ram(t) * U;

/** Travel of the ram in mm. */
export function ram(t: number): number {
  if (t < C.dome) {
    const a = mix(-34, 0, ease(t, 31, 32.6));
    return a + 60 * ease(t, 32.6, 36) + 88 * ease(t, 35.6, 38.4) + 112 * ease(t, 38, 40.8) + (TRAVEL - CAN.dome - 262) * ease(t, 40.4, 43.4);
  }
  return TRAVEL - CAN.dome + CAN.dome * ease(t, C.dome + 1, C.dome + 2.9) - 200 * ease(t, C.dome + 3.7, C.dome + 6);
}
const followed = (t: number, dx: number, az: number, el: number, d: number): readonly [number, Cam] => [t, cam(ram(t) * U + dx, 0, 0, az, el, d)];

export const SHOTS: readonly Shot[] = [
  { keys: [[0, cam(0, 2.8, 0, 34, 10, 16)], [2.9, cam(0, 3.9, 0, 22, 20, 21)], [4.8, cam(0, 3.9, 0, 12, 22, 20.5)], [C.roll, cam(0, 3.2, 0, 4, 25, 15.5)]] },
  { dip: 0.35, keys: [[C.roll, cam(-0.6, -0.2, 0, 32, 16, 30)], [T.cold, cam(1.4, -0.2, 0, 20, 20, 25)]] },
  { dip: 0.25, keys: [[T.cold, cam(0, -0.8, 0, 28, 17, 34)], [14, cam(0.2, -0.2, 0, 15, 12, 17)], [C.cup, cam(0.2, 0, 0, 5, 7, 8.5)]] },
  { dip: 0.35, keys: [[C.cup, cam(0, 0, 0, 16, 20, 21)], [20.4, cam(0, 0.1, 0, 5, 13, 14.5)], [23.4, cam(0.1, -0.9, 0, -3, 12, 13.5)], [T.press, cam(0.4, -3, 0, -5, 13, 17)]] },
  { keys: [[T.press, cam(3, -2.2, 0, 27, 17, 34)], [C.iron, cam(5.5, -3, 0, 38, 19, 30)]] },
  { dip: 0.35, keys: [[C.iron, cam(1.5, 0.1, 0, 14, 20, 17)], followed(32.6, 1.2, 6, 17, 12), followed(34, 1.2, 5, 16, 11.4), followed(35.8, 0.9, 4, 15, 11), followed(37.2, 0.2, 3, 14, 11), followed(38.6, -0.4, 2, 14, 11.2), followed(39.8, -0.8, 0, 14, 11.6), followed(41, -1.2, -3, 15, 12.2), followed(42.2, -1.7, -6, 16, 12.6), followed(C.dome, -2, -8, 17, 13)] },
  { keys: [[C.dome, cam((TRAVEL - 16) * U, 0, 0, -12, 13, 9.4)], [47.4, cam((TRAVEL - 14) * U, 0, 0, -4, 11, 8.4)], [C.trim, cam((TRAVEL - 60) * U, 0, 0, 8, 15, 13)]] },
  { dip: 0.3, keys: [[C.trim, cam(3.4, 0.4, 0, 44, 15, 17)], [52.6, cam(4.8, 0.5, 0, 34, 14, 12.5)], [C.wash, cam(5, -0.4, 0, 26, 16, 14)]] },
  { dip: 0.35, keys: [[C.wash, cam(-2, 2.4, 0, 36, 17, 47)], [C.print, cam(3, 2.2, 0, 24, 11, 37)]] },
  { dip: 0.35, keys: [[C.print, cam(-1, 6.5, -1, 44, 5, 52)], [64.8, cam(-0.5, 4.5, 0, 37, 5, 42)], [67.2, cam(0.2, 0.2, 0.6, 27, 25, 19)], [T.oven, cam(0.2, 0, 0.8, 14, 27, 17)]] },
  { dip: 0.25, keys: [[T.oven, cam(-1, 0.6, 0, 40, 9, 31)], [C.spray, cam(1.5, 0.6, 0, 33, 12, 27)]] },
  { dip: 0.3, keys: [[C.spray, cam(1.6, 0, 0, 22, 17, 14)], [C.neck, cam(2.2, 0, 0, 8, 14, 11.5)]] },
  { dip: 0.3, keys: [[C.neck, cam(0, 4.4, 0, 20, 14, 16)], [84, cam(0, 4.9, 0, 9, 12, 12.6)], [88.6, cam(0, 5, 0, -6, 13, 11.6)], [C.end, cam(0, 4.7, 0, -20, 19, 13)]] },
  { dip: 0.35, keys: [[C.end, cam(0, 0.1, 0, 12, 19, 10.5)], [T.convert, cam(0, 0.1, 0, 4, 15, 7.4)]] },
  { dip: 0.25, keys: [[T.convert, cam(0, 0.2, 0, 26, 34, 12.5)], [98.1, cam(0.5, 0.2, 0, 20, 36, 10.5)], [98.9, cam(4.3, 0.2, 0, 17, 37, 10.4)], [100.5, cam(5, 0.2, 0, 12, 38, 9.6)], [101.3, cam(8.9, 0.2, 0, 8, 39, 9.4)], [103, cam(9.2, 0.1, 0, -6, 41, 7.8)], [C.fill, cam(9.2, 0, 0, -20, 43, 7.2)]] },
  { dip: 0.35, keys: [[C.fill, cam(0, 3.3, 0, 12, 10, 15.5)], [109, cam(0, 2.4, 0, 4, 8, 12.4)], [112.4, cam(0, 3.4, 0, -4, 9, 12.6)], [C.seam, cam(0, 4.6, 0, -8, 14, 12.4)]] },
  { dip: 0.3, keys: [[C.seam, cam(0, 4.2, 0, 26, 14, 15.5)], [T.close, cam(0.1, 5.3, 0, 12, 15, 11.5)]] },
  { dip: 0.25, keys: [[T.close, cam(26.6, 1.1, 0, 14, 12, 15)], [122, cam(26.7, 1.2, 0, 5, 9, 12.4)], [C.done, cam(26.6, 1.3, 0, -3, 8, 10.6)]] },
  { dip: 0.35, keys: [[C.done, cam(0, 2.9, 0, -22, 26, 13.5)], [DURATION, cam(0, 2.75, 0, 12, 11, 15)]] },
];

/** Cupping press: every stroke cuts, draws and drops one cup. Times of its phases as fractions of the stroke. */
export interface Stroke { feed: number; cut: number; depth: number; drop: number; lift: number }
const DEEP = 58;
export function stroke(u: number): Stroke {
  return {
    feed: ease(u, 0, 0.16),
    cut: ease(u, 0.2, 0.28),
    depth: DEEP * ease(u, 0.3, 0.7),
    drop: lin(u, 0.7, 1),
    lift: ease(u, 0.74, 0.94),
  };
}
/** Number of the stroke and position in it: one slow stroke in section, then the running press. */
export function press(t: number): { n: number; u: number } {
  if (t < T.press) return { n: 0, u: lin(t, C.cup + 0.3, T.press + 0.1) * 0.999 };
  const q = (t - T.press) / 1.35;
  return { n: 1 + Math.floor(q), u: q - Math.floor(q) };
}
export const CUP_DROP = { h: CUP_H, raw: H_RAW };
