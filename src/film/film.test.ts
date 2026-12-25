import { describe, expect, it } from 'vitest';
import { BOX, E, FL, FULL_Y, inCore, inMetal, inOuter, inVoid, LEVELS, levelAt, RISER, RISERS, RUN, SPRUE, XA, ZB } from './elbow';
import { castingGeo, coreGeo, runnerGeo, sprueGeo } from './geo';
import { CHAPTERS, DURATION, pose, SHOTS, STREAM, T_SECTION } from './sandScript';
import { dipAt, ease, shotAt, shotCam } from './timing';

const numbers = (o: unknown): number[] => (typeof o === 'number' ? [o] : typeof o === 'object' && o ? Object.values(o).flatMap(numbers) : []);
const times = Array.from({ length: DURATION * 10 + 1 }, (_, i) => i / 10);

describe('sand casting film: script', () => {
  it('has chapters in order, each with a title and a text, over the whole length', () => {
    expect(CHAPTERS[0].at).toBe(0);
    CHAPTERS.forEach((c, i) => {
      expect(c.title.length).toBeGreaterThan(3);
      expect(c.text.length).toBeGreaterThan(40);
      expect((CHAPTERS[i + 1]?.at ?? DURATION) - c.at).toBeGreaterThan(5);
    });
  });
  it('is finite and the same whenever it is asked', () => {
    for (const t of times) {
      const n = numbers(pose(t));
      expect(n.every(Number.isFinite)).toBe(true);
      expect(pose(t)).toEqual(pose(t));
    }
  });
  it('shows exactly one set at any time', () => {
    for (const t of times) expect(Object.values(pose(t).sets).filter(Boolean)).toHaveLength(1);
  });
  it('changes the camera shot at the start of every chapter, and moves smoothly within a shot', () => {
    for (const c of CHAPTERS) expect(SHOTS.some((s) => s.keys[0][0] === c.at)).toBe(true);
    for (let i = 1; i < times.length; i++) {
      const [a, b] = [times[i - 1], times[i]];
      const k = shotAt(SHOTS, a);
      if (k !== shotAt(SHOTS, b)) continue;
      const [p, q] = [shotCam(SHOTS[k], a), shotCam(SHOTS[k], b)];
      expect(Math.abs(p.az - q.az)).toBeLessThan(3);
      expect(Math.abs(p.el - q.el)).toBeLessThan(3);
      expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z, p.d - q.d)).toBeLessThan(0.45);
    }
  });
  it('goes dark only for moments', () => {
    expect(times.filter((t) => dipAt(SHOTS, t) > 0.9).length / times.length).toBeLessThan(0.05);
  });
  it('fills only while the ladle pours, never falls back, and is full when the stream ends', () => {
    let last = -9;
    for (const t of times.filter((x) => x < T_SECTION)) {
      const { level } = pose(t).melt;
      expect(level).toBeGreaterThanOrEqual(last - 1e-9);
      if (t <= STREAM[0]) expect(level).toBeCloseTo(-FL.r, 6);
      last = level;
    }
    expect(pose(STREAM[1] + 0.2).melt.level).toBeCloseTo(FULL_Y, 6);
  });
  it('freezes like √t: the pipe wall first, the flange later, the riser last', () => {
    const wall = (E.ro - E.rc) / 2;
    const flange = (FL.a0 - FL.a1) / 2;
    const at = (d: number) => times.find((t) => t < T_SECTION && pose(t).front >= d)!;
    expect(at(wall)).toBeLessThan(at(flange));
    expect(at(flange)).toBeLessThan(T_SECTION);
    expect(RISER.r).toBeGreaterThan(2 * flange);
    expect(pose(77.4).front).toBeLessThan(RISER.r); // riser still liquid when the flange is solid
    expect(pose(77.4).front).toBeGreaterThan(flange);
  });
  it('cuts the risers only after the shakeout', () => {
    expect(pose(89).finish.cut1).toBe(0);
    expect(ease(DURATION, 97.6, 99.4)).toBe(1);
  });
});

describe('sand casting film: mold geometry', () => {
  it('keeps the metal between mold and core', () => {
    const q = E.Rb * Math.SQRT1_2;
    const mid: [number, number, number] = [E.cx + q, (E.ro + E.rc) / 2, E.cz + q];
    expect(inMetal(...mid)).toBeGreaterThan(0);
    expect(inMetal(mid[0], 0, mid[2])).toBeLessThan(0); // there is the core
    expect(inCore(mid[0], 0, mid[2])).toBeCloseTo(E.rc, 6);
    expect(inVoid(mid[0], E.ro + 0.02, mid[2])).toBeLessThan(0);
  });
  it('leaves enough sand around the cavity', () => {
    for (let x = -BOX.hx; x <= BOX.hx; x += 0.05) for (let z = -BOX.hz; z <= BOX.hz; z += 0.05) {
      if (Math.abs(x) > BOX.hx - 0.1 || Math.abs(z) > BOX.hz - 0.1) expect(inVoid(x, -0.01, z)).toBeLessThan(0);
      expect(inVoid(x, -BOX.drag + 0.3, z)).toBeLessThan(0);
    }
  });
  it('joins the runner to the well and to the cavity, and the risers to the flanges', () => {
    for (let k = 0; k <= 1; k += 0.05) expect(inVoid(RUN.x0 + (RUN.x1 - RUN.x0) * k, -0.02, RUN.z0 + (RUN.z1 - RUN.z0) * k)).toBeGreaterThan(0);
    expect(inOuter(RUN.x1, -0.05, RUN.z1)).toBeGreaterThan(0);
    for (const q of RISERS) for (let y = 0.4; y < BOX.cope; y += 0.05) expect(inMetal(q.x, y, q.z)).toBeGreaterThan(0);
    expect(RISERS[0].x).toBeCloseTo(XA, 6);
    expect(RISERS[1].z).toBeCloseTo(ZB, 6);
    expect(SPRUE.r1).toBeGreaterThan(SPRUE.r0); // tapered: narrow end at the base (choke)
  });
  it('raises the level by equal volumes', () => {
    expect(LEVELS[0]).toBeCloseTo(-FL.r, 6);
    expect(levelAt(1)).toBeCloseTo(FULL_Y, 6);
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i]).toBeGreaterThan(LEVELS[i - 1]);
    // the narrow risers fill faster than the wide casting
    expect(levelAt(1) - levelAt(0.95)).toBeGreaterThan(levelAt(0.5) - levelAt(0.45));
  });
  it('builds surfaces that lie on the depth functions, with normals pointing out of the metal', () => {
    const check = (g: { getAttribute(n: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } }, f: (x: number, y: number, z: number) => number) => {
      const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
      let bad = 0;
      for (let i = 0; i < p.count; i += 7) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
        if (Math.abs(f(x, y, z)) > 0.02) bad++;
        else if (f(x + 0.01 * n.getX(i), y + 0.01 * n.getY(i), z + 0.01 * n.getZ(i)) > f(x - 0.01 * n.getX(i), y - 0.01 * n.getY(i), z - 0.01 * n.getZ(i)) + 1e-9) bad++;
      }
      expect(bad / (p.count / 7)).toBeLessThan(0.06);
    };
    check(castingGeo(), (x, y, z) => Math.min(inOuter(x, y, z), -inCore(x, y, z)));
    check(coreGeo(), inCore);
  });
  it('builds closed index lists for every part', () => {
    for (const g of [castingGeo(0.012), coreGeo(), runnerGeo(), sprueGeo(BOX.cope, true)]) {
      const count = g.getAttribute('position').count;
      expect(Math.max(...Array.from(g.index!.array.slice(-600)))).toBeLessThan(count);
      expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
  });
});
