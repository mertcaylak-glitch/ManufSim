import { describe, expect, it } from 'vitest';
import { BARREL, BARREL_FLANGE, BASE, BILLET, bored, D, faster, HEAD, L, PIERCE, PISTON, ROD, SEALS, turnedOutside, volume, WELD, X, type XR } from './shape';
import { BORE, HONE, STROKE, THREAD, TURN } from './script';

const steps = (a: number, b: number, n = 60) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const kg = (l: readonly XR[]) => volume(l) * 7.85e-6;
/** Largest radius of a part inside a range of x. */
const top = (l: readonly XR[], a: number, b: number) => Math.max(...l.filter(([x]) => x >= a && x <= b).map(([, r]) => r));

describe('cylinder film: the parts', () => {
  it('fit into each other and give the stroke', () => {
    expect(X.joint - D.head.pilot - (X.piston + D.piston)).toBe(D.stroke);
    expect(top(PISTON, 0, 9999)).toBeLessThan(D.bore);
    expect(top(ROD, 0, 9999)).toBe(D.rod);
    expect(top(HEAD, X.joint - 74, X.joint - 1)).toBeLessThanOrEqual(D.bore);
    for (const s of SEALS) for (const [, r] of s.line) { if (s.on === 'piston') expect(r).toBeLessThan(D.bore); else expect(r).toBeGreaterThan(D.rod); }
    expect(BARREL_FLANGE[0][1]).toBe(D.od);
    expect(Math.min(...WELD.map(([x]) => x))).toBe(0);
  });
  it('weigh what the drawing of the barrel says', () => {
    expect(kg(BARREL)).toBeGreaterThan(270);
    expect(kg(BARREL)).toBeLessThan(280);
    expect(kg(BASE)).toBeGreaterThan(50);
  });
});

describe('cylinder film: machining', () => {
  it('only takes metal away', () => {
    let last = Infinity;
    for (const x of steps(L, 0)) { const v = volume(turnedOutside(x)); expect(v).toBeLessThanOrEqual(last + 1); last = v; }
    last = Infinity;
    for (const a of steps(L, 0)) { const v = volume(bored(a, L)); expect(v).toBeLessThanOrEqual(last + 1); last = v; }
    for (const b of steps(L, 0)) { const v = volume(bored(0, b)); expect(v).toBeLessThanOrEqual(last + 1); last = v; }
    for (const [a, b] of [[L, L], [900, L], [900, 1200]]) expect(bored(a, b)).toHaveLength(9);
  });
  it('uses the depths of cut of the calculation', () => {
    expect(D.rough - D.raw.bore).toBeCloseTo(3.85, 6);
    expect(D.fine - D.rough).toBeCloseTo(1, 6);
    expect(D.raw.od - D.od).toBeCloseTo(1.5, 6);
    expect(D.bore - D.fine).toBeCloseTo(0.15, 6);
  });
  it('the boring bar fits into the raw bore and reaches the middle', () => {
    // the bar hangs under the tip of the insert
    expect(D.raw.bore - (D.fine - 52 + D.bar)).toBeGreaterThan(5);
    expect(BORE.reach).toBeLessThanOrEqual(L / 2 + 1);
  });
  it('tools move without jumps', () => {
    for (const f of [TURN.x, BORE.rough, BORE.fine, THREAD.x, HONE.x]) {
      let last = f(0);
      for (const t of steps(0, 160, 16000)) { expect(Math.abs(f(t) - last), `${t}`).toBeLessThan(60); last = f(t); }
    }
  });
  it('the thread is cut with one pitch per turn', () => {
    const [a, b] = [THREAD.cut[0] + 1, THREAD.cut[1] - 1];
    const turns = Math.abs(THREAD.spin(b) - THREAD.spin(a)) / (2 * Math.PI);
    expect(Math.abs(THREAD.x(b) - THREAD.x(a)) / turns).toBeCloseTo(D.thread.pitch, 3);
  });
  it('the rod moves by the stroke and no further', () => {
    for (const t of steps(0, 160, 4000)) { expect(STROKE(t)).toBeGreaterThan(-1e-6); expect(STROKE(t)).toBeLessThanOrEqual(D.stroke); }
  });
});

describe('cylinder film: piercing', () => {
  it('keeps the volume: the tube runs out faster than the billet runs in', () => {
    expect(faster(-400)).toBeCloseTo(1, 6);
    const out = (Math.PI * BILLET ** 2) / (Math.PI * (D.raw.od ** 2 - D.raw.bore ** 2));
    expect(faster(250)).toBeCloseTo(out, 6);
    expect(out).toBeGreaterThan(2.4);
    for (const x of steps(-300, 300)) expect(PIERCE.inner(x)).toBeLessThan(PIERCE.outer(x));
  });
});
