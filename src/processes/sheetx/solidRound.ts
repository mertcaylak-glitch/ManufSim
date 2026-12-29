/** Round parts of the sheet-forming gallery in 3D: dimpling, flaring, redrawing, segmented die, spinning, incremental forming (px of the drawings). */
import { flat, turned } from '../../core/carve3d';
import { arcPts } from '../../core/geometry2d';
import { kit3d, ring, type Kit } from '../../core/kit3d';
import { loopBody } from '../../core/machine3d';
import { DEG, clamp, linspace } from '../../core/numeric';
import { Q, pipe } from '../../core/parts3d';
import { V, behind, bladeX, disc, label, post, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, sphereSolid, translateMesh, type SolidOptions, type TriangleMesh } from '../../core/solid3d';
import { P, TAU } from '../../core/tech';
import { CSPIN, DIMPLE, FLARE, SEG, TSPIN, convSpinFrame, cx, dimpleFrame, flareFrame, segFrame, tubeSpinFrame } from './frames';
import { incrementalPose, redrawPose, smooth } from './poses';
import { around, cup3d, outline, plateY, ringY } from './tools3d';

// ───────────────────────────── dimpling ─────────────────────────────

export function dimplingBody(p: number, o: SolidOptions): Body {
  const { y0, Rd, r0, t } = DIMPLE;
  const Lf = Rd - r0;
  const Rp = Rd - t / 2 - 1;
  const { N, th } = dimpleFrame(p);
  const k = kit3d(1, cx, 130, o.cutaway);
  const [R, FLOOR] = [184, 268];
  const zf = o.cutaway ? 0 : 1;
  return {
    name: 'dimpling of a pierced sheet',
    parts: [
      { id: 'sheet', role: 'work', mesh: cup3d(k, cx, [P(R + 6, y0), P(Rd + 5, y0), P(Rd, y0 + 2 * Math.sin(th)), P(Rd - Lf * Math.cos(th), y0 + Lf * Math.sin(th))], t) },
      { id: 'die', role: 'die', mesh: turned(k, cx, [[P(R, y0 + t / 2), P(Rd + t / 2 + 6, y0 + t / 2), P(Rd + t / 2, y0 + t / 2 + 6), P(Rd + t / 2, 246), P(R, 246)]]) },
      { id: 'holder', role: 'tool', mesh: ringY(k, cx, Rd + 26, R, y0 - t / 2 - 18, y0 - t / 2) },
      { id: 'punch', role: 'mandrel', mesh: k.turn(cx, [P(0, N.y + Rp), ...arcPts(0, N.y, Rp, Math.PI / 2, 0, 24).slice(1), P(Rp, N.y - 84), P(0, N.y - 84)]) },
      { id: 'ram', role: 'ram', mesh: ringY(k, cx, 0, 34, N.y - 140, N.y - 84, 48) },
      { id: 'clamps', role: 'ram', mesh: mergeMeshes(around(k, cx, R - 26, 6, Math.PI / 6).map((q) => post(k, q.x, q.z, 7, y0 - t / 2 - 56, y0 - t / 2 - 18))) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([ringY(k, cx, Rd + 16, R + 14, 246, FLOOR), slab(k, cx - R - 36, FLOOR, cx + R + 36, FLOOR + 10, -R - 20, zf ? R + 20 : 70)]) },
    ],
    vectors: th > 0.02 && p < 0.97 ? [{ from: k.at(cx + 54, N.y - 176, 0), to: k.at(cx + 54, N.y - 104, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(cx + Rp - 6, N.y - 60, 0), 'Punch'),
      label(k.at(cx + 150, y0 - t / 2 - 9, zf ? 100 : 0), 'Blank holder'),
      label(k.at(cx + 140, 200, zf ? 119 : 0), 'Die'),
      label(k.at(cx - R - 2, y0, zf ? 40 : 0), 'Pierced sheet'),
    ],
    viewDir: V(0.24, 0.4, 0.88),
  };
}

// ───────────────────────────── flaring ─────────────────────────────

export function flaringBody(p: number, o: SolidOptions): Body {
  const { Rt, t, alpha } = FLARE;
  const f = flareFrame(p);
  const k = kit3d(1, cx, 130, o.cutaway);
  const FLOOR = 296;
  const tw = Math.tan(alpha);
  const big = 96;
  const n = Math.min(3, f.Lfl);
  const tube = [P(Rt, FLOOR - 14), P(Rt, f.yh + 4), P(Rt + n * Math.sin(alpha), f.yh - n * Math.cos(alpha)), P(f.tip.x - cx, f.tip.y)];
  const hole = ring(cx, 0, Rt + t / 2, 72);
  // two jaws with a joint in the middle
  const jaw = (s: 1 | -1) => flat(k, [quad(Math.min(cx + s * 0.8, cx + s * 150), -84, Math.max(cx + s * 0.8, cx + s * 150), 84)], [hole], 150, 250);
  const zf = o.cutaway ? 0 : 84;
  return {
    name: 'flaring of a tube end',
    parts: [
      { id: 'tube', role: 'work', mesh: cup3d(k, cx, tube, t) },
      { id: 'die-left', role: 'die', mesh: jaw(-1) },
      { id: 'die-right', role: 'die2', mesh: jaw(1) },
      { id: 'cone', role: 'tool', mesh: k.turn(cx, [P(0, f.ya), P(big * tw, f.ya - big), P(big * tw, f.ya - big - 12), P(0, f.ya - big - 12)]) },
      { id: 'ram', role: 'ram', mesh: ringY(k, cx, 0, 24, f.ya - big - 80, f.ya - big - 12, 48) },
      { id: 'screws', role: 'ram', mesh: mergeMeshes([-1, 1].map((s) => k.rod('x', cx + s * 150, cx + s * 206, 16, { y: 200 }))) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([plateY(k, cx - 196, cx + 196, 96, 250, 262, [ring(cx, 0, Rt + t)]), ...[-1, 1].flatMap((s) => [slab(k, cx + s * 206 - (s > 0 ? 0 : 22), 170, cx + s * 206 + (s > 0 ? 22 : 0), FLOOR, -40, o.cutaway ? 0 : 40), slab(k, cx + s * 170 - 10, 262, cx + s * 170 + 10, FLOOR, -92, -72)]), slab(k, cx - 246, FLOOR, cx + 246, FLOOR + 10, -120, 110)]) },
    ],
    vectors: [
      ...(p > 0.02 && p < 0.98 ? [{ from: k.at(cx + 44, f.ya - big - 92, 0), to: k.at(cx + 44, f.ya - big - 28, 0), kind: 'force' as const }] : []),
      { from: k.at(cx + 214, 142, 0), to: k.at(cx + 158, 142, 0), kind: 'force' as const },
      { from: k.at(cx - 214, 142, 0), to: k.at(cx - 158, 142, 0), kind: 'force' as const },
    ],
    labels: [
      label(k.at(cx + 110, 220, zf), 'Split clamping die'),
      label(k.at(cx - 52, f.ya - 74, 0), 'Conical punch'),
      label(k.at(cx, FLOOR - 24, zf ? Rt : -Rt), 'Tube'),
    ],
    viewDir: V(0.26, 0.42, 0.87),
  };
}

// ───────────────────────────── redrawing ─────────────────────────────

export function redrawingBody(p: number, o: SolidOptions): Body {
  const { yd, D1, D2, t, yb, half, sIn, sOut } = redrawPose(p);
  const k = kit3d(1, cx, 130, o.cutaway);
  const [R, FLOOR] = [150, 286];
  const zf = o.cutaway ? 0 : 1;
  const mid = [P(0, yb), ...half(1).map((q) => P(q.x - cx, q.y))];
  return {
    name: 'direct redrawing of a cup',
    parts: [
      { id: 'cup', role: 'work', mesh: cup3d(k, cx, mid, t) },
      { id: 'die', role: 'die', mesh: turned(k, cx, [[P(D2 / 2 + t, yd + 8), P(D2 / 2 + t + 2.3, yd + 2.3), P(D2 / 2 + t + 8, yd), P(R, yd), P(R, 262), P(D2 / 2 + t, 262)]]) },
      { id: 'sleeve', role: 'tool', mesh: ringY(k, cx, sIn, sOut, yd - t - 104, yd - t) },
      { id: 'punch', role: 'mandrel', mesh: k.turn(cx, [P(0, yb - t / 2 - 170), P(D2 / 2 - 1, yb - t / 2 - 170), P(D2 / 2 - 1, yb - t / 2 - 6), P(D2 / 2 - 2.8, yb - t / 2 - 1.8), P(D2 / 2 - 7, yb - t / 2), P(0, yb - t / 2)]) },
      { id: 'holder-plate', role: 'frame', mesh: ringY(k, cx, sIn, D1 / 2 + 34, yd - t - 120, yd - t - 104) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([ringY(k, cx, D2 / 2 + 16, R + 16, 262, FLOOR), slab(k, cx - R - 40, FLOOR, cx + R + 40, FLOOR + 10, -R - 26, zf ? R + 26 : 70)]) },
    ],
    vectors: p > 0.06 && p < 0.94 ? [{ from: k.at(cx + 30, yb - t / 2 - 236, 0), to: k.at(cx + 30, yb - t / 2 - 178, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(cx + (zf ? D1 / 2 + 20 : (sIn + sOut) / 2), zf ? yd - t - 112 : yd - 80, zf ? 60 : 0), 'Holding sleeve'),
      label(k.at(cx + 120, 210, zf ? 90 : 0), 'Die'),
      label(k.at(cx - 40, yb - t / 2 - 150, zf ? 40 : 0), 'Punch'),
      ...(o.cutaway ? [label(k.at(cx - D2 / 2 - t / 2, Math.max(yd + 4, yb - 14), 0), 'Cup')] : []),
    ],
    viewDir: V(0.24, 0.38, 0.89),
  };
}

// ───────────────────────────── segmented die ─────────────────────────────

export function segmentedBody(p: number, o: SolidOptions): Body {
  const { R0, rIn, n } = SEG;
  const f = segFrame(p);
  const k = kit3d(1, cx, 170, o.cutaway);
  const S = (r: number) => r * 1.42;
  const [yT, yB, FLOOR] = [96, 236, 352];
  const yMid = (yT + yB) / 2;
  const ta = Math.tan(14 * DEG);
  const dz = S(f.delta) / ta;
  /** Distance of the inner faces of the closed segments from the axis; the cone has the same taper. */
  const taper = (y: number) => S(rIn) - 1 - (y - yMid) * ta;
  const cut = (m: TriangleMesh) => (o.cutaway ? behind(k, m) : m);
  const span = TAU / n;
  const w = span / 2 - 0.02;
  const segs = Array.from({ length: n }, (_, i) => {
    const mid = i * span;
    const [ox, oz] = [S(f.delta) * Math.cos(mid), S(f.delta) * Math.sin(mid)];
    const row = (y: number) => {
      const a = taper(y);
      const inner = [w, -w].map((d) => ({ x: a * Math.cos(mid) - a * Math.tan(d) * Math.sin(mid), z: a * Math.sin(mid) + a * Math.tan(d) * Math.cos(mid) }));
      const outer = linspace(-w, w, 13).map((d) => ({ x: S(R0) * Math.cos(mid + d), z: S(R0) * Math.sin(mid + d) }));
      return [...outer, ...inner].map((q) => k.at(cx + q.x + ox, y, q.z + oz));
    };
    return cut(loopBody([yT, yB].map(row), true));
  });
  const coneRow = (y: number) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) * span; const r = (taper(y) - 0.3) / Math.cos(Math.PI / n); return k.at(cx + r * Math.cos(a), y + dz, r * Math.sin(a)); });
  const cone = cut(loopBody([yT - 58, yB - 4].map(coneRow), true));
  const arrows = [0, 2, 4, 6].map((i) => i * span);
  const rA = S(R0 + f.delta);
  return {
    name: 'expanding a ring with a segmented die',
    parts: [
      { id: 'ring', role: 'work', mesh: ringY(k, cx, S(f.R) + 0.2, S(f.R + f.thick), yT + 12, yB - 12, 96) },
      { id: 'segments', role: 'tool', mesh: mergeMeshes(segs.filter((_, i) => i % 2 === 0)) },
      { id: 'segments-b', role: 'die2', mesh: mergeMeshes(segs.filter((_, i) => i % 2 === 1)) },
      { id: 'cone', role: 'brass', mesh: cone },
      { id: 'ram', role: 'ram', mesh: ringY(k, cx, 0, 26, yT - 130 + dz, yT - 58 + dz, 48) },
      { id: 'table', role: 'frame', mesh: mergeMeshes([ringY(k, cx, 62, 176, yB + 0.4, yB + 14), ...around(k, cx, 156, 4, Math.PI / 4).map((q) => post(k, q.x, q.z, 9, yB + 14, FLOOR)), slab(k, cx - 196, FLOOR, cx + 196, FLOOR + 10, -180, o.cutaway ? 60 : 180)]) },
    ],
    vectors: f.delta > 0.2 && f.delta < 0.2 * R0 - 0.2 ? [
      ...arrows.filter((a) => !o.cutaway || Math.sin(a) < 0.1).map((a) => ({ from: k.at(cx + (rA - 40) * Math.cos(a), yT - 10, (rA - 40) * Math.sin(a)), to: k.at(cx + (rA - 4) * Math.cos(a), yT - 10, (rA - 4) * Math.sin(a)), kind: 'velocity' as const })),
      { from: k.at(cx + 46, yT - 128 + dz, 0), to: k.at(cx + 46, yT - 74 + dz, 0), kind: 'force' as const },
    ] : [],
    labels: [
      label(k.at(cx - 8, yT - 40 + dz, o.cutaway ? 0 : 40), 'Cone'),
      label(k.at(cx + S(R0 + f.delta) - 18, yT, o.cutaway ? -6 : 10), 'Segments'),
      label(k.at(cx + S(f.R + f.thick) * 0.8, yB - 34, o.cutaway ? -S(f.R + f.thick) * 0.6 : S(f.R + f.thick) * 0.6), 'Ring'),
    ],
    viewDir: V(0.26, 0.52, 0.82),
  };
}

// ───────────────────────────── spinning ─────────────────────────────

/** Bars on a body that turns about the horizontal line yc; when cut open only those behind the section. */
function turnBars(k: Kit, yc: number, x0: number, x1: number, r0: number, r1: number, rev: number, n = 3, w = 3): TriangleMesh {
  return mergeMeshes(Array.from({ length: n }, (_, i) => TAU * (rev + i / n)).filter((a) => !k.half || Math.sin(a) < -0.03).map((a) => bladeX(k, yc, x0, x1, r0, r1, a, w)));
}
/** Lathe bed with headstock and tailstock. */
function spinLathe(k: Kit, yc: number, xh: number, xt: number, xe: number, floor: number): TriangleMesh {
  return mergeMeshes([slab(k, xh - 84, yc - 74, xh, floor - 22, -76, k.half ? 0 : 76), slab(k, xt, yc - 34, xt + 60, floor - 22, -44, k.half ? 0 : 44), slab(k, xh - 100, floor - 22, xe, floor, -76, 76)]);
}

export function convSpinningBody(p: number, o: SolidOptions): Body {
  const { cy, xb, Rm, t } = CSPIN;
  const f = convSpinFrame(p);
  const k = kit3d(1, 390, cy, o.cutaway);
  const w = kit3d(1, 390, cy, false);
  const FLOOR = cy + 158;
  const rev = 7 * p;
  const c = P(f.tool.x, cy - f.tool.y); // nose of the roller
  const Rr = 30;
  const yr = c.y - (Rr - 10); // axis of the roller, along the spindle
  const roller = [P(c.x - 5, 0), P(c.x - 5, Rr - 14), ...linspace(-Math.PI * 0.86, -Math.PI * 0.14, 13).map((a) => P(c.x + 10 * Math.cos(a), Rr - 10 - 10 * Math.sin(a))), P(c.x + 5, Rr - 14), P(c.x + 5, 0)];
  const spinR = (rev * f.tool.y) / Rr;
  return {
    name: 'conventional spinning over a mandrel',
    parts: [
      { id: 'sheet', role: 'copper', mesh: k.turnX(cy, outline(f.mer, t).map((q) => P(q.x, Math.max(0, q.y))), 72) },
      { id: 'mandrel', role: 'mandrel', mesh: k.turnX(cy, [P(130, 0), P(xb - 0.3, 0), P(xb - 0.3, Rm - 0.3), P(130, Rm - 0.3)]) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes([turnBars(k, cy, 134, 300, Rm - 1.4, Rm + 0.2, rev), turnBars(k, cy, xb + t - 0.2, xb + t + 0.7, 36, 43, rev, 3, 5)]) },
      { id: 'pad', role: 'die2', mesh: k.turnX(cy, disc(xb + t, xb + t + 26, 32)) },
      { id: 'tailstock', role: 'ram', mesh: k.turnX(cy, disc(xb + t + 26, 610, 12), 36) },
      { id: 'roller', role: 'tool', mesh: w.turnX(yr, roller, 56) },
      { id: 'roller-mark', role: 'insert', edges: false, mesh: mergeMeshes([0, 0.5].map((q) => bladeX(w, yr, c.x + 5, c.x + 5.8, 7, 15, -TAU * (spinR + q), 3))) },
      { id: 'tool-arm', role: 'ram', mesh: mergeMeshes([w.rod('x', c.x - 12, c.x + 46, 5, { y: yr }), slab(w, c.x + 26, yr - 14, c.x + 46, yr + 14, -12, 12), pipe(w, [Q(c.x + 36, yr, 0), Q(c.x + 66, yr - 60, 0)], 9, 16)]) },
      { id: 'machine', role: 'frame', mesh: spinLathe(k, cy, 130, 600, 690, FLOOR) },
    ],
    vectors: [{ from: k.at(596, cy - 46, 0), to: k.at(546, cy - 46, 0), kind: 'force' }],
    labels: [
      label(k.at(210, cy + 26, o.cutaway ? 0 : 34), 'Mandrel (form block)'),
      label(k.at(xb + t, cy + Rm - 8, o.cutaway ? -2 : 12), 'Blank'),
      label(k.at(xb + t + 16, cy + 22, o.cutaway ? 0 : 22), 'Tailstock pressure pad'),
      label(w.at(c.x + 4, yr - 12, 8), 'Spinning roller'),
    ],
    viewDir: V(0.42, 0.34, 0.84),
  };
}

export function tubeSpinningBody(p: number, o: SolidOptions): Body {
  const { cy, Rm, t0, t1, x0 } = TSPIN;
  const f = tubeSpinFrame(p);
  const k = kit3d(1, 380, cy, o.cutaway);
  const w = kit3d(1, 380, cy, false);
  const FLOOR = cy + 176;
  const rev = p * 9;
  const thick = f.Lrem > 0.5;
  const mer = [P(x0, Rm), P(x0, Rm + t1), P(Math.max(x0, f.xr), Rm + t1), ...(thick ? [P(Math.min(f.front, f.xr + 12), Rm + t0)] : []), P(f.front, Rm + (thick ? t0 : t1)), P(f.front, Rm)];
  const Rr = 34;
  const sides = [-1, 1] as const;
  const yr = (s: 1 | -1) => cy + s * (Rm + t1 + Rr + 0.3);
  // the nose of the rollers has the slope of the thinning zone
  const shape = [P(-18, 0), P(-18, Rr - 8), P(-11, Rr - 1.4), P(-3, Rr), P(0, Rr), P(14, Rr - 8.2), P(20, Rr - 16), P(20, 0)].map((q) => P(q.x + f.xr, q.y));
  const spinR = (rev * (Rm + t1)) / Rr;
  return {
    name: 'tube spinning, external flow forming',
    parts: [
      { id: 'tube', role: 'work', mesh: k.turnX(cy, mer, 80) },
      { id: 'mandrel', role: 'mandrel', mesh: k.turnX(cy, disc(x0, 672, Rm - 0.3)) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes([turnBars(k, cy, Math.min(660, f.front + 6), 668, Rm - 1.4, Rm + 0.2, rev), turnBars(k, cy, Math.max(x0 + 2, f.xr + 13), f.front - 1, Rm + (thick ? t0 : t1) - 1, Rm + (thick ? t0 : t1) + 0.4, rev, 3, 2)]) },
      { id: 'rollers', role: 'brass', mesh: mergeMeshes(sides.map((s) => w.turnX(yr(s), shape, 60))) },
      { id: 'roller-marks', role: 'tool', edges: false, mesh: mergeMeshes(sides.flatMap((s) => [0, 0.5].map((q) => bladeX(w, yr(s), f.xr + 20, f.xr + 20.8, 9, 17, -TAU * (spinR + q), 3)))) },
      { id: 'axles', role: 'ram', mesh: mergeMeshes(sides.map((s) => w.rod('x', f.xr - 34, f.xr + 34, 7, { y: yr(s) }))) },
      { id: 'carriage', role: 'die', mesh: mergeMeshes([...sides.flatMap((s) => [-34, 26].map((d) => slab(w, f.xr + d, yr(s) - 12, f.xr + d + 8, yr(s) + 12, -96, 10))), slab(w, f.xr - 40, yr(-1) - 26, f.xr + 40, yr(1) + 26, -112, -96)]) },
      { id: 'machine', role: 'frame', mesh: mergeMeshes([slab(k, x0 - 84, cy - 70, x0, FLOOR - 20, -70, o.cutaway ? 0 : 70), slab(k, 672, cy - 30, 712, FLOOR - 20, -40, o.cutaway ? 0 : 40), slab(k, x0 - 100, FLOOR - 20, 726, FLOOR, -124, 80)]) },
    ],
    vectors: f.Lrem > 1 ? [{ from: k.at(f.xr + 54, yr(-1), 0), to: k.at(f.xr + 104, yr(-1), 0), kind: 'velocity' }] : [],
    labels: [
      label(w.at(f.xr - 4, yr(-1) - 20, 24), 'Rollers'),
      label(k.at(630, cy + 20, o.cutaway ? 0 : 36), 'Mandrel'),
      label(k.at(Math.max(x0 + 14, f.xr - 40), cy + Rm + t1 / 2, o.cutaway ? 0 : 6), 'Thinned wall'),
    ],
    viewDir: V(0.4, 0.34, 0.85),
  };
}

// ───────────────────────────── incremental forming ─────────────────────────────

export function incrementalBody(p: number, o: SolidOptions): Body {
  const { y0, R0, Z, psi, turns, t0, pp, z, rC, x0, tipY } = incrementalPose(p);
  const k = kit3d(1, x0, 150, o.cutaway);
  const w = kit3d(1, x0, 150, false);
  const FLOOR = y0 + 204;
  const h = t0 / 2;
  const prof = z > 0.5 ? [P(R0 + 50, y0), P(R0, y0), P(rC, y0 + z), P(0, y0 + z)] : [P(R0 + 50, y0), P(0, y0)];
  // on the wall the thickness measured upright stays t₀, which is the sine law t = t₀·cos ψ
  const sheet = [...prof.map((q) => P(q.x, q.y - h)), ...[...prof].reverse().map((q) => P(q.x, q.y + h))];
  const at = (q: number) => { const r = R0 - (Z * q) / Math.tan(psi) - 0.4; const a = TAU * turns * q; return Q(x0 + r * Math.cos(a), y0 + Z * q - h - 0.5, r * Math.sin(a)); };
  const runs: ReturnType<typeof at>[][] = [[]];
  for (const q of linspace(0, pp, Math.max(2, Math.ceil(turns * pp * 40)))) { const v = at(q); if (!o.cutaway || v.z <= 0) runs[runs.length - 1].push(v); else if (runs[runs.length - 1].length) runs.push([]); }
  const phi = TAU * turns * pp;
  const rT = rC - 9 * Math.tan(psi / 2) - 0.4; // the ball rolls in the corner of wall and floor
  const c = Q(x0 + rT * Math.cos(phi), tipY, rT * Math.sin(phi));
  const front = o.cutaway ? smooth(clamp(Math.sin(phi) * 3, 0, 1)) : 0;
  const glass = front > 0.01 ? { opacity: 1 - 0.86 * front } : {};
  return {
    name: 'single-point incremental forming',
    parts: [
      { id: 'sheet', role: 'work', mesh: turned(k, x0, [sheet], [], { seg: 96 }) },
      { id: 'path', role: 'insert', edges: false, mesh: mergeMeshes(runs.filter((r) => r.length > 1).map((r) => pipe(w, r, 0.9, 6))) },
      { id: 'tool', role: 'brass', ...glass, mesh: mergeMeshes([translateMesh(sphereSolid({ r: 9 }), w.X(c.x), w.Y(c.y), c.z), turnAt(w, c.x, c.z, quad(0, c.y - 96, 7, c.y), true, 28)]) },
      { id: 'spindle', role: 'ram', ...glass, mesh: turnAt(w, c.x, c.z, [P(0, c.y - 150), P(20, c.y - 150), P(20, c.y - 106), P(11, c.y - 92), P(0, c.y - 92)], true, 40) },
      { id: 'clamp-ring', role: 'die', mesh: ringY(k, x0, R0 + 3, R0 + 54, y0 - 19, y0 - h, 90) },
      { id: 'backing-ring', role: 'die2', mesh: ringY(k, x0, R0 + 3, R0 + 54, y0 + h, y0 + 19, 90) },
      { id: 'bolts', role: 'ram', mesh: mergeMeshes(around(k, x0, R0 + 32, 12, Math.PI / 12).map((q) => post(k, q.x, q.z, 6, y0 - 27, y0 - 19))) },
      { id: 'frame', role: 'frame', mesh: mergeMeshes([...around(k, x0, R0 + 32, 6, Math.PI / 6).map((q) => post(k, q.x, q.z, 11, y0 + 19, FLOOR)), ringY(k, x0, 0, R0 + 66, FLOOR, FLOOR + 10, 90)]) },
    ],
    vectors: pp < 0.999 ? [{ from: w.at(c.x + 30 * Math.sin(phi), c.y - 120, c.z - 30 * Math.cos(phi)), to: w.at(c.x - 34 * Math.sin(phi), c.y - 120, c.z + 34 * Math.cos(phi)), kind: 'velocity' }] : [],
    labels: [
      label(k.at(x0 + R0 + 30, y0 - 12, o.cutaway ? 0 : 60), 'Clamping frame'),
      label(w.at(c.x, c.y - 60, c.z), 'Hemispherical tool'),
      ...(z > 22 ? [label(k.at(x0 - (R0 + rC) / 2, y0 + z / 2, o.cutaway ? 0 : 2), 'Wall')] : []),
    ],
    viewDir: V(0.22, 0.56, 0.8),
  };
}
