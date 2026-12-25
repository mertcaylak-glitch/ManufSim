import { describe, expect, it } from 'vitest';
import { P, labelWidth, leaderStart } from './tech';

describe('leaders start at the edge of the label that faces the target', () => {
  const at = P(100, 50);
  const text = 'Dielectric oil';
  const w = labelWidth(text);
  it('left, right, above and below', () => {
    expect(leaderStart(at, P(20, 90), text, 'start').x).toBe(96);
    expect(leaderStart(at, P(300, 90), text, 'start').x).toBeCloseTo(100 + w + 4, 6);
    expect(leaderStart(at, P(300, 90), text, 'end').x).toBe(104);
    expect(leaderStart(at, P(-50, 90), text, 'end').x).toBeCloseTo(96 - w, 6);
    expect(leaderStart(at, P(110, 90), text, 'start')).toEqual(P(110, 54));
    expect(leaderStart(at, P(110, 10), text, 'start')).toEqual(P(110, 39));
  });
  it('never crosses the text box', () => {
    for (const an of ['start', 'middle', 'end'] as const) {
      const x0 = an === 'start' ? 100 : an === 'end' ? 100 - w : 100 - w / 2;
      for (let k = 0; k < 24; k++) {
        const to = P(at.x + 160 * Math.cos((k * Math.PI) / 12), at.y - 3.5 + 90 * Math.sin((k * Math.PI) / 12));
        const s = leaderStart(at, to, text, an);
        for (let i = 0; i <= 60; i++) {
          const q = P(s.x + ((to.x - s.x) * i) / 60, s.y + ((to.y - s.y) * i) / 60);
          expect(q.x > x0 + 1 && q.x < x0 + w - 1 && q.y > at.y - 9 && q.y < at.y + 2, `${an} ${k}`).toBe(false);
        }
      }
    }
  });
});
