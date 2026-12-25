/**
 * Casting gallery. Liquids settle with a conserved area in their containers, solid shells grow with √t
 * from the cooled walls (Chvorinov / parabolic law) and belts, wheels and pullers move without slip.
 */
import { arcPts, clipBelow, offsetPath, polygonArea, settle, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, rotate, type Scene, type Shape } from '../../core/shapes';
import { LIQUID, casting, frozenMetal, heated } from '../casting/frozen';
import { runSection, type Running } from '../casting/section';
import { liquid, liquidAt, topOf } from '../flow/liquid';
import flasklessFlow from '../flow/liquid/flaskless.json';
import plasterFlow from '../flow/liquid/plaster.json';
import rotorFlow from '../flow/liquid/rotor.json';
import spunFlow from '../flow/liquid/spun.json';
import wheelFlow from '../flow/liquid/wheel.json';
import { DEG, P, TAU, along, axis, box, circ, clipTo, dim, flow, group, hash, lead, line, mod, partial, pathLen, poly, roll, rotArrow, scatter, txt, vec } from '../../core/tech';

export const VW = 760;
export const VH = 320;

export type CastXMode =
  | 'shell_molding'
  | 'ceramic_mold'
  | 'plaster_mold'
  | 'lost_foam'
  | 'vertical_flaskless'
  | 'low_pressure'
  | 'semicentrifugal'
  | 'centrifuging'
  | 'strip_casting'
  | 'single_crystal'
  | 'czochralski'
  | 'melt_spinning'
  | 'fluidity_spiral';

const r3 = (v: number) => Number(v.toPrecision(3));
const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
const smooth = (u: number) => u * u * (3 - 2 * u);
const melt = (pts: Pt[]): Shape => poly(pts, 'melt', { stroke: '#b4601c', w: 0.8 });
/** Metal that falls into a cavity and spreads there. */
const poured = (cav: Pt[], m: Running, u: number): Shape[] => (u <= 0 ? [] : u >= 1 ? [poly(cav, LIQUID)] : [...m.metal.map((q) => poly(q, LIQUID, { stroke: '#b4601c', w: 0.8 })), ...m.drops.map((q) => circ(P(q.x, q.y), q.r, LIQUID))]);

/** Free-falling stream: it thins as it accelerates (A·v = const). */
function stream(x: number, y0: number, y1: number, w: number): Shape {
  const ys = Array.from({ length: 9 }, (_, i) => lerp(y0, y1, i / 8));
  const hw = (y: number) => w / 2 / Math.pow(1 + (y - y0) / 14, 0.25);
  return poly([...ys.map((y) => P(x - hw(y), y)), ...ys.map((y) => P(x + hw(y), y)).reverse()], LIQUID);
}

/** Lip-pour ladle whose lip is fixed at `lip`; tilt in degrees, filled to `frac`. */
function ladle(lip: Pt, tilt: number, frac: number, s = 1): Shape[] {
  const body = [P(0, 0), P(6 * s, 40 * s), P(48 * s, 40 * s), P(54 * s, 0)].map((q) => P(q.x + lip.x, q.y + lip.y));
  const inner = [P(3 * s, 1 * s), P(9 * s, 35 * s), P(45 * s, 35 * s), P(51 * s, 1 * s)].map((q) => P(q.x + lip.x, q.y + lip.y));
  const a = tilt * DEG;
  const inR = rotate(inner, lip, a);
  return [poly(rotate(body, lip, a), 'refractory', { stroke: 'edge', w: 1.1 }), poly(inR, 'bg'), melt(settle(inR, polygonArea(inner) * frac).pts)];
}

// ───────────────────────────── shell molding ─────────────────────────────

function shellMoldingScene(p: number): Scene {
  const c = P(200, 166);
  const w = 190;
  const h = 170;
  // φ: 0 = pattern on top (sand at the bottom), 180° = inverted: sand lies on the hot pattern
  const phi = 180 * smooth(ramp(p, 0.1, 0.26)) - 180 * smooth(ramp(p, 0.5, 0.64));
  const cure = ramp(p, 0.2, 0.52);
  const post = ramp(p, 0.5, 0.64);
  const d = 11 * Math.sqrt(cure);
  const yP = c.y - h / 2;
  const prof = [P(c.x - w / 2, yP + 12), P(c.x - 48, yP + 12), P(c.x - 42, yP + 38), P(c.x + 42, yP + 38), P(c.x + 48, yP + 12), P(c.x + w / 2, yP + 12)];
  const cavity = [...prof, P(c.x + w / 2, c.y + h / 2), P(c.x - w / 2, c.y + h / 2)];
  const inner = d > 0.3 ? [...offsetPath(prof, -d).map((q, i, a) => (i === 0 || i === a.length - 1 ? P(prof[i].x, q.y) : q)), P(c.x + w / 2, c.y + h / 2), P(c.x - w / 2, c.y + h / 2)] : cavity;
  const rot = (pts: Pt[]) => rotate(pts, c, phi * DEG);
  const sand0 = polygonArea(cavity) * 0.52;
  const shellA = polygonArea(cavity) - polygonArea(inner);
  const sand = settle(rot(inner), sand0 - shellA);
  const lift = smooth(ramp(p, 0.66, 0.74)) * 34;
  const up = (pts: Pt[]) => pts.map((q) => P(q.x, q.y - lift));
  const shellPoly = [...prof, ...offsetPath(prof, -d).map((q, i, a) => (i === 0 || i === a.length - 1 ? P(prof[i].x, q.y) : q)).reverse()];
  const pattern = [P(c.x - w / 2 - 8, yP - 4), ...[P(c.x - w / 2 - 8, yP + 12), ...prof, P(c.x + w / 2 + 8, yP + 12)], P(c.x + w / 2 + 8, yP - 4)];
  const boxWalls: Shape[] = [
    poly(rot(rect(c.x - w / 2 - 8, yP + 13, 8, h - 13)), 'frame', { stroke: 'edge', w: 1 }),
    poly(rot(rect(c.x + w / 2, yP + 13, 8, h - 13)), 'frame', { stroke: 'edge', w: 1 }),
    poly(rot(rect(c.x - w / 2 - 8, c.y + h / 2, w + 16, 8)), 'frame', { stroke: 'edge', w: 1 }),
  ];
  // assembled shell mould (two shells, flask with steel shot)
  const ax = 560;
  const ay = 176;
  const show = smooth(ramp(p, 0.73, 0.79));
  const fillU = ramp(p, 0.8, 0.9);
  const sol = ramp(p, 0.9, 0.99);
  const cold = ramp(p, 0.97, 1);
  const cav = [P(ax - 4, 92), P(ax - 4, 150), P(ax - 46, 150), P(ax - 46, 206), P(ax + 46, 206), P(ax + 46, 150), P(ax + 6, 150), P(ax + 6, 92)];
  const m = runSection(cav, { x: ax + 1 }, fillU);
  const c1 = casting('shell', () => ({ x0: ax - 92, y0: 92, w: 184, h: 150, metal: [cav], air: [rect(ax - 6, 86, 14, 6)], shrink: 0.04 }));
  const shellOut = [P(ax - 15, 86), P(ax - 15, 138), P(ax - 58, 138), P(ax - 58, 218), P(ax + 58, 218), P(ax + 58, 138), P(ax + 17, 138), P(ax + 17, 86)];
  const shapes: Shape[] = [
    ...boxWalls,
    poly(sand.pts, 'sand', { stroke: 'edge', w: 0.7, at: c, rot: phi }),
    ...(phi > 20 && phi < 160 ? scatter(c.x - 60, sand.level - 26, 120, 22, 14, 3).map((q) => circ(q, 1, 'edge', { op: 0.5 })) : []),
    ...(d > 0.3 ? [poly(up(rot(shellPoly)), 'shell', { stroke: 'edge', w: 1, at: up([c])[0], rot: phi })] : []),
    poly(up(rot(pattern)), 'tool', { stroke: 'edge', w: 1.2, at: up([c])[0], rot: phi }),
    ...(phi > 5 && phi < 175 ? rotArrow(c, 138, p < 0.4 ? -2.4 : -0.8, p < 0.4 ? -0.8 : -2.4) : []),
    group(
      [
        box(ax - 92, 96, 184, 146, 'frame', { stroke: 'edge', w: 1.2 }),
        poly(rect(ax - 84, 100, 168, 134), 'powder', { holes: [shellOut], stroke: 'edge', w: 0.7 }),
        poly(shellOut, 'shell', { holes: [cav], stroke: 'edge', w: 1 }),
        ...heated(c1, sol, cold, [rect(ax - 84, 100, 168, 134)]),
        poly(cav, 'bg', { stroke: 'edge', w: 0.9 }),
        line([P(ax - 58, ay), P(ax - 46, ay)], 'edge', 1.2),
        line([P(ax + 46, ay), P(ax + 58, ay)], 'edge', 1.2),
        ...(sol > 0 ? frozenMetal(c1, sol, { cold }) : poured(cav, m, fillU)),
        ...(fillU > 0 && fillU < 1 ? [stream(ax + 1, 58, m.top(ax + 1) + 1, 8), ...ladle(P(ax + 4, 56), -52 - 8 * fillU, 0.75 - 0.4 * fillU, 0.9)] : []),
        lead(P(ax + 76, 120), P(ax + 104, 84), 'Steel shot', 'start'),
        lead(P(ax - 52, 200), P(ax - 104, 262), 'Two shells clamped', 'middle'),
      ],
      { op: 0.12 + 0.88 * show },
    ),
    lead(up(rot([P(c.x, yP + 22)]))[0], P(c.x + 128, phi < 90 ? (lift > 1 ? 30 : yP - 14) : 296), 'Metal pattern, 175–370 °C', 'middle'),
    ...(d > 2 && phi < 90 ? [lead(P(c.x - 62, yP + 12 + d / 2 - lift), P(46, 62), 'Cured shell', 'middle')] : []),
    txt(c.x, 312, 'Resin-coated sand in the dump box', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Section',
    phase: p < 0.1 ? 'heated pattern clamped on the dump box' : p < 0.26 ? 'box inverted: sand falls on the pattern' : p < 0.5 ? 'resin cures, shell thickens' : p < 0.64 ? 'box turned back: loose sand drops' : p < 0.74 ? 'shell stripped' : p < 0.9 ? 'shells assembled and poured' : 'casting solidifies in the shell',
    stages: [
      ['Clamp', 0.1],
      ['Invert', 0.26],
      ['Cure shell', 0.5],
      ['Turn back', 0.64],
      ['Strip', 0.74],
      ['Assemble, pour', 0.9],
      ['Solidify', 1],
    ],
    hud: [
      ['Shell thickness', d > 0.3 ? `${r3((d / 11) * 8)} mm of 5–10 mm (∝ √t)` : 'none yet'],
      ['Binder', 'thermosetting phenolic resin, 2.5–4 %'],
      ['Reused', `${Math.round((1 - shellA / sand0) * 100)} % of the sand returns to the box`],
      ['Result', post >= 1 ? 'close tolerance, smooth surface' : 'shell follows the pattern contour'],
    ],
    probe: { material: [{ pts: sand.pts, kind: 'plane' }, { pts: shellPoly, kind: 'plane' }], rigid: { box: w } },
  };
}

// ───────────────────────────── ceramic mould ─────────────────────────────

function ceramicMoldScene(p: number): Scene {
  const x0 = 60;
  const w = 220;
  const yB = 236;
  const pat = [P(x0 + 12, yB), P(x0 + 58, yB), P(x0 + 64, yB - 44), P(x0 + 92, yB - 44), P(x0 + 98, yB - 78), P(x0 + 122, yB - 78), P(x0 + 128, yB - 44), P(x0 + 156, yB - 44), P(x0 + 162, yB), P(x0 + w - 12, yB)];
  const region = [P(x0 + 12, 112), ...pat, P(x0 + w - 12, 112)];
  const pour = ramp(p, 0, 0.26);
  const strip = smooth(ramp(p, 0.38, 0.5)) * 46;
  const fire = ramp(p, 0.5, 0.66);
  const slurry = settle(region, polygonArea(region) * 0.96);
  const run = runSection(region, { x: 214, v: 520, T: 1.3 }, 0.96 * pour);
  const gel = ramp(p, 0.26, 0.38);
  const dy = (pts: Pt[]) => pts.map((q) => P(q.x, q.y - strip));
  const ax = 560;
  const ay = 170;
  const show = smooth(ramp(p, 0.66, 0.74));
  const fillU = ramp(p, 0.75, 0.88);
  const sol = ramp(p, 0.88, 0.99);
  const cold = ramp(p, 0.97, 1);
  const cav = [P(ax - 6, 78), P(ax - 6, 112), P(ax - 14, 118), P(ax - 14, 126), P(ax - 20, 130), P(ax - 20, ay), P(ax - 62, ay), P(ax - 62, ay + 34), P(ax + 62, ay + 34), P(ax + 62, ay), P(ax + 20, ay), P(ax + 20, 130), P(ax + 14, 126), P(ax + 14, 118), P(ax + 6, 112), P(ax + 6, 78)];
  const m = runSection(cav, { x: ax }, fillU);
  const c1 = casting('ceramic', () => ({ x0: ax - 96, y0: 78, w: 192, h: 160, metal: [cav], air: [rect(ax - 96, 78, 80, 14), rect(ax + 16, 78, 80, 14)], shrink: 0.02 }));
  const shapes: Shape[] = [
    poly([P(x0 - 6, yB + 18), P(x0 - 6, yB), ...pat, P(x0 + w + 6, yB), P(x0 + w + 6, yB + 18)], 'tool', { stroke: 'edge', w: 1.2 }),
    poly(dy(rect(x0, 96, 12, yB - 96)), 'die', { stroke: 'edge', w: 1 }),
    poly(dy(rect(x0 + w - 12, 96, 12, yB - 96)), 'die2', { stroke: 'edge', w: 1 }),
    ...(pour < 1 ? [...run.metal.map((q) => poly(q, 'slurry', { stroke: 'edge', w: 0.8 })), ...run.drops.map((q) => circ(P(q.x, q.y), q.r, 'slurry'))] : [poly(dy(slurry.pts), gel > 0.02 ? 'ceramic' : 'slurry', { stroke: 'edge', w: 0.8 })]),
    ...(gel > 0 && gel < 1 ? [poly(dy(slurry.pts), 'slurry', { op: 1 - gel })] : []),
    ...(fire > 0 && fire < 1 ? [poly(dy(slurry.pts), 'heat', { op: 0.32 * Math.sin(Math.PI * fire) }), ...[0, 1, 2, 3, 4].map((i) => {
      const x = x0 + 34 + i * 38;
      const f = 12 + 8 * hash(i + Math.floor(fire * 14));
      return poly([P(x - 5, 112 - strip), P(x, 112 - strip - f), P(x + 5, 112 - strip)], '#e08a34', { op: 0.7 });
    })] : []),
    ...(pour > 0 && pour < 1 ? [poly([P(212, 66), P(217, 66), P(216, run.top(214) + 1), P(213, run.top(214) + 1)], 'slurry')] : []),
    ...(p < 0.32 ? [poly(rotate([P(214, 64), P(220, 100), P(264, 100), P(270, 64)], P(214, 64), (-48 - 20 * pour) * DEG).map((q) => P(q.x + 150 * smooth(ramp(p, 0.26, 0.32)), q.y - 160 * smooth(ramp(p, 0.26, 0.32)))), 'steel', { stroke: 'edge' })] : []),
    lead(P(x0 + 110, yB - 30), P(x0 + 110, 290), 'Pattern and plate', 'middle'),
    ...(pour >= 1 ? [lead(P(x0 + 34, yB - 40 - strip), P(x0 + 14, 40), 'Zircon / silica slurry + gelling agent', 'start')] : []),
    group(
      [
        box(ax - 96, 92, 192, ay - 92, 'ceramic', { stroke: 'edge', w: 1.1 }),
        box(ax - 96, ay, 192, 68, 'ceramic', { stroke: 'edge', w: 1.1 }),
        ...heated(c1, sol, cold, [rect(ax - 96, 92, 192, 146)]),
        poly([P(ax - 18, 70), P(ax - 6, 92), P(ax + 6, 92), P(ax + 18, 70)], 'ceramic', { stroke: 'edge' }),
        poly(cav, 'bg', { stroke: 'edge', w: 0.7 }),
        box(ax - 106, 92, 10, 146, 'die', { stroke: 'edge' }),
        box(ax + 96, 92, 10, 146, 'die2', { stroke: 'edge' }),
        ...(sol > 0 ? frozenMetal(c1, sol, { cold }) : poured(cav, m, fillU)),
        ...(fillU > 0 && fillU < 1 ? [stream(ax, 48, m.top(ax) + 1, 8), ...ladle(P(ax + 3, 46), -54 - 8 * fillU, 0.7 - 0.35 * fillU, 0.85)] : []),
        lead(P(ax + 70, ay), P(ax + 112, ay - 44), 'Parting line', 'start'),
        txt(ax, 262, 'Fired halves assembled', 'middle', 'note'),
      ],
      { op: 0.12 + 0.88 * show },
    ),
  ];
  return {
    shapes,
    view: 'Section',
    phase: p < 0.26 ? 'slurry poured over the pattern' : p < 0.38 ? 'slurry gels to a rubbery solid' : p < 0.5 ? 'mould stripped from the pattern' : p < 0.66 ? 'volatiles burned off, mould fired' : p < 0.88 ? 'halves assembled and poured' : 'casting solidifies',
    stages: [
      ['Pour slurry', 0.26],
      ['Gel', 0.38],
      ['Strip', 0.5],
      ['Burn off, fire', 0.66],
      ['Assemble', 0.75],
      ['Cast', 0.88],
      ['Solidify', 1],
    ],
    hud: [
      ['Mould material', 'zircon, alumina or fused silica with a ceramic binder'],
      ['Firing', fire > 0 && fire < 1 ? `heating, ${Math.round(150 + 850 * fire)} °C` : '≈ 1000 °C'],
      ['Alloys', 'steels, stainless and tool steels, superalloys'],
    ],
    probe: { rigid: { flask: w } },
  };
}

// ───────────────────────────── plaster mould ─────────────────────────────

function plasterMoldScene(p: number): Scene {
  const x = 270;
  const bake = ramp(p, 0, 0.22);
  const u = ramp(p, 0.26, 0.62); // pouring, then the metal comes to rest
  const pour = u / plasterFlow.filled;
  const sol = ramp(p, 0.62, 0.96);
  const cold = ramp(p, 0.94, 1);
  const FULL = 82; // level of the metal in sprue and riser
  const cav = [P(176, 58), P(176, 224), P(214, 224), P(214, 214), P(226, 214), P(226, 130), P(242, 130), P(242, 196), P(346, 196), P(346, 130), P(362, 130), P(362, 214), P(374, 214), P(374, 224), P(392, 224), P(392, 76), P(404, 76), P(404, 236), P(164, 236), P(164, 58)];
  const part = [P(226, 130), P(242, 130), P(242, 196), P(346, 196), P(346, 130), P(362, 130), P(362, 214), P(226, 214)];
  const c = casting('plaster', () => ({ x0: 110, y0: 60, w: 350, h: 202, metal: [clipBelow(cav, FULL)], air: [rect(110, 60, 350, 16), rect(164, 60, 12, 22), rect(392, 60, 12, 22)], shrink: 0.03 }));
  const cooled = c.f.solid(sol, part);
  const mould = [rect(110, 76, 350, 186)];
  const shapes: Shape[] = [
    box(110, 76, 350, 70, 'plaster', { stroke: 'edge', w: 1.1 }),
    box(110, 146, 350, 116, 'plaster', { stroke: 'edge', w: 1.1 }),
    ...heated(c, sol, cold, mould),
    ...(bake < 1 ? scatter(118, 82, 334, 172, 30, 1).map((q, i) => circ(P(q.x, q.y - 20 * mod(bake * 2 + hash(i), 1)), 1.5, 'fluid', { op: 0.9 * (1 - bake) })) : []),
    poly([P(150, 58), P(164, 78), P(176, 78), P(190, 58)], 'plaster', { stroke: 'edge' }),
    poly(cav, 'bg', { stroke: 'edge', w: 0.9 }),
    poly([P(154, 58), P(164.6, 74), P(175.4, 74), P(186, 58)], 'bg'),
    ...(sol > 0 ? frozenMetal(c, sol, { cold }) : liquid(plasterFlow, u, [cav], LIQUID)),
    ...(pour > 0 && pour < 1 ? [stream(170, 34, 60, 9), ...ladle(P(174, 32), -52 - 10 * pour, 0.75 - 0.45 * pour, 0.8)] : []),
    lead(P(122, 160), P(98, 92), 'Gypsum plaster', 'end'),
    lead(P(398, 96), P(440, 52), 'Open riser / vent', 'middle'),
    lead(P(294, 205), P(x + 24, 290), 'Thin-wall part', 'middle'),
    dim(P(242, 196), P(242, 214), 18, 't'),
  ];
  // cooling comparison: solid layer ∝ √t with a low heat-diffusivity mould
  const gx = 530;
  const gy = 238;
  const gW = 190;
  const gH = 128;
  const curve = (k: number) => Array.from({ length: 31 }, (_, i) => P(gx + (gW * i) / 30, gy - gH * Math.min(1, k * Math.sqrt(i / 30))));
  shapes.push(
    line([P(gx, gy - gH - 10), P(gx, gy), P(gx + gW + 8, gy)], 'ink', 1),
    line(curve(2.1), 'muted', 1.2, { dash: '5 3' }),
    line(curve(1.45), 'muted', 1.2, { dash: '2 3' }),
    line(curve(1), 'velocity', 1.8),
    circ(P(gx + gW * cooled ** 2, gy - gH * cooled), 3.6, 'force'),
    txt(gx + 80, gy - gH - 6, 'metal mould', 'middle', 'note'),
    txt(gx + 104, gy - gH + 22, 'sand', 'middle', 'note'),
    txt(gx + gW - 22, gy - gH + 38, 'plaster', 'middle', 'note'),
    txt(gx + gW / 2, gy + 16, 'time t', 'middle', 'note'),
    txt(gx + 2, gy - gH - 18, 'solid fraction', 'start', 'note'),
  );
  return {
    shapes,
    view: 'Section',
    phase: p < 0.26 ? 'mould baked to drive off moisture' : p < 0.62 ? 'metal runs into the mould' : cooled < 0.98 ? 'slow, uniform solidification' : 'part solid',
    stages: [
      ['Bake 120–260 °C', 0.26],
      ['Pour', 0.62],
      ['Solidify', 1],
    ],
    hud: [
      ['Mould moisture', bake < 1 ? `${Math.round(100 * (1 - bake))} %` : 'dry'],
      ['Part solid', `${Math.round(cooled * 100)} %`],
      ['Mould conductivity', 'low: long flow length, thin walls, uniform grain'],
      ['Limit', 'nonferrous only, plaster breaks down above ≈ 1200 °C'],
    ],
    probe: { rigid: { wall: 16 } },
  };
}

// ───────────────────────────── lost foam ─────────────────────────────

function lostFoamScene(p: number): Scene {
  const x0 = 150;
  const x1 = 610;
  const yB = 286;
  const lower = (1 - smooth(ramp(p, 0, 0.12))) * 70;
  const sandU = ramp(p, 0.12, 0.34);
  const fillU = ramp(p, 0.42, 0.82);
  const sol = ramp(p, 0.82, 0.98);
  const cold = ramp(p, 0.96, 1);
  const yTop = 92;
  // foam cluster: sprue, runner, two gates and a block with two bores
  const cl = [P(236, 64), P(236, 244), P(300, 244), P(300, 226), P(290, 226), P(290, 128), P(500, 128), P(500, 226), P(470, 226), P(470, 244), P(486, 244), P(486, 258), P(220, 258), P(220, 64)];
  const inGate = [P(330, 226), P(330, 244), P(440, 244), P(440, 226)];
  const bores = [rect(322, 128, 44, 74), rect(424, 128, 44, 74)];
  const c1 = casting('foam', () => ({ x0: 170, y0: 64, w: 380, h: 222, d: 3, metal: [cl], cores: [inGate, ...bores], air: [rect(170, 64, 380, 28)], shrink: 0.03 }));
  const mvy = (pts: Pt[]) => pts.map((q) => P(q.x, q.y - lower));
  // fill: sprue first (down), then runner, then the block from the bottom upwards
  const sprueU = clamp(fillU / 0.16, 0, 1);
  const runU = clamp((fillU - 0.16) / 0.12, 0, 1);
  const blockU = clamp((fillU - 0.28) / 0.72, 0, 1);
  const level = lerp(258, 128, blockU);
  const runX = lerp(236, 486, runU);
  const metal: Shape[] = [];
  const run1 = (q: Pt[]) => poly(q, LIQUID);
  // the front eats into the foam as a dome
  const down = lerp(64, 258, sprueU);
  const dome = (n: number, f: (v: number) => Pt) => Array.from({ length: n + 1 }, (_, i) => f(-1 + (2 * i) / n));
  if (sprueU > 0) metal.push(run1([P(220, 64), P(236.4, 64), ...dome(10, (v) => P(228 - 8.4 * v, down - (sprueU < 1 ? 9 * v * v : 0)))]));
  if (runU > 0) metal.push(run1([P(230, 243.8), ...dome(10, (v) => P(runX - (runU < 1 ? 12 * v * v : 0), 251 + 7 * v)), P(230, 258)]));
  const block = [P(290, 226), P(290, 128), P(500, 128), P(500, 226)];
  const gates = [rect(300, 225, 30, 20), rect(440, 225, 30, 20)];
  // the metal eats its way into the foam from the two gates: the front is a dome above each of them
  const bulge = 34 * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, blockU * 1.02))));
  const front = (off: number): Pt[] => Array.from({ length: 43 }, (_, i) => {
    const x = 290 + 5 * i;
    const dome = Math.max(...[315, 455].map((g) => Math.exp(-(((x - g) / 42) ** 2))));
    return P(x, clamp(level - bulge * (dome - 0.55) + 1.5 * Math.sin(x * 0.31 + blockU * 40) * Math.min(1, bulge / 8) - off, 128, 226));
  });
  const metalTop = (pts: Pt[], lv: number) => clipBelow(pts, lv);
  if (runU >= 1) {
    for (const g of gates) metal.push(run1(metalTop(g, lerp(244, 226, clamp(blockU / 0.03, 0, 1))).map((q) => P(q.x, Math.max(q.y, blockU > 0.03 ? 225 : 226)))));
    if (blockU > 0) metal.push(clipTo(block, [poly([...front(0), P(500, 226), P(290, 226)], LIQUID)]), line(front(0), '#b4601c', 0.8));
  }
  const gap = blockU > 0 && blockU < 1 ? 7 : 0;
  const foamBlock = blockU < 1 && level > 130 ? [P(500, 128), P(290, 128), ...(blockU > 0 ? front(gap) : [P(290, 226), P(500, 226)])] : [];
  const gas: Shape[] = [];
  if (fillU > 0 && fillU < 1)
    for (let i = 0; i < 26; i++) {
      const u = mod(fillU * 5 + hash(i), 1);
      const left = i % 2 === 0;
      const yy = (blockU > 0 ? Math.min(224, level) : 240) - 4 + 10 * (hash(i, 2) - 0.5);
      gas.push(circ(P((left ? 290 : 500) + (left ? -1 : 1) * u * 64, yy - u * 34), 1.5 + u, 'gas', { op: 0.75 * (1 - u) }));
    }
  const sandTop = lerp(yB - 8, yTop, sandU);
  const shapes: Shape[] = [
    box(x0 - 10, 70, 10, yB - 60, 'frame', { stroke: 'edge' }),
    box(x1, 70, 10, yB - 60, 'frame', { stroke: 'edge' }),
    box(x0 - 10, yB, x1 - x0 + 20, 12, 'frame', { stroke: 'edge' }),
    poly(rect(x0, sandTop, x1 - x0, yB - sandTop), 'sand', { at: P(x0, yB) }),
    poly(mvy(cl), 'foam', { holes: [mvy(inGate)], stroke: 'edge', w: 0.9 }),
    ...(sandU > 0 ? [clipTo(rect(x0, sandTop, x1 - x0, yB - sandTop), [poly(inGate, 'sand', { at: P(x0, yB) }), ...bores.map((b) => poly(b, 'sand', { at: P(x0, yB), stroke: 'edge', w: 0.9 }))])] : []),
  ];
  if (sandU <= 0) shapes.push(...bores.map((b) => poly(mvy(b), 'bg', { stroke: 'edge', w: 0.9 })));
  if (fillU > 0) {
    if (runU >= 1) shapes.push(poly(block, 'bg', { holes: bores }));
    if (foamBlock.length && runU >= 1) shapes.push(poly(foamBlock, 'foam', { stroke: 'edge', w: 0.8 }));
    if (sol > 0) shapes.push(...heated(c1, sol, cold, [rect(x0, yTop, x1 - x0, yB - yTop)]));
    shapes.push(...(sol > 0 ? frozenMetal(c1, sol, { cold }) : metal), ...(sol > 0 ? [poly(inGate, 'sand', { at: P(x0, yB) })] : []), ...bores.map((b) => poly(b, 'sand', { at: P(x0, yB), stroke: 'edge', w: 0.9 })), poly(cl, 'none', { holes: [inGate], stroke: 'edge', w: 1 }));
    shapes.push(...gas);
  }
  shapes.push(poly([P(206, 46), P(218, 64), P(238, 64), P(250, 46)], 'ceramic', { stroke: 'edge' }));
  if (fillU > 0 && fillU < 1) shapes.push(stream(228, 34, 60, 9), ...ladle(P(231, 32), -50 - 12 * fillU, 0.85 - 0.5 * fillU, 0.9));
  if (sandU > 0 && sandU < 1) {
    for (let i = 0; i < 46; i++) shapes.push(circ(P(x0 + 10 + hash(i) * (x1 - x0 - 20), lerp(56, sandTop, mod(sandU * 9 + hash(i, 3), 1))), 1.1, 'glue', { op: 0.8 }));
    shapes.push(vec(P(x0 - 40, 200), P(x0 - 40, 176), 'velocity', undefined), { k: 'vec', a: P(x1 + 36, 176), b: P(x1 + 36, 206), both: true, stroke: 'velocity' }, txt(x1 + 46, 194, 'vibration', 'start', 'note'));
  }
  shapes.push(
    lead(P(300, 150 - lower), P(86, 112), 'Coated EPS pattern', 'middle'),
    lead(P(560, 240), P(676, 264), 'Unbonded dry sand', 'middle'),
  );
  if (gap) shapes.push(lead(P(396, front(3)[21].y), P(560, 44), 'Vapour gap: foam decomposes ahead of the metal', 'middle'));
  return {
    shapes,
    view: 'Section',
    phase: p < 0.12 ? 'foam cluster lowered into the flask' : p < 0.42 ? 'dry sand compacted by vibration' : fillU < 1 ? 'metal replaces the foam' : 'casting solidifies',
    stages: [
      ['Place pattern', 0.12],
      ['Fill and vibrate sand', 0.42],
      ['Pour: foam evaporates', 0.82],
      ['Solidify', 1],
    ],
    hud: [
      ['Cavity filled', `${Math.round(fillU * 100)} %`],
      ['Fill rate limited by', 'foam decomposition and gas escape through the coating'],
      ['Parting line / cores / draft', 'none needed'],
    ],
    probe: { front: fillU * 100 },
  };
}

// ───────────────────────────── vertical flaskless (Disamatic) ─────────────────────────────

function verticalFlasklessScene(p: number): Scene {
  const cyc = 3;
  const q = Math.min(cyc - 1e-6, p * cyc);
  const k = Math.floor(q);
  const u = q - k;
  const T = 74; // cake thickness after the squeeze
  const open = 102;
  const xS = 330; // closed position of the swing plate
  const top = 96;
  const bot = 232;
  const shot = ramp(u, 0.02, 0.24);
  const squeeze = smooth(ramp(u, 0.26, 0.42));
  const swing = smooth(ramp(u, 0.46, 0.56)) * (1 - smooth(ramp(u, 0.9, 1)));
  const push = smooth(ramp(u, 0.56, 0.76));
  const back = smooth(ramp(u, 0.78, 0.92));
  const xLine = 488; // face of the mould string: the plate swings up in front of it
  const travel = xLine - xS;
  const xRam = xS - open + squeeze * (open - T) + push * (travel + 0) - back * (open - T + travel);
  const strip = push * T;
  const face = (x: number, s: number): Pt[] => [P(x, top), P(x, 132), P(x + s * 13, 138), P(x + s * 13, 176), P(x + s * 5, 180), P(x + s * 5, 196), P(x, 200), P(x, bot)];
  const cake = (xl: number, seed: number): Shape => poly([...face(xl, 1), ...face(xl + T, -1).reverse()], 'sand', { stroke: 'edge', w: 1, at: P(xl, top + seed) });
  const shapes: Shape[] = [];
  // mould string: cavities between neighbouring cakes; position index increases to the right
  const half = [P(5.5, 80), P(5.5, top), P(4, 132), P(13, 138), P(13, 176), P(5, 180), P(5, 196), P(0, 200)];
  const hole = clipBelow([...half, ...half.slice(0, -1).reverse().map((v) => P(-v.x, v.y))], top);
  const poured = clipBelow(hole, 108);
  const c = casting('flaskless', () => ({ x0: -37, y0: top, w: 74, h: bot - top, d: 2, metal: [poured], air: [rect(-6, top, 12, 12)], shrink: 0.04 }));
  for (let i = push >= 1 ? -1 : 0; i < 5; i++) {
    const xl = xLine + i * T + strip;
    if (xl > VW + 10) continue;
    shapes.push(cake(xl, 0));
    if (i < 0 || (i === 0 && push < 0.98)) continue; // the last cake waits for its other half
    const here = { tf: `translate(${xl} 0)` };
    // the string stands still while the second mould is poured; behind it the castings freeze as they are pushed along
    const t = i - 1 + u;
    const run = ramp(t, 0.04, 0.44);
    const solid = ramp(t, 0.44, 3.2);
    shapes.push(group([...(solid > 0 ? heated(c, solid, 0, [rect(-37, top, 74, bot - top)]) : []), poly(hole, 'bg', { stroke: 'edge', w: 0.8 }), ...(solid > 0 ? frozenMetal(c, solid, { grains: false }) : liquid(flasklessFlow, run, [hole], LIQUID))], here));
  }
  shapes.push(
    box(170, bot, 590, 14, 'steel', { stroke: 'edge' }),
    box(xS - open - 60, top - 14, open + 56, 14, 'die', { stroke: 'edge' }),
    // hopper & shot head
    poly([P(xS - open + 6, top - 14), P(xS - open + 6, 40), P(xS - open - 14, 14), P(xS + 14, 14), P(xS - 12, 40), P(xS - 12, top - 14)], 'sand', { stroke: 'edge', w: 1.1 }),
  );
  if (u < 0.56) {
    const xl = xRam;
    const xr = xS;
    const cakeNow = [...face(xl, 1), ...face(xr, -1).reverse()];
    if (shot >= 1) shapes.push(poly(cakeNow, 'sand', { stroke: 'edge', w: 1 }));
    else {
      shapes.push(poly(settle(cakeNow, polygonArea(cakeNow) * shot).pts, 'sand', { stroke: 'edge', w: 0.8 }));
      for (let i = 0; i < 30; i++) shapes.push(circ(P(lerp(xl + 22, xr - 22, hash(i)), lerp(top, bot - 20, mod(shot * 5 + hash(i, 2), 1))), 1.1, 'glue'));
    }
  } else if (push < 1) shapes.push(cake(xRam, 0));
  // ram with the first pattern plate
  shapes.push(
    poly([...face(xRam, 1), P(xRam - 14, bot), P(xRam - 14, top)], 'tool', { stroke: 'edge', w: 1.1 }),
    box(70, 150, xRam - 84, 32, 'steel', { cyl: 'x', stroke: 'edge' }),
    box(14, 138, 78, 56, 'frame', { cyl: 'x', stroke: 'edge', w: 1.1 }),
  );
  // swing plate pivots up about its top edge
  const a = -90 * swing * DEG;
  const up = 22 * smooth(Math.min(1, swing * 2)); // the plate is lifted clear of the string while it swings
  const piv = P(xS + 16, top - 4 - up);
  const plate = [...face(xS, -1), P(xS + 12, bot), P(xS + 12, top)].map((v) => P(v.x, v.y - up));
  shapes.push(poly(rotate(plate, piv, a), 'tool2', { stroke: 'edge', w: 1.1, at: piv, rot: -90 * swing }), circ(piv, 4.5, 'steel', { stroke: 'edge' }));
  const pour = ramp(u, 0.04, 0.44) / flasklessFlow.filled;
  if (pour > 0 && pour < 1) shapes.push(stream(xLine + T, 62, top + 2, 7), ...ladle(P(xLine + T + 3, 60), -50 - 8 * pour, 0.7 - 0.3 * pour, 0.9));
  shapes.push(
    lead(P(xRam - 7, 220), P(150, 286), 'Ram with pattern plate', 'middle'),
    swing < 0.5 ? lead(rotate([P(xS + 8, bot - 12 - up)], piv, a)[0], P(346, 286), 'Swinging pattern plate', 'middle') : lead(rotate([P(xS + 8, bot - 30 - up)], piv, a)[0], P(424, 42), 'Swinging pattern plate', 'middle'),
    lead(P(xLine + 1.5 * T + strip, bot - 14), P(590, 286), 'Mould string: each cake carries two half cavities', 'middle'),
  );
  if (squeeze > 0 && squeeze < 1) shapes.push(vec(P(xRam - 74, 128), P(xRam - 34, 128), 'force', 'squeeze'));
  if (push > 0 && push < 1) shapes.push(vec(P(620, 76), P(670, 76), 'velocity', 'index'));
  return {
    shapes,
    view: 'Vertical section',
    phase: u < 0.25 ? 'sand shot into the chamber' : u < 0.44 ? 'ram squeezes the cake' : u < 0.56 ? 'swing plate opens' : u < 0.78 ? 'cake pushed onto the mould string' : 'ram returns, chamber closes',
    stages: Array.from({ length: cyc }, (_, i) => [`Mould ${i + 1}`, (i + 1) / cyc] as [string, number]),
    hud: [
      ['Squeeze', `${Math.round((1 - (open - (open - T) * squeeze) / open) * 100)} % compaction`],
      ['Index per cycle', 'one cake thickness'],
      ['Rate', 'up to several hundred moulds per hour, no flasks'],
    ],
    probe: { rigid: { cake: T } },
  };
}

// ───────────────────────────── low-pressure casting ─────────────────────────────

function lowPressureScene(p: number): Scene {
  const cx = 330;
  const rise = ramp(p, 0.04, 0.14); // metal climbs the stalk
  const run = ramp(p, 0.14, 0.46); // and runs into the mould
  const pres = 0.55 * rise + 0.45 * run;
  const release = ramp(p, 0.82, 0.93);
  const sol = ramp(p, 0.46, 0.82);
  const cold = ramp(p, 0.84, 0.94);
  const open = smooth(ramp(p, 0.93, 1)) * 30;
  const yP = 196; // pot cover
  const tube = 12;
  // wheel cavity (hub, web, rim), gated at the hub
  const half = [P(0, 86), P(26, 86), P(26, 100), P(86, 108), P(86, 78), P(116, 78), P(116, 148), P(100, 148), P(94, 124), P(26, 120), P(20, 140), P(tube, 140), P(tube, 150)];
  const at = (s: 1 | -1) => (q: Pt) => P(cx + s * q.x, q.y);
  const cav = [...half.map(at(1)), ...half.map(at(-1)).reverse()];
  const feed = [...half, P(tube, 166), P(0, 166)];
  const stalk = rect(cx - tube, 150, 2 * tube, 112);
  const potIn = [P(cx - 130, yP + 14), P(cx - 118, 292), P(cx + 118, 292), P(cx + 130, yP + 14)];
  const tubeOut = [P(cx - tube - 7, 150), P(cx - tube - 7, 262), P(cx + tube + 7, 262), P(cx + tube + 7, 150)];
  const lvl0 = 222;
  const front = run > 0 ? (topOf(liquidAt(wheelFlow, run)) ?? 166) : lerp(lvl0, 166, rise);
  const used = polygonArea(cav) * run + 2 * tube * Math.max(0, lvl0 - Math.max(150, lerp(lvl0, 150, rise)));
  const lvlPot = lvl0 + ((used - release * 2 * tube * (lvl0 - 150)) / polygonArea(cav)) * 22;
  const stalkTop = release > 0 ? lerp(150, lvlPot, release) : run > 0 ? 150 : front;
  // the mould cools the rim, the metal in the stalk stays hot: the wheel freezes towards the gate
  const wheel = [...cav.slice(0, half.length), P(cx + tube, 190), P(cx - tube, 190), ...cav.slice(half.length)];
  const c = casting('wheel', () => ({
    x0: cx - 150, y0: 44, w: 300, h: 146, metal: [wheel],
    chills: [rect(cx - 150, 44, 84, 146), rect(cx + 66, 44, 84, 146)],
    start: (x, y) => (y > 150 ? 1.5 : 1.12 - 0.12 * Math.min(1, Math.abs(x - cx) / 80)),
  }));
  const frozen = c.f.solid(sol, cav);
  const gas = 'rgb(127 168 189 / 0.25)' as const;
  const shapes: Shape[] = [
    poly([P(cx - 148, yP), P(cx - 134, 306), P(cx + 134, 306), P(cx + 148, yP)], 'refractory', { stroke: 'edge', w: 1.2 }),
    poly(potIn, 'bg', { stroke: 'edge', w: 0.8 }),
    poly(potIn, gas, { op: 0.3 + 0.7 * pres * (1 - release) }),
    poly(clipBelow(potIn, lvlPot), LIQUID, { stroke: '#b4601c', w: 0.8 }),
    box(cx - 156, yP, 312, 14, 'die', { stroke: 'edge', w: 1.1 }),
    poly(tubeOut, 'ceramic', { stroke: 'edge' }),
    poly(stalk, 'bg'),
    // graphite mould halves
    poly([P(cx - 150, 112), P(cx - 150, 190), P(cx - tube, 190), P(cx - tube, 150), P(cx + tube, 150), P(cx + tube, 190), P(cx + 150, 190), P(cx + 150, 112)], 'graphite', { stroke: 'edge', w: 1.1 }),
    poly([P(cx - 150, 112), P(cx - 150, 44), P(cx + 150, 44), P(cx + 150, 112)].map((q) => P(q.x, q.y - open)), 'graphite', { stroke: 'edge', w: 1.1 }),
    poly(cav, 'bg', { stroke: 'edge', w: 0.7 }),
    ...(open > 0 ? [clipTo(rect(cx - 150, 40 - open, 300, 72), [poly(cav.map((q) => P(q.x, q.y - open)), 'bg', { stroke: 'edge', w: 1.8 })])] : []),
    poly(rect(cx - tube, stalkTop, 2 * tube, 262 - stalkTop), LIQUID, { stroke: '#b4601c', w: 0.8 }),
    ...(sol > 0 ? [clipTo(cav, frozenMetal(c, sol, { cold }))] : ([1, -1] as const).flatMap((s) => liquid(wheelFlow, run, [feed.map(at(s))], LIQUID, { map: at(s) }))),
    poly(cav, 'none', { stroke: 'edge', w: 0.9 }),
    axis(P(cx, 24), P(cx, 312)),
    // gas line & gauge
    line([P(cx + 152, 240), P(cx + 196, 240)], 'edge', 5),
    line([P(cx + 152, 240), P(cx + 196, 240)], 'gas', 2.6),
    ...(pres > 0 && pres < 1 ? flow([P(cx + 212, 240), P(cx + 130, 240)], p * 400, { stroke: 'velocity', gap: 18 }) : []),
  ];
  const gx = 610;
  const gy = 130;
  const pNow = (release > 0 ? 1 - release : pres) * 0.1;
  const ga = lerp(-225, 45, pNow / 0.12) * DEG;
  shapes.push(
    circ(P(gx, gy), 44, 'frame', { stroke: 'edge', w: 1.4 }),
    ...Array.from({ length: 7 }, (_, i) => {
      const a = lerp(-225, 45, i / 6) * DEG;
      return line([P(gx + 36 * Math.cos(a), gy + 36 * Math.sin(a)), P(gx + 41 * Math.cos(a), gy + 41 * Math.sin(a))], 'ink', 1);
    }),
    line([P(gx, gy), P(gx + 33 * Math.cos(ga), gy + 33 * Math.sin(ga))], 'force', 1.8),
    circ(P(gx, gy), 3, 'ink'),
    txt(gx, gy + 26, 'MPa', 'middle', 'note'),
    txt(gx, gy + 62, `p = ${r3(pNow)} MPa`, 'middle'),
    txt(gx, 240, 'dry air / inert gas', 'middle', 'note'),
    ...(front < lvl0 - 8 && release === 0 ? [dim(P(cx - 160, lvlPot), P(cx - 160, Math.max(front, 78)), 22, 'h = Δp / ρg')] : []),
    lead(P(cx + 130, 70 - open), P(cx + 172, 46), 'Graphite mould', 'start'),
    lead(P(cx - tube - 3, 236), P(96, 290), 'Refractory stalk', 'middle'),
  );
  return {
    shapes,
    view: 'Axial section',
    phase: pres < 1 ? 'gas pressure lifts clean metal from below the surface' : release === 0 ? 'pressure held while the wheel freezes towards the gate' : release < 1 ? 'pressure released: stalk drains back' : 'mould opens',
    stages: [
      ['Pressurise, fill', 0.46],
      ['Hold: freeze rim → hub', 0.82],
      ['Release', 0.93],
      ['Open', 1],
    ],
    hud: [
      ['Metal head', 'h = Δp/(ρg), 0.1 MPa lifts steel ≈ 1.4 m'],
      ['Solid fraction', `${Math.round(frozen * 100)} %`],
      ['Yield', 'high: no riser, gate metal returns to the pot'],
    ],
    probe: { rigid: { stalk: 2 * tube } },
  };
}

// ───────────────────────────── semicentrifugal ─────────────────────────────

function semicentrifugalScene(p: number): Scene {
  const cx = 300;
  const turns = p * 7;
  const fill = ramp(p, 0.08, 0.6);
  const pour = fill / rotorFlow.filled;
  const sol = ramp(p, 0.6, 0.97);
  const cold = ramp(p, 0.95, 1);
  // right half cavity (r, z): hub, spoke/web, rim
  const half = [P(16, 96), P(52, 96), P(52, 148), P(150, 148), P(150, 112), P(186, 112), P(186, 212), P(150, 212), P(150, 176), P(52, 176), P(52, 226), P(16, 226)];
  const R = (pts: Pt[]) => pts.map((q) => P(cx + q.x, q.y));
  const L = (pts: Pt[]) => pts.map((q) => P(cx - q.x, q.y));
  const at = (s: 1 | -1) => (q: Pt) => P(cx + s * q.x, q.y);
  const bore = [P(0, 66), P(16, 66), ...half.slice(0, 11), P(0, 226)];
  // surface of the metal in the hub at the end of the pour: a paraboloid
  const top = [P(0, 117.8), P(9, 117), P(17, 116.2), P(26, 112.6), P(31, 109), P(33.6, 103), P(36.4, 96)];
  const metal = [...top, ...half.slice(1, 11), P(0, 226)];
  const c = casting('rotor', () => ({ x0: cx - 214, y0: 66, w: 428, h: 184, d: 3, metal: [[...R(metal), ...L(metal).reverse()]], chills: [rect(cx - 214, 66, 162, 184), rect(cx + 52, 66, 162, 184)], air: [[P(cx - 16, 66), P(cx + 16, 66), P(cx + 16, 96), ...R(top).reverse(), ...L(top), P(cx - 16, 96)]] }));
  const frozen = c.f.solid(sol);
  const floor = Math.max(73, ...liquidAt(rotorFlow, fill).flatMap((l) => l.filter((q) => q.x < 5).map((q) => q.y))); // foot of the stream
  const mould = (s: 1 | -1) => {
    const m = (x: number) => cx + s * x;
    return poly([[16, 66], [214, 66], [214, 250], [0, 250], [0, 226], [52, 226], [52, 176], [150, 176], [150, 212], [186, 212], [186, 112], [150, 112], [150, 148], [52, 148], [52, 96], [16, 96]].map(([x, y]) => P(m(x), y)), s > 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.2 });
  };
  const shapes: Shape[] = [
    mould(1),
    mould(-1),
    ...(sol > 0 ? frozenMetal(c, sol, { cold }) : ([1, -1] as const).flatMap((s) => liquid(rotorFlow, fill, [bore.map(at(s))], LIQUID, { map: at(s) }))),
    ...(pour > 0 && pour < 1 ? [stream(cx, 26, 72, 13), box(cx - 2.6, 71, 5.2, Math.max(0, floor - 73), LIQUID)] : []),
    // table & spindle
    box(cx - 226, 250, 452, 13, 'steel', { stroke: 'edge' }),
    box(cx - 22, 263, 44, 60, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx, 10), P(cx, 318)),
    // bolts passing in front show the rotation
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => {
      const a = turns * TAU + (i * TAU) / 6;
      return Math.sin(a) > 0.05 ? [box(cx + 206 * Math.cos(a) - 5 * Math.sin(a), 70, 10 * Math.sin(a), 12, 'steel', { stroke: 'edge', w: 0.8 })] : [];
    }),
    { k: 'line', pts: arcPts(cx, 288, 58, 0.15, Math.PI - 0.15, 18).map((q) => P(q.x, 288 + (q.y - 288) * 0.24)), stroke: 'velocity', w: 1.6 },
    poly([P(cx + 58, 286), P(cx + 60, 296), P(cx + 51, 293)], 'velocity'),
    vec(P(cx + 226, 162), P(cx + 264, 162), 'force'),
    txt(cx + 232, 150, 'a = ω²r', 'start'),
    lead(P(cx + 168, 200), P(cx + 250, 226), 'Rim fills first', 'start'),
    lead(P(cx - 30, 120), P(150, 44), 'Light inclusions stay at the hub', 'middle'),
  ];
  if (fill >= 1) for (let i = 0; i < 16; i++) shapes.push(circ(P(cx + (i % 2 ? 1 : -1) * (8 + 34 * hash(i)), 132 + 86 * hash(i, 4)), 1.3, '#6b3d12', { op: 0.8 * ramp(p, 0.6, 0.66) }));
  return {
    shapes,
    view: 'Axial section, vertical axis',
    phase: p < 0.08 ? 'mould brought up to speed' : fill < 1 ? 'metal thrown out to the rim' : 'solidification from the rim to the hub',
    stages: [
      ['Spin up', 0.08],
      ['Pour', 0.6],
      ['Solidify under centrifugal pressure', 1],
    ],
    hud: [
      ['Radial pressure', 'p(r) = ρω²(r² − r_s²)/2, highest at the rim'],
      ['Filled', `${Math.round(clamp(pour, 0, 1) * 100)} %`],
      ['Solid', `${Math.round((sol > 0 ? frozen : 0) * 100)} %`],
      ['Parts', 'rotationally symmetric: wheels with spokes, gear blanks'],
    ],
    probe: { rigid: { rim: 36 } },
  };
}

// ───────────────────────────── centrifuging ─────────────────────────────

function centrifugingScene(p: number): Scene {
  const c = P(250, 160);
  const ang = -(p * p * 900 + p * 500);
  const fill = ramp(p, 0.1, 0.66);
  const sol = ramp(p, 0.66, 0.97);
  const cold = ramp(p, 0.95, 1);
  // bracket-shaped cavity with its runner in local radial coordinates (u outward, v tangential)
  const cav = [P(14, -4), P(84, -4), P(84, -8), P(92, -8), P(92, -26), P(126, -26), P(126, -12), P(112, -12), P(112, 10), P(126, 10), P(126, 26), P(92, 26), P(92, 8), P(84, 8), P(84, 4), P(14, 4)];
  const frozen = casting('spun', () => ({ x0: 8, y0: -36, w: 126, h: 72, d: 1.8, metal: [cav], chills: [rect(70, -36, 64, 72)] }));
  const loc = (pts: Pt[], a: number) => pts.map((q) => P(c.x + q.x * Math.cos(a) - q.y * Math.sin(a), c.y + q.x * Math.sin(a) + q.y * Math.cos(a)));
  const shapes: Shape[] = [circ(c, 148, 'steel', { stroke: 'edge', w: 1.3, ball: true }), circ(c, 140, undefined, { stroke: 'edge', w: 0.6, op: 0.5 })];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = ang * DEG + (i * TAU) / n;
    const deg = a / DEG;
    const here = { tf: `translate(${c.x} ${c.y}) rotate(${deg.toFixed(3)})` };
    shapes.push(group([
      box(70, -36, 64, 72, i % 2 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 }),
      poly(cav, 'bg', { stroke: 'edge', w: 1.6 }),
      ...(sol > 0 ? frozenMetal(frozen, sol, { cold, grains: false }) : liquid(spunFlow, fill, [cav], LIQUID)),
    ], here));
    shapes.push(circ(loc([P(141, 0)], a)[0], 2.6, 'frame', { stroke: 'edge', w: 0.7 }));
  }
  shapes.push(circ(c, 20, 'refractory', { stroke: 'edge', w: 1.1 }), circ(c, 14, fill > 0 && sol < 0.6 ? LIQUID : fill > 0 ? 'work' : 'bg', { stroke: 'edge', w: 0.8 }), ...rotArrow(c, 156, -0.5, -1.5));
  const a0 = ang * DEG;
  const tip = loc([P(84, 46)], a0)[0];
  const tip2 = loc([P(128, 46)], a0)[0];
  shapes.push(vec(tip, tip2, 'force'));
  // side view
  const sx = 600;
  const reach = clamp(fill / 0.2, 0, 1);
  shapes.push(
    box(sx - 118, 214, 236, 12, 'steel', { stroke: 'edge' }),
    box(sx - 13, 226, 26, 72, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(sx - 108, 164, 52, 50, 'die', { stroke: 'edge' }),
    box(sx + 56, 164, 52, 50, 'die2', { stroke: 'edge' }),
    box(sx - 16, 118, 32, 96, 'refractory', { stroke: 'edge' }),
    box(sx - 9, 118, 18, 78, 'bg'),
    box(sx - 92, 186, 184, 9, 'bg', { stroke: 'edge', w: 0.7 }),
    ...(fill > 0
      ? [box(sx - 9, 195 - (fill < 1 ? 14 : 72), 18, fill < 1 ? 14 : 72, sol < 0.6 ? LIQUID : 'work'), box(sx - 92 * reach, 186.5, 184 * reach, 8, sol < 0.6 ? LIQUID : 'work'), ...(fill < 1 ? [stream(sx, 118, 184, 7)] : [])]
      : []),
    poly([P(sx - 28, 100), P(sx - 12, 118), P(sx + 12, 118), P(sx + 28, 100)], 'refractory', { stroke: 'edge' }),
    axis(P(sx, 60), P(sx, 310)),
    txt(sx, 52, 'Elevation', 'middle', 'note'),
    lead(P(sx + 12, 150), P(sx + 84, 104), 'Central sprue', 'middle'),
    lead(P(sx + 40, 190), P(sx + 110, 252), 'Radial runner', 'middle'),
  );
  if (fill > 0 && fill < 1) shapes.push(stream(sx, 66, 120, 8));
  return {
    shapes,
    view: 'Plan view',
    phase: fill <= 0 ? 'table accelerates' : fill < 0.2 ? 'metal enters the radial runners' : fill < 1 ? 'metal is thrown outwards and leans on the trailing wall (Coriolis)' : 'solidification under centrifugal pressure',
    stages: [
      ['Spin up', 0.1],
      ['Fill', 0.66],
      ['Solidify', 1],
    ],
    hud: [
      ['Driving pressure', 'Δp = ρω²(r₂² − r₁²)/2'],
      ['Cavities filled', `${Math.round(clamp((fill / spunFlow.filled - 0.28) / 0.72, 0, 1) * 100)} %`],
      ['Parts', 'small, not axisymmetric: brackets, jewellery, dental crowns'],
    ],
    probe: { rigid: { table: 148 } },
  };
}

// ───────────────────────────── twin-belt strip casting ─────────────────────────────

function stripCastingScene(p: number): Scene {
  const x0 = 220;
  const x1 = 470;
  const t = 18;
  const R = 34;
  const tilt = 5;
  const c0 = P(x0, 150);
  const travel = p * 620;
  const L = x1 - x0;
  const sump = 0.72 * L; // where the two shells meet
  const shell = (x: number) => (t / 2) * Math.min(1, Math.sqrt(Math.max(0, x - x0) / sump));
  const xs = Array.from({ length: 25 }, (_, i) => lerp(x0, x1, i / 24));
  const yc = 150;
  const liquid = [...xs.map((x) => P(x, yc - t / 2 + shell(x))), ...xs.map((x) => P(x, yc + t / 2 - shell(x))).reverse()];
  const belt = (s: 1 | -1): Shape[] => {
    const yb = yc - s * (t / 2 + 3);
    const yC = yb - s * R;
    const loop = [P(x0, yb), P(x1, yb), ...arcPts(x1, yC, R, (s * Math.PI) / 2, (-s * Math.PI) / 2, 14).slice(1), P(x0, yC - s * R), ...arcPts(x0, yC, R, (-s * Math.PI) / 2, (-s * 3 * Math.PI) / 2, 14).slice(1)];
    const ang = ((-s * travel) / R) * (180 / Math.PI);
    const len = pathLen(loop);
    const marks: Shape[] = [];
    for (let k = 0; k < 14; k++) {
      const a = along(loop, mod(travel + (k * len) / 14, len));
      marks.push(line([P(a.p.x - a.t.y * 3, a.p.y + a.t.x * 3), P(a.p.x + a.t.y * 3, a.p.y - a.t.x * 3)], 'accent', 1.6));
    }
    return [
      // water jets on the inside of the belt
      ...Array.from({ length: 11 }, (_, i) => {
        const x = x0 + 18 + i * 22;
        return line([P(x, yb - s * 18), P(x, yb - s * 3)], 'fluid', 2, { dash: '3 2' });
      }),
      box(x0 + 6, s > 0 ? yb - 26 : yb + 18, L - 12, 8, 'fluid', { stroke: 'edge', w: 0.7 }),
      ...roll(P(x0, yC), R - 2, ang, { neck: 8 }),
      ...roll(P(x1, yC), R - 2, ang, { neck: 8 }),
      line([...loop, loop[0]], 'edge', 3.4),
      line([...loop, loop[0]], 'copper', 1.8),
      ...marks,
    ];
  };
  const sy = yc;
  const strip: Pt[] = [P(x0, sy - t / 2), P(780, sy - t / 2), P(780, sy + t / 2), P(x0, sy + t / 2)];
  const inner: Shape[] = [
    poly(strip, 'fresh', { stroke: 'shade', w: 1 }),
    poly(liquid, 'melt'),
    line(xs.map((x) => P(x, yc - t / 2 + shell(x))), '#b4601c', 0.9),
    line(xs.map((x) => P(x, yc + t / 2 - shell(x))), '#b4601c', 0.9),
    ...Array.from({ length: 30 }, (_, i) => mod(travel + i * 22, 660) + x0).filter((x) => x > x0 + sump).map((x) => line([P(x, yc - t / 2 + 1), P(x, yc + t / 2 - 1)], 'shade', 0.8, { op: 0.5 })),
    ...belt(1),
    ...belt(-1),
    // tundish with nozzle
    poly([P(96, 84), P(106, 166), P(206, 162), P(218, yc + 6), P(218, yc - 6), P(184, 142), P(176, 84)], 'refractory', { stroke: 'edge', w: 1.1 }),
    melt([P(106, 100), P(112, 154), P(190, 154), P(218, yc + 4), P(218, yc - 4), P(180, 146), P(170, 100)]),
    // pinch / hot reduction stand
    ...roll(P(598, yc - t / 2 - 26), 26, (-travel / 26) * (180 / Math.PI), { neck: 7 }),
    ...roll(P(598, yc + t / 2 + 26), 26, (travel / 26) * (180 / Math.PI), { neck: 7 }),
    dim(P(x0, yc + 92), P(x0 + sump, yc + 92), -16, 'Liquid sump'),
  ];
  const shapes: Shape[] = [
    group(inner, { tf: `rotate(${tilt} ${c0.x} ${c0.y})` }),
    lead(P(150, 120), P(112, 50), 'Tundish', 'middle'),
    lead(P(307, 77), P(336, 34), 'Water-cooled steel belts', 'middle'),
    lead(P(606, 150), P(660, 88), 'Pinch rolls', 'middle'),
    vec(P(664, 222), P(722, 227), 'velocity', 'v_c'),
  ];
  return {
    shapes,
    view: 'Longitudinal section',
    phase: 'shells grow from both belts and meet before the exit',
    stages: [['Steady continuous casting', 1]],
    hud: [
      ['Shell thickness', 's = k·√(x/v_c), both belts'],
      ['Strip cast', `${r3(travel / t)} × thickness`],
      ['Belts', 'travel with the strip, so there is no mould friction'],
      ['Next', 'direct hot rolling, no ingot breakdown'],
    ],
    probe: { front: travel, rigid: { gauge: t } },
  };
}

// ───────────────────────────── single-crystal blade ─────────────────────────────

function singleCrystalScene(p: number): Scene {
  const cx = 270;
  const yF = 168; // solidification front stays at the baffle
  const H = 142;
  const s = p * (H - 4); // withdrawal
  const yb = yF + s; // top of the chill plate (mould bottom)
  const z = (h: number) => yb - h; // height h above the chill
  // mould interior: starter block, helical selector, blade root, airfoil
  const wid: [number, number, number][] = [
    [0, -26, 26],
    [26, -26, 26],
    [32, -5, 5],
    [38, 5, 13],
    [44, -13, -5],
    [50, 5, 13],
    [56, -5, 5],
    [64, -24, 24],
    [78, -24, 24],
    [82, -14, 13],
    [110, -12, 14],
    [H - 10, -9, 16],
    [H, -9, 16],
  ];
  const outline = (h0: number, h1: number): Pt[] => {
    const L: Pt[] = [];
    const R: Pt[] = [];
    const at = (h: number): [number, number] => {
      for (let i = 1; i < wid.length; i++)
        if (h <= wid[i][0]) {
          const u = (h - wid[i - 1][0]) / (wid[i][0] - wid[i - 1][0]);
          return [lerp(wid[i - 1][1], wid[i][1], u), lerp(wid[i - 1][2], wid[i][2], u)];
        }
      return [wid[wid.length - 1][1], wid[wid.length - 1][2]];
    };
    for (let h = h0; h < h1; h += 2) {
      const [a, b] = at(h);
      L.push(P(cx + a, z(h)));
      R.push(P(cx + b, z(h)));
    }
    const [a, b] = at(h1);
    L.push(P(cx + a, z(h1)));
    R.push(P(cx + b, z(h1)));
    return [...L, ...R.reverse()];
  };
  const solidH = Math.min(H, s);
  const grainFill = ['#8fb0c9', '#c9b58f', '#a9c3a2', '#c5a3a8', '#9aa7c7', '#d2c49f', '#98bdb9'] as const;
  const grains: Shape[] = [];
  if (solidH > 1) {
    const hS = Math.min(26, solidH);
    const n = 7;
    for (let i = 0; i < n; i++) {
      // competitive growth: grains near the axis survive
      const x0 = -26 + (52 * i) / n;
      const x1 = -26 + (52 * (i + 1)) / n;
      const k = 0.75;
      grains.push(poly([P(cx + x0, z(0)), P(cx + x1, z(0)), P(cx + lerp(x1, x1 * k + (i === 3 ? 8 : 0), hS / 26), z(hS)), P(cx + lerp(x0, x0 * k - (i === 3 ? 8 : 0), hS / 26), z(hS))], grainFill[i], { stroke: 'edge', w: 0.5 }));
    }
    if (solidH > 26) grains.push(poly(outline(26, solidH), grainFill[3], { stroke: 'edge', w: 0.7 }));
  }
  if (solidH > 1) grains.unshift(poly(outline(0, Math.min(26, solidH)), grainFill[3]));
  const full = outline(0, H);
  const shellOut = [P(cx - 36, z(0)), P(cx - 36, z(28)), P(cx - 22, z(34)), P(cx - 22, z(58)), P(cx - 33, z(62)), P(cx - 33, z(80)), P(cx - 24, z(86)), P(cx - 20, z(H + 6)), P(cx + 27, z(H + 6)), P(cx + 24, z(86)), P(cx + 33, z(80)), P(cx + 33, z(62)), P(cx + 22, z(58)), P(cx + 22, z(34)), P(cx + 36, z(28)), P(cx + 36, z(0))];
  const shapes: Shape[] = [
    // furnace
    box(cx - 108, 8, 216, 12, 'refractory', { stroke: 'edge' }),
    box(cx - 108, 20, 26, yF - 26, 'refractory', { stroke: 'edge' }),
    box(cx + 82, 20, 26, yF - 26, 'refractory', { stroke: 'edge' }),
    ...Array.from({ length: 7 }, (_, i) => i).flatMap((i) => [circ(P(cx - 72, 34 + i * 18), 5, 'heat', { stroke: 'edge', w: 0.8 }), circ(P(cx + 72, 34 + i * 18), 5, 'heat', { stroke: 'edge', w: 0.8 })]),
    box(cx - 108, yF - 6, 66, 10, 'ceramic', { stroke: 'edge' }),
    box(cx + 42, yF - 6, 66, 10, 'ceramic', { stroke: 'edge' }),
    poly(shellOut, 'shell', { stroke: 'edge', w: 1, at: P(cx, yb) }),
    poly(full, 'melt'),
    ...grains,
    poly(full, 'none', { stroke: 'edge', w: 0.8 }),
    // chill
    box(cx - 52, yb, 104, 15, 'copper', { stroke: 'edge', w: 1.1 }),
    ...[-34, -12, 12, 34].map((dx) => circ(P(cx + dx, yb + 7.5), 3, 'fluid', { stroke: 'edge', w: 0.6 })),
    box(cx - 9, yb + 15, 18, 150, 'steel', { cyl: 'y', stroke: 'edge' }),
    line([P(cx - 122, yF), P(cx + 122, yF)], 'force', 1, { dash: '5 3' }),
    txt(cx - 128, yF + 4, 'Solidification front', 'end'),
    vec(P(cx - 96, yF + 30), P(cx - 96, yF + 66), 'velocity'),
    txt(cx - 104, yF + 52, 'withdrawal 2–5 mm/min', 'end'),
    ...(z(44) > 20 && z(44) < 312 ? [lead(P(cx + 10, z(44)), P(cx + 124, clamp(z(44) - 4, 40, 300)), 'Helical grain selector', 'start')] : []),
    lead(P(cx - 72, 52), P(64, 40), 'Heater', 'middle'),
  ];
  // comparison of the three blade structures
  const blade = (x: number, kind: 0 | 1 | 2): Shape[] => {
    const b = [P(x - 12, 92), P(x + 14, 92), P(x + 12, 196), P(x + 22, 200), P(x + 22, 222), P(x - 22, 222), P(x - 22, 200), P(x - 13, 196)];
    const inner: Shape[] = [poly(b, kind === 2 ? grainFill[3] : 'frame')];
    if (kind === 0) for (const [i, q] of scatter(x - 24, 90, 48, 134, 8, 2).entries()) inner.push(poly(arcPts(q.x, q.y, 5.4, hash(i), hash(i) + TAU * 0.84, 5), grainFill[i % 7], { stroke: 'edge', w: 0.5 }));
    if (kind === 1) for (let i = 0; i < 7; i++) inner.push(poly(rect(x - 24 + i * 7, 88, 7, 138), grainFill[i], { stroke: 'edge', w: 0.6 }));
    return [clipTo(b, inner), poly(b, 'none', { stroke: 'edge', w: 1.1 })];
  };
  shapes.push(
    ...blade(566, 0),
    ...blade(636, 1),
    ...blade(706, 2),
    txt(566, 240, 'Equiaxed', 'middle', 'note'),
    txt(636, 240, 'Columnar', 'middle', 'note'),
    txt(706, 240, 'Single crystal', 'middle', 'note'),
    vec(P(540, 270), P(732, 270), 'velocity'),
    txt(636, 288, 'creep life at high temperature', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Axial section',
    phase: solidH < 26 ? 'columnar grains compete in the starter block' : solidH < 60 ? 'helix lets one grain through' : 'one grain fills the whole blade',
    stages: [
      ['Starter block', 30 / (H - 4)],
      ['Selector helix', 62 / (H - 4)],
      ['Blade: single crystal', 1],
    ],
    hud: [
      ['Solidified height', `${Math.round((solidH / H) * 100)} %`],
      ['Heat flow', 'one-directional, down into the water-cooled chill'],
      ['Benefit', 'no grain boundaries, so no boundary sliding in creep'],
    ],
    probe: { front: s, gaps: { frontAtBaffle: s < H ? yb - solidH - yF : 0 }, rigid: { mould: H } },
  };
}

// ───────────────────────────── Czochralski ─────────────────────────────

function czochralskiScene(p: number): Scene {
  const cx = 290;
  const Rc = 108;
  const yb = 290;
  const y0 = 176; // initial melt level
  const Lmax = 190;
  const L = smooth(ramp(p, 0.08, 1)) * 0.25 * Lmax + ramp(p, 0.08, 1) * 0.75 * Lmax;
  // boule radius as a function of the distance from the seed
  const rB = 50;
  const rOf = (l: number) => (l < 22 ? lerp(6, 2.6, l / 22) : l < 52 ? 2.6 + (rB - 2.6) * Math.sin((clamp((l - 22) / 30, 0, 1) * Math.PI) / 2) ** 1.4 : rB);
  const vol = Array.from({ length: 80 }, (_, i) => rOf(((i + 0.5) * L) / 80) ** 2 * (L / 80)).reduce((a, b) => a + b, 0);
  const lvl = y0 + (vol / (Rc - 8) ** 2) * (2.33 / 2.57); // solid Si is lighter than the melt
  const ls = Array.from({ length: 60 }, (_, i) => (i * L) / 59);
  // l = 0 at the seed (top), l = L at the interface
  const yOf = (l: number) => lvl - (L - l);
  const body = [...ls.map((l) => P(cx - rOf(l), yOf(l))), ...ls.map((l) => P(cx + rOf(l), yOf(l))).reverse()];
  const rN = rOf(L);
  const ySeed = lvl - L;
  const rot = p * 10;
  const inn = [P(cx - Rc + 8, 120), P(cx - Rc + 8, yb - 30), P(cx - Rc + 34, yb - 8), P(cx + Rc - 34, yb - 8), P(cx + Rc - 8, yb - 30), P(cx + Rc - 8, 120)];
  const mel = clipBelow(inn, lvl);
  const shapes: Shape[] = [
    // susceptor, quartz crucible, heaters
    poly([P(cx - Rc - 10, 112), P(cx - Rc - 10, yb - 24), P(cx - Rc + 22, yb + 8), P(cx + Rc - 22, yb + 8), P(cx + Rc + 10, yb - 24), P(cx + Rc + 10, 112)], 'graphite', { stroke: 'edge', w: 1.1 }),
    poly([P(cx - Rc, 112), P(cx - Rc, yb - 28), P(cx - Rc + 30, yb), P(cx + Rc - 30, yb), P(cx + Rc, yb - 28), P(cx + Rc, 112)], 'ceramic', { stroke: 'edge' }),
    poly(inn, 'bg'),
    melt(mel),
    box(cx - 12, yb + 8, 24, 40, 'steel', { cyl: 'y', stroke: 'edge' }),
    ...[-1, 1].map((s) => box(cx + s * (Rc + 26) - 7, 122, 14, 148, 'heat', { stroke: 'edge' })),
    // meniscus
    poly([P(cx - rN, lvl - 5), P(cx - rN - 12, lvl + 0.5), P(cx + rN + 12, lvl + 0.5), P(cx + rN, lvl - 5)], 'melt'),
    poly(body, 'fresh', { cyl: 'y', stroke: 'shade', w: 1.1 }),
    // seed and puller
    box(cx - 6, ySeed - 20, 12, 22, 'fresh', { stroke: 'shade' }),
    box(cx - 9, ySeed - 42, 18, 24, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - 4, -60, 8, ySeed - 42 + 60, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx, 4), P(cx, 316)),
    vec(P(cx + 34, 52), P(cx + 34, 20), 'velocity'),
    txt(cx + 42, 34, 'pull 10 µm/s', 'start'),
    lead(P(cx - 2, ySeed - 8), P(110, clamp(ySeed, 30, 130)), 'Seed crystal', 'middle'),
    lead(P(cx + rN - 4, lvl - 6), P(540, 118), 'Solid–liquid interface', 'middle'),
    lead(P(cx + Rc + 26, 246), P(540, 262), 'Graphite heater', 'middle'),
    lead(P(cx + 40, 262), P(540, 226), 'Molten silicon, 1414 °C', 'middle'),
    ...(L > 60 ? [dim(P(cx - rB, Math.max(16, yOf(L - 4))), P(cx + rB, Math.max(16, yOf(L - 4))), 14, 'ØD')] : []),
  ];
  // facet lines show the rotation of the crystal
  if (L > 54) for (let i = 0; i < 4; i++) {
    const a = rot * 1.2 + (i * TAU) / 4;
    if (Math.sin(a) > 0.1) shapes.push(line([P(cx + rB * Math.cos(a), Math.max(yOf(54), -5)), P(cx + rB * Math.cos(a), lvl - 4)], 'shade', 1, { op: 0.6 }));
  }
  shapes.push(
    { k: 'line', pts: Array.from({ length: 14 }, (_, i) => P(cx + (rB + 8) * Math.cos(0.2 + i * 0.2), 64 + 9 * Math.sin(0.2 + i * 0.2))), stroke: 'velocity', w: 1.4 },
    poly([P(cx + rB + 8, 60), P(cx + rB + 11, 68), P(cx + rB + 3, 67)], 'velocity'),
    txt(cx - rB - 16, 68, 'ω crystal', 'end', 'note'),
    txt(cx + 22, 312, 'ω crucible (opposite)', 'start', 'note'),
  );
  return {
    shapes,
    view: 'Axial section',
    phase: p < 0.08 ? 'seed dipped into the melt' : L < 22 ? 'necking removes dislocations' : L < 52 ? 'shoulder grows to the full diameter' : 'cylindrical body grows',
    stages: [
      ['Dip', 0.08],
      ['Neck', 0.24],
      ['Shoulder', 0.4],
      ['Body', 1],
    ],
    hud: [
      ['Boule length', `${r3(L / (2 * rB))} D`],
      ['Melt level drop', `${r3(((lvl - y0) / (yb - y0)) * 100)} % (mass balance)`],
      ['Diameter control', 'faster pulling or hotter melt gives a thinner crystal'],
    ],
    probe: { front: L, rigid: { crucible: Rc } },
  };
}

// ───────────────────────────── melt spinning ─────────────────────────────

function meltSpinningScene(p: number): Scene {
  const c = P(300, 210);
  const R = 104;
  const turns = p * 9;
  const aJ = -100 * DEG; // jet hits just before the top
  const hit = P(c.x + R * Math.cos(aJ), c.y + R * Math.sin(aJ));
  const aOff = aJ + 36 * DEG; // ribbon leaves the wheel tangentially
  const lvl = lerp(26, 62, p);
  const cru = [P(hit.x - 19, 14), P(hit.x - 19, 72), P(hit.x - 4, 84), P(hit.x - 4, 90), P(hit.x + 4, 90), P(hit.x + 4, 84), P(hit.x + 19, 72), P(hit.x + 19, 14)];
  const inner = [P(hit.x - 14, 14), P(hit.x - 14, 70), P(hit.x - 1.6, 81), P(hit.x - 1.6, 90), P(hit.x + 1.6, 90), P(hit.x + 1.6, 81), P(hit.x + 14, 70), P(hit.x + 14, 14)];
  const off = P(c.x + R * Math.cos(aOff), c.y + R * Math.sin(aOff));
  const tan = P(-Math.sin(aOff), Math.cos(aOff));
  const free = Array.from({ length: 26 }, (_, i) => {
    const s = i * 15;
    return P(off.x + tan.x * s, off.y + tan.y * s + 0.00016 * s * s * s * 0.25 - Math.sin(s * 0.05 - p * 60) * Math.min(5, s * 0.03));
  });
  const onWheel = arcPts(c.x, c.y, R + 1, aJ, aOff, 14);
  const shapes: Shape[] = [
    ...roll(c, R, turns * 360, { neck: 26, marks: 8, fill: 'copper' }),
    circ(c, 60, undefined, { stroke: 'fluid', w: 4, dash: '10 6', op: 0.8 }),
    line([...onWheel, ...free], 'shade', 3),
    line([...onWheel, ...free], 'fresh', 1.6),
    poly(cru, 'ceramic', { stroke: 'edge', w: 1 }),
    poly(inner, 'bg'),
    melt(clipBelow(inner, lvl)),
    ...Array.from({ length: 6 }, (_, i) => i).flatMap((i) => [circ(P(hit.x - 27, 18 + i * 11), 4, 'copper', { stroke: 'edge', w: 0.8 }), circ(P(hit.x + 27, 18 + i * 11), 4, 'copper', { stroke: 'edge', w: 0.8 })]),
    poly([P(hit.x - 1.6, 90), P(hit.x + 1.6, 90), P(hit.x + 1.3, hit.y - 3), P(hit.x - 1.3, hit.y - 3)], 'melt'),
    poly([P(hit.x - 8, hit.y + 1), P(hit.x - 4, hit.y - 5), P(hit.x + 4, hit.y - 5), P(hit.x + 12, hit.y + 0.5)], 'melt'),
    vec(P(hit.x, -6), P(hit.x, 12), 'force'),
    ...rotArrow(c, R + 14, -2.6, -2.05),
    lead(P(c.x - 46, c.y + 38), P(94, 304), 'Internally cooled copper wheel', 'middle'),
    lead(P(hit.x + 27, 40), P(hit.x + 90, 24), 'Induction coil', 'start'),
    lead(free[5], P(484, 116), 'Amorphous ribbon, 20–50 µm', 'middle'),
  ];
  // detail of the puddle
  const dx = 640;
  const dy = 204;
  const rr = 74;
  const surf = dy + 26;
  const shellAt = (x: number) => 13 * Math.sqrt(clamp((x - (dx - 34)) / 72, 0, 1));
  const xs = Array.from({ length: 20 }, (_, i) => dx - 34 + (i * (rr + 34)) / 19);
  shapes.push(
    clipTo(arcPts(dx, dy, rr, 0, TAU, 40), [
      circ(P(dx, dy), rr, 'bg'),
      box(dx - 90, surf, 180, 80, 'copper', { stroke: 'edge' }),
      poly([P(dx - 34, surf), P(dx - 26, surf - 22), P(dx - 6, surf - 34), P(dx - 6, surf - 90), P(dx + 6, surf - 90), P(dx + 6, surf - 34), P(dx + 22, surf - 20), P(dx + 40, surf - 13), P(dx + 38, surf)], 'melt', { stroke: '#b4601c', w: 0.8 }),
      poly([...xs.map((x) => P(x, surf - shellAt(x))), P(dx + rr, surf), P(dx - 34, surf)], 'fresh', { stroke: 'shade', w: 0.9 }),
      vec(P(dx - 30, surf + 24), P(dx + 26, surf + 24), 'velocity'),
    ]),
    circ(P(dx, dy), rr, undefined, { stroke: 'ink', w: 1 }),
    txt(dx, dy + rr + 16, 'Detail: the solid layer reaches full thickness', 'middle', 'note'),
    txt(dx, dy + rr + 28, 'within about 1 ms', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Side view',
    phase: 'melt quenched on the wheel, ribbon released tangentially',
    stages: [['Continuous jet', 1]],
    hud: [
      ['Wheel surface speed', '20–40 m/s'],
      ['Cooling rate', '10⁵–10⁶ K/s: no time for crystallisation'],
      ['Ribbon thickness', 'falls as the wheel speed rises (Q = v·w·t)'],
      ['Use', 'soft-magnetic transformer cores'],
    ],
    probe: { rigid: { wheel: R } },
  };
}

// ───────────────────────────── fluidity spiral ─────────────────────────────

function fluiditySpiralScene(p: number): Scene {
  const c = P(230, 162);
  const turnsN = 2.6;
  const pts = Array.from({ length: 150 }, (_, i) => {
    const a = (i / 149) * turnsN * TAU;
    const r = 20 + (a / TAU) * 40;
    return P(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
  });
  const L = pathLen(pts);
  const Lf = 0.74 * L; // fluidity index of this alloy and superheat
  const tFill = ramp(p, 0.1, 0.62);
  const s = Lf * (1 - (1 - tFill) ** 1.6);
  const freeze = ramp(p, 0.3, 0.85);
  const run = partial(pts, Math.max(0.1, s));
  const wet = ramp(p, 0.06, 0.1);
  const set = smooth(ramp(p, 0.72, 0.98)); // basin and sprue freeze last
  const ticks: Shape[] = [];
  const mmPx = 900 / L; // the standard spiral is drawn at about 900 mm
  for (let mm = 50; mm * (1 / mmPx) < L; mm += 50) {
    const a = along(pts, mm / mmPx);
    ticks.push(line([P(a.p.x - a.t.y * 7, a.p.y + a.t.x * 7), P(a.p.x - a.t.y * 12, a.p.y + a.t.x * 12)], 'ink', mm % 200 === 0 ? 1.3 : 0.7));
    if (mm % 200 === 0) ticks.push(txt(a.p.x - a.t.y * 20, a.p.y + a.t.x * 20 + 3, `${mm}`, 'middle', 'note'));
  }
  const tipA = along(pts, s);
  const liquidS = Math.max(0, s * (1 - freeze) - 2);
  const sx = 600;
  const lvl = 112;
  const cup = [P(sx - 36, 100), P(sx - 10, 150), P(sx - 10, 214), P(sx + 10, 214), P(sx + 10, 150), P(sx + 36, 100)];
  const shapes: Shape[] = [
    circ(c, 144, 'sand', { stroke: 'edge', w: 1.2 }),
    line(pts, 'edge', 12.5, { cap: 'round' }),
    line(pts, 'bg', 10.5, { cap: 'round' }),
    ...(s > 1 ? [line(run, 'fresh', 10.5, { cap: 'round' })] : []),
    ...(s > 1 && liquidS > 4 ? [line(partial(pts, liquidS), '#f0913c', 10.5 * (1 - 0.75 * freeze), { cap: 'round' })] : []),
    ...ticks,
    circ(P(c.x, c.y), 15, 'bg', { stroke: 'edge', w: 1.1 }),
    ...(wet > 0 ? [circ(P(c.x, c.y), 15, 'melt', { stroke: 'edge', w: 1.1, op: wet })] : []),
    ...(set > 0 ? [circ(P(c.x, c.y), 15, 'fresh', { stroke: 'edge', w: 1.1, op: set })] : []),
    ...(s > 4 ? [circ(tipA.p, 5.2, undefined, { stroke: 'force', w: 1.6 })] : []),
    box(sx - 110, 120, 220, 94, 'sand', { stroke: 'edge' }),
    box(sx - 110, 214, 220, 50, 'sand', { stroke: 'edge' }),
    poly(cup, 'bg', { stroke: 'edge' }),
    ...(p > 0.02 ? [melt(clipBelow(cup, lerp(212, lvl, ramp(p, 0.02, 0.14))))] : []),
    ...(set > 0 ? [poly(clipBelow(cup, lvl), 'fresh', { op: set })] : []),
    ...[-92, -56, 38, 74].map((dx, i) => box(sx + dx, 214, 18, 12, s > [400, 150, 260, 520][i] ? (freeze > 0.8 ? 'fresh' : '#f0913c') : 'bg', { stroke: 'edge' })),
    ...(p > 0.02 && p < 0.6 ? [stream(sx, 62, lvl, 9), ...ladle(P(sx + 3, 60), -56, 0.6, 0.9)] : []),
    dim(P(sx + 110, lvl), P(sx + 110, 220), -16, 'h'),
    txt(sx, 284, 'Section through the sprue, constant head h', 'middle', 'note'),
    lead(tipA.p, P(c.x + 170, 296), 'Flow stops when the tip is solid', 'middle'),
  ];
  return {
    shapes,
    view: 'Plan view of the drag',
    phase: p < 0.1 ? 'basin filled to a constant head' : tFill < 1 ? 'metal runs along the spiral' : 'tip frozen: length is read',
    stages: [
      ['Fill basin', 0.1],
      ['Flow', 0.62],
      ['Freeze and measure', 1],
    ],
    hud: [
      ['Flow length', `${Math.round(s * mmPx)} mm`],
      ['Fluidity index', tFill >= 1 ? `${Math.round(Lf * mmPx)} mm (illustrative alloy)` : 'running'],
      ['Increases with', 'superheat, pouring speed, low mould conductivity'],
      ['Decreases with', 'long freezing range, viscosity, surface tension'],
    ],
    probe: { front: s },
  };
}

export const CASTX_SCENES: Record<CastXMode, (p: number) => Scene> = {
  shell_molding: shellMoldingScene,
  ceramic_mold: ceramicMoldScene,
  plaster_mold: plasterMoldScene,
  lost_foam: lostFoamScene,
  vertical_flaskless: verticalFlasklessScene,
  low_pressure: lowPressureScene,
  semicentrifugal: semicentrifugalScene,
  centrifuging: centrifugingScene,
  strip_casting: stripCastingScene,
  single_crystal: singleCrystalScene,
  czochralski: czochralskiScene,
  melt_spinning: meltSpinningScene,
  fluidity_spiral: fluiditySpiralScene,
};
