/** Start of the cylinder film: a hot billet becomes a seamless tube, the tube is sawn to length. */
import * as THREE from 'three';
import { Puffs, Sparks } from '../fx';
import { box, cyl, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { turned } from '../kit/solids';
import { ease, lin, mix } from '../timing';
import type { FilmLabel } from '../types';
import type { Uniforms } from '../shading';
import { barrelSkin, Chips, Jet, Live, lying, prof } from './geo';
import { C, U } from './script';
import { BILLET, D, faster, PIERCE, type XR } from './shape';

const PI = Math.PI;

// ═════════════ rotary piercing ═════════════
function piercing(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  // time at which the metal of the billet's front passes a place: it runs faster behind the plug
  const V = 128; // mm/s of the billet
  const N = 34;
  const [X0, X1] = [-900, 1250];
  const place = (() => {
    const [xs, way] = [[-240], [0]];
    for (let x = -240; x < X1; x += 5) { xs.push(x + 5); way.push(way[way.length - 1] + 5 / faster(x + 2.5)); }
    return (s: number) => { if (s <= 0) return -240 + s; for (let i = 1; i < xs.length; i++) if (way[i] >= s) return mix(xs[i - 1], xs[i], (s - way[i - 1]) / (way[i] - way[i - 1])); return X1; };
  })();
  const front = (t: number) => place(V * (t - C.tube - 1.4));
  /** Outline of the hot metal from the left edge of the picture to its front. */
  const metal = (x1: number): XR[] => {
    const end = Math.max(x1, X0 + 10);
    const xs = Array.from({ length: N }, (_, i) => mix(-240, 240, i / (N - 1))).map((x) => Math.min(x, end));
    const top: XR[] = [[X0, BILLET], ...xs.map((x) => [x, PIERCE.outer(x)] as const), [end, PIERCE.outer(end)]];
    const low: XR[] = [[end, PIERCE.inner(end)], ...[...xs].reverse().map((x) => [x, PIERCE.inner(x)] as const), [X0, 0]];
    return [...top, ...low];
  };
  const spin = { value: 0 };
  const flow = { value: 0 };
  const count = metal(0).length;
  const [open, whole] = [new Live(count, { from: PI, to: 2 * PI }, 56), new Live(count, { from: 0, to: 2 * PI }, 96)];
  const HOT = `float hx = vOP.y; float sk = fbm3(vec3(vOP.x * 2.4, vOP.y * 1.1 - uFlow, vOP.z * 2.4)); float T0 = 1190.0 - 60.0 * smoothstep(0.5, 6.0, hx);`;
  const uniforms: Uniforms = { uSpin: spin, uFlow: flow };
  const skin = studio.steel('#5a3a30', {
    metal: 0, rough: 0.85, wear: 0.1, bump: 0.15, key: 'hot-tube', uniforms, side: THREE.DoubleSide,
    vertexMain: '{ float c0 = cos(uSpin); float s0 = sin(uSpin); vOP.xz = mat2(c0, s0, -s0, c0) * vOP.xz; }',
    after: `${HOT} float scale = smoothstep(0.42, 0.66, sk); glowing = heatGlow(T0 - 250.0 - 210.0 * scale) * 0.8;`,
  });
  const face = studio.steel('#6a3a20', {
    metal: 0, rough: 0.9, wear: 0, bump: 0, key: 'hot-cut', uniforms, side: THREE.DoubleSide,
    after: `${HOT} float r0 = abs(vOP.x); glowing = heatGlow(T0 - 90.0 - 55.0 * smoothstep(0.7, 1.4, r0) + 40.0 * (sk - 0.5)) * 0.9;`,
  });
  const bar = lying(kit, root);
  kit.mesh(open.skin, skin, bar, { cast: false });
  kit.mesh(open.cut, face, bar, { cast: false });
  const full = kit.mesh(whole.skin, skin, bar, { cast: false });
  // plug on its long bar
  const plugLine: XR[] = [[PIERCE.nose, 0], ...Array.from({ length: 14 }, (_, i) => { const x = mix(PIERCE.nose, PIERCE.plug, ((i + 1) / 14) ** 1.4); return [x, Math.max(2, PIERCE.inner(x) - 1.2)] as const; }), [PIERCE.plug + 60, D.raw.bore - 2], [PIERCE.plug + 60, 0]];
  const plug = lying(kit, root);
  kit.mesh(turned(prof(plugLine), { seg: 64 }), studio.steel('#5c5654', { metal: 0.6, rough: 0.5, wear: 0.3, bump: 0.05, key: 'plug', after: 'glowing = heatGlow(820.0 - 130.0 * clamp(vOP.y, 0.0, 2.6)) * 0.55;' }), plug);
  kit.mesh(turned(prof([[PIERCE.plug + 60, 0], [PIERCE.plug + 60, 62], [2600, 62], [2600, 0]]), { seg: 40 }), 'frame', plug);
  // two barrel shaped rolls with slanted axes, above and below
  const rolls = [1, -1].map((s) => {
    const g = kit.group(root);
    g.position.set(0, s * (1.22 + 2.6), 0);
    g.rotation.set(0, (s * 9 * PI) / 180, 0);
    const r = lying(kit, g);
    const line: XR[] = [[-330, 0], [-330, 214, 8], [-20, 260], [20, 260], [330, 228, 8], [330, 0]];
    kit.mesh(turned(prof(line), { seg: 96 }), studio.steel('#6d747d', { metal: 0.85, rough: 0.42, wear: 0.25, bump: 0.05, key: 'pierce-roll', after: 'float kn = abs(fract(atan(vOP.z, vOP.x) * 9.0 + vOP.y * 2.0) - 0.5); diffuseColor.rgb *= 0.82 + 0.36 * smoothstep(0.1, 0.3, kn);' }), r);
    kit.mesh(turned(prof([[-560, 0], [-560, 90, 5], [560, 90, 5], [560, 0]]), { seg: 48 }), 'bright', r);
    kit.mesh(merge([-1, 1].map((k) => cyl(1.35, 0.1, k * 3.42, 0, 0, 'x', 48))), 'dark', g);
    return r;
  });
  // stand behind, guides for billet and tube
  kit.mesh(merge([box(9.4, 13.5, 1.2, 0, 0, -4.1, 0.15), box(1.4, 13.5, 3.4, -5.3, 0, -3, 0.15), box(1.4, 13.5, 3.4, 5.3, 0, -3, 0.15), box(12, 1.3, 4, 0, 6.9, -2.8, 0.15)]), 'blue', root);
  kit.mesh(merge([box(9, 0.5, 2.6, -11, -2.2, -0.6, 0.1), box(12, 0.5, 2.6, 12.4, -2.2, -0.6, 0.1), ...[-14, -11, -8, 8, 11.5, 15].map((x) => box(0.7, 3.6, 2, x, -4.2, -0.6, 0.08))]), 'frame', root);
  const guides = [-13.4, -10.4, -7.6, 7.6, 10.6, 13.6].map((x) => { const g = kit.group(root); g.position.set(x, -1.72, 0); kit.mesh(turned([[0, -1], [0.34, -1], [0.18, 0], [0.34, 1], [0, 1]], { seg: 32 }).rotateX(PI / 2), 'bright', g); return g; });
  const lamp = new THREE.PointLight('#ff6a22', 24, 16, 1.5);
  lamp.position.set(2.5, 0.4, 2.2);
  root.add(lamp);
  const back = new THREE.PointLight('#ff5a18', 10, 12, 1.5);
  back.position.set(-4, 0.3, -1.6);
  root.add(back);
  kit.fx(root, new Sparks(studio, { n: 150, at: [0.6, 0, 0], dir: [0.3, 0.5, 0.6], spread: 1.1, speed: [0.8, 4.6], g: 9, life: 0.9, width: 0.014, streak: 0.018, jitter: [1.4, 1.2, 0.3], window: [C.tube + 2.4, C.saw], bright: 0.55 }, 31));
  kit.fx(root, new Puffs(studio, { n: 26, kind: 'smoke', at: [1, 1.4, -1], jitter: [3, 0.4, 0.4], rise: 1.3, size: [0.5, 1.9], life: 3.2, window: [C.tube + 2, C.saw], color: '#8a7a70', strength: 0.16 }, 13));
  let last = '';
  return {
    spans: [[C.tube, C.saw]], root,
    rig: { at: [0, 0, 0], size: 12, floor: -6.2, dir: [-0.4, 0.9, 1], env: 0.62, key: 0.5, rim: 0.8, bloom: 0.3 },
    update: (t) => {
      const x = front(t);
      const isCut = t > C.tube + 2.2;
      const line = metal(x);
      if (last !== x.toFixed(2) + isCut) { last = x.toFixed(2) + isCut; if (isCut) open.set(line); else whole.set(line); }
      full.visible = !isCut;
      bar.children[0].visible = bar.children[1].visible = isCut;
      spin.value = -3.2 * t;
      flow.value = V * U * t;
      rolls.forEach((r) => { r.rotation.y = 0; r.children.forEach((c) => { c.rotation.y = 1.75 * t; }); });
      plug.children[0].rotation.y = plug.children[1].rotation.y = 1.2 * t;
      guides.forEach((g, i) => { g.rotation.z = -(i < 3 ? 1 : 2.5) * 5.6 * t; });
      lamp.intensity = 24 * ease(x, -200, 500);
    },
    labels: (t): FilmLabel[] => (t < C.tube + 3 || t > C.saw - 0.3 ? [] : [L('Billet, about 1200 °C', [-3.2, 0.2, 0], 'l'), L('Slanted roll', [-0.6, 3.4, 2.4], 'l'), ...(t > C.tube + 4 ? [L('Plug', [1.5, 0.35, 0.9], 'r'), L('Tube', [3.6, 1.2, 0], 'r')] : [])]),
  };
}

// ═════════════ band saw ═════════════
function sawing(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const [gone, kerf] = [C.saw + 7.1, 0.028];
  const R = D.raw.od * U;
  const skin = barrelSkin(kit, 'stock', { spin: { value: 0 } });
  const depth = { value: 0 };
  const wall = (a: number, b: number): XR[] => [[a, D.raw.bore], [a, D.raw.od], [b, D.raw.od], [b, D.raw.bore]];
  // the piece at the left is the barrel, the stock comes from the right
  const LEN = 940; // the picture shows its last part
  const piece = lying(kit, root);
  kit.mesh(turned(prof(wall(-LEN, -kerf * 50)), { seg: 128 }), skin, piece);
  const stock = lying(kit, root);
  kit.mesh(turned(prof(wall(kerf * 50, 1500)), { seg: 128 }), skin, stock);
  // metal of the kerf that is not yet cut
  const rest = lying(kit, root);
  kit.mesh(turned(prof(wall(-kerf * 50 - 0.4, kerf * 50 + 0.4)), { seg: 128 }), barrelSkin(kit, 'kerf', { spin: { value: 0 } }, { uniforms: { uDepth: depth }, cut: 'edge = vOP.x + uDepth;' }), rest);
  // saw frame with two wheels that sinks through the tube
  const frame = kit.group(root);
  const [WX, WR] = [5.4, 2.1];
  // blade: a thin strip on edge, teeth down, crossing the tube along z
  const run = { value: 0 };
  const steel = studio.steel('#c3c8ce', {
    metal: 1, rough: 0.3, wear: 0.1, bump: 0.01, key: 'saw-band', uniforms: { uRun: run },
    cut: 'float tp = fract((vOP.z + uRun) * 6.5); edge = vOP.y + 0.17 - 0.055 * tp;',
    after: 'rough *= 0.8 + 0.5 * fn3(vec3(0.0, vOP.y * 30.0, (vOP.z + uRun) * 0.8));',
  });
  kit.mesh(new THREE.BoxGeometry(0.02, 0.36, 2 * WX).translate(0, 0.01, 0), steel, frame);
  // housings of the two wheels, bridge between them
  kit.mesh(merge([box(1.1, 2 * WR + 0.9, 2 * WR + 0.6, 0, WR + 0.12, -WX - 0.9, 0.4), box(1.1, 2 * WR + 0.9, 2 * WR + 0.6, 0, WR + 0.12, WX + 0.9, 0.4), box(0.9, 1.2, 2 * WX - 2, 0, 2 * WR + 0.1, 0, 0.12)]), 'yellow', frame);
  // guides that hold the band on both sides of the tube
  kit.mesh(merge([-1, 1].flatMap((s) => [box(0.34, 0.5, 0.5, 0, 0.42, s * 1.95, 0.05), box(0.2, 3.6, 0.42, 0.24, 2.2, s * 1.95, 0.04)])), 'dark', frame);
  // vise, roller table, bed
  kit.mesh(merge([-1, 1].map((s) => box(1.6, 2.6, 0.7, 1.55, -0.3, s * (R + 0.37), 0.08))), 'frame', root);
  kit.mesh(merge([-1, 1].map((s) => box(1.2, 2.2, 0.5, -1.35, -0.4, s * (R + 0.27), 0.08))), 'frame', root);
  kit.mesh(merge([box(5.2, 3.4, 8, 0, -4.7, 0, 0.15), box(3, 1.4, 2.4, -1.7, -2.2, 0, 0.08), box(3, 1.4, 2.4, 1.7, -2.2, 0, 0.08)]), 'blue', root);
  const rollers = [-8.4, -6.2, -4, 4, 6.4, 8.8, 11.2].map((x) => { const g = kit.group(root); g.position.set(x, -R - 0.36, 0); kit.mesh(cyl(0.34, 4.2, 0, 0, 0, 'z', 28), 'bright', g); return g; });
  kit.mesh(merge([-1, 1].flatMap((s) => [box(7, 0.6, 0.3, -6.4, -R - 0.5, s * 2.25, 0.04), box(10, 0.6, 0.3, 8, -R - 0.5, s * 2.25, 0.04)]).concat([-9, -4, 4, 8, 12].flatMap((x) => [-1, 1].map((s) => box(0.4, 4.4, 0.4, x, -4, s * 2.25, 0.04))))), 'frame', root);
  const top = (t: number) => R + 0.2 - (2 * R + 0.42) * lin(t, C.saw + 1.6, gone - 0.2) ** 0.97 + 1.1 * (1 - ease(t, C.saw - 0.4, C.saw + 1.5)) + 3.4 * ease(t, gone + 0.25, C.turn + 0.2);
  // chips fall from the lower side of the cut, cooled by a jet
  const chips = new Chips(kit, root, { n: 90, life: 1.5, window: [C.saw + 1.7, gone - 0.3], at: (t) => [0, top(t) - 0.1, 1.25], v: [0, 0.1, 1.3], spread: 0.45, g: 11, floor: () => -2.9, size: 0.13, color: '#a7abb0' }, 3);
  const jet = new Jet(kit, root, { v: [-0.9, -0.9, -2.6], g: 9, time: 0.17, r: 0.05, window: [C.saw + 1.3, gone], hose: [[0.4, 0.5, 0.9], [0.5, 1.5, 0.9], [0.34, 2.4, 0.4]] }, 41);
  return {
    spans: [[C.saw, C.turn]], root,
    rig: { at: [0, -0.4, 0], size: 9.5, floor: -6.4, dir: [-0.6, 1, 0.75], env: 0.9 },
    update: (t) => {
      const y = top(t);
      frame.position.y = y + 0.17;
      depth.value = y;
      rest.visible = t < gone;
      run.value = 5.2 * t;
      // the piece rolls away on the table
      const away = 1.9 * ease(t, gone + 0.35, C.turn + 0.7);
      piece.position.x = -away;
      rollers.forEach((r, i) => { r.rotation.z = i < 3 ? away / 0.34 : 0; });
      jet.update(t, [0.28, y + 0.62, 1.62]);
      chips.update(t);
    },
    labels: (t): FilmLabel[] => (t < C.saw + 0.6 || t > C.turn - 0.3 ? [] : [L('Saw band', [0, top(t) + 0.2, 1.7], 'r'), L('Vise', [1.6, 0.7, R + 0.7], 'r'), L('Barrel, 1836 mm', [-0.75, 1.3, 0.35], 'l')]),
  };
}
export const opening = (kit: Kit): FilmSet[] => [piercing(kit), sawing(kit)];
