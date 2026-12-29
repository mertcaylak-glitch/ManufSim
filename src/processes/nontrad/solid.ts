/**
 * 3D scenes of the non-traditional machining variants. Motion and proportions are the tested frames of scene.ts and the
 * positions of the 2D sheet (px); the section plane of the drawing is z = 0, "cutaway" shows what lies behind it. Data
 * strip, stages and notes on the scale come from the 2D drawing.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { kit3d, ring, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, GRAIN, Q, STREAK, abrasiveWheel, carried, circle, coil, cone, field, many, nozzleJet, pipe, planPrism, ringZ, rounded, scattered, spoke, spray, tank, zigzag, type Px } from '../../core/parts3d';
import { mergeMeshes, type Instance, type SolidLabel, type SolidOptions, type SolidPart, type SolidScene, type SolidVector, type Vec3 } from '../../core/solid3d';
import { P, hash, mod } from '../../core/tech';
import { ajmDepth, ajmWidth, nontradDrawing, sod } from './draw';
import { EBM, ECG, TRAV, USM, WIRE, ebmFrame, ecgFrame, ecgSurface, etchFrame, sinkFrame, traverseFrame, usmFrame, wireFrame, type NtValues } from './scene';

type Body = Pick<SolidScene, 'parts' | 'vectors' | 'labels' | 'viewDir' | 'uncut' | 'clipBox'> & { name: string };

const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const mm = (v: number) => `${fmt(v, 3)} mm`;
const quad = (x0: number, y0: number, x1: number, y1: number): Pt[] => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
/** Liquid between two depths: its front lies a little behind the section plane, so that cut faces stay clear of it. */
const liquid = (k: Kit, pts: readonly Pt[], d: number) => k.plate(pts, -d, k.half ? -0.8 : d);
/** Depth at which small bodies in a gap are seen: in front of the section or inside the whole part. */
const nearZ = (k: Kit) => (k.half ? 1.4 : 0);
/** Walls that would hide everything are clear when nothing is cut open. */
const shell = (k: Kit): 'die' | 'glass' => (k.half ? 'die' : 'glass');
const VIEW = V(0.36, 0.38, 0.85);

/** Block with a pocket whose section is `cut` and whose depth behind the plane is `dz`. */
function pocketBlock(k: Kit, x0: number, y0: number, x1: number, y1: number, d: number, cx: number, half: number, floor: number): SolidPart['mesh'] {
  if (floor - y0 < 0.3) return k.box(x0, y0, x1, y1, d);
  const hole = k.wall(k.box(cx - half, y0, cx + half, floor, half), { y: y0 });
  return k.block(x0, y0, x1, y1, d, { cuts: [quad(cx - half, y0 - 1, cx + half, floor)], shells: [hole], open: { top: [quad(cx - half, -half, cx + half, k.half ? 1 : half)] } });
}

// ───────────────────────────── die sinking: EDM and ECM ─────────────────────────────

function sinking(g: NtValues, progress: number, o: SolidOptions, ecm: boolean): Body {
  const f = sinkFrame(g.V, g.t, progress, ecm ? 7 : 4);
  const cx = 236;
  const k = kit3d(1 / f.k, cx, f.top, o.cutaway);
  const half = f.bpx / 2;
  const cw = half + f.gap;
  const [xL, xR] = [cx - 1.3 * f.bpx, cx + 1.3 * f.bpx];
  const d = 1.05 * f.bpx;
  const bot = f.top + 0.8 * f.bpx;
  const Le = 0.85 * f.bpx;
  const eTop = f.face - Le;
  const on = f.phase === 'machining';
  const zn = nearZ(k);
  const parts: SolidPart[] = [
    { id: 'work', role: 'work', mesh: pocketBlock(k, xL, f.top, xR, bot, d, cx, cw, f.floor) },
    { id: 'fixture', role: 'die2', mesh: k.box(xL - 18, bot + (ecm ? 7 : 0), xR + 18, bot + 24, d + 12) },
    { id: 'holder', role: 'frame', mesh: k.box(cx - 0.32 * f.bpx, eTop - 16, cx + 0.32 * f.bpx, eTop, 0.32 * f.bpx) },
    { id: 'shank', role: 'ram', mesh: k.turn(cx, [P(0, eTop - 74), P(15, eTop - 74), P(15, eTop - 16), P(0, eTop - 16)]) },
  ];
  if (ecm) {
    const bore = 6;
    parts.push(
      { id: 'insulator', role: 'rubber', mesh: k.box(xL - 10, bot, xR + 10, bot + 7, d + 6) },
      { id: 'tool', role: 'brass', mesh: k.body({ hx: half, hz: half }, [{ y: eTop, r: bore }, { y: eTop }, { y: f.face }, { y: f.face, r: bore }], 'y', cx) },
      { id: 'coat', role: 'rubber', mesh: mergeMeshes([k.box(cx - half - 3, eTop, cx - half, f.face - 9, half), k.box(cx + half, eTop, cx + half + 3, f.face - 9, half), k.plate(quad(cx - half - 3, eTop, cx + half + 3, f.face - 9), -half - 3, -half), ...(k.half ? [] : [k.plate(quad(cx - half - 3, eTop, cx + half + 3, f.face - 9), half, half + 3)])]) },
      { id: 'tray', role: shell(k), mesh: tank(k, 22, 450, bot + 6, bot + 62, d + 30) },
    );
    if (on || f.depth > 1) parts.push({ id: 'electrolyte', role: 'fluid', opacity: 0.45, mesh: mergeMeshes([liquid(k, quad(cx - cw + 0.4, f.top - (on ? 4 : 0), cx + cw - 0.4, f.floor - 0.4), cw - 0.4), ...(on ? [k.plate(quad(xL, f.top - 3, cx - cw, f.top - 0.3), -d, k.half ? -0.8 : d), k.plate(quad(cx + cw, f.top - 3, xR, f.top - 0.3), -d, k.half ? -0.8 : d)] : [])]) });
    parts.push(many('flow-in', 'fiber', STREAK, carried(k, [Q(cx, eTop - 6, zn), Q(cx, f.face, zn)], progress * 900, 9, 4.5, { seed: 2, spread: 2.5 })));
    if (on) for (const s of [-1, 1]) {
      const path = [Q(cx + s * 5, f.face + f.gap / 2, zn), Q(cx + s * (half + f.gap / 2), f.face + f.gap / 2, zn), Q(cx + s * (half + f.gap / 2), f.top - 2, zn), Q(cx + s * (half + 40), f.top - 3, zn), Q(s < 0 ? xL - 4 : xR + 4, f.top - 3, zn), Q(s < 0 ? xL - 10 : xR + 10, bot + 40, zn)];
      const n = `${s < 0 ? 'left' : 'right'}`;
      parts.push(many(`flow-${n}`, 'fiber', STREAK, carried(k, path, progress * 900, 22, 4, { seed: 3 + s, spread: 1.2, width: k.half ? 1 : 100 })));
      parts.push(many(`bubbles-${n}`, 'glass', BALL, carried(k, path.slice(0, 4), progress * 700, 14, 1.9, { seed: 8 + s, spread: 1.4, width: k.half ? 1 : 100 }), 0.8));
      parts.push(many(`sludge-${n}`, 'grit', GRAIN, carried(k, path.slice(1), progress * 700, 16, 1.7, { seed: 5 + s, spread: 1.6, width: k.half ? 1 : 100 })));
    }
  } else {
    parts.push(
      { id: 'electrode', role: 'copper', mesh: k.box(cx - half, eTop, cx + half, f.face, half) },
      { id: 'tank', role: shell(k), mesh: tank(k, 22, 450, 150, bot + 32, d + 30) },
      { id: 'oil', role: 'fluid', opacity: 0.3, mesh: liquid(k, quad(30.5, 172, 441.5, bot + 23.5), d + 21) },
      ...nozzleJet(k, 'flush', Q(cx - half - 48, f.top - 46, -10), Q(cx - cw - 2, f.top - 3, -10), progress * 700, { r: 4, end: 5, body: 30, hose: Q(cx - half - 130, f.top - 120, -60) }),
    );
    if (on) {
      const path = [Q(cx - half + 8, f.face + f.gap / 2, zn), Q(cx + half + f.gap / 2, f.face + f.gap / 2, zn), Q(cx + half + f.gap / 2, f.top - 2, zn), Q(cx + half + 34, f.top - 26, zn), Q(cx + half + 90, f.top - 34, zn)];
      parts.push(many('debris', 'grit', GRAIN, carried(k, path, progress * 600, 34, 1.5, { seed: 2, spread: 1, width: k.half ? 2 : 90 })));
      // discharges jump over the gap, one after the other at new places; the first one stands at the section
      const n = Math.floor(progress * 240);
      const bolts = [0, 1, 2].map((i) => {
        const side = i === 0 && hash(n, 2) > 0.82;
        const z = i === 0 ? zn : (hash(n, 30 + i) - (k.half ? 1 : 0.5)) * f.bpx * 0.9;
        const a = side ? Q(cx + (hash(n, 4) > 0.5 ? 1 : -1) * half, lerp(f.top + 2, f.face - 2, hash(n, 3)), z) : Q(cx - half + 6 + hash(n, 10 + i) * (f.bpx - 12), f.face, z);
        return { a, b: side ? Q(a.x + Math.sign(a.x - cx) * f.gap, a.y, z) : Q(a.x, f.floor, z) };
      });
      parts.push({ id: 'discharge', role: 'spark', mesh: mergeMeshes(bolts.map(({ a, b }, i) => zigzag(k, a, b, n + i, 0.8, 0.9, 3))) }, many('flash', 'spark', BALL, bolts.map(({ b }) => ({ at: k.at(b.x, b.y - 1, b.z), s: 5 * k.u })), 0.45));
    }
  }
  return {
    name: ecm ? 'electrochemical machining' : 'die-sinking EDM',
    parts,
    vectors: on ? [{ from: k.at(cx + 40, eTop - 66), to: k.at(cx + 40, eTop - 28), kind: 'velocity', label: `f = MRR/b² = ${fmt(g.MRR / (f.b * f.b), 3)} mm/min` }] : [],
    labels: [
      { at: k.at(cx + half - 4, eTop + Le * 0.4), text: ecm ? `Tool (cathode −), ${mm(f.b)} square` : `Electrode (Cu), ${mm(f.b)} square`, tone: 'part' },
      { at: k.at(xR - 20, bot - 14), text: ecm ? 'Workpiece (anode +)' : 'Workpiece', tone: 'part' },
      ...(f.depth > 3 ? [{ at: k.at(cx - cw, f.floor - f.depth / 2), text: `z = ${mm(f.depth / f.k)}`, tone: 'dim' as const }] : []),
      ...(ecm
        ? [{ at: k.at(cx - half - 2, eTop + 16), text: 'Insulation', tone: 'part' as const }, { at: k.at(xR + 16, bot + 30), text: 'Sludge out', tone: 'part' as const }]
        : [{ at: k.at(46, 180, k.half ? -10 : d + 20), text: 'Dielectric oil', tone: 'part' as const }, { at: k.at(cx - half - 66, f.top - 62, -10), text: 'Flushing', tone: 'part' as const }]),
    ],
    viewDir: VIEW,
  };
}

// ───────────────────────────── travelling-wire EDM ─────────────────────────────

function travellingWire(progress: number, o: SolidOptions): Body {
  const f = wireFrame(progress);
  const { xw } = WIRE;
  const [top, bot, d] = [176, 246, 86];
  const k = kit3d(0.25, xw, top, o.cutaway);
  const end = f.plateX + WIRE.plate;
  const hole = f.plateX + WIRE.start - 4;
  const r = WIRE.dw / 2 + 1.5;
  // slot in plan: start hole, kerf, round front ahead of the wire
  const slot = (() => {
    const c = Math.max(hole, f.front - r);
    const q = Math.acos(clamp(r / 5, 0, 1)); // the kerf leaves the hole
    const back = Array.from({ length: 21 }, (_, i) => { const a = lerp(Math.PI / 2 - q, 1.5 * Math.PI + q, i / 20); return { x: hole + 5 * Math.cos(a), z: 5 * Math.sin(a) }; });
    const front = Array.from({ length: 11 }, (_, i) => { const a = lerp(-Math.PI / 2, Math.PI / 2, i / 10); return { x: c + r * Math.cos(a), z: r * Math.sin(a) }; });
    return c > hole + 5 ? [...back.map((p) => ({ x: Math.min(p.x, c), z: p.z })), ...front] : circle(hole, 0, 5, 28);
  })();
  const xs = slot.map((p) => p.x);
  const wall = k.wall(planPrism(k, slot, top, bot), { y: top }, { y: bot });
  const zy = (k.half ? clipBack(slot) : slot).map((p) => P(p.x, p.z));
  const path = rounded([Q(92, 24), Q(xw, 24), Q(xw, lerp(top - 30, 330, f.thread))], 12);
  const below = rounded([Q(xw, 330), Q(xw, 342), Q(330, 342)], 12);
  const on = f.phase === 'machining';
  const n = Math.floor(progress * 300);
  const heads = (s: 1 | -1) => {
    const tip = s > 0 ? top - 10 : bot + 10;
    const y = (a: number) => tip - s * a;
    return k.turn(xw, [P(2.5, y(0)), P(6, y(0)), P(20, y(18)), P(26, y(18)), P(26, y(64)), P(2.5, y(64))]);
  };
  return {
    name: 'travelling-wire EDM',
    parts: [
      { id: 'plate', role: 'work', mesh: k.block(f.plateX, top, end, bot, d, { cuts: [quad(Math.min(...xs), top - 1, Math.max(...xs), bot + 1)], shells: [wall], open: { top: [zy], bottom: [zy] } }) },
      { id: 'clamp', role: 'die', mesh: mergeMeshes([k.box(end - 26, bot, end, bot + 34, d + 8), k.box(end - 26, top - 12, end, top, d + 8)]) },
      { id: 'head-up', role: 'die2', mesh: heads(1) },
      { id: 'head-low', role: 'die2', mesh: heads(-1) },
      { id: 'water', role: 'fluid', opacity: 0.45, mesh: mergeMeshes([k.rod('y', top - 10, top, 4.5, { x: xw }), k.rod('y', bot, bot + 10, 4.5, { x: xw })]) },
      many('water-flow', 'fiber', STREAK, on ? carried(k, [Q(xw + 4, top - 12, 2), Q(xw + 4, bot + 26, 2)], progress * 800, 12, 4, { seed: 1, spread: 1.4 }) : [], 0.8),
      { id: 'spool', role: 'frame', mesh: mergeMeshes([ringZ(k, P(92, 48), 0, 32, -14, -9), ringZ(k, P(92, 48), 0, 32, 9, 14), ringZ(k, P(92, 48), 0, 7, -22, 22)]) },
      { id: 'wound', role: 'brass', mesh: ringZ(k, P(92, 48), 7, 24, -9, 9) },
      { id: 'spool-mark', role: 'insert', edges: false, mesh: mergeMeshes([0, 120, 240].map((a) => spoke(k, P(92, 48), 12, 28, a + (f.wireRun / 24) * (180 / Math.PI), 3, 14, 14.8))) },
      { id: 'pulleys', role: 'ram', mesh: mergeMeshes([P(xw - 12, 36), P(xw + 12, 330)].flatMap((c) => [ringZ(k, c, 0, 10.4, -2.6, 2.6), ringZ(k, c, 0, 14, -5, -2.6), ringZ(k, c, 0, 14, 2.6, 5)])) },
      { id: 'take-up', role: 'ram', mesh: mergeMeshes([ringZ(k, P(346, 333), 0, 7.6, -8, 8), ringZ(k, P(346, 351), 0, 7.6, -8, 8)]) },
      { id: 'wire', role: 'brass', edges: false, mesh: mergeMeshes([pipe(k, path, 1.6, 10), ...(f.thread >= 1 ? [pipe(k, [...below, Q(360, 342)], 1.6, 10)] : [])]) },
      ...(on ? [{ id: 'discharge', role: 'spark' as const, mesh: mergeMeshes([0, 1, 2].map((i) => { const y = lerp(top + 4, bot - 4, hash(n + 7 * i, 1)); return zigzag(k, Q(xw + 1.5, y, 0.6), Q(f.front, y, 0.6), n + i, 0.7, 0.8, 3); })) },
        many('flash', 'spark', BALL, [0, 1, 2].map((i) => ({ at: k.at(f.front - 1, lerp(top + 4, bot - 4, hash(n + 7 * i, 1)), 0.6), s: 3.6 * k.u })), 0.5)] : []),
    ],
    vectors: on ? [{ from: k.at(end + 60, (top + bot) / 2), to: k.at(end + 14, (top + bot) / 2), kind: 'velocity', label: 'table feed' }] : [],
    labels: [
      { at: k.at(xw, 78), text: 'Wire electrode (brass), runs off the spool', tone: 'part' },
      { at: k.at(xw + 22, 130), text: 'Upper guide and nozzle', tone: 'part' },
      { at: k.at(end - 40, bot - 12), text: 'Workpiece', tone: 'part' },
      { at: k.at(hole, bot - 8), text: 'Start hole', tone: 'part' },
      { at: k.at(74, 62, 14), text: 'Supply spool', tone: 'part' },
      { at: k.at(346, 354, 8), text: 'Take-up', tone: 'part' },
    ],
    viewDir: V(0.34, 0.46, 0.82),
  };
}

/** Part of a plan outline behind the section plane. */
function clipBack(pts: readonly { x: number; z: number }[]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a.z <= 1e-9) out.push(a);
    if ((a.z < -1e-9 && b.z > 1e-9) || (a.z > 1e-9 && b.z < -1e-9)) out.push({ x: a.x + ((b.x - a.x) * a.z) / (a.z - b.z), z: 0 });
  });
  return out;
}

// ───────────────────────────── electrochemical grinding ─────────────────────────────

function electroGrinding(progress: number): Body {
  const f = ecgFrame(progress);
  const k = kit3d(0.4, ECG.xc, f.yTop, false);
  const c = P(ECG.xc, ECG.yc);
  const xEnd = f.xLeft + ECG.len;
  const yB = f.yTop + 64;
  const [w, d] = [48, 30];
  const xs = linspace(f.xLeft, xEnd, 121);
  const cut = clamp(ECG.xc, f.xLeft, xEnd);
  const piece = (a: number, b: number) => k.plate([P(a, yB), ...[a, ...xs.filter((x) => x > a + 0.01 && x < b - 0.01), b].map((x) => P(x, ecgSurface(f, x))), P(b, yB)], -d, d);
  const hub = ECG.R * 0.42;
  const on = f.phase === 'machining';
  return {
    name: 'electrochemical grinding',
    uncut: true,
    parts: [
      { id: 'table', role: 'frame', mesh: k.plate(quad(20, yB + 26, 460, yB + 40), -d - 34, d + 34) },
      { id: 'fixture', role: 'die2', mesh: k.plate(quad(f.xLeft - 10, yB + 6, xEnd + 10, yB + 26), -d - 14, d + 14) },
      { id: 'insulator', role: 'rubber', mesh: k.plate(quad(f.xLeft - 4, yB, xEnd + 4, yB + 6), -d - 6, d + 6) },
      ...(cut - f.xLeft > 0.3 ? [{ id: 'ground', role: 'fresh' as const, mesh: piece(f.xLeft, cut) }] : []),
      ...(xEnd - cut > 0.3 ? [{ id: 'work', role: 'work' as const, mesh: piece(cut, xEnd) }] : []),
      ...abrasiveWheel(k, 'wheel', c, ECG.R, w, 0, f.angle, { back: 70 }),
      { id: 'brush', role: 'copper', mesh: k.plate(quad(c.x - 7, c.y - hub - 24, c.x + 7, c.y - hub), w / 2 + 1, w / 2 + 7) },
      { id: 'cable', role: 'rubber', edges: false, mesh: pipe(k, rounded([Q(c.x, c.y - hub - 24, w / 2 + 4), Q(c.x, c.y - ECG.R - 34, w / 2 + 4), Q(c.x + 120, c.y - ECG.R - 34, -20)], 20), 3) },
      ...nozzleJet(k, 'electrolyte', Q(c.x + f.half + 70, f.yTop - 66, 0), Q(c.x + f.half + 6, f.yTop - 5, 0), progress * 700, { r: 4, end: 5, width: w * 0.8, body: 28, hose: Q(c.x + f.half + 150, f.yTop - 150, -30) }),
      ...(on ? [{ id: 'gap', role: 'fluid' as const, opacity: 0.6, mesh: k.plate([...arcPts(c.x, c.y, ECG.R + 0.4, Math.PI / 2 + 0.16, Math.atan2(f.yTop - c.y, f.half) + 0.02, 20), P(c.x + f.half + 26, f.yTop - 3), P(c.x + f.half + 26, f.yTop - 0.3), ...arcPts(c.x, c.y, ECG.R + ECG.gap - 0.3, Math.atan2(f.yTop - c.y, f.half) + 0.05, Math.PI / 2 + 0.16, 20)], -d, d) }] : []),
      many('spray', 'fluid', BALL, on ? spray(k, Q(c.x - 14, f.yg - 2, 0), Q(-1, -0.12, 0), progress * 22, { n: 40, reach: 120, spread: 0.12, fall: 16, size: 2.4, width: w, floor: f.yg - 1 }) : [], 0.7),
    ],
    vectors: [
      { from: k.at(clamp(xEnd - 40, 210, 420), yB + 16, d + 34), to: k.at(clamp(xEnd - 40, 210, 420) - 50, yB + 16, d + 34), kind: 'velocity', label: 'table feed' },
      { from: k.at(c.x - 34, c.y - ECG.R - 14, w / 2), to: k.at(c.x + 34, c.y - ECG.R - 14, w / 2), kind: 'velocity', label: 'V (slow motion)' },
    ],
    labels: [
      { at: k.at(c.x - ECG.R * 0.72, c.y - ECG.R * 0.3, w / 2), text: 'Metal-bonded diamond wheel (−)', tone: 'part' },
      { at: k.at(c.x + 7, c.y - hub - 14, w / 2 + 7), text: 'Brush', tone: 'part' },
      { at: k.at(c.x + f.half + 60, f.yTop - 56, 0), text: 'Electrolyte', tone: 'part' },
      { at: k.at(xEnd - 24, yB - 20, d), text: 'Workpiece (anode +)', tone: 'part' },
      { at: k.at(f.xLeft + 30, yB + 3, d + 6), text: 'Insulation', tone: 'part' },
    ],
    viewDir: V(0.3, 0.36, 0.86),
  };
}

// ───────────────────────────── chemical machining ─────────────────────────────

function chemical(g: NtValues, progress: number, o: SolidOptions): Body {
  const f = etchFrame(g.d, g.Ef, g.t, progress);
  const [x0, Lp, top] = [52, 380, 200];
  const xc = x0 + Lp / 2;
  const k = kit3d(1 / f.k, xc, top, o.cutaway);
  const T = (1.6 * g.d + 0.5) * f.k;
  const half = 2 * g.d * f.k;
  const dz = clamp(half + g.u * f.k + 34, half + 20, 210);
  const hz = Math.min(half, dz - 14); // half opening in depth
  const [D, U] = [f.depth * f.k, f.under * f.k];
  const tm = 4 * f.coat * f.demask;
  const x1 = x0 + Lp;
  // pocket: quarter ellipses around the mask opening
  const ramp = (a: number) => (U > 0.2 ? linspace(0, Math.PI / 2, 9).map((t) => a + U * Math.sin(t)) : [a]);
  const xs = [x0, ...ramp(half).map((e) => xc - e).reverse(), ...linspace(-half, half, 5).slice(1, -1).map((q) => xc + q), ...ramp(half).map((e) => xc + e), x1];
  const zb = [-dz, ...ramp(hz).map((e) => -e).reverse()].filter((z) => z >= -dz);
  const zs = k.half ? [...zb, 0] : [...zb, 0, ...zb.map((z) => -z).reverse()];
  const e = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - xc) - half), Math.max(0, Math.abs(z) - hz));
  const y = (x: number, z: number) => { const q = e(x, z); return q <= 1e-6 ? top + D : U > 1e-6 && q < U ? top + D * Math.sqrt(1 - (q / U) ** 2) : top; };
  const uniq = (v: number[]) => v.filter((q, i) => i === 0 || q - v[i - 1] > 1e-3);
  const parts: SolidPart[] = [
    { id: 'plate', role: 'work', edges: D < 0.2, mesh: D > 0.2 ? field(k, uniq(xs), uniq(zs), y, top + T) : k.box(x0, top, x1, top + T, dz) },
  ];
  const hooks = [x0 + 16, x1 - 16];
  parts.push({ id: 'hanger', role: 'ram', mesh: mergeMeshes([k.rod('y', 40, 62, 7, { x: xc }), k.rod('x', hooks[0] - 8, hooks[1] + 8, 4.5, { y: 64, z: 0 }), ...hooks.map((x) => k.rod('y', 64, top - 1, 1.6, { x, z: -4 }))]) });
  // maskant all round, open where it was scribed and peeled
  if (tm > 0.2) {
    const boxes = [k.box(x0 - tm, top - tm, xc - half, top, dz), k.box(xc + half, top - tm, x1 + tm, top, dz), k.plate(quad(xc - half, top - tm, xc + half, top), -dz, -hz), k.box(x0 - tm, top + T, x1 + tm, top + T + tm, dz), k.box(x0 - tm, top, x0, top + T, dz), k.box(x1, top, x1 + tm, top + T, dz)];
    if (!k.half) boxes.push(k.plate(quad(xc - half, top - tm, xc + half, top), hz, dz));
    parts.push({ id: 'maskant', role: 'resin', edges: false, mesh: mergeMeshes(boxes) });
    const lift = f.stage === 2 ? Math.max(0, (f.scribe - 0.55) / 0.45) : 0;
    if (f.stage < 3 && f.scribe < 1) {
      // the scribed patch is peeled off from one side
      const n = 12;
      const bend = (u: number) => { const s = Math.max(0, u - (1 - lift)); return { x: xc + half - 2 * half * u + s * half * 0.9, y: top - tm / 2 - s * s * 90 }; };
      const mid = linspace(0, 1, n + 1).map(bend);
      parts.push({ id: 'patch', role: 'resin', edges: false, mesh: k.prism([...mid.map((q) => P(q.x, q.y - tm / 2)), ...[...mid].reverse().map((q) => P(q.x, q.y + tm / 2))], hz) });
    }
    if (f.stage === 2 && f.scribe < 0.75) {
      const kx = lerp(xc - half, xc + half, Math.min(1, f.scribe / 0.55));
      parts.push({ id: 'knife', role: 'tool', mesh: mergeMeshes([cone(k, Q(kx, top - 1, -hz * 0.5), Q(kx + 3, top - 26, -hz * 0.5 + 4), 0.4, 4, 4), cone(k, Q(kx + 3, top - 26, -hz * 0.5 + 4), Q(kx + 24, top - 84, -hz * 0.5 + 24), 4.5, 5)]) });
    }
  }
  const bath = (deep: number, id: string, etch: boolean) => {
    if (deep <= 0.001) return;
    const s = 240 * (1 - deep);
    parts.push(
      { id: `${id}-tank`, role: shell(k), mesh: tank(k, 22, 450, 140 + s, 366 + s, dz + 34) },
      { id: `${id}-liquid`, role: etch ? 'clear' : 'fluid', opacity: etch ? 0.4 : 0.26, mesh: k.plate(quad(30.5, 160 + s, 441.5, 357 + s), -dz - 25, k.half ? -0.8 : dz + 25) },
    );
  };
  // the baths come up out of a pit and sink back into it
  const pd = dz + 48;
  parts.push(
    { id: 'pit', role: 'rubber', edges: false, mesh: k.plate(quad(14, 367, 458, 379), -dz - 38, k.half ? 2 : dz + 38) },
    { id: 'pit-rim', role: 'frame', mesh: mergeMeshes([k.plate(quad(4, 362, 14, 379), -pd, k.half ? 2 : pd), k.plate(quad(458, 362, 468, 379), -pd, k.half ? 2 : pd), k.plate(quad(14, 362, 458, 379), -pd, -dz - 38), ...(k.half ? [] : [k.plate(quad(14, 362, 458, 379), dz + 38, pd)])]) },
  );
  bath(f.clean, 'clean', false);
  bath(f.dip, 'etch', true);
  if (f.dip > 0.99) {
    const bub: Instance[] = Array.from({ length: 46 }, (_, i) => {
      const h = Math.max(10, D + 40);
      const s = mod(progress * 150 + i * 23.7, h);
      const z = k.half ? -hz * hash(i, 4) : hz * (2 * hash(i, 4) - 1);
      const x = xc + (2 * hash(i, 3) - 1) * (half - 2);
      return { at: k.at(x + Math.sin(i + progress * 40) * 2, top + D - 2 - s, z), s: k.u * (1.4 + 1.2 * hash(i, 5)) * Math.min(1, s / 6, (h - s) / 6) };
    });
    parts.push(many('bubbles', 'glass', BALL, bub.filter((b) => (b.s ?? 1) > 1e-6), 0.75));
    parts.push(many('stirring', 'fiber', STREAK, [...carried(k, [Q(50, 338, -dz * 0.4), Q(430, 338, -dz * 0.4)], progress * 500, 16, 4, { seed: 1, spread: 8, width: dz }), ...carried(k, [Q(430, 178, -dz - 12), Q(50, 178, -dz - 12)], progress * 500, 16, 4, { seed: 2, spread: 6, width: 8 })], 0.6));
  }
  const inBath = f.clean > 0.99 || f.dip > 0.99;
  return {
    name: 'chemical machining of a pocket',
    parts,
    labels: [
      { at: k.at(x1 - 26, top + T * 0.6), text: 'Workpiece', tone: 'part' },
      ...(tm > 1 ? [{ at: k.at(x0 + 40, top - tm / 2), text: 'Maskant (thickness enlarged)', tone: 'part' as const }] : []),
      ...(inBath ? [{ at: k.at(400, 172, k.half ? -dz * 0.4 : dz), text: f.dip > 0.99 ? 'Etchant' : 'Cleaning bath', tone: 'part' as const }] : []),
      ...(D > 4 ? [{ at: k.at(xc, top + D), text: `d = ${mm(f.depth)}`, tone: 'dim' as const }] : []),
      ...(U > 3 ? [{ at: k.at(xc - half - U / 2, top + D * 0.3), text: `u = ${mm(f.under)}`, tone: 'dim' as const }] : []),
      ...(f.stage === 2 && f.scribe < 0.75 ? [{ at: k.at(lerp(xc - half, xc + half, Math.min(1, f.scribe / 0.55)) + 14, top - 56, 0), text: 'Scribe knife', tone: 'part' as const }] : []),
    ],
    clipBox: { min: V(-1e4, k.Y(379), -1e4), max: V(1e4, 1e4, 1e4) },
    viewDir: V(0.24, 0.5, 0.83),
  };
}

// ───────────────────────────── cutting through a plate ─────────────────────────────

interface Cut { top: number; bot: number; x: number; phase: string; pierce: number; front: (s: number) => number; r: number; d: number }

/** Plate with the kerf from the pierced hole up to the bent cutting front. */
function kerfPlate(k: Kit, c: Cut, x0 = 50, x1 = 440): SolidPart['mesh'] {
  const a = TRAV.x0 - c.r;
  const deep = c.phase === 'pierce' ? c.pierce : 1;
  if (deep < 0.02) return k.box(x0, c.top, x1, c.bot, c.d);
  const yb = lerp(c.top, c.bot, deep);
  const through = deep > 0.999;
  const ss = linspace(0, 1, 13);
  const face = c.phase === 'pierce' ? quad(a, c.top, TRAV.x0 + c.r, yb) : [P(a, c.top), ...ss.map((s) => P(Math.max(a + 0.4, c.front(s) + c.r), lerp(c.top, c.bot, s))), P(a, c.bot)];
  const xt = c.phase === 'pierce' ? TRAV.x0 + c.r : c.front(0) + c.r;
  const xl = c.phase === 'pierce' ? xt : Math.max(a + 0.4, c.front(1) + c.r);
  const wall = k.wall(k.prism(face, c.r), { y: c.top }, ...(through ? [{ y: c.bot }] : []));
  const mouth = (x: number) => quad(a, -c.r, x, k.half ? 0.01 : c.r);
  return k.block(x0, c.top, x1, c.bot, c.d, { cuts: [face], shells: [wall], open: { top: [mouth(xt)], ...(through ? { bottom: [mouth(xl)] } : {}) } });
}

/** Cut surface behind the section: bright, with the drag lines the front left behind at equal distances. */
function cutFace(k: Kit, c: Cut, step: number): SolidPart[] {
  const a = TRAV.x0 - c.r;
  const len = c.front(0) + c.r - a;
  if (!k.half || c.phase === 'pierce' || len < 3) return [];
  const ss = linspace(0, 1, 13);
  const y = (s: number) => lerp(c.top + 0.3, c.bot - 0.3, s);
  const lag = (s: number) => c.front(0) - c.front(s);
  const lines = Array.from({ length: Math.floor(len / step) }, (_, i) => a + step * (i + 1)).filter((x) => x - lag(1) > a + 1 && x < c.front(0) + c.r - 0.5);
  return [
    { id: 'cut-face', role: 'fresh', edges: false, mesh: k.plate([P(a + 0.3, y(0)), ...ss.map((s) => P(Math.max(a + 0.6, c.front(s) + c.r - 0.3), y(s))), P(a + 0.3, y(1))], -c.r + 0.02, -c.r + 0.5) },
    ...(lines.length ? [{ id: 'drag-lines', role: 'rubber' as const, edges: false, mesh: mergeMeshes(lines.map((x) => pipe(k, ss.map((s) => Q(x - lag(s), y(s), -c.r + 0.5)), 0.32, 6))) }] : []),
  ];
}

function jetCutting(g: NtValues, progress: number, o: SolidOptions, abrasive: boolean): Body {
  const f = traverseFrame(progress);
  const top = 226;
  const bot = abrasive ? 296 : 280;
  const k = kit3d(0.25, 245, top, o.cutaway);
  const lag = abrasive ? 26 : 16;
  const c: Cut = { top, bot, x: f.x, phase: f.phase, pierce: f.pierce, front: (s) => f.x - lag * s * s, r: abrasive ? 3 : 2.4, d: 74 };
  const hx = f.x;
  const exitY = abrasive ? 212 : 204;
  const zn = k.half ? 0.6 : 0;
  const on = f.phase !== 'stop' && progress > 0.001;
  const cut = f.phase === 'pierce' ? top + (bot - top) * f.pierce : bot;
  const jetPath: Px[] = f.phase === 'pierce'
    ? [Q(hx, exitY, zn), Q(hx, Math.max(exitY + 2, cut), zn)]
    : [Q(hx, exitY, zn), Q(hx, top, zn), ...linspace(0, 1, 9).slice(1).map((s) => Q(c.front(s), lerp(top, bot, s), zn)), Q(c.front(1) - 9, 326, zn)];
  const slats = Array.from({ length: 7 }, (_, i) => 70 + i * 56).filter((x) => x < 440);
  const parts: SolidPart[] = [
    { id: 'plate', role: 'work', mesh: kerfPlate(k, c) },
    ...cutFace(k, c, abrasive ? 9 : 12),
    { id: 'slats', role: 'die2', mesh: mergeMeshes(slats.map((x) => k.box(x, bot, x + 6, 334, 82))) },
    { id: 'catcher', role: shell(k), mesh: tank(k, 30, 460, 304, 366, 92) },
    { id: 'pool', role: 'fluid', opacity: 0.4, mesh: liquid(k, quad(38.5, 322, 451.5, 357.5), 83) },
    { id: 'lance', role: 'ram', mesh: k.turn(hx, [P(abrasive ? 4 : 3, 20), P(8, 20), P(8, 92), P(abrasive ? 4 : 3, 92)]) },
    { id: 'orifice', role: 'diamond', mesh: k.turn(hx, abrasive ? [P(1, 98), P(6, 98), P(6, 104), P(1.6, 104)] : [P(1, 152), P(6, 152), P(6, 158), P(1.6, 158)]) },
  ];
  if (abrasive) parts.push(
    { id: 'head', role: 'die', mesh: k.turn(hx, [P(6, 92), P(24, 92), P(24, 132), P(9, 132), P(9, 108), P(6, 104)]) },
    { id: 'tube', role: 'tool', mesh: k.turn(hx, [P(3, 126), P(9, 126), P(9, 134), P(12, 134), P(9, exitY), P(3, exitY)]) },
    { id: 'chamber', role: 'fluid', opacity: 0.4, mesh: k.turn(hx, [P(0, 108), P(8.6, 108), P(8.6, 126), P(0, 126)]) },
    { id: 'feed', role: 'clear', mesh: pipe(k, [Q(hx + 96, 36, zn), Q(hx + 26, 106, zn)], 6) },
    many('garnet-feed', 'grit', GRAIN, carried(k, [Q(hx + 92, 40, zn), Q(hx + 28, 104, zn), Q(hx + 6, 116, zn), Q(hx, 128, zn), Q(hx, exitY, zn)], progress * 500, 30, 2, { seed: 4, spread: 2.4 })),
  );
  else parts.push({ id: 'head', role: 'die', mesh: k.turn(hx, [P(6.2, 92), P(22, 92), P(22, 160), P(10, exitY), P(3, exitY), P(3, 158.2), P(6.2, 158.2)]) });
  parts.push({ id: 'supply', role: 'fluid', opacity: 0.6, mesh: k.rod('y', 20, abrasive ? 98 : 152, 3, { x: hx }) });
  if (on) parts.push(
    { id: 'jet', role: 'fluid', opacity: 0.8, mesh: pipe(k, [Q(hx, abrasive ? 104 : 158, zn), ...jetPath], abrasive ? 2.2 : 1.7) },
    many('jet-flow', 'fiber', STREAK, carried(k, [Q(hx, 24, zn), ...jetPath], progress * 1600, 30, 4.5, { seed: 6, spread: 0.8 })),
    many('splash', 'fluid', BALL, f.phase === 'pierce' ? spray(k, Q(hx, top - 1, 0), Q(0, -1, 0), progress * 60, { n: 34, reach: 34, spread: 1.2, fall: 34, size: 1.7, floor: top }) : [...spray(k, Q(c.front(1) - 4, bot + 6, 0), Q(-0.35, 1, 0), progress * 40, { n: 46, reach: 46, spread: 0.35, fall: 8, size: 1.9, floor: 324 }), ...spray(k, Q(c.front(1) - 9, 322, 0), Q(-0.2, -1, 0), progress * 34, { n: 26, reach: 26, spread: 1, fall: 26, size: 1.8, floor: 322 })], 0.8),
    ...(abrasive ? [many('garnet', 'grit', GRAIN, carried(k, jetPath, progress * 1400, 26, 1.7, { seed: 9, spread: 1.3 }))] : []),
  );
  return {
    name: abrasive ? 'abrasive water-jet machining' : 'water-jet machining',
    parts,
    vectors: f.phase === 'cut' ? [{ from: k.at(hx - 74, top - 60, 0), to: k.at(hx - 34, top - 60, 0), kind: 'velocity', label: abrasive ? 'traverse' : `v = ${fmt(g.vf, 3)} m/min` }] : [],
    labels: [
      { at: k.at(hx + 8, 40), text: abrasive ? 'High-pressure water' : `High-pressure water, p = ${fmt(g.p, 3)} MPa`, tone: 'part' },
      ...(abrasive
        ? [{ at: k.at(hx + 5, 101), text: 'Orifice (jewel)', tone: 'part' as const }, { at: k.at(hx + 70, 62), text: 'Abrasive (garnet)', tone: 'part' as const }, { at: k.at(hx + 10, 176), text: 'Focusing tube', tone: 'part' as const }]
        : [{ at: k.at(hx + 5, 155), text: 'Sapphire orifice', tone: 'part' as const }, ...(on ? [{ at: k.at(hx + 1.5, exitY + 11), text: `Jet, v_j = ${fmt(g.vj, 3)} m/s`, tone: 'dim' as const }] : [])]),
      { at: k.at(424, (top + bot) / 2), text: 'Workpiece', tone: 'part' },
      { at: k.at(410, 344), text: 'Catcher (water)', tone: 'part' },
    ],
    viewDir: V(0.34, 0.36, 0.86),
  };
}

function laser(progress: number, o: SolidOptions): Body {
  const f = traverseFrame(progress);
  const [top, bot, lensY, hx] = [236, 268, 96, f.x];
  const k = kit3d(0.25, 245, top, o.cutaway);
  const c: Cut = { top, bot, x: hx, phase: f.phase, pierce: f.pierce, front: (s) => hx - 6 * Math.pow(s, 1.5), r: 2.6, d: 70 };
  const on = f.phase !== 'stop' && progress > 0.001;
  const lens = [...arcPts(0, lensY + 30, 34, -Math.PI / 2, -Math.PI * 0.16, 10), ...arcPts(0, lensY - 30, 34, Math.PI * 0.16, Math.PI / 2, 10)];
  const deep = f.phase === 'pierce' ? lerp(top, bot, f.pierce) : bot;
  const fr = linspace(0, 1, 9).map((s) => (f.phase === 'pierce' ? Q(hx, lerp(top, deep, s), 0) : Q(c.front(s) + 1.4, lerp(top, bot, s), 0)));
  return {
    name: 'laser-beam machining',
    parts: [
      { id: 'plate', role: 'work', mesh: kerfPlate(k, c) },
      ...cutFace(k, c, 5),
      { id: 'support', role: 'die2', mesh: mergeMeshes(Array.from({ length: 7 }, (_, i) => k.box(60 + i * 60, bot, 66 + i * 60, bot + 26, 78))) },
      { id: 'lens', role: 'glass', mesh: k.turn(hx, lens.map((q) => P(Math.max(0, q.x), q.y))) },
      { id: 'mount', role: 'frame', mesh: mergeMeshes([k.turn(hx, [P(26, lensY - 6), P(42, lensY - 6), P(42, lensY + 6), P(26, lensY + 6)]), k.turn(hx, [P(17, 112), P(42, 112), P(42, 120), P(17, 120)]), k.turn(hx, [P(38, lensY + 6), P(42, lensY + 6), P(42, 112), P(38, 112)])]) },
      { id: 'nozzle', role: 'copper', mesh: k.turn(hx, [P(16, 120), P(34, 120), P(9, 222), P(4, 222)]) },
      { id: 'gas-pipe', role: 'rubber', edges: false, mesh: pipe(k, [Q(hx - 110, 104, -20), Q(hx - 40, 104, -14)], 5) },
      ...(on ? [
        { id: 'beam', role: 'laser' as const, opacity: 0.4, mesh: mergeMeshes([k.turn(hx, [P(0, 16), P(12, 16), P(12, lensY), P(0, lensY)]), k.turn(hx, [P(0, lensY), P(12, lensY), P(0.9, top), P(0, top)])]) },
        { id: 'melt', role: 'melt' as const, edges: false, mesh: pipe(k, fr, 2, 10) },
        many('spot', 'spark', BALL, [{ at: k.at(hx, top - 0.5, k.half ? 1 : 0), s: 5.5 * k.u }], 0.6),
        many('gas', 'fiber', STREAK, carried(k, [Q(hx, 124, k.half ? 1 : 0), Q(hx, 220, k.half ? 1 : 0)], progress * 900, 12, 4, { seed: 2, spread: 5 }), 0.6),
        many('sparks', 'spark', STREAK, f.phase === 'cut' ? spray(k, Q(c.front(1), bot + 2, 0), Q(-0.45, 1, 0), progress * 36, { n: 60, reach: 90, spread: 0.32, fall: 30, size: 6 }) : spray(k, Q(hx, top - 2, 0), Q(0, -1, 0), progress * 60, { n: 40, reach: 40, spread: 1.1, fall: 40, size: 5, floor: top })),
      ] : []),
    ],
    vectors: f.phase === 'cut' ? [{ from: k.at(hx + 50, top - 34), to: k.at(hx + 90, top - 34), kind: 'velocity', label: 'v' }] : [],
    labels: [
      ...(on ? [{ at: k.at(hx + 12, 44), text: 'Laser beam', tone: 'part' as const }] : []),
      { at: k.at(hx + 20, lensY), text: 'Focusing lens', tone: 'part' },
      { at: k.at(hx + 20, 172), text: 'Nozzle (Cu)', tone: 'part' },
      { at: k.at(hx - 90, 104, -18), text: 'Assist gas', tone: 'part' },
      { at: k.at(424, bot - 14), text: 'Workpiece', tone: 'part' },
      ...(f.phase === 'cut' ? [{ at: k.at(c.front(1) - 14, bot + 34), text: 'Melt blown out', tone: 'part' as const }] : []),
    ],
    viewDir: V(0.34, 0.34, 0.87),
  };
}

// ───────────────────────────── ultrasonic machining ─────────────────────────────

function ultrasonic(progress: number, o: SolidOptions): Body {
  const f = usmFrame(progress);
  const [cx, tw, top, gd] = [236, 128, USM.top, USM.grain];
  const bot = top + 86;
  const k = kit3d(0.25, cx, top, o.cutaway);
  const cw = tw / 2 + gd + 1;
  const d = 116;
  const mean = f.face + f.osc;
  const tipY = f.face - 24;
  const hornTop = mean - 24 - 92;
  const hw = (s: number) => 38 * Math.pow(16 / 38, s);
  const ss = linspace(0, 1, 15);
  const slurryTop = top - 7;
  const rows = k.half ? linspace(-tw / 2 + 4, 1, 6) : linspace(-tw / 2 + 4, tw / 2 - 4, 10);
  // grains between tool and floor, and in the slurry on the work
  const grains: Instance[] = [
    ...rows.flatMap((z, j) => Array.from({ length: 18 }, (_, i) => ({ at: k.at(cx - tw / 2 + 3 + (i * (tw - 6)) / 17 + (hash(i, j) - 0.5) * 3, f.floor - gd / 2, z), s: (gd / 2) * k.u, dir: { x: hash(i, j + 3) - 0.5, y: hash(i, j + 4) - 0.5, z: 0.3 } }))),
    ...scattered(k, Q(116, top - 3, -100), Q(356, top - 3, k.half ? 0 : 100), 90, 2, 3, (q) => Math.abs(q.x - cx) > cw || Math.abs(q.z) > cw),
  ];
  return {
    name: 'ultrasonic machining',
    parts: [
      { id: 'table', role: 'frame', mesh: k.box(40, bot + 14, 432, bot + 28, d + 24) },
      { id: 'fixture', role: 'die2', mesh: k.box(60, bot, 412, bot + 14, d + 10) },
      { id: 'work', role: 'ceramic', mesh: pocketBlock(k, 70, top, 402, bot, d, cx, cw, f.floor) },
      { id: 'dam', role: 'rubber', mesh: mergeMeshes([k.box(104, slurryTop - 5, 110, top, 106), k.box(362, slurryTop - 5, 368, top, 106), k.plate(quad(104, slurryTop - 5, 368, top), -106, -100), ...(k.half ? [] : [k.plate(quad(104, slurryTop - 5, 368, top), 100, 106)])]) },
      { id: 'slurry', role: 'fluid', opacity: 0.42, mesh: mergeMeshes([liquid(k, quad(110, slurryTop, 362, top - 0.3), 100), ...(f.floor - top > 0.6 ? [liquid(k, quad(cx - cw + 0.4, top - 0.3, cx + cw - 0.4, f.floor - 0.4), cw - 0.4)] : [])]) },
      many('grains', 'grit', GRAIN, grains),
      { id: 'tool', role: 'die', mesh: k.box(cx - tw / 2, tipY, cx + tw / 2, f.face, tw / 2) },
      { id: 'horn', role: 'ram', mesh: k.turn(cx, [P(0, hornTop), ...ss.map((s) => P(hw(s), lerp(hornTop, tipY, s))), P(0, tipY)]) },
      { id: 'transducer', role: 'frame', mesh: k.turn(cx, [P(0, hornTop - 44), P(44, hornTop - 44), P(44, hornTop), P(0, hornTop)]) },
      { id: 'winding', role: 'copper', edges: false, mesh: coil(k, cx, hornTop - 40, hornTop - 5, 46.5, 8, 2.1) },
      { id: 'spindle', role: 'ram', mesh: k.turn(cx, [P(0, hornTop - 84), P(12, hornTop - 84), P(12, hornTop - 44), P(0, hornTop - 44)]) },
      ...nozzleJet(k, 'feed', Q(78, 176, -40), Q(122, slurryTop - 1, -40), progress * 600, { r: 4, end: 5, body: 30, hose: Q(20, 110, -90) }),
      many('chips', 'ceramic', GRAIN, f.phase === 'machining' ? carried(k, [Q(cx + 10, f.floor - 2, nearZ(k)), Q(cx + tw / 2 + gd / 2, f.floor - 2, nearZ(k)), Q(cx + tw / 2 + gd / 2, top - 2, nearZ(k)), Q(cx + tw / 2 + 50, top - 4, nearZ(k))], progress * 300, 16, 1.4, { seed: 5, spread: 1.2 }) : []),
    ],
    vectors: f.phase === 'machining' ? [{ from: k.at(cx + 70, hornTop - 72), to: k.at(cx + 70, hornTop - 34), kind: 'force', label: 'static feed force' }] : [],
    labels: [
      { at: k.at(cx - 46, hornTop - 24), text: 'Transducer, 20 kHz', tone: 'part' },
      { at: k.at(cx + hw(0.45), lerp(hornTop, tipY, 0.45)), text: 'Horn (concentrator)', tone: 'part' },
      { at: k.at(cx + tw / 2 - 6, f.face - 14), text: 'Tool (form of the cavity)', tone: 'part' },
      { at: k.at(340, slurryTop, -20), text: 'Abrasive slurry', tone: 'part' },
      { at: k.at(90, bot - 24), text: 'Brittle workpiece', tone: 'part' },
      { at: k.at(62, 158, -40), text: 'Slurry feed', tone: 'part' },
    ],
    viewDir: VIEW,
  };
}

// ───────────────────────────── electron beam ─────────────────────────────

function electronBeam(progress: number, o: SolidOptions): Body {
  const f = ebmFrame(progress);
  const [cx, top, thick, d] = [240, 290, 26, 46];
  const k = kit3d(0.25, cx, 206, o.cutaway);
  const hx = (i: number) => 180 + 40 * i;
  const holes = Array.from({ length: EBM.holes }, (_, i) => ({ x: hx(i), u: i < f.hole ? 1 : i === f.hole && f.phase !== 'evacuate' ? f.depth : 0 })).filter((h) => h.u > 0.02);
  const mer = (x: number, u: number) => { const y1 = top + thick * u; const r1 = lerp(3.4, 2.4, u); return { sec: [P(x - 3.4, top), P(x + 3.4, top), P(x + r1, y1), P(x - r1, y1)], turn: [P(0, top), P(3.4, top), P(r1, y1), P(0, y1)], r1 }; };
  const disc = (x: number, r: number) => (k.half ? ring(x, 0, r, 32).filter((q) => q.y <= 1e-9) : ring(x, 0, r, 32));
  const plate = k.block(130, top, 350, top + thick, d, {
    cuts: holes.map((h) => mer(h.x, h.u).sec),
    shells: holes.map((h) => k.wall(k.turn(h.x, mer(h.x, h.u).turn, 32), { y: top }, ...(h.u > 0.999 ? [{ y: top + thick }] : []))),
    open: { top: holes.map((h) => disc(h.x, 3.4)), bottom: holes.filter((h) => h.u > 0.999).map((h) => disc(h.x, 2.4)) },
  });
  const wallR = shell(k);
  const tube = (r0: number, r1: number, y0: number, y1: number) => k.turn(cx, [P(r0, y0), P(r1, y0), P(r1, y1), P(r0, y1)]);
  const tx = hx(f.hole);
  const tgt = top + thick * f.depth;
  return {
    name: 'electron-beam machining in vacuum',
    parts: [
      { id: 'chamber', role: wallR, mesh: tank(k, 40, 440, 216, 364, 120, 10) },
      { id: 'lid', role: wallR, mesh: k.body({ hx: 200, hz: 120 }, [{ y: 206, r: 44 }, { y: 206 }, { y: 216 }, { y: 216, r: 44 }], 'y', cx) },
      { id: 'pump', role: 'frame', mesh: k.rod('x', 440, 486, 13, { y: 310, z: -40 }) },
      { id: 'column', role: wallR, mesh: mergeMeshes([tube(44, 56, 8, 206), tube(0, 56, 0, 8)]) },
      { id: 'cup', role: 'die2', mesh: mergeMeshes([tube(22, 34, 12, 48), tube(8, 34, 48, 54)]) },
      { id: 'cathode', role: 'spark', mesh: pipe(k, [Q(cx - 9, 10, 0), Q(cx, 36, 0), Q(cx + 9, 10, 0)], 1.5) },
      { id: 'anode', role: 'die', mesh: tube(8, 43.5, 66, 74) },
      { id: 'lens', role: 'copper', mesh: tube(16, 43.5, 104, 144) },
      { id: 'coils', role: 'copper', mesh: tube(22, 40, 164, 186) },
      { id: 'table', role: 'die2', mesh: k.box(110, top + thick + 12, 370, 353, d + 12) },
      { id: 'backing', role: 'foam', mesh: k.box(130, top + thick, 350, top + thick + 12, d) },
      { id: 'work', role: 'work', mesh: plate },
      ...(f.on ? [
        { id: 'beam', role: 'ebeam' as const, mesh: mergeMeshes([k.turn(cx, [P(0, 38), P(2.4, 38), P(8, 124), P(2.4, 176), P(0, 176)]), cone(k, Q(cx, 176, k.half ? -0.01 : 0), Q(tx, top, k.half ? -0.01 : 0), 2, 1.3), cone(k, Q(tx, top, 0), Q(tx, tgt + 0.01, 0), 1.3, 1.1)]) },
        many('spot', 'spark', BALL, [{ at: k.at(tx, tgt, k.half ? 0.8 : 0), s: 4.4 * k.u }], 0.65),
        many('vapour', 'spark', STREAK, spray(k, Q(tx, top - 2, 0), Q(0, -1, 0), progress * 60, { n: 36, reach: 34, spread: 1, fall: 24, size: 4, floor: top })),
      ] : []),
    ],
    labels: [
      { at: k.at(cx + 4, 26), text: 'Cathode (W filament)', tone: 'part' },
      { at: k.at(cx + 34, 70), text: 'Anode', tone: 'part' },
      { at: k.at(cx + 34, 124), text: 'Magnetic lens', tone: 'part' },
      { at: k.at(cx + 34, 175), text: 'Deflection coils', tone: 'part' },
      { at: k.at(60, 250, k.half ? -60 : 110), text: 'Vacuum chamber', tone: 'part' },
      { at: k.at(140, top + 12), text: 'Workpiece', tone: 'part' },
      { at: k.at(150, top + thick + 6), text: 'Backing', tone: 'part' },
      { at: k.at(480, 310, -30), text: 'pump', tone: 'part' },
    ],
    viewDir: V(0.34, 0.3, 0.89),
  };
}

// ───────────────────────────── abrasive jet ─────────────────────────────

function abrasiveJet(progress: number, o: SolidOptions): Body {
  const f = traverseFrame(progress);
  const [top, bot, x0, d] = [270, 322, TRAV.x0, 76];
  const s = sod(f.u);
  const exitY = top - lerp(10, 50, f.u);
  const hx = f.x;
  const k = kit3d(0.25, 245, top, o.cutaway);
  const on = f.phase !== 'stop' && progress > 0.001;
  // groove: bell-shaped across, as deep as the 2D section along it
  const depth = (x: number) => {
    if (f.phase === 'pierce' || x < x0 - 14) return 0;
    const q = clamp((x - hx) / ajmWidth(s) + 0.5, 0, 1);
    return ajmDepth(sod(clamp((x - x0) / TRAV.span, 0, 1))) * (1 - q) * clamp((x - x0 + 14) / 14, 0, 1);
  };
  const y = (x: number, z: number) => { const w = ajmWidth(sod(clamp((x - x0) / TRAV.span, 0, 1))) * 0.55; return top + depth(x) * Math.exp(-((z / w) ** 2)); };
  const zb = [-d, -60, -48, -40, -33, -27, -22, -17, -13, -9, -6, -3, 0];
  const zs = k.half ? zb : [...zb, ...zb.slice(0, -1).map((z) => -z).reverse()];
  const xs = [50, 80, 100, ...linspace(106, 400, 60), 440];
  const wj = ajmWidth(s) / 2;
  const zn = k.half ? 1 : 0;
  const tip = Q(hx, exitY, zn);
  const yh = top + depth(hx);
  const hose = rounded([Q(102, 60, -30), Q(Math.max(150, hx - 60), 30, -30), Q(hx, 60, 0), Q(hx, exitY - 58, 0)], 40);
  const stream = [-1, -0.5, 0, 0.5, 1].flatMap((a, i) => carried(k, [Q(hx + a * 2, exitY, zn), Q(hx + a * wj * 0.9, yh - 1, zn)], progress * 1200, 9, 1.5, { seed: 3 + i, spread: 1.2 }));
  return {
    name: 'abrasive-jet machining',
    parts: [
      { id: 'table', role: 'die2', mesh: k.box(40, bot, 450, bot + 14, d + 10) },
      { id: 'work', role: 'ceramic', edges: false, mesh: field(k, xs, zs, y, bot) },
      { id: 'chamber', role: 'glass', mesh: k.plate(quad(40, 36, 102, 92), -60, 0) },
      { id: 'powder', role: 'powder', mesh: k.plate(quad(42, 62, 100, 90), -58, -2) },
      { id: 'vibrator', role: 'rubber', edges: false, mesh: mergeMeshes([0, 1].flatMap((i) => [-12, -48].map((z) => coil(k, 52 + i * 38, 93, 108, 6, 3.5, 1.4, z)))) },
      { id: 'stand', role: 'frame', mesh: k.plate(quad(34, 108 + 1.5 * Math.sin(progress * 260), 108, 116 + 1.5 * Math.sin(progress * 260)), -66, 6) },
      { id: 'air', role: 'frame', mesh: k.rod('x', 6, 40, 6, { y: 52, z: -30 }) },
      { id: 'hose', role: 'rubber', edges: false, mesh: pipe(k, hose, 5) },
      { id: 'nozzle', role: 'die', mesh: k.turn(hx, [P(3, exitY - 60), P(12, exitY - 60), P(12, exitY - 30), P(6, exitY), P(3, exitY)]) },
      { id: 'hood', role: 'clear', mesh: cone(k, Q(hx + 70, 200, -30), Q(hx + 70, 150, -30), 32, 9) },
      { id: 'duct', role: 'frame', mesh: pipe(k, rounded([Q(hx + 70, 151, -30), Q(hx + 70, 96, -30), Q(hx + 110, 70, -50)], 24), 9) },
      ...(on ? [
        { id: 'jet', role: 'fluid' as const, opacity: 0.22, mesh: k.turn(hx, [P(0, exitY), P(3, exitY), P(wj, yh), P(0, yh)]) },
        many('jet-powder', 'grit', GRAIN, stream),
        many('dust', 'grit', GRAIN, [...spray(k, Q(hx, yh - 2, 0), Q(0.2, -1, 0), progress * 30, { n: 40, reach: 44, spread: 1.3, fall: 20, size: 1.3, width: 6, floor: top }), ...carried(k, [Q(hx + 12, top - 6, -4), Q(hx + 54, top - 34, -20), Q(hx + 70, 190, -30), Q(hx + 70, 140, -30)], progress * 700, 24, 1.3, { seed: 11, spread: 7 })]),
        many('feed', 'grit', GRAIN, carried(k, [Q(tip.x, exitY - 58, zn), Q(tip.x, exitY, zn)], progress * 900, 10, 1.5, { seed: 4, spread: 1.6 })),
      ] : []),
    ],
    vectors: f.phase === 'cut' ? [{ from: k.at(hx - 62, exitY - 14), to: k.at(hx - 24, exitY - 14), kind: 'velocity', label: 'traverse' }] : [],
    labels: [
      { at: k.at(72, 46, 0), text: 'mixing chamber', tone: 'part' },
      { at: k.at(8, 52, -30), text: 'dry air', tone: 'part' },
      { at: k.at(hx - 9, exitY - 36), text: 'Nozzle (WC)', tone: 'part' },
      ...(top - exitY > 20 ? [{ at: k.at(hx + wj * 0.5, (exitY + top) / 2), text: 'SOD', tone: 'dim' as const }] : []),
      { at: k.at(hx + 70, 110, -30), text: 'to dust collector', tone: 'part' },
      { at: k.at(424, bot - 20), text: 'Workpiece', tone: 'part' },
    ],
    viewDir: V(0.26, 0.44, 0.86),
  };
}

// ───────────────────────────── all variants ─────────────────────────────

export function nontradSolid(g: NtValues, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const flat = nontradDrawing(g, p);
  const { name, ...body } = ((): Body => {
    switch (g.mode) {
      case 'ecm': return sinking(g, p, o, true);
      case 'wire_edm': return travellingWire(p, o);
      case 'ecg': return electroGrinding(p);
      case 'cm': return chemical(g, p, o);
      case 'wjm': return jetCutting(g, p, o, false);
      case 'awjm': return jetCutting(g, p, o, true);
      case 'usm': return ultrasonic(p, o);
      case 'lbm': return laser(p, o);
      case 'ebm': return electronBeam(p, o);
      case 'ajm': return abrasiveJet(p, o);
      default: return sinking(g, p, o, false);
    }
  })();
  return {
    ...body,
    vectors: (body.vectors ?? []) as SolidVector[],
    labels: (body.labels ?? []) as SolidLabel[],
    hud: flat.hud,
    stages: flat.stages,
    view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`,
    scale: flat.scale,
  };
}
