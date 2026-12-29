/** Casting defects in 3D: the section of the mould shows how each defect forms, beside the sound casting. */
import { BACK, carve, outside, turned } from '../../core/carve3d';
import type { Pt } from '../../core/geometry2d';
import type { Kit } from '../../core/kit3d';
import { clamp, lerp, linspace } from '../../core/numeric';
import { BALL, GRAIN, many } from '../../core/parts3d';
import { V, label, quad, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, translateMesh, type SolidOptions, type SolidPart, type TriangleMesh } from '../../core/solid3d';
import { P, TAU, hash } from '../../core/tech';
import { runSection } from '../casting/section';
import { fixed } from '../sheetx/tools3d';
import type { CastDefect } from './cast';
import { MIS, SHOT, SHUT, armAt, misPose, overCore, shotDrops, shotPose, shutPose } from './castFlow';
import { BLOW, PIN, blowPose, pinPose } from './castGas';
import { MOVED, PEN, penPose, shiftPose } from './castSand';
import { SHRINK, shoulders, shrinkPose } from './castShrink';
import { WIN, crystalSample, grainSample, poreSample } from './closeup3d';
import { DC, flowing, mould3d, pair3d, pouring3d, solidifying } from './foundry3d';
import { ramp } from './parts';

/** Plate of a drawn line on the section plane. */
const ribbon = (k: Kit, pts: readonly Pt[], w: number, z0: number, z1: number) =>
  mergeMeshes(pts.slice(1).map((b, i) => {
    const a = pts[i];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [dx, dy] = [((b.x - a.x) / l) * (w / 2), ((b.y - a.y) / l) * (w / 2)];
    return carve(k, [[P(a.x - dx - dy, a.y - dy + dx), P(b.x + dx - dy, b.y + dy + dx), P(b.x + dx + dy, b.y + dy - dx), P(a.x - dx + dy, a.y - dy - dx)]], [], z0, z1);
  }));
/** Ball that is cut open with the scene. */
const ball = (k: Kit, q: Pt, r: number) => {
  const m = k.turn(q.x, linspace(-Math.PI / 2, Math.PI / 2, 13).map((a) => P(Math.max(0, r * Math.cos(a)), q.y + r * Math.sin(a))), 26);
  return k.half ? translateMesh(m, 0, 0, 0.7) : m;
};
const sample = (k: Kit, text: string) => label(k.at(WIN.x1 - 14, WIN.y1 - 8, WIN.z1 + 3), text);
const runCav = (cav: Pt[], x: number, g: { low: number; high: number }, fill: number, cores?: Pt[][]) => {
  if (fill <= 0) return { loops: [] as Pt[][], top: undefined };
  const m = runSection(cav, { x, gate: [g.low, g.high], ...(cores ? { cores } : {}) }, fill);
  return { loops: m.metal, top: m.top };
};

// ───────────────────────────── gas ─────────────────────────────

function sandBlow3d(p: number, o: SolidOptions): Body {
  const f = blowPose(p);
  const { YP, TOP, XB, BLOCK, VENTS, g, cast, balloon } = BLOW;
  const size = f.u > 0 ? 1 : f.size;
  return pair3d('sand blow, wet and vented mould', o, ['Wet, dense sand', 'Dry, vented sand'], (good, k) => {
    const cav = balloon(23 * size, f.shake);
    /** Section of the balloon at the depth d. */
    const slice = (d: number) => { const s = Math.sqrt(Math.max(0, 1 - (d / (23 * size)) ** 2)); return cav.map((q) => P(XB + (q.x - XB) * s, TOP - 0.5 + (q.y - TOP + 0.5) * s)); };
    const seen = !good && size > 0.12;
    const right = cav.map((q) => P(q.x - XB, q.y)).filter((q) => q.x > -0.01);
    const inner = right.map((q) => P(q.x * 0.93, TOP - 0.5 + (q.y - TOP + 0.5) * 0.94));
    const lining: SolidPart[] = seen ? [{ id: 'blow', role: 'crack', edges: false, mesh: turned(k, XB, [[P(0, TOP - 0.5), ...right, P(0, cav[20].y)]], k.half ? [[P(-1, TOP - 2), ...inner, P(-1, inner[inner.length - 1].y)]] : [], { back: f.u > 0 ? 0 : BACK, seg: 48 }) }] : [];
    const e = runCav(BLOCK, 150, g, f.fill);
    const steam = !f.steam ? [] : good
      ? VENTS.flatMap((v, i) => Array.from({ length: 6 }, (_, j) => { const s = (p * 9 + j / 6 + 0.4 * hash(j, i + 3)) % 1; return { at: k.at(v[0].x + 2.2 + 1.2 * Math.sin(9 * s), lerp(94, 34, s), 0), s: 2.2 * clamp(4 * Math.min(s, 1 - s), 0.05, 1) }; }))
      : [[XB - 60, 66, XB - 20, 94], [XB + 60, 64, XB + 18, 94], [346, 150, 325, 160], [230, 256, 230, 236]].flatMap(([x0, y0, x1, y1], i) => Array.from({ length: 5 }, (_, j) => { const s = (p * 5 + j / 5 + 0.4 * hash(j, i)) % 1; return { at: k.at(lerp(x0, x1, s), lerp(y0, y1, s) + 3 * Math.sin(9 * s + j), 1), s: 1.9 * clamp(4 * Math.min(s, 1 - s), 0.05, 1) }; }));
    return {
      parts: [
        ...mould3d(k, { yp: YP, cavity: BLOCK, g, damp: !good, holes: good ? VENTS : undefined }),
        ...(f.u > 0
          ? solidifying(k, cast(good), f.u, f.cold, { clear: true, voids: good ? [] : [0, 6, 11, 15.5, 19, 21.5].slice(1).map((d, i, l) => ({ d, B: [slice(i ? l[i - 1] : 0)] })) })
          : flowing(k, g, f.run, BLOCK, e.loops, { cores: seen ? [cav] : [] })),
        ...lining,
        ...(!good && f.bubbles.length ? [many('bubbles', 'glass', BALL, f.bubbles.map((q) => ({ at: k.at(q.x, q.y, -BACK), s: Math.max(0.2, q.b), l: q.a / Math.max(0.2, q.b) })), 0.9)] : []),
        ...(steam.length ? [many('steam', 'glass', BALL, steam, 0.85)] : []),
        ...pouring3d(k, 46, ramp(p, 0, 0.36)),
        ...poreSample(k, good, p, f.u),
      ],
      vectors: f.steam ? (good ? VENTS.map((v) => ({ from: k.at(v[0].x + 2.2, 44, 0), to: k.at(v[0].x + 2.2, 20, 0), kind: 'velocity' as const })) : [{ from: k.at(XB, 58, 2), to: k.at(XB, 92, 2), kind: 'velocity' as const }]) : [],
      labels: good ? [label(k.at(VENTS[2][0].x + 2, 62, 0), 'Vents'), sample(k, 'Close-up: dry sand with open pores')] : [label(k.at(XB + 8, TOP + 18, 0), 'Sand blow'), sample(k, 'Close-up: wet, dense sand')],
    };
  }, true);
}

function pinHoles3d(p: number, o: SolidOptions): Body {
  const { run, fill, u, cold } = pinPose(p);
  const { YP, SLAB, g, cast, poresOf } = PIN;
  const c = cast();
  const pores = poresOf(c).map((q) => ({ ...q, k: ramp(u, q.u - 0.1, q.u + 0.03) })).filter((q) => q.k > 0.05);
  const oval = (q: (typeof pores)[number], s = 1): Pt[] => Array.from({ length: 8 }, (_, i) => { const t = (i * TAU) / 8; const [l, w] = [1.75 * q.r * q.k * s, q.r * q.k * s]; return P(q.c.x + l * Math.cos(t) * Math.cos(q.a) - w * Math.sin(t) * Math.sin(q.a), q.c.y + l * Math.cos(t) * Math.sin(q.a) + w * Math.sin(t) * Math.cos(q.a)); });
  const mark = pores.reduce<(typeof pores)[number] | undefined>((a, b) => (!a || Math.hypot(b.c.x - 262, b.c.y - 108) < Math.hypot(a.c.x - 262, a.c.y - 108) ? b : a), undefined);
  return pair3d('pin holes, gassy and degassed melt', o, ['Gassy melt', 'Degassed melt'], (good, k) => {
    const e = runCav(SLAB, 116, g, fill);
    const holes = !good && u > 0 && pores.length ? pores : [];
    return {
      parts: [
        ...mould3d(k, { yp: YP, cavity: SLAB, g }),
        ...(u > 0 ? solidifying(k, c, u, cold, { clear: true, strips: 10, voids: holes.length && k.half ? [{ d: 2.4, B: holes.map((q) => oval(q)) }] : [] }) : flowing(k, g, run, SLAB, e.loops)),
        ...(holes.length ? [k.half
          ? { id: 'pores', role: 'crack' as const, edges: false, mesh: mergeMeshes(holes.map((q) => carve(k, [oval(q, 1.05)], [], -2.6, -1.4))) }
          // the same pores at other depths of the slab
          : many('pores', 'crack', BALL, holes.flatMap((q, i) => [0, 1, 2].map((j) => ({ at: k.at(q.c.x, q.c.y, (2 * hash(i, 20 + j) - 1) * (DC - 7)), s: q.r * q.k, l: 1.75, dir: V(Math.cos(q.a), -Math.sin(q.a), 0) }))))] : []),
        ...pouring3d(k, 46, ramp(p, 0, 0.36)),
        ...crystalSample(k, good, u, p),
      ],
      labels: good ? [sample(k, 'Close-up: degassed melt')] : [label(k.at(mark && u > 0.35 ? mark.c.x : 262, mark && u > 0.35 ? mark.c.y : 110, 0), 'Pin holes'), sample(k, 'Close-up: gas between the crystals')],
    };
  }, true);
}

// ───────────────────────────── shrinkage ─────────────────────────────

function shrinkage3d(p: number, o: SolidOptions): Body {
  const { run, fill, u, cold } = shrinkPose(p);
  const { YP, WITH, PART, X0, g, cast } = SHRINK;
  return pair3d('shrinkage cavity, without and with a riser', o, ['No riser', 'With a riser'], (good, k) => {
    const cav = good ? WITH : PART;
    const e = runCav(cav, X0, g, fill);
    return {
      parts: [
        ...mould3d(k, { yp: YP, cavity: cav, g }),
        ...(u > 0 ? solidifying(k, cast(good), u, cold, { clear: true, shrink: good ? 'rubber' : 'crack' }) : flowing(k, g, run, cav, [...e.loops, ...(good ? shoulders(fill) : [])])),
        ...pouring3d(k, 46, ramp(p, 0, 0.36)),
      ],
      vectors: good && u > 0.04 && u < 0.72 ? [{ from: k.at(235, 112, 3), to: k.at(235, 168, 3), kind: 'velocity' as const }] : [],
      labels: good ? [label(k.at(272, 84, k.half ? 0 : 20), 'Riser')] : [label(k.at(235, 158, 0), 'Shrinkage cavity')],
    };
  });
}

// ───────────────────────────── filling ─────────────────────────────

function coldShut3d(p: number, o: SolidOptions): Body {
  const { run, fill, u, cold, near, rise } = shutPose(p);
  const { YP, RING, CORE, DECK, SEAM, BASE, g, cast, NOTCH_TOP, NOTCH_LOW, seamAt } = SHUT;
  return pair3d('cold shut behind a core', o, ['Cold melt', 'Hot melt'], (good, k) => {
    const m = overCore(good, near, rise);
    const top = u > 0 ? 92 : DECK - m.h;
    const notch = good || (u <= 0 && near < 1) ? [] : [NOTCH_TOP(u > 0 ? 9 : lerp(m.h * 0.62, 9, rise), top), NOTCH_LOW];
    const e = near > 0 ? undefined : runCav(BASE, 124, g, fill, [CORE]);
    const seam = [P(seamAt(DECK - 7), DECK - 7), P(seamAt(DECK - 12), DECK - 12), P(seamAt(DECK - 18), DECK - 18), P(seamAt(top + 9), top + 9)].filter((q, i, l) => i === 0 || q.y < l[i - 1].y);
    const loops = near > 0 ? [BASE, ...(near < 1 ? [] : [m.body])] : e!.loops;
    return {
      parts: [
        ...mould3d(k, { yp: YP, cavity: RING, g }),
        { id: 'core', role: 'ceramic', edges: false, mesh: carve(k, [CORE], [], -DC - 12, k.half ? 0 : DC + 12) },
        ...(u > 0 ? solidifying(k, cast(good), u, cold, { cores: [CORE, ...notch] }) : flowing(k, g, run, RING, loops, { cores: [CORE, ...notch], ...(good || near <= 0 ? {} : { tint: ['mush', 0.35 * near] }) })),
        ...(near > 0 && near < 1 ? [{ id: 'streams', role: 'melt' as const, ...(good ? {} : { tint: ['mush', 0.35 + 0.65 * near] as ['mush', number] }), edges: false, mesh: carve(k, m.tongues, [CORE, outside(RING), quad(0, DECK, 400, 400)], -DC, k.half ? -BACK : DC) }] : []),
        ...(notch.length && seam.length > 1 ? [{ id: 'seam', role: 'crack' as const, edges: false, mesh: mergeMeshes([ribbon(k, seam, 1.8, k.half ? -2 : -DC, k.half ? 1 : DC + 0.6), ...notch.map((q) => ribbon(k, q, 1.4, -DC + 0.5, k.half ? 1 : DC + 0.6))]) }] : []),
        ...pouring3d(k, 46, ramp(p, 0, 0.5)),
      ],
      vectors: near > 0 && near < 0.96 ? [{ from: k.at(m.xl - 46, DECK - m.h - 9, 2), to: k.at(m.xl - 12, DECK - m.h - 9, 2), kind: 'velocity' as const }, { from: k.at(m.xr + 46, DECK - m.h - 9, 2), to: k.at(m.xr + 12, DECK - m.h - 9, 2), kind: 'velocity' as const }] : [],
      labels: [label(k.at(196, 142, 0), 'Core'), ...(good ? [] : [label(k.at(SEAM, 108, 0), 'Cold shut')])],
    };
  });
}

function coldShot3d(p: number, o: SolidOptions): Body {
  const { run, fill, u, cold } = shotPose(p);
  const { YS, PILL, g, cast, JET, entry } = SHOT;
  return pair3d('cold shots from splattering metal', o, ['Metal splatters', 'Calm filling'], (good, k) => {
    const m = fill > 0 ? runSection(PILL, entry(good), fill) : undefined;
    const drops = good ? [] : shotDrops(p, u <= 0 ? m?.top : undefined);
    const spray = !good && p > 0.1 && p < 0.27 ? Array.from({ length: 26 }, (_, i) => { const s = (p * 26 + hash(i, 1)) % 1; const a = -0.25 - 1.15 * hash(i, 2); const v = 62 + 40 * hash(i, 3); return { x: JET.x + v * Math.cos(a) * s, y: JET.y + v * Math.sin(a) * s + 60 * s * s, z: -30 * hash(i, 5) * s, r: 1.1 * (1 - 0.7 * s) + 0.3 }; }).filter((q) => q.y > 106 && q.y < 214) : [];
    return {
      parts: [
        ...mould3d(k, { yp: YS, cavity: PILL, g }),
        ...(u > 0 ? solidifying(k, cast(good), u, cold, { clear: true }) : flowing(k, g, run, PILL, m?.metal ?? [])),
        ...drops.map((q): SolidPart => ({ id: `drop-${q.i}`, role: 'work', ...(q.k < 1 ? { tint: ['melt', 1 - q.k] as ['melt', number] } : {}), edges: false, mesh: ball(k, q.q, q.r) })),
        ...(drops.some((q) => q.s >= 1) ? [{ id: 'shells', role: 'crack' as const, edges: false, mesh: mergeMeshes(drops.filter((q) => q.s >= 1).map(({ q, r }) => { const n = Array.from({ length: 28 }, (_, i) => P(Math.cos((i * TAU) / 28), Math.sin((i * TAU) / 28))); return carve(k, [n.map((e) => P(q.x + (r + 0.9) * e.x, q.y + (r + 0.9) * e.y))], [n.map((e) => P(q.x + (r - 0.3) * e.x, q.y + (r - 0.3) * e.y))], k.half ? -1 : -0.8, k.half ? 1.1 : 0.8); })) }] : []),
        ...(spray.length ? [many('spray', 'melt', BALL, spray.map((q) => ({ at: k.at(q.x, q.y, q.z), s: q.r })))] : []),
        ...pouring3d(k, 46, ramp(p, 0, 0.42)),
      ],
      labels: good ? [] : [label(k.at(194, 108.5, 0), 'Cold shots')],
    };
  });
}

function misrun3d(p: number, o: SolidOptions): Body {
  const f = misPose(p);
  const { YP, BODY, ARM, STOP, A1, H0, H1, g, withArm, cast } = MIS;
  return pair3d('misrun in a thin section', o, ['Cold melt, low fluidity', 'Hot melt, high fluidity'], (good, k) => {
    const { h, nose } = armAt(good, f.s, f.level);
    const m = f.fill > 0 ? runSection(BODY, f.e, f.fill).metal : [];
    const end = Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + (i / 12) * Math.PI; return P(STOP - 8 + 8 * Math.cos(a), YP + 8 * Math.sin(a)); });
    return {
      parts: [
        ...mould3d(k, { yp: YP, cavity: withArm(A1), g }),
        ...(f.u > 0 ? solidifying(k, cast(good), f.u, f.cold) : flowing(k, g, f.run, BODY, m)),
        ...(f.u <= 0 && f.s > 0 ? [{ id: 'arm-metal', role: 'melt' as const, ...(good ? {} : { tint: ['mush', f.s] as ['mush', number] }), edges: false, mesh: carve(k, [nose(0, h)], [outside(ARM)], -DC, k.half ? -BACK : DC) }] : []),
        ...(!good && f.s >= 1 ? [{ id: 'front', role: 'crack' as const, edges: false, mesh: ribbon(k, end, 1.6, -DC + 0.5, k.half ? 1 : DC + 0.6) }] : []),
        ...pouring3d(k, 46, ramp(p, 0, 0.44)),
      ],
      vectors: f.s > 0.02 && f.s < 0.97 ? [{ from: k.at(232, H0 - 9, 2), to: k.at(good ? 282 : lerp(276, 252, f.s), H0 - 9, 2), kind: 'velocity' as const }] : [],
      labels: good ? [] : [label(k.at((STOP + A1) / 2 + 4, (H0 + H1) / 2, 0), 'Misrun')],
    };
  });
}

// ───────────────────────────── sand mould ─────────────────────────────

/** Rows of needles: they rise in proportion to v, so the full ones are built once and only stretched. */
function raised(k: Kit, needles: (v: number, row: number) => Pt[], at: readonly number[], v: number): TriangleMesh {
  const full = fixed('needles', k.half, () => mergeMeshes(at.flatMap((z, i) => {
    const l = needles(1, i % 12);
    const b = PEN.TOP + 2;
    // five points per needle, each a small body of its own
    return Array.from({ length: Math.floor((l.length - 2) / 5) }, (_, j) => l.slice(1 + 5 * j, 6 + 5 * j)).map((q) => carve(k, [[P(q[0].x, b), ...q, P(q[4].x, b)]], [], z - 1.5, Math.min(z + 2.1, k.half ? 0.7 : 99)));
  })));
  if (v >= 1) return full;
  const y0 = k.at(0, PEN.TOP, 0).y;
  return { ...full, positions: full.positions.map((q, i) => (i % 3 === 1 ? y0 + (q - y0) * v : q)) };
}

function penetration3d(p: number, o: SolidOptions): Body {
  const { run, fill, v, u, cold, loose, solid } = penPose(p);
  const { YP, TOP, BLOCK, g, cast, needles } = PEN;
  const rows = Array.from({ length: 12 }, (_, i) => -DC + 1.5 + i * 3.9);
  return pair3d('penetration of metal into the sand', o, ['Coarse, loose sand', 'Fine sand with a wash'], (good, k) => {
    const e = runCav(BLOCK, 112, g, fill);
    const at = k.half ? rows : [...rows, ...rows.map((z) => -z)];
    const stuck = Array.from({ length: 150 }, (_, i) => { const x = 122 + 212 * hash(i, 61); const y = TOP - 2 - 14 * hash(i, 62) ** 1.6 * Math.sin(((x - 118) / 220) * Math.PI); const z = -DC * hash(i, 63); return { at: k.at(x, y, k.half ? z + 1 : (i % 2 ? 1 : -1) * z), s: 1.7 + 0.9 * hash(i, 64) }; });
    return {
      parts: [
        ...mould3d(k, { yp: YP, cavity: BLOCK, g, loose }),
        ...(u > 0 ? solidifying(k, cast(), u, cold) : flowing(k, g, run, BLOCK, e.loops)),
        ...(!good && v > 0.02 ? [
          { id: 'needles', role: solid > 0 ? 'work' as const : 'melt' as const, ...(solid > 0 && (solid < 1 || cold < 1) ? { tint: (solid < 1 ? ['melt', 1 - solid] : ['hot', 0.5 * (1 - cold)]) as ['melt' | 'hot', number] } : {}), edges: false, mesh: raised(k, needles, at, v) },
          { id: 'front-line', role: 'crack' as const, edges: false, mesh: ribbon(k, needles(v, 11).slice(1, -1), 0.9, k.half ? 0.3 : DC - 1, k.half ? 1.3 : DC + 1.4) },
          many('stuck-sand', 'sand', GRAIN, stuck.map((q) => ({ ...q, s: q.s * Math.min(1, 0.3 + v) }))),
        ] : []),
        ...(good && loose < 0.97 ? [{ id: 'wash', role: 'ceramic' as const, ...(loose > 0 ? { opacity: 1 - loose } : {}), edges: false, mesh: slab(k, 116, TOP - 3, 340, TOP - 0.2, -DC, k.half ? 0.5 : DC) }] : []),
        ...pouring3d(k, 46, ramp(p, 0, 0.36)),
        ...grainSample(k, good, ramp(p, 0.3, 0.36), good ? (p >= 0.36 ? 1 : 0) : v, solid, loose),
      ],
      labels: good ? [label(k.at(262, TOP - 1.6, 0), 'Mould wash'), sample(k, 'Close-up: fine grains with a mould wash')] : [label(k.at(238, TOP - 8, 0), 'Penetration'), sample(k, 'Close-up: coarse, loose grains')],
    };
  }, true);
}

function moldShift3d(p: number, o: SolidOptions): Body {
  const { YS, D0, D1, XC, SHIFT, gate, cavity, cast } = MOVED;
  return pair3d('mould shift, flask without and with pins', o, ['Flask without pins', 'Flask with pins'], (good, k) => {
    const f = shiftPose(p, good);
    const dx = good ? 0 : SHIFT;
    const [q, cav] = [gate(dx), cavity(dx)];
    const e = runCav(cav, D0, q, f.fill);
    const z1 = k.half ? 0.8 : DC + 0.6;
    return {
      parts: [
        ...mould3d(k, { yp: YS, cavity: cav, g: q, dx, lift: 2.6 * f.dy, aside: f.dx - dx, pins: good, loose: f.loose }),
        ...(f.u > 0 ? solidifying(k, cast(dx), f.u, f.cold) : f.close >= 1 ? flowing(k, q, f.run, cav, e.loops) : []),
        // the step that stands out on both sides of the casting
        ...(!good && f.u >= 1 ? [{ id: 'step', role: 'crack' as const, edges: false, mesh: mergeMeshes([slab(k, D0 - 0.4, YS - 0.9, D0 + SHIFT, YS + 0.7, -DC, z1), slab(k, D1, YS - 0.7, D1 + SHIFT + 0.4, YS + 0.9, -DC, z1)]) }] : []),
        ...pouring3d(k, XC + dx, ramp(p, 0.17, 0.46)),
      ],
      vectors: !good && p > 0.03 && p < 0.17 ? [{ from: k.at(180, 40, 0), to: k.at(228, 40, 0), kind: 'velocity' as const }] : [],
      labels: good ? [label(k.at(364, YS - 14, -34), 'Pin')] : [label(k.at(D1 + SHIFT / 2, YS, 0), 'Step')],
    };
  });
}

export const CAST_BODIES: Record<CastDefect, (p: number, o: SolidOptions) => Body> = {
  sand_blow: sandBlow3d, pin_holes: pinHoles3d, shrinkage: shrinkage3d, cold_shut: coldShut3d, cold_shot: coldShot3d, misrun: misrun3d, penetration: penetration3d, mold_shift: moldShift3d,
};
