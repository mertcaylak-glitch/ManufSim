import { describe, expect, it } from 'vitest';
import { polygonArea, type Pt } from '../../core/geometry2d';
import { inside } from '../../core/contour';
import { linspace } from '../../core/numeric';
import burst from './data/c_burst.json';
import flat from './data/c_sound.json';
import good from './data/h_good.json';
import thick from './data/h_thick.json';
import thin from './data/h_thin.json';
import large from './data/r_large.json';
import small from './data/r_small.json';
import pipe from './data/x_pipe.json';
import sound from './data/x_sound.json';
import { linesAt, pieces, runs, type FlowFile } from './material';

const FORGINGS: Record<string, FlowFile> = { good, thick, thin, large, small };
const area = (f: FlowFile, u: number) => { const s = linesAt(f, u)[0]; return polygonArea(f.kind === 'half' ? s : [...s, { x: 0, y: 0 }]); };

describe('calculated metal flow', () => {
  it.each(Object.keys(FORGINGS))('%s: the volume stays constant', (k) => {
    const a0 = area(FORGINGS[k], 0);
    for (const u of linspace(0, 0.8, 9)) expect(Math.abs(area(FORGINGS[k], u) / a0 - 1), `u = ${u}`).toBeLessThan(0.03);
    // full dies: the calculated metal is slightly compressible, and the pressure is many times its yield stress there
    expect(Math.abs(area(FORGINGS[k], 1) / a0 - 1)).toBeLessThan(0.09);
  });

  it.each(Object.keys(FORGINGS))('%s: no metal inside the dies', (k) => {
    const f = FORGINGS[k];
    for (const u of linspace(0, 1, 7)) {
      const dy = (f.open as number) * (1 - u);
      const die = f.die.map(([x, y]) => ({ x, y: y - dy }));
      // 2 px = little more than one cell of the calculation
      const deep = (q: Pt) => [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => inside(die, q.x + a, q.y + b));
      expect(linesAt(f, u)[0].filter(deep).length).toBeLessThanOrEqual(3);
    }
  });

  it('the thin web is folded, the web with enough metal is not', () => {
    // surface of the web away from the dies at the end of the stroke
    const folded = (f: FlowFile) => runs(linesAt(f, 1)[0], (q) => q.x > 0.4 && q.x < 46 && Math.abs(q.y) < 7).length;
    expect(folded(thin)).toBeGreaterThan(1);
    expect(folded(good)).toBe(0);
  });

  it('the excess of the thick web leaves as flash', () => {
    const reach = (f: FlowFile) => Math.max(...linesAt(f, 1)[0].map((q) => q.x));
    expect(reach(thick)).toBeGreaterThan(reach(good) + 25);
  });

  it('the press force rises steeply when the dies are full', () => {
    for (const f of [good, large, small, thick]) {
      expect(f.load[59]).toBeGreaterThan(0.7);
      expect(f.load[30]).toBeLessThan(0.3);
    }
  });

  it('extrusion: the product runs (R / r)² times faster than the ram', () => {
    const f: FlowFile = sound;
    const front = (u: number) => Math.max(...linesAt(f, u)[0].map((q) => q.x));
    // steady flow, before the front leaves the stored length
    const [a, b] = [0.22, 0.44];
    const ratio = (front(b) - front(a)) / ((b - a) * (f.travel as number));
    expect(ratio / ((f.R as number) / (f.r as number)) ** 2).toBeGreaterThan(0.93);
    expect(ratio / ((f.R as number) / (f.r as number)) ** 2).toBeLessThan(1.07);
  });

  it('a funnel opens behind the billet only with friction and no butt', () => {
    const depth = (f: FlowFile) => linesAt(f, 1)[0][0].x - ((f.x0 as number) + (f.travel as number));
    expect(depth(pipe)).toBeGreaterThan(15);
    expect(depth(sound)).toBeLessThan(2);
  });

  it('mean tension on the axis with the steep die and the small reduction only', () => {
    const top = (f: FlowFile) => Math.max(...(f.axis as number[][]).filter((q) => q[0] > 100 && q[0] < 230).map((q) => q[1]));
    expect(top(burst)).toBeGreaterThan(0.7);
    expect(top(flat)).toBeLessThan(0.15);
  });

  it('cuts a line where it is torn', () => {
    expect(pieces([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 30, y: 0 }, { x: 31, y: 0 }], 10)).toHaveLength(2);
  });
});
