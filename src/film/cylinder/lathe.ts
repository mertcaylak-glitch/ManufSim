/** The lathe of the cylinder film: outside turning, boring in the cut tube, groove and thread. */
import * as THREE from 'three';
import { box, cyl, merge } from '../geo';
import { label as L, type FilmSet, type Kit } from '../kit/set';
import { BACK, prism, sections, shapeOf, turned } from '../kit/solids';
import { outline } from '../kit/path';
import { ease } from '../timing';
import type { FilmLabel } from '../types';
import { barrelSkin, chipGeo, Chips, chipSteel, FULL, gold, INSERT_MID, insertGeo, Jet, LINES, Live, lying, prof, threadedWall, threadInsertGeo, threadSkin } from './geo';
import { BORE, C, SPIN, T, THREAD, TURN, U } from './script';
import { bored, D, L as LEN, turnedOutside } from './shape';

const PI = Math.PI;
const END = LEN * U;

/** Headstock with chuck, slanted bed, cover plates; returns the turning part and a turret that carries the tool. */
function machine(kit: Kit, root: THREE.Object3D, o: { steady?: number; tail?: boolean } = {}) {
  const FLOOR = -6.4;
  // spindle and three jaw chuck: the tube starts at x = 0 behind the jaws
  const chuck = kit.group(root);
  const c = lying(kit, chuck);
  kit.mesh(turned(prof([[-240, 60], [-240, 250, 6], [-40, 250, 10], [-40, 110], [-60, 105], [-60, 60]]), { seg: 96 }), 'frame', c);
  kit.mesh(turned(prof([[-150, 250], [-150, 253], [-130, 253], [-130, 250]]), { seg: 96 }), 'bright', c);
  for (let k = 0; k < 3; k++) {
    const j = kit.group(chuck);
    j.rotation.x = (k * 2 * PI) / 3 + 0.5;
    const s = D.raw.od * U + 0.01;
    kit.mesh(merge([box(0.55, 1.05, 0.72, -0.12, s + 0.62, 0, 0.04), box(1.15, 0.52, 0.6, 0.55, s + 0.26, 0, 0.03), box(0.5, 0.42, 0.6, 0.22, s + 0.72, 0, 0.03)]), 'bright', j);
    kit.mesh(merge([cyl(0.1, 0.05, 0.16, s + 0.8, 0, 'x', 20), cyl(0.1, 0.05, 0.16, s + 1.02, 0, 'x', 20)]), 'dark', j);
  }
  kit.mesh(merge([box(6.4, 8.6, 6.6, -5.65, -1, -0.6, 0.25), cyl(2.75, 0.5, -2.6, 0, 0, 'x', 72)]), 'white', root);
  kit.mesh(merge([box(6.5, 0.5, 6.7, -5.65, 2.2, -0.6, 0.08), box(6.5, 1.6, 6.7, -5.65, -4.6, -0.6, 0.1)]), 'dark', root);
  // slanted bed with two ways, sheet metal behind and below
  const bed = kit.group(root);
  bed.position.set(11, -3, -2.6);
  bed.rotation.x = 0.62;
  kit.mesh(merge([box(30, 0.9, 5.4, 0, -0.6, 0, 0.1)]), 'frame', bed);
  kit.mesh(merge([box(30, 0.34, 0.62, 0, 0, 1.55, 0.03), box(30, 0.34, 0.62, 0, 0, -1.55, 0.03)]), 'bright', bed);
  const back = studioWall(kit);
  kit.mesh(merge([box(34, 12, 0.3, 11, 2.4, -6.2, 0.05)]), back, root);
  kit.mesh(merge([box(30, 0.24, 7, 11, -5.2, 0.2, 0.04)]), back, root);
  if (o.steady !== undefined) {
    // ring with three rollers that keeps the free end from sagging; its front half is cut away
    const g = lying(kit, root, o.steady);
    const line = prof([[-30, 190, 4], [-30, 262, 4], [30, 262, 4], [30, 190, 4]]);
    kit.mesh(turned(line, { ...BACK, seg: 60 }), 'blue', g);
    kit.mesh(sections(line, BACK), kit.face('blue'), g, { cast: false });
    kit.mesh(merge([box(0.9, 3.4, 1.6, o.steady, -4, -1, 0.08), box(1.6, 0.5, 3, o.steady, -5, -1, 0.06)]), 'blue', root);
    for (const a of [0.13, 0.5, 0.87]) {
      const q = kit.group(root);
      q.position.set(o.steady, 0, 0);
      q.rotation.x = -PI * a;
      const s = D.od * U + 0.01;
      kit.mesh(merge([cyl(0.2, 0.36, 0, s + 0.2, 0, 'x', 32)]), 'bright', q);
      kit.mesh(box(0.24, 0.42, 0.28, 0, s + 0.5, 0, 0.02), 'dark', q);
    }
  }
  if (o.tail) {
    // live centre that carries the free end
    const g = lying(kit, root, END);
    kit.mesh(turned(prof([[-40, 0], [-40, 78, 4], [70, 132, 4], [105, 132, 4], [105, 0]]), { seg: 72 }), 'bright', g);
    kit.mesh(turned(prof([[105, 0], [105, 62], [420, 62], [420, 0]]), { seg: 48 }), 'punch', g);
    kit.mesh(merge([box(3.4, 3.6, 3.4, END + 5.9, -0.4, -0.6, 0.25), box(3.8, 2.6, 4.2, END + 5.9, -3.2, -1.4, 0.15)]), 'white', root);
    return { chuck, FLOOR, centre: g };
  }
  return { chuck, FLOOR, centre: undefined };
}
/** Telescopic covers behind the work: folded steel sheets, wet and dark. */
const studioWall = (kit: Kit) => kit.studio.steel('#454a51', { metal: 0.6, rough: 0.5, wear: 0.25, bump: 0.04, key: 'cyl-cover', after: 'float cv = fract(vOP.x * 0.62); diffuseColor.rgb *= 0.62 + 0.5 * smoothstep(0.0, 0.06, cv); ' });
/** Tool holder that comes from above, with its place in the turret; the tip of the tool is at the origin. */
function fromAbove(kit: Kit, parent: THREE.Object3D, kind: 'turn' | 'groove' | 'thread'): THREE.Group {
  const g = kit.group(parent);
  if (kind === 'turn') {
    kit.mesh(insertGeo(false), gold(kit), g, { cast: true });
    kit.mesh(cyl(0.03, 0.02, INSERT_MID[0], -INSERT_MID[1], 0.004, 'z', 20), 'dark', g);
    kit.mesh(merge([prism(shapeOf([[0.03, 0.03], [0.17, 0.05], [0.42, 0.3], [0.42, 1.5], [0.06, 1.5], [0.02, 0.4]]), -0.4, -0.064), box(0.2, 0.12, 0.1, 0.2, 0.24, -0.02, 0.02)]), 'dark', g);
  } else if (kind === 'groove') {
    kit.mesh(prism(shapeOf([[-0.06, 0], [0.06, 0], [0.055, 0.3], [-0.055, 0.3]]), -0.05, 0), gold(kit), g);
    kit.mesh(merge([prism(shapeOf([[-0.05, 0.08], [0.05, 0.08], [0.05, 0.5], [0.24, 0.6], [0.24, 1.5], [-0.12, 1.5], [-0.12, 0.6], [-0.05, 0.5]]), -0.34, -0.052)]), 'dark', g);
  } else {
    kit.mesh(threadInsertGeo(), gold(kit), g);
    kit.mesh(cyl(0.032, 0.02, 0, 0.145, 0.004, 'z', 20), 'dark', g);
    kit.mesh(merge([prism(shapeOf([[-0.03, 0.07], [0.03, 0.07], [0.15, 0.26], [0.2, 0.5], [0.2, 1.5], [-0.16, 1.5], [-0.16, 0.5], [-0.14, 0.26]]), -0.36, -0.052)]), 'dark', g);
  }
  // clamping block and the twelve sided turret behind it
  kit.mesh(merge([box(1.5, 1.5, 1.7, 0.62, 2.15, -0.6, 0.06)]), 'frame', g);
  const t = kit.group(g);
  t.position.set(1, 4.2, -1);
  kit.mesh(turned([[0, -0.75], [1.95, -0.75], [1.95, 0.75], [0, 0.75]], { seg: 12 }).rotateZ(-PI / 2).rotateX(PI / 12), 'frame', t);
  kit.mesh(merge([cyl(1.1, 0.14, -0.8, 0, 0, 'x', 48), ...Array.from({ length: 6 }, (_, k) => cyl(0.16, 0.1, -0.78, 1.5 * Math.cos((k * PI) / 3), 1.5 * Math.sin((k * PI) / 3), 'x', 20))]), 'dark', t);
  kit.mesh(merge([box(3.4, 2.6, 2.8, 2.5, -0.2, -0.9, 0.15)]), 'white', t);
  return g;
}
/** The chip that is just being formed: it grows, curls and breaks. */
function growing(kit: Kit, parent: THREE.Object3D, size: number): (t: number, on: boolean) => void {
  const g = kit.group(parent);
  const steel = chipSteel(kit);
  const steps = [0.7, 1.3, 2, 2.8, 3.6, 4.4].map((a) => kit.mesh(chipGeo(a).translate(-0.32, 0, 0), steel, g));
  g.scale.setScalar(size);
  return (t, on) => { const k = Math.floor(((t * 5) % 1) * steps.length); steps.forEach((m, i) => { m.visible = on && i === k; }); };
}

// ═════════════ outside ═════════════
function outside(kit: Kit): FilmSet {
  const root = kit.group();
  const { chuck, FLOOR, centre } = machine(kit, root, { tail: true });
  const spin = { value: 0 };
  const tube = new Live(7, { from: 0, to: 2 * PI }, 144);
  kit.mesh(tube.skin, barrelSkin(kit, 'turning', { spin }), lying(kit, root));
  const tool = fromAbove(kit, root, 'turn');
  const curl = growing(kit, tool, 0.15);
  const tip = (t: number) => TURN.x(t) * U;
  const on = (t: number) => TURN.x(t) < LEN - 2;
  const chips = new Chips(kit, root, { n: 130, life: 1.5, window: [C.turn + 1.2, C.bore + 1], at: (t) => [tip(t), D.od * U + 0.03, 0.08], v: [0.25, 1.1, 2.1], spread: 0.9, g: 13, floor: (_, z) => (Math.abs(z) < 1.2 ? -99 : -4.9), size: 0.17, on }, 11);
  const jet = new Jet(kit, root, { v: [-1.05, -3.6, -1.7], g: 9, time: 0.19, r: 0.045, window: [C.turn + 0.9, C.bore], hose: [[0.24, 0.72, 0.28], [0.42, 1.2, 0.1]] }, 43);
  return {
    spans: [[C.turn, C.bore]], root,
    rig: (t) => ({ at: [Math.min(13, tip(t) + 0.5), 0, 0], size: t < C.turn + 2.6 ? 9 : 5.5, floor: FLOOR, dir: [-0.35, 1, 1], env: 0.85, key: 0.9 }),
    update: (t) => {
      const x = tip(t);
      tube.set(turnedOutside(TURN.x(t)));
      spin.value = SPIN(t);
      chuck.rotation.x = SPIN(t);
      if (centre) centre.rotation.x = 0;
      tool.position.set(x, D.od * U + 0.9 * (1 - ease(t, C.turn + 0.2, C.turn + 1.2)), 0);
      curl(t, on(t));
      jet.update(t, [x + 0.24, tool.position.y + 0.86, 0.36]);
      chips.update(t);
    },
    labels: (t): FilmLabel[] => (t < C.turn + 0.5 || t > C.bore - 0.3 ? [] : t < C.turn + 2.2 ? [L('Turret with the tools', [tip(t) + 1, 4.6, 0], 'l'), L('Tailstock', [END + 5, 0.4, 1], 'r')]
      : [L('Rolling skin', [tip(t) - 1.6, 0.5, 1.26], 'l'), L('Carbide insert', [tip(t) + 0.07, D.od * U + 0.12, 0], 'r'), L('Turned, 270 mm', [tip(t) + 1.9, 0.4, 1.28], 'r')]),
  };
}

// ═════════════ boring ═════════════
function boring(kit: Kit): FilmSet {
  const root = kit.group();
  const { chuck, FLOOR } = machine(kit, root, { steady: 16.1 });
  const spin = { value: 0 };
  const tube = new Live(9, { from: PI, to: 2 * PI }, 96);
  const g = lying(kit, root);
  kit.mesh(tube.skin, barrelSkin(kit, 'boring', { spin }, { side: THREE.DoubleSide }), g);
  kit.mesh(tube.cut, kit.cutFace(), g, { cast: false });
  // long bar with its head; the tip of the insert is at the origin of the group
  const bar = kit.group(root);
  const steel = kit.studio.steel('#7b828b', { metal: 0.95, rough: 0.3, wear: 0.12, bump: 0.02, key: 'cyl-bar' });
  kit.mesh(insertGeo(true), gold(kit), bar);
  kit.mesh(cyl(0.03, 0.02, INSERT_MID[0], INSERT_MID[1], 0.004, 'z', 20), 'dark', bar);
  kit.mesh(prism(shapeOf(outline([[0.035, -0.035], [0.16, -0.045, 0.02], [0.62, -0.13, 0.1], [1.5, -0.13], [1.5, -0.91], [0.34, -0.91, 0.12], [0.075, -0.6, 0.06]])), -0.42, -0.064), steel, bar);
  kit.mesh(turned([[0, 1.1], [0.36, 1.1], [0.4, 1.18], [0.4, 11.6], [0, 11.6]], { seg: 56 }).rotateZ(-PI / 2).translate(0, -0.52, 0), steel, bar);
  kit.mesh(merge([box(0.2, 0.1, 0.09, 0.24, -0.17, -0.02, 0.02), cyl(0.045, 0.06, 0.36, -0.26, -0.05, 'z', 16)]), 'dark', bar);
  // block that holds the bar, on the turret
  kit.mesh(merge([box(2.4, 1.7, 1.7, 11.9, -0.52, 0, 0.1), box(3.2, 3.4, 3, 14.6, -0.2, -1.2, 0.2), box(4, 2.8, 4, 15.6, -3, -2.2, 0.15)]), 'white', bar);
  kit.mesh(merge([box(0.34, 1.9, 1.9, 11, -0.52, 0, 0.06), ...[0.5, 1, 1.5].map((k) => cyl(0.11, 0.1, 10.9 + k, 0.34, 0.45, 'y', 20))]), 'dark', bar);
  const curl = growing(kit, bar, 0.17);
  const second = (t: number) => t >= T.fine;
  const x = (t: number) => (second(t) ? BORE.fine(t) : BORE.rough(t));
  const r = (t: number) => (second(t) ? D.fine : D.rough);
  const on = (t: number) => x(t) < LEN - 1 && t < T.half + 1.2;
  // chips fall onto the bore below, or out of the cut
  const floor = (_: number, z: number) => (z < 0.12 ? -Math.sqrt(Math.max(0.01, 1.05 ** 2 - z * z)) : -5);
  const chips = new Chips(kit, root, { n: 120, life: 1.5, window: [C.bore + 2.4, T.half + 1.2], at: (t) => [x(t) * U + 0.05, r(t) * U - 0.09, 0.08], v: [0.75, -1.2, 0.7], spread: 0.85, g: 10, floor, size: 0.16, on }, 19);
  const jet = new Jet(kit, root, { v: [-2.9, 2.75, 0.1], g: 8, time: 0.125, r: 0.036, window: [C.bore + 1.8, T.half + 1.2], drops: 70 }, 47);
  return {
    spans: [[C.bore, C.thread]], root,
    rig: (t) => {
      const near = t >= T.cut && t < T.half;
      return { at: near ? [x(t) * U, 0.3, 0] : [11, 0, 0], size: near ? (t < T.fine ? 3 : 3.4) : 12, floor: FLOOR, dir: near ? [-0.3, 0.55, 1] : [-0.35, 0.9, 1], env: 0.95, key: near ? 0.8 : 0.95 };
    },
    update: (t) => {
      const q = x(t);
      const far = t > T.half + 1.2;
      const mid = BORE.reach;
      tube.set(second(t) ? bored(mid, far ? mid : q) : bored(q, LEN));
      spin.value = SPIN(t);
      chuck.rotation.x = SPIN(t);
      // on its way back the bar keeps away from the wall
      bar.position.set(q * U, r(t) * U - 0.05 * ease(t, T.half + 1.2, T.half + 1.5), 0);
      curl(t, on(t));
      jet.update(t, [q * U + 0.36, r(t) * U - 0.31, -0.02]);
      chips.update(t);
    },
    labels: (t): FilmLabel[] => {
      const p = x(t) * U;
      if (t < C.bore + 0.6 || t > C.thread - 0.3) return [];
      if (t < T.cut - 0.2) return [L('Chuck', [-0.6, 2.2, 1], 'l'), L('Boring bar, 80 mm', [p + 2.4, r(t) * U - 0.4, 0.38], 'r'), L('Steady rest', [16.1, 2.3, 0], 'r')];
      if (t < T.fine - 0.2) return t > T.cut + 0.2 ? [L('Raw bore, 210 mm', [p - 0.55, 1.05, -0.1], 'l'), L('Depth of cut 3.85 mm', [p - 0.03, 1.07, 0], 'l'), L('Bored to 217.7 mm', [p + 0.75, D.rough * U, -0.06], 'r'), L('Carbide insert', [p + INSERT_MID[0], r(t) * U + INSERT_MID[1] + 0.02, 0], 'r')] : [];
      if (t < T.half - 0.2) return t > T.fine + 0.9 ? [L('Fine cut 1 mm', [p - 0.02, 1.094, 0], 'l'), L('Finished to 219.7 mm', [p + 0.9, D.fine * U, -0.06], 'r')] : [];
      return t > T.half + 0.3 ? [L('Raw half', [5.2, 1.2, 0], 'l'), L('Bored half', [12.2, 1.2, 0], 'r')] : [];
    },
  };
}

// ═════════════ groove and thread ═════════════
function threading(kit: Kit): FilmSet {
  const root = kit.group();
  const { chuck, FLOOR } = machine(kit, root, { steady: 13.4 });
  const work = kit.group(root);
  const g = lying(kit, work);
  const still = { value: 0 };
  const skin = barrelSkin(kit, 'end', { spin: still }, { side: THREE.DoubleSide });
  const { from, groove } = D.thread;
  const g0 = from - groove;
  kit.mesh(turned(prof([[0, D.fine], [0, D.od], [g0, D.od], [g0, D.thread.grooveR - 0.5], [g0 + 0.2, D.thread.grooveR - 0.5], [g0 + 0.2, D.fine]]), { seg: 144 }), skin, g);
  // floor of the groove rises out of the full tube
  const ring = new Live(4, { from: 0, to: 2 * PI }, 144);
  kit.mesh(ring.skin, skin, g);
  const [deep, before, at] = [{ value: 0 }, { value: 0 }, { value: 0 }];
  const wall = kit.studio.steel('#b3b9c0', { metal: 1, rough: 0.3, wear: 0.1, bump: 0.01, key: 'cyl-thread', ...threadSkin({ from, to: LEN - 0.5, r: D.od, pitch: D.thread.pitch, depth: D.thread.depth }, { deep, before, at }), after: LINES });
  kit.mesh(threadedWall(from, LEN - 3, D.od, D.thread.pitch, 12, 160, FULL), wall, g);
  kit.mesh(turned(prof([[from, D.fine], [from, D.od - 0.02], [from + 0.3, D.od - 0.02], [from + 0.3, D.fine]]), { seg: 144 }), skin, g);
  kit.mesh(turned(prof([[LEN - 3, D.fine], [LEN - 3, D.od - 2.6], [LEN, D.od - 3], [LEN, D.fine + 2], [LEN - 7, D.fine]]), { seg: 144 }), skin, g);
  const parting = fromAbove(kit, root, 'groove');
  const pointed = fromAbove(kit, root, 'thread');
  const curl = [growing(kit, parting, 0.14), growing(kit, pointed, 0.12)];
  const cut1 = (t: number) => THREAD.groove(t) > 0 && t < C.thread + 1.9;
  const cut2 = (t: number) => t > THREAD.cut[0] + 0.25 && t < THREAD.cut[1] - 0.4;
  const chips = new Chips(kit, root, { n: 90, life: 1.3, window: [C.thread + 0.8, THREAD.cut[1]], at: (t) => (t < T.thread ? [(g0 + groove / 2) * U, 1.36, 0.08] : [THREAD.x(t) * U, 1.36, 0.06]), v: [0.2, 0.9, 1.5], spread: 0.6, g: 12, floor: (_, z) => (Math.abs(z) < 1.2 ? -99 : -4.9), size: 0.1, on: (t) => cut1(t) || cut2(t) }, 29);
  const jet = new Jet(kit, root, { v: [0.95, -3.4, -1.55], g: 9, time: 0.17, r: 0.032, window: [C.thread + 0.7, THREAD.cut[1]], hose: [[-0.2, 0.62, 0.25], [-0.3, 1.1, 0.1], [-0.2, 1.7, -0.3]] }, 53);
  return {
    spans: [[C.thread, C.hone]], root,
    rig: { at: [17.6, 0.4, 0], size: 4.6, floor: FLOOR, dir: [-0.5, 1, 1], env: 0.95, key: 0.85 },
    update: (t) => {
      const first = t < T.thread;
      const a = first ? SPIN(t) : THREAD.spin(t);
      work.rotation.x = a; chuck.rotation.x = a;
      const depth = THREAD.sunk(t);
      ring.set([[g0 + 0.1, D.fine], [g0 + 0.1, D.od - depth - 0.001], [from + 0.1, D.od - depth - 0.001], [from + 0.1, D.fine]]);
      parting.visible = first;
      pointed.visible = !first;
      parting.position.set((g0 + groove / 2) * U, (D.od - THREAD.groove(t)) * U, 0);
      const x = THREAD.x(t);
      const out = ease(t, THREAD.cut[1] - 0.1, THREAD.cut[1] + 0.35);
      // the last pass: earlier ones have already cut most of the depth
      deep.value = first ? 0 : 1; before.value = first ? 0 : 0.62; at.value = x * U;
      pointed.position.set(x * U, (D.od - D.thread.depth + 9 * out) * U, 0);
      curl[0](t, cut1(t)); curl[1](t, cut2(t));
      jet.update(t, [(first ? g0 + groove / 2 : x) * U - 0.18, (first ? parting : pointed).position.y + 0.74, 0.31]);
      chips.update(t);
    },
    labels: (t): FilmLabel[] => {
      if (t < C.thread + 0.5 || t > C.hone - 0.3) return [];
      if (t < T.thread - 0.2) return [L('Grooving tool', [(g0 + 6) * U, D.od * U + 0.3, 0], 'l'), ...(t > C.thread + 1.6 ? [L('Groove, 12 mm wide', [(g0 + 6) * U, 0.55, 1.22], 'l')] : [])];
      const p = THREAD.x(t) * U;
      return t > T.thread + 0.4 ? [L('Threading insert', [p, D.od * U + 0.12, 0], 'l'), L('Pitch 4 mm', [Math.min(END - 0.06, p + 0.3), 0.62, 1.2], 'r')] : [];
    },
  };
}
export const turning = (kit: Kit): FilmSet[] => [outside(kit), boring(kit), threading(kit)];
