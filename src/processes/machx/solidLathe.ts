/** Lathe operations of the gallery in 3D: contour turning, form tool, face grooving and knurling (px of the drawings). */
import { arcPts } from '../../core/geometry2d';
import { kit3d } from '../../core/kit3d';
import { curl, lathe, loopBody, prismX } from '../../core/machine3d';
import { DEG, linspace } from '../../core/numeric';
import { V, disc, label, slab, type Body } from '../../core/pieces3d';
import { mergeMeshes, type SolidOptions, type SolidPart } from '../../core/solid3d';
import { P, TAU, mod } from '../../core/tech';
import { FORM, PROF, cy, faceGroovingFrame, formDepth, formToolFrame, knurlingFrame, profileR, profilingFrame, tri } from './frames';

const FACE = 98; // chuck face on the sheet
const VIEW = V(0.26, 0.5, 0.82);

export function profilingBody(p: number): Body {
  const { xa, xb, R0 } = PROF;
  const { xT, turns, cutXs } = profilingFrame(p);
  const L = lathe(1, FACE, turns);
  const r = profileR(xT);
  const t = (a: number, b: number) => P(xT + a, r + b);
  // the tool climbs or dives with the slope of the contour (it feeds towards the chuck)
  const slope = profileR(xT - 2) - profileR(xT + 2);
  const live = p > 0.01 && p < 0.99;
  return {
    name: 'contour turning on a CNC lathe',
    uncut: true,
    parts: [
      ...L.chuck(R0, 88),
      { id: 'bar', role: 'work', mesh: mergeMeshes([L.cyl(FACE, Math.max(xT, xa), R0), L.cyl(xb, xb + 40, 50)]) },
      ...(xb - xT > 0.2 ? [{ id: 'contour', role: 'fresh' as const, edges: false, mesh: L.rev([P(xT, 0), ...cutXs.map((x) => P(x, profileR(x))), P(xb, 0)]) }] : []),
      ...L.chalk('mark', FACE + 20, xT, R0),
      L.centre(xb + 40, 16),
      { id: 'insert', role: 'insert', mesh: L.plan([t(0, 0), t(1.2, 25), t(13, 25)], -6, 0) },
      { id: 'holder', role: 'ram', mesh: mergeMeshes([L.plan([t(1.6, 13), t(8, 13), t(26, 34), t(26, 110), t(1.6, 110)], -26, -6), L.plan([t(1.4, 24), t(14, 24), t(26, 36), t(26, 110), t(1.4, 110)], -6, 3)]) },
      ...(live ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xT + 4, 1, r + 3), V(0.75, 0.8, 0.6), turns, { len: 54, r: 5.5, w: 2.4 }) }] : []),
    ],
    vectors: [
      { from: L.at(xT - 6, 0, r + 78), to: L.at(xT - 46, 0, r + 78), kind: 'velocity', label: 'z feed' },
      ...(Math.abs(slope) > 0.12 && live ? [{ from: L.at(xT + 40, 0, r + (slope > 0 ? 44 : 78)), to: L.at(xT + 40, 0, r + (slope > 0 ? 78 : 44)), kind: 'velocity' as const, label: 'x feed' }] : []),
    ],
    labels: [
      ...(p > 0.2 ? [label(L.at(xb - 34, profileR(xb - 34) * 0.7, profileR(xb - 34) * 0.7), 'Programmed contour x(z)')] : []),
      label(L.at(FACE - 24, 60, 60), 'Three-jaw chuck'),
      label(L.at(xb + 74, 10, 10), 'Tailstock centre'),
    ],
    viewDir: VIEW,
  };
}

export function formToolBody(p: number): Body {
  const { xa, w, R0, depth } = FORM;
  const { plunge, turns, R, xs, yT, tool } = formToolFrame(p);
  const L = lathe(1, FACE, turns);
  const z = yT - cy; // front of the tool from the axis
  const live = plunge > 0.6 && plunge < depth;
  const chip = (x: number, i: number) => curl(L.at(x, 2, R(x) + 3), V(0.15 * (i - 1), 1, 0.7), turns + i * 0.37, { len: 50, r: 6, w: 3.4 });
  return {
    name: 'plunge cut with a form tool',
    uncut: true,
    parts: [
      ...L.chuck(R0, 88),
      { id: 'bar', role: 'work', mesh: mergeMeshes([L.cyl(FACE, xa, R0), L.cyl(xa + w, 520, R0)]) },
      { id: 'profile', role: plunge > 0.05 ? 'fresh' : 'work', edges: false, mesh: L.rev([P(xa, 0), ...xs.map((x) => P(x, R(x))), P(xa + w, 0)]) },
      ...L.chalk('mark', FACE + 20, xa, R0),
      ...L.chalk('mark-end', xa + w, 520, R0),
      L.centre(520, 16),
      { id: 'form-tool', role: 'insert', mesh: L.plan(tool.map((q) => P(q.x, q.y - cy)), -13, 0) },
      { id: 'holder', role: 'ram', mesh: mergeMeshes([L.plan([P(xa + 10, z + depth + 14), P(xa + w - 10, z + depth + 14), P(xa + w - 10, z + 116), P(xa + 10, z + 116)], -40, -13), L.plan([P(xa + 10, z + depth + 30.2), P(xa + w - 10, z + depth + 30.2), P(xa + w - 10, z + 116), P(xa + 10, z + 116)], -13, 6)]) },
      ...(live ? [{ id: 'chips', role: 'chip' as const, edges: false, mesh: mergeMeshes([0.2, 0.42, 0.72].map((u) => xa + w * u).filter((x) => R0 - R(x) > 0.4).map(chip)) }] : []),
    ],
    vectors: [{ from: L.at(xa - 20, 0, z + 96), to: L.at(xa - 20, 0, z + 58), kind: 'velocity', label: 'radial plunge' }],
    labels: [
      label(L.at(xa + w * 0.72, 0, z + depth + 12 - formDepth(xa + w * 0.72) * 0.5), 'Form tool: the edge is the negative of the part'),
      ...(plunge > 12 ? [label(L.at(xa + w * 0.4, R(xa + w * 0.4), 0), 'Formed profile')] : []),
      label(L.at(FACE - 24, 60, 60), 'Three-jaw chuck'),
    ],
    viewDir: VIEW,
  };
}

export function faceGroovingBody(p: number, o: SolidOptions): Body {
  const { R0, xF, r1, r2, z, turns, xT } = faceGroovingFrame(p);
  const L = lathe(1, FACE, turns);
  const k = kit3d(1, FACE, cy, o.cutaway);
  const w = kit3d(1, FACE, cy, false);
  const e = 0.8; // the machined skin
  const open = z > 1.2;
  const bar = open
    ? [P(FACE, 0), P(FACE, R0), P(xF, R0), P(xF, r2 + e), P(xF - z - e, r2 + e), P(xF - z - e, r1 - e), P(xF, r1 - e), P(xF, 0)]
    : disc(FACE, xF, R0);
  const skin = open ? [P(xF, r2), P(xF, r2 + e), P(xF - z - e, r2 + e), P(xF - z - e, r1 - e), P(xF, r1 - e), P(xF, r1), P(xF - z, r1), P(xF - z, r2)] : [];
  // blade: slice of a tube, so that its lower side clears the outer wall of the groove; cutting edge at the top of the work
  const arc = (r: number, a0: number, a1: number) => arcPts(0, cy, r, a0 - Math.PI / 2, a1 - Math.PI / 2, 10).map((q) => ({ z: q.x, y: q.y }));
  const blade = [...arc(r2 - 1.2, 0, 0.42), ...arc(r1 + 1.2, 0.42 * 1.4, 0)];
  const live = p > 0.02 && p < 0.86;
  return {
    name: 'grooving the end face',
    parts: [
      ...L.chuck(R0, 92),
      { id: 'bar', role: 'work', mesh: k.turnX(cy, bar, 84) },
      ...(open ? [{ id: 'groove', role: 'fresh' as const, mesh: k.turnX(cy, skin, 84) }] : []),
      ...(o.cutaway ? [] : L.chalk('mark', FACE + 20, xF, R0)),
      // mark on the end face: shows the rotation from the front
      ...(o.cutaway ? [] : [{ id: 'face-mark', role: 'tool' as const, edges: false, mesh: L.spin(prismX(w, [{ z: -1.4, y: cy - 24 }, { z: 1.4, y: cy - 24 }, { z: 1.4, y: cy - 6 }, { z: -1.4, y: cy - 6 }], xF, xF + 0.5)) }]),
      { id: 'blade', role: 'insert', mesh: prismX(w, blade, xT, xT + 82) },
      { id: 'holder', role: 'ram', mesh: mergeMeshes([slab(w, xT + 78, cy - r2 - 14, xT + 150, cy - r1 + 16, -8, 44), slab(w, xT + 104, cy - r2 - 14, xT + 150, cy + 30, 6, 44)]) },
      ...(live ? [{ id: 'chip', role: 'chip' as const, edges: false, mesh: curl(L.at(xT + 1, (r1 + r2) / 2, -2), V(1, 0.05, -0.12), turns, { len: Math.max(26, z + 30), r: 5.6, w: 2.2 }) }] : []),
    ],
    vectors: [{ from: L.at(xT + 176, 8, 24), to: L.at(xT + 134 + 20, 8, 24), kind: 'velocity', label: 'axial feed' }],
    labels: [
      label(L.at(xT + 56, r2 - 6, 4), 'Curved grooving blade'),
      ...(z > 14 ? [label(L.at(xF - z / 2, -r2, o.cutaway ? 0 : -4), 'groove depth', 'dim')] : []),
      label(L.at(FACE - 24, 64, 60), 'Three-jaw chuck'),
    ],
    viewDir: V(0.5, 0.42, 0.76),
  };
}

export function knurlingBody(p: number): Body {
  const { R, rk, xb, xT, press, turns, n } = knurlingFrame(p);
  const L = lathe(1, FACE, turns);
  const w = kit3d(1, FACE, cy, false);
  // two sets of 30° helices of opposite hand press grooves into the bar; the metal between them rises to pyramids
  const lead = (TAU * R) / n / Math.tan(30 * DEG); // distance along the bar from groove to groove
  const h = 2.6;
  const per = 4;
  const cols = n * per;
  const len = xb - xT;
  const rAt = (x: number, j: number) => {
    const [a, b] = [j / per + (xb - x) / lead, j / per - (xb - x) / lead];
    return R - 1.2 + h * Math.min(tri(a + 0.5), tri(b + 0.5));
  };
  const grid = len > 0.5 ? [...Array.from({ length: Math.ceil(len / (lead / per)) }, (_, i) => xb - (i * lead) / per), xT] : [];
  const knurl = grid.map((x, i) => Array.from({ length: cols }, (_, j) => { const a = (TAU * (j + (i % 2 ? 0 : 0))) / cols + TAU * turns; const r = rAt(x, j); return L.at(x, r * Math.cos(a), r * Math.sin(a)); }));
  const nk = 20;
  const wheel = (s: 1 | -1) => {
    const c = s * (R + rk - 1.2 * press);
    const roll = mod((-turns * R) / rk, 1) * TAU;
    const rows = linspace(xT - 11, xT + 11, 9).map((x) => Array.from({ length: nk * 4 }, (_, j) => {
      const a = (TAU * j) / (nk * 4) + roll + (s * (x - xT) * Math.tan(30 * DEG)) / rk;
      const r = rk - 2.2 * (j % 4 === 0 ? 0 : j % 4 === 2 ? 1 : 0.5) - (Math.abs(x - xT) > 9 ? 0.8 : 0);
      return L.at(x, c + r * Math.cos(a), r * Math.sin(a));
    }));
    return loopBody(rows, true);
  };
  const pin = R + rk;
  const arm = (s: 1 | -1) => slab(w, xT + 14, cy - s * pin - 11, xT + 25, cy - s * pin + 11, -12, R + 40);
  const parts: SolidPart[] = [
    ...L.chuck(R, 84),
    { id: 'bar', role: 'work', mesh: mergeMeshes([L.cyl(FACE, xT, R), L.cyl(xb, 498, R)]) },
    ...(knurl.length > 1 ? [{ id: 'knurl', role: 'fresh' as const, edges: false, mesh: loopBody(knurl, true) }] : []),
    ...L.chalk('mark', FACE + 20, xT, R),
    ...L.chalk('mark-end', xb, 498, R),
    L.centre(498, 15),
    { id: 'wheels', role: 'tool', edges: false, mesh: mergeMeshes([wheel(1), wheel(-1)]) },
    { id: 'pins', role: 'ram', mesh: mergeMeshes([1, -1].map((s) => w.rod('x', xT - 15, xT + 27, 3.6, { y: cy - s * pin, z: 0 }))) },
    { id: 'fork', role: 'die', mesh: mergeMeshes([arm(1), arm(-1), slab(w, xT + 14, cy - pin - 11, xT + 25, cy + pin + 11, R + 20, R + 40), slab(w, xT + 6, cy - 16, xT + 40, cy + 16, R + 40, R + 116)]) },
  ];
  return {
    name: 'diamond knurling with two wheels',
    uncut: true,
    parts,
    vectors: [
      { from: L.at(xT, pin + rk + 34, 0), to: L.at(xT, pin + rk + 6, 0), kind: 'force' },
      { from: L.at(xT, -(pin + rk + 34), 0), to: L.at(xT, -(pin + rk + 6), 0), kind: 'force' },
      { from: L.at(xT - 2, 0, R + 86), to: L.at(xT - 40, 0, R + 86), kind: 'velocity' },
    ],
    labels: [
      label(L.at(xT - 6, pin + rk * 0.6, rk * 0.7), 'Knurl wheels'),
      ...(len > 50 ? [label(L.at(xb - 18, R * 0.75, R * 0.68), 'Raised diamonds, no chip')] : []),
      label(L.at(FACE - 24, 60, 56), 'Three-jaw chuck'),
      label(L.at(xT + 24, -8, R + 100), 'Fork holder'),
    ],
    viewDir: VIEW,
  };
}
