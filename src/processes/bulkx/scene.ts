/**
 * Bulk-deformation gallery. Every scene is drawn from conserved geometry: section areas and speeds
 * satisfy A·v = const, rolls turn without slip on the stock and tools touch the surface they form.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { flowMap, spinDeg } from '../../core/kinematics';
import { clamp, lerp } from '../../core/numeric';
import { mirrorY, rect, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, bite, box, circ, clipTo, dim, inset, lead, line, mod, poly, roll, rotArrow, sectionLines, symmetric, txt, vec } from '../../core/tech';

export const VW = 760;
export const VH = 320;
const cy = 160;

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
  const ro0 = 34;
  const ri0 = 21;
  const ro1 = 25;
  const rm = 15; // mandrel
  const xa = 215; // die cone starts
  const xb = 300; // land starts
  const xc = 352; // die exit
  const a0 = ro0 ** 2 - ri0 ** 2;
  const a1 = ro1 ** 2 - rm ** 2;
  const lam = a0 / a1;
  const ro = (x: number) => (x <= xa ? ro0 : x >= xb ? ro1 : lerp(ro0, ro1, (x - xa) / (xb - xa)));
  const ri = (x: number) => (x <= xa ? ri0 : x >= xb ? rm : lerp(ri0, rm, (x - xa) / (xb - xa)));
  const pts = Array.from({ length: 13 }, (_, i) => {
    const x = lerp(xa, xb, i / 12);
    return { x, a: ro(x) ** 2 - ri(x) ** 2 };
  });
  const map = flowMap({ pts });
  const feed = p * 92;
  const xTail = 34 + feed;
  const xNose = map.x(feed + map.q(xc + 6));

  // spindle: 4 dies, 12 rollers → 12 blows per relative turn; dies close when the backers ride over the rollers
  const nRoll = 12;
  const theta = p * TAU * 2;
  const open = 4.2 * 0.5 * (1 - Math.cos(nRoll * theta));
  const xs = [xTail, ...pts.map((q) => q.x).filter((x) => x > xTail), xc, xNose];
  const up = [...xs.map((x) => P(x, cy - ro(x))), ...xs.map((x) => P(x, cy - ri(x))).reverse()];
  const dieTop = [P(xa - 18, cy - ro0 - 14), P(xa, cy - ro0), P(xb, cy - ro1), P(xc, cy - ro1), P(xc + 10, cy - ro1 - 8), P(xc + 10, cy - 92), P(xa - 18, cy - 92)].map((q) => P(q.x, q.y - open));
  const backer = rect(xa - 2, cy - 112 - open, 138, 20);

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
    vec(P(xTail - 4, cy + 58), P(xTail + 38, cy + 58), 'velocity', undefined),
    txt(xTail + 44, cy + 61, 'feed v₀', 'start'),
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
      ['Blow', `${Math.floor(p * 24) + 1} of 24 shown (real machines: 1000–3000 /min)`],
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
  const xr = 400;
  const C = 88; // half distance of the roll axes
  const h0 = 44;
  const S = 190; // rolled length (arc of the segments)
  const hAt = (s: number) => (s < 12 ? lerp(h0, 34, s / 12) : lerp(34, 16, (s - 12) / (S - 12)));
  const inserted = clamp(p / 0.14, 0, 1);
  const s = clamp((p - 0.14) / 0.72, 0, 1) * S;
  const out = clamp((p - 0.86) / 0.14, 0, 1);
  // consumed entry length ∫h/h0 ds
  const N = 60;
  let used = 0;
  let total = 0;
  for (let i = 0; i < N; i++) {
    const sm = ((i + 0.5) * S) / N;
    const d = (hAt(sm) / h0) * (S / N);
    total += d;
    if (sm < s) used += d;
  }
  const tail = 26;
  const rem = total - used + tail;
  const L0 = 150;
  const dx = -(1 - inserted) * 190 - out * 60;
  const Rm = C - 13;
  const xJ = xr - s + dx; // joint between the original bar and the rolled part
  const top: Pt[] = [P(xJ - L0, cy - h0 / 2), P(xJ, cy - h0 / 2)];
  for (let i = 0; i <= 40; i++) {
    const q = (s * i) / 40;
    top.push(P(xr - s + q + dx, cy - hAt(q) / 2));
  }
  const hn = hAt(s);
  // right of the roll axes the stock lies on the arriving segment surface up to the entry height
  if (s > 0) {
    let vBite = 0;
    let x1 = xr;
    let y1 = hn / 2;
    for (let i = 1; i <= 40; i++) {
      const q = s + i * 1.5;
      const a = (q - s) / Rm;
      const R = C - hAt(Math.min(q, S)) / 2;
      const x = xr + R * Math.sin(a);
      const y = Math.min(h0 / 2, C - R * Math.cos(a));
      vBite += (x - x1) * (y + y1);
      x1 = x;
      y1 = y;
      top.push(P(x + dx, cy - y));
      if (y >= h0 / 2) break;
    }
    top.push(P(x1 + Math.max(0, rem - vBite / h0) + dx, cy - h0 / 2));
  } else if (rem > 0.5) top.push(P(xr + dx, cy - h0 / 2), P(xr + rem + dx, cy - h0 / 2));
  const bar = symmetric(top, cy);
  const r0 = 50;
  const spinS = s + out * 60 - (1 - inserted) * 60;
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
  const rolling = s > 0 && s < S;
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
  const r0 = 27;
  const x0 = 190;
  const cells = 7; // grooves engaged
  // cell q (0 entry … cells exit): profile r = r0·√(1 − |ξ|ⁿ), n from a cylinder to n = 2 (sphere); length from volume
  const nAt = (q: number) => 2 + 26 * Math.pow(1 - clamp(q / (cells - 0.8), 0, 1), 2.6);
  const p0 = (4 / 3) * r0; // bar length per ball: π r0² p0 = 4/3 π r0³
  const lenAt = (q: number) => (p0 * (nAt(q) + 1)) / nAt(q);
  const gapAt = (q: number) => 4 * clamp((q - 1.2) / 4, 0, 1);
  const adv = p * 9;
  const fr = mod(adv, 1);
  // positions of the cell centres at phase fr
  const X = (q: number) => {
    let x = x0;
    const N = 40;
    for (let i = 0; i < N; i++) {
      const qm = ((i + 0.5) * q) / N;
      x += ((lenAt(qm) + gapAt(qm)) * q) / N;
    }
    return x;
  };
  const xEnd = X(cells);
  const rollTop: Pt[] = [];
  const work: Shape[] = [];
  const balls: Shape[] = [];
  const cellsDrawn: { xm: number; a: number; n: number; q: number }[] = [];
  for (let k = 0; k <= cells + 3; k++) {
    const q = k - 1 + fr;
    const qq = Math.max(0, q + 0.5);
    const xm = X(qq);
    if (q < -0.5) continue;
    const n = nAt(qq);
    cellsDrawn.push({ xm, a: lenAt(qq) / 2, n, q: qq });
  }
  const barPts: Pt[] = [P(20, cy - r0), P(Math.max(21, (cellsDrawn[0]?.xm ?? x0) - (cellsDrawn[0]?.a ?? 0)), cy - r0)];
  for (const c of cellsDrawn) {
    const pts: Pt[] = [];
    for (let i = 0; i <= 22; i++) {
      const xi = -1 + (2 * i) / 22;
      pts.push(P(c.xm + xi * c.a, cy - r0 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(xi), c.n)))));
    }
    if (c.q < cells - 0.8) {
      const neck = r0 * clamp(1 - c.q / (cells - 1.6), 0.06, 1);
      barPts.push(...pts.map((v) => P(v.x, Math.min(v.y, cy - neck))));
    } else {
      balls.push(circ(P(c.xm, cy), r0, 'hot', { stroke: 'edge', w: 1 }));
    }
    if (c.q > 0.4 && c.q < cells) rollTop.push(...pts.map((v) => P(v.x, v.y)));
  }
  work.push(poly(symmetric(barPts, cy), 'hot', { stroke: 'edge', w: 1 }));
  const xa = rollTop[0]?.x ?? x0;
  const xz = rollTop[rollTop.length - 1]?.x ?? xEnd;
  const rollPoly = clipTo(rect(x0 - 8, 0, xEnd - x0 + 16, VH), [
    poly([P(xa - 60, cy - r0), ...rollTop, P(xz + 40, cy - r0), P(xz + 40, 44), P(xa - 60, 44)], 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    poly([P(xa - 60, cy + r0), ...mirrorY(rollTop, cy), P(xz + 40, cy + r0), P(xz + 40, 276), P(xa - 60, 276)], 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    // helical ridges on the roll bodies
    ...cellsDrawn.filter((c) => c.q > 0 && c.q < cells + 0.5).flatMap((c) => [line([P(c.xm + c.a, cy - 3), P(c.xm + c.a - 16, 44)], 'edge', 0.9, { op: 0.65 }), line([P(c.xm + c.a, cy + 3), P(c.xm + c.a - 16, 276)], 'edge', 0.9, { op: 0.65 })]),
  ]);
  const ang = adv * 180;
  const ex = 688;
  const shapes: Shape[] = [
    axis(P(16, cy), P(744, cy)),
    rollPoly,
    box(x0 - 34, 70, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(xEnd + 8, 70, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(x0 - 34, 202, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(xEnd + 8, 202, 26, 48, 'frame', { cyl: 'x', stroke: 'edge' }),
    ...work,
    ...balls,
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

/** Engraving depth 0..1 over the half width u = 0 (centre) … 1 (rim). */
function relief(u: number): number {
  const b = (c: number, w: number, h: number) => h * clamp(1.25 * (1 - Math.abs(u - c) / w), 0, 1);
  return Math.max(b(0.93, 0.07, 1), b(0.0, 0.12, 0.85), b(0.24, 0.07, 0.6), b(0.42, 0.06, 0.9), b(0.56, 0.05, 0.55), b(0.74, 0.07, 0.75));
}

function coiningScene(p: number): Scene {
  const x0 = 300;
  const R = 150;
  const A = 12; // engraving depth (enlarged)
  const yB = 190; // mid-plane of the coin is kept at yM
  const approach = clamp(p / 0.2, 0, 1);
  const press = clamp((p - 0.2) / 0.6, 0, 1);
  const lift = clamp((p - 0.86) / 0.14, 0, 1);
  const r0 = R * 0.93;
  const N = 120;
  const us = Array.from({ length: N + 1 }, (_, i) => i / N);
  // axisymmetric volume of one half (above the mid-plane): ∫ z·u du
  const vol = (z: (u: number) => number) => us.slice(1).reduce((s, u, i) => s + ((z(u) + z(us[i])) / 2) * ((u + us[i]) / 2) * (u - us[i]), 0);
  const gEnd = 13; // half-gap between the die lands at the end
  const Vh = vol((u) => gEnd + A * relief(u)); // the filled coin
  const hBlank = (2 * Vh) / (r0 / R) ** 2 / 1; // blank half height with radius r0 (V = h·u²/2)
  const g0 = hBlank;
  const g = lerp(g0, gEnd, press);
  // the blank first spreads to the collar, then the surface rises into the engraving up to level c
  const rNow = Math.min(1, (r0 / R) * Math.sqrt(hBlank / g));
  let lo = g;
  let hi = g + A + 0.01;
  for (let i = 0; i < 30; i++) {
    const c = (lo + hi) / 2;
    if (vol((u) => (u > rNow ? 0 : Math.min(g + A * relief(u), c))) < Vh) lo = c;
    else hi = c;
  }
  const c = (lo + hi) / 2;
  const z = (u: number) => Math.min(g + A * relief(u), c);
  const fill = clamp((c - g) / A, 0, 1);
  const yM = yB - 20;
  const prof = us.filter((u) => u <= rNow + 1e-9).map((u) => ({ u, z: z(u) }));
  const right = prof.map((q) => P(x0 + q.u * R, yM - q.z));
  right.push(P(x0 + rNow * R, yM - z(rNow)));
  const upper = [...right.map((q) => P(2 * x0 - q.x, q.y)).reverse(), ...right];
  const coin = [...upper, ...upper.map((q) => P(q.x, 2 * yM - q.y)).reverse()];
  const dy = (1 - approach) * 46 + lift * 50;
  const face = us.map((u) => P(x0 + u * R, yM - g - A * relief(u) - dy));
  const faceFull = [...face.map((q) => P(2 * x0 - q.x, q.y)).reverse(), ...face];
  const dieTop = [...faceFull, P(x0 + R, 40 - dy + 10), P(x0 - R, 40 - dy + 10)];
  const faceB = us.map((u) => P(x0 + u * R, yM + g + A * relief(u)));
  const faceBFull = [...faceB.map((q) => P(2 * x0 - q.x, q.y)).reverse(), ...faceB];
  const dieBot = [...faceBFull, P(x0 + R, 284), P(x0 - R, 284)];
  const pY = press <= 0 ? 0 : 1 + 0.6 * press + 4 * fill ** 2;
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
    phase: p < 0.2 ? 'punch approaches the trapped blank' : rNow < 1 ? 'blank upsets to the collar' : fill < 0.97 ? 'surface rises into the engraving' : lift > 0 ? 'die opens, coin is ejected' : 'full pressure, relief complete',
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
  const xd = 350;
  const b = 74; // die width
  const h0 = 84;
  const h1 = 56;
  const spread = 0.3; // coefficient of spread: ln(w1/w0) = S·ln(h0/h1)
  const lam = Math.pow(h0 / h1, 1 - spread);
  const m = b / lam; // virgin length taken per bite
  const bites = 6;
  const q = Math.min(bites - 1e-6, p * bites);
  const i = Math.floor(q);
  const u = q - i;
  const squeeze = clamp((u - 0.22) / 0.4, 0, 1);
  const feedU = clamp(u / 0.22, 0, 1) ** 2 * (3 - 2 * clamp(u / 0.22, 0, 1));
  const openU = clamp((u - 0.66) / 0.2, 0, 1);
  const h = lerp(h0, h1, squeeze);
  const lamNow = Math.pow(h0 / h, 1 - spread);
  const xr = xd + b / 2;
  const xl = xd - b / 2;
  // boundary between forged and virgin stock; feed moves everything left by m before each bite
  const feedShift = i === 0 ? 0 : (1 - feedU) * m;
  const xB = xr - m * lamNow + feedShift; // current zone left boundary
  const xZoneR = xr + feedShift;
  const forgedLen = i * b;
  const head = 34;
  const virgin = 330 - i * m;
  const s = 7;
  const top: Pt[] = [];
  // both dies indent the bar: its axis sinks during the stroke, the manipulator lifts it again before the next bite
  const yb = cy + h0 / 2; // face of the lower die
  const ya = yb - (squeeze < 1 ? h : lerp(h1, h0, openU)) / 2;
  const T = (x: number, hh: number) => P(x, ya - hh / 2);
  top.push(T(xB - forgedLen - head, h0));
  if (i > 0) top.push(T(xB - forgedLen - s, h0), T(xB - forgedLen, h1), T(xB, h1));
  if (squeeze > 0) top.push(T(xB + (i > 0 ? 0 : -s), i > 0 ? h1 : h0), T(xB, h), T(xZoneR, h), T(xZoneR + s, h0));
  else top.push(T(xB + s, h0));
  top.push(T(xZoneR + virgin, h0));
  const bar = [...top, ...mirrorY(top, ya).reverse()];
  const yTool = squeeze > 0 && openU === 0 ? yb - h : yb - h0 - 26 * (squeeze >= 1 ? openU : 1 - clamp((u - 0.12) / 0.1, 0, 1)) - (squeeze >= 1 ? -(h0 - h1) * (1 - openU) : 0);
  const w0 = 52;
  const w1 = w0 * Math.pow(h0 / h1, spread);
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

/** Strip of length L0·(h0 in) that has passed s px (entry side) through a gap at x = xr, moving in direction d. */
function passStrip(xr: number, yc: number, hi: number, ho: number, R: number, L0: number, s: number, d: 1 | -1): Pt[] {
  const b = bite(xr, yc, hi / 2, ho / 2, R, 12);
  const gapL = xr - b.xEntry;
  // volume per unit width inside the arc
  let vArc = 0;
  for (let i = 0; i < 24; i++) vArc += (2 * b.half(b.xEntry + ((i + 0.5) * gapL) / 24) * gapL) / 24;
  const V = hi * L0;
  // s = entry volume / hi that has crossed the entry plane
  const inV = Math.min(V, s * hi);
  const outL = Math.max(0, (Math.min(inV, V) - vArc) / ho);
  const tail = b.xEntry - (V - inV) / hi;
  const top: Pt[] = [];
  if (inV < V) top.push(P(tail, yc - hi / 2));
  if (inV > 0) {
    if (inV < vArc) {
      let acc = 0;
      top.push(P(b.xEntry, yc - hi / 2));
      for (let i = 0; i < 24 && acc < inV; i++) {
        const x = b.xEntry + ((i + 1) * gapL) / 24;
        acc += (2 * b.half(x) * gapL) / 24;
        top.push(P(x, yc - b.half(x)));
      }
    } else {
      top.push(...b.top, P(xr + outL, yc - ho / 2));
    }
  } else top.push(P(b.xEntry, yc - hi / 2));
  const pts = symmetric(top, yc);
  return d > 0 ? pts : pts.map((q) => P(2 * xr - q.x, q.y));
}

function threeHighScene(p: number): Scene {
  const xr = 380;
  const R = 44;
  const h0 = 26;
  const h1 = 18;
  const h2 = 12;
  const L0 = 150;
  const L1 = (L0 * h0) / h1;
  const yMid = 160;
  const y1 = yMid - R - h1 / 2;
  const y2 = yMid + R + h2 / 2;
  const run = 90;
  const u1 = clamp(p / 0.42, 0, 1);
  const uT = clamp((p - 0.42) / 0.14, 0, 1);
  const u2 = clamp((p - 0.56) / 0.44, 0, 1);
  // bar leads in, is rolled, then runs out on the table
  const strip1 = (u: number) => {
    const s = u * (L0 + run * 2) - run;
    const out = Math.max(0, s - L0);
    const pts = passStrip(xr, y1, h0, h1, R, L0, clamp(s, 0, L0), 1);
    const dx = s < 0 ? s : (out * h0) / h1;
    return pts.map((q) => P(q.x + dx, q.y));
  };
  const strip2 = (u: number) => {
    const s = u * (L1 + run * 1.4) - 60;
    const pts = passStrip(xr, y2, h1, h2, R, L1, clamp(s, 0, L1), -1);
    const dx = s < 0 ? -s : -Math.max(0, ((s - L1) * h1) / h2);
    return pts.map((q) => P(q.x + dx, q.y));
  };
  const end1 = strip1(1);
  const start2 = strip2(0);
  const x1 = Math.max(...end1.map((q) => q.x));
  const x2 = Math.max(...start2.map((q) => q.x));
  let bar: Pt[];
  if (p < 0.42) bar = strip1(u1);
  else if (p < 0.56) {
    const e = uT * uT * (3 - 2 * uT);
    const xa = lerp(x1, x2, e);
    const yy = lerp(y1, y2, e);
    bar = rect(xa - L1, yy - h1 / 2, L1, h1);
  } else bar = strip2(u2);
  const spinPx = p * 900;
  const aTop = spinDeg(spinPx, R, P(0, R), P(1, 0));
  const aMid = spinDeg(spinPx, R, P(0, -R), P(1, 0));
  const tableR = p < 0.42 ? y1 + h1 / 2 : p < 0.56 ? lerp(y1 + h1 / 2, y2 + h1 / 2, uT * uT * (3 - 2 * uT)) : y2 + h1 / 2;
  const tableL = p < 0.5 ? y1 + h0 / 2 : lerp(y1 + h0 / 2, y2 + h2 / 2, clamp((p - 0.5) / 0.1, 0, 1));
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
  const xr = 420;
  const Rb = 56;
  const rw = 9;
  const Re = Rb + 2 * rw;
  const h0 = 60;
  const h1 = 12;
  const b = bite(xr, cy, h0 / 2, h1 / 2, Re, 26);
  const map = flowMap({ pts: b.top.map((q) => ({ x: q.x, a: 2 * (cy - q.y) })) });
  const feed = p * 62;
  const xNose = 728;
  const out = symmetric([P(20, cy - h0 / 2), ...b.top, P(xNose, cy - h1 / 2)], cy);
  const n = 18;
  const thB = p * TAU * 1.6; // backing roll rotation
  const thC = (thB * Rb) / (2 * (Rb + rw)); // cage: planets roll between the backing roll and the slab
  const spin = (thC * (Re - rw)) / rw;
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
  const Rf = 34;
  const aF = spinDeg(feed, Rf, P(0, Rf), P(1, 0));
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
  const xr = 330;
  const ro0 = 40;
  const ri0 = 25;
  const ro1 = 31;
  const rm = 21;
  const R = 74;
  const b = bite(xr, cy, ro0, ro1, R, 20);
  const ri = (x: number) => (x <= b.xEntry ? ri0 : x >= xr ? rm : lerp(ri0, rm, clamp((x - b.xEntry) / ((xr - b.xEntry) * 0.45), 0, 1)));
  const map = flowMap({ pts: b.top.map((q) => ({ x: q.x, a: (cy - q.y) ** 2 - ri(q.x) ** 2 })) });
  const lam = (ro0 ** 2 - ri0 ** 2) / (ro1 ** 2 - rm ** 2);
  const feed = p * 92;
  const xTail = 28 + feed;
  const xNose = map.x(feed + map.q(xr + 14));
  const xs = [xTail, ...b.top.map((q) => q.x), xNose];
  const up = [...xs.map((x) => P(x, cy - b.half(x))), ...xs.map((x) => P(x, cy - ri(x))).reverse()];
  const sRoll = feed * lam * 0.97;
  const a = spinDeg(sRoll, R, P(0, R), P(1, 0));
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
  const Rc = 64;
  const xF = 300; // bridge face
  const xP = 366; // end of the ports
  const xW = 408; // end of the weld chamber
  const xL = 422; // die land exit
  const ro = 30;
  const rm = 19;
  const pi0 = 24; // port inner radius
  const po0 = 54;
  const ratio = (Rc * Rc) / (ro * ro - rm * rm);
  const push = p * 46;
  const xRam = 110 + push;
  const front = xL + 4 + push * ratio;
  const outer = (x: number) => (x <= xF ? Rc : x <= xP ? po0 : x <= xW - 8 ? 50 : x <= xW ? lerp(50, ro, (x - xW + 8) / 8) : ro);
  const inner = (x: number) => (x <= xF ? 0 : x <= xP ? pi0 : rm);
  const billet = [P(xRam, cy - Rc), P(xF, cy - Rc), P(xF, cy - po0), P(xP, cy - po0), P(xP, cy - 50), P(xW - 8, cy - 50), P(xW, cy - ro), P(front, cy - ro), P(front, cy - rm), P(xP + 8, cy - rm), P(xP, cy - pi0), P(xF, cy - pi0), P(xF - 12, cy), P(xRam, cy)];
  const full = [...billet, ...mirrorY(billet, cy).reverse()];
  // material clock: axial flow map with the true section areas
  const xsA = [xRam - push, xF - 14, xF, xP, xP + 6, xW - 8, xW, xL];
  const map = flowMap({ pts: xsA.map((x) => ({ x, a: outer(x) ** 2 - inner(x) ** 2 || Rc * Rc })) });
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
  const dieHalf = [P(xF, cy - Rc - 34), P(xL + 26, cy - Rc - 34), P(xL + 26, cy - ro - 10), P(xL, cy - ro), P(xW, cy - ro), P(xW - 8, cy - 50), P(xP, cy - 50), P(xP, cy - po0), P(xF, cy - po0)];
  const mandrel = [P(xF - 12, cy), P(xF, cy - pi0), P(xP, cy - pi0), P(xP + 8, cy - rm), P(xL + 2, cy - rm), P(xL + 2, cy + rm), P(xP + 8, cy + rm), P(xP, cy + pi0), P(xF, cy + pi0)];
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
  const R0 = 46;
  const R1 = 33;
  const xa = 300;
  const xb = 384;
  const xLand = 408;
  const f = (x: number) => (x <= xa ? 1 : x >= xb ? R1 / R0 : lerp(1, R1 / R0, (x - xa) / (xb - xa)));
  const pts = Array.from({ length: 13 }, (_, i) => {
    const x = lerp(xa, xb, i / 12);
    return { x, a: f(x) ** 2 };
  });
  const map = flowMap({ pts });
  const lam = (R0 / R1) ** 2;
  const feed = p * 120;
  const xT = 16;
  const xN = 432 + feed * lam; // the gripper runs with the bundle: exit speed = feed speed · λ
  const xs = [xT, ...pts.map((q) => q.x), xLand, xN];
  const outer = symmetric(xs.map((x) => P(x, cy - R0 * f(x))), cy);
  const fil = [-0.72, -0.36, 0, 0.36, 0.72];
  const rf = 0.145; // filament radius / R0
  const die = [P(xa - 34, cy - R0 - 22), P(xa, cy - R0), P(xb, cy - R1), P(xLand, cy - R1), P(xLand + 22, cy - R1 - 16), P(xLand + 22, cy - 92), P(xa - 34, cy - 92)];
  const holder = [P(xa - 34, cy - 92), P(xLand + 22, cy - 92), P(xLand + 22, cy - 118), P(xa - 34, cy - 118)];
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
