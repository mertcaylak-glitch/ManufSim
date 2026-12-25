/**
 * Finishing gallery. Surface profiles evolve by simple removal laws (Preston, Faraday), tool traces follow
 * the real machine kinematics and every rolling or rotating part turns at its surface speed.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { clamp, lerp } from '../../core/numeric';
import { rect, rotate, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, TAU, axis, box, circ, clipTo, dim, flow, grain, hash, inset, lead, line, mod, poly, roll, rotArrow, scatter, swarf, txt, vec, wheel } from '../../core/tech';

export const VW = 760;
export const VH = 320;

export type AbrasiveXMode = 'dressing' | 'thread_grinding' | 'coated_abrasive' | 'honing' | 'superfinishing' | 'lapping' | 'cmp' | 'magnetic_polishing' | 'electropolishing';

const r3 = (v: number) => Number(v.toPrecision(3));
const ramp = (p: number, a: number, b: number) => clamp((p - a) / (b - a), 0, 1);
/** Repeatable ground-surface profile, −1..1. */
const rough = (x: number, s = 0) => 0.5 * Math.sin(x * 0.31 + s) + 0.32 * Math.sin(x * 0.77 + 1.3 + s * 2) + 0.18 * Math.sin(x * 1.63 + 0.4 + s);

// ───────────────────────────── dressing ─────────────────────────────

function dressingScene(p: number): Scene {
  const c = P(176, 166);
  const R = 98;
  const deg = p * 4200;
  const passes = 3;
  const q = Math.min(passes - 1e-6, p * passes);
  const k = Math.floor(q);
  const u = q - k;
  const dir = k % 2 === 0 ? 1 : -1;
  const x0 = 372;
  const w = 130;
  const yF = 206; // dressed level after pass 0
  const inf = 5;
  const xD = dir > 0 ? x0 - 12 + (w + 24) * u : x0 + w + 12 - (w + 24) * u;
  // wheel face: worn, crowned and wavy profile cut down pass by pass
  const worn = (x: number) => yF + 11 - 9 * ((x - x0 - w / 2) / (w / 2)) ** 2 + 2.2 * rough(x, 1);
  const cutAt = (i: number) => yF + 8 - (i + 1) * inf;
  const face = (x: number) => {
    const passed = dir > 0 ? x < xD : x > xD;
    const lvl = Math.min(k > 0 ? cutAt(k - 1) : 1e9, passed ? cutAt(k) : 1e9);
    return Math.min(worn(x), lvl);
  };
  const xs = Array.from({ length: 66 }, (_, i) => x0 + (w * i) / 65);
  const depth = cutAt(k);
  const tip = P(xD, depth);
  const shapes: Shape[] = [
    ...wheel(c, R, deg),
    ...rotArrow(c, R + 12, -2.3, -1.5),
    // diamond in its holder, 10–15° drag angle
    (() => {
      const a = 14 * DEG;
      const t = P(c.x + (R - 1) * Math.cos(0.5), c.y + (R - 1) * Math.sin(0.5));
      const pts = [P(0, 0), P(9, -5), P(16, -8), P(58, -8), P(58, 8), P(16, 8), P(9, 5)].map((v) => P(t.x + v.x, t.y + v.y));
      return poly(rotate(pts, t, 0.5 + a), 'steel', { stroke: 'edge', w: 1 });
    })(),
    ...swarf(P(c.x + R * Math.cos(0.5), c.y + R * Math.sin(0.5)), 1.9, p * 30, { n: 14, speed: 60, stroke: 'glue', g: 30 }),
    txt(c.x, 296, 'End view, dresser at a drag angle of 10–15°', 'middle', 'note'),
    // face view with traverse
    poly([P(x0, 58), P(x0 + w, 58), ...xs.map((x) => P(x, face(x))).reverse()], 'wheel', { stroke: 'edge', w: 1.1, at: P(x0, 58) }),
    line([P(x0 - 10, depth), P(x0 + w + 10, depth)], 'force', 0.9, { dash: '4 3' }),
    poly([tip, P(tip.x - 6, tip.y + 11), P(tip.x + 6, tip.y + 11)], '#cfe6ee', { stroke: 'edge', w: 1 }),
    box(tip.x - 8, tip.y + 11, 16, 44, 'steel', { cyl: 'y', stroke: 'edge' }),
    vec(P(tip.x + dir * 16, tip.y + 36), P(tip.x + dir * 44, tip.y + 36), 'velocity', undefined),
    txt(x0 + w / 2, 296, 'Face view, traverse f_d per revolution', 'middle', 'note'),
    lead(P(tip.x + 3, tip.y + 8), P(x0 + w + 40, 244), 'Single-point diamond', 'start'),
  ];
  // grains under the diamond: dull (flat) → fractured (sharp)
  const zx = 652;
  const zy = 118;
  const done = p;
  const z: Shape[] = [];
  for (let i = 0; i < 7; i++) {
    const g = P(zx - 78 + i * 26, zy + 14);
    const sharp = i / 7 < done * 1.15 - 0.07;
    const base = [P(g.x - 11, g.y - 14), P(g.x - 5, g.y - 24), P(g.x + 7, g.y - 22), P(g.x + 12, g.y - 12), P(g.x + 10, g.y - 2)];
    z.push(poly(sharp ? [...base, P(g.x + 5, g.y + 4), P(g.x + 1, g.y + 12), P(g.x - 4, g.y + 2), P(g.x - 9, g.y + 5)] : [...base, P(g.x + 8, g.y + 12), P(g.x - 9, g.y + 12)], sharp ? '#8b5e4a' : '#a88d80', { stroke: 'edge', w: 1 }));
    if (!sharp) z.push(line([P(g.x - 9, g.y + 12), P(g.x + 8, g.y + 12)], 'force', 1.8));
  }
  shapes.push(
    ...inset(556, 40, 192, 112, 'Grains at the wheel surface', [box(556, 62, 192, 52, 'ceramic'), ...z, vec(P(700, 142), P(662, 142), 'velocity'), txt(600, 146, 'sharp', 'middle', 'note'), txt(728, 146, 'dull', 'middle', 'note')]),
  );
  return {
    shapes,
    view: 'Wheel in end view and face view',
    phase: `pass ${k + 1}: diamond traverses the wheel face`,
    stages: [
      ['Pass 1: true', 1 / 3],
      ['Pass 2: dress', 2 / 3],
      ['Pass 3: finish', 1],
    ],
    hud: [
      ['Infeed per pass', '5–25 µm (drawn enlarged)'],
      ['Overlap ratio', 'U_d = b_d/f_d: high U_d gives a smooth, duller wheel'],
      ['Truing', 'removes run-out and restores the profile'],
      ['Dressing', 'fractures dull grains and opens the pores'],
    ],
    probe: { gaps: { diamond: 0 }, rigid: { wheel: R } },
  };
}

// ───────────────────────────── thread grinding ─────────────────────────────

function threadGrindingScene(p: number): Scene {
  const cy = 226;
  const R = 46;
  const pitch = 22;
  const h = 13;
  const x0 = 150;
  const turns = 14 * p;
  const xW = x0 + pitch * (1 + turns); // wheel centre advances one pitch per revolution
  const x1 = 560;
  // helix: groove centre on the upper profile at x where (x - xW)/pitch is an integer
  const profile = (s: 1 | -1) => {
    const pts: Pt[] = [P(x0 - 40, cy - s * R), P(x0, cy - s * R)];
    const shift = s > 0 ? 0 : pitch / 2;
    for (let i = 0; ; i++) {
      const xc = xW - Math.floor((xW - x0) / pitch) * pitch + i * pitch + shift;
      if (xc > xW + (s > 0 ? 0.5 : -pitch / 2 + 0.5)) break;
      if (xc - pitch / 2 < x0) continue;
      pts.push(P(xc - pitch / 2 + 1.3, cy - s * R), P(xc - 1.3, cy - s * (R - h)), P(xc + 1.3, cy - s * (R - h)), P(xc + pitch / 2 - 1.3, cy - s * R));
    }
    pts.push(P(x1, cy - s * R), P(x1 + 30, cy - s * R));
    return pts;
  };
  const up = profile(1);
  const lo = profile(-1);
  const Rw = 120;
  const tip = cy - R + h;
  const helix: Shape[] = [];
  for (let x = xW - pitch * 0.0; x > x0; x -= pitch) {
    const seg = (dr: number) => Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * Math.PI;
      return P(x - (pitch / 2) * (i / 12) + dr, cy - (R - (dr === 0 ? h : 0)) * Math.cos(a));
    });
    helix.push(line(seg(0).filter((q) => q.x > x0), 'shade', 1.1, { op: 0.9 }));
    helix.push(line(seg(pitch / 2).filter((q) => q.x > x0), 'bg', 1.2, { op: 0.45 }));
  }
  const shapes: Shape[] = [
    ...[-1, 1].map((s) => poly(s < 0 ? [P(x0 - 40, cy), P(x0 - 62, cy - 13), P(x0 - 62, cy + 13)] : [P(x1 + 30, cy), P(x1 + 52, cy - 13), P(x1 + 52, cy + 13)], 'steel', { stroke: 'edge', cyl: 'x' })),
    box(x0 - 110, cy - 16, 48, 32, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(x1 + 52, cy - 16, 48, 32, 'frame', { cyl: 'x', stroke: 'edge' }),
    poly([...up, ...[...lo].reverse()], 'work', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    clipTo([...up, ...[...lo].reverse()], helix),
    axis(P(20, cy), P(740, cy)),
    // profiled wheel, seen in the plane of the thread groove
    poly([P(xW - 34, tip - Rw), P(xW + 34, tip - Rw), P(xW + 34, tip - h - 11), P(xW + pitch / 2 + 1, tip - h - 2), P(xW + 1.3, tip), P(xW - 1.3, tip), P(xW - pitch / 2 - 1, tip - h - 2), P(xW - 34, tip - h - 11)], 'wheel', { stroke: 'edge', w: 1.2, at: P(xW, tip) }),
    box(xW - 46, tip - Rw + 22, 92, 24, 'steel', { cyl: 'x', stroke: 'edge' }),
    ...swarf(P(xW, tip - 2), 0.2, p * 40, { n: 12, speed: 70, spread: 0.8 }),
    vec(P(xW + 52, tip - 70), P(xW + 90, tip - 70), 'velocity'),
    txt(xW + 96, tip - 66, '1 pitch / rev', 'start'),
    { k: 'line', pts: arcPts(86, cy, 30, -1.8, 1.5, 16).map((q) => P(86 + (q.x - 86) * 0.36, q.y)), stroke: 'velocity', w: 1.6 },
    poly([P(84, cy + 32), P(94, cy + 28), P(88, cy + 21)], 'velocity'),
    lead(P(xW - 20, tip - 60), P(Math.max(86, xW - 104), 60), 'Wheel dressed to the 60° profile', 'middle'),
    ...(turns > 3 ? [dim(P(xW - 2 * pitch, cy + R + 4), P(xW - pitch, cy + R + 4), -12, 'p')] : []),
  ];
  if (xW < 470)
    shapes.push(
      ...inset(596, 12, 152, 112, 'Plunge: multi-rib wheel', [
        poly([P(622, 34), P(722, 34), P(722, 62), ...Array.from({ length: 8 }, (_, i) => [P(722 - i * 12.5, 62), P(715.7 - i * 12.5, 73)]).flat(), P(622, 62)], 'wheel', { stroke: 'edge' }),
        poly([P(606, 74), ...Array.from({ length: 8 }, (_, i) => [P(622 + i * 12.5, 64.5), P(628.3 + i * 12.5, 75)]).flat(), P(722, 64.5), P(738, 74), P(738, 110), P(606, 110)], 'work', { stroke: 'edge' }),
        vec(P(672, 26), P(672, 42), 'velocity'),
      ]),
    );
  return {
    shapes,
    view: 'Side view, single-rib traverse grinding',
    phase: 'wheel generates the helix at full depth',
    stages: [['Work turns, wheel (or work) advances one pitch per revolution', 1]],
    hud: [
      ['Threads ground', `${Math.floor(turns)}`],
      ['Axial feed', 'f = p per work revolution (kinematic coupling)'],
      ['Wheel tilt', 'λ = tan⁻¹(p/πd), so the wheel lies in the helix'],
      ['Use', 'hardened lead screws, taps, thread gauges'],
    ],
    probe: { front: xW, gaps: { wheelInGroove: 0 }, rigid: { pitch } },
  };
}

// ───────────────────────────── coated abrasives ─────────────────────────────

function coatedAbrasiveScene(p: number): Scene {
  const v = p * 2600;
  const a = P(120, 120);
  const b = P(400, 120);
  const R = 40;
  const yB = a.y + R;
  const wear = 10 * p;
  const yW = yB + 5; // belt surface
  const loop = [P(a.x, a.y - R), P(b.x, b.y - R), ...arcPts(b.x, b.y, R, -Math.PI / 2, Math.PI / 2, 16), P(a.x, a.y + R), ...arcPts(a.x, a.y, R, Math.PI / 2, (3 * Math.PI) / 2, 16)];
  const L = 2 * (b.x - a.x) + TAU * R;
  const pos = (s: number): { q: Pt; n: Pt } => {
    let d = mod(s, L);
    const w = b.x - a.x;
    if (d < w) return { q: P(b.x - d, yB), n: P(0, 1) };
    d -= w;
    if (d < Math.PI * R) {
      const t = Math.PI / 2 + d / R;
      return { q: P(a.x + R * Math.cos(t), a.y + R * Math.sin(t)), n: P(Math.cos(t), Math.sin(t)) };
    }
    d -= Math.PI * R;
    if (d < w) return { q: P(a.x + d, a.y - R), n: P(0, -1) };
    d -= w;
    const t = -Math.PI / 2 + d / R;
    return { q: P(b.x + R * Math.cos(t), b.y + R * Math.sin(t)), n: P(Math.cos(t), Math.sin(t)) };
  };
  const shapes: Shape[] = [
    ...roll(a, R - 2, v / R / DEG, { neck: 11 }),
    ...roll(b, R - 2, v / R / DEG, { neck: 11 }),
    box(190, yB - 18, 140, 16, 'die', { stroke: 'edge' }),
    line([...loop, loop[0]], 'edge', 3.4),
    line([...loop, loop[0]], 'brass', 2),
    ...Array.from({ length: 96 }, (_, i) => {
      const { q, n } = pos(v + (i * L) / 96);
      return line([P(q.x + n.x * 1.5, q.y + n.y * 1.5), P(q.x + n.x * 4.6, q.y + n.y * 4.6)], 'edge', 1.7);
    }),
    poly([P(206, yW), P(314, yW), P(314, 236), P(206, 236)].map((q, i) => (i > 1 ? P(q.x, 236 - wear) : q)), 'work', { stroke: 'shade', w: 1.1 }),
    box(190, 236 - wear, 140, 16, 'steel', { stroke: 'edge' }),
    vec(P(260, 296 - wear), P(260, 258 - wear), 'force', 'F'),
    vec(P(250, a.y - R - 14), P(292, a.y - R - 14), 'velocity'),
    txt(246, a.y - R - 11, 'belt, 10–50 m/s', 'end'),
    ...swarf(P(206, yW + 1), Math.PI - 0.1, p * 46, { n: 14, speed: 80, spread: 0.4 }),
    lead(P(206, yB - 10), P(170, 250), 'Support platen', 'middle'),
  ];
  // structure of the belt
  const x0 = 486;
  const w = 248;
  const yS = 92;
  const s = mod(v * 0.12, 31);
  const g: Shape[] = [box(x0, 40, w, 26, 'fiber'), box(x0, 66, w, 9, 'resin', { stroke: 'edge', w: 0.6 })];
  for (let i = -1; i < 10; i++) {
    const x = x0 - 10 + i * 31 + (31 - s);
    const tall = 34 + 6 * hash(i + Math.floor((v * 0.12) / 31) * 1, 2);
    const worn = 0;
    const pts = [P(x - 8, yS - 16), P(x + 7, yS - 17), P(x + 9, yS), P(x + 2.5, yS - 16 + tall - worn), P(x - 2, yS - 16 + tall - worn), P(x - 10, yS - 2)];
    g.push(poly(pts, '#8b5e4a', { stroke: 'edge', w: 1 }));
  }
  g.push(
    poly([P(x0, 75), ...Array.from({ length: 33 }, (_, i) => P(x0 + (w * i) / 32, 87 + 3 * Math.sin(((i * w) / 32 + s) * (TAU / 31))))].concat([P(x0 + w, 75)]), 'glue', { op: 0.5 }),
    box(x0, 112, w, 60, 'work', { stroke: 'shade' }),
    ...swarf(P(x0 + 100, 112), Math.PI + 0.5, p * 30, { n: 8, speed: 46, stroke: 'chip', g: 10 }),
  );
  shapes.push(
    ...inset(x0, 22, w, 150, 'Section of the belt in the cutting zone', g),
    lead(P(x0 + 190, 53), P(x0 + 206, 196), 'Cloth or film backing', 'middle'),
    lead(P(x0 + 70, 71), P(x0 + 50, 196), 'Make coat', 'middle'),
    lead(P(x0 + 116, 84), P(x0 + 112, 214), 'Size coat', 'middle'),
    txt(x0 + w / 2, 244, 'Grains stand upright (electrostatic coating):', 'middle', 'note'),
    txt(x0 + w / 2, 258, 'sharp points, wide spacing, less heat than a bonded wheel', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Belt grinder, side view',
    phase: 'belt grains cut while the work is pressed against the platen',
    stages: [['Continuous belt grinding', 1]],
    hud: [
      ['Stock removed', `${Math.round((wear / 10) * 100)} % of the allowance`],
      ['Removal rate (Preston)', 'dh/dt = k·p·v'],
      ['Chip', 'negative rake, but larger chip space than in grinding'],
    ],
    probe: { gaps: { workOnBelt: 0 }, rigid: { pulley: R } },
  };
}

// ───────────────────────────── honing ─────────────────────────────

function honingScene(p: number): Scene {
  const cx = 250;
  const R0 = 70;
  const R = R0 + 5 * p; // bore grows as the stones expand
  const yT = 46;
  const yB = 276;
  const LS = 74; // stone length
  const strokes = 7;
  const turnsPer = 1.15;
  const travel = yB - yT - LS + 36; // over-run of about a third of the stone length
  const yAt = (q: number) => yT - 18 + LS / 2 + travel * (0.5 - 0.5 * Math.cos(Math.PI * q));
  const q = p * strokes;
  const th = q * turnsPer * TAU;
  const y = yAt(q);
  const alpha = Math.atan(travel / (TAU * R0 * turnsPer)) / DEG;
  const lines: Shape[] = [];
  // traces on the visible (rear) wall
  for (let g = 0; g < 4; g++) {
    for (let gr = -1; gr <= 1; gr++) {
      let seg: Pt[] = [];
      const dq = 1 / 40;
      for (let s = Math.max(0, q - 6); s <= q; s += dq) {
        const phi = s * turnsPer * TAU + (g * TAU) / 4;
        const yy = yAt(s) + gr * (LS * 0.36);
        if (Math.sin(phi) > 0.02) seg.push(P(cx + R * Math.cos(phi), yy));
        else {
          if (seg.length > 1) lines.push(line(seg, 'shade', 0.8, { op: 0.55 }));
          seg = [];
        }
      }
      if (seg.length > 1) lines.push(line(seg, 'shade', 0.8, { op: 0.55 }));
    }
  }
  const stones: Shape[] = [];
  for (let i = 0; i < 4; i++) {
    const a = th + (i * TAU) / 4;
    const s = Math.sin(a);
    const w = 5 + 11 * Math.abs(s);
    const x = cx + (R - 5) * Math.cos(a);
    if (s < 0.35) stones.push(box(x - w / 2, y - LS / 2, w, LS, 'stone', { stroke: 'edge', w: 1 }));
  }
  const shapes: Shape[] = [
    box(cx - R - 62, yT, 62, yB - yT, 'work', { stroke: 'shade', w: 1.2 }),
    box(cx + R, yT, 62, yB - yT, 'work', { stroke: 'shade', w: 1.2 }),
    poly(rect(cx - R, yT, 2 * R, yB - yT), { g: 'lin', a: P(cx - R, 0), b: P(cx + R, 0), stops: [[0, '#000', 0.3], [0.3, '#888', 0.12], [0.6, '#fff', 0.2], [1, '#000', 0.26]] }),
    clipTo(rect(cx - R, yT, 2 * R, yB - yT), lines),
    // hone head: body, cone, stones
    box(cx - 11, -20, 22, Math.max(0, y - LS / 2 - 22 + 20), 'steel', { cyl: 'y', stroke: 'edge' }),
    circ(P(cx, y - LS / 2 - 18), 11, 'steel', { stroke: 'edge', ball: true }),
    box(cx - 42, y - LS / 2 - 8, 84, LS + 16, 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }),
    ...stones,
    axis(P(cx, 4), P(cx, 316)),
    vec(P(cx - 44, y), P(cx - R + 8, y), 'force'),
    vec(P(cx + 44, y), P(cx + R - 8, y), 'force'),
    { k: 'vec', a: P(cx + R + 84, 120), b: P(cx + R + 84, 196), both: true, stroke: 'velocity' },
    txt(cx + R + 92, 160, 'stroke', 'start', 'note'),
    { k: 'line', pts: arcPts(cx, 24, 34, 0.2, Math.PI - 0.2, 14).map((v) => P(v.x, 24 + (v.y - 24) * 0.3)), stroke: 'velocity', w: 1.5 },
    poly([P(cx + 35, 22), P(cx + 36, 32), P(cx + 27, 30)], 'velocity'),
    lead(P(cx - R + 5, y + 20), P(cx - R - 96, 300), 'Expanding stones', 'middle'),
    ...flow([P(cx - 50, 10), P(cx - 58, 44), P(cx - 60, yB + 20)], p * 900, { stroke: 'fluid', gap: 18, w: 2 }),
  ];
  // crosshatch detail and bearing profile
  const x0 = 530;
  const zz: Shape[] = [box(x0, 10, 210, 134, 'fresh')];
  const m = Math.tan(alpha * DEG);
  const nL = Math.round(34 * clamp(p * 1.6, 0.05, 1));
  for (let i = 0; i < nL; i++) {
    const s = i % 2 ? 1 : -1;
    const yy = 28 + hash(i) * 190 - 40;
    zz.push(line([P(x0, yy), P(x0 + 210, yy + s * m * 210)], 'shade', 0.6 + 0.7 * hash(i, 3), { op: 0.75 }));
  }
  const prof = Array.from({ length: 106 }, (_, i) => {
    const x = i * 2;
    const rw = 9 * rough(x, 2);
    return P(x0 + x, 210 + Math.max(rw, -9 + 13 * clamp(p * 1.15, 0, 1)));
  });
  shapes.push(
    ...inset(x0, 12, 210, 130, '', zz),
    txt(x0 + 105, 156, `Crosshatch 2α = ${Math.round(2 * alpha)}°, holds oil`, 'middle', 'note'),
    poly([...prof, P(x0 + 210, 246), P(x0, 246)], 'work', { stroke: 'shade', w: 1.1 }),
    txt(x0 + 105, 264, 'Plateau profile: peaks removed, valleys kept', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Axial section of the bore',
    phase: 'rotation and reciprocation combine into a crosshatch',
    stages: [['Stones expand, rotate and reciprocate', 1]],
    hud: [
      ['Crosshatch angle', `tan α = v_axial / v_tangential → α = ${r3(alpha)}°`],
      ['Bore Ø', `+${r3(((R - R0) / R0) * 100)} % (enlarged; real 0.02–0.1 mm)`],
      ['Corrects', 'taper, waviness, out-of-roundness; not the hole position'],
    ],
    probe: { gaps: { stone: 0 }, rigid: { stone: LS } },
  };
}

// ───────────────────────────── superfinishing ─────────────────────────────

function superfinishingScene(p: number): Scene {
  const cy = 190;
  const R = 52;
  const turns = p * 5;
  const oscN = 10; // oscillations per work turn (drawn)
  const amp = 13;
  const x0 = 70;
  const x1 = 440;
  const feed = p * 170;
  const xs = 190 + feed + amp * Math.sin(turns * oscN * TAU * 0.5);
  const wS = 62;
  const flat = clamp(p * 1.25, 0, 1);
  const traces: Shape[] = [];
  for (let g = -2; g <= 2; g++) {
    let seg: Pt[] = [];
    for (let k = 0; k <= 150; k++) {
      const tt = turns - (k / 150) * 1.5;
      if (tt < 0) break;
      const phi = (turns - tt) * TAU;
      const pp = tt / 5;
      const x = 190 + pp * 170 + amp * Math.sin(tt * oscN * TAU * 0.5) + g * 12;
      if (Math.sin(phi) >= 0) seg.push(P(x, cy - R * Math.cos(phi)));
      else {
        if (seg.length > 1) traces.push(line(seg, 'bg', 0.8, { op: 0.6 }));
        seg = [];
      }
    }
    if (seg.length > 1) traces.push(line(seg, 'bg', 0.8, { op: 0.6 }));
  }
  const shapes: Shape[] = [
    box(x0 - 40, cy - 20, 40, 40, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(x1, cy - 20, 40, 40, 'frame', { cyl: 'x', stroke: 'edge' }),
    box(x0, cy - R, x1 - x0, 2 * R, 'work', { cyl: 'x', stroke: 'shade', w: 1.1 }),
    clipTo(rect(x0, cy - R, x1 - x0, 2 * R), [box(x0, cy - R, 190 + feed - x0 - 20, 2 * R, '#ffffff', { op: 0.16 }), ...traces]),
    // stone conforms to the cylinder (seen from the side)
    box(xs - wS / 2, cy - R - 26, wS, 26, 'stone', { stroke: 'edge', w: 1 }),
    box(xs - wS / 2 - 8, cy - R - 52, wS + 16, 26, 'steel', { stroke: 'edge', w: 1 }),
    box(xs - 8, cy - R - 88, 16, 36, 'steel', { cyl: 'y', stroke: 'edge' }),
    vec(P(xs, cy - R - 126), P(xs, cy - R - 92), 'force', undefined),
    txt(xs + 10, cy - R - 108, 'light pressure', 'start', 'note'),
    { k: 'vec', a: P(xs - 62, cy - R - 38), b: P(xs + 62, cy - R - 38), both: true, stroke: 'velocity', op: 0.9 },
    axis(P(14, cy), P(496, cy)),
    { k: 'line', pts: arcPts(x1 + 56, cy, 30, -1.8, 1.5, 16).map((v) => P(x1 + 56 + (v.x - x1 - 56) * 0.36, v.y)), stroke: 'velocity', w: 1.6 },
    poly([P(x1 + 54, cy + 32), P(x1 + 64, cy + 28), P(x1 + 58, cy + 21)], 'velocity'),
    txt(255, 280, 'Stone path on the surface: sinusoidal traces that never repeat', 'middle', 'note'),
  ];
  // roughness and oil film
  const gx = 530;
  const gy = 116;
  const H = 22;
  const peak = lerp(-H, H * 0.45, flat);
  const prof = Array.from({ length: 103 }, (_, i) => P(gx + i * 2, gy + Math.max(H * rough(i * 2, 4), peak)));
  const film = clamp((flat - 0.55) / 0.45, 0, 1) * 7;
  const oil = [...prof, P(gx + 204, gy + peak - film), P(gx, gy + peak - film)];
  const contact = 1 - clamp((flat - 0.3) / 0.7, 0, 1);
  shapes.push(
    ...inset(gx, 24, 204, 150, 'Contact detail (height × 1000)', [
      poly(oil, 'oil'),
      box(gx, 40, 204, gy + peak - film - 40, 'stone', { stroke: 'edge', w: 1, at: P(gx + 9 * Math.sin(turns * oscN * Math.PI), 40) }),
      poly([...prof, P(gx + 204, 190), P(gx, 190)], 'work', { stroke: 'shade', w: 1.1 }),
    ]),
    // Ra history
    line([P(gx + 10, 204), P(gx + 10, 286), P(gx + 200, 286)], 'ink', 1),
    line(Array.from({ length: 31 }, (_, i) => P(gx + 10 + (186 * i) / 30, 286 - 70 * (0.08 + 0.92 * Math.exp(-4.2 * (i / 30))))), 'velocity', 1.6),
    circ(P(gx + 10 + 186 * p, 286 - 70 * (0.08 + 0.92 * Math.exp(-4.2 * p))), 3.4, 'force'),
    txt(gx + 18, 212, 'R_a', 'start', 'note'),
    txt(gx + 104, 302, 'time (seconds to a minute)', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Side view',
    phase: film < 0.5 ? 'stone cuts the surface peaks' : 'oil film carries the stone, cutting stops by itself',
    stages: [
      ['Cut peaks', 0.5],
      ['Film builds up, self-stop', 1],
    ],
    hud: [
      ['Oscillation', '≈ 450–2000 /min, stroke 2–6 mm'],
      ['Pressure', '0.1–0.3 MPa, little heat, no grinding burn'],
      ['Solid contact', `${Math.round(contact * 100)} %`],
      ['Reachable R_a', '0.01–0.05 µm'],
    ],
    probe: { gaps: { stone: 0 }, rigid: { stone: wS } },
  };
}

// ───────────────────────────── lapping ─────────────────────────────

function lappingScene(p: number): Scene {
  const turns = p * 3;
  const c = P(172, 168);
  const R = 132;
  const th = turns * TAU;
  const rr = 36;
  const ringR = 82;
  const top: Shape[] = [
    circ(c, R, 'graphite', { stroke: 'edge', w: 1.3 }),
    circ(c, 26, 'frame', { stroke: 'edge' }),
    ...Array.from({ length: 5 }, (_, i) => circ(c, 46 + i * 18, undefined, { stroke: 'muted', w: 0.8, op: 0.6 })),
    ...Array.from({ length: 12 }, (_, i) => {
      const a = th + (i * TAU) / 12;
      return line([P(c.x + 28 * Math.cos(a), c.y + 28 * Math.sin(a)), P(c.x + (R - 3) * Math.cos(a), c.y + (R - 3) * Math.sin(a))], 'muted', 1, { op: 0.7 });
    }),
  ];
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 3;
    const q = P(c.x + ringR * Math.cos(a), c.y + ringR * Math.sin(a));
    // conditioning rings are driven by the speed difference across their width and turn with the plate
    const sp = th * 0.92;
    top.push(circ(q, rr + 6, 'brass', { stroke: 'edge', w: 1.1 }), circ(q, rr - 1, 'graphite', { stroke: 'edge', w: 0.8 }));
    for (let j = 0; j < 4; j++) {
      const b = sp + (j * TAU) / 4;
      const w = P(q.x + 17 * Math.cos(b), q.y + 17 * Math.sin(b));
      top.push(circ(w, 11.5, 'work', { stroke: 'shade', w: 1, ball: true }), line([w, P(w.x + 9 * Math.cos(b * 1), w.y + 9 * Math.sin(b * 1))], 'shade', 1.1));
    }
  }
  top.push(...rotArrow(c, R + 10, -2.6, -2.0), lead(P(c.x + ringR * 0.87 + 30, c.y + 41 + 24), P(330, 296), 'Conditioning ring', 'middle'));
  // gap detail: rolling grains between the lap and the work
  const x0 = 372;
  const w = 372;
  const yL = 206; // lap surface
  const gap = 17;
  const rem = 12 * p;
  const amp = 15 * Math.exp(-3.4 * p);
  const s = p * 420;
  const prof = Array.from({ length: 94 }, (_, i) => {
    const x = i * 4;
    return P(x0 + x, yL - gap - amp * 0.5 + Math.min(amp * rough(x - s * 0.5, 1), amp * 0.5));
  });
  const z: Shape[] = [
    box(x0, yL - gap - 30, w, gap + 30, 'slurry'),
    poly([P(x0, 44 + rem * 0.4), P(x0 + w, 44 + rem * 0.4), ...[...prof].reverse()], 'work', { stroke: 'shade', w: 1.1 }),
    box(x0, yL, w, 70, 'graphite', { stroke: 'edge' }),
  ];
  for (let i = 0; i < 15; i++) {
    const x = x0 - 20 + mod(i * 27 + s * 0.5, w + 40);
    const embedded = i % 4 === 0;
    const r = 6.5 + 2.2 * hash(i);
    const q = P(embedded ? x0 - 20 + mod(i * 27 - s * 0.0, w + 40) : x, embedded ? yL - 2 : yL - r * 0.94);
    z.push(poly(grain(q, r, i, embedded ? 0 : (s * 0.5) / r), '#8b5e4a', { stroke: 'edge', w: 0.9 }));
  }
  z.push(vec(P(x0 + 150, 74), P(x0 + 214, 74), 'velocity', 'v'), vec(P(x0 + 60, 46), P(x0 + 60, 80), 'force', undefined), txt(x0 + 70, 66, 'p', 'start'));
  const shapes: Shape[] = [
    ...top,
    ...inset(x0, 22, w, 254, 'Gap detail: work (top), slurry, cast-iron lap (bottom)', z),
    lead(P(x0 + 190, yL - 7), P(x0 + 190, 300), 'Rolling grains indent, embedded grains scratch', 'middle'),
  ];
  return {
    shapes,
    view: 'Plan view of the lap',
    phase: amp > 5 ? 'peaks are crushed and sheared off' : 'surface becomes flat and matt',
    stages: [['Continuous lapping', 1]],
    hud: [
      ['Removal (Preston)', 'dh/dt = k_p·p·v'],
      ['Peak-to-valley', `${Math.round((amp / 15) * 100)} % of the initial value`],
      ['Pressure', '7–140 kPa'],
      ['Result', 'flatness below 1 µm, no residual clamping distortion'],
    ],
    probe: { rigid: { lap: R } },
  };
}

// ───────────────────────────── CMP ─────────────────────────────

function cmpScene(p: number): Scene {
  const c = P(168, 172);
  const R = 126;
  const th = p * 4 * TAU;
  const e = 66; // centre distance
  const w = P(c.x + e, c.y - 4);
  const rw = 46;
  const shapes: Shape[] = [
    circ(c, R, 'rubber', { stroke: 'edge', w: 1.3, rot: th / DEG }),
    ...[40, 62, 84, 106].map((r) => circ(c, r, undefined, { stroke: 'muted', w: 0.9, op: 0.6 })),
    ...Array.from({ length: 6 }, (_, i) => {
      const a = th + (i * TAU) / 6;
      return line([P(c.x, c.y), P(c.x + (R - 2) * Math.cos(a), c.y + (R - 2) * Math.sin(a))], 'muted', 0.9, { op: 0.5 });
    }),
    // slurry spreads from the feed point with the platen
    ...Array.from({ length: 26 }, (_, i) => {
      const a = -1.9 + i * 0.13;
      const r = 34 + i * 3;
      return circ(P(c.x + r * Math.cos(a), c.y + r * Math.sin(a)), 3 + 2 * hash(i), 'fluid', { op: 0.5 });
    }),
    line([P(20, 24), P(c.x - 12, c.y - 36)], 'edge', 6),
    line([P(20, 24), P(c.x - 12, c.y - 36)], 'fluid', 3.6),
    circ(w, rw + 8, 'steel', { stroke: 'edge', w: 1.1, ball: true }),
    circ(w, rw, '#9aa7b8', { stroke: 'edge', op: 0.85 }),
    ...Array.from({ length: 3 }, (_, i) => line([P(w.x + (rw - 14) * Math.cos(th + i * 2.094), w.y + (rw - 14) * Math.sin(th + i * 2.094)), P(w.x + rw * Math.cos(th + i * 2.094), w.y + rw * Math.sin(th + i * 2.094))], i === 0 ? 'accent' : 'edge', 2)),
    ...rotArrow(c, R + 10, -2.5, -1.9),
    ...rotArrow(w, rw + 15, -0.9, 0.1),
    // conditioner sweeps across the pad
    (() => {
      const a = 2.35 + 0.35 * Math.sin(p * 20);
      return circ(P(c.x + 78 * Math.cos(a), c.y + 78 * Math.sin(a)), 22, 'carbide', { stroke: 'edge', ball: true });
    })(),
    lead(P(w.x + 30, w.y - 30), P(282, 22), 'Wafer, face down in its carrier', 'middle'),
    lead(P(c.x - 55, c.y + 55), P(60, 306), 'Diamond conditioner', 'middle'),
  ];
  // topography: oxide steps / copper overburden are planarised
  const x0 = 366;
  const W = 380;
  const yb = 226;
  const over = 46 * (1 - p); // remaining overburden above the trenches
  const cu: Pt[] = [];
  const step = 24 * Math.exp(-3.2 * p);
  const trench = [34, 112, 176, 240, 318];
  const tw = [44, 30, 30, 30, 34];
  for (let i = 0; i <= 190; i++) {
    const x = i * 2;
    let d = 0;
    trench.forEach((t, k) => {
      const uu = clamp(1 - Math.abs(x - t - tw[k] / 2) / (tw[k] / 2 + 8), 0, 1);
      d = Math.max(d, Math.min(1, uu * 2.2));
    });
    cu.push(P(x0 + x, yb - over - (step - step * d)));
  }
  const oxide: Pt[] = [P(x0, yb)];
  trench.forEach((t, k) => oxide.push(P(x0 + t, yb), P(x0 + t, yb + 34), P(x0 + t + tw[k], yb + 34), P(x0 + t + tw[k], yb)));
  oxide.push(P(x0 + W, yb), P(x0 + W, yb + 50), P(x0, yb + 50));
  const yPad = yb - over - step;
  const pad: Pt[] = [P(x0, 40), P(x0 + W, 40), ...Array.from({ length: 96 }, (_, i) => P(x0 + W - i * 4, yPad - 3 - 3.4 * Math.abs(rough(i * 4 + p * 500, 1))))];
  const z: Shape[] = [
    box(x0, 40, W, yb, 'fluid', { op: 0.5 }),
    poly([...cu, P(x0 + W, yb + 34), P(x0, yb + 34)], 'copper', { stroke: 'edge', w: 1 }),
    poly(oxide, 'ceramic', { stroke: 'edge', w: 1 }),
    poly(pad, 'rubber', { stroke: 'edge', w: 1, at: P(x0 - p * 500, 40) }),
    ...Array.from({ length: 34 }, (_, i) => circ(P(x0 + mod(i * 13 + p * 420, W), yPad - 1 + 3 * hash(i)), 1.5, 'bg', { stroke: 'edge', w: 0.5 })),
  ];
  shapes.push(
    ...inset(x0, 22, W, 258, 'Wafer topography (drawn face up)', z),
    txt(x0 + 190, 66, 'polyurethane pad', 'middle'),
    txt(x0 + 78 + 14, yb - over / 2 + 4 - (over < 16 ? 22 : 0), over < 16 ? '' : 'copper overburden', 'middle'),
    txt(x0 + W / 2, yb + 46, 'oxide', 'middle'),
    txt(x0 + W / 2, 300, over < 1 ? 'Planar: copper left only in the trenches' : 'High areas carry the pressure and polish faster', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Plan view of the platen',
    phase: step > 6 ? 'steps are levelled' : over > 1 ? 'planar removal of the overburden' : 'endpoint: oxide exposed',
    stages: [
      ['Planarise steps', 0.45],
      ['Clear overburden', 0.95],
      ['Endpoint', 1],
    ],
    hud: [
      ['Step height left', `${Math.round((step / 24) * 100)} %`],
      ['Removal (Preston)', 'dh/dt = k_p·p·v'],
      ['Kinematics', 'equal rpm of pad and wafer: v = ω·e everywhere, so removal is uniform'],
      ['Chemistry', 'slurry softens a nm-thick film, colloidal silica wipes it off'],
    ],
    probe: { rigid: { platen: R } },
  };
}

// ───────────────────────────── magnetic float polishing ─────────────────────────────

function magneticPolishingScene(p: number): Scene {
  const cx = 250;
  const yM = 248; // magnet top
  const rb = 24;
  const xb = 92; // ball orbit radius
  const yB = 150;
  const load = ramp(p, 0, 0.14);
  const yF = yB + rb; // float top
  const spin = p * 26;
  const orbit = p * 12;
  const shapes: Shape[] = [
    // chamber
    poly([P(cx - 150, 70), P(cx - 138, 70), P(cx - 138, yM - 8), P(cx + 138, yM - 8), P(cx + 138, 70), P(cx + 150, 70), P(cx + 150, yM), P(cx - 150, yM)], 'brass', { stroke: 'edge', w: 1.1 }),
    box(cx - 138, 106, 276, yM - 8 - 106, 'oil', { op: 0.75 }),
    ...scatter(cx - 134, 112, 268, yM - 24 - 112, 13, 4).map((q, i) => poly(grain(P(q.x + 5 * Math.sin(p * 20 + i), q.y), 1.9, i), '#6b3d2a', { op: 0.75 })),
    // magnets with alternating poles
    ...Array.from({ length: 10 }, (_, i) => box(cx - 150 + i * 30, yM, 30, 34, i % 2 ? '#b8c4d4' : '#b25a5a', { stroke: 'edge', w: 0.9 })),
    ...Array.from({ length: 10 }, (_, i) => txt(cx - 135 + i * 30, yM + 21, i % 2 ? 'S' : 'N', 'middle')),
    ...Array.from({ length: 9 }, (_, i) => line(arcPts(cx - 120 + i * 30, yM - 8, 15, Math.PI, TAU, 10).map((q) => P(q.x, yM - 8 + (q.y - yM + 8) * 1.5)), 'velocity', 0.8, { op: 0.7, dash: '3 2' })),
    // float
    box(cx - 126, yF, 252, 14, 'foam', { stroke: 'edge', w: 1 }),
    ...[-0.8, -0.35, 0.35, 0.8].map((u) => vec(P(cx + u * 120, yF + 44), P(cx + u * 120, yF + 18), 'force')),
  ];
  // drive shaft with a bevelled end that rolls the balls
  const lift = (1 - load) * 30;
  shapes.push(
    poly([P(cx - 22, -10), P(cx + 22, -10), P(cx + 22, 62), P(cx + xb + 12, 62), P(cx + xb + 12, 102), P(cx + xb - rb * 0.72 + 4, yB - rb * 0.7), P(cx + 40, yB - 4), P(cx - 40, yB - 4), P(cx - xb + rb * 0.72 - 4, yB - rb * 0.7), P(cx - xb - 12, 102), P(cx - xb - 12, 62), P(cx - 22, 62)].map((q) => P(q.x, q.y - lift - 2)), 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }),
  );
  for (const s of [-1, 1]) {
    const b = P(cx + s * xb, yB);
    shapes.push(circ(b, rb, '#d9dde3', { stroke: 'edge', w: 1.1, ball: true }));
    for (let i = 0; i < 3; i++) {
      const a = s * spin + (i * TAU) / 3;
      shapes.push(line([P(b.x + 8 * Math.cos(a), b.y + 8 * Math.sin(a)), P(b.x + (rb - 4) * Math.cos(a), b.y + (rb - 4) * Math.sin(a))], i === 0 ? 'accent' : 'muted', i === 0 ? 1.8 : 0.8));
    }
    shapes.push(...rotArrow(b, rb + 6, s > 0 ? 0.6 : 2.5, s > 0 ? 1.6 : 1.5));
  }
  shapes.push(
    axis(P(cx, 4), P(cx, 300)),
    { k: 'line', pts: arcPts(cx, 22, 34, 0.2, Math.PI - 0.2, 14).map((v) => P(v.x, 22 + (v.y - 22) * 0.3)), stroke: 'velocity', w: 1.5 },
    poly([P(cx + 35, 20), P(cx + 36, 30), P(cx + 27, 28)], 'velocity'),
    lead(P(cx + xb + 14, yB - 12), P(470, 92), 'Si₃N₄ balls (work)', 'start'),
    lead(P(cx + 112, yF + 7), P(470, 178), 'Acrylic float', 'start'),
    lead(P(cx + 124, 214), P(470, 214), 'Magnetic fluid + fine abrasive', 'start'),
    lead(P(cx + 140, yM + 18), P(470, 262), 'Permanent magnets', 'start'),
    lead(P(cx + 60, 70), P(470, 48), 'Drive shaft, up to 10 000 rpm', 'start'),
  );
  // plan of the ball race
  const c = P(678, 190);
  shapes.push(circ(c, 52, 'oil', { stroke: 'edge' }), circ(c, 22, 'steel', { stroke: 'edge', ball: true }));
  for (let i = 0; i < 9; i++) {
    const a = orbit + (i * TAU) / 9;
    shapes.push(circ(P(c.x + 36 * Math.cos(a), c.y + 36 * Math.sin(a)), 11, '#d9dde3', { stroke: 'edge', w: 0.8, ball: true }));
  }
  shapes.push(txt(c.x, 260, 'Ball race, plan', 'middle', 'note'));
  return {
    shapes,
    view: 'Axial section of the chamber',
    phase: load < 1 ? 'shaft lowered onto the balls' : 'balls roll between shaft, float and wall',
    stages: [
      ['Load', 0.14],
      ['Polish', 1],
    ],
    hud: [
      ['Buoyancy', 'the field gradient pulls the fluid down and pushes the float up'],
      ['Load per ball', '≈ 1 N (conventional lapping ≈ 10 N)'],
      ['Result', 'R_a ≈ 4 nm, few subsurface cracks in ceramics'],
    ],
    probe: { gaps: { ballOnFloat: yB + rb - yF }, rigid: { ball: rb } },
  };
}

// ───────────────────────────── electropolishing ─────────────────────────────

function electropolishingScene(p: number): Scene {
  const x0 = 70;
  const x1 = 470;
  const yC = 84;
  const y0 = 196;
  const rec = 26 * p; // mean recession (Faraday: ∝ charge)
  const amp = 22 * Math.exp(-3.4 * p);
  const prof = (x: number) => y0 + rec + amp * rough(x * 0.9, 3) + amp * 0.35 * Math.sin(x * 0.5);
  const xs = Array.from({ length: 134 }, (_, i) => x0 + ((x1 - x0) * i) / 133);
  const line0 = xs.map((x) => P(x, prof(x)));
  const initial = xs.map((x) => P(x, y0 + 22 * rough(x * 0.9, 3) + 7.7 * Math.sin(x * 0.5)));
  const shapes: Shape[] = [
    box(x0 - 34, 58, x1 - x0 + 68, 238, 'water', { stroke: 'edge', w: 1.2 }),
    // viscous film is thick in the valleys, thin on the peaks
    poly([...xs.map((x) => P(x, y0 + rec - amp * 0.9 - 11)), ...[...line0].reverse()], 'oil', { op: 0.85 }),
    poly([...line0, P(x1, 284), P(x0, 284)], 'fresh', { stroke: 'shade', w: 1.3 }),
    line(initial, 'muted', 0.9, { dash: '4 3' }),
    box(x0, yC - 10, x1 - x0, 14, 'steel', { stroke: 'edge', w: 1 }),
  ];
  // current lines: density concentrates on the peaks
  let lastX = -99;
  for (let i = 3; i < xs.length - 3; i++) {
    const y = line0[i].y;
    const isPeak = amp > 2.5 ? y < line0[i - 2].y && y <= line0[i + 2].y && y < line0[i - 3].y && y < line0[i + 3].y : i % 14 === 0;
    if (!isPeak || xs[i] - lastX < 15) continue;
    lastX = xs[i];
    const j = 0.35 + 0.65 * clamp(amp / 22, 0, 1);
    for (const d of [-9, 0, 9]) shapes.push(line([P(xs[i] + d * 1.7, yC + 4), P(xs[i] + d, lerp(yC, y, 0.6)), P(xs[i] + d * 0.2, y)], 'velocity', 0.8, { op: j * 0.7 }));
    const u = mod(p * 16 + hash(i), 1);
    shapes.push(circ(P(xs[i] + 4 * Math.sin(i), lerp(y, yC + 10, u)), 3.4, '#f0d9a4', { stroke: 'edge', w: 0.6, op: 0.95 }), txt(xs[i] + 4 * Math.sin(i), lerp(y, yC + 10, u) + 2.4, '+', 'middle', 'note'));
  }
  for (let i = 0; i < 16; i++) {
    const u = mod(p * 9 + hash(i, 6), 1);
    shapes.push(circ(P(lerp(x0 + 6, x1 - 6, hash(i, 7)), lerp(yC + 8, 60, u)), 1.6 + u, 'bg', { stroke: 'edge', w: 0.4, op: 0.8 }));
  }
  // supply
  shapes.push(
    line([P(x0 + 70, yC - 10), P(x0 + 70, 30), P(228, 30)], 'ink', 1.2),
    line([P(x1 + 8, 262), P(x1 + 52, 262), P(x1 + 52, 30), P(302, 30)], 'ink', 1.2),
    line([P(x1, 262), P(x1 + 8, 262)], 'ink', 1.2),
    box(228, 16, 74, 28, 'frame', { stroke: 'edge' }),
    txt(265, 34, 'DC 5–15 V', 'middle'),
    txt(x0 + 60, 26, '−', 'middle', 'title'),
    txt(x1 + 52, 26, '+', 'middle', 'title'),
    txt(x0 + 12, yC + 1, 'cathode', 'start'),
    txt(x0 + 12, 276, 'anode (work)', 'start'),
    lead(P(x1 - 30, y0 + rec - amp * 0.9 - 6), P(x1 + 70, 150), 'Viscous film: thin on the peaks', 'start'),
  );
  // decay plot
  const gx = 570;
  const gy = 270;
  shapes.push(
    line([P(gx, 180), P(gx, gy), P(gx + 166, gy)], 'ink', 1),
    line(Array.from({ length: 31 }, (_, i) => P(gx + (160 * i) / 30, gy - 80 * Math.exp(-3.4 * (i / 30)))), 'velocity', 1.6),
    line(Array.from({ length: 31 }, (_, i) => P(gx + (160 * i) / 30, gy - 62 * (i / 30))), 'heat', 1.4, { dash: '5 3' }),
    circ(P(gx + 160 * p, gy - 80 * Math.exp(-3.4 * p)), 3.3, 'force'),
    circ(P(gx + 160 * p, gy - 62 * p), 3.3, 'heat', { stroke: 'ink', w: 0.6 }),
    txt(gx + 44, gy - 72, 'roughness', 'start', 'note'),
    txt(gx + 164, gy - 64, 'mean depth', 'end', 'note'),
    txt(gx + 82, gy + 16, 'time', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Section of the cell (surface enlarged)',
    phase: amp > 6 ? 'peaks dissolve faster than valleys' : 'smooth surface, uniform dissolution',
    stages: [
      ['Levelling', 0.6],
      ['Brightening', 1],
    ],
    hud: [
      ['Anode reaction', 'M → Mⁿ⁺ + n e⁻, cathode releases H₂'],
      ['Roughness', `${Math.round((amp / 22) * 100)} % of the start`],
      ['Mean removal', 'h = C·I·t / A (Faraday)'],
      ['Contact force', 'none: suits stents and thin parts'],
    ],
    probe: { front: rec },
  };
}

export const ABRASIVEX_SCENES: Record<AbrasiveXMode, (p: number) => Scene> = {
  dressing: dressingScene,
  thread_grinding: threadGrindingScene,
  coated_abrasive: coatedAbrasiveScene,
  honing: honingScene,
  superfinishing: superfinishingScene,
  lapping: lappingScene,
  cmp: cmpScene,
  magnetic_polishing: magneticPolishingScene,
  electropolishing: electropolishingScene,
};
