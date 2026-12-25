/**
 * Technical drawings of the polymer processes. Motion and material geometry come from scene.ts (tested); forces,
 * flows, temperatures and thicknesses come from the solved inputs.
 */
import type { Pt } from '../../core/geometry2d';
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import { DEG, clamp, lerp } from '../../core/numeric';
import { num, str } from '../../core/values';
import { rect, type Fill, type Scene, type Shape } from '../../core/shapes';
import { P, TAU, axis, box, circ, clipTo, dim, flow, hash, heaterBands, hopper, inset, lead, line, mod, poly, rotArrow, scaleBar, scatter, screw, txt, vec } from '../../core/tech';
import type { FrameProbe, Values } from '../../core/types';
import type { Material, PolymerData } from '../../materials/materials';
import { niceTicks, plotMap, plotPanel } from './panel';
import {
  BLOW,
  FO_COOL,
  blowFrame,
  blowTimeline,
  bottleProfile,
  compFrame,
  drapeSheet,
  filmBubble,
  injectionTimeline,
  frozenSkin,
  thermoFrame,
  trayFill,
  traySize,
  wallModel,
  wallTemp,
} from './scene';

export const W = 760;

export type PlasticDrawing = Scene & { H: number; scale: string };

const DEFAULT_POLY: PolymerData = { Tg: 100, alphaTh: 0.1, etaRef: 200, powerIndex: 0.5, Tproc: 220, Teject: 80, cte: 80, kind: 'thermoplastic_amorphous' };
const polyOf = (m: Material): PolymerData => m.polymer ?? DEFAULT_POLY;
const degC = (t: number) => `${fmt(t, 3)} °C`;
const smooth = (u: number) => u * u * (3 - 2 * u);
const isThermoset = (p: PolymerData) => !p.kind.startsWith('thermoplastic');

/** Melt colour fading to the solid polymer as it cools (or cures). */
function meltFill(solid: number): Fill {
  const s = clamp(solid, 0, 1);
  if (s <= 0.001) return 'polymelt';
  if (s >= 0.999) return 'polymer';
  return { g: 'lin', a: P(0, 0), b: P(1, 0), stops: [[0, mixHex('#e9a15e', '#9fc3c9', s)], [1, mixHex('#e9a15e', '#9fc3c9', s)]] };
}

function mixHex(a: string, b: string, u: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], u))).join(' ')})`;
}

/** Mid-plane temperature against time with the live point (plate cooling model). */
function coolingPanel(x: number, y: number, w: number, h: number, title: string, wm: ReturnType<typeof wallModel>, s: number, alpha: number, tNow: number | null, tEnd: number): Shape[] {
  const tMax = tEnd * 1.3;
  const Tc = (t: number) => wallTemp(wm, 0.5, (alpha * t) / (s * s));
  const ts = Array.from({ length: 61 }, (_, i) => (tMax * i) / 60);
  const lo = Math.min(wm.T0, wm.Tw);
  const hi = Math.max(wm.T0, wm.Tw);
  const span = hi - lo;
  const yr: [number, number] = [Math.max(0, lo - span * 0.08), hi + span * 0.12];
  const step = span > 160 ? 50 : span > 80 ? 25 : 10;
  const yTicks: [number, string][] = [];
  for (let v = Math.ceil(yr[0] / step) * step; v <= yr[1]; v += step) yTicks.push([v, String(v)]);
  return plotPanel(x, y, w, h, title, {
    x: [0, tMax],
    y: yr,
    xLabel: 'time, s',
    yLabel: 'mid-plane T, °C',
    xTicks: niceTicks(tMax, 4),
    yTicks,
    curves: [{ pts: ts.map((t) => [t, Tc(t)]), color: wm.heating ? 'force' : 'velocity' }],
    hRef: [[wm.Tend, wm.heating ? `cured, ${degC(wm.Tend)}` : `T_eject ${degC(wm.Tend)}`, 'start']],
    vRef: [[tEnd, `t_cool = ${fmt(tEnd, 3)} s`]],
    live: tNow === null ? [] : [{ at: [clamp(tNow, 0, tMax), Tc(clamp(tNow, 0, tMax))], text: degC(Tc(tNow)), anchor: 'end', dx: -8, dy: wm.heating ? -8 : -8 }],
  });
}

// ───────────────────────────── injection moulding ─────────────────────────────

function injection(v: Values, m: Material, p: number): PlasticDrawing {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const pInj = num(v, 'pInj');
  const s = num(v, 'sWall');
  const tCool = (0.18 * s * s) / pd.alphaTh;
  const tCycle = tCool + 4;
  const F = pInj * A * 100;
  const tl = injectionTimeline(tCool);
  const fInj = tl.u(p, 'inject');
  const uPack = tl.u(p, 'pack');
  const uCool = tl.u(p, 'cool');
  const uOpen = tl.e(p, 'open');
  const uEj = tl.u(p, 'eject');
  // real time: 1.5 s fill, t_cool for packing and cooling, 1.25 s each to open and eject
  const holdU = (p - tl.start('pack')) / Math.max(1e-6, tl.end('cool') - tl.start('pack'));
  const tHold = clamp(holdU, 0, 1) * tCool;
  const tNow = fInj < 1 ? 1.5 * fInj : holdU <= 1 ? 1.5 + tHold : 1.5 + tCool + 1.25 * tl.u(p, 'open') + 1.25 * uEj;
  const wm = wallModel(pd, m.Tm);
  const Fo = fInj < 1 ? 0 : (pd.alphaTh * tHold) / (s * s);
  const skin = frozenSkin(wm, Fo);
  const pc = (t: number) => {
    if (t <= 1.5) return 0.32 * pInj * (t / 1.5) ** 2;
    const th = t - 1.5;
    const tp = 0.1 / (0.1 + 0.45 * (tCool / (tCool + 4))) * tCool;
    if (th <= tp) return pInj * lerp(0.32, 1, smooth(th / Math.max(1e-6, tp)));
    if (th <= tCool) {
      const gate = 0.3 * tCool;
      if (th <= gate) return pInj;
      return pInj * Math.exp(-(th - gate) / (0.16 * tCool)) * (1 - (th - gate) / (tCool - gate + 1e-9)) ** 0.5;
    }
    return 0;
  };

  const t = traySize(A, s);
  const { hc, w, d } = t;
  const y0 = hc + 66;
  const xPl = 268;
  const xFix = xPl + d + 30;
  const xNoz = xFix + 12;
  const xb0 = xNoz + 26;
  const xDrive = 664;
  const R = t.R;
  const open = uOpen * (d + (xNoz - (xPl + d)) + 10);
  const ejMax = d - w + 4;
  const ejPush = clamp(uEj / 0.45, 0, 1) * ejMax;
  const fall = uEj > 0.5 ? ((uEj - 0.5) / 0.5) ** 2 * 170 : 0;
  const shot = fInj < 1 ? fInj : 1;
  const cushion = 5;
  const xTipFwd = xb0 + cushion;
  const recover = smooth(clamp(uCool / 0.7, 0, 1));
  const xTip = xTipFwd + t.stroke * (1 - shot) - t.stroke * 0.04 * smooth(uPack) + t.stroke * 1.04 * recover - (uPack > 0 || uCool > 0 ? 0 : 0);
  const xTipAdj = Math.max(xTipFwd - t.stroke * 0.04, xTip);
  const turns = recover * 6;
  const hM = hc + 30;
  const top = y0 - hM;
  const bot = y0 + hM;
  const xMP = 166 - open;
  const g: Shape[] = [];

  // machine bed and tie bars
  g.push(box(8, y0 + hc + 54, 744, 14, 'frame', { stroke: 'edge' }), box(250, y0 + hc + 54, 76, 14, 'bg', { stroke: 'edge', w: 0.8 }));
  for (const sgn of [-1, 1]) g.push(box(14, y0 + sgn * (hc + 42) - 4, xFix + 18 - 14 + 8, 8, 'steel', { cyl: 'x', stroke: 'edge', w: 0.8 }));
  // clamp unit: cylinder, rod, platens
  g.push(
    box(14, y0 - hc - 52, 16, 2 * hc + 104, 'frame', { stroke: 'edge' }),
    box(30, y0 - 30, 44, 60, 'steel', { cyl: 'x', stroke: 'edge' }),
    box(74, y0 - 10, Math.max(0, xMP - 74), 20, 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 }),
    box(xMP, y0 - hc - 52, 20, 2 * hc + 104, 'frame', { stroke: 'edge' }),
    box(xFix, y0 - hc - 52, 18, 2 * hc + 104, 'frame', { stroke: 'edge' }),
  );
  // moving half with core, ejector window and pin bores
  const xm = -open;
  const xWin = xMP + 24;
  const coreFace = xPl + d - w + xm;
  const yPins = [y0 - (hc - w) * 0.55, y0 + (hc - w) * 0.55];
  const winW = 12 + ejMax;
  g.push(
    poly(
      [P(xMP + 20, top), P(xPl + xm, top), P(xPl + xm, y0 - (hc - w)), P(coreFace, y0 - (hc - w)), P(coreFace, y0 + (hc - w)), P(xPl + xm, y0 + (hc - w)), P(xPl + xm, bot), P(xMP + 20, bot)],
      'die',
      { holes: [rect(xWin, y0 - hc + 8, winW, 2 * hc - 16), ...yPins.map((yy) => rect(xWin + winW, yy - 2.6, coreFace - xWin - winW, 5.2))], stroke: 'edge', w: 1.1, at: P(xMP + 20, top) },
    ),
  );
  for (const yy of [y0 - hc - 14, y0 + hc + 14]) g.push(circ(P(xPl + xm - 22, yy), 4, 'fluid', { stroke: 'edge', w: 0.7 }));
  g.push(circ(P(coreFace - 12, y0), 4, 'fluid', { stroke: 'edge', w: 0.7 }));
  // ejector plate and pins
  g.push(box(xWin + ejPush, y0 - hc + 10, 10, 2 * hc - 20, 'steel', { stroke: 'edge', w: 0.9 }));
  for (const yy of yPins) g.push(box(xWin + 10 + ejPush, yy - 2, coreFace - xWin - 10, 4, 'steel', { stroke: 'edge', w: 0.7 }));
  // fixed half with cavity and sprue
  const sprue = [P(xPl + d, y0 - 3.6), P(xFix + 12, y0 - 2.4), P(xFix + 12, y0 + 2.4), P(xPl + d, y0 + 3.6)];
  g.push(
    poly([P(xPl, top), P(xFix, top), P(xFix, bot), P(xPl, bot), P(xPl, y0 + hc), P(xPl + d, y0 + hc), P(xPl + d, y0 - hc), P(xPl, y0 - hc)], 'die2', { holes: [sprue], stroke: 'edge', w: 1.1 }),
    ...[y0 - hc - 14, y0 + hc + 14, y0 - hc * 0.5, y0 + hc * 0.5].map((yy) => circ(P(xPl + d + 14, yy), 4, 'fluid', { stroke: 'edge', w: 0.7 })),
  );

  // the shot: sprue, disc and rim, frozen skin grows from both mould walls
  const U = (i: number): Pt[] => [P(xPl, y0 - hc + i), P(xPl + d - i, y0 - hc + i), P(xPl + d - i, y0 + hc - i), P(xPl, y0 + hc - i), P(xPl, y0 + hc - w + i), P(xPl + d - w + i, y0 + hc - w + i), P(xPl + d - w + i, y0 - hc + w - i), P(xPl, y0 - hc + w - i)];
  const partDx = xm + ejPush;
  const partShapes: Shape[] = [];
  const meltPart = (pts: Pt[]) => pts.map((q) => P(q.x + partDx, q.y + fall));
  const solidAll = p >= tl.end('cool') - 1e-9;
  if (shot > 0) {
    const fr = trayFill(t, shot);
    const fill: Fill = 'polymelt';
    if (shot >= 1) {
      partShapes.push(poly(meltPart(U(0)), skin > 0 || solidAll ? 'polymer' : fill, { stroke: 'edge', w: 0.9 }));
      if (!solidAll && skin < 0.5) partShapes.push(poly(meltPart(U(w * skin)), fill));
    } else {
      partShapes.push(box(xPl + d - w, y0 - fr.r, w, 2 * fr.r, fill, { stroke: 'edge', w: 0.8 }));
      if (fr.l > 0) for (const sg of [-1, 1]) partShapes.push(box(xPl + d - w - fr.l, sg < 0 ? y0 - hc : y0 + hc - w, fr.l, w, fill, { stroke: 'edge', w: 0.8 }));
    }
    partShapes.push(poly(meltPart(sprue.map((q) => P(q.x, q.y))), solidAll || (shot >= 1 && skin > 0.15) ? 'polymer' : fill, { stroke: 'edge', w: 0.7 }));
  }
  g.push(clipTo(rect(0, 0, W, y0 + hc + 54), partShapes));

  // injection unit: nozzle, barrel, screw, hopper, drive
  const melt = poly([P(xNoz, y0 - 2.4), P(xb0, y0 - R), P(xb0 + 240, y0 - R), P(xb0 + 240, y0 + R), P(xb0, y0 + R), P(xNoz, y0 + 2.4)], 'polymelt');
  g.push(melt, clipTo(rect(xb0 + 200, y0 - R, xDrive - xb0 - 200, 2 * R), [box(xb0 + 200, y0 - R, xDrive - xb0 - 200, 2 * R, 'pellet'), ...scatter(xb0 + 200, y0 - R, xDrive - xb0 - 200, 2 * R, 5.5, 3).map((q, i) => circ(P(xb0 + 200 + mod(q.x - xb0 - 200 - turns * 9 - (xTipAdj - xTipFwd) * 0.3, xDrive - xb0 - 200), q.y), 2.2 + hash(i) * 0.6, 'pellet', { stroke: 'edge', w: 0.4 }))]));
  g.push(clipTo(rect(xTipAdj, y0 - R - 2, xDrive - xTipAdj, 2 * R + 4), screw(xTipAdj, xTipAdj + (xDrive - xTipFwd) + 2, y0, R - 0.6, turns, { dir: -1, pitch: 2 * R, r0: R * 0.5, r1: R * 0.78 })));
  g.push(box(xTipAdj + 4, y0 - R + 1, 6, 2 * R - 2, 'steel', { stroke: 'edge', w: 0.7 }));
  for (const sg of [-1, 1]) {
    const wall = [P(xNoz, y0 + sg * 2.4), P(xNoz, y0 + sg * 8), P(xb0, y0 + sg * (R + 12)), P(xDrive, y0 + sg * (R + 12)), P(xDrive, y0 + sg * R), P(xb0, y0 + sg * R)];
    g.push(poly(wall.filter((q) => !(sg < 0 && q.x > 604 && q.x < 636 && Math.abs(q.y - y0) > R)), sg < 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1 }));
  }
  g.push(box(606, y0 - R - 12.5, 28, 13, 'pellet'), ...hopper(620, y0 - R - 12, 56, 50, turns * 0.08 + p * 0.3), ...heaterBands(xb0 + 10, 600, y0 - R - 12, y0 + R + 12, 5, 7));
  g.push(box(xDrive, y0 - 40, 82, 80, 'frame', { stroke: 'edge' }), box(xDrive + 8, y0 - 26, 30, 52, 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 }));
  g.push(axis(P(10, y0), P(750, y0)));
  if (turns > 0 && recover < 1) g.push(...rotArrow(P(xDrive + 60, y0), 22, -2.4, -0.7));
  // forces
  if (shot > 0 && p < tl.end('cool')) {
    g.push(vec(P(36, y0), P(72, y0), 'force', undefined, 2.6), txt(34, y0 - 40, `F = ${fmtScaled(scaleForce(F), 3)}`, 'start'));
  }
  if (fInj > 0 && fInj < 1) g.push(vec(P(xDrive + 70, y0 + 48), P(xDrive + 20, y0 + 48), 'force', undefined, 2.2));
  if (uCool > 0 && recover < 1) g.push(vec(P(xDrive - 84, y0 + R + 34), P(xDrive - 48, y0 + R + 34), 'velocity', undefined, 1.4), txt(xDrive - 42, y0 + R + 38, 'turns, retracts', 'start', 'note'));
  g.push(
    lead(P(xPl + d - w / 2, y0 - hc * 0.4), P(xPl + 30, 14), 'Cavity (fixed half)', 'start'),
    lead(P(xPl + xm - 30, top + 8), P(xPl - 106, 14), 'Core (moving half)', 'end'),
    lead(P(xWin + 5 + ejPush, y0 + hc - 14), P(xMP - 8, y0 + hc + 30), 'Ejector', 'end'),
    lead(P(xb0 + 150, y0 - R - 12), P(xb0 + 120, 14), 'Heater bands', 'middle'),
    lead(P(xb0 + 110, y0 + R - 6), P(xb0 + 76, y0 + R + 36), 'Reciprocating screw', 'middle'),
  );

  // panels
  const panelY = y0 + hc + 74;
  const H = panelY + 150;
  const ts = Array.from({ length: 121 }, (_, i) => (tCycle * i) / 120);
  const pressure = plotPanel(10, panelY, 244, 142, 'Cavity pressure (shape qualitative)', {
    x: [0, tCycle],
    y: [0, pInj * 1.22],
    xLabel: 'time, s',
    yLabel: 'p, MPa',
    xTicks: niceTicks(tCycle, 4),
    yTicks: niceTicks(pInj * 1.1, 3),
    curves: [{ pts: ts.map((q) => [q, pc(q)]), color: 'force' }],
    hRef: [[pInj, `p_inj = ${fmt(pInj, 3)} MPa`]],
    live: [{ at: [tNow, pc(tNow)], text: '' }],
  });
  const xis = Array.from({ length: 41 }, (_, i) => i / 40);
  const tTicks: [number, string][] = [];
  const lo = Math.min(wm.T0, wm.Tw);
  const hi = Math.max(wm.T0, wm.Tw);
  for (let q = Math.ceil(lo / 50) * 50; q <= hi + 1; q += 50) tTicks.push([q, String(q)]);
  const profile = plotPanel(262, panelY, 244, 142, `Temperature across the wall, s = ${fmt(s, 3)} mm`, {
    x: [0, s],
    y: [lo - 12, hi + 18],
    xLabel: 'x, mm',
    yLabel: 'T, °C',
    xTicks: [[0, '0'], [s / 2, fmt(s / 2, 2)], [s, fmt(s, 3)]],
    yTicks: tTicks,
    curves: [
      ...[0.02, 0.06, 0.12].map((fo) => ({ pts: xis.map((xi) => [xi * s, wallTemp(wm, xi, fo)] as [number, number]), color: 'muted' as Fill, w: 1, dash: '3 3' })),
      { pts: xis.map((xi) => [xi * s, fInj < 1 ? wm.T0 : wallTemp(wm, xi, Fo)] as [number, number]), color: wm.heating ? 'force' : 'velocity', w: 1.9 },
    ],
    hRef: [[wm.Tsolid, '']],
    live: [{ at: [s / 2, fInj < 1 ? wm.T0 : wallTemp(wm, 0.5, Fo)], text: degC(fInj < 1 ? wm.T0 : wallTemp(wm, 0.5, Fo)), anchor: fInj < 1 ? 'end' : 'start', dx: fInj < 1 ? -8 : 8, dy: fInj < 1 ? -7 : 16 }],
  });
  profile.push(txt(498, panelY + 26, wm.heating ? `cures above ${degC(wm.Tsolid)}` : `solid below ${degC(wm.Tsolid)}`, 'end', 'note'));
  // projected area and clamp force
  const fx = 514;
  const rA = 44;
  const pNow = pc(tNow);
  const clamp3: Shape[] = [
    circ(P(fx + 64, panelY + 84), rA, 'polymer', { stroke: 'edge' }),
    circ(P(fx + 64, panelY + 84), rA * Math.sqrt(clamp(pNow / pInj, 0, 1)), 'force', { op: 0.25 }),
    axis(P(fx + 64 - rA - 8, panelY + 84), P(fx + 64 + rA + 8, panelY + 84)),
    axis(P(fx + 64, panelY + 84 - rA - 8), P(fx + 64, panelY + 84 + rA + 8)),
    txt(fx + 124, panelY + 46, `A_proj = ${fmt(A, 4)} cm²`, 'start'),
    txt(fx + 124, panelY + 64, `p = ${fmt(pNow, 3)} MPa now`, 'start'),
    txt(fx + 124, panelY + 86, `p·A = ${fmtScaled(scaleForce(pNow * A * 100), 3)}`, 'start'),
    txt(fx + 124, panelY + 108, `F_clamp = ${fmtScaled(scaleForce(F), 3)}`, 'start', 'title'),
    txt(fx + 124, panelY + 124, `= ${fmt(F / 9810, 3)} t press`, 'start', 'note'),
  ];
  return {
    H,
    shapes: [...g, ...pressure, ...profile, ...inset(fx, panelY, 236, 142, 'Opening force on the mould', clamp3)],
    view: 'Section through clamp unit, mould and injection unit',
    scale: 'Schematic, tray wall enlarged',
    phase: tl.at(p).name,
    stages: [
      ['Inject', tl.end('inject')],
      ['Pack', tl.end('pack')],
      ['Cool, plasticate', tl.end('cool')],
      ['Open', tl.end('open')],
      ['Eject', 1],
    ],
    hud: [
      ['Cycle time', `${fmt(tNow, 3)} of ${fmt(tCycle, 3)} s (t_cool + 4 s)`],
      ['Clamp force', `${fmtScaled(scaleForce(F), 3)} = ${fmt(F / 9810, 3)} t`],
      ['Mid-plane', fInj < 1 ? `${degC(wm.T0)} melt` : `${degC(wallTemp(wm, 0.5, Fo))}, skin ${fmt(skin * 2 * 100, 3)} % of s`],
      ['Output', `${fmt(3600 / tCycle, 3)} shots/h`],
    ],
    probe: { rigid: { mouldDepth: d, wall: w } },
  };
}

// ───────────────────────────── extrusion blow moulding ─────────────────────────────

function blowMoulding(v: Values, m: Material, p: number): PlasticDrawing {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const pb = num(v, 'pBlow');
  const s = num(v, 'sWall');
  const F = pb * A * 100;
  const tCool = (0.18 * s * s) / pd.alphaTh;
  const Rb = clamp(36 + Math.sqrt(A) * 2.1, 44, 86);
  const wp = 6;
  const { H, Rp } = BLOW;
  const cx = 224;
  const yT = 62;
  const yDie = 44;
  const uExt = blowTimeline.u(p, 'extrude');
  const uClose = blowTimeline.e(p, 'close');
  const uBlow = blowTimeline.e(p, 'blow');
  const uCool = blowTimeline.u(p, 'cool');
  const uOpen = blowTimeline.e(p, 'open');
  const G = Rb + 34;
  const gap = (1 - uClose) * G + uOpen * G;
  const cav = bottleProfile(Rb, wp);
  const silhouette = 2 * cav.slice(1).reduce((a, q, i) => a + ((q.x + cav[i].x) / 2) * (q.y - cav[i].y), 0);
  const k = Math.sqrt(silhouette / (A * 100));
  const enlarge = wp / (s * k);
  const yPocket = H + 8;
  const g: Shape[] = [];
  // mould halves
  for (const sg of [-1, 1] as const) {
    const X = (r: number) => cx + sg * (gap + r);
    const pts = [P(X(Rb + 46), yT), ...cav.map((q) => P(X(q.x), yT + q.y)), P(X(0), yT + H), P(X(0), yT + yPocket), P(X(wp + 3), yT + yPocket), P(X(wp + 3), yT + H + 30), P(X(0), yT + H + 30), P(X(0), yT + H + 42), P(X(Rb + 46), yT + H + 42)];
    g.push(poly(pts, sg < 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1, at: P(X(Rb + 46), yT) }));
    for (const yy of [40, 90, 140]) g.push(circ(P(X(Rb + 22), yT + yy), 4.2, 'fluid', { stroke: 'edge', w: 0.7 }));
  }
  // die head with mandrel and air channel
  g.push(
    box(cx - Rp - 40, 4, 2 * Rp + 80, yDie - 4, 'die', { stroke: 'edge', w: 1.1 }),
    poly([P(cx - Rp + wp, 4), P(cx + Rp - wp, 4), P(cx + Rp - wp, yDie), P(cx - Rp + wp, yDie)], 'steel', { stroke: 'edge', w: 1 }),
    box(cx - 3, 4, 6, yDie - 2, 'bg', { stroke: 'edge', w: 0.6 }),
    box(cx - Rp, 4, wp, yDie - 4, 'polymelt'),
    box(cx + Rp - wp, 4, wp, yDie - 4, 'polymelt'),
  );
  // parison / bottle
  const solid = uOpen > 0 ? 1 : uCool;
  const fill = meltFill(solid * 0.95 + (uOpen > 0 ? 0.05 : 0));
  const shapes: Shape[] = [];
  if (uClose <= 0) {
    const yF = yDie + uExt * (yT + H + 30 - yDie);
    for (const sg of [-1, 1]) shapes.push(box(cx + (sg < 0 ? -Rp : Rp - wp), yDie, wp, Math.max(0, yF - yDie), 'polymelt', { stroke: 'edge', w: 0.8 }));
    // extruded material markers move down with the parison
    for (let yy = mod(uExt * (yT + H + 30 - yDie), 14) + yDie; yy < yF - 2; yy += 14) for (const sg of [-1, 1]) shapes.push(line([P(cx + sg * (Rp - wp), yy), P(cx + sg * Rp, yy)], 'edge', 0.6, { op: 0.45 }));
    if (uExt > 0) shapes.push(vec(P(cx + Rp + 12, yF - 34), P(cx + Rp + 12, yF - 8), 'velocity', undefined, 1.4));
  } else {
    const c = uBlow > 0 ? 1 : clamp(1 - gap / Rp, 0, 1);
    const f0 = blowFrame(Rb, wp, uBlow);
    const straight = (q: Pt, i: number, inner: boolean) => P(lerp(inner ? Rp - wp : Rp, q.x, c), lerp(f0.outer[i].y, q.y, 1));
    const outer = uBlow > 0 ? f0.outer : f0.outer.map((q, i) => straight(q, i, false));
    const innerR = uBlow > 0 ? f0.inner : f0.inner.map((q, i) => straight(q, i, true));
    const half = (pts: Pt[], sg: number) => pts.map((q) => P(cx + sg * q.x, yT + q.y));
    const last = outer[outer.length - 1];
    const lastIn = innerR[innerR.length - 1];
    const body = [...half(outer, -1), P(cx, yT + last.y), ...half(outer, 1).reverse()];
    const hole = [...half(innerR, -1), P(cx, yT + Math.min(lastIn.y, last.y - 0.5)), ...half(innerR, 1).reverse()];
    // moil between die and mould and the flattened tail in the pocket
    const tailW = lerp(Rp, wp, c);
    shapes.push(
      poly(body, fill, { holes: [hole], stroke: 'edge', w: 0.9 }),
      ...[-1, 1].map((sg) => box(cx + (sg < 0 ? -Rp : Rp - wp), yDie, wp, yT - yDie, fill, { stroke: 'edge', w: 0.8 })),
      box(cx - tailW, yT + H, 2 * tailW, 30, fill, { stroke: 'edge', w: 0.8 }),
    );
    if (uBlow > 0.02 && uCool < 1) {
      for (const i of [24, 40, 56]) {
        const q = innerR[i];
        if (q.x > Rp) for (const sg of [-1, 1]) shapes.push(vec(P(cx + sg * Math.max(6, q.x - 24), yT + q.y), P(cx + sg * (q.x - 1.5), yT + q.y), 'velocity', undefined, 1.1));
      }
    }
  }
  g.push(...shapes);
  if (uBlow > 0 && uCool < 1) g.push(...flow([P(cx, 6), P(cx, yT + 70)], p * 900, { gap: 16, len: 6, stroke: 'velocity', w: 1.2 }));
  g.push(axis(P(cx, 0), P(cx, yT + H + 52)));
  g.push(
    lead(P(cx - Rp - 20, 24), P(cx - Rp - 66, 18), 'Die head', 'end'),
    lead(P(cx - Rb - gap - 30, yT + 120), P(Math.max(40, cx - Rb - gap - 30), yT + H + 66), 'Mould half', 'middle'),
    lead(P(cx + gap + wp + 1, yT + H + 20), P(cx + 60, yT + H + 66), 'Pinch-off, flash', 'start'),
  );
  if (uBlow > 0 && uOpen === 0) g.push(lead(P(cx, yT + 70), P(cx + Rp + 50, 24), `Air, p = ${fmt(pb, 3)} MPa`, 'start'));
  if (uClose > 0 && uOpen < 1) g.push(vec(P(cx - Rb - gap - 96, yT + 100), P(cx - Rb - gap - 56, yT + 100), 'force', undefined, 2.2), vec(P(cx + Rb + gap + 96, yT + 100), P(cx + Rb + gap + 56, yT + 100), 'force', undefined, 2.2));
  g.push(dim(P(cx - Rb, yT + H + 46), P(cx + Rb, yT + H + 46), -8, `Ø ${fmt((2 * Rb) / k, 3)} mm`));
  g.push(...scaleBar(452, 388, k, 70));

  // panels: wall thickness along the height and cooling of the wall
  const f = blowFrame(Rb, wp, uBlow);
  const hMm = H / k;
  // the last nodes lie in the pinch weld, which the pinch-off thickens: leave them out
  const body = f.target.map((q) => q.x > 2.5 * wp);
  const tMm = f.t.map((q, i) => (body[i] ? (q / wp) * s : NaN));
  const iMin = tMm.reduce((b, q, i) => (Number.isFinite(q) && (!Number.isFinite(tMm[b]) || q < tMm[b]) ? i : b), 0);
  const thick = plotPanel(482, 8, 268, 196, 'Wall thickness along the bottle', {
    x: [0, hMm],
    y: [0, s * 1.25],
    xLabel: 'height from the neck, mm',
    yLabel: 'wall t, mm',
    xTicks: niceTicks(hMm, 3),
    yTicks: niceTicks(s * 1.2, 3),
    curves: [
      { pts: f.outer.map((q, i) => [q.y / k, tMm[i]] as [number, number]).filter((q) => Number.isFinite(q[1])), color: 'velocity', w: 1.9 },
      { pts: [[0, s], [hMm, s]], color: 'muted', w: 1, dash: '4 3', label: 'parison', at: 0, anchor: 'start', dy: -5 },
    ],
    live: uBlow > 0 ? [{ at: [f.outer[iMin].y / k, tMm[iMin]], text: `t_min ${fmt(tMm[iMin], 3)} mm`, anchor: 'end', dx: -6, dy: -10 }] : [],
  });
  const wm = wallModel(pd, m.Tm);
  const cool = coolingPanel(482, 212, 268, 180, 'Mid-plane temperature of the wall', wm, s, pd.alphaTh, uCool > 0 || uOpen > 0 ? uCool * tCool * 1.0 + uOpen * 0.25 * tCool : null, tCool);
  const minT = tMm[iMin];
  return {
    H: 400,
    shapes: [...g, ...thick, ...cool],
    view: 'Section through die head, parison and split mould',
    scale: `Wall thickness enlarged ${fmt(enlarge, 2)}×`,
    phase: blowTimeline.at(p).name,
    stages: [
      ['Extrude', blowTimeline.end('extrude')],
      ['Close', blowTimeline.end('close')],
      ['Blow', blowTimeline.end('blow')],
      ['Cool', blowTimeline.end('cool')],
      ['Open', 1],
    ],
    hud: [
      ['Clamp force', `p·A = ${fmt(pb, 3)} MPa × ${fmt(A, 4)} cm² = ${fmtScaled(scaleForce(F), 3)}`],
      ['Blow-up ratio', `${fmt(Rb / Rp, 3)} (body Ø / parison Ø)`],
      ['Thinnest wall', `${fmt(uBlow > 0 ? minT : s, 3)} mm`],
      ['Cooling time', `${fmt(tCool, 3)} s`],
    ],
    probe: blowProbe(Rb, wp, p, cx, yT),
  };
}

/** Drawn wall of the parison while it is shut in the mould (volume must stay constant). */
function blowProbe(Rb: number, wp: number, p: number, cx: number, yT: number): FrameProbe {
  if (blowTimeline.u(p, 'close') < 1 || blowTimeline.u(p, 'open') > 0) return { rigid: { mouldNeck: BLOW.Rp } };
  const f = blowFrame(Rb, wp, blowTimeline.e(p, 'blow'));
  const last = f.outer[f.outer.length - 1];
  const lastIn = f.inner[f.inner.length - 1];
  const pts = [...f.outer.map((q) => P(cx + q.x, yT + q.y)), P(cx, yT + last.y), P(cx, yT + lastIn.y), ...[...f.inner].reverse().map((q) => P(cx + q.x, yT + q.y))];
  return { material: [{ pts, kind: 'revolve', axisX: cx }], conserving: true, rigid: { mouldNeck: BLOW.Rp } };
}

// ───────────────────────────── vacuum thermoforming ─────────────────────────────

function thermoforming(v: Values, m: Material, p: number): PlasticDrawing {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const dp = num(v, 'pVac');
  const s = num(v, 'sWall');
  const F = dp * A * 100;
  const tCool = (0.18 * s * s) / pd.alphaTh;
  const a = clamp(70 + Math.sqrt(A) * 4.2, 80, 170);
  const aMm = (Math.sqrt(A) * 10) / 2;
  const k = a / aMm;
  const t0 = clamp(s * k, 2.4, 12);
  const enlarge = t0 / (s * k);
  const f = thermoFrame(a, t0, p);
  const cx = 380;
  const y0 = 104;
  const H = f.H;
  const g: Shape[] = [];
  // female mould with vacuum holes, on a vacuum box
  const holes = [P(a - 3, H - 3), P(a * 0.5, H), P(0, H)];
  const yB = y0 + H + 20;
  const holeXs = [-1, 1].flatMap((sg) => holes.filter((_, i) => sg > 0 || i < 2).map((q) => cx + sg * q.x));
  g.push(
    poly([P(cx - a - 60, y0), P(cx - a, y0), P(cx - a, y0 + H), P(cx + a, y0 + H), P(cx + a, y0), P(cx + a + 60, y0), P(cx + a + 60, yB), P(cx - a - 60, yB)], 'die', {
      holes: holeXs.map((x) => rect(x - 1.5, y0 + H, 3, 20)),
      stroke: 'edge',
      w: 1.1,
    }),
    poly([P(cx - a - 60, yB), P(cx + a + 60, yB), P(cx + a + 60, yB + 26), P(cx - a - 60, yB + 26)], 'frame', { holes: [rect(cx - a - 50, yB, 2 * a + 100, 18)], stroke: 'edge' }),
    box(cx + a + 60, yB + 4, 40, 12, 'steel', { cyl: 'x', stroke: 'edge', w: 0.9 }),
  );
  if (f.vacuum) {
    g.push(...flow([P(cx + a + 30, yB + 10), P(cx + a + 98, yB + 10)], p * 400, { gap: 14, len: 6, stroke: 'velocity' }));
    for (const x of holeXs) g.push(...flow([P(x, y0 + H - 2), P(x, yB + 8)], p * 300, { gap: 10, len: 4, stroke: 'velocity', w: 1 }));
  }
  // sheet: lower surface on the mould side, clamped flange
  const R = (q: Pt, sg: number) => P(cx + sg * q.x, y0 + q.y);
  const lowR = f.lower.map((q) => R(q, 1));
  const upR = f.upper.map((q) => R(q, 1));
  const lowL = f.lower.map((q) => R(q, -1)).reverse();
  const upL = f.upper.map((q) => R(q, -1)).reverse();
  const fl = 52;
  const lower = [P(cx - a - fl, y0), ...lowL.slice(0, -1), ...lowR, P(cx + a + fl, y0)];
  // where the sheet already lies on the side wall it bends over the rim edge
  const bend = f.upper[f.upper.length - 1].y > -t0 + 0.5;
  const upper = [P(cx - a - fl, y0 - t0), ...(bend ? [P(cx - a, y0 - t0)] : []), ...upL.slice(0, -1), ...upR, ...(bend ? [P(cx + a, y0 - t0)] : []), P(cx + a + fl, y0 - t0)];
  const sheetFill: Fill = meltFill(1 - f.heat);
  g.push(poly([...lower, ...[...upper].reverse()], sheetFill, { stroke: 'edge', w: 0.9 }));
  // clamp frame on the flange
  for (const sg of [-1, 1]) g.push(box(cx + sg * (a + 8) - (sg < 0 ? fl - 8 : 0), y0 - t0 - 14, fl - 8, 14, 'steel', { stroke: 'edge' }));
  // heater (slides out before the draw)
  const hx = f.heaterOff * (2 * a + 180);
  const hy = y0 - t0 - 62;
  g.push(box(cx - a - 30 + hx, hy - 16, 2 * a + 60, 16, 'frame', { stroke: 'edge' }));
  for (let x = cx - a - 18; x <= cx + a + 18; x += 14) g.push(circ(P(x + hx, hy + 3), 3.4, 'heat', { stroke: 'edge', w: 0.6 }));
  if (f.phase === 'heat') for (let x = cx - a + 6; x < cx + a; x += 34) g.push(line([0, 1, 2, 3, 4, 5, 6].map((i) => P(x + 3 * Math.sin(i * 1.6 + p * 40), hy + 12 + i * 5)), 'heat', 1, { op: 0.8 }));
  // atmospheric pressure on the free span
  if (f.vacuum && f.draw < 1) {
    const freeIdx = f.t.map((q, i) => (Math.abs(q - f.tFree) < 1e-9 ? i : -1)).filter((i) => i >= 0);
    const n = freeIdx.length;
    for (const i of n > 4 ? [freeIdx[Math.round(n * 0.3)], freeIdx[Math.round(n * 0.75)]] : []) {
      const q = f.upper[i];
      for (const sg of [-1, 1]) g.push(vec(P(cx + sg * q.x, y0 + q.y - 26), P(cx + sg * q.x, y0 + q.y - 2), 'force', undefined, 1.3));
    }
  }
  g.push(axis(P(cx, y0 - t0 - 90), P(cx, y0 + H + 56)));
  g.push(
    dim(P(cx - a, yB + 28), P(cx + a, yB + 28), -5, `${fmt((2 * a) / k, 3)} mm`),
    dim(P(cx + a + 60, y0), P(cx + a + 60, y0 + H), 16, `${fmt(H / k, 3)} mm`),
    lead(P(cx - a - fl + 20, y0 - t0 - 10), P(cx - a - fl - 12, y0 - t0 - 40), 'Clamp frame', 'end'),
    lead(P(cx - a - 40, y0 + 30), P(cx - a - 90, y0 + 70), 'Mould', 'end'),
    lead(P(cx + a + 97, yB + 10), P(cx + a + 116, yB + 14), `Vacuum, Δp = ${fmt(dp, 3)} MPa`, 'start'),
  );
  if (f.draw >= 1) {
    const i = f.t.indexOf(Math.min(...f.t));
    g.push(lead(R(f.lower[i], 1), P(cx + a * 0.25, y0 + H * 0.45), `t_min = ${fmt((f.t[i] / t0) * s, 3)} mm`, 'start'));
  }
  if (f.heaterOff < 1) g.push(lead(P(cx + a + 10 + hx, hy - 8), P(cx + a + 70 + hx, hy - 30), 'Radiant heater', 'start'));
  g.push(...scaleBar(cx - a - 72, 224, k, 80));

  // panels
  const panelY = 258;
  const sPos = (pts: Pt[]) => pts.reduce<number[]>((acc, q, i) => [...acc, i === 0 ? 0 : acc[i - 1] + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y)], []);
  const sp = sPos(f.lower);
  const Ltot = (a + H) / k;
  const thick = plotPanel(10, panelY, 366, 156, 'Wall thickness from the centre to the rim', {
    x: [0, Ltot * 1.02],
    y: [0, s * 1.25],
    xLabel: 'distance along the part from the centre, mm',
    yLabel: 'wall t, mm',
    xTicks: niceTicks(Ltot, 4),
    yTicks: niceTicks(s * 1.2, 3),
    curves: [{ pts: f.lower.map((_, i) => [sp[i] / k, (f.t[i] / t0) * s]), color: 'velocity', w: 1.9 }],
    hRef: [[s, `t₀ = ${fmt(s, 3)} mm`]],
  });
  const qs = Array.from({ length: 41 }, (_, i) => i / 40);
  const tf = qs.map((q) => (drapeSheet(a, H, t0, q, 10, 7).tFree / t0) * s);
  const free = plotPanel(384, panelY, 366, 156, 'Thickness of the free span during the draw', {
    x: [0, 1],
    y: [0, s * 1.25],
    xLabel: 'draw progress',
    yLabel: 'free t, mm',
    xTicks: [[0, '0'], [0.4, 'bottom'], [0.65, 'wall'], [1, '1']],
    yTicks: niceTicks(s * 1.2, 3),
    curves: [{ pts: qs.map((q, i) => [q, tf[i]]), color: 'velocity', w: 1.9 }],
    live: [{ at: [f.draw, (f.tFree / t0) * s], text: `${fmt((f.tFree / t0) * s, 3)} mm`, anchor: f.draw > 0.7 ? 'end' : 'start', dx: f.draw > 0.7 ? -8 : 7, dy: f.draw > 0.7 ? 14 : -8 }],
  });
  const area = sp[sp.length - 1] / a;
  return {
    H: 422,
    shapes: [...g, ...thick, ...free],
    view: 'Cross-section of a long tray (plane strain)',
    scale: enlarge > 1.05 ? `Sheet thickness enlarged ${fmt(enlarge, 2)}×` : 'To scale',
    phase: f.phase,
    stages: [
      ['Heat', 0.3],
      ['Heater out', 0.37],
      ['Vacuum draw', 0.8],
      ['Cool', 1],
    ],
    hud: [
      ['Vacuum force', `Δp·A = ${fmt(dp, 3)} MPa × ${fmt(A, 4)} cm² = ${fmtScaled(scaleForce(F), 3)}`],
      ['Area stretch', `${fmt(f.draw > 0 ? area : 1, 3)}, mean t = ${fmt(s / (f.draw > 0 ? area : 1), 3)} mm`],
      ['Thinnest wall', `${fmt((Math.min(...f.t) / t0) * s, 3)} mm (sheet sticks where it touches)`],
      ['Cooling time', `${fmt(tCool, 3)} s`],
    ],
    probe: { material: [{ pts: [...lower, ...[...upper].reverse()], kind: 'plane' }], conserving: true },
  };
}

// ───────────────────────────── single-screw extruder ─────────────────────────────

function extruderSolve(v: Values, pd: PolymerData) {
  const D = num(v, 'Dscrew') / 1000;
  const L = num(v, 'Lscrew') / 1000;
  const H = num(v, 'Hchan') / 1000;
  const th = num(v, 'thetaHelix') * DEG;
  const N = num(v, 'Nscrew') / 60;
  const dp = num(v, 'pDieExt');
  const Qd = 0.5 * Math.PI * Math.PI * D * D * N * H * Math.sin(th) * Math.cos(th) * 1e6;
  const kP = ((Math.PI * D * H ** 3 * Math.sin(th) ** 2) / (12 * pd.etaRef * L)) * 1e12;
  return { Qd, kP, dp, Qp: kP * dp, Q: Math.max(0, Qd - kP * dp), Vb: Math.PI * D * N * Math.cos(th) * 1000 };
}

function extruder(v: Values, m: Material, p: number): PlasticDrawing {
  const pd = polyOf(m);
  const e = extruderSolve(v, pd);
  const D = num(v, 'Dscrew');
  const Hc = num(v, 'Hchan');
  const th = num(v, 'thetaHelix') * DEG;
  const N = num(v, 'Nscrew');
  const B = num(v, 'dieSwell');
  const y0 = 92;
  const R = 26;
  const k = (2 * R) / D;
  const xb0 = 66;
  const xb1 = 556;
  const time = 8 * p;
  const turns = (N / 60) * time;
  const pitch = 2 * Math.PI * R * Math.tan(th);
  const hPx = clamp(Hc * k, 1.6, R * 0.5);
  const r1 = R - hPx;
  const r0 = Math.max(R * 0.36, R - 3 * hPx);
  const rd = R * 0.4;
  const xDie = 640;
  const dieMm = (2 * rd) / k;
  const extMm = dieMm * B;
  const vExt = (e.Q * 1000) / ((Math.PI * extMm * extMm) / 4);
  const g: Shape[] = [];
  // drive, barrel, zones
  g.push(box(10, y0 - 40, 50, 80, 'frame', { stroke: 'edge' }), box(60, y0 - 9, 8, 18, 'steel', { cyl: 'x', stroke: 'edge', w: 0.8 }));
  const zoneX = [xb0, 236, 396, xb1];
  g.push(box(xb0, y0 - R, xb1 - xb0, 2 * R, 'polymelt'));
  g.push(clipTo(rect(xb0, y0 - R, 236 - xb0 + 60, 2 * R), [box(xb0, y0 - R, 240, 2 * R, 'pellet'), ...scatter(xb0, y0 - R, 236 - xb0 + 60, 2 * R, 5.2, 7).filter((q) => q.x < 236 || hash(Math.round(q.x * 7 + q.y)) > (q.x - 236) / 60).map((q, i) => circ(P(xb0 + mod(q.x - xb0 + turns * pitch * 0.42, 236 - xb0 + 60), q.y), 2.1 + 0.6 * hash(i, 2), 'pellet', { stroke: 'edge', w: 0.4 }))]));
  g.push(...flow([P(400, y0), P(xb1 + 10, y0)], turns * pitch * 0.35, { gap: 26, len: 8, stroke: 'ink', w: 1, op: 0.5 }));
  g.push(...screw(xb0 + 2, xb1 - 2, y0, R - 0.6, turns, { pitch, r0, r1, dir: 1 }));
  for (const sg of [-1, 1]) g.push(box(xb0, sg < 0 ? y0 - R - 11 : y0 + R, xb1 - xb0, 11, sg < 0 ? 'die' : 'die2', { stroke: 'edge', w: 1.1, holes: sg < 0 ? [rect(86, y0 - R - 11, 28, 11)] : [] }));
  g.push(...hopper(100, y0 - R - 11, 60, 46, turns * 0.05), ...heaterBands(150, xb1, y0 - R - 11, y0 + R + 11, 6, 6));
  // breaker plate, adapter, die
  g.push(box(xb1, y0 - R - 4, 7, 2 * R + 8, 'steel', { stroke: 'edge', w: 0.9 }));
  for (let yy = y0 - R + 4; yy < y0 + R - 2; yy += 7) g.push(box(xb1 + 1.5, yy, 4, 2.4, 'polymelt'));
  for (const sg of [-1, 1]) g.push(poly([P(xb1 + 7, y0 + sg * R), P(xb1 + 7, y0 + sg * (R + 14)), P(xDie, y0 + sg * (R + 14)), P(xDie, y0 + sg * rd), P(xDie - 30, y0 + sg * rd), P(xb1 + 40, y0 + sg * R)], sg < 0 ? 'die2' : 'die', { stroke: 'edge', w: 1.1 }));
  g.push(poly([P(xb1 + 7, y0 - R), P(xb1 + 40, y0 - R), P(xDie - 30, y0 - rd), P(xDie, y0 - rd), P(xDie, y0 + rd), P(xDie - 30, y0 + rd), P(xb1 + 40, y0 + R), P(xb1 + 7, y0 + R)], 'polymelt'));
  // extrudate with die swell; material marks travel at the extrudate speed
  const re = rd * B;
  const xSw = xDie + rd * 2.2;
  const outline = [P(xDie, y0 - rd), P(xDie + rd * 0.8, y0 - re * 0.96), P(xSw, y0 - re), P(W + 10, y0 - re), P(W + 10, y0 + re), P(xSw, y0 + re), P(xDie + rd * 0.8, y0 + re * 0.96), P(xDie, y0 + rd)];
  const marks: Shape[] = [];
  const pxs = vExt * k;
  for (let x = xSw + mod(pxs * time, 22); x < W; x += 22) marks.push(line([P(x, y0 - re + 1), P(x, y0 + re - 1)], 'edge', 0.6, { op: 0.4 }));
  g.push(poly(outline, 'polymer', { stroke: 'edge', w: 0.9 }), ...marks);
  if (e.Q > 0) g.push(vec(P(W - 58, y0 + re + 16), P(W - 14, y0 + re + 16), 'velocity', undefined, 1.4), txt(W - 62, y0 + re + 20, `${fmt(vExt, 3)} mm/s`, 'end'));
  g.push(...rotArrow(P(35, y0), 30, 2.6, 4.2), axis(P(8, y0), P(W, y0)));
  // zone names
  const names = ['Feed', 'Compression', `Metering, L = ${fmt(num(v, 'Lscrew'), 3)} mm`];
  names.forEach((n, i) => {
    const a = zoneX[i];
    const b = zoneX[i + 1];
    g.push(line([P(a, y0 + R + 22), P(b, y0 + R + 22)], 'ink', 0.8), line([P(a, y0 + R + 18), P(a, y0 + R + 26)], 'ink', 0.8), line([P(b, y0 + R + 18), P(b, y0 + R + 26)], 'ink', 0.8), txt((a + b) / 2, y0 + R + 36, n, 'middle', 'note'));
  });
  g.push(
    lead(P(150, y0 - R - 8), P(196, 18), 'Heater bands', 'start'),
    lead(P(xb1 + 3, y0 - R), P(xb1 - 28, 18), 'Breaker plate', 'end'),
    lead(P(xDie - 10, y0 - rd - 6), P(xDie + 10, 18), `Die Ø ${fmt(dieMm, 3)} mm`, 'start'),
    dim(P(xb0 + 12, y0 - R), P(xb0 + 12, y0 + R), 0.1, ''),
    lead(P(W - 30, y0 - re), P(W - 20, y0 - re - 26), `Ø ${fmt(extMm, 3)} mm, B = ${fmt(B, 3)}`, 'end'),
  );
  // pressure along the machine (model: Δp builds up over the metering section)
  const pyB = 214;
  const pyT = 170;
  const pAt = (x: number) => (x <= 396 ? 0 : x <= xb1 + 40 ? (e.dp * (x - 396)) / (xb1 + 40 - 396) : x <= xDie ? e.dp * (1 - (x - xb1 - 40) / (xDie - xb1 - 40)) : 0);
  const xs = Array.from({ length: 121 }, (_, i) => xb0 + ((xDie + 20 - xb0) * i) / 120);
  const pk = (pyB - pyT) / Math.max(e.dp, 1e-6);
  g.push(
    poly([P(xb0, pyB), ...xs.map((x) => P(x, pyB - pAt(x) * pk)), P(xDie + 20, pyB)], 'force', { op: 0.14 }),
    line(xs.map((x) => P(x, pyB - pAt(x) * pk)), 'force', 1.6),
    line([P(xb0, pyT - 6), P(xb0, pyB), P(xDie + 40, pyB)], 'ink', 1),
    txt(xb0 + 6, pyT - 2, 'melt pressure p(x)', 'start', 'note'),
    txt(xb1 + 36, pyT - 6, `Δp = ${fmt(e.dp, 3)} MPa`, 'end'),
    txt(xDie + 44, pyB + 3, 'x', 'start', 'note'),
  );
  // panels: operating point, channel velocity profile
  const pShut = e.kP > 0 ? e.Qd / e.kP : Infinity;
  const xMax = Math.max(e.dp * 1.6, Math.min(pShut * 1.1, e.dp * 4), 1);
  const kDie = e.dp > 0 ? e.Q / e.dp : 0;
  const scr: [number, number][] = [[0, e.Qd], [Math.min(xMax, pShut), Math.max(0, e.Qd - e.kP * Math.min(xMax, pShut))]];
  const dieEnd = Math.min(xMax, kDie > 0 ? (e.Qd * 1.15) / kDie : xMax);
  const op = plotPanel(10, 236, 366, 156, 'Screw and die characteristics', {
    x: [0, xMax],
    y: [0, e.Qd * 1.2],
    xLabel: 'die head pressure Δp, MPa',
    yLabel: 'Q, cm³/s',
    xTicks: niceTicks(xMax, 4),
    yTicks: niceTicks(e.Qd * 1.15, 3),
    curves: [
      { pts: scr, color: 'velocity', label: 'screw: Q_d − Q_p', at: 0, anchor: 'start', dy: -6 },
      { pts: [[0, 0], [dieEnd, kDie * dieEnd]], color: 'force', label: 'die', at: 1, anchor: 'end', dy: -6 },
    ],
    live: [{ at: [e.dp, e.Q], text: `Q = ${fmt(e.Q, 3)} cm³/s`, dx: 10, dy: -22 }],
  });
  const aRatio = e.Qd > 0 ? e.Qp / e.Qd : 0;
  const arrowsNote: Shape[] = [];
  const xi = Array.from({ length: 41 }, (_, i) => i / 40);
  const vel = (z: number) => z - 3 * aRatio * z * (1 - z);
  const vMin = Math.min(0, ...xi.map(vel));
  const prof = plotPanel(384, 236, 366, 156, 'Down-channel velocity, metering section', {
    x: [Math.min(-0.25, vMin - 0.05), 1.1],
    y: [0, 1.08],
    xLabel: 'u / V (V = πDN cos θ, barrel)',
    yLabel: 'y / H',
    xTicks: [[0, '0'], [0.5, '0.5'], [1, '1']],
    yTicks: [[0, '0'], [0.5, '0.5'], [1, '1']],
    curves: [
      { pts: xi.map((z) => [z, z]), color: 'muted', w: 1, dash: '4 3', label: 'drag only', at: 40, anchor: 'end', dy: -4 },
      { pts: xi.map((z) => [vel(z), z]), color: 'velocity', w: 1.9 },
    ],
    vRef: [[0, '']],
    live: [{ at: [vel(0.5), 0.5] }],
  });
  const pm = plotMap(384, 236, 366, 156, { x: [Math.min(-0.25, vMin - 0.05), 1.1], y: [0, 1.08] });
  arrowsNote.push(txt(pm.X1 - 2, pm.Y0 - 8, `Q_p/Q_d = ${fmt(aRatio, 3)}`, 'end'));
  const arrows: Shape[] = [0.15, 0.4, 0.65, 0.9].map((z) => vec(pm.at(0, z), pm.at(vel(z), z), 'velocity', undefined, 1));
  return {
    H: 400,
    shapes: [...g, ...op, ...prof, ...arrows, ...arrowsNote],
    view: 'Axial section of the extruder and die',
    scale: 'Diameters to scale, lengths shortened',
    phase: 'steady extrusion',
    stages: [['Steady extrusion, 8 s of running', 1]],
    hud: [
      ['Drag / pressure flow', `Q_d = ${fmt(e.Qd, 3)}, Q_p = ${fmt(e.Qp, 3)} cm³/s`],
      ['Net output', `Q = ${fmt(e.Q, 3)} cm³/s = ${fmt((e.Q * 1e-6 * m.density * 3600), 3)} kg/h`],
      ['Screw', `${fmt(N, 3)} rpm, ${fmt(turns, 3)} rev, V = ${fmt(e.Vb, 3)} mm/s`],
      ['Extrudate', `${fmt(vExt, 3)} mm/s at Ø ${fmt(extMm, 3)} mm`],
    ],
  };
}

// ───────────────────────────── blown film ─────────────────────────────

function blownFilm(v: Values, _m: Material, p: number): PlasticDrawing {
  const Dd = num(v, 'DdieFilm');
  const td = num(v, 'tDieFilm');
  const BUR = num(v, 'BUR');
  const DDR = num(v, 'DDR');
  const tf = td / (BUR * DDR);
  const cx = 206;
  const yDie = 352;
  const Z = 282;
  const zf = 122;
  const Rd = clamp(136 / BUR, 8, 44);
  const k = Rd / (Dd / 2);
  const b = filmBubble(Rd, BUR, DDR, Z, zf);
  const tdPx = 5;
  const g: Shape[] = [];
  const zs = Array.from({ length: 81 }, (_, i) => (Z * i) / 80);
  const nipHalf = 15;
  const zc = Z - 70;
  // above the collapsing frame the bubble is flattened into the nip
  const r = (z: number) => (z < zc ? b.r(z) : lerp(b.r(zc), 0.9, smooth((z - zc) / 70)));
  const tt = (z: number) => Math.max(0.6, tdPx * b.t(z));
  const film: Fill = { g: 'lin', a: P(0, yDie), b: P(0, yDie - Z), stops: [[0, '#e9a15e'], [(zf - 14) / Z, '#e9a15e'], [(zf + 14) / Z, '#9fc3c9'], [1, '#9fc3c9']] };
  g.push(poly([...zs.map((z) => P(cx - Math.max(0, r(z) - tt(z)), yDie - z)), ...zs.map((z) => P(cx + Math.max(0, r(z) - tt(z)), yDie - z)).reverse()], 'gas', { op: 0.08 }));
  for (const sg of [-1, 1]) {
    const outer = zs.map((z) => P(cx + sg * r(z), yDie - z));
    const inner = zs.map((z) => P(cx + sg * Math.max(0, r(z) - tt(z)), yDie - z));
    g.push(poly([...outer, ...inner.reverse()], film, { stroke: 'edge', w: 0.7 }));
  }
  // material rings travel with the film: r·v·t = const, so they spread apart as the film is drawn
  const tau0 = p * b.T;
  const period = b.T / 7;
  for (let kk = 0; kk < 9; kk++) {
    const z = b.at(mod(tau0, period) + kk * period);
    if (z <= 2 || z >= Z - 8) continue;
    const rr = r(z);
    g.push(line(Array.from({ length: 19 }, (_, i) => P(cx + rr * Math.cos(Math.PI + (i / 18) * Math.PI), yDie - z + rr * 0.12 * Math.sin((i / 18) * Math.PI))), 'edge', 0.7, { op: 0.55 }));
  }
  // frost line, die, air ring, collapsing frame
  g.push(line([P(cx - b.r(zf) - 22, yDie - zf), P(cx + b.r(zf) + 22, yDie - zf)], 'ink', 0.9, { dash: '6 3' }), txt(cx + b.r(zf) + 26, yDie - zf + 4, 'Frost line', 'start', 'note'));
  g.push(box(cx - Rd - 46, yDie, 2 * Rd + 92, 24, 'die', { stroke: 'edge', w: 1.1, holes: [rect(cx - Rd, yDie, tdPx, 24), rect(cx + Rd - tdPx, yDie, tdPx, 24)] }));
  g.push(box(cx - Rd, yDie, tdPx, 24, 'polymelt'), box(cx + Rd - tdPx, yDie, tdPx, 24, 'polymelt'), box(cx - 3, yDie, 6, 24, 'bg', { stroke: 'edge', w: 0.6 }));
  for (const sg of [-1, 1]) {
    g.push(box(cx + sg * (Rd + 8) - (sg < 0 ? 26 : 0), yDie - 16, 26, 12, 'steel', { stroke: 'edge', w: 0.9 }));
    g.push(...flow([P(cx + sg * (Rd + 20), yDie - 6), P(cx + sg * (Rd + 10), yDie - 40), P(cx + sg * (b.r(zf * 0.8) + 8), yDie - zf * 0.8)], p * 700, { gap: 18, len: 6, stroke: 'velocity', w: 1 }));
    const fa = P(cx + sg * (b.r(zc) + 8), yDie - zc);
    const fb = P(cx + sg * (nipHalf + 4), yDie - Z + 8);
    g.push(line([fa, fb], 'steel', 4), line([fa, fb], 'edge', 0.6));
  }
  // nip rolls run at the haul-off speed DDR·v_die (no slip)
  const yN = yDie - Z - 4;
  const ang = (p * b.T * DDR) / nipHalf;
  for (const sg of [-1, 1]) {
    const c = P(cx + sg * (nipHalf + 0.5), yN);
    g.push(circ(c, nipHalf, sg < 0 ? 'rubber' : 'steel', { stroke: 'edge', w: 1, ball: sg > 0 }), line([c, P(c.x + nipHalf * 0.8 * Math.cos(sg * ang - Math.PI / 2), c.y + nipHalf * 0.8 * Math.sin(sg * ang - Math.PI / 2))], 'accent', 1.6));
  }
  // lay-flat web over an idler to the winder; the roll grows by the area of film wound on (drawn thickness)
  const yW = yN - 30;
  const wound = p * b.T * DDR * 2 * tt(Z);
  const rw = Math.sqrt(18 * 18 + wound / Math.PI);
  const cW = P(430, 300);
  g.push(line([P(cx, yN), P(cx, yW), P(cW.x + rw, yW), P(cW.x + rw, cW.y)], 'edge', 1.8), circ(P(cx - 9, yW), 9, 'steel', { stroke: 'edge', ball: true }), circ(P(cW.x + rw + 9, yW), 9, 'steel', { stroke: 'edge', ball: true }));
  g.push(circ(cW, rw, 'polymer', { stroke: 'edge' }), circ(cW, 7, 'steel', { stroke: 'edge' }), ...rotArrow(cW, rw + 8, -0.3, 1.0));
  // one element followed from the die to the nip
  const zE = b.at(tau0);
  const pe = P(cx - r(zE), yDie - zE);
  g.push(circ(pe, 3.4, 'force', { stroke: 'var(--t-sheet)', w: 1 }), lead(pe, P(18, clamp(pe.y - 18, 150, 330)), 'Film element', 'start'));
  g.push(axis(P(cx, yDie + 30), P(cx, yN - 6)));
  g.push(
    dim(P(cx - Rd, yDie + 30), P(cx + Rd, yDie + 30), -4, `D_d = ${fmt(Dd, 3)} mm`),
    dim(P(cx - b.r(zc - 6), yDie - zc + 26), P(cx + b.r(zc - 6), yDie - zc + 26), 8, `D_f = ${fmt(Dd * BUR, 3)} mm`),
    lead(P(cx + Rd + 30, yDie - 10), P(cx + Rd + 76, yDie - 34), 'Air ring', 'start'),
    lead(P(cx + nipHalf * 2, yN), P(cx + 70, yN + 6), 'Nip rolls', 'start'),
    lead(P(cW.x - rw * 0.7, cW.y + rw * 0.7), P(cW.x - 10, cW.y + rw + 26), 'Winder', 'end'),
  );

  // panels
  const zMm = (z: number) => z / k;
  const thick = plotPanel(482, 8, 268, 194, 'Film thickness on the way up', {
    x: [0, zMm(Z)],
    y: [0, td * 1000 * 1.12],
    xLabel: 'height above the die, mm',
    yLabel: 't, µm',
    xTicks: niceTicks(zMm(Z), 3),
    yTicks: niceTicks(td * 1000, 3),
    curves: [{ pts: zs.map((z) => [zMm(z), td * 1000 * b.t(z)]), color: 'velocity', w: 1.9 }],
    hRef: [[tf * 1000, `t_f = ${fmt(tf * 1000, 3)} µm`]],
    vRef: [[zMm(zf), 'frost line']],
    live: [{ at: [zMm(zE), td * 1000 * b.t(zE)], text: td * b.t(zE) > 1.5 * tf ? `${fmt(td * 1000 * b.t(zE), 3)} µm` : '', dy: -8 }],
  });
  // stretch of one film element: hoop (TD) by r/r_d, machine direction (MD) by v/v_die, t by 1/(both)
  const sq = 16;
  const hoop = b.r(zE) / Rd;
  const md = b.v(zE);
  const mdDraw = Math.min(md, 9);
  const ex = 506;
  const ey = 378;
  const el: Shape[] = [
    box(ex, ey - sq, sq, sq, 'polymelt', { stroke: 'edge', w: 0.8 }),
    txt(ex + sq / 2, ey + 12, 'at die', 'middle', 'note'),
    box(ex + 52, ey - sq * mdDraw, sq * hoop, sq * mdDraw, 'polymer', { stroke: 'edge', w: 0.8 }),
    txt(ex + 52 + (sq * hoop) / 2, ey + 12, 'now', 'middle', 'note'),
    txt(ex + 66 + sq * hoop, ey - 56, `TD × ${fmt(hoop, 3)}`, 'start'),
    txt(ex + 66 + sq * hoop, ey - 40, `MD × ${fmt(md, 3)}`, 'start'),
    txt(ex + 66 + sq * hoop, ey - 20, `t = t_d / ${fmt(hoop * md, 3)}`, 'start'),
  ];
  if (md > mdDraw) el.push(txt(ex + 66 + sq * hoop, ey - 4, `MD drawn ×${fmt(mdDraw, 2)}`, 'start', 'note'));
  const tFrost = zfTime(b, zf) / b.T;
  return {
    H: 404,
    shapes: [...g, ...thick, ...inset(482, 210, 268, 186, 'Stretch of the film element', el)],
    view: 'Axial section of the film bubble',
    scale: 'Diameters to scale, film thickness enlarged',
    phase: zE < zf ? 'element below the frost line' : 'element frozen, drawn to the nip',
    stages: [
      ['Die to frost line', clamp(tFrost, 0.05, 0.95)],
      ['Frost line to nip', 1],
    ],
    hud: [
      ['Bubble Ø', `D_f = BUR·D_d = ${fmt(Dd * BUR, 3)} mm`],
      ['Lay-flat width', `πD_f/2 = ${fmt((Math.PI * Dd * BUR) / 2, 4)} mm`],
      ['Film thickness', `t_f = t_d/(BUR·DDR) = ${fmt(tf * 1000, 3)} µm`],
      ['Element now', `${fmt(zMm(zE), 3)} mm up, ${fmt(td * 1000 * b.t(zE), 3)} µm`],
    ],
  };
}

function zfTime(b: ReturnType<typeof filmBubble>, zf: number): number {
  let lo = 0;
  let hi = b.T;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (b.at(m) < zf) lo = m;
    else hi = m;
  }
  return lo;
}

// ───────────────────────────── compression moulding ─────────────────────────────

function compression(v: Values, m: Material, p: number): PlasticDrawing {
  const pd = polyOf(m);
  const A = num(v, 'AprojMold');
  const pc = num(v, 'pComp');
  const s = num(v, 'sWall');
  const F = pc * A * 100;
  const tCool = (0.18 * s * s) / pd.alphaTh;
  const f = compFrame(p, s);
  const c = f.geo;
  const cx = 236;
  const yF = 300;
  const k = c.Rc / Math.sqrt((A * 100) / Math.PI);
  const yLand = yF - c.gb - c.hr;
  const g: Shape[] = [];
  // lower (cavity) half with heaters and ejector pin
  const ej = f.eject * (c.gb + c.hr + 14);
  g.push(
    poly([P(cx - c.Rc - 60, yLand), P(cx - c.Rc, yLand), P(cx - c.Rc, yF), P(cx - 5, yF), P(cx - 5, yF + 40), P(cx + 5, yF + 40), P(cx + 5, yF), P(cx + c.Rc, yF), P(cx + c.Rc, yLand), P(cx + c.Rc + 60, yLand), P(cx + c.Rc + 60, yF + 44), P(cx - c.Rc - 60, yF + 44)], 'die', { stroke: 'edge', w: 1.1 }),
    box(cx - 4.5, yF - ej, 9, 40 + 30, 'steel', { stroke: 'edge', w: 0.8 }),
    box(cx - c.Rc - 70, yF + 44, 2 * c.Rc + 140, 14, 'frame', { stroke: 'edge' }),
  );
  for (const x of [-c.Rc - 34, -c.Rc * 0.55, c.Rc * 0.55, c.Rc + 34]) g.push(circ(P(cx + x, yF + 22), 4.5, 'heat', { stroke: 'edge', w: 0.7 }));
  // charge / part
  const solid = isThermoset(pd) ? smooth(f.cure) : f.cure;
  const fill = meltFill(f.eject > 0 || f.cured ? 1 : solid * 0.9);
  const dy = -ej;
  const shapes: Shape[] = [];
  let mat: Pt[] = [];
  // probe: the charge in its own frame (it only translates while it is loaded)
  let matProbe: Pt[] | null = null;
  if (!f.touching) {
    const h = f.h0;
    // the loader slides the charge in above the land, then it drops onto the cavity floor
    const lift0 = c.gb + c.hr + 10;
    const lift = lift0 * (1 - clamp((f.load - 0.6) / 0.3, 0, 1) ** 2);
    const away = cx + c.r0 + 40;
    const dx = -(1 - smooth(clamp(f.load / 0.6, 0, 1))) * away;
    const r0 = c.r0;
    // gripper arm of the loader: brings the charge in, lets it go and moves out again
    if (f.load > 0 && f.load < 1) {
      const xa = cx + dx - away * smooth(clamp((f.load - 0.68) / 0.32, 0, 1));
      const ya = yF - h - lift0;
      g.push(box(xa - r0 - away, ya - 13, 2 * r0 + away, 8, 'frame', { stroke: 'edge', w: 0.9 }), ...[-0.6, 0.6].map((q) => box(xa + q * r0 - 9, ya - 5, 18, 5, 'rubber', { stroke: 'edge', w: 0.7 })));
    }
    mat = [P(cx - r0 + dx, yF - lift), P(cx - r0 + dx, yF - h - lift), P(cx + r0 + dx, yF - h - lift), P(cx + r0 + dx, yF - lift)];
    matProbe = [P(cx - r0, yF), P(cx - r0, yF - h), P(cx + r0, yF - h), P(cx + r0, yF)];
  } else {
    const st = f.charge;
    const gNow = Math.min(f.gap, f.h0);
    if (st.r < c.Rc) mat = [P(cx - st.r, yF), P(cx - st.r, yF - gNow), P(cx + st.r, yF - gNow), P(cx + st.r, yF)];
    else {
      const z = st.rim;
      mat = [P(cx - c.Rc, yF), P(cx - c.Rc, yF - z), P(cx - c.Rb, yF - z), P(cx - c.Rb, yF - gNow), P(cx + c.Rb, yF - gNow), P(cx + c.Rb, yF - z), P(cx + c.Rc, yF - z), P(cx + c.Rc, yF)];
    }
  }
  const matD = mat.map((q) => P(q.x, q.y + dy));
  shapes.push(poly(matD, fill, { stroke: 'edge', w: 1 }));
  const flash: Pt[][] = [];
  if (f.charge.flash > 0.3 && f.touching) {
    const yTop = yF - f.gap - c.hr;
    for (const sg of [-1, 1]) flash.push([P(cx + sg * c.Rc, yTop + dy), P(cx + sg * (c.Rc + f.charge.flash), yTop + dy), P(cx + sg * (c.Rc + f.charge.flash), yTop + f.charge.tFlash + dy), P(cx + sg * c.Rc, yTop + f.charge.tFlash + dy)]);
    for (const q of flash) shapes.push(poly(q, fill, { stroke: 'edge', w: 0.7 }));
  }
  g.push(...shapes);
  // punch (upper half) with heaters
  const gP = f.punch;
  const yBoss = yF - gP;
  const yStep = yBoss - c.hr;
  g.push(
    poly([P(cx - c.Rc - 60, yStep - 70), P(cx + c.Rc + 60, yStep - 70), P(cx + c.Rc + 60, yStep), P(cx + c.Rb, yStep), P(cx + c.Rb, yBoss), P(cx - c.Rb, yBoss), P(cx - c.Rb, yStep), P(cx - c.Rc - 60, yStep)], 'tool', { stroke: 'edge', w: 1.1, at: P(cx, yStep - 70) }),
    box(cx - 50, yStep - 70 - 200, 100, 200, 'steel', { cyl: 'x', stroke: 'edge' }),
  );
  for (const x of [-c.Rc - 34, -c.Rc * 0.55, c.Rc * 0.55, c.Rc + 34]) g.push(circ(P(cx + x, yStep - 30), 4.5, 'heat', { stroke: 'edge', w: 0.7 }));
  if (f.touching && f.phase !== 'open' && f.phase !== 'eject') g.push(vec(P(cx + 70, yStep - 110), P(cx + 70, yStep - 74), 'force', undefined, 2.4), txt(cx + 78, yStep - 92, f.charge.full >= 1 ? `F = ${fmtScaled(scaleForce(F), 3)}` : 'F rises as the charge spreads', 'start'));
  if (f.touching && f.charge.r < c.Rc && f.phase === 'compress') for (const sg of [-1, 1]) g.push(vec(P(cx + sg * (f.charge.r - 18), yF - f.gap / 2), P(cx + sg * (f.charge.r + 10), yF - f.gap / 2), 'velocity', undefined, 1.3));
  g.push(axis(P(cx, 14), P(cx, yF + 64)));
  g.push(
    lead(P(cx - c.Rc - 30, yStep - 40), P(cx - c.Rc - 30, 24), 'Heated punch', 'middle'),
    lead(P(cx - c.Rc - 30, yF + 10), P(cx - c.Rc - 30, yF + 76), 'Heated cavity', 'middle'),
    lead(P(cx + 4, yF + 30), P(cx + 60, yF + 76), 'Ejector pin', 'start'),
  );
  if (f.charge.flash > 0.3 && f.touching) g.push(lead(P(cx + c.Rc + f.charge.flash - 2, yF - f.gap - c.hr + dy), P(cx + c.Rc + 60, yF - f.gap - c.hr - 30 + dy), 'Flash', 'start'));
  if (!f.touching && f.load > 0.6 && f.punch - c.gb > 60) g.push(lead(P(mat[2].x - 6, (mat[2].y + mat[3].y) / 2), P(cx + c.Rc + 4, yLand - 30), 'Charge, 3 % excess', 'start'));
  g.push(dim(P(cx - c.Rc, yF + 4), P(cx + c.Rc, yF + 4), -0.1, ''), txt(cx - 40, yF + 74, `Ø ${fmt((2 * c.Rc) / k, 3)} mm`, 'end', 'note'));

  // panels: press force during closing (squeeze flow) and the dwell
  const gFull = (c.vPart - (c.Rc * c.Rc - c.Rb * c.Rb) * c.hr) / (c.Rc * c.Rc);
  const g0 = f.h0;
  const Frel = (gg: number) => clamp(Math.pow(Math.max(gFull, c.gb) / Math.max(gg, c.gb), 5), 0, 1);
  const trav = (gg: number) => (g0 - gg) / k;
  const gs = Array.from({ length: 61 }, (_, i) => lerp(g0, c.gb, i / 60));
  const Fk = F / 1000;
  const gNow = Math.min(f.gap, g0);
  const force = plotPanel(482, 8, 268, 194, 'Press force, squeeze flow F ∝ 1/h⁵', {
    x: [0, trav(c.gb) * 1.05],
    y: [0, Fk * 1.2],
    xLabel: 'punch travel after contact, mm',
    yLabel: 'F, kN',
    xTicks: niceTicks(trav(c.gb), 3),
    yTicks: niceTicks(Fk * 1.1, 3),
    curves: [{ pts: gs.map((gg) => [trav(gg), Fk * Frel(gg)]), color: 'force', w: 1.9 }],
    hRef: [[Fk, `p·A = ${fmt(Fk, 3)} kN`]],
    live: f.touching && f.phase !== 'open' && f.phase !== 'eject' ? [{ at: [trav(gNow), Fk * Frel(gNow)], text: '', dy: -8 }] : [],
  });
  const wm = wallModel(pd, m.Tm);
  const dwell = coolingPanel(482, 210, 268, 182, isThermoset(pd) ? 'Mid-plane temperature while curing' : 'Mid-plane temperature in the mould', wm, s, pd.alphaTh, f.cure > 0 ? f.cure * tCool : null, tCool);
  return {
    H: 400,
    shapes: [...g, ...force, ...dwell],
    view: 'Axial section of the compression mould',
    scale: 'Diameter to scale, wall enlarged',
    phase: f.phase,
    stages: [
      ['Load', 0.14],
      ['Close', 0.48],
      [isThermoset(pd) ? 'Cure' : 'Dwell', 0.78],
      ['Open', 0.9],
      ['Eject', 1],
    ],
    hud: [
      ['Moulding force', `p·A = ${fmt(pc, 3)} MPa × ${fmt(A, 4)} cm² = ${fmtScaled(scaleForce(F), 3)}`],
      ['Charge', f.charge.full >= 1 ? `cavity full, ${fmt(((f.charge.flash > 0 ? 1 : 0) * 3), 2)} % to flash` : `spread to Ø ${fmt((2 * f.charge.r) / k, 3)} mm`],
      [isThermoset(pd) ? 'Cure time' : 'Dwell time', `${fmt(tCool, 3)} s (0.18 s²/α)`],
      ['Mid-plane', degC(wallTemp(wm, 0.5, (f.cure * FO_COOL))) ],
    ],
    probe: { material: [matProbe ?? mat, ...flash].map((pts) => ({ pts: clipRight(pts, cx), kind: 'revolve' as const, axisX: cx })).filter((q) => q.pts.length > 2), conserving: true, rigid: { boss: c.Rb } },
  };
}

// ───────────────────────────── melt viscosity ─────────────────────────────

function viscosity(v: Values, m: Material, p: number): PlasticDrawing {
  const pd = polyOf(m);
  const vp = num(v, 'vPlate');
  const yg = num(v, 'yGap');
  const gd = vp / yg;
  const eta = (q: number) => pd.etaRef * Math.pow(q / 1000, pd.powerIndex - 1);
  const tau = eta(gd) * gd;
  const gam = 1.4 * p;
  const tMs = (gam / gd) * 1000;
  const x0 = 112;
  const x1 = 552;
  const yTop = 50;
  const yBot = 160;
  const h = yBot - yTop;
  const slide = gam * h;
  const win = rect(x0, yTop - 16, x1 - x0, h + 32);
  // material lines: points move with u(y) = v·y/h, so verticals tilt and horizontals stay
  const grid: Shape[] = [];
  for (let x = x0 - 200; x <= x1; x += 22) grid.push(line([P(x, yBot), P(x + slide, yTop)], 'edge', 0.8, { op: 0.55 }));
  for (let y = yTop + 22; y < yBot; y += 22) grid.push(line([P(x0, y), P(x1, y)], 'edge', 0.6, { op: 0.35 }));
  const g: Shape[] = [
    clipTo(win, [
      box(x0 - 10, yTop, x1 - x0 + 20, h, 'polymelt', { op: 0.55 }),
      ...grid,
      box(x0 - 10, yBot, x1 - x0 + 20, 14, 'die', { stroke: 'edge', w: 1.1 }),
      box(x0 - 300 + slide, yTop - 14, x1 - x0 + 600, 14, 'tool', { stroke: 'edge', w: 1.1, at: P(x0 + slide, yTop - 14) }),
      ...Array.from({ length: 14 }, (_, i) => line([P(x0 - 300 + slide + i * 70, yTop - 14), P(x0 - 300 + slide + i * 70, yTop)], 'edge', 1.2)),
    ]),
    ...[x0, x1].map((x) => line([P(x, yTop - 20), P(x, yBot + 18)], 'muted', 0.8, { dash: '2 3' })),
  ];
  // velocity profile
  const xv = 610;
  const L = 96;
  for (const f of [0.2, 0.4, 0.6, 0.8, 1]) g.push(vec(P(xv, yBot - f * h), P(xv + L * f, yBot - f * h), 'velocity', undefined, 1.2));
  g.push(line([P(xv, yBot), P(xv + L, yTop)], 'velocity', 1), line([P(xv, yBot + 4), P(xv, yTop - 6)], 'ink', 0.9), txt(xv + L, yTop - 10, `v = ${fmt(vp, 3)} mm/s`, 'end'), txt(xv + 4, yBot + 14, 'u(y) = v·y/h', 'start', 'note'));
  g.push(
    vec(P(300, yTop - 28), P(360, yTop - 28), 'force', undefined, 2.2),
    txt(296, yTop - 24, `τ = ${fmt(tau / 1000, 3)} kPa on the plate`, 'end'),
    dim(P(x0 - 4, yBot), P(x0 - 4, yTop), 20, `y = ${fmt(yg, 3)} mm`),
    lead(P(x0 + 30, yBot + 10), P(x0 + 10, yBot + 34), 'Fixed plate', 'end'),
    lead(P(x1 - 40, yBot - h * 0.3), P(x1 - 20, yBot + 34), `Melt, ${m.name}`, 'start'),
  );
  // panels
  const lg = (q: number) => Math.log10(q);
  const gs = Array.from({ length: 41 }, (_, i) => Math.pow(10, 1 + (4 * i) / 40));
  const etas = gs.map(eta);
  const eLo = Math.floor(lg(Math.min(...etas)));
  const eHi = Math.ceil(lg(Math.max(...etas, pd.etaRef)));
  const decade = (a: number, b: number): [number, string][] => Array.from({ length: b - a + 1 }, (_, i) => [a + i, `10${'⁰¹²³⁴⁵⁶'[a + i] ?? ''}`]);
  const vis = plotPanel(10, 212, 244, 180, 'Apparent viscosity, log–log', {
    x: [1, 5],
    y: [eLo, eHi],
    xLabel: 'γ̇, 1/s',
    yLabel: 'η, Pa·s',
    xTicks: decade(1, 5),
    yTicks: decade(Math.max(0, eLo), eHi),
    curves: [
      { pts: gs.map((q, i) => [lg(q), lg(etas[i])]), color: 'velocity', w: 1.9, label: `power law, n = ${pd.powerIndex}`, at: 40, anchor: 'end', dy: 14 },
      { pts: [[1, lg(pd.etaRef)], [5, lg(pd.etaRef)]], color: 'muted', w: 1, dash: '4 3', label: 'Newtonian', at: 0, anchor: 'start', dy: -5 },
    ],
    live: [{ at: [lg(gd), lg(eta(gd))], text: `${fmt(eta(gd), 3)} Pa·s`, anchor: 'start', dx: 8, dy: -8 }],
  });
  const gMax = gd * 2;
  const gl = Array.from({ length: 41 }, (_, i) => (gMax * (i + 0.001)) / 40);
  const tauMax = Math.max(eta(gMax) * gMax, pd.etaRef * gd * 0.2) / 1000;
  const shear = plotPanel(262, 212, 244, 180, 'Shear stress τ = η γ̇', {
    x: [0, gMax],
    y: [0, tauMax * 1.2],
    xLabel: 'γ̇, 1/s',
    yLabel: 'τ, kPa',
    xTicks: niceTicks(gMax, 3),
    yTicks: niceTicks(tauMax * 1.1, 3),
    curves: [
      { pts: gl.map((q) => [q, (eta(q) * q) / 1000]), color: 'velocity', w: 1.9 },
      { pts: [[0, 0], [Math.min(gMax, (tauMax * 1.2 * 1000) / pd.etaRef), Math.min(tauMax * 1.2, (pd.etaRef * gMax) / 1000)]], color: 'muted', w: 1, dash: '4 3', label: 'Newtonian', at: 1, anchor: 'end', dy: 12 },
    ],
    live: [{ at: [gd, tau / 1000], text: `${fmt(tau / 1000, 3)} kPa`, anchor: 'end', dx: -8, dy: -8 }],
  });
  // a chain coil deformed with the melt (affine, qualitative)
  const cc = P(628, 306);
  const coil: Pt[] = [];
  let q = P(0, 0);
  for (let i = 0; i < 40; i++) {
    const a = hash(i, 3) * TAU;
    q = P(clamp(q.x + 12 * Math.cos(a), -46, 46), clamp(q.y + 12 * Math.sin(a), -40, 40));
    coil.push(q);
  }
  // affine simple shear of the chain with the melt: x' = x − γ·y (y up)
  const sheared = coil.map((r) => P(cc.x + r.x - r.y * gam, cc.y + r.y));
  const chains = inset(514, 212, 236, 180, 'Chains align with the flow', [line(coil.map((r) => P(cc.x + r.x, cc.y + r.y)), 'muted', 0.8, { dash: '2 2' }), line(sheared, 'edge', 3.4, { join: 'round', cap: 'round' }), line(sheared, '#e9a15e', 2, { join: 'round', cap: 'round' }), txt(632, 384, `qualitative, γ = ${fmt(gam, 2)}`, 'middle', 'note')]);
  return {
    H: 400,
    shapes: [...g, ...vis, ...shear, ...chains],
    view: 'Simple shear between parallel plates (Couette flow)',
    scale: 'Gap enlarged',
    phase: 'steady shear',
    stages: [['Plate moves at constant v', 1]],
    hud: [
      ['Shear rate', `γ̇ = v/y = ${fmt(gd, 4)} 1/s`],
      ['Apparent viscosity', `η = ${fmt(eta(gd), 3)} Pa·s (η_ref ${pd.etaRef} at 1000 1/s)`],
      ['Shear stress', `τ = η γ̇ = ${fmt(tau / 1000, 3)} kPa`],
      ['Strain so far', `γ = γ̇ t = ${fmt(gam, 3)} after ${fmt(tMs, 3)} ms`],
    ],
  };
}

// ───────────────────────────── composite, rule of mixtures ─────────────────────────────

function composite(v: Values, _m: Material, p: number): PlasticDrawing {
  const Vf = num(v, 'Vf');
  const Ef = num(v, 'Ef');
  const Em = num(v, 'Em');
  const EL = Vf * Ef + (1 - Vf) * Em;
  const ET = 1 / (Vf / Ef + (1 - Vf) / Em);
  const sMax = 0.005 * ET * 1000; // MPa: transverse strain 0.5 %
  const sig = sMax * p;
  const eL = sig / (EL * 1000);
  const eT = sig / (ET * 1000);
  const X = 30;
  const g: Shape[] = [];
  const y0 = 96;
  const hS = 96;
  // longitudinal: layers parallel to the load, all strain alike
  const L0 = 230;
  const xa = 60;
  const Lx = L0 * (1 + X * eL);
  const nL = 6;
  const pitch = hS / nL;
  const fh = pitch * Vf;
  g.push(box(xa, y0 - hS / 2, Lx, hS, 'work', { stroke: 'edge' }));
  for (let i = 0; i < nL; i++) g.push(box(xa, y0 - hS / 2 + i * pitch + (pitch - fh) / 2, Lx, fh, 'fiber'));
  g.push(box(xa - 20, y0 - hS / 2 - 8, 20, hS + 16, 'steel', { stroke: 'edge' }), box(xa + Lx, y0 - hS / 2 - 8, 20, hS + 16, 'steel', { stroke: 'edge' }));
  g.push(vec(P(xa + Lx + 22, y0), P(xa + Lx + 58, y0), 'force', undefined, 2.2), vec(P(xa - 22, y0), P(xa - 52, y0), 'force', undefined, 2.2));
  g.push(txt(xa + L0 / 2, y0 + hS / 2 + 20, `Load along the fibres: ε = ${fmt(eL * 100, 3)} %`, 'middle'), txt(xa + L0 / 2, y0 - hS / 2 - 14, 'Iso-strain: E_L = V_f E_f + V_m E_m', 'middle', 'note'));
  // transverse: layers across the load, all stress alike
  const xb = 432;
  let x = xb;
  const nT = 6;
  const cell = 230 / nT;
  const tShapes: Shape[] = [];
  for (let i = 0; i < nT; i++) {
    const wm = cell * (1 - Vf) * (1 + X * (sig / (Em * 1000)));
    const wf = cell * Vf * (1 + X * (sig / (Ef * 1000)));
    tShapes.push(box(x, y0 - hS / 2, wm / 2, hS, 'work'), box(x + wm / 2, y0 - hS / 2, wf, hS, 'fiber'), box(x + wm / 2 + wf, y0 - hS / 2, wm / 2, hS, 'work'));
    x += wm + wf;
  }
  g.push(...tShapes, box(xb, y0 - hS / 2, x - xb, hS, 'none', { stroke: 'edge' }));
  g.push(box(xb - 20, y0 - hS / 2 - 8, 20, hS + 16, 'steel', { stroke: 'edge' }), box(x, y0 - hS / 2 - 8, 20, hS + 16, 'steel', { stroke: 'edge' }));
  g.push(vec(P(x + 22, y0), P(x + 58, y0), 'force', undefined, 2.2), vec(P(xb - 22, y0), P(xb - 52, y0), 'force', undefined, 2.2));
  g.push(txt(xb + 115, y0 + hS / 2 + 20, `Load across the fibres: ε = ${fmt(eT * 100, 3)} %`, 'middle'), txt(xb + 115, y0 - hS / 2 - 14, 'Iso-stress: 1/E_T = V_f/E_f + V_m/E_m', 'middle', 'note'));
  g.push(axis(P(10, y0), P(W - 4, y0)));
  g.push(txt(W / 2, 192, `Same stress σ = ${fmt(sig, 3)} MPa on both specimens, strains drawn ×${X}`, 'middle', 'title'));
  // panels
  const ex = (o: number) => Array.from({ length: 2 }, (_, i) => i * o);
  const eMax = 0.6;
  const sTop = sMax * 1.25;
  const lineE = (E: number): [number, number][] => [[0, 0], [Math.min(eMax, (sTop / (E * 1000)) * 100), Math.min(sTop, (E * 1000 * eMax) / 100)]];
  void ex;
  const ss = plotPanel(10, 212, 244, 180, 'Stress–strain, linear elastic', {
    x: [0, eMax],
    y: [0, sTop],
    xLabel: 'ε, %',
    yLabel: 'σ, MPa',
    xTicks: [[0, '0'], [0.2, '0.2'], [0.4, '0.4'], [0.6, '0.6']],
    yTicks: niceTicks(sTop * 0.95, 3),
    curves: [
      { pts: lineE(EL), color: 'force', label: 'E_L', at: 1, anchor: 'start', dy: 10 },
      { pts: lineE(ET), color: 'velocity', label: 'E_T', at: 1, anchor: 'end', dy: -5 },
      { pts: lineE(Em), color: 'muted', dash: '4 3', label: 'matrix', at: 1, anchor: 'end', dy: -5 },
    ],
    live: [{ at: [eL * 100, sig] }, { at: [eT * 100, sig] }],
  });
  // section across the fibres, hexagonal packing at the true V_f
  const sx = 262;
  const sy = 212;
  const a = 26;
  const rF = a * Math.sqrt((Vf * Math.sqrt(3)) / (2 * Math.PI));
  const fibres: Shape[] = [box(sx + 2, sy + 20, 240, 158, 'work')];
  for (let j = -1; j < 8; j++)
    for (let i = -1; i < 11; i++) {
      const c = P(sx + 10 + i * a + (j % 2 ? a / 2 : 0), sy + 30 + j * a * Math.sqrt(3) / 2);
      fibres.push(circ(c, rF, 'fiber', { stroke: 'edge', w: 0.5 }));
    }
  const sec = inset(sx, sy, 244, 180, `Section, V_f = ${fmt(Vf, 3)} to scale`, [clipTo(rect(sx + 1, sy + 18, 242, 161), fibres)]);
  // share of the load carried by the fibres
  const shareL = (Vf * Ef) / EL;
  const bx = 514;
  const by = 212;
  const bars: Shape[] = [
    txt(bx + 12, by + 44, 'Along the fibres', 'start'),
    box(bx + 12, by + 52, 212, 16, 'work', { stroke: 'edge', w: 0.8 }),
    box(bx + 12, by + 52, 212 * shareL, 16, 'fiber'),
    txt(bx + 224, by + 84, `fibres ${fmt(shareL * 100, 3)} % of the load`, 'end'),
    txt(bx + 12, by + 112, 'Across the fibres', 'start'),
    box(bx + 12, by + 120, 212, 16, 'work', { stroke: 'edge', w: 0.8 }),
    box(bx + 12, by + 120, 212 * Vf, 16, 'fiber'),
    txt(bx + 224, by + 152, `fibres ${fmt(Vf * 100, 3)} % (= V_f, same σ)`, 'end'),
    txt(bx + 12, by + 172, `σ_f = ${fmt((sig * Ef) / EL, 3)}, σ_m = ${fmt((sig * Em) / EL, 3)} MPa along`, 'start', 'note'),
  ];
  return {
    H: 400,
    shapes: [...g, ...ss, ...sec, ...inset(bx, by, 236, 180, 'Load carried by the fibres', bars)],
    view: 'Unidirectional lamina under tension',
    scale: `Strains enlarged ${X}×`,
    phase: 'elastic loading',
    stages: [['Load rises to σ', 1]],
    hud: [
      ['E_L (iso-strain)', `${fmt(EL, 4)} GPa`],
      ['E_T (iso-stress)', `${fmt(ET, 4)} GPa`],
      ['Stress now', `σ = ${fmt(sig, 3)} MPa`],
      ['Strain ratio', `ε_T/ε_L = E_L/E_T = ${fmt(EL / ET, 3)}`],
    ],
  };
}

export function plasticsDrawing(v: Values, m: Material, progress: number): PlasticDrawing {
  switch (str(v, 'mode')) {
    case 'injection':
      return injection(v, m, progress);
    case 'blow_molding':
      return blowMoulding(v, m, progress);
    case 'thermoforming':
      return thermoforming(v, m, progress);
    case 'extrusion_poly':
      return extruder(v, m, progress);
    case 'blown_film':
      return blownFilm(v, m, progress);
    case 'compression_molding':
      return compression(v, m, progress);
    case 'viscosity':
      return viscosity(v, m, progress);
    default:
      return composite(v, m, progress);
  }
}

/** Part of a polygon with x ≥ x0 (half-section for a solid of revolution). */
function clipRight(pts: readonly Pt[], x0: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ia = a.x >= x0;
    const ib = b.x >= x0;
    if (ia) out.push(a);
    if (ia !== ib) out.push(P(x0, a.y + ((b.y - a.y) * (x0 - a.x)) / (b.x - a.x)));
  }
  return out;
}
