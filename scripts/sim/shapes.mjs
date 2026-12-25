/** Tools and billets of the calculated forgings and extrusions (px of the drawing, y down). */
export const lerp = (a, b, t) => a + (b - a) * t;
export const ramp = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));
export const smooth = (u) => u * u * (3 - 2 * u);

/** Outline with rounded corners: points [x, y, r]. */
export function fillet(pts, n = 8) {
  return pts.flatMap(([x, y, r = 0], i) => {
    if (!r) return [[x, y]];
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const u = [a[0] - x, a[1] - y];
    const v = [b[0] - x, b[1] - y];
    const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
    const cos = (u[0] * v[0] + u[1] * v[1]) / lu / lv;
    const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
    const t = Math.min(r / Math.tan(half), lu * 0.49, lv * 0.49);
    const R = t * Math.tan(half);
    const p = [x + (u[0] / lu) * t, y + (u[1] / lu) * t];
    const q = [x + (v[0] / lv) * t, y + (v[1] / lv) * t];
    const m = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv];
    const lm = Math.hypot(...m);
    const c = [x + (m[0] / lm) * Math.hypot(t, R), y + (m[1] / lm) * Math.hypot(t, R)];
    const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]);
    let a1 = Math.atan2(q[1] - c[1], q[0] - c[0]);
    if (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
    if (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
    return Array.from({ length: n + 1 }, (_, k) => [c[0] + R * Math.cos(lerp(a0, a1, k / n)), c[1] + R * Math.sin(lerp(a0, a1, k / n))]);
  });
}
/** Points along a polyline at the distance s (closed or open). */
export function resample(pts, s, closed = true) {
  const q = closed ? [...pts, pts[0]] : pts;
  const out = [];
  let rest = 0;
  for (let i = 0; i < q.length - 1; i++) {
    const L = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]);
    let d = rest;
    while (d < L) { out.push([lerp(q[i][0], q[i + 1][0], d / L), lerp(q[i][1], q[i + 1][1], d / L)]); d += s; }
    rest = d - L;
  }
  if (!closed) out.push(q[q.length - 1]);
  return out;
}
/** Fibre lines of a billet given by its half height h(x): k = −1..1 across, x from a to b. */
export const fibres = (h, a, b, y, ks, n) => ks.map((k) => Array.from({ length: n + 1 }, (_, i) => { const x = lerp(a, b, i / n); return [x, y + k * h(x)]; }));
