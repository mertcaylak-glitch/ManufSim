/** The calculated forgings and extrusions. Coordinates: symmetry plane x = 0, parting plane y = 0, y down, px. */
import { fibres, fillet, lerp, resample } from './shapes.mjs';

/** Upper die with a web, a rib and a flash land, right half: w, rib = half heights of the closed section. */
const hDie = ({ web = 10.2, rib = 45.2, RI = 54, RO = 112, R = 9, r = 7, fl = 4 }) =>
  fillet([[-40, -web], [RI - 4, -web, R], [RI + 4, -rib, r], [RO - 4, -rib, r], [RO + 4, -fl, 5], [RO + 28, -fl, 2], [RO + 34, -12, 2], [230, -12], [230, -130], [-40, -130]]);
const mirrored = (d) => d.map(([x, y]) => [x, -y]);
/** Height of a rounded end: 1 up to a, then an ellipse to b. */
const nose = (x, a, b) => (x > a ? Math.sqrt(Math.max(0, 1 - ((x - a) / (b - a)) ** 2)) : 1);
const step = (x, a, b) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

/** Quarter section: the dies close by `open` on each side. */
function quarter({ die, h, end, open, mu = 0.22, late, ks = [0, 0.2, 0.4, 0.6, 0.8], dx = 1.4 }) {
  const N = 120;
  const top = Array.from({ length: N + 1 }, (_, i) => { const x = (end * i) / N; return [x, -h(x)]; });
  const surface = resample([...top, [end, 0]], 1.05, false);
  return {
    sim: {
      box: [0, -112, 182, 0], dx, billet: [[...top, [end, 0], [0, 0]]], symX: true, symY: 'bottom', K: 450, damp: 0.02, stroke: open, speed: 0.15, frames: 36, late,
      marks: [surface, ...fibres(h, 0, end * 0.995, 0, ks.map((k) => -k), 48)],
      tools: [{ poly: die, move: (s) => [0, -open * (1 - s)], mu, gauge: true }],
    },
    meta: { open, die, kind: 'quarter' },
  };
}

export const CASES = {
  // ── two ribs and a web
  h_good: () => quarter({ die: hDie({}), open: 40, end: 108, h: (x) => lerp(21.6, 42.6, step(x, 30, 64)) * nose(x, 88, 108) }),
  h_thick: () => quarter({
    die: hDie({}), open: 38, end: 103, h: (x) => 44 * nose(x, 84, 103),
    late: [{ s: 0.74, line: Array.from({ length: 33 }, (_, i) => { const u = i / 32; return [lerp(48, 119, u), -lerp(19, 9, u) - 5 * Math.sin(Math.PI * u) - 1.1 * Math.sin(i * 2.3)]; }) }],
  }),
  h_thin: () => {
    const h = (x) => lerp(4.8, 55.5, step(x, 34, 59)) * nose(x, 92, 111);
    const wave = (x) => 2.4 * Math.cos((x * Math.PI) / 25) * Math.max(0, 1 - (x / 50) ** 2);
    const die = hDie({});
    const xs = Array.from({ length: 112 }, (_, i) => i);
    const top = xs.map((x) => [x, wave(x) - h(x)]);
    const bot = xs.map((x) => [x, wave(x) + h(x)]).reverse();
    const open = 44;
    return {
      sim: {
        box: [0, -108, 182, 108], dx: 1.5, billet: [[...top, ...bot]], symX: true, K: 450, damp: 0.02, stroke: open, speed: 0.15, frames: 36,
        marks: [resample([...top, ...bot.slice(1)], 1, false), ...fibres(h, 0, 110.4, 0, [-0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8], 48).map((l) => l.map(([x, y]) => [x, y + wave(x)]))],
        tools: [{ poly: die, move: (s) => [0, -open * (1 - s)], mu: 0.25, gauge: true }, { poly: mirrored(die), move: (s) => [0, open * (1 - s)], mu: 0.25 }],
      },
      meta: { open, die, kind: 'half' },
    };
  },
  // ── fillet radius at the entrance of the rib cavity
  r_small: () => quarter({ die: hDie({ R: 1.2, RI: 56, RO: 118, rib: 49 }), open: 55, end: 68, h: (x) => 63 * nose(x, 62, 68.5), late: [{ s: 0.84, line: resample([[56.5, -31], [61, -28.5], [65, -22], [67.5, -14], [69, -8]], 1.2, false) }] }),
  r_large: () => quarter({ die: hDie({ R: 24, RI: 50, RO: 118, rib: 49 }), open: 55, end: 68, h: (x) => 63 * nose(x, 62, 68.5) }),
  // ── direct extrusion to the end of the billet, axisymmetric; axis y = 0
  x_pipe: () => extrusion({ angle: 88, mu: 0.45, end: 0.965 }),
  x_sound: () => extrusion({ angle: 50, mu: 0.05, end: 0.8 }),
  // ── small reductions: centre burst with a steep die, compression with a flat die and a larger reduction
  c_burst: () => extrusion({ angle: 45, mu: 0.06, end: 0.7, r: 44, L: 150, xIn: 172, speed: 0.12, probe: true }),
  c_sound: () => extrusion({ angle: 11, mu: 0.06, end: 0.72, r: 34, L: 142, xIn: 140, speed: 0.09, probe: true }),
  // ── impression-die forging of a round part with hub, web and rim; calculated with the axis lying down (x = height
  //    above the parting plane, −y = radius), stored upright (x = radius, y down). Height 88, radius 100 with the flash
  f_round: () => {
    const [H, open, r0] = [44, 44, 51.4];
    const die = fillet([[H, 40], [H, -54, 5], [13, -59, 8], [13, -68, 7], [21, -71, 5], [21, -86, 5], [3, -90, 4], [3, -102, 1.5], [9, -106, 2], [9, -138], [130, -138], [130, 40]]);
    const side = resample([[0, -r0], [H + open, -r0], [H + open, 0]], 1.05, false);
    return {
      sim: {
        box: [0, -134, 96, 0], dx: 1.4, axi: true, symX: true, K: 450, skin: 0.4, damp: 0.02, stroke: open, speed: 0.13, frames: 40,
        billet: [[[0, 0], [H + open, 0], [H + open, -r0], [0, -r0]]],
        marks: [side, ...[0.2, 0.4, 0.6, 0.8].map((k) => Array.from({ length: 44 }, (_, i) => [((H + open) * i * 0.995) / 43, -k * r0])), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => Array.from({ length: 26 }, (_, j) => [i * 11, (-j / 25) * (r0 - 0.4)]))],
        tools: [{ poly: die, move: (s) => [open * (1 - s), 0], mu: 0.15, gauge: 'x' }],
      },
      upright: true,
      meta: { open, die, kind: 'round' },
    };
  },
};

export function extrusion({ angle, mu, end, R = 50, r = 25, L = 158, xIn = 186, speed = 0.07, probe }) {
  const cone = (R - r) / Math.tan((angle * Math.PI) / 180);
  const die = fillet([[xIn, -R], [xIn + cone, -r, 2.5], [xIn + cone + 8, -r, 1], [xIn + cone + 10, -r - 5], [xIn + cone + 60, -r - 5], [xIn + cone + 60, -R - 40], [xIn, -R - 40]]);
  const wall = [[-60, -R], [xIn + 2, -R], [xIn + 2, -R - 40], [-60, -R - 40]];
  const x0 = xIn - L;
  const travel = L * end;
  const ram = [[x0 - 80, -R], [x0, -R], [x0, 20], [x0 - 80, 20]];
  const face = resample([[x0 + 0.3, 0], [x0 + 0.3, -R + 0.4], [xIn - 0.4, -R + 0.4], [xIn - 0.4, 0]], 2, false);
  return {
    sim: {
      box: [x0 - 4, -R - 6, 300, 0], dx: 2, axi: true, K: 300, skin: 0.5, damp: 0.005, probe, billet: [[[x0, 0], [x0, -R], [xIn, -R], [xIn, 0]]], stroke: travel, speed, frames: 42, exit: 290,
      marks: [face, ...[0, 0.2, 0.4, 0.6, 0.8].map((k) => Array.from({ length: 60 }, (_, i) => [lerp(x0 + 0.5, xIn - 0.5, i / 59), -k * R])), ...Array.from({ length: Math.floor(L / 12) }, (_, i) => Array.from({ length: 14 }, (_, j) => [x0 + 6 + i * 12, -(j / 13) * (R - 0.6)]))],
      tools: [{ poly: die, move: () => [0, 0], mu }, { poly: wall, move: () => [0, 0], mu }, { poly: ram, move: (s) => [travel * s, 0], mu: 0.3, gauge: true }],
    },
    meta: { R, r, xIn, x0, travel, angle, die, kind: 'axi' },
  };
}
