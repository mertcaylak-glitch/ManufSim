/**
 * Material jetting: a carriage with print head, levelling roller and UV lamp crosses the tray. Droplets of part and support
 * material fall straight down, stand as bumps, are levelled to Δz and cured. One pass is drawn for each layer.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt } from '../../core/format';
import { clamp, lerp, linspace } from '../../core/numeric';
import type { Fill, Shape } from '../../core/shapes';
import { P, box, circ, clipTo, dim, group, inset, lead, line, poly, scaleBar, txt, vec } from '../../core/tech';
import { plotPanel, niceTicks } from '../plastics/panel';
import { clock, twice, type Clock } from './clock';
import { E, H, P1, P2, UV, main, mm, ramp, sect, smooth, type AmDrawing } from './kit';
import type { JetValues } from './model';

/** Section over the tray (px): surface of the new layer, part and support, drawn layer; places on the carriage. */
export const JET = { y: 236, PL: 190, PR: 290, SL: 136, SR: 344, L: 8, from: 84, to: 414, part: 22, support: 44, roller: -20, lamp: -54, fall: 34, lag: 14, pitch: 8, over: 0.12 };

export type JetPhase = 'print' | 'return';
export interface JetFrame extends Clock<JetPhase> {
  /** Middle of the carriage (px), tray lowered (layers), finished layers since the start. */
  x: number;
  lowered: number;
  done: number;
}

export function jetFrame(g: JetValues, progress: number): JetFrame {
  const c = clock(twice<JetPhase>([{ name: 'Print', kind: 'print', share: 0.66, s: g.tScan }, { name: 'Return, Z step', kind: 'return', share: 0.34, s: g.tL }], g.n, 'print'), progress);
  const { from, to } = JET;
  const print = c.kind === 'print';
  return { ...c, x: print ? lerp(from, to, c.u) : lerp(to, from, smooth(c.u)), lowered: c.layer + (print ? 0 : smooth(ramp(c.u, 0.1, 0.6))), done: c.layer + (print ? 0 : 1) };
}

/** Height of the new layer at x while the carriage stands at xc: nothing, bumps with 12 % too much material, levelled to L. */
export function jetHeight(xc: number, x: number, part = x >= JET.PL && x <= JET.PR): number {
  const { SL, SR, L, pitch, over, lag } = JET;
  if (x < SL || x > SR) return 0;
  const nozzle = xc + (part ? JET.part : JET.support);
  const front = nozzle - lag;
  if (x > front) return 0;
  if (x < xc + JET.roller) return L;
  return L * (1 + over + 0.2 * Math.cos((2 * Math.PI * (x - SL)) / pitch)) * Math.sqrt(Math.min(1, (front - x) / (0.8 * pitch)));
}

export const stem: [number, number] = [214, 266];

function jetMain(f: JetFrame, g: JetValues): Shape[] {
  const { y, PL, PR, SL, SR, L } = JET;
  const out: Shape[] = [];
  const print = f.kind === 'print';
  // top of the finished layers: one layer below the print surface while printing
  const top = y + (print ? L : (f.lowered - f.layer) * L);
  const wide = 5 + f.done;
  const total = 9 + f.done;
  const yTray = top + total * L;
  out.push(box(SL, top, SR - SL, total * L, 'wax', E(0.9)));
  out.push(poly([P(PL, top), P(PR, top), P(PR, top + wide * L), P(stem[1], top + wide * L), P(stem[1], yTray), P(stem[0], yTray), P(stem[0], top + wide * L), P(PL, top + wide * L)], 'work', E()));
  for (let i = 1; i < total; i++) out.push(line([P(SL, top + i * L), P(SR, top + i * L)], 'shade', 0.5, { op: 0.5 }));
  out.push(box(96, yTray, 288, 12, 'die2', E()), box(230, yTray + 12, 20, 372 - yTray, 'steel', { cyl: 'y', ...E(0.8) }));
  if (print) {
    // the layer being printed, zone by zone; still liquid until the lamp has passed
    for (const [a, b, fill] of [[SL, PL, 'wax'], [PL, PR, 'work'], [PR, SR, 'wax']] as [number, number, Fill][]) {
      const xs = linspace(a + 0.01, b - 0.01, Math.round((b - a) / 0.5));
      const pts = xs.map((x) => P(x, y + L - jetHeight(f.x, x)));
      if (pts.every((q) => q.y > y + L - 0.05)) continue;
      const body: Pt[] = [P(a, y + L), ...pts, P(b, y + L)];
      out.push(poly(body, fill));
      const wet = f.x + JET.lamp;
      if (wet < b) out.push(clipTo([P(Math.max(a, wet), 0), P(b, 0), P(b, H), P(Math.max(a, wet), H)], [poly(body, '#ffffff', { op: 0.45 })]));
      out.push(line(pts.filter((q) => q.y < y + L - 0.05), 'edge', 0.8));
    }
  }
  const xc = f.x;
  const yh = y - JET.fall;
  // droplets: each falls straight down on its own place
  if (print) {
    const { pitch, lag, fall } = JET;
    const r = Math.sqrt((pitch * L * (1 + JET.over)) / Math.PI) * 0.86;
    for (let x = SL + pitch / 2; x < SR; x += pitch) {
      const inPart = x > PL && x < PR;
      const u = (xc + (inPart ? JET.part : JET.support) - x) / lag;
      if (u > 0 && u < 1) out.push(circ(P(x, yh + (fall + L - r) * u), r, inPart ? 'work' : 'wax', E(0.7)));
    }
  }
  // carriage
  const lamp = xc + JET.lamp;
  if (print) out.push(group([poly([P(lamp - 8, y - 32), P(lamp + 8, y - 32), P(lamp + 15, y), P(lamp - 15, y)], UV, { op: 0.35 })], { op: Math.min(1, f.u * 20, (1 - f.u) * 20) }));
  out.push(box(8, 104, 468, 8, 'steel', { cyl: 'x', ...E(0.9) }));
  out.push(box(xc - 70, 96, 134, 24, 'frame', E()));
  out.push(box(lamp - 11, 120, 22, 74, 'frame', E()), box(lamp - 8, 194, 16, 10, UV, { op: print ? 0.9 : 0.25, ...E(0.8) }));
  for (const [dx, fill] of [[JET.part, 'work'], [JET.support, 'wax']] as [number, Fill][]) {
    out.push(box(xc + dx - 9, 120, 18, 34, 'frame', E(0.9)), box(xc + dx - 6, 126, 12, 26, fill, E(0.6)), ...sect([P(xc + dx - 9, 154), P(xc + dx + 9, 154), P(xc + dx + 9, yh - 6), P(xc + dx + 4, yh), P(xc + dx - 4, yh), P(xc + dx - 9, yh - 6)], 'die', P(xc + dx, 154), 45, 4), line([P(xc + dx, 154), P(xc + dx, yh)], fill, 2));
  }
  // roller with scraper: takes off what stands above Δz; it is lifted on the way back
  const up = print ? 0 : 6 * Math.min(1, f.u * 12, (1 - f.u) * 12);
  const c = P(xc + JET.roller, y - 9 - up);
  const a = print ? -((xc - JET.from) / 9) * 1.3 : 0;
  out.push(box(c.x - 3, 120, 6, c.y - 120, 'frame', E(0.8)), circ(c, 9, 'steel', { stroke: 'edge', w: 1.1, ball: true }), line([P(c.x + 2 * Math.cos(a), c.y + 2 * Math.sin(a)), P(c.x + 7.5 * Math.cos(a), c.y + 7.5 * Math.sin(a))], 'accent', 1.8, { cap: 'round' }), poly([P(c.x - 17, c.y - 9), P(c.x - 7.5, c.y - 5), P(c.x - 17, c.y + 1)], 'tool', E(0.7)));
  const s = print ? 1 : -1;
  const op = Math.min(1, f.u * 12, (1 - f.u) * 12);
  out.push(group([vec(P(xc - 22 * s, 86), P(xc + 22 * s, 86), 'velocity')], { op }));
  // names stay above the carriage and follow it
  const tx = clamp(xc, 114, 372);
  out.push(
    lead(P(lamp, 126), P(tx - 88, 62), 'UV lamp', 'middle'),
    lead(P(c.x, 132), P(tx - 32, 44), 'Roller', 'middle'),
    lead(P(xc + JET.part, 130), P(tx + 14, 62), 'Part nozzle', 'middle'),
    lead(P(xc + JET.support, 130), P(tx + 68, 44), 'Support nozzle', 'middle'),
    txt(240, top + 3 * L + 4, 'Part', 'middle'),
    lead(P(SL + 22, yTray - 16), P(SL - 14, yTray - 24), 'Support', 'end'),
    lead(P(370, yTray + 6), P(394, yTray - 12), 'Tray', 'start'),
  );
  if (print) out.push(dim(P(SR + 4, y), P(SR + 4, y + L), -6, ''), txt(SR + 14, y + L + 14, `Δz ×${fmt(L / (g.dz * ((PR - PL) / g.a)), 2)}`, 'start', 'note'));
  return out;
}

/** Droplet of constant volume: sphere cut by the surface at the contact angle θ (180° = just touching, whole sphere). */
export function sessile(d: number, theta: number) {
  const c = Math.cos(theta);
  const V = (Math.PI * d ** 3) / 6;
  const R = Math.cbrt((3 * V) / (Math.PI * (2 + c) * (1 - c) ** 2));
  return { R, height: R * (1 - c), base: R * Math.sin(theta), V };
}

function dropPanel(g: JetValues, f: JetFrame): Shape[] {
  const { x, y, w, h } = P1;
  const end = sessile(g.d, Math.PI / 3);
  const k = Math.min(96 / (2 * end.base), 46 / g.d, 58 / g.dz);
  const cx = x + 74;
  const ys = y + h - 26;
  const out: Shape[] = [box(x, ys, 152, 40, 'work', E(0.8))];
  const u = f.kind === 'print' ? f.u : 1;
  const fall = ramp(u, 0, 0.3);
  const spread = smooth(ramp(u, 0.3, 0.62));
  const cured = ramp(u, 0.72, 0.82);
  const op = f.kind === 'return' ? 1 - ramp(f.u, 0.75, 1) : Math.min(1, u * 14);
  const th = lerp(Math.PI, Math.PI / 3, spread);
  const s = sessile(g.d, th);
  const cy = fall < 1 ? lerp(y + 34 + (g.d / 2) * k, ys - (g.d / 2) * k, fall * fall) : ys - (s.height - s.R) * k;
  // circle part above the surface
  const a0 = Math.PI / 2 - th;
  const pts = linspace(a0, Math.PI - a0, 41).map((a) => P(cx + s.R * k * Math.cos(a), cy - s.R * k * Math.sin(a)));
  const drop = fall < 1 ? circ(P(cx, cy), (g.d / 2) * k, 'work', E(1)) : poly(pts, 'work', E(1));
  const wet = fall < 1 ? circ(P(cx, cy), (g.d / 2) * k, '#ffffff', { op: 0.45 }) : poly(pts, '#ffffff', { op: 0.45 * (1 - cured) });
  out.push(group([drop, wet, ...(f.kind === 'print' && u > 0.66 && u < 0.88 ? [group([poly([P(cx - 26, y + 24), P(cx + 26, y + 24), P(cx + 46, ys), P(cx - 46, ys)], UV, { op: 0.25 })], { op: Math.min(1, (u - 0.66) * 20, (0.88 - u) * 20) })] : [])], { op }));
  // the finished layer
  out.push(line([P(x + 6, ys - g.dz * k), P(x + 152, ys - g.dz * k)], 'muted', 0.9, { dash: '4 3' }), txt(x + 150, ys - g.dz * k - 4, 'Δz', 'end', 'note'));
  const tx = x + 162;
  out.push(
    txt(tx, y + 40, `V_d = ${fmt(g.Vd, 3)} pL`, 'start', 'note'),
    txt(tx, y + 55, `d = ${fmt(g.d * 1000, 3)} µm`, 'start', 'note'),
    txt(tx, y + 70, `Δz = ${fmt(g.dz * 1000, 3)} µm`, 'start', 'note'),
    txt(tx, y + 92, 'droplets in', 'start', 'note'),
    txt(tx, y + 105, 'a layer', 'start', 'note'),
    txt(tx, y + 119, fmt(g.drops, 3), 'start'),
    ...scaleBar(x + w - 10, y + h - 10, k, 60),
  );
  return inset(x, y, w, h, 'One droplet: falls, spreads, is cured', out);
}

function volumePanel(g: JetValues, f: JetFrame): Shape[] {
  const { x, y, w, h } = P2;
  const V = g.A * g.dz;
  const t = [0, g.tScan, g.tScan + g.tL, 2 * g.tScan + g.tL, 2 * (g.tScan + g.tL)];
  const now = f.kind === 'print' ? (f.layer + f.u) * V : (f.layer + 1) * V;
  return plotPanel(x, y, w, h, 'Volume printed in the two layers', {
    x: [0, t[4]], y: [0, 2.3 * V], left: 40, xLabel: 'time (s)', yLabel: 'V (mm³)',
    xTicks: niceTicks(t[4], 4), yTicks: niceTicks(2.3 * V, 3),
    curves: [{ pts: [[0, 0], [t[1], V], [t[2], V], [t[3], 2 * V], [t[4], 2 * V]] }],
    live: [{ at: [f.tNow, now] }],
  }, [txt(x + w - 18, y + h - 38, `slope V̇ = ${fmt(g.Vdot, 3)} mm³/s`, 'end', 'note')]);
}

export function jetDrawing(g: JetValues, progress: number): AmDrawing {
  const f = jetFrame(g, clamp(progress, 0, 1));
  return {
    H,
    shapes: [main(jetMain(f, g)), ...dropPanel(g, f), ...volumePanel(g, f)],
    view: 'Section over the tray, material jetting',
    scale: 'Schematic, layer thickness enlarged',
    phase: f.kind === 'print' ? 'droplets fall, roller levels, lamp cures' : 'carriage returns, tray lowers by Δz',
    stages: f.stages,
    hud: [
      ['Layer', `${g.n + f.layer} of ${g.N}, Δz = ${mm(g.dz)}`],
      ['Build rate V̇ = n f V_d u', `${fmt(g.Vdot, 3)} mm³/s = ${fmt(g.Vdot * 3.6, 3)} cm³/h`],
      ['Build time', `${fmt(g.t, 3)} min for ${g.N} layers`],
      ['Time in these two layers', `${fmt(f.tNow, 3)} of ${fmt(f.T, 3)} s`],
    ],
    probe: { conserving: false, front: f.tNow, gaps: f.kind === 'print' && f.x + JET.roller > JET.SL && f.x + JET.roller < JET.SR ? { 'roller on the layer': jetHeight(f.x, f.x + JET.roller - 0.5) - JET.L } : {}, rigid: { roller: 9 }, schematic: true },
  };
}
