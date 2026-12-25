/** Cutting tools, chips and the orthogonal-cutting (Merchant) diagram as drawing lists. Pure, no React. */
import { arcPts, type Pt } from './geometry2d';
import { fmt } from './format';
import { clamp } from './numeric';
import { rect, rotate, type Fill, type Shape } from './shapes';
import { DEG, ON_METAL, P, TAU, box, circ, clipTo, group, hash, line, mod, poly, txt, vec } from './tech';

const num = (v: number) => fmt(v, 3);

/** Continuous helical chip leaving `from` along `dir` (radians); it winds with `phase` (turns). */
export function helicalChip(from: Pt, dir: number, phase: number, opts: { len?: number; r?: number; w?: number; pitch?: number; fill?: Fill } = {}): Shape[] {
  const L = opts.len ?? 46;
  const r = opts.r ?? 6;
  const pitch = opts.pitch ?? 7;
  const w = opts.w ?? 2.6;
  const u = P(Math.cos(dir), Math.sin(dir));
  const n = P(-u.y, u.x);
  const pts: Pt[] = [];
  const turns = L / pitch;
  const N = Math.round(turns * 14);
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * L;
    const a = (s / pitch) * TAU - phase * TAU;
    const rr = r * Math.min(1, (s + 2) / 9);
    // a helix seen slightly from the front: loops open up
    const x = s + rr * 0.55 * Math.cos(a) - rr * 0.55 * Math.min(1, s / 6);
    const y = rr * Math.sin(a) - rr * 0.0;
    const droop = (s / L) ** 2 * 7;
    pts.push(P(from.x + u.x * x + n.x * y, from.y + u.y * x + n.y * y + droop));
  }
  return [line(pts, 'edge', w + 1.1, { cap: 'round' }), line(pts, opts.fill ?? 'chip', w, { cap: 'round' })];
}

/** Short curled chips (interrupted cuts): comma-shaped, thrown along a ballistic path. */
export function commaChips(from: Pt, dir: number, t: number, opts: { n?: number; speed?: number; size?: number; spread?: number; g?: number } = {}): Shape[] {
  const n = opts.n ?? 7;
  const v = opts.speed ?? 70;
  const z = opts.size ?? 4.5;
  const g = opts.g ?? 60;
  return Array.from({ length: n }, (_, i) => {
    const u = mod(t + i / n, 1);
    const a = dir + (hash(i, 2) - 0.5) * (opts.spread ?? 0.6);
    const s = v * (0.7 + 0.5 * hash(i, 5));
    const c = P(from.x + Math.cos(a) * s * u, from.y + Math.sin(a) * s * u + g * u * u);
    const rot = hash(i, 8) * 6 + u * 9;
    const arc = arcPts(0, 0, z, 0, 3.6, 8).map((q, k) => P(c.x + (q.x * (1 - k * 0.05)) * Math.cos(rot) - q.y * Math.sin(rot), c.y + q.x * Math.sin(rot) + q.y * Math.cos(rot)));
    return group([line(arc, 'edge', 2.9), line(arc, 'chip', 1.8)], { op: 1 - u * 0.8 });
  });
}

/**
 * Lathe tool in plan view: indexable insert with its nose at `tip` in a shank that extends to +y
 * (the tool is fed in −x, towards the chuck). `square`: main cutting edge at κ_r = 90° (orthogonal model);
 * otherwise the edge is inclined as in a 95–100° roughing holder.
 */
export function latheTool(tip: Pt, opts: { len?: number; mirror?: boolean; s?: number; square?: boolean } = {}): Shape[] {
  const s = opts.s ?? 1;
  const L = opts.len ?? 78;
  const m = opts.mirror ? -1 : 1;
  const q = (x: number, y: number) => P(tip.x + m * x * s, tip.y + y * s);
  const e = opts.square ? 0 : 3.5;
  const ins = [q(0, 0), q(e, 21), q(e + 21.5, 24), q(21.5, 3)];
  return [
    poly([q(6, 12), q(29, 14), q(32, 30), q(32, L), q(-1 + (opts.square ? 1 : 0), L), q(-1 + (opts.square ? 1 : 0), 26), q(3, 20)], 'steel', { stroke: 'edge', w: 1.1 }),
    poly(ins, 'brass', { stroke: 'edge', w: 1.1 }),
    circ(q(12.5, 12), 4.2 * s, 'steel', { stroke: 'edge', w: 0.9 }),
    line([q(10.3, 12), q(14.7, 12)], 'edge', 0.8),
    line([q(0, 0), q(e, 21)], 'force', 1.6),
  ];
}

/** Straight (blade) tool with a rectangular shank: grooving, parting, threading. */
export function bladeTool(tip: Pt, w: number, opts: { v?: number; len?: number } = {}): Shape[] {
  // v > 0: V-nose of that depth (threading), otherwise a flat edge of width w
  const L = opts.len ?? 92;
  const v = opts.v ?? 0;
  const head = v > 0 ? [P(tip.x, tip.y), P(tip.x + w / 2, tip.y + v), P(tip.x + w / 2 + 3, tip.y + 34), P(tip.x - w / 2 - 3, tip.y + 34), P(tip.x - w / 2, tip.y + v)] : [P(tip.x - w / 2, tip.y), P(tip.x + w / 2, tip.y), P(tip.x + w / 2 - Math.min(1.6, w * 0.1), tip.y + 34), P(tip.x - w / 2 + Math.min(1.6, w * 0.1), tip.y + 34)];
  const sw = Math.max(w + 12, 28);
  return [box(tip.x - sw / 2, tip.y + 26, sw, L - 26, 'steel', { stroke: 'edge', w: 1.1 }), poly(head, 'brass', { stroke: 'edge', w: 1.1 }), circ(P(tip.x, tip.y + 48), 4, 'frame', { stroke: 'edge', w: 0.8 })];
}

/** Twist drill, side view: tip at (cx, y), flute helices move with `turns`. */
export function twistDrill(cx: number, y: number, hw: number, len: number, cone: number, turns: number, shank = 60): Shape[] {
  const body = [P(cx - hw, y - cone - len), P(cx + hw, y - cone - len), P(cx + hw, y - cone), P(cx, y), P(cx - hw, y - cone)];
  const pitch = Math.max(20, hw * 4.2);
  const fl: Shape[] = [];
  const ph = mod(turns * pitch, pitch); // right-hand helix: the flutes seem to climb
  for (let k = -3; k < (len + cone) / (pitch / 2) + 3; k++) {
    const y0 = y + 4 - k * (pitch / 2) - ph + pitch / 2;
    const up = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * Math.PI;
      return P(cx - hw * Math.cos(a), y0 - (pitch / 2) * (i / 12));
    });
    const w = pitch * 0.17;
    fl.push(poly([...up, ...up.map((q) => P(q.x, q.y - w)).reverse()], k % 2 === 0 ? '#3d4a5c' : '#4d5b6e', { op: 0.75 }));
    fl.push(line(up, 'edge', 0.8, { op: 0.8 }));
  }
  return [
    box(cx - hw * 0.92, y - cone - len - shank, hw * 1.84, shank, 'steel', { cyl: 'y', stroke: 'edge', w: 1 }),
    poly(body, 'steel', { cyl: 'y', stroke: 'edge', w: 1.1 }),
    clipTo(body, fl),
    line([P(cx - hw, y - cone), P(cx, y), P(cx + hw, y - cone)], 'force', 1.6),
    poly(body, 'none', { stroke: 'edge', w: 1 }),
  ];
}

export interface ToothForm {
  /** outline of the whole cutter, one closed loop that never crosses itself */
  outline: Pt[];
  /** per tooth: cutting edge, foot of the rake face, heel of the land */
  teeth: { edge: Pt; foot: Pt; heel: Pt }[];
  /** radius of the gullet bottoms */
  root: number;
}

/**
 * Cross-section of a milling cutter with n ground teeth about the origin (y down). `deg`: SVG angle of the first cutting
 * edge, `cw`: direction of rotation. Every tooth has a rake face that leans back by `rake`, a narrow land with relief
 * behind the edge and a rounded gullet ahead of it that rises to the heel of the tooth in front.
 */
export function cutterTeeth(r: number, deg: number, n: number, cw: boolean, opts: { rake?: number; depth?: number } = {}): ToothForm {
  const sg = cw ? 1 : -1;
  const st = TAU / n;
  const pitch = r * Math.min(st, 1.35);
  const h = Math.min(r * (opts.depth ?? 0.26), pitch * 0.52);
  const g = (opts.rake ?? 10) * DEG;
  const land = Math.min(pitch * 0.17, r * 0.13);
  const outline: Pt[] = [];
  const teeth: ToothForm['teeth'] = [];
  for (let i = 0; i < n; i++) {
    const a = deg * DEG + sg * i * st;
    // local axes of a tooth: x radial, y along the motion
    const turn = (q: Pt, da = 0) => {
      const c = Math.cos(a + sg * da);
      const s = Math.sin(a + sg * da);
      return P(q.x * c - sg * q.y * s, q.x * s + sg * q.y * c);
    };
    const on = (rr: number, da: number) => P(rr * Math.cos(da), rr * Math.sin(da));
    const rakeAt = (t: number) => P(r - t * Math.cos(g), -t * Math.sin(g));
    const heelOf = (da: number) => on(r - land * Math.tan(7 * DEG), da - land / r);
    // secondary clearance behind the land keeps the tooth thick
    const backOf = (da: number) => on(r - land * Math.tan(7 * DEG) - 1.7 * land * Math.tan(27 * DEG), da - (2.7 * land) / r);
    const foot = rakeAt(h * 0.66);
    const c1 = rakeAt(h * 1.12);
    const heel = backOf(st);
    const c2 = on(r - h * 1.1, Math.min(st * 0.45, (0.95 * h) / r));
    outline.push(turn(P(r, 0)), turn(foot));
    for (let k = 1; k <= 9; k++) {
      const u = k / 9;
      const v = 1 - u;
      const w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
      outline.push(turn(P(foot.x * w[0] + c1.x * w[1] + c2.x * w[2] + heel.x * w[3], foot.y * w[0] + c1.y * w[1] + c2.y * w[2] + heel.y * w[3])));
    }
    outline.push(turn(heelOf(st)));
    teeth.push({ edge: turn(P(r, 0)), foot: turn(foot), heel: turn(heelOf(0)) });
  }
  return { outline, teeth, root: r - h };
}

/** Milling cutter, end view: ground teeth, carbide tips when the teeth are coarse enough to carry them, hub and keyed bore. */
export function millingCutter(c: Pt, r: number, deg: number, n: number, cw: boolean): Shape[] {
  const form = cutterTeeth(r, deg, n, cw);
  const at = (q: Pt) => P(c.x + q.x, c.y + q.y);
  const bore = clamp(r * 0.24, 6, 20);
  const hub = Math.min(form.root * 0.82, bore + Math.max(5, r * 0.16));
  const out: Shape[] = [poly(form.outline.map(at), 'steel', { stroke: 'edge', w: 1.1 })];
  const tip = Math.min(7, r * 0.12, ((TAU * r) / n) * 0.2);
  for (const t of form.teeth) {
    const len = Math.hypot(t.foot.x - t.edge.x, t.foot.y - t.edge.y) || 1;
    const d = P((t.foot.x - t.edge.x) / len, (t.foot.y - t.edge.y) / len); // down the rake face
    const back = P(t.heel.x - t.edge.x, t.heel.y - t.edge.y);
    const bl = Math.hypot(back.x, back.y) || 1;
    const q = P((back.x / bl) * tip, (back.y / bl) * tip);
    const L = len * 0.92;
    if (tip > 3.4) out.push(poly([at(t.edge), at(P(t.edge.x + d.x * L, t.edge.y + d.y * L)), at(P(t.edge.x + d.x * L + q.x, t.edge.y + d.y * L + q.y)), at(P(t.edge.x + q.x, t.edge.y + q.y))], 'brass', { stroke: 'edge', w: 0.8 }));
    else out.push(line([at(t.edge), at(t.foot)], 'brass', 1.6));
  }
  out.push(
    circ(c, hub, 'frame', { stroke: 'edge', w: 0.8, op: 0.9 }),
    circ(c, bore, 'steel', { stroke: 'edge', w: 1 }),
    poly(rotate(rect(c.x - 2.4, c.y - bore - 2.6, 4.8, 5), c, deg * DEG), 'bg', { stroke: 'edge', w: 0.8 }),
    circ(c, 1.6, 'edge'),
  );
  return out;
}

/**
 * Orthogonal cutting zone in px: uncut layer t₀, shear plane A–B, chip of thickness t_c = t₀/r_c that slides up the rake
 * face with v_c = r_c·V. `trace(X)` is the material line that would stand at X without the tool: it is bent at the shear
 * plane, so the drawn grid shows the true shear strain γ = cot φ + tan(φ − α).
 */
export function chipZone(tip: Pt, t0: number, rakeDeg: number, phiDeg: number, L: number) {
  const a = rakeDeg * DEG;
  const phi = phiDeg * DEG;
  const rc = Math.sin(phi) / Math.cos(phi - a);
  const tc = t0 / rc;
  const up = P(Math.sin(a), -Math.cos(a)); // along the rake face
  const n = P(-Math.cos(a), -Math.sin(a)); // from the rake face into the chip
  const B = P(tip.x - t0 / Math.tan(phi), tip.y - t0);
  const back = P(tip.x + up.x * L, tip.y + up.y * L);
  const chip = [tip, back, P(back.x + n.x * tc, back.y + n.y * tc), B];
  const trace = (X: number): Pt[] => {
    const at = (eta: number) => {
      const xs = tip.x - eta / Math.tan(phi);
      return X <= xs ? P(X, tip.y - eta) : P(xs + up.x * rc * (X - xs), tip.y - eta + up.y * rc * (X - xs));
    };
    const cross = (tip.x - X) * Math.tan(phi);
    return [0, ...(cross > 0 && cross < t0 ? [cross] : []), t0].map(at);
  };
  return { rc, tc, up, n, B, chip, trace };
}

export interface MerchantInput {
  /** Rake, shear and friction angles in degrees. */
  rake: number;
  phi: number;
  beta: number;
  /** Labels of the cutting and thrust force, e.g. "1.2 kN". */
  Fc?: string;
  Ft?: string;
  /** Distance cut so far in multiples of the grid pitch (moves the material grid). */
  t: number;
}

/**
 * Orthogonal cutting zone and Merchant's force circle, both with the solved angles (true t₀ : t_c, true force ratios),
 * drawn in the box (x, y, w, h): chip formation on the left, forces on the right.
 */
export function merchantPanel(x: number, y: number, w: number, h: number, m: MerchantInput): Shape[] {
  const rake = clamp(m.rake, -30, 40);
  const phi = clamp(m.phi, 8, 70);
  const a = rake * DEG;
  const ph = phi * DEG;
  const be = m.beta * DEG;
  const wz = w * 0.52;
  // ── chip formation
  const tip = P(x + wz * 0.6, y + h - 34);
  const rc0 = Math.sin(ph) / Math.cos(ph - a);
  const t0 = Math.min(22, 36 * rc0, 46 * Math.tan(ph));
  const L = Math.min(h * 0.52, 84);
  const z = chipZone(tip, t0, rake, phi, L);
  const top = tip.y - t0;
  const xr = x + wz - 4;
  const grid: Shape[] = [];
  const pitch = 12;
  for (let X = x - 4 * pitch + mod(m.t, 1) * pitch; X < tip.x + (L * 1.4) / z.rc; X += pitch) grid.push(line(z.trace(X), 'ink', 0.7, { op: 0.35 }));
  const stream = (f: number): Pt[] => {
    const eta = t0 * f;
    const s = P(tip.x - eta / Math.tan(ph), tip.y - eta);
    return [P(x, s.y), s, P(s.x + z.up.x * L * 1.5, s.y + z.up.y * L * 1.5)];
  };
  const layer = [P(x - 2, top), z.B, ...z.chip.slice(1, 3).reverse(), tip, P(x - 2, tip.y)];
  const yTop = Math.min(z.chip[1].y - 6, y + 34);
  const art: Shape[] = [
    poly([P(x - 2, top), z.B, tip, P(x + wz, tip.y), P(x + wz, y + h + 2), P(x - 2, y + h + 2)], 'work', { stroke: 'edge', w: 1 }),
    poly(z.chip, 'chip', { stroke: 'edge', w: 1 }),
    // secondary shear along the rake face (hottest zone)
    poly([tip, P(tip.x + z.up.x * L * 0.7, tip.y + z.up.y * L * 0.7), P(tip.x + z.up.x * L * 0.1 + z.n.x * 4, tip.y + z.up.y * L * 0.1 + z.n.y * 4)], 'heat', { op: 0.75 }),
    clipTo(layer, [...grid, ...[1 / 3, 2 / 3].map((f) => line(stream(f), 'ink', 0.6, { op: 0.4 }))]),
    poly([tip, P(tip.x + (z.up.x * (tip.y - yTop)) / Math.cos(a), yTop), P(xr + 6, yTop), P(xr + 6, tip.y - (xr + 6 - tip.x) * Math.tan(7 * DEG))], 'tool', { stroke: 'edge', w: 1.1, at: tip }),
    line([tip, z.B], 'force', 2),
    // angles
    line([P(tip.x, tip.y), P(tip.x, tip.y - 50)], 'ink', 0.7, { dash: '3 2.5', op: 0.8 }),
  ];
  const out: Shape[] = [box(x, y, w, h, 'var(--panel)', { stroke: 'var(--border)' }), clipTo(rect(x + 1, y + 18, wz, h - 19), art)];
  const ra = 30;
  out.push(
    line(arcPts(tip.x, tip.y, ra, Math.PI, Math.PI + ph, 10), 'force', 1),
    txt(tip.x - (ra + 8) * Math.cos(ph / 2) - 1, tip.y - (ra + 8) * Math.sin(ph / 2) + 5, 'φ', 'middle', 'on'),
    { k: 'dim', a: P(x + 20, tip.y), b: P(x + 20, top), off: -0.01, text: '' },
    txt(x + 13, (tip.y + top) / 2 + 4, 't₀', 'middle', 'on'),
    txt(x + 8, y + h - 9, 'V', 'start', 'on'),
    { k: 'vec', a: P(x + 20, y + h - 13), b: P(x + 52, y + h - 13), stroke: ON_METAL, w: 1.6 },
    txt(x + 7, y + 13, 'Chip formation and Merchant circle', 'start', 'note'),
  );
  if (Math.abs(rake) >= 4) out.push(txt(tip.x + Math.tan(a / 2) * 46, tip.y - 53, 'α', 'middle'));
  // ── Merchant circle: the resultant R is the diameter; every component pair closes on it
  const th = be - a; // R against the cutting direction
  const D = Math.min(h - 26 - 13 * 3 - 18, (w - wz) * 0.66, 120);
  const C = P(x + wz + (w - wz) * 0.52, y + 22 + D / 2 + 4);
  const O = P(C.x + (D / 2) * Math.cos(th), C.y - (D / 2) * Math.sin(th));
  // directions: cutting direction to the left, thrust downwards
  const e = (ang: number, len: number) => P(O.x - Math.cos(ang) * len, O.y + Math.sin(ang) * len);
  const R = e(th, D);
  const Fc = e(0, D * Math.cos(th));
  const Fs = e(-ph, D * Math.cos(th + ph));
  const F = e(Math.PI / 2 - a, D * Math.sin(be));
  const far = (q: Pt, d: number) => {
    const r = Math.hypot(q.x - C.x, q.y - C.y) || 1;
    return P(q.x + ((q.x - C.x) / r) * d, q.y + ((q.y - C.y) / r) * d + 3.5);
  };
  const lab = (q: Pt, d: number, s: string, fill: Fill): Shape => ({ k: 'text', at: far(q, d), text: s, anchor: 'middle', fill });
  out.push(
    circ(C, D / 2, undefined, { stroke: 'muted', w: 0.8, dash: '3 3' }),
    vec(O, Fs, 'velocity', undefined, 1.2),
    vec(Fs, R, 'velocity', undefined, 1.2),
    vec(O, F, 'heat', undefined, 1.2),
    vec(F, R, 'heat', undefined, 1.2),
    vec(O, Fc, 'force', undefined, 1.7),
    vec(Fc, R, 'force', undefined, 1.7),
    vec(O, R, 'ink', undefined, 1.9),
    lab(Fs, 10, 'F_s', 'velocity'),
    lab(F, 9, 'F', 'heat'),
    txt((O.x + R.x) / 2, (O.y + R.y) / 2 + 13, 'R', 'middle'),
    { k: 'text', at: P((O.x + Fc.x) / 2 - 6, O.y - 5), text: 'F_c', anchor: 'middle', fill: 'force' },
  );
  if (Math.abs(R.y - Fc.y) > 7) out.push({ k: 'text', at: P(Fc.x - 5, (Fc.y + R.y) / 2 + 4), text: 'F_t', anchor: 'end', fill: 'force' });
  const rows = [`φ = ${num(m.phi)}°, r_c = ${num(z.rc)}`, m.Fc ? `F_c = ${m.Fc}` : '', m.Ft ? `F_t = ${m.Ft}` : ''].filter(Boolean);
  rows.forEach((r, i) => out.push(txt(x + wz + 6, y + h - 8 - 13 * (rows.length - 1 - i), r, 'start')));
  return [{ k: 'group', shapes: out, panel: true }];
}
