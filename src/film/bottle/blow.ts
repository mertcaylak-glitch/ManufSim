/** Second part of the bottle film: infrared oven, stretch blow molding. */
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { Sparks } from '../fx';
import { box, cyl, merge } from '../geo';
import { faceGeo } from '../kit/block';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { outline, type P2 } from '../kit/path';
import { BACK, Sheet, turned } from '../kit/solids';
import { ease } from '../timing';
import type { FilmLabel } from '../types';
import { mm, neckGeo, neckLine, petCut, petMat, preformGeo } from './parts';
import { BLOW, bubble, C, rodAt, stretched, U } from './script';
import { BOTTLE, bottleWall, FORM, PET, REACH } from './shape';

const PI = Math.PI;

// ═════════════ oven ═════════════
function oven(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const GAP = 1.3;
  const N = 20;
  const V = 1.15;
  const HALF = (N * GAP) / 2;
  const heatAt = (x: number) => 0.62 * ease(x, -9, 5);
  const geo = preformGeo();
  const spindle = merge([cyl(10.4 * U, 1.1, 0, 0.62 * PET.top * U + 0.42, 0, 'y', 28), cyl(0.56, 0.42, 0, 1.25, 0, 'y', 32), cyl(0.2, 1.4, 0, 2, 0, 'y', 20)]);
  // a notch shows that they turn
  const notch = merge([box(0.16, 0.44, 0.2, 0.52, 1.25, 0, 0.02), box(0.16, 0.44, 0.2, -0.52, 1.25, 0, 0.02)]);
  const items = Array.from({ length: N }, () => {
    const g = kit.group(root);
    const spin = kit.group(g);
    const heat = { value: 0 };
    kit.mesh(geo, petMat(kit, heat), spin, { cast: false }).renderOrder = 4;
    kit.mesh(spindle, 'bright', spin);
    kit.mesh(notch, 'red', spin);
    return { g, spin, heat };
  });
  // lamps, mirrors, shield for the neck, chain
  const glow = studio.steel('#43200c', { metal: 0, rough: 0.6, wear: 0, bump: 0, key: 'ir-lamp', after: 'glowing += vec3(3.0, 0.95, 0.16) * (0.9 + 0.1 * sin(vOP.x * 60.0));' });
  const lamps = kit.mesh(merge([0, 1, 2, 3, 4, 5].map((i) => cyl(0.055, 20, 0, -0.32 - i * 0.36, -1.55, 'x', 16))), glow, root, { cast: false });
  lamps.receiveShadow = false;
  kit.mesh(merge([0, 1, 2, 3, 4].flatMap((i) => [box(0.3, 3, 0.5, -10.1 + i * 5.05, -1.1, -1.72, 0.03)])), 'frame', root);
  const mirror = studio.steel('#5b4630', { metal: 1, rough: 0.55, wear: 0.05, key: 'mirror', after: 'float ly = fract((vOP.y + 0.32) / 0.36 + 0.5) - 0.5; glowing += vec3(0.7, 0.13, 0.015) * exp(-ly * ly * 60.0) * 0.35 * step(vOP.y, 0.1);' });
  kit.mesh(box(20.8, 2.9, 0.12, 0, -1.2, -2.05, 0.01), mirror, root);
  kit.mesh(merge([box(21.4, 3.6, 0.7, 0, -1.2, -2.5, 0.06), box(21.4, 0.5, 3.2, 0, -3.6, -1.2, 0.06), box(0.5, 6.4, 1, -10.6, -2.6, -2.6, 0.05), box(0.5, 6.4, 1, 10.6, -2.6, -2.6, 0.05)]), 'blue', root);
  const shield = studio.steel('#9aa7b4', { metal: 0.9, rough: 0.28, wear: 0.08, key: 'shield' });
  kit.mesh(merge([-1, 1].map((s) => box(30, 0.1, 0.5, 0, -0.08, s * 0.66, 0.02)).concat([box(30, 0.34, 0.08, 0, 0.1, 0.9, 0.02)])), shield, root);
  kit.mesh(merge([box(30, 0.3, 1.5, 0, 2.75, 0, 0.05), box(30, 0.12, 1.1, 0, 1.6, 0, 0.03)]), 'die2', root);
  const lamp = new THREE.PointLight('#ff8a3c', 5, 9, 1.5);
  lamp.position.set(0, -2.4, 0.6);
  root.add(lamp);
  return {
    spans: [[C.heat, C.blow]], root,
    rig: { at: [0, -0.6, 0], size: 9, floor: -5.9, dir: [-0.3, 1, 1.2], env: 0.8, key: 0.7, bloom: 0.07 },
    update: (t) => {
      items.forEach(({ g, spin, heat }, i) => {
        const x = ((((i * GAP + V * (t - C.heat)) % (2 * HALF)) + 2 * HALF) % (2 * HALF)) - HALF;
        g.position.x = x;
        spin.rotation.y = 5.5 * t + i;
        heat.value = heatAt(x);
      });
    },
    labels: (t): FilmLabel[] => (t < C.heat + 0.5 ? [] : [L('Infrared lamps', [-3, -1.4, -1.5], 'l'), L('Shield for the neck', [2.6, 0.1, 0.9], 'r'), L('Spindle turns', [0.4, 2, 0], 'r')]),
  };
}

// ═════════════ stretch blow molding ═════════════
function blower(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const UP = 3; // support ring on the picture
  const all = kit.group(root);
  all.position.y = UP;
  // ── mold: two halves and the base ──
  const SPLIT = -187;
  const R = 58;
  const heel = FORM.findIndex(([, y], i) => i > 60 && y >= SPLIT);
  const upper = FORM.slice(heel).filter(([, y]) => y < -0.01);
  const lower = FORM.slice(0, heel);
  const side: P2[] = [[upper[0][0] + 0.05, SPLIT], ...upper.map(([r, y]) => [r + 0.05, y] as const), [PET.neck + 0.1, -0.4], [R, -0.4], [R, SPLIT]];
  const water = studio.steel('#1c7fd0', { metal: 0, rough: 0.2, wear: 0, bump: 0, key: 'coolant', after: 'float cw = fn3(vec3(vOP.xy * 9.0, uTime * 3.0)); diffuseColor.rgb = mix(vec3(0.02, 0.20, 0.52), vec3(0.10, 0.52, 0.86), cw); glowing += diffuseColor.rgb * 0.35; rough = 1.0;' });
  const polished = studio.steel('#b4bcc6', { metal: 1, rough: 0.2, wear: 0.05, key: 'polished-mold' });
  const halves = [-1, 1].map((s) => {
    const g = kit.group(all);
    const m = kit.tool(mm(side), 'carbide', g, s > 0 ? { from: 1.5 * PI, to: 2 * PI } : { from: PI, to: 1.5 * PI }, { seg: 64 });
    (m.children[0] as THREE.Mesh).material = polished;
    kit.mesh(merge([box(1.5, 187 * U, 2.6, s * (R * U + 0.6), (SPLIT * U) / 2, -1.31, 0.04)]), 'die', g);
    kit.mesh(faceGeo(([[R + 0.1, -0.4], [R + 47, -0.4], [R + 47, SPLIT], [R + 0.1, SPLIT]] as const).map(([r, y]) => [s * r * U, y * U] as const)), kit.face('die'), g, { cast: false }).position.z = 0.002;
    kit.mesh(merge([-28, -62, -96, -130, -164].map((y) => { const c = new THREE.CircleGeometry(4.2 * U, 24).translate(s * 47 * U, y * U, 0.006); c.deleteAttribute('uv'); return c; })), water, g, { cast: false });
    kit.mesh(cyl(0.5, 5, s * (R * U + 3.8), -96 * U, -1.2, 'x', 40), 'bright', g);
    return { g, s };
  });
  const base = kit.group(all);
  const floorLine: P2[] = [...lower.map(([r, y]) => [r, y - 0.05] as const), [lower[lower.length - 1][0] + 0.05, SPLIT - 0.1], [R - 14, SPLIT - 0.1], [R - 14, -224], [0, -224]];
  const bt = kit.tool(mm(floorLine), 'carbide', base, true, { seg: 90 });
  (bt.children[0] as THREE.Mesh).material = polished;
  kit.tool(mm([[0, -224.1], [R + 6, -224.1], [R + 6, -240], [12, -240], [12, -330], [0, -330]]), 'die2', base, true);
  // ── plate that holds the neck, blowing nozzle, rod ──
  kit.tool(mm(outline([[PET.neck + 0.3, PET.ringH + 0.2], [PET.ring + 1.4, PET.ringH + 0.2], [PET.ring + 1.4, 0.1], [62, 0.1], [62, 9, 1], [PET.neck + 2.6, 9]])), 'ring', all, true);
  const nozzle = kit.group(all);
  kit.tool(mm(outline([[6.6, 23], [9.4, 23], [9.4, 21.2], [15.4, 21.2], [15.4, 11], [24, 11, 1], [24, 52, 3], [14, 58], [14, 100], [6.6, 100]])), 'punch', nozzle, true);
  const rod = kit.group(all);
  const TIP = 5.6;
  kit.mesh(turned(mm([...Array.from({ length: 13 }, (_, i): P2 => { const a = -PI / 2 + (i * PI) / 24; return [TIP * Math.cos(a), TIP + TIP * Math.sin(a)]; }).map(([r, y], i) => [i ? r : 0, y] as const), [TIP, 420], [0, 420]]), { seg: 48 }), 'bright', rod);
  // ── plastic ──
  const heat = { value: 0.6 };
  const [pet, cut] = [petMat(kit, heat), petCut(kit, heat)];
  const cold = petMat(kit);
  const part = kit.group(all);
  const sheet = new Sheet(BOTTLE.length, 96, BACK);
  kit.mesh(sheet.skin, pet, part, { cast: false }).renderOrder = 4;
  kit.mesh(sheet.cut, cut, part, { cast: false });
  kit.mesh(neckGeo(BACK), cold, part, { cast: false }).renderOrder = 4;
  const nl = neckLine();
  for (const k of [-1, 1]) kit.mesh(faceGeo(nl.map(([r, y]) => [k * r, y] as const)), petCut(kit), part, { cast: false });
  // the wall is thin on the picture: a bright line shows where it is
  kit.fx(all, new Sparks(studio, { n: 130, at: [0, -1.6, 0.05], dir: [0, -0.15, 0], spread: 2.4, speed: [0.8, 3], g: 0, life: 0.7, width: 0.014, streak: 0.05, jitter: [0.12, 1.4, 0.02], window: [BLOW.air[0] + 0.3, BLOW.air[1] + 0.6], bright: 0.16, drag: 1.4 }, 91));
  // ── frame ──
  kit.mesh(merge([box(13, 0.7, 3.4, 0, UP + 6.4, -3.4, 0.1), box(1, 15, 1.2, -6.6, 0, -3.8, 0.1), box(1, 15, 1.2, 6.6, 0, -3.8, 0.1), box(15, 0.8, 5, 0, -7, -2.2, 0.1)]), 'blue', root);
  let key = '';
  return {
    spans: [[C.blow, C.fill]], root,
    rig: { at: [0, 0.2, 0], size: 7, floor: -7.4, dir: [-0.3, 0.8, 1.2], env: 0.9, key: 0.8 },
    update: (t) => {
      const enter = ease(t, ...BLOW.enter);
      const long = stretched(t);
      const wide = bubble(t);
      const k = `${long.toFixed(4)} ${wide.toFixed(4)}`;
      if (k !== key) { key = k; sheet.set(bottleWall(long, wide), { scale: U, thick: 1 + 1.4 * wide }); }
      // from the front, between the open halves
      part.position.set(-3.4 * (1 - enter), 0, 5.5 * (1 - enter));
      heat.value = 0.6 * (1 - ease(t, BLOW.air[1] - 1.4, BLOW.air[1] + 1));
      const shut = ease(t, ...BLOW.shut) - ease(t, ...BLOW.open);
      halves.forEach(({ g, s }) => { g.position.x = s * 2.1 * (1 - shut); });
      base.position.y = -0.9 * (1 - shut);
      const down = ease(t, ...BLOW.nozzle) - ease(t, BLOW.up[0] + 0.5, BLOW.up[1] + 0.3);
      nozzle.position.y = 1.7 * (1 - down);
      const reach = rodAt(t);
      const touch = -(REACH.from + (REACH.to - REACH.from) * reach);
      // the rod first comes down to the closed end, then pushes it
      const near = ease(t, BLOW.nozzle[0] + 0.2, BLOW.rod[0]) - ease(t, BLOW.up[0] + 0.8, BLOW.up[1] + 0.4);
      rod.position.y = (touch + 0.1) * U * clamp(near, 0, 1) + 2.4 * (1 - near);
    },
    labels: (t): FilmLabel[] => {
      if (t < BLOW.shut[0]) return t > C.blow + 0.5 ? [L('Mold half', [-3.9, 0.5, 0], 'l'), L('Warm preform', [part.position.x + 0.3, UP - 1, part.position.z], 'r')] : [];
      if (t < BLOW.rod[0]) return [L('Blowing nozzle', [0.5, nozzle.position.y + UP + 1, 0], 'r'), L('Neck stays cold', [-0.36, UP + 0.4, 0], 'l')];
      if (t < BLOW.air[0] + 0.8) return [L('Stretch rod', [0.12, UP + 0.6 - 2, 0], 'r'), L('Preform gets longer', [-0.28, UP - 2, 0], 'l')];
      if (t < BLOW.air[1]) return [L('Air', [0.3, UP - 1.8, 0], 'r'), L('Bubble', [-0.8, UP - 2, 0], 'l'), L('Cooling water', [47 * U, UP - 130 * U, 0], 'r')];
      if (t < BLOW.up[0]) return [L('Wall, 0.3 mm', [-32 * U, UP - 104 * U, 0], 'l'), L('Base is filled last', [0.6, UP - 188 * U, 0], 'r')];
      return t > BLOW.open[0] + 0.5 && t < C.fill - 0.2 ? [L('Finished bottle', [0.92, UP - 3, 0], 'r')] : [];
    },
  };
}

export const blowing = (kit: Kit): FilmSet[] => [oven(kit), blower(kit)];
