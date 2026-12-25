/**
 * The part of the film: a flanged pipe elbow, lying with its pipe axis in the parting plane y = 0.
 * Everything the mould consists of follows from a few depth functions (positive inside, in dm). The shaders use the same
 * functions, so that sand, pattern, core, melt and sections always fit together to the pixel. No three.js here.
 */
import { clamp } from '../core/numeric';

export type V3 = readonly [number, number, number];

/** Pipe: bend centre, bend radius, outer radius, core radius, fillet at the flanges. */
export const E = { cx: -0.55, cz: -0.45, Rb: 1.15, ro: 0.42, rc: 0.27, fil: 0.1 } as const;
export const XA = E.cx + E.Rb; // axis of the end that points to −z
export const ZB = E.cz + E.Rb; // axis of the end that points to −x
/** Length of the bend; the path coordinate s is 0 where the bend starts at end A and LB where it ends at end B. */
export const LB = (E.Rb * Math.PI) / 2;
/** Flanges: radius; inner and outer face on the path. */
export const FL = { r: 0.68, a0: -0.17, a1: -0.39, b0: LB + 0.17, b1: LB + 0.39 } as const;
/** Ends of the core prints on the path. */
export const PRINT = { a: -0.91, b: LB + 0.91 } as const;

/** Flask: inner half sizes and heights of drag and cope. */
export const BOX = { hx: 2.3, hz: 1.9, drag: 1.2, cope: 1.75 } as const;
export const SPRUE = { x: 1.72, z: 1.12, r0: 0.12, r1: 0.2, yCup: 1.35, rCup: 0.42, rWell: 0.25, well: 0.36 } as const;
/** Runner from the sprue to the outer side of the bend: half round, in the drag. */
export const RUN = { x0: SPRUE.x, z0: SPRUE.z, x1: 0.42, z1: 0.52, r: 0.15 } as const;
/** Risers above the two flanges, with a neck for easy cutting. */
export const RISER = { y0: 0.56, y1: 0.64, y2: 0.9, rn: 0.15, r: 0.27 } as const;
export const RISERS = [
  { x: XA, z: E.cz + (FL.a0 + FL.a1) / 2 },
  { x: E.cx - (0.17 + 0.39) / 2, z: ZB },
] as const;
/** Height at which the risers are cut off. */
export const CUT_Y = 0.74;

/** Point, tangent and side vector of the pipe axis. */
export function axis(s: number): { p: V3; t: V3; side: V3 } {
  if (s < 0) return { p: [XA, 0, E.cz + s], t: [0, 0, 1], side: [-1, 0, 0] };
  if (s > LB) return { p: [E.cx - (s - LB), 0, ZB], t: [-1, 0, 0], side: [0, 0, -1] };
  const [c, n] = [Math.cos(s / E.Rb), Math.sin(s / E.Rb)];
  return { p: [E.cx + E.Rb * c, 0, E.cz + E.Rb * n], t: [-n, 0, c], side: [-c, 0, -n] };
}

/** Distance from the pipe axis in the plan, and path coordinate. */
export function path(x: number, z: number): [d: number, s: number] {
  const [dx, dz] = [x - E.cx, z - E.cz];
  if (dx >= 0 && dz >= 0) return [Math.abs(Math.hypot(dx, dz) - E.Rb), Math.atan2(dz, dx) * E.Rb];
  if (dz < 0 && dx > 0) return [Math.abs(x - XA), dz];
  if (dx < 0 && dz > 0) return [Math.abs(z - ZB), LB - dx];
  return dx > dz ? [Math.abs(x - XA), dz] : [Math.abs(z - ZB), LB - dx]; // far corner: nearer end, without a jump
}
/** Extra outer radius of the fillet at the distance d from the inner flange face. */
const fillet = (d: number) => (d >= 0 && d < E.fil ? E.fil - Math.sqrt(E.fil * E.fil - (E.fil - d) ** 2) : 0);

/** Depth inside the outer shape of the casting (without its bore). */
export function inOuter(x: number, y: number, z: number): number {
  const [d, s] = path(x, z);
  const rho = Math.hypot(d, y);
  const pipe = Math.min(E.ro + fillet(s - FL.a0) + fillet(FL.b0 - s) - rho, s - FL.a1, FL.b1 - s);
  const fa = Math.min(FL.r - rho, s - FL.a1, FL.a0 - s);
  const fb = Math.min(FL.r - rho, s - FL.b0, FL.b1 - s);
  return Math.max(pipe, fa, fb);
}
export function inCore(x: number, y: number, z: number): number {
  const [d, s] = path(x, z);
  return Math.min(E.rc - Math.hypot(d, y), s - PRINT.a, PRINT.b - s);
}
export function runnerDist(x: number, z: number): number {
  const [vx, vz] = [RUN.x1 - RUN.x0, RUN.z1 - RUN.z0];
  const t = clamp(((x - RUN.x0) * vx + (z - RUN.z0) * vz) / (vx * vx + vz * vz), 0, 1);
  return Math.hypot(x - RUN.x0 - t * vx, z - RUN.z0 - t * vz);
}
export const inRunner = (x: number, y: number, z: number): number => (y > 0 ? -1 : RUN.r - Math.hypot(runnerDist(x, z), y));
export const inWell = (x: number, y: number, z: number): number => (y > 0 ? -1 : Math.min(SPRUE.rWell - Math.hypot(x - SPRUE.x, z - SPRUE.z), y + SPRUE.well));

export const sprueR = (y: number): number =>
  y <= SPRUE.yCup ? SPRUE.r0 + ((SPRUE.r1 - SPRUE.r0) * y) / SPRUE.yCup : SPRUE.r1 + ((SPRUE.rCup - SPRUE.r1) * (y - SPRUE.yCup)) / (BOX.cope - SPRUE.yCup);
export const inSprue = (x: number, y: number, z: number): number => (y < 0 ? -1 : sprueR(y) - Math.hypot(x - SPRUE.x, z - SPRUE.z));

export const riserR = (y: number): number => RISER.rn + (RISER.r - RISER.rn) * clamp((y - RISER.y1) / (RISER.y2 - RISER.y1), 0, 1);
export const inRiser = (x: number, y: number, z: number): number =>
  Math.min(y - RISER.y0, riserR(y) - Math.min(...RISERS.map((q) => Math.hypot(x - q.x, z - q.z))));

/** Depth inside the empty space of the mould (cavity, core prints, gating). */
export const inVoid = (x: number, y: number, z: number): number =>
  Math.max(inOuter(x, y, z), inCore(x, y, z), y <= 0 ? Math.max(inRunner(x, y, z), inWell(x, y, z)) : Math.max(inSprue(x, y, z), inRiser(x, y, z)));
/** Depth inside the metal of the casting with its risers and gating. */
export const inMetal = (x: number, y: number, z: number): number =>
  Math.min(Math.max(inOuter(x, y, z), y <= 0 ? Math.max(inRunner(x, y, z), inWell(x, y, z)) : Math.max(inSprue(x, y, z), inRiser(x, y, z))), -inCore(x, y, z));

// ───────────────────────────── volumes and filling ─────────────────────────────

/** Height of the metal in the risers and in the pouring cup when the mould is full. */
export const FULL_Y = 1.6;

/** Metal area of the casting and its risers (without sprue and runner) at the height y. */
function metalArea(y: number, n = 90): number {
  const [x0, x1, z0, z1] = [-1.6, 1.4, -1.5, 1.45];
  const [dx, dz] = [(x1 - x0) / n, (z1 - z0) / n];
  let a = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const [x, z] = [x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dz];
    if (Math.min(Math.max(inOuter(x, y, z), inRiser(x, y, z)), -inCore(x, y, z)) > 0) a += dx * dz;
  }
  return a;
}

/** Levels of the melt in the cavity at equal steps of the poured volume (constant flow rate). */
export const LEVELS: readonly number[] = (() => {
  const [lo, hi, n] = [-FL.r, FULL_Y, 96];
  const dy = (hi - lo) / n;
  const cum = [0];
  for (let i = 0; i < n; i++) cum.push(cum[i] + metalArea(lo + (i + 0.5) * dy) * dy);
  const total = cum[n];
  return Array.from({ length: 65 }, (_, k) => {
    const v = (total * k) / 64;
    const i = Math.min(n - 1, Math.max(0, cum.findIndex((c) => c >= v - 1e-12) - 1));
    return lo + (i + clamp((v - cum[i]) / Math.max(1e-9, cum[i + 1] - cum[i]), 0, 1)) * dy;
  });
})();
export function levelAt(u: number): number {
  const s = clamp(u, 0, 1) * (LEVELS.length - 1);
  const i = Math.min(LEVELS.length - 2, Math.floor(s));
  return LEVELS[i] + (LEVELS[i + 1] - LEVELS[i]) * (s - i);
}

// ───────────────────────────── the same functions for the shaders ─────────────────────────────

const f = (v: number) => v.toFixed(5);
const v2 = (x: number, z: number) => `vec2(${f(x)}, ${f(z)})`;
export const ELBOW_GLSL = /* glsl */ `
vec2 elPath(vec2 p) {
  vec2 d = p - ${v2(E.cx, E.cz)};
  if (d.x >= 0.0 && d.y >= 0.0) return vec2(abs(length(d) - ${f(E.Rb)}), atan(d.y, d.x) * ${f(E.Rb)});
  if (d.y < 0.0 && d.x > 0.0) return vec2(abs(p.x - ${f(XA)}), d.y);
  if (d.x < 0.0 && d.y > 0.0) return vec2(abs(p.y - ${f(ZB)}), ${f(LB)} - d.x);
  return d.x > d.y ? vec2(abs(p.x - ${f(XA)}), d.y) : vec2(abs(p.y - ${f(ZB)}), ${f(LB)} - d.x);
}
float elFil(float d) { return (d >= 0.0 && d < ${f(E.fil)}) ? ${f(E.fil)} - sqrt(max(0.0, ${f(E.fil * E.fil)} - (${f(E.fil)} - d) * (${f(E.fil)} - d))) : 0.0; }
float elOut(vec3 p) {
  vec2 q = elPath(p.xz); float rho = length(vec2(q.x, p.y)); float s = q.y;
  float pipe = min(${f(E.ro)} + elFil(s - ${f(FL.a0)}) + elFil(${f(FL.b0)} - s) - rho, min(s - ${f(FL.a1)}, ${f(FL.b1)} - s));
  float fa = min(${f(FL.r)} - rho, min(s - ${f(FL.a1)}, ${f(FL.a0)} - s));
  float fb = min(${f(FL.r)} - rho, min(s - ${f(FL.b0)}, ${f(FL.b1)} - s));
  return max(pipe, max(fa, fb));
}
float elCor(vec3 p) { vec2 q = elPath(p.xz); return min(${f(E.rc)} - length(vec2(q.x, p.y)), min(q.y - ${f(PRINT.a)}, ${f(PRINT.b)} - q.y)); }
float elRunQ(vec2 p) { vec2 v = ${v2(RUN.x1 - RUN.x0, RUN.z1 - RUN.z0)}; return clamp(dot(p - ${v2(RUN.x0, RUN.z0)}, v) / dot(v, v), 0.0, 1.0); }
float elRun(vec3 p) { vec2 v = ${v2(RUN.x1 - RUN.x0, RUN.z1 - RUN.z0)}; return ${f(RUN.r)} - length(vec2(length(p.xz - ${v2(RUN.x0, RUN.z0)} - v * elRunQ(p.xz)), p.y)); }
float elSprD(vec2 p) { return length(p - ${v2(SPRUE.x, SPRUE.z)}); }
float elWel(vec3 p) { return min(${f(SPRUE.rWell)} - elSprD(p.xz), p.y + ${f(SPRUE.well)}); }
float elSprR(float y) { return y <= ${f(SPRUE.yCup)} ? mix(${f(SPRUE.r0)}, ${f(SPRUE.r1)}, y / ${f(SPRUE.yCup)}) : mix(${f(SPRUE.r1)}, ${f(SPRUE.rCup)}, (y - ${f(SPRUE.yCup)}) / ${f(BOX.cope - SPRUE.yCup)}); }
float elSpr(vec3 p) { return elSprR(p.y) - elSprD(p.xz); }
float elRisR(float y) { return mix(${f(RISER.rn)}, ${f(RISER.r)}, clamp((y - ${f(RISER.y1)}) / ${f(RISER.y2 - RISER.y1)}, 0.0, 1.0)); }
float elRis(vec3 p) { return min(p.y - ${f(RISER.y0)}, elRisR(p.y) - min(length(p.xz - ${v2(RISERS[0].x, RISERS[0].z)}), length(p.xz - ${v2(RISERS[1].x, RISERS[1].z)}))); }
float elGate(vec3 p) { return p.y <= 0.0 ? max(elRun(p), elWel(p)) : max(elSpr(p), elRis(p)); }
float elVoid(vec3 p) { return max(max(elOut(p), elCor(p)), elGate(p)); }
float elMetal(vec3 p) { return min(max(elOut(p), elGate(p)), -elCor(p)); }
`;
