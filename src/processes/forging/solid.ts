/**
 * 3D scenes of the forging variants. The part, the dies and the ram position are the tested frames of scene.ts (px) divided
 * by the scale k, so lengths are millimetres; round variants are turned about the vertical axis, the plane-strain block is
 * extruded over its width. Data strip, stages and scale note come from the 2D drawing of the same state.
 */
import { fmt, fmtScaled, scaleForce } from '../../core/format';
import type { Pt } from '../../core/geometry2d';
import { DEG, clamp } from '../../core/numeric';
import {
  boxSolid,
  cylinderSolid,
  extrudePolygon,
  mergeMeshes,
  revolveProfile,
  rotateMesh,
  sphereSolid,
  translateMesh,
  tubeSolid,
  type SolidLabel,
  type SolidOptions,
  type SolidPart,
  type SolidRole,
  type SolidScene,
  type SolidVector,
  type TriangleMesh,
} from '../../core/solid3d';
import { forgingDrawing, forgingScale, type ForgeDrawInput } from './draw';
import { ORB_FACE_DEG, VIEW, orbitAngle, type ForgingFrame } from './scene';

const { cx, yAnvil } = VIEW;
const P = (x: number, y: number): Pt => ({ x, y });
const force = (F: number) => fmtScaled(scaleForce(F), 3);

/** Right half of an outline of the 2D section: clipped at the axis. */
export function rightHalf(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a.x >= cx) out.push(a);
    if (a.x >= cx !== b.x >= cx) out.push(P(cx, a.y + ((b.y - a.y) * (cx - a.x)) / (b.x - a.x)));
  });
  return out;
}

export function forgingSolid(d: ForgeDrawInput, f0: ForgingFrame, o: SolidOptions): SolidScene {
  const flat = forgingDrawing(d);
  const { p, sc, f, kin, st, stEnd } = d;
  const { k } = sc;
  const eMax = forgingScale(stEnd);
  const plane = p.mode === 'open_rect';
  const X = (x: number) => (x - cx) / k;
  const Y = (y: number) => (yAnvil - y) / k;
  const R = (r: number) => r / k;
  const cut = o.cutaway && !plane;
  const work: SolidRole = d.hot ? 'hot' : 'work';
  const closedDie = p.mode === 'closed' || p.mode === 'flashless' || p.mode === 'piercing' || p.mode === 'heading';

  const turned = (pts: readonly Pt[], strain?: number): TriangleMesh =>
    revolveProfile(pts.map((q) => ({ x: Y(q.y), r: X(q.x), strain })), { axis: 'y', cutaway: cut, segments: cut ? 54 : 72, strainMax: strain === undefined ? undefined : eMax });
  // width of the plane-strain block: very wide blocks are shortened, the sections stay true
  const ref = (2 * sc.finalHalfPx) / k;
  const wShown = clamp(p.w, 0.25 * ref, 1.3 * ref);
  const z = wShown / 2;
  const swept = (pts: readonly Pt[], zz: number, strain?: number) => extrudePolygon(pts.map((q) => P(X(q.x), Y(q.y))), { z0: -zz, z1: zz, ...(strain === undefined ? {} : { strainAt: () => strain, strainMax: eMax }) });

  const parts: SolidPart[] = [];
  const labels: SolidLabel[] = [];
  const vectors: SolidVector[] = [];
  const eps = o.strain ? st.epsEffective : undefined;

  // ── part
  if (plane) parts.push({ id: 'part', role: work, conserving: true, mesh: swept(f.part[0].outline, z, eps) });
  else f.part.forEach((s, i) => parts.push({ id: i === f.part.length - 1 ? 'part' : 'shank', role: work, conserving: true, mesh: turned(s.probe.pts, i === f.part.length - 1 ? eps : o.strain ? 0 : undefined) }));

  // rings scribed at equal heights: they follow the bulging side
  const outline = f.part[f.part.length - 1].outline;
  if (!plane && p.mode !== 'piercing' && p.mode !== 'closed' && outline.length > 30) {
    const side = outline.slice(0, 19);
    parts.push({
      id: 'rings',
      role: 'tool',
      edges: false,
      mesh: mergeMeshes([0.2, 0.4, 0.6, 0.8].map((u) => {
        const i = u * 18;
        const a = side[Math.floor(i)];
        const b = side[Math.min(18, Math.floor(i) + 1)];
        const t = i - Math.floor(i);
        const y = Y(a.y + (b.y - a.y) * t);
        const r = X(a.x + (b.x - a.x) * t);
        return tubeSolid({ x0: y - 0.45 / k, x1: y + 0.45 / k, rInner: r * 0.97, rOuter: r * 1.004, axis: 'y', cutaway: cut, segments: cut ? 54 : 72 });
      })),
    });
  }

  // ── dies
  const glass = closedDie && !o.cutaway ? 0.35 : undefined;
  if (plane) {
    parts.push({ id: 'lower-die', role: 'die2', mesh: swept(f.lowerDie[0], z * 1.25) }, { id: 'upper-die', role: 'tool', mesh: swept(f.upperDie[0], z * 1.25) });
  } else {
    const lower = p.mode === 'heading' ? f.lowerDie[1] : rightHalf(f.lowerDie[0]);
    parts.push({ id: 'lower-die', role: p.mode === 'heading' ? 'die' : 'die2', mesh: turned(lower), opacity: glass });
    if (f.orbital) {
      // the die leans by the constant angle of its cone; the lean direction goes round, so a narrow strip is always in contact
      const half = f.orbital.die.filter((q) => q.x >= 0);
      const prof = [P(0, half[0].y), ...half].map((q) => ({ x: -q.y / k, r: q.x / k }));
      const cone = revolveProfile(prof, { axis: 'y', segments: 72 });
      parts.push({ id: 'upper-die', role: 'tool', opacity: o.cutaway ? undefined : 0.6, mesh: translateMesh(rotateMesh(rotateMesh(cone, 'z', -ORB_FACE_DEG * DEG), 'y', orbitAngle(d.progress) - Math.PI / 2), 0, Y(f.orbital.at.y), 0) });
    } else parts.push({ id: 'upper-die', role: 'tool', mesh: turned(rightHalf(f.upperDie[0])), opacity: p.mode === 'closed' ? glass : undefined });
  }
  const yLow = Math.max(...f.lowerDie.flat().map((q) => q.y));
  const dieHalf = Math.max(...f.lowerDie.flat().map((q) => q.x - cx), f.orbital ? Math.max(...f.orbital.die.map((q) => q.x)) : 0);
  const block = (x0: number, x1: number, ya: number, yb: number, zz: number) => boxSolid({ x0: R(x0), x1: R(x1), y0: Y(Math.max(ya, yb)), y1: Y(Math.min(ya, yb)), z0: -R(zz), z1: R(zz) });
  const cyl = (ya: number, yb: number, r: number, seg = 40) => cylinderSolid({ x0: Y(Math.max(ya, yb)), x1: Y(Math.min(ya, yb)), r: R(r), axis: 'y', segments: seg });
  const deep = z * 1.25 * k + 8;
  parts.push({ id: 'bolster', role: 'frame', mesh: plane ? block(-dieHalf - 14, dieHalf + 14, yLow, yLow + 22, deep + 8) : cyl(yLow, yLow + 22, dieHalf + 14, 72) });
  if (p.mode === 'closed' || p.mode === 'flashless') parts.push({ id: 'ejector', role: 'insert', mesh: cyl(yLow + 22, yLow + 40, 9) });

  // ── ram: a slide driven by a cylinder or a crank, or the falling tup of a hammer
  // a punch that dives into a closed die is long enough to keep the slide above the die
  const punch = p.mode === 'flashless' || p.mode === 'piercing';
  const wallTop = Math.min(...f.lowerDie[0].map((q) => q.y));
  const stem = punch ? Math.max(0, d.fEnd.toolTop - wallTop + 12) : 0;
  const rPunch = f.upperDie.length ? Math.max(...f.upperDie[0].map((q) => q.x - cx)) : 0;
  if (stem > 0) parts.push({ id: 'stem', role: 'tool', mesh: turned([P(cx, f.toolTop), P(cx + rPunch, f.toolTop), P(cx + rPunch, f.toolTop - stem), P(cx, f.toolTop - stem)]) });
  // the leaning die turns in a ball joint under the slide
  const joint = f.orbital ? 12 : 0;
  if (f.orbital) parts.push({ id: 'joint', role: 'insert', mesh: sphereSolid({ r: R(13), c: { x: 0, y: Y(f.toolTop) + R(2), z: 0 } }) });
  const top = f.toolTop - stem - joint;
  const top0 = f0.toolTop - stem - joint;
  const hammer = p.machine === 'hammer';
  const slideH = hammer ? 34 : 18;
  const slideTop = top - slideH;
  const rSlide = f.orbital ? dieHalf * 0.5 : punch ? Math.max(rPunch + 14, dieHalf * 0.8) : rPunch + 6;
  parts.push({ id: 'slide', role: 'ram', mesh: plane ? block(-rSlide, rSlide, top, slideTop, deep) : turned([P(cx, top), P(cx + rSlide, top), P(cx + rSlide, slideTop), P(cx, slideTop)]) });
  const yHousing = top0 - slideH - 26;
  if (p.machine === 'crank' && kin.crank) {
    const { R: Rc, L } = kin.crank; // mm
    const th = kin.crankDeg * DEG; // 0 = top dead centre
    const yPin = Y(slideTop) + R(5);
    const pinX = Rc * Math.sin(th);
    const pinY = yPin + Math.sqrt(L * L - pinX * pinX);
    const yShaft = pinY - Rc * Math.cos(th);
    const t = R(8);
    const rod = translateMesh(rotateMesh(boxSolid({ x0: -R(6), x1: R(6), y0: 0, y1: L, z0: -t / 2, z1: t / 2 }), 'z', -Math.atan2(pinX, pinY - yPin)), 0, yPin, t * 1.3);
    const disc = (r: number, zc: number, w: number) => cylinderSolid({ x0: zc - w / 2, x1: zc + w / 2, r, axis: 'z', segments: 56 });
    parts.push(
      { id: 'crank', role: 'die', mesh: translateMesh(rotateMesh(mergeMeshes([disc(Rc + R(11), 0, t), translateMesh(disc(R(7), t * 1.3, t * 1.8), 0, Rc, 0)]), 'z', -th), 0, yShaft, 0) },
      { id: 'shaft', role: 'frame', mesh: translateMesh(disc(R(9), -t * 1.9, t * 2.8), 0, yShaft, 0) },
      { id: 'rod', role: 'ram', mesh: mergeMeshes([rod, translateMesh(disc(R(7), t * 1.3, t * 1.5), 0, yPin, 0)]) },
    );
  } else if (hammer) parts.push({ id: 'rod', role: 'ram', mesh: cyl(slideTop, yHousing - 14, 8) }, { id: 'housing', role: 'frame', mesh: cyl(yHousing, yHousing - 14, 16) });
  else parts.push({ id: 'rod', role: 'ram', mesh: cyl(slideTop, yHousing, 16) }, { id: 'housing', role: 'frame', mesh: cyl(yHousing, yHousing - 34, 28) });

  // ── forces, dimensions, names
  if (kin.inContact && st.F > 0) {
    // beside the rod, on the half that is not cut away
    const ya = Y(slideTop);
    const at = plane ? [R(rSlide * 0.6), 0] : [-R(rSlide * 0.62), R(rSlide * 0.4)];
    vectors.push({ from: { x: at[0], y: ya + R(44), z: at[1] }, to: { x: at[0], y: ya + R(2), z: at[1] }, kind: 'force', label: `F = ${force(st.F)}` });
  }
  const bottom = p.mode === 'heading' ? sc.yGrip : yAnvil;
  const yMid = Y((f.contact.y + bottom) / 2);
  const rOut = Math.max(...outline.map((q) => X(q.x)));
  const h = `h = ${fmt(kin.hWork, 4)} mm`;
  if (plane) labels.push({ at: { x: rOut, y: yMid, z }, text: h, tone: 'dim' }, { at: { x: 0, y: yMid, z }, text: `w = ${fmt(p.w, 4)} mm, constant (plane strain)`, tone: 'dim' });
  else if (p.mode === 'piercing') labels.push({ at: { x: X(cx + sc.rp * k), y: Y(Math.max(f.contact.y - 10, outline.reduce((m, q) => Math.min(m, q.y), 999))), z: 0 }, text: `Cavity Ø${fmt(2 * sc.rp, 4)} mm, web ${fmt(kin.hWork, 4)} mm`, tone: 'dim' });
  else labels.push({ at: { x: rOut * 0.86, y: yMid, z: rOut * 0.5 }, text: p.mode === 'closed' || p.mode === 'flashless' ? h : `${h}, Ø${fmt(2 * st.rOrA, 4)} mm${p.mode === 'heading' ? ' head' : ''}`, tone: 'dim' });
  const upperAt = f.orbital ? { x: R(dieHalf * 0.6), y: Y(f.orbital.at.y) + R(38), z: R(dieHalf * 0.5) } : { x: R(Math.max(...f.upperDie[0].map((q) => q.x - cx)) * 0.9), y: Y((Math.min(...f.upperDie[0].map((q) => q.y)) + Math.max(...f.upperDie[0].map((q) => q.y))) / 2), z: plane ? z * 1.25 : 0 };
  labels.push({ at: upperAt, text: f.orbital ? `Orbiting die, ${ORB_FACE_DEG}° tilt` : p.mode === 'piercing' ? `Punch Ø${fmt(2 * sc.rp, 4)} mm` : p.mode === 'heading' ? 'Heading punch' : p.mode === 'flashless' ? 'Punch' : 'Upper die', tone: 'part' });
  labels.push({ at: { x: R(Math.max(...f.lowerDie.flat().map((q) => q.x - cx))), y: Y(yLow - 8), z: 0 }, text: p.mode === 'heading' ? 'Gripping dies' : p.mode === 'piercing' || p.mode === 'flashless' ? 'Closed die' : 'Lower die', tone: 'part' });
  if (f.flashRadiusMm) labels.push({ at: { x: f.flashRadiusMm, y: yMid, z: 0 }, text: 'Flash in the land and gutter', tone: 'part' });

  const names: Record<string, string> = { open_cyl: 'open-die upsetting', open_rect: 'plane-strain forging', closed: 'impression-die forging', flashless: 'flashless forging', heading: 'heading', piercing: 'piercing', orbital: 'orbital forging' };
  const press = p.machine === 'hammer' ? 'hammer' : p.machine === 'crank' ? 'crank press' : 'hydraulic press';
  return {
    parts,
    vectors,
    labels,
    hud: (flat.hud ?? []) as [string, string][],
    stages: flat.stages as [string, number][] | undefined,
    view: `${cut ? '3D cutaway' : '3D view'}, ${names[p.mode]} on a ${press}`,
    scale: plane && Math.abs(wShown / p.w - 1) > 1e-3 ? `${flat.scale}, width ${fmt(p.w, 4)} mm ${wShown < p.w ? 'shortened' : 'enlarged'}` : flat.scale,
    strainMax: eMax,
    strainNote: `Mean true strain ε = ln(h₀/h) = ${fmt(st.epsTotal, 3)}`,
    uncut: plane,
    viewDir: { x: 0.56, y: 0.4, z: 0.76 },
  };
}
