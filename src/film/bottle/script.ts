/** Script of the film "PET bottle" (0.5 l). Lengths of the film scene: 1 unit = 35 mm, except for the dryer and the screw. */
import { ease, lin, mix, type Cam, type Shot } from '../timing';
import type { Chapter } from '../types';
import { PET } from './shape';

export const U = 1 / 35;
export const C = { part: 0, dry: 6.5, melt: 14.5, mold: 27.5, heat: 41.6, blow: 51.6, fill: 66.6, cap: 78.6, done: 89.6 } as const;
export const DURATION = 99;

export const CHAPTERS: readonly Chapter[] = [
  { at: C.part, title: 'The bottle', text: 'A half-liter bottle of PET. It begins as a small thick tube with a finished thread, the preform, which is then blown up like a balloon. Its wall gets ten times thinner, about 0.3 mm.', see: [] },
  { at: C.dry, title: 'Drying the pellets', text: 'PET comes as small pellets and takes up water from the air. In the melt this water would cut the long molecules and make the bottle weak and cloudy. So dry air of about 170 °C flows through the pellets for hours, until less than 50 parts per million of water are left.', see: [] },
  { at: C.melt, title: 'Melting in the screw', text: 'The turning screw carries the pellets forward and presses them together. Friction and heater bands melt them at about 280 °C. The melt collects in front of the tip and pushes the screw back. Then the screw moves forward like a piston and injects.', see: [['plastics', 'injection'], ['plastics', 'extrusion_poly']] },
  { at: C.mold, title: 'Molding the preform', text: 'The melt enters at the closed end and rises between cavity and core up to the thread. Cold water in the mold freezes it so fast that no crystals form: the plastic stays clear. The mold opens, the neck rings push the preforms off the cores and let them fall. Real molds have up to a hundred cavities and more.', see: [['plastics', 'injection']] },
  { at: C.heat, title: 'Heating the preform', text: 'The preforms turn in front of infrared lamps until the body is about 105 °C warm: soft like rubber, but far from melting. A shield keeps the neck cold, because the thread must not change any more. The color shows the temperature.', see: [['plastics', 'thermoforming']] },
  { at: C.blow, title: 'Stretch blow molding', text: 'A rod stretches the preform to more than twice its length, and air blows it up to more than three times its diameter. Stretching in two directions lines up the molecules: the thin wall becomes strong and holds gas better. At the cold mold it freezes in its final shape. The volume of the plastic stays the same.', see: [['plastics', 'blow_molding'], ['plasticsx', 'injection_blow']] },
  { at: C.fill, title: 'Filling', text: 'The jet falls to the bottom, draws air with it and stirs the water. The level rises slowly in the wide body and fast in the shoulder. A small space stays free, so that the bottle can be opened and the water can expand when it gets warm.', see: [] },
  { at: C.cap, title: 'Cap and label', text: 'The cap is injection molded from polyethylene. A turning head screws it on with a set torque; the ring at its lower edge breaks at the first opening. Then the bottle rolls along a drum and takes the label with it.', see: [['plastics', 'injection']] },
  { at: C.done, title: 'The finished bottle', text: 'About 24 g of plastic hold half a kilogram of water. PET can be collected, washed, melted and molded again; the cap and the label are separated because they float in water.', see: [] },
];

/** Injection unit: way of the screw to the back (0..1), turns, share of the push. */
export const SCREW = { back: [C.melt + 1.2, C.melt + 9.2], push: [C.melt + 10, C.melt + 11.6] } as const;
export const screwBack = (t: number) => ease(t, SCREW.back[0] - 1, SCREW.back[1]) * (1 - lin(t, ...SCREW.push) ** 1.1);
/** Mold: closed, filled part of the cavity, frozen, opened, stripped, let go. */
const M = C.mold;
export const MOLD = { close: [M + 0.3, M + 1.7], fill: [M + 2.4, M + 6.2], cool: [M + 6.4, M + 9.4], open: [M + 9.8, M + 11.4], strip: [M + 11.5, M + 12.4], drop: M + 12.7 } as const;
export const pour = (t: number) => { const u = lin(t, ...MOLD.fill); return u < 0.86 ? (u / 0.86) * 0.95 : 0.95 + 0.05 * (1 - (1 - (u - 0.86) / 0.14) ** 2); };
/** Blowing: preform in, mold shut, nozzle, rod, bubble, end. */
const B = C.blow;
export const BLOW = { enter: [B + 0.2, B + 1.3], shut: [B + 1.5, B + 2.8], nozzle: [B + 2.9, B + 3.7], rod: [B + 4, B + 6.8], air: [B + 5.2, B + 10], up: [B + 11.4, B + 12.4], open: [B + 12.3, B + 13.6] } as const;
export const rodAt = (t: number) => ease(t, ...BLOW.rod) * (1 - ease(t, ...BLOW.up));
export const stretched = (t: number) => ease(t, ...BLOW.rod);
export const bubble = (t: number) => 0.3 * ease(t, BLOW.air[0], BLOW.air[0] + 2.2) + 0.7 * ease(t, BLOW.air[0] + 1.5, BLOW.air[1]);
/** Filling: volume in mm³ and share of the full stream. */
export const POUR = [C.fill + 1.2, C.fill + 8.8] as const;
export const VOLUME = 500e3;
export function poured(t: number): { v: number; rate: number } {
  const u = lin(t, ...POUR);
  const a = 0.08;
  const f = u < a ? (u * u) / (2 * a) : u > 1 - a ? 1 - a - (1 - u) ** 2 / (2 * a) : u - a / 2;
  return { v: (VOLUME * f) / (1 - a), rate: Math.max(0, Math.min(1, u / a, (1 - u) / a)) };
}
/** Cap and label. */
export const CAP = { down: [C.cap + 0.5, C.cap + 1.6], turn: [C.cap + 1.5, C.cap + 3.2], up: [C.cap + 3.4, C.cap + 4.3], wrap: [C.cap + 5, C.cap + 9.2] } as const;

const cam = (x: number, y: number, z: number, az: number, el: number, d: number, fov = 28): Cam => ({ x, y, z, az, el, d, fov });
export const TALL = PET.H * U;
export const SHOTS: readonly Shot[] = [
  { keys: [[0, cam(0.9, 3.1, 0, 30, 10, 17)], [C.dry, cam(0.9, 3.1, 0, 4, 14, 15.5)]] },
  { dip: 0.35, keys: [[C.dry, cam(0, 0.4, 0, 28, 14, 29)], [C.melt, cam(0, -1, 0, 8, 10, 18)]] },
  { dip: 0.35, keys: [[C.melt, cam(1, 0.6, 0, 26, 15, 33)], [16.8, cam(5.8, 0.5, 0, 16, 13, 14)], [19.6, cam(2.6, 0, 0, 8, 12, 11)], [22.6, cam(-1.6, 0, 0, 2, 11, 11)], [24.4, cam(-3, 0, 0, -3, 11, 11.5)], [C.mold, cam(-3.2, 0, 0, -8, 13, 13)]] },
  { dip: 0.35, keys: [[C.mold, cam(-0.6, 0, 0, 24, 13, 23)], [30, cam(0.9, 0.7, 0, 8, 9, 11.5)], [34, cam(0.9, 0.7, 0, 0, 7, 9)], [36.8, cam(0.6, 0.6, 0, -4, 8, 11)], [39, cam(-2.2, 0, 0, -2, 9, 19)], [C.heat, cam(-3, -0.8, 0, 6, 9, 20)]] },
  { dip: 0.35, keys: [[C.heat, cam(0, -0.7, 0, 34, 14, 21)], [C.blow, cam(1.5, -0.9, 0, 12, 9, 11)]] },
  { dip: 0.35, keys: [[C.blow, cam(0, 0.6, 0, 20, 10, 20)], [C.blow + 2.8, cam(0, 0.5, 0, 10, 8, 16)], [C.blow + 6, cam(0, 0.2, 0, 4, 6, 14.5)], [C.blow + 10.5, cam(0, -0.2, 0, -4, 5, 14)], [C.fill, cam(0, 0.4, 0, -14, 9, 19)]] },
  { dip: 0.35, keys: [[C.fill, cam(0, 3.8, 0, 14, 9, 18)], [C.fill + 3, cam(0, 2.9, 0, 6, 8, 15)], [C.fill + 8.4, cam(0, 3.9, 0, -4, 8, 14)], [C.cap, cam(0, 4.2, 0, -10, 11, 16)]] },
  { dip: 0.3, keys: [[C.cap, cam(0, 5.2, 0, 18, 12, 13)], [C.cap + 3.6, cam(0, 5.3, 0, 8, 13, 9)], [C.cap + 5.4, cam(0.6, 3.2, 0, 14, 12, 15.5)], [C.done, cam(0.5, 3, 0, 2, 10, 14.5)]] },
  { dip: 0.35, keys: [[C.done, cam(0, 3, 0, -24, 11, 15.4)], [DURATION, cam(0, 2.9, 0, 10, 8, 16.8)]] },
];
export const warmth = (x: number) => mix(20, 105, x);
