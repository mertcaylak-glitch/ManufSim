/** 3D scenes of the processes with a moving head: filament (`fffFrame`), droplets (`jetFrame`), blown powder (`dedFrame`). */
import { kit3d } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, GRAIN, Q, STREAK, carried, cone, field, many, pipe, polar, ringZ, rounded } from '../../core/parts3d';
import { mergeMeshes, type Instance, type SolidOptions, type SolidPart, type SolidVector, type TriangleMesh } from '../../core/solid3d';
import { DEG, P, TAU, hash, mod } from '../../core/tech';
import { DED, dedFrame, dedLayer, nose, RISE } from './ded';
import { bead } from './draw';
import { JET, jetFrame, jetHeight, stem } from './jet';
import { mm } from './kit';
import type { DedValues, JetValues } from './model';
import { FIL, fffFrame, raster, rasterAt, type AmValues } from './scene';
import { PROUD, V, label, layers, slab, spotGlow, turnAt, type Body } from './solidParts';

const uniq = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);

// ───────────────────────────── fused filament ─────────────────────────────

/** Most roads drawn one by one; more are drawn as one area. */
const ROADS = 110;

/** Size of the hot end against its real one: 1 as long as part and road width go with a standard one. */
export const hotEndScale = (g: AmValues) => Math.max(clamp(1, g.a / 90, g.a / 9), g.h / 1.2);

export function fffBody(g: AmValues, p: number, o: SolidOptions): Body {
  const f = fffFrame(g, p);
  const r = raster(g.a, g.h);
  const hh = r.hh;
  // sheet unit = mm; x to the right, depth z towards the viewer, y = 0 is the top of layer n − 1
  const k = kit3d(1, g.a / 2, 0, o.cutaway);
  const q = hotEndScale(g);
  const t = g.dz;
  const zOf = (y: number) => g.a / 2 - y;
  const parts: SolidPart[] = [];
  const below = Math.min((g.n - 1) * t, 34 * q);
  const short = below < (g.n - 1) * t - 1e-9;
  // finished layers: one groove stands for several of them
  const N = Math.max(1, Math.min(g.n - 1, 22));
  const H = below / N;
  parts.push({ id: 'part', role: 'work', mesh: mergeMeshes(Array.from({ length: N }, (_, i) => slab(k, 0, i * H, g.a, (i + 1) * H, -g.a / 2, g.a / 2))) });
  if (!short) parts.push({ id: 'plate', role: 'die2', mesh: slab(k, -10 * q, below, g.a + 10 * q, below + 2.4 * q, -g.a / 2 - 10 * q, g.a / 2 + 10 * q) });

  const road = (x: number, y0: number, y1: number, top: number): TriangleMesh => (y1 - y0 > 1e-6 ? k.plate(bead(x, top + t, hh * 1.02, t), zOf(y1), zOf(y0)) : slab(k, 0, 0, 0, 0, 0, 0));
  const across = (y: number, x0: number, x1: number, top: number): TriangleMesh => slab(k, x0, top, x1, top + t, zOf(y) - hh / 2, zOf(y) + hh / 2);
  /** Roads of one layer after s mm of path. */
  const laid = (s: number, top: number): TriangleMesh => {
    const out: TriangleMesh[] = [];
    const side = g.a - hh;
    const per = (i: number) => clamp(s - i * side, 0, side);
    const e = hh / 2;
    if (per(0) > 0) out.push(across(e, 0, e + per(0) + (per(0) >= side ? e : 0), top));
    if (per(1) > 0) out.push(road(g.a - e, e, e + per(1), top));
    if (per(2) > 0) out.push(across(g.a - e, g.a - e - per(2), g.a, top));
    if (per(3) > 0) out.push(road(e, g.a - e - per(3), g.a - e, top));
    const w = s - r.Lper - r.link;
    if (w > 0) {
      const at = rasterAt(g.a, g.h, s);
      const done = s >= r.L - 1e-9 ? r.nr : Math.max(0, at.road);
      const [y0, y1] = [1.5 * hh, g.a - 1.5 * hh];
      if (done > ROADS) out.push(slab(k, hh, top, hh + (done - ROADS) * hh, top + t, zOf(g.a - hh), zOf(hh)));
      for (let i = Math.max(0, done - ROADS); i < done; i++) out.push(road(1.5 * hh + i * hh, y0 - e, y1 + e, top));
      if (done < r.nr) out.push(at.dir > 0 ? road(1.5 * hh + done * hh, y0 - e, at.y, top) : road(1.5 * hh + done * hh, at.y, y1 + e, top));
    }
    return mergeMeshes(out);
  };
  const s0 = f.layer === 1 ? r.L : f.s;
  parts.push({ id: 'layer-1', role: 'work', edges: false, mesh: laid(s0, -t) });
  if (f.layer === 1 && f.extruding) parts.push({ id: 'layer-2', role: 'work', edges: false, mesh: laid(f.s, -2 * t) });

  // hot end over the nozzle position; its section turns with it
  const [hx, hz] = [f.x, zOf(f.y)];
  const tip = -f.zTip * t;
  const Z = (z: number) => tip - z * q;
  const turn = (pts: [number, number][], whole = false) => turnAt(k, hx, hz, pts.map(([x, z]) => P(x, z)), whole);
  const ro = g.h / 2;
  const fw = Math.max(0.5 * q, 1.25 * g.h);
  const bore = Math.max(q, ro);
  const back = (d: number) => hz - d * q;
  const front = (d: number) => (k.half ? hz : hz + d * q);
  const X = (d: number) => hx + d * q;
  // the bead behind the nozzle is still soft
  if (f.extruding) {
    const L = Math.min(5 * q, g.a / 3);
    const top = tip - Math.min(0.12 * t, 0.05);
    const at = rasterAt(g.a, g.h, f.s);
    const n = 9;
    const trail = Array.from({ length: n }, (_, i) => rasterAt(g.a, g.h, Math.max(at.road >= 0 ? f.s - at.along : 0, f.s - (L * i) / (n - 1))));
    const soft: TriangleMesh[] = [];
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [trail[i], trail[i + 1]];
      const e = hh * 0.5;
      soft.push(slab(k, Math.min(a.x, b.x) - e, top, Math.max(a.x, b.x) + e, tip + t, zOf(Math.max(a.y, b.y)) - (Math.abs(a.y - b.y) > 1e-6 ? 0 : e), zOf(Math.min(a.y, b.y)) + (Math.abs(a.y - b.y) > 1e-6 ? 0 : e)));
    }
    parts.push({ id: 'soft-road', role: 'polymelt', edges: false, mesh: mergeMeshes(soft) });
  }
  const zMelt = Z(12.5);
  parts.push(
    { id: 'nozzle', role: 'brass', mesh: turn([[ro, tip], [fw, tip], [Math.max(3 * q, fw), Z(2)], [Math.max(3.5 * q, fw), Z(2)], [Math.max(3.5 * q, fw), Z(4.5)], [Math.max(2.6 * q, bore + 0.3 * q), Z(4.5)], [Math.max(2.6 * q, bore + 0.3 * q), Z(9.5)], [bore, Z(9.5)], [bore, Z(1.5)], [ro, Z(0.6)]]) },
    { id: 'heat-break', role: 'ram', mesh: turn([[bore, Z(9.5)], [bore + 0.6 * q, Z(9.5)], [bore + 0.6 * q, Z(17)], [bore, Z(17)]]) },
    { id: 'melt', role: 'polymelt', edges: false, mesh: turn([[0, tip], [ro * 0.98, tip], [ro * 0.98, Z(0.6)], [bore * 0.98, Z(1.5)], [bore * 0.98, Z(9.5)], [(FIL / 2) * q, zMelt], [0, zMelt]]) },
  );
  // heater block with a bore, cut through the nozzle axis
  const bb = Math.max(2.6 * q, bore + 0.3 * q);
  parts.push({ id: 'heater-block', role: 'frame', mesh: mergeMeshes(k.half
    ? [slab(k, X(-8), Z(14.5), hx - bb, Z(4.5), back(8), hz), slab(k, hx + bb, Z(14.5), X(10), Z(4.5), back(8), hz), slab(k, hx - bb, Z(14.5), hx + bb, Z(4.5), back(8), hz - bb), slab(k, hx - bb, Z(14.5), hx - bore - 0.6 * q, Z(9.5), hz - bb, hz), slab(k, hx + bore + 0.6 * q, Z(14.5), hx + bb, Z(9.5), hz - bb, hz)]
    : [slab(k, X(-8), Z(14.5), X(10), Z(4.5), back(8), front(8))]) });
  const zc = k.half ? hz + 0.05 * q : hz + 8.3 * q;
  parts.push(
    { id: 'heater-cartridge', role: 'hot', edges: false, mesh: k.rod('z', back(9), zc, 3 * q, { x: X(5.6 + Math.max(0, bb / q - 2.6)), y: Z(9.5) }) },
    { id: 'sensor', role: 'ram', mesh: k.rod('z', back(9), zc, q, { x: X(-5.4), y: Z(12) }) },
    { id: 'heat-sink', role: 'die2', mesh: mergeMeshes([
      turn([[bore, Z(17)], [Math.max(2.4 * q, bore + 0.5 * q), Z(17)], [Math.max(2.4 * q, bore + 0.5 * q), Z(33.5)], [bore, Z(33.5)]]),
      ...Array.from({ length: 8 }, (_, i) => 17 + 2 * i).map((z) => turn([[bore + 0.2 * q, Z(z)], [11 * q, Z(z)], [11 * q, Z(z + 1)], [bore + 0.2 * q, Z(z + 1)]])),
    ]) },
    { id: 'filament', role: 'work', edges: false, mesh: turn([[0, zMelt], [(FIL / 2) * q, zMelt], [(FIL / 2) * q, Z(56)], [0, Z(56)]], true) },
  );
  // marks on the filament move down with it, toothed drive wheels pull it in
  const marks = Array.from({ length: 15 }, (_, j) => 12.8 + j * 3 + mod(-f.filament / q, 3)).filter((z) => z < 55.6 && z > 12.9);
  parts.push({ id: 'filament-marks', role: 'rubber', edges: false, opacity: 0.6, mesh: mergeMeshes(marks.map((z) => turn([[0, Z(z)], [(FIL / 2 + 0.04) * q, Z(z)], [(FIL / 2 + 0.04) * q, Z(z + 0.25)], [0, Z(z + 0.25)]], true))) });
  const rg = 4.5;
  const deg = f.filament / q / rg / DEG;
  parts.push(
    { id: 'drive-gears', role: 'tool', mesh: mergeMeshes([-1, 1].flatMap((sg) => {
      const c = P(X(sg * (rg + FIL / 2)), Z(39.5));
      const teeth = Array.from({ length: 48 }, (_, i) => polar(c, (i % 4 < 2 ? rg : rg - 0.45) * q, -sg * deg + i * 7.5 + 3.75));
      return [k.plate(teeth, hz - 2.4 * q, hz + 2.4 * q), ringZ(k, c, 0, 1.4 * q, hz + 2.4 * q, hz + 3.4 * q), k.plate([polar(c, 1.6 * q, -sg * deg + 12), polar(c, 3.4 * q, -sg * deg + 8), polar(c, 3.4 * q, -sg * deg - 8), polar(c, 1.6 * q, -sg * deg - 12)], hz + 2.4 * q, hz + 2.8 * q)];
    })) },
    { id: 'extruder-body', role: 'frame', mesh: mergeMeshes([slab(k, X(-12), Z(49), X(12), Z(33.5), back(6), back(3)), slab(k, X(-12), Z(36), X(-2), Z(33.5), back(3), back(-3)), slab(k, X(2), Z(36), X(12), Z(33.5), back(3), back(-3))]) },
    many('fan-air', 'fiber', STREAK, [-1, 0, 1].flatMap((d) => carried(k, [Q(X(-24), Z(25 + d * 5), hz + (k.half ? -3 * q : 0)), Q(X(-11.5), Z(25 + d * 5), hz + (k.half ? -3 * q : 0))], p * 160 * q, 5, 1.5 * q, { seed: d + 2, spread: 0.6 * q, width: 7 * q })), 0.8),
  );
  // the frame of the picture holds the head at every place over the part
  const m = 24 * q;
  const top = -2 * t - 56 * q;
  return {
    name: 'fused filament fabrication, hot end over the part',
    scale: q === 1 && !short ? 'Hot end and part to scale' : q === 1 ? 'To scale, lower layers left out' : 'Part to scale, hot end schematic',
    parts,
    labels: [
      label(k.at(hx, Z(54), hz), `Filament Ø${FIL} mm`),
      label(k.at(X(9), Z(39.5), hz + 2.4 * q), 'Drive gears'),
      label(k.at(X(10), Z(26), hz), 'Heat sink'),
      label(k.at(X(9.4), Z(7), hz), 'Heater block'),
      label(k.at(X(-2.6), Z(3), hz), `Nozzle, Ø ≈ h = ${mm(g.h)}`),
      label(k.at(g.a * 0.8, below * 0.6, g.a / 2), 'Part'),
    ],
    viewDir: V(0.3, 0.34, 0.89),
    clipBox: { min: V(k.X(-m), k.Y(below + 3 * q), -g.a / 2 - m), max: V(k.X(g.a + m), k.Y(top), g.a / 2 + m) },
  };
}

// ───────────────────────────── material jetting ─────────────────────────────

export function jetBody(g: JetValues, p: number, o: SolidOptions): Body {
  const f = jetFrame(g, p);
  const { y, PL, PR, SL, SR, L, pitch, lag, fall } = JET;
  const W = PR - PL;
  const side = PL - SL;
  const [ZB, ZM] = [-W - side, -W / 2];
  const k = kit3d(g.a / W, (PL + PR) / 2, y, o.cutaway);
  const F = k.half ? 0 : side;
  const print = f.kind === 'print';
  const top = y + (print ? L : (f.lowered - f.layer) * L);
  const wide = 5 + f.done;
  const total = 9 + f.done;
  const yTray = top + total * L;
  const box = (a: number, b: number, c: number, d: number, z0 = ZB, z1 = F) => slab(k, a, b, c, d, z0, z1);
  const foot = { PL, PR, a: g.a };
  const WAX = { role: 'foam' } as const;
  const parts: SolidPart[] = [
    { id: 'part', role: 'work', mesh: mergeMeshes([layers(k, foot, top + PROUD, top + wide * L, L), ...Array.from({ length: total - wide }, (_, i) => slab(k, stem[0], top + (wide + i) * L, stem[1], top + (wide + i + 1) * L, -W, PROUD))]) },
    { id: 'support', ...WAX, edges: false, mesh: mergeMeshes([box(SL, top, PL, yTray), box(PR, top, SR, yTray), box(PL, top, PR, yTray, ZB, -W), box(PL, top + wide * L, stem[0], yTray, -W, 0), box(stem[1], top + wide * L, PR, yTray, -W, 0), box(PL, top, PR, yTray, 0, F)]) },
    { id: 'tray', role: 'die2', mesh: mergeMeshes([box(96, yTray, 384, yTray + 12, ZB - 14, F + (k.half ? 0 : 14)), k.rod('y', yTray + 12, 372, 10, { x: 240, z: ZM })]) },
  ];
  const xc = f.x;
  if (print) {
    // printed layer: bumps of the droplets between nozzle and roller, flat behind the roller
    const x0 = Math.max(SL, xc + JET.roller);
    const x1 = Math.min(SR, xc + JET.support - lag);
    const grid = (a: number, b: number) => uniq([a, b, ...linspace(a, b, 5), ...(x1 > x0 ? linspace(x0, x1, Math.ceil((x1 - x0) / 2)).filter((x) => x > a && x < b) : []), ...[x0 - 0.01, xc + JET.part - lag, xc + JET.support - lag].filter((x) => x > a && x < b)]);
    const zs = (a: number, b: number) => linspace(a, b, Math.max(3, Math.round((b - a) / (pitch / 3)) + 1));
    const zone = (id: string, look: Pick<SolidPart, 'role' | 'tint'>, areas: [number, number, number, number][], part: boolean) => {
      const h = (x: number, z: number) => { const v = jetHeight(xc, x, part); return x < xc + JET.roller ? v : v * (1 + 0.1 * Math.cos((TAU * z) / pitch)); };
      const wet = xc + JET.lamp;
      const mesh = (a: number, b: number, z0: number, z1: number) => { const end = Math.min(b, xc + (part ? JET.part : JET.support) - lag); return end - a > 0.3 ? field(k, grid(a, end), zs(z0, z1), (x, z) => y + L - Math.max(0.02, h(x, z)) - (part ? PROUD : 0), y + L) : slab(k, 0, 0, 0, 0, 0, 0); };
      // it stays wet and bright until the lamp has passed
      const [dry, soft] = [mergeMeshes(areas.map(([a, b, z0, z1]) => mesh(a, Math.min(b, wet), z0, z1))), mergeMeshes(areas.map(([a, b, z0, z1]) => mesh(Math.max(a, wet), b, z0, z1)))];
      if (dry.indices.length) parts.push({ id, ...look, edges: false, mesh: dry });
      if (soft.indices.length) parts.push({ id: `${id}-wet`, ...look, tint: ['fiber', part ? 0.45 : 0.8], edges: false, mesh: soft });
    };
    zone('part-layer', { role: 'work' }, [[PL, PR, -W, PROUD]], true);
    zone('support-layer', WAX, [[SL, PL, ZB, F], [PR, SR, ZB, F], [PL, PR, ZB, -W], ...(k.half ? [] : [[PL, PR, 0, F] as [number, number, number, number]])], false);
    // droplets of both materials fall straight down
    const r0 = Math.sqrt((pitch * L * (1 + JET.over)) / Math.PI) * 0.72;
    const drops = { part: [] as Instance[], support: [] as Instance[] };
    for (let x = SL + pitch / 2; x < SR; x += pitch) for (let z = ZB + pitch / 2; z < F + 0.1; z += pitch) {
      const inPart = x > PL && x < PR && z > -W && z < 0.1;
      const u = (xc + (inPart ? JET.part : JET.support) - x + 1.5 * (hash(Math.round(z), 3) - 0.5)) / lag;
      if (u > 0 && u < 1) drops[inPart ? 'part' : 'support'].push({ at: k.at(x, y - fall + (fall + L - r0) * u, z), s: r0 * k.u });
    }
    parts.push(many('part-drops', 'work', BALL, drops.part), many('support-drops', 'foam', BALL, drops.support));
  }
  // carriage over the whole depth of the tray
  const [z0, z1] = [ZB - 4, k.half ? 1.5 : F + 4];
  const lamp = xc + JET.lamp;
  const yh = y - fall;
  const up = print ? 0 : 6 * Math.min(1, f.u * 12, (1 - f.u) * 12);
  const c = P(xc + JET.roller, y - 9 - up);
  const a = print ? (-((xc - JET.from) / 9) * 1.3) / DEG : 0;
  parts.push(
    { id: 'rails', role: 'ram', mesh: mergeMeshes([ZB + 14, Math.min(F, 0) - 14].map((z) => k.rod('x', 8, 476, 4, { y: 108, z }))) },
    { id: 'carriage', role: 'frame', mesh: mergeMeshes([slab(k, xc - 70, 96, xc + 64, 120, z0, z1), slab(k, c.x - 3, 120, c.x + 3, c.y, z0, z0 + 5)]) },
    { id: 'lamp', role: 'frame', mesh: slab(k, lamp - 11, 120, lamp + 11, 194, z0, z1) },
    { id: 'lamp-glass', role: print ? 'uv' : 'glass', opacity: 0.9, mesh: slab(k, lamp - 8, 194, lamp + 8, 203, z0 + 1, z1 - 0.5) },
    { id: 'heads', role: 'die', mesh: mergeMeshes([JET.part, JET.support].flatMap((d) => [slab(k, xc + d - 9, 120, xc + d + 9, 154, z0, z1), k.plate([P(xc + d - 9, 154), P(xc + d + 9, 154), P(xc + d + 9, yh - 6), P(xc + d + 4, yh), P(xc + d - 4, yh), P(xc + d - 9, yh - 6)], z0, z1)])) },
    { id: 'part-ink', role: 'work', mesh: slab(k, xc + JET.part - 6, 126, xc + JET.part + 6, 152, z1, z1 + 0.8) },
    { id: 'support-ink', ...WAX, mesh: slab(k, xc + JET.support - 6, 126, xc + JET.support + 6, 152, z1, z1 + 0.8) },
    { id: 'roller', role: 'tool', mesh: ringZ(k, c, 0, 9, z0 + 6, z1) },
    { id: 'roller-mark', role: 'insert', edges: false, mesh: mergeMeshes([0, 120, 240].map((d) => k.plate([polar(c, 2, a + d - 12), polar(c, 7.5, a + d - 5), polar(c, 7.5, a + d + 5), polar(c, 2, a + d + 12)], z1, z1 + 0.7))) },
    { id: 'scraper', role: 'brass', mesh: k.plate([P(c.x - 17, c.y - 9), P(c.x - 9.3, c.y - 3), P(c.x - 17, c.y + 1)], z0 + 6, z1) },
  );
  const light = print ? Math.min(1, f.u * 20, (1 - f.u) * 20) : 0;
  if (light > 0.02) parts.push({ id: 'light', role: 'uv', opacity: 0.35 * light, edges: false, mesh: k.plate([P(lamp - 8, 203), P(lamp + 8, 203), P(lamp + 15, y - 1), P(lamp - 15, y - 1)], z0 + 2, z1 - 1) });
  const d = print ? 1 : -1;
  const vectors: SolidVector[] = f.u > 0.04 && f.u < 0.96 ? [{ from: k.at(xc - 22 * d, 82, ZM), to: k.at(xc + 22 * d, 82, ZM), kind: 'velocity' }] : [];
  return {
    name: 'material jetting with levelling roller and lamp',
    parts,
    vectors,
    labels: [
      label(k.at(lamp, 128, z1), 'UV lamp'),
      label(k.at(c.x, c.y, z1), 'Roller'),
      label(k.at(xc + JET.part, 128, z1), 'Part nozzle'),
      label(k.at(xc + JET.support, 134, z1), 'Support nozzle'),
      ...(k.half ? [label(k.at(240, top + 3 * L, 0), 'Part')] : []),
      label(k.at(SL + 20, yTray - 14, F), 'Support'),
    ],
    viewDir: V(0.28, 0.32, 0.9),
  };
}

// ───────────────────────────── directed energy deposition ─────────────────────────────

/** Beads drawn behind the plane of the first bead (even, so that the nozzle ends where it began). */
export const dedPasses = (g: DedValues) => (g.a / g.w >= 3 ? clamp(2 * Math.round((g.a / g.w - 1) / 4), 2, 8) : 0);

export function dedBody(g: DedValues, p: number, o: SolidOptions): Body {
  const M = dedPasses(g);
  const f = dedFrame(g, p, M || 2);
  const { PL, PR, y, stand } = DED;
  const W = PR - PL;
  const w = W / (2 * M + 1); // distance of the beads (px); bead 0 lies in the plane z = 0
  const t = dedLayer(g);
  const k = kit3d(g.a / W, (PL + PR) / 2, y, o.cutaway);
  const [ZB, F] = [-W / 2, k.half ? 0 : W / 2];
  const on = f.kind !== 'step';
  const sub = 342;
  /** Bead that is being laid (0 = in the plane) and the share of the layer that is there. */
  const j = f.kind === 'bead' ? 0 : f.kind === 'behind' ? Math.min(M - 1, Math.floor(f.behind)) : -1;
  const now = f.kind === 'bead' ? 0 : f.layer === 0 ? j + 1 : M - j;
  const from = f.dir > 0 ? PL : PR;
  const share = (layer: 0 | 1, i: number, x: number): number => {
    // beads before the plane belong to the first half of layer n
    if (i > 0) return layer === 0 ? 1 : 0;
    const b = -i;
    if (layer < f.layer) return 1;
    if (layer > f.layer) return 0;
    if (on && b === now) { const s = (f.x - x) * f.dir; const len = Math.abs(f.x - from); return nose(s) * Math.min(1, len / 6); }
    if (f.kind === 'step') return 0;
    if (layer === 0) return b < now ? 1 : 0;
    return b > now ? 1 : 0;
  };
  const par = (z: number, i: number) => Math.max(0, 1 - ((z - i * w) / (0.75 * w)) ** 2);
  const sum = (x: number, z: number, layer: 0 | 1) => { const c = Math.round(z / w); let s = 0; for (let i = c - 1; i <= c + 1; i++) if (Math.abs(i) <= M) s += share(layer, i, x) * par(z, i); return s; };
  const base = (z: number) => { const c = Math.round(z / w); let s = 0; for (let i = c - 1; i <= c + 1; i++) if (Math.abs(i) <= M) s += par(z, i); return s; };
  // ripple of layer n − 1, on it layer n and n + 1; the mean height of the beads is t
  const surface = (x: number, z: number) => y + t * (1 - base(z)) - t * (sum(x, z, 0) + sum(x, z, 1));
  const zs = uniq([...linspace(ZB, F, Math.round(((F - ZB) / w) * 6) + 1)]);
  const nx = on ? linspace(f.x - f.dir * RISE, f.x, 9).concat(f.x + f.dir * 0.05) : [];
  const xs = uniq([PL, PR, ...linspace(PL, PR, 7), ...nx.filter((x) => x > PL && x < PR)]);
  const parts: SolidPart[] = [
    { id: 'substrate', role: 'die2', mesh: slab(k, 56, sub, 422, sub + 22, -W / 2 - 50, k.half ? 0 : W / 2 + 50) },
    { id: 'part', role: 'work', mesh: mergeMeshes(Array.from({ length: Math.max(1, Math.ceil((sub - y - t) / t)) }, (_, i) => slab(k, PL, y + t + i * t, PR, Math.min(sub, y + (i + 2) * t), ZB, F))) },
    { id: 'beads', role: 'work', edges: false, mesh: field(k, xs, zs, surface, y + t) },
  ];
  // melt pool in the nose of the bead and the hot metal behind it: patches just above the surface
  const zc = -now * w;
  if (on) {
    const patch = (id: string, role: 'melt' | 'hot', len: number, ahead: number, up: number, deep: number, wide: number): SolidPart => {
      const [q0, q1] = [f.x + f.dir * ahead, f.x + f.dir * ahead - f.dir * len];
      const [a, b] = [clamp(Math.min(q0, q1), PL, PR), clamp(Math.max(q0, q1), PL, PR)];
      const [c, r] = [(q0 + q1) / 2, len / 2];
      const zf = Math.min(k.half ? PROUD : Infinity, zc + wide);
      const X = linspace(a, Math.max(a + 0.1, b), 17);
      const Zs = linspace(zc - wide, zf, 13);
      const inside = (x: number, z: number) => clamp((1 - ((x - c) / r) ** 2 - ((z - zc) / wide) ** 2) * 5, 0, 1);
      const face = (x: number, z: number) => surface(clamp(x, PL, PR), clamp(z, ZB, F));
      return { id, role, edges: false, mesh: field(k, X, Zs, (x, z) => face(x, z) + 1.2 - (1.2 + up) * inside(x, z), (x, z) => face(x, z) + 1.6 + deep * inside(x, z)) };
    };
    const run = Math.abs(f.x - from);
    if (run > 24) parts.push(patch('hot-bead', 'hot', Math.min(84, run), -6, 0.45, 1, w * 0.62));
    if (run > 1) parts.push(patch('pool', 'melt', Math.min(30, run + 8), 6, 0.9, 5, w * 0.66));
  }
  // coaxial nozzle: laser in the middle, powder in the ring around it
  const yn = y - f.up * t - stand;
  const xc = f.x;
  // at the end of a pass it moves on to the next bead; the step up keeps the place
  const zz = f.kind === 'step' ? -M * w : zc;
  const turn = (pts: [number, number][]) => turnAt(k, xc, zz, pts.map(([r, v]) => P(r, v)));
  parts.push(
    { id: 'nozzle-inner', role: 'copper', mesh: turn([[8, yn], [12, yn], [20, yn - 60], [20, yn - 92], [10, yn - 92]]) },
    { id: 'nozzle-outer', role: 'brass', mesh: turn([[17, yn], [24, yn], [40, yn - 58], [40, yn - 92], [26, yn - 92], [26, yn - 60]]) },
    { id: 'powder-ring', role: 'powder', edges: false, mesh: turn([[12.2, yn], [16.8, yn], [25.8, yn - 60], [25.8, yn - 91.5], [20.2, yn - 91.5], [20.2, yn - 60]]) },
    { id: 'nozzle-cap', role: 'frame', mesh: turn([[10, yn - 100], [40, yn - 100], [40, yn - 92], [10, yn - 92]]) },
    { id: 'powder-lines', role: 'rubber', edges: false, mesh: mergeMeshes([-1, 1].map((s) => pipe(k, rounded([Q(xc + s * 27, yn - 98, zz - 8), Q(xc + s * 27, yn - 114, zz - 8), Q(xc + s * 46, yn - 128, zz - 14)], 10), 4))) },
  );
  const seen = y - f.layer * t - t * 0.5;
  if (on) {
    const op = Math.min(1, f.u * 30);
    parts.push({ id: 'beam', role: 'laser', opacity: 0.55 * op, edges: false, mesh: mergeMeshes([cone(k, Q(xc, yn - 118, zz), Q(xc, seen, zz), 7, 2.4, 24)]) }, ...spotGlow(k, 'spot', Q(xc - f.dir * 2, seen, zz), 7));
    const n = 130;
    const grains: Instance[] = [];
    for (let i = 0; i < n; i++) {
      const u = mod(p * 34 + i / n, 1);
      const hit = mod(i * 0.7548, 1) < g.eta;
      const a = i * 2.39996;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      const q = mod(i * 0.618, 1);
      const r0 = 13 + 3.4 * q;
      const r1 = hit ? 5 * q : -(9 + 11 * q);
      const v = Math.min(1, u / 0.62);
      let r = lerp(r0, r1, v);
      let yy = lerp(yn, seen, v);
      let size = 1.3;
      if (u >= 0.62) {
        if (hit) continue; // it has melted into the pool
        const e = (u - 0.62) / 0.38;
        r = r1 - 24 * e * (0.6 + hash(i));
        yy = seen - 34 * e * (1 - e) - 2;
        size *= 1 - e;
      }
      if (size > 0.02) grains.push({ at: k.at(xc + r * ca, yy, zz + r * sa), s: size * k.u * op });
    }
    parts.push(many('powder-stream', 'grit', GRAIN, grains), many('gas', 'fiber', STREAK, Array.from({ length: 8 }, (_, i) => (i * TAU) / 8 + 0.3).flatMap((a, i) => carried(k, [Q(xc + 28 * Math.cos(a), yn - 2, zz + 28 * Math.sin(a)), Q(xc + 24 * Math.cos(a), seen - 6, zz + 24 * Math.sin(a))], p * 500, 3, 3, { seed: i })), 0.65));
  }
  const vectors: SolidVector[] = [];
  if (on && f.u > 0.04 && f.u < 0.96) vectors.push({ from: k.at(xc + f.dir * 48, yn - 30, zz), to: k.at(xc + f.dir * 84, yn - 30, zz), kind: 'velocity' });
  if (!on) vectors.push({ from: k.at(xc + 54, yn - 16, zz), to: k.at(xc + 54, yn - 50, zz), kind: 'velocity' });
  const roomy = 60 + W / 2;
  return {
    name: 'directed energy deposition with a powder nozzle',
    parts,
    vectors,
    labels: [
      label(k.at(xc, yn - 112, zz), 'Laser beam'),
      label(k.at(xc - 38, yn - 120, zz - 12), 'Powder'),
      label(k.at(xc - 36, yn - 70, zz), 'Nozzle'),
      label(k.at(xc + 26, yn + 14, zz), 'Shield gas', 'muted'),
      label(k.at(PL + 40, y + 60, F), 'Part'),
      label(k.at(78, sub + 10, k.half ? 0 : W / 2 + 50), 'Substrate'),
    ],
    viewDir: V(0.3, 0.42, 0.86),
    clipBox: { min: V(k.X(50), k.Y(sub + 26), -roomy * k.u - 1e-6), max: V(k.X(428), k.Y(y - 2 * t - stand - 132), roomy * k.u) },
  };
}
