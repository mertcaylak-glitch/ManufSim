/**
 * Technical drawing of the forging variants: press or hammer, dies in section, the volume-conserving part from
 * scene.ts with its material grid, and the contact pressure computed at the current height.
 */
import { arcPts, type Pt } from '../../core/geometry2d';
import { strainColor, strainScale } from '../../core/colormap';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { clamp, finiteExp, lerp } from '../../core/numeric';
import { rect, rotate, shift, type Fill, type Scene, type Shape } from '../../core/shapes';
import { DEG, P, axis, box, circ, clipTo, dim, distribution, inset, labelWidth, lead, line, panel, place, poly, scaleBar, spring, txt, vec } from '../../core/tech';
import type { ForgingKinematics, ForgingParams, ForgingState } from './index';
import { PIERCE_NOSE, VIEW, type ForgingFrame, type ForgingScene } from './scene';

export const W = 760;
export const H = 400;
const { cx, yAnvil } = VIEW;

export interface ForgeDrawInput {
  p: ForgingParams;
  sc: ForgingScene;
  f: ForgingFrame;
  /** Frame at the end of the stroke (positions the crank). */
  fEnd: ForgingFrame;
  /** Height of the tool face before the stroke. */
  top0: number;
  kin: ForgingKinematics;
  st: ForgingState;
  stEnd: ForgingState;
  /** Force over the stroke: [reduction 0..1, N]. */
  curve: [number, number][];
  progress: number;
  strain: boolean;
  hot: boolean;
}

/** Orbital forging: radius of the spherical seat about the apex of the die, and height of the slide above the apex, px. */
const ORB_SEAT = 52;
const ORB_SLIDE = 60;
/** Lower face of the slide. */
const slideFace = (f: ForgingFrame) => (f.orbital ? f.orbital.at.y - ORB_SLIDE : f.toolTop);

/** Full scale of the strain colours: the end of the stroke. */
export const forgingScale = (stEnd: ForgingState) => strainScale(stEnd.epsEffective);

/** Initially square material grid, carried by the homogeneous flow with the barrelled side. */
function partGrid(outline: Pt[], nR = 4, nZ = 5): Shape[] {
  const right = outline.slice(0, 19);
  const y0 = right[0].y;
  const y1 = right[right.length - 1].y;
  const rAt = (u: number) => {
    const i = u * (right.length - 1);
    const k = Math.min(right.length - 2, Math.floor(i));
    return lerp(right[k].x, right[k + 1].x, i - k) - cx;
  };
  const out: Shape[] = [];
  for (let i = -nR + 1; i < nR; i++) out.push(line(Array.from({ length: 13 }, (_, k) => P(cx + (i / nR) * rAt(k / 12), lerp(y0, y1, k / 12))), 'shade', 0.8, { op: 0.6 }));
  for (let j = 1; j < nZ; j++) out.push(line([P(cx - rAt(j / nZ), lerp(y0, y1, j / nZ)), P(cx + rAt(j / nZ), lerp(y0, y1, j / nZ))], 'shade', 0.8, { op: 0.6 }));
  return out;
}

function machine(d: ForgeDrawInput): Shape[] {
  const { p, f, fEnd, kin, sc } = d;
  const top = slideFace(f);
  const top0 = d.top0 - (f.toolTop - top);
  const out: Shape[] = [];
  const wide = sc.col - 178; // wide parts stand between columns set further apart
  const col = (x: number): Shape => box(x - 13, -44, 26, 306, 'steel', { cyl: 'y', stroke: 'edge' });
  if (p.machine === 'hammer') {
    const tupH = clamp(22 + Math.sqrt(p.mTup) * 0.3, 24, 44);
    out.push(
      poly([P(cx - 196 - wide, 262), P(cx - 182 - wide, -44), P(cx - 150 - wide, -44), P(cx - 158 - wide, 262)], 'frame', { stroke: 'edge' }),
      poly([P(cx + 196 + wide, 262), P(cx + 182 + wide, -44), P(cx + 150 + wide, -44), P(cx + 158 + wide, 262)], 'frame', { stroke: 'edge' }),
      box(cx - 196 - wide, -58, 392 + 2 * wide, 16, 'steel', { stroke: 'edge' }),
      box(cx - 9, -60, 18, Math.max(0, top - tupH + 60), 'steel', { cyl: 'y', stroke: 'edge' }),
      box(cx - 144 - wide, top - tupH, 288 + 2 * wide, tupH, 'steel', { stroke: 'edge', w: 1.2 }),
      ...[-1, 1].map((s) => box(cx + s * (148 + wide) - 5, 10, 10, 190, 'brass', { stroke: 'edge' })),
      txt(cx, top - tupH / 2 + 4, `tup ${fmt(p.mTup, 4)} kg`, 'middle'),
    );
    if (!kin.inContact && kin.liftMm > 0.5) {
      const down = d.progress * p.blows - Math.floor(d.progress * p.blows) < 0.42;
      out.push(vec(P(cx + 88, top - tupH - (down ? 34 : 6)), P(cx + 88, top - tupH - (down ? 6 : 34)), 'velocity', undefined, 2));
    }
    return out;
  }
  out.push(col(cx - sc.col), col(cx + sc.col), box(cx - 204 - wide, -62, 408 + 2 * wide, 30, 'steel', { stroke: 'edge', w: 1.1 }));
  const slideH = 26;
  if (p.machine === 'crank' && kin.crank) {
    // slider-crank at the drawing scale, shortened when the press would not fit
    const k = sc.k;
    const room = fEnd.toolTop - slideH + 22;
    const s = Math.min(1, room / ((kin.crank.L + 2 * kin.crank.R) * k));
    const R = kin.crank.R * k * s;
    const th = kin.crankDeg * DEG;
    const yPin0 = top - slideH + 8;
    const L = kin.crank.L * k * s;
    const pinX = cx + R * Math.sin(th);
    const pinY = yPin0 - Math.sqrt(Math.max(1, L * L - (R * Math.sin(th)) ** 2));
    const yc = pinY + R * Math.cos(th);
    out.push(
      box(cx - 162 - wide, top - slideH, 324 + 2 * wide, slideH, 'steel', { stroke: 'edge', w: 1.2 }),
      ...[-1, 1].map((q) => box(cx + q * (163 + wide) - 3, 4, 6, 150, 'brass', { stroke: 'edge' })),
      circ(P(cx, yc), R + 13, 'frame', { stroke: 'edge', w: 1.1 }),
      circ(P(pinX, pinY), Math.max(6, R * 0.5), 'steel', { stroke: 'edge', ball: true }),
      line([P(pinX, pinY), P(cx, yPin0)], 'edge', 12, { cap: 'round' }),
      line([P(pinX, pinY), P(cx, yPin0)], 'ram', 9.6, { cap: 'round' }),
      circ(P(cx, yc), 4.5, 'edge'),
      circ(P(pinX, pinY), 3.4, 'bg', { stroke: 'edge' }),
      circ(P(cx, yPin0), 4, 'bg', { stroke: 'edge' }),
      line(arcPts(cx, yc, R + 18, -Math.PI / 2, -Math.PI / 2 + th, 20), 'velocity', 1.4),
      txt(cx + R + 26, yc - 4, `θ = ${fmt(kin.crankDeg, 3)}°`, 'start'),
    );
    return out;
  }
  // hydraulic: cylinder in the crown, piston rod, guided slide
  const cylB = Math.min(34, top0 - slideH - 10);
  const stroke = fEnd.toolTop - d.top0;
  const [pMin, pMax] = [-48, cylB - 24];
  // the piston moves with the slide; the upper end of a cylinder for a long stroke lies above the picture
  const fits = stroke <= pMax - pMin;
  const yPist = top - top0 + (fits ? clamp(top0 - slideH - 64, pMin, pMax - stroke) : pMax - stroke);
  const [yCap, yBore] = fits ? [-62, -52] : [-90, -90];
  out.push(
    box(cx - 162 - wide, top - slideH, 324 + 2 * wide, slideH, 'steel', { stroke: 'edge', w: 1.2 }),
    poly([P(cx - 52, yCap), P(cx + 52, yCap), P(cx + 52, cylB), P(cx - 52, cylB)], 'die', { stroke: 'edge', w: 1.1 }),
    box(cx - 36, yBore, 72, cylB - 8 - yBore, 'bg', { stroke: 'edge' }),
    ...(yPist > yBore ? [box(cx - 36, yBore, 72, yPist - yBore, 'oil', { stroke: 'edge', w: 0.7 })] : []),
    ...(yPist + 14 > yBore ? [box(cx - 35, yPist, 70, 14, 'steel', { stroke: 'edge' })] : []),
    box(cx - 21, Math.max(yPist + 14, yBore), 42, Math.max(0, top - slideH - Math.max(yPist + 14, yBore)), 'steel', { cyl: 'y', stroke: 'edge' }),
    ...[-1, 1].map((q) => box(cx + q * (163 + wide) - 3, 44, 6, 118, 'brass', { stroke: 'edge' })),
  );
  return out;
}

export function forgingDrawing(d: ForgeDrawInput): Scene & { scale: string } {
  const { p, sc, f, kin, st, stEnd } = d;
  const h = kin.hWork;
  const k = sc.k;
  const work: Fill = d.strain ? (strainColor(st.epsEffective, forgingScale(stEnd)) as Fill) : d.hot ? 'hotv' : 'work';
  const g: Shape[] = [
    box(cx - 212 - (sc.col - 178), yAnvil + 22, 424 + 2 * (sc.col - 178), 42, 'steel', { stroke: 'edge', w: 1.1 }),
    ...machine(d),
    ...f.lowerDie.map((pts, i) => poly(pts, p.mode === 'heading' ? (i ? 'die2' : 'die') : p.mode === 'open_cyl' || p.mode === 'open_rect' || p.mode === 'orbital' ? 'tool2' : 'die2', { stroke: 'edge', w: 1.2 })),
    ...f.part.map((s) => poly(s.outline, work, { stroke: 'edge', w: 1.2 })),
    ...(f.grid ?? []).map((l) => line(l, 'shade', 0.8, { op: 0.6 })),
  ];
  const barrelled = p.mode !== 'piercing' && p.mode !== 'closed' && f.part[f.part.length - 1].outline.length > 30;
  if (barrelled) g.push(...partGrid(f.part[f.part.length - 1].outline));
  else if (p.mode === 'piercing') {
    // flow lines bend around the punch nose
    const rb = sc.rb * k;
    const rp = sc.rp * k;
    const yc = f.contact.y;
    const pts = f.part[0].outline;
    const yRim = Math.min(...pts.map((q) => q.y));
    for (const s of [-1, 1])
      for (const u of [0.25, 0.5, 0.75])
        g.push(line([P(cx + s * u * rb, yAnvil - 1), P(cx + s * u * rb, lerp(yAnvil, yc, 0.45)), P(cx + s * lerp(rp, rb, u), yc - 4), P(cx + s * lerp(rp, rb, u), yRim + 1)], 'shade', 0.8, { op: 0.6 }));
  }
  if (p.mode === 'piercing') {
    const nose = f.upperDie[0];
    const r = PIERCE_NOSE(sc.rp * k);
    g.push(poly([nose[0], nose[1], P(nose[2].x, nose[2].y - r), P(nose[2].x - r, nose[2].y), P(nose[3].x + r, nose[3].y), P(nose[3].x, nose[3].y - r)], 'tool', { stroke: 'edge', w: 1.2 }));
  } else g.push(...f.upperDie.map((pts) => poly(pts, 'tool', { stroke: 'edge', w: 1.2, at: P(cx, f.toolTop) })));
  if (f.orbital) {
    const die = rotate(shift(f.orbital.die, f.orbital.at.x, f.orbital.at.y), f.orbital.at, f.orbital.tilt * DEG);
    const ax = rotate([P(cx, f.orbital.at.y - 66)], f.orbital.at, f.orbital.tilt * DEG)[0];
    // the die rocks about its apex in a spherical seat below the slide
    const { x, y } = f.orbital.at;
    const cap = [P(x - 38, y - 38), ...arcPts(x, y, ORB_SEAT, -Math.PI / 2 - 0.7, -Math.PI / 2 + 0.7, 24), P(x + 38, y - 38)];
    const lip = 0.52;
    g.push(
      poly([P(x - 46, y - ORB_SLIDE), P(x + 46, y - ORB_SLIDE), ...arcPts(x, y, ORB_SEAT, -Math.PI / 2 + lip, -Math.PI / 2 - lip, 24)], 'brass', { stroke: 'edge', w: 1.1 }),
      poly(rotate(cap, f.orbital.at, f.orbital.tilt * DEG), 'tool', { stroke: 'edge', w: 1.1, at: f.orbital.at, rot: f.orbital.tilt }),
      poly(die, 'tool', { stroke: 'edge', w: 1.2, at: f.orbital.at, rot: f.orbital.tilt }),
      axis(f.orbital.at, ax),
      axis(P(cx, f.orbital.at.y - 70), P(cx, f.orbital.at.y)),
    );
  }
  if (p.mode === 'flashless' || p.mode === 'closed' || p.mode === 'heading') {
    const yE = yAnvil + (p.mode === 'heading' ? 22 : 24);
    if (p.mode !== 'heading') g.push(box(cx - 9, yE - 2, 18, 38, 'brass', { stroke: 'edge' }), spring(cx, yE + 12, yE + 36, 26, 3));
  }
  g.push(axis(P(cx, -70), P(cx, yAnvil + 70)));
  // current height
  const yT = p.mode === 'heading' ? sc.yGrip - h * k : yAnvil - h * k;
  const yB = p.mode === 'heading' ? sc.yGrip : yAnvil;
  const half = Math.max(...f.part[f.part.length - 1].outline.map((q) => q.x)) - cx;
  if (p.mode !== 'piercing') {
    // the dimension line stands beside the dies, its text on the free side (the press column stands on the left)
    const beside = p.mode === 'closed' ? sc.finalHalfPx : p.mode === 'flashless' ? sc.rc * k + 36 : p.mode === 'heading' ? sc.finalHalfPx + 12 : sc.finalHalfPx + 15;
    const xl = cx - beside - 12;
    const left = xl - (cx - sc.col + 13) > 50;
    const from = p.mode === 'closed' || p.mode === 'flashless' ? beside : half;
    g.push(dim(P(cx - from - 2, yT), P(cx - from - 2, yB), from + 2 - beside - 12, ''), txt(xl + (left ? -5 : 5), (yT + yB) / 2 + 4, `h = ${fmt(h, 3)}`, left ? 'end' : 'start'));
  }
  if (kin.inContact && st.F > 0) g.push(...[-1, 1].map((s) => vec(P(cx + s * 108, slideFace(f) - 62), P(cx + s * 108, slideFace(f) - 28), 'force', undefined, 2.4)));
  if (kin.impactFlash > 0.15) g.push(...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => line([P(cx + s * (f.contact.half + 12 + i * 7), f.contact.y - 7 - i * 2), P(cx + s * (f.contact.half + 12 + i * 7), f.contact.y + 7 + i * 2)], 'force', 1.3, { op: kin.impactFlash * (1 - i * 0.28) }))));

  // ── right-hand panels
  const px = 492;
  const pw = 256;
  const right: Shape[] = [];
  // contact pressure at the current height
  const fric = p.mode === 'open_cyl' || p.mode === 'open_rect' || p.mode === 'heading';
  const Yb = p.mode === 'open_rect' ? (2 / Math.sqrt(3)) * st.Yf : st.Yf;
  const r0 = st.rOrA;
  const rEnd = Math.max(stEnd.rOrA, r0);
  const scale = (pw - 56) / 2 / rEnd;
  const pMax = Math.max(stEnd.pPeak, st.pPeak, 1);
  const n = 48;
  const base = Array.from({ length: n + 1 }, (_, i) => P(px + pw / 2 + (-1 + (2 * i) / n) * r0 * scale, 118));
  const val = base.map((_, i) => {
    const r = Math.abs(-1 + (2 * i) / n) * r0;
    return kin.inContact ? (fric ? Yb * finiteExp((2 * p.mu * (r0 - r)) / h) : st.kf * st.Yf) : 0;
  });
  const body: Shape[] = [
    ...distribution(base, val, P(0, -1), 72 / pMax, 'force', 11),
    box(px + pw / 2 - rEnd * scale - 14, 118, 2 * rEnd * scale + 28, 8, 'tool', { stroke: 'edge' }),
    axis(P(px + pw / 2, 32), P(px + pw / 2, 140)),
    ...(fric && kin.inContact ? [line([P(base[0].x - 8, 118 - (Yb * 72) / pMax), P(base[n].x + 8, 118 - (Yb * 72) / pMax)], 'ink', 0.9, { dash: '5 3' }), txt(base[n].x + 4, 112 - (Yb * 72) / pMax, p.mode === 'open_rect' ? 'Y_f′' : 'Y_f', 'end', 'note')] : []),
    txt(px + pw / 2, 144, kin.inContact ? (fric ? `p_max = ${fmt(st.pPeak, 3)} MPa in the centre` : `mean p = ${fmt(st.kf * st.Yf, 3)} MPa`) : 'die not in contact', 'middle'),
  ];
  if (p.mode === 'closed' && sc.im) {
    // rim and flash, enlarged; the parting plane stays in the middle
    const { kr, kh } = sc.im;
    const z = Math.min((pw - 8) / (92 * kr * k), 116 / (54 * kh * k));
    const mid = yAnvil - (h * k) / 2;
    const M = (q: Pt): Pt => P(px + pw / 2 + z * (q.x - cx - 88 * kr * k), 91 + z * (q.y - mid));
    const map = (l: readonly Pt[]) => l.map(M);
    right.push(
      ...inset(px, 12, pw, 142, kin.inContact ? `Close-up: rim and flash, mean p = ${fmt(st.kf * st.Yf, 3)} MPa` : 'Close-up: rim and flash', [
        clipTo(rect(px + 1, 30, pw - 2, 123), [
          poly(map(f.part[0].outline), work, { stroke: 'edge', w: 1.2 }),
          ...(f.grid ?? []).map((l) => line(map(l), 'shade', 1, { op: 0.6 })),
          poly(map(f.lowerDie[0]), 'die2', { stroke: 'edge', w: 1.2, at: M(P(cx, yAnvil)) }),
          poly(map(f.upperDie[0]), 'tool', { stroke: 'edge', w: 1.2, at: M(P(cx, f.toolTop)) }),
        ]),
      ]),
    );
  } else right.push(...inset(px, 12, pw, 142, fric ? 'Die pressure (friction hill) at this height' : 'Mean contact pressure at this height', body));
  // load–stroke diagram
  const gx = px + 34;
  const gy = 322;
  const gw = pw - 50;
  const gh = 118;
  const cap = p.machine !== 'hammer' && (p.pressCap ?? 0) > 0 ? (p.pressCap as number) * 1e6 : 0;
  const Fm = Math.max(...d.curve.map((q) => q[1]), cap) * 1.08 || 1;
  const X = (u: number) => gx + gw * u;
  const Y = (F: number) => gy - (gh * F) / Fm;
  const uNow = clamp((p.h0 - h) / Math.max(1e-9, p.h0 - p.hf), 0, 1);
  const done = d.curve.filter((q) => q[0] <= uNow);
  const FNow = st.F;
  const FText = `F = ${fmtScaled(scaleForce(FNow))}`;
  const capText = `press limit ${fmtScaled(scaleForce(cap))}`;
  // a limit below the final force leaves room under its line at the right, else over it at the left
  const capBelow = cap < stEnd.F;
  // the force label steps aside where the line of the limit would strike it through
  const struck = cap > 0 && X(uNow) > gx + 78 && Y(cap) > Y(FNow) - 22 && Y(cap) < Y(FNow) - 3;
  const over = capBelow || X(uNow) - 14 - labelWidth(FText) > gx + 5 + labelWidth(capText);
  const chart: Shape[] = [
    box(px, 166, pw, 190, 'var(--panel)', { stroke: 'var(--border)' }),
    txt(px + 7, 179, 'Load–stroke diagram', 'start', 'note'),
    poly([P(X(0), gy), ...done.map((q) => P(X(q[0]), Y(q[1]))), P(X(uNow), Y(FNow)), P(X(uNow), gy)], 'velocity', { op: 0.16 }),
    line(d.curve.map((q) => P(X(q[0]), Y(q[1]))), 'velocity', 1.7),
    line([P(gx, gy - gh - 6), P(gx, gy), P(gx + gw + 4, gy)], 'ink', 1),
    line([P(X(uNow), gy), P(X(uNow), Y(FNow))], 'ink', 0.8, { dash: '3 3' }),
    ...(cap ? [line([P(gx, Y(cap)), P(gx + gw, Y(cap))], 'force', 1.1, { dash: '6 3' }), capBelow ? txt(gx + gw, Y(cap) + 12, capText, 'end', 'note') : txt(gx + 5, Y(cap) - 5, capText, 'start', 'note')] : []),
    circ(P(X(uNow), Y(FNow)), 3.8, 'force'),
    // the curve rises to the right, so the space up and to the left of the point is free
    ...(kin.inContact ? [struck ? (over ? txt(X(uNow) - 6, Y(cap) - 6, FText, 'end') : txt(X(uNow) + 8, Y(FNow) + 14, FText, 'start')) : X(uNow) > gx + 78 ? txt(X(uNow) - 6, Y(FNow) - 8, FText, 'end') : txt(gx + 6, Math.max(gy - gh, Math.min(Y(FNow) - 10, Y(d.curve[Math.min(d.curve.length - 1, Math.round(d.curve.length * 0.4))][1]) - 8)), FText, 'start')] : []),
    txt(gx + gw, gy + 14, `Δh = ${fmt(p.h0 - p.hf, 3)} mm`, 'end', 'note'),
    txt(gx, gy + 14, '0', 'middle', 'note'),
  ];
  const alert =
    kin.hStop !== null
      ? `Press limit: ram stalls at h = ${fmt(kin.hStop, 4)} mm`
      : p.machine === 'hammer' && kin.hEnd > p.hf + 1e-6
        ? `Blow energy used up at h = ${fmt(kin.hEnd, 4)} mm`
        : cap && FNow > cap
          ? 'Press limit exceeded: larger press needed'
          : '';
  chart.push(alert ? txt(px + 7, 351, alert, 'start', 'title') : txt(px + 7, 351, 'shaded area = deformation work', 'start', 'note'));
  right.push(panel(chart));
  const labels: Shape[] = [];
  if (p.mode === 'closed') labels.push(lead(P(cx + (sc.im?.rLand ?? 0) * k, f.lowerDie[0].reduce((m, q) => Math.min(m, q.y), 999) + 3), P(cx + 130, yAnvil + 78), 'Flash land and gutter', 'middle'));
  if (p.mode === 'heading') labels.push(lead(P(cx + (p.D0 / 2) * k + 40, 214), P(cx + 130, yAnvil + 78), 'Gripping dies', 'middle'));
  const machineName = p.machine === 'hammer' ? 'drop / power hammer' : p.machine === 'crank' ? 'mechanical crank press' : 'hydraulic press';
  const modeName: Record<string, string> = { open_cyl: 'Open-die upsetting', open_rect: 'Plane-strain forging', closed: 'Impression-die forging', flashless: 'Flashless forging', heading: 'Heading', piercing: 'Piercing', orbital: 'Orbital forging' };
  const N = p.blows;
  return {
    shapes: [clipTo(rect(0, 0, 484, H), [place([...g, ...labels], -118, 74)]), ...right, ...scaleBar(100, 391, k, 70)],
    view: `${modeName[p.mode]}, ${machineName}`,
    scale: 'Part and dies to scale, machine schematic',
    phase: kin.inContact ? 'deformation' : 'tool clear of the part',
    stages:
      p.machine === 'hammer'
        ? Array.from({ length: N }, (_, i) => [`Blow ${i + 1}`, (i + 1) / N] as [string, number])
        : p.machine === 'crank'
          ? [
              ['Approach', kin.crank ? clamp((Math.acos(clamp((p.h0 - p.hf) / kin.crank.R - 1, -1, 1)) / DEG - 25) / 210, 0.05, 0.6) : 0.3],
              ['Deformation to BDC', (180 - 25) / 210],
              ['Return', 1],
            ]
          : kin.hStop !== null
            ? [
                ['Approach', 0.12],
                ['Pressing', Math.max(0.15, 0.12 + (0.88 * (p.h0 - kin.hStop)) / (p.h0 - p.hf))],
                ['Stalled at the press limit', 1],
              ]
            : [
                ['Approach', 0.12],
                ['Pressing at constant ram speed', 1],
              ],
    hud: [
      ['Height h', `${fmt(h, 3)} mm (${p.h0} → ${p.hf})`],
      [p.flow === 'cold' ? 'Strain ε / flow stress' : 'Flow stress Y_f', p.flow === 'cold' ? `${fmt(st.epsEffective, 3)} / ${fmt(st.Yf, 4)} MPa` : `${fmt(st.Yf, 4)} MPa`],
      ['Force now', kin.inContact ? fmtScaled(scaleForce(st.F)) : '0 (tool clear)'],
      ['Force at h_f', `${fmtScaled(scaleForce(stEnd.F))}${cap && stEnd.F > cap ? ', above the press limit' : ''}`],
    ],
  };
}
