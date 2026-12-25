/** Geometry builders of the films: tubes with a profile along a path, flasks, prisms. All without texture coordinates. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { axis, E, FL, LB, PRINT, RISER, RUN, SPRUE, sprueR, type V3 } from './elbow';
import { levelAlong } from './elbowFlow';

export interface Frame { p: V3; t: V3; side: V3 }
/** A station of a profile: position along the path and radius. */
export type Station = readonly [s: number, r: number];

const UP: V3 = [0, 1, 0];

/**
 * Surface of revolution along a path. Walking the profile with growing s gives an outer surface, with falling s a bore.
 * Corners sharper than about 32° stay sharp, others are smooth.
 */
export function tube(profile: readonly Station[], frame: (s: number) => Frame, opts: { seg?: number; step?: number; from?: number; to?: number } = {}): THREE.BufferGeometry {
  const { seg = 72, step = 0.06, from = 0, to = Math.PI * 2 } = opts;
  const pts: Station[] = [profile[0]];
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = [profile[i - 1], profile[i]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue; // the same point twice
    const n = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / step));
    for (let k = 1; k <= n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  const nor = pts.slice(1).map((b, i) => {
    const [ds, dr] = [b[0] - pts[i][0], b[1] - pts[i][1]];
    const l = Math.hypot(ds, dr) || 1;
    return [-dr / l, ds / l] as const;
  });
  const smooth = (i: number, j: number) => {
    const [a, b] = [nor[i], nor[j]];
    if (!a || !b || a[0] * b[0] + a[1] * b[1] < 0.85) return a ?? b;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l] as const;
  };
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];
  const ring = ([s, r]: Station, [nt, nr]: readonly [number, number]) => {
    const { p, t, side } = frame(s);
    const up: V3 = [side[1] * t[2] - side[2] * t[1], side[2] * t[0] - side[0] * t[2], side[0] * t[1] - side[1] * t[0]];
    for (let j = 0; j <= seg; j++) {
      const phi = from + ((to - from) * j) / seg;
      const [c, n] = [Math.cos(phi), Math.sin(phi)];
      for (let k = 0; k < 3; k++) {
        const e = c * side[k] + n * up[k];
        pos.push(p[k] + r * e);
        norm.push(nt * t[k] + nr * e);
      }
    }
  };
  for (let i = 0; i < nor.length; i++) {
    const base = pos.length / 3;
    ring(pts[i], smooth(i, i - 1));
    ring(pts[i + 1], smooth(i, i + 1));
    for (let j = 0; j < seg; j++) {
      const [a, b] = [base + j, base + j + seg + 1];
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setIndex(idx);
  return g;
}

/** Vertical axis through (x, z). */
export const upright = (x = 0, z = 0) => (s: number): Frame => ({ p: [x, s, z], t: UP, side: [1, 0, 0] });

const arc = (n: number, fn: (a: number) => Station): Station[] => Array.from({ length: n + 1 }, (_, i) => fn((i / n) * (Math.PI / 2)));
const filA = arc(8, (a) => [FL.a0 + E.fil * (1 - Math.cos(a)), E.ro + E.fil * (1 - Math.sin(a))]);
const filB = arc(8, (a) => [FL.b0 - E.fil * (1 - Math.sin(a)), E.ro + E.fil * (1 - Math.cos(a))]);

/** Outer shape of the casting; `edge` = chamfer of the flange rims. */
const outerProfile = (r0: number, edge = 0): Station[] => [
  [FL.a1, r0], [FL.a1, FL.r - edge], ...(edge ? [[FL.a1 + edge, FL.r] as const, [FL.a0 - edge, FL.r] as const] : [[FL.a0, FL.r] as const]),
  ...(edge ? [[FL.a0, FL.r - edge] as const] : []), ...filA, ...filB,
  ...(edge ? [[FL.b0, FL.r - edge] as const, [FL.b0 + edge, FL.r] as const, [FL.b1 - edge, FL.r] as const] : [[FL.b0, FL.r] as const, [FL.b1, FL.r] as const]),
  [FL.b1, edge ? FL.r - edge : FL.r], [FL.b1, r0],
];
/** Casting with its bore. */
export const castingGeo = (edge = 0) => tube([...outerProfile(E.rc, edge), [FL.a1, E.rc]], axis, { seg: 96 });
/** Outer shape alone: walls of the cavity. */
export const outerGeo = () => tube(outerProfile(0.001), axis, { seg: 96 });
/** Core with its prints; slightly rounded ends. */
export const coreGeo = (r: number = E.rc) => tube([[PRINT.a, 0], [PRINT.a, r - 0.02], [PRINT.a + 0.02, r], [PRINT.b - 0.02, r], [PRINT.b, r - 0.02], [PRINT.b, 0]], axis, { seg: 64 });

/** Half of the pattern with its core prints: `sign` −1 for the drag, +1 for the cope; flat on the parting plane. */
export function patternGeo(sign: 1 | -1): THREE.BufferGeometry {
  const o = sign > 0 ? { from: 0, to: Math.PI } : { from: Math.PI, to: Math.PI * 2 };
  return tube(outerProfile(0.001, 0.015), axis, { seg: 56, ...o });
}
export const printGeo = (sign: 1 | -1) => {
  const o = sign > 0 ? { from: 0, to: Math.PI } : { from: Math.PI, to: Math.PI * 2 };
  return merge([
    tube([[PRINT.a, 0], [PRINT.a, E.rc - 0.02], [PRINT.a + 0.02, E.rc], [FL.a1, E.rc]], axis, { seg: 40, ...o }),
    tube([[FL.b1, E.rc], [PRINT.b - 0.02, E.rc], [PRINT.b, E.rc - 0.02], [PRINT.b, 0]], axis, { seg: 40, ...o }),
  ]);
};

/** Sprue with its pouring cup, open or closed at the top. */
export const sprueGeo = (top: number, closed: boolean) =>
  tube([[0, SPRUE.r0], [SPRUE.yCup, sprueR(SPRUE.yCup)], [top, sprueR(top)], ...(closed ? [[top, 0] as const] : [])], upright(SPRUE.x, SPRUE.z), { seg: 56, step: 0.1 });
export const wellGeo = () => tube([[-SPRUE.well, 0], [-SPRUE.well, SPRUE.rWell], [0, SPRUE.rWell], [0, 0]], upright(SPRUE.x, SPRUE.z), { seg: 56 });
export const riserGeo = (q: { x: number; z: number }, from: number, top: number, closed: boolean) => {
  const r = (y: number) => RISER.rn + (RISER.r - RISER.rn) * Math.min(1, Math.max(0, (y - RISER.y1) / (RISER.y2 - RISER.y1)));
  const st: Station[] = [[from, 0], [from, r(from)], ...[RISER.y1, RISER.y2].filter((y) => y > from && y < top).map((y): Station => [y, r(y)]), [top, r(top)]];
  return tube(closed ? [...st, [top, 0]] : st, upright(q.x, q.z), { seg: 56, step: 0.2 });
};
/** Runner as a round bar with ball ends (only its lower half lies in the drag). */
export function runnerGeo(): THREE.BufferGeometry {
  const [dx, dz] = [RUN.x1 - RUN.x0, RUN.z1 - RUN.z0];
  const L = Math.hypot(dx, dz);
  const t: V3 = [dx / L, 0, dz / L];
  const side: V3 = [-t[2], 0, t[0]];
  const ball = (s0: number, sign: number) => Array.from({ length: 9 }, (_, i): Station => {
    const a = ((sign > 0 ? 8 - i : i) / 8) * (Math.PI / 2);
    return [s0 + sign * RUN.r * Math.sin(a), RUN.r * Math.cos(a)];
  });
  return tube([...ball(0, -1).reverse(), ...ball(L, 1).reverse()], (s) => ({ p: [RUN.x0 + t[0] * s, 0, RUN.z0 + t[2] * s], t, side }), { seg: 40, step: 0.12 });
}

// ───────────────────────────── plain shapes ─────────────────────────────

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const plain = list.map((g) => {
    const q = g.index ? g : g.clone();
    if (!q.index) q.setIndex(Array.from({ length: q.getAttribute('position').count }, (_, i) => i));
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    q.clearGroups();
    return q;
  });
  return mergeGeometries(plain, false);
}
export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0, r = 0.02): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).translate(x, y, z);
export const cyl = (r: number, h: number, x = 0, y = 0, z = 0, turn: 'x' | 'y' | 'z' = 'y', seg = 32, r2 = r): THREE.BufferGeometry => {
  const g = new THREE.CylinderGeometry(r2, r, h, seg);
  if (turn === 'x') g.rotateZ(Math.PI / 2);
  if (turn === 'z') g.rotateX(Math.PI / 2);
  return g.translate(x, y, z);
};

/** Rectangular ring (flask wall or flange) from y0 to y1 around the inner half sizes. */
export function rect(hx: number, hz: number, wall: number, y0: number, y1: number, round = 0.12): THREE.BufferGeometry {
  const shape = (x: number, z: number, r: number, path: THREE.Path) => {
    path.moveTo(-x + r, -z);
    path.lineTo(x - r, -z); path.absarc(x - r, -z + r, r, -Math.PI / 2, 0, false);
    path.lineTo(x, z - r); path.absarc(x - r, z - r, r, 0, Math.PI / 2, false);
    path.lineTo(-x + r, z); path.absarc(-x + r, z - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(-x, -z + r); path.absarc(-x + r, -z + r, r, Math.PI, Math.PI * 1.5, false);
    return path;
  };
  const s = shape(hx + wall, hz + wall, round, new THREE.Shape()) as THREE.Shape;
  s.holes.push(shape(hx, hz, 0.01, new THREE.Path()));
  const b = Math.min(0.018, (y1 - y0) / 4);
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0 - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 6 });
  return g.rotateX(-Math.PI / 2).translate(0, y0 + b, 0);
}
/** Flat rectangle, normal along ±x, ±y or ±z. */
export function flat(w: number, h: number, dir: V3, at: V3, seg = 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, seg, seg);
  if (dir[1]) g.rotateX(-dir[1] * (Math.PI / 2));
  if (dir[0]) g.rotateY(dir[0] * (Math.PI / 2));
  if (dir[2] < 0) g.rotateY(Math.PI);
  return g.translate(at[0], at[1], at[2]);
}

/** One half of a moulding flask: steel frame with lips, ribs, trunnions and lugs for the closing pins. */
export function flaskGeo(y0: number, y1: number, hx: number, hz: number): THREE.BufferGeometry {
  const w = 0.09;
  const parts = [rect(hx, hz, w, y0, y1), rect(hx, hz, 0.24, y0, y0 + 0.1, 0.1), rect(hx, hz, 0.24, y1 - 0.1, y1, 0.1)];
  const ym = (y0 + y1) / 2;
  const h = y1 - y0 - 0.2;
  for (const s of [-1, 1]) {
    for (const x of [-1.5, -0.75, 0, 0.75, 1.5]) parts.push(box(0.07, h, 0.13, (x * hx) / 2.3, ym, s * (hz + w + 0.055), 0.015));
    for (const z of [-1.05, 1.05]) parts.push(box(0.13, h, 0.07, s * (hx + w + 0.055), ym, (z * hz) / 1.9, 0.015));
    parts.push(cyl(0.26, 0.05, s * (hx + w + 0.03), ym, 0, 'x', 32), cyl(0.12, 0.42, s * (hx + w + 0.2), ym, 0, 'x', 28), cyl(0.18, 0.05, s * (hx + w + 0.4), ym, 0, 'x', 28));
  }
  return merge(parts);
}
export const LUG_X = 2.68;
/** Lugs beside the parting plane that take the closing pins. */
export function lugGeo(y0: number, y1: number): THREE.BufferGeometry {
  return merge([-1, 1].flatMap((s) => [box(0.34, y1 - y0, 0.36, s * LUG_X, (y0 + y1) / 2, 1.5, 0.03), box(0.34, y1 - y0, 0.36, s * LUG_X, (y0 + y1) / 2, -1.5, 0.03)]));
}
/** Elliptic open ring or arc as a bent bar. */
export function bar(points: V3[], r: number, seg = 48): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
  return new THREE.TubeGeometry(c, seg, r, 14, false);
}
export { LB };

/** Surface of the running metal: a strip along the pipe axis, wide enough for flanges and risers, set to a row of levels. */
export function levelStrip(): { geo: THREE.BufferGeometry; set: (row: Float32Array, t: number) => void } {
  const [n, m] = [180, 14];
  const [s0, s1, w] = [FL.a1 - 0.2, FL.b1 + 0.2, FL.r + 0.02];
  const at = Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return { s, ...axis(s) }; });
  const pos = new Float32Array((n + 1) * (m + 1) * 3);
  const nor = new Float32Array(pos.length);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j;
    idx.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 3);
  const set = (row: Float32Array, t: number) => {
    const y = at.map((q) => levelAlong(row, q.s));
    at.forEach((q, i) => {
      const slope = (y[Math.min(n, i + 1)] - y[Math.max(0, i - 1)]) / (at[Math.min(n, i + 1)].s - at[Math.max(0, i - 1)].s);
      for (let j = 0; j <= m; j++) {
        const d = w * ((2 * j) / m - 1);
        const k = (i * (m + 1) + j) * 3;
        // small ripple across the stream, only in the shading
        const r = 0.12 * Math.sin(d * 21 + q.s * 9 - t * 11) + 0.1 * Math.sin(q.s * 27 - d * 13 + t * 9);
        pos[k] = q.p[0] + q.side[0] * d;
        pos[k + 1] = y[i];
        pos[k + 2] = q.p[2] + q.side[2] * d;
        const [u, v] = [-slope + 0.5 * r, r];
        const l = Math.hypot(u, v, 1);
        nor[k] = (q.t[0] * u + q.side[0] * v) / l;
        nor[k + 1] = 1 / l;
        nor[k + 2] = (q.t[2] * u + q.side[2] * v) / l;
      }
    });
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('normal').needsUpdate = true;
  };
  return { geo, set };
}
