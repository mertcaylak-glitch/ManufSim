import { describe, expect, it } from 'vitest';
import { polygonArea, revolvedVolume, type Pt } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import { FO_COOL, blowFrame, bottleProfile, compCharge, compFrame, compGeometry, drapeSheet, filmBubble, plateTheta, thermoFrame, trayFill, traySize } from './scene';

const spread = (v: number[]) => Math.max(...v) / Math.min(...v);

describe('polymer processing animations', () => {
  it('plate cooling matches the factor 0.18 s²/α', () => {
    expect(plateTheta(0.5, 0)).toBe(1);
    expect(plateTheta(0.5, FO_COOL)).toBeCloseTo((4 / Math.PI) * Math.exp(-(Math.PI ** 2) * 0.18), 4);
    expect(plateTheta(0, 0.1)).toBe(0);
  });

  it('thermoforming conserves the sheet and stays inside the mould', () => {
    for (const a of [80, 120, 160]) {
      const areas: number[] = [];
      let last = Infinity;
      for (const q of linspace(0, 1, 21)) {
        const f = drapeSheet(a, 80, 8, q, 10, 6);
        areas.push(polygonArea([...f.lower, ...[...f.upper].reverse()]));
        for (const p of f.lower) {
          expect(p.x).toBeLessThanOrEqual(a + 0.01);
          expect(p.y).toBeLessThanOrEqual(80.01);
        }
        expect(f.tFree).toBeLessThanOrEqual(last + 1e-9);
        last = f.tFree;
      }
      expect(spread(areas)).toBeLessThan(1.02);
      // the corner is the thinnest place
      const f = drapeSheet(a, 80, 8, 1, 10, 6);
      expect(f.tFree).toBeCloseTo(Math.min(...f.t), 6);
    }
    for (const p of linspace(0, 1, 21)) {
      const f = thermoFrame(120, 8, p);
      expect(f.thicknessPx).toBeGreaterThan(0);
      expect(f.thicknessPx).toBeLessThanOrEqual(8.1);
    }
  });

  it('parison inflation conserves volume and ends on the cavity wall', () => {
    for (const Rb of [42, 60, 84]) {
      const vols = linspace(0, 1, 15).map((u) => {
        const f = blowFrame(Rb, 6, u);
        const half: Pt[] = [...f.outer, { x: 0, y: f.outer[f.outer.length - 1].y }, { x: 0, y: f.inner[f.inner.length - 1].y }, ...[...f.inner].reverse()];
        return revolvedVolume(half, 0);
      });
      expect(spread(vols)).toBeLessThan(1.03);
      const end = blowFrame(Rb, 6, 1);
      const cav = bottleProfile(Rb, 6);
      end.outer.forEach((q, i) => expect(Math.hypot(q.x - cav[i].x, q.y - cav[i].y)).toBeLessThan(0.01));
      // the body is thinner than the neck
      expect(Math.min(...end.t)).toBeLessThan(end.t[0]);
    }
  });

  it('compression charge keeps its volume through spreading, rim filling and flash', () => {
    const c = compGeometry(2.5);
    const h0 = c.V / c.r0 ** 2;
    const v = linspace(h0, c.gb, 60).map((g) => {
      const s = compCharge(c, g);
      const core = s.r < c.Rc ? s.r ** 2 * g : c.Rb ** 2 * g + c.ring * s.rim;
      return core + ((c.Rc + s.flash) ** 2 - c.Rc ** 2) * s.tFlash;
    });
    expect(spread(v)).toBeLessThan(1.001);
    expect(compFrame(0).hPart).toBeGreaterThan(compFrame(0.6).hPart);
    expect(compFrame(1).charge.flash).toBeGreaterThan(0);
  });

  it('one screw stroke holds exactly the shot volume', () => {
    for (const A of [1, 180, 10000]) {
      const t = traySize(A, 2.5);
      expect(Math.PI * t.R ** 2 * t.stroke).toBeCloseTo(t.V, 3);
      expect(trayFill(t, 1).l).toBeCloseTo(t.d - t.w, 6);
    }
  });

  it('blown film: r·v·t is constant and the film ends at t_d/(BUR·DDR)', () => {
    const b = filmBubble(24, 2.5, 12, 260, 120);
    for (const z of linspace(0, 260, 30)) expect(b.r(z) * b.v(z) * b.t(z)).toBeCloseTo(24, 6);
    expect(b.t(260)).toBeCloseTo(1 / (2.5 * 12), 6);
    expect(b.at(b.T)).toBeCloseTo(260, 1);
  });
});
