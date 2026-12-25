/**
 * Animation-only machining operations (lathe operations, reamers and taps, milling cutters,
 * saws, gear manufacture, boring mill). Pure scene functions of progress; material is removed only where the tool
 * has been, tools are rigid, and rotation is tied to feed (taps advance one pitch per turn, gears roll in mesh).
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { EASE, timeline } from '../../core/kinematics';
import { DEG, clamp, lerp } from '../../core/numeric';
import { gearPts, rect, type Scene, type Shape } from '../../core/shapes';
import { P, TAU, axis, box, chuck, circ, clipTo, dim, flow, inset, lead, line, mod, poly, roll, rotArrow, tailstock, txt, vec } from '../../core/tech';
import { commaChips, helicalChip, latheTool, millingCutter } from '../../core/cutting';

export const VW = 760;
export const VH = 320;
const cy = 138;
const r3 = (v: number) => Number(v.toPrecision(3));
const frac = (u: number) => u - Math.floor(u);
/** Triangle wave 0…1…0 per unit (thread profile). */
const tri = (u: number) => 1 - Math.abs(2 * frac(u) - 1);

/** Scratch lines on a rotating bar (side view) between xa and xb. */
function stripes(turns: number, R: (x: number) => number, xa: number, xb: number, yc = cy): Shape[] {
  if (xb - xa < 3) return [];
  return [0, 1, 2].flatMap((k) => {
    const ph = TAU * (turns + k / 3);
    if (Math.sin(ph) <= 0.05) return [];
    return [line(Array.from({ length: 19 }, (_, i) => { const x = lerp(xa + 1.5, xb - 1.5, i / 18); return P(x, yc - Math.cos(ph) * R(x) * 0.97); }), k === 0 ? 'bg' : 'shade', 0.9, { op: 0.4 })];
  });
}

const spinMark = (x: number, yc = cy, r = 30): Shape[] => [
  { k: 'line', pts: arcPts(x, yc, r, -1.8, 1.5, 16).map((q) => P(x + (q.x - x) * 0.36, q.y)), stroke: 'velocity', w: 1.6 },
  poly([P(x - 2, yc + r + 2), P(x + 8, yc + r - 2), P(x + 2, yc + r - 9)], 'velocity'),
];

// ───────────────────────────── profiling ─────────────────────────────

export const PROF = { xa: 240, xb: 480, R0: 56 };
/** Finished profile radius. */
export function profileR(x: number): number {
  const u = clamp((x - PROF.xa) / (PROF.xb - PROF.xa), 0, 1);
  return 45 - 17 * Math.sin(Math.PI * u) ** 2 + 6 * Math.sin(2 * Math.PI * u) * u;
}

function profilingScene(p: number): Scene {
  const { xa, xb, R0 } = PROF;
  const xT = lerp(xb, xa, p);
  const R = (x: number) => (x >= xT && x >= xa && x <= xb ? profileR(x) : x > xb ? 50 : R0);
  const turns = 9 * p;
  const cutXs = Array.from({ length: 60 }, (_, i) => lerp(xT, xb, i / 59));
  const shapes: Shape[] = [
    axis(P(20, cy), P(640, cy)),
    box(98, cy - R0, Math.max(0, xT - 98), 2 * R0, 'work', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    poly([...cutXs.map((x) => P(x, cy - profileR(x))), ...cutXs.map((x) => P(x, cy + profileR(x))).reverse()], 'fresh', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    box(xb, cy - 50, 40, 100, 'work', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    ...stripes(turns, R, 120, xT),
    ...stripes(turns, R, xT, xb),
    ...chuck(98, cy, 88, R0, turns * 360),
    ...tailstock(xb + 40, cy, 17),
    // programmed contour
    line(Array.from({ length: 70 }, (_, i) => { const x = lerp(xa, xb, i / 69); return P(x, cy + profileR(x)); }), 'velocity', 1, { dash: '5 3' }),
    ...latheTool(P(xT, cy + profileR(xT))),
    ...(p > 0.01 && p < 0.99 ? helicalChip(P(xT + 5, cy + profileR(xT) + 3), 0.55, turns, { len: 50, r: 6 }) : []),
    vec(P(xT - 14, cy + 130), P(xT - 54, cy + 130), 'velocity', undefined),
    txt(xT - 60, cy + 134, 'z feed', 'end', 'note'),
    { k: 'vec', a: P(xT + 48, cy + 92), b: P(xT + 48, cy + 128), both: true, stroke: 'velocity' },
    txt(xT + 56, cy + 114, 'x feed', 'start', 'note'),
    ...spinMark(30),
    lead(P(lerp(xa, xb, 0.35), cy + profileR(lerp(xa, xb, 0.35))), P(150, 262), 'Programmed contour x(z)', 'middle'),
  ];
  return {
    shapes,
    view: 'Plan view, CNC lathe',
    phase: 'contour turning',
    stages: [['One contouring pass', 1]],
    hud: [
      ['Programmed radius at the tool', `${Math.round((profileR(xT) / R0) * 100)} % of the stock radius`],
      ['Axes', 'x and z move together (2-axis interpolation)'],
      ['Constant surface speed', `N ∝ 1/D: ×${r3(R0 / profileR(xT))} here`],
    ],
    probe: { gaps: { tipOnProfile: 0 }, rigid: { stock: R0 } },
  };
}

// ───────────────────────────── form tool ─────────────────────────────

export const FORM = { xa: 280, w: 150, depth: 26, R0: 56 };
export function formDepth(x: number): number {
  const u = clamp((x - FORM.xa) / FORM.w, 0, 1);
  return FORM.depth * Math.max(0, Math.sin(Math.PI * u)) ** 1.4 * (0.7 + 0.3 * Math.cos(2 * Math.PI * (u - 0.35)));
}

function formToolScene(p: number): Scene {
  const { xa, w, R0, depth } = FORM;
  const plunge = clamp(p / 0.84, 0, 1) * depth;
  const back = clamp((p - 0.88) / 0.12, 0, 1) * 26;
  const turns = 10 * p;
  const cut = (x: number) => Math.max(0, formDepth(x) - (depth - plunge));
  const R = (x: number) => (x > xa && x < xa + w ? R0 - cut(x) : R0);
  const xs = Array.from({ length: 81 }, (_, i) => xa + (w * i) / 80);
  const bar = [P(98, cy - R0), ...xs.map((x) => P(x, cy - R(x))), P(520, cy - R0)];
  const yT = cy + R0 - plunge + back;
  const tool = [...xs.map((x) => P(x, yT + depth - formDepth(x))), P(xa + w, yT + depth + 30), P(xa, yT + depth + 30)];
  const engaged = xs.filter((x) => cut(x) > 0.3).length / xs.length;
  const shapes: Shape[] = [
    axis(P(20, cy), P(660, cy)),
    poly([...bar, ...bar.map((q) => P(q.x, 2 * cy - q.y)).reverse()], 'work', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    clipTo([...bar, ...bar.map((q) => P(q.x, 2 * cy - q.y)).reverse()], xs.filter((_, i) => i % 5 === 0 && cut(xs[i]) > 0.5).map((x) => line([P(x, cy - R(x)), P(x, cy + R(x))], 'bg', 0.6, { op: 0.25 }))),
    ...stripes(turns, R, 120, 518),
    ...chuck(98, cy, 88, R0, turns * 360),
    ...tailstock(520, cy, 17),
    poly(tool, 'brass', { stroke: 'edge', w: 1.2 }),
    box(xa + 18, yT + depth + 30, w - 36, 70, 'steel', { stroke: 'edge' }),
    ...(plunge > 0.6 && plunge < depth ? helicalChip(P(xa + w * 0.45, yT + 3), 2.9, turns, { len: 70, r: 7, w: 3, pitch: 9 }) : []),
    vec(P(xa - 18, yT + 92), P(xa - 18, yT + 56), 'velocity'),
    txt(xa - 26, yT + 78, 'radial plunge', 'end', 'note'),
    ...spinMark(30),
    lead(P(xa + w * 0.75, yT + depth + 12), P(600, 306), 'Form tool: the edge is the negative of the part', 'middle'),
  ];
  return {
    shapes,
    view: 'Plan view',
    phase: p < 0.84 ? 'radial plunge' : p < 0.88 ? 'dwell (spark out)' : 'tool retracts',
    stages: [
      ['Plunge', 0.84],
      ['Dwell', 0.88],
      ['Retract', 1],
    ],
    hud: [
      ['Plunge depth', `${Math.round((plunge / depth) * 100)} %`],
      ['Edge engaged', `${Math.round(engaged * 100)} % of the tool width`],
      ['Cutting force', 'F_c ∝ engaged width, hence chatter on wide profiles'],
    ],
    probe: { rigid: { tool: w }, front: plunge },
  };
}

// ───────────────────────────── face grooving ─────────────────────────────

function faceGroovingScene(p: number): Scene {
  const R0 = 66;
  const xF = 420;
  const r1 = 28;
  const r2 = 46;
  const D = 62;
  const z = clamp(p / 0.86, 0, 1) * D;
  const out = clamp((p - 0.9) / 0.1, 0, 1) * 80;
  const turns = 8 * p;
  const xT = xF - z + out;
  const up = [P(98, cy - R0), P(xF, cy - R0), P(xF, cy - r2), P(xF - z, cy - r2), P(xF - z, cy - r1), P(xF, cy - r1), P(xF, cy), P(98, cy)];
  const a = turns * TAU;
  const fx = 648;
  const shapes: Shape[] = [
    axis(P(20, cy), P(520, cy)),
    poly(up, 'work', { stroke: 'edge', w: 1.2 }),
    box(98, cy, xF - 98, R0, 'work', { stroke: 'edge', w: 1.1 }),
    poly(rect(98, cy, xF - 98, R0), { g: 'lin', a: P(0, cy), b: P(0, cy + R0), stops: [[0, '#fff', 0.2], [0.5, '#000', 0.05], [1, '#000', 0.4]] }),
    ...stripes(turns, () => R0, 120, xF).filter((s) => s.k === 'line' && s.pts[0].y > cy),
    ...(z > 0.5 ? [box(xF - z, cy - r2, z, r2 - r1, 'bg', { stroke: 'edge', w: 0.8 })] : []),
    ...chuck(98, cy, 92, R0, turns * 360),
    // grooving blade curved to clear the outer wall of the groove
    poly([P(xT, cy - r2 + 1), P(xT, cy - r1 - 1), P(xT + 78, cy - r1 - 2), P(xT + 78, cy - r2 + 3)], 'brass', { stroke: 'edge', w: 1.1 }),
    box(xT + 78, cy - r2 - 16, 64, r2 - r1 + 34, 'steel', { stroke: 'edge' }),
    ...(p > 0.02 && p < 0.86 ? helicalChip(P(xT + 2, cy - (r1 + r2) / 2), 0.15, turns, { len: Math.max(24, z + 18), r: 6.5 }) : []),
    vec(P(xT + 130, cy + 22), P(xT + 84, cy + 22), 'velocity'),
    txt(xT + 107, cy + 40, 'axial feed', 'middle', 'note'),
    ...(z > 14 ? [dim(P(xF - z, cy - R0), P(xF, cy - R0), 14, 'groove depth')] : []),
    ...spinMark(30),
    // face view
    circ(P(fx, 222), 66, 'work', { stroke: 'edge', w: 1.1 }),
    ...(z > 0.5 ? [circ(P(fx, 222), r2, 'bg', { stroke: 'edge', w: 0.8 }), circ(P(fx, 222), r2 - 0.5, 'shade', { op: 0.35 }), circ(P(fx, 222), r1, 'work', { stroke: 'edge', w: 0.8 })] : []),
    line([P(fx + 54 * Math.cos(a), 222 + 54 * Math.sin(a)), P(fx + 64 * Math.cos(a), 222 + 64 * Math.sin(a))], 'accent', 2),
    box(fx + 4 - 8, 222 - r2 + 1, 8, r2 - r1 - 2, 'brass', { stroke: 'edge', w: 0.8 }),
    ...rotArrow(P(fx, 222), 74, -0.4, -1.4),
    txt(fx, 310, 'End face', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Upper half in section',
    phase: p < 0.86 ? 'axial feed into the end face' : 'tool retracts',
    stages: [
      ['Feed in', 0.86],
      ['Dwell', 0.9],
      ['Retract', 1],
    ],
    hud: [
      ['Groove depth', `${Math.round((z / D) * 100)} %`],
      ['Blade shape', 'curved: its clearance must suit the groove radius'],
      ['Chip', 'has to leave through the narrow groove, so it must be curled tightly'],
    ],
    probe: { front: z - out * 0, rigid: { blade: r2 - r1 } },
  };
}

// ───────────────────────────── knurling ─────────────────────────────

function knurlingScene(p: number): Scene {
  const R = 48;
  const rk = 17;
  const xa = 210;
  const xb = 450;
  const xT = lerp(xb, xa, p);
  const press = clamp(p / 0.05, 0, 1);
  const turns = 12 * p;
  const deg = turns * 360;
  const n = 34;
  const zone = rect(xT, cy - R, Math.max(0, xb - xT), 2 * R);
  const lines: Shape[] = [];
  if (xb - xT > 1)
    for (const s of [-1, 1])
      for (let k = 0; k < n; k++) {
        // 30° helices of opposite hand on the cylinder; only the front half is visible
        const pts: Pt[] = [];
        for (let i = 0; i <= 24; i++) {
          const x = lerp(xT, xb, i / 24);
          const a = turns * TAU + (k * TAU) / n + (s * (x - xT) * Math.tan(30 * DEG)) / R;
          if (Math.sin(a) > 0.02) pts.push(P(x, cy - R * Math.cos(a)));
          else if (pts.length > 1) {
            lines.push(line(pts.splice(0), 'edge', 0.8, { op: 0.75 }));
          } else pts.length = 0;
        }
        if (pts.length > 1) lines.push(line(pts, 'edge', 0.8, { op: 0.75 }));
      }
  const wheelS = (s: 1 | -1): Shape[] => {
    const c = P(xT, cy - s * (R + rk - 1.2 * press));
    return [
      box(xT - 11, c.y - rk, 22, 2 * rk, 'steel', { cyl: 'x', stroke: 'edge', w: 1.1 }),
      ...Array.from({ length: 9 }, (_, i) => {
        const a = mod(((-turns * R) / rk) * s + i / 9 / 2, 0.5) * TAU;
        const y = c.y - rk * Math.cos(a);
        return line([P(xT - 11, y - 3), P(xT + 11, y + 3)], 'edge', 0.8, { op: 0.8 });
      }),
      circ(c, 3.2, 'frame', { stroke: 'edge', w: 0.8 }),
    ];
  };
  const shapes: Shape[] = [
    axis(P(20, cy), P(620, cy)),
    box(98, cy - R, 400, 2 * R, 'work', { cyl: 'x', stroke: 'edge', w: 1.1 }),
    box(xT, cy - R - 1, Math.max(0, xb - xT), 2 * R + 2, 'fresh', { cyl: 'x', stroke: 'edge', w: 0.9 }),
    clipTo(zone, lines),
    ...stripes(turns, () => R, 120, xT),
    ...chuck(98, cy, 84, R, deg),
    ...tailstock(498, cy, 16),
    ...wheelS(1),
    ...wheelS(-1),
    // fork holder carries both wheels, so the radial forces balance
    poly([P(xT + 13, cy - R - rk - 12), P(xT + 25, cy - R - rk - 12), P(xT + 25, cy + R + rk + 30), P(xT + 13, cy + R + rk + 30)], 'steel', { stroke: 'edge', op: 0.92 }),
    box(xT - 14, cy - R - rk - 18, 39, 9, 'steel', { stroke: 'edge' }),
    box(xT - 14, cy + R + rk + 9, 39, 9, 'steel', { stroke: 'edge' }),
    box(xT - 4, cy + R + rk + 30, 46, 40, 'steel', { stroke: 'edge' }),
    vec(P(xT, cy - R - rk * 2 - 34), P(xT, cy - R - rk * 2 - 12), 'force'),
    vec(P(xT - 18, cy + R + rk + 48), P(xT - 58, cy + R + rk + 48), 'velocity'),
    ...spinMark(30),
    ...inset(586, 18, 160, 116, 'Surface: displaced, not cut', [
      (() => {
        const f = (x: number) => 92 - (9 + 9 * press) * 0 - 11 * press * (tri((x - 586) / 20) - 0.5);
        const xs = Array.from({ length: 65 }, (_, i) => 586 + i * 2.5);
        return poly([...xs.map((x) => P(x, f(x))), P(746, 140), P(586, 140)], 'fresh', { stroke: 'edge' });
      })(),
      line([P(586, 92), P(746, 92)], 'muted', 0.9, { dash: '4 3' }),
      txt(738, 82, 'original Ø', 'end', 'note'),
    ]),
  ];
  return {
    shapes,
    view: 'Plan view, diamond pattern with two knurls',
    phase: press < 1 ? 'wheels pressed in' : 'wheels roll along the bar',
    stages: [
      ['Press in', 0.05],
      ['Traverse', 1],
    ],
    hud: [
      ['Wheel speed', `ω_w = ω·R/r = ${r3(R / rk)} ω (no slip)`],
      ['Pattern', '30° right- and left-hand helices give diamonds'],
      ['Diameter', 'grows: the metal is pushed up between the teeth'],
    ],
    probe: { rigid: { wheel: rk }, front: xb - xT },
  };
}

// ───────────────────────────── reaming ─────────────────────────────

function reamingScene(p: number): Scene {
  const cx = 250;
  const top = 116;
  const bot = 276;
  const r0 = 33;
  const r1 = 38;
  const z = clamp(p / 0.82, 0, 1) * (bot - top + 22);
  const back = clamp((p - 0.86) / 0.14, 0, 1) * (bot - top + 22);
  const yT = top + z - back;
  const cut = Math.min(bot, top + z);
  const turns = 5 * p;
  const ch = 10;
  const flutes = Array.from({ length: 6 }, (_, i) => {
    const a = turns * TAU + (i * TAU) / 6;
    return Math.sin(a) > 0.05 ? [box(cx - (r1 - 3) * Math.cos(a) - 2.6 * Math.sin(a), -60, 5.2 * Math.sin(a) + 0.4, yT + 60 - ch * 0.4, '#3d4a5c', { op: 0.75 }), line([P(cx - (r1 - 3) * Math.cos(a) + 2.6 * Math.sin(a), -60), P(cx - (r1 - 3) * Math.cos(a) + 2.6 * Math.sin(a), yT - ch * 0.4)], 'bg', 0.8, { op: 0.6 })] : [];
  }).flat();
  const reamer = [P(cx - r1, -60), P(cx + r1, -60), P(cx + r1, yT - ch), P(cx + r0 - 1, yT), P(cx - r0 + 1, yT), P(cx - r1, yT - ch)];
  const wall = (s: 1 | -1) => [P(cx + s * r1, top), P(cx + s * 150, top), P(cx + s * 150, bot), P(cx + s * r0, bot), ...(cut < bot ? [P(cx + s * r0, cut), P(cx + s * r1, Math.max(top, cut - ch))] : [P(cx + s * r1, bot)])];
  const rough = (s: 1 | -1) => Array.from({ length: 30 }, (_, i) => {
    const y = lerp(cut, bot, i / 29);
    return P(cx + s * (r0 + 1.5 * Math.sin(y * 0.9) + 0.8 * Math.sin(y * 2.3)), y);
  });
  const shapes: Shape[] = [
    ...([1, -1] as const).map((s) => poly(cut > top ? wall(s) : [P(cx + s * r0, top), P(cx + s * 150, top), P(cx + s * 150, bot), P(cx + s * r0, bot)], 'work', { stroke: 'edge', w: 1.2 })),
    ...(cut < bot ? [line(rough(1), 'force', 1.2), line(rough(-1), 'force', 1.2)] : []),
    ...(cut > top + ch ? [line([P(cx - r1, top), P(cx - r1, cut - ch)], 'velocity', 1.8), line([P(cx + r1, top), P(cx + r1, cut - ch)], 'velocity', 1.8)] : []),
    poly(reamer, 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }),
    clipTo(reamer, flutes),
    line([P(cx - r1, yT - ch), P(cx - r0 + 1, yT)], 'force', 1.7),
    line([P(cx + r1, yT - ch), P(cx + r0 - 1, yT)], 'force', 1.7),
    axis(P(cx, 4), P(cx, 312)),
    vec(P(cx + 66, 40), P(cx + 66, 84), 'velocity'),
    txt(cx + 74, 66, 'f ≈ 2–3 × drilling feed', 'start', 'note'),
    lead(P(cx + r1, top + 16), P(450, 150), 'Reamed wall', 'start'),
    ...(cut < bot - 12 ? [lead(P(cx + r0, bot - 14), P(450, 250), 'Drilled wall (feed marks)', 'start')] : []),
    // end view
    circ(P(640, 100), 58, 'work', { stroke: 'edge' }),
    circ(P(640, 100), 40, 'bg', { stroke: 'edge', w: 0.8 }),
    poly(gearPts(P(640, 100), 31, 8.6, 6, turns * TAU, 0.34), 'steel', { stroke: 'edge', w: 1 }),
    ...rotArrow(P(640, 100), 66, -2.2, -1.2),
    txt(640, 178, '6 flutes, straight or left-hand helix', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Axial section of the hole',
    phase: p < 0.82 ? 'reaming' : 'withdrawing (spindle still turns forward)',
    stages: [
      ['Feed', 0.82],
      ['Dwell', 0.86],
      ['Withdraw', 1],
    ],
    hud: [
      ['Stock removed', '0.1–0.4 mm on the diameter (drawn enlarged)'],
      ['Tolerance / finish', 'IT7–IT8, R_a 0.8–1.6 µm'],
      ['Not corrected', 'hole position: the reamer follows the drilled hole'],
    ],
    probe: { rigid: { reamer: 2 * r1 }, gaps: { wall: 0 } },
  };
}

// ───────────────────────────── tapping ─────────────────────────────

const tapTl = timeline([
  { name: 'tap in', share: 55, ease: EASE.linear },
  { name: 'reverse', share: 45, ease: EASE.linear },
]);
export const TAP = { cx: 250, top: 96, holeDepth: 164, rm: 28, rM: 37, pitch: 12, zMax: 128 };

export function tapFrame(p: number) {
  const { zMax, pitch } = TAP;
  const zIn = zMax * tapTl.u(p, 'tap in');
  const z = zIn - (zMax + 30) * tapTl.u(p, 'reverse');
  return { z, zCut: zIn, turns: z / pitch };
}

function tappingScene(p: number): Scene {
  const { cx, top, holeDepth, rm, rM, pitch } = TAP;
  const f = tapFrame(p);
  const yT = top + f.z;
  const bot = top + holeDepth;
  const entry = 3 * pitch; // chamfered (taper) threads
  // thread helix on the hole wall: crest positions fixed to the work
  const wallR = (y: number, s: 1 | -1) => {
    const d = y - top;
    if (d < 0 || d > f.zCut) return rm;
    const prof = tri(d / pitch + (s > 0 ? 0 : 0.5));
    const grow = clamp((f.zCut - d) / entry, 0, 1);
    return rm + (rM - rm) * prof * grow;
  };
  const tapR = (y: number, s: 1 | -1) => {
    const d = y - top;
    const prof = tri(d / pitch + (s > 0 ? 0 : 0.5));
    const grow = clamp((yT - y) / entry, 0, 1);
    return rm - 2 + (rM - rm + 2) * prof * grow;
  };
  const ys = Array.from({ length: 130 }, (_, i) => top + (holeDepth * i) / 129);
  const side = (s: 1 | -1) => poly([...ys.map((y) => P(cx + s * wallR(y, s), y)), P(cx, bot + 16), P(cx, bot + 44), P(cx + s * 150, bot + 44), P(cx + s * 150, top)], 'work', { stroke: 'edge', w: 1.1 });
  const ty = Array.from({ length: 150 }, (_, i) => lerp(-20, yT, i / 149));
  const body = [...ty.map((y) => P(cx - tapR(y, -1), y)), ...ty.map((y) => P(cx + tapR(y, 1), y)).reverse()];
  const a0 = f.turns * TAU;
  const shapes: Shape[] = [
    side(1),
    side(-1),
    poly(body, 'steel', { cyl: 'y', stroke: 'edge', w: 1 }),
    clipTo(body, [
      ...[0, 1, 2, 3].flatMap((i) => {
        const a = a0 + (i * TAU) / 4;
        return Math.sin(a) > 0.08 ? [box(cx - rm * 0.95 * Math.cos(a) - 6 * Math.sin(a), -30, 12 * Math.sin(a), yT + 30, '#3d4a5c', { op: 0.82 })] : [];
      }),
      ...Array.from({ length: 22 }, (_, i) => {
        const y = yT - mod(0, pitch) - i * pitch;
        return line([P(cx - rM, y + pitch / 4), P(cx + rM, y - pitch / 4)], 'edge', 0.8, { op: 0.55 });
      }),
    ]),
    axis(P(cx, 2), P(cx, 316)),
    ...(f.zCut > 4 ? [{ k: 'dim' as const, a: P(cx + 152, top), b: P(cx + 152, top + f.zCut), off: 14, text: `${r3(f.zCut / pitch)} p` }] : []),
    { k: 'line', pts: arcPts(cx, 22, 46, 0.2, Math.PI - 0.2, 14).map((v) => P(v.x, 22 + (v.y - 22) * 0.28)), stroke: 'velocity', w: 1.6 },
    poly(tapTl.u(p, 'reverse') > 0 ? [P(cx - 47, 20), P(cx - 48, 30), P(cx - 39, 28)] : [P(cx + 47, 20), P(cx + 48, 30), P(cx + 39, 28)], 'velocity'),
    vec(P(cx + 70, tapTl.u(p, 'reverse') > 0 ? 70 : 36), P(cx + 70, tapTl.u(p, 'reverse') > 0 ? 36 : 70), 'velocity'),
    lead(P(cx - rm, bot - 6), P(92, 252), 'Tap drill ≈ D − p', 'end'),
    // flute section
    circ(P(618, 130), 66, 'work', { stroke: 'edge' }),
    circ(P(618, 130), 46, 'bg', { stroke: 'edge', w: 0.8 }),
    poly(gearPts(P(618, 130), 22, 23.5, 4, a0, 0.5), 'steel', { stroke: 'edge', w: 1 }),
    ...[0, 1, 2, 3].map((i) => circ(P(618 + 33 * Math.cos(a0 + (i * TAU) / 4 + 1.15), 130 + 33 * Math.sin(a0 + (i * TAU) / 4 + 1.15)), 4.6, 'chip', { stroke: 'edge', w: 0.7 })),
    txt(618, 214, 'Section: chips collect in the flutes', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Axial section of the hole',
    phase: tapTl.at(p).name,
    stages: [
      ['Tap in', 0.55],
      ['Reverse out', 1],
    ],
    hud: [
      ['Turns × pitch', `${r3(Math.max(0, f.turns))} × p = depth`],
      ['Chamfer', 'the first 3 threads share the cutting, the rest guide'],
      ['Thread depth', `${r3(((rM - rm) / pitch) * 100)} % of p (drawn), 0.54 p for ISO 75 %`],
    ],
    probe: { rigid: { tap: 2 * rM } },
  };
}

// ───────────────────────────── end milling ─────────────────────────────

export const ENDM = { y: 132, rc: 30, xa: 92, xb: 480 };

function endMillScene(p: number): Scene {
  const { y, rc, xa, xb } = ENDM;
  const x = lerp(xa - rc - 2, xb - 70, p);
  const turns = 10 * p;
  const a0 = turns * TAU;
  const z = 4;
  const slot = x > xa - rc ? [P(xa, y - rc), P(Math.max(xa, x), y - rc), ...arcPts(x, y, rc, -Math.PI / 2, Math.PI / 2, 20).filter((q) => q.x >= xa), P(Math.max(xa, x), y + rc), P(xa, y + rc)] : [];
  // feed marks: cusps left by successive teeth on the floor
  const marks: Shape[] = [];
  for (let s = x; s > xa - rc; s -= 13) marks.push(line(arcPts(s, y, rc - 1.5, -1.45, 1.45, 14).filter((q) => q.x >= xa), 'shade', 0.6, { op: 0.45 }));
  const sy = 262;
  const shapes: Shape[] = [
    box(xa, y - 88, xb - xa, 176, 'work', { stroke: 'edge', w: 1.2 }),
    ...(slot.length ? [poly(slot, 'fresh', { stroke: 'edge', w: 1 }), clipTo(slot, marks)] : []),
    // cutter from above: 4 flutes
    circ(P(x, y), rc, 'steel', { stroke: 'edge', w: 1.1 }),
    ...Array.from({ length: z }, (_, i) => {
      const a = a0 + (i * TAU) / z;
      return poly([P(x + rc * Math.cos(a), y + rc * Math.sin(a)), P(x + rc * 0.2 * Math.cos(a + 0.5), y + rc * 0.2 * Math.sin(a + 0.5)), P(x + rc * 0.72 * Math.cos(a - 0.75), y + rc * 0.72 * Math.sin(a - 0.75)), P(x + rc * 0.98 * Math.cos(a - 0.9), y + rc * 0.98 * Math.sin(a - 0.9)), P(x + rc * 0.98 * Math.cos(a - 0.14), y + rc * 0.98 * Math.sin(a - 0.14))], '#3d4a5c', { op: 0.8 });
    }),
    circ(P(x, y), rc, undefined, { stroke: 'edge', w: 1.1 }),
    ...rotArrow(P(x, y), rc + 12, -2.6, -1.4),
    // engaged teeth with their instantaneous chip thickness h = f_z·sin ψ
    ...Array.from({ length: z }, (_, i) => a0 + (i * TAU) / z).filter((a) => Math.cos(a) > 0.1 && x + rc > xa).map((a) => vec(P(x + (rc + 20 * Math.cos(a)) * Math.cos(a), y + (rc + 20 * Math.cos(a)) * Math.sin(a)), P(x + rc * Math.cos(a), y + rc * Math.sin(a)), 'force', undefined, 1.4)),
    ...(x + rc > xa ? commaChips(P(x + rc * 0.4, y - rc * 0.9), -1.9, turns * 0.35, { n: 6, speed: 46 }) : []),
    vec(P(x + rc + 34, y), P(x + rc + 74, y), 'velocity'),
    axis(P(xa - 40, y), P(xb + 26, y)),
    dim(P(xa, y - rc), P(xa, y + rc), -16, 'D'),
  ];
  // side view
  shapes.push(
    box(xa, sy - 6, xb - xa, 46, 'work', { stroke: 'edge', w: 1.1 }),
    ...(x > xa - rc ? [box(xa, sy - 6, Math.max(0, x + rc - xa), 18, 'bg', { stroke: 'edge', w: 0.7 })] : []),
  );
  // chip-thickness diagram
  const gx = 530;
  const gy = 150;
  const ang = mod(a0 + Math.PI / 2, TAU / z);
  shapes.push(
    line([P(gx, gy - 84), P(gx, gy), P(gx + 200, gy)], 'ink', 1),
    line(Array.from({ length: 41 }, (_, i) => P(gx + i * 5, gy - 70 * Math.sin((Math.PI * i) / 40))), 'velocity', 1.6),
    ...[0, 1].filter((k) => ang + (k * TAU) / z < Math.PI).map((k) => circ(P(gx + ((ang + (k * TAU) / z) / Math.PI) * 200, gy - 70 * Math.sin(ang + (k * TAU) / z)), 3.6, 'force')),
    txt(gx + 2, gy - 90, 'Chip thickness h = f_z·sin ψ', 'start', 'note'),
    txt(gx, gy + 14, '0°', 'middle', 'note'),
    txt(gx + 100, gy + 14, '90°', 'middle', 'note'),
    txt(gx + 200, gy + 14, '180°', 'middle', 'note'),
    txt(gx + 100, gy + 30, 'tooth angle ψ in a full slot: two teeth always cut', 'middle', 'note'),
  );
  // end mill in side view
  const hy = sy + 12;
  shapes.push(
    box(x - rc, 226, 2 * rc, hy - 226, 'steel', { cyl: 'y', stroke: 'edge' }),
    clipTo(rect(x - rc, 226, 2 * rc, hy - 226), Array.from({ length: 6 }, (_, i) => line([P(x - rc, hy - i * 15 + mod(turns * 60, 15)), P(x + rc, hy - 26 - i * 15 + mod(turns * 60, 15))], '#3d4a5c', 5, { op: 0.7 }))),
  );
  return {
    shapes,
    view: 'Plan view (top) and side view (bottom)',
    phase: 'slotting',
    stages: [['Full-width slot, one pass', 1]],
    hud: [
      ['Slot width', '= cutter diameter'],
      ['Side force', 'deflects the slender cutter, so finish with a light side pass'],
      ['Feed per tooth', 'f_z = v_f/(N·z)'],
    ],
    probe: { rigid: { cutter: rc }, front: x },
  };
}

// ───────────────────────────── arbor cutters ─────────────────────────────

function arborScene(p: number, kind: 'straddle' | 'slit'): Scene {
  const r = kind === 'straddle' ? 62 : 78;
  const d = kind === 'straddle' ? 34 : 52;
  const xa = 70;
  const xb = 400;
  const top = 196;
  const yC = top + d - r;
  const A = Math.sqrt(r * r - (r - d) ** 2);
  const x = lerp(xa - A - 4, xb + 6, p);
  const turns = 5 * p;
  const deg = -turns * 360;
  const surf: Pt[] = [];
  for (let i = 0; i <= 120; i++) {
    const q = lerp(xa, xb, i / 120);
    let y = top;
    if (q <= x) y = top + d;
    else if (q <= x + A) y = Math.min(top + d, yC + Math.sqrt(Math.max(0, r * r - (q - x) ** 2)));
    surf.push(P(q, y));
  }
  const nT = kind === 'straddle' ? 14 : 26;
  const shapes: Shape[] = [
    box(40, 274, 400, 18, 'steel', { stroke: 'edge' }),
    box(xa, top, xb - xa, 78, 'work', { stroke: 'edge', w: 1 }),
    clipTo([P(xa, top), ...surf, P(xb, top)], [box(xa, top, xb - xa, d + 2, 'fresh', { op: 0.9 }), ...Array.from({ length: 60 }, (_, i) => line(arcPts(x - i * 9, yC, r, 0.25, Math.PI * 0.55, 16), 'shade', 0.5, { op: 0.35 }))]),
    line(surf.filter((q) => q.y > top + 0.5), 'edge', 1),
    ...millingCutter(P(x, yC), r, deg, nT, false),
    ...rotArrow(P(x, yC), r + 12, -0.9, -1.9),
    vec(P(x + 10, yC - r - 22), P(x + 52, yC - r - 22), 'velocity'),
    ...(x + A > xa && x < xb ? commaChips(P(Math.min(xb, x + A), top), -1.1, turns * 1.2, { n: 8, speed: 56, size: 3.6 }) : []),
    line([P(x, yC - r - 8), P(x, 298)], 'muted', 0.9, { dash: '9 3 2 3' }),
    txt(x, 310, 'A–A', 'middle', 'note'),
  ];
  // section A–A
  const sx = 618;
  // the plane A–A moves with the cutter: before it meets the part, the part is only indicated
  const met = 0.22 + 0.78 * clamp((x - xa + 6) / 14, 0, 1);
  const hw = 52;
  const sy = 196;
  const arb = sy + d - r;
  const cutters: [number, number][] = kind === 'straddle' ? [[-hw - 20, 24], [hw - 4, 24]] : [[-4, 8]];
  const collars: [number, number, number][] = kind === 'straddle' ? [[-hw + 4, 2 * hw - 8, 17], [-hw - 38, 18, 17], [hw + 20, 18, 17]] : [[-22, 18, 24], [4, 18, 24], [-62, 40, 17], [22, 40, 17]];
  const finished = kind === 'straddle' ? hw - 4 : 4;
  const stock = kind === 'straddle' ? [P(sx - hw - 14, sy + d), P(sx - finished, sy + d), P(sx - finished, sy), P(sx + finished, sy), P(sx + finished, sy + d), P(sx + hw + 14, sy + d), P(sx + hw + 14, 274), P(sx - hw - 14, 274)] : [P(sx - hw - 14, sy), P(sx - 4, sy), P(sx - 4, sy + d), P(sx + 4, sy + d), P(sx + 4, sy), P(sx + hw + 14, sy), P(sx + hw + 14, 274), P(sx - hw - 14, 274)];
  shapes.push(
    box(sx - 100, 274, 200, 18, 'steel', { stroke: 'edge' }),
    poly(stock, 'work', { stroke: 'edge', w: 1.2, op: met }),
    box(sx - 116, arb - 10, 232, 20, 'steel', { cyl: 'x', stroke: 'edge' }),
    // spacers clamp the cutters on the arbor; the one between two cutters sets their distance
    ...collars.map(([q, w, h]) => box(sx + q, arb - h, w, 2 * h, 'frame', { cyl: 'x', stroke: 'edge' })),
    ...cutters.map(([c, w]) => box(sx + c, arb - r, w, 2 * r, 'tool', { stroke: 'edge', w: 1.1 })),
    txt(sx, 310, 'Section A–A', 'middle', 'note'),
  );
  if (kind === 'straddle') shapes.push(dim(P(sx - finished, arb - r), P(sx + finished, arb - r), 12, 'set by the spacer'));
  else shapes.push(lead(P(sx + 3, arb - r + 8), P(sx + 22, arb - r - 6), 'Dished for clearance', 'start'));
  return {
    shapes,
    view: 'Side view and section',
    phase: kind === 'straddle' ? 'two parallel faces in one pass' : 'narrow slot',
    stages: [
      ['Approach', (A + 4) / (xb + 6 - xa + A + 4)],
      ['Cut', 1],
    ],
    hud:
      kind === 'straddle'
        ? [
            ['Faces', 'parallel and at an exact distance: spacer width on the arbor'],
            ['Approach length', `√(d(D−d)) = ${r3(A / (2 * r))} D`],
            ['Axial forces', 'of the two cutters cancel'],
          ]
        : [
            ['Teeth engaged', `${r3((nT * Math.acos(1 - d / r)) / TAU)} of ${nT}`],
            ['Approach length', `√(d(D−d)) = ${r3(A / (2 * r))} D`],
            ['Risk', 'thin saw buckles if the chip space is overfilled'],
          ],
    probe: { rigid: { cutter: r }, front: x },
  };
}

// ───────────────────────────── band sawing ─────────────────────────────

export const SAW = { c: P(280, 164), r: 92, pitch: 13 };

function sawingScene(p: number): Scene {
  const { c, r, pitch } = SAW;
  const y = lerp(c.y - r - 6, c.y + r + 4, p); // tooth tips
  const v = p * 1500;
  const band = 15;
  const teeth: Pt[] = [P(20, y - band), P(540, y - band)];
  const x0 = 20 - mod(v, pitch);
  const tp: Pt[] = [];
  for (let x = x0; x <= 545; x += pitch) tp.push(P(x, y - 6), P(x + pitch * 0.18, y), P(x + pitch * 0.3, y - 6.5), P(x + pitch * 0.6, y - 7));
  teeth.push(...tp.reverse());
  const chord = Math.abs(y - c.y) < r ? 2 * Math.sqrt(r * r - (y - c.y) ** 2) : 0;
  const cutPts = chord > 0 ? arcPts(c.x, c.y, r, Math.PI + Math.asin((c.y - y) / r), TAU - Math.asin((c.y - y) / r), 40) : y > c.y ? arcPts(c.x, c.y, r, 0, TAU, 50) : [];
  const shapes: Shape[] = [
    circ(c, r, 'work', { stroke: 'edge', w: 1.3 }),
    ...(cutPts.length ? [poly(cutPts, 'fresh', { stroke: 'edge', w: 0.8 }), clipTo(cutPts, Array.from({ length: 50 }, (_, i) => line([P(c.x - r, c.y - r + i * 4 - 2), P(c.x + r, c.y - r + i * 4 - 0.5)], 'shade', 0.5, { op: 0.4 })))] : []),
    box(c.x - r - 26, c.y - 48, 26, 110, 'die', { stroke: 'edge' }),
    box(c.x + r, c.y - 48, 26, 110, 'die2', { stroke: 'edge' }),
    poly(teeth, 'steel', { stroke: 'edge', w: 0.9 }),
    box(c.x - r - 66, y - band - 10, 18, band + 2, 'brass', { stroke: 'edge' }),
    box(c.x + r + 48, y - band - 10, 18, band + 2, 'brass', { stroke: 'edge' }),
    vec(P(470, y - band - 14), P(420, y - band - 14), 'velocity', 'v'),
    vec(P(c.x, y - band - 44), P(c.x, y - band - 14), 'force'),
    ...(chord > 4 ? commaChips(P(c.x - chord / 2, y), 2.8, p * 30, { n: 8, speed: 46, size: 2.8 }) : []),
    ...(chord > 30 ? [dim(P(c.x - chord / 2, c.y + r + 8), P(c.x + chord / 2, c.y + r + 8), -12, 'length of cut')] : []),
  ];
  // tooth set
  const gx = 590;
  const tset = [0, 2.6, -2.6, 0, 2.6, -2.6];
  shapes.push(
    ...inset(568, 20, 178, 108, 'Tooth set (from below)', [
      box(568, 76, 178, 9, 'steel', { stroke: 'edge' }),
      ...tset.flatMap((s, i) => [0, 1, 2].map((k) => box(572 - mod(v * 0.25, 90) + i * 15 + k * 90, 76 + s, 8, 9, 'brass', { stroke: 'edge', w: 0.8 }))),
      line([P(568, 72), P(746, 72)], 'muted', 0.9, { dash: '4 3' }),
      line([P(568, 89), P(746, 89)], 'muted', 0.9, { dash: '4 3' }),
      txt(740, 66, 'kerf > band thickness', 'end', 'note'),
    ]),
    line([P(gx, 190), P(gx, 278), P(gx + 144, 278)], 'ink', 1),
    line(Array.from({ length: 41 }, (_, i) => { const u = i / 40; const yy = lerp(-r - 6, r + 4, u); return P(gx + 140 * u, 278 - 76 * Math.sqrt(Math.max(0, 1 - (yy / r) ** 2))); }), 'velocity', 1.6),
    circ(P(gx + 140 * p, 278 - (76 * chord) / (2 * r)), 3.5, 'force'),
    txt(gx + 4, 184, 'Length of cut, force', 'start', 'note'),
    txt(gx + 70, 294, 'feed', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'View along the bar',
    phase: p < 0.05 ? 'band reaches the bar' : chord > 0 ? 'cutting' : 'cut through',
    stages: [['Band feeds down through the bar', 1]],
    hud: [
      ['Teeth in contact', `${Math.floor(chord / pitch)}`],
      ['Rule', 'at least 3 teeth in the section, or they strip'],
      ['Constant feed force', 'keeps the load per tooth steady as the chord changes'],
    ],
    probe: { front: y, rigid: { band } },
  };
}

// ───────────────────────────── gear shaping ─────────────────────────────

const shapeTl = timeline([
  { name: 'infeed', share: 12, ease: EASE.linear },
  { name: 'generate', share: 88, ease: EASE.linear },
]);
export const GSHAPE = { Cb: P(250, 168), Ng: 30, Nc: 12, rp: 104, ha: 7.5, hf: 9 };

export function gearShapeFrame(p: number) {
  const { Ng, Nc, rp, ha, hf } = GSHAPE;
  const rpc = (rp * Nc) / Ng;
  const infeed = shapeTl.u(p, 'infeed');
  const phiB = 2 * Math.PI * shapeTl.u(p, 'generate');
  const phiC = (-phiB * Ng) / Nc;
  return { rpc, infeed, phiB, phiC, centreDist: rp + rpc + (1 - infeed) * (ha + hf + 4) };
}

/** Involute-like tooth outline: base 0.5 pitch on the pitch circle, narrowing to the tip. */
function involuteGear(c: Pt, N: number, rp: number, ha: number, hf: number, a0: number): Pt[] {
  const step = TAU / N;
  const out: Pt[] = [];
  const half = (r: number) => step * (0.25 - ((r - rp) / (ha + hf)) * 0.21);
  for (let i = 0; i < N; i++) {
    const a = a0 + i * step;
    for (const r of [rp - hf, rp - hf * 0.4, rp, rp + ha * 0.6, rp + ha]) out.push(P(c.x + r * Math.cos(a - half(r)), c.y + r * Math.sin(a - half(r))));
    for (const r of [rp + ha, rp + ha * 0.6, rp, rp - hf * 0.4, rp - hf]) out.push(P(c.x + r * Math.cos(a + half(r)), c.y + r * Math.sin(a + half(r))));
  }
  return out;
}

function gearShapingScene(p: number): Scene {
  const { Cb, Ng, Nc, rp, ha, hf } = GSHAPE;
  const f = gearShapeFrame(p);
  const ra = rp + ha;
  const rf = rp - hf;
  const step = TAU / Ng;
  const depthOf = (k: number) => {
    const psi = k * step;
    const need = (TAU - psi) % TAU;
    if (need <= f.phiB + 1e-9 && f.infeed >= 1 - 1e-9) return 1;
    return k === 0 ? f.infeed : 0;
  };
  const blank: Pt[] = [];
  const nS = 720;
  for (let i = 0; i < nS; i++) {
    const th = (i / nS) * TAU;
    const k = Math.round(th / step) % Ng;
    const off = Math.abs(th - Math.round(th / step) * step);
    // space width: complement of the involute tooth
    const dd = depthOf(k);
    let r = ra;
    const halfAt = (rr: number) => step * (0.25 + ((rr - rp) / (ha + hf)) * 0.21);
    if (off < halfAt(ra)) {
      const rr = rp + ((off / step - 0.25) / 0.21) * (ha + hf);
      r = Math.max(ra - dd * (ra - rf), clamp(rr, rf, ra));
      if (dd <= 0) r = ra;
    }
    const a = th + f.phiB;
    blank.push(P(Cb.x + r * Math.cos(a), Cb.y + r * Math.sin(a)));
  }
  const Cc = P(Cb.x + f.centreDist, Cb.y);
  const cutter = involuteGear(Cc, Nc, f.rpc, hf - 0.5, ha + 1, f.phiC + Math.PI);
  const stroke = Math.sin(TAU * 40 * p);
  const sx = 618;
  const shapes: Shape[] = [
    poly(blank, 'work', { stroke: 'edge', w: 1.1 }),
    circ(Cb, 70, undefined, { stroke: 'edge', w: 0.7, op: 0.5 }),
    ...roll(Cb, 24, f.phiB / DEG, { neck: 9 }),
    line([P(Cb.x + 28 * Math.cos(f.phiB), Cb.y + 28 * Math.sin(f.phiB)), P(Cb.x + 84 * Math.cos(f.phiB), Cb.y + 84 * Math.sin(f.phiB))], 'accent', 1.6, { op: 0.7 }),
    poly(cutter, 'steel', { stroke: 'edge', w: 1.1 }),
    ...roll(Cc, 15, f.phiC / DEG, { neck: 5 }),
    circ(Cb, rp, undefined, { stroke: 'velocity', w: 0.9, dash: '7 3 2 3' }),
    circ(Cc, f.rpc, undefined, { stroke: 'velocity', w: 0.9, dash: '7 3 2 3' }),
    ...rotArrow(Cb, rp + 20, -2.3, -1.6),
    ...rotArrow(Cc, f.rpc + 16, -0.9, -1.7),
    lead(P(Cb.x + rp * Math.cos(1.2), Cb.y + rp * Math.sin(1.2)), P(Cb.x + 130, 306), 'Pitch circles roll without slip', 'middle'),
    // side view of the stroke
    box(sx - 60, 168, 120, 46, 'work', { stroke: 'edge', w: 1.1 }),
    ...Array.from({ length: 9 }, (_, i) => line([P(sx - 54 + i * 10, 168), P(sx - 54 + i * 10, 214)], 'shade', 0.8)),
    box(sx - 40, 214, 80, 30, 'steel', { stroke: 'edge' }),
    poly([P(sx + 34, 168 + 26 * stroke + 18), P(sx + 88, 168 + 26 * stroke + 18), P(sx + 84, 168 + 26 * stroke), P(sx + 38, 168 + 26 * stroke)], 'brass', { stroke: 'edge', w: 1.1 }),
    box(sx + 50, 168 + 26 * stroke - 110, 22, 110, 'steel', { cyl: 'y', stroke: 'edge' }),
    { k: 'vec', a: P(sx + 112, 130), b: P(sx + 112, 196), both: true, stroke: 'velocity' },
    txt(sx, 268, 'Side view: cutting on the down stroke,', 'middle', 'note'),
    txt(sx, 281, 'relief on the return', 'middle', 'note'),
  ];
  return {
    shapes,
    view: 'Axial view',
    phase: shapeTl.at(p).name,
    stages: [
      ['Infeed', 0.12],
      ['Generate: one blank turn', 1],
    ],
    hud: [
      ['Ratio', `ω_c/ω_b = N_b/N_c = ${Ng}/${Nc}`],
      ['Teeth finished', `${Math.min(Ng, Math.floor((f.phiB / TAU) * Ng + (f.infeed >= 1 ? 1 : 0)))} of ${Ng}`],
      ['Advantage', 'cuts internal gears and teeth close to a shoulder'],
    ],
    probe: { gaps: { pitchPoint: f.infeed >= 1 ? f.centreDist - rp - f.rpc : 0 }, rigid: { cutter: f.rpc } },
  };
}

// ───────────────────────────── hobbing ─────────────────────────────

export const HOB = { cx: 230, rb: 98, yA: 92, yB: 226, nT: 30 };

function hobbingScene(p: number): Scene {
  const { cx, rb, yA, yB, nT } = HOB;
  const yh = lerp(yA - 34, yB + 34, p);
  const phi = 1.5 * TAU * p;
  const yCut = clamp(yh, yA, yB);
  const teeth: Shape[] = [];
  for (let k = 0; k < nT; k++) {
    const a = (TAU * k) / nT + phi;
    if (Math.cos(a) <= 0.04) continue;
    const x = cx + rb * Math.sin(a);
    const w = (TAU * rb) / nT / 2;
    if (yCut > yA) teeth.push(box(x - (w / 2) * Math.cos(a), yA, w * Math.cos(a), yCut - yA, '#333d4b', { op: 0.62 }), line([P(x + (w / 2) * Math.cos(a), yA), P(x + (w / 2) * Math.cos(a), yCut)], 'bg', 0.7, { op: 0.5 }));
  }
  const hw = 36;
  const hl = 150;
  const hx = cx + rb * 0.1;
  const tilt = -5;
  const lead1 = 15;
  const adv = mod(phi * (nT / TAU) * lead1, lead1); // one thread passes per tooth
  const hob: Shape[] = [];
  hob.push(box(hx - hl / 2 - 60, yh - 10, hl + 190, 20, 'steel', { cyl: 'x', stroke: 'edge' }), box(hx - hl / 2, yh - hw + 7, hl, 2 * hw - 14, 'steel', { cyl: 'x', stroke: 'edge', w: 1 }));
  for (let i = -1; i <= hl / lead1; i++) {
    const x = hx - hl / 2 + i * lead1 + adv;
    if (x < hx - hl / 2 + 3 || x > hx + hl / 2 - 6) continue;
    // rack-shaped teeth on the gashes
    for (const s of [-1, 1]) hob.push(poly([P(x - 5.4, yh + s * (hw - 8)), P(x - 1.8, yh + s * hw), P(x + 1.8, yh + s * hw), P(x + 5.4, yh + s * (hw - 8))], 'brass', { stroke: 'edge', w: 0.8 }));
    for (let g = 0; g < 4; g++) {
      const a = mod(phi * nT + (g * TAU) / 8, Math.PI);
      const y = yh - (hw - 4) * Math.cos(a);
      hob.push(poly([P(x - 4, y - 3.2), P(x + 4, y - 3.2), P(x + 2, y + 3.2), P(x - 2, y + 3.2)], 'brass', { stroke: 'edge', w: 0.6, op: 0.95 }));
    }
  }
  const shapes: Shape[] = [
    box(cx - rb, yA, 2 * rb, yB - yA, 'work', { cyl: 'y', stroke: 'edge', w: 1.1 }),
    clipTo(rect(cx - rb, yA, 2 * rb, yB - yA), teeth),
    box(cx - 46, yB, 92, 22, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - 110, yB + 22, 220, 30, 'steel', { cyl: 'y', stroke: 'edge' }),
    box(cx - 12, yA - 62, 24, 62, 'steel', { cyl: 'y', stroke: 'edge' }),
    axis(P(cx, 12), P(cx, 312)),
    { k: 'group', shapes: hob, tf: `rotate(${tilt} ${hx} ${yh})` },
    vec(P(cx + 230, yh - 40), P(cx + 230, yh + 2), 'velocity'),
    txt(cx + 238, yh - 18, 'axial feed', 'start', 'note'),
    lead(P(hx + hl / 2 - 16, yh - 26), P(490, 16), 'Hob: worm with gashes, tilted by its lead angle', 'start'),
  ];
  // generating action: successive rack positions envelope the involute
  const gx = 636;
  const gy = 330;
  const rP = 118;
  const gear = involuteGear(P(gx, gy), 24, rP, 11, 13, -Math.PI / 2 + mod(phi * 1.0, TAU / 24));
  const pit = (TAU * rP) / 24;
  const sh = mod(phi * 1.0 * rP, pit);
  const rack: Pt[] = [P(gx - 240, 176), P(gx - 240, gy - rP - 11)];
  for (let i = -5; i <= 5; i++) {
    const x = gx + i * pit + sh + pit / 2;
    rack.push(P(x - pit / 2 + 4, gy - rP - 11), P(x - 7, gy - rP - 11), P(x - 2.6, gy - rP + 12), P(x + 2.6, gy - rP + 12), P(x + 7, gy - rP - 11));
  }
  rack.push(P(gx + 240, gy - rP - 11), P(gx + 240, 176));
  shapes.push(...inset(528, 150, 216, 154, 'Generating: the hob acts as a moving rack', [poly(gear, 'work', { stroke: 'edge' }), poly(rack, 'brass', { stroke: 'edge', w: 1 }), vec(P(gx - 30, 186), P(gx + 14, 186), 'velocity'), circ(P(gx, gy), rP, undefined, { stroke: 'velocity', w: 0.8, dash: '6 3 2 3' })]));
  return {
    shapes,
    view: 'Side view of the blank',
    phase: 'hobbing',
    stages: [['Continuous generating across the face width', 1]],
    hud: [
      ['Kinematic coupling', `hob turns N_g/k = ${nT} times per blank turn (single start)`],
      ['Face width cut', `${Math.round(((yCut - yA) / (yB - yA)) * 100)} %`],
      ['Accuracy', 'one hob cuts every tooth number of the same module'],
    ],
    probe: { front: yh, rigid: { hob: hw } },
  };
}

// ───────────────────────────── vertical boring mill ─────────────────────────────

export const VBM = { yTop: 110, yBot: 250, xi: 128, d: 13 };

function boringMillScene(p: number): Scene {
  const { yTop, yBot, xi, d } = VBM;
  const cx = 300;
  const y = lerp(yTop - 8, yBot, p);
  const ro = 190;
  const cutY = clamp(y, yTop, yBot);
  const turns = p * 5;
  const wall = (s: 1 | -1) => [P(cx + s * ro, yTop), P(cx + s * ro, yBot), P(cx + s * xi, yBot), ...(cutY < yBot ? [P(cx + s * xi, cutY), P(cx + s * (xi + d), cutY)] : [P(cx + s * (xi + d), yBot)]), P(cx + s * (xi + d), yTop)];
  const raw = (s: 1 | -1) => [P(cx + s * ro, yTop), P(cx + s * ro, yBot), P(cx + s * xi, yBot), P(cx + s * xi, yTop)];
  const tx = cx + xi + d;
  const shapes: Shape[] = [
    ...([1, -1] as const).map((s) => poly(cutY > yTop ? wall(s) : raw(s), 'work', { stroke: 'edge', w: 1.2 })),
    poly(rect(cx - xi, yTop, 2 * xi, yBot - yTop), { g: 'lin', a: P(cx - xi, 0), b: P(cx + xi, 0), stops: [[0, '#000', 0.22], [0.3, '#888', 0.08], [0.6, '#fff', 0.1], [1, '#000', 0.2]] }),
    ...[0, 1, 2].flatMap((k) => {
      const a = turns * TAU + (k * TAU) / 3;
      return Math.sin(a) > 0.05 ? [line([P(cx + (xi + 4) * Math.cos(a), yTop + 4), P(cx + (xi + 4) * Math.cos(a), yBot - 4)], k === 0 ? 'accent' : 'shade', k === 0 ? 1.4 : 0.9, { op: 0.7 })] : [];
    }),
    // rotating table with T-slots and jaws
    box(cx - 226, yBot, 452, 20, 'steel', { stroke: 'edge', cyl: 'y' }),
    box(cx - 150, yBot + 20, 300, 24, 'die', { stroke: 'edge' }),
    ...[-1, 1].map((s) => poly([P(cx + s * ro, yBot), P(cx + s * (ro + 26), yBot), P(cx + s * (ro + 26), yBot - 22), P(cx + s * ro, yBot - 40)], 'tool', { stroke: 'edge' })),
    // cross rail, saddle, ram
    box(60, 22, 540, 24, 'steel', { stroke: 'edge' }),
    dim(P(cx - ro, yTop - 2), P(cx + ro, yTop - 2), 12, 'Ø up to several metres'),
    box(tx - 58, 14, 74, 42, 'die', { stroke: 'edge' }),
    box(tx - 42, 56, 34, Math.max(4, y - 56 - 8), 'steel', { cyl: 'y', stroke: 'edge' }),
    poly([P(tx - 42, y - 22), P(tx - 8, y - 22), P(tx, y), P(tx - 14, y + 8), P(tx - 42, y - 4)], 'brass', { stroke: 'edge', w: 1.1 }),
    ...(y > yTop && p < 0.99 ? helicalChip(P(tx - 4, y - 3), 2.6, turns * 2, { len: 46, r: 6 }) : []),
    axis(P(cx, 60), P(cx, 310)),
    vec(P(tx + 12, 62), P(tx + 12, 88), 'velocity'),
    { k: 'line', pts: arcPts(cx, 300, 76, 0.2, Math.PI - 0.2, 14).map((v) => P(v.x, 296 + (v.y - 300) * 0.16)), stroke: 'velocity', w: 1.6 },
    poly([P(cx + 76, 294), P(cx + 77, 304), P(cx + 67, 303)], 'velocity'),
    lead(P(560, 34), P(664, 60), 'Cross rail', 'middle'),
    lead(P(cx + 215, yBot + 10), P(664, 226), 'Rotary table', 'middle'),
    lead(P(cx + xi + d, (yTop + cutY) / 2), P(664, 140), 'Bored surface', 'middle'),
  ];
  return {
    shapes,
    view: 'Axial section, vertical axis',
    phase: 'boring the inside diameter',
    stages: [['Boring pass', 1]],
    hud: [
      ['Set-up', 'heavy part rests on the table: gravity helps the clamping'],
      ['Bored depth', `${Math.round(((cutY - yTop) / (yBot - yTop)) * 100)} %`],
      ['Tool overhang', 'short ram, so it stays stiff'],
    ],
    probe: { front: y, rigid: { ram: 34 } },
  };
}

// ───────────────────────────── drilling variants ─────────────────────────────

function holeVariantsScene(p: number): Scene {
  const f = Math.sin(Math.min(1, p / 0.62) * Math.PI * 0.5);
  const back = clamp((p - 0.72) / 0.28, 0, 1);
  const turns = p * 9;
  const top = 148;
  const bot = 262;
  const xs = [92, 236, 380, 524, 668];
  const names = ['Counterboring', 'Countersinking', 'Step drilling', 'Centre drilling', 'Gun drilling'];
  const why = ['seat for a socket head', 'seat for a flat head', 'two diameters at once', '60° seat for a centre', 'L/D > 100, coolant fed'];
  const shapes: Shape[] = [];
  const W = 56;
  const tool = (pts: Pt[], s = 1): Shape[] => {
    const xsT = pts.map((q) => q.x);
    const c = (Math.min(...xsT) + Math.max(...xsT)) / 2;
    const hw = (Math.max(...xsT) - Math.min(...xsT)) / 2;
    return [poly(pts, 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }), clipTo(pts, Array.from({ length: 9 }, (_, i) => line([P(c - hw, 40 + i * 24 - mod(turns * 24, 24)), P(c + hw, 24 + i * 24 - mod(turns * 24, 24))], '#3d4a5c', 4.5, { op: 0.55 * s })))];
  };
  xs.forEach((x, i) => {
    const z = (d: number) => f * d;
    const up = -back * 90;
    let hole: Pt[] = [];
    let t: Shape[] = [];
    if (i === 0) {
      const d = z(34);
      hole = [P(x - 21, top), P(x + 21, top), P(x + 21, top + d), P(x + 10, top + d), P(x + 10, bot), P(x - 10, bot), P(x - 10, top + d), P(x - 21, top + d)];
      const y = top + d + up;
      t = [...tool([P(x - 21, y - 60), P(x + 21, y - 60), P(x + 21, y), P(x - 21, y)]), box(x - 9.5, y, 19, 26, 'steel', { cyl: 'y', stroke: 'edge' }), box(x - 11, y - 170, 22, 110, 'steel', { cyl: 'y', stroke: 'edge' })];
    } else if (i === 1) {
      const d = z(17);
      hole = [P(x - 9 - d, top), P(x + 9 + d, top), P(x + 9, top + d), P(x + 9, bot), P(x - 9, bot), P(x - 9, top + d)];
      const y = top + d + 9 + up;
      t = [...tool([P(x - 30, y - 60), P(x + 30, y - 60), P(x + 30, y - 30), P(x, y), P(x - 30, y - 30)]), box(x - 11, y - 170, 22, 110, 'steel', { cyl: 'y', stroke: 'edge' })];
    } else if (i === 2) {
      const d = z(92);
      const y = top + d + up;
      const tip = top + d;
      const y2 = Math.max(top, tip - 46);
      hole = d > 0.5 ? [P(x - 18, top), P(x + 18, top), ...(tip - 46 > top ? [P(x + 18, y2 - 4), P(x + 11, y2)] : [P(x + 11, top)]), P(x + 11, Math.max(top, tip - 7)), P(x, tip), P(x - 11, Math.max(top, tip - 7)), ...(tip - 46 > top ? [P(x - 11, y2), P(x - 18, y2 - 4)] : [P(x - 11, top)])] : [];
      t = tool([P(x - 18, y - 170), P(x + 18, y - 170), P(x + 18, y - 50), P(x + 11, y - 46), P(x + 11, y - 7), P(x, y), P(x - 11, y - 7), P(x - 11, y - 46), P(x - 18, y - 50)]);
    } else if (i === 3) {
      const d = z(38);
      const y = top + d + up;
      const tip = top + d;
      const cone = Math.max(top, tip - 14);
      const r = Math.max(5, Math.min(20, 5 + (cone - top) * 0.577));
      hole = d > 0.5 ? [P(x - r, top), P(x + r, top), P(x + 5, cone), P(x + 5, Math.max(top, tip - 3)), P(x, tip), P(x - 5, Math.max(top, tip - 3)), P(x - 5, cone)] : [];
      t = tool([P(x - 20, y - 120), P(x + 20, y - 120), P(x + 20, y - 40), P(x + 5, y - 14), P(x + 5, y - 3), P(x, y), P(x - 5, y - 3), P(x - 5, y - 14), P(x - 20, y - 40)]);
    } else {
      const d = z(104);
      const y = top + d + up * 1.35;
      hole = d > 0.5 ? [P(x - 11, top), P(x + 11, top), P(x + 11, top + d - 5), P(x + 4, top + d), P(x - 11, top + d - 7)] : [];
      t = [
        poly([P(x - 10.5, y - 190), P(x + 10.5, y - 190), P(x + 10.5, y - 5), P(x + 4, y), P(x - 10.5, y - 7)], 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }),
        box(x - 1, y - 190, 11, 184, '#3d4a5c', { op: 0.5 }),
        ...flow([P(x - 5, y - 190), P(x - 5, y - 8)], p * 1400, { stroke: 'fluid', gap: 16, len: 7, w: 2 }),
        ...flow([P(x + 5, y - 4), P(x + 5, Math.min(y - 8, top - 60))], p * 900, { stroke: 'chip', gap: 13, len: 4, w: 2.2 }),
      ];
    }
    const pilot = i === 0 ? [rect(x - 10, top, 20, bot - top)] : i === 1 ? [rect(x - 9, top, 18, bot - top)] : [];
    shapes.push(poly(rect(x - W, top, 2 * W, bot - top), 'work', { stroke: 'edge', w: 1.2 }));
    if (pilot.length) shapes.push(poly(pilot[0], 'bg', { stroke: 'edge', w: 0.8 }));
    if (hole.length) shapes.push(poly(hole, 'bg', { stroke: 'edge', w: 0.9 }));
    shapes.push(clipTo(rect(x - 70, 0, 140, VH), t), axis(P(x, 20), P(x, bot + 10)), txt(x, 284, names[i], 'middle'), txt(x, 299, why[i], 'middle', 'note'));
  });
  return {
    shapes,
    view: 'Axial sections',
    phase: p < 0.62 ? 'tools feed in' : p < 0.72 ? 'dwell: clean seat' : 'withdraw',
    stages: [
      ['Feed', 0.62],
      ['Dwell', 0.72],
      ['Withdraw', 1],
    ],
    hud: [
      ['Pilot', 'guides the counterbore and countersink in the drilled hole'],
      ['Centre drill', 'also starts a hole: its short stiff point does not wander'],
      ['Gun drill', 'single lip, self-guiding pads; chips flushed along the V-flute'],
    ],
    probe: { rigid: { block: 2 * W } },
  };
}

// ───────────────────────────── form milling ─────────────────────────────

function formMillingScene(p: number): Scene {
  const xa = 60;
  const xb = 420;
  const top = 192;
  const r = 64;
  const d = 30;
  const yC = top + d - r;
  const A = Math.sqrt(r * r - (r - d) ** 2);
  const x = lerp(xa - A - 4, xb - 40, p);
  const turns = 4 * p;
  const surf: Pt[] = [];
  for (let i = 0; i <= 120; i++) {
    const q = lerp(xa, xb, i / 120);
    surf.push(P(q, q <= x ? top + d : q <= x + A ? Math.min(top + d, yC + Math.sqrt(Math.max(0, r * r - (q - x) ** 2))) : top));
  }
  const shapes: Shape[] = [
    box(30, 276, 410, 18, 'steel', { stroke: 'edge' }),
    box(xa, top, xb - xa, 84, 'work', { stroke: 'edge', w: 1.1 }),
    clipTo([P(xa, top), ...surf, P(xb, top)], [box(xa, top, xb - xa, d + 2, 'fresh'), ...[0.25, 0.5, 0.75].map((u) => line([P(xa, top + d * u), P(xb, top + d * u)], 'shade', 0.7, { op: 0.6 }))]),
    line(surf.filter((q) => q.y > top + 0.5), 'edge', 1, { dash: '5 3' }),
    ...millingCutter(P(x, yC), r, -turns * 360, 10, false),
    ...rotArrow(P(x, yC), r + 12, -0.9, -1.9),
    ...(x + A > xa ? commaChips(P(x + A, top), -1.1, turns * 1.2, { n: 7, speed: 54, size: 3.6 }) : []),
    vec(P(x + 8, yC - r - 20), P(x + 48, yC - r - 20), 'velocity'),
  ];
  // cutter profiles and the surfaces they leave; the part is only indicated until the cutter axis has reached it
  const met = 0.22 + 0.78 * clamp((x - xa + 6) / 14, 0, 1);
  const sec = (cx: number, name: string, prof: (u: number) => number): Shape[] => {
    const hw = 44;
    const y0 = 206;
    const us = Array.from({ length: 41 }, (_, i) => -1 + i / 20);
    const e = us.map((u) => P(cx + u * 30, y0 + prof(u) * d));
    const ax = y0 + d - r; // cutter axis
    return [
      poly([P(cx - hw, y0), P(cx - 30, y0), ...e, P(cx + 30, y0), P(cx + hw, y0), P(cx + hw, 276), P(cx - hw, 276)], 'work', { stroke: 'edge', w: 1.1, op: met }),
      box(cx - 44, ax - 9, 88, 18, 'steel', { cyl: 'x', stroke: 'edge' }),
      box(cx - 38, ax - 15, 76, 30, 'frame', { cyl: 'x', stroke: 'edge' }),
      poly([...us.map((u) => P(cx + u * 30, ax - (r - d) - prof(u) * d)), ...us.map((u) => P(cx + u * 30, ax + (r - d) + prof(u) * d)).reverse()], 'tool', { stroke: 'edge', w: 1.1 }),
      txt(cx, 292, name, 'middle', 'note'),
    ];
  };
  shapes.push(
    ...sec(500, 'Convex cutter', (u) => Math.sqrt(Math.max(0, 1 - u * u))),
    ...sec(602, 'Concave cutter', (u) => 1 - 0.92 * Math.sqrt(Math.max(0, 1 - (u * 1.02) ** 2))),
    ...sec(704, 'Double angle', (u) => 1 - Math.abs(u)),
    txt(602, 58, 'Section through the cutter axis', 'middle', 'note'),
  );
  return {
    shapes,
    view: 'Side view and sections',
    phase: 'contour milling pass',
    stages: [['One pass: tooth profile = part profile', 1]],
    hud: [
      ['Groove milled', `${Math.round(clamp((x - xa) / (xb - xa), 0, 1) * 100)} %`],
      ['Regrinding', 'form-relieved teeth are ground on the rake face only, so the profile stays'],
      ['Uses', 'flutes, rounded corners, sprocket and gear tooth spaces'],
    ],
    probe: { rigid: { cutter: r }, front: x },
  };
}

// ───────────────────────────── rack and gear form milling ─────────────────────────────

function rackGearScene(p: number): Scene {
  const nT = 6;
  const pitch = 46;
  const q = Math.min(nT - 1e-6, p * nT);
  const k = Math.floor(q);
  const u = q - k;
  const pass = clamp(u / 0.6, 0, 1);
  const idx = clamp((u - 0.72) / 0.28, 0, 1);
  const eIdx = idx * idx * (3 - 2 * idx);
  const h = 40;
  const top = 176;
  const x0 = 250; // cutter plane stays; the table indexes to the left
  const off = -(k + eIdx) * pitch;
  const xL = x0 - 70 + off;
  const len = pitch * nT + 84;
  const space = (x: number): Pt[] => [P(x - 15, top), P(x - 7, top + h), P(x + 7, top + h), P(x + 15, top)];
  const prof: Pt[] = [P(xL, top)];
  for (let i = 0; i < nT; i++) {
    const x = x0 + i * pitch + off;
    if (i < k || (i === k && pass >= 1)) prof.push(...space(x));
  }
  prof.push(P(xL + len, top), P(xL + len, top + 74), P(xL, top + 74));
  const r = 62;
  const lift = pass >= 1 ? 22 * Math.sin(Math.PI * clamp((u - 0.6) / 0.4, 0, 1)) : 0;
  const yTip = top + h - lift;
  const turns = p * 14;
  const shapes: Shape[] = [
    box(40, top + 74, 470, 18, 'steel', { stroke: 'edge' }),
    ...Array.from({ length: 26 }, (_, i) => mod(i * 20 + off, 470) + 40).map((x) => line([P(x, top + 74), P(x, top + 92)], 'edge', 0.6, { op: 0.4 })),
    poly(prof, 'work', { stroke: 'edge', w: 1.2 }),
    // in front of the uncut space the cutter is travelling through the blank: show its section
    ...(pass > 0 && pass < 1 ? [poly(space(x0 + eIdx * 0), 'bg', { stroke: 'edge', w: 0.8, op: 0.5 })] : []),
    poly([P(x0 - 13, yTip - 2 * r + 14), P(x0 + 13, yTip - 2 * r + 14), P(x0 + 13, yTip - h - 6), P(x0 + 15, yTip - h), P(x0 + 7, yTip), P(x0 - 7, yTip), P(x0 - 15, yTip - h), P(x0 - 13, yTip - h - 6)], 'brass', { stroke: 'edge', w: 1.2 }),
    box(x0 - 42, yTip - r - 2, 84, 22, 'steel', { cyl: 'x', stroke: 'edge' }),
    ...Array.from({ length: 5 }, (_, i) => { const a = mod(turns * TAU + (i * TAU) / 10, Math.PI); const y = yTip - r + (r - 17) * Math.cos(a); return line([P(x0 - 12, y), P(x0 + 12, y)], 'edge', 0.8, { op: 0.6 }); }),
    ...(k > 1 ? [dim(P(x0 + off + (k - 2) * pitch, top - 3), P(x0 + off + (k - 1) * pitch, top - 3), 12, 'πm')] : []),
    ...(idx > 0 && idx < 1 ? [vec(P(150, top + 112), P(104, top + 112), 'velocity', 'index')] : [txt(128, top + 115, `space ${k + 1} of ${nT}`, 'middle', 'note')]),
  ];
  // gear blank with a dividing head
  const c = P(632, 176);
  const N = 18;
  const step = TAU / N;
  const ra = 70;
  const hh = 18;
  const a0 = -Math.PI / 2 - (k + eIdx) * step;
  const gear: Pt[] = [];
  for (let i = 0; i < N; i++) {
    const a = a0 + i * step;
    const cut = i < k || (i === k && pass >= 1);
    if (cut) gear.push(P(c.x + ra * Math.cos(a - step * 0.36), c.y + ra * Math.sin(a - step * 0.36)), P(c.x + (ra - hh) * Math.cos(a - step * 0.16), c.y + (ra - hh) * Math.sin(a - step * 0.16)), P(c.x + (ra - hh) * Math.cos(a + step * 0.16), c.y + (ra - hh) * Math.sin(a + step * 0.16)), P(c.x + ra * Math.cos(a + step * 0.36), c.y + ra * Math.sin(a + step * 0.36)));
    else gear.push(P(c.x + ra * Math.cos(a - step * 0.36), c.y + ra * Math.sin(a - step * 0.36)), P(c.x + ra * Math.cos(a), c.y + ra * Math.sin(a)), P(c.x + ra * Math.cos(a + step * 0.36), c.y + ra * Math.sin(a + step * 0.36)));
  }
  const yG = c.y - ra + hh - lift * 0.6;
  shapes.push(
    poly(gear, 'work', { stroke: 'edge', w: 1.1 }),
    ...roll(c, 20, (a0 + Math.PI / 2) / DEG, { neck: 7 }),
    poly([P(c.x - 8, yG - 74), P(c.x + 8, yG - 74), P(c.x + 8.8, yG - hh), P(c.x + 4, yG), P(c.x - 4, yG), P(c.x - 8.8, yG - hh)], 'brass', { stroke: 'edge', w: 1.1 }),
    box(c.x - 40, yG - 66, 80, 14, 'steel', { cyl: 'x', stroke: 'edge' }),
    txt(c.x, 268, 'Spur gear: dividing head turns 360°/N', 'middle', 'note'),
    ...(idx > 0 && idx < 1 ? rotArrow(c, 84, -0.5, -1.2) : []),
  );
  return {
    shapes,
    view: 'View along the tooth spaces',
    phase: pass < 1 ? `cutting space ${k + 1}` : 'index by one circular pitch',
    stages: Array.from({ length: nT }, (_, i) => [`Space ${i + 1}`, (i + 1) / nT] as [string, number]),
    hud: [
      ['Index', 'circular pitch πm (rack), 360°/N (gear)'],
      ['Cutter', 'form cutter: exact only for one tooth number (8 cutters per module)'],
      ['Compare', 'hobbing and shaping are faster and more accurate'],
    ],
    probe: { rigid: { pitch }, gaps: {} },
  };
}

export type MachXMode =
  | 'profiling'
  | 'form_tool'
  | 'face_grooving'
  | 'knurling'
  | 'hole_variants'
  | 'reaming'
  | 'tapping'
  | 'end_milling'
  | 'form_milling'
  | 'straddle'
  | 'slitting_saw'
  | 'sawing'
  | 'gear_shaping'
  | 'hobbing'
  | 'rack_gear'
  | 'boring_mill';

export const MACHX_SCENES: Record<MachXMode, (p: number) => Scene> = {
  profiling: profilingScene,
  form_tool: formToolScene,
  face_grooving: faceGroovingScene,
  knurling: knurlingScene,
  hole_variants: holeVariantsScene,
  reaming: reamingScene,
  tapping: tappingScene,
  end_milling: endMillScene,
  form_milling: formMillingScene,
  straddle: (p) => arborScene(p, 'straddle'),
  slitting_saw: (p) => arborScene(p, 'slit'),
  sawing: sawingScene,
  gear_shaping: gearShapingScene,
  hobbing: hobbingScene,
  rack_gear: rackGearScene,
  boring_mill: boringMillScene,
};
