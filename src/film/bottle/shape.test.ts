import { describe, expect, it } from 'vitest';
import { BOTTLE, bottleWall, filled, FORM, formR, levelOf, PET, ROOM, V_BODY, V_PREFORM, wallVolume } from './shape';

const steps = (a: number, b: number, n = 20) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

describe('bottle film: the plastic keeps its volume', () => {
  it('while the preform is stretched and blown', () => {
    for (const long of steps(0, 1, 10)) for (const wide of long < 1 ? [0, 0.2] : steps(0, 1)) expect(wallVolume(bottleWall(long, wide)) / V_BODY, `${long} ${wide}`).toBeCloseTo(1, 1);
    expect(wallVolume(BOTTLE) / V_BODY).toBeGreaterThan(0.985);
    expect(wallVolume(BOTTLE) / V_BODY).toBeLessThan(1.015);
  });
  it('stays inside the mold and never tears', () => {
    for (const wide of steps(0, 1, 30)) for (const q of bottleWall(1, wide)) {
      expect(q.t).toBeGreaterThan(0.12);
      expect(q.r + q.nr * q.t).toBeLessThan(PET.R + 0.4);
      expect(q.y).toBeGreaterThan(-PET.H - 0.5);
    }
  });
  it('has the sizes of a 0.5 l bottle', () => {
    expect(Math.max(...FORM.map(([r]) => r))).toBeCloseTo(PET.R, 1);
    expect(formR(-120)).toBeGreaterThan(29);
    expect(ROOM.full / 1e3).toBeGreaterThan(505);
    expect(ROOM.full / 1e3).toBeLessThan(620);
    const body = BOTTLE.filter((q) => q.y < -70 && q.y > -170);
    const mean = body.reduce((s, q) => s + q.t, 0) / body.length;
    expect(mean).toBeGreaterThan(0.2);
    expect(mean).toBeLessThan(0.5);
    // density 1.335 g/cm³
    expect((V_PREFORM * 1.335) / 1e3).toBeGreaterThan(17);
    expect((V_PREFORM * 1.335) / 1e3).toBeLessThan(28);
  });
  it('fills the cavity by volume', () => {
    for (const v of steps(100, V_PREFORM - 1)) { const st = filled(v); expect(st[st.length - 1].v).toBeCloseTo(v, 3); }
    let last = -1e9;
    for (const v of steps(100, 5e5, 200)) { const y = levelOf(v); expect(y).toBeGreaterThan(last); last = y; }
    expect(levelOf(5e5)).toBeLessThan(0);
  });
});
