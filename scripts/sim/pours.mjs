/** Cavities of the galleries and how the liquid enters them. Coordinates of the drawings, px, y down. */
const area = (pts) => { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); return Math.abs(a / 2); };
/** Metal runs easily, polymer melts and resins creep and stick to the wall. */
const METAL = { g: 0.012, visc: 0.05, stick: 0.03, vMax: 2.4 };
const MELT = { g: 0, visc: 0.5, stick: 0.15, drag: 0.1, vMax: 1.8, settle: 0.05, close: 4 };

export const POURS = {
  // ── casting gallery
  /** Plaster mould: bottom gated thin-wall part with an open riser; metal stands at y = 82 in sprue and riser. */
  plaster: () => {
    const cavity = [[176, 40], [176, 224], [214, 224], [214, 214], [226, 214], [226, 130], [242, 130], [242, 196], [346, 196], [346, 130], [362, 130], [362, 214], [374, 214], [374, 224], [392, 224], [392, 60], [404, 60], [404, 236], [164, 236], [164, 40]];
    return { ...METAL, visc: 0.1, stick: 0.05, cavity, dx: 2, inlet: { box: [166.5, 41, 173.5, 47], v: [0, 1.0] }, area: area(cavity) - 12 * 42 - 12 * 22, frames: 110, settle: 0.35, calm: 0.02 };
  },
  /** Cavity between two cakes of a flaskless mould string, x = 0 in the parting plane. */
  flaskless: () => {
    const half = [[5.5, 80], [5.5, 96], [4, 132], [13, 138], [13, 176], [5, 180], [5, 196], [0, 200]];
    const cavity = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
    return { ...METAL, visc: 0.2, stick: 0.1, g: 0.01, cavity, dx: 1.2, inlet: { box: [-2.8, 81, 2.8, 86], v: [0, 0.8] }, area: area(cavity) - 11 * 17, frames: 70 };
  },
  /** Low-pressure wheel, right half, x = 0 on the axis: the metal is pushed up through the stalk. */
  wheel: () => {
    const cavity = [[0, 86], [26, 86], [26, 100], [86, 108], [86, 78], [116, 78], [116, 148], [100, 148], [94, 124], [26, 120], [20, 140], [12, 140], [12, 170], [0, 170]];
    return { ...METAL, visc: 0.15, cavity, dx: 2, inlet: { box: [0, 163, 12, 170], v: [0, -0.62] }, area: area(cavity), frames: 90, settle: 0.04 };
  },
  /** Semicentrifugal wheel, right half, x = 0 on the vertical axis. */
  rotor: () => {
    const cavity = [[0, 70], [16, 70], [16, 96], [52, 96], [52, 148], [150, 148], [150, 112], [186, 112], [186, 212], [150, 212], [150, 176], [52, 176], [52, 226], [0, 226]];
    return { ...METAL, visc: 0.2, stick: 0.05, spin: 0.0012, vMax: 4.2, cavity, dx: 2.2, inlet: { box: [0, 71, 6, 77], v: [0, 1.4] }, area: area(cavity) - 16 * 22, frames: 100 };
  },
  /** One mould of a centrifuging table in the frame of the table: x = radius, y = tangential. */
  spun: () => {
    const cavity = [[14, -4], [84, -4], [84, -8], [92, -8], [92, -26], [126, -26], [126, -12], [112, -12], [112, 10], [126, 10], [126, 26], [92, 26], [92, 8], [84, 8], [84, 4], [14, 4]];
    return { ...METAL, g: 0, visc: 0.06, turn: -0.022, vMax: 2.6, cavity, dx: 1.5, inlet: { box: [14, -4, 20, 4], v: [0.75, 0] }, area: area(cavity), frames: 90, settle: 0.04 };
  },
  /** Slush mould about its trunnion. */
  slush: () => {
    const half = [[52, -84], [50, -62], [44, -38], [46, -14], [55, 14], [58, 38], [52, 60], [38, 74], [16, 78]];
    const cavity = [[-52, -110], [52, -110], ...half, ...half.map(([x, y]) => [-x, y]).reverse()];
    return { ...METAL, visc: 0.35, stick: 0.1, g: 0.008, cavity, dx: 2.6, inlet: { box: [6, -109, 14, -102], v: [0, 0.9] }, area: 0.94 * (area(cavity) - 104 * 26), frames: 100, settle: 0.3 };
  },
  // ── polymers
  /** Plunger injection, upper half of the mould: sprue, runner, gate, cavity; y = 104 is the axis of the sprue. */
  twinMould: () => {
    const cavity = [[332, 98.5], [258, 100], [258, 76], [250, 76], [250, 42], [228, 42], [228, 82], [250, 82], [250, 104], [332, 104]];
    return { ...MELT, vMax: 2.6, cavity, dx: 1.3, inlet: { box: [325, 98.5, 332, 104], v: [-0.4, 0] }, area: 1.03 * area(cavity), frames: 80 };
  },
  /** Insert moulding: the melt flows round a knurled brass insert on its pin. */
  insert: () => {
    const cavity = [[310, 100], [374, 100], [380, 106], [380, 186], [520, 188], [520, 200], [380, 198], [380, 214], [374, 220], [310, 220]];
    const cores = [[[310, 136], [322, 136], [322, 143], [332, 143], [332, 136], [346, 136], [346, 184], [332, 184], [332, 177], [322, 177], [322, 184], [310, 184]]];
    return { ...MELT, cavity, cores, dx: 2.2, inlet: { box: [512, 188, 520, 200], v: [-0.4, 0] }, area: area(cavity) - area(cores[0]), frames: 90 };
  },
  /** Transfer moulding, right half: sprue, runner, cavity; x = 0 on the axis of the pot. */
  transfer: () => {
    const cavity = [[0, 128], [5, 128], [5, 190], [100, 190], [100, 196], [152, 196], [152, 242], [74, 242], [74, 196], [0, 196]];
    return { ...MELT, cavity, dx: 1.5, inlet: { box: [0, 128, 5, 135], v: [0, 0.4] }, area: area(cavity), frames: 90 };
  },
  /** Reaction injection moulding of a thin skin: runner, up the left leg, over the top, down the right leg. */
  rim: () => {
    const cavity = [[398, 204], [470, 204], [470, 108], [484, 94], [662, 94], [676, 108], [676, 208], [660, 208], [660, 116], [650, 110], [496, 110], [486, 116], [486, 216], [398, 216]];
    return { g: 0.012, visc: 0.25, stick: 0.12, vMax: 2.4, cavity, dx: 2, inlet: { box: [398, 204, 405, 216], v: [0.6, 0] }, area: area(cavity), frames: 100, settle: 0.06 };
  },
  /** Potting: resin flows round a coil in its housing. */
  potting: () => {
    const cavity = [[200, 60], [500, 60], [500, 264], [200, 264]];
    const cores = [[[270, 138], [290, 138], [290, 152], [410, 152], [410, 138], [430, 138], [430, 232], [442, 232], [442, 240], [258, 240], [258, 232], [270, 232]]];
    return { g: 0.012, visc: 0.8, stick: 0.5, vMax: 1.8, cavity, cores, dx: 3.2, inlet: { box: [224, 61, 233, 70], v: [0, 0.8] }, area: 300 * 148 - area(cores[0]), frames: 100, settle: 0.12, close: 2.5 };
  },
};
