/** 3D scenes of vat photopolymerization with the motion of `slaFrame` and `dlpFrame`. */
import { kit3d } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { Q, STREAK, carried, field, many } from '../../core/parts3d';
import { mergeMeshes, type SolidOptions, type SolidPart, type SolidVector } from '../../core/solid3d';
import { P } from '../../core/tech';
import { ramp } from './kit';
import type { DlpValues, SlaValues } from './model';
import { PROUD, V, beam, hexa, label, layers, mirror, plan, post, slab, spotGlow, tracks, turnAt, type Body, type Foot } from './solidParts';
import { ARM, TANK, VAT, dlpFrame, relief, slaFrame, type DlpFrame, type SlaFrame } from './vat';

/** Liquid resin: the colour of the cured part, one can look through it. */
const LIQUID = { role: 'clear', tint: ['resin', 0.9], opacity: 0.5 } as const satisfies Partial<SolidPart>;
const uniq = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);

// ───────────────────────────── SLA ─────────────────────────────

/** Room behind and before the part (px). */
const MS = 60;

/**
 * Free surface over the whole vat: the relief of the drawing with the distance to the nearest edge of the square part, so
 * the resin runs in from all four sides. The level beside the part follows from the volume.
 */
export function slaField(f: Pick<SlaFrame, 'kind' | 'u' | 'depth' | 'blade' | 'layer'>): { y: (x: number, z: number) => number; xs: number[]; zs: (front: number) => number[] } {
  const { x0, x1, PL, PR, level } = VAT;
  const W = PR - PL;
  const [cx, cz, R] = [(PL + PR) / 2, -W / 2, W / 2];
  const g = relief({ ...f, dir: f.layer === 0 ? 1 : -1 });
  const r = (x: number, z: number) => Math.max(Math.abs(x - cx), Math.abs(z - cz));
  const e = 0.01;
  const xs = uniq([...linspace(x0, PL, 12), ...linspace(PL + e, PR - e, 29), ...linspace(PR, x1, 13), ...(f.kind === 'sweep' ? [f.blade - e, f.blade + e, f.blade + 6, f.blade - 6, f.blade + 14, f.blade - 14].filter((x) => x > x0 && x < x1) : [])]);
  const zs = (front: number) => uniq([...linspace(-W - MS, -W, 5), ...linspace(-W + e, -e, 25), ...(front > 0 ? linspace(0, front, 5) : [0])]);
  const Z = zs(MS);
  let vol = 0;
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < Z.length; j++) {
    const [a, b, c, d] = [xs[i], xs[i + 1], Z[j], Z[j + 1]];
    vol += ((g(a, r(a, c)) + g(b, r(b, c)) + g(a, r(a, d)) + g(b, r(b, d))) / 4) * (b - a) * (d - c);
  }
  const arm = VAT.arm ** 2;
  const lift = (arm * f.depth - vol) / ((x1 - x0) * (W + 2 * MS) - arm);
  return {
    xs,
    zs,
    y: (x, z) => {
      const q = r(x, z);
      const y = level - lift - g(x, q);
      return q < R ? Math.min(level + f.depth, y) : y;
    },
  };
}

export function slaBody(g: SlaValues, p: number, o: SolidOptions): Body {
  const f = slaFrame(g, p);
  const { x0, x1, bot, level, PL, PR, L } = VAT;
  const W = PR - PL;
  const [ZB, ZM] = [-W - MS, -W / 2];
  const k = kit3d(g.a / W, (PL + PR) / 2, level, o.cutaway);
  const F = k.half ? 0 : MS;
  const foot: Foot = { PL, PR, a: g.a };
  const top = level + f.depth;
  const yPlat = top + 78 + f.layer * L;
  const cured = L * clamp(g.Cd / g.dz, 0.02, 1);
  const surf = slaField(f);
  const box = (a: number, b: number, c: number, d: number, z0 = ZB, z1 = F) => slab(k, a, b, c, d, z0, z1);
  const parts: SolidPart[] = [
    { id: 'vat', role: 'ram', tint: ['fiber', 0.75], mesh: mergeMeshes([box(x0 - 8, 176, x0, bot + 8), box(x1, 176, x1 + 8, bot + 8), box(x0, bot, x1, bot + 8), box(x0 - 8, 176, x1 + 8, bot + 8, ZB - 8, ZB)]) },
    ...(k.half ? [] : [{ id: 'vat-window', role: 'glass', mesh: box(x0 - 8, 176, x1 + 8, bot + 8, F, F + 5) } as SolidPart]),
    { id: 'elevator', role: 'ram', mesh: mergeMeshes([slab(k, ARM - VAT.arm / 2, 60, ARM + VAT.arm / 2, yPlat + 9, ZM - VAT.arm / 2, ZM + VAT.arm / 2), slab(k, PR + 14, yPlat + 1, ARM - VAT.arm / 2, yPlat + 8, ZM - 14, ZM + 14)]) },
    { id: 'elevator-guide', role: 'frame', mesh: mergeMeshes([slab(k, ARM - 12, 20, ARM + 12, 176, ZB - 8, ZB), slab(k, ARM - 10, 78, ARM + 10, 98, ZB, ZM - VAT.arm / 2)]) },
    // perforated platform: the resin drains through it
    { id: 'platform', role: 'die2', mesh: mergeMeshes([...Array.from({ length: 11 }, (_, i) => slab(k, 166 + i * 12, yPlat, 173 + i * 12, yPlat + 9, -W - 14, PROUD)), ...[-W - 14, ZM - 4, -8].map((z) => slab(k, 166, yPlat + 2, PR + 14, yPlat + 9, z, z + 8))]) },
  ];
  // finished layers; if the light does not reach through a layer, liquid stays between them
  parts.push({ id: 'part', role: 'work', mesh: cured < L - 1e-6 ? layers(k, foot, top, yPlat, L, cured) : mergeMeshes([tracks(k, foot, { contour: 1, hatches: f.nd, nd: f.nd, offset: f.layer === 0 ? g.a / f.nd / 2 : 0, spot: { x: 0, y: 0 } }, top, top + L), layers(k, foot, top + L + PROUD, yPlat, L)]) });
  if (f.kind === 'expose') parts.push({ id: 'layer', role: 'work', mesh: tracks(k, foot, f, level, level + cured) });
  parts.push({ id: 'resin', ...LIQUID, edges: false, mesh: field(k, surf.xs, surf.zs(F), surf.y, bot) });
  // levelling blade across the vat
  const yb = level - 16 * (1 - f.down);
  const [z0, z1] = [ZB + 6, k.half ? 1 : F - 6];
  parts.push(
    { id: 'blade', role: 'tool', mesh: k.plate([P(f.blade - 4, yb - 30), P(f.blade + 4, yb - 30), P(f.blade + 4, yb - 5), P(f.blade, yb), P(f.blade - 4, yb - 5)], z0, z1) },
    { id: 'blade-holder', role: 'frame', mesh: mergeMeshes([slab(k, f.blade - 10, yb - 42, f.blade + 10, yb - 29, z0, z1), slab(k, f.blade - 8, 146, f.blade + 8, 172, ZB - 14, z0)]) },
    { id: 'blade-rail', role: 'ram', mesh: k.rod('x', x0 - 8, x1 + 8, 4, { y: 160, z: ZB - 14 }) },
  );
  // laser and scanning mirror
  const on = f.kind === 'expose';
  const sp = plan(foot, f.spot.x, f.spot.y, level - PROUD);
  const tilt = on ? (Math.atan2(sp.x - 230, sp.y - 38) / 2) * (180 / Math.PI) : 0;
  parts.push(
    { id: 'laser-source', role: 'frame', mesh: mergeMeshes([slab(k, 16, 24, 116, 52, ZM - 16, ZM + 16), slab(k, 30, 30, 50, 46, ZB - 8, ZM - 16), slab(k, 16, 24, 28, 176, ZB - 8, ZB), slab(k, 16, 24, 246, 32, ZB - 8, ZB), slab(k, 226, 24, 236, 30, ZB, ZM)]) },
    mirror(k, 'mirror', 230, 38, ZM, 13, 45 - tilt, 11),
  );
  if (on) parts.push(beam(k, 'beam', 'uv', [Q(116, 38, ZM), Q(230, 38, ZM), sp], 1.5), ...spotGlow(k, 'spot', sp, 6, 'uv'));
  const vectors: SolidVector[] = [];
  if (f.kind === 'sweep' && f.down >= 1) { const d = f.layer === 0 ? 1 : -1; vectors.push({ from: k.at(f.blade - 19 * d, yb - 54, ZM), to: k.at(f.blade + 19 * d, yb - 54, ZM), kind: 'velocity' }); }
  if ((f.kind === 'dip' && f.u < 0.5) || (f.kind === 'rise' && f.u < 0.55)) { const [a, b] = f.kind === 'dip' ? [92, 128] : [128, 92]; vectors.push({ from: k.at(ARM + 22, a, ZM), to: k.at(ARM + 22, b, ZM), kind: 'velocity' }); }
  return {
    name: 'stereolithography, laser on a vat of resin',
    parts,
    vectors,
    labels: [
      label(k.at(66, 24, ZM), 'UV laser'),
      label(k.at(238, 30, ZM), 'Scanning mirror'),
      label(k.at(ARM + 3, 74, ZM), 'Elevator'),
      label(k.at(f.blade, yb - 42, ZM), 'Levelling blade'),
      ...(k.half ? [label(k.at(230, top + 48, 0), 'Part')] : []),
      label(k.at(170, yPlat + 6, 0), 'Platform'),
      label(k.at(x0 + 40, 300, F), 'Liquid resin'),
    ],
    viewDir: V(0.24, 0.42, 0.88),
  };
}

// ───────────────────────────── mask projection ─────────────────────────────

const MD = 50;

/** Film over the projector (height above its rest, px) and the level of the resin, both for the whole square vat. */
export function dlpShape(f: DlpFrame): { film: (x: number, z: number) => number; level: number } {
  const { x0, x1, film, PL, PR, level, L } = TANK;
  const W = PR - PL;
  const [cx, cz] = [(PL + PR) / 2, -W / 2];
  const [rx, rz] = [(x1 - x0) / 2, W / 2 + MD];
  // the film stays on the layer over the contact and runs straight to its frame
  const h = (x: number, z: number) => (f.flex <= 0 ? 0 : f.flex * clamp(Math.min((rx - Math.abs(x - cx)) / (rx - f.contact), (rz - Math.abs(z - cz)) / (rz - f.contact)), 0, 1));
  const A = (x1 - x0) * (W + 2 * MD);
  let under = 0;
  if (f.kind !== 'expose' && f.flex > 0) {
    // frustum over the contact square: integral of the area at every height
    const n = 40;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      under += (4 * lerp(rx, f.contact, u) * lerp(rz, f.contact, u) * f.flex) / n;
    }
  }
  // resin at the start less the layers cured from it = resin now; the part always dips into it
  const rest = (A - W * W) * (film - level) + W * W * L * (1 - f.done);
  return { film: h, level: film - (rest + under - W * W * f.gap) / (A - W * W) };
}

export function dlpBody(g: DlpValues, p: number, o: SolidOptions): Body {
  const f = dlpFrame(g, p);
  const { x0, x1, film, PL, PR, L } = TANK;
  const W = PR - PL;
  const cx = (PL + PR) / 2;
  const [ZB, ZM] = [-W - MD, -W / 2];
  const k = kit3d(g.a / W, cx, film, o.cutaway);
  const F = k.half ? 0 : MD;
  const { film: h, level } = dlpShape(f);
  const bottom = film - f.gap;
  const yPlat = bottom - 74 - f.done * L;
  const solid = L * clamp(g.Cd / g.dz, 0.02, 1);
  const box = (a: number, b: number, c: number, d: number, z0 = ZB, z1 = F) => slab(k, a, b, c, d, z0, z1);
  const xs = uniq([...linspace(x0, cx - f.contact, 12), ...linspace(cx - f.contact, cx + f.contact, 9), ...linspace(cx + f.contact, x1, 12)]);
  const zs = uniq([...linspace(ZB, ZM - f.contact, 8), ...linspace(ZM - f.contact, ZM + f.contact, 9), ...linspace(ZM + f.contact, MD, 8)].filter((z) => z < F - 1e-6).concat(F));
  const parts: SolidPart[] = [
    { id: 'vat', role: 'ram', tint: ['fiber', 0.75], mesh: mergeMeshes([box(x0 - 9, 196, x0, film + 4), box(x1, 196, x1 + 9, film + 4), box(x0 - 9, 196, x1 + 9, film + 4, ZB - 9, ZB)]) },
    ...(k.half ? [] : [{ id: 'vat-window', role: 'glass', mesh: box(x0 - 9, 196, x1 + 9, film + 4, F, F + 5) } as SolidPart]),
    { id: 'glass', role: 'glass', mesh: box(x0 - 9, film + 4, x1 + 9, film + 12, ZB - 9) },
    { id: 'film', role: 'ghost', opacity: 0.7, edges: false, mesh: field(k, xs, zs, (x, z) => film - h(x, z) - 0.2, (x, z) => film - h(x, z) + 2.6) },
    { id: 'stand', role: 'frame', mesh: mergeMeshes([...[x0 - 9, x1 - 5].flatMap((x) => [ZB - 9, ...(k.half ? [] : [F - 9])].map((z) => slab(k, x, film + 12, x + 14, 378, z, z + 14))), box(x0 - 9, 378, x1 + 9, 386, ZB - 9, F + (k.half ? 0 : 5))]) },
    // the layers hang from the platform
    { id: 'part', role: 'work', mesh: solid < L - 1e-6
      ? mergeMeshes(Array.from({ length: Math.ceil((bottom - yPlat) / L - 1e-6) }, (_, i) => slab(k, PL, Math.max(yPlat, bottom - i * L - solid), PR, bottom - i * L, -W, PROUD)))
      : mergeMeshes(Array.from({ length: Math.ceil((bottom - yPlat) / L - 1e-6) }, (_, i) => slab(k, PL, Math.max(yPlat, bottom - (i + 1) * L), PR, bottom - i * L, -W, PROUD))) },
    { id: 'platform', role: 'die2', mesh: slab(k, PL - 34, yPlat - 14, PR + 34, yPlat, -W - 30, k.half ? PROUD : 30) },
    { id: 'lift-rod', role: 'ram', mesh: mergeMeshes([post(k, cx, ZM, 11, -20, yPlat - 14)]) },
    { id: 'resin', ...LIQUID, edges: false, mesh: field(k, xs, zs, () => level, (x, z) => film - h(x, z) - 0.4) },
    { id: 'projector', role: 'frame', mesh: mergeMeshes([slab(k, cx - 60, 338, cx + 60, 378, ZM - 34, ZM + 34), turnAt(k, cx, ZM, [P(0, 328), P(17, 328), P(17, 338), P(0, 338)], true)]) },
    { id: 'projector-lens', role: 'glass', mesh: turnAt(k, cx, ZM, [P(0, 322), P(8, 323.5), P(13, 328), P(0, 328)], true) },
  ];
  if (f.cured > 0) parts.push({ id: 'layer', role: 'work', mesh: slab(k, PL, film - Math.min(1, f.cured / g.dz) * L, PR, film - 0.5, -W, PROUD) });
  const light = f.kind === 'expose' ? Math.min(1, f.u * 14, (1 - f.u) * 14) : 0;
  const sq = (r: number, y: number) => [Q(cx - r, y, ZM - r), Q(cx + r, y, ZM - r), Q(cx + r, y, ZM + r), Q(cx - r, y, ZM + r)];
  if (light > 0.02) parts.push({ id: 'light', role: 'uv', opacity: 0.4 * light, edges: false, mesh: hexa(k, sq(5, 322), sq(W / 2, film + 3)) });
  const vectors: SolidVector[] = [];
  if (f.kind !== 'expose' && f.u > 0.06 && f.u < 0.94) {
    const s = f.kind === 'peel' ? 1 : -1;
    vectors.push({ from: k.at(cx + 34, 80 + s * 18, ZM), to: k.at(cx + 34, 80 - s * 18, ZM), kind: 'velocity' });
    // resin runs under the lifted part and is pressed out again
    const go = (f.kind === 'peel' ? ramp(f.u, 0.35, 0.8) : 1) * Math.min(1, (1 - f.u) * 6);
    const y = film - Math.max(4, f.gap * 0.45);
    const z = k.half ? 0.8 : ZM;
    if (go > 0.05) parts.push(many('flow', 'fiber', STREAK, [-1, 1].flatMap((q) => [0, 1, 2].flatMap((j) => carried(k, (s > 0 ? [Q(cx + q * 84, y, z - j * 26), Q(cx + q * 12, y, z - j * 26)] : [Q(cx + q * 12, y, z - j * 26), Q(cx + q * 84, y, z - j * 26)]), p * 900, 4, 4.6 * go, { seed: j + 3 * q, spread: 1.5 })))));
  }
  return {
    name: 'mask projection through the bottom of the vat',
    parts,
    vectors,
    labels: [
      label(k.at(PR + 28, yPlat - 8, 0), 'Platform'),
      ...(k.half ? [label(k.at(cx, bottom - 46, 0), 'Part')] : []),
      label(k.at(x0 + 40, film - 16, F), 'Liquid resin'),
      label(k.at(x1 - 34, film - h(x1 - 34, F) + 1.4, F), 'Transparent film'),
      label(k.at(x0 + 8, film + 9, F), 'Glass'),
      label(k.at(cx - 50, 356, ZM + 34), 'Projector'),
    ],
    viewDir: V(0.26, 0.2, 0.94),
  };
}
