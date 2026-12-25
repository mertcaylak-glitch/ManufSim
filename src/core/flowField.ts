/**
 * Kinematically admissible flow through a conical die (Avitzur's spherical velocity field):
 * inside the zone every particle moves on a ray towards the cone apex with v_r ∝ cos θ / r².
 * It gives the distortion of transverse material lines in rod extrusion and wire drawing.
 */
import type { Pt } from './geometry2d';

export interface ConeFlow {
  /** Entry and exit radius and the half-angle actually used (rad). */
  R0: number;
  Rf: number;
  alpha: number;
  /**
   * Position of a particle of the streamline s = y₀/R₀ (−1 … 1) whose undisturbed upstream position would be X
   * (X = start + travel at the entry speed). Coordinates: x along the axis, y measured from the axis.
   */
  at(s: number, X: number): Pt;
  /** Transverse material line as a polyline, axis at y = yc. */
  line(X: number, yc: number, n?: number): Pt[];
}

export function coneFlow(xExit: number, R0: number, Rf: number, taper: number): ConeFlow {
  const alpha = Math.atan2(R0 - Rf, Math.max(1e-6, taper));
  const r0 = R0 / Math.sin(alpha);
  const rf = Rf / Math.sin(alpha);
  const apex = xExit + rf * Math.cos(alpha);
  const at = (s: number, X: number): Pt => {
    const sin = s * Math.sin(alpha);
    const c = Math.sqrt(1 - sin * sin);
    const xIn = apex - r0 * c;
    if (X <= xIn) return { x: X, y: s * R0 };
    const u = X - xIn; // entry-speed travel since the particle reached the zone
    const uExit = (r0 ** 3 - rf ** 3) / (3 * r0 * r0 * c);
    if (u < uExit) {
      const r = Math.cbrt(r0 ** 3 - 3 * r0 * r0 * c * u);
      return { x: apex - r * c, y: r * sin };
    }
    return { x: apex - rf * c + (r0 / rf) ** 2 * (u - uExit), y: s * Rf };
  };
  return {
    R0,
    Rf,
    alpha,
    at,
    line: (X, yc, n = 18) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const q = at(-1 + (2 * i) / n, X);
        return { x: q.x, y: yc + q.y };
      }),
  };
}
