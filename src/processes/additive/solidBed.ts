/** 3D scenes of the powder beds (SLS, LPBF, EBM, binder jetting) with the motion of `bedFrame`. */
import { kit3d, type Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, GRAIN, Q, STREAK, carried, cone, many, pipe, ringZ, spoke, spray } from '../../core/parts3d';
import { mergeMeshes, type Instance, type SolidOptions, type SolidPart, type SolidVector, type TriangleMesh } from '../../core/solid3d';
import { P, hash, mod } from '../../core/tech';
import { ramp, smooth } from './kit';
import { PL, PR, ROLL, printX } from './powder';
import { BED, bedFrame, type AmValues, type BedFrame } from './scene';
import { PROUD, V, beam, hotTail, label, layers, mirror, plan, post, slab, spotGlow, tracks, turnAt, type Body, type Foot } from './solidParts';

type Kind = 'sls' | 'lpbf' | 'ebm' | 'binder';
const W = PR - PL;
/** Room between the part and the walls of the wells, back wall, middle of the bed. */
const M = (BED.buildX[1] - BED.buildX[0] - W) / 2;
const ZB = -W - M;
const ZM = -W / 2;

const powderLook = (kind: Kind): Pick<SolidPart, 'role' | 'tint'> => (kind === 'sls' ? { role: 'powder', tint: ['foam', 0.75] } : { role: 'powder', tint: ['frame', 0.5] });
const partLook = (kind: Kind): Pick<SolidPart, 'role' | 'tint'> => (kind === 'binder' ? { role: 'powder', tint: ['resin', 0.62] } : { role: 'work' });

export function bedBody(g: AmValues, p: number, o: SolidOptions): Body {
  const kind = g.mode as Kind;
  const f = bedFrame(g, p);
  const { L, y: yb, doseX: [d0, d1], buildX: [b0, b1], overX: [o0, o1] } = BED;
  const k = kit3d(g.a / W, (b0 + b1) / 2, yb, o.cutaway);
  const F = k.half ? 0 : M;
  const foot: Foot = { PL, PR, a: g.a };
  const hopper = kind === 'ebm';
  const box = (x0: number, y0: number, x1: number, y1: number, z0 = ZB, z1 = F) => slab(k, x0, y0, x1, y1, z0, z1);
  const drop = f.phase === 'recoat' ? f.lowered - f.layer : 1;
  const parts: SolidPart[] = [];
  const pow: TriangleMesh[] = [];

  // table with the wells, open at the front when it is cut
  const walls = (hopper ? [[16, b0], [b1, o0], [o1, 468]] : [[16, d0], [d1, b0], [b1, o0], [o1, 468]]) as [number, number][];
  parts.push({ id: 'table', role: 'die', mesh: mergeMeshes([...walls.map(([a, b]) => box(a, yb, b, 368)), box(16, yb, 468, 368, ZB - 10, ZB), ...(k.half ? [] : [box(16, yb, 468, 368, F, F + 10)])]) });
  if (kind !== 'binder') parts.push({ id: 'housing', role: 'die2', mesh: mergeMeshes([box(8, 14, 476, yb, ZB - 20, ZB - 10), box(8, yb, 476, 376, ZB - 20, ZB - 10), box(8, 368, 476, 376, ZB - 10, F + (k.half ? 0 : 10))]) });
  else parts.push({ id: 'housing', role: 'die2', mesh: box(16, 368, 468, 376, ZB - 10, F + (k.half ? 0 : 10)) });

  // powder supply
  if (!hopper) {
    const yDose = 346 - f.dosed * L;
    pow.push(box(d0, yb, d1, yDose));
    parts.push({ id: 'dose-piston', role: 'ram', mesh: mergeMeshes([box(d0, yDose, d1, yDose + 10), post(k, (d0 + d1) / 2, ZM, 8, yDose + 10, 368)]) });
  }
  // powder of the build well around the part; the fresh layer lies behind the blade
  const yPlat = yb + 112 + f.lowered * L;
  const fresh = clamp(f.laidTo, b0, b1);
  const bed = (x0: number, x1: number, z0: number, z1: number) => pow.push(box(x0, yb, Math.min(x1, fresh), yPlat, z0, z1), box(Math.max(x0, fresh), yb + drop * L, x1, yPlat, z0, z1));
  bed(b0, PL, -W, 0);
  bed(PR, b1, -W, 0);
  bed(b0, b1, ZB, -W);
  if (!k.half) bed(b0, b1, 0, F);
  const partTop = yb + drop * L;
  const yFoot = yPlat - 8;
  pow.push(box(PL, yb, Math.min(PR, fresh), partTop, -W, 0), box(PL, yFoot, PR, yPlat, -W, -0.6));
  // overflow well
  const over = f.layer + (f.phase === 'recoat' ? ramp(f.blade, o0, o1) * (f.lifted ? 0 : 1) + (f.lifted ? 1 : 0) : 1);
  pow.push(box(o0, 334 - 6 * over, o1, 368));

  // part: the layer on top shows its tracks until the new powder covers it
  const before = { contour: 1, hatches: f.nd, nd: f.nd, offset: (f.phase === 'recoat') === (f.layer === 0) ? g.a / f.nd / 2 : 0, spot: { x: 0, y: 0 } };
  const top = kind === 'binder' ? slab(k, PL, partTop - PROUD, PR, partTop + L, -W, PROUD) : tracks(k, foot, before, partTop, partTop + L);
  parts.push({ id: 'part', ...partLook(kind), mesh: mergeMeshes([top, layers(k, foot, partTop + L + PROUD, yFoot, L)]) });
  if (kind === 'lpbf' || kind === 'ebm') parts.push({ id: 'supports', role: 'work', mesh: mergeMeshes(Array.from({ length: 10 }, (_, i) => PL + 4 + i * 9.1).map((x) => slab(k, x - 1.1, yFoot, x + 1.1, yPlat, -W, PROUD))) });
  parts.push({ id: 'platform', role: 'die2', mesh: mergeMeshes([box(b0, yPlat, b1, yPlat + 10), post(k, (b0 + b1) / 2, ZM, 9, yPlat + 10, 368)]) });

  // present layer
  if (f.phase === 'scan' || f.phase === 'dry') {
    if (kind === 'binder') {
      const x1 = PL + W * (f.phase === 'dry' ? 1 : clamp((printX(f) - PL) / W, 0, 1));
      parts.push({ id: 'layer', ...partLook(kind), mesh: slab(k, PL, yb - PROUD, x1, yb + L, -W, PROUD) });
    } else parts.push({ id: 'layer', ...partLook(kind), mesh: tracks(k, foot, f, yb, yb + L) });
  }

  // blade, rake or roller, carried by a rail at the back
  const lift = f.lifted ? 5 * Math.min(1, (f.u - 0.8) / 0.03, (1 - f.u) / 0.03) : 0;
  const x = f.blade;
  const rolling = kind === 'sls' || kind === 'binder';
  const zf = k.half ? 1 : F - 1;
  if (f.phase === 'recoat') {
    const rise = BED.dose * L * Math.min(1, f.u / 0.2);
    const front = x + (rolling ? 3 : BED.blade);
    const heap = (pts: { x: number; y: number }[]) => pow.push(k.plate(pts, ZB, F));
    if (hopper && f.u < 0.2 && f.heap > 1) {
      const b = Math.sqrt(f.heap / 0.6);
      heap([P(58 - b, yb), P(58, yb - 0.6 * b), P(58 + b, yb)]);
    } else if (!hopper && !f.lifted && front < d1) {
      const left = Math.max(d0, front);
      pow.push(box(left, yb - rise, d1, yb));
      const cut = Math.max(0, f.heap - rise * (d1 - left));
      const b = Math.sqrt((2 * cut) / 0.8);
      if (cut > 4) heap([P(front, yb - rise), P(front, yb - rise - 0.8 * b), P(front + b, yb - rise)]);
    } else if (!f.lifted && f.heap > 1) {
      const b = Math.sqrt((2 * f.heap) / 0.7);
      const at = hopper ? Math.max(front, 58 - b * 0.5) : front;
      const q = hopper ? ramp(front, 30, 62) : 1;
      heap([P(at, yb), P(at + lerp(b * 0.5, 0, q), yb - 0.7 * b * lerp(0.72, 1, q)), P(at + b, yb)]);
    }
  }
  const zr = ZB + 5;
  parts.push({ id: 'rail', role: 'ram', mesh: k.rod('x', 16, 468, 3, { y: yb - 40, z: zr }) });
  if (rolling) {
    const c = P(x, yb - ROLL - lift);
    const a = f.lifted || f.phase !== 'recoat' ? 0 : (-(x - d0) / ROLL) * 1.4 * (180 / Math.PI);
    parts.push(
      { id: 'roller', role: 'tool', mesh: ringZ(k, c, 0, ROLL, ZB + 12, zf) },
      { id: 'roller-mark', role: 'insert', edges: false, mesh: mergeMeshes([0, 120, 240].map((d) => spoke(k, c, 3.5, 9, a + d, 1.8, zf, zf + 0.7))) },
      { id: 'roller-arm', role: 'frame', mesh: mergeMeshes([ringZ(k, c, 0, 3, zf, zf + 3), slab(k, x - 5, yb - 46, x + 5, c.y + 5, ZB + 1, ZB + 10)]) },
    );
  } else parts.push(
    { id: 'blade', role: 'tool', mesh: slab(k, x, yb - 34 - lift, x + BED.blade, yb - lift, ZB + 12, zf) },
    { id: 'blade-holder', role: 'frame', mesh: mergeMeshes([slab(k, x - 6, yb - 48 - lift, x + 14, yb - 34 - lift, ZB + 12, zf), slab(k, x - 4, yb - 48, x + 12, yb - 32, ZB + 1, ZB + 12)]) },
  );
  parts.push({ id: 'powder', ...powderLook(kind), edges: false, mesh: mergeMeshes(pow) });

  const vectors: SolidVector[] = [];
  if (f.phase === 'recoat' && !f.lifted && f.u >= 0.2) { const y = rolling ? yb - 2 * ROLL - 14 : yb - 62; vectors.push({ from: k.at(x - 14, y, ZM), to: k.at(x + 26, y, ZM), kind: 'velocity' }); }
  const lab = [
    ...(hopper ? [] : [label(k.half ? k.at((d0 + d1) / 2, yb + 60, F) : k.at((d0 + d1) / 2, yb, ZM), 'Powder supply')]),
    label(k.half ? k.at((o0 + o1) / 2, 350, F) : k.at(o0 + 8, yb + 30, ZB), 'Overflow'),
    ...(k.half ? [label(k.at(b1 - 16, yPlat + 5, F), 'Build platform'), label(k.at((PL + PR) / 2, yb + 66, 0), kind === 'binder' ? 'Green part' : 'Part')] : []),
    label(rolling ? k.at(x, yb - 2 * ROLL - lift, ZM * 0.4) : k.at(x + 4, yb - 48 - lift, ZM * 0.4), hopper ? 'Rake' : rolling ? 'Roller, turns backwards' : 'Recoater blade'),
  ];
  const head = kind === 'binder' ? binderHead(k, f, p) : kind === 'ebm' ? electronHead(k, foot, f, F) : laserHead(k, kind, foot, f, p, F);
  return {
    name: { sls: 'laser sintering of polymer powder', lpbf: 'laser powder bed fusion of metal', ebm: 'electron-beam melting in vacuum', binder: 'binder jetting on a powder bed' }[kind],
    parts: [...parts, ...head.parts],
    vectors: [...vectors, ...(head.vectors ?? [])],
    labels: [...lab, ...head.labels],
    viewDir: V(0.22, 0.46, 0.86),
  };
}

type Head = Pick<Body, 'parts' | 'labels' | 'vectors'>;

/** Laser, two scanning mirrors, lens and beam. */
function laserHead(k: Kit, kind: 'sls' | 'lpbf', s: Foot, f: BedFrame, p: number, F: number): Head {
  const on = f.phase === 'scan';
  const yb = BED.y;
  const sp = plan(s, f.spot.x, f.spot.y, yb - PROUD);
  const lens = [P(0, 60), ...linspace(0, 1, 8).map((u) => P(24 * Math.sqrt(u), 60 + 5 * u)), ...linspace(1, 0, 8).map((u) => P(24 * Math.sqrt(u), 73 - 5 * u))];
  const parts: SolidPart[] = [
    { id: 'laser-source', role: 'frame', mesh: slab(k, 16, 20, 120, 48, ZM - 18, ZM + 18) },
    { id: 'laser-port', role: 'copper', mesh: k.rod('x', 120, 126, 5, { y: 34, z: ZM }) },
    { id: 'optics', role: 'frame', mesh: mergeMeshes([turnAt(k, 250, ZM, [P(24, 58), P(29, 58), P(29, 75), P(24, 75)], true), slab(k, 242, 60, 258, 73, ZB - 10, ZM - 26), slab(k, 40, 48, 60, 60, ZB - 10, ZM + 10), slab(k, 236, 20, 262, 26, ZB - 10, ZM + 12)]) },
    { id: 'lens', role: 'glass', mesh: turnAt(k, 250, ZM, lens, true) },
    mirror(k, 'mirror-1', 246, 34, ZM, 9, 45),
    mirror(k, 'mirror-2', 252, 42, ZM, 9, -45),
  ];
  const labels = [label(k.at(68, 20, ZM), kind === 'sls' ? 'CO₂ laser' : 'Fibre laser'), label(k.at(258, 34, ZM + 9), 'Galvo mirrors'), label(k.at(278, 66, ZM), 'f-θ lens')];
  if (on) {
    parts.push(beam(k, 'beam', 'laser', [Q(124, 34, ZM), Q(247, 34, ZM), Q(251, 43, ZM), Q(250, 66, ZM), sp]));
    parts.push(...spotGlow(k, 'spot', sp, kind === 'sls' ? 5 : 6.5));
    const tail = hotTail(k, s, f, yb, kind === 'sls' ? 14 : 26);
    if (tail.indices.length) parts.push({ id: 'pool', role: kind === 'sls' ? 'polymelt' : 'melt', edges: false, mesh: tail });
    if (kind === 'lpbf') parts.push(many('sparks', 'spark', STREAK, spray(k, sp, Q(-0.35, -1, 0.1), p * 50, { n: 16, reach: 34, spread: 0.8, fall: 22, size: 3 })));
  }
  if (kind === 'sls') {
    // infrared heaters keep the bed just below the melting point
    const z1 = Math.min(F, 0) - 4;
    parts.push(
      { id: 'heaters', role: 'frame', mesh: mergeMeshes([170, 296].map((x) => slab(k, x, 110, x + 34, 117, ZB - 10, z1))) },
      { id: 'heater-rods', role: 'hot', edges: false, mesh: mergeMeshes([170, 296].flatMap((x) => [6, 17, 28].map((d) => k.rod('z', ZB, z1 - 2, 2.4, { x: x + d, y: 119 })))) },
    );
    labels.push(label(k.at(322, 113, z1), 'Infrared heaters'));
  } else {
    parts.push(many('gas', 'fiber', STREAK, [0.1, 0.35, 0.6, 0.85].flatMap((u, i) => carried(k, [Q(458, 206, lerp(ZB, 0, u)), Q(26, 206, lerp(ZB, 0, u))], p * 700, 12, 6, { seed: i, spread: 5 })), 0.75));
    labels.push(label(k.at(440, 206, lerp(ZB, 0, 0.85)), 'Ar flow', 'muted'));
  }
  return { parts, labels };
}

/** Electron gun with its coils, hopper of the rake. */
function electronHead(k: Kit, s: Foot, f: BedFrame, F: number): Head {
  const cx = 250;
  const yb = BED.y;
  const [b0, b1] = BED.buildX;
  const ring = (r0: number, r1: number, y0: number, y1: number) => turnAt(k, cx, ZM, [P(r0, y0), P(r1, y0), P(r1, y1), P(r0, y1)]);
  const parts: SolidPart[] = [
    { id: 'column', role: 'die', mesh: mergeMeshes([ring(28, 36, 2, 96), ring(0, 36, -4, 2)]) },
    { id: 'column-foot', role: 'frame', mesh: mergeMeshes([slab(k, cx - 8, 40, cx + 8, 60, ZB - 10, ZM - 34), turnAt(k, cx, ZM, [P(36, 90), P(50, 90), P(50, 98), P(36, 98)])]) },
    { id: 'anode', role: 'ram', mesh: ring(5, 28, 28, 33) },
    { id: 'coils', role: 'copper', mesh: mergeMeshes([ring(14, 27, 42, 58), ring(15, 27, 68, 84)]) },
    { id: 'cathode', role: 'hot', edges: false, mesh: pipe(k, [Q(cx - 7, 3, ZM), Q(cx, 15, ZM), Q(cx + 7, 3, ZM)], 1.6) },
    { id: 'hopper', role: 'frame', mesh: mergeMeshes([
      k.plate([P(21, 116), P(24, 116), P(24, 176), P(52, 200), P(52, 208), P(49, 208), P(49, 201), P(21, 177)], ZB, F),
      k.plate([P(92, 116), P(95, 116), P(95, 177), P(67, 201), P(67, 208), P(64, 208), P(64, 200), P(92, 176)], ZB, F),
      slab(k, 21, 116, 95, 208, ZB - 10, ZB),
      ...(k.half ? [] : [k.plate([P(21, 116), P(95, 116), P(95, 177), P(67, 201), P(67, 208), P(49, 208), P(49, 201), P(21, 177)], F, F + 3)]),
    ]) },
  ];
  const y0 = 132 + f.dosed * BED.L * 0.55;
  const falling = f.phase === 'recoat' && f.u < 0.2;
  parts.push({ id: 'hopper-powder', role: 'powder', edges: false, mesh: k.plate([P(24, y0), P(92, y0), P(92, 176), P(64, 200), P(64, 207), P(52, 207), P(52, 200), P(24, 176)], ZB, F) });
  if (falling) {
    const n = Math.round(150 * Math.min(1, 8 * f.u, 8 * (0.2 - f.u) + 0.2));
    parts.push(many('falling', 'powder', GRAIN, Array.from({ length: n }, (_, i): Instance => {
      const u = mod(f.u * 14 + hash(i, 1), 1);
      return { at: k.at(lerp(54, 62, hash(i, 2)), lerp(208, yb - 8, u * u), lerp(ZB + 3, F - 1, hash(i, 3))), s: 1.7 * k.u };
    })));
  } else parts.push({ id: 'shutter', role: 'tool', mesh: slab(k, 50, 207, 66, 209.5, ZB, F) });
  const beamTop = (r: number) => mergeMeshes([cone(k, Q(cx, 16, ZM), Q(cx, 50, ZM), 1, 5, 20), cone(k, Q(cx, 50, ZM), Q(cx, 76, ZM), 5, r, 20)]);
  if (f.phase === 'scan') {
    const sp = plan(s, f.spot.x, f.spot.y, yb - PROUD);
    parts.push({ id: 'beam', role: 'ebeam', edges: false, mesh: mergeMeshes([beamTop(1.6), pipe(k, [Q(cx, 76, ZM), sp], 1.6, 10)]) }, ...spotGlow(k, 'spot', sp, 7));
    const tail = hotTail(k, s, f, yb, 30);
    if (tail.indices.length) parts.push({ id: 'pool', role: 'melt', edges: false, mesh: tail });
  } else if (f.phase === 'heat') {
    // the defocused beam jumps over the whole bed
    const j = Math.floor(f.u * 26);
    const at = Q(lerp(b0 + 14, b1 - 14, hash(j, 3)), yb - 0.5, lerp(ZB + 14, Math.min(F, 0) - 14, hash(j, 5)));
    parts.push({ id: 'beam', role: 'ebeam', opacity: 0.4 * Math.min(1, f.u * 12, (1 - f.u) * 12), edges: false, mesh: mergeMeshes([beamTop(3), cone(k, Q(cx, 76, ZM), at, 3, 13, 24)]) });
  }
  // the hot bed glows after preheating
  const hot = f.phase === 'heat' ? Math.sin(Math.PI * Math.min(1, f.u * 1.1)) ** 2 : 0;
  if (hot > 0.02) parts.push({ id: 'glow', role: 'spark', opacity: 0.32 * hot, edges: false, mesh: slab(k, b0 + 0.5, yb - 0.8, b1 - 0.5, yb - 0.2, ZB + 0.5, F - 0.5) });
  return { parts, labels: [...(k.half ? [label(k.at(cx + 3, 10, ZM), 'Cathode'), label(k.at(cx + 26, 30, ZM), 'Anode'), label(k.at(cx + 27, 50, ZM), 'Focusing coil'), label(k.at(cx + 27, 77, ZM), 'Deflection coils')] : [label(k.at(cx + 36, 40, ZM), 'Electron gun')]), label(k.at(40, 160, F), 'Powder hopper')] };
}

/** Print head on its rail and the lamp that dries the binder. */
function binderHead(k: Kit, f: BedFrame, p: number): Head {
  const yb = BED.y;
  const [b0] = BED.buildX;
  const x = f.phase === 'recoat' ? lerp(430, b0 - 26, smooth(ramp(f.u, 0.82, 1))) : printX(f);
  const hy = 124;
  const [z0, z1] = [-W - 8, 8];
  const parts: SolidPart[] = [
    { id: 'head-rail', role: 'ram', mesh: mergeMeshes([k.rod('x', 16, 468, 4, { y: 112, z: ZB - 4 }), slab(k, 16, 106, 24, yb, ZB - 10, ZB), slab(k, 460, 106, 468, yb, ZB - 10, ZB)]) },
    { id: 'head-carriage', role: 'frame', mesh: mergeMeshes([slab(k, x - 20, hy - 18, x + 20, hy - 2, ZB - 9, z1)]) },
    { id: 'print-head', role: 'die2', mesh: slab(k, x - 14, hy - 2, x + 14, hy + 44, z0, z1) },
    { id: 'nozzles', role: 'tool', mesh: k.plate([P(x - 14, hy + 44), P(x + 14, hy + 44), P(x + 9, hy + 58), P(x - 9, hy + 58)], z0, z1) },
    { id: 'binder-tank', role: 'resin', mesh: slab(k, x - 9, hy + 4, x + 9, hy + 34, z1, z1 + 0.8) },
  ];
  const vectors: SolidVector[] = [];
  if (f.phase === 'scan') {
    if (x > PL - 2 && x < PR + 2) parts.push(many('drops', 'resin', BALL, Array.from({ length: 11 }, (_, r) => -W + 4 + r * ((W - 8) / 10)).flatMap((z, r) => [-5, 0, 5].flatMap((dx) => [0, 1, 2].map((i): Instance => {
      const u = mod(p * 46 + i / 3 + hash(r, dx + 7), 1);
      return { at: k.at(x + dx, lerp(hy + 60, yb - 1, u), z), s: 1.35 * k.u };
    })))));
    vectors.push({ from: k.at(x - 20, hy - 30, ZM), to: k.at(x + 20, hy - 30, ZM), kind: 'velocity' });
  }
  // the lamp comes from behind as soon as the head has gone, and goes back while the platform is lowered
  const since = f.phase === 'scan' ? (f.u - 0.87) * 0.42 : f.phase === 'dry' ? 0.0546 + f.u * 0.16 : 1;
  const left = f.phase === 'dry' ? 0.06 + (1 - f.u) * 0.16 : f.phase === 'recoat' && f.layer === 1 ? 0.06 - f.u * 0.42 : f.phase === 'scan' ? 1 : 0;
  const out = Math.min(smooth(since / 0.1), smooth(left / 0.1));
  const zl = lerp(ZB - W - 24, -W, out);
  const heat = f.phase === 'dry' ? clamp(out * 1.6 - 0.6, 0, 1) : 0;
  parts.push(
    { id: 'lamp', role: 'frame', mesh: slab(k, 188, 146, 312, 156, zl, zl + W) },
    { id: 'lamp-rods', role: heat > 0.3 ? 'hot' : 'copper', edges: false, mesh: mergeMeshes(Array.from({ length: 7 }, (_, i) => k.rod('z', zl + 3, zl + W - 3, 2.6, { x: 199 + i * 17, y: 158 }))) },
    { id: 'lamp-guide', role: 'ram', mesh: mergeMeshes([200, 300].map((q) => k.rod('z', ZB - W - 30, zl + 4, 3, { x: q, y: 143 }))) },
  );
  if (heat > 0) parts.push(many('heat', 'spark', STREAK, [-0.8, -0.5, -0.2].flatMap((z, j) => Array.from({ length: 6 }, (_, i) => i).flatMap((i) => carried(k, [Q(207 + i * 17, 162, z * W), Q(207 + i * 17, yb - 3, z * W)], p * 420, 3, 4 * heat, { seed: i + 7 * j }))), 0.55));
  const labels = [label(k.at(x + 6, hy - 18, z1 - 10), 'Binder print head'), ...(out > 0.5 ? [label(k.at(300, 146, zl + W * 0.6), 'Infrared lamp dries the binder')] : [])];
  return { parts, labels, vectors };
}
