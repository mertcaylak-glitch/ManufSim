/** Forging and extrusion defects in 3D: the calculated metal flow as bodies, left with the defect, right the sound practice. */
import { carve, turnedX } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import { kit3d, type Kit } from '../../core/kit3d';
import { lerp } from '../../core/numeric';
import { V, disc, label, post, quad, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, type SolidLabel, type SolidOptions, type SolidPart, type SolidVector } from '../../core/solid3d';
import { P } from '../../core/tech';
import { GLASS } from '../castingx/metal3d';
import { pieces } from '../flow/material';
import { fixed } from '../sheetx/tools3d';
import { EXTRUDED, EY, GRAINS, boundaries, burstsAt, dieOutline, firTree, frontAt, hotPose, openedAt, pipeShare, skinPose, state, zonePose, type State } from './bulkExtrude';
import { FORGED, apartAt, crackShare, forgePose, stroke } from './bulkForge';
import { WIN } from './closeup3d';
import { ink } from './ink3d';
import { ramp } from './parts';

const named = (good: boolean, parts: readonly SolidPart[]): SolidPart[] => parts.map((q) => ({ ...q, id: `${good ? 'good' : 'bad'}-${q.id}` }));
const side = (good: boolean) => (good ? -8 : 372);

// ───────────────────────────── forging ─────────────────────────────

const CX = 184;
const DEPTH = 62;
type Mark = { text: string; x: number; y: number };

function forged(name: string, op: keyof typeof FORGED, p: number, titles: [string, string], mark: { bad: (u: number) => Mark | undefined; title?: (good: boolean, u: number) => { x: number; y: number } }): Body {
  const u = stroke(p);
  const d = FORGED[op];
  const labels: SolidLabel[] = [];
  const vectors: SolidVector[] = [];
  const parts: SolidPart[] = [];
  const low = (f: typeof d.bad) => 30 - Math.min(...f.die.filter((q) => q[1] > -120).map((q) => q[1]));
  const deep = Math.max(low(d.bad), low(d.good));
  const span = Math.max(d.bad.open as number, d.good.open as number);
  for (const good of [false, true]) {
    const f = good ? d.good : d.bad;
    const s = forgePose(f, u, { apart: apartAt(p), crack: good ? 0 : crackShare(u, d.crack), laps: !good && !!d.laps });
    // the lower die stands on the bed of the press, only the upper one moves
    const k: Kit = kit3d(1, side(good), s.dy, true);
    const on = (l: readonly Pt[]) => l.map((q) => P(CX + q.x, q.y));
    const red = [...s.laps, ...s.cracks];
    const top = -low(f) - s.dy;
    parts.push(...named(good, [
      { id: 'metal', role: 'hot', edges: false, mesh: carve(k, [on(s.body)], [], -DEPTH, 0.4) },
      { id: 'fibres', role: 'rubber', edges: false, mesh: ink(k, s.fibres.map(on), 0.75, 0.2, 0.7) },
      ...(red.length ? [{ id: 'cracks', role: 'crack' as const, edges: false, mesh: ink(k, red.map(on), 2.6, 0.2, 1.1) }] : []),
      { id: 'upper-die', role: 'die', mesh: carve(k, [on(s.die(1))], [], -DEPTH, 0) },
      { id: 'lower-die', role: 'die2', mesh: carve(k, [on(s.die(-1))], [], -DEPTH, 0) },
      { id: 'slide', role: 'ram', mesh: slab(k, 6, top - 14, 362, top, -DEPTH - 26, 0) },
      { id: 'bed', role: 'frame', mesh: slab(k, 6, low(f) + s.dy, 362, deep + s.dy + 12, -DEPTH - 26, 0) },
      { id: 'columns', role: 'ram', mesh: mergeMeshes([26, 342].map((x) => post(k, x, -DEPTH - 14, 6, -deep - 2 * span + s.dy - 26, deep + s.dy))) },
    ]));
    if (u > 0 && u < 1) vectors.push({ from: k.at(CX, top - 50, -DEPTH / 2), to: k.at(CX, top - 18, -DEPTH / 2), kind: 'velocity' });
    const t = mark.title?.(good, u);
    labels.push(label(t ? k.at(CX + t.x, t.y, 1) : k.at(60, top - 14, -20), titles[good ? 1 : 0]));
    const m = good ? undefined : mark.bad(u);
    if (m) labels.push(label(k.at(CX + m.x, m.y, 1), m.text));
  }
  const w = kit3d(1, 0, 0, false);
  return { name, uncut: true, parts: [...parts, { id: 'floor', role: 'frame', mesh: slab(w, -372, deep + 12, 372, deep + 22, -DEPTH - 40, 24) }], vectors, labels, viewDir: V(0.14, 0.3, 0.94) };
}

export const laps3d = (p: number): Body => forged('laps in the web, thin and right web', 'laps', p, ['Web too thin', 'Right web volume'], {
  bad: (u) => (u > 0.96 ? { text: 'Laps in the web', x: 20, y: -4 } : u > 0.72 ? { text: 'The web buckles', x: 18, y: -6 } : undefined),
});
export const internalCracks3d = (p: number): Body => forged('internal cracks, thick and right web', 'internal_cracks', p, ['Web too thick', 'Right web volume'], {
  bad: (u) => (u > 0.88 ? { text: 'Crack through the rib', x: 78, y: -18 } : undefined),
});
export const smallFillets3d = (p: number): Body => forged('small and large die fillet', 'small_fillets', p, ['Small fillet radius', 'Large fillet radius'], {
  // the headings point at the fillets of the upper dies
  title: (good, u) => (good ? { x: 46, y: -17 - (FORGED.small_fillets.good.open as number) * (1 - u) - apartAt(p) } : { x: 53, y: -10 - (FORGED.small_fillets.bad.open as number) * (1 - u) - apartAt(p) }),
  bad: (u) => (u > 0.93 ? { text: 'Cold shut (lap)', x: -63, y: 27 } : undefined),
});

// ───────────────────────────── extrusion ─────────────────────────────

/** Ends of the view: container and product go on beyond them, as in the drawing. */
const [XA, XB] = [4, 362];
const BASE = EY + 118;
/** Outline (x, radius) of a line of the upper half of the drawing. */
const radial = (l: readonly Pt[]) => l.map((q) => P(q.x, Math.abs(q.y)));

interface Column { k: Kit; good: boolean; s: State; u: number }
/** Product up to the end of the view, also when its front has left the stored range. */
const billet = (s: State, front: number): Pt[] => {
  const f = s.top[s.top.length - 1];
  const shift = Math.max(0, front - f.x);
  const l = s.top.map((q) => P(Math.min(XB, q.x > s.exit + 1 ? q.x + shift : q.x), -q.y));
  return [...l, P(s.ram, 0)];
};
/** Container, die, ram and stands. */
function press3d({ k, good, s }: Column, key: string): SolidPart[] {
  const [R, xIn, r] = [s.f.R as number, s.f.xIn as number, s.f.r as number];
  const see = k.half ? {} : { opacity: GLASS };
  const die = radial(dieOutline(s));
  const right = Math.max(...die.map((q) => q.x));
  const still = <T extends string>(n: T) => `ex-${key}-${n}-${good}`;
  return [
    { id: 'container', role: 'die', ...see, mesh: fixed(still('container'), k.half, () => turnedX(k, EY, [quad(XA, R, xIn, R + 27)])) },
    { id: 'die', role: 'die2', ...see, mesh: fixed(still('die'), k.half, () => turnedX(k, EY, [die])) },
    { id: 'ram', role: 'ram', mesh: turnedX(k, EY, [disc(XA, s.ram, R - 0.7)]) },
    { id: 'stands', role: 'frame', mesh: fixed(still('stands'), k.half, () => mergeMeshes([[24, 56, R + 26], [xIn - 40, xIn - 8, R + 26], ...(right < 300 ? [[318, 330, r + 1.2]] : [])].map(([a, b, h]) => slab(k, a, EY + h, b, BASE, -26, k.half ? 0 : 26)))) },
  ];
}
function metal3d({ k, s, good }: Column, front: number, role: 'hot' | 'work', holes: readonly (readonly Pt[])[], clear: boolean): SolidPart[] {
  const lines = s.L.slice(1).flatMap((l) => pieces(l.filter((q) => q.x > s.ram + 0.5 && q.x < Math.min(XB, front) - 0.5), 22)).filter((l) => !l.every((q) => Math.abs(q.y) < 0.6));
  return [
    { id: 'metal', role, ...(!k.half && clear && !good ? { opacity: 0.6 } : {}), edges: false, mesh: turnedX(k, EY, [billet(s, front)], holes) },
    ...(k.half ? [{ id: 'fibres', role: 'rubber' as const, edges: false, mesh: ink(k, lines.flatMap((l) => [l.map((q) => P(q.x, EY + q.y)), l.map((q) => P(q.x, EY - q.y))]), 0.75, 0.05, 0.5) }] : []),
  ];
}

function extruded(name: string, o: SolidOptions, key: string, titles: [string, string], col: (good: boolean, k: Kit) => { parts: SolidPart[]; labels?: SolidLabel[]; vectors?: SolidVector[] }, front = 0): Body {
  const w = kit3d(1, 0, EY, false);
  const cols = [false, true].map((good) => { const k = kit3d(1, side(good), EY, o.cutaway); return { good, k, ...col(good, k) }; });
  const z = o.cutaway ? 26 : 84;
  return {
    name,
    parts: [...cols.flatMap((c) => named(c.good, c.parts)), { id: 'floor', role: 'frame', mesh: fixed(`ex-floor-${key}`, o.cutaway, () => slab(w, -372, BASE, 372, BASE + 10, -88, Math.max(z, front))) }],
    vectors: cols.flatMap((c) => c.vectors ?? []),
    labels: [...cols.map((c, i) => label(c.k.at(80, EY - 76, -4), titles[i])), ...cols.flatMap((c) => c.labels ?? [])],
    viewDir: V(0.16, 0.34, 0.93),
  };
}
const pushes = (k: Kit, on: boolean): SolidVector[] => (on ? [{ from: k.at(10, EY - 92, 0), to: k.at(56, EY - 92, 0), kind: 'velocity' }] : []);

export function pipe3d(p: number, o: SolidOptions): Body {
  const u = pipeShare(p);
  return extruded('pipe, high friction and uniform flow', o, 'pipe', ['High friction', 'Uniform flow'], (good, k) => {
    const s = state(good ? EXTRUDED.pipe.good : EXTRUDED.pipe.bad, good ? u * 0.985 : u);
    const c: Column = { k, good, s, u };
    const { oxide, funnel } = skinPose(s);
    const hole = funnel.length ? [...radial(funnel), P(s.ram, 0)] : [];
    const both = oxide.map((l) => l.filter((q) => q.x < XB)).filter((l) => l.length > 1);
    // skin of a whole billet: a thin shell along the lines
    const shell = (l: readonly Pt[]) => { const a = radial(l); return [...a, ...[...a].reverse().map((q) => P(q.x + 0.3, Math.max(0, q.y - 1.6)))]; };
    return {
      parts: [
        ...press3d(c, 'pipe'), ...metal3d(c, s.front, 'hot', hole.length ? [hole] : [], true),
        { id: 'oxide', role: 'rubber', ...(k.half ? {} : { opacity: 0.34 }), edges: false, mesh: k.half ? ink(k, both.flatMap((l) => [l.map((q) => P(q.x, EY + q.y)), l.map((q) => P(q.x, EY - q.y))]), 3, 0.1, 0.9) : turnedX(k, EY, both.map(shell), [], 40) },
        ...(hole.length ? [{ id: 'pipe', role: 'crack' as const, edges: false, mesh: k.half ? ink(k, [radial(funnel).map((q) => P(q.x, EY - q.y)), radial(funnel).map((q) => P(q.x, EY + q.y))], 1.8, 0.1, 1.3) : turnedX(k, EY, [hole.map((q) => P(q.x, q.y * 0.94))]) }] : []),
      ],
      vectors: pushes(k, u > 0 && u < 1),
      labels: good
        ? (p > 0.93 ? [label(k.at(176, EY + 14, 0), 'Butt, not extruded')] : [])
        : [label(k.at(180, EY - 44, 0), 'Dead metal'), p > 0.93 ? label(k.at(206, EY, 0), 'Pipe (tailpipe)') : label(k.at(lerp(40, 172, u), EY + 48, 0), 'Oxide skin')],
    };
  });
}

/** Enlarged grains under the surface of the product, on a small table in front of the press. */
function grainBlock(k: Kit, good: boolean, open: number): SolidPart[] {
  const { x0, x1, y1, z0, z1 } = WIN;
  const m = (x1 - x0) / (GRAINS.x1 - GRAINS.x0);
  const top = y1 - (GRAINS.y1 - GRAINS.top) * m;
  const f = (q: Pt) => P(x0 + (q.x - GRAINS.x0) * m, top + (q.y - GRAINS.top) * m);
  const inside = (q: Pt) => q.x > x0 + 0.4 && q.x < x1 - 0.4 && q.y < y1 - 0.4;
  const cracks = openedAt(open).map((l) => l.map(f)).map((l) => l.map((q) => (q.y <= top + 0.01 ? P(q.x, top - 0.5) : q)));
  // boundaries, cut at the ends of the block; the opened stretches are left out by the crack itself
  const lines = boundaries().map((l) => l.map(f)).flatMap((l) => pieces(l.filter(inside), 1e3));
  return [
    { id: 'block', role: 'hot', edges: false, mesh: carve(k, [quad(x0, top, x1, y1)], cracks, z0, z1) },
    { id: 'boundaries', role: good ? 'rubber' : 'mandrel', edges: false, mesh: ink(k, lines, 0.9, z1 - 0.2, z1 + 0.25) },
    { id: 'block-frame', role: 'frame', mesh: fixed(`ex-grain-frame-${good}`, k.half, () => mergeMeshes([slab(k, x0 - 4, top - 14, x1 + 4, y1 + 5, z0 - 4, z0), slab(k, x0 - 4, top - 14, x0, y1 + 5, z0, z1 + 3), slab(k, x1, top - 14, x1 + 4, y1 + 5, z0, z1 + 3), slab(k, x0, y1, x1, y1 + 5, z0, z1 + 3)])) },
    ...(cracks.length ? [{ id: 'block-cracks', role: 'crack' as const, edges: false, mesh: mergeMeshes(cracks.map((l) => carve(k, [l.map((q) => P(q.x, Math.max(q.y, top + 0.3)))], [], z0 + 1, z1 - 3))) }] : []),
  ];
}

export function surfaceCracking3d(p: number, o: SolidOptions): Body {
  return extruded('surface cracking, hot and cool billet', o, 'surface', ['Too hot, too fast', 'Lower temperature and speed'], (good, k) => {
    const { share, heat, open } = hotPose(p, !good);
    const f = good ? EXTRUDED.surface_cracking.good : EXTRUDED.surface_cracking.bad;
    const s = state(f, share);
    const front = Math.min(XB, frontAt(f, share));
    const c: Column = { k, good, s, u: share };
    const [R, r, xIn] = [f.R as number, f.r as number, f.xIn as number];
    const cracks = good ? [] : firTree(s, share, -1).filter((l) => l[4].x < front - 1);
    const face = Math.min(front - 0.5, XB);
    const band = quad(xIn + 4, r - 9, Math.max(face, xIn + 5), r - 0.2);
    const ring = [P(xIn - 26, R - 0.2), P(xIn - 0.3, R - 0.2), P(xIn + 3.8, r - 0.2), P(xIn + 3.8, r - 9)];
    const g = kit3d(1, side(good), 0, o.cutaway);
    // the sample stands on the floor
    const onFloor = grainBlock(g, good, open).map((q) => ({ ...q, mesh: { ...q.mesh, positions: q.mesh.positions.map((v, i) => (i % 3 === 1 ? v + EY - (BASE - WIN.y1 - 5) : v)) } }));
    return {
      parts: [
        ...press3d(c, 'surface'), ...metal3d(c, front, 'hot', cracks, false),
        ...(good || !k.half ? [] : [{ id: 'heat', role: 'melt' as const, opacity: 0.02 + 0.6 * heat, edges: false, mesh: mergeMeshes([1, -1].flatMap((t) => (front > xIn + 6 ? [band, ring] : [ring]).map((l) => carve(k, [l.map((q) => P(q.x, EY + t * q.y))], cracks.map((e) => e.map((q) => P(q.x, EY + t * q.y))), 0.02, 0.35)))) }]),
        ...(cracks.length ? [{ id: 'cracks', role: 'crack' as const, edges: false, mesh: turnedX(k, EY, cracks.map((l) => l.map((q) => P(q.x, Math.min(q.y, r - 1.1))))) }] : []),
        ...onFloor,
      ],
      vectors: p > 0.04 && p < 1 ? [{ from: k.at(272, EY - 46, 0), to: k.at(good ? 306 : 336, EY - 46, 0), kind: 'velocity' }] : [],
      labels: [
        ...(!good && p > 0.35 ? [label(k.at(286, EY - r + 2, 0), 'Fir-tree cracks')] : []),
        label(k.at(WIN.x1 - 14, BASE - 14, WIN.z1 + 3), good ? 'Close-up: grains at the surface' : 'Close-up: grains at the surface, too hot'),
      ],
    };
  }, 138);
}

export function chevron3d(p: number, o: SolidOptions): Body {
  const u = ramp(p, 0.04, 1);
  return extruded('centre bursts, large and small die angle', o, 'chevron', ['Large die angle', 'Small die angle'], (good, k) => {
    const f = good ? EXTRUDED.chevron.good : EXTRUDED.chevron.bad;
    const s = state(f, u);
    const c: Column = { k, good, s, u };
    const holes = good ? [] : burstsAt(s).map((l) => radial(l)).filter((l) => l[0].x < Math.min(XB, s.front) - 1);
    const zone = zonePose(f, !good).map((q) => P(Math.min(q.x, s.front), q.y));
    const red = holes.flatMap((l) => [[...l.map((q) => P(q.x, EY - q.y)), ...l.slice(1, 4).reverse().map((q) => P(q.x, EY + q.y))]]);
    return {
      parts: [
        ...press3d(c, 'chevron'), ...metal3d(c, s.front, 'work', holes, true),
        ...(k.half ? [{ id: 'zone', role: 'copper' as const, opacity: 0.75, edges: false, mesh: mergeMeshes((good ? [1] : [1, -1]).map((t) => carve(k, [zone.map((q) => P(q.x, EY - t * q.y))], red, 0.02, 0.3))) }] : []),
        ...(red.length ? [{ id: 'bursts', role: 'crack' as const, edges: false, mesh: k.half ? mergeMeshes(red.map((l) => carve(k, [l], [], -4, -2.4))) : turnedX(k, EY, holes.map((l) => l.map((q) => P(q.x, q.y * 0.97))), [], 48) }] : []),
      ],
      vectors: pushes(k, u > 0 && u < 1),
      labels: good
        ? (k.half ? [label(k.at(186, EY - 14, 0), 'Plastic zone')] : [])
        : [...(k.half ? [label(k.at(176, EY - 36, 0), 'Plastic zone')] : []), ...(p > 0.4 ? [label(k.at(lerp(200, 240, ramp(p, 0.4, 1)), EY, 0), 'Centre burst')] : [])],
    };
  });
}
