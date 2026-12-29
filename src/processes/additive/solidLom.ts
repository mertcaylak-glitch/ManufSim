/** 3D scene of sheet lamination with the motion of `lomFrame` and the cutting path of the drawing. */
import type { Pt } from '../../core/geometry2d';
import { kit3d } from '../../core/kit3d';
import { lerp, linspace } from '../../core/numeric';
import { Q, ringZ, spoke, strip3d } from '../../core/parts3d';
import { mergeMeshes, type SolidOptions, type SolidPart, type SolidVector, type TriangleMesh } from '../../core/solid3d';
import { P } from '../../core/tech';
import { smooth } from './kit';
import { LOM, cutAt, cutPath, lomFrame } from './lom';
import type { LomValues } from './model';
import { PROUD, V, beam, label, mirror, post, slab, spotGlow, type Body } from './solidParts';

const DEG = 180 / Math.PI;
const [I0, I1] = [100, 388];
/** Paper beyond the cut square, front and back (px). */
const RIM = 16;

/** Middle line of the web: up from the supply roll, over two rollers, down to the waste roll. s = 0 at x = 0 on the flat run. */
function webPath(): { at: (s: number) => Pt; s0: number; s1: number } {
  const { y, L } = LOM;
  const r = 8 + L / 2;
  const [ym, yi] = [y + L / 2, y + L + 8];
  const q = (Math.PI / 2) * r;
  const down = 300 - yi;
  return {
    s0: I0 - q - down,
    s1: I1 + q + down,
    at: (s) => {
      if (s < I0 - q) return P(I0 - r, yi + (I0 - q - s));
      if (s < I0) { const a = (I0 - s) / r; return P(I0 - r * Math.sin(a), yi - r * Math.cos(a)); }
      if (s <= I1) return P(s, ym);
      if (s < I1 + q) { const a = (s - I1) / r; return P(I1 + r * Math.sin(a), yi - r * Math.cos(a)); }
      return P(I1 + r, yi + (s - I1 - q));
    },
  };
}

export function lomBody(g: LomValues, p: number, o: SolidOptions): Body {
  const f = lomFrame(g, p);
  const { cuts } = cutPath(g);
  const { y, SL, SR, L, pitch, R, r } = LOM;
  const S = SR - SL;
  const s = S / g.B; // px per mm
  const cx = (SL + SR) / 2;
  const h = (g.a / 2) * s;
  // z = 0 at the front of the part, the middle of the sheet lies behind it
  const ZM = -h;
  const [za, zb] = [ZM - S / 2, ZM + S / 2];
  const k = kit3d(1 / s, cx, y, o.cutaway);
  const F = k.half ? 0 : zb;
  const X = (q: number) => cx + q * s;
  const Z = (q: number) => ZM - q * s;
  const [pl, pr] = [cx - h, cx + h];
  const top = y + f.drop;
  const n = 14 + f.layer;
  const yPlat = top + n * L;
  const [w0, w1] = [za - RIM, zb + RIM];
  const parts: SolidPart[] = [];
  // stack: part and waste around it
  parts.push(
    { id: 'part', role: 'work', mesh: mergeMeshes(Array.from({ length: n }, (_, i) => slab(k, pl, top + i * L - (i ? 0 : 0.2), pr, top + (i + 1) * L, ZM - h, k.half ? PROUD : 0))) },
    { id: 'waste', role: 'work', tint: ['powder', 0.45], edges: false, mesh: mergeMeshes([slab(k, SL, top, pl, yPlat, za, F), slab(k, pr, top, SR, yPlat, za, F), slab(k, pl, top, pr, yPlat, za, ZM - h), slab(k, pl, top, pr, yPlat, 0, F)]) },
    { id: 'platform', role: 'die2', mesh: mergeMeshes([slab(k, SL - 14, yPlat, SR + 14, yPlat + 11, za - 10, F), post(k, cx, Math.min(ZM, F - 12), 10, yPlat + 11, 400)]) },
  );
  // cut lines: on top of the stack, on its faces and growing in the present sheet
  const cw = 0.55;
  const seg = (a: Pt, b: Pt, u: number, yy: number): TriangleMesh => {
    const e = P(lerp(a.x, b.x, u), lerp(a.y, b.y, u));
    const [x0, x1] = [Math.min(X(a.x), X(e.x)), Math.max(X(a.x), X(e.x))];
    const [z0, z1] = [Math.min(Z(a.y), Z(e.y)), Math.max(Z(a.y), Z(e.y))];
    return u > 0 ? slab(k, x0 - cw, yy - 0.7, x1 + cw, yy + 0.3, z0 - cw, z1 + cw) : slab(k, 0, 0, 0, 0, 0, 0);
  };
  const real = cuts.map((c, i) => ({ ...c, i })).filter((c) => c.kind !== 'move');
  const lines: TriangleMesh[] = [];
  if (f.kind === 'feed') lines.push(...real.map((c) => { const [z0, z1] = [Z(Math.max(c.a.y, c.b.y)), Z(Math.min(c.a.y, c.b.y))]; return z0 > F ? seg(c.a, c.b, 0, top) : slab(k, Math.min(X(c.a.x), X(c.b.x)) - cw, top - 0.7, Math.max(X(c.a.x), X(c.b.x)) + cw, top + 0.3, z0 - cw, Math.min(z1 + cw, F + 0.3)); }));
  const upright = [...new Set(real.filter((c) => c.kind === 'cubes' && c.a.x === c.b.x).map((c) => c.a.x))];
  for (const q of upright) if (!k.half || Math.abs(q) > g.a / 2) lines.push(slab(k, X(q) - cw, top, X(q) + cw, yPlat, F, F + 0.5));
  if (k.half) for (const q of [pl, pr]) lines.push(slab(k, q - cw, top, q + cw, yPlat, F, F + 0.6));
  for (const q of upright) if (Z(q) < F) lines.push(slab(k, SR, top, SR + 0.5, yPlat, Z(q) - cw, Z(q) + cw));
  for (let i = 1; i < n; i++) lines.push(slab(k, SL, top + i * L - 0.25, SR, top + i * L + 0.25, F, F + 0.4), slab(k, SR, top + i * L - 0.25, SR + 0.4, top + i * L + 0.25, za, F));
  const path = f.kind === 'cut' ? cutAt(cuts, f.cut) : undefined;
  if (path) lines.push(...real.map((c) => seg(c.a, c.b, path.done[c.i], y)));
  parts.push({ id: 'cut-lines', role: 'rubber', edges: false, mesh: mergeMeshes(lines) });

  // web with the windows of the squares that stayed on the stack
  const web = webPath();
  const run = (a: number, b: number, z0: number, z1: number): TriangleMesh => {
    const [q0, q1] = [Math.max(a, web.s0), Math.min(b, web.s1)];
    if (q1 - q0 < 0.05) return slab(k, 0, 0, 0, 0, 0, 0);
    const arcs = [...linspace(I0 - 18, I0, 8), ...linspace(I1, I1 + 18, 8)].filter((v) => v > q0 + 0.01 && v < q1 - 0.01);
    return strip3d(k, [q0, ...arcs, q1].map(web.at), L, z0, z1);
  };
  // a square is only missing after the stack has been lowered from the web
  const gone = f.kind === 'feed' && f.drop > 0;
  const holes = [0, 1, 2, 3].map((q): [number, number] => [SL + f.web + q * pitch, SR + f.web + q * pitch]).filter((_, q) => q > 0 || gone || f.kind !== 'feed');
  const solidRuns: TriangleMesh[] = [];
  let at = web.s0;
  for (const [a, b] of holes) { solidRuns.push(run(at, a, w0, w1)); at = b; }
  solidRuns.push(run(at, web.s1, w0, w1), run(holes[0][0], web.s1, w0, za), run(holes[0][0], web.s1, zb, w1));
  parts.push({ id: 'web', role: 'work', mesh: mergeMeshes(solidRuns) });

  // rolls and guide rollers
  const moved = f.layer * pitch + f.web;
  const [xs, xw] = [I0 - 8 - L - R, I1 + 8 + L + R];
  const yi = y + L + 8;
  const turn = (-moved / R) * DEG;
  parts.push(
    { id: 'rolls', role: 'work', mesh: mergeMeshes([xs, xw].map((x) => ringZ(k, P(x, 300), 11, R, w0, w1))) },
    { id: 'cores', role: 'frame', mesh: mergeMeshes([xs, xw].flatMap((x) => [ringZ(k, P(x, 300), 0, 11, w0 - 8, w1 + 8), spoke(k, P(x, 300), 2, 10, turn, 3, w1 + 8, w1 + 9.5)])) },
    { id: 'roll-marks', role: 'rubber', edges: false, mesh: mergeMeshes([xs, xw].flatMap((x) => [16, 22, 28].map((q) => ringZ(k, P(x, 300), q, q + 0.7, w1, w1 + 0.4))).concat([xs, xw].map((x) => spoke(k, P(x, 300), 13, 30, turn, 1.6, w1, w1 + 0.6)))) },
    { id: 'guides', role: 'tool', mesh: mergeMeshes([I0, I1].flatMap((x) => [ringZ(k, P(x, yi), 0, 8, w0 - 6, w1 + 6), spoke(k, P(x, yi), 1, 7, (moved / 8) * DEG, 2, w1 + 6, w1 + 7)])) },
  );

  // laser at the back, mirror on a gantry that moves in depth, cutting head on the gantry
  const pos = path ? path.at : f.kind === 'feed' ? P(lerp(f.layer ? -g.B / 2 : -g.a / 2, -g.a / 2, smooth(f.u)), lerp(f.layer ? -g.B / 2 : -g.a / 2, -g.a / 2, smooth(f.u))) : P(-g.a / 2, -g.a / 2);
  const [hx, hz] = [X(pos.x), Z(pos.y)];
  const [gx, gy] = [SL - 34, 55];
  parts.push(
    { id: 'laser-source', role: 'frame', mesh: slab(k, gx - 18, gy - 16, gx + 18, gy + 14, za - 96, za - 26) },
    { id: 'gantry-rails', role: 'ram', mesh: mergeMeshes([gx - 16, SR + 34].map((x) => k.rod('z', za - 26, zb + 12, 3, { x, y: gy - 14 }))) },
    { id: 'gantry', role: 'die2', mesh: slab(k, gx - 22, gy - 24, SR + 40, gy - 17, hz - 8, hz + 8) },
    { id: 'cutting-head', role: 'frame', mesh: mergeMeshes([slab(k, hx - 13, gy - 29, hx + 13, gy - 11, hz - 11, hz + 11), slab(k, hx - 11, gy - 11, hx - 8, gy + 15, hz - 7, hz + 7), slab(k, hx - 11, gy + 15, hx + 8, gy + 24, hz - 7, hz + 7)]) },
    mirror(k, 'mirror-1', gx, gy, hz, 8, -45),
    mirror(k, 'mirror-2', hx, gy, hz, 8, 45),
  );
  if (path?.on) parts.push(beam(k, 'beam', 'laser', [Q(gx, gy, za - 26), Q(gx, gy, hz), Q(hx, gy, hz), Q(hx, y - 0.5, hz)], 1.3), ...spotGlow(k, 'spot', Q(hx, y - 0.5, hz), 4.5));

  // heated roller
  const c = P(f.x, y - r - 13 * f.lift);
  const from = f.layer === 0 ? LOM.park[0] : LOM.park[1];
  const a = f.kind === 'roll' ? ((f.x - from) / r) * DEG : 0;
  parts.push(
    { id: 'hot-roller', role: 'copper', mesh: ringZ(k, c, 0, r, za - 4, zb + 4) },
    { id: 'roller-ends', role: 'frame', mesh: mergeMeshes([ringZ(k, c, 0, 4, zb + 4, zb + 12), ringZ(k, c, 0, 4, za - 12, za - 4), spoke(k, c, 4, 9.5, a, 2, zb + 4, zb + 5)]) },
  );
  const vectors: SolidVector[] = [];
  if (f.kind === 'roll' && f.lift < 0.5) { const d = f.layer === 0 ? 1 : -1; vectors.push({ from: k.at(c.x - 18 * d, c.y - 24, ZM), to: k.at(c.x + 18 * d, c.y - 24, ZM), kind: 'velocity' }); }
  if (f.kind === 'feed' && f.u > 0.26 && f.u < 0.74) vectors.push({ from: k.at(210, y - 14, zb), to: k.at(262, y - 14, zb), kind: 'velocity' });
  return {
    name: 'sheet lamination with a cutting laser',
    parts,
    vectors,
    labels: [
      label(k.at(gx, gy - 16, za - 60), 'CO₂ laser'),
      label(k.at(hx + 8, gy + 20, hz), 'Cutting head'),
      label(k.at(c.x, c.y - r, ZM), 'Heated roller'),
      label(k.at(xs, 270, w1), 'Sheet supply'),
      label(k.at(xw, 270, w1), 'Waste web'),
      ...(k.half ? [label(k.at(cx, top + 60, 0), 'Part')] : []),
      label(k.at(SL + 12, top + 70, F), 'Waste'),
    ],
    viewDir: V(0.24, 0.36, 0.9),
  };
}

