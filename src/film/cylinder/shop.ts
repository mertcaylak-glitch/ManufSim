/** Middle of the cylinder film: honing, welding of the base, chrome plating of the rod, drilling of the flange. */
import * as THREE from 'three';
import { Puffs, Sparks } from '../fx';
import { box, cyl, flat, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { BACK, sections, turned } from '../kit/solids';
import { ease, lin, mix } from '../timing';
import type { FilmLabel } from '../types';
import { barrelSkin, Chips, Jet, lying, machined, part, prof } from './geo';
import { FLANGE_HOLES, ringPlate, rodParts } from './parts';
import { C, DRILL, HONE, T, U, WELDING } from './script';
import { BARREL, BASE, D, L as LEN, ROD_BLANK, SCREWS, WELD, X } from './shape';

const PI = Math.PI;
const END = LEN * U;

// ═════════════ honing ═════════════
function honing(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const honed = { value: 0 };
  const g = lying(kit, root);
  const line = prof(BARREL.map(([x, r]) => [x, r === D.bore ? 109.9 : r] as const));
  kit.mesh(turned(line, { ...BACK, seg: 96 }), barrelSkin(kit, 'honing', { spin: { value: 0 }, honed }, { side: THREE.DoubleSide }), g);
  kit.mesh(sections(line, BACK), kit.cutFace(), g, { cast: false });
  // head with eight stones that a cone presses against the wall
  const head = kit.group(root);
  const h = lying(kit, head);
  kit.mesh(turned(prof([[-150, 0], [-150, 60, 6], [-138, 84, 4], [138, 84, 4], [160, 46, 6], [210, 46], [210, 30], [2500, 30], [2500, 0]]), { seg: 64 }), 'frame', h);
  kit.mesh(turned(prof([[-162, 0], [-162, 34, 4], [-150, 34], [-150, 0]]), { seg: 40 }), 'bright', h);
  kit.mesh(merge([-120, 120].map((x) => turned(prof([[x - 9, 84], [x - 9, 87], [x + 9, 87], [x + 9, 84]]), { seg: 64 }))), 'bright', h);
  const stone = studio.steel('#8d8478', { metal: 0, rough: 0.95, wear: 0.2, bump: 0.35, key: 'cyl-stone', after: 'rough = 1.0; diffuseColor.rgb *= 0.7 + 0.6 * fn3(vOP * 60.0);' });
  for (let k = 0; k < 8; k++) {
    const a = (k * PI) / 4 + 0.2;
    kit.mesh(box(2, 0.13, 0.2, 0, 1.03, 0, 0.012).rotateX(a), stone, head);
    kit.mesh(box(2.1, 0.16, 0.27, 0, 0.91, 0, 0.012).rotateX(a), 'bright', head);
  }
  // drive outside the barrel, supports
  const drive = kit.group(root);
  kit.mesh(merge([box(3.4, 3.2, 3.2, 20.7, 0, 0, 0.2), box(4.2, 1.2, 4, 20.7, -2.2, 0, 0.12)]), 'white', drive);
  kit.mesh(merge([cyl(0.7, 0.4, 18.85, 0, 0, 'x', 48)]), 'dark', drive);
  kit.mesh(merge([box(44, 0.8, 3.6, 17, -3.3, -0.4, 0.1), box(20, 0.5, 5, 9, -4.6, 0, 0.1)]), 'blue', root);
  kit.mesh(merge([-0.9, 0.9].map((z) => box(24, 0.24, 0.4, 29, -2.85, z - 0.4, 0.03))), 'bright', root);
  for (const x of [3.2, 15]) {
    kit.mesh(merge([box(1.1, 1.6, 3, x, -2.2, -0.5, 0.08)]), 'frame', root);
    const s = lying(kit, root, x);
    const strap = prof([[-30, 136], [-30, 146], [30, 146], [30, 136]]);
    kit.mesh(turned(strap, { ...BACK, seg: 48 }), 'dark', s);
    kit.mesh(sections(strap, BACK), kit.face('dark'), s, { cast: false });
  }
  // oil runs out at both ends and washes the fine chips away
  const drips = ([[-0.02, -0.7, 61], [END + 0.02, 0.7, 67]] as const).flatMap(([x, dx, seed]) => [[-0.22, 1], [0.0, 0.8], [-0.5, 0.62]].map(([z, k], i) => ({ p: [x, -1.06, z] as const, jet: new Jet(kit, root, { v: [dx * k, -0.25, 0.04], g: 9, time: 0.6, r: 0.055 * k, window: [C.hone - 1, C.weld], tint: [0.62, 0.36, 0.07], drops: 26, dropColor: '#b98a3a' }, seed + i) })));
  const jet = kit.fx(root, new Sparks(studio, { n: 120, at: [0, 0, 0], dir: [-0.4, 0.3, 0.7], spread: 0.75, speed: [1, 3], g: 9, life: 0.35, width: 0.008, streak: 0.008, jitter: [0.3, 0.7, 0.2], window: [C.hone, C.weld], grain: '#c9a052', bright: 0.95 }, 71));
  return {
    spans: [[C.hone, C.weld]], root,
    rig: (t) => (t < T.cross ? { at: [9, 0, 0], size: 12, floor: -5, dir: [-0.35, 0.8, 1], env: 1.15, fill: 1.5 } : { at: [8.6, -0.4, 0], size: 4, floor: -5, dir: [-0.3, 0.6, 1], env: 0.55, key: 0.42, fill: 1.6, bloom: 0.06 }),
    update: (t) => {
      const x = HONE.x(t) * U;
      head.position.x = x;
      head.rotation.x = HONE.spin(t);
      drive.position.x = x + 6.1;
      honed.value = HONE.done(t);
      (jet.u.uO.value as THREE.Vector3).set(x + 1.35, 0, 0.3);
      for (const d of drips) d.jet.update(t, d.p);
    },
    labels: (t): FilmLabel[] => {
      const x = HONE.x(t) * U;
      if (t < C.hone + 0.5 || t > C.weld - 0.3) return [];
      if (t < T.cross - 0.2) return [L('Honing head', [x, 0.86, 0.3], 'l'), L('Barrel', [15.6, 1.36, -0.1], 'r')];
      return t > T.cross + 0.4 ? [L('Cross pattern', [8, -0.85, -0.68], 'l'), ...(Math.abs(x - 8.6) < 2.4 ? [L('Abrasive stone', [x, 0.95, 0.5], 'r')] : [])] : [];
    },
  };
}

// ═════════════ welding ═════════════
function welding(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const phi = { value: 0 };
  const work = kit.group(root);
  const g = lying(kit, work);
  // place around the axis: 0 under the arc, growing with the time since it was there
  const PLACE = 'float ag = mod(3.14159265 - atan(vOP.z, vOP.x) + uPhi, 6.2831853); float hot0 = uPhi > 0.001 ? exp(-ag * 1.5) * step(ag, uPhi) : 0.0;';
  const near = (key: string, base: string) => machined(kit, key, { uniforms: { uPhi: phi }, after: `${PLACE} float sd = abs(vOP.y - 0.06); glowing += heatGlow(20.0 + 1250.0 * hot0 * exp(-sd * 7.0)) * 0.5; float seen = step(ag, uPhi); float tz = exp(-max(0.0, vOP.y - 0.16) * 2.4) * step(0.0, vOP.y) * seen; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(1.0, 0.78, 0.45), vec3(0.42, 0.45, 0.75), smoothstep(0.45, 0.85, tz)), tz);` }, base);
  part(kit, BARREL, near('weld-tube', '#a6acb4'), g);
  part(kit, BASE, near('weld-base', '#a9afb6'), g);
  part(kit, WELD, studio.steel('#6d6964', {
    metal: 0.85, rough: 0.5, wear: 0.25, bump: 0.14, key: 'cyl-bead-new', uniforms: { uPhi: phi }, cut: `${PLACE.split(' float hot0')[0]} edge = (uPhi - ag) * 1.4;`,
    after: `${PLACE} float rp = abs(fract(ag * 34.0 + 0.7 * sin(vOP.y * 34.0)) - 0.5); diffuseColor.rgb *= 0.65 + 0.8 * rp; glowing = heatGlow(20.0 + 1560.0 * exp(-ag * 1.35)) * (0.75 + 0.5 * rp);`,
  }), g);
  // four tacks that hold the parts together
  const tack = turned(prof([[1, 124], [9, 137], [2, 141], [-1, 139]]), { from: 0, to: 0.16, seg: 8 });
  for (let k = 0; k < 4; k++) kit.mesh(tack.clone().rotateY((k * PI) / 2 + 0.9), 'frame', g);
  // positioner that turns the base, rollers under the barrel
  const plateG = kit.group(work);
  const p = lying(kit, plateG);
  kit.mesh(turned(prof([[-130, 0], [-130, 250, 4], [-84, 250, 4], [-84, 0]]), { seg: 72 }), 'frame', p);
  for (let k = 0; k < 3; k++) kit.mesh(merge([box(0.95, 0.42, 0.5, -0.62, 2.03, 0, 0.04), box(0.5, 0.62, 0.36, -0.95, 2.2, 0, 0.03)]).rotateX((k * 2 * PI) / 3 + 0.6), 'dark', plateG);
  kit.mesh(merge([box(2.4, 5.4, 4.4, -2.6, -1.4, 0, 0.18), box(4.4, 0.8, 5.4, -2.6, -4.4, 0, 0.1)]), 'white', root);
  const rollers = [5.4, 14].flatMap((x) => {
    kit.mesh(merge([box(1, 1.8, 3.4, x, -3.4, 0, 0.08), box(0.8, 1, 0.5, x, -2.2, -1.1, 0.05), box(0.8, 1, 0.5, x, -2.2, 1.1, 0.05)]), 'white', root);
    return [-1, 1].map((s) => { const q = kit.group(root); q.position.set(x, -1.4, s * 1.02); kit.mesh(cyl(0.38, 0.5, 0, 0, 0, 'x', 40), 'rubber', q); return q; });
  });
  kit.mesh(merge([box(26, 0.5, 1, 8, -4.55, -1.8, 0.06), box(26, 0.5, 1, 8, -4.55, 1.8, 0.06)]), 'frame', root);
  // column and boom that carry the torch
  kit.mesh(merge([box(1.5, 12, 1.5, 6.6, 0.8, -4.4, 0.12), box(11, 1.4, 1.5, 3.2, 5.6, -4.3, 0.12), box(3, 0.6, 3, 6.6, -4.7, -4.4, 0.08)]), 'white', root);
  // slide on the boom, arm and hose: they go down together with the torch
  const arm = kit.group(root);
  kit.mesh(merge([box(0.42, 5.2, 0.4, 1.47, 5.75, -3.3, 0.04), box(0.36, 0.36, 3, 1.47, 3.35, -1.75, 0.04)]), 'dark', arm);
  kit.mesh(box(1.2, 1.8, 0.34, 1.47, 5.6, -3.4, 0.06), 'frame', root);
  const torch = kit.group(root);
  torch.position.set(0.1, 1.44, 0);
  torch.rotation.z = -0.62;
  const copper = studio.steel('#c07a45', { metal: 1, rough: 0.32, wear: 0.25, key: 'cyl-copper' });
  kit.mesh(turned([[0.09, 0.14], [0.12, 0.18], [0.15, 0.75], [0, 0.75], [0, 0.3], [0.06, 0.3], [0.07, 0.14]], { seg: 32 }), copper, torch);
  kit.mesh(cyl(0.006, 0.24, 0, 0.12, 0, 'y', 8), copper, torch);
  kit.mesh(merge([cyl(0.13, 0.9, 0, 1.15, 0, 'y', 28), cyl(0.19, 1.3, 0, 2.2, 0, 'y', 28)]), 'dark', torch);
  const hose = new THREE.CatmullRomCurve3([[1.7, 3.75, 0], [2.2, 4.8, -0.6], [3.2, 6.2, -2.6], [5, 6.7, -4], [7.6, 5.4, -4.8], [8.8, 1, -4.6], [9.4, -2.4, -4.3], [9.9, -4, -4.4]].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
  kit.mesh(new THREE.TubeGeometry(hose, 70, 0.13, 12), 'rubber', arm);
  kit.mesh(box(0.52, 0.46, 0.56, 0, 2.35, 0, 0.05), 'frame', torch);
  // power source and gas bottle
  kit.mesh(merge([box(2.4, 3, 2.6, 10.4, -3.2, -4.4, 0.3)]), 'yellow', root);
  kit.mesh(merge([box(0.05, 1.4, 1.6, 9.18, -2.9, -4.4, 0.02)]), 'dark', root);
  kit.mesh(turned([[0, -4.8], [0.62, -4.8], [0.62, 0], [0.5, 0.5], [0.2, 0.8], [0.2, 1.1], [0, 1.1]], { seg: 40 }).translate(12.7, 0, -4.5), 'blue', root);
  // arc
  const arc = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 12), studio.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 20, 30) })));
  arc.position.set(0.105, 1.425, 0);
  root.add(arc);
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), studio.keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOn: { value: 0 } },
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy * 2.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * 1.7; c.z += 0.3; gl_Position = projectionMatrix * c; }',
    fragmentShader: 'varying vec2 vQ; uniform float uOn; void main() { float r = length(vQ); float a = atan(vQ.y, vQ.x); float ray = 0.6 + 0.4 * pow(abs(cos(a * 3.0 + 0.5)), 24.0); float f = (0.05 / (r * r + 0.012) - 0.05) * smoothstep(1.0, 0.2, r) * ray; gl_FragColor = vec4(vec3(0.72, 0.86, 1.25) * max(0.0, f) * uOn, 1.0); }',
  })));
  glare.position.copy(arc.position);
  glare.renderOrder = 7;
  root.add(glare);
  const flash = new THREE.PointLight('#bcd4ff', 0, 16, 1.7);
  flash.position.set(0.35, 1.75, 0.35);
  root.add(flash);
  const win: [number, number] = [WELDING.from, C.rod];
  kit.fx(root, new Sparks(studio, { n: 130, at: [0.1, 1.44, 0], dir: [0.25, 0.8, 0.5], spread: 0.95, speed: [1.2, 5.4], g: 11, life: 0.8, width: 0.011, streak: 0.016, jitter: [0.02, 0.01, 0.02], window: win, floor: -4.7, bright: 0.9 }, 73));
  kit.fx(root, new Puffs(studio, { n: 34, kind: 'smoke', at: [0.1, 1.7, 0], jitter: [0.05, 0.05, 0.05], rise: 1.5, drift: [0.15, 0, -0.25], size: [0.1, 1], life: 2.6, window: win, color: '#b9c3d2', strength: 0.3 }, 79));
  return {
    spans: [[C.weld, C.rod]], root,
    rig: (t) => (t < T.arc ? { at: [1, 0, 0], size: 9, floor: -4.8, dir: [-0.5, 1, 0.9], env: 0.8, key: 0.8, bloom: 0.2 } : { at: [0.2, 1, 0], size: 4, floor: -4.8, dir: [0.5, 1, 0.9], env: 0.7, key: 0.55, rim: 0.7, bloom: 0.24 }),
    update: (t) => {
      const a = WELDING.turn(t);
      phi.value = a;
      work.rotation.x = a;
      rollers.forEach((r) => { r.rotation.x = (-a * 1.35) / 0.38; });
      const on = t > WELDING.from ? ease(t, WELDING.from, WELDING.from + 0.15) : 0;
      const flick = 0.75 + 0.25 * Math.sin(t * 61) * Math.sin(t * 97 + 1) + 0.12 * Math.sin(t * 211);
      arc.visible = on > 0;
      arc.scale.setScalar(0.8 + 0.35 * flick);
      flash.intensity = 3.8 * on * flick;
      ((glare.material as THREE.ShaderMaterial).uniforms.uOn as { value: number }).value = 0.5 * on * flick;
      // before the seam starts the torch comes down
      const up = 1.3 * (1 - ease(t, C.weld + 0.3, C.weld + 1.5));
      torch.position.set(0.1 + 0.72 * up, 1.44 + up, 0);
      arm.position.set(0.72 * up, up, 0);
    },
    labels: (t): FilmLabel[] => {
      if (t < C.weld + 0.5 || t > C.rod - 0.3) return [];
      if (t < T.arc - 0.2) return [L('Welded base', [-0.4, 1.4, 1.1], 'l'), L('Welding torch', [torch.position.x + 1.1, torch.position.y + 1.6, 0], 'r'), L('Barrel', [3.6, 0.8, 1.1], 'r')];
      return t > T.arc + 0.4 ? [L('Weld seam', [0.08, 1.42 * Math.cos(0.55), 1.42 * Math.sin(0.55)], 'l'), L('Wire and shielding gas', [0.1 + 0.35, 1.44 + 0.5, 0], 'r')] : [];
    },
  };
}

// ═════════════ chrome plating ═════════════
function plating(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const cover = { value: 0 };
  const LEVEL = 1.5;
  const [WALL, DEEP, FRONT, BACKW] = [9.2, -25.5, 1.9, -3];
  const rod = studio.steel('#dfe5ec', {
    metal: 1, rough: 0.1, wear: 0.03, bump: 0, key: 'cyl-plated', uniforms: { uCover: cover },
    after: 'float grow = smoothstep(0.0, 1.0, uCover * 1.5 - 0.5 * fbm3(vOP * vec3(1.0, 0.4, 1.0))); float ln = fn3(vec3(vOP.y * 70.0, 0.5, 1.0)); diffuseColor.rgb = mix(vec3(0.17, 0.18, 0.2) * (0.8 + 0.4 * ln), diffuseColor.rgb, grow); rough *= mix(4.4 * (0.7 + 0.6 * ln), 1.0, grow);',
  });
  const line = prof(ROD_BLANK.map(([x, r, q]) => [x - X.end + 420, r, q ?? 0] as const));
  const hung = [-5, 0, 5].map((x) => {
    const g = kit.group(root);
    g.position.set(x, 0, -0.4);
    kit.mesh(turned(line, { seg: 72 }), rod, g);
    kit.mesh(merge([turned([[0.66, 3.2], [0.95, 3.2], [0.95, 3.9], [0.66, 3.9]], { seg: 40 }), box(0.34, 2.2, 0.5, 0, 5.1, 0, 0.05), box(1.5, 0.26, 0.5, 0, 4.1, 0, 0.05)]), studio.steel('#c98a4a', { metal: 1, rough: 0.3, wear: 0.25, key: 'cyl-busbar' }), g);
    return g;
  });
  kit.mesh(merge([box(19, 0.5, 0.36, 0, 6.2, -0.4, 0.05), box(19, 0.34, 0.3, 0, 2.7, -2.3, 0.04)]), studio.steel('#c98a4a', { metal: 1, rough: 0.3, wear: 0.25, key: 'cyl-busbar' }), root);
  kit.mesh(merge([-7.4, -2.5, 2.5, 7.4].flatMap((x) => [box(0.8, 22, 0.16, x, -8.4, -0.5, 0.03), box(0.2, 0.5, 2, x, 2.55, -1.4, 0.03)])), studio.steel('#6e757e', { metal: 0.7, rough: 0.7, wear: 0.4, bump: 0.2, key: 'cyl-anode' }), root);
  kit.mesh(merge([box(0.4, 30, 5.4, -WALL, -12.4, -0.6, 0.05), box(0.4, 30, 5.4, WALL, -12.4, -0.6, 0.05), box(2 * WALL, 30, 0.4, 0, -12.4, BACKW - 0.3, 0.05), box(1.2, 0.3, 5.8, -WALL, 2.6, -0.6, 0.05), box(1.2, 0.3, 5.8, WALL, 2.6, -0.6, 0.05)]), studio.steel('#4c535b', { metal: 0.15, rough: 0.6, wear: 0.3, key: 'cyl-tank' }), root);
  const bath = (alpha: string, key: string, top: boolean) => studio.steel('#c2491a', {
    metal: 0, rough: 0.07, wear: 0, bump: 0, transparent: true, key,
    after: `rough = 1.0; alpha = ${alpha}; diffuseColor.rgb = vec3(0.34, 0.075, 0.012); glowing += vec3(0.05, 0.0105, 0.0012);`,
    bend: top ? 'float w1x = fn3(vec3(vOP.xz * 2.6, uTime * 1.6)) - 0.5; float w2x = fn3(vec3(vOP.zx * 2.9 + 9.0, uTime * 1.5)) - 0.5; bent = normalize(on + vec3(w1x, 0.0, w2x) * 0.34);' : undefined,
  });
  const front = kit.mesh(flat(2 * WALL - 0.4, LEVEL - DEEP, [0, 0, 1], [0, (LEVEL + DEEP) / 2, FRONT]), bath('mix(0.42, 0.9, smoothstep(0.0, -13.0, vOP.y))', 'chrome-front', false), root, { cast: false });
  const top = kit.mesh(flat(2 * WALL - 0.4, FRONT - BACKW, [0, 1, 0], [0, LEVEL, (FRONT + BACKW) / 2]), bath('0.72', 'chrome-top', true), root, { cast: false });
  front.renderOrder = 4; top.renderOrder = 3;
  // hydrogen rises at the rods
  for (const [i, x] of [-5, 0, 5].entries()) kit.fx(root, new Sparks(studio, { n: 260, at: [x, -5.4, -0.2], dir: [0, 1, 0], spread: 0.16, speed: [0.9, 2.2], g: -2.6, life: 1.7, width: 0.022, streak: 0, jitter: [0.8, 6.2, 0.7], window: [C.rod - 3, T.chrome], grain: '#ffd9b0', bright: 1 }, 83 + i));
  kit.fx(root, new Puffs(studio, { n: 30, kind: 'smoke', at: [0, LEVEL + 0.1, -0.6], jitter: [8, 0.1, 1.4], rise: 0.7, size: [0.4, 1.5], life: 2.8, window: [C.rod - 3, T.chrome], color: '#c9a288', strength: 0.13 }, 89));
  return {
    spans: [[C.rod, T.chrome]], root,
    rig: { at: [0, -2.6, 0], size: 12, floor: null, dir: [-0.35, 0.9, 1.1], env: 1, key: 1, fill: 1.4 },
    update: (t) => { cover.value = ease(t, C.rod + 0.8, T.chrome - 0.3); hung.forEach((g, i) => { g.rotation.y = 0.3 * i; }); },
    labels: (t): FilmLabel[] => (t < C.rod + 0.6 || t > T.chrome - 0.2 ? [] : [L('Piston rod', [-4.4, -4, 0.3], 'l'), L('Anode', [7.4, -1, 0], 'r'), L('Bath with chromium', [8.4, -6, FRONT], 'r'), L('Current', [0, 5.4, -0.2], 'r')]),
  };
}
function finishedRod(kit: Kit): FilmSet {
  const root = kit.group();
  const make = (up: number) => { const s = kit.group(root); s.scale.y = up; const g = lying(kit, s); g.position.y = 1.5; const r = kit.group(g); rodParts(kit, r); return r; };
  const rods = [make(1), make(-1)];
  polished(kit, root);
  return {
    spans: [[T.chrome, C.drill]], root,
    rig: { at: [13, 1, 0], size: 11, floor: null, dir: [-0.6, 1, 0.8], env: 1.25, key: 0.3, rim: 0.7, bloom: 0.07 },
    update: (t) => { rods.forEach((r) => { r.rotation.y = 0.35 * (t - T.chrome); }); },
    labels: (t): FilmLabel[] => (t < T.chrome + 0.6 || t > C.drill - 0.3 ? [] : [L('Thread for the rod nut', [(X.shoulder + 90) * U, 1.8, 0.58], 'r'), L('Hard chrome, 50 to 60 µm', [13, 1.8, 0.62], 'r'), L('Thread for the piston', [(X.piston + 40) * U, 1.8, 0.5], 'l')]),
  };
}
/** Dark polished ground with a weak mirror image: the mirrored parts lie under it. */
export function polished(kit: Kit, root: THREE.Object3D): void {
  const m = kit.mesh(flat(120, 120, [0, 1, 0], [12, 0, 0]), kit.studio.steel('#0d1013', { metal: 0.2, rough: 0.3, wear: 0, bump: 0, transparent: true, key: 'cyl-polished', after: 'float gf = length(vOP.xz - vec2(12.0, 0.0)); alpha = 0.88 * (1.0 - smoothstep(18.0, 52.0, gf)); rough = 1.6 + 0.2 * fbm3(vOP * 1.5); diffuseColor.rgb *= 0.6 + 1.2 * exp(-gf * gf / 160.0);' }), root, { cast: false });
  m.renderOrder = 2;
}

// ═════════════ drilling ═════════════
/** Twist drill with two flutes; its point at the origin, pointing down. */
function drillGeo(r: number, len: number): THREE.BufferGeometry {
  const pts: [number, number][] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const a = (2 * PI * i) / n;
    // two lands, two flutes
    const w = Math.abs(Math.cos(a));
    pts.push([a, r * (w > 0.62 ? 1 : 0.34 + 0.66 * (w / 0.62) ** 1.6)]);
  }
  const rows = 90;
  const tip = r * 0.6;
  const [pos, idx]: [number[], number[]] = [[0, 0, 0], []];
  for (let j = 0; j <= rows; j++) {
    const y = tip + ((len - tip) * j) / rows;
    const turn = (y / (r * 2 * 3.1)) * 2 * PI;
    for (const [a, q] of pts) pos.push(q * Math.cos(a + turn), j ? y : tip * (q / r), q * Math.sin(a + turn));
  }
  for (let i = 0; i < n; i++) idx.push(0, 1 + i, 1 + ((i + 1) % n));
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const [a, b] = [1 + j * n + i, 1 + j * n + ((i + 1) % n)]; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function drilling(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const steel = machined(kit, 'flange', {}, '#b0b6bd');
  const H = D.flange.t * U;
  kit.mesh(ringPlate(D.od, D.flange.r, D.flange.t, FLANGE_HOLES, false, 0), steel, root);
  const plugs = FLANGE_HOLES.map((h) => kit.mesh(cyl(D.flange.hole * U + 0.001, H, h.at[0], H / 2, h.at[1], 'y', 40), steel, root));
  // table with slots, blocks and clamps from the inside
  kit.mesh(merge([...Array.from({ length: 7 }, (_, i) => box(13, 0.5, 1.12, 0, -0.95, (i - 3) * 1.32, 0.03)), box(13, 0.6, 9.2, 0, -1.45, 0, 0.06)]), studio.steel('#8b929a', { metal: 0.85, rough: 0.46, wear: 0.14, bump: 0.02, key: 'cyl-table' }), root);
  kit.mesh(merge([0, 1, 2].map((k) => box(0.9, 0.7, 0.5, 1.45, -0.35, 0, 0.03).rotateY((k * 2 * PI) / 3 + 0.4))), 'dark', root);
  kit.mesh(merge([0, 1, 2].flatMap((k) => [box(1.15, 0.2, 0.42, 1.02, H + 0.11, 0, 0.03), cyl(0.09, 1.9, 0.66, 0.2, 0, 'y', 20), cyl(0.17, 0.16, 0.66, H + 0.29, 0, 'y', 6)].map((q) => q.rotateY((k * 2 * PI) / 3 + 1.4)))), 'frame', root);
  // spindle
  const head = kit.group(root);
  const spin = kit.group(head);
  kit.mesh(drillGeo(D.flange.hole * U, 1.9), studio.steel('#c9a24a', { metal: 1, rough: 0.3, wear: 0.1, bump: 0, key: 'cyl-drill', side: THREE.DoubleSide }), spin);
  kit.mesh(turned([[0, 1.7], [0.24, 1.7], [0.3, 1.78], [0.3, 2.5], [0.42, 2.6], [0.42, 2.95], [0.36, 3], [0.36, 3.1], [0.42, 3.15], [0.42, 3.4], [0, 3.4]], { seg: 48 }), 'bright', spin);
  kit.mesh(merge([0, 1].map((k) => box(0.16, 0.18, 0.95, 0, 3.08, 0, 0.02).rotateY((k * PI) / 2))), 'dark', spin);
  kit.mesh(turned([[0, 3.4], [0.75, 3.4], [0.95, 3.6], [0.95, 4.4], [0, 4.4]], { seg: 56 }), 'dark', head);
  kit.mesh(merge([box(3.2, 5, 3.4, 0, 6.8, -0.5, 0.25)]), 'white', head);
  kit.mesh(merge([-1, 1].map((s) => cyl(0.05, 0.9, s * 0.62, 3.2, 0.5, 'y', 12))), 'yellow', head);
  kit.mesh(merge([box(26, 16, 0.4, 0, 5, -9, 0.05), box(0.4, 16, 14, -12, 5, -3, 0.05)]), 'white', root);
  kit.mesh(merge([box(5, 18, 2, 0, 6, -7.4, 0.2)]), 'dark', root);
  const at = (i: number) => SCREWS[i];
  /** Angle of the spindle around the flange and height of the point of the drill. */
  const place = (t: number) => {
    const { n, u } = DRILL(t);
    if (n === 0 && t < C.drill + 4) return { n, a: at(0), y: u < 0.16 ? mix(1.5, 0.06, ease(u, 0, 0.16)) + H : u < 0.8 ? mix(0.06, -H - 0.2, lin(u, 0.16, 0.8)) + H : mix(-0.2, 0.35 + H, ease(u, 0.8, 1)), cutting: u > 0.17 && u < 0.8 };
    const move = ease(u, 0, 0.36);
    const down = u < 0.36 ? 0 : u < 0.72 ? lin(u, 0.36, 0.72) : 1 - ease(u, 0.72, 1);
    const end = t > C.join - 1.2 ? ease(t, C.join - 1.2, C.join) * 1.4 : 0;
    return { n, a: n ? mix(at(n - 1), at(n), move) : at(0), y: mix(0.35 + H, -0.2, down) + end, cutting: u > 0.36 && u < 0.72 };
  };
  const tip = (t: number): readonly [number, number, number] => { const { a } = place(t); return [1.6 * Math.cos(a), H + 0.04, 1.6 * Math.sin(a)]; };
  const chips = new Chips(kit, root, { n: 170, life: 3.6, window: [C.drill + 0.9, C.join - 1.4], at: tip, v: [0, 1.4, 0], spread: 1.05, g: 9, floor: (x, z) => { const r = Math.hypot(x, z); return r < 1.8 && r > 1.35 ? H : -0.7; }, size: 0.15, on: (t) => place(t).cutting || t > C.drill + 3.9, color: '#a8a39c' }, 37);
  const jets = [-1, 1].map((s) => new Jet(kit, root, { v: [-s * 1.35, -5, -1.1], g: 9, time: 0.42, r: 0.042, window: [C.drill + 0.6, C.join - 1.3], drops: 70 }, 92 + s));
  return {
    spans: [[C.drill, C.join]], root,
    rig: { at: [0, 0.4, 0], size: 5.4, floor: -4, dir: [-0.6, 1, 0.75], env: 0.95, key: 0.9 },
    update: (t) => {
      const { n, a, y } = place(t);
      const [x, z] = [1.6 * Math.cos(a), 1.6 * Math.sin(a)];
      head.position.set(x, y, z);
      spin.rotation.y = -14 * t;
      plugs.forEach((p, i) => {
        const left = i < n ? 0 : i > n ? 1 : Math.min(1, Math.max(0, y / H));
        const u = DRILL(t).u;
        const done = i < n || (i === n && (n ? u > 0.72 : u > 0.8));
        p.visible = !done && left > 0.01;
        p.scale.y = Math.max(0.01, left);
      });
      jets.forEach((j, i) => { j.update(t, [x + (i ? 1 : -1) * 0.62, y + 2.76, z + 0.5]); });
      chips.update(t);
    },
    labels: (t): FilmLabel[] => {
      if (t < C.drill + 0.6 || t > C.join - 0.3) return [];
      const { a, y } = place(t);
      return [...(t < C.drill + 4 ? [L('Drill, 26 mm', [1.6 * Math.cos(a), y + 1.2, 1.6 * Math.sin(a)], 'r')] : [L('20 holes', [1.6 * Math.cos(1.31), H, 1.6 * Math.sin(1.31)], 'r')]), L('Barrel flange', [-1.7, 0.4, 0.5], 'l')];
    },
  };
}
export const shop = (kit: Kit): FilmSet[] => [honing(kit), welding(kit), plating(kit), finishedRod(kit), drilling(kit)];
