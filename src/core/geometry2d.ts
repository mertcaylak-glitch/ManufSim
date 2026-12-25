/** Small 2-D geometry helpers shared by the SVG views and their invariant tests. */

export interface Pt {
  x: number;
  y: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** SVG path data through the points (closed with Z when `closed`). */
export function pathD(pts: readonly Pt[], closed = true): string {
  if (pts.length === 0) return '';
  const body = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${r2(p.x)},${r2(p.y)}`).join(' ');
  return closed ? `${body} Z` : body;
}

/** SVG polygon `points` attribute. */
export function polyPoints(pts: readonly Pt[]): string {
  return pts.map((p) => `${r2(p.x)},${r2(p.y)}`).join(' ');
}

/** Signed shoelace area (positive for counter-clockwise in a y-up frame). */
export function signedArea(pts: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return 0.5 * s;
}

export const polygonArea = (pts: readonly Pt[]) => Math.abs(signedArea(pts));

/**
 * Volume of the solid swept by revolving a polygon (half-section, on one side of the axis)
 * about a vertical axis x = axisX (Pappus: V = 2π·A·d̄).
 */
export function revolvedVolume(pts: readonly Pt[], axisX: number): number {
  // ∮ π (x−a)² dy  (exact for polygons) — sign handled by abs
  let v = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const u0 = p.x - axisX;
    const u1 = q.x - axisX;
    v += (Math.PI / 3) * (u0 * u0 + u0 * u1 + u1 * u1) * (q.y - p.y);
  }
  return Math.abs(v);
}

/** Same, about a horizontal axis y = axisY. */
export function revolvedVolumeY(pts: readonly Pt[], axisY: number): number {
  return revolvedVolume(
    pts.map((p) => ({ x: p.y, y: p.x })),
    axisY,
  );
}

export function polylineLength(pts: readonly Pt[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return s;
}

/** n+1 samples of the quadratic Bézier P0–P1–P2. */
export function sampleQuad(P0: Pt, P1: Pt, P2: Pt, n = 16): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = (1 - t) * (1 - t);
    const b = 2 * t * (1 - t);
    const c = t * t;
    out.push({ x: a * P0.x + b * P1.x + c * P2.x, y: a * P0.y + b * P1.y + c * P2.y });
  }
  return out;
}

/** Points of a circular arc (angles in radians, SVG y-down convention: y = cy + r·sin θ). */
export function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n = 16): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}

/** Largest |distance − r| of the points from a circle (0 = all points on the circle). */
export function gapToCircle(c: Pt, r: number, pts: readonly Pt[]): number {
  let g = 0;
  for (const p of pts) g = Math.max(g, Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - r));
  return g;
}

/** Part of a polygon where side(q) ≥ 0, for a side function that is linear in x and y. */
export function clipHalf(pts: readonly Pt[], side: (q: Pt) => number): Pt[] {
  const out: Pt[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const [u, v] = [side(a), side(b)];
    if (u >= 0) out.push(a);
    if (u >= 0 !== v >= 0) out.push({ x: a.x + ((b.x - a.x) * u) / (u - v), y: a.y + ((b.y - a.y) * u) / (u - v) });
  });
  return out;
}

/** Part of a polygon with y ≥ level (below a horizontal line on screen). Sutherland–Hodgman. */
export function clipBelow(pts: readonly Pt[], level: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ia = a.y >= level;
    const ib = b.y >= level;
    if (ia) out.push(a);
    if (ia !== ib) {
      const t = (level - a.y) / (b.y - a.y);
      out.push({ x: a.x + (b.x - a.x) * t, y: level });
    }
  }
  return out;
}

/** Liquid of the given area at rest in a container outline: its polygon and surface level. */
export function settle(container: readonly Pt[], area: number): { pts: Pt[]; level: number } {
  const ys = container.map((p) => p.y);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  for (let i = 0; i < 32; i++) {
    const m = (lo + hi) / 2;
    if (polygonArea(clipBelow(container, m)) > area) lo = m;
    else hi = m;
  }
  const level = (lo + hi) / 2;
  return { pts: clipBelow(container, level), level };
}

/** Open polyline offset by d to its left (mitred; SVG y-down: left of +x is up). */
export function offsetPath(pts: readonly Pt[], d: number): Pt[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const n = (u: Pt, v: Pt) => {
      const L = Math.hypot(v.x - u.x, v.y - u.y) || 1;
      return { x: (v.y - u.y) / L, y: -(v.x - u.x) / L };
    };
    const n1 = i > 0 ? n(a, p) : n(p, b);
    const n2 = i < pts.length - 1 ? n(p, b) : n1;
    const k = 1 + n1.x * n2.x + n1.y * n2.y;
    const s = k > 0.2 ? d / k : d;
    return { x: p.x + (n1.x + n2.x) * s, y: p.y + (n1.y + n2.y) * s };
  });
}
