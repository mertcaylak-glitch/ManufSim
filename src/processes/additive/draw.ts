/**
 * Technical drawing of the additive processes. Fused filament fabrication is drawn here; the other families have their own
 * files. Every number comes from the solved values of model.ts, the motion from tested frame functions.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp } from '../../core/numeric';
import type { Shape } from '../../core/shapes';
import type { Values } from '../../core/types';
import { num } from '../../core/values';
import { P, box, circ, dim, inset, lead, line, mod, poly, roll, scaleBar, txt, vec } from '../../core/tech';
import { E, H, P1, P2, main, mm, sect, type AmDrawing } from './kit';
import { dedDrawing } from './ded';
import { jetDrawing } from './jet';
import { lomDrawing } from './lom';
import { beamPower, solve, type DedValues, type DlpValues, type JetValues, type LomValues, type SlaValues } from './model';
import { powderDrawing } from './powder';
import { dlpDrawing, slaDrawing } from './vat';
import { FIL, SHEET, beadScale, fffFrame, fffProbe, raster, rasterAt, stageEnds, type AmValues, type FffFrame } from './scene';

export const W = SHEET.W;

/** Bead section: rectangle with rounded sides (stadium), w × t px. */
export function bead(cx: number, yb: number, w: number, t: number): Pt[] {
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
  const { x, y, w, h } = P1;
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
  const { x, y, w, h } = P2;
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

function fffDrawing(g: AmValues, p: number): AmDrawing {
  const f = fffFrame(g, p);
  const vf = g.Vdot / ((Math.PI * FIL * FIL) / 4);
  return {
    H,
    shapes: [main(fffMain(g, f)), ...fffBeadPanel(g, f), ...fffPlanPanel(g, f)],
    view: 'Section through the hot end and the part, fused filament fabrication',
    scale: 'Hot end and part to scale',
    phase: f.extruding ? `layer ${g.n + f.layer}: ${f.road < 0 ? 'perimeter' : 'raster infill'}` : 'Z step and travel',
    stages: stageEnds(f.stages, f.T),
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ['Filament feed (continuity)', `${fmt(f.extruding ? vf : 0, 3)} mm/s`],
      ['Build rate V̇ = v_s h Δz', `${fmt(g.Vdot, 3)} mm³/s = ${fmt(g.Vdot * 3.6, 3)} cm³/h`],
      ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
    ],
    probe: fffProbe(g, p),
  };
}

// ───────────────────────────── all processes ─────────────────────────────

export function additiveDrawing(v: Values, progress: number): AmDrawing {
  const g = solve(v);
  const p = clamp(progress, 0, 1);
  switch (g.mode) {
    case 'sla':
      return slaDrawing(g as SlaValues, p);
    case 'dlp':
      return dlpDrawing(g as DlpValues, p);
    case 'mjet':
      return jetDrawing(g as JetValues, p);
    case 'ded':
      return dedDrawing(g as DedValues, p);
    case 'lom':
      return lomDrawing(g as LomValues, p);
    case 'sls':
      return powderDrawing(g, { power: beamPower(v), heat: num(v, 'tHeat') }, p);
    case 'lpbf':
      return powderDrawing(g, { power: beamPower(v) }, p);
    case 'ebm':
      return powderDrawing(g, { power: beamPower(v), volt: num(v, 'UEbm') }, p);
    case 'binder':
      return powderDrawing(g, { power: 0 }, p);
    default:
      return fffDrawing(g, p);
  }
}
