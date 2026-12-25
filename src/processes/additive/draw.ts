/**
 * Technical drawing of the additive variants. Kinematics come from scene.ts (tested); the footprint a = √(V/H), the
 * road width h, layer Δz, scan speed v_s and the time per layer change are the inputs of compute().
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp } from '../../core/numeric';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, box, circ, clipTo, dim, flow, inset, lead, line, mod, poly, roll, scaleBar, swarf, txt, vec } from '../../core/tech';
import { BED, FIL, SHEET, beadScale, fffFrame, lpbfFrame, raster, rasterAt, stageEnds, type AmValues, type FffFrame, type LpbfFrame } from './scene';

export const W = SHEET.W;
const H = SHEET.H;
const MW = SHEET.main;
const PX = SHEET.px;
const PW = SHEET.pw;

export interface AmDrawing extends Scene {
  H: number;
  scale: string;
}

const E = (w = 1.1) => ({ stroke: 'edge' as const, w });
const mm = (v: number) => `${fmt(v, 3)} mm`;
const LASER: Fill = 'rgb(214 48 40)';
const GLASS: Fill = 'rgb(196 222 236)';

/** Section hatching drawn as lines over the part colour, fixed to o. */
function hatch(pts: Pt[], o: Pt, deg = 45, pitch = 5, op = 0.5): Shape {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const d = P(Math.cos(deg * DEG), Math.sin(deg * DEG));
  const n = P(-d.y, d.x);
  const cs = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)].map((c) => (c.x - o.x) * n.x + (c.y - o.y) * n.y);
  const L = Math.hypot(x1 - x0, y1 - y0) + 4;
  const mid = P((x0 + x1) / 2, (y0 + y1) / 2);
  const out: Shape[] = [];
  for (let i = Math.floor(Math.min(...cs) / pitch); i <= Math.ceil(Math.max(...cs) / pitch); i++) {
    const b = P(o.x + n.x * i * pitch, o.y + n.y * i * pitch);
    const t = (mid.x - b.x) * d.x + (mid.y - b.y) * d.y;
    const m = P(b.x + d.x * t, b.y + d.y * t);
    out.push(line([P(m.x - d.x * L, m.y - d.y * L), P(m.x + d.x * L, m.y + d.y * L)], 'edge', 0.55, { op }));
  }
  return clipTo(pts, out);
}
const sect = (pts: Pt[], fill: Fill, o: Pt, deg = 45, pitch = 5): Shape[] => [poly(pts, fill), hatch(pts, o, deg, pitch), poly(pts, 'none', E())];
const glow = (c: Pt, r: number): Shape => circ(c, r, { g: 'rad', c, r, stops: [[0, '#fff6da', 1], [0.3, '#ffd27a', 0.9], [0.7, '#f08a2c', 0.35], [1, '#f08a2c', 0]] });
const main = (shapes: Shape[]): Shape => clipTo(rect(0, 0, MW, H), shapes);

/** Bead section: rectangle with rounded sides (stadium), w × t px. */
function bead(cx: number, yb: number, w: number, t: number): Pt[] {
  const r = Math.min(t / 2, w / 2);
  return [...arcPts(cx + w / 2 - r, yb - t / 2, r, Math.PI / 2, -Math.PI / 2, 8), ...arcPts(cx - w / 2 + r, yb - t / 2, r, -Math.PI / 2, -Math.PI * 1.5, 8)];
}

// ───────────────────────────── FFF ─────────────────────────────

/** Roads of one layer that already cross the section y = a/2, as x-centres (mm). */
function crossed(g: AmValues, s: number, complete: boolean): number[] {
  const r = raster(g.a, g.h);
  const hh = r.hh;
  const out: number[] = [];
  const side = g.a - hh;
  if (complete || s >= side * 1.5) out.push(g.a - hh / 2);
  if (complete || s >= side * 3.5) out.push(hh / 2);
  const t = s - r.Lper - r.link - r.Lroad / 2;
  const n = complete ? r.nr : clamp(Math.floor(t / (r.Lroad + hh)) + 1, 0, r.nr);
  for (let i = 0; i < n; i++) out.push(1.5 * hh + i * hh);
  return out;
}

function fffMain(g: AmValues, f: FffFrame): Shape[] {
  const k = 6;
  const x0 = 236 - (g.a * k) / 2;
  const yT = 318;
  const t = g.dz * k;
  const hx = x0 + f.x * k;
  const tip = yT - f.zTip * t;
  const Z = (zmm: number) => tip - zmm * k;
  const X = (xmm: number) => hx + xmm * k;
  const out: Shape[] = [];
  // part, sectioned at mid-depth: completed layers, then layer n and n + 1 as their roads cross the section
  const below = (g.n - 1) * g.dz * k;
  const plate = yT + below;
  out.push(box(x0, yT, g.a * k, Math.min(plate, H + 4) - yT, 'work', E()));
  const m = Math.max(1, Math.ceil(3 / t));
  for (let j = 1; yT + j * m * t < Math.min(plate, H); j++) out.push(line([P(x0, yT + j * m * t), P(x0 + g.a * k, yT + j * m * t)], 'shade', 0.5, { op: 0.45 }));
  if (plate < H) out.push(box(x0 - 60, plate, g.a * k + 120, 14, 'die2', E()));
  const layerRoads = (L: 0 | 1, xsMm: number[]) => {
    for (const xm of xsMm) out.push(box(x0 + (xm - g.h / 2) * k, yT - (L + 1) * t, g.h * k, t, 'work', { stroke: 'edge', w: 0.5 }));
  };
  layerRoads(0, crossed(g, f.s, f.layer === 1));
  if (f.layer === 1 && f.extruding) layerRoads(1, crossed(g, f.s, false));
  // hot end in section
  const fw = Math.max(0.5, 1.25 * g.h);
  const ro = g.h / 2;
  const nozzle = (sg: 1 | -1): Pt[] => [P(X(sg * ro), Z(0)), P(X(sg * fw), Z(0)), P(X(sg * 3), Z(2)), P(X(sg * 3.5), Z(2)), P(X(sg * 3.5), Z(4.5)), P(X(sg * 2.6), Z(4.5)), P(X(sg * 2.6), Z(9.5)), P(X(sg * 1), Z(9.5)), P(X(sg * 1), Z(1.5)), P(X(sg * ro), Z(0.6))];
  const block = (sg: 1 | -1): Pt[] => [P(X(sg * 2.6), Z(4.5)), P(X(sg < 0 ? -8 : 10), Z(4.5)), P(X(sg < 0 ? -8 : 10), Z(14.5)), P(X(sg * 1.6), Z(14.5)), P(X(sg * 1.6), Z(9.5)), P(X(sg * 2.6), Z(9.5))];
  const brk = (sg: 1 | -1): Pt[] => [P(X(sg * 1), Z(9.5)), P(X(sg * 1.6), Z(9.5)), P(X(sg * 1.6), Z(17)), P(X(sg * 1), Z(17))];
  // melt from the melt front down to the orifice
  out.push(poly([P(X(-0.875), Z(12.5)), P(X(0.875), Z(12.5)), P(X(1), Z(9.5)), P(X(1), Z(1.5)), P(X(ro), Z(0.6)), P(X(ro), Z(0)), P(X(-ro), Z(0)), P(X(-ro), Z(0.6)), P(X(-1), Z(1.5)), P(X(-1), Z(9.5))], 'polymelt'));
  for (const sg of [-1, 1] as const) out.push(...sect(block(sg), 'frame', P(hx, Z(4.5)), 45, 6), ...sect(nozzle(sg), 'brass', P(hx, Z(0)), -45, 4), ...sect(brk(sg), 'steel', P(hx, Z(9.5)), 45, 3));
  out.push(circ(P(X(5.6), Z(9.5)), 3 * k, 'heat', E(0.9)), circ(P(X(-5), Z(12)), 1 * k, 'steel', E(0.7)));
  // heat sink with fins, filament, drive gears
  for (let zf = 17; zf < 33; zf += 2) for (const sg of [-1, 1]) out.push(box(Math.min(X(sg * 1), X(sg * 11)), Z(zf + 1), 10 * k, k, 'frame', E(0.7)));
  out.push(box(X(-2.2), Z(33), 1.2 * k, 16 * k, 'frame', E(0.7)), box(X(1), Z(33), 1.2 * k, 16 * k, 'frame', E(0.7)));
  out.push(box(X(-0.875), 0, 1.75 * k, Z(12.5), 'work', E(0.9)));
  // index marks on the filament travel down with it (filament pushed in = road volume / filament area)
  for (let j = 0; j < 20; j++) {
    const zz = 12.5 + j * 3 + mod(-f.filament, 3);
    if (zz > 13 && Z(zz) > 0) out.push(line([P(X(-0.875), Z(zz)), P(X(0.875), Z(zz))], 'shade', 0.8, { op: 0.7 }));
  }
  const rg = 4.5;
  const zg = 33 + 2 + rg;
  const deg = ((f.filament / rg) * 180) / Math.PI;
  out.push(...roll(P(X(-(rg + 0.875)), Z(zg)), rg * k, deg, { fill: 'steel', marks: 3 }), ...roll(P(X(rg + 0.875), Z(zg)), rg * k, -deg, { fill: 'steel', marks: 3 }));
  // annotation on the free side of the head, fan air from the other side
  const sg = hx < 240 ? 1 : -1;
  out.push(vec(P(X(-sg * 24), Z(25)), P(X(-sg * 12), Z(25)), 'velocity'), txt(X(-sg * 18), Z(25) - 6, 'fan air', 'middle', 'note'));
  const an = sg > 0 ? 'start' : 'end';
  const tx = (d: number) => X(sg * d);
  out.push(lead(P(X(sg * 0.875), 14), P(tx(9), 14), `Filament Ø${FIL} mm`, an));
  out.push(lead(P(X(sg * (2 * rg)), Z(zg)), P(tx(14), Z(zg) + 4), 'Drive gears', an));
  out.push(lead(P(X(sg * 10), Z(26)), P(tx(15), Z(26) + 4), 'Heat sink', an));
  out.push(lead(P(X(sg > 0 ? 10 : -8), Z(12)), P(tx(15), Z(12) + 4), 'Heater block', an));
  out.push(lead(P(X(sg * 3.2), Z(3)), P(tx(15), Z(3) + 4), `Nozzle, Ø ≈ h = ${mm(g.h)}`, an));
  out.push(lead(P(x0 + g.a * k - 8, Math.min(plate, H) - 30), P(x0 + g.a * k + 16, Math.min(plate, H) - 42), 'Part, cut at mid-depth', 'start'), txt(x0 + g.a * k + 16, Math.min(plate, H) - 29, `a = ${mm(g.a)}`, 'start', 'note'));
  out.push(...scaleBar(472, 360, k, 70));
  return out;
}

/** Section across the roads around the nozzle, to scale (camera follows the nozzle). */
function fffBeadPanel(g: AmValues, f: FffFrame): Shape[] {
  const x = PX;
  const y = 10;
  const w = PW;
  const h = 166;
  const k1 = beadScale(g);
  const bw = g.h * k1;
  const t = g.dz * k1;
  const xc = x + w / 2;
  const y1 = y + 124;
  const X = (xm: number) => xc + (xm - f.x) * k1;
  const out: Shape[] = [];
  const all = crossed(g, 0, true);
  const vis = (xm: number) => X(xm) > x - bw && X(xm) < x + w + bw;
  const left = X(0);
  const right = X(g.a);
  // layers n − 2, n − 1 complete
  for (const L of [-2, -1]) for (const xm of all) if (vis(xm)) out.push(poly(bead(X(xm), y1 + (L + 1) * t, bw * 1.02, t), 'work', E(0.8)));
  if (left > x) out.push(line([P(left, y1 - 3 * t - 30), P(left, y + h)], 'muted', 0.6, { dash: '3 3' }));
  if (right < x + w) out.push(line([P(right, y1 - 3 * t - 30), P(right, y + h)], 'muted', 0.6, { dash: '3 3' }));
  const lay = (L: 0 | 1, s: number, complete: boolean) => {
    for (const xm of crossed(g, s, complete)) if (vis(xm)) out.push(poly(bead(X(xm), y1 - L * t, bw * 1.02, t), 'work', E(0.8)));
  };
  lay(0, f.s, f.layer === 1);
  if (f.layer === 1 && f.extruding) lay(1, f.s, false);
  // road being laid in front of / behind the section
  const tipY = y1 - f.zTip * t;
  if (f.extruding) out.push(poly(bead(xc, tipY + t, bw, t), 'polymelt', { stroke: 'edge', w: 0.8, dash: '3 2', op: 0.7 }));
  // nozzle tip
  const fw = Math.max(0.5, 1.25 * g.h) * k1;
  const ro = bw / 2;
  for (const sg of [-1, 1] as const) {
    const pts = [P(xc + sg * ro, tipY), P(xc + sg * fw, tipY), P(xc + sg * (fw + 44), tipY - 44), P(xc + sg * ro, tipY - 44)];
    out.push(...sect(pts, 'brass', P(xc, tipY), -45, 4));
  }
  out.push(box(xc - ro, tipY - 44, 2 * ro, 44, 'polymelt'));
  if (f.extruding) {
    const c = P(xc, tipY - 22);
    out.push(circ(c, 6, 'bg', { stroke: 'velocity', w: 1.2 }));
    if (f.road >= 0 && f.dir < 0) out.push(circ(c, 1.8, 'velocity'));
    else out.push(line([P(c.x - 4, c.y - 4), P(c.x + 4, c.y + 4)], 'velocity', 1.2), line([P(c.x - 4, c.y + 4), P(c.x + 4, c.y - 4)], 'velocity', 1.2));
  }
  // dimensions on a finished bead of layer n − 1
  const ref = all.filter((xm) => X(xm) > x + 20 && X(xm) < xc - fw - bw).pop();
  if (ref !== undefined) {
    out.push(dim(P(X(ref) - bw / 2, y1 + 4), P(X(ref) + bw / 2, y1 + 4), -6, `h = ${mm(g.h)}`));
    out.push(dim(P(X(ref) - bw / 2 - 4, y1 - t), P(X(ref) - bw / 2 - 4, y1), 8, ''), txt(X(ref) - bw / 2 - 14, y1 - t / 2 + 4, `Δz = ${mm(g.dz)}`, 'end', 'note'));
  }
  out.push(...scaleBar(x + w - 10, y + h - 8, k1, 70));
  out.push(txt(x + 8, y + 30, f.extruding ? (f.road >= 0 ? `road ${f.road + 1} of ${raster(g.a, g.h).nr}, ${f.dir < 0 ? '⊙ out of' : '⊗ into'} the page` : 'perimeter road') : 'Z step: nozzle rises by Δz', 'start', 'note'));
  return inset(x, y, w, h, 'Roads across the section, to scale', out);
}

function fffPlanPanel(g: AmValues, f: FffFrame): Shape[] {
  const x = PX;
  const y = 186;
  const w = PW;
  const h = 176;
  const r = raster(g.a, g.h);
  const hh = r.hh;
  const S = 128;
  const k2 = S / g.a;
  const X = (xm: number) => x + 16 + xm * k2;
  const Y = (ym: number) => y + 30 + (g.a - ym) * k2;
  const out: Shape[] = [box(X(0), Y(g.a), S, S, f.layer === 1 ? 'work' : 'bg', { stroke: 'muted', w: 0.8, dash: '3 2', op: f.layer === 1 ? 0.35 : 1 })];
  const s = f.extruding ? f.s : f.layer === 1 ? 0 : r.L;
  const sw = Math.max(1, hh * k2);
  // perimeter done
  const per = Math.min(s, r.Lper);
  const pp: Pt[] = [];
  for (let q = 0; q <= per + 1e-9; q += Math.max(per / 40, 1e-6)) {
    const at = rasterAtMm(g, q);
    pp.push(P(X(at.x), Y(at.y)));
  }
  if (per > 0) out.push(line(pp, 'work', sw, { op: 0.95 }), line(pp, 'edge', 0.6));
  // infill: finished roads as one area, the current road as a growing strip
  if (s > r.Lper + r.link) {
    const pos = rasterAtMm(g, s);
    const done = Math.max(0, pos.road);
    if (done > 0) out.push(box(X(hh), Y(g.a - hh), done * hh * k2, (g.a - 2 * hh) * k2, 'work', { stroke: 'edge', w: 0.5 }));
    if (hh * k2 >= 3) for (let i = 1; i < done; i++) out.push(line([P(X(hh + i * hh), Y(g.a - hh)), P(X(hh + i * hh), Y(hh))], 'shade', 0.5, { op: 0.6 }));
    const y0 = pos.dir > 0 ? 1.5 * hh : pos.y;
    const y1 = pos.dir > 0 ? pos.y : g.a - 1.5 * hh;
    out.push(box(X(hh + done * hh), Y(y1), hh * k2, Math.max(0, (y1 - y0) * k2), 'work', { stroke: 'edge', w: 0.5 }));
  }
  out.push(circ(P(X(f.x), Y(f.y)), 3.6, 'force', { stroke: 'bg', w: 1 }));
  out.push(line([P(X(0) - 6, Y(g.a / 2)), P(X(g.a), Y(g.a / 2))], 'muted', 0.7, { dash: '6 3 1 3' }), txt(X(0) - 7, Y(g.a / 2) + 3, 'A', 'end', 'note'));
  const tx = x + 16 + S + 12;
  out.push(
    txt(tx, y + 40, `a = √(V/H)`, 'start', 'note'),
    txt(tx, y + 53, `= ${mm(g.a)}`, 'start', 'note'),
    txt(tx, y + 72, `${r.nr} roads,`, 'start', 'note'),
    txt(tx, y + 85, `h = ${mm(g.h)}`, 'start', 'note'),
    txt(tx, y + 104, `path ${fmt(r.L, 3)} mm`, 'start', 'note'),
    txt(tx, y + 117, `= ${fmt(r.L / g.vs, 3)} s at v_s`, 'start', 'note'),
    txt(tx, y + 136, `layer ${g.n + f.layer} of ${g.N}`, 'start', 'note'),
    txt(tx, y + 155, 'A–A: main section', 'start', 'note'),
  );
  return inset(x, y, w, h, 'Plan of the layer: perimeter, then raster', out);
}

const rasterAtMm = (g: AmValues, s: number) => rasterAt(g.a, g.h, s);

// ───────────────────────────── LPBF ─────────────────────────────

function lpbfMain(g: AmValues, f: LpbfFrame, progress: number): Shape[] {
  const L = BED.L;
  const yb = BED.y;
  const [d0, d1] = BED.doseX;
  const [b0, b1] = BED.buildX;
  const [o0, o1] = BED.overX;
  const out: Shape[] = [];
  // chamber
  out.push(box(8, 100, 8, 268, 'die', E()), box(468, 100, 8, 268, 'die', E()), box(8, 96, 212, 8, 'die', E()), box(280, 96, 196, 8, 'die', E()), box(220, 97, 60, 6, GLASS, E(0.7)));
  for (const [a, b] of [[16, d0], [d1, b0], [b1, o0], [o1, 468]] as const) out.push(box(a, yb, b - a, 132, 'die', E()));
  // dosing well: powder column, piston
  const dropNow = f.phase === 'scan' ? 1 : f.lowered - f.layer;
  const yDose = 346 - f.dosed * L;
  out.push(box(d0, yb, d1 - d0, yDose - yb, 'powder', E(0.6)), box(d0, yDose, d1 - d0, 10, 'die2', E()), box((d0 + d1) / 2 - 8, yDose + 10, 16, 368 - yDose, 'steel', { cyl: 'y', ...E(0.8) }));
  // build well: platform, part and powder
  const yPlat = yb + 112 + (f.layer + dropNow) * L;
  const surf = (xx: number) => (xx <= f.laidTo ? yb : yb + dropNow * L);
  const xs = Array.from({ length: 37 }, (_, i) => lerp(b0, b1, i / 36));
  out.push(poly([P(b0, yPlat), ...xs.map((xx) => P(xx, surf(xx))), P(b1, yPlat)], 'powder', E(0.6)));
  const pl = 205;
  const pr = 295;
  const partTop = yb + dropNow * L;
  out.push(box(pl, partTop, pr - pl, yPlat - partTop, 'work', E()));
  for (let yy = partTop + L; yy < yPlat; yy += L) out.push(line([P(pl, yy), P(pr, yy)], 'shade', 0.5, { op: 0.5 }));
  out.push(box(b0, yPlat, b1 - b0, 10, 'die2', E()), box((b0 + b1) / 2 - 9, yPlat + 10, 18, 368 - yPlat, 'steel', { cyl: 'y', ...E(0.8) }));
  // overflow
  out.push(box(o0, 330 - 6 * (f.layer + (f.phase === 'scan' ? 1 : 0)), o1 - o0, 38 + 6 * (f.layer + (f.phase === 'scan' ? 1 : 0)), 'powder', E(0.6)));
  // fused part of the current layer in the section A–A (y = a/2)
  const Xp = (xm: number) => pl + (xm / g.a) * (pr - pl);
  if (f.phase === 'scan') {
    const pieces: [number, number][] = [];
    if (f.contour >= 0.375 || f.hatches > 0) pieces.push([g.a - g.h / 2, g.a]);
    if (f.contour >= 0.875 || f.hatches > 0) pieces.push([0, g.h / 2]);
    const done = Math.floor(f.hatches + (f.hatches % 1 >= 0.5 ? 1 : 0));
    if (done > 0) pieces.push([0, Math.min(g.a, done * (g.a / f.nh) + f.offset)]);
    for (const [a, b] of pieces) out.push(box(Xp(a), yb, Xp(b) - Xp(a), L, 'work', { stroke: 'edge', w: 0.6 }));
    const sp = P(Xp(f.spot.x), yb);
    out.push(poly(arcPts(sp.x, yb, 6, 0, Math.PI, 10), 'melt'), glow(sp, 12), ...swarf(sp, -Math.PI / 2 - 0.3, progress * 50, { n: 8, speed: 26, spread: 1.4, g: 20 }));
    // beam from the f-θ lens
    out.push(line([P(250, 76), sp], LASER, 1.8));
  }
  out.push(box(16, 20, 104, 28, 'frame', E()), txt(68, 38, 'Fibre laser', 'middle'), line([P(120, 34), P(244, 34)], LASER, 1.8));
  out.push(line([P(238, 28), P(252, 40)], 'edge', 2.4), line([P(246, 46), P(258, 34)], 'edge', 2.4), line([P(250, 40), P(250, 64)], LASER, 1.8));
  out.push(poly([...arcPts(250, 80, 22, -Math.PI * 0.72, -Math.PI * 0.28, 10), ...arcPts(250, 52, 22, Math.PI * 0.28, Math.PI * 0.72, 10)], GLASS, E(0.9)));
  // recoater
  const lift = f.lifted ? 4 : 0;
  const bx = f.blade;
  out.push(...sect(rect(bx, yb - 34 - lift, BED.blade, 34), 'tool', P(bx, yb), 45, 4.6), box(bx - 6, yb - 48 - lift, 20, 14, 'frame', E()));
  if (f.phase === 'recoat') {
    const u0 = f.lowered - f.layer;
    if (!f.lifted && bx < d0 + 2) out.push(box(d0, yb - BED.dose * L * u0, d1 - d0, BED.dose * L * u0, 'powder', E(0.6)));
    else if (!f.lifted && f.heap > 1) {
      const b = Math.sqrt((2 * f.heap) / 0.7);
      out.push(poly([P(bx + BED.blade, yb), P(bx + BED.blade, yb - 0.7 * b), P(bx + BED.blade + b, yb)], 'powder', E(0.6)));
    }
    if (!f.lifted) out.push(vec(P(bx - 16, yb - 60), P(bx + 22, yb - 60), 'velocity'));
  }
  // inert gas flow across the bed
  out.push(...flow([P(462, 214), P(20, 214)], progress * 700, { gap: 34, len: 10, w: 1, stroke: 'gas', op: 0.8 }));
  out.push(lead(P(256, 37), P(300, 30), 'Galvo mirrors', 'start'), lead(P(272, 66), P(310, 66), 'f-θ lens', 'start'));
  out.push(lead(P(bx + 4, yb - 54 - lift), P(Math.min(Math.max(bx + 40, 120), 430), 150), 'Recoater blade', 'middle'));
  out.push(txt(85, yb + 62, 'Powder supply', 'middle', 'note'), txt(397, 322, 'Overflow', 'middle', 'note'), txt(440, 206, 'Ar flow', 'end', 'note'));
  out.push(lead(P(b1 - 20, yPlat + 5), P(352, 360), 'Build platform', 'start'), txt(250, Math.min(yPlat - 12, partTop + 60), 'Part', 'middle'));
  out.push(dim(P(b1 + 4, yb), P(b1 + 4, yb + L), -6, ''), txt(b1 + 10, yb + L + 12, `Δz ×${fmt(L / (g.dz * ((pr - pl) / g.a)), 2)}`, 'start', 'note'));
  return out;
}

function lpbfPlanPanel(g: AmValues, f: LpbfFrame): Shape[] {
  const x = PX;
  const y = 10;
  const w = PW;
  const h = 166;
  const S = 120;
  const k2 = S / g.a;
  const X = (xm: number) => x + 18 + xm * k2;
  const Y = (ym: number) => y + 30 + (g.a - ym) * k2;
  const out: Shape[] = [box(X(0), Y(g.a), S, S, 'powder', E(0.6))];
  const pitch = g.a / f.nh;
  const fine = pitch * k2 >= 3;
  if (f.layer === 1 && fine) for (let j = 0; j < f.nh; j++) out.push(line([P(X((j + 0.5) * pitch), Y(0)), P(X((j + 0.5) * pitch), Y(g.a))], 'muted', 0.6, { dash: '2 2' }));
  if (f.phase === 'scan') {
    const c: Pt[] = [];
    const sC = f.contour * 4 * g.a;
    for (let q = 0; q <= sC + 1e-9; q += Math.max(sC / 40, 1e-6)) {
      const k = Math.min(3, Math.floor(q / g.a));
      const u = q - k * g.a;
      const p = [P(u, 0), P(g.a, u), P(g.a - u, g.a), P(0, g.a - u)][k];
      c.push(P(X(p.x), Y(p.y)));
    }
    if (c.length > 1) out.push(line(c, 'heat', 2.2));
    const done = Math.floor(f.hatches);
    if (done > 0) {
      const xr = Math.min(g.a, done * pitch + f.offset);
      out.push(box(X(0), Y(g.a), xr * k2, S, 'work', { op: 0.85 }));
      if (fine) for (let j = 0; j < done; j++) out.push(line([P(X((j + 0.5) * pitch + f.offset), Y(0)), P(X((j + 0.5) * pitch + f.offset), Y(g.a))], 'shade', 0.6, { op: 0.6 }));
    }
    if (f.hatches > 0 && f.hatches < f.nh) {
      const xj = X(Math.min(g.a, (done + 0.5) * pitch + f.offset));
      const ys = done % 2 === 0 ? [Y(0), Y(f.spot.y)] : [Y(g.a), Y(f.spot.y)];
      out.push(line([P(xj, ys[0]), P(xj, ys[1])], 'heat', Math.max(1.2, pitch * k2)));
    }
    out.push(glow(P(X(f.spot.x), Y(f.spot.y)), 7), circ(P(X(f.spot.x), Y(f.spot.y)), 2.4, 'force'));
  } else out.push(txt(X(g.a / 2), Y(g.a / 2) + 4, 'recoating', 'middle', 'note'));
  out.push(line([P(X(0) - 6, Y(g.a / 2)), P(X(g.a) + 6, Y(g.a / 2))], 'muted', 0.7, { dash: '6 3 1 3' }), txt(X(0) - 8, Y(g.a / 2) + 3, 'A', 'end', 'note'));
  const tx = x + 18 + S + 16;
  out.push(
    txt(tx, y + 40, '1 contour', 'start', 'note'),
    txt(tx, y + 54, `${f.nh} hatches,`, 'start', 'note'),
    txt(tx, y + 67, `h = ${mm(g.h)}`, 'start', 'note'),
    txt(tx, y + 86, f.layer === 1 ? 'shifted h/2 from' : 'next layer shifted', 'start', 'note'),
    txt(tx, y + 99, f.layer === 1 ? 'the layer below' : 'by h/2', 'start', 'note'),
    txt(tx, y + 118, `v_s = ${fmt(g.vs, 3)} mm/s`, 'start', 'note'),
  );
  return inset(x, y, w, h, `Scan of layer ${g.n + f.layer}, plan view`, out);
}

function energyPanel(g: AmValues, metal: boolean): Shape[] {
  const x = PX;
  const y = 186;
  const w = PW;
  const h = 176;
  const Pmax = clamp(Math.max(400, 130 * g.Vdot), 100, 5000);
  const Emax = Pmax / g.Vdot;
  const gx = x + 40;
  const gy = y + h - 26;
  const gw = w - 58;
  const gh = h - 60;
  const yMax = metal ? Math.max(130, Math.min(Emax, 400)) : Emax;
  const Xp = (p: number) => gx + (gw * p) / Pmax;
  const Ye = (e: number) => gy - (gh * Math.min(e, yMax)) / yMax;
  const out: Shape[] = [line([P(gx, gy - gh - 8), P(gx, gy)], 'ink', 0.9), line([P(gx, gy), P(gx + gw + 6, gy)], 'ink', 0.9)];
  if (metal) {
    out.push(box(gx, Ye(100), gw, Ye(50) - Ye(100), 'heat', { op: 0.16 }), txt(gx + 4, Ye(100) + 11, 'metal window 50–100', 'start', 'note'));
    const pa = 50 * g.Vdot;
    const pb = 100 * g.Vdot;
    if (pa < Pmax) out.push(line([P(Xp(pa), gy), P(Xp(pa), Ye(50))], 'muted', 0.7, { dash: '3 3' }), line([P(Xp(Math.min(pb, Pmax)), gy), P(Xp(Math.min(pb, Pmax)), Ye(Math.min(100, (Math.min(pb, Pmax)) / g.Vdot)))], 'muted', 0.7, { dash: '3 3' }));
    out.push(txt(gx + gw, gy - 6, pa < Pmax ? `P ≈ ${fmt(pa, 2)}–${fmt(pb, 2)} W` : 'window above this P range', 'end', 'note'));
  } else out.push(txt(gx + 8, Ye(yMax) + 12, 'polymer powder:', 'start', 'note'), txt(gx + 8, Ye(yMax) + 24, 'metal window', 'start', 'note'), txt(gx + 8, Ye(yMax) + 36, 'not shown', 'start', 'note'));
  out.push(line([P(Xp(0), Ye(0)), P(Xp(Math.min(Pmax, yMax * g.Vdot)), Ye(Math.min(yMax, Pmax / g.Vdot)))], 'velocity', 1.6));
  out.push(txt(gx - 4, gy + 4, '0', 'end', 'note'), txt(gx + gw, gy + 16, `${fmt(Pmax, 3)}`, 'end', 'note'), txt(gx + gw / 2, gy + 16, 'laser power P (W)', 'middle', 'note'), txt(gx - 4, Ye(yMax) + 4, fmt(yMax, 3), 'end', 'note'), txt(gx + 5, gy - gh - 2, 'E_v (J/mm³)', 'start', 'note'));
  out.push(txt(gx + gw, gy - 20, `v_s h Δz = ${fmt(g.Vdot, 3)} mm³/s`, 'end', 'note'));
  return inset(x, y, w, h, 'Energy density E_v = P / (v_s h Δz)', out);
}

// ───────────────────────────── both variants ─────────────────────────────

export function additiveDrawing(g: AmValues, metal: boolean, progress: number): AmDrawing {
  const p = clamp(progress, 0, 1);
  const common: [string, string][] = [
    ['Build rate V̇ = v_s h Δz', `${fmt(g.Vdot, 3)} mm³/s = ${fmt(g.Vdot * 3.6, 3)} cm³/h`],
    ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
  ];
  if (g.mode === 'lpbf') {
    const f = lpbfFrame(g, p);
    return {
      H,
      shapes: [main(lpbfMain(g, f, p)), ...lpbfPlanPanel(g, f), ...energyPanel(g, metal)],
      view: 'Section through the build chamber, laser powder bed fusion',
      scale: 'Schematic, layer thickness enlarged',
      phase: f.phase === 'recoat' ? 'platform lowers by Δz, recoater spreads powder' : 'laser melts contour and hatches',
      stages: stageEnds(f.stages, f.T),
      hud: [['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`], ...common, ['Time in these two layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`]],
    };
  }
  const f = fffFrame(g, p);
  const vf = g.Vdot / ((Math.PI * FIL * FIL) / 4);
  return {
    H,
    shapes: [main(fffMain(g, f)), ...fffBeadPanel(g, f), ...fffPlanPanel(g, f)],
    view: 'Section through the hot end and the part, fused filament fabrication',
    scale: 'Hot end and part to scale',
    phase: f.extruding ? `layer ${g.n + f.layer}: ${f.road < 0 ? 'perimeter' : 'raster infill'}` : 'Z step and travel',
    stages: stageEnds(f.stages, f.T),
    hud: [['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`], ['Filament feed (continuity)', `${fmt(f.extruding ? vf : 0, 3)} mm/s`], ...common],
  };
}
