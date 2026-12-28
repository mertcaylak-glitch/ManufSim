/** The parts of the finished cylinder, whole or cut open, each in a group of its own whose y axis lies along the cylinder. */
import * as THREE from 'three';
import { cyl, merge } from '../geo';
import type { Kit, Paint } from '../kit/set';
import { BACK, plate, sections, turned } from '../kit/solids';
import { chrome, machined, part, prof, threadSkin, threadedWall } from './geo';
import { U } from './script';
import { BARREL, BARREL_FLANGE, BASE, D, HEAD, NUT_ROUND, PISTON, ROD, SCREWS, SEALS, WELD, X } from './shape';

const PI = Math.PI;
const TAU = 2 * PI;
/** Point on a circle in the plane of `plate`: angle 0 = +x, turning towards +z. */
const on = (r: number, a: number) => [r * U * Math.cos(a), r * U * Math.sin(a)] as const;

/** Ring with holes, standing on y = 0; `half` = only the part behind the cutting plane. */
export function ringPlate(r0: number, r1: number, t: number, holes: readonly { r: number; at: readonly [number, number] }[], half = false, bevel = 0.015): THREE.BufferGeometry {
  // the plane of the plate is (x, −z): angles run backwards
  const s = new THREE.Shape();
  if (half) { s.absarc(0, 0, r1 * U, 0, PI, false); s.absarc(0, 0, r0 * U, PI, 0, true); s.closePath(); }
  else { s.absarc(0, 0, r1 * U, 0, TAU, false); const h = new THREE.Path(); h.absarc(0, 0, r0 * U, 0, TAU, true); s.holes.push(h); }
  for (const q of holes) {
    const [x, z] = q.at;
    if (half && z > -q.r * U) continue;
    const h = new THREE.Path();
    h.absarc(x, -z, q.r * U, 0, TAU, true);
    s.holes.push(h);
  }
  // round walls get the normals of the circle: no facets in the reflections
  const g = plate(s, 0, t * U, half ? 0 : bevel, 60);
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  const walls = [{ x: 0, z: 0, r: r1 * U, k: 1 }, { x: 0, z: 0, r: r0 * U, k: -1 }, ...holes.map((h) => ({ x: h.at[0], z: h.at[1], r: h.r * U, k: -1 }))];
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getY(i)) > 0.05) continue;
    for (const w of walls) {
      const [dx, dz] = [p.getX(i) - w.x, p.getZ(i) - w.z];
      const d = Math.hypot(dx, dz);
      if (Math.abs(d - w.r) > 0.004 || (w.k * (dx * n.getX(i) + dz * n.getZ(i))) / d < 0.9) continue;
      n.setXYZ(i, (w.k * dx) / d, 0, (w.k * dz) / d);
      break;
    }
  }
  return g;
}
export const FLANGE_HOLES = SCREWS.map((a) => ({ r: D.flange.hole, at: on(D.flange.circle, a) }));
const PLATE_HOLES = [
  ...Array.from({ length: D.plate.n }, (_, k) => ({ r: D.plate.hole, at: on(D.plate.circle, PI + PI / D.plate.n + (k * TAU) / D.plate.n) })),
  { r: D.plate.pipe, at: on(D.plate.pipeAt, PI) },
];
/** Socket head screw M24 × 120: head below y = 0, shank above; axis at (0, 0). */
export const screwGeo = () => merge([
  turned(prof([[-24, 0], [-24, 10.5], [-12, 10.5], [-12, 0]]), { seg: 6 }).rotateY(0.3), // inside of the socket
  turned(prof([[-24, 10.5], [-24, 16.5, 1.5], [0, 18], [0, 12], [118, 12], [120, 10.5], [120, 0], [-12, 0], [-12, 10.5]]), { seg: 28 }),
]);

export interface Body { root: THREE.Group; parts: Record<'barrel' | 'base' | 'plate' | 'flange' | 'head' | 'rod' | 'piston' | 'nut' | 'seals', THREE.Group>; screws: THREE.Object3D[] }

/** Finished rod: chrome between two threaded ends. */
export function rodParts(kit: Kit, parent: THREE.Object3D): void {
  const steel = machined(kit);
  part(kit, ROD.filter(([x]) => x <= X.piston + 110).concat([[X.piston + 110, 0]]), steel, parent);
  part(kit, [[X.piston + 110, 0], [X.piston + 110, 69], [X.piston + 111, 70], [X.shoulder - 10, 70], [X.shoulder, 66.4], [X.shoulder, 0]], chrome(kit), parent);
  part(kit, [[X.shoulder, 0], [X.shoulder, 62], [X.shoulder + 8, 62], [X.shoulder + 8, 64], [X.end - 3, 64], [X.end, 61], [X.end, 0]], steel, parent);
  const skin = (from: number, to: number, r: number, key: string) => kit.mesh(threadedWall(from, to, r, 4, 8, 96), kit.studio.steel('#aeb4bb', { metal: 1, rough: 0.33, wear: 0.1, bump: 0.01, key: `cyl-thread-${key}`, ...threadSkin({ from: from + 2, to: to - 1, r, pitch: 4, depth: 2.4 }, { deep: { value: 1 }, before: { value: 1 }, at: { value: 0 } }) }), parent);
  skin(X.shoulder + 8, X.end - 3, 65, 'nut');
  skin(X.piston + 3, X.piston + 80, 60.02, 'piston');
}

/** Whole cylinder in the retracted state. `cut` = open along z = 0; rod and screws stay whole. */
export function cylinder(kit: Kit, parent: THREE.Object3D, cut = false, key = cut ? 'cut' : 'full'): Body {
  const root = kit.group(parent);
  root.rotation.z = -PI / 2;
  const g = () => kit.group(root);
  const parts = { barrel: g(), base: g(), plate: g(), flange: g(), head: g(), rod: g(), piston: g(), nut: g(), seals: g() };
  // the heat of welding leaves colours beside the seam
  const tube = machined(kit, `tube-${key}`, {
    side: cut ? THREE.DoubleSide : THREE.FrontSide,
    after: 'float hz = clamp((vOP.y - 0.16) / 1.5, 0.0, 1.0) + 0.05 * fbm3(vOP * 3.0); vec3 tn = mix(mix(vec3(0.30, 0.36, 0.52), vec3(0.42, 0.27, 0.2), smoothstep(0.05, 0.2, hz)), vec3(0.66, 0.53, 0.32), smoothstep(0.2, 0.45, hz)); diffuseColor.rgb = mix(diffuseColor.rgb * tn * 1.7, diffuseColor.rgb, smoothstep(0.35, 0.85, hz)); rough *= mix(1.35, 1.0, smoothstep(0.2, 0.9, hz));',
  }, '#a2a8b0');
  const steel = machined(kit);
  const dark: Paint = 'dark';
  const face = (c: string) => (cut ? kit.cutFace(c) : false) as THREE.Material | false;
  part(kit, BARREL, tube, parts.barrel, face('#ff952a'));
  part(kit, WELD, kit.studio.steel('#77726c', { metal: 0.85, rough: 0.5, wear: 0.3, bump: 0.12, key: 'cyl-bead', after: 'float rp = abs(fract(atan(vOP.z, vOP.x) * 34.0 + 0.6 * sin(vOP.y * 40.0)) - 0.5); diffuseColor.rgb *= 0.7 + 0.7 * rp;' }), parts.barrel, face('#c9561c'));
  part(kit, BASE, steel, parts.base, face('#d8862c'));
  // oil port on top of the base: seat of the pipe thread
  const port = kit.group(parts.base);
  port.position.y = -40 * U;
  kit.mesh(cyl(0.24, 0.05, -1.79, 0, 0, 'x', 40), steel, port);
  kit.mesh(cyl(0.155, 0.056, -1.79, 0, 0, 'x', 40), dark, port);
  // mounting flange
  parts.plate.position.y = D.plate.at * U;
  kit.mesh(ringPlate(D.od, D.plate.r, D.plate.t, PLATE_HOLES, cut), steel, parts.plate);
  if (cut) kit.mesh(sections(prof([[0, D.od], [0, D.plate.r], [D.plate.t, D.plate.r], [D.plate.t, D.od]]), BACK), kit.cutFace('#8f9aa8'), parts.plate, { cast: false });
  // barrel flange with its screws
  parts.flange.position.y = X.flange * U;
  kit.mesh(ringPlate(D.od, D.flange.r, D.flange.t, FLANGE_HOLES, cut, 0.02), steel, parts.flange);
  if (cut) kit.mesh(sections(prof(BARREL_FLANGE.map(([x, r]) => [x - X.flange, r])), BACK), kit.cutFace('#8f9aa8'), parts.flange, { cast: false });
  const sg = screwGeo();
  const black = kit.studio.steel('#3a3d42', { metal: 0.85, rough: 0.42, wear: 0.2, key: 'cyl-screw' });
  const screws = SCREWS.map((a) => {
    const [x, z] = on(D.flange.circle, a);
    const m = kit.mesh(sg, black, root);
    m.position.set(x, X.flange * U, z);
    m.visible = !cut || z < 0;
    return m;
  });
  // head with the flat seat of the second oil port
  const [lo, hi, half] = [(X.joint + 20) * U, (X.joint + 110) * U, 0.5];
  const deep = Math.sqrt(1.8 ** 2 - half ** 2);
  part(kit, HEAD, cut ? steel : machined(kit, 'head', { cut: `if (vOP.y > ${lo.toFixed(4)} && vOP.y < ${hi.toFixed(4)}) edge = vOP.x + ${deep.toFixed(5)};` }), parts.head, face('#c7a052'));
  if (!cut) {
    const seat = kit.group(parts.head);
    kit.mesh(new THREE.BoxGeometry(0.02, hi - lo, 1).translate(-deep + 0.01, (lo + hi) / 2, 0), steel, seat);
    const s = new THREE.Shape();
    const a = Math.asin(half / 1.8);
    s.absarc(0, 0, 1.8, -a, a, false);
    s.closePath();
    for (const y of [lo, hi]) kit.mesh(new THREE.ShapeGeometry(s, 16).rotateX(PI / 2).rotateY(PI).translate(0, y, 0), kit.paint('bright', THREE.DoubleSide), seat, { cast: false });
    kit.mesh(merge([cyl(0.125, 0.03, -deep, X.joint * U + 0.65, 0, 'x', 32), ...[-1, 1].flatMap((p) => [-1, 1].map((q) => cyl(0.045, 0.03, -deep, X.joint * U + 0.65 + p * 0.139, q * 0.286, 'x', 16)))]), dark, seat);
  }
  // rod, piston, seals
  rodParts(kit, parts.rod);
  part(kit, PISTON, steel, parts.piston, face('#6f8fb5'));
  const tint = { guide: '#3f8a6a', seal: '#2f62a8', wiper: '#2f62a8' } as const;
  for (const s of SEALS) part(kit, s.line, kit.studio.steel(tint[s.kind], { metal: 0, rough: 0.5, wear: 0.05, bump: 0.01, key: 'cyl-seal' }), s.on === 'piston' ? parts.piston : parts.head, face(tint[s.kind]));
  // rod nut: round, with a hexagon for the wrench
  part(kit, NUT_ROUND, steel, parts.nut);
  const hex = new THREE.Shape(Array.from({ length: 6 }, (_, i) => { const a = (i * PI) / 3; const r = (D.nut.flat * U) / Math.cos(PI / 6) - 0.04; return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)); }));
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.65, 0, TAU, true);
  hex.holes.push(hole);
  kit.mesh(plate(hex, (X.nut + D.nut.round) * U, X.end * U, 0.05, 40), steel, parts.nut);
  return { root, parts, screws };
}
