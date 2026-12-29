/**
 * 3D scenes of the casting processes. Positions, sizes and motions are those of the 2D sheet (layout.ts, scene.ts), so
 * both views always show the same state; the depth comes from the shape of the part. The moulds are symmetric about the
 * section plane: cut open, everything behind that plane is drawn with the freezing layers on the section itself.
 */
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { arcPts, offsetPath, type Pt } from '../../core/geometry2d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { rect, shift, type Shape } from '../../core/shapes';
import { mergeMeshes, revolveProfile, rotateMesh, translateMesh, type SolidLabel, type SolidPart, type SolidRole, type SolidScene, type SolidVector, type TriangleMesh } from '../../core/solid3d';
import { partial } from '../../core/tech';
import { band, fillSection, flip, grow, kit3d, rims, ring, tiltedLiquid, type Kit, type Plan } from '../../core/kit3d';
import { SAND_L, centrifugalLayout, continuousLayout, dieCastDies, dieCastLayout, dieSetLayout, gravityLayout, hotChamberDies, hotChamberLayout, slushLayout, squeezeLayout, vacuumLayout, type DieSet } from './layout';
import { DEEP, freezeCup, freezeDisc, freezeRect, halfDepth, ladle, mushWidth, ramp, shrinkCavity, smooth, stream, type CastCtx, type CastDrawing } from './parts';
import { dropBodies, jetBody, meltBody, planNodes, sideMelt } from './melt3d';
import { gatingMetal, pourView, squeezePool, vacuumPool, wetRuns } from './pour';
import { dieShot } from './shot';
import { SLUSH_BORE, SLUSH_R } from './scene';
import { SLUSH_FILLED, slushFoot, slushSurface } from './slushPour';

const P = (x: number, y: number): Pt => ({ x, y });
const TAU = 2 * Math.PI;
/** Opacity of the moulds that are not cut open. */
const GLASS = 0.24;

interface Out {
  parts: SolidPart[];
  vectors: SolidVector[];
  labels: SolidLabel[];
}
type Body = Pick<SolidScene, 'viewDir' | 'clipBox' | 'scale'> & { deep?: boolean };

/** Rounds up what a scene is made of; bodies that are empty in this state are left out. */
function collector(k: Kit) {
  const o: Out = { parts: [], vectors: [], labels: [] };
  const add = (id: string, role: SolidRole, mesh: TriangleMesh | TriangleMesh[], opt: Partial<SolidPart> = {}) => {
    const m = Array.isArray(mesh) ? mergeMeshes(mesh) : mesh;
    if (m.indices.length) o.parts.push({ id, role, mesh: m, ...opt });
  };
  return {
    o,
    add,
    /** Moulds and vessels: glass when they are not cut open. */
    hull: (id: string, role: SolidRole, mesh: TriangleMesh | TriangleMesh[], opt: Partial<SolidPart> = {}) => add(id, role, mesh, k.half ? opt : { opacity: GLASS, ...opt }),
    /** Mushy and liquid zones of a freezing section, laid on the section plane. */
    layers: (id: string, shapes: readonly Shape[]) => {
      if (!k.half) return;
      for (const [fill, role, z] of [['mush', 'mush', 0.5], ['melt', 'melt', 0.9]] as const) add(`${id}-${fill}`, role, shapes.flatMap((s) => (s.k === 'poly' && s.fill === fill ? [k.plate(s.pts, 0, z)] : [])), { edges: false });
    },
    label: (x: number, y: number, z: number, text: string, tone: SolidLabel['tone'] = 'part') => o.labels.push({ at: k.at(x, y, z), text, tone }),
    arrow: (a: Pt, b: Pt, z: number, kind: SolidVector['kind'], label?: string) => o.vectors.push({ from: k.at(a.x, a.y, z), to: k.at(b.x, b.y, z), kind, label }),
  };
}
type Col = ReturnType<typeof collector>;

/** Shape of the part seen from above, in px; `s` = scale. The depth of a plate is its width b. */
function planOf(c: CastCtx, across: number, s: number): { plan: Plan; hz: number; deep: boolean } {
  if (c.p.shape === 'cylinder' || c.p.shape === 'sphere') return { plan: { R: across / 2 }, hz: across / 2, deep: false };
  const hz = halfDepth(c.p, across, s);
  return { plan: { hx: across / 2, hz: Math.min(DEEP, hz) }, hz: Math.min(DEEP, hz), deep: hz > DEEP };
}

/** Meridian (r, y) of the part of a sphere between two heights. */
function capPts(yc: number, R: number, y0: number, y1: number): Pt[] {
  const a = (y: number) => Math.asin(clamp((y - yc) / R, -1, 1));
  const [a0, a1] = [a(y0), a(y1)];
  if (a1 - a0 < 1e-4) return [];
  const arc = linspace(a0, a1, 25).map((t) => P(R * Math.cos(t), yc + R * Math.sin(t)));
  return [P(0, arc[0].y), ...arc, P(0, arc[24].y)];
}

/** Lip-pour ladle of the 2D sheet with a back (and a front) plate. */
function ladle3(k: Kit, q: Col, shapes: readonly Shape[], opacity = 1) {
  const [body, inner, metal] = shapes.map((s) => (s.k === 'poly' ? s.pts : []));
  const d = 17;
  const wall = [...body, ...[...inner].reverse()];
  const plates = [k.plate(body, -d - 3, -d), ...(k.half ? [] : [k.plate(body, d, d + 3)])];
  const op = opacity < 1 ? { opacity } : {};
  if (opacity < 0.02) return;
  q.add('ladle', 'ceramic', [k.prism(wall, d), ...plates], k.half ? op : { opacity: Math.min(opacity, 0.45) });
  if (metal) q.add('ladle-melt', 'melt', k.prism(metal, d - 0.2), op);
}

const pts = (s: Shape): Pt[] => (s.k === 'poly' ? s.pts : []);

// ───────────────────────────── sand, investment, permanent mould ─────────────────────────────

function gravity(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof gravityLayout>): Body {
  const { p, sol, tm } = c;
  const { round, invest, metalMould, top, below, yTop, yP, bw, xs, xC, cW, cT, cB, cH, cc, hRun, hGate, xGate, rW, rH, core, wall, hl, blind, hNeck, xR, rT, rB, right, yBot, spr, ySp, sprue, neck, sag, joint, pieces, pour, freezingNow, runU, fg, fC, fR, feed, unfed, D2 } = L;
  const { plan, hz, deep } = planOf(c, cW, L.k);
  const xr = xR + rW / 2;
  const rWell = D2 / 2 + 5;
  const xw = xs + rWell;
  const dR = hRun / 2;
  const hole = core ? { r: Math.min((cW - 2 * wall) / 2, 0.96 * hz), floor: blind ? cT + hl : cB } : undefined;
  /** The part between its bottom (or y1) and the level t. */
  const part = (t: number, y1 = cB, cored = true) => (round ? k.turn(cc.x, capPts(cc.y, cW / 2, t, y1)) : k.body(plan, rims(y1, t, cored ? hole : undefined), 'y', cc.x));
  // a gate that meets a round side must reach it over its whole depth
  const reach = (d: number) => ('R' in plan ? plan.R - Math.sqrt(Math.max(0, plan.R ** 2 - Math.min(d, plan.R) ** 2)) : 0) + 1;
  const channel = [P(xw, yP), P(xGate, yP), P(xGate, yP + hGate), P(xGate - 14, yP + hRun), P(xw, yP + hRun)];
  const dN = Math.min(hNeck, rW * 0.4, hz);
  const [n0, n1] = [neck[0].x, xR];
  const neckIn = rect(n0, yP, n1 - n0, hNeck);
  const neckMetal = rect(n0 - reach(dN), yP, n1 - n0 + reach(dN) + rW / 2 - Math.sqrt(Math.max(0, (rW / 2) ** 2 - dN * dN)), hNeck);
  const column = [P(0, yTop - 4), P(bw / 2, yTop - 4), P(bw / 2 - 4, ySp), ...spr.map((s) => P(s.r, s.y)), P(0, yP)];
  const corePr = invest ? 0 : 9;
  const coreBox = hole ? rect(cc.x - hole.r, cT - (top ? 0 : corePr), 2 * hole.r, blind ? hl + (top ? 0 : corePr) : cH + corePr + (top ? 0 : corePr)) : undefined;

  // ── walls of the cavity, above and below the parting plane
  const rod = (y0: number, y1: number) => k.turn(xr, [P(0, y0), P(rW / 2, y0), P(rW / 2, y1), P(0, y1)]);
  const upper: TriangleMesh[] = [k.wall(k.turn(xs, column), { y: yTop - 4 }, { y: yP })];
  if (yP - cT > 0.01) upper.push(k.wall(part(cT, yP, false), { y: yP }));
  const link = (y0: number, y1: number) => { const r = Math.min(rW / 2, 0.49 * cW); return k.turn(xr, [P(0, y0), P(r, y0), P(r, y1), P(0, y1)]); };
  if (joint) upper.push(k.wall(link(rB, rB + sag), { y: rB }, { y: rB + sag }));
  const rMid = Math.min(rB, yP);
  if (rMid - rT > 0.01) upper.push(k.wall(rod(rT, rMid), { y: rMid }));
  const lower: TriangleMesh[] = [
    k.wall(k.turn(xs, [P(0, yP), P(rWell, yP), P(rWell, yP + hRun + 7), P(0, yP + hRun + 7)]), { y: yP }),
    k.wall(k.prism(channel, dR), { y: yP }, { x: xw }, { x: xGate }),
    k.wall(part(yP, cB, false), { y: yP }),
    ...(top ? [] : [k.wall(k.prism(neckIn, dN), { y: yP }, { x: n0 }, { x: n1 }), ...(rB - yP > 0.01 ? [k.wall(rod(yP, rB), { y: yP })] : [])]),
  ];
  const cuts = [...pieces, ...(coreBox ? [coreBox] : [])];
  const depth = Math.max(hz, rW / 2, bw / 2) + 24;

  // ── mould
  if (invest) {
    const t = 10;
    const outer = pieces.map((s) => grow(s, t).map((v) => P(v.x, Math.max(v.y, yTop - 4))));
    const skin = (m: TriangleMesh) => flip(k.wall(m, { y: yTop - 4 })); // outside of the shell, open at the section
    const big: Plan = 'R' in plan ? { R: plan.R + t } : { hx: plan.hx + t, hz: plan.hz + t };
    const bodies = [
      skin(k.turn(xs, [P(0, yTop - 4), P(bw / 2 + t, yTop - 4), P(bw / 2 - 4 + t, ySp + t), ...spr.filter((s) => s.y > ySp + t).map((s) => P(s.r + t, s.y)), P(rWell + t, yP - t), P(rWell + t, yP + hRun + 7 + t), P(0, yP + hRun + 7 + t)])),
      skin(k.prism(grow(channel, t), dR + t)),
      skin(round ? k.turn(cc.x, capPts(cc.y, cW / 2 + t, cT - t, cB + t)) : k.body(big, rims(cB + t, cT - t), 'y', cc.x)),
      skin(k.turn(xr, [P(0, rT - t), P(rW / 2 + t, rT - t), P(rW / 2 + t, rB + t), P(0, rB + t)])),
      ...(top ? [] : [skin(k.prism(grow(neckIn, t), dN + t))]),
    ];
    const lip = k.turn(xs, [P(bw / 2, yTop - 4), P(bw / 2 + t, yTop - 4), P(bw / 2 + t, yTop - 3.5), P(bw / 2, yTop - 3.5)]);
    q.hull('shell', 'ceramic', [...bodies, lip, ...upper, ...lower, ...(k.half ? [k.face(outer, cuts)] : [])], k.half ? {} : { opacity: 0.3 });
    const [x0, x1, y1] = [14, right + 9, yBot + 22];
    q.hull('support-sand', 'sand', k.block(x0, yTop + 26, x1, y1, depth + t, { cuts: outer }), k.half ? {} : { opacity: 0.14 });
    const d = depth + t;
    q.hull('flask', 'frame', [k.box(x0 - 4, yTop + 12, x0, y1 + 4, d), k.box(x1, yTop + 12, x1 + 4, y1 + 4, d), k.box(x0, y1, x1, y1 + 4, d), k.plate(rect(x0 - 4, yTop + 12, x1 - x0 + 8, y1 - yTop - 8), -d - 4, -d)], k.half ? {} : { opacity: 0.12 });
  } else {
    const water: Pt[] = metalMould ? ([[right - 12, yP - 30], [right - 12, yP - 80], [xC + cW * 0.3, yBot - 9], [xC + cW * 0.7, yBot - 9]] as const).filter(([, y]) => y > yTop + 12).map(([x, y]) => P(x, y)) : [];
    const pipes = water.map((v) => ring(v.x, v.y, 4.4, 24));
    q.hull('cope', metalMould ? 'die' : 'sand', k.block(SAND_L, yTop - 4, right, yP, depth, { cuts: [...cuts, ...pipes], shells: upper, open: { top: [ring(xs, 0, bw / 2)] } }));
    q.hull('drag', metalMould ? 'die2' : 'sand', k.block(SAND_L, yP, right, yBot, depth, { cuts: [...cuts, ...pipes], shells: lower, open: { top: [ring(xs, 0, rWell), rect(xw, -dR, xGate - xw, 2 * dR)] } }));
    if (water.length) q.add('water', 'fluid', water.map((v) => k.rod('z', -depth - 6, k.half ? 0.3 : depth + 6, 4.4, v)));
    if (!metalMould) {
      const d = depth;
      const flask = (y0: number, y1: number) => [k.box(SAND_L - 9, y0, SAND_L, y1, d), k.box(right, y0, right + 9, y1, d), k.plate(rect(SAND_L - 9, y0, right - SAND_L + 18, y1 - y0), -d - 9, -d), ...(k.half ? [] : [k.plate(rect(SAND_L - 9, y0, right - SAND_L + 18, y1 - y0), d, d + 9)])];
      q.hull('flask-cope', 'frame', flask(yTop - 4, yP - 0.4), k.half ? {} : { opacity: 0.12 });
      q.hull('flask-drag', 'frame', flask(yP + 0.4, yBot), k.half ? {} : { opacity: 0.12 });
      q.add('pins', 'tool', [SAND_L - 14, right + 14].map((x) => k.rod('y', yP - 14, yP + 14, 3, { x, z: -d / 2 })));
    }
  }
  if (coreBox) {
    const [a, b] = [coreBox[0], coreBox[2]];
    q.add('core', metalMould ? 'tool' : 'ceramic', k.turn(cc.x, [P(0, a.y), P(hole!.r, a.y), P(hole!.r, b.y), P(0, b.y)]));
  }

  // ── gating: basin, sprue, well, runner and gate fill first and freeze first
  if (pour > 0.003) {
    const g: TriangleMesh[] = [];
    const m = gatingMetal(L);
    for (const v of [m.basin, m.sprue, m.well]) if (v) g.push(k.spin(v));
    if (m.runner) {
      const e = reach(dR) - 1 + 0.2;
      g.push(k.prism(runU < 1 ? m.runner : [channel[0], P(xGate + e, yP), P(xGate + e, yP + hGate), P(xGate, yP + hGate), channel[3], channel[4]], dR));
    }
    q.add('gating', fg > 0 ? 'work' : 'melt', g);
    const l = 1 - fg;
    if (fg > 0 && l > 0.03) q.layers('gating', [sprue(l), rect(xs, yP + (hRun / 2) * fg, xGate - xs, hRun * l), rect(xs - bw / 2 + 2 + (bw / 2 - 4) * fg, yTop + 3, (bw - 4) * l, ySp - yTop)].map((v): Shape => ({ k: 'poly', pts: v, fill: 'melt' })));
  }

  // ── cavity: rising level, then shell, mushy zone and liquid core
  const flowing = pourView(c, L);
  if (flowing) {
    const { top: T, floor: F, jet, drops } = flowing;
    const wet = { edges: false, conserving: true };
    q.add('part', 'melt', meltBody(k, planNodes(plan, cc.x, k.half, hole && !blind ? hole.r : 0), cc.x, hole && !blind ? hole.r : 0, (x, z) => Math.max(T(x, z), round ? cc.y - Math.sqrt(Math.max(0, (cW / 2) ** 2 - (x - cc.x) ** 2 - z * z)) : cT), F), wet);
    if (!top) {
      const [a, b] = [neckMetal[0].x, neckMetal[1].x];
      const at = (x: number) => clamp(x, n0 + 1.5, n1 - 0.5);
      q.add('neck', 'melt', wetRuns(a, b, (x) => T(at(x), 0), () => yP + hNeck, yP).map((v) => k.prism(v, dN)), wet);
    }
    // the riser stands on the neck, or on the part
    const foot: (x: number, z: number) => number = top ? (round ? (x, z) => Math.max(rB, cc.y - Math.sqrt(Math.max(0, (cW / 2) ** 2 - (x - cc.x) ** 2 - z * z))) : () => rB) : () => rB;
    q.add('riser', 'melt', meltBody(k, planNodes({ R: rW / 2 }, xr, k.half), xr, 0, (x, z) => Math.max(rT, T(x, z)), foot), wet);
    if (jet.length > 1) q.add('fall', 'melt', jetBody(k, jet), wet);
    if (drops.length) q.add('spray', 'melt', dropBodies(k, drops), { edges: false });
  }
  if (freezingNow) {
    q.add('part', 'work', part(cT), { conserving: true });
    q.layers('part', round ? freezeDisc(cc, cW / 2, fC) : blind ? freezeCup(xC, cT, cW, cH, wall, hl, fC) : core ? [...freezeRect(xC, cT, wall, cH, fC), ...freezeRect(xC + cW - wall, cT, wall, cH, fC)] : freezeRect(xC, cT, cW, cH, fC));
    if (joint) q.add('joint', 'work', link(rB, rB + sag), { edges: false });
    if (!top) {
      q.add('neck', 'work', k.prism(neckMetal, dN));
      const fn = tm.frac(Math.min(sol.tsCast, sol.tsRiser));
      if (fn < 1) q.layers('neck', [{ k: 'poly', pts: rect(neck[0].x, yP + (hNeck / 2) * fn, neck[1].x - neck[0].x, hNeck * (1 - fn)), fill: 'melt' }]);
    }
    // the pipe keeps the level at which each layer froze
    const yS = rT + feed.depth * L.k;
    const pipe = feed.profile.map(([r, d]) => P(r * L.k, rT + d * L.k));
    q.add('riser', 'work', feed.depth * L.k > 0.6 ? k.turn(xr, [P(0, rB), P(rW / 2, rB), ...pipe, P(0, yS)]) : rod(rT, rB));
    const yB = top ? rB : rB - Math.min(rH * 0.4, (rW / 2) * fR);
    if (fR < 1 && yB - yS > 1) {
      const rl = feed.rl * L.k;
      const rm = rl * (1 - 0.3 * Math.min(1, fR * 4));
      if (joint) { const r = Math.min(rm, joint[1].x - xr); q.layers('joint', [{ k: 'poly', pts: rect(xr - r, rB, 2 * r, sag), fill: 'melt' }]); }
      q.layers('riser', [{ k: 'poly', pts: rect(xr - rl, yS, 2 * rl, yB - yS), fill: 'mush' }, { k: 'poly', pts: rect(xr - rm, yS, 2 * rm, yB - yS - (top ? 0 : rl - rm)), fill: 'melt' }]);
    }
    if (feed.Vcav > 0 && k.half) {
      const area = (feed.Vcav / sol.Vcast) * cW * cH;
      const l = (Math.min(wall, cH) / 2) * (1 - tm.frac(sol.tsCast) * 0.5);
      const holes = (core ? [xC + wall / 2, xC + cW - wall / 2] : [cc.x]).flatMap((x) => shrinkCavity(P(x, cc.y - l * 0.1), area / (core ? 2 : 1), l * 1.4));
      q.add('cavity', 'rubber', holes.map((s) => k.plate(pts(s), 0, 1.3)));
      if (holes.length && fC > 0.6) q.label(core ? xC + cW - wall / 2 : cc.x, cc.y, 0, 'Shrinkage cavity: riser froze first');
    }
    if (!unfed && fC < 1 && fC > 0.02) q.arrow(P(xr, top ? yS : yP + hNeck / 2), top ? P(xr, cc.y) : P(neck[0].x - Math.min(40, cW * 0.2), yP + hNeck / 2), 4, 'velocity', 'feeds');
  }

  // ── ladle
  const leave = smooth(ramp(tm.solidPhase, 0, 0.1));
  if (leave < 1) {
    const lip = P(xs + 5, yTop - 18);
    if (pour > 0.004 && pour < 1) q.add('stream', 'melt', k.spin(pts(stream(xs + 2, lip.y + 1, yTop + 1, 8))), { edges: false });
    ladle3(k, q, ladle(lip, pour <= 0 ? -20 : lerp(-34, -66, pour) * (1 - leave), 0.72 - 0.62 * pour, 0.62), 1 - leave);
  }
  if (pour > 0.1 && pour < 1) q.arrow(P(xs, yP - 52), P(xs, yP - 8), D2 / 2 + 3, 'velocity', `v₂ = ${fmt(sol.vGate, 3)} m/s`);
  q.label(xr, rT, rW / 4, `Riser Ø${fmt(p.Driser, 3)} × ${fmt(p.Hriser, 3)} mm`);
  q.label(xs, yP + hRun + 6, 0, `Choke Ø${fmt(sol.D2, 3)} mm`, 'dim');
  q.label(cc.x, Math.min(cB, cT + below * L.k + cH), 0, 'Casting');
  if (coreBox) q.label(cc.x, coreBox[0].y, 0, 'Core');
  if (invest) q.label(right + 4, yTop + 60, 0, 'Ceramic shell in support sand');
  else q.label(right, yTop + 14, 0, metalMould ? 'Metal mould' : 'Cope'), metalMould || q.label(right, yBot - 8, 0, 'Drag');
  return { viewDir: { x: 0.3, y: 0.42, z: 0.86 }, deep };
}

// ───────────────────────────── die casting ─────────────────────────────

/** Ejector and cover die, ejector pins and the casting with runner and overflow; `slug` is what freezes in the sprue. */
function dies(k: Kit, q: Col, c: CastCtx, d: DieSet, scale: number, cover: { cuts: Pt[][]; shells: TriangleMesh[]; mouth: Pt[] }, slug: (dx: number, dy: number) => TriangleMesh): { D: number; deep: boolean } {
  const { ex, cx, yB, disc, cav, runner, over, xE, pins, xFace } = dieSetLayout(d);
  const { xp, al, ac } = d;
  const yc = d.yCav + al / 2;
  const { plan, hz, deep } = planOf(c, al, scale);
  const rh = d.hole > 0 ? Math.min(d.hole / 2, 0.96 * hz) : 0;
  const [rz, oz] = [Math.min(7, hz), Math.min(9, hz)];
  const D = Math.max(hz, 34) + 22;
  const eHalf = (v: readonly Pt[]) => v.map((s) => P(ex(Math.min(s.x, xp)), s.y));
  const mouths = [d.round || 'R' in plan ? ring(0, yc, al / 2) : rect(-hz, d.yCav, 2 * hz, al), rect(-rz, yB - 1, 2 * rz, d.yFeed - yB + 1), rect(-oz, d.yCav - 18, 2 * oz, 18)];
  // hemispheres meet at the parting plane; other parts lie in the ejector die only
  const half = (sg: 1 | -1, off: number) => k.turnX(yc, [P(xp + off, 0), ...linspace(0, Math.PI / 2, 19).map((a) => P(xp + off + sg * (al / 2) * Math.sin(a), (al / 2) * Math.cos(a)))]);
  const partAt = (dx: number, dy: number) => (d.round ? k.turn(cx + dx, capPts(yc + dy, al / 2, d.yCav + dy, yB + dy)) : k.body(plan, rims(xp - ac + dx, xp + dx, rh > 0 ? { r: rh, floor: xp - ac + dx } : undefined), 'x', yc + dy));

  const pinCuts = pins.map((y) => rect(ex(xE), y - 2.5, xFace - xE, 5));
  const coreCut = rh > 0 ? [rect(ex(xp - ac - 6), yc - rh, ac + 6, 2 * rh)] : [];
  q.hull('ejector-die', 'die', k.block(ex(xE), d.yTop, ex(xp), d.yBot, D, {
    cuts: [eHalf(cav), eHalf(runner), eHalf(over), ...pinCuts, ...coreCut],
    shells: [
      k.wall(d.round ? half(-1, -d.open) : k.body(plan, rims(ex(xp - ac), ex(xp)), 'x', yc), { x: ex(xp) }),
      k.wall(k.prism(eHalf(runner), rz), { x: ex(xp) }),
      k.wall(k.prism(eHalf(over), oz), { x: ex(xp) }),
    ],
    open: { right: mouths },
  }));
  q.hull('cover-die', 'die2', k.block(xp, d.yTop, xp + d.wC, d.yBot, D, {
    cuts: [...cover.cuts, ...(d.round ? [disc.map((s) => P(Math.max(s.x, xp), s.y))] : [])],
    shells: [...cover.shells, ...(d.round ? [k.wall(half(1, 0), { x: xp })] : [])],
    open: { left: [cover.mouth, ...(d.round ? [mouths[0]] : [])] },
  }));
  q.hull('platen', 'frame', [
    k.box(ex(xE - 46), d.yTop, ex(xE - 34), d.yBot, D),
    k.box(ex(xE - 34), d.yTop, ex(xE), d.yTop + 11, D),
    k.box(ex(xE - 34), d.yBot - 11, ex(xE), d.yBot, D),
  ]);
  const xPl = ex(xE - 30) + Math.min(d.push, 20);
  const len = ex(xFace) - (ex(xE - 30) + 8);
  q.add('ejector', 'ram', [k.box(xPl, d.yCav + al * 0.08, xPl + 8, d.yCav + al * 0.92, Math.min(hz, D - 8)), ...pins.map((y) => k.turnX(y, [P(xPl + 8, 0), P(xPl + 8, 2.5), P(xPl + 8 + len, 2.5), P(xPl + 8 + len, 0)], 24))]);
  if (rh > 0) q.add('core', 'tool', k.turnX(yc, [P(ex(xp - ac - 6), 0), P(ex(xp - ac - 6), rh), P(ex(xp), rh), P(ex(xp), 0)]));

  // ── metal in the cavity, then the casting: it leaves with the ejector die, is pushed off and falls
  if (d.fill > 0 && !d.solidifying) {
    const { run, over: o, metal } = dieShot(c, d, scale);
    const yr = lerp(d.yFeed, yB - 1, run);
    q.add('gating', 'melt', [k.prism(runner.map((s) => P(s.x, Math.max(s.y, yr))), rz - 0.1), ...(o > 0.02 ? [k.prism(over.map((s) => P(Math.max(s.x, lerp(xp, xp - 12, o)), s.y)), oz - 0.1)] : [])], { edges: false });
    if (metal) {
      const t = (y: number, z: number) => metal.at(yB - y, z);
      q.add('part', 'melt', sideMelt(k, planNodes(plan, yc, k.half, rh), yc, rh, xp, d.round ? (y, z) => t(y, z) / 2 : t, d.round ? (y, z) => t(y, z) / 2 : () => 0), { conserving: true, edges: false });
      if (metal.drops.length) q.add('spray', 'melt', dropBodies(k, metal.drops.map((v) => ({ x: xp - (d.round ? v.x / 2 : v.x), y: yB - v.s, z: v.z, r: v.r }))), { edges: false });
    }
  }
  if (d.solidifying) {
    const [dx, dy] = [d.push - d.open, d.drop];
    q.add('part', 'work', partAt(dx, dy), { conserving: true });
    q.add('gating', 'work', [k.prism(shift(runner, dx, dy), rz - 0.1), k.prism(shift(over, dx, dy), oz - 0.1), slug(dx, dy)]);
    const [x0, y0] = [cx + dx - (d.round ? al / 2 : ac / 2), d.yCav + dy];
    const l = (al - 2 * rh) / 2;
    q.layers('part', d.round ? freezeDisc(P(cx + dx, yc + dy), al / 2, d.fC) : rh > 0 ? [...freezeRect(x0, y0, ac, l, d.fC), ...freezeRect(x0, y0 + al - l, ac, l, d.fC)] : freezeRect(x0, y0, ac, al, d.fC));
    if (d.fC < 0.85) {
      const w = 9 * (1 - d.fC / 0.85) * 0.4;
      q.layers('runner', [{ k: 'poly', pts: rect(xp - 4.5 - w + dx, yB + 6 + dy, 2 * w, d.yFeed - yB - 6), fill: 'melt' }]);
    }
  }
  q.label(ex(xE + 20), d.yTop, 0, 'Ejector die (moving)');
  q.label(xp + d.wC * 0.6, d.yTop, 0, 'Cover die (fixed)');
  return { D, deep };
}

/** Bottom edge of the sheet: the ejected casting falls out of the picture. */
const sheetBox = (k: Kit, y = 376): SolidScene['clipBox'] => ({ min: { x: k.X(-1e4), y: k.Y(y), z: -1e4 * k.u }, max: { x: k.X(1e4), y: k.Y(-1e4), z: 1e4 * k.u } });

function coldChamber(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof dieCastLayout>): Body {
  const { p, tm } = c;
  const { D, xp, ySl, biscuit, u, pourU, shot, depth, ej, open, solidifying, xPl, yB, xs } = L;
  const d = dieCastDies(c);
  const R = D / 2;
  const Ro = R + 7;
  const cyl = (x0: number, x1: number, r: number, yc = ySl) => k.turnX(yc, [P(x0, 0), P(x0, r), P(x1, r), P(x1, 0)]);
  const { deep } = dies(k, q, c, d, L.k, { cuts: [d.port], shells: [k.wall(cyl(xp, xp + d.wC, Ro), { x: xp }, { x: xp + d.wC })], mouth: ring(0, ySl, Ro) }, (dx, dy) => cyl(xp + dx, xp + biscuit + dx, R - 0.1, ySl + dy));
  // shot sleeve with the pouring hole on top
  const tube = (x0: number, x1: number) => k.turnX(ySl, [P(x0, R), P(x1, R), P(x1, Ro), P(x0, Ro)]);
  const gap = 0.9; // half angle of the hole
  const at = (r: number, a: number) => P(-r * Math.sin(a), ySl - r * Math.cos(a));
  const arc = linspace(gap, Math.PI, 25);
  q.hull('sleeve', 'tool', [tube(xp, xp + 178), k.slab([...arc.map((a) => at(Ro, a)), ...arc.map((a) => at(R, a)).reverse()], xp + 178, xp + 206), tube(xp + 206, xp + 266)], k.half ? {} : { opacity: 0.3 });
  if (!solidifying && depth > 0.4) q.add('shot', 'melt', k.slab(fillSection({ R: R - 0.1 }, ySl, R - 0.1, yB - depth), xp, xPl), { edges: false });
  if (solidifying && tm.castSolidFrac < 0.97) q.layers('biscuit', freezeRect(xp, ySl - R, biscuit, D, tm.castSolidFrac));
  q.add('plunger', 'insert', k.rod('x', xPl, xPl + 22, R - 0.6, { y: ySl }));
  q.add('plunger-rod', 'ram', k.rod('x', xPl + 22, xs + 60, D * 0.22, { y: ySl }));
  if (u < 0.36) {
    const lip = P(xp + 189, ySl - R - 26);
    const away = smooth(ramp(u, 0.32, 0.36));
    if (pourU > 0 && pourU < 1) q.add('stream', 'melt', k.spin(pts(stream(lip.x - 2, lip.y, yB - depth, 7))), { edges: false });
    ladle3(k, q, ladle(lip, lerp(-30, -66, pourU) * (1 - away), 0.75 - 0.7 * pourU, 0.62), 1 - away);
  }
  const xL = xp - 130 - open;
  if (ej <= 0) q.arrow(P(xL - 48, 176), P(xL - 3, 176), 0, 'force', `Clamp ${fmtScaled(scaleForce((p.pDie ?? 0) * (p.AprojDie ?? 0) * (1 + (p.clampMargin ?? 0) / 100)), 3)}`);
  if (u >= 0.36 && u < 1) q.arrow(P(xPl + (shot.phase === 'fast' ? 76 : 56), ySl - Ro - 10), P(xPl + 30, ySl - Ro - 10), 0, 'velocity', `${shot.phase} shot`);
  if (solidifying && ej <= 0) q.arrow(P(xPl + 90, ySl - Ro - 10), P(xPl + 34, ySl - Ro - 10), 0, 'force', `p = ${fmt(p.pDie ?? 0, 3)} MPa`);
  q.label(xp + 140, yB + 7, 0, 'Shot sleeve');
  return { viewDir: { x: 0.34, y: 0.36, z: 0.87 }, clipBox: sheetBox(k), deep };
}

function hotChamber(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof hotChamberLayout>): Body {
  const { p } = c;
  const { xp, wC, yn, ej, solidifying, stroke, xb, D, yLevel, yBore, channel, yFace, nozzleU, sMetal, slug, open, potL, potR, bodyPath, bodyPath2, cyl } = L;
  const d = hotChamberDies(c);
  const cone = (dx: number, dy: number, t = 0) => k.turnX(yn + dy, [P(xp + dx, 0), P(xp + dx, 4 - t), P(xp + wC + dx, 6.5 - t), P(xp + wC + dx, 0)], 40);
  const { deep } = dies(k, q, c, d, L.k, { cuts: [slug], shells: [k.wall(cone(0, 0), { x: xp }, { x: xp + wC })], mouth: ring(0, yn, 4) }, (dx, dy) => cone(dx, dy, 0.1));
  // furnace with the bath; the gooseneck stands in it
  const neckPath = [...bodyPath, ...bodyPath2];
  const bore = rect(xb - D / 2, 244, D, yBore - 244);
  const port = rect(xb + D / 2 - 0.5, 272, 11, 10);
  const Z = 54;
  const pot = [P(potL, 238), P(potL + 12, 238), P(potL + 12, 356), P(potR - 12, 356), P(potR - 12, 238), P(potR, 238), P(potR, 370), P(potL, 370)];
  const back = (z0: number, z1: number) => k.plate(rect(potL, 238, potR - potL, 132), z0, z1);
  q.hull('furnace', 'ceramic', [k.prism(pot, Z), back(-Z - 12, -Z), ...(k.half ? [] : [back(Z, Z + 12)])], k.half ? {} : { opacity: 0.16 });
  q.add('bath', 'melt', k.block(potL + 12, yLevel, potR - 12, 356, Z, { cuts: [neckPath, cyl] }), k.half ? { edges: false } : { opacity: 0.35, edges: false });
  const lane = [...offsetPath(channel, 4.5), ...offsetPath(channel, -4.5).reverse()];
  const rC = D / 2 + 10;
  const hollow = k.wall(k.turn(xb, [P(0, 244), P(D / 2, 244), P(D / 2, yBore), P(0, yBore)]), { y: 244 });
  const skin = (m: TriangleMesh) => flip(k.wall(m));
  q.hull('gooseneck', 'tool', [
    skin(k.prism(neckPath, 11)),
    skin(k.turn(xb, [P(D / 2, 244), P(rC, 244), P(rC, 352), P(0, 352), P(0, 351), P(D / 2, 351)])),
    hollow,
    k.wall(k.prism(lane, 4.5)),
    ...(k.half ? [k.face([neckPath, cyl], [lane, bore, port])] : []),
  ], k.half ? {} : { opacity: 0.3 });
  const run = partial(channel, sMetal);
  q.add('channel-melt', 'melt', run.length > 1 ? k.prism([...offsetPath(run, 4.3), ...offsetPath(run, -4.3).reverse()], 4.3) : [], { edges: false });
  q.add('cylinder-melt', 'melt', [k.turn(xb, [P(0, yFace), P(D / 2 - 0.3, yFace), P(D / 2 - 0.3, yBore - 0.2), P(0, yBore - 0.2)]), k.prism(port, 5)], { edges: false });
  if (!solidifying && nozzleU >= 1) q.add('sprue-melt', 'melt', cone(0, 0, 0.1), { edges: false });
  // plunger with its hydraulic cylinder
  q.add('plunger', 'insert', k.turn(xb, [P(0, yFace - 20), P(D / 2 - 0.6, yFace - 20), P(D / 2 - 0.6, yFace), P(0, yFace)]));
  q.add('plunger-rod', 'ram', [k.rod('y', yFace - 172, yFace - 20, 5, { x: xb }), k.rod('y', yFace - 180, yFace - 172, 14, { x: xb })]);
  q.hull('actuator', 'die', k.turn(xb, [P(14, 74), P(20, 74), P(20, 154), P(5.4, 154), P(5.4, 148), P(14, 148)]), k.half ? {} : { opacity: 0.3 });
  if (stroke > 0 && stroke < 1) q.arrow(P(xb + 30, 172), P(xb + 30, 214), 0, 'velocity', 'inject');
  else if (solidifying && ej <= 0) q.arrow(P(xb + 30, 166), P(xb + 30, 214), 0, 'force', `p = ${fmt(p.pDie ?? 0, 3)} MPa`);
  if (ej <= 0) q.arrow(P(xp - (L.s.round ? 106 : 108) - open - 50, 140), P(xp - (L.s.round ? 106 : 108) - open - 3, 140), 0, 'force', 'Clamp');
  q.label(332, 262, 0, 'Gooseneck');
  q.label(potR - 26, yLevel, -Z / 2, 'Melt bath');
  q.label(xb, 74, 0, 'Shot cylinder');
  return { viewDir: { x: 0.34, y: 0.38, z: 0.86 }, clipBox: sheetBox(k), deep };
}

// ───────────────────────────── squeeze casting ─────────────────────────────

function squeeze(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof squeezeLayout>): Body {
  const { p, tm } = c;
  const { w, h, hMelt, cx, yF, yDie, u, solidifying, ej, pourU, hNow, yP, lift, xL, hole, xPour } = L;
  const pool = squeezePool(c, L);
  const { plan, hz, deep } = planOf(c, w, L.k);
  const rh = hole > 0 ? Math.min(hole / 2, 0.96 * hz) : 0;
  const D = hz + 40;
  const pin = rh > 0 ? { r: rh, floor: yF } : undefined;
  const pinTop = yF - hMelt - 8;
  const mouth = 'R' in plan ? ring(cx, 0, plan.R) : rect(cx - w / 2, -hz, w, 2 * hz);
  const water = [P(cx - w / 2 - 20, yF - 10), P(cx + w / 2 + 20, yF - 10), P(cx - 0.3 * w, yF + 24), P(cx + 0.3 * w, yF + 24)];
  q.hull('die', 'die', k.block(xL - 42, yDie, xL + w + 42, 348, D, {
    cuts: [rect(xL, yDie, w, yF - yDie), rect(cx - 11, yF, 22, 348 - yF), ...water.map((v) => ring(v.x, v.y, 4.6, 24))],
    shells: [k.wall(k.body(plan, rims(yF, yDie), 'y', cx), { y: yDie })],
    open: { top: [mouth] },
  }));
  q.add('water', 'fluid', water.map((v) => k.rod('z', -D - 6, k.half ? 0.3 : D + 6, 4.6, v)));
  q.add('base', 'frame', k.box(cx - 190, 348, cx + 190, 370, D + 26));
  const zs = k.half ? [-D - 12] : [-D - 12, D + 12];
  q.add('columns', 'ram', zs.flatMap((z) => [-1, 1].map((s) => k.rod('y', 14, 348, 8, { x: cx + s * 172, z }))));
  q.add('ejector', 'ram', k.turn(cx, [P(0, yF - lift), P(11, yF - lift), P(11, 348), P(0, 348)]));
  if (rh > 0) q.add('core', 'tool', k.turn(cx, [P(0, pinTop), P(rh, pinTop), P(rh, yF), P(0, yF)]));
  // melt, then the part: its height falls with the shrinkage and the punch follows
  if (pool) {
    q.add('part', 'melt', meltBody(k, planNodes(plan, cx, k.half, rh), cx, rh, pool.top, pool.floor), { conserving: true, edges: false });
    if (pool.drops.length) q.add('spray', 'melt', dropBodies(k, pool.drops), { edges: false });
  } else if (hNow > 0.3) q.add('part', solidifying ? 'work' : 'melt', k.body(plan, rims(yF - lift, yF - hNow - lift, pin && { r: rh, floor: yF - lift }), 'y', cx), { conserving: true });
  if (solidifying) {
    const y0 = yF - hNow - lift;
    const l = (w - 2 * rh) / 2;
    q.layers('part', rh > 0 ? [...freezeRect(xL, y0, l, hNow, tm.castSolidFrac), ...freezeRect(xL + w - l, y0, l, hNow, tm.castSolidFrac)] : freezeRect(xL, y0, w, hNow, tm.castSolidFrac));
  }
  // punch with a pocket for the core
  const pocket = rh > 0 ? Math.max(0, yP - pinTop) + 2 : 0;
  const slim: Plan = 'R' in plan ? { R: plan.R - 0.6 } : { hx: plan.hx - 0.6, hz: plan.hz - 0.6 };
  q.add('punch', 'tool', k.body(slim, rh > 0 ? rims(yP - 56, yP, { r: rh + 1, floor: yP - Math.min(pocket, 40) }) : rims(yP - 56, yP), 'y', cx));
  const wide: Plan = 'R' in plan ? { R: plan.R + 14 } : { hx: plan.hx + 14, hz: plan.hz + 14 };
  q.add('punch-plate', 'die2', k.body(wide, rims(yP - 70, yP - 56), 'y', cx));
  q.add('crosshead', 'frame', k.box(cx - 186, yP - 92, cx + 186, yP - 70, D + 24));
  const yR = Math.min(14, yP - 96);
  q.add('ram', 'ram', k.turn(cx, [P(0, yR), P(26, yR), P(26, yP - 92), P(0, yP - 92)]));
  if (u < 0.62) {
    const away = smooth(ramp(u, 0.48, 0.6));
    const lip = P(xPour + 2 - away * 210, yDie - 8);
    if (pourU > 0 && pourU < 1) q.add('stream', 'melt', k.spin(pts(stream(xPour, lip.y + 1, pool ? pool.top(xPour, 0) + 1 : yF, 8))), { edges: false });
    ladle3(k, q, ladle(lip, lerp(-24, -66, pourU) * (1 - away), 0.75 - 0.72 * pourU, 0.66));
  }
  if (solidifying && ej <= 0) q.arrow(P(cx + 60, yP - 150), P(cx + 60, yP - 94), 0, 'force', `F = ${fmtScaled(scaleForce((p.pDie ?? 0) * (p.AprojDie ?? 0)), 3)}`);
  else if (!solidifying && u > 0.6) q.arrow(P(cx + 60, yP - 140), P(cx + 60, yP - 98), 0, 'velocity', 'closes');
  q.label(xL + w, yP - 30, 0, 'Punch');
  q.label(xL + w + 42, yDie + 20, 0, 'Die');
  if (solidifying) q.label(xL, yF - lift - h / 2, 0, 'Part');
  return { viewDir: { x: 0.34, y: 0.34, z: 0.88 }, clipBox: { min: { x: k.X(-1e4), y: k.Y(1e4), z: -1e4 * k.u }, max: { x: k.X(1e4), y: k.Y(6), z: 1e4 * k.u } }, deep };
}

// ───────────────────────────── vacuum casting ─────────────────────────────

function vacuum(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof vacuumLayout>): Body {
  const { tm } = c;
  const { s, w, h, dp, dr, cx, yCB, yCT, yMB, bathW, u, solid, cavU, yL, drainU, yBath, yChan, release, hole: dh, cp } = L;
  const pool = vacuumPool(c, L);
  const { plan, hz, deep } = planOf(c, w, L.k);
  const R = bathW / 2;
  const mz = Math.max(hz + 22, 60);
  const [rp, rr] = [dp / 2, dr / 2];
  const yc = yCT + h / 2;
  const rh = Math.min(dh / 2, 0.96 * hz);
  const hole = rh > 0 ? { r: rh, floor: yCB } : undefined;
  const part = (t: number, cored = true) => (s.round ? k.turn(cp, capPts(yc, w / 2, t, yCB)) : k.body(plan, rims(yCB, t, cored ? hole : undefined), 'y', cp));
  const tube = (r: number, y0: number, y1: number, x = cx) => k.turn(x, [P(0, y0), P(r, y0), P(r, y1), P(0, y1)]);
  // crucible, bath and pouring channel
  q.hull('crucible', 'ceramic', k.turn(cx, [P(R, 276), P(R + 14, 276), P(R + 14, 374), P(0, 374), P(0, 360), P(R, 360)]), k.half ? {} : { opacity: 0.18 });
  q.add('bath', 'melt', k.turn(cx, [P(rp + 7, yBath), P(R, yBath), P(R, 360), P(0, 360), P(0, 344), P(rp + 7, 344)]), k.half ? {} : { opacity: 0.4 });
  q.hull('channel', 'ceramic', k.turn(cx, [P(rp, yMB), P(rp + 7, yMB), P(rp + 7, 344), P(rp, 344)]), k.half ? {} : { opacity: 0.35 });
  // chamber with the gas-permeable mould
  const dz = mz + 22;
  const room = rect(104, 38, 288, 188);
  const floorHole = rect(cx - rp - 7, 226, dp + 14, 8);
  q.hull('chamber', 'frame', k.block(96, 30, 400, 234, dz + 8, { cuts: [room, floorHole], shells: [k.wall(k.prism(room, dz))] }), k.half ? {} : { opacity: 0.12 });
  q.hull('mould', 'sand', k.block(126, 58, 370, yMB, mz, {
    cuts: [rect(cp - w / 2, yCT, w, h), rect(cx - rr, yCB - 1, dr, yMB - yCB + 1)].map((v, i) => (i === 0 && s.round ? arcPts(cp, yc, w / 2, 0, TAU, 48).slice(0, -1) : v)),
    shells: [k.wall(part(yCT, false)), k.wall(tube(rr, yCB, yMB), { y: yCB }, { y: yMB })],
  }));
  if (hole) q.add('core', 'ceramic', tube(rh, yCT, yCB, cp));
  // metal: channel, runner and cavity
  const chanTop = Math.max(yChan, yMB);
  q.add('channel-melt', 'melt', tube(rp - 0.1, chanTop, 344), { edges: false });
  if (solid) {
    q.add('runner', drainU < 1 && tm.tNow < release ? 'melt' : 'work', tube(rr - 0.05, yCB, drainU < 1 ? yMB : yCB + 6));
    q.add('part', 'work', part(yCT), { conserving: true });
    const l = w / 2 - rh;
    q.layers('part', s.round ? freezeDisc(P(cp, yc), w / 2, tm.castSolidFrac) : hole ? [...freezeRect(cp - w / 2, yCT, l, h, tm.castSolidFrac), ...freezeRect(cp + rh, yCT, l, h, tm.castSolidFrac)] : freezeRect(cp - w / 2, yCT, w, h, tm.castSolidFrac));
  } else {
    if (yChan < yMB) q.add('runner', 'melt', tube(rr - 0.05, Math.max(yChan, yCB), yMB), { edges: false });
    if (pool) q.add('part', 'melt', meltBody(k, planNodes(plan, cp, k.half, rh), cp, rh, pool.top, pool.floor), { conserving: true, edges: false });
    else if (cavU > 0 && yCB - yL > 1e-3) q.add('part', 'melt', part(yL), { conserving: true });
  }
  // vacuum line and pump
  const zp = k.half ? -14 : 0;
  q.add('vacuum-line', 'ram', [k.rod('y', 14, 30, 4, { x: 300, z: zp }), k.rod('x', 296, 474, 4, { y: 16, z: zp }), k.rod('y', 16, 92, 4, { x: 470, z: zp })]);
  q.add('pump', 'die', [k.rod('y', 92, 150, 22, { x: 470, z: zp }), k.rod('y', 150, 158, 30, { x: 470, z: zp })]);
  if (drainU <= 0 && u > 0) q.arrow(P(342, 58), P(342, 34), 0, 'velocity', 'air out');
  if (!solid && u > 0 && u < 1) q.arrow(P(cx, yBath + 34), P(cx, Math.max(yMB + 8, yBath - 40)), rp + 2, 'velocity');
  q.label(470, 158, zp, 'Vacuum pump');
  q.label(370, 120, 0, 'Permeable sand mould');
  q.label(cx + R - 20, yBath, 0, 'Melt');
  q.label(cx - rp - 7, 256, 0, `Channel Ø${fmt(L.Dp, 3)} mm`, 'dim');
  return { viewDir: { x: 0.32, y: 0.36, z: 0.87 }, deep };
}

// ───────────────────────────── slush casting ─────────────────────────────

function slush(k: Kit, q: Col, L: ReturnType<typeof slushLayout>): Body {
  const { fillU, tilt, x, O, fr, outer, cru, lvl, out } = L;
  const a = fr.angle * DEG;
  /** Right halves of the outlines: they are symmetric about the axis of the mould. */
  const right = (v: readonly Pt[]) => { const r = v.filter((s) => s.x > 1e-6); return [P(0, r[0].y), ...r]; };
  const bore = right(SLUSH_BORE);
  const back = fr.inner.map((s) => P(s.x * Math.cos(-a) - s.y * Math.sin(-a), s.x * Math.sin(-a) + s.y * Math.cos(-a)));
  const inner = right(back);
  /** Turned about the axis of the mould, then tilted about the trunnion. */
  const tip = (v: readonly Pt[]) => rotateMesh(k.turn(O.x, v.map((s) => P(s.x, s.y + O.y))), 'z', -a, k.at(O.x, O.y));
  q.hull('mould', 'die', tip([...right(outer), ...[...bore].reverse()]));
  if (x > 0.004) q.add('part', 'work', tip([...bore, ...[...inner].reverse()]), { conserving: true });
  if (fillU > 0 && fillU < 1) {
    // height field over the bore: the calculated section, turned smoothly from one side to the other
    const y = slushSurface(fillU);
    const widest = bore.reduce((m, q1, i) => (q1.x > bore[m].x ? i : m), 0);
    const cross = (l: readonly Pt[], r: number) => {
      for (let i = 0; i + 1 < l.length; i++) if ((l[i].x - r) * (l[i + 1].x - r) <= 0) return lerp(l[i].y, l[i + 1].y, clamp((r - l[i].x) / (l[i + 1].x - l[i].x || 1e-9), 0, 1));
      return NaN;
    };
    const belly = bore[widest].x - 0.4;
    const bottom = (r: number) => cross(bore.slice(0, widest + 1), Math.min(r, belly)); // wall below the belly
    const lid = (r: number) => { const h = cross(bore.slice(widest), r); return Number.isNaN(h) ? -Infinity : h; }; // and above it
    const nodes = planNodes({ R: belly }, O.x, k.half);
    const polar = (px: number, z: number) => { const [dx, r] = [px - O.x, Math.hypot(px - O.x, z)]; return { r, c: r > 1e-6 ? dx / r : 1 }; };
    const surface = (px: number, z: number) => { const { r, c } = polar(px, z); const s = (1 + c) / 2; const [a1, a2] = [y(Math.min(r, belly - 1)), y(-Math.min(r, belly - 1))]; return Number.isNaN(a1) || Number.isNaN(a2) ? (c > 0 ? a1 : a2) : lerp(a2, a1, s); };
    q.add('melt', 'melt', meltBody(k, nodes, O.x, 0, (px, z) => Math.max(surface(px, z), lid(polar(px, z).r)) + O.y, (px, z) => bottom(polar(px, z).r) + O.y), { edges: false });
  } else if (fr.liquid.length > 2 && fr.area > 1) {
    const st: { s: number; r: number }[] = [];
    const wallPts = [...inner].reverse(); // from the lip to the bottom
    for (let i = 0; i + 2 < wallPts.length; i++) for (const t of linspace(0, 1, 7).slice(i ? 1 : 0)) st.push({ s: lerp(wallPts[i].y, wallPts[i + 1].y, t), r: lerp(wallPts[i].x, wallPts[i + 1].x, t) - 0.15 });
    const cut = tilt > 0.005 ? st : [...st, ...(fr.level > st[0].s && fr.level < st[st.length - 1].s ? [{ s: fr.level, r: radiusAt(st, fr.level) }] : [])].sort((p1, p2) => p1.s - p2.s);
    const m = tiltedLiquid(cut, a, fr.level, k.half);
    const scaled = { ...m, positions: m.positions.map((v) => v * k.u) };
    const o = k.at(O.x, O.y);
    q.add('melt', 'melt', translateMesh(rotateMesh(scaled, 'z', -(Math.PI / 2 + a)), o.x, o.y, 0), { edges: tilt <= 0 });
  }
  if (x > 0 && tilt < 0.01 && fr.area > 1) {
    const m = mushWidth(x) * SLUSH_R;
    const line = (d: number) => offsetPath(SLUSH_BORE, d).map((s) => P(s.x + O.x, Math.max(s.y, fr.level) + O.y));
    q.layers('skin', [{ k: 'poly', pts: [...line(x * SLUSH_R), ...line(x * SLUSH_R + m).reverse()], fill: 'mush' }]);
  }
  // trunnion, stand and crucible
  const ro = Math.max(...outer.map((s) => s.x));
  const sides = k.half ? [-1] : [-1, 1];
  q.add('trunnion', 'ram', sides.map((s) => k.rod('z', Math.min(s * (ro - 8), s * (ro + 34)), Math.max(s * (ro - 8), s * (ro + 34)), 8, O)));
  q.add('stand', 'frame', [...sides.map((s) => k.plate(rect(O.x - 9, O.y - 14, 18, 374 - O.y), Math.min(s * (ro + 14), s * (ro + 26)), Math.max(s * (ro + 14), s * (ro + 26)))), k.box(O.x - 72, 360, O.x + 38, 372, ro + 40)]);
  const Z = 60;
  const [x0, x1, y1] = [cru.x, cru.x + cru.w, cru.y + cru.h];
  const plate = (z0: number, z1: number) => k.plate(rect(x0 - 10, cru.y, cru.w + 20, cru.h + 10), z0, z1);
  q.hull('crucible', 'ceramic', [k.prism([P(x0 - 10, cru.y), P(x0, cru.y), P(x0, y1), P(x1, y1), P(x1, cru.y), P(x1 + 10, cru.y), P(x1 + 10, y1 + 10), P(x0 - 10, y1 + 10)], Z), plate(-Z - 10, -Z), ...(k.half ? [] : [plate(Z, Z + 10)])], k.half ? {} : { opacity: 0.3 });
  if (lvl > 0.3) q.add('drained', 'melt', k.box(x0, y1 - lvl, x1, y1, Z));
  if (fillU < 1) {
    const lip = P(O.x + 12, O.y - 128);
    const pour = fillU / SLUSH_FILLED;
    const foot = slushFoot(fillU) + O.y;
    if (pour > 0 && pour < 1) q.add('stream', 'melt', k.spin(pts(stream(lip.x - 2, lip.y + 1, foot, 8))), { edges: false });
    if (pour < 1) ladle3(k, q, ladle(lip, lerp(-30, -64, pour), 0.75 - 0.6 * pour, 0.62));
  }
  if (out.length) q.add('stream', 'melt', jetBody(k, out.map((s) => ({ ...s, half: 1.5 * s.t }))), { edges: false });
  const mid = bore[4];
  const spot = P(-mid.x - 9, mid.y);
  q.label(O.x + spot.x * Math.cos(a) - spot.y * Math.sin(a), O.y + spot.x * Math.sin(a) + spot.y * Math.cos(a), 0, 'Metal mould');
  if (x > 0.05) { const e = P(bore[5].x - x * SLUSH_R * 0.5, bore[5].y); q.label(O.x + e.x * Math.cos(a) - e.y * Math.sin(a), O.y + e.x * Math.sin(a) + e.y * Math.cos(a), 0, 'Solid skin'); }
  q.label(O.x, 330, -(ro + 14), 'Trunnion stand');
  if (tilt > 0) q.label(x1, cru.y + 40, 0, 'Melt poured back');
  return { viewDir: { x: 0.36, y: 0.36, z: 0.86 } };
}

const radiusAt = (st: readonly { s: number; r: number }[], s: number): number => {
  const i = Math.max(0, st.findIndex((q, j) => j + 1 < st.length && q.s <= s && st[j + 1].s >= s));
  const [a, b] = [st[i], st[i + 1] ?? st[i]];
  return lerp(a.r, b.r, clamp((s - a.s) / Math.max(1e-9, b.s - a.s), 0, 1));
};

// ───────────────────────────── centrifugal casting ─────────────────────────────

function centrifugal(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof centrifugalLayout>, cut: boolean): Body {
  const { p, tm, tube } = c;
  const { xin, bore, Rp, rp, Lp, t, yc, ri, solid, fS, wall, turns, xL, xR, rr } = L;
  const [x0, x1] = [xL - 6, xR + 6];
  const turn = (v: readonly Pt[]) => translateMesh(revolveProfile(v.map((s) => ({ x: k.X(s.x), r: s.y * k.u })), { axis: 'x', cutaway: cut, segments: cut ? 60 : 80 }), 0, k.Y(yc), 0);
  const layer = (r0: number, r1: number) => (r1 - r0 > 0.02 ? turn([P(x0, r0), P(x1, r0), P(x1, r1), P(x0, r1)]) : { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) });
  const Ro = Rp + t;
  q.add('mould', 'die', turn([P(x0 - 6, rp * 0.7), P(x0, rp * 0.7), P(x0, Rp), P(x1, Rp), P(x1, rp * 0.92), P(x1 + 6, rp * 0.92), P(x1 + 6, Ro), P(x0 - 6, Ro)]), cut ? {} : { opacity: 0.35 });
  if (wall > (solid ? 0.3 : 0)) {
    if (!solid) q.add('part', 'melt', wetRuns(x0, x1, () => -Rp, (x) => -bore(x), -Infinity, 3).map((v) => turn(v.map((s) => P(s.x, -s.y)).reverse())), { conserving: true, edges: false });
    else {
      const d = wall * fS;
      const m = fS < 1 ? wall * mushWidth(fS) : 0;
      q.add('part', 'work', layer(Rp - d, Rp), { conserving: true });
      q.add('mush', 'mush', layer(Rp - d - m, Rp - d), { conserving: true, edges: false });
      q.add('melt', 'melt', layer(ri, Rp - d - m), { conserving: true, edges: false });
    }
  }
  // the mould turns on two pairs of rollers without slip; ribs show the rotation
  const spin = turns * TAU;
  const rib = (a: number) => rotateMesh(k.plate(rect(x0 + 4, yc - Ro - 2.6, x1 - x0 - 8, 3.4), -2.2, 2.2), 'x', a, k.at(0, yc));
  const ribs = [0, 1, 2, 3].map((i) => spin + (i * TAU) / 4).filter((a) => { const m = ((a % TAU) + TAU) % TAU; return !cut || m > Math.PI / 2 + 0.06 && m < TAU - 0.06; });
  if (ribs.length) q.add('ribs', 'chip', ribs.map(rib));
  const a = 0.62;
  const [ry, rz] = [yc + (Ro + rr) * Math.cos(a), (Ro + rr) * Math.sin(a)];
  const xsR = [xL + Lp * 0.18, xL + Lp * 0.82];
  const hw = Math.min(14, Lp * 0.14);
  const rollers = xsR.flatMap((x) => [-1, 1].map((s) => ({ x, z: s * rz })));
  q.add('rollers', 'ram', rollers.map((r) => k.rod('x', r.x - hw, r.x + hw, rr, { y: ry, z: r.z })));
  q.add('shafts', 'tool', [-1, 1].map((s) => k.rod('x', xL - 14, xR + 14, 4.5, { y: ry, z: s * rz })));
  const foot = ry + rr + 10;
  q.add('bed', 'frame', [k.plate(rect(xL - 20, foot, Lp + 40, 10), -rz - 30, rz + 30), ...[-1, 1].flatMap((s) => [xL - 14, xR + 6].map((x) => k.plate(rect(x, ry - 7, 8, foot - ry + 7), s * rz - 9, s * rz + 9)))]);
  if (tm.fillPhase < 1) {
    const spout = [P(xL - 52, yc - 22), P(xin, yc - 8), P(xin, yc + 2), P(xL - 52, yc - 12)];
    q.add('spout', 'ceramic', k.plate(spout, -7, 7));
    if (tm.fillPhase > 0) {
      q.add('spout-melt', 'melt', k.plate([P(xL - 50, yc - 24.2), P(xin, yc - 10.2), P(xin, yc - 8), P(xL - 50, yc - 21.6)], -4.5, 4.5), { edges: false });
      q.add('stream', 'melt', k.spin(pts(stream(xin + 2, yc - 9, yc + bore(xin) + 1, 7))), { edges: false });
    }
  }
  const zr = Ro + 16;
  q.arrow(P(xR - Lp * 0.1, yc - 26), P(xR - Lp * 0.1, yc + 26), zr, 'velocity', `${fmt(p.Ncent ?? 0, 4)} rpm`);
  q.label(xL + Lp * 0.3, yc - Ro, 0, 'Spinning mould');
  q.label(xL + Lp * 0.82, ry, rz + rr, 'Drive rollers');
  q.label((xL + xR) / 2, yc + Rp - wall / 2, 0, `Ø${fmt(tube.D, 4)} × ${fmt(tube.L, 4)} mm, bore Ø${fmt((2 * ri) / L.k, 3)} mm`, 'dim');
  return { viewDir: { x: 0.55, y: 0.38, z: 0.75 }, scale: 'To scale, spin slowed' };
}

// ───────────────────────────── continuous casting ─────────────────────────────

function continuous(k: Kit, q: Col, c: CastCtx, L: ReturnType<typeof continuousLayout>): Body {
  const { p, strand } = c;
  const { a, half, kz, path, xTorch, sTorch, travel, sHead, shell, side, Ls, cuts, yMen, osc, sEnd, sPool, liq } = L;
  const full = Math.max(8, (a * kz) / 2);
  const W = Math.min(DEEP, full);
  const [z0, z1] = [-W, k.half ? 0 : W];
  const strip = (s0: number, s1: number, f: (s: number) => number, za = z0, zb = z1) => {
    if (s1 - s0 < 0.5) return { positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0) };
    const s = linspace(s0, s1, Math.max(2, Math.ceil((s1 - s0) / 7)) + 1);
    return band(k, s.map((v) => side(v, f(v))), s.map((v) => side(v, -f(v))), za, zb);
  };
  // strand with its liquid pool on the section, slabs behind the torch, dummy bar in front of the head
  q.add('part', 'work', strip(0, sEnd, () => half));
  if (k.half) {
    q.add('part-mush', 'mush', strip(0, sPool, (s) => half * (1 - shell(s)), 0, 0.5), { edges: false });
    const sLiq = linspace(0, sPool, 121).filter((s) => liq(s) > 0.05).pop() ?? 0;
    q.add('part-melt', 'melt', strip(0, sLiq, liq, 0, 0.9), { edges: false });
  }
  cuts.forEach((cu, i) => {
    if (!cu.done) return;
    const extra = (travel - (sTorch + (i + 1) * Ls - 4 + 46)) * 0.35;
    const s0 = cu.sMat + 3 + extra;
    const s1 = i === 0 ? sHead + extra : cuts[0].sMat - 3 + (travel - (sTorch + Ls - 4 + 46)) * 0.35;
    if (s1 > s0) q.add(`slab-${i + 1}`, 'work', strip(s0, s1, () => half));
  });
  if (!cuts[0].done) q.add('dummy-bar', 'ram', strip(sHead, sHead + 110, () => half * 0.7));
  // support, bending and withdrawal rolls
  const small: TriangleMesh[] = [];
  const big: TriangleMesh[] = [];
  const zr = k.half ? [-W - 10, 0] : [-W - 10, W + 10];
  for (let s = 150; s < sTorch - 20; s += s < path.sFlat ? 34 : 44) {
    const drive = s >= path.sFlat - 30 && s < path.sFlat + 60;
    const r = drive ? 11 : 8;
    for (const sg of [-1, 1]) (drive ? big : small).push(k.rod('z', zr[0], zr[1], r, side(s, sg * (half + r))));
  }
  q.add('rolls', 'frame', small);
  q.add('drive-rolls', 'ram', big);
  const table = Array.from({ length: 6 }, (_, i) => sTorch + 40 + i * 48);
  q.add('table-rolls', 'frame', table.map((s) => k.rod('z', zr[0], zr[1], 8, side(s, half + 8))));
  // water sprays below the mould
  const jets: TriangleMesh[] = [];
  for (let s = 168; s < 300; s += 34) for (const sg of [-1, 1]) for (const f of [0.25, 0.75]) {
    const [o, i0] = [side(s + 17, sg * (half + 16)), side(s + 17, sg * (half + 1))];
    const z = -W * f;
    for (const zz of k.half ? [z] : [z, -z]) jets.push(k.plate([o, P(i0.x + (s < path.sArc ? 0 : 4), i0.y - 6), P(i0.x, i0.y + 6)], zz - 5, zz + 5));
  }
  q.add('spray', 'fluid', jets, { edges: false });
  // mould, tundish, nozzle
  const mx = path.at(0).p.x;
  const [m0, m1] = [yMen - 6 + osc, yMen + 68 + osc];
  q.hull('copper-mould', 'insert', [k.box(mx - half - 14, m0, mx - half, m1, W + 14), k.box(mx + half, m0, mx + half + 14, m1, W + 14), k.plate(rect(mx - half, m0, 2 * half, m1 - m0), -W - 14, -W), ...(k.half ? [] : [k.plate(rect(mx - half, m0, 2 * half, m1 - m0), W, W + 14)])]);
  const tz = Math.max(30, Math.min(W, 90));
  const tun = [P(mx - 70, 22), P(mx - 60, 22), P(mx - 52, 56), P(mx + 52, 56), P(mx + 60, 22), P(mx + 70, 22), P(mx + 58, 62), P(mx - 58, 62)];
  const face = [P(mx - 70, 22), P(mx + 70, 22), P(mx + 58, 62), P(mx - 58, 62)];
  q.hull('tundish', 'ceramic', [k.prism(tun, tz), k.plate(face, -tz - 8, -tz), ...(k.half ? [] : [k.plate(face, tz, tz + 8)])], k.half ? {} : { opacity: 0.35 });
  q.add('tundish-melt', 'melt', k.prism([P(mx - 57.6, 30), P(mx + 57.6, 30), P(mx + 52, 55.9), P(mx - 52, 55.9)], tz - 0.2));
  q.hull('nozzle', 'ceramic', k.turn(mx, [P(2.2, 56.2), P(5, 56.2), P(5, yMen + 28), P(2.2, yMen + 28)], 32), k.half ? {} : { opacity: 0.5 });
  q.add('nozzle-melt', 'melt', k.turn(mx, [P(0, 56), P(2.1, 56), P(2.1, yMen + 28), P(0, yMen + 28)], 32), { edges: false });
  // torch travels with the strand while it cuts across its width
  const act = cuts.find((v) => v.cutting);
  const xt = xTorch + (act ? act.u * 46 : 0);
  const ySt = path.c.y + 150 - half;
  const zt = act ? lerp(z1, z0, act.u) : z1;
  q.add('torch', 'ram', k.rod('y', ySt - 46, ySt - 16, 5, { x: xt, z: zt }));
  if (act) q.add('flame', 'hot', k.rod('y', ySt - 16, ySt + 2 * half + 6, 1.6, { x: xt, z: zt }), { edges: false });
  q.add('torch-beam', 'frame', k.plate(rect(xt - 7, ySt - 58, 14, 12), -W - 24, k.half ? 10 : W + 24));
  const s1 = Math.min(sHead, 700);
  q.arrow(side(s1 - 60, half + 34), side(s1, half + 34), 0, 'velocity', `v_c = ${fmt(p.vc ?? 1, 3)} m/min`);
  q.label(mx + 60, 40, 0, 'Tundish');
  q.label(mx - half - 14, yMen + 30, 0, 'Water-cooled Cu mould');
  const pool = side(Math.min(Math.max(10, sPool - 30), 260), 0);
  q.label(pool.x, pool.y, 0, `Liquid pool, L_met = ${fmt(strand.Lmet, 3)} m`, 'dim');
  q.label(xt, ySt - 52, k.half ? 10 : W, 'Torch');
  return { viewDir: { x: -0.3, y: 0.4, z: 0.87 }, deep: full > DEEP };
}

// ───────────────────────────── entry ─────────────────────────────

/** `d` is the 2D drawing of the same state: data strip, stages and scale note are taken from it. */
export function castingSolid(c: CastCtx, d: CastDrawing, cutaway: boolean): SolidScene {
  const make = (mmPerPx: number, ox: number, oy: number, f: (k: Kit, q: Col) => Body): SolidScene => {
    const k = kit3d(mmPerPx, ox, oy, cutaway);
    const q = collector(k);
    const { deep, scale = d.scale, ...b } = f(k, q);
    return { ...q.o, ...b, hud: d.hud, stages: d.stages, view: d.phase ?? '', scale: deep ? `${scale}; depth shortened` : scale };
  };
  switch (c.p.castType) {
    case 'die_casting': {
      const L = dieCastLayout(c);
      return make(1 / L.k, 240, 200, (k, q) => coldChamber(k, q, c, L));
    }
    case 'hot_chamber': {
      const L = hotChamberLayout(c);
      return make(1 / L.k, 240, 200, (k, q) => hotChamber(k, q, c, L));
    }
    case 'squeeze': {
      const L = squeezeLayout(c);
      return make(1 / L.k, L.cx, 200, (k, q) => squeeze(k, q, c, L));
    }
    case 'vacuum': {
      const L = vacuumLayout(c);
      return make(1 / L.k, L.cx, 200, (k, q) => vacuum(k, q, c, L));
    }
    case 'slush': {
      const L = slushLayout(c);
      return make(1, L.O.x, L.O.y, (k, q) => slush(k, q, L));
    }
    case 'centrifugal': {
      const L = centrifugalLayout(c);
      return make(1 / L.k, L.xL + L.Lp / 2, L.yc, (k, q) => centrifugal(k, q, c, L, cutaway));
    }
    case 'continuous': {
      const L = continuousLayout(c);
      return make(1 / L.kz, 380, 200, (k, q) => continuous(k, q, c, L));
    }
    default: {
      const L = gravityLayout(c);
      return make(1 / L.k, (SAND_L + L.right) / 2, L.yP, (k, q) => gravity(k, q, c, L));
    }
  }
}
