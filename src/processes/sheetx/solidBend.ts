/** Bending operations of the gallery in 3D: four-slide, flanging, roll forming, tube bending, hemming, embossing, peen and laser forming, welded blanks (px of the drawings). */
import { arcPts, type Pt } from '../../core/geometry2d';
import { band, kit3d, type Kit } from '../../core/kit3d';
import { loopBody } from '../../core/machine3d';
import { DEG, clamp, lerp, linspace } from '../../core/numeric';
import { BALL, Q, cone, field, many, pipe, planPrism, ringZ, sheetOf, spoke, strip3d, turnZ } from '../../core/parts3d';
import { V, behind, label, post, quad, slab, turnAt, type Body } from '../../core/pieces3d';
import { mergeMeshes, rotateMesh, translateMesh, type Instance, type SolidOptions, type TriangleMesh } from '../../core/solid3d';
import { P, TAU, hash, mod } from '../../core/tech';
import { EMB, FOUR, HEM, TUBE, cx, fourSlideFrame, fourTl, hemFrame, hemTl, hemTools, tubeBendFrame } from './frames';
import { embossPose, flangingPose, laserPose, peenPose, ramp, rollFormPose, smooth, tailorPose } from './poses';
import { laid, outward, sheet } from './tools3d';

// ───────────────────────────── four-slide ─────────────────────────────

/** The slides lie in the plane of the sheet; seen from above on the table of the machine: height 0 is the table top. */
export function fourSlideBody(p: number): Body {
  const { half, yB, yF, tp } = FOUR;
  const f = fourSlideFrame(p);
  const n = f.at.name;
  const flat = kit3d(1, cx, 118, false);
  const lay = (m: TriangleMesh) => rotateMesh(m, 'x', -Math.PI / 2);
  /** Point of the drawing at the height h over the table. */
  const at = (x: number, y: number, h: number) => { const q = flat.at(x, y, h); return V(q.x, q.z, -q.y); };
  const W = 44; // width of the strip, upright
  const notch = half + tp + 1;
  const cam = (x: number, y: number, r: number, a: number): TriangleMesh => {
    const pts = linspace(0, TAU, 49).slice(0, 48).map((b) => { const s = r * (1 + 0.32 * Math.max(0, Math.cos(b)) ** 3); return P(x + s * Math.cos(b + a), y + s * Math.sin(b + a)); });
    return flat.plate(pts, 8, 26);
  };
  // each cam turns once per part; its nose drives the slide while that one works
  const turn = (name: 'front' | 'left' | 'right') => (fourTl.u(p, name) * 0.5 + fourTl.e(p, 'retract') * 0.5) * TAU;
  const fixed = [P(cx, 330), P(cx - 332, yB - tp - 15), P(cx + 332, yB - tp - 15)];
  const drive = ([['front', 0], ['left', 1], ['right', 2]] as const).map(([name, i]) => ({ c: fixed[i], a: [-Math.PI / 2, 0, Math.PI][i] - Math.PI / 2 + turn(name) }));
  const follower = (a: Pt, b: Pt) => { const h = 6; const v = Math.abs(a.y - b.y) > Math.abs(a.x - b.x); return flat.plate(v ? quad(a.x - h, Math.min(a.y, b.y), a.x + h, Math.max(a.y, b.y)) : quad(Math.min(a.x, b.x), a.y - h, Math.max(a.x, b.x), a.y + h), 12, 24); };
  return {
    name: 'four-slide machine',
    uncut: true,
    parts: [
      { id: 'part', role: 'work', mesh: lay(sheet(flat, f.strip, tp, 4, 4 + W)) },
      { id: 'post', role: 'die', mesh: lay(flat.plate(quad(cx - half, yB, cx + half, yF), 0, W + 16)) },
      { id: 'front-slide', role: 'tool', mesh: lay(mergeMeshes([flat.plate([P(cx - 110, f.ySlide), P(cx - notch, f.ySlide), P(cx - notch, f.notchFloor), P(cx + notch, f.notchFloor), P(cx + notch, f.ySlide), P(cx + 110, f.ySlide), P(cx + 110, f.notchFloor + 34), P(cx - 110, f.notchFloor + 34)], 1, W + 6)])) },
      { id: 'side-slides', role: 'mandrel', mesh: lay(mergeMeshes([flat.plate(quad(f.xL - 120, yB - tp - 30, f.xL, yB - tp), 1, W + 6), flat.plate(quad(f.xR, yB - tp - 30, f.xR + 120, yB - tp), 1, W + 6)])) },
      { id: 'rods', role: 'ram', mesh: lay(mergeMeshes([follower(P(cx, f.notchFloor + 34), P(cx, fixed[0].y - 8)), follower(P(f.xL - 120, yB - tp - 15), P(fixed[1].x + 8, yB - tp - 15)), follower(P(f.xR + 120, yB - tp - 15), P(fixed[2].x - 8, yB - tp - 15))])) },
      { id: 'cams', role: 'brass', mesh: lay(mergeMeshes(drive.map(({ c, a }) => cam(c.x, c.y, 26, a)))) },
      { id: 'shafts', role: 'frame', mesh: lay(mergeMeshes(fixed.map((c) => flat.rod('z', 0, 34, 8, c)))) },
      { id: 'guides', role: 'frame', mesh: lay(mergeMeshes([...[-1, 1].map((s) => flat.plate(quad(Math.min(cx + s * 114, cx + s * 126), 196, Math.max(cx + s * 114, cx + s * 126), 288), 0, W * 0.7)), ...[-1, 1].flatMap((s) => [yB - tp - 44, yB - tp + 4].map((y) => flat.plate(quad(Math.min(cx + s * 170, cx + s * 290), y, Math.max(cx + s * 170, cx + s * 290), y + 10), 0, W * 0.7)))])) },
      { id: 'table', role: 'frame', mesh: lay(flat.plate(quad(cx - 390, -16, cx + 390, 378), -14, 0)) },
    ],
    vectors: [
      ...(n === 'front' ? [{ from: at(cx + 80, f.notchFloor + 100, W + 6), to: at(cx + 80, f.notchFloor + 52, W + 6), kind: 'velocity' as const }] : []),
      ...(n === 'left' ? [{ from: at(f.xL - 110, yB - 24, W + 22), to: at(f.xL - 56, yB - 24, W + 22), kind: 'velocity' as const }] : []),
      ...(n === 'right' ? [{ from: at(f.xR + 110, yB - 24, W + 22), to: at(f.xR + 56, yB - 24, W + 22), kind: 'velocity' as const }] : []),
    ],
    labels: [
      label(at(cx, yB + 40, W + 16), 'centre post'),
      label(at(f.xL - 70, yB - 24, W + 6), 'Left slide'),
      label(at(f.xR + 70, yB - 24, W + 6), 'Right slide'),
      label(at(cx - 90, f.notchFloor + 20, W + 6), 'Front slide'),
    ],
    viewDir: V(0.16, 0.74, 0.65),
  };
}

// ───────────────────────────── stretch & shrink flanging ─────────────────────────────

/** Curved flange as a shell: rows across the flange, columns along the bend line. */
function flangeBody(C: { x: number; z: number }, R: number, h: number, phi: number, a0: number, a1: number, convex: boolean, amp: number, web: number, k: Kit): TriangleMesh {
  const T = 5;
  const s = convex ? 1 : -1;
  const b = 5; // corner
  // meridian of the mid-surface as (radius, height): web, bend, flange; it is swept round the centre of the bend line
  const arc = linspace(0, phi, 7).map((t) => P(R + s * b * Math.sin(t), b * (1 - Math.cos(t))));
  const end = arc[arc.length - 1];
  const fl = linspace(0, 1, 7).slice(1).map((u) => P(end.x + s * (h - b) * u * Math.cos(phi), end.y + (h - b) * u * Math.sin(phi)));
  const mid = [P(convex ? Math.max(0.5, R - web) : R + web, 0), ...arc, ...fl];
  const n = 84;
  const as = linspace(a0, a1, n + 1);
  const nor = mid.map((_, i) => { const [p, q] = [mid[Math.max(0, i - 1)], mid[Math.min(mid.length - 1, i + 1)]]; const l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return P(-(q.y - p.y) / l, (q.x - p.x) / l); });
  const row = (side: number) => mid.map((q, i) => as.map((a, j) => {
    // buckles of the compressed edge; they stand out of the flange
    const w = Math.max(0, (i - arc.length) / fl.length) * amp * 0.32 * Math.sin((j * 0.63 * 180) / n);
    const [r, y] = [q.x + nor[i].x * (side * (T / 2) + w), q.y + nor[i].y * (side * (T / 2) + w)];
    return k.at(C.x + r * Math.cos(a), -y, C.z + r * Math.sin(a));
  }));
  const [up, low] = [row(1), row(-1)];
  const last = mid.length - 1;
  const m = mergeMeshes([sheetOf(up, false), sheetOf(low, true), sheetOf([low[0], up[0]], false), sheetOf([up[last], low[last]], false), sheetOf([up.map((r) => r[0]), low.map((r) => r[0])], false), sheetOf([low.map((r) => r[n]), up.map((r) => r[n])], false)]);
  return m;
}

export function flangingBody(p: number): Body {
  const { R1, R2, h, phi, eS, eT, amp } = flangingPose(p);
  const k = kit3d(1, 0, 0, false);
  const [xa, xb] = [-170, 170];
  const c1 = { x: xa, z: -58 };
  const c2 = { x: xb, z: 118 + 36 };
  const top = 2.5;
  // convex edge towards the viewer on the left; concave edge on the right
  const [a0, a1] = [30 * DEG, 150 * DEG];
  const [b0, b1] = [218 * DEG, 322 * DEG];
  const shrink = flangeBody(c1, R1, h, phi, a0, a1, true, amp, 92, k);
  const stretch = flangeBody(c2, R2, h, phi, b0, b1, false, 0, 78, k);
  const block = (pts: { x: number; z: number }[], y0: number, y1: number) => planPrism(k, pts, y0, y1);
  const sector = (c: { x: number; z: number }, r0: number, r1: number, p0: number, p1: number) => [...linspace(p0, p1, 41).map((a) => ({ x: c.x + r1 * Math.cos(a), z: c.z + r1 * Math.sin(a) })), ...linspace(p1, p0, 41).map((a) => ({ x: c.x + r0 * Math.cos(a), z: c.z + r0 * Math.sin(a) }))];
  const cracks = eT > 0.2 ? Array.from({ length: 5 }, (_, i) => {
    const a = lerp(b0, b1, (i + 1) / 6);
    const d = 12 * clamp((eT - 0.2) / 0.25, 0, 1);
    const e = 5 * Math.sin(phi) + (h - 5) * Math.sin(phi);
    const r = R2 - (h - 5) * Math.cos(phi) - 5 * Math.sin(phi);
    const q = (dy: number, w: number, s: number) => k.at(c2.x + (r + s) * Math.cos(a + w / r), -(e - dy), c2.z + (r + s) * Math.sin(a + w / r));
    return loopBody([-3.4, 3.4].map((s) => [q(-0.4, -1.5, s), q(-0.4, 1.5, s), q(d, 0.12, s), q(d, -0.12, s)]), true);
  }) : [];
  const edge = (c: { x: number; z: number }, R: number, s: 1 | -1, a: number, d: number) => {
    const r = R + s * (h - 5) * Math.cos(phi) + s * 5 * Math.sin(phi) + s * 10;
    return k.at(c.x + r * Math.cos(a + d), -(h * Math.sin(phi) + 8), c.z + r * Math.sin(a + d));
  };
  const hoop = phi > 0.1;
  const pc = (e: number) => (Math.round(e * 1000) / 10 || 0).toFixed(1).replace('-', '−');
  return {
    name: 'shrink and stretch flanging',
    uncut: true,
    parts: [
      { id: 'shrink-flange', role: 'work', mesh: shrink },
      { id: 'stretch-flange', role: 'work', mesh: stretch },
      ...(cracks.length ? [{ id: 'splits', role: 'crack' as const, mesh: mergeMeshes(cracks) }] : []),
      { id: 'form-blocks', role: 'die', mesh: mergeMeshes([block(sector(c1, R1 - 92, R1 + 1, a0, a1), top + 0.4, 34), block(sector(c2, R2 - 1, R2 + 78, b0, b1), top + 0.4, 34)]) },
      { id: 'pads', role: 'tool', mesh: mergeMeshes([block(sector(c1, R1 - 84, R1 - 8, a0 + 0.08, a1 - 0.08), -18, -top - 0.4), block(sector(c2, R2 + 9, R2 + 70, b0 + 0.05, b1 - 0.05), -18, -top - 0.4)]) },
      { id: 'table', role: 'frame', mesh: slab(k, -320, 34, 320, 46, -120, 120) },
    ],
    vectors: hoop ? [
      { from: edge(c1, R1, 1, Math.PI / 2, 0.34), to: edge(c1, R1, 1, Math.PI / 2, 0.06), kind: 'velocity' },
      { from: edge(c1, R1, 1, Math.PI / 2, -0.34), to: edge(c1, R1, 1, Math.PI / 2, -0.06), kind: 'velocity' },
      { from: edge(c2, R2, -1, 1.5 * Math.PI, 0.05), to: edge(c2, R2, -1, 1.5 * Math.PI, 0.42), kind: 'force' },
      { from: edge(c2, R2, -1, 1.5 * Math.PI, -0.05), to: edge(c2, R2, -1, 1.5 * Math.PI, -0.42), kind: 'force' },
    ] : [],
    labels: [
      label(edge(c1, R1, 1, 40 * DEG, 0), `Shrink flange: edge strain ${pc(eS)} %`),
      label(edge(c2, R2, -1, 310 * DEG, 0), `Stretch flange: edge strain ${eT > 5e-4 ? '+' : ''}${pc(eT)} %`),
    ],
    viewDir: V(0.1, 0.6, 0.8),
  };
}

// ───────────────────────────── roll forming ─────────────────────────────

export function rollFormingBody(p: number): Body {
  const { tp, X, r, yW, hF, travel, head, ang, flangeAt, web } = rollFormPose(p);
  const k = kit3d(1, 380, yW, false);
  const FLOOR = yW + 2 * r + 34;
  const W = web + 14; // half web of the channel
  const T = tp / 2;
  const xe = Math.min(head, 740);
  const xs = [...linspace(0, xe, Math.max(8, Math.round(xe / 7)))];
  // section at x: web and two flanges turned up by the angle whose sine gives the drawn flange height
  const section = (x: number, side: 1 | -1) => {
    const th = Math.asin(clamp(flangeAt(x) / hF, 0, 1));
    const s = side * (T / 2);
    const [c, sn] = [Math.cos(th), Math.sin(th)];
    const m = Math.tan(th / 2) * s; // mitre of the corner
    const half = [P(W - m, s), P(W + hF * c - s * sn, hF * sn + s * c)];
    return [P(-half[1].x, half[1].y), P(-half[0].x, half[0].y), half[0], half[1]].map((q) => k.at(x, yW - q.y, q.x));
  };
  const loop = (x: number) => [...section(x, 1), ...section(x, -1).reverse()];
  const strip = loopBody(xs.map(loop), true);
  const lines = Array.from({ length: 26 }, (_, i) => (i - 1) * 30 + mod(travel, 30)).filter((x) => x > 3 && x < xe - 2).map((x) => { const a = section(x, 1).map((q) => V(q.x, q.y + 0.35, q.z)); return pipe(k, a.map((q) => Q(q.x + 380, yW - q.y, q.z)), 0.5, 5); });
  const Z = W + hF + 14;
  const deg = travel / r / DEG;
  // the rolls follow the section: the upper one fits inside the channel, the lower one carries it from outside
  const rolls = X.map((x, i) => {
    const th = ang(i) * DEG;
    const reach = hF * Math.cos(th);
    const lift = hF * Math.sin(th);
    const g = 1.6;
    const upper = [{ z: -(W + reach - g), r: Math.max(8, r - lift) }, { z: -(W - g), r }, { z: W - g, r }, { z: W + reach - g, r: Math.max(8, r - lift) }];
    // the lower roll flares under the flange as far as it stays clear of the shaft above
    const rise = Math.min(lift, 22);
    const out = W + (rise / Math.tan(th));
    const lower = [{ z: -out - g - 5, r: r + rise }, { z: -out - g, r: r + rise }, { z: -W - g, r }, { z: W + g, r }, { z: out + g, r: r + rise }, { z: out + g + 5, r: r + rise }];
    const mer = (q: { z: number; r: number }[]) => [{ z: q[0].z, r: 0 }, ...q, { z: q[q.length - 1].z, r: 0 }];
    return { x, up: mer(upper), low: mer(lower), zU: W + reach - g, zL: out + g + 5 };
  });
  const turnRoll = (x: number, y: number, m: { z: number; r: number }[]) => turnZ(k, P(x, y), m, { seg: 72 });
  const [yU, yL] = [yW - T / 2 - r - 0.3, yW + T / 2 + r + 0.3];
  return {
    name: 'roll-forming line for a channel',
    uncut: true,
    parts: [
      { id: 'strip', role: 'work', mesh: strip },
      { id: 'lines', role: 'tool', edges: false, mesh: mergeMeshes(lines) },
      { id: 'upper-rolls', role: 'tool', mesh: mergeMeshes(rolls.map((q) => turnRoll(q.x, yU, q.up))) },
      { id: 'lower-rolls', role: 'die', mesh: mergeMeshes(rolls.map((q) => turnRoll(q.x, yL, q.low))) },
      { id: 'shafts', role: 'ram', mesh: mergeMeshes(rolls.flatMap((q) => [ringZ(k, P(q.x, yU), 0, 7, -Z - 24, Z + 6, { seg: 28 }), ringZ(k, P(q.x, yL), 0, 7, -Z - 24, Z + 6, { seg: 28 })])) },
      { id: 'marks', role: 'insert', edges: false, mesh: mergeMeshes(rolls.flatMap((q) => [spoke(k, P(q.x, yU), 8, Math.max(9, q.up[q.up.length - 2].r - 1), -deg, 2.4, q.zU, q.zU + 0.7), spoke(k, P(q.x, yL), 10, r + 2, deg, 2.8, q.zL, q.zL + 0.7)])) },
      { id: 'stands', role: 'frame', mesh: mergeMeshes([...X.map((x) => slab(k, x - 16, yU - 22, x + 16, FLOOR, -Z - 34, -Z - 18)), slab(k, 0, FLOOR, 752, FLOOR + 10, -Z - 46, Z + 34)]) },
    ],
    vectors: [{ from: k.at(10, yW - 44, 0), to: k.at(60, yW - 44, 0), kind: 'velocity' }],
    labels: X.map((x, i) => label(k.at(x, yL + 26, rolls[i].zL), `${Math.round(ang(i))}°`, 'dim')),
    viewDir: V(0.42, 0.46, 0.78),
  };
}
// ───────────────────────────── rotary-draw tube bending ─────────────────────────────

/** Tube of the drawing bent in the plane of the sheet; the machine table lies behind it. */
export function tubeBendingBody(p: number, o: SolidOptions): Body {
  const { C, Rc, d } = TUBE;
  const f = tubeBendFrame(p);
  const k = kit3d(1, 370, 150, o.cutaway);
  const w = kit3d(1, 370, 150, false);
  const T0 = P(C.x, C.y - Rc);
  const [ro, ri] = [d / 2, d / 2 - 4];
  // the tube as rings along its centre line; when cut open only the half behind the plane of the bend
  const path = f.centre.filter((q, i, v) => i === 0 || Math.hypot(q.x - v[i - 1].x, q.y - v[i - 1].y) > 0.2);
  const tan = path.map((_, i) => { const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return P((b.x - a.x) / l, (b.y - a.y) / l); });
  const m = o.cutaway ? 20 : 36;
  const as = o.cutaway ? linspace(Math.PI, TAU, m + 1) : linspace(0, TAU, m + 1);
  // the outer wall gets thinner and the inner one thicker by about d/2R
  const e = clamp(f.b / 0.5, 0, 1) * (d / 2 / Rc);
  const bent = (q: Pt) => (q.x < T0.x - 0.5 ? 1 : 0);
  const row = (i: number, r: number, thin: boolean) => as.map((a) => {
    const n = P(-tan[i].y, tan[i].x); // towards the inside or outside of the bend
    const out = Math.sign(n.x * (path[i].x - C.x) + n.y * (path[i].y - C.y)) || 1;
    const rr = thin ? r + 4 * e * 1.6 * bent(path[i]) * out * Math.cos(a) : r;
    return k.at(path[i].x + n.x * rr * Math.cos(a), path[i].y + n.y * rr * Math.cos(a), o.cutaway && (a === Math.PI || a === TAU) ? 0 : rr * Math.sin(a));
  });
  const outR = path.map((_, i) => row(i, ro, false));
  const inR = path.map((_, i) => row(i, ri, true));
  const L = path.length - 1;
  const tube = outward(mergeMeshes([sheetOf(outR, false), sheetOf(inR, true), sheetOf([inR[0], outR[0]], false), sheetOf([outR[L], inR[L]], false), ...(o.cutaway ? [sheetOf([outR.map((r) => r[0]), inR.map((r) => r[0])], false), sheetOf([inR.map((r) => r[m]), outR.map((r) => r[m])], false)] : [])]));
  const H = 26; // half height of the tools
  // grooved dies: half round grooves around the tube
  const groove = linspace(-1, 1, 15).map((s) => { const a = (s * Math.PI) / 2; return { z: (ro + 0.3) * Math.sin(a), y: (ro + 0.3) * Math.cos(a) }; });
  const bendDie = (() => {
    const z1 = o.cutaway ? 0 : H;
    const pts = groove.filter((q) => q.z <= z1 + 1e-9).map((q) => ({ z: q.z, r: Rc - q.y }));
    return [{ z: -H, r: 12 }, { z: -H, r: Rc - 1 }, ...pts, ...(o.cutaway ? [] : [{ z: H, r: Rc - 1 }]), { z: z1, r: 12 }];
  })();
  const n = 60;
  const dieRing = (q: { z: number; r: number }) => Array.from({ length: n + 1 }, (_, i) => k.at(C.x + q.r * Math.cos((i * TAU) / n), C.y + q.r * Math.sin((i * TAU) / n), q.z));
  const loop = [...bendDie, bendDie[0]];
  const die = outward(mergeMeshes(loop.slice(1).map((q, i) => sheetOf([dieRing(loop[i]), dieRing(q)], false))));
  /** Jaw along x with the groove on the side `s` (+1: groove below). */
  const jaw = (x0: number, x1: number, s: 1 | -1, back: number) => {
    const g = groove.map((q) => ({ z: q.z, y: T0.y - s * q.y }));
    const pts = [{ z: -H, y: T0.y - s * back }, { z: -H, y: T0.y - s * 1 }, ...g, { z: H, y: T0.y - s * 1 }, { z: H, y: T0.y - s * back }];
    const sec = pts.map((q) => V(0, k.Y(q.y), q.z));
    const body = loopBody([x0, x1].map((x) => sec.map((q) => V(k.X(x), q.y, q.z))), true);
    return o.cutaway ? behind(k, body) : body;
  };
  const turn = (q: TriangleMesh) => rotateMesh(q, 'z', f.b, k.at(C.x, C.y));
  const balls = [0, 1, 2].map((i) => { const a = -Math.PI / 2 - i * 0.2; return i === 0 ? P(T0.x - 4, T0.y) : P(C.x + Rc * Math.cos(a), C.y + Rc * Math.sin(a)); });
  const TABLE = -H - 34;
  return laid({
    name: 'rotary-draw tube bending',
    parts: [
      { id: 'tube', role: 'work', edges: false, mesh: tube },
      { id: 'bend-die', role: 'die', mesh: die },
      { id: 'die-mark', role: 'insert', edges: false, mesh: spoke(w, C, 22, Rc - ro - 8, -f.b / DEG, 3.4, o.cutaway ? 0 : H, (o.cutaway ? 0 : H) + 0.8) },
      { id: 'spindle', role: 'ram', mesh: ringZ(w, C, 0, 12, TABLE - 16, o.cutaway ? 6 : H + 10, { seg: 36 }) },
      { id: 'clamp-die', role: 'tool', mesh: turn(mergeMeshes([jaw(C.x - 58, C.x - 2, 1, ro + 26), slab(w, C.x - 58, C.y - Rc + ro + 0.5, C.x - 2, C.y - Rc + 34, -H, o.cutaway ? 0 : H)])) },
      { id: 'pressure-die', role: 'mandrel', mesh: jaw(T0.x + 4, T0.x + 230, 1, ro + 26) },
      { id: 'wiper-die', role: 'die2', mesh: jaw(T0.x + 6, T0.x + 120, -1, ro + 22) },
      { id: 'mandrel', role: 'brass', mesh: mergeMeshes([k.turnX(T0.y, quad(T0.x + 6, 0, T0.x + 386, ri - 0.6), 40), ...balls.map((q) => { const s = linspace(0, Math.PI, 15).map((a) => P(q.x - (ri - 0.8) * Math.cos(a), (ri - 0.8) * Math.sin(a))); return k.turnX(q.y, s, 28); })]) },
      { id: 'swing-arm', role: 'frame', mesh: turn(slab(w, C.x - 62, C.y - Rc - ro - 30, C.x + 18, C.y + 22, TABLE + 0.5, TABLE + 12)) },
      { id: 'supports', role: 'frame', mesh: mergeMeshes([slab(w, T0.x + 40, T0.y - ro - 24, T0.x + 200, T0.y - ro - 6, TABLE, -H), slab(w, T0.x + 40, T0.y + ro + 2, T0.x + 110, T0.y + ro + 20, TABLE, -H), slab(w, T0.x + 376, T0.y - 14, T0.x + 400, T0.y + 14, TABLE, 12)]) },
      { id: 'table', role: 'frame', mesh: slab(w, C.x - 160, C.y - Rc - 60, T0.x + 420, C.y + 130, TABLE - 14, TABLE) },
    ],
    vectors: f.b > 0.01 && f.b < TUBE.beta - 0.01 ? [{ from: k.at(T0.x + 330, T0.y - 32, 0), to: k.at(T0.x + 270, T0.y - 32, 0), kind: 'velocity' }] : [],
    labels: [
      label(k.at(T0.x + 160, T0.y - ro - 22, o.cutaway ? 0 : H), 'Pressure die'),
      label(k.at(T0.x + 80, T0.y + ro + 16, o.cutaway ? 0 : H), 'Wiper die'),
      ...(o.cutaway ? [label(k.at(T0.x + 260, T0.y, 0), 'Mandrel with balls')] : []),
      label(k.at(C.x + 20, C.y + 50, o.cutaway ? 0 : H), 'Bend die'),
    ],
    viewDir: V(0.12, 0.8, 0.58),
  });
}

// ───────────────────────────── hemming ─────────────────────────────

export function hemmingBody(p: number): Body {
  const { y0, xb, t, ti } = HEM;
  const at = hemTl.at(p);
  const f = hemFrame(p);
  const tools = hemTools(p);
  const k = kit3d(1, 400, 130, false);
  const [Z, FLOOR] = [74, 262];
  const yIn = y0 - t / 2 - ti / 2;
  const xl = 210;
  const b = tools.pre * Math.SQRT1_2;
  const steel = [P(535.3, 149.2), P(586, 149.2), P(600, 135), P(600, 58), P(510, 58), P(472.3, 86.3)].map((q) => P(q.x + b, q.y - b));
  // samples of the three kinds of hem on a rack behind the anvil
  const hem = (x: number, gap: number) => [P(x - 34, 62), P(x + 16, 62), ...arcPts(x + 16, 62 - gap, gap, Math.PI / 2, -Math.PI / 2, 10), P(x - 14, 62 - 2 * gap)];
  const drop = [P(188, 62), P(236, 62), ...arcPts(236, 52, 10, Math.PI / 2, -Math.PI * 0.85, 14)];
  const outer = f.outer.map((q, i) => (i === 0 ? P(xl - 24, q.y) : q));
  return {
    name: 'hemming of two panels',
    uncut: true,
    parts: [
      { id: 'outer', role: 'work', mesh: sheet(k, outer, t, -Z, Z) },
      { id: 'inner', role: 'copper', tint: ['work', 0.45], mesh: sheet(k, [P(xl, yIn), P(xb - 2, yIn)], ti, -Z + 6, Z - 6) },
      { id: 'anvil', role: 'die', mesh: slab(k, xl - 40, y0 + t / 2 + 0.3, 600, FLOOR - 30, -Z - 12, Z + 12) },
      { id: 'pre-hem-steel', role: 'tool', mesh: mergeMeshes([k.plate(steel, -Z - 4, Z + 4), slab(k, 600 + b, 72 - b, 680 + b, 124 - b, -34, 34)]) },
      { id: 'punch', role: 'mandrel', mesh: slab(k, xb - 140, tools.yPunch - 44, xb + 40, tools.yPunch, -Z - 4, Z + 4) },
      { id: 'ram', role: 'ram', mesh: slab(k, xb - 84, tools.yPunch - 104, xb - 16, tools.yPunch - 44, -30, 30) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([slab(k, xl - 20, FLOOR - 30, 580, FLOOR, -Z, Z), slab(k, 60, FLOOR, 800, FLOOR + 10, -Z - 60, Z + 30)]) },
      { id: 'samples', role: 'work', mesh: mergeMeshes([hem(62, 3).map((v) => P(v.x + 62, v.y + 151)), hem(142, 7).map((v) => P(v.x - 18, v.y + 85)), drop.map((v) => P(v.x - 92, v.y + 19))].map((q) => sheet(k, q, 5, -34, 34))) },
      { id: 'rack', role: 'frame', mesh: mergeMeshes([0, 66, 132].map((d) => slab(k, 76, 215.5 - d, 162, 222 - d, -40, 40)).concat([slab(k, 66, 40, 76, FLOOR, -40, 40)])) },
    ],
    vectors: at.name === 'pre-hem' ? [{ from: k.at(660 + b, 40 - b, 0), to: k.at(626 + b, 74 - b, 0), kind: 'force' }] : at.name === 'hem' ? [{ from: k.at(xb - 50, tools.yPunch - 160, 0), to: k.at(xb - 50, tools.yPunch - 108, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(290, yIn - ti / 2, Z - 20), 'Inner panel'),
      label(k.at(xl - 18, y0, Z), 'Outer panel'),
      label(k.at(400, y0 + 40, Z + 12), 'Anvil'),
      label(k.at(140, 212, 34), 'flat'),
      label(k.at(140, 146, 34), 'open'),
      label(k.at(140, 80, 34), 'tear-drop'),
    ],
    viewDir: V(0.4, 0.34, 0.85),
  };
}

// ───────────────────────────── embossing ─────────────────────────────

export function embossingBody(p: number, o: SolidOptions): Body {
  const { f } = embossPose(p);
  const k = kit3d(1, 360, 130, false);
  const [Z, FLOOR] = [104, 236];
  const [xa, xz] = [130, 590];
  // the beads run in depth and end with a round slope before the rim of the sheet
  const end = (z: number) => 1 - smooth(ramp(Math.abs(z), Z - 52, Z - 20));
  const xs = linspace(xa, xz, 93);
  const z1 = o.cutaway ? 0 : Z;
  const zs = o.cutaway ? linspace(-Z, 0, 14) : linspace(-Z, Z, 27);
  const flat = (g: (x: number) => number) => (x: number, z: number) => { const y0 = g(xa - 40); return y0 + (g(x) - y0) * end(z); };
  const [L, U, S] = [flat(f.L), flat(f.U), flat(f.S)];
  const T = EMB.t;
  const press = p > 0.2 && p < 0.88;
  const upper = field(k, xs, zs, () => f.U(xa - 40) - 46, (x, z) => U(x, z) - 0.2);
  const plate = field(k, xs, zs, (x, z) => S(x, z) - T / 2, (x, z) => S(x, z) + T / 2);
  const lower = field(k, xs, zs, (x, z) => L(x, z) + 0.2, FLOOR - 40);
  const yTop = f.U(xa - 40) - 46;
  return {
    name: 'embossing of beads between matched dies',
    parts: [
      { id: 'sheet', role: 'work', mesh: plate },
      { id: 'female-die', role: 'die', mesh: lower },
      { id: 'male-die', role: 'tool', mesh: upper },
      { id: 'ram', role: 'ram', mesh: mergeMeshes([slab(k, xa + 20, yTop - 16, xz - 20, yTop, -Z + 8, o.cutaway ? 0 : Z - 8), slab(k, 330, yTop - 60, 390, yTop - 16, -30, o.cutaway ? 0 : 30)]) },
      { id: 'posts', role: 'ram', mesh: mergeMeshes([xa - 22, xz + 22].map((x) => post(k, x, -Z + 6, 9, -56, FLOOR - 20))) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([slab(k, xa - 44, FLOOR - 40, xz + 44, FLOOR - 20, -Z - 10, z1 + (o.cutaway ? 0 : 10)), slab(k, xa - 70, FLOOR - 20, xz + 70, FLOOR - 8, -Z - 36, Z + 36)]) },
    ],
    vectors: press ? [{ from: k.at(430, yTop - 92, 0), to: k.at(430, yTop - 30, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(xa + 30, yTop + 24, z1), 'Male die'),
      label(k.at(xa + 30, FLOOR - 60, z1), 'Female die'),
    ],
    viewDir: V(0.24, 0.42, 0.88),
  };
}

// ───────────────────────────── peen forming ─────────────────────────────

export function peenFormingBody(p: number): Body {
  const { x0, y0, t, f, yAt, nz } = peenPose(p);
  const k = kit3d(1, 360, 120, false);
  const [Z, FLOOR] = [66, 262];
  const line = f.pts.filter((_, i) => i % 3 === 0 || i === f.pts.length - 1);
  const rows = [-44, -22, 0, 22, 44];
  // dimples of the shot on the peened side
  const dents: Instance[] = [];
  for (let i = 0; i < f.pts.length; i++) {
    const q = f.pts[i];
    if (q.x < x0 + 40 || q.x > f.xn) continue;
    for (let j = 0; j < 4; j++) dents.push({ at: k.at(q.x + 3 * (hash(i, j) - 0.5), q.y - t / 2 - 0.1, (hash(i, j + 9) - 0.5) * 2 * (Z - 5)), s: 1.5 + hash(i, j + 5) });
  }
  const shot: Instance[] = [];
  if (p < 0.999) for (const [r, zr] of rows.entries()) for (let i = 0; i < 16; i++) {
    const u = mod(p * 46 + hash(i, r), 1);
    const [ex, ez] = [(hash(i, r + 3) - 0.5) * 34, (hash(i, r + 7) - 0.5) * 26];
    const yS = yAt(nz.x + ex) - t / 2 - 2.4;
    if (u < 0.7) shot.push({ at: k.at(nz.x + ex * (u / 0.7), lerp(nz.y, yS, u / 0.7), zr + ez * (u / 0.7)), s: 2.3 });
    else { const w = (u - 0.7) / 0.3; shot.push({ at: k.at(nz.x + ex + (ex > 0 ? 1 : -1) * 30 * w, yS - 34 * w + 26 * w * w, zr + ez * (1 + w)), s: 2.3 * (1 - 0.7 * w) }); }
  }
  return {
    name: 'peen forming of a panel',
    uncut: true,
    parts: [
      { id: 'panel', role: 'work', mesh: strip3d(k, line, t, -Z, Z) },
      ...(dents.length ? [many('dimples', 'ram', DISC(), dents)] : []),
      ...(shot.length ? [many('shot', 'ram', BALL, shot)] : []),
      { id: 'clamp', role: 'tool', mesh: mergeMeshes([slab(k, x0 - 46, y0 - t / 2 - 20, x0 + 32, y0 - t / 2, -Z - 8, Z + 8), slab(k, x0 - 46, y0 + t / 2, x0 + 32, y0 + t / 2 + 20, -Z - 8, Z + 8)]) },
      { id: 'nozzles', role: 'brass', mesh: mergeMeshes(rows.map((z) => cone(k, Q(nz.x, nz.y - 34, z), Q(nz.x, nz.y, z), 9, 5, 24))) },
      { id: 'head', role: 'frame', mesh: mergeMeshes([slab(k, nz.x - 18, nz.y - 58, nz.x + 18, nz.y - 34, -62, 62), slab(k, nz.x - 9, nz.y - 56, nz.x + 9, nz.y - 38, -Z - 40, -62)]) },
      { id: 'rail', role: 'ram', mesh: slab(k, 120, nz.y - 60, 640, nz.y - 34, -Z - 54, -Z - 40) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(k, x0 - 40, y0 + t / 2 + 20, x0 + 20, FLOOR, -Z, Z), slab(k, 128, nz.y - 34, 144, FLOOR, -Z - 54, -Z - 40), slab(k, 616, nz.y - 34, 632, FLOOR, -Z - 54, -Z - 40), slab(k, x0 - 70, FLOOR, 670, FLOOR + 10, -Z - 70, Z + 40)]) },
      { id: 'flat-line', role: 'ghost', mesh: slab(k, x0 + 32, y0 - 0.8, 570, y0 + 0.8, Z + 8, Z + 9.4), edges: false },
    ],
    vectors: p < 0.999 ? [{ from: k.at(nz.x + 30, nz.y - 46, 0), to: k.at(nz.x + 76, nz.y - 46, 0), kind: 'velocity' }] : [],
    labels: [
      label(k.at(nz.x, nz.y - 18, 48), 'Shot nozzles'),
      label(k.at(x0 - 20, y0 - t / 2 - 10, Z + 8), 'Clamp'),
      ...(f.xn > x0 + 110 ? [label(k.at((x0 + 40 + f.xn) / 2, yAt((x0 + 40 + f.xn) / 2) - t / 2, 30), 'Peened side stretches')] : []),
    ],
    viewDir: V(0.3, 0.42, 0.86),
  };
}
let disc: TriangleMesh | undefined;
/** Flat dish: mark of one ball. */
const DISC = () => (disc ??= turnAt(kit3d(1, 0, 0, false), 0, 0, quad(0, -0.16, 1, 0.16), true, 14));

// ───────────────────────────── laser forming ─────────────────────────────

export function laserFormingBody(p: number): Body {
  const { x0, xb, y0, t, f, free, glow } = laserPose(p);
  const k = kit3d(1, 370, 120, false);
  const [Z, FLOOR] = [84, 262];
  // the beam runs along the bend line in depth while it heats
  const zb = f.heat ? lerp(Z - 6, -Z + 6, clamp(f.u / 0.4, 0, 1)) : -Z + 6;
  const back = f.heat ? zb : lerp(-Z + 6, Z - 6, smooth(ramp(f.u, 0.5, 0.98)));
  const line = [P(x0 - 60, y0), P(xb - 4, y0), P(xb + 4, y0 - 4 * Math.sin(f.angle)), free[1]];
  const yS = y0 - t / 2;
  const hot = f.heat ? [zb, Z] : [-Z, Z];
  return {
    name: 'laser forming along a scan line',
    uncut: true,
    parts: [
      { id: 'sheet', role: 'work', mesh: sheet(k, line, t, -Z, Z) },
      ...(glow > 0.02 ? [{ id: 'hot-line', role: 'hot' as const, opacity: clamp(glow, 0.05, 1), edges: false, mesh: slab(k, xb - 7, yS - 0.5, xb + 5, yS + 0.7, hot[0], hot[1]) }] : []),
      ...(f.heat ? [{ id: 'beam', role: 'laser' as const, opacity: 0.55, edges: false, mesh: cone(k, Q(xb, 44, zb), Q(xb, yS, zb), 7, 2, 24) }] : []),
      { id: 'head', role: 'ram', mesh: mergeMeshes([turnAt(k, xb, back, [P(0, -8), P(18, -8), P(18, 26), P(8, 44), P(0, 44)], true)]) },
      { id: 'carriage', role: 'frame', mesh: mergeMeshes([slab(k, xb - 24, -26, xb + 24, -8, back - 20, back + 20), slab(k, xb - 13, -46, xb + 13, -26, -Z - 70, Z + 20), slab(k, xb - 16, -46, xb + 16, FLOOR, -Z - 88, -Z - 68)]) },
      { id: 'clamp', role: 'tool', mesh: mergeMeshes([slab(k, x0 - 76, y0 - t / 2 - 22, x0 + 10, y0 - t / 2, -Z - 6, Z + 6), slab(k, x0 - 76, y0 + t / 2, x0 + 10, y0 + t / 2 + 22, -Z - 6, Z + 6)]) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(k, x0 - 70, y0 + t / 2 + 22, x0, FLOOR, -Z, Z), slab(k, x0 - 100, FLOOR, 640, FLOOR + 10, -Z - 100, Z + 40)]) },
      { id: 'flat-line', role: 'ghost', edges: false, mesh: slab(k, xb, y0 - 0.8, 600, y0 + 0.8, Z + 3, Z + 4.4) },
    ],
    vectors: f.heat ? [{ from: k.at(xb + 44, 8, Z * 0.5), to: k.at(xb + 44, 8, -Z * 0.4), kind: 'velocity' }] : [],
    labels: [
      label(k.at(x0 - 50, y0 - t / 2 - 12, Z + 6), 'Clamp'),
      label(k.at(xb + 16, 14, back), 'Laser head'),
      label(k.at(lerp(xb, free[1].x, 0.7), lerp(y0, free[1].y, 0.7), Z), `${(f.angle / DEG).toFixed(1).replace('-', '−')}°`, 'dim'),
    ],
    viewDir: V(0.36, 0.42, 0.83),
  };
}

// ───────────────────────────── tailor-welded blanks ─────────────────────────────

export function tailorBody(p: number): Body {
  const { weld, form, bend, xsh } = tailorPose(p);
  const k = kit3d(1, 380, 200, false);
  const Z = 92;
  const FLOOR = 306;
  const zl = lerp(Z, -Z, weld);
  const [tA, tB] = [12, 7.4];
  const shape = (x: number) => bend(x).y;
  const xsA = linspace(310, xsh, 40);
  const xsB = linspace(xsh, 730, 40);
  // the thinner sheet lies flush at the bottom
  const low = (x: number) => shape(x) + tA / 2;
  const topA = xsA.map((x) => P(x, low(x) - tA));
  const topB = xsB.map((x) => P(x, low(x) - tB));
  const bead = linspace(zl, Z, Math.max(2, Math.round((Z - zl) / 4)));
  // the laser goes back behind the press before the punch comes down
  const zh = zl - 62 * smooth(ramp(p, 0.62, 0.67));
  const upper = weld < 1 ? 1 : 1 - smooth(ramp(p, 0.66, 0.74));
  // the punch follows the sheet down
  const face = shape(500) + tA / 2 - tA - 0.4;
  const yP = lerp(face, 60, upper);
  return {
    name: 'laser butt welding and stamping of a blank',
    uncut: true,
    parts: [
      { id: 'thick', role: 'work', mesh: band(k, topA, xsA.map((x) => P(x, low(x))), -Z, Z) },
      { id: 'thin', role: 'fresh', tint: ['copper', 0.22], mesh: band(k, topB, xsB.map((x) => P(x, low(x))), -Z, Z) },
      ...(weld > 0.005 ? [{ id: 'weld', role: 'ram' as const, edges: false, mesh: mergeMeshes(bead.slice(1).map((z, i) => slab(k, xsh - 4.5, low(xsh) - tA - 0.7 + (i % 2) * 0.35, xsh + 4, low(xsh) + 0.5, bead[i], z))) }] : []),
      ...(weld > 0 && weld < 1 ? [
        { id: 'pool', role: 'melt' as const, edges: false, mesh: k.rod('y', low(xsh) - tA - 0.9, low(xsh) + 0.8, 6, { x: xsh, z: zl }) },
        { id: 'beam', role: 'laser' as const, opacity: 0.55, edges: false, mesh: cone(k, Q(xsh, 150, zl), Q(xsh, low(xsh) - tA, zl), 8, 1.6, 24) },
      ] : []),
      { id: 'laser-head', role: 'brass', mesh: mergeMeshes([turnAt(k, xsh, zh, [P(0, 100), P(16, 100), P(16, 128), P(7, 150), P(0, 150)], true), slab(k, xsh - 9, 104, xsh + 9, 120, Math.min(zh - 40, -Z - 70), zh - 12)]) },
      { id: 'gantry', role: 'frame', mesh: mergeMeshes([slab(k, xsh - 20, 96, xsh + 20, FLOOR, -Z - 96, -Z - 70)]) },
      { id: 'die', role: 'die', mesh: k.plate([P(300, 246 - 1.4), ...linspace(304, 736, 61).map((x) => P(x, 238.4 + 46 * smooth(clamp((x - 350) / 40, 0, 1)) * (1 - smooth(clamp((x - 640) / 40, 0, 1))))), P(740, FLOOR), P(300, FLOOR)].slice(1), -Z - 8, Z + 8) },
      { id: 'punch', role: 'tool', mesh: translateMesh(k.plate([P(402, face - 34), P(628, face - 34), P(628, face - 8), P(620, face), P(410, face), P(402, face - 8)], -Z - 4, Z + 4), 0, face - yP + 0, 0) },
      { id: 'holder', role: 'mandrel', mesh: translateMesh(mergeMeshes([slab(k, 304, 238 - tA - 30, 344, 238 - tA - 0.4, -Z - 4, Z + 4), slab(k, 694, 238 - tB - 30, 734, 238 - tB - 0.4, -Z - 4, Z + 4)]), 0, 118 * upper, 0) },
      { id: 'base', role: 'frame', mesh: slab(k, 270, FLOOR, 770, FLOOR + 12, -Z - 110, Z + 40) },
    ],
    vectors: weld > 0 && weld < 1 ? [{ from: k.at(xsh + 40, 128, zl + 50), to: k.at(xsh + 40, 128, zl - 6), kind: 'velocity' }] : form > 0 && form < 1 ? [{ from: k.at(500, yP - 96, 0), to: k.at(500, yP - 42, 0), kind: 'force' }] : [],
    labels: [
      label(k.at(330, low(330) - tA, Z), 't₁ (thick)'),
      label(k.at(712, low(712) - tB, Z), 't₂ (thin)'),
      ...(weld > 0.06 ? [label(k.at(xsh, low(xsh) - tA - 1, Z), 'Laser butt weld')] : []),
    ],
    viewDir: V(0.3, 0.5, 0.81),
  };
}
