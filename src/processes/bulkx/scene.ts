/**
 * Bulk-deformation gallery. Every scene is drawn from conserved geometry: section areas and speeds
 * satisfy A·v = const, rolls turn without slip on the stock and tools touch the surface they form.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { mirrorY, rect, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, clipTo, dim, inset, lead, line, poly, roll, rotArrow, sectionLines, symmetric, txt, vec } from '../../core/tech';

import { cy, bundleDrawingFrame, coggingFrame, coiningFrame, planetaryFrame, portholeFrame, rollForgingFrame, skewRollingFrame, swagingFrame, threeHighFrame, tubeRollingFrame } from './frames';

export const VW = 760;
export const VH = 320;

export type BulkXMode =
  | 'swaging'
  | 'roll_forging'
  | 'skew_rolling'
  | 'coining'
  | 'cogging'
  | 'three_high'
  | 'planetary'
  | 'tube_rolling'
  | 'porthole_extrusion'
  | 'bundle_drawing';

const r3 = (v: number) => Number(v.toPrecision(3));

// ───────────────────────────── rotary swaging ─────────────────────────────

function swagingScene(p: number): Scene {
  const { ro1, rm, xb, xc, lam, ro, ri, map, feed, xTail, xNose, nRoll, theta, open, up, dieTop, backer } = swagingFrame(p);
  const xLab = Math.min(xTail, 104); // the arrow stays in front of the die
  const ex = 645;
  const ey = 150;
  const end: Shape[] = [
    circ(P(ex, ey), 88, 'frame', { stroke: 'edge', w: 1.2 }),
    circ(P(ex, ey), 79, 'bg', { stroke: 'edge', w: 0.8 }),
    ...Array.from({ length: nRoll }, (_, i) => circ(P(ex + 70 * Math.cos((i * TAU) / nRoll), ey + 70 * Math.sin((i * TAU) / nRoll)), 8.5, 'steel', { stroke: 'edge', w: 0.9, ball: true })),
  ];
  for (let i = 0; i < 4; i++) {
    const a = theta + (i * TAU) / 4;
    const u = P(Math.cos(a), Math.sin(a));
    const n = P(-u.y, u.x);
    const at = (r: number, s: number) => P(ex + u.x * (r + open) + n.x * s, ey + u.y * (r + open) + n.y * s);
    end.push(poly([at(17.5, -10), at(17.5, 10), at(24, 14), at(43, 14), at(43, -14), at(24, -14)], 'tool', { stroke: 'edge', w: 1, rot: a / DEG, at: at(20, 0) }));
    end.push(poly([at(43, -13), at(43, 13), at(55, 12), at(60.2, 5), at(60.2, -5), at(55, -12)], 'steel', { stroke: 'edge', w: 1 }));
  }
  end.push(circ(P(ex, ey), 17, 'fresh', { stroke: 'shade', w: 1 }), circ(P(ex, ey), 10.2, 'steel', { stroke: 'edge', w: 0.9 }), ...rotArrow(P(ex, ey), 97, -2.2, -1.2));

  const shapes: Shape[] = [
    axis(P(20, cy), P(520, cy)),
    box(60, cy - rm, 420, 2 * rm, 'steel', { cyl: 'x', stroke: 'edge', w: 1 }),
    poly(up, 'work', { stroke: 'shade', w: 1.2 }),
    poly(mirrorY(up, cy), 'work', { stroke: 'shade', w: 1.2 }),
    ...sectionLines(map, feed, 15, xTail + 2, xNose - 2, (x) => cy - ro(x) + 1, (x) => cy - ri(x) - 1),
    ...sectionLines(map, feed, 15, xTail + 2, xNose - 2, (x) => cy + ri(x) + 1, (x) => cy + ro(x) - 1),
    poly(dieTop, 'tool', { stroke: 'edge', w: 1.2 }),
    poly(mirrorY(dieTop, cy), 'tool2', { stroke: 'edge', w: 1.2 }),
    poly(backer, 'steel', { stroke: 'edge', w: 1 }),
    poly(mirrorY(backer, cy), 'steel', { stroke: 'edge', w: 1 }),
    vec(P(277, cy - 141), P(277, cy - 116), 'force'),
    vec(P(277, cy + 141), P(277, cy + 116), 'force'),
    vec(P(xLab - 4, cy + 58), P(xLab + 38, cy + 58), 'velocity', undefined),
    txt(xLab + 44, cy + 61, 'feed v₀', 'start'),
    lead(P(440, cy), P(424, cy + 62), 'Mandrel fixes the bore', 'start'),
    lead(P(205, cy - 70), P(150, cy - 92), 'Swaging die', 'end'),
    dim(P(xNose - 12, cy - ro1), P(xNose - 12, cy + ro1), -34, 'ØD₁'),
    ...end,
    lead(P(ex + 62, ey + 35), P(ex + 40, ey + 120), 'Roller cage', 'middle'),
    txt(ex, 16, 'End view: spindle with 4 dies', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Axial section',
    phase: open < 1.2 ? 'dies closed: radial blow' : 'dies open: stock feeds and indexes',
    stages: [['Rotating dies hammer the tube onto the mandrel (12 blows per turn)', 1]],
    hud: [
      ['Blow', `${Math.min(24, Math.floor(p * 24) + 1)} of 24 shown (real machines: 1000–3000 /min)`],
      ['Elongation λ = A₀/A₁', `${r3(lam)}`],
      ['Exit speed', `${r3(lam)} × feed speed`],
      ['Stress state', 'Radial compression from 4 sides, no tensile cracking'],
    ],
    probe: {
      material: [{ pts: up, kind: 'revolve', axisY: cy }],
      front: xNose,
      gaps: { mandrel: ri(xb + 5) - rm },
      rigid: { dieLand: xc - xb },
    },
  };
}

// ───────────────────────────── roll forging ─────────────────────────────

function rollForgingScene(p: number): Scene {
  const { xr, C, h0, S, hAt, s, used, total, tail, Rm, xJ, hn, bar, r0, spinS, rolling } = rollForgingFrame(p);
  const segment = (sign: 1 | -1) => {
    const c = P(xr, cy - sign * C);
    const pts: Pt[] = [];
    for (let i = 0; i <= 44; i++) {
      const q = (S * i) / 44;
      const a = (Math.PI / 2 - (q - spinS) / Rm) * sign;
      const R = C - hAt(q) / 2;
      pts.push(P(c.x + R * Math.cos(a), c.y + R * Math.sin(a)));
    }
    const a1 = (Math.PI / 2 - (S - spinS) / Rm) * sign;
    const a0 = (Math.PI / 2 + spinS / Rm) * sign;
    const deg = (spinS / Rm / DEG) * sign;
    return [
      poly([...pts, ...arcPts(c.x, c.y, r0 - 1, a1, a0, 26)], sign > 0 ? 'tool' : 'tool2', { stroke: 'edge', w: 1.2, at: c, rot: deg }),
      ...roll(c, r0, deg, { neck: 20 }),
    ];
  };
  // the leader stays on one spot of the turning segment as long as it is in view on that side
  const right = spinS < 97;
  const qL = clamp(spinS + (right ? 1 : -1) * Rm * (Math.PI / 2 - 0.35), 5, S - 5);
  const aL = Math.PI / 2 - (qL - spinS) / Rm;
  const pL = P(xr + (C - hAt(qL) / 2 - 7) * Math.cos(aL), cy - C + (C - hAt(qL) / 2 - 7) * Math.sin(aL));
  const shapes: Shape[] = [
    axis(P(30, cy), P(690, cy)),
    poly(bar, 'hot', { stroke: 'edge', w: 1.1 }),
    ...segment(1),
    ...segment(-1),
    ...rotArrow(P(xr, cy - C), 34, -2.4, -0.7),
    ...rotArrow(P(xr, cy + C), 34, 2.4, 0.7),
    ...(rolling ? [vec(P(xJ - 82, cy + 42), P(xJ - 124, cy + 42), 'velocity'), txt(xJ - 103, cy + 59, 'toward the operator', 'middle')] : []),
    box(xr + total + tail, cy - 34, 12, 68, 'die', { stroke: 'edge' }),
    lead(P(xr + total + tail + 6, cy - 30), P(xr + total + tail + 30, cy - 62), 'Back gauge (stop)', 'start'),
    lead(pL, P(xr + (right ? 120 : -120), cy - C - 18), 'Grooved die segment', right ? 'start' : 'end'),
  ];
  return {
    shapes,
    view: 'Section in the rolling plane',
    phase: p < 0.14 ? 'bar pushed to the back gauge through the open gap' : s < S ? 'segments roll the bar back to the operator' : 'segments leave the bar',
    stages: [
      ['Insert', 0.14],
      ['Roll out (taper)', 0.86],
      ['Release', 1],
    ],
    hud: [
      ['Thickness at the roll gap', `${Math.round((hn / h0) * 100)} % of h₀`],
      ['Elongation of the rolled end', s > 2 ? `× ${r3(s / Math.max(1, used))}` : '× 1'],
      ['Roll gap', 'set by the segment radius R(φ), so the bar is tapered'],
      ['Products', 'tapered shafts, leaf springs, knives, forging preforms'],
    ],
    probe: { material: [{ pts: bar, kind: 'plane' }], rigid: { rollGap: 2 * C } },
  };
}

// ───────────────────────────── skew rolling of balls ─────────────────────────────

function skewRollingScene(p: number): Scene {
  const { r0, x0, cells, adv, xEnd, rollTop, ballXs, cellsDrawn, barPts, xa, xz, ang } = skewRollingFrame(p);
  const rollPoly = clipTo(rect(x0 - 8, 0, xEnd - x0 + 16, VH), [
    poly([P(xa - 60, cy - r0), ...rollTop, P(xz + 40, cy - r0), P(xz + 40, 44), P(xa - 60, 44)], 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    poly([P(xa - 60, cy + r0), ...mirrorY(rollTop, cy), P(xz + 40, cy + r0), P(xz + 40, 276), P(xa - 60, 276)], 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    // helical ridges on the roll bodies
    ...cellsDrawn.filter((c) => c.q > 0 && c.q < cells + 0.5).flatMap((c) => [line([P(c.xm + c.a, cy - 3), P(c.xm + c.a - 16, 44)], 'edge', 0.9, { op: 0.65 }), line([P(c.xm + c.a, cy + 3), P(c.xm + c.a - 16, 276)], 'edge', 0.9, { op: 0.65 })]),
  ]);
  const ex = 688;
  const shapes: Shape[] = [
    axis(P(16, cy), P(744, cy)),
    rollPoly,
    box(x0 - 34, 70, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(xEnd + 8, 70, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(x0 - 34, 202, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(xEnd + 8, 202, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    poly(symmetric(barPts, cy), 'hot', { stroke: 'edge', w: 1 }),
    ...ballXs.map((x) => circ(P(x, cy), r0, 'hot', { stroke: 'edge', w: 1 })),
    ...rotArrow(P(52, cy), 38, -0.9, 0.9),
    vec(P(24, 290), P(72, 290), 'velocity'),
    txt(80, 294, 'axial feed from the skew angle', 'start'),
    lead(P(lerp(x0, xEnd, 0.75), 60), P(lerp(x0, xEnd, 0.75) + 20, 28), 'Ridge rises along the helix: necks, then severs', 'middle'),
    ...inset(ex - 64, 12, 130, 78, 'End view', [
      ...roll(P(ex - 34, 56), 22, ang * 0.6, { neck: 5 }),
      ...roll(P(ex + 34, 56), 22, ang * 0.6, { neck: 5 }),
      circ(P(ex, 56), 11.5, 'hot', { stroke: 'edge' }),
      line([P(ex, 56), P(ex + 10 * Math.cos(-ang * 1.15 * DEG), 56 + 10 * Math.sin(-ang * 1.15 * DEG))], 'edge', 1.3),
    ]),
  ];
  return {
    shapes,
    view: 'Plan view, roll axes skewed ±β',
    phase: 'ridges neck the bar and roll it into balls',
    stages: [['Continuous: one ball per roll revolution', 1]],
    hud: [
      ['Balls severed', `${Math.max(0, Math.floor(adv))}`],
      ['Bar length per ball', '4/3 · r₀ (volume of the sphere = πr₀²·L)'],
      ['Rolls', 'turn in the same sense, so the ball spins in the groove'],
      ['Next steps', 'flash removal, hardening, grinding, lapping'],
    ],
    probe: { rigid: { ball: r0 } },
  };
}

// ───────────────────────────── coining ─────────────────────────────

function coiningScene(p: number): Scene {
  const { x0, R, press, lift, g, rNow, z, fill, yM, prof, coin, dy, dieTop, dieBot, pY } = coiningFrame(p);
  const zx = 618;
  const zy = 120;
  const mag = 2.7;
  const uz = 0.8;
  const zoom = (q: Pt) => P(zx + (q.x - (x0 + uz * R)) * mag, zy + (q.y - (yM - g - 4)) * mag);
  const shapes: Shape[] = [
    box(x0 - R - 46, yM - 62, 45, 124, 'die', { stroke: 'edge', w: 1.2 }),
    box(x0 + R + 1, yM - 62, 45, 124, 'die2', { stroke: 'edge', w: 1.2 }),
    poly(dieBot, 'tool2', { stroke: 'edge', w: 1.2, at: P(x0, 284) }),
    poly(coin, 'fresh', { stroke: 'shade', w: 1.2 }),
    poly(dieTop, 'tool', { stroke: 'edge', w: 1.2, at: P(x0, 40 - dy) }),
    axis(P(x0, 14), P(x0, 306)),
    ...(press > 0 && lift === 0 ? [-0.6, -0.2, 0.2, 0.6].map((u) => vec(P(x0 + u * R, 18), P(x0 + u * R, 18 + 10 + 3.6 * pY), 'force')) : []),
    lead(P(x0 - R - 24, yM + 40), P(x0 - R - 60, yM + 92), 'Retaining collar', 'middle'),
    lead(P(x0 - 60, 270), P(x0 - 112, 304), 'Engraved lower die', 'middle'),
    clipTo(arcPts(zx, zy, 78, 0, TAU, 48), [
      circ(P(zx, zy), 78, 'bg'),
      poly(dieTop.map(zoom), 'tool', { stroke: 'edge', w: 1.4, at: zoom(P(x0, 40 - dy)) }),
      poly(coin.map(zoom), 'fresh', { stroke: 'shade', w: 1.4 }),
    ]),
    circ(P(zx, zy), 78, undefined, { stroke: 'ink', w: 1 }),
    circ(P(x0 + uz * R, yM - g - 4), 29, undefined, { stroke: 'ink', w: 0.8, dash: '3 2' }),
    line([P(x0 + uz * R + 29, yM - g - 6), P(zx - 77, zy + 8)], 'ink', 0.6, { op: 0.6 }),
    txt(zx, zy + 94, `Detail ${r3(mag)}:1, engraving filled ${Math.round(fill * 100)} %`, 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Axial section',
    phase: p < 0.2 ? 'punch approaches the trapped blank' : rNow < 1 ? 'blank upsets to the collar' : fill < 0.97 ? 'surface rises into the engraving' : lift > 0 ? 'die opens, coin is ejected' : 'full pressure complete',
    stages: [
      ['Close', 0.2],
      ['Upset to collar, then fill relief', 0.8],
      ['Dwell', 0.86],
      ['Open', 1],
    ],
    hud: [
      ['Die pressure (typical)', pY > 0 ? `≈ ${r3(Math.min(5.6, pY))} · Y_f` : 'none'],
      ['Relief filled', `${Math.round(fill * 100)} %`],
      ['Flash / lubricant', 'none: trapped lubricant would mark the surface'],
      ['Scale', 'engraving depth enlarged'],
    ],
    probe: {
      material: [{ pts: [...prof.map((q) => P(q.u * R, -q.z)), P(rNow * R, -z(rNow)), P(rNow * R, 0), P(0, 0)], kind: 'revolve', axisX: 0 }],
      rigid: { collar: 2 * R },
    },
  };
}

// ───────────────────────────── cogging ─────────────────────────────

function coggingScene(p: number): Scene {
  const { xd, b, h0, h1, spread, lam, bites, i, u, squeeze, h, xr, xl, xB, xZoneR, forgedLen, head, virgin, yb, ya, bar, yTool, w0, w1 } = coggingFrame(p);
  const shapes: Shape[] = [
    poly(bar, 'hot', { stroke: 'edge', w: 1.1 }),
    poly([P(xl, yTool), P(xr, yTool), P(xr, yTool - 52), P(xl, yTool - 52)], 'tool', { stroke: 'edge', w: 1.2 }),
    box(xl - 12, yTool - 84, b + 24, 32, 'steel', { stroke: 'edge' }),
    box(xd - 16, yTool - 240, 32, 156, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(xl, yb, b, 44, 'tool2', { stroke: 'edge', w: 1.2 }),
    box(xl - 60, yb + 44, b + 120, 26, 'die', { stroke: 'edge' }),
    // manipulator tongs hold the virgin end
    ...[-1, 1].map((sg) => poly([P(xZoneR + virgin - 36, ya + sg * (h0 / 2)), P(xZoneR + virgin + 14, ya + sg * (h0 / 2)), P(xZoneR + virgin + 60, ya + sg * 12), P(xZoneR + virgin + 60, ya + sg * 22), P(xZoneR + virgin + 16, ya + sg * (h0 / 2 + 10)), P(xZoneR + virgin - 36, ya + sg * (h0 / 2 + 10))], 'steel', { stroke: 'edge' })),
    box(xZoneR + virgin + 52, ya - 24, 400, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    ...(squeeze > 0 && squeeze < 1 ? [vec(P(xl - 28, yTool - 66), P(xl - 28, yTool - 26), 'force', undefined, 2.4), txt(xl - 38, yTool - 42, 'F', 'end'), vec(P(xB - forgedLen - head - 8, cy + 8), P(xB - forgedLen - head - 40, cy + 8), 'velocity')] : []),
    ...(u < 0.22 && i > 0 ? [vec(P(xZoneR + 120, yb + 26), P(xZoneR + 70, yb + 26), 'velocity', 'feed')] : []),
    dim(P(xl, yb + 70), P(xr, yb + 70), -14, 'bite b'),
    ...inset(14, 6, 140, 100, 'Cross-section', [
      box(84 - w1 / 2, 52 - h1 / 3.2, w1, h1 / 1.6, 'hot', { stroke: 'edge' }),
      box(84 - w0 / 2, 52 - h0 / 3.2, w0, h0 / 1.6, 'none', { stroke: 'ink', dash: '4 3', w: 0.9 }),
      txt(84, 96, 'dashed: before', 'middle', 'note'),
    ]),
  ];
  return {
    shapes,
    view: 'Side view, flat dies',
    phase: u < 0.22 ? 'manipulator advances the bar one bite' : squeeze < 1 ? 'press stroke' : 'die lifts',
    stages: Array.from({ length: bites }, (_, k) => [`Bite ${k + 1}`, (k + 1) / bites] as [string, number]),
    hud: [
      ['Height under the die', `${Math.round((h / h0) * 100)} % of h₀`],
      ['Elongation per bite', `λ = (h₀/h₁)^(1−S) = ${r3(lam)}`],
      ['Spread coefficient S', `${spread}`],
      ['Why small bites', 'contact area b·w stays small, so a modest press forges a large ingot'],
    ],
    probe: { rigid: { dieWidth: b }, gaps: { lowerDie: 0 } },
  };
}

// ───────────────────────────── three-high mill ─────────────────────────────

function threeHighScene(p: number): Scene {
  const { xr, R, h0, h1, h2, yMid, y1, y2, bar, spinPx, aTop, aMid, tableR, tableL } = threeHighFrame(p);
  const table = (xa: number, n: number, y: number): Shape[] => [
    box(xa - 14, y + 18, n * 34 + 4, 8, 'steel', { stroke: 'edge' }),
    ...Array.from({ length: n }, (_, i) => i).flatMap((i) => roll(P(xa + i * 34, y + 8), 8, (spinPx / 8 / DEG) * (p < 0.5 ? 1 : -1) * 0.4, { neck: 2 })),
  ];
  const shapes: Shape[] = [
    ...table(60, 8, tableL),
    ...table(468, 8, tableR),
    poly(bar, 'hot', { stroke: 'edge', w: 1.1 }),
    ...roll(P(xr, yMid - 2 * R - h1), R, aTop),
    ...roll(P(xr, yMid), R, aMid),
    ...roll(P(xr, yMid + 2 * R + h2), R, aTop),
    ...rotArrow(P(xr, yMid - 2 * R - h1), R + 8, -0.7, -1.6),
    ...rotArrow(P(xr, yMid), R + 8, -2.5, -1.9),
    ...rotArrow(P(xr, yMid + 2 * R + h2), R + 8, 2.4, 1.5),
    p < 0.42 ? vec(P(236, y1 - 34), P(290, y1 - 34), 'velocity', 'Pass 1') : p >= 0.56 ? vec(P(524, y2 - 34), P(470, y2 - 34), 'velocity', 'Pass 2') : vec(P(740, y1 + 20), P(740, y2), 'velocity'),
    lead(P(670, tableR + 22), P(690, 296), 'Elevating roller table', 'middle'),
  ];
  return {
    shapes,
    view: 'Side view',
    phase: p < 0.42 ? 'pass 1 between the top and middle rolls' : p < 0.56 ? 'table lowers the bar' : 'pass 2 between the middle and bottom rolls',
    stages: [
      ['Pass 1 →', 0.42],
      ['Lower table', 0.56],
      ['Pass 2 ←', 1],
    ],
    hud: [
      ['Thickness', p < 0.56 ? 'h₀ → h₁ (−31 %)' : 'h₁ → h₂ (−33 %)'],
      ['Length', `L₁ = L₀·h₀/h₁ = ${r3(h0 / h1)} L₀, L₂ = ${r3(h0 / h2)} L₀`],
      ['Roll rotation', 'never reversed: the middle roll serves both passes'],
    ],
    probe: { material: [{ pts: bar, kind: 'plane' }], rigid: { roll: R } },
  };
}

// ───────────────────────────── planetary mill ─────────────────────────────

function planetaryScene(p: number): Scene {
  const { xr, Rb, rw, Re, h0, h1, b, map, feed, xNose, out, n, thB, thC, spin, Rf, aF } = planetaryFrame(p);
  const side = (s: 1 | -1): Shape[] => {
    const c = P(xr, cy - s * (h1 / 2 + Re));
    const out2: Shape[] = [...roll(c, Rb, (-s * thB) / DEG, { neck: 18 }), circ(c, Rb + rw, undefined, { stroke: 'edge', w: 0.8, dash: '3 3', op: 0.6 })];
    for (let i = 0; i < n; i++) {
      const a = -s * thC + (i * TAU) / n;
      const q = P(c.x + (Rb + rw) * Math.cos(a), c.y + (Rb + rw) * Math.sin(a));
      out2.push(circ(q, rw - 0.4, 'tool', { stroke: 'edge', w: 1, ball: true }));
      const sp = s * spin;
      out2.push(line([q, P(q.x + (rw - 2) * Math.cos(sp), q.y + (rw - 2) * Math.sin(sp))], 'accent', 1.4));
    }
    return out2;
  };
  const shapes: Shape[] = [
    axis(P(14, cy), P(746, cy)),
    poly(out, 'hot', { stroke: 'edge', w: 1.1 }),
    ...sectionLines(map, feed, 12, 24, xNose - 4, (x) => cy - b.half(x) + 1.5, (x) => cy + b.half(x) - 1.5, 0.55),
    ...side(1),
    ...side(-1),
    ...roll(P(150, cy - h0 / 2 - Rf), Rf, aF),
    ...roll(P(150, cy + h0 / 2 + Rf), Rf, -aF),
    ...rotArrow(P(xr, cy - h1 / 2 - Re), 34, -0.6, -2.4),
    ...rotArrow(P(xr, cy + h1 / 2 + Re), 34, 0.6, 2.4),
    lead(P(150, cy - h0 / 2 - 2 * Rf + 6), P(150, 30), 'Feed rolls push the slab', 'middle'),
    lead(P(xr - 62, cy - 74), P(xr - 104, 66), 'Planet (work) rolls in a cage', 'end'),
    lead(P(xr + 30, 62), P(xr + 92, 40), 'Driven backing roll', 'start'),
    vec(P(44, cy + 48), P(62, cy + 48), 'velocity', undefined),
    txt(66, cy + 51, 'v₀', 'start'),
    vec(P(600, cy + 24), P(690, cy + 24), 'velocity', undefined),
    txt(696, cy + 27, `v₁ = ${r3(h0 / h1)} v₀`, 'start'),
  ];
  return {
    shapes,
    view: 'Side view',
    phase: 'each planet roll takes a thin slice of the slab',
    stages: [['One continuous hot pass', 1]],
    hud: [
      ['Reduction in one pass', `${Math.round((1 - h1 / h0) * 100)} % (h₀/h₁ = ${r3(h0 / h1)})`],
      ['Cage speed', 'ω_c = ω_b·R_b / 2(R_b + r_w)'],
      ['Bite angle α', `${Math.round(b.alpha / DEG)}°, far above tan⁻¹μ, so the slab must be pushed in`],
    ],
    probe: { front: feed, gaps: { envelope: Math.hypot(b.top[5].x - xr, b.top[5].y - (cy - h1 / 2 - Re)) - Re }, rigid: { planet: rw } },
  };
}

// ───────────────────────────── tube rolling ─────────────────────────────

function tubeRollingScene(p: number): Scene {
  const { xr, ro0, ri0, ro1, rm, R, b, ri, map, lam, feed, xTail, xNose, up, a } = tubeRollingFrame(p);
  // inset: roller leveller, alternating bending that decays to flat
  const ix = 566;
  const iy = 74;
  const amp = (x: number) => 7 * clamp(1 - x / 150, 0, 1) ** 1.1;
  const wave = Array.from({ length: 49 }, (_, i) => {
    const x = (i * 176) / 48;
    return P(ix + x, iy + amp(x) * Math.cos((x * Math.PI) / 26));
  });
  const lvl: Shape[] = [line(wave, 'fresh', 4.5), line(wave.map((q) => P(q.x, q.y - 2.4)), 'shade', 0.8), line(wave.map((q) => P(q.x, q.y + 2.4)), 'shade', 0.8)];
  for (let i = 0; i < 6; i++) {
    const x = i * 26 + 1;
    const s = i % 2 === 0 ? -1 : 1;
    const yS = iy - s * -1 * 0 + amp(x) * Math.cos((x * Math.PI) / 26);
    lvl.push(...roll(P(ix + x, yS + (i % 2 === 0 ? 1 : -1) * 13.5), 10.5, (i % 2 === 0 ? 1 : -1) * (p * 900), { neck: 2.5 }));
  }
  const shapes: Shape[] = [
    axis(P(14, cy), P(746, cy)),
    box(80, cy - rm, 560, 2 * rm, 'steel', { cyl: 'x', stroke: 'edge', w: 1 }),
    poly(up, 'work', { stroke: 'shade', w: 1.2 }),
    poly(mirrorY(up, cy), 'work', { stroke: 'shade', w: 1.2 }),
    ...sectionLines(map, feed, 16, xTail + 2, xNose - 2, (x) => cy - b.half(x) + 1, (x) => cy - ri(x) - 1),
    ...sectionLines(map, feed, 16, xTail + 2, xNose - 2, (x) => cy + ri(x) + 1, (x) => cy + b.half(x) - 1),
    ...roll(b.center, R, a),
    ...roll(P(xr, cy + ro1 + R), R, -a),
    ...rotArrow(b.center, 44, -0.7, -2.2),
    ...rotArrow(P(xr, cy + ro1 + R), 44, 0.7, 2.2),
    lead(P(600, cy), P(622, cy + 54), 'Mandrel bar', 'start'),
    lead(P(xr + 52, cy + ro1 + R - 20), P(xr + 120, 282), 'Grooved roll', 'start'),
    vec(P(44, cy + 60), P(80, cy + 60), 'velocity'),
    txt(86, cy + 63, 'v₀', 'start'),
    ...inset(540, 12, 208, 108, 'Roller leveller (alternating bending)', lvl),
  ];
  return {
    shapes,
    view: 'Axial section',
    phase: 'bore sinks onto the mandrel, then the wall is thinned',
    stages: [['Sink and reduce the wall in one pass', 1]],
    hud: [
      ['Elongation λ = A₀/A₁', `${r3(lam)}`],
      ['Wall', `t₁/t₀ = ${r3((ro1 - rm) / (ro0 - ri0))}`],
      ['Outside Ø', `D₁/D₀ = ${r3(ro1 / ro0)}`],
      ['Exit speed', `${r3(lam)} × v₀`],
    ],
    probe: {
      material: [{ pts: up, kind: 'revolve', axisY: cy }],
      front: xNose,
      gaps: { topRoll: Math.hypot(b.top[4].x - b.center.x, b.top[4].y - b.center.y) - R, mandrel: ri(xr) - rm },
      rigid: { roll: R },
    },
  };
}

// ───────────────────────────── porthole extrusion ─────────────────────────────

function portholeExtrusionScene(p: number): Scene {
  const { Rc, xF, xP, xW, ro, rm, ratio, push, xRam, front, outer, inner, billet, full, map, dieHalf, mandrel } = portholeFrame(p);
  // material clock: axial flow map with the true section areas
  const streams: Shape[] = [];
  for (const s of [-1, 1])
    for (const f of [0.18, 0.5, 0.82]) {
      const y = (x: number) => {
        const i = inner(x);
        const o = outer(x);
        // equal-volume stream lines
        return cy + s * Math.sqrt(i * i + f * (o * o - i * i));
      };
      const xs = Array.from({ length: 60 }, (_, k) => lerp(xRam + 2, Math.min(front, 752), k / 59));
      streams.push(line(xs.map((x) => P(x, y(x))), 'shade', 0.7, { op: 0.55 }));
      for (let k = -2; k < 30; k++) {
        const q0 = k * 15 + push;
        const xa = map.x(q0);
        const xb = map.x(q0 + 5);
        if (xa > xRam + 3 && xb < Math.min(front, 752)) streams.push(line([P(xa, y(xa)), P((xa + xb) / 2, y((xa + xb) / 2)), P(xb, y(xb))], 'ink', 1.7, { op: 0.7, cap: 'round' }));
      }
    }
  const ex = 662;
  const ey = 71;
  const port = (a: number) => [...arcPts(ex, ey, 38, a - 0.6, a + 0.6, 10), ...arcPts(ex, ey, 18, a + 0.52, a - 0.52, 8)];
  const shapes: Shape[] = [
    axis(P(14, cy), P(746, cy)),
    poly(full, 'hot', { stroke: 'edge', w: 1.1 }),
    ...streams,
    box(96, cy - Rc - 34, xF - 96, 34, 'die', { stroke: 'edge', w: 1.2 }),
    box(96, cy + Rc, xF - 96, 34, 'die2', { stroke: 'edge', w: 1.2 }),
    poly(dieHalf, 'tool', { stroke: 'edge', w: 1.2 }),
    poly(mirrorY(dieHalf, cy), 'tool2', { stroke: 'edge', w: 1.2 }),
    poly(mandrel, 'tool', { stroke: 'edge', w: 1.2 }),
    box(xRam - 12, cy - Rc + 1, 12, 2 * Rc - 2, 'tool', { stroke: 'edge' }),
    box(-20, cy - Rc + 12, xRam + 8, 2 * Rc - 24, 'steel', { cyl: 'x', stroke: 'edge' }),
    vec(P(26, cy), P(26 + 46, cy), 'force', undefined, 2.4),
    lead(P((xP + xW) / 2, cy + 40), P(404, 296), 'Weld chamber: streams rejoin under pressure', 'middle'),
    lead(P(330, cy), P(250, cy + 128), 'Mandrel carried by the bridge', 'end'),
    ...(front > 560 ? [dim(P(540, cy - ro), P(540, cy - rm), 0.1, 't')] : []),
    ...inset(602, 4, 120, 118, 'Bridge face: 4 ports', [
      circ(P(ex, ey), 46, 'tool', { stroke: 'edge', w: 1.1 }),
      ...[0, 1, 2, 3].map((k) => poly(port((k * TAU) / 4 + TAU / 8), 'hot', { stroke: 'edge', w: 0.9 })),
      circ(P(ex, ey), 9.5, 'tool2', { stroke: 'edge' }),
    ]),
  ];
  return {
    shapes,
    view: 'Axial section through the ports',
    phase: 'billet splits at the bridge, welds in the chamber and leaves as a tube',
    stages: [['Steady extrusion (ports full)', 1]],
    hud: [
      ['Extrusion ratio A₀/A_f', `${r3(ratio)}`],
      ['Product speed', `${r3(ratio)} × ram speed`],
      ['Seams', '4 longitudinal pressure welds (no air, no lubricant in the chamber)'],
      ['Alloys', 'mainly aluminium: it welds clean in the solid state'],
    ],
    probe: { material: [{ pts: billet, kind: 'revolve', axisY: cy }], front, rigid: { mandrel: rm } },
  };
}

// ───────────────────────────── bundle drawing ─────────────────────────────

function bundleDrawingScene(p: number): Scene {
  const { R0, R1, xa, xb, xLand, f, map, lam, feed, xT, xN, xs, outer, fil, rf, die, holder } = bundleDrawingFrame(p);
  const section = (c: Pt, R: number): Shape[] => {
    const out: Shape[] = [circ(c, R, 'copper', { stroke: 'edge', w: 1 })];
    for (let ring = 0; ring <= 2; ring++) {
      const n = ring === 0 ? 1 : ring * 6;
      for (let i = 0; i < n; i++) {
        const a = (i * TAU) / n + ring * 0.26;
        out.push(circ(P(c.x + ring * 0.36 * R * Math.cos(a), c.y + ring * 0.36 * R * Math.sin(a)), rf * R, 'fresh', { stroke: 'shade', w: 0.7 }));
      }
    }
    return out;
  };
  const shapes: Shape[] = [
    axis(P(10, cy), P(748, cy)),
    poly(outer, 'copper', { stroke: 'edge', w: 1.2 }),
    ...fil.map((u) => poly([...xs.map((x) => P(x, cy + (u - rf) * R0 * f(x))), ...xs.map((x) => P(x, cy + (u + rf) * R0 * f(x))).reverse()], 'fresh', { stroke: 'shade', w: 0.8 })),
    ...sectionLines(map, feed, 18, xT + 2, xN - 2, (x) => cy - R0 * f(x) + 1, (x) => cy + R0 * f(x) - 1, 0.4),
    poly(die, 'tool', { stroke: 'edge', w: 1.2 }),
    poly(mirrorY(die, cy), 'tool2', { stroke: 'edge', w: 1.2 }),
    poly(holder, 'die2', { stroke: 'edge' }),
    poly(mirrorY(holder, cy), 'die', { stroke: 'edge' }),
    box(xN - 12, cy - 40, 30, 80, 'steel', { stroke: 'edge' }),
    vec(P(xN + 20, cy), P(xN + 66, cy), 'force', undefined, 2.4),
    txt(xN + 42, cy - 10, 'F'),
    dim(P(60, cy - R0), P(60, cy + R0), -14, 'D₀'),
    ...(xN > 488 ? [dim(P(Math.min(560, xN - 28), cy - R1), P(Math.min(560, xN - 28), cy + R1), 0.1, 'D₁')] : []),
    lead(P(120, cy + R0 - 2), P(120, cy + 84), 'Soluble sheath / matrix (e.g. Cu)', 'middle'),
    lead(P(206, cy - 0.36 * R0), P(190, cy - 82), 'Filaments', 'middle'),
    lead(P(xa + 50, cy - 64), P(xa + 46, 18), 'Conical die', 'middle'),
    ...section(P(508, 60), 36),
    ...section(P(598, 60), 26),
    vec(P(552, 60), P(566, 60), 'ink'),
    txt(552, 108, 'Bundle section before / after one die', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Axial section',
    phase: 'sheath and filaments are reduced together',
    stages: [['Drawing pass (repeated, then the matrix is dissolved)', 1]],
    hud: [
      ['Area reduction per die', `${Math.round((1 - 1 / lam) * 100)} %`],
      ['Filament Ø', `d₁ = d₀·D₁/D₀ = ${r3(R1 / R0)} d₀`],
      ['After 10 dies', `d = ${r3(Math.pow(R1 / R0, 10))} d₀, down to a few µm`],
    ],
    probe: { front: feed, gaps: { die: Math.abs(R0 * f(xb) - R1) }, rigid: { land: xLand - xb } },
  };
}


export const BULKX_SCENES: Record<BulkXMode, (p: number) => Scene> = {
  swaging: swagingScene,
  roll_forging: rollForgingScene,
  skew_rolling: skewRollingScene,
  coining: coiningScene,
  cogging: coggingScene,
  three_high: threeHighScene,
  planetary: planetaryScene,
  tube_rolling: tubeRollingScene,
  porthole_extrusion: portholeExtrusionScene,
  bundle_drawing: bundleDrawingScene,
};
