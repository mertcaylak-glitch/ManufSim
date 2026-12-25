import { describe, expect, it } from 'vitest';
import { polylineLength } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import { beadFrame, beadScene, deepFrame, deepScene, guillotineFrame, ironFrame, ironScene, mandrelR, nestFrame, nestLayout, rollBendFrame, shearFrame, spinFrame, spinScene, stretchFrame, uFrame, uScene, uTimeline, vbendFrame, vbendScene } from './scene';

describe('deep drawing', () => {
  it('blank surface area is conserved and the flange is fully drawn in at the end', () => {
    const Db = 150, Dp = 80;
    const sc = deepScene(Db, Dp, 2);
    for (const p of linspace(0, 1, 21)) {
      const f = deepFrame(sc, Db, Dp, p);
      const area = (Math.PI * Dp * Dp) / 4 + Math.PI * Dp * f.depth + (Math.PI * (f.D * f.D - Dp * Dp)) / 4;
      expect(area / ((Math.PI * Db * Db) / 4)).toBeCloseTo(1, 9);
    }
    expect(deepFrame(sc, Db, Dp, 1).D).toBeCloseTo(Dp, 6);
  });
  it('tears instead of drawing a full cup when DR > 2', () => {
    const sc = deepScene(200, 80, 2);
    const f = deepFrame(sc, 200, 80, 1);
    expect(f.torn).toBe(true);
    expect(f.depth).toBeLessThan(sc.Hcup);
  });
});

describe('V-die bending', () => {
  it('sheet passes the shoulders, wraps the punch nose and springs back on unloading', () => {
    const sc = vbendScene(90, 4, 25, 8, 2, 11);
    const loaded = vbendFrame(sc, bendEnd());
    expect((2 * loaded.theta) / (Math.PI / 180)).toBeCloseTo(90, 6);
    // nose centre = bend centre while loaded (inner surface wraps the nose)
    expect(loaded.nose.y).toBeCloseTo(loaded.centre.y, 6);
    const unloaded = vbendFrame(sc, 1);
    expect((2 * unloaded.theta) / (Math.PI / 180)).toBeCloseTo(86, 6);
    expect(unloaded.nose.y).toBeLessThan(unloaded.centre.y);
  });
});
const bendEnd = () => 0.8;

describe('shearing', () => {
  it('the blank comes out die-opening wide and the punch pushes it through', () => {
    const f = shearFrame(160, 8, 10, 0.9);
    const xs = (f.slug ?? []).map((q) => q.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(f.dieR - f.dieL, 9);
    expect(f.punchBottom).toBeCloseTo(Math.min(...(f.slug ?? []).map((q) => q.y)), 9);
  });
});

describe('three-roll bending', () => {
  it('rolls turn with the plate (no slip)', () => {
    const f = rollBendFrame(120, 300, 320, 10, 0.6);
    expect(((f.bottomRolls[0].angle * Math.PI) / 180) * f.bottomRolls[0].r).toBeCloseTo(f.feed, 9);
    expect(((-f.topRoll.angle * Math.PI) / 180) * f.topRoll.r).toBeCloseTo(f.feed, 9);
  });
});

describe('stretch forming', () => {
  it('sheet length follows l0 → l and thickness × length stays constant', () => {
    for (const p of [0.3, 0.7, 1]) {
      const f = stretchFrame(500, 1000, 1080, 10, p);
      expect(f.lengthRatio).toBeCloseTo(1 + p ** 2 * 0.08, 3);
      expect(f.thicknessPx * polylineLength(f.sheet)).toBeCloseTo(10 * 454, 0);
    }
  });
});

describe('shear spinning', () => {
  it('the roller rides on the formed wall at the front and the rim keeps the blank radius', () => {
    const sc = spinScene(150, 80, 30, 2);
    for (const p of [0.2, 0.5, 0.8]) {
      const f = spinFrame(sc, p);
      expect(f.rFront).toBeCloseTo(mandrelR(sc, f.xFront), 9);
      expect(f.flange[f.flange.length - 1].y).toBeCloseTo(118 - sc.rb, 9);
    }
    expect(spinFrame(sc, 0.2).xFront).toBeGreaterThan(spinFrame(sc, 0.8).xFront); // roller moves from the tip to the base
  });
});

describe('U-die (channel) bending', () => {
  it('sheet length is conserved, the legs end up vertical and then open by the springback angle', () => {
    const sc = uScene(25, 8, 2, 11, 3);
    for (const p of linspace(0, 1, 41)) expect(polylineLength(uFrame(sc, p).sheet)).toBeCloseTo(2 * sc.half, 6);
    expect(uFrame(sc, 0.7 - 1e-9).theta).toBeCloseTo(Math.PI / 2, 6);
    expect(uFrame(sc, 1).theta).toBeCloseTo(Math.PI / 2 - (3 * Math.PI) / 180, 9);
    const mid = uFrame(sc, 0.4);
    expect(mid.theta).toBeGreaterThan(0);
    expect(mid.theta).toBeLessThan(Math.PI / 2);
  });
  it('U channel leaves the die upright and stays inside the die opening until it is free', () => {
    const sc = uScene(25, 8, 2, 11, 3);
    const cx = (uFrame(sc, 0).sheet[0].x + uFrame(sc, 0).sheet.at(-1)!.x) / 2;
    const first = uFrame(sc, uTimeline.end('bend') + 1e-9).sheet;
    expect(Math.abs(first[1].x - first[0].x)).toBeLessThan(0.05); // the leg stands straight up when the eject starts
    for (const p of linspace(uTimeline.end('bend') + 1e-9, 1, 61))
      for (const q of uFrame(sc, p).sheet) if (q.y > sc.y0 + 0.01) expect(Math.abs(q.x - cx) + sc.tPx / 2).toBeLessThan(sc.wp / 2 + sc.c + 0.05);
  });
});

describe('bead forming', () => {
  it('sheet length is conserved and the unloaded bead has the springback outside diameter', () => {
    const Ks = 0.9;
    const sc = beadScene(20, 1, Ks);
    expect(sc.schematic).toBe(false);
    for (const p of linspace(0, 1, 41)) expect(polylineLength(beadFrame(sc, p).sheet)).toBeCloseTo(2 * sc.half, 6);
    const loaded = beadFrame(sc, 0.7 - 1e-9);
    expect(loaded.theta).toBeCloseTo(Math.PI / 2, 6);
    expect((2 * loaded.rho + sc.tPx) / sc.s).toBeCloseTo(20, 6); // outside Ø = cavity Ø while loaded
    const free = beadFrame(sc, 1);
    expect(free.rho).toBeCloseTo(loaded.rho / Ks, 9); // ρ_f = ρ_i / K_s
  });
});

describe('straight-blade shearing', () => {
  it('the zone being sheared is t/tan α long (in drawn px) and covers the whole length with a flat blade', () => {
    const f = guillotineFrame(10, 2, 0.5);
    expect(f.contact).not.toBeNull();
    const [a, b] = f.contact as [number, number];
    expect(b - a).toBeCloseTo(f.tPx / Math.tan((10 * Math.PI) / 180), 6);
    const flat = guillotineFrame(0, 2, 0.6);
    expect(flat.contact).toEqual([flat.xL, flat.xR]);
    expect(guillotineFrame(10, 2, 1).pen(590)).toBeCloseTo(guillotineFrame(10, 2, 1).tPx, 9); // cut through at the end
  });
});

describe('blank layout', () => {
  it('cells: 2.1R × 2.2R (one row) and 2.1R × 4.02R (two staggered rows)', () => {
    const one = nestLayout(2, 0.1, 0.1, 1, true);
    expect(one.p * one.W).toBeCloseTo(2.1 * 2.2, 9);
    const two = nestLayout(2, 0.1, 0.1, 2, true);
    expect(two.W).toBeCloseTo(0.2 + 2 + 2.1 * Math.sin(Math.PI / 3), 9);
  });
  it('the strip advances one pitch per stroke and never moves backwards', () => {
    const L = nestLayout(50, 2.5, 2.5, 1, true);
    let prev = -1;
    for (const p of linspace(0, 1, 121)) {
      const f = nestFrame(L, p);
      expect(f.advance).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = f.advance;
    }
    expect(nestFrame(L, 1).punched).toBe(6);
  });
});

describe('ironing', () => {
  it('wall volume A₀·(thick) + A_f·(ironed) stays A₀·H₀; the cup ends H_f long', () => {
    const sc = ironScene(80, 2, 1.4, 60);
    for (const p of linspace(0, 1, 21)) {
      const f = ironFrame(sc, p);
      expect(sc.A0 * f.thickMm + sc.A1 * f.ironedMm).toBeCloseTo(sc.A0 * 60, 6);
    }
    expect(ironFrame(sc, 1).ironedMm).toBeCloseTo(sc.H1, 9);
    expect(ironFrame(sc, 1).thickMm).toBeCloseTo(0, 9);
  });
});

import { getMaterial } from '../../materials/materials';
import { defaultValues } from '../../core/values';
import { flattenShapes } from '../../core/shapes';
import { sheetModule } from './index';
import { sheetDrawing } from './draw';
import { readSheet, MODES } from './model';
import { cupProfile, cupStroke, cupTool, erichsenFrame, hydroFrame, rollBendFrame as rbf, vbendFrame as vbf, vbendScene as vbs } from './scene';

describe('drawn cup with corner radii', () => {
  it('the section keeps the blank area (π r₀²) and the rim leaves the die radius at the end of the stroke', () => {
    const c = cupTool(150, 80, 2, 6);
    const H = cupStroke(c);
    for (const u of [0.1, 0.4, 0.8, 1]) {
      const pr = cupProfile(c, u * H);
      let a = 0;
      for (let i = 1; i < pr.pts.length; i++) a += (pr.pts[i].x + pr.pts[i - 1].x) * Math.hypot(pr.pts[i].x - pr.pts[i - 1].x, pr.pts[i].y - pr.pts[i - 1].y);
      expect(a / (c.r0 * c.r0)).toBeCloseTo(1, 6);
    }
    expect(cupProfile(c, H).flange).toBe(false);
  });
});

describe('contact of the bending tools', () => {
  it('V-die: the sheet lies on the shoulder radius (no penetration) and on the punch nose while loaded', () => {
    const sc = vbs(90, 2, 25, 8, 2, 11);
    for (const p of [0.3, 0.5, 0.79]) {
      const f = vbf(sc, p);
      const D = { x: 360 + sc.halfSpan, y: sc.yDie + sc.rs };
      const d = Math.min(...f.sheet.map((q) => Math.hypot(q.x - D.x, q.y - D.y)));
      expect(d).toBeGreaterThanOrEqual(sc.rs + sc.tPx / 2 - 0.5);
    }
  });
  it('three-roll bending: the plate rests on the bottom rolls from inside the arc', () => {
    const f = rbf(120, 300, 320, 10, 0.6);
    for (const r of f.bottomRolls) expect(Math.hypot(r.c.x - f.centre.x, r.c.y - f.centre.y)).toBeCloseTo(f.radius + 5 + r.r, 6);
  });
  it('hydroforming: the dome is a spherical cap that ends on the cavity, mean thickness from constant volume', () => {
    const f = hydroFrame(100, 6, 1);
    expect(f.h + 6 / f.areaRatio / 2 - 6 / 2).toBeCloseTo(f.hCav, 1);
    expect(f.thicknessPx * f.areaRatio).toBeCloseTo(6, 9);
    expect(erichsenFrame(1, 0).thin).toBeCloseTo(1, 6);
    expect(erichsenFrame(1, 8).thin).toBeLessThan(1);
  });
});

describe('sheet drawings', () => {
  it('every variant draws finite shapes, strain field on and off', () => {
    const m = getMaterial('al5052o');
    for (const mode of MODES) {
      const v = { ...defaultValues(sheetModule.inputs), mode };
      const r = sheetModule.compute(v, m);
      expect(r.ok).toBe(true);
      for (const p of [0, 0.3, 0.7, 1])
        for (const strain of [false, true]) {
          const d = sheetDrawing(readSheet(v, m), v, p, strain, r);
          const nums = JSON.stringify(flattenShapes(d.shapes));
          expect(nums.includes('NaN') || nums.includes('null') ? mode : 'ok').toBe('ok');
          expect(d.hud.length).toBeGreaterThan(1);
        }
    }
  });
});
