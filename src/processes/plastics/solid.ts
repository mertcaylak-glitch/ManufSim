/**
 * 3D scenes of the polymer processes. Places and motion are the frames of frames.ts and scene.ts, the same as in the 2D
 * drawings (sheet px); the section plane of the drawing is z = 0 and "cutaway" shows what lies behind it.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { band, kit3d, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, Q, STREAK, auger, carried, heaterBands3d, hopper3d, many, ovalDepth, ovalTube, pellets, pipe, planPrism, ringZ, screwRoot, splitMould, spoke, strip3d, tank, type Px } from '../../core/parts3d';
import { mergeMeshes, type SolidLabel, type SolidOptions, type SolidPart, type SolidScene, type SolidVector, type Vec3 } from '../../core/solid3d';
import { P, TAU, mod } from '../../core/tech';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { plasticsDrawing } from './draw';
import { blowPart, blowSetup, compLoad, compSetup, compositeFrame, extruderFrame, filmFrame, injectionFrame, shearFrame, smooth, thermoSetup } from './frames';
import { trayFill } from './scene';

type Body = Pick<SolidScene, 'parts' | 'viewDir' | 'uncut' | 'clipBox'> & { vectors?: SolidVector[]; labels: SolidLabel[]; name: string };

const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const quad = (x0: number, y0: number, x1: number, y1: number): Pt[] => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
const label = (at: Vec3, text: string, tone: SolidLabel['tone'] = 'part'): SolidLabel => ({ at, text, tone });
/** Bores and heating rods that end in the section plane; only seen when it is cut. */
const ends = (k: Kit, id: string, role: SolidPart['role'], pts: readonly Pt[], r: number, d: number, opacity?: number): SolidPart[] =>
  k.half ? [{ id, role, ...(opacity ? { opacity } : {}), mesh: mergeMeshes(pts.map((q) => k.rod('z', -d, 0.7, r, { x: q.x, y: q.y }))) }] : [];
/** Polymer that turns from melt into a solid: 0 = melt, 1 = solid. */
const cooling = (u: number): Pick<SolidPart, 'role' | 'tint'> => (u >= 0.999 ? { role: 'work' } : u <= 0.001 ? { role: 'polymelt' } : { role: 'polymelt', tint: ['work', u] });

// ───────────────────────────── injection moulding ─────────────────────────────

function injection(v: Values, m: Material, p: number, o: SolidOptions): Body {
  const f = injectionFrame(v, m, p);
  const { hc, w, d, y0, xPl, xFix, xNoz, xb0, xDrive, R, open, xm, xMP, xWin, winW, coreFace, yPins, ejPush, fall, partDx, shot, skin, solidAll, turns, recover, hM, top, bot, F, fInj, uCool, tl, t } = f;
  const k = kit3d(0.5, xPl, y0, o.cutaway);
  const tip = f.xTipAdj;
  const zb = hc + 42;
  const zs = k.half ? [-zb] : [-zb, zb];
  const bedY = y0 + hc + 54;
  const S = xPl + d;
  const lab: SolidLabel[] = [];
  const parts: SolidPart[] = [];
  // machine bed: two beams with room between them, where the parts fall into a bin
  parts.push(
    { id: 'bed', role: 'frame', mesh: mergeMeshes([...(k.half ? [[-zb - 16, -zb + 10]] : [[-zb - 16, -zb + 10], [zb - 10, zb + 16]]).map(([a, b]) => k.plate(quad(8, bedY, 752, bedY + 16), a, b)), k.box(8, bedY, 60, bedY + 16, zb), k.box(xFix, bedY, 752, bedY + 16, zb)]) },
    { id: 'bin', role: k.half ? 'die2' : 'glass', mesh: tank(k, xPl - 74, S + 50, bedY + 60, y0 + 170 + hc + 8, hc + 14, 5) },
    { id: 'tie-bars', role: 'ram', mesh: mergeMeshes(zs.flatMap((z) => [-1, 1].map((s) => k.rod('x', 14, xFix + 30, 5, { y: y0 + s * (hc + 42), z })))) },
    { id: 'platens', role: 'frame', mesh: mergeMeshes([
      k.box(14, y0 - hc - 54, 30, bedY, hc + 54),
      k.box(xMP, y0 - hc - 54, xMP + 20, bedY - 2, hc + 54),
      k.body({ hx: hc + 54, hz: hc + 54 }, [{ y: xFix, r: R + 8 }, { y: xFix + 18, r: R + 8 }, { y: xFix + 18 }, { y: xFix }], 'x', y0),
    ]) },
    { id: 'clamp', role: 'ram', mesh: mergeMeshes([k.turnX(y0, [P(30, 0), P(74, 0), P(74, 30), P(30, 30)]), k.turnX(y0, [P(74, 0), P(xMP, 0), P(xMP, 10), P(74, 10)])]) },
  );
  // moving half with core and ejector, fixed half with cavity and sprue
  const win = quad(xWin, y0 - hc + 8, xWin + winW, y0 + hc - 8);
  parts.push(
    { id: 'mould-moving', role: 'die', mesh: mergeMeshes([
      k.block(xMP + 20, top, xPl + xm, bot, hM, { cuts: [win], shells: [k.wall(k.box(win[0].x, win[0].y, win[2].x, win[2].y, hc - 8))] }),
      k.turnX(y0, [P(xPl + xm, 0), P(coreFace, 0), P(coreFace, hc - w), P(xPl + xm, hc - w)]),
    ]) },
    { id: 'ejector', role: 'ram', mesh: mergeMeshes([k.box(xWin + ejPush, y0 - hc + 10, xWin + 10 + ejPush, y0 + hc - 10, hc - 10), ...yPins.map((y) => k.rod('x', xWin + 10 + ejPush, coreFace + ejPush, 2.6, { y, z: 0 }))]) },
    { id: 'mould-fixed', role: 'die2', mesh: k.body({ hx: hM, hz: hM }, [{ y: xPl, r: hc }, { y: S, r: hc }, { y: S, r: 3.6 }, { y: xFix, r: 2.6 }, { y: xFix }, { y: xPl }], 'x', y0) },
    ...ends(k, 'cooling', 'fluid', [...[y0 - hc - 14, y0 + hc + 14].flatMap((y) => [P(xPl + xm - 22, y), P(S + 14, y)]), P(S + 14, y0 - hc * 0.5), P(S + 14, y0 + hc * 0.5)], 4.4, hM - 4, 0.9),
  );
  // the shot: the melt front is round and runs through the disc, then along the rim
  const yP = y0 + fall;
  const X = (x: number) => x + partDx;
  const turnP = (pts: Pt[]) => k.turnX(yP, pts.map((q) => P(X(q.x), q.y)));
  if (shot > 0) {
    if (shot < 1) {
      const fr = trayFill(t, shot);
      const h = w / 2;
      const cap = 0.107 * w; // a round front of the same volume stands a little further
      const disc = fr.l > 0 ? [P(S - w, 0), P(S, 0), P(S, hc), P(S - w, hc)] : fr.r + cap > w ? [P(S - w, 0), P(S, 0), ...arcPts(S - h, fr.r + cap - h, h, 0, Math.PI, 12)] : [P(S - w, 0), P(S, 0), P(S, fr.r), P(S - w, fr.r)];
      const rim = fr.l > h ? [P(S - w, hc - w), P(S - w, hc), ...arcPts(S - w - fr.l - cap + h, hc - h, h, Math.PI / 2, 1.5 * Math.PI, 12)] : fr.l > 0.1 ? quad(S - w - fr.l, hc - w, S - w, hc) : [];
      parts.push({ id: 'melt', role: 'polymelt', edges: false, mesh: mergeMeshes([turnP(disc), ...(rim.length ? [turnP(rim)] : [])]) });
    } else {
      const i = solidAll ? h2(w) : w * skin;
      if (i > 0.05) parts.push({ id: 'part', role: 'work', mesh: i >= w / 2 - 0.02
        ? turnP([P(S, 0), P(S, hc), P(xPl, hc), P(xPl, hc - w), P(S - w, hc - w), P(S - w, 0)])
        : mergeMeshes([turnP([P(S, 0), P(S, hc), P(xPl, hc), P(xPl, hc - i), P(S - i, hc - i), P(S - i, 0)]), turnP([P(S - w + i, 0), P(S - w + i, hc - w + i), P(xPl, hc - w + i), P(xPl, hc - w), P(S - w, hc - w), P(S - w, 0)])]) });
      if (i < w / 2 - 0.02) parts.push({ id: 'melt', role: 'polymelt', edges: false, mesh: turnP([P(S - i, 0), P(S - i, hc - i), P(xPl, hc - i), P(xPl, hc - w + i), P(S - w + i, hc - w + i), P(S - w + i, 0)]) });
    }
    parts.push({ id: 'sprue', ...cooling(solidAll || (shot >= 1 && skin > 0.15) ? 1 : 0), edges: false, mesh: turnP([P(S, 0), P(xFix + 12, 0), P(xFix + 12, 2.4), P(S, 3.6)]) });
  }
  // injection unit
  const [y1, rb] = [y0 - R - 12, R + 12];
  const throat = [604, 636];
  parts.push(
    { id: 'barrel', role: 'die', mesh: mergeMeshes([
      k.turnX(y0, [P(xNoz, 2.4), P(xNoz, 8), P(xb0, rb), P(throat[0], rb), P(throat[0], R), P(xb0, R)]),
      k.turnX(y0, [P(throat[1], R), P(throat[1], rb), P(xDrive, rb), P(xDrive, R)]),
      throatRing(k, y0, R, rb, throat[0], throat[1], 14),
    ]) },
    { id: 'shot-melt', role: 'polymelt', edges: false, mesh: mergeMeshes([k.turnX(y0, [P(xNoz, 0), P(xNoz, 2.3), P(xb0, R - 0.4), P(tip + 1, R - 0.4), P(tip + 1, 0)]), k.turnX(y0, [P(tip + 1, 0), P(tip + 1, R - 0.4), P(xb0 + 214, R - 0.4), P(xb0 + 214, 0)])]) },
    many('pellets', 'work', BALL, pellets(k, xb0 + 206, xDrive, y0, R, R * 0.5, -turns * 9 - (tip - f.xTipFwd) * 0.3, 150, 2.3, 3)),
    { id: 'screw', role: 'tool', edges: false, mesh: mergeMeshes([
      auger(k, tip + 10, xDrive + 2, y0, R - 0.8, turns, { pitch: 2 * R, root: screwRoot(tip, tip + (xDrive - f.xTipFwd) + 2, R * 0.5, R * 0.78, -1), dir: -1 }),
      k.rod('x', tip, tip + 11, R * 0.5, { y: y0 }),
      coneX(k, y0, tip - R * 0.7, tip, 1.2, R * 0.72),
      k.rod('x', tip + 3, tip + 9, R - 1.2, { y: y0 }),
    ]) },
    { id: 'heaters', role: 'copper', mesh: heaterBands3d(k, xb0 + 10, 600, y0, rb, 5, 5) },
    ...hopper3d(k, 'hopper', 620, y1, 56, 50, turns * 0.08 + p * 0.3),
    { id: 'drive', role: 'frame', mesh: k.box(xDrive, y0 - 40, xDrive + 82, y0 + 40, 40) },
    { id: 'carriage', role: 'die2', mesh: mergeMeshes([460, 690].map((x) => k.box(x, y0 + (x > 600 ? 40 : rb), x + 26, bedY, 20))) },
  );
  const vectors: SolidVector[] = [];
  if (shot > 0 && p < tl.end('cool')) vectors.push({ from: k.at(-34, y0), to: k.at(10, y0), kind: 'force', label: `F = ${fmtScaled(scaleForce(F), 3)}` });
  if (fInj > 0 && fInj < 1) vectors.push({ from: k.at(xDrive + 74, y0 + 58, 20), to: k.at(xDrive + 14, y0 + 58, 20), kind: 'force', label: 'Inject' });
  if (uCool > 0 && recover < 1) vectors.push({ from: k.at(xDrive - 84, y0 + rb + 18, 0), to: k.at(xDrive - 44, y0 + rb + 18, 0), kind: 'velocity', label: 'turns, retracts' });
  lab.push(
    label(k.at(S + 20, top + 6), 'Cavity (fixed half)'),
    label(k.at(xPl + xm - 24, top + 8), 'Core (moving half)'),
    label(k.at(xWin + 5 + ejPush, y0 + hc - 16), 'Ejector'),
    label(k.at(xb0 + 150, y0 - rb - 4), 'Heater bands'),
    label(k.at(Math.min(tip + 60, 560), y0 + R * 0.6, k.half ? R * 0.5 : R + 12), 'Reciprocating screw'),
  );
  if (open > 2 || shot >= 1) lab.push(label(k.at(X(S - w / 2), yP - hc * 0.5), 'Moulded part'));
  return { name: 'injection moulding machine', parts, vectors, labels: lab, viewDir: V(0.2, 0.36, 0.91) };
}
const h2 = (w: number) => w / 2;
/** Barrel section below a feed opening: the ring is open at the top over the half width g. */
export function throatRing(k: Kit, yc: number, ri: number, ro: number, x0: number, x1: number, g: number): SolidPart['mesh'] {
  const a = Math.asin(clamp(g / ro, 0, 1));
  const b = Math.asin(clamp(g / ri, 0, 0.98));
  const at = (r: number, q: number) => P(-r * Math.sin(q), yc - r * Math.cos(q));
  return k.slab([...linspace(a, Math.PI, 24).map((q) => at(ro, q)), ...linspace(Math.PI, b, 24).map((q) => at(ri, q))], x0, x1);
}
/** Cone on a horizontal axis, never halved. */
const coneX = (k: Kit, yc: number, x0: number, x1: number, r0: number, r1: number) => { const whole = kit3d(k.u, 0, 0, false); return shift(whole.turnX(0, [P(x0, 0), P(x0, r0), P(x1, r1), P(x1, 0)], 36), k.X(0), k.Y(yc)); };
function shift(m: SolidPart['mesh'], dx: number, dy: number): SolidPart['mesh'] {
  const positions = m.positions.slice();
  for (let i = 0; i < positions.length; i += 3) { positions[i] += dx; positions[i + 1] += dy; }
  return { ...m, positions };
}

// ───────────────────────────── extrusion blow moulding ─────────────────────────────

function blowMoulding(v: Values, m: Material, p: number, o: SolidOptions): Body {
  const s = blowSetup(v, m, p);
  const { cx, yT, yDie, Rp, Rb, wp, H, gap, uExt, uClose, uBlow, uCool, uOpen, cav, yPocket, pb } = s;
  const k = kit3d(1 / s.k, cx, yT + H, o.cutaway);
  const D = Rb + 30;
  const flat = (Math.PI / 2) * Rp;
  const solid = uOpen > 0 ? 1 : uCool * 0.95;
  const mat = cooling(solid);
  const parts: SolidPart[] = [];
  const profile = [...cav.map((q) => P(q.x, yT + q.y)), P(0.01, yT + H)];
  for (const sg of [-1, 1] as const) {
    const n = sg < 0 ? 'left' : 'right';
    parts.push({ id: `mould-${n}`, role: sg < 0 ? 'die' : 'die2', mesh: splitMould(k, cx + sg * gap, sg, Rb + 46, yT, yT + H + 42, D, profile, { y0: yT + yPocket, y1: yT + H + 30, w: wp + 3, d: flat + 5 }) });
    parts.push(...ends(k, `cooling-${n}`, 'fluid', [40, 90, 140].map((y) => P(cx + sg * (gap + Rb + 22), yT + y)), 4.4, D - 4, 0.9));
    // clamp rods
    parts.push({ id: `clamp-${n}`, role: 'ram', mesh: k.turnX(yT + 100, [P(cx + sg * (gap + Rb + 46), 0), P(cx + sg * (gap + Rb + 46), 13), P(cx + sg * (gap + Rb + 76), 13), P(cx + sg * (gap + Rb + 76), 0)]) });
  }
  parts.push(
    { id: 'die-head', role: 'die', mesh: k.body({ hx: Rp + 40, hz: Rp + 40 }, [{ y: 4, r: Rp }, { y: 4 }, { y: yDie }, { y: yDie, r: Rp }], 'y', cx) },
    { id: 'mandrel', role: 'tool', mesh: k.turn(cx, [P(3, 0), P(Rp - wp, 0), P(Rp - wp, yDie), P(3, yDie)]) },
    { id: 'head-melt', role: 'polymelt', edges: false, mesh: k.turn(cx, [P(Rp - wp + 0.2, 4.5), P(Rp - 0.2, 4.5), P(Rp - 0.2, yDie - 0.2), P(Rp - wp + 0.2, yDie - 0.2)]) },
    { id: 'feed', role: 'die2', mesh: k.turnX(24, [P(cx + Rp + 40, 0), P(cx + Rp + 40, 12), P(cx + Rp + 74, 12), P(cx + Rp + 74, 0)]) },
  );
  if (uClose <= 0) {
    const yF = yDie + uExt * (yT + H + 30 - yDie);
    if (yF - yDie > 0.5) parts.push({ id: 'parison', ...mat, conserving: false, edges: false, mesh: k.turn(cx, [P(Rp - wp, yDie), P(Rp, yDie), P(Rp, yF - 2), P(Rp - 1.6, yF), P(Rp - wp + 1.6, yF), P(Rp - wp, yF - 2)]) });
  } else {
    const b = blowPart(s);
    const [lo, li] = [b.outer[b.outer.length - 1], b.inner[b.inner.length - 1]];
    parts.push(
      { id: 'parison', ...mat, edges: false, mesh: k.turn(cx, [...b.outer.map((q) => P(q.x, yT + q.y)), P(0, yT + lo.y), P(0, yT + Math.min(li.y, lo.y - 0.5)), ...[...b.inner].reverse().map((q) => P(q.x, yT + q.y))]) },
      { id: 'moil', ...mat, edges: false, mesh: k.turn(cx, [P(Rp - wp, yDie), P(Rp, yDie), P(Rp, yT), P(Rp - wp, yT)]) },
      { id: 'flash', ...mat, mesh: planPrism(k, linspace(0, TAU, 41).slice(0, -1).map((a) => ({ x: cx + b.tailW * Math.cos(a), z: lerp(Rp, flat, b.c) * Math.sin(a) })), yT + H, yT + H + 30) },
    );
  }
  if (uBlow > 0 && uCool < 1) {
    const zn = k.half ? -2 : 0;
    parts.push(many('air', 'fiber', STREAK, [
      ...carried(k, [Q(cx, 2, zn), Q(cx, yT + 40, zn), Q(cx, yT + H * 0.6, zn)], p * 900, 18, 5, { seed: 1, spread: 1.6 }),
      ...[-1, 1].flatMap((sg) => carried(k, [Q(cx, yT + 30, zn), Q(cx + sg * 10, yT + H * 0.45, zn - 6), Q(cx + sg * Math.max(10, (blowPart(s).inner[40].x - 8)), yT + H * 0.55, zn - 8)], p * 700, 9, 4.4, { seed: 5 + sg, spread: 6 })),
    ], 0.9));
  }
  const vectors: SolidVector[] = [];
  if (uClose > 0 && uOpen <= 0) for (const sg of [-1, 1]) vectors.push({ from: k.at(cx + sg * (Rb + gap + 122), yT + 100), to: k.at(cx + sg * (Rb + gap + 82), yT + 100), kind: 'force', label: sg < 0 ? 'Clamp force' : undefined });
  const labels = [
    label(k.at(cx - Rp - 30, 24, k.half ? 0 : Rp + 40), 'Die head'),
    label(k.at(cx - gap - Rb - 34, yT + 60, k.half ? 0 : D), 'Mould half'),
    ...(uClose > 0.6 ? [label(k.at(cx, yT + H + 20, k.half ? 0 : flat), 'Pinch-off, flash')] : []),
    ...(uClose <= 0 && uExt > 0.15 ? [label(k.at(cx + Rp, yDie + uExt * 110), 'Parison')] : []),
    ...(uBlow > 0 && uOpen === 0 ? [label(k.at(cx, yT + 50), `Air, p = ${fmt(pb, 3)} MPa`, 'dim')] : []),
    ...(uOpen > 0.4 ? [label(k.at(cx + Rb, yT + 110), 'Bottle')] : []),
  ];
  return { name: 'extrusion blow moulding of a bottle', parts, vectors, labels, viewDir: V(0.34, 0.3, 0.89) };
}

// ───────────────────────────── vacuum thermoforming ─────────────────────────────

function thermoforming(v: Values, m: Material, p: number, o: SolidOptions): Body {
  const s = thermoSetup(v, m, p);
  const { a, k: kk, t0, f, cx, y0, H, lower, upper, fl, dp } = s;
  const k = kit3d(1 / kk, cx, y0 + H, o.cutaway);
  const d = 150;
  const yB = y0 + H + 20;
  const zf = k.half ? 0 : d;
  const hx = f.heaterOff * (2 * a + 180);
  const hy = y0 - t0 - 62;
  const holes = [-1, 1].flatMap((sg) => [P(a - 3, 0), P(a * 0.5, 0), P(0, 0)].filter((_, i) => sg > 0 || i < 2).map((q) => cx + sg * q.x));
  const zRows = linspace(-d + 14, -6, 5);
  const trough = [P(cx - a - 60, y0), P(cx - a, y0), P(cx - a, y0 + H), P(cx + a, y0 + H), P(cx + a, y0), P(cx + a + 60, y0), P(cx + a + 60, yB), P(cx - a - 60, yB)];
  // the upper side has one more point at either bend
  const under = upper.length > lower.length ? [lower[0], lower[1], ...lower.slice(1, -1), lower[lower.length - 2], lower[lower.length - 1]] : lower;
  const parts: SolidPart[] = [
    { id: 'mould', role: 'die', mesh: k.prism(trough, d) },
    { id: 'vacuum-holes', role: 'rubber', edges: false, mesh: mergeMeshes(holes.flatMap((x) => [...(k.half ? [k.plate(quad(x - 1.5, y0 + H - 0.2, x + 1.5, yB), -3, 0.4)] : []), ...zRows.flatMap((z) => (k.half ? [z] : [z, -z])).map((z) => k.rod('y', y0 + H - 0.35, y0 + H + 3, 1.8, { x, z }))])) },
    { id: 'vacuum-box', role: 'frame', mesh: k.block(cx - a - 60, yB, cx + a + 60, yB + 26, d, { cuts: [quad(cx - a - 50, yB, cx + a + 50, yB + 18)], shells: [k.wall(k.box(cx - a - 50, yB, cx + a + 50, yB + 18, d - 10))] }) },
    { id: 'pump-line', role: 'ram', mesh: k.rod('x', cx + a + 60, cx + a + 104, 6, { y: yB + 10, z: -d * 0.4 }) },
    { id: 'sheet', ...cooling(1 - f.heat), mesh: band(k, under, upper, -d, zf) },
    { id: 'clamp', role: 'die2', mesh: mergeMeshes([-1, 1].map((sg) => { const x = cx + sg * (a + 8); return k.box(Math.min(x, x + sg * (fl - 8)), y0 - t0 - 14, Math.max(x, x + sg * (fl - 8)), y0 - t0, d); })) },
    { id: 'heater', role: 'frame', mesh: k.plate(quad(cx - a - 30 + hx, hy - 16, cx + a + 30 + hx, hy), -d, zf) },
    { id: 'elements', role: f.phase === 'heat' ? 'hot' : 'copper', edges: false, mesh: mergeMeshes(Array.from({ length: Math.floor((2 * a + 36) / 22) + 1 }, (_, i) => k.rod('z', -d + 6, zf - (k.half ? 0.5 : 6), 3.4, { x: cx - a - 18 + i * 22 + hx, y: hy + 3 }))) },
  ];
  if (f.vacuum) parts.push(many('air', 'fiber', STREAK, [
    ...holes.flatMap((x, i) => zRows.filter((_, j) => (i + j) % 2 === 0).flatMap((z, j) => carried(k, [Q(x, y0 + H + 1, z), Q(x, yB + 9, z), Q(cx + a + 40, yB + 9, z)], p * 420, 4, 4, { seed: 9 * i + j, spread: 1 }))),
    ...carried(k, [Q(cx + a + 104, yB + 10, -d * 0.4), Q(cx + a + 138, yB + 10, -d * 0.4)], p * 500, 9, 5, { seed: 4, spread: 4 }),
  ], 0.9));
  const vectors: SolidVector[] = [];
  if (f.vacuum && f.draw < 1) {
    const free = f.t.map((q, i) => (Math.abs(q - f.tFree) < 1e-9 ? i : -1)).filter((i) => i >= 0);
    if (free.length > 4) for (const i of [free[Math.round(free.length * 0.3)], free[Math.round(free.length * 0.75)]]) for (const sg of [-1, 1]) {
      const q = f.upper[i];
      vectors.push({ from: k.at(cx + sg * q.x, y0 + q.y - 34, -d / 2), to: k.at(cx + sg * q.x, y0 + q.y - 3, -d / 2), kind: 'force' });
    }
  }
  const thin = f.t.indexOf(Math.min(...f.t));
  const labels = [
    label(k.at(cx - a - fl + 14, y0 - t0 - 14, -20), 'Clamp frame'),
    label(k.at(cx - a - 40, y0 + 40, zf), 'Mould'),
    label(k.at(cx + a + 100, yB + 6, -d * 0.4), `Vacuum, Δp = ${fmt(dp, 3)} MPa`),
    ...(f.heaterOff < 1 ? [label(k.at(cx + a + 14 + hx, hy - 16, -d * 0.5), 'Radiant heater')] : []),
    ...(f.draw >= 1 ? [label(k.at(cx + f.lower[thin].x, y0 + f.lower[thin].y, zf), `t_min = ${fmt((f.t[thin] / t0) * s.s, 3)} mm`, 'dim')] : [label(k.at(cx + a * 0.3, (y0 + f.upper[Math.floor(f.upper.length * 0.3)].y), -d * 0.3), 'Plastic sheet')]),
  ];
  return { name: 'vacuum thermoforming of a tray', parts, vectors, labels, viewDir: V(0.3, 0.42, 0.86), clipBox: { min: V(k.X(cx - a - 90), k.Y(yB + 30), -1e4), max: V(k.X(cx + a + 142), 1e5, 1e5) } };
}

// ───────────────────────────── single-screw extruder ─────────────────────────────

function extruder(v: Values, m: Material, p: number, o: SolidOptions): Body {
  const f = extruderFrame(v, m, p);
  const { y0, R, xb0, xb1, xDie, rd, re, xSw, r0, r1, pitch, turns, pxs, time, zoneX, B } = f;
  const k = kit3d(1 / f.k, xb0, y0, o.cutaway);
  const xE = 780;
  const rb = R + 11;
  const throat = [86, 114];
  const swell = [P(xDie, rd), ...linspace(0, 1, 9).slice(1).map((u) => P(lerp(xDie, xSw, u), lerp(rd, re, 1 - (1 - u) ** 3))), P(xE, re)];
  const marks = pxs > 0 ? Array.from({ length: Math.ceil((xE - xSw) / 22) }, (_, i) => xSw + mod(pxs * time, 22) + i * 22).filter((x) => x < xE - 1.4) : [];
  const parts: SolidPart[] = [
    { id: 'drive', role: 'frame', mesh: k.box(6, y0 - 42, 60, y0 + 42, 42) },
    { id: 'barrel', role: 'die', mesh: mergeMeshes([
      k.turnX(y0, [P(60, R), P(60, rb), P(throat[0], rb), P(throat[0], R)]),
      throatRing(k, y0, R, rb, throat[0], throat[1], 13),
      k.turnX(y0, [P(throat[1], R), P(throat[1], rb), P(xb1, rb), P(xb1, R)]),
    ]) },
    { id: 'melt', role: 'polymelt', edges: false, mesh: k.turnX(y0, [P(zoneX[1] + 24, 0), P(zoneX[1] + 24, R - 0.4), P(xb1, R - 0.4), P(xb1, 0)]) },
    many('pellets', 'work', BALL, pellets(k, xb0, zoneX[1] + 34, y0, R, r0, turns * pitch * 0.42, 190, 2.3, 7)),
    { id: 'screw', role: 'tool', edges: false, mesh: mergeMeshes([auger(k, xb0 + 2, xb1 - 2 - r1 * 0.9, y0, R - 0.8, turns, { pitch, root: screwRoot(xb0 + 2, xb1 - 2, r0, r1) }), coneX(k, y0, xb1 - 2 - r1 * 0.9, xb1 - 2, r1, 2), k.rod('x', 58, xb0 + 3, R * 0.5, { y: y0 })]) },
    { id: 'breaker', role: 'ram', mesh: mergeMeshes([k.turnX(y0, [P(xb1, R), P(xb1 + 7, R), P(xb1 + 7, R + 4), P(xb1, R + 4)]), ...linspace(-R + 5, R - 5, 7).map((h) => { const z = Math.sqrt(Math.max(0, R * R - h * h)); return k.box(xb1, y0 + h - 1.9, xb1 + 7, y0 + h + 1.9, z); })]) },
    { id: 'breaker-melt', role: 'polymelt', edges: false, mesh: k.turnX(y0, [P(xb1 + 0.4, 0), P(xb1 + 0.4, R - 0.5), P(xb1 + 6.6, R - 0.5), P(xb1 + 6.6, 0)]) },
    { id: 'die', role: 'die2', mesh: k.turnX(y0, [P(xb1 + 7, R), P(xb1 + 7, R + 14), P(xDie, R + 14), P(xDie, rd), P(xDie - 30, rd), P(xb1 + 40, R)]) },
    { id: 'die-melt', role: 'polymelt', edges: false, mesh: k.turnX(y0, [P(xb1 + 7, 0), P(xb1 + 7, R - 0.3), P(xb1 + 40, R - 0.3), P(xDie - 30, rd - 0.2), P(xDie, rd - 0.2), P(xDie, 0)]) },
    { id: 'extrudate', role: 'work', mesh: k.turnX(y0, [P(xDie, 0), ...swell, P(xE, 0)]) },
    { id: 'marks', role: 'polymelt', edges: false, mesh: mergeMeshes(marks.map((x) => k.turnX(y0, [P(x, re - 0.6), P(x, re + 0.5), P(x + 1.3, re + 0.5), P(x + 1.3, re - 0.6)], 40))) },
    { id: 'heaters', role: 'copper', mesh: heaterBands3d(k, 150, xb1, y0, rb, 6, 5) },
    ...hopper3d(k, 'hopper', 100, y0 - rb, 60, 46, turns * 0.05),
    { id: 'feet', role: 'frame', mesh: mergeMeshes([k.box(20, y0 + 42, 46, y0 + 78, 34), k.box(330, y0 + rb, 356, y0 + 78, 24), k.box(6, y0 + 78, xDie, y0 + 86, 46)]) },
  ];
  return {
    name: 'single-screw extruder',
    parts,
    vectors: f.e.Q > 0 ? [{ from: k.at(xSw + 26, y0 + re + 20), to: k.at(xSw + 74, y0 + re + 20), kind: 'velocity', label: `${fmt(f.vExt, 3)} mm/s` }] : [],
    labels: [
      label(k.at((zoneX[0] + zoneX[1]) / 2 + 30, y0 + R * 0.5, k.half ? R * 0.6 : rb), 'Feed', 'dim'),
      label(k.at((zoneX[1] + zoneX[2]) / 2, y0 + R * 0.5, k.half ? R * 0.6 : rb), 'Compression', 'dim'),
      label(k.at((zoneX[2] + zoneX[3]) / 2, y0 + R * 0.5, k.half ? R * 0.6 : rb), 'Metering', 'dim'),
      label(k.at(190, y0 - rb - 4), 'Heater bands'),
      label(k.at(xb1 + 3, y0 - R - 3), 'Breaker plate'),
      label(k.at(xDie - 14, y0 - R - 10), `Die Ø ${fmt(f.dieMm, 3)} mm`),
      label(k.at(xE - 30, y0 - re), `Ø ${fmt(f.extMm, 3)} mm, B = ${fmt(B, 3)}`, 'dim'),
    ],
    viewDir: V(0.16, 0.34, 0.93),
  };
}

// ───────────────────────────── blown film ─────────────────────────────

function blownFilm(v: Values, p: number, o: SolidOptions): Body {
  const f = filmFrame(v, p);
  const { cx, yDie, Z, zf, Rd, b, r, tt, zc, nipHalf, yN, yW, cW, rw, ang, tdPx, tau0, period, zE } = f;
  const k = kit3d(1 / f.k, cx, yDie, o.cutaway);
  const wall = (z: number) => Math.min(tt(z), 5);
  const st = (z: number) => { const a = r(z); return { y: yDie - z, a, b: z < zc ? a : ovalDepth(a, b.r(zc)), t: wall(z) }; };
  const wN = st(Z).b; // half width of the lay-flat web
  const zF = k.half ? 0 : wN + 8;
  const zW = k.half ? 0 : wN;
  const frost = 14;
  const at = (z0: number, z1: number, n: number) => ovalTube(k, cx, linspace(z0, z1, n).map(st));
  const rings = Array.from({ length: 9 }, (_, i) => b.at(mod(tau0, period) + i * period)).filter((z) => z > 3 && z < Z - 6);
  const roll = (id: string, c: Pt, rr: number, role: SolidPart['role'], turn: number): SolidPart[] => [
    { id, role, mesh: mergeMeshes([ringZ(k, c, 0, rr, -wN - 8, zF), ringZ(k, c, 0, rr * 0.4, -wN - 24, -wN - 8), ...(k.half ? [] : [ringZ(k, c, 0, rr * 0.4, zF, zF + 16)])]) },
    { id: `${id}-mark`, role: 'insert', edges: false, mesh: spoke(k, c, rr * 0.25, rr * 0.86, turn, Math.max(1.6, rr * 0.12), zF, zF + 0.8) },
  ];
  // wound length over the growing radius: the roll turns without slip
  const c0 = 2 * tt(Z);
  const rollTurn = c0 > 0 ? (TAU / c0) * (rw - 18) : 0;
  const path: Pt[] = [P(cx, yN + 6), P(cx, yW + 8), ...arcPts(cx + 8, yW + 8, 8, Math.PI, 1.5 * Math.PI, 6).slice(1), P(cW.x + rw - 8, yW), ...arcPts(cW.x + rw - 8, yW + 8, 8, -Math.PI / 2, 0, 6).slice(1), P(cW.x + rw, cW.y)];
  const slats = (k.half ? linspace(-wN * 0.92, -4, 6) : linspace(-wN * 0.92, wN * 0.92, 9));
  const pe = k.at(cx - r(zE) - 1, yDie - zE, 2);
  const parts: SolidPart[] = [
    { id: 'die', role: 'die', mesh: mergeMeshes([k.turn(cx, [P(Rd, yDie), P(Rd + 46, yDie), P(Rd + 46, yDie + 26), P(Rd, yDie + 26)]), k.turn(cx, [P(3, yDie), P(Rd - tdPx, yDie), P(Rd - tdPx, yDie + 26), P(3, yDie + 26)])]) },
    { id: 'die-melt', role: 'polymelt', edges: false, mesh: k.turn(cx, [P(Rd - tdPx + 0.1, yDie + 0.3), P(Rd - 0.1, yDie + 0.3), P(Rd - 0.1, yDie + 26), P(Rd - tdPx + 0.1, yDie + 26)]) },
    { id: 'air-ring', role: 'ram', mesh: k.turn(cx, [P(Rd + 8, yDie - 9), P(Rd + 12, yDie - 16), P(Rd + 34, yDie - 16), P(Rd + 34, yDie - 4), P(Rd + 8, yDie - 4)]) },
    { id: 'bubble-melt', role: 'polymelt', opacity: 0.86, edges: false, mesh: at(0, zf - frost, 24) },
    ...[0, 1, 2, 3].map((i): SolidPart => ({ id: `bubble-frost-${i}`, role: 'polymelt', tint: ['work', (i + 0.5) / 4], opacity: lerp(0.84, 0.62, (i + 0.5) / 4), edges: false, mesh: at(zf - frost + (i * frost) / 2, zf - frost + ((i + 1) * frost) / 2, 3) })),
    { id: 'bubble', role: 'work', opacity: 0.56, edges: false, mesh: at(zf + frost, Z, 44) },
    ...rings.map((z, i): SolidPart => ({ id: `ring-${i}`, role: z < zf ? 'mush' : 'die2', edges: false, mesh: ovalTube(k, cx, [{ ...st(z + 0.7), t: 1.4 }, { ...st(z - 0.7), t: 1.4 }].map((q) => ({ ...q, a: q.a + 0.5, b: q.b + 0.5 }))) })),
    { id: 'frost-line', role: 'fiber', edges: false, mesh: ovalTube(k, cx, [zf - 0.9, zf + 0.9].map((z) => ({ y: yDie - z, a: b.r(z) + 1, b: b.r(z) + 1, t: 1.8 }))) },
    { id: 'frame', role: 'die2', edges: false, mesh: mergeMeshes([-1, 1].flatMap((sg) => slats.map((z) => pipe(k, [Q(cx + sg * (b.r(zc) + 9), yDie - zc, z), Q(cx + sg * (nipHalf + 6), yDie - Z + 8, z)], 2, 8)))) },
    ...roll('nip-left', P(cx - nipHalf - 0.6, yN), nipHalf, 'rubber', (-ang * 180) / Math.PI - 90),
    ...roll('nip-right', P(cx + nipHalf + 0.6, yN), nipHalf, 'ram', (ang * 180) / Math.PI - 90),
    { id: 'idlers', role: 'ram', mesh: mergeMeshes([P(cx + 9.6, yW + 9.6), P(cW.x + rw - 9.6, yW + 9.6)].map((q) => ringZ(k, q, 0, 7.8, -wN - 12, zF + (k.half ? 0 : 4)))) },
    { id: 'web', role: 'work', opacity: 0.75, mesh: strip3d(k, path, 1.5, -wN, zW) },
    { id: 'roll', role: 'work', mesh: ringZ(k, cW, 7, rw, -wN, zW) },
    { id: 'roll-core', role: 'die2', mesh: ringZ(k, cW, 0, 7, -wN - 16, zW + (k.half ? 1 : 16)) },
    { id: 'roll-mark', role: 'insert', edges: false, mesh: spoke(k, cW, 9, rw - 1.5, (rollTurn * 180) / Math.PI, 2.2, zW, zW + 0.9) },
    many('cooling-air', 'fiber', STREAK, Array.from({ length: k.half ? 9 : 16 }, (_, i) => { const q = (k.half ? Math.PI : 0) + ((i + 0.5) / (k.half ? 9 : 16)) * (k.half ? Math.PI : TAU); const w = (rr: number, z: number) => Q(cx + rr * Math.cos(q), yDie - z, rr * Math.sin(q)); return carried(k, [w(Rd + 14, 14), w(b.r(40) + 9, 40), w(b.r(zf * 0.8) + 8, zf * 0.8)], p * 700, 5, 5, { seed: i, spread: 1.4 }); }).flat(), 0.75),
    many('element', 'crack', BALL, [{ at: pe, s: 6 * k.u }]),
  ];

  return {
    name: 'blown-film line',
    parts,
    vectors: [{ from: k.at(cx + b.r(zf + 40) + 26, yDie - zf - 20, 0), to: k.at(cx + b.r(zf + 40) + 26, yDie - zf - 62, 0), kind: 'velocity' }],
    labels: [
      label(k.at(cx + b.r(zf), yDie - zf, k.half ? 0 : 0), 'Frost line'),
      label(k.at(cx + Rd + 30, yDie - 10), 'Air ring'),
      label(k.at(cx - nipHalf * 1.6, yN, zF), 'Nip rolls'),
      label(k.at(cx - b.r(zc) * 0.62, yDie - Z + 34, slats[slats.length - 1]), 'Collapsing frame'),
      label(k.at(cW.x + rw * 0.5, cW.y + rw * 0.5, zW), 'Winder'),
      label(pe, 'Film element', 'dim'),
      label(k.at(cx + Rd + 40, yDie + 16), 'Ring die'),
    ],
    viewDir: V(0.42, 0.24, 0.88),
  };
}

// ───────────────────────────── compression moulding ─────────────────────────────

function compression(v: Values, m: Material, p: number, o: SolidOptions): Body {
  const s = compSetup(v, m, p);
  const { f, c, cx, yF, yLand, ej, yBoss, yStep, F, solid } = s;
  const k = kit3d(1 / s.k, cx, yF, o.cutaway);
  const half = c.Rc + 60;
  const heat = [-c.Rc - 34, -c.Rc * 0.55, c.Rc * 0.55, c.Rc + 34];
  const mat = cooling(f.eject > 0 || f.cured ? 1 : solid * 0.9);
  const dy = -ej;
  const y = (h: number) => yF - h + dy;
  const parts: SolidPart[] = [
    { id: 'base', role: 'frame', mesh: k.box(cx - half - 10, yF + 44, cx + half + 10, yF + 58, half + 10) },
    { id: 'cavity', role: 'die', mesh: k.body({ hx: half, hz: half }, [{ y: yLand, r: c.Rc }, { y: yLand }, { y: yF + 44 }, { y: yF + 44, r: 5 }, { y: yF, r: 5 }, { y: yF, r: c.Rc }], 'y', cx) },
    { id: 'ejector', role: 'ram', mesh: k.turn(cx, [P(0, yF - ej), P(4.6, yF - ej), P(4.6, yF - ej + 70), P(0, yF - ej + 70)]) },
    { id: 'punch', role: 'tool', mesh: mergeMeshes([k.box(cx - half, yStep - 70, cx + half, yStep, half), k.turn(cx, [P(0, yStep), P(c.Rb, yStep), P(c.Rb, yBoss), P(0, yBoss)])]) },
    { id: 'ram', role: 'ram', mesh: k.turn(cx, [P(0, yStep - 130), P(50, yStep - 130), P(50, yStep - 70), P(0, yStep - 70)]) },
    { id: 'guides', role: 'ram', mesh: mergeMeshes((k.half ? [-1] : [-1, 1]).flatMap((z) => [-1, 1].map((x) => k.rod('y', yLand - 150, yLand, 7, { x: cx + x * (half - 16), z: z * (half - 16) })))) },
    ...ends(k, 'heaters-low', 'copper', heat.map((x) => P(cx + x, yF + 22)), 4.8, half - 6),
    ...ends(k, 'heaters-up', 'copper', heat.map((x) => P(cx + x, yStep - 30)), 4.8, half - 6),
  ];
  const labels = [
    label(k.at(cx - half + 20, yStep - 50, k.half ? 0 : half), 'Heated punch'),
    label(k.at(cx - half + 20, yF + 10, k.half ? 0 : half), 'Heated cavity'),
    ...(k.half ? [label(k.at(cx + 3, yF + 34), 'Ejector pin')] : []),
  ];
  if (!f.touching) {
    const { lift0, lift, away, dx } = compLoad(s);
    if (f.load > 0) {
      const xc = cx + dx;
      parts.push({ id: 'charge', ...mat, mesh: k.turn(xc, [P(0, yF - lift - f.h0), P(c.r0 - 4, yF - lift - f.h0), P(c.r0, yF - lift - f.h0 + 4), P(c.r0, yF - lift - 4), P(c.r0 - 4, yF - lift), P(0, yF - lift)]) });
      if (f.load > 0.6 && f.punch - c.gb > 60) labels.push(label(k.at(xc + c.r0 * 0.8, yF - lift - f.h0 / 2), 'Charge, 3 % excess'));
      if (f.load < 1) {
        const xa = cx + dx - away * smooth(clamp((f.load - 0.68) / 0.32, 0, 1));
        const ya = yF - f.h0 - lift0;
        parts.push({ id: 'loader', role: 'frame', mesh: k.box(xa - c.r0 - away, ya - 13, xa + c.r0, ya - 5, 20) }, { id: 'grippers', role: 'rubber', mesh: mergeMeshes([-0.6, 0.6].map((q) => k.rod('y', ya - 5, ya, 9, { x: xa + q * c.r0, z: k.half ? -10 : 0 }))) });
      }
    }
  } else {
    const st = f.charge;
    const g = Math.min(f.gap, f.h0);
    const top = st.r < c.Rc ? [P(0, y(g)), ...arcPts(st.r - Math.min(g / 2, st.r), 0, Math.min(g / 2, st.r), Math.PI / 2, -Math.PI / 2, 12).map((q) => P(q.x + 0.107 * g, y(g / 2 + q.y))), P(0, y(0))]
      : [P(0, y(g)), P(c.Rb, y(g)), P(c.Rb, y(st.rim)), P(c.Rc, y(st.rim)), P(c.Rc, y(0)), P(0, y(0))];
    parts.push({ id: 'charge', ...mat, edges: st.r >= c.Rc, mesh: k.turn(cx, top) });
    if (st.flash > 0.3) {
      const yT = y(f.gap + c.hr);
      parts.push({ id: 'flash', ...mat, mesh: k.turn(cx, [P(c.Rc, yT), P(c.Rc + st.flash, yT), P(c.Rc + st.flash, yT + st.tFlash), P(c.Rc, yT + st.tFlash)]) });
      labels.push(label(k.at(cx + c.Rc + st.flash - 1, yT + st.tFlash / 2), 'Flash'));
    }
  }
  const pressing = f.touching && f.phase !== 'open' && f.phase !== 'eject';
  return {
    name: 'compression moulding of a dish',
    parts,
    vectors: pressing ? [{ from: k.at(cx + 74, yStep - 126), to: k.at(cx + 74, yStep - 78), kind: 'force', label: f.charge.full >= 1 ? `F = ${fmtScaled(scaleForce(F), 3)}` : 'F rises as the charge spreads' }] : [],
    labels,
    viewDir: V(0.32, 0.36, 0.88),
    clipBox: { min: V(k.X(cx - half - 110), k.Y(yF + 90), -1e5), max: V(k.X(cx + half + 60), k.Y(-6), 1e5) },
  };
}

// ───────────────────────────── melt between plates ─────────────────────────────

function viscosity(v: Values, m: Material, p: number): Body {
  const f = shearFrame(v, m, p);
  const { x0, x1, yTop, yBot, h, slide, vp, yg } = f;
  const k = kit3d(0.5, (x0 + x1) / 2, yBot, false);
  const d = 90;
  const lines: Px[][] = [];
  // material lines: a line across the gap tilts, x' = x + γ·y, seen on the front and on the ends of the melt
  for (let x = x0 - 220; x <= x1; x += 22) {
    const [a, b] = [Math.max(0, (x0 - x) / Math.max(1e-6, slide)), Math.min(1, (x1 - x) / Math.max(1e-6, slide))];
    if (slide < 1e-3 ? x >= x0 && x <= x1 : a < b) {
      const [ua, ub] = slide < 1e-3 ? [0, 1] : [a, b];
      if (ub - ua > 0.02) lines.push([Q(x + slide * ua, yBot - h * ua, d + 0.4), Q(x + slide * ub, yBot - h * ub, d + 0.4)]);
    }
  }
  const layers = linspace(0, 1, 6).slice(1, -1).map((u) => [Q(x0, yBot - u * h, d + 0.3), Q(x1, yBot - u * h, d + 0.3), Q(x1 + 0.3, yBot - u * h, -d)]);
  const flowing = [0.15, 0.4, 0.65, 0.9].flatMap((u, i) => Array.from({ length: 9 }, (_, j) => { const L = x1 - x0; const s = mod(((j + 0.5 * (i % 2)) / 9) * L + slide * u, L); return { at: k.at(x0 + s, yBot - u * h, d + 0.8), s: 3.4 * k.u * Math.min(1, s / 12, (L - s) / 12) + 1e-6 }; }));
  return {
    name: 'melt sheared between two plates',
    uncut: true,
    parts: [
      { id: 'fixed-plate', role: 'die', mesh: k.box(x0 - 34, yBot, x1 + 34, yBot + 18, d + 16) },
      { id: 'moving-plate', role: 'tool', mesh: k.box(x0 - 190 + slide, yTop - 16, x1 + 36 + slide, yTop, d + 10) },
      { id: 'plate-marks', role: 'insert', edges: false, mesh: mergeMeshes(Array.from({ length: 9 }, (_, i) => k.plate(quad(x0 - 180 + slide + i * 76, yTop - 15.5, x0 - 177 + slide + i * 76, yTop - 0.5), d + 10, d + 10.8))) },
      { id: 'melt', role: 'polymelt', opacity: 0.9, mesh: k.box(x0, yTop, x1, yBot, d) },
      { id: 'lines', role: 'mush', edges: false, mesh: mergeMeshes(lines.map((q) => pipe(k, q, 0.9, 6))) },
      { id: 'layers', role: 'resin', edges: false, mesh: mergeMeshes(layers.map((q) => pipe(k, q, 0.6, 6))) },
      many('tracers', 'fiber', BALL, flowing),
    ],
    vectors: [
      { from: k.at(x1 + 60 + slide, yTop - 8), to: k.at(x1 + 120 + slide, yTop - 8), kind: 'velocity', label: `v = ${fmt(vp, 3)} mm/s` },
      ...[0.25, 0.5, 0.75].map((u): SolidVector => ({ from: k.at(x0 + 180, yBot - u * h, d + 3), to: k.at(x0 + 180 + 96 * u, yBot - u * h, d + 3), kind: 'velocity' })),
    ],
    labels: [
      label(k.at(x0 - 20, yBot + 12, d + 16), 'Fixed plate'),
      label(k.at(x0 + 60 + slide, yTop - 16, 0), 'Moving plate'),
      label(k.at(x1 - 40, yBot - h * 0.3, d), `Melt, ${m.name}`),
      label(k.at(x0, (yTop + yBot) / 2, d), `y = ${fmt(yg, 3)} mm`, 'dim'),
      label(k.at(x0 + 180 + 72, yBot - 0.75 * h, d + 3), 'u(y) = v·y/h', 'dim'),
    ],
    viewDir: V(0.3, 0.3, 0.9),
    clipBox: { min: V(k.X(x0 - 200), -1e4, -1e4), max: V(k.X(x1 + 230), 1e4, 1e4) },
  };
}

// ───────────────────────────── composite, rule of mixtures ─────────────────────────────

function composite(v: Values, m: Material, p: number): Body {
  const { Vf, Ef, Em, sig, eL, eT, X } = compositeFrame(v, m, p);
  const k = kit3d(0.5, 400, 110, false);
  // hexagonal cells at the true fibre content, so that every fibre lies wholly in the block
  const a = 24;
  const rF = a * Math.sqrt(Vf / Math.PI);
  const n = 4;
  const S = n * a;
  const fits = rF < a / 2 - 0.2;
  const rr = fits ? rF : a / 2 - 0.2;
  const cells = Array.from({ length: n }, (_, i) => -S / 2 + (i + 0.5) * a);
  const [yL, L0] = [110, 9 * a];
  const [xa, xb] = [110, 480];
  const Lx = L0 * (1 + X * eL);
  // across the fibres: every cell stretches by its share of matrix and fibre at the same stress
  const cell = a * ((1 - Vf) * (1 + X * (sig / (Em * 1000))) + Vf * (1 + X * (sig / (Ef * 1000))));
  const Lt = 9 * cell;
  const zc = -40;
  const grip = (id: string, x0: number, x1: number): SolidPart => ({ id, role: 'ram', mesh: mergeMeshes([k.plate(quad(x0, yL - S / 2 - 10, x1, yL + S / 2 + 10), zc - S / 2 - 10, zc + S / 2 + 10)]) });
  const block = (x0: number, x1: number) => k.plate(quad(x0, yL - S / 2, x1, yL + S / 2), zc - S / 2, zc + S / 2);
  const rodX = (y: number, z: number) => k.rod('x', xa + 0.2, xa + Lx - 0.2, rr, { y: yL + y, z: zc + z });
  const arrow = (x: number, d: 1 | -1): SolidVector => ({ from: k.at(x, yL, zc), to: k.at(x + d * 44, yL, zc), kind: 'force' });
  return {
    name: 'lamina loaded along and across the fibres',
    uncut: true,
    parts: [
      { id: 'matrix-along', role: 'clear', opacity: 0.42, mesh: block(xa, xa + Lx) },
      { id: 'fibres-along', role: 'fiber', mesh: mergeMeshes(cells.flatMap((y) => cells.map((z) => rodX(y, z)))) },
      grip('grip-1', xa - 26, xa), grip('grip-2', xa + Lx, xa + Lx + 26),
      { id: 'matrix-across', role: 'clear', opacity: 0.42, mesh: block(xb, xb + Lt) },
      { id: 'fibres-across', role: 'fiber', mesh: mergeMeshes(Array.from({ length: 9 }, (_, i) => xb + (i + 0.5) * cell).flatMap((x) => cells.map((y) => k.rod('z', zc - S / 2 + 0.2, zc + S / 2 + 0.6, rr, { x, y: yL + y })))) },
      grip('grip-3', xb - 26, xb), grip('grip-4', xb + Lt, xb + Lt + 26),
    ],
    vectors: sig > 0 ? [arrow(xa - 30, -1), arrow(xa + Lx + 30, 1), arrow(xb - 30, -1), arrow(xb + Lt + 30, 1)] : [],
    labels: [
      label(k.at(xa + Lx * 0.4, yL - S / 2, zc), `Load along the fibres: ε = ${fmt(eL * 100, 3)} %`, 'dim'),
      label(k.at(xb + Lt * 0.6, yL - S / 2, zc), `Load across the fibres: ε = ${fmt(eT * 100, 3)} %`, 'dim'),
      label(k.at(xb + 1.5 * cell, yL + S / 2 - a / 2, zc + S / 2), 'Fibre'),
      label(k.at(xb + 3 * cell, yL + S / 2 - 1, zc + S / 2), 'Matrix'),
    ],
    viewDir: V(0.26, 0.32, 0.91),
    clipBox: { min: V(k.X(xa - 80), -1e4, -1e4), max: V(k.X(xb + 9 * a * 1.2 + 90), 1e4, 1e4) },
  };
}

// ───────────────────────────── all variants ─────────────────────────────

export function plasticsSolid(v: Values, m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const flat = plasticsDrawing(v, m, p);
  const { name, ...body } = ((): Body => {
    switch (str(v, 'mode')) {
      case 'injection': return injection(v, m, p, o);
      case 'blow_molding': return blowMoulding(v, m, p, o);
      case 'thermoforming': return thermoforming(v, m, p, o);
      case 'extrusion_poly': return extruder(v, m, p, o);
      case 'blown_film': return blownFilm(v, p, o);
      case 'compression_molding': return compression(v, m, p, o);
      case 'viscosity': return viscosity(v, m, p);
      default: return composite(v, m, p);
    }
  })();
  return { ...body, hud: flat.hud ?? [], stages: flat.stages, view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`, scale: flat.scale };
}

