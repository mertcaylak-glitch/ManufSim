/** Forming with dies of the gallery in 3D: rotary swaging, coining, cogging, porthole extrusion and bundle drawing (px of the drawings). */
import type { Pt } from '../../core/geometry2d';
import { markerXs, type FlowMap } from '../../core/kinematics';
import { kit3d, type Kit } from '../../core/kit3d';
import { loopBody } from '../../core/machine3d';
import { clamp, linspace } from '../../core/numeric';
import { BALL, many, ringZ } from '../../core/parts3d';
import { V, behind, bladeX, disc, label, onX, quad, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, type Instance, type SolidOptions, type SolidPart, type TriangleMesh, type Vec3 } from '../../core/solid3d';
import { P, TAU } from '../../core/tech';
import { bundleDrawingFrame, coggingFrame, coiningFrame, cy, portholeFrame, swagingFrame } from './frames';

/** Lines round the stock that travel with the material: they move apart where it gets longer. */
export const flowRings = (k: Kit, map: FlowMap, travel: number, pitch: number, x0: number, x1: number, r: (x: number) => number): SolidPart[] => {
  const xs = markerXs(map, travel, pitch, x0, x1);
  return xs.length ? [{ id: 'lines', role: 'tool', edges: false, mesh: mergeMeshes(xs.map((x) => k.turnX(cy, disc(x - 0.6, x + 0.6, r(x) + 0.35, r(x) - 0.6), 40))) }] : [];
};
/** Place on a body round the axis of the sheet: distance r along the direction a (from the top towards the viewer), s to its side. */
const beside = (k: Kit, x: number, r: number, s: number, a: number): Vec3 => k.at(x, cy - r * Math.cos(a) + s * Math.sin(a), r * Math.sin(a) + s * Math.cos(a));

export function swagingBody(p: number, o: SolidOptions): Body {
  const { ro0, ri0, ro1, xa, xb, xc, ro, map, feed, xTail, xNose, nRoll, theta, open, up, rm } = swagingFrame(p);
  const k = kit3d(1, 280, cy, o.cutaway);
  const w = kit3d(1, 280, cy, false);
  const half = (m: TriangleMesh) => (o.cutaway ? behind(k, m) : m);
  // bore of the die along the axis: mouth, cone, land, relief
  const bore = [P(xa - 18, ro0 + 14), P(xa, ro0), P(xb, ro1), P(xc, ro1), P(xc + 10, ro1 + 8)];
  const die = (a: number) => loopBody(bore.map(({ x, y: r }) => {
    const m = Math.min(0.62, Math.asin(20 / r));
    const rr = r + 0.3;
    const face = linspace(-m, m, 11).map((f) => [rr * Math.cos(f), rr * Math.sin(f)]);
    const sh = rr * Math.cos(m) + 6;
    return [...face, [sh, 20], [92, 20], [92, -20], [sh, -20]].map(([q, s]) => beside(k, x, q + open, s, a));
  }), true);
  const crown = [[92, -15], [92, 15], [104, 14], [110.4, 7], [112, 3], [112, -3], [110.4, -7], [104, -14]];
  const backer = (a: number) => loopBody([xa - 2, xa + 136].map((x) => crown.map(([r, s]) => beside(k, x, r + open, s, a))), true);
  const rR = 12.4;
  const roller = (a: number) => w.rod('x', xa - 8, xa + 142, rR, { y: cy - (112 + rR) * Math.cos(a), z: (112 + rR) * Math.sin(a) });
  const turns = [0, 1, 2, 3].map((i) => theta + (i * TAU) / 4);
  const ringOut = 156;
  const front = o.cutaway ? 0 : 86;
  return {
    name: 'rotary swaging on a mandrel',
    parts: [
      { id: 'tube', role: 'work', mesh: k.turnX(cy, up.map((q) => P(q.x, cy - q.y)), 84) },
      ...flowRings(k, map, feed, 15, xTail + 2, xNose - 2, ro),
      { id: 'mandrel', role: 'mandrel', mesh: w.rod('x', -26, 480, rm, { y: cy }) },
      { id: 'dies', role: 'tool', mesh: mergeMeshes(turns.map((a) => half(die(a)))) },
      { id: 'backers', role: 'ram', mesh: mergeMeshes(turns.map((a) => half(backer(a)))) },
      { id: 'rollers', role: 'insert', mesh: mergeMeshes(Array.from({ length: nRoll }, (_, i) => half(roller((i * TAU) / nRoll)))) },
      { id: 'cage', role: 'die', mesh: mergeMeshes([k.turnX(cy, disc(xa - 16, xa - 8, 132, 117), 84), k.turnX(cy, disc(xa + 142, xa + 148, 132, 117), 84)]) },
      { id: 'housing', role: 'frame', mesh: mergeMeshes([k.turnX(cy, disc(xa - 16, xa + 150, ringOut, 137.4), 96), k.turnX(cy, disc(xa - 34, xa - 18, ringOut, 46), 96)]) },
      { id: 'base', role: 'frame', mesh: mergeMeshes([slab(w, xa - 34, cy + 140, xa + 150, cy + 186, -86, o.cutaway ? -70 : 86), slab(w, xa - 64, cy + 186, xa + 180, cy + 200, -110, o.cutaway ? 0 : 110), slab(w, xa - 10, cy + ringOut - 2, xa + 130, cy + 186, -70, Math.min(front, 70))]) },
    ],
    vectors: [
      ...(o.cutaway ? [-1, 1].map((s) => ({ from: k.at(xb + 26, cy + s * 86, 4), to: k.at(xb + 26, cy + s * 56, 4), kind: 'force' as const })) : []),
      { from: k.at(xTail - 4, cy + 58, 0), to: k.at(xTail + 38, cy + 58, 0), kind: 'velocity', label: 'feed v₀' },
    ],
    labels: [
      label(k.at(466, cy, 0), 'Mandrel fixes the bore'),
      ...(o.cutaway ? [label(k.at(xa + 6, cy - ro0 - 26, 2), 'Swaging die'), label(k.at(xb, cy - 104, 2), 'Backer rides over the rollers')] : [label(beside(k, xc + 10, 70, 0, turns.map((a) => ((a % TAU) + TAU) % TAU).sort((a, b) => Math.abs(a - 0.8) - Math.abs(b - 0.8))[0]), 'Swaging die')]),
      label(k.at(xa + 148, cy + 124.5 * Math.cos(o.cutaway ? 0 : TAU / 12), o.cutaway ? 0 : 124.5 * Math.sin(TAU / 12)), 'Roller cage'),
      label(k.at((xTail + xa) / 2, cy + (ro0 + ri0) / 2, o.cutaway ? 0 : 10), 'Tube'),
    ],
    viewDir: o.cutaway ? V(0.3, 0.3, 0.9) : V(0.72, 0.3, 0.63),
  };
}

export function coiningBody(p: number, o: SolidOptions): Body {
  const { x0, R, yM, dy, right, face, faceB, press, lift, fill, pY } = coiningFrame(p);
  const k = kit3d(1, x0, yM, o.cutaway);
  const w = kit3d(1, x0, yM, false);
  // points on a straight line between their neighbours are not needed
  const engraving = (l: readonly Pt[]) => l.filter((q, i) => i === 0 || i === l.length - 1 || Math.abs(l[i - 1].y + l[i + 1].y - 2 * q.y) > 1e-6);
  const side = engraving(right.filter((q, i) => i === 0 || q.x > right[i - 1].x + 1e-9)).map((q) => P(q.x - x0, q.y));
  const coin = [...side, ...side.map((q) => P(q.x, 2 * yM - q.y)).reverse()];
  const top = 50 - dy;
  const holderTop = top - 40;
  return {
    name: 'coining in a closed die with a collar',
    parts: [
      { id: 'coin', role: 'fresh', mesh: k.turn(x0, coin, 96) },
      { id: 'die-top', role: 'tool', mesh: k.turn(x0, [P(0, top), ...engraving(face).map((q) => P(q.x - x0, q.y)), P(R, top)], 72) },
      { id: 'die-bottom', role: 'tool', mesh: k.turn(x0, [...engraving(faceB).map((q) => P(q.x - x0, q.y)), P(R, 284), P(0, 284)], 72) },
      { id: 'collar', role: 'die', mesh: k.turn(x0, quad(R + 0.8, yM - 62, R + 46, yM + 62), 112) },
      { id: 'slide', role: 'ram', mesh: mergeMeshes([k.turn(x0, quad(0, holderTop, R + 22, top), 96), w.rod('y', holderTop - 46, holderTop, 60, { x: x0 })]) },
      { id: 'bolster', role: 'frame', mesh: mergeMeshes([k.turn(x0, quad(R + 0.8, yM + 62, R + 46, 284), 96), k.box(x0 - R - 80, 284, x0 + R + 80, 308, R + 70)]) },
    ],
    vectors: press > 0 && lift === 0 ? [-0.62, 0.62].map((u) => ({ from: w.at(x0 + u * R, holderTop - 14 - 7 * pY, 0), to: w.at(x0 + u * R, holderTop - 2, 0), kind: 'force' as const })) : [],
    labels: [
      label(k.at(x0 - R - 24, yM + 30, o.cutaway ? 0 : 60), 'Retaining collar'),
      ...(o.cutaway ? [label(k.at(x0 - 60, 262, 0), 'Engraved lower die'), label(k.at(x0 + 0.42 * R, yM, 0), lift > 0 ? 'Sharp relief on both faces' : press > 0 && fill > 0.03 ? 'Metal rises into the engraving' : 'Trapped blank, no flash')] : []),
      label(k.at(x0 + R * 0.7, (top + yM - 62) / 2 - (o.cutaway ? 6 : 0), o.cutaway ? 0 : R * 0.7), 'Engraved upper die'),
    ],
    viewDir: V(0.24, 0.46, 0.85),
  };
}

export function coggingBody(p: number): Body {
  const { xl, xr, xd, b, h0, spread, top, ya, yb, yTool, u, i, squeeze, xZoneR, virgin, xB, forgedLen, head } = coggingFrame(p);
  const k = kit3d(1, xd, yb, false);
  // the bar is square; where it was pressed it is wider (coefficient of spread)
  const wide = (h: number) => (h0 / 2) * Math.pow(h0 / h, spread);
  const c = 5;
  const bar = loopBody(top.map((q) => {
    const h = ya - q.y;
    const w = wide(2 * h);
    return [[-w + c, h], [w - c, h], [w, h - c], [w, -h + c], [w - c, -h], [-w + c, -h], [-w, -h + c], [-w, h - c]].map(([z, y]) => k.at(q.x, ya - y, z));
  }), true);
  const D = 62;
  const xe = xZoneR + virgin;
  const jaw = (s: 1 | -1) => mergeMeshes([
    slab(k, xe - 40, Math.min(ya + s * (h0 / 2), ya + s * (h0 / 2 + 11)), xe + 16, Math.max(ya + s * (h0 / 2), ya + s * (h0 / 2 + 11)), -22, 22),
    k.plate([P(xe + 16, ya + s * (h0 / 2)), P(xe + 16, ya + s * (h0 / 2 + 11)), P(xe + 64, ya + s * 24), P(xe + 64, ya + s * 12)], -18, 18),
  ]);
  return {
    name: 'cogging between flat dies',
    uncut: true,
    parts: [
      { id: 'bar', role: 'hot', mesh: bar },
      { id: 'die-top', role: 'tool', mesh: slab(k, xl, yTool - 52, xr, yTool, -D, D) },
      { id: 'die-bottom', role: 'tool', mesh: slab(k, xl, yb, xr, yb + 44, -D, D) },
      { id: 'ram', role: 'ram', mesh: mergeMeshes([slab(k, xl - 12, yTool - 84, xr + 12, yTool - 52, -D - 12, D + 12), k.rod('y', yTool - 176, yTool - 84, 24, { x: xd })]) },
      { id: 'anvil', role: 'die', mesh: slab(k, xl - 60, yb + 44, xr + 60, yb + 70, -D - 40, D + 40) },
      { id: 'tongs', role: 'ram', mesh: mergeMeshes([jaw(1), jaw(-1)]) },
      { id: 'manipulator', role: 'frame', mesh: k.rod('x', xe + 54, xe + 150, 24, { y: ya }) },
    ],
    vectors: [
      ...(squeeze > 0 && squeeze < 1 ? [{ from: k.at(xl - 34, yTool - 76, 0), to: k.at(xl - 34, yTool - 30, 0), kind: 'force' as const }, { from: k.at(xB - forgedLen - head - 8, ya, 0), to: k.at(xB - forgedLen - head - 46, ya, 0), kind: 'velocity' as const }] : []),
      ...(u < 0.22 && i > 0 ? [{ from: k.at(xZoneR + 130, ya, 74), to: k.at(xZoneR + 80, ya, 74), kind: 'velocity' as const }] : []),
    ],
    labels: [
      label(k.at(xd + b * 0.3, yb + 24, D), 'Flat die, narrow bite'),
      ...(i > 0 ? [label(k.at(xl - 26, ya + 6, wide(56)), 'Forged length: thinner, wider, longer')] : []),
      label(k.at(xe + 60, ya + 18, 18), 'Manipulator'),
    ],
    viewDir: V(-0.36, 0.4, 0.84),
  };
}

export function portholeBody(p: number, o: SolidOptions): Body {
  const { Rc, xF, xP, xW, xL, ro, rm, pi0, po0, push, xRam, front, outer, inner, map } = portholeFrame(p);
  const k = kit3d(1, 380, cy, o.cutaway);
  const w = kit3d(1, 380, cy, false);
  const half = (m: TriangleMesh) => (o.cutaway ? behind(k, m) : m);
  const Ro = Rc + 34;
  // ports and the legs of the bridge between them: angles at the outer and the inner side
  const sector = (a: number, wo: number, wi: number) => {
    const pts = [...linspace(-wo, wo, 13).map((f) => [po0, a + f]), ...linspace(wi, -wi, 9).map((f) => [pi0, a + f])];
    return loopBody([xF, xP].map((x) => pts.map(([r, f]) => { const q = onX(cy, x, r, f); return k.at(q.x, q.y, q.z); })), true);
  };
  const ports = [0, 1, 2, 3].map((i) => (i * TAU) / 4).filter((a) => !o.cutaway || Math.sin(a) < 0.5);
  const legs = ports.map((a) => a + TAU / 8).concat(o.cutaway ? [] : []).filter((a) => !o.cutaway || Math.sin(a) < -0.1);
  // streams on the section: dashes that travel with the material
  const marks: Instance[] = [];
  if (o.cutaway) for (const s of [-1, 1]) for (const f of [0.18, 0.5, 0.82]) {
    const y = (x: number) => { const [a, b] = [inner(x), outer(x)]; return cy + s * Math.sqrt(a * a + f * (b * b - a * a)); };
    for (let j = -2; j < 30; j++) {
      const q0 = j * 15 + push;
      const [a, b] = [map.x(q0), map.x(q0 + 4)];
      if (a <= xRam + 3 || b >= xL) continue;
      const [A, B] = [k.at(a, y(a), 0.2), k.at(b, y(b), 0.2)];
      const l = Math.hypot(B.x - A.x, B.y - A.y) || 1;
      marks.push({ at: V((A.x + B.x) / 2, (A.y + B.y) / 2, A.z), s: 0.95, l: l / 1.9, dir: V((B.x - A.x) / l, (B.y - A.y) / l, 0) });
    }
  }
  const seam = (a: number) => mergeMeshes([bladeX(w, cy, xL + 27, front, ro - 0.5, ro + 0.35, a, 1.5), bladeX(w, cy, xL + 4, front, rm - 0.35, rm + 0.5, a, 1.5)]);
  const nose = [P(xF - 12, 0), P(xP + 8, 0), P(xP + 8, rm), P(xP, pi0), P(xF, pi0)];
  return {
    name: 'hollow extrusion through a porthole die',
    parts: [
      { id: 'billet', role: 'hot', mesh: k.turnX(cy, [P(xRam, 0), P(xF - 12, 0), P(xF, pi0), P(xF, Rc), P(xRam, Rc)], 84) },
      { id: 'streams', role: 'hot', edges: false, mesh: mergeMeshes(ports.map((a) => half(sector(a, 0.6, 0.52)))) },
      { id: 'product', role: 'hot', mesh: k.turnX(cy, [P(xP, pi0), P(xP + 8, rm), P(front, rm), P(front, ro), P(xW, ro), P(xW - 8, 50), P(xP, 50)], 84) },
      ...(marks.length ? [many('stream-lines', 'tool', BALL, marks)] : []),
      ...(front > xL + 40 ? [{ id: 'seams', role: 'tool' as const, edges: false, mesh: mergeMeshes([1, 3, 5, 7].map((i) => (i * TAU) / 8).filter((a) => !o.cutaway || Math.sin(a) < 0).map(seam)) }] : []),
      { id: 'mandrel', role: 'mandrel', mesh: mergeMeshes([w.turnX(cy, nose, 64), w.turnX(cy, disc(xP + 8, xL + 2, rm), 64)]) },
      { id: 'bridge', role: 'tool', mesh: mergeMeshes([k.turnX(cy, disc(xF, xP, Ro, po0), 96), ...legs.map((a) => sector(a, TAU / 8 - 0.6, TAU / 8 - 0.52))]) },
      { id: 'die', role: 'tool', mesh: k.turnX(cy, [P(xP, 50), P(xW - 8, 50), P(xW, ro), P(xL, ro), P(xL + 26, ro + 10), P(xL + 26, Ro), P(xP, Ro)], 96) },
      { id: 'container', role: 'die', mesh: k.turnX(cy, disc(96, xF, Ro, Rc), 96) },
      { id: 'ram', role: 'ram', mesh: mergeMeshes([w.turnX(cy, disc(xRam - 14, xRam, Rc - 0.8), 72), w.turnX(cy, disc(xRam - 100, xRam - 14, Rc - 14), 60)]) },
      { id: 'runout', role: 'frame', mesh: mergeMeshes([540, 640, 740].flatMap((x) => [ringZ(w, P(x, cy + ro + 11), 0, 11, -42, 42, { seg: 32 }), slab(w, x - 5, cy + ro + 22, x + 5, cy + Ro, -42, -34), slab(w, x - 5, cy + ro + 22, x + 5, cy + Ro, 34, 42), slab(w, x - 5, cy + ro + 7, x + 5, cy + ro + 24, -48, -42.2), slab(w, x - 5, cy + ro + 7, x + 5, cy + ro + 24, 42.2, 48)]).concat([slab(w, 96, cy + Ro, 772, cy + Ro + 14, -Ro, 70)])) },
    ],
    vectors: [{ from: k.at(xRam - 152, cy, 0), to: k.at(xRam - 104, cy, 0), kind: 'force' }],
    labels: [
      ...(o.cutaway ? [
        label(k.at((xP + xW) / 2 - 2, cy + 40, 0), 'Weld chamber: streams rejoin under pressure'),
        label(k.at(xF + 30, cy, pi0), 'Mandrel carried by the bridge'),
        label(k.at((xF + xP) / 2, cy - 40, 0), 'Port: one of 4 streams'),
      ] : [label(k.at((xF + xP) / 2, cy + Ro * 0.5, Ro * 0.86), 'Bridge with 4 ports, inside'), label(k.at(200, cy + Ro * 0.5, Ro * 0.86), 'Container')]),
      ...(front > xL + 120 ? [label(onAt(k, front - 40, o.cutaway ? rm : ro, o.cutaway ? (7 * TAU) / 8 : TAU / 8), 'Weld seam')] : []),
    ],
    viewDir: V(0.32, 0.34, 0.88),
  };
}
const onAt = (k: Kit, x: number, r: number, a: number): Vec3 => { const q = onX(cy, x, r, a); return k.at(q.x, q.y, q.z); };

export function bundleDrawingBody(p: number, o: SolidOptions): Body {
  const { R0, R1, xa, xb, xLand, f, pts, map, feed, xT, xN, fil, rf, die } = bundleDrawingFrame(p);
  const k = kit3d(1, 380, cy, o.cutaway);
  const w = kit3d(1, 380, cy, false);
  const tail = xT - 120 + feed; // end of the bundle, left of the drawing
  const xs = [tail, ...pts.map((q) => q.x).filter((x) => x > tail), xLand, xN];
  // one wire in the middle, 6 and 12 round it; five of them lie in the section plane
  const wires = [0, 1, 2].flatMap((ring) => Array.from({ length: ring ? ring * 6 : 1 }, (_, i) => ({ u: ring * 0.36, a: (i * TAU) / (ring ? ring * 6 : 1) })));
  const wire = (q: { u: number; a: number }, at: readonly number[]) => loopBody(at.map((x) => {
    const c = onX(cy, x, q.u * R0 * f(x), q.a);
    const r = rf * R0 * f(x);
    return Array.from({ length: 16 }, (_, j) => k.at(x, c.y - r * Math.cos((j * TAU) / 16), c.z + r * Math.sin((j * TAU) / 16)));
  }));
  const inPlane = (q: { u: number; a: number }) => Math.abs(q.u * Math.sin(q.a)) < 1e-6;
  const stub = [tail - 14, tail + 3];
  const strands = wires.flatMap((q) => (!o.cutaway ? [wire(q, stub)] : inPlane(q) ? [behind(k, wire(q, [tail - 14, ...xs]), 0.35)] : Math.sin(q.a) < 0 ? [wire(q, stub)] : []));
  const meridian = (q: readonly Pt[]) => q.map((v) => P(v.x, cy - v.y));
  return {
    name: 'drawing a bundle of wires in a copper sheath',
    parts: [
      { id: 'sheath', role: 'copper', mesh: k.turnX(cy, [P(tail, 0), ...xs.map((x) => P(x, R0 * f(x))), P(xN, 0)], 84) },
      { id: 'wires', role: 'fresh', edges: false, mesh: mergeMeshes(strands) },
      ...flowRings(k, map, feed, 26, tail + 3, xN - 14, (x) => R0 * f(x)),
      { id: 'die', role: 'tool', mesh: k.turnX(cy, meridian(die), 96) },
      { id: 'holder', role: 'die', mesh: k.turnX(cy, disc(xa - 34, xLand + 22, 118, 92), 96) },
      { id: 'stand', role: 'frame', mesh: mergeMeshes([slab(w, xa - 34, cy + 100, xLand + 22, cy + 150, -70, o.cutaway ? -62 : 70), slab(w, xa - 20, cy + 116, xLand + 8, cy + 150, -62, o.cutaway ? 0 : 62), slab(w, xa - 70, cy + 150, xLand + 58, cy + 164, -96, o.cutaway ? 0 : 96)]) },
      { id: 'jaws', role: 'ram', mesh: mergeMeshes([slab(w, xN - 26, cy - R1 - 18, xN + 16, cy - R1 + 0.6, -26, 26), slab(w, xN - 26, cy + R1 - 0.6, xN + 16, cy + R1 + 18, -26, 26), slab(w, xN + 4, cy - R1 - 18, xN + 34, cy + R1 + 18, -34, 34)]) },
    ],
    vectors: [{ from: k.at(xN + 40, cy, 0), to: k.at(xN + 90, cy, 0), kind: 'force', label: 'F' }],
    labels: [
      label(k.at(Math.max(tail + 40, 180), cy + R0 * 0.9, o.cutaway ? 0 : R0 * 0.4), 'Soluble sheath / matrix (e.g. Cu)'),
      label(o.cutaway ? k.at(clamp(tail + 60, 60, 240), cy + fil[1] * R0, 0.4) : k.at(tail - 12, cy, 4), 'Filaments'),
      label(k.at((xa + xb) / 2, cy - 78, o.cutaway ? 0 : 30), 'Conical die'),
    ],
    viewDir: V(-0.4, 0.34, 0.85),
  };
}
