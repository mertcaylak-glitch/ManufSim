/**
 * Polymer & composite gallery. Liquids and powders settle with a conserved area, blown and calendered
 * walls thin by volume constancy, rolls and winders turn at the web speed and filaments are laid along the
 * true machine kinematics.
 */
import { arcPts, clipBelow, polygonArea, settle, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, rotate, type Scene, type Shape } from '../../core/shapes';
import { inside } from '../../core/contour';
import { liquid, liquidAt } from '../flow/liquid';
import insertFlow from '../flow/liquid/insert.json';
import pottingFlow from '../flow/liquid/potting.json';
import rimFlow from '../flow/liquid/rim.json';
import transferFlow from '../flow/liquid/transfer.json';
import twinFlow from '../flow/liquid/twinMould.json';
import { DEG, P, TAU, along, axis, box, circ, clipTo, dim, flow, group, hash, heaterBands, hopper, inset, lead, line, mod, panel, pathLen, poly, roll, rotArrow, scatter, screw, txt, vec } from '../../core/tech';

export const VW = 760;
export const VH = 320;

export type PlasticXMode =
  | 'plunger_injection'
  | 'insert_molding'
  | 'rim'
  | 'injection_blow'
  | 'rotomolding'
  | 'tube_coextrusion'
  | 'transfer_molding'
  | 'calendering'
  | 'potting'
  | 'fiber_spinning'
  | 'prepreg_smc'
  | 'hand_layup'
  | 'vacuum_bag'
  | 'filament_winding'
  | 'pultrusion';

const r3 = (v: number) => Number(v.toPrecision(3));
const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
const smooth = (u: number) => u * u * (3 - 2 * u);
const sat = (p: number, a: number, b: number, c: number, d: number) => smooth(ramp(p, a, b)) * (1 - smooth(ramp(p, c, d)));
const MELT = '#e3a05c' as const;
const MELT_EDGE = '#a5652a' as const;
/** Colour between two rgb values. */
const mix = (a: number[], b: number[], u: number) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], u))).join(' ')})` as `rgb(${string})`;
const HOT = [227, 160, 92];
/** Progress of the cross-linking, for the stretch in which nothing moves. */
const cureBar = (x: number, y: number, u: number): Shape[] => [txt(x, y - 7, `Cure ${Math.round(u * 100)} %`, 'start'), box(x, y, 120, 8, 'bg', { stroke: 'edge', w: 0.8 }), ...(u > 0 ? [box(x, y, 120 * u, 8, 'heat')] : [])];

// ───────────────────────────── plunger injection, mould types ─────────────────────────────

function plungerInjectionScene(p: number): Scene {
  const inj = ramp(p, 0.1, 0.36); // the melt runs through sprue, runner and gates, then the cavities fill
  const back = smooth(ramp(p, 0.62, 0.78));
  const open = sat(p, 0.64, 0.76, 0.92, 1) * 62;
  const eject = sat(p, 0.74, 0.82, 0.88, 0.95) * 18;
  const cool = ramp(p, 0.36, 0.62);
  const xPl = 250; // parting line
  const y = 104;
  const stroke = 46;
  const xP = 560 - stroke * Math.min(1, inj / twinFlow.filled) + stroke * back; // plunger face
  const fill = Math.min(1, inj / twinFlow.filled);
  const colour = mix(HOT, [159, 195, 201], smooth(cool));
  const cav = [rect(xPl - 22, 42, 22, 40), rect(xPl - 22, 126, 22, 40)];
  const dxM = -open;
  // upper half of the melt: sprue, runner in the fixed half, gate, cavity (scripts/sim, case twinMould)
  const feed = [P(332, 98.5), P(258, 100), P(258, 76), P(250, 76), P(250, 42), P(228, 42), P(228, 82), P(250, 82), P(250, 104), P(332, 104)];
  const under = (q: Pt) => P(q.x, 2 * y - q.y);
  const runner = [...feed.slice(0, 4), P(250, 82), P(250, 126), P(250, 132), P(258, 132), P(258, 108), P(332, 109.5)];
  const shapes: Shape[] = [
    // moving half
    group(
      [
        box(96, 22, 26, 164, 'steel', { stroke: 'edge' }),
        poly([P(122, 30), P(xPl, 30), P(xPl, 178), P(122, 178)], 'die', { holes: cav, stroke: 'edge', w: 1.1 }),
        ...[46, 78, 130, 162].map((yy) => circ(P(168, yy), 3.6, 'fluid', { stroke: 'edge', w: 0.7 })),
        box(132, 60 - 2, 74 + eject - 10 + 22, 4, 'steel', { stroke: 'edge', w: 0.6 }),
        box(132, 144, 74 + eject - 10 + 22, 4, 'steel', { stroke: 'edge', w: 0.6 }),
        box(126 + eject, 54, 8, 100, 'steel', { stroke: 'edge', w: 0.8 }),
      ],
      { tf: `translate(${dxM} 0)` },
    ),
    // fixed half with sprue and runner
    box(xPl, 30, 64, 148, 'die2', { stroke: 'edge', w: 1.1 }),
    box(xPl + 64, 22, 18, 164, 'steel', { stroke: 'edge' }),
    poly(runner, 'bg', { stroke: 'edge', w: 0.8 }),
  ];
  const runnerDx = dxM * ramp(p, 0.64, 0.76) + eject;
  if (inj > 0 && inj < 1) shapes.push(...liquid(twinFlow, inj, [feed], colour, { stroke: MELT_EDGE }), ...liquid(twinFlow, inj, [feed.map(under)], colour, { stroke: MELT_EDGE, map: under }), box(256, y - 1.5, 74, 3, inj > 0.3 ? colour : 'none'));
  else if (inj >= 1 && p < 0.95) shapes.push(...[runner, ...cav].map((l) => poly(l.map((q) => P(q.x + (l === runner ? runnerDx : dxM + eject), q.y)), colour, { stroke: 'edge', w: 0.8 })));
  const xB = xPl + 82;
  const barrel = [P(xB, y - 10), P(xB + 22, y - 34), P(600, y - 34), P(600, y - 21), P(xB + 40, y - 21), P(xB + 22, y - 6), P(xB, y - 5)];
  shapes.push(
    poly([P(xB + 2, y - 5), P(xB + 22, y - 6), P(xB + 40, y - 21), P(xP, y - 21), P(xP, y + 21), P(xB + 40, y + 21), P(xB + 22, y + 6), P(xB + 2, y + 5)], 'polymelt'),
    clipTo(rect(470, y - 21, Math.max(0, xP - 470), 42), scatter(470, y - 21, 110, 42, 7).map((q) => circ(P(q.x - stroke * (inj - back), q.y), 2.6, 'pellet', { stroke: 'edge', w: 0.4 }))),
    poly([P(xB + 46, y), P(xB + 66, y - 15), P(xB + 106, y - 15), P(xB + 126, y), P(xB + 106, y + 15), P(xB + 66, y + 15)], 'steel', { cyl: 'x', stroke: 'edge', w: 1 }),
    box(xB + 80, y - 21, 8, 6, 'steel', { stroke: 'edge', w: 0.7 }),
    box(xB + 80, y + 15, 8, 6, 'steel', { stroke: 'edge', w: 0.7 }),
    poly(barrel, 'die', { stroke: 'edge', w: 1.1 }),
    poly(barrel.map((q) => P(q.x, 2 * y - q.y)), 'die2', { stroke: 'edge', w: 1.1 }),
    ...heaterBands(xB + 30, xB + 150, y - 34, y + 34, 4),
    box(xP, y - 20, 130, 40, 'steel', { cyl: 'x', stroke: 'edge', w: 1 }),
    box(600, y - 40, 70, 80, 'frame', { stroke: 'edge' }),
    ...hopper(546, y - 34, 58, 54, p * 2),
    lead(P(xB + 86, y - 8), P(xB + 60, 26), 'Torpedo spreader', 'middle'),
    lead(P(xP + 60, y + 12), P(690, 168), 'Hydraulic plunger', 'middle'),
  );
  if (p > 0.1 && p < 0.36) shapes.push(vec(P(742, y), P(700, y), 'force', undefined, 2.4));
  // mould types, all opening with the machine
  const o = open / 62;
  const ty = 238;
  const t2 = 96;
  shapes.push(
    ...inset(14, 194, 236, 118, 'Two-plate: one parting line, runner is trimmed', [
      box(t2 - 46 - 20 * o, ty - 24, 40, 70, 'die', { stroke: 'edge' }),
      box(t2 + 0, ty - 24, 46, 70, 'die2', { stroke: 'edge' }),
      box(t2 - 14 - 20 * o + 9 * o, ty - 12, 8, 16, colour, { stroke: 'edge', w: 0.6 }),
      box(t2 - 14 - 20 * o + 9 * o, ty + 18, 8, 16, colour, { stroke: 'edge', w: 0.6 }),
      line([P(t2 - 6 - 11 * o, ty - 4), P(t2 - 6 - 11 * o, ty + 26)], colour, 3),
      line([P(t2 - 6 - 11 * o, ty + 11), P(t2 + 40 - 11 * o, ty + 11)], colour, 3.6),
    ]),
    ...inset(262, 194, 236, 118, 'Three-plate: runner separates itself', [
      box(340 - 56 - 26 * o, ty - 24, 36, 70, 'die', { stroke: 'edge' }),
      box(340 - 20 - 8 * o, ty - 24, 22, 70, 'die2', { stroke: 'edge' }),
      box(340 + 18 + 14 * o, ty - 24, 34, 70, 'die', { stroke: 'edge' }),
      box(340 - 28 - 22 * o, ty - 12, 8, 16, colour, { stroke: 'edge', w: 0.6 }),
      box(340 - 28 - 22 * o, ty + 18, 8, 16, colour, { stroke: 'edge', w: 0.6 }),
      line([P(340 + 4 + 2 * o, ty - 4), P(340 + 4 + 2 * o, ty + 26)], colour, 4),
      line([P(340 - 16 + 2 * o, ty - 4), P(340 + 4 + 2 * o, ty - 4)], colour, 2.2),
      line([P(340 - 16 + 2 * o, ty + 26), P(340 + 4 + 2 * o, ty + 26)], colour, 2.2),
      line([P(340 + 4 + 2 * o, ty + 11), P(340 + 46 + 2 * o, ty + 11)], colour, 3.6),
    ]),
    ...inset(510, 194, 236, 118, 'Hot runner: melt stays hot, no scrap', [
      box(610 - 54 - 22 * o, ty - 24, 40, 70, 'die', { stroke: 'edge' }),
      box(610 - 12, ty - 24, 66, 70, 'die2', { stroke: 'edge' }),
      box(610 - 22 - 12 * o, ty - 12, 8, 16, colour, { stroke: 'edge', w: 0.6 }),
      box(610 - 22 - 12 * o, ty + 18, 8, 16, colour, { stroke: 'edge', w: 0.6 }),
      box(610 + 4, ty - 18, 22, 58, 'brass', { stroke: 'edge' }),
      line([P(610 + 15, ty - 4), P(610 + 15, ty + 26)], MELT, 4.5),
      line([P(610 - 12, ty - 4), P(610 + 15, ty - 4)], MELT, 2.6),
      line([P(610 - 12, ty + 26), P(610 + 15, ty + 26)], MELT, 2.6),
      line([P(610 + 15, ty + 11), P(610 + 54, ty + 11)], MELT, 4.5),
      ...[-14, 2, 20, 36].map((d) => circ(P(610 + 30, ty + d), 2.4, 'heat')),
    ]),
  );
  return {
    shapes,
    view: 'Section',
    phase: p < 0.1 ? 'mould closed' : p < 0.36 ? 'plunger injects the melt' : p < 0.62 ? 'hold and cool' : p < 0.78 ? 'mould opens, plunger returns' : 'parts ejected',
    stages: [
      ['Closed', 0.1],
      ['Inject', 0.36],
      ['Hold, cool', 0.62],
      ['Open, eject', 0.92],
      ['Close', 1],
    ],
    hud: [
      ['Shot', `${Math.round(fill * 100)} % injected`],
      ['Torpedo', 'spreads the melt into a thin annulus against the heated barrel'],
      ['Limit vs. screw', 'poorer mixing, pressure lost in the pellet bed'],
    ],
    probe: { rigid: { plunger: 42 } },
  };
}

// ───────────────────────────── insert moulding ─────────────────────────────

function insertMoldingScene(p: number): Scene {
  const y = 160;
  const load = smooth(ramp(p, 0.02, 0.18));
  const close = smooth(ramp(p, 0.2, 0.32));
  const run = ramp(p, 0.34, 0.58);
  const fill = clamp((run / insertFlow.filled - 0.18) / 0.82, 0, 1);
  const cool = ramp(p, 0.58, 0.76);
  const open = 1 - close + smooth(ramp(p, 0.78, 0.9));
  const ej = smooth(ramp(p, 0.9, 1));
  const xPl = 380;
  const gap = open * 110;
  const cav = [P(xPl - 70, 100), P(xPl - 6, 100), P(xPl, 106), P(xPl, 214), P(xPl - 6, 220), P(xPl - 70, 220)];
  const insX = xPl - 78 - gap;
  const insertShape = (x: number): Shape[] => [
    poly([P(x, y - 17), P(x + 8, y - 17), P(x + 8, y - 24), P(x + 20, y - 24), P(x + 20, y - 17), P(x + 30, y - 17), P(x + 30, y - 24), P(x + 44, y - 24), P(x + 44, y - 10), P(x, y - 10)], 'brass', { stroke: 'edge', w: 1 }),
    poly([P(x, y + 17), P(x + 8, y + 17), P(x + 8, y + 24), P(x + 20, y + 24), P(x + 20, y + 17), P(x + 30, y + 17), P(x + 30, y + 24), P(x + 44, y + 24), P(x + 44, y + 10), P(x, y + 10)], 'brass', { stroke: 'edge', w: 1 }),
    ...Array.from({ length: 10 }, (_, i) => line([P(x + 2 + i * 4.2, y - 10), P(x + 4 + i * 4.2, y - 7.6)], 'edge', 0.8)),
    ...Array.from({ length: 10 }, (_, i) => line([P(x + 2 + i * 4.2, y + 10), P(x + 4 + i * 4.2, y + 7.6)], 'edge', 0.8)),
  ];
  const colour = mix(HOT, [159, 195, 201], smooth(cool));
  const sprue = [P(xPl, 152), P(xPl + 140, 154), P(xPl + 140, 166), P(xPl, 164)].map((q) => P(q.x, q.y + 34));
  const px = -gap + ej * 40;
  const shapes: Shape[] = [
    poly([P(170, 70), P(xPl, 70), P(xPl, 250), P(170, 250)].map((q) => P(q.x - gap, q.y)), 'die', { holes: [cav.map((q) => P(q.x - gap, q.y))], stroke: 'edge', w: 1.2 }),
    box(146 - gap, 58, 24, 204, 'steel', { stroke: 'edge' }),
    // locating pin
    box(xPl - 110 - gap, y - 9.4, 78, 18.8, 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 }),
    box(xPl, 70, 130, 180, 'die2', { stroke: 'edge', w: 1.2 }),
    box(xPl + 130, 58, 24, 204, 'steel', { stroke: 'edge' }),
    poly(sprue, 'bg', { stroke: 'edge', w: 0.8 }),
    poly([P(xPl + 154, 170), P(xPl + 196, 150), P(xPl + 300, 150), P(xPl + 300, 238), P(xPl + 196, 238), P(xPl + 154, 218)], 'die', { stroke: 'edge' }),
    poly([P(xPl + 140, 188), P(xPl + 200, 166), P(xPl + 300, 166), P(xPl + 300, 222), P(xPl + 200, 222), P(xPl + 140, 200)], 'polymelt', { stroke: 'edge', w: 0.8 }),
    ...heaterBands(xPl + 204, xPl + 300, 150, 238, 3),
    ...[92, 228].flatMap((yy) => [0, 1, 2].map((i) => circ(P(xPl + 30 + i * 34, yy), 4, 'fluid', { stroke: 'edge', w: 0.7 }))),
  ];
  if (run > 0 && run < 1) shapes.push(...liquid(insertFlow, run, [cav, sprue], colour, { stroke: MELT_EDGE }));
  else if (run >= 1) shapes.push(poly(sprue.map((q) => P(q.x + (p > 0.78 ? px : 0), q.y)), colour, { stroke: 'edge', w: 0.8 }), poly(cav.map((q) => P(q.x + (p > 0.78 ? px : -gap), q.y)), colour, { stroke: 'edge', w: 1 }));
  const insNow = p > 0.78 ? xPl - 78 + px : p < 0.2 ? lerp(insX + 70, insX, load) : insX;
  if (p < 0.2) shapes.push(...insertShape(insNow), vec(P(348, y - 48), P(302, y - 48), 'velocity'), txt(325, y - 58, 'load insert', 'middle'));
  else shapes.push(...insertShape(p > 0.78 ? xPl - 78 + px : insX), ...(p <= 0.9 ? [] : []));
  if (p > 0.2) shapes.push(box(xPl - 110 - gap, y - 9.4, Math.max(8, 78), 18.8, 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 }));
  shapes.push(
    lead(P(insNow + 14, y - 21), P(250 - gap * 0.4, 40), 'Knurled, threaded brass insert', 'middle'),
    lead(P(xPl - 104 - gap, y + 4), P(230 - gap, 290), 'Locating pin', 'middle'),
    lead(P(xPl + 70, 194), P(xPl + 70, 290), 'Sprue and gate', 'middle'),
  );
  return {
    shapes,
    view: 'Section',
    phase: p < 0.2 ? 'insert placed on the locating pin' : p < 0.34 ? 'mould closes' : p < 0.58 ? 'melt flows around the insert' : p < 0.78 ? 'polymer shrinks onto the knurls' : 'mould opens, part ejected',
    stages: [
      ['Load insert', 0.2],
      ['Close', 0.34],
      ['Inject', 0.58],
      ['Cool', 0.78],
      ['Open, eject', 1],
    ],
    hud: [
      ['Cavity filled', `${Math.round(fill * 100)} %`],
      ['Joint', 'mechanical: knurls and grooves lock the polymer axially and in torsion'],
      ['Thermal mismatch', 'α(polymer) ≈ 5–10 × α(brass): hoop tension around the insert'],
    ],
    probe: { rigid: { insert: 44 } },
  };
}

// ───────────────────────────── reaction injection moulding ─────────────────────────────

function rimScene(p: number): Scene {
  const run = ramp(p, 0.14, 0.5);
  const shot = Math.min(1, run / rimFlow.filled);
  const cure = smooth(ramp(p, 0.46, 0.84));
  const open = smooth(ramp(p, 0.88, 1)) * 46;
  const running = p > 0.14 && p < 0.5;
  const t = p * 420;
  const tank = (x: number, name: string, fill: 'fluid' | 'resin', lvl: number): Shape[] => [
    box(x - 40, 44, 80, 82, 'frame', { stroke: 'edge', w: 1.2 }),
    box(x - 35, 48, 70, 73, 'bg'),
    box(x - 35, lvl, 70, 121 - lvl, fill),
    line([P(x, 20), P(x, 104)], 'edge', 2.4),
    box(x - 12, 14, 24, 14, 'steel', { stroke: 'edge' }),
    line([P(x - 22 * Math.cos(p * 70), 104), P(x + 22 * Math.cos(p * 70), 104)], 'edge', 4),
    txt(x + 10, 142, name, 'start', 'note'),
  ];
  const cav = [P(470, 208), P(470, 108), P(484, 94), P(662, 94), P(676, 108), P(676, 208), P(660, 208), P(660, 116), P(650, 110), P(496, 110), P(486, 116), P(486, 208)];
  const runner = [P(398, 204), P(470, 204), P(470, 186), P(486, 186), P(486, 216), P(398, 216)];
  const space = [P(398, 204), P(470, 204), ...cav.slice(1, 11), P(486, 216), P(398, 216)];
  const col = `rgb(${Math.round(lerp(236, 196, cure))} ${Math.round(lerp(214, 160, cure))} ${Math.round(lerp(160, 92, cure))})` as const;
  const pumpA = P(104, 190);
  const pumpB = P(252, 190);
  const head = P(392, 208);
  const pathA = [P(104, 126), P(104, 190), P(104, 208), P(378, 208)];
  const pathB = [P(252, 126), P(252, 250), P(392, 250), P(392, 222)];
  const shapes: Shape[] = [
    ...tank(104, 'Isocyanate', 'fluid', 58 + 14 * shot),
    ...tank(252, 'Polyol + catalyst', 'resin', 58 + 14 * shot),
    line(pathA, 'edge', 7),
    line(pathA, 'fluid', 4.6),
    line(pathB, 'edge', 7),
    line(pathB, 'resin', 4.6),
    ...(running ? [...flow(pathA, t * 3, { stroke: 'ink', gap: 26 }), ...flow(pathB, t * 3, { stroke: 'ink', gap: 26 })] : []),
    ...roll(pumpA, 17, t * 4 * (running ? 1 : 0), { neck: 4 }),
    ...roll(pumpB, 17, -t * 4 * (running ? 1 : 0), { neck: 4 }),
    txt(104, 178 - 4, '', 'middle'),
    lead(P(pumpB.x + 14, pumpB.y + 8), P(170, 288), 'Metering pumps, 10–20 MPa', 'middle'),
    lead(P(pumpA.x + 12, pumpA.y + 14), P(170, 288), '', 'middle'),
    // mixing head
    box(head.x - 24, head.y - 40, 48, 64, 'die', { stroke: 'edge', w: 1.2 }),
    box(head.x - 6, head.y - 26, 12, 36, running ? col : 'bg', { stroke: 'edge', w: 0.8 }),
    box(head.x - 6, head.y - 64 + (running ? 0 : 36), 12, 40, 'steel', { cyl: 'y', stroke: 'edge' }),
  ];
  shapes.push(
    poly([P(440, 64 - open), P(706, 64 - open), P(706, 208 - open), P(676, 208 - open), P(676, 108 - open), P(662, 94 - open), P(484, 94 - open), P(470, 108 - open), P(470, 208 - open), P(440, 208 - open)], 'die2', { stroke: 'edge', w: 1.2 }),
    poly([P(440, 250), P(440, 216), P(486, 216), P(486, 116), P(496, 110), P(650, 110), P(660, 116), P(660, 208), P(706, 208), P(706, 250)], 'die', { stroke: 'edge', w: 1.2 }),
    // runner to the mould; the liquid climbs the near leg, runs over the top and falls into the far leg
    poly(runner, run >= 1 ? col : 'bg', { stroke: 'edge', w: 0.8 }),
    poly(cav.map((q) => P(q.x, q.y - open * 0.4)), open > 0 ? 'none' : 'bg'),
    ...(run <= 0 ? [] : run < 1 ? liquid(rimFlow, run, [space], col, { stroke: '#8a6a34' }) : [poly(cav.map((q) => P(q.x, q.y - open * 0.4)), col, { stroke: 'edge', w: 0.9 })]),
  );
  if (cure > 0 && cure < 1) shapes.push(...scatter(474, 96, 200, 12, 16).map((q, i) => circ(q, 0.9 + hash(i), 'bg', { op: 0.8 * Math.sin(Math.PI * cure) })));
  shapes.push(
    lead(P(head.x, head.y - 8), P(head.x - 26, 84), 'Impingement mixing head', 'middle'),
    lead(P(570, 102 - open * 0.4), P(570, 12), 'Large thin part (bumper skin)', 'middle'),
  );
  // conversion curve
  const gx = 478;
  const gy = 308;
  const X = (u: number) => gx + u * 200;
  const Y = (a: number) => gy - a * 44;
  shapes.push(
    line([P(gx, gy - 48), P(gx, gy), P(gx + 206, gy)], 'ink', 0.9),
    line(Array.from({ length: 41 }, (_, i) => P(X(i / 40), Y(smooth(ramp(i / 40, 0.46, 0.84))))), 'velocity', 1.6),
    circ(P(X(p), Y(cure)), 3.4, 'force'),
    txt(gx - 6, gy - 36, 'conversion', 'end', 'note'),
    txt(gx + 212, gy, 't', 'start', 'note'),
  );
  return {
    shapes,
    view: 'Process schematic, mould in section',
    phase: p < 0.14 ? 'monomers recirculate' : p < 0.5 ? 'streams collide and mix, mould fills' : p < 0.86 ? 'polymerisation in the mould' : 'demoulding',
    stages: [
      ['Recirculate', 0.14],
      ['Mix and fill', 0.5],
      ['Cure (exothermic)', 0.88],
      ['Demould', 1],
    ],
    hud: [
      ['Mould filled', `${Math.round(shot * 100)} %`],
      ['Conversion', `${Math.round(cure * 100)} %`],
      ['Cavity pressure', '0.3–1 MPa (conventional injection 70–180 MPa)'],
      ['Materials', 'polyurethane, nylon, epoxy'],
    ],
    probe: { rigid: { head: 48 }, front: shot },
  };
}

// ───────────────────────────── injection blow moulding ─────────────────────────────

function injectionBlowScene(p: number): Scene {
  const cyc = 2;
  const q = Math.min(cyc - 1e-6, p * cyc);
  const k = Math.floor(q);
  const u = q - k;
  const index = smooth(ramp(u, 0.8, 1));
  const work = ramp(u, 0.08, 0.5);
  const close = 1 - smooth(ramp(u, 0.6, 0.78)) + 0;
  const closing = smooth(ramp(u, 0, 0.08));
  const gap = (1 - Math.min(closing, close)) * 26;
  const X = [136, 360, 584];
  const top = 62;
  const neckH = 24;
  const Lp = 122; // preform body length
  const rc = 9; // core rod
  const tp = 8; // preform wall
  const bottle = (blow: number) => {
    // outer radius along the body; wall from constant cross-section area (plane hoop stretch)
    const n = 22;
    const out: Pt[] = [];
    const inn: Pt[] = [];
    const L = Lp + 12 * blow;
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const y = top + neckH + s * L;
      const full = s < 0.14 ? lerp(17, 44, smooth(s / 0.14)) : s > 0.94 ? lerp(44, 37, (s - 0.94) / 0.06) : 44;
      const ro = lerp(rc + tp, full, blow);
      const ri = Math.sqrt(Math.max(0, ro * ro - (((rc + tp) ** 2 - rc ** 2) * Lp) / L));
      out.push(P(ro, y));
      inn.push(P(ri, y));
    }
    const yB = top + neckH + L;
    const tb = lerp(tp, 3.2, blow);
    return { out, inn, yB, tb };
  };
  const partShapes = (x: number, blow: number, mat: 'polymelt' | 'polymer', dy = 0): Shape[] => {
    const b = bottle(blow);
    const rB = b.out[b.out.length - 1].x;
    const outline = [P(-17, top), P(-17, top + neckH), ...b.out.map((r) => P(-r.x, r.y)), P(-rB + 3, b.yB + b.tb), P(rB - 3, b.yB + b.tb), ...b.out.map((r) => P(r.x, r.y)).reverse(), P(17, top + neckH), P(17, top)];
    const hole = [P(-rc, top), P(-rc, top + neckH), ...b.inn.map((r) => P(-r.x, r.y)), ...b.inn.map((r) => P(r.x, r.y)).reverse(), P(rc, top + neckH), P(rc, top)];
    const off = (w: Pt) => P(w.x + x, w.y + dy);
    const thread = [0, 1, 2].flatMap((i) => [box(x - 20, top + 4 + i * 6 + dy, 3.4, 3, mat, { stroke: 'edge', w: 0.6 }), box(x + 16.6, top + 4 + i * 6 + dy, 3.4, 3, mat, { stroke: 'edge', w: 0.6 })]);
    return [poly(outline.map(off), mat, { holes: [hole.map(off)], stroke: 'edge', w: 1 }), ...thread];
  };
  const core = (x: number, dy = 0): Shape => poly([P(x - rc + 0.5, 26 + dy), P(x + rc - 0.5, 26 + dy), P(x + rc - 0.5, top + neckH + Lp - 6 + dy), P(x, top + neckH + Lp + dy - 1), P(x - rc + 0.5, top + neckH + Lp - 6 + dy)], 'steel', { cyl: 'y', stroke: 'edge', w: 0.9 });
  const dx = index * 224;
  const blowU = smooth(work);
  const strip = smooth(ramp(u, 0.3, 0.62)) * 120;
  const shapes: Shape[] = [box(40, 12, 680, 14, 'steel', { stroke: 'edge', w: 1.1 })];
  // moulds of station 1 and 2
  const pre = bottle(0);
  const bot = bottle(1);
  const halfMould = (x: number, b: ReturnType<typeof bottle>, s: 1 | -1, w: number): Shape => {
    const r = b.out[b.out.length - 1].x;
    const pts = [P(17, top), P(17, top + neckH), ...b.out, P(r - 3, b.yB + b.tb), P(0, b.yB + b.tb), P(0, 262), P(w, 262), P(w, top)];
    return poly(pts.map((v) => P(x + s * (v.x + gap), v.y)), s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 });
  };
  const moulds = [halfMould(X[0], pre, -1, 62), halfMould(X[0], pre, 1, 62), halfMould(X[1], bot, -1, 72), halfMould(X[1], bot, 1, 72)];
  // the core rods and what hangs on them; while the head turns they pass behind the open moulds
  const head: Shape[] = [X[0] - 224, ...X].map((x) => core(x + dx));
  // station 1: melt fills the preform cavity from the bottom gate
  const f = u < 0.5 ? ramp(u, 0.1, 0.36) : 1;
  if (f > 0) {
    const full = partShapes(X[0] + dx, 0, u > 0.55 ? 'polymer' : 'polymelt');
    head.unshift(f < 1 ? clipTo(rect(X[0] - 30, lerp(pre.yB + pre.tb, top, f), 60, 240), full) : group(full));
  }
  // station 2: the preform made in the previous cycle is inflated
  head.unshift(...partShapes(X[1] + dx, blowU, 'polymer'));
  shapes.push(...(index > 0 ? [...head, ...moulds] : [...moulds, ...head]));
  shapes.push(box(X[0] - 8, 262, 16, 34, 'brass', { stroke: 'edge' }), poly([P(X[0] - 2, 262), P(X[0] - 2, pre.yB + pre.tb), P(X[0] + 2, pre.yB + pre.tb), P(X[0] + 2, 262)], u < 0.5 ? MELT : 'polymer'));
  if (blowU > 0.02 && u < 0.62) {
    const b = bottle(blowU);
    for (const s of [-1, 1]) for (const i of [5, 10, 15]) if (b.inn[i].x - rc > 8) shapes.push(vec(P(X[1] + s * (rc + 2), b.inn[i].y), P(X[1] + s * (b.inn[i].x - 1), b.inn[i].y), 'velocity', undefined, 1.2));
  }
  // station 3: stripped bottle
  if (strip < 119) shapes.push(...partShapes(X[2], 1, 'polymer', strip));
  shapes.push(core(X[2] + dx), box(X[2] - 34, top - 14 + Math.min(strip, 30), 22, 8, 'steel', { stroke: 'edge' }), box(X[2] + 12, top - 14 + Math.min(strip, 30), 22, 8, 'steel', { stroke: 'edge' }));
  // indexing head
  const th = index * 120 * DEG;
  const cH = P(700, 262);
  shapes.push(
    circ(cH, 34, 'frame', { stroke: 'edge', w: 1.1 }),
    ...[0, 1, 2].map((i) => {
      const a = -Math.PI / 2 + (i * TAU) / 3 + th;
      return circ(P(cH.x + 23 * Math.cos(a), cH.y + 23 * Math.sin(a)), 7, i === 0 ? 'accent' : 'steel', { stroke: 'edge' });
    }),
    ...rotArrow(cH, 40, -2.4, -1.3),
    txt(X[0], 312, '1  Inject the preform', 'middle'),
    txt(X[1], 282, '2  Blow', 'middle'),
    txt(X[2] - 56, 282, '3  Strip', 'end'),
    txt(700, 312, 'Head indexes 120°', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Sections at the three stations',
    phase: u < 0.08 ? 'moulds close' : u < 0.5 ? 'inject, blow and strip at the same time' : u < 0.8 ? 'cool and open' : 'head indexes 120°',
    stages: [0, 1].flatMap((i) => [
      [`Cycle ${i + 1}: work`, (i + 0.8) / cyc] as [string, number],
      ['Index', (i + 1) / cyc] as [string, number],
    ]),
    hud: [
      ['Hoop stretch', `${r3(lerp(1, 44 / (rc + tp), blowU))} ×`],
      ['Wall', `${r3((bottle(blowU).out[11].x - bottle(blowU).inn[11].x) / tp)} × preform wall (volume constant)`],
      ['Neck and thread', 'moulded at station 1, not blown, so they are accurate'],
    ],
    probe: { rigid: { core: rc } },
  };
}

// ───────────────────────────── rotational moulding ─────────────────────────────

function rotomoldingScene(p: number): Scene {
  const c = P(270, 158);
  const heat = ramp(p, 0.08, 0.56);
  const cool = ramp(p, 0.6, 0.9);
  const ang = p < 0.92 ? p * 7 * 360 : 0.92 * 7 * 360;
  const a = 96;
  const b = 58;
  const w = 7;
  const oct = (x: number, y: number, k: number) => [P(-x + k, -y), P(x - k, -y), P(x, -y + k), P(x, y - k), P(x - k, y), P(-x + k, y), P(-x, y - k), P(-x, -y + k)].map((q) => P(c.x + q.x, c.y + q.y));
  const outer = oct(a + w, b + w, 24);
  const inner = oct(a, b, 20);
  const A0 = polygonArea(inner) * 0.2;
  const tF = 7.2; // final wall: perimeter × t = powder area (solid fraction included)
  const t = tF * Math.sqrt(clamp(heat * 1.15 - 0.15, 0, 1));
  const lin = oct(a - t, b - t, 20 - t * 0.6);
  const wallA = polygonArea(inner) - polygonArea(lin);
  const wallF = polygonArea(inner) - polygonArea(oct(a - tF, b - tF, 20 - tF * 0.6));
  const powder = A0 * Math.max(0, 1 - wallA / wallF);
  const rot = (pts: Pt[]) => rotate(pts, c, ang * DEG);
  const pool = powder > 4 ? settle(rot(lin), powder).pts : [];
  const T = p < 0.08 ? 25 : p < 0.6 ? lerp(25, 205, 1 - (1 - ramp(p, 0.08, 0.6)) ** 1.5) : lerp(205, 50, ramp(p, 0.6, 1) ** 0.8);
  const inOven = p >= 0.06 && p < 0.58;
  const oven = smooth(ramp(p, 0.03, 0.09)) * (1 - smooth(ramp(p, 0.56, 0.62))); // the mould comes into the oven and leaves it
  const shapes: Shape[] = [
    box(96, 14, 348, 288, 'refractory', { stroke: 'edge', w: 1.2 }),
    box(112, 30, 316, 256, 'bg', { stroke: 'edge', w: 0.8 }),
    ...(oven > 0 ? [box(112, 30, 316, 256, '#f3d9c2', { op: oven })] : []),
  ];
  if (oven > 0) for (let i = 0; i < 5; i++) shapes.push(...flow([P(126, 60 + i * 50), P(150, 52 + i * 50), P(176, 60 + i * 50)], p * 300, { stroke: 'heat', gap: 16, op: 0.85 * oven }), ...flow([P(364, 60 + i * 50), P(390, 52 + i * 50), P(414, 60 + i * 50)], p * 300, { stroke: 'heat', gap: 16, op: 0.85 * oven }));
  if (cool > 0 && cool < 1) for (let i = 0; i < 9; i++) shapes.push(...flow([P(140 + i * 33, 32), P(146 + i * 30, 88)], p * 900, { stroke: 'velocity', gap: 14, len: 6 }));
  shapes.push(
    poly(rot(outer), 'die', { holes: [rot(inner)], stroke: 'edge', w: 1.2, at: c, rot: ang }),
    poly(rot(lin), 'bg'),
    ...(oven > 0 ? [poly(rot(lin), '#f7e6d6', { op: oven })] : []),
    ...(t > 0.2 ? [poly(rot(inner), 'polymelt', { holes: [rot(lin)], stroke: 'edge', w: 0.7 }), ...(cool > 0.2 ? [poly(rot(inner), 'polymer', { holes: [rot(lin)], stroke: 'edge', w: 0.7, op: smooth(ramp(cool, 0.2, 0.7)) })] : [])] : []),
    ...(pool.length > 2 ? [poly(pool, 'powder', { stroke: 'edge', w: 0.7 })] : []),
    // arm, secondary axis
    box(428, c.y - 9, 90, 18, 'steel', { cyl: 'x', stroke: 'edge' }),
    ...(p < 0.92 ? [...rotArrow(c, 128, -2.5, -1.5), { k: 'line' as const, pts: arcPts(478, c.y, 22, -2.2, 2.2, 18).map((q) => P(478 + (q.x - 478) * 0.36, q.y)), stroke: 'velocity' as const, w: 1.5 }, poly([P(472, c.y + 22), P(482, c.y + 18), P(477, c.y + 12)], 'velocity')] : []),
    txt(c.x - 118, 48, 'major axis', 'start', 'note'),
    txt(478, c.y - 30, 'minor axis', 'middle', 'note'),
    txt(270, 312, inOven ? 'Oven, 300–400 °C' : cool > 0 ? 'Air / water-spray cooling' : 'Load', 'middle', 'note'),
  );
  if (pool.length > 2) shapes.push(lead(P(c.x, Math.min(...pool.map((q) => q.y)) + 8), P(50, 250), 'Powder pool', 'middle'));
  // internal air temperature
  const gx = 560;
  const gy = 268;
  const X = (u: number) => gx + 176 * u;
  const Y = (v: number) => gy - v * 0.78;
  const Tc = (u: number) => (u < 0.08 ? 25 : u < 0.6 ? lerp(25, 205, 1 - (1 - ramp(u, 0.08, 0.6)) ** 1.5) : lerp(205, 50, ramp(u, 0.6, 1) ** 0.8));
  shapes.push(
    line([P(gx, gy - 176), P(gx, gy), P(gx + 182, gy)], 'ink', 1),
    line([P(gx, Y(130)), P(gx + 180, Y(130))], 'muted', 0.8, { dash: '4 3' }),
    txt(gx + 180, Y(130) - 4, 'T_m (PE)', 'end', 'note'),
    line(Array.from({ length: 61 }, (_, i) => P(X(i / 60), Y(Tc(i / 60)))), 'heat', 1.7),
    circ(P(X(p), Y(T)), 3.6, 'force'),
    txt(gx, gy - 182, 'Internal air temperature, °C', 'start', 'note'),
    txt(gx - 5, Y(200) + 3, '200', 'end', 'note'),
    txt(gx - 5, Y(100) + 3, '100', 'end', 'note'),
    txt(gx + 90, gy + 15, 'cycle time', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Section in the plane of the major rotation',
    phase: p < 0.08 ? 'powder loaded' : t < tF * 0.98 ? 'powder melts onto the hot wall' : cool === 0 ? 'melt densifies, bubbles dissolve' : p < 0.92 ? 'cooling while rotating' : 'demoulding',
    stages: [
      ['Load', 0.08],
      ['Heat and rotate', 0.6],
      ['Cool and rotate', 0.92],
      ['Demould', 1],
    ],
    hud: [
      ['Wall thickness', `${Math.round((t / tF) * 100)} % of final`],
      ['Powder left', `${Math.round((powder / A0) * 100)} %`],
      ['Internal air', `${Math.round(T)} °C`],
      ['Speed', '4–20 rpm: no centrifugal effect, gravity keeps the pool at the bottom'],
    ],
    probe: { rigid: { mould: a } },
  };
}

// ───────────────────────────── tube extrusion & coextrusion ─────────────────────────────

function tubeCoextrusionScene(p: number): Scene {
  const cy = 150;
  const t = p * 420;
  const xL = 300; // die lips
  const ro = 34;
  const ri = 22;
  const rl = 29; // interface of the two layers at the lips
  const xF = xL + 20 + t; // tube front
  const rT = 40; // sized radius
  const draw = (x: number) => smooth(clamp((x - xL) / 60, 0, 1));
  const oR = (x: number) => lerp(ro, rT, draw(x));
  const A = ro * ro - ri * ri;
  const iR = (x: number) => Math.sqrt(oR(x) ** 2 - A * lerp(1, 0.86, draw(x)));
  const mR = (x: number) => Math.sqrt(iR(x) ** 2 + (oR(x) ** 2 - iR(x) ** 2) * ((rl * rl - ri * ri) / A));
  const xs = Array.from({ length: 22 }, (_, i) => xL + ((Math.min(xF, 780) - xL) * i) / 21);
  const layer = (f: (x: number) => number, g: (x: number) => number, s: 1 | -1) => [...xs.map((x) => P(x, cy - s * f(x))), ...xs.map((x) => P(x, cy - s * g(x))).reverse()];
  const shapes: Shape[] = [];
  for (const s of [1, -1] as const) {
    const m = (x: number, y: number) => P(x, cy - s * y);
    shapes.push(
      // inner-layer melt around the torpedo
      poly([m(40, 0), m(64, 0), m(110, 26), m(170, 26), m(230, 20), m(xL, 22), m(xL, rl), m(238, 30), m(170, 42), m(110, 42), m(64, 26), m(40, 26)], 'polymelt'),
      poly([m(212, 96), m(226, 96), m(226, 52), m(250, 36), m(xL, ro), m(xL, rl), m(240, 30.5), m(212, 46)], '#8fb4c4'),
      // die body
      poly([m(40, 26), m(64, 26), m(110, 42), m(170, 42), m(212, 36), m(212, 96), m(40, 96)], s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 }),
      poly([m(226, 96), m(226, 52), m(250, 37), m(xL, ro), m(xL, 96)], s > 0 ? 'die2' : 'die', { stroke: 'edge', w: 1.1 }),
      poly([m(226, 44), m(250, 33), m(262, 31.6), m(240, 30.5), m(214, 34)], 'tool', { stroke: 'edge', w: 0.7 }),
      box(135, s > 0 ? cy - 42 : cy + 26, 11, 16, 'steel', { stroke: 'edge', w: 0.9 }),
      poly(layer(iR, mR, s), 'polymer', { stroke: 'edge', w: 0.9 }),
      poly(layer(mR, oR, s), '#8fb4c4', { stroke: 'edge', w: 0.9 }),
    );
    shapes.push(...flow([m(44, 14), m(72, 22), m(112, 34), m(170, 34), m(236, 25), m(xL, 25), m(xL + 60, 29), m(780, 30)], t, { stroke: 'ink', gap: 34, w: 1.2, op: 0.5 }));
    // vacuum sizing sleeve
    shapes.push(box(400, s > 0 ? cy - rT - 12 : cy + rT, 92, 12, 'brass', { stroke: 'edge' }));
    for (let i = 0; i < 5; i++) shapes.push(line([m(412 + i * 17, rT + 1), m(412 + i * 17, rT + 12)], 'edge', 1.3));
  }
  shapes.push(
    poly([P(64, cy), P(110, cy - 26), P(170, cy - 26), P(230, cy - 20), P(xL, cy - ri), P(xL, cy + ri), P(230, cy + 20), P(170, cy + 26), P(110, cy + 26)], 'tool', { stroke: 'edge', w: 1.1 }),
    line([P(140, cy - 60), P(140, cy), P(xL, cy)], 'bg', 5),
    ...flow([P(140, 30), P(140, cy), P(xL + 130, cy)], t * 2, { stroke: 'velocity', gap: 26 }),
    box(398, 70, 220, 160, 'fluid', { op: 0.28, stroke: 'edge', w: 0.9 }),
    ...[430, 500, 570].flatMap((x) => [...flow([P(x, 74), P(x - 6, cy - rT - 14)], t * 1.5, { stroke: 'velocity', gap: 10, len: 4 })]),
    axis(P(20, cy), P(745, cy)),
    // haul-off
    ...roll(P(672, cy - rT - 22), 22, (-t / 22 / DEG) * 1, { neck: 5 }),
    ...roll(P(672, cy + rT + 22), 22, t / 22 / DEG, { neck: 5 }),
    lead(P(140, cy + 34), P(96, 286), 'Spider leg', 'middle'),
    lead(P(219, 70), P(222, 34), 'Second extruder', 'middle'),
    lead(P(446, cy + rT + 6), P(446, 286), 'Vacuum sizing sleeve', 'middle'),
    lead(P(590, 222), P(590, 286), 'Water bath', 'middle'),
    txt(672, cy + rT + 62, 'Haul-off', 'middle', 'note'),
    txt(150, 24, 'air', 'start', 'note'),
  );
  const ex = 222;
  const ey = 284;
  shapes.push(panel([
    box(ex - 34, ey - 31, 176, 62, 'var(--panel)', { stroke: 'var(--border)' }),
    circ(P(ex, ey), 26, '#8fb4c4', { stroke: 'edge' }),
    circ(P(ex, ey), 23, 'polymer', { stroke: 'edge', w: 0.7 }),
    circ(P(ex, ey), 17, 'var(--panel)', { stroke: 'edge' }),
    ...[0, 1, 2].map((i) => line([P(ex + 17 * Math.cos(i * 2.09 - 1.57), ey + 17 * Math.sin(i * 2.09 - 1.57)), P(ex + 23 * Math.cos(i * 2.09 - 1.57), ey + 23 * Math.sin(i * 2.09 - 1.57))], 'force', 1.2)),
    txt(ex + 36, ey - 4, 'Weld lines behind', 'start', 'note'),
    txt(ex + 36, ey + 10, 'the 3 spider legs', 'start', 'note'),
  ]));
  return {
    shapes,
    view: 'Axial section',
    phase: xF < 398 ? 'tube leaves the die, inflated by air' : 'tube sized, cooled and hauled off',
    stages: [['Continuous extrusion', 1]],
    hud: [
      ['Tube extruded', `${r3(t / (2 * rT))} diameters`],
      ['Outside Ø', 'set by the vacuum sleeve, not by the die (die swell)'],
      ['Wall', 'controlled by haul-off speed: A·v = const'],
      ['Coextrusion', 'barrier, colour or recycled layers in one die'],
    ],
    probe: { front: xF, rigid: { sleeve: rT } },
  };
}

// ───────────────────────────── transfer moulding ─────────────────────────────

function transferMoldingScene(p: number): Scene {
  const c = 330;
  const run = ramp(p, 0.14, 0.56);
  const push = Math.min(1, run / transferFlow.filled);
  const cure = ramp(p, 0.56, 0.8);
  const open = smooth(ramp(p, 0.82, 0.94));
  const potW = 132;
  const potBot = 128;
  const h0 = 66;
  const cavA = 78 * 46 * 2 - 2 * 14 * 46;
  const runA = 10 * 62 + 6 * 200;
  const hEnd = h0 - (cavA + runA) / potW; // volume constancy in the pot
  const h = lerp(h0, hEnd, push);
  const moved = (h0 - h) * potW;
  const cavU = clamp((moved - runA) / cavA, 0, 1);
  const yPl = potBot - h;
  const yRam = p < 0.14 ? potBot - lerp(99, 79, ramp(p, 0, 0.06)) + (79 - h0) * smooth(ramp(p, 0.06, 0.14)) : yPl;
  const lift = open * 30;
  const drop = open * 34;
  const colour = mix([217, 160, 102], [168, 106, 58], smooth(cure));
  const cavs = [-1, 1].map((s) => rect(s < 0 ? c - 152 : c + 74, 196, 78, 46));
  const pins = [-1, 1].map((s) => rect(s < 0 ? c - 120 : c + 106, 196, 14, 46));
  const shapes: Shape[] = [
    // plunger
    box(c - potW / 2 + 1, yRam - 34 - lift * 1.6, potW - 2, 34, 'tool', { stroke: 'edge', w: 1.1 }),
    box(c - 20, yRam - 160 - lift * 1.6, 40, 126, 'steel', { cyl: 'y', stroke: 'edge' }),
    // transfer pot plate
    poly([P(c - 190, 62), P(c - potW / 2, 62), P(c - potW / 2, potBot), P(c - 7, potBot), P(c - 5, 174), P(c - 190, 174)].map((q) => P(q.x, q.y - lift)), 'die', { stroke: 'edge', w: 1.2 }),
    poly([P(c + 190, 62), P(c + potW / 2, 62), P(c + potW / 2, potBot), P(c + 7, potBot), P(c + 5, 174), P(c + 190, 174)].map((q) => P(q.x, q.y - lift)), 'die2', { stroke: 'edge', w: 1.2 }),
    // mould halves
    poly([P(c - 190, 174), P(c - 5, 174), P(c - 5, 190), P(c - 100, 190), P(c - 100, 196), P(c - 152, 196), P(c - 152, 208), P(c - 190, 208)], 'die2', { stroke: 'edge', w: 1 }),
    poly([P(c + 190, 174), P(c + 5, 174), P(c + 5, 190), P(c + 100, 190), P(c + 100, 196), P(c + 152, 196), P(c + 152, 208), P(c + 190, 208)], 'die', { stroke: 'edge', w: 1 }),
    poly([P(c - 190, 208), P(c - 152, 208), P(c - 152, 242), P(c - 74, 242), P(c - 74, 196), P(c + 74, 196), P(c + 74, 242), P(c + 152, 242), P(c + 152, 208), P(c + 190, 208), P(c + 190, 284), P(c - 190, 284)].map((q) => P(q.x, q.y + drop)), 'die', { stroke: 'edge', w: 1.2 }),
    ...heaterBands(c - 170, c - 76, 92 - lift, 92 - lift, 3, 8).slice(0, 0),
    ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => circ(P(c + s * (100 + i * 34), 148 - lift), 5, 'heat', { stroke: 'edge', w: 0.8 }))),
    ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => circ(P(c + s * (100 + i * 34), 264 + drop), 5, 'heat', { stroke: 'edge', w: 0.8 }))),
  ];
  // charge, sprue, runners, cavities
  if (p < 0.14) {
    // the preheated tablet is pressed flat by the plunger; its area stays the same
    const s = smooth(ramp(p, 0.06, 0.14));
    const hc = lerp(79, h0, s);
    const w = (potW * h0) / hc;
    shapes.push(box(c - w / 2, potBot - hc, w, hc, colour, { stroke: 'edge', w: 0.9 }));
  } else shapes.push(box(c - potW / 2, yPl - lift, potW, h, colour, { stroke: 'edge', w: 0.8 }));
  const half = [P(0, 128), P(5, 128), P(5, 190), P(100, 190), P(100, 196), P(152, 196), P(152, 242), P(74, 242), P(74, 196), P(0, 196)];
  const at = (s: 1 | -1) => (q: Pt) => P(c + s * q.x, q.y);
  if (run > 0 && run < 1) shapes.push(...([1, -1] as const).flatMap((s) => liquid(transferFlow, run, [half.map(at(s))], colour, { stroke: MELT_EDGE, map: at(s) })), box(c - 1.5, potBot - 1, 3, Math.min(62, 62 * (run / 0.09)), colour));
  else if (run >= 1) shapes.push(box(c - 5, potBot - lift, 10, open > 0 ? 40 : 62, colour, { stroke: 'edge', w: 0.7 }), box(c - 100, 190 + drop * 0.4, 200, 6, colour, { stroke: 'edge', w: 0.7 }), ...cavs.map((q) => poly(q.map((v) => P(v.x, v.y + drop * 0.4)), colour, { stroke: 'edge', w: 0.9 })));
  shapes.push(...pins.map((q) => poly(q.map((v) => P(v.x, v.y + drop * 0.4)), 'brass', { stroke: 'edge', w: 0.8 })));
  if (open > 0) shapes.push(...[-1, 1].map((s) => box(c + s * 113 - 4, 242 + drop * 0.4, 8, 60, 'steel', { cyl: 'y', stroke: 'edge', w: 0.8 })));
  if (push > 0 && push < 1) shapes.push(vec(P(c, -6), P(c, 16), 'force', undefined, 2.4));
  shapes.push(
    lead(P(c - 40, potBot - 6 - lift), P(16, 22), run < 1 ? 'Preheated thermoset charge' : 'Cull', 'start'),
    lead(P(c + 113, 222 + drop * 0.4), P(600, 214), 'Delicate inserts / pins', 'start'),
    lead(P(c + 134, 148 - lift), P(600, 132), 'Heated plates, 150–175 °C', 'start'),
    lead(P(c + 2, 160 - lift), P(600, 172), 'Sprue and runners', 'start'),
    ...cureBar(600, 270, cure),
  );
  return {
    shapes,
    view: 'Section',
    phase: p < 0.14 ? 'charge placed in the pot' : run < 1 ? 'plunger forces resin into the closed mould' : cure < 1 ? 'cross-linking under heat and pressure' : 'mould opens, parts and cull ejected',
    stages: [
      ['Load', 0.14],
      ['Transfer', 0.56],
      ['Cure', 0.82],
      ['Open, eject', 1],
    ],
    hud: [
      ['Cavities filled', `${Math.round(cavU * 100)} %`],
      ['Pot height', `${Math.round((h / h0) * 100)} % (volume constant, rest is cull)`],
      ['Cure', `${Math.round(cure * 100)} %`],
      ['Scrap', 'cull, sprue and runners cannot be remelted'],
    ],
    probe: { rigid: { pot: potW } },
  };
}

// ───────────────────────────── calendering ─────────────────────────────

function calenderingScene(p: number): Scene {
  const R = 36;
  const g1 = 13;
  const g2 = 8;
  const g3 = 4.6;
  const x2 = 196;
  const c1 = P(x2 - 2 * R - g1, 74);
  const c2 = P(x2, 74);
  const c3 = P(x2, 74 + 2 * R + g2);
  const c4 = P(x2, c3.y + 2 * R + g3);
  const yOut = c4.y + R + g3 / 2;
  const v = p * 620; // exit sheet travel
  const wrap2 = arcPts(c2.x, c2.y, R + g2 / 2, Math.PI, Math.PI / 2, 14);
  const wrap3 = arcPts(c3.x, c3.y, R + g2 / 2, -Math.PI / 2, Math.PI / 2, 22);
  const wrap4 = arcPts(c4.x, c4.y, R + g3 / 2, -Math.PI / 2, (-3 * Math.PI) / 2, 22);
  const xW = 660;
  const L = 560;
  const rW = Math.sqrt(16 * 16 + (v * g3) / Math.PI); // wound roll grows with the web area
  const yW = yOut - rW;
  const out = [P(c4.x, yOut), P(xW, yOut)];
  const shapes: Shape[] = [
    // kneaded feed and the bank above the first nip
    poly([P(c1.x + 24, 46), P(c1.x + 34, 38), P((c1.x + c2.x) / 2, 35), P(c2.x - 34, 38), P(c2.x - 24, 46), P(c2.x - 32, 58), P(c2.x - R, 74), P(c1.x + R, 74), P(c1.x + 32, 58)], 'polymelt', { stroke: 'edge', w: 0.9 }),
    ...rotArrow(P((c1.x + c2.x) / 2, 47), 7, -2.6, 2.4, 'ink', 1.2),
    box((c1.x + c2.x) / 2 - 60, 12, 56, 9, 'polymelt', { stroke: 'edge' }),
    ...flow([P((c1.x + c2.x) / 2 - 2, 16), P((c1.x + c2.x) / 2 - 1, 34)], v, { stroke: 'ink', gap: 12, len: 5 }),
    line(wrap2, 'edge', g2 + 1.6),
    line(wrap2, MELT, g2),
    line(wrap3, 'edge', g3 + 2.2),
    line(wrap3, MELT, g3 + 0.8),
    line(wrap4, 'edge', g3 + 1.4),
    line(wrap4, MELT, g3),
    line(out, 'edge', g3 + 1.4),
    line(out, { g: 'lin', a: P(c4.x, 0), b: P(520, 0), stops: [[0, MELT], [0.35, MELT], [1, '#9fc3c9']] }, g3),
  ];
  const deg = (s: number, r: number) => (s / r) * (180 / Math.PI);
  shapes.push(
    ...roll(c1, R, deg(v * (g3 / g1), R), { neck: 12 }),
    ...roll(c2, R, -deg(v * (g3 / g2), R), { neck: 12 }),
    ...roll(c3, R, deg(v * 0.97, R), { neck: 12 }),
    ...roll(c4, R, -deg(v, R), { neck: 12 }),
    ...[c1, c2, c3, c4].flatMap((c, i) => rotArrow(c, 20, i % 2 === 0 ? -2.3 : -0.8, i % 2 === 0 ? -0.8 : -2.3)),
    // cooling drums
    ...[370, 440, 510].flatMap((x, i) => roll(P(x, i % 2 === 0 ? yOut - g3 / 2 - 24 : yOut + g3 / 2 + 24), 24, deg(v, 24) * (i % 2 === 0 ? -1 : 1), { neck: 7 })),
    // winder
    circ(P(xW, yW), rW, 'polymer', { stroke: 'edge', w: 1 }),
    ...[0.35, 0.55, 0.75, 0.9].map((f) => circ(P(xW, yW), 16 + (rW - 16) * f, undefined, { stroke: 'edge', w: 0.5, op: 0.6 })),
    ...roll(P(xW, yW), 16, -deg(v, rW), { neck: 5 }),
    ...flow([P(c4.x + 10, yOut + 18), P(330, yOut + 18)], v, { stroke: 'velocity', gap: 30 }),
    lead(P(x2 - R - 6, 40), P(300, 28), 'Bank: rolling reservoir of melt', 'start'),
    lead(P(x2 + 2, c2.y + R + g2 / 2), P(300, 112), 'Nip 2: h₂', 'start'),
    lead(P(x2 + 2, c3.y + R + g3 / 2), P(300, 178), 'Nip 3 sets the gauge h₃', 'start'),
    txt(440, 196, 'Chill rolls', 'middle', 'note'),
    txt(xW, yOut + 22, 'Winder', 'middle', 'note'),
  );
  void L;
  return {
    shapes,
    view: 'Side view, inverted-L four-roll calender',
    phase: 'sheet is thinned at each nip and hugs the faster roll',
    stages: [['Continuous sheet', 1]],
    hud: [
      ['Gauge', `h₁ : h₂ : h₃ = ${r3(g1 / g3)} : ${r3(g2 / g3)} : 1`],
      ['Roll speeds', 'v₁h₁ = v₂h₂ = v₃h₃, so each roll runs faster'],
      ['Wound roll radius', `${r3(rW / 16)} × core, r² = r₀² + L·h/π`],
      ['Products', 'PVC sheet and film, flooring, coated fabric'],
    ],
    probe: { front: v, gaps: { winder: yW + rW - yOut }, rigid: { roll: R } },
  };
}

// ───────────────────────────── potting ─────────────────────────────

function pottingScene(p: number): Scene {
  const run = ramp(p, 0.06, 0.48);
  const pour = Math.min(1, run / pottingFlow.filled);
  const degas = ramp(p, 0.59, 0.76);
  const cure = smooth(ramp(p, 0.78, 1));
  const bell = smooth(ramp(p, 0.5, 0.59)) - smooth(ramp(p, 0.77, 0.87)); // vacuum bell comes down and goes up
  const ladle = -78 * (1 - smooth(ramp(p, 0, 0.055)) + smooth(ramp(p, 0.46, 0.52)));
  const x0 = 200;
  const x1 = 500;
  const yB = 264;
  const yT = 96;
  const core = [P(270, 232), P(270, 138), P(290, 138), P(290, 152), P(410, 152), P(410, 138), P(430, 138), P(430, 232), P(410, 232), P(410, 218), P(290, 218), P(290, 232)];
  const A = (x1 - x0) * 148;
  const solidA = polygonArea(core);
  // level by volume: the component displaces resin
  let lvl = yB;
  let lo = yT;
  let hi = yB;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    const free = (yB - m) * (x1 - x0) - polygonArea(clipBelow(core, m));
    if (free > (A - solidA) * pour) lo = m;
    else hi = m;
  }
  lvl = (lo + hi) / 2;
  const col = mix([233, 205, 140], [186, 140, 78], cure);
  const calm = smooth(ramp(p, 0.48, 0.54)); // the last ripples die away
  // the resin closes over the component; it creeps between the windings up to its level
  const wet = (r: [number, number, number, number]): Shape[] => (lvl < r[1] + r[3] - 0.5 && pour > 0 ? [box(r[0], Math.max(r[1], lvl), r[2], r[1] + r[3] - Math.max(r[1], lvl), col)] : []);
  const shapes: Shape[] = [
    poly([P(x0 - 12, yT - 8), P(x0, yT - 8), P(x0, yB), P(x1, yB), P(x1, yT - 8), P(x1 + 12, yT - 8), P(x1 + 12, yB + 12), P(x0 - 12, yB + 12)], 'die', { stroke: 'edge', w: 1.2 }),
    line([P(300, 152), P(300, 70)], 'copper', 3.4),
    line([P(400, 152), P(400, 70)], 'copper', 3.4),
    ...liquid(pottingFlow, run, [rect(x0, 60, x1 - x0, yB - 60)], col, { stroke: '#8a6a34', map: (q) => (calm > 0 && q.y < 136 ? P(q.x, lerp(q.y, lvl, calm)) : q) }),
    // windings (cut), core and terminals
    box(290, 218, 120, 14, 'bg'),
    ...wet([290, 218, 120, 14]),
    poly(core, 'steel', { stroke: 'edge', w: 1 }),
    box(294, 154, 112, 62, 'bg'),
    ...wet([294, 154, 112, 62]),
    box(294, 154, 112, 62, 'none', { stroke: 'edge', w: 0.7 }),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => [0, 1, 2, 3, 4].map((j) => circ(P(302 + i * 12, 161 + j * 12), 5.2, 'copper', { stroke: 'edge', w: 0.8 }))),
    box(258, 232, 184, 8, 'frame', { stroke: 'edge' }),
    box(290, 240, 10, 24, 'frame', { stroke: 'edge' }),
    box(400, 240, 10, 24, 'frame', { stroke: 'edge' }),
  ];
  if (run > 0 && run < pottingFlow.filled) shapes.push(poly([P(224, 44), P(233, 44), P(232.6, 63), P(224.4, 63)], col));
  if (ladle > -77) shapes.push(poly([P(210, 14), P(247, 14), P(243, 32), P(234, 44), P(223, 44), P(214, 32)].map((q) => P(q.x, q.y + ladle)), 'steel', { stroke: 'edge' }));
  const resin = liquidAt(pottingFlow, run).reduce((a, l) => (l.length > a.length ? l : a), [P(0, 0)]);
  if (pour > 0.2 && degas < 1)
    for (let i = 0; i < 34; i++) {
      const u = mod(p * 7 + hash(i), 1);
      const x = lerp(x0 + 8, x1 - 8, hash(i, 2));
      const y = lerp(yB - 6, lvl, u);
      const free = !(x > 254 && x < 446 && y > 134 && y < 244) && inside(resin, x, y - 4);
      if (free) shapes.push(circ(P(x, y), 1.3 + 1.5 * u, 'bg', { stroke: 'edge', w: 0.5, op: 0.9 * (1 - degas) }));
    }
  const dy = -300 * (1 - bell);
  shapes.push(line([P(136, 279), P(564, 279)], 'edge', 3.4));
  if (bell > 0) shapes.push(line([P(150, 278), ...arcPts(214, 100, 64, Math.PI, 1.5 * Math.PI, 12), ...arcPts(486, 100, 64, 1.5 * Math.PI, TAU, 12), P(550, 278)].map((q) => P(q.x, q.y + dy)), 'edge', 2.4));
  if (degas > 0 && degas < 1) shapes.push(...flow([P(530, 120), P(590, 120), P(630, 120)], p * 500, { stroke: 'velocity', gap: 18 }), txt(638, 124, 'vacuum', 'start'));
  shapes.push(...cureBar(610, 276, cure));
  shapes.push(
    lead(P(340, 184), P(610, 196), 'Coil windings', 'start'),
    lead(P(x1 - 20, Math.min(lvl + 14, yB - 8)), P(610, 236), 'Epoxy or silicone resin', 'start'),
    lead(P(x0 - 6, 220), P(150, 304), 'Housing (potting) or mould (encapsulation)', 'middle'),
  );
  return {
    shapes,
    view: 'Section',
    phase: p < 0.06 ? 'component in the housing' : p < 0.48 ? 'resin runs under and around the coil' : degas <= 0 ? 'vacuum bell comes down' : degas < 1 ? 'vacuum draws out air' : cure < 1 ? 'cross-linking' : 'sealed component',
    stages: [
      ['Place', 0.06],
      ['Pour', 0.48],
      ['Degas', 0.78],
      ['Cure', 1],
    ],
    hud: [
      ['Resin level', `${Math.round(((yB - lvl) / 148) * 100)} %`],
      ['Voids', 'must be removed: an air bubble is where electrical breakdown starts'],
      ['Cure', `${Math.round(cure * 100)} %, exothermic, some shrinkage`],
    ],
    probe: { front: yB - lvl, rigid: { core: 160 } },
  };
}

// ───────────────────────────── fibre melt spinning ─────────────────────────────

function fiberSpinningScene(p: number): Scene {
  const t = p * 60;
  const cx = 190;
  const yS = 92;
  const yF = 190; // freeze line
  const yG = 268;
  const n = 7;
  const vRatio = 18;
  // velocity grows to the take-up speed at the freeze line, d ∝ 1/√v
  const vel = (y: number) => (y >= yF ? 1 : lerp(1 / vRatio, 1, smooth(clamp((y - yS) / (yF - yS), 0, 1)) ** 1.6));
  const dia = (y: number) => 7 / Math.sqrt(vel(y) * vRatio);
  const ys = Array.from({ length: 24 }, (_, i) => yS + ((yG - yS) * i) / 23);
  const shapes: Shape[] = [
    ...hopper(62, 34, 44, 28, p * 2),
    box(20, 34, 112, 26, 'die', { stroke: 'edge' }),
    ...clipScrew(24, 130, 47, 10, t),
    poly([P(132, 40), P(150, 40), P(150, 48), P(240, 48), P(240, yS), P(140, yS), P(140, 54), P(132, 54)], 'die2', { stroke: 'edge', w: 1.1 }),
    poly([P(128, 44), P(146, 44), P(156, 58), P(224, 58), P(224, 76), P(156, 76), P(156, 62), P(140, 50), P(128, 50)], 'polymelt', { stroke: 'edge', w: 0.7 }),
    box(156, 66, 68, 4, 'sand', { stroke: 'edge', w: 0.6 }),
    box(148, 78, 84, 14, 'tool', { stroke: 'edge' }),
  ];
  for (let i = 0; i < n; i++) {
    const x0 = cx + (i - (n - 1) / 2) * 10.4;
    const x = (y: number) => lerp(x0, cx + (i - (n - 1) / 2) * 1.6, smooth(clamp((y - yS) / (yG - yS), 0, 1)));
    shapes.push(box(x0 - 1.6, 76, 3.2, 16, MELT));
    shapes.push(poly([...ys.map((y) => P(x(y) - dia(y) / 2, y)), ...ys.map((y) => P(x(y) + dia(y) / 2, y)).reverse()], { g: 'lin', a: P(0, yS), b: P(0, yF), stops: [[0, MELT], [0.75, '#d8b48c'], [1, '#9fc3c9']] }, { stroke: 'edge', w: 0.5 }));
  }
  for (let i = 0; i < 6; i++) shapes.push(...flow([P(64, 104 + i * 14), P(140, 104 + i * 14)], t * 14, { stroke: 'velocity', gap: 20 }));
  shapes.push(box(44, 96, 14, 88, 'frame', { stroke: 'edge' }), line([P(128, yF), P(256, yF)], 'force', 1, { dash: '4 3' }), txt(262, yF + 4, 'freeze line', 'start', 'note'));
  // godets and draw zone
  const gA = P(cx + 24, yG);
  const gB = P(430, 150);
  const gC = P(430, 226);
  const v1 = t * 22;
  const DR = 3;
  const path1 = [P(cx, yG - 10), ...arcPts(gA.x, gA.y, 24, Math.PI, Math.PI / 2, 8), P(330, yG + 24), ...arcPts(340, yG, 24, Math.PI / 2, -0.9, 10), ...arcPts(gB.x, gB.y, 24, Math.PI + 0.5, TAU + 0.3, 12)];
  const path2 = [...arcPts(gB.x, gB.y, 24, 0.3, 0.3, 1), ...arcPts(gC.x, gC.y, 24, -0.2, Math.PI + 0.1, 12).slice(0, 4)];
  void path2;
  shapes.push(line(path1, '#6f979e', 3.2));
  const bob = P(612, 196);
  const rB = Math.sqrt(18 * 18 + v1 * DR * 0.9 * 1.1);
  shapes.push(line([P(gB.x + 24 * Math.cos(0.3 - 1.4), gB.y + 24 * Math.sin(0.3 - 1.4)), P(bob.x - 6, bob.y - rB)], '#6f979e', 1.8));
  shapes.push(
    ...roll(gA, 22.5, -v1 / 22.5 / DEG, { neck: 6 }),
    ...roll(P(340, yG), 22.5, -v1 / 22.5 / DEG, { neck: 6 }),
    ...roll(gB, 22.5, (v1 * DR) / 22.5 / DEG, { neck: 6 }),
    circ(bob, rB, 'polymer', { stroke: 'edge' }),
    ...roll(bob, 18, (v1 * DR) / rB / DEG, { neck: 5 }),
    lead(P(190, 85), P(300, 60), 'Spinneret', 'start'),
    txt(48, 200, 'Quench air', 'middle', 'note'),
    txt(290, 312, 'Godets at v₁', 'middle', 'note'),
    txt(gB.x, gB.y - 34, `Draw roll, v₂ = ${DR} v₁`, 'middle', 'note'),
    txt(bob.x, 292, 'Bobbin', 'middle', 'note'),
    dim(P(345, yG - 30), P(gB.x - 8, gB.y + 28), 18, 'cold drawing'),
  );
  // chain orientation
  const ox = 560;
  shapes.push(
    ...inset(498, 12, 248, 96, 'Molecular orientation', [
      ...Array.from({ length: 11 }, (_, i) => {
        const x = ox - 40 + hash(i) * 50;
        const y = 42 + hash(i, 3) * 44;
        return line(Array.from({ length: 8 }, (_, k) => P(x + (hash(i, k + 5) - 0.5) * 26, y + (hash(i, k + 20) - 0.5) * 20)), 'muted', 1.1);
      }),
      vec(P(612, 64), P(632, 64), 'ink'),
      ...Array.from({ length: 9 }, (_, i) => line(Array.from({ length: 9 }, (_, k) => P(646 + k * 11, 36 + i * 7 + (hash(i, k) - 0.5) * 2.6)), 'velocity', 1.2)),
      txt(544, 104, 'as spun', 'middle', 'note'),
      txt(690, 104, 'drawn', 'middle', 'note'),
    ]),
  );
  return {
    shapes,
    view: 'Process line',
    phase: 'melt drawn down, frozen, then cold drawn',
    stages: [['Continuous spinning', 1]],
    hud: [
      ['Filament Ø', `d = d₀/√(v/v₀) = ${r3(1 / Math.sqrt(vRatio))} d₀ at the freeze line`],
      ['Draw ratio', `v₂/v₁ = ${DR}, area falls to 1/${DR}`],
      ['Yarn taken up', `${r3(v1 * DR)} (relative)`],
      ['Effect of drawing', 'chains align: strength and stiffness rise along the fibre'],
    ],
    probe: { front: v1, rigid: { godet: 22.5 } },
  };
}

function clipScrew(x0: number, x1: number, y: number, R: number, t: number): Shape[] {
  return [box(x0, y - R, x1 - x0, 2 * R, 'polymelt'), clipTo(rect(x0, y - R, x1 - x0, 2 * R), screw(x0, x1 - 10, y, R - 0.5, t * 0.5, { tip: true }))];
}

// ───────────────────────────── SMC / prepreg line ─────────────────────────────

function prepregSmcScene(p: number): Scene {
  const v = p * 640;
  const y0 = 214;
  const xE = 640;
  const deg = (s: number, r: number) => s / r / DEG;
  const rU = Math.sqrt(38 ** 2 - (v * 2.4) / Math.PI);
  const rU2 = Math.sqrt(34 ** 2 - (v * 2.4) / Math.PI);
  const tS = 13;
  const rW = Math.sqrt(16 ** 2 + (v * 5) / Math.PI);
  const fibres = (x0: number, x1: number, y: number, h: number, seed: number): Shape[] => {
    const out: Shape[] = [];
    const n = Math.round((x1 - x0) / 5);
    for (let i = 0; i < n * 2; i++) {
      const x = x0 + mod(hash(i, seed) * 900 + v, 900);
      if (x > x1) continue;
      const a = (hash(i, seed + 1) - 0.5) * 1.1;
      const yy = y + hash(i, seed + 2) * h;
      out.push(line([P(x - 5 * Math.cos(a), yy - 2.6 * Math.sin(a)), P(x + 5 * Math.cos(a), yy + 2.6 * Math.sin(a))], 'fiber', 1));
    }
    return out;
  };
  const box1 = (x: number, y: number, label?: string): Shape[] => [
    poly([P(x - 34, y - 32), P(x - 34, y - 1), P(x + 22, y - 1), P(x + 26, y - 1), P(x + 26, y - 32), P(x + 20, y - 32), P(x + 20, y - 6), P(x - 28, y - 6), P(x - 28, y - 32)], 'steel', { stroke: 'edge' }),
    box(x - 28, y - 24, 48, 22, 'resin'),
    ...(label ? [txt(x - 4, y - 40, label, 'middle', 'note')] : []),
  ];
  const compX = [452, 496, 540, 584];
  const thick = (x: number) => lerp(24, tS, ramp(x, 440, 590));
  const shapes: Shape[] = [
    // lower film, paste, fibres
    line([P(62, y0 + 34 - 38 + 38 - rU + 4), P(94, y0)], 'velocity', 1.6),
    line([P(94, y0), P(xE, y0)], 'velocity', 1.8),
    ...roll(P(58, y0 + 38), Math.max(17, rU), -deg(v, rU), { neck: 8, fill: 'frame' }),
    box(148, y0 - 5, 290, 5, 'resin'),
    ...fibres(292, 438, y0 - 20, 15, 3),
    ...box1(128, y0, 'Resin paste, doctor blade'),
    // chopper
    ...roll(P(300, 74), 17, deg(v, 17), { neck: 4 }),
    ...roll(P(334, 74), 17, -deg(v, 17), { neck: 4, fill: 'rubber' }),
    line([P(230, 28), P(292, 56), P(317, 72)], 'fiber', 2.4),
    circ(P(220, 24), 13, 'polymer', { stroke: 'edge' }),
    txt(206, 20, 'Glass roving', 'end', 'note'),
    ...Array.from({ length: 44 }, (_, i) => {
      const u = mod(p * 14 + hash(i), 1);
      const x = 317 + (hash(i, 2) - 0.5) * (30 + 60 * u);
      const y = lerp(92, y0 - 18, u * u * 0.4 + u * 0.6);
      const a = hash(i, 3) * 3.1 + u * 4;
      return line([P(x - 5 * Math.cos(a), y - 5 * Math.sin(a)), P(x + 5 * Math.cos(a), y + 5 * Math.sin(a))], 'fiber', 1);
    }),
    // upper film: paste on its outer side, so that it faces the fibres after the wrap
    ...roll(P(670, 54), Math.max(16, rU2), deg(v, rU2), { neck: 7, fill: 'frame' }),
    line([P(566, 64.6), P(424, 104.5), ...arcPts(424, 148, 42.5, -Math.PI / 2, (-3 * Math.PI) / 2 + 0.25, 18)], 'resin', 5),
    line([P(662, 54 - rU2 + 1), P(424, 108)], 'velocity', 1.8),
    ...roll(P(424, 108 + 40), 39, -deg(v, 39), { neck: 12 }),
    line(arcPts(424, 148, 40, -Math.PI / 2, (-3 * Math.PI) / 2, 18), 'velocity', 1.8),
    group([poly([P(-22, -26), P(-22, -1), P(20, -1), P(20, -26), P(15, -26), P(15, -5), P(-17, -5), P(-17, -26)], 'steel', { stroke: 'edge' }), box(-17, -20, 32, 17, 'resin')], { tf: 'translate(584 56) rotate(-17)' }),
    // sandwich between the films
    poly([P(438, y0 - thick(438)), ...[460, 480, 500, 520, 540, 560, 580, 600].map((x) => P(x, y0 - thick(x))), P(xE, y0 - tS), P(xE, y0), P(438, y0)], 'resin'),
    clipTo([P(438, y0 - thick(438)), P(590, y0 - tS), P(xE, y0 - tS), P(xE, y0), P(438, y0)], fibres(430, xE, y0 - 22, 22, 7)),
    line([P(424, y0 - 26), P(590, y0 - tS), P(xE, y0 - tS)], 'velocity', 1.8),
    ...compX.flatMap((x) => [...roll(P(x, y0 - thick(x) - 14), 13, -deg(v, 13), { neck: 3 }), ...roll(P(x, y0 + 14), 13, deg(v, 13), { neck: 3 })]),
    // take-up
    circ(P(xE + 4, y0 - tS / 2 + rW * 0 + rW), rW, 'resin', { stroke: 'edge' }),
    ...[0.3, 0.55, 0.8].map((f) => circ(P(xE + 4, y0 - tS / 2 + rW), 16 + (rW - 16) * f, undefined, { stroke: 'velocity', w: 0.8 })),
    ...roll(P(xE + 4, y0 - tS / 2 + rW), 14, deg(v, rW), { neck: 4 }),
    txt(518, y0 + 46, 'Compaction rolls', 'middle', 'note'),
    txt(58, 302, 'Carrier film', 'middle', 'note'),
    lead(P(317, 96), P(404, 40), 'Chopper, 25–50 mm strands', 'start'),
  ];
  return {
    shapes,
    view: 'Process line, SMC',
    phase: 'chopped glass falls on the paste, films close, rolls wet it out',
    stages: [['Continuous sheet', 1]],
    hud: [
      ['Sheet compaction', `${r3(24 / tS)} : 1 across the rolls`],
      ['Films', 'polyethylene carrier, removed before moulding'],
      ['Storage', 'matures, then kept cold until compression moulding'],
      ['Prepreg', 'same idea with continuous aligned fibres instead of chopped'],
    ],
    probe: { front: v, rigid: { nip: tS } },
  };
}

// ───────────────────────────── hand lay-up & spray-up ─────────────────────────────

const HULL = (off: number): Pt[] => {
  // open female mould surface, offset inwards (up) by `off`
  const pts: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const u = -1 + i / 20;
    const x = 218 + u * (150 - off * 0.9 * Math.abs(u) ** 5);
    const y = 118 + 132 * (1 - Math.abs(u) ** 3.2) - off;
    pts.push(P(x, Math.min(y, 250 - off)));
  }
  return pts;
};

function handLayupScene(p: number): Scene {
  const plies = 4;
  const q = clamp((p - 0.1) / 0.8, 0, 1) * plies;
  const k = Math.min(plies - 1, Math.floor(q));
  const u = p < 0.1 ? 0 : p >= 0.9 ? 1 : q - k;
  const tp = 5.5;
  const lay = ramp(u, 0, 0.4);
  const rollU = ramp(u, 0.45, 1);
  const shapes: Shape[] = [
    poly([P(40, 118), ...HULL(0), P(396, 118), P(396, 284), P(40, 284)], 'die', { stroke: 'edge', w: 1.2 }),
    line(HULL(1), '#e8edf2', 3),
    line(HULL(2.5), 'shade', 0.6),
  ];
  const band = (o0: number, o1: number, frac = 1): Pt[] => {
    const a = HULL(o0);
    const b = HULL(o1);
    const n = Math.max(2, Math.round(a.length * frac));
    return [...a.slice(0, n), ...b.slice(0, n).reverse()];
  };
  const base = 2.5;
  for (let i = 0; i < plies; i++) {
    const done = i < k || p >= 0.9;
    const cur = i === k && p >= 0.1 && p < 0.9;
    if (!done && !cur) continue;
    const frac = done ? 1 : lay;
    const loose = done ? 0 : 3.2 * (1 - rollU);
    const o0 = base + i * tp;
    if (frac > 0.04) {
      shapes.push(poly(band(o0, o0 + tp + loose, frac), i % 2 ? 'resin' : '#d8bd80', { stroke: 'edge', w: 0.7 }));
      shapes.push(line(HULL(o0 + tp * 0.5).slice(0, Math.max(2, Math.round(41 * frac))), 'fiber', 1.2, { dash: i % 2 ? '1.5 3' : '9 2' }));
    }
  }
  const total = base + (k + (u >= 1 ? 1 : 1)) * tp;
  if (p >= 0.1 && p < 0.9) {
    const surf = HULL(total);
    if (rollU > 0) {
      const s = Math.abs(1 - 2 * mod(rollU * 1.5, 1)) * 0.9 + 0.05;
      const a = along(surf, pathLen(surf) * s);
      const n = P(a.t.y, -a.t.x);
      const rc = P(a.p.x + n.x * 11, a.p.y + n.y * 11);
      shapes.push(line([rc, P(rc.x + 26 + n.x * 20, rc.y - 62)], 'steel', 4), line([rc, P(rc.x + 26 + n.x * 20, rc.y - 62)], 'edge', 0.8), ...roll(rc, 11, (pathLen(surf) * s) / 11 / DEG, { neck: 3 }));
      for (let i = 0; i < 12; i++) {
        const b = along(surf, pathLen(surf) * hash(i, k));
        if (hash(i, k + 4) > rollU) shapes.push(circ(P(b.p.x, b.p.y + 3), 1.7, 'bg', { stroke: 'edge', w: 0.5 }));
      }
    }
  }
  // spray-up detail
  const sx = 600;
  const sy = 196;
  const t = p * 22;
  const gunX = sx + 40 * Math.sin(p * TAU * 3);
  shapes.push(
    box(470, 238, 262, 28, 'die2', { stroke: 'edge' }),
    ...(() => {
      const L = Array.from({ length: 53 }, (_, i) => 470 + i * 5);
      const h = (x: number) => 2 + 13 * p * (0.94 + 0.06 * Math.sin(x * 0.4));
      return [poly([...L.map((x) => P(x, 238 - h(x))), P(730, 238), P(470, 238)], 'resin', { stroke: 'edge', w: 0.8 }), ...Array.from({ length: Math.round(90 * p) }, (_, i) => {
        const x = 474 + hash(i) * 252;
        const y = 237 - hash(i, 1) * h(x) * 0.9;
        const a = (hash(i, 2) - 0.5) * 1.2;
        return line([P(x - 5 * Math.cos(a), y - 2 * Math.sin(a)), P(x + 5 * Math.cos(a), y + 2 * Math.sin(a))], 'fiber', 0.9);
      })];
    })(),
    ...Array.from({ length: 46 }, (_, i) => {
      const s = mod(t + hash(i), 1);
      const x = lerp(gunX, gunX + (hash(i, 2) - 0.5) * 90, s);
      const y = lerp(108, sy + 30, s);
      const a = hash(i, 3) * 3.1;
      return i % 2 ? line([P(x - 3.5 * Math.cos(a), y - 3.5 * Math.sin(a)), P(x + 3.5 * Math.cos(a), y + 3.5 * Math.sin(a))], 'fiber', 0.9) : circ(P(x, y), 1.2, 'resin', { stroke: 'edge', w: 0.3 });
    }),
    poly([P(gunX - 12, 64), P(gunX + 12, 64), P(gunX + 12, 92), P(gunX + 5, 108), P(gunX - 5, 108), P(gunX - 12, 92)], 'steel', { stroke: 'edge' }),
    box(gunX + 12, 70, 34, 12, 'frame', { stroke: 'edge' }),
    line([P(gunX + 4, 64), P(gunX + 20, 28), P(gunX + 60, 18)], 'fiber', 2),
    txt(sx, 284, 'Spray-up: chopped roving + catalysed resin', 'middle', 'note'),
    txt(218, 302, 'Hand lay-up', 'middle', 'note'),
    lead(P(98, 150), P(62, 78), 'Gel coat', 'middle'),
    lead(P(218, 252), P(300, 60), 'Mat and woven plies, wetted out', 'middle'),
  );
  return {
    shapes,
    view: 'Section, open mould',
    phase: p < 0.1 ? 'release agent and gel coat applied' : p < 0.9 ? (lay < 1 ? `ply ${k + 1} placed and wetted` : `ply ${k + 1} rolled to remove air`) : 'cure at room temperature',
    stages: [
      ['Gel coat', 0.1],
      ...Array.from({ length: plies }, (_, i) => [`Ply ${i + 1}`, 0.1 + (0.8 * (i + 1)) / plies] as [string, number]),
      ['Cure', 1],
    ],
    hud: [
      ['Laminate', `${p < 0.1 ? 0 : p >= 0.9 ? plies : k + (u > 0.5 ? 1 : 0)} of ${plies} plies`],
      ['Finished side', 'only the mould side is smooth'],
      ['Fibre volume', '≈ 15–35 %, below closed-mould processes'],
    ],
    probe: { rigid: { ply: tp } },
  };
}

// ───────────────────────────── vacuum bag / autoclave ─────────────────────────────

function vacuumBagScene(p: number): Scene {
  const vac = smooth(ramp(p, 0.1, 0.3));
  const auto = smooth(ramp(p, 0.3, 0.46));
  const hold = ramp(p, 0.46, 0.82);
  const x0 = 130;
  const x1 = 500;
  const yT = 232;
  const n = 8;
  const vf0 = 0.5;
  const vf1 = 0.62;
  const cons = clamp(0.35 * vac + 0.65 * smooth(ramp(p, 0.34, 0.66)), 0, 1);
  const vf = lerp(vf0, vf1, cons);
  const t0 = 8.6;
  const t = (t0 * vf0) / vf; // fibre volume is constant, resin bleeds out
  const H = n * t;
  const bleed = 1 - (H - n * t0 * vf0) / (n * t0 * (1 - vf0));
  const loose = (1 - vac) * 34;
  const yL = yT - H;
  const bag: Pt[] = [P(x0 - 64, yT), P(x0 - 40, yT - 4 - loose * 0.4), ...Array.from({ length: 21 }, (_, i) => {
    const u = i / 20;
    return P(lerp(x0 - 8, x1 + 8, u), yL - 14 - loose * (0.75 + 0.25 * Math.sin(u * 19)) * Math.sin(Math.PI * clamp(u * 1.06 - 0.03, 0.02, 0.98)) ** 0.5);
  }), P(x1 + 40, yT - 4 - loose * 0.4), P(x1 + 64, yT)];
  const T = p < 0.3 ? 25 : p < 0.5 ? lerp(25, 177, ramp(p, 0.3, 0.5)) : p < 0.82 ? 177 : lerp(177, 40, ramp(p, 0.82, 1));
  const shapes: Shape[] = [
    box(40, yT, 560, 34, 'die', { stroke: 'edge', w: 1.2 }),
    ...(T > 60 ? [box(40, yT, 560, 34, 'heat', { op: ((T - 25) / 152) * 0.2 })] : []),
  ];
  for (let i = 0; i < n; i++) {
    const y = yT - (i + 1) * t;
    shapes.push(box(x0, y, x1 - x0, t, '#d8bd80', { stroke: 'edge', w: 0.6 }));
    const kind = [0, 90, 45, -45, -45, 45, 90, 0][i];
    if (kind === 0) shapes.push(...[0.3, 0.7].map((f) => line([P(x0, y + t * f), P(x1, y + t * f)], 'fiber', t * 0.2)));
    else shapes.push(...Array.from({ length: kind === 90 ? 62 : 31 }, (_, j) => circ(P(x0 + 3 + j * (kind === 90 ? 6 : 12), y + t / 2), t * 0.27, 'fiber')));
  }
  shapes.push(
    box(x0 - 14, yT - H, 14, H, 'rubber', { stroke: 'edge', w: 0.8 }),
    box(x1, yT - H, 14, H, 'rubber', { stroke: 'edge', w: 0.8 }),
    box(x0 - 6, yL - 3, x1 - x0 + 12, 3, '#7aa6c0', { stroke: 'edge', w: 0.4 }),
    box(x0 - 10, yL - 12, x1 - x0 + 20, 9, 'foam', { stroke: 'edge', w: 0.7 }),
    ...(bleed > 0.02 ? [box(x0 - 10, yL - 3 - 9 * Math.min(1, bleed), x1 - x0 + 20, 9 * Math.min(1, bleed), 'resin', { op: 0.75 })] : []),
    line(bag, 'edge', 3),
    line(bag, '#a7c7d9', 1.6),
    box(x0 - 72, yT - 7, 16, 7, 'glue', { stroke: 'edge' }),
    box(x1 + 56, yT - 7, 16, 7, 'glue', { stroke: 'edge' }),
    box(452, bag[18].y - 18, 16, 18, 'steel', { stroke: 'edge' }),
    line([P(460, bag[18].y - 18), P(460, 46), P(640, 46)], 'edge', 5),
    line([P(460, bag[18].y - 18), P(460, 46), P(640, 46)], '#a7c7d9', 2.6),
  );
  if (vac > 0) shapes.push(...flow([P(460, bag[18].y - 18), P(460, 46), P(640, 46)], p * 900, { stroke: 'velocity', gap: 24 }));
  const pArrow = 12 + 14 * vac + 34 * auto;
  if (vac > 0.05) for (let i = 0; i < 7; i++) {
    const x = 150 + i * 48;
    const b = bag[2 + Math.round(((x - x0 + 8) / (x1 - x0 + 16)) * 20)];
    if (Math.abs(x - 460) > 16) shapes.push(vec(P(x, b.y - 6 - pArrow), P(x, b.y - 4), 'force', undefined, 1.5));
  }
  if (auto > 0) shapes.push(line(arcPts(330, 300, 316, Math.PI * 1.06, Math.PI * 1.94, 40).map((q) => P(q.x, Math.max(q.y, 24))), 'edge', 1, { op: 0 }));
  shapes.push(
    lead(P(210, yL + H / 2), P(140, 300), 'Laminate [0/90/±45]ₛ', 'middle'),
    lead(P(300, yL - 8), P(300, 300), 'Breather / bleeder', 'middle'),
    lead(P(x1 + 64, yT - 3), P(560, 300), 'Sealant tape', 'middle'),
    lead(P(170, bag[4].y), P(96, 96), 'Vacuum bag', 'middle'),
    txt(646, 50, 'to pump', 'start', 'note'),
  );
  // cure cycle
  const gx = 636;
  const gy = 236;
  const X = (u: number) => gx + 108 * u;
  const Tc = (u: number) => (u < 0.3 ? 25 : u < 0.5 ? lerp(25, 177, ramp(u, 0.3, 0.5)) : u < 0.82 ? 177 : lerp(177, 40, ramp(u, 0.82, 1)));
  const pc = (u: number) => 0.1 * smooth(ramp(u, 0.1, 0.3)) + 0.6 * smooth(ramp(u, 0.3, 0.46));
  shapes.push(
    line([P(gx, gy - 132), P(gx, gy), P(gx + 112, gy)], 'ink', 1),
    line(Array.from({ length: 51 }, (_, i) => P(X(i / 50), gy - Tc(i / 50) * 0.66)), 'heat', 1.6),
    line(Array.from({ length: 51 }, (_, i) => P(X(i / 50), gy - pc(i / 50) * 100)), 'force', 1.4, { dash: '5 2' }),
    circ(P(X(p), gy - T * 0.66), 3.2, 'heat', { stroke: 'ink', w: 0.6 }),
    circ(P(X(p), gy - pc(p) * 100), 3.2, 'force', { stroke: 'ink', w: 0.6 }),
    txt(gx + 56, gy - 126, 'T', 'middle'),
    txt(gx + 100, gy - 78, 'p', 'middle'),
    txt(gx + 56, gy + 15, 'cure cycle', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Section through the lay-up (thickness enlarged)',
    phase: p < 0.1 ? 'bag sealed over the laminate' : p < 0.3 ? 'vacuum removes air' : p < 0.46 ? 'autoclave pressure and heat applied' : hold < 1 ? 'resin bleeds, then cures' : 'cool under pressure',
    stages: [
      ['Seal', 0.1],
      ['Vacuum', 0.3],
      ['Heat, pressurise', 0.5],
      ['Cure hold', 0.82],
      ['Cool', 1],
    ],
    hud: [
      ['Pressure on the laminate', `${r3(pc(p))} MPa`],
      ['Tool temperature', `${Math.round(T)} °C`],
      ['Fibre volume fraction', `${Math.round(vf * 100)} %`],
      ['Laminate thickness', `${r3((t / t0) * 100)} % (t ∝ 1/V_f)`],
    ],
    probe: { rigid: { tool: 560 }, final: [{ name: 'fibre area', drawnMm: t * vf, expectedMm: t0 * vf0 }] },
  };
}

// ───────────────────────────── filament winding ─────────────────────────────

function filamentWindingScene(p: number): Scene {
  const cy = 186;
  const R = 62;
  const x0 = 130;
  const x1 = 600;
  const L = x1 - x0;
  const turnsPerPass = 2.35;
  const passes = 12 * p;
  const th = passes * turnsPerPass * TAU;
  const carr = (q: number) => {
    const m = mod(q, 2);
    const s = m < 1 ? m : 2 - m;
    return x0 + L * (s < 0.04 ? (s * s) / 0.08 : s > 0.96 ? 1 - ((1 - s) * (1 - s)) / 0.08 : s);
  };
  const alpha = Math.atan((TAU * R * turnsPerPass) / L) / DEG;
  const shapes: Shape[] = [
    box(40, cy - 9, 680, 18, 'steel', { cyl: 'x', stroke: 'edge' }),
    ...[-1, 1].map((s) => poly([P(s < 0 ? x0 : x1, cy - R), ...arcPts(s < 0 ? x0 : x1, cy, R, -Math.PI / 2, s < 0 ? (-3 * Math.PI) / 2 : Math.PI / 2, 14).map((q) => P((s < 0 ? x0 : x1) + (q.x - (s < 0 ? x0 : x1)) * 0.42, q.y)), P(s < 0 ? x0 : x1, cy + R)], 'frame', { stroke: 'edge', cyl: 'x' })),
    box(x0, cy - R, L, 2 * R, 'frame', { cyl: 'x', stroke: 'edge', w: 1.1 }),
  ];
  // band laid so far: only the part on the visible side of the mandrel
  const bands: Shape[] = [];
  const dq = 1 / 46;
  const qMin = Math.max(0, passes - 12);
  let seg: Pt[] = [];
  const flush = (op: number) => {
    if (seg.length > 1) bands.push(line(seg, '#2f3742', 7.4, { op, cap: 'butt' }), line(seg, '#c59a55', 1.1, { op: 0.75 }));
    seg = [];
  };
  for (let q = qMin; q <= passes + 1e-9; q += dq) {
    const qq = Math.min(q, passes);
    const phi = th - qq * turnsPerPass * TAU; // angle travelled since the fibre was laid at the top
    if (Math.sin(phi) >= -0.02) seg.push(P(carr(qq), cy - R * Math.cos(phi)));
    else flush(1);
  }
  seg.push(P(carr(passes), cy - R));
  flush(1);
  shapes.push(clipTo(rect(x0, cy - R, L, 2 * R), bands), box(x0, cy - R, L, 2 * R, '#ffffff', { cyl: 'x', op: 0.32 }));
  const xc = carr(passes);
  const dir = mod(passes, 2) < 1 ? 1 : -1;
  shapes.push(
    // carriage, bath, creel
    box(60, 34, 640, 7, 'steel', { stroke: 'edge' }),
    box(xc - 46, 41, 92, 40, 'frame', { stroke: 'edge', w: 1.1 }),
    box(xc - 34, 56, 68, 22, 'resin', { stroke: 'edge' }),
    ...roll(P(xc - 10, 62), 8, th * 40, { neck: 2 }),
    line([P(xc - 60, 16), P(xc - 26, 50), P(xc - 12, 71), P(xc + 8, 66), P(xc, 96), P(xc, cy - R)], 'fiber', 2.6),
    box(xc - 7, 88, 14, 10, 'steel', { stroke: 'edge' }),
    vec(P(xc + dir * 54, 60), P(xc + dir * 84, 60), 'velocity'),
    axis(P(20, cy), P(742, cy)),
    { k: 'line', pts: arcPts(50, cy, 32, -1.9, 1.5, 18).map((q) => P(50 + (q.x - 50) * 0.34, q.y)), stroke: 'velocity', w: 1.6 },
    poly([P(48, cy + 34), P(58, cy + 30), P(52, cy + 23)], 'velocity'),
    lead(P(xc + 20, 70), P(xc > 400 ? xc - 150 : xc + 150, 106), 'Resin bath on the carriage', 'middle'),
    lead(P(x1 - 40, cy + R - 6), P(x1 + 60, 292), 'Mandrel', 'middle'),
  );
  const cover = Math.min(1, (passes * 7.4) / (TAU * R * Math.cos(alpha * DEG)));
  return {
    shapes,
    view: 'Side view',
    phase: dir > 0 ? 'carriage moves right, +α layer' : 'carriage returns, −α layer',
    stages: [['Mandrel rotation and carriage travel are synchronised', 1]],
    hud: [
      ['Winding angle α', `${r3(alpha)}° (tan α = 2πR·n/L)`],
      ['Passes', `${Math.floor(passes)} laid`],
      ['Surface covered', `${Math.round(cover * 100)} %`],
      ['Pressure vessel optimum', 'α = 54.7° (hoop stress = 2 × axial stress)'],
    ],
    probe: { front: passes, rigid: { mandrel: R } },
  };
}

// ───────────────────────────── pultrusion ─────────────────────────────

function pultrusionScene(p: number): Scene {
  const y = 150;
  const v = p * 420;
  const deg = (s: number, r: number) => s / r / DEG;
  const t = 9; // half thickness of the profile
  const x0 = 330;
  const x1 = 486;
  const rov = [-3, -2, -1, 0, 1, 2, 3];
  const shapes: Shape[] = [];
  // creels
  rov.forEach((i) => {
    const c = P(34 + (i % 2 === 0 ? 0 : 26), y - 8 + i * 21);
    shapes.push(line([P(c.x, c.y - 8), P(92, y + i * 9), P(112, y + i * 8)], 'fiber', 1.6), ...roll(c, 11, deg(v, 11), { neck: 4, fill: 'pellet' }));
  });
  shapes.push(box(90, y - 40, 5, 80, 'steel', { stroke: 'edge' }));
  // resin bath: rovings dip under two bars
  const yd = 196;
  shapes.push(
    poly([P(118, 168), P(130, 222), P(250, 222), P(262, 168), P(254, 168), P(244, 214), P(136, 214), P(126, 168)], 'steel', { stroke: 'edge' }),
    poly([P(128, 178), P(136, 214), P(244, 214), P(252, 178)], 'resin'),
  );
  rov.forEach((i) => shapes.push(line([P(112, y + i * 8), P(150, yd + i * 1.6), P(222, yd + i * 1.6), P(272, y + i * 4), P(300, y + i * 2.8), P(x0, y + i * 2.6)], 'fiber', 1.6)));
  shapes.push(...roll(P(150, yd - 13), 9, deg(v, 9), { neck: 2 }), ...roll(P(222, yd - 13), 9, deg(v, 9), { neck: 2 }));
  shapes.push(
    poly([P(268, y - 30), P(282, y - 30), P(300, y - 11), P(300, y - 8), P(268, y - 14)], 'die', { stroke: 'edge' }),
    poly([P(268, y + 30), P(282, y + 30), P(300, y + 11), P(300, y + 8), P(268, y + 14)], 'die2', { stroke: 'edge' }),
  );
  // die and profile
  const cureAt = (x: number) => 1 / (1 + Math.exp(-(x - 404) / 13));
  const grad = { g: 'lin' as const, a: P(x0, 0), b: P(x1, 0), stops: [0, 0.25, 0.4, 0.5, 0.6, 0.8, 1].map((f) => { const c = cureAt(lerp(x0, x1, f)); return [f, `rgb(${Math.round(lerp(226, 150, c))} ${Math.round(lerp(201, 112, c))} ${Math.round(lerp(143, 62, c))})`] as [number, string]; }) };
  const cutPeriod = 150;
  const xSaw0 = 690;
  const cyc = mod(v, cutPeriod);
  const sawing = cyc > 96;
  const xSaw = sawing ? 672 + (cyc - 96) : lerp(726, 672, smooth(clamp(cyc / 60, 0, 1)));
  void xSaw0;
  const xEnd = 672 + cyc + (sawing ? 0 : 54);
  shapes.push(
    poly(rect(x0, y - t, Math.min(780, Math.max(xEnd, 700)) - x0, 2 * t), grad, { stroke: 'edge', w: 1 }),
    ...[-5, -1.7, 1.7, 5].map((d) => line([P(x0, y + d), P(780, y + d)], 'fiber', 0.9, { op: 0.7 })),
    ...Array.from({ length: 24 }, (_, i) => x1 + mod(v + i * 26, 26 * 24)).filter((x) => x < 760).map((x) => line([P(x, y - t + 1), P(x, y + t - 1)], 'edge', 0.8, { op: 0.5 })),
    poly([P(x0 - 10, y - 14), P(x0 + 8, y - t), P(x1, y - t), P(x1, y - 44), P(x0 - 10, y - 44)], 'die', { stroke: 'edge', w: 1.2 }),
    poly([P(x0 - 10, y + 14), P(x0 + 8, y + t), P(x1, y + t), P(x1, y + 44), P(x0 - 10, y + 44)], 'die2', { stroke: 'edge', w: 1.2 }),
    ...[0, 1, 2].flatMap((i) => [-1, 1].map((s) => box(x0 + 8 + i * 50, s < 0 ? y - 54 : y + 44, 38, 10, 'heat', { stroke: 'edge', w: 0.8 }))),
    // the cut length leaves a gap that travels with the profile
    ...(cyc < 96 ? [box(672 + cyc + 54, y - t - 1, 5, 2 * t + 2, 'var(--t-sheet)')] : []),
  );
  // reciprocating pullers, hand over hand: while one grips and pulls, the other returns
  const st = 44;
  const pullerX = (base: number, ph: number) => {
    const u = mod(v / st / 2 + ph, 1);
    return base + (u < 0.5 ? u * 2 * st : (1 - smooth((u - 0.5) * 2)) * st);
  };
  const puller = (base: number, ph: number): Shape[] => {
    const grip = mod(v / st / 2 + ph, 1) < 0.5;
    const x = pullerX(base, ph);
    const g = grip ? 0 : 5;
    return [
      box(x, y - t - 20 - g, 34, 20, 'rubber', { stroke: 'edge' }),
      box(x, y + t + g, 34, 20, 'rubber', { stroke: 'edge' }),
      box(x - 3, y - t - 34 - g, 40, 14, 'steel', { stroke: 'edge' }),
      box(x - 3, y + t + 20 + g, 40, 14, 'steel', { stroke: 'edge' }),
      ...(grip ? [vec(P(x + 4, y - t - 46), P(x + 34, y - t - 46), 'force')] : []),
    ];
  };
  shapes.push(...puller(504, 0), ...puller(588, 0.5));
  shapes.push(...roll(P(xSaw, y - (sawing ? lerp(40, 24, Math.sin((Math.PI * (cyc - 96)) / 54)) : 44)), 20, p * 9000, { neck: 5, marks: 6 }));
  // degree of cure and temperature along the die
  const gy = 296;
  shapes.push(
    line([P(x0, gy), P(x1 + 8, gy)], 'ink', 1),
    line([P(x0, gy), P(x0, gy - 66)], 'ink', 1),
    line(Array.from({ length: 41 }, (_, i) => P(lerp(x0, x1, i / 40), gy - 58 * cureAt(lerp(x0, x1, i / 40)))), 'velocity', 1.7),
    line(Array.from({ length: 41 }, (_, i) => { const u = i / 40; return P(lerp(x0, x1, u), gy - 60 * Math.exp(-(((u - 0.58) / 0.3) ** 2)) * 0.95 - 3); }), 'heat', 1.4, { dash: '5 2' }),
    txt(x1 + 12, gy - 54, 'cure', 'start', 'note'),
    txt(x1 + 12, gy - 14, 'temperature', 'start', 'note'),
    line([P(404, y + 56), P(404, gy)], 'muted', 0.8, { dash: '3 3' }),
    txt(402, gy + 14, 'gel point', 'middle', 'note'),
    txt(46, 264, 'Roving creel', 'middle', 'note'),
    txt(190, 240, 'Resin bath', 'middle', 'note'),
    lead(P(400, y - 40), P(404, 60), 'Heated die, profile shape', 'middle'),
    lead(P(pullerX(588, 0.5) + 30, y - t - 32), P(590, 60), 'Alternating pullers', 'middle'),
    lead(P(xSaw, y - 50), P(696, 34), 'Flying cut-off saw', 'middle'),
  );
  return {
    shapes,
    view: 'Process line, die in section',
    phase: 'fibres wetted, shaped and cured while being pulled',
    stages: [['Continuous profile', 1]],
    hud: [
      ['Profile pulled', `${r3(v / (2 * t))} × thickness`],
      ['Typical speed', '0.5–3 m/min, limited by cure time in the die'],
      ['Fibre direction', 'mostly axial: high bending stiffness, weaker across'],
      ['Section', 'constant: I-beams, channels, ladder rails'],
    ],
    probe: { front: v, rigid: { profile: 2 * t } },
  };
}

export const PLASTICX_SCENES: Record<PlasticXMode, (p: number) => Scene> = {
  plunger_injection: plungerInjectionScene,
  insert_molding: insertMoldingScene,
  rim: rimScene,
  injection_blow: injectionBlowScene,
  rotomolding: rotomoldingScene,
  tube_coextrusion: tubeCoextrusionScene,
  transfer_molding: transferMoldingScene,
  calendering: calenderingScene,
  potting: pottingScene,
  fiber_spinning: fiberSpinningScene,
  prepreg_smc: prepregSmcScene,
  hand_layup: handLayupScene,
  vacuum_bag: vacuumBagScene,
  filament_winding: filamentWindingScene,
  pultrusion: pultrusionScene,
};
