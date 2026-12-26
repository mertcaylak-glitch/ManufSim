import { describe, expect, it } from 'vitest';
import { canBody, CAN, CUP, CUP_H, cupping, H_RAW, H_TRIM, ironing, levelOf, ROOM, TRAVEL, V0, V_TRIM } from './shape';
import { turnedVolume as vol } from '../kit/volume';
import { bodyEdge, endEdge, R_BODY, T_BODY, T_END, Z0 } from './seam';

const steps = (a: number, b: number, n = 60) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

describe('can film: the sheet keeps its volume', () => {
  it('while the cup is drawn and while the wall is ironed', () => {
    for (const d of steps(0, 60)) expect(vol(cupping(d)) / V0, `cup ${d}`).toBeCloseTo(1, 2);
    for (const x of steps(0, TRAVEL)) expect(vol(ironing(x)) / V0, `ironing ${x}`).toBeCloseTo(1, 2);
  });
  it('gets thinner only at the wall', () => {
    const q = canBody();
    const wall = q.filter((s) => s.y > 30 && s.y < 80).map((s) => s.t);
    expect(Math.max(...wall)).toBeLessThan(CAN.t0 * 0.45);
    expect(q[0].t).toBeCloseTo(CAN.t0, 2);
    expect(CUP[0].t).toBeCloseTo(CAN.t0, 6);
  });
  it('is trimmed, never too short', () => {
    expect(H_RAW).toBeGreaterThan(H_TRIM + 2);
    expect(V_TRIM).toBeLessThan(V0);
    expect(CUP_H).toBeGreaterThan(20);
  });
  it('has room for 330 ml, and the level rises with the volume', () => {
    expect(ROOM.v[ROOM.v.length - 1]).toBeGreaterThan(330e3);
    let last = -1;
    for (const v of steps(100, 330e3)) { const y = levelOf(v); expect(y).toBeGreaterThan(last); last = y; }
    expect(last).toBeLessThan(CAN.H);
  });
});

describe('can film: double seam', () => {
  it('end and body never run through each other', () => {
    for (const s of steps(0, 2)) {
      const body = [...steps(0, 1.8, 30).map((d) => [R_BODY, Z0 - d] as const), ...bodyEdge(s)];
      for (const p of endEdge(s)) for (const q of body) expect(Math.hypot(p[0] - q[0], p[1] - q[1]) - (T_END + T_BODY) / 2, `stage ${s}`).toBeGreaterThan(-0.05);
    }
  });
});
