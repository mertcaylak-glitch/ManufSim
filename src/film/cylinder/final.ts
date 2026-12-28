/** Beginning and end of the cylinder film: the finished cylinder, its assembly, the pressure test in the cut. */
import * as THREE from 'three';
import { box, cyl, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { turned } from '../kit/solids';
import { ease, lin } from '../timing';
import type { FilmLabel } from '../types';
import { hoist } from './geo';
import { cylinder } from './parts';
import { C, DURATION, JOIN, STROKE, T, U } from './script';
import { D, SCREWS, X } from './shape';
import { polished } from './shop';

const PI = Math.PI;
const UP = 2.45;

// ═════════════ the finished cylinder ═════════════
function hero(kit: Kit): FilmSet {
  const root = kit.group();
  // the cylinder lies over polished ground; under it its reflection
  const both = [1, -1].map((k) => { const g = kit.group(root); g.scale.y = k; const c = kit.group(g); c.position.y = UP; return cylinder(kit, c, false, k > 0 ? 'full' : 'mirror'); });
  for (const s of [1, -1]) {
    const g = kit.group(root);
    g.scale.y = s;
    kit.mesh(merge([3.6, 11.4].map((x) => box(0.8, UP - D.od * U, 3.2, x, (UP - D.od * U) / 2, 0, 0.04))), kit.studio.textured('wood', { scale: 0.42, tint: '#a98c68', rough: 0.85, bump: 0.6, key: 'cyl-beam' }), g);
  }
  polished(kit, root);
  return {
    spans: [[0, C.tube], [C.done, DURATION + 1]], root,
    rig: { at: [14, 2, 0], size: 15, floor: null, dir: [-0.6, 1, 0.9], env: 1.3, key: 1, rim: 1, fill: 2 },
    update: (t) => {
      const s = STROKE(t) * U;
      for (const b of both) { b.parts.rod.position.y = b.parts.piston.position.y = b.parts.nut.position.y = s; }
    },
    labels: (t): FilmLabel[] => {
      if (t > C.tube) return [];
      const s = STROKE(t) * U;
      return t > 1.4 ? [L('Welded base', [-0.4, UP + 1.2, 1.3], 'l'), L('Barrel', [7, UP + 0.6, 1.2], 'l'), L('Cylinder head', [19, UP + 1.2, 1.3], 'r'), L('Piston rod', [X.headEnd * U + s * 0.5 + 0.8, UP + 0.3, 0.6], 'r'), L('Rod nut', [X.nut * U + s + 1, UP + 0.2, 1], 'r')] : [];
    },
  };
}

// ═════════════ assembly ═════════════
function assembly(kit: Kit): FilmSet {
  const root = kit.group();
  const { parts, screws } = cylinder(kit, root, false, 'joining');
  kit.mesh(merge([2.4, 9.6].flatMap((x) => [-1, 1].map((s) => box(1, 0.5, 2, x, -1.55, s * 1.05, 0.05).rotateX(0)))), 'yellow', root);
  kit.mesh(merge([box(1.4, 1.6, 4.6, 2.4, -2.55, 0, 0.1), box(1.4, 1.6, 4.6, 9.6, -2.55, 0, 0.1), box(12, 0.6, 5.4, 6, -3.6, 0, 0.1)]), 'blue', root);
  // stands with rollers for the long rod; the crane holds what is still free
  const stands = [36.5, 44].map((x) => { const g = kit.group(root); g.position.x = x; kit.mesh(merge([box(0.5, 2.6, 0.5, 0, -2.6, 0, 0.05), box(1.6, 0.3, 2.4, 0, -3.8, 0, 0.05), box(0.6, 0.4, 1.8, 0, -1.4, 0, 0.05)]), 'frame', g); kit.mesh(merge([-1, 1].map((s) => cyl(0.24, 0.5, 0, -0.84, s * 0.46, 'x', 28))), 'rubber', g); return g; });
  const crane = { plate: hoist(kit, root), flange: hoist(kit, root), piston: hoist(kit, root), rod: hoist(kit, root), head: hoist(kit, root), nut: hoist(kit, root) };
  // the rod hangs in a belt
  kit.mesh(turned([[0.72, -0.3], [0.77, -0.3], [0.77, 0.3], [0.72, 0.3]], { seg: 48 }).rotateZ(PI / 2).translate(0, -0.74, 0), 'rubber', crane.rod);
  /** Hook at the place x and the height y; `off` 0..1 = it has left upwards. */
  const hang = (g: THREE.Group, x: number, y: number, off: number) => { g.position.set(x, y + 13 * off, 0); g.visible = off < 1; };
  const TURN = 2 * PI;
  return {
    spans: [[C.join, C.test]], root,
    rig: (t) => (t < T.inside ? { at: [18, 0, 0], size: 11, floor: -3.9, dir: [-0.5, 1, 0.9], env: 0.95 } : { at: [17, 0, 0], size: t < T.inside + 3.5 ? 15 : 8, floor: -3.9, dir: [-0.5, 1, 0.9], env: 0.95, key: 0.9 }),
    update: (t) => {
      const away = (g: THREE.Object3D, mm: number) => { g.position.y = mm * U; };
      away(parts.plate, 0); parts.plate.position.y = (D.plate.at + 760 * (1 - JOIN.plate(t))) * U;
      const f = JOIN.flange(t);
      parts.flange.position.y = (X.flange + 470 * (1 - f)) * U;
      // over the thread the flange turns while it moves on
      parts.flange.rotation.y = -TURN * 3 * Math.min(1, (470 * (1 - f)) / 85);
      const rod = 3300 * (1 - JOIN.rod(t));
      away(parts.rod, rod);
      away(parts.piston, rod - 430 * (1 - JOIN.piston(t)));
      parts.piston.rotation.y = TURN * 2 * Math.min(1, (430 * (1 - JOIN.piston(t))) / 85);
      parts.head.visible = t > T.inside;
      away(parts.head, 3300 * (1 - JOIN.head(t)));
      SCREWS.forEach((_, i) => {
        const u = JOIN.screw(t, i);
        screws[i].visible = t > T.inside + 4.6;
        screws[i].position.y = (X.flange - 270 * (1 - u)) * U;
        screws[i].rotation.y = -TURN * 3 * (1 - u);
      });
      parts.nut.visible = t > T.inside + 5.4;
      away(parts.nut, 520 * (1 - JOIN.nut(t)));
      parts.nut.rotation.y = TURN * 3 * Math.min(1, (520 * (1 - JOIN.nut(t))) / 190);
      // somebody rolls the stands away before the head comes
      stands.forEach((s, i) => { s.position.z = -14 * ease(-rod, [-1300, -2050][i], [-250, -1100][i]); });
      hang(crane.plate, parts.plate.position.y + 0.15, D.plate.r * U, ease(t, C.join + 2.1, C.join + 3.4));
      hang(crane.flange, parts.flange.position.y + 0.4, D.flange.r * U, ease(t, C.join + 2.9, C.join + 4.1));
      hang(crane.piston, parts.piston.position.y + 0.75, D.bore * U, ease(t, C.join + 4.75, C.join + 5.9));
      hang(crane.rod, parts.rod.position.y + 7.4, 0.74, ease(-rod, -1850, -1150));
      hang(crane.head, parts.head.position.y + (X.joint + 60) * U, D.flange.r * U, ease(t, T.inside + 4.7, T.inside + 6));
      crane.head.visible &&= t > T.inside;
      hang(crane.nut, parts.nut.position.y + (X.nut + 60) * U, D.nut.r * U, ease(t, T.inside + 7.4, T.inside + 8.6));
      crane.nut.visible &&= t > T.inside + 5.4;
    },
    labels: (t): FilmLabel[] => {
      if (t < C.join + 0.5 || t > C.test - 0.3) return [];
      const y = (g: THREE.Object3D) => g.position.y;
      if (t < T.inside - 0.2) return [L('Mounting flange', [y(parts.plate) + 0.15, 1.9, 1.1], 'l'), L('Barrel flange', [y(parts.flange) + 0.4, 1.4, 1.1], 'r'), ...(t > C.join + 3.9 ? [L('Piston with seals', [y(parts.piston) + 0.7, 0.7, 0.85], 'r')] : [])];
      if (t < T.inside + 4.4) return [...(JOIN.rod(t) < 0.9 ? [L('Piston and rod', [Math.max(18.6, y(parts.piston) + 0.7), 0.6, 0.6], 'l')] : []), ...(y(parts.head) < 8.5 ? [L('Cylinder head', [y(parts.head) + 19.4, 1.4, 1.1], 'r')] : [])];
      return [L('20 screws M24', [screws[2].position.y - 0.2, 1.4, 0.8], 'l'), ...(t > T.inside + 6 ? [L('Rod nut', [y(parts.nut) + (X.nut + 60) * U, 0.6, 0.9], 'r')] : [])];
    },
  };
}

// ═════════════ pressure test ═════════════
function test(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const { parts } = cylinder(kit, root, true);
  const S = STROKE;
  /** Pressure in bar on the side of the piston and of the rod. */
  const push = (t: number) => (t < C.test + 6.8 ? 34 * ease(t, C.test + 1.2, C.test + 1.9) + 216 * ease(t, C.test + 5.75, C.test + 6.4) : 250 * (1 - ease(t, C.test + 6.8, C.test + 7.2)) + 4);
  const pull = (t: number) => 4 + 60 * ease(t, C.test + 7, C.test + 7.4);
  const oil = (key: string, p: { value: number }, run: { value: number }) => studio.steel('#e08a1e', {
    metal: 0, rough: 0.25, wear: 0, bump: 0, transparent: true, side: THREE.DoubleSide, key: `cyl-oil-${key}`, uniforms: { uP: p, uRun: run },
    after: 'vec4 wp = modelM * vec4(vOP, 1.0); float st = fbm3(vec3((wp.x - uRun) * 0.9, wp.y * 2.6, 2.0)); vec3 back = vec3(0.02, 0.105, 0.32); vec3 driven = mix(vec3(0.30, 0.02, 0.014), vec3(0.42, 0.018, 0.01), uP); diffuseColor.rgb = mix(back, driven, smoothstep(0.025, 0.09, uP)) * (0.6 + 0.8 * st); alpha = 0.88; glowing += diffuseColor.rgb * (0.1 + 0.08 * uP);',
    fragmentHead: 'uniform mat4 modelM;',
  });
  const [p1, p2, r1, r2] = [{ value: 0 }, { value: 0 }, { value: 0 }, { value: 0 }];
  const [m1, m2] = [oil('cap', p1, r1), oil('rod', p2, r2)];
  for (const m of [m1, m2]) { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms.modelM = { value: new THREE.Matrix4() }; }; }
  const rect = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z = -0.004) => kit.mesh(new THREE.PlaneGeometry((x1 - x0) * U, (y1 - y0) * U).translate(((x0 + x1) / 2) * U, ((y0 + y1) / 2) * U, z), m, root, { cast: false });
  // oil behind the piston, and around the rod: unit rectangles that are stretched
  const slab = (m: THREE.Material) => { const q = kit.mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), m, root, { cast: false }); q.position.z = -0.004; return q; };
  const cap = slab(m1);
  const ring = [slab(m2), slab(m2)];
  // channels to the ports
  rect(m1, -40, 20, -12.5, 12.5, 0.02); rect(m1, -52.5, -27.5, -12.5, 180, 0.02);
  rect(m2, X.joint - 74, X.joint + 95, 70, 82.5, 0.02); rect(m2, X.joint - 74, X.joint + 95, -82.5, -70, 0.02); rect(m2, X.joint + 62.5, X.joint + 87.5, 82, 180, 0.02);
  // pipes, gauge
  const pipe = (x: number) => kit.mesh(merge([cyl(0.27, 0.34, x, 1.95, 0, 'y', 6), cyl(0.17, 3.4, x, 3.7, 0, 'y', 28), cyl(0.25, 0.22, x, 2.3, 0, 'y', 6)]), 'bright', root);
  const [px, hx] = [-0.4, (X.joint + 75) * U];
  pipe(px); pipe(hx);
  kit.mesh(merge([box(5, 1.1, 1.1, (px + hx) / 2 - 7.2, 5.7, 0, 0.08), box(hx - px + 1.4, 0.5, 0.7, (px + hx) / 2, 5.9, -0.3, 0.06)]), 'blue', root);
  const dial = kit.group(root);
  dial.position.set(px + 2.1, 3.7, 0.5);
  dial.scale.setScalar(1.35);
  kit.mesh(turnedDisc(0.98, 0.34), 'dark', dial);
  kit.mesh(cyl(0.09, 1.7, -0.95, 0, -0.32, 'x', 20), 'bright', dial);
  const paper = studio.keep(new THREE.MeshStandardMaterial({ color: '#e9ebec', roughness: 0.6, emissive: '#e9ebec', emissiveIntensity: 0.16 }));
  kit.mesh(new THREE.CircleGeometry(0.88, 64).translate(0, 0, 0.176), paper, dial, { cast: false });
  const angle = (bar: number) => 1.25 * PI - (1.5 * PI * bar) / 400;
  const ink = studio.keep(new THREE.MeshBasicMaterial({ color: '#14171b' }));
  const marks = Array.from({ length: 17 }, (_, i) => { const a = angle(i * 25); const long = i % 4 === 0; return new THREE.PlaneGeometry(long ? 0.18 : 0.1, long ? 0.032 : 0.018).translate(long ? 0.7 : 0.74, 0, 0).rotateZ(a).translate(0, 0, 0.18); });
  dial.add(new THREE.Mesh(merge(marks), ink));
  const red = studio.keep(new THREE.MeshBasicMaterial({ color: '#c3231a' }));
  dial.add(new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.05).translate(0.74, 0, 0).rotateZ(angle(250)).translate(0, 0, 0.182), red));
  const needle = new THREE.Group();
  needle.position.z = 0.19;
  needle.add(new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.16, -0.035), new THREE.Vector2(0.72, 0), new THREE.Vector2(-0.16, 0.035)])), red), new THREE.Mesh(new THREE.CircleGeometry(0.07, 24).translate(0, 0, 0.002), ink));
  dial.add(needle);
  // supports
  kit.mesh(merge([3, 11].flatMap((x) => [box(1.2, 1.2, 3.4, x, -1.95, -0.6, 0.08), box(1.6, 1, 4, x, -3, -0.6, 0.1)])), 'frame', root);
  kit.mesh(merge([box(26, 0.7, 5, 10.5, -3.8, -0.6, 0.1)]), 'blue', root);
  return {
    spans: [[C.test, C.done]], root,
    rig: { at: [13, 0.5, 0], size: 17, floor: -4.2, dir: [-0.35, 0.9, 1], env: 0.95, key: 0.9 },
    update: (t) => {
      const s = S(t);
      for (const g of [parts.rod, parts.piston, parts.nut]) g.position.y = s * U;
      const [a, b, c] = [20, X.piston + s, X.joint - 74];
      cap.position.x = a * U; cap.scale.set(Math.max(0.001, (b - a) * U), 2 * D.bore * U, 1);
      const front = X.piston + D.piston + s;
      ring.forEach((r, i) => { r.position.set(front * U, (i ? -1 : 1) * 0.9 * U * 100, -0.004); r.scale.set(Math.max(0.001, (c - front) * U), (D.bore - D.rod) * U, 1); r.visible = c - front > 0.5; });
      p1.value = push(t) / 250; p2.value = pull(t) / 250;
      r1.value = s * U; r2.value = s * U;
      needle.rotation.z = angle(push(t));
    },
    labels: (t): FilmLabel[] => {
      if (t < C.test + 0.5 || t > C.done - 0.3) return [];
      const s = S(t) * U;
      const out = t < C.test + 6.8;
      return [L(['Pressure gauge', '250 bar'][t > C.test + 6.3 && out ? 1 : 0], [dial.position.x + 1, dial.position.y + 0.6, 0.6], 'l'), ...(s > 1.2 ? [L(['Oil flows back', 'Oil pushes the piston'][out ? 1 : 0], [0.4 + s * 0.45, -0.6, 0], 'l')] : []), L('Piston', [0.75 + s, 0.85, 0], 'r'), ...(lin(t, C.test + 1.8, C.test + 2) > 0 ? [L('Force up to 950 kN', [X.headEnd * U + 1 + s * 0.5, 0.2, 0.66], 'r')] : [])];
    },
  };
}
const turnedDisc = (r: number, h: number) => cyl(r, h, 0, 0, 0, 'z', 64);
export const framing = (kit: Kit): FilmSet[] => [hero(kit), assembly(kit), test(kit)];
