/** Middle of the can film: washer, printer, oven, lacquer inside, necking and flanging. */
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { Puffs, Sparks } from '../fx';
import { box, cyl, flat, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { outline, type Station } from '../kit/path';
import { BACK, Sheet } from '../kit/solids';
import { ease, lin, mix, pulse } from '../timing';
import { artwork, byHeight, canSkin, INKS } from './art';
import { mm } from './form';
import { C, T, U } from './script';
import { CAN, canBody, H_TRIM, NECK_Y } from './shape';

const PI = Math.PI;
/** Fewer stations for cans that are small on the picture. */
export const thin = (st: readonly Station[], keep: number) => st.filter((q, i) => i % keep === 0 || i === st.length - 1 || q.y < 11 && i % 2 === 0);
export const canGeo = (st: readonly Station[], seg = 72, thick = 1.6): THREE.BufferGeometry => {
  const s = new Sheet(st.length, seg);
  s.set(st, { scale: U, thick, mark: byHeight });
  s.skin.computeBoundingSphere();
  return s.skin;
};

// ═════════════ washer ═════════════
function washer(kit: Kit): FilmSet {
  const root = kit.group();
  const { studio } = kit;
  const FLOOR = -4;
  const [COLS, ROWS, P] = [16, 4, 3.75];
  const { mat } = canSkin(kit, 'plain', { uInk: 0, uCoat: -9 });
  const cans = new THREE.InstancedMesh(canGeo(thin(canBody(), 5), 48), mat, COLS * ROWS);
  cans.castShadow = cans.receiveShadow = true;
  cans.frustumCulled = false;
  if (mat.userData.depth) cans.customDepthMaterial = mat.userData.depth as THREE.Material;
  root.add(cans);
  // wire belt
  const wireU = { uGo: { value: 0 } };
  const wire = kit.mesh(flat(64, 16, [0, 1, 0], [0, 0, 0]), studio.steel('#8d949c', { metal: 0.9, rough: 0.4, side: THREE.DoubleSide, key: 'wire', uniforms: wireU, cut: 'vec2 wq = abs(fract(vec2(vOP.x - uGo, vOP.z) * 1.6) - 0.5); edge = max(wq.x, wq.y) - 0.41;' }), root);
  wire.position.y = -0.03;
  kit.mesh(merge([...[-1, 1].map((s) => box(64, 0.9, 0.3, 0, -0.3, s * 8.1, 0.05)), ...[-24, -16, -8, 0, 8, 16, 24].flatMap((x) => [-1, 1].map((s) => box(0.5, 3.4, 0.4, x, -2.3, s * 8.1, 0.04)))]), 'frame', root);
  // three hoods: acid, water, hot air
  const arch = (x: number, w: number, paint: 'blue' | 'yellow' | 'red') => {
    kit.mesh(merge([box(w, 0.7, 17, x, 8.6, 0, 0.1), ...[-1, 1].flatMap((s) => [box(0.55, 8.4, 0.55, x + (s * (w - 0.55)) / 2, 4.2, -8.3, 0.05), box(0.55, 8.4, 0.55, x + (s * (w - 0.55)) / 2, 4.2, 8.3, 0.05)]), box(w, 8.2, 0.2, x, 4.3, -8.5, 0.03)]), paint, root);
  };
  arch(-10, 9, 'yellow'); arch(1.5, 9, 'blue'); arch(13, 9, 'red');
  const pipes = (x: number, w: number) => kit.mesh(merge([-5.6, -1.9, 1.9, 5.6].flatMap((z) => [cyl(0.16, w - 0.6, x, 7.7, z, 'x', 16), ...Array.from({ length: 4 }, (_, i) => cyl(0.1, 0.34, x + (i - 1.5) * 2, 7.45, z, 'y', 12, 0.2))])), 'bright', root);
  pipes(-10, 9); pipes(1.5, 9);
  const rain = (x: number, color: string, seed: number) => kit.fx(root, new Sparks(studio, { n: 2300, at: [x, 7.25, 0], dir: [0, -1, 0], spread: 0.22, speed: [7, 13], g: 20, life: 0.62, width: 0.014, streak: 0.03, jitter: [3.7, 0.06, 6.6], window: [C.wash - 2, C.print], grain: color, bright: 1.15, drag: 0.4, floor: 0.02 }, seed));
  rain(-10, '#e6ddb0', 51); rain(1.5, '#bcd8ec', 53);
  for (const [x, col] of [[-10, '#b5b097'], [1.5, '#a9bac8']] as const) kit.fx(root, new Puffs(studio, { n: 30, at: [x, 0.8, 0], jitter: [4, 0.8, 7], kind: 'smoke', rise: 0.8, size: [0.7, 2.2], life: 2.4, window: [C.wash - 3, C.print], color: col, strength: 0.13 }, 55));
  // heaters of the dryer
  kit.mesh(merge([-5.6, -1.9, 1.9, 5.6].map((z) => cyl(0.17, 8, 13, 7.6, z, 'x', 16))), glowing(kit, '#ff7a2a', 1.8), root, { cast: false });
  const heat = new THREE.PointLight('#ff9a4a', 16, 22, 1.4);
  heat.position.set(13, 6.5, 0);
  root.add(heat);
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PI);
  const [V, S] = [new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
  return {
    spans: [[C.wash, C.print]], root,
    rig: { at: [1, 1.5, 0], size: 17, floor: FLOOR, dir: [-0.3, 1, 0.9], env: 0.7, fill: 1, key: 0.7 },
    update: (t) => {
      const go = 3.1 * (t - C.wash);
      wireU.uGo.value = go % 0.625;
      for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
        const x = ((((i + (j % 2) * 0.5) * P + go) % (COLS * P)) + COLS * P) % (COLS * P) - (COLS * P) / 2;
        cans.setMatrixAt(i * ROWS + j, M.compose(V.set(x, H_TRIM * U, (j - 1.5) * P), Q, S));
      }
      cans.instanceMatrix.needsUpdate = true;
    },
    labels: (t) => (t > C.wash + 0.7 && t < C.print - 0.3 ? [L('Acid', [-10, 7.6, 5.6], 'l'), L('Rinsing water', [1.5, 7.6, 5.6], 'r'), L('Hot air', [13, 7.6, 5.6], 'r')] : []),
  };
}
export const glowing = (kit: Kit, color: string, power: number) => kit.studio.keep(new THREE.MeshStandardMaterial({ color: '#201008', emissive: color, emissiveIntensity: power, roughness: 0.6 }));

// ═════════════ printer ═════════════
const PRESS = { period: 1.72, roll: 1.2, blankets: 4 } as const;
function printer(kit: Kit): FilmSet {
  const { studio } = kit;
  const root = kit.group();
  const FLOOR = -12;
  const r = (CAN.r + 0.25) * U;
  const turn = 2 * PI * r;
  const v = turn / PRESS.roll; // speed of the blanket
  const R = (PRESS.blankets * v * PRESS.period) / (2 * PI);
  const width = H_TRIM * U;
  // the can that is printed lies at the origin; the blanket wheel is above it, the mandrel wheel below
  const A = 1.12;
  const wheelAt = new THREE.Vector3(0, (R + r) * Math.sin(A), -(R + r) * Math.cos(A));
  const RM = 6;
  const discAt = new THREE.Vector3(0, -RM * Math.sin(A), RM * Math.cos(A));
  // angle around x in the plane (z, y): 0 = to the front, positive = up
  const on = (c: THREE.Vector3, radius: number, a: number) => new THREE.Vector3(0, c.y + radius * Math.sin(a), c.z + radius * Math.cos(a));

  const STATIONS = [1.32, 0.86, 0.4] as const; // ink units around the wheel, the last one next to the can
  const arts = [1, 2].map((n) => studio.keep(artwork(n, 1024)));
  const blanketU = { uAng: { value: 0 }, uArt1: { value: arts[0] as THREE.Texture }, uArt2: { value: arts[1] as THREE.Texture }, uArt: { value: null as THREE.Texture | null } };
  const { mat: canMat } = canSkin(kit, 'probe');
  void canMat;
  blanketU.uArt.value = studio.keep(artwork(3, 1024));
  const pitch = (2 * PI) / PRESS.blankets;
  const wheel = kit.group(root);
  wheel.position.copy(wheelAt);
  const drum = kit.group(wheel);
  // local angle of the wheel: atan(y, z); the front side moves down
  const drumMat = studio.steel('#3a3d43', {
    metal: 0.2, rough: 0.5, wear: 0.1, key: 'blanket', uniforms: blanketU,
    after: `
      float la = atan(vOP.y, vOP.z); float seg = mod(la, ${pitch.toFixed(6)}) / ${pitch.toFixed(6)};
      float f = seg / ${(PRESS.roll / PRESS.period).toFixed(5)};            // 0..1 along a blanket
      float wa = mod(la + uAng + 1.2, 6.2831853) - 1.2; // angle in the room, 0 = place of the can
      float hy = vOP.x / ${width.toFixed(4)} + 0.5;
      if (f < 1.0 && length(vOP.yz) > ${(R - 0.02).toFixed(3)} && hy > 0.0 && hy < 1.0) {
        diffuseColor.rgb = vec3(0.10, 0.105, 0.115); rough = 1.1;
        vec2 uv = vec2(1.0 - f, 1.0 - hy); // mirror image
        vec4 ink = vec4(0.0);
        if (wa > 0.0 && wa < ${(STATIONS[0] + A).toFixed(3)}) ink = wa > ${(STATIONS[1] + A).toFixed(3)} ? texture2D(uArt1, uv) : wa > ${(STATIONS[2] + A).toFixed(3)} ? texture2D(uArt2, uv) : texture2D(uArt, uv);
        diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb / max(ink.a, 0.02), ink.a * 0.94);
        rough = mix(rough, 0.55, ink.a);
      } else { diffuseColor.rgb = vec3(0.32, 0.33, 0.35); shine = 0.9; rough = 0.9; }`,
  });
  const drumGeo = cyl(R, width + 0.5, 0, 0, 0, 'x', 200);
  kit.mesh(drumGeo, drumMat, drum);
  kit.mesh(merge([cyl(R - 0.5, width + 0.9, 0, 0, 0, 'x', 120)]), 'frame', drum);
  // ink units: plate cylinder and ink rollers
  const inkers = STATIONS.map((a, i) => {
    const g = kit.group(root);
    const Rp = 2.1;
    const spin: { m: THREE.Object3D; r: number; s: number }[] = [];
    const put = (radius: number, at: THREE.Vector3, m: THREE.Material | 'rubber' | 'bright', s: number, len = width) => {
      const q = kit.group(g);
      q.position.copy(at);
      kit.mesh(cyl(radius, len, 0, 0, 0, 'x', 64), m, q);
      kit.mesh(cyl(0.3, len + 1.6, 0, 0, 0, 'x', 24), 'bright', q);
      spin.push({ m: q, r: radius, s });
    };
    const inkMat = (rough: number) => studio.steel(INKS[i], { metal: 0, rough, wear: 0.05, bump: 0, key: 'ink', after: 'rough = 1.0; diffuseColor.rgb *= 0.92 + 0.16 * fn3(vec3(atan(vOP.y, vOP.z) * 4.0, vOP.x * 3.0, 1.0));' });
    put(Rp, on(wheelAt, R + Rp, a), studio.steel(INKS[i], { metal: 0.1, rough: 0.4, wear: 0.05, bump: 0, key: `plate${i}`, after: 'float pa = abs(fract(atan(vOP.y, vOP.z) / 2.0944) - 0.5); if (pa > 0.44) { diffuseColor.rgb = vec3(0.5, 0.52, 0.55); shine = 0.8; } rough = 0.9;' }), 1);
    const p2 = on(wheelAt, R + 2 * Rp + 0.75, a);
    put(0.75, p2, inkMat(0.25), -1);
    put(0.62, on(wheelAt, R + 2 * Rp + 1.9, a + 0.05), 'rubber', 1);
    put(0.9, on(wheelAt, R + 2 * Rp + 3.2, a - 0.02), inkMat(0.2), -1);
    const c = on(wheelAt, R + Rp + 2, a);
    for (const s of [-1, 1]) { const plate = kit.mesh(box(0.35, 2.2, 7.4, 0, 0, 0, 0.06), 'blue', g); plate.position.set(s * (width / 2 + 0.55), c.y, c.z); plate.rotation.x = -a; }
    return spin;
  });
  // mandrel wheel with six cans
  const N = 6;
  const disc = kit.group(root);
  disc.position.copy(discAt);
  const discSpin = kit.group(disc);
  const dx = -width / 2 - 0.55;
  kit.mesh(merge([cyl(RM + 1.2, 0.5, dx - 0.4, 0, 0, 'x', 96), cyl(1.4, 2, dx - 1.4, 0, 0, 'x', 48)]), 'die', discSpin);
  const body = canGeo(thin(canBody(), 3), 88);
  const stations = Array.from({ length: N }, (_, i) => {
    const g = kit.group(discSpin);
    const a = (i / N) * 2 * PI;
    g.position.set(0, RM * Math.sin(a), RM * Math.cos(a));
    const spin = kit.group(g);
    kit.mesh(merge([cyl(1.56, width - 0.7, -0.35, 0, 0, 'x', 48), cyl(0.5, 1, dx, 0, 0, 'x', 24)]), 'rubber', spin);
    const { mat, u } = canSkin(kit, 'print', { uInk: 0, uGloss: 0, uCoat: -9 });
    const c = kit.group(spin);
    c.rotation.z = PI / 2; // base to the right, open end over the mandrel
    c.position.x = width / 2;
    kit.mesh(body, mat, c);
    return { spin, u };
  });
  // varnish roller two places further on the mandrel wheel
  const vAt = on(discAt, RM + r + 0.72, PI - A - (4 * PI) / N);
  const varnish = kit.group(root);
  varnish.position.copy(vAt);
  kit.mesh(cyl(0.7, width, 0, 0, 0, 'x', 48), studio.steel('#d8cfb8', { metal: 0, rough: 0.12, wear: 0, bump: 0, key: 'varnish' }), varnish);
  kit.mesh(cyl(0.26, width + 1.6, 0, 0, 0, 'x', 24), 'bright', varnish);
  kit.mesh(merge([box(1.4, 9, 9, dx - 2.3, -5.4, discAt.z, 0.15), box(1.6, 36, 5, -width / 2 - 2.6, 5, wheelAt.z - 1, 0.15)]), 'blue', root);

  const start = C.print + 0.35;
  return {
    spans: [[C.print, T.oven]], root,
    rig: (t) => ({ at: [0, t < 65.4 ? 5 : 0, 1], size: t < 65.4 ? 17 : 9, floor: FLOOR, dir: [0.45, 0.5, 1], env: 0.72, fill: 1.3, key: 0.7 }),
    update: (t) => {
      const q = (t - start) / PRESS.period;
      const n = Math.floor(q);
      const u = q - n;
      const rolled = clamp((u * PRESS.period) / PRESS.roll, 0, 1);
      const index = ease(u, PRESS.roll / PRESS.period, 1);
      // the front of the blanket wheel moves down; at rolled = 0 the edge of a blanket is at the can
      const down = (v * PRESS.period * q) / R;
      drum.rotation.x = down + A;
      blanketU.uAng.value = -down;
      discSpin.rotation.x = -(PI - A) + ((n + index) * 2 * PI) / N;
      stations.forEach(({ spin, u: k }, i) => {
        // number of steps until (−) or since (+) this can was at the blanket
        const at = n - i - N * Math.round((n - i) / N);
        const done = at > 0 ? 1 : at < 0 ? 0 : rolled;
        k.uInk.value = done;
        k.uGloss.value = at > 2 ? 1 : at === 2 ? rolled : 0;
        // turns against the blanket, once under the varnish roller too; the turning of the wheel is taken out
        spin.rotation.x = A - PI / 2 - 2 * PI * (done + (at === 2 ? rolled : at > 2 ? 1 : 0)) - discSpin.rotation.x;
      });
      const on1 = v * PRESS.period * q;
      inkers.forEach((list) => list.forEach(({ m, r: rr, s }) => { m.rotation.x = (-s * on1) / rr; }));
      varnish.rotation.x = on1 / 0.7;
    },
    labels: (t) => {
      if (t > C.print + 0.6 && t < 65.4) return [L('Blanket wheel', [2.6, on(wheelAt, R, -0.1).y, on(wheelAt, R, -0.1).z], 'r'), L('Ink rollers', [2.8, on(wheelAt, R + 4.2, STATIONS[2]).y, on(wheelAt, R + 4.2, STATIONS[2]).z], 'r'), L('Mandrel wheel', [dx, -4, discAt.z + 2], 'l')];
      if (t > 66 && t < T.oven - 0.3) return [L('Rubber blanket', [1.8, on(wheelAt, R, -A + 0.24).y, on(wheelAt, R, -A + 0.24).z], 'r'), L('Varnish roller', [2.4, vAt.y + 0.5, vAt.z], 'r'), L('Can on its mandrel', [-2.2, -0.2, r], 'l')];
      return [];
    },
  };
}
// ═════════════ oven ═════════════
function oven(kit: Kit): FilmSet {
  const root = kit.group();
  const FLOOR = -7;
  const { mat } = canSkin(kit, 'plain', { uCoat: -9 });
  const [P, N] = [4, 13];
  const cans = new THREE.InstancedMesh(canGeo(thin(canBody(), 4), 64), mat, 2 * N);
  cans.castShadow = cans.receiveShadow = true;
  cans.frustumCulled = false;
  root.add(cans);
  const pins = new THREE.InstancedMesh(cyl(0.13, 5.2, 0, 0, 0, 'y', 16), kit.paint('bright'), 2 * N);
  pins.castShadow = true;
  pins.frustumCulled = false;
  root.add(pins);
  const chains = [3.4, -2.2].map((y) => {
    const u = { uGo: { value: 0 } };
    const m = kit.mesh(box(60, 0.62, 0.34, 0, 0, 0, 0.04), kit.studio.steel('#565b62', { metal: 0.8, rough: 0.45, key: 'chain', uniforms: u, after: 'float cq = abs(fract((vOP.x - uGo) * 1.5) - 0.5); diffuseColor.rgb *= mix(0.25, 1.0, smoothstep(0.03, 0.09, cq)); float cp = length(vec2((fract((vOP.x - uGo) * 1.5 + 0.5) - 0.5) / 1.5, vOP.y)); diffuseColor.rgb *= mix(1.5, 1.0, smoothstep(0.11, 0.13, cp));' }), root);
    m.position.set(0, y, -3.6);
    return u;
  });
  kit.mesh(merge([box(62, 17, 0.4, 0, 1, -7.4, 0.1), box(62, 0.4, 13, 0, 9.4, -1.6, 0.1)]), 'dark', root);
  const lamps = glowing(kit, '#ff6a1e', 1.9);
  kit.mesh(merge(Array.from({ length: 12 }, (_, i) => cyl(0.2, 13, -27.5 + i * 5, 0.8, -6.4, 'y', 16))), lamps, root, { cast: false });
  kit.mesh(merge(Array.from({ length: 12 }, (_, i) => box(1.6, 13.6, 0.12, -27.5 + i * 5, 0.8, -6.9, 0.02))), 'bright', root, { cast: false });
  const warm = [-9, 4, 15].map((x) => { const p = new THREE.PointLight('#ff8a3a', 34, 26, 1.4); p.position.set(x, 1, -4.6); root.add(p); return p; });
  void warm;
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2 + 0.12, 0, 0));
  const tilt = new THREE.Quaternion();
  const V = new THREE.Vector3();
  const S = new THREE.Vector3(1, 1, 1);
  return {
    spans: [[T.oven, C.spray]], root,
    rig: { at: [0, 0.5, 0], size: 13, floor: FLOOR, dir: [-0.1, 0.8, 1.2], key: 0.5, env: 0.55, rim: 0.4, fill: 1, bloom: 0.12 },
    update: (t) => {
      const go = 3.4 * (t - T.oven);
      for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) {
        const s = k ? -1 : 1;
        const W = N * P;
        const x = ((((i * P + s * go) % W) + W) % W) - W / 2;
        const y = k ? -2.2 : 3.4;
        // base to the front, tilted so that the can cannot slide off its pin
        tilt.setFromAxisAngle(V.set(0, 0, 1), 0.9 * i + k * 2.1);
        const rot = tilt.multiply(Q);
        cans.setMatrixAt(k * N + i, M.compose(V.set(x, y - 0.75, 3.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2 - 0.12, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.9 * i + k * 2.1)), S));
        void rot;
        pins.setMatrixAt(k * N + i, M.compose(V.set(x, y - 0.12, -1), Q, S));
      }
      cans.instanceMatrix.needsUpdate = pins.instanceMatrix.needsUpdate = true;
      chains[0].uGo.value = go; chains[1].uGo.value = -go;
    },
    labels: (t) => (t > T.oven + 0.5 && t < C.spray - 0.3 ? [L('Heaters', [2.5, 6.4, -6.2], 'r'), L('Chain with pins', [-8, 3.4, -3.4], 'l')] : []),
  };
}

// ═════════════ lacquer inside ═════════════
function sprayer(kit: Kit): FilmSet {
  const root = kit.group();
  const FLOOR = -5;
  const g = kit.group(root); // open end to the right, cut along the plane z = 0
  g.rotation.z = -PI / 2;
  const st = canBody();
  const sheet = new Sheet(st.length, 96, BACK);
  sheet.set(st, { scale: U, thick: 4, mark: byHeight });
  const { mat, u } = canSkin(kit, 'coat', { uCoat: -9 });
  kit.mesh(sheet.skin, mat, g);
  kit.mesh(sheet.cut, kit.cutFace(), g, { cast: false });
  const chuck = kit.group(g);
  kit.tool(mm(outline([[0, 8.6], [14, 7.4, 2], [20, 1.4], [23, -2.4], [27, -2.4], [38, 9], [42, 9, 1.5], [42, -24, 2], [18, -24], [18, -90], [0, -90]])), 'die', chuck, BACK);
  const lance = kit.group(root);
  kit.mesh(merge([cyl(0.2, 5.2, 3, 0, 0, 'x', 24), cyl(0.3, 0.7, 0.45, 0, 0, 'x', 24), cyl(0.16, 0.3, -0.02, 0, 0, 'x', 20, 0.3), box(1.7, 1.2, 1.2, 5.8, 0, 0, 0.1), cyl(0.12, 3, 6, 1.9, 0, 'y', 16)]), 'bright', lance);
  const H = H_TRIM * U;
  const ON: [number, number] = [C.spray + 1, C.spray + 4.6];
  const mist = kit.fx(root, new Sparks(kit.studio, { n: 1500, at: [H + 0.4, 0, -0.25], dir: [-1, 0, -0.1], spread: 0.3, speed: [16, 26], g: 4, life: 0.3, width: 0.013, streak: 0.006, jitter: [0.02, 0.06, 0.05], window: ON, grain: '#e9d3a0', bright: 1.1, drag: 1.5 }, 61));
  const cloud = kit.fx(root, new Puffs(kit.studio, { n: 40, at: [H - 1.6, 0, -0.7], jitter: [1.8, 0.7, 0.4], kind: 'smoke', rise: 0.15, drift: [-1.4, 0, 0], size: [0.35, 0.95], life: 0.8, window: ON, color: '#d8c79c', strength: 0.13 }, 63));
  kit.mesh(merge([box(2.4, 5.4, 3.6, -3.4, -2.2, -0.6, 0.12), box(20, 0.6, 5, 3, FLOOR + 0.3, -0.4, 0.08), box(1.6, 5, 2, H + 6.4, -2.6, 0, 0.1)]), 'blue', root);
  return {
    spans: [[C.spray, C.neck]], root,
    rig: { at: [2.4, 0, 0], size: 7.5, floor: FLOOR, dir: [-0.5, 0.9, 1.1], env: 0.62, key: 0.42, rim: 0.6 },
    update: (t) => {
      const w = 26 * (t - C.spray);
      chuck.rotation.y = 0; // cut open: the turning shows in the lacquer
      u.uCoat.value = mix(-12, H_TRIM + 12, ease(t, ON[0] + 0.1, ON[1]));
      const inn = ease(t, C.spray + 0.2, ON[0]) * (1 - ease(t, ON[1] + 0.1, ON[1] + 0.9));
      lance.position.set(H + 0.35 + 3 * (1 - inn), 0, 0);
      void w; void mist; void cloud;
    },
    labels: (t) => (t > ON[0] + 0.2 && t < ON[1] ? [L('Nozzle', [H + 0.8, 0.1, 0], 'r'), L('Lacquer', [Math.max(0.4, u.uCoat.value * U * 0.6), -1.5, -0.4], 'l'), L('Chuck', [-0.9, 1.2, -0.3], 'l')] : t > ON[1] + 0.5 && t < C.neck - 0.2 ? [L('Coated inside', [3, 0.9, -1.2], 'r')] : []),
  };
}

// ═════════════ necking and flanging ═════════════
const STEPS = 12;
/** Beginning of every neck stroke: two slow ones, then the row of dies. */
const STROKES: readonly (readonly [number, number])[] = Array.from({ length: STEPS }, (_, i): [number, number] => (i < 2 ? [C.neck + 0.3 + i * 1.25, 1.25] : [C.neck + 2.8 + (i - 2) * 0.37, 0.37]));
const NECK_END = STROKES[STEPS - 1][0] + STROKES[STEPS - 1][1];
const neckR = (k: number) => mix(CAN.r, CAN.rNeck, k / STEPS);
function necker(kit: Kit): FilmSet {
  const root = kit.group();
  const X = 4;
  const sheet = new Sheet(220, 112, BACK);
  const { mat } = canSkin(kit, 'coat');
  kit.mesh(sheet.skin, mat, root);
  kit.mesh(sheet.cut, kit.cutFace(), root, { cast: false });
  // lifter below the can
  kit.tool(mm(outline([[0, -1.5], [30, -1.5], [30, 2, 1], [36, 9, 1], [40, 9, 1], [40, -20], [0, -20]])), 'die2', root, true);
  kit.mesh(box(12, 1, 6, 0, -1.5, -2, 0.08), 'blue', root);
  // one die for every step: the outer side of the neck it makes; in it the guide for the inside
  const dies = Array.from({ length: STEPS }, (_, i) => {
    const rn = neckR(i + 1);
    const g = kit.group(root);
    const st = canBody({ neck: rn });
    const top = st[st.length - 1].y;
    const line = st.filter((q) => q.y > NECK_Y - 1).map((q) => [q.r + q.nr * q.t * X + 0.05, q.y + q.ny * q.t * X] as const);
    kit.tool(mm(outline([[line[0][0] + 1.6, NECK_Y - 9, 1], ...line, [line[line.length - 1][0], top + 26], [54, top + 26], [54, NECK_Y - 9, 3]])), i % 2 ? 'die2' : 'die', g, true);
    const plug = kit.group(g);
    kit.tool(mm(outline([[0, top - 9], [rn - 0.15, top - 9, 1.5], [rn - 0.15, top + 34], [0, top + 34]])), 'punch', plug, true);
    return g;
  });
  // flanging head: rollers with a shoulder that bends the edge outward
  const head = kit.group(root);
  const rollers = [0, 1, 2, 3].map((i) => {
    const arm = kit.group(head);
    arm.rotation.y = (i * PI) / 2;
    const q = kit.group(arm);
    const rr = 8.5;
    q.position.x = (CAN.rNeck - rr) * U;
    const top = CAN.H;
    kit.tool(mm(outline([[0, top - 8], [rr - 0.3, top - 8, 1], [rr, top - 1.9], [rr + 0.45, top - 0.75], [rr + 1.4, top + 0.05], [rr + 3.6, top + 0.35], [rr + 3.6, top + 5, 1], [4, top + 7], [4, top + 26], [0, top + 26]])), 'ring', q);
    return q;
  });
  kit.tool(mm(outline([[0, CAN.H + 24], [30, CAN.H + 24, 2], [30, CAN.H + 44], [12, CAN.H + 44], [12, CAN.H + 130], [0, CAN.H + 130]])), 'die', head);
  const FL: [number, number] = [NECK_END + 1.1, NECK_END + 2.5];
  return {
    spans: [[C.neck, C.end]], root,
    rig: { at: [0, 4.4, 0], size: 6.4, floor: -2, dir: [-0.4, 0.8, 1.1], env: 0.95, key: 0.85 },
    update: (t) => {
      let rn: number = CAN.r;
      dies.forEach((g, i) => {
        const [a, d] = STROKES[i];
        const u = (t - a) / d;
        const downU = i < 2 ? ease(u, 0.02, 0.5) : ease(u, 0, 0.5);
        const upU = i < 2 ? ease(u, 0.58, 1) : ease(u, 0.52, 1);
        g.visible = u > 0 && u < 1;
        g.position.y = 4.3 * (1 - downU + upU);
        if (u > 0) rn = mix(neckR(i), neckR(i + 1), ease(downU, 0.8, 1));
      });
      const flange = ease(t, FL[0], FL[1]);
      sheet.set(canBody({ neck: rn, flange: flange < 0.004 ? 0 : flange }), { scale: U, thick: X, mark: byHeight });
      const inn = ease(t, NECK_END + 0.1, FL[0]) * (1 - ease(t, FL[1] + 0.2, FL[1] + 1.1));
      head.visible = t > NECK_END;
      head.position.y = 5 * (1 - inn) + 0.09 * (1 - flange) + 0.02;
      head.rotation.y = 7 * (t - NECK_END) + 0.3;
      rollers.forEach((q) => { q.rotation.y = (-7 * (t - NECK_END) * CAN.rNeck) / 8.5; });
    },
    labels: (t) => {
      const top = CAN.H * U;
      if (t > C.neck + 0.75 && t < C.neck + 2.6) return [L('Necking die', [2.4, NECK_Y * U + 0.6 + dies[t < C.neck + 1.55 ? 0 : 1].position.y, 0], 'r'), L('Guide', [0.2, NECK_Y * U + 1.7 + dies[t < C.neck + 1.55 ? 0 : 1].position.y, 0], 'l'), L('Can wall', [-CAN.r * U, 3.4, 0], 'l')];
      if (t > C.neck + 3.2 && t < NECK_END) return [L('Neck', [-1.5, top - 0.5, 0], 'l')];
      if (t > FL[0] - 0.4 && t < FL[1] + 0.3) return [L('Flanging roller', [0.9, top + 0.5, 0.5], 'r'), L('Neck', [-1.5, top - 0.5, 0], 'l')];
      if (t > FL[1] + 0.9 && t < C.end - 0.15) return [L('Flange', [(CAN.rNeck + 2) * U, top, 0], 'r'), L('Neck', [-1.5, top - 0.5, 0], 'l')];
      return [];
    },
  };
}
void pulse; void lin;
export const finishing = (kit: Kit): FilmSet[] => [washer(kit), printer(kit), oven(kit), sprayer(kit), necker(kit)];
