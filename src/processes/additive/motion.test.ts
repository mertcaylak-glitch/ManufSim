import { describe, expect, it } from 'vitest';
import type { Pt } from '../../core/geometry2d';
import { linspace } from '../../core/numeric';
import type { Values } from '../../core/types';
import { defaultValues } from '../../core/values';
import { AM_MODES, dedValues, dlpValues, inputs, jetValues, lomValues, slaValues, solve } from './model';
import { TANK, VAT, dlpFrame, filmArea, slaFrame } from './vat';
import { JET, jetFrame, jetHeight } from './jet';
import { dedBeads, dedFrame } from './ded';
import { LOM, cutAt, cutPath, lomFrame } from './lom';
import { additiveDrawing } from './draw';

const vals = (mode: string, extra: Values = {}): Values => ({ ...defaultValues(inputs), mode, ...extra });
const steps = linspace(0, 1, 401);
const area = (pts: Pt[], y0: number) => pts.slice(1).reduce((s, q, i) => s + (y0 - (q.y + pts[i].y) / 2) * (q.x - pts[i].x), 0);

describe('additive manufacturing motion', () => {
  it('stereolithography: the liquid keeps its area and never lies below the part', () => {
    const g = slaValues(vals('sla'));
    const rest = (VAT.x1 - VAT.x0) * (VAT.bot - VAT.level);
    for (const p of steps) {
      const f = slaFrame(g, p);
      // the arm of the elevator pushes liquid aside as far as it has gone in
      expect(Math.abs(area(f.surface, VAT.bot) - VAT.arm * f.depth - rest) / rest, `p = ${p}`).toBeLessThan(0.004);
      for (const q of f.surface) if (q.x > VAT.PL && q.x < VAT.PR) expect(q.y).toBeLessThanOrEqual(VAT.level + f.depth + 1e-6);
      if (f.kind === 'expose') expect(Math.max(...f.surface.map((q) => Math.abs(q.y - f.surface[0].y)))).toBeLessThan(1e-6);
    }
  });

  it('stereolithography: the surface moves without jumps', () => {
    const g = slaValues(vals('sla'));
    const at = (pts: Pt[], x: number) => { const i = pts.findIndex((q) => q.x >= x); const [a, b] = [pts[Math.max(0, i - 1)], pts[i]]; return a.x === b.x ? b.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x); };
    let prev: number[] | null = null;
    for (const p of linspace(0, 1, 1601)) {
      const f = slaFrame(g, p);
      const now = [60, 140, 182, 200, 230, 260, 278, 320, 430].map((x) => at(f.surface, x));
      if (prev && f.kind !== 'sweep') now.forEach((y, i) => expect(Math.abs(y - prev![i]), `p = ${p}`).toBeLessThan(5));
      prev = now;
    }
  });

  it('mask projection: the liquid keeps its area, the film stays on the layer until it lets go', () => {
    const g = dlpValues(vals('dlp'));
    const { x0, x1, PL, PR, film, L } = TANK;
    const liquid = (f: ReturnType<typeof dlpFrame>) => (x1 - x0) * (film - f.level) - (PR - PL) * (film - f.gap - f.level) - (f.kind === 'expose' ? 0 : filmArea(f.flex, f.contact));
    const V0 = liquid(dlpFrame(g, 0));
    let level = NaN;
    for (const p of steps) {
      const f = dlpFrame(g, p);
      expect(f.gap).toBeGreaterThanOrEqual(-1e-9);
      expect(film - f.gap, `p = ${p}`).toBeGreaterThan(f.level + 2);
      if (f.contact > 0) expect(f.gap).toBeCloseTo(f.flex, 9);
      // every finished layer has been cured from the liquid
      expect(liquid(f) + f.done * (PR - PL) * L).toBeCloseTo(V0, 4);
      if (Number.isFinite(level)) expect(Math.abs(f.level - level), `p = ${p}`).toBeLessThan(1.5);
      level = f.level;
    }
  });

  it('material jetting: nothing before the droplets land, exactly Δz behind the roller', () => {
    const g = jetValues(vals('mjet'));
    for (const p of linspace(0.02, 0.32, 40)) {
      const f = jetFrame(g, p);
      if (f.kind !== 'print') continue;
      for (const x of linspace(JET.SL + 1, JET.SR - 1, 60)) {
        const h = jetHeight(f.x, x);
        const nozzle = f.x + (x >= JET.PL && x <= JET.PR ? JET.part : JET.support);
        if (x > nozzle) expect(h).toBe(0);
        if (x < f.x + JET.roller) expect(h).toBe(JET.L);
      }
    }
    expect(jetFrame(g, 1).lowered).toBe(2);
  });

  it('directed energy deposition: nozzle speed a/t of the bead, beads complete, one step up', () => {
    const g = dedValues(vals('ded'));
    let prev = dedFrame(g, 0);
    for (const p of steps.slice(1)) {
      const f = dedFrame(g, p);
      expect(Math.abs(f.x - prev.x)).toBeLessThan(6.5);
      expect(f.up).toBeGreaterThanOrEqual(prev.up - 1e-9);
      prev = f;
    }
    expect(dedBeads(dedFrame(g, 1))).toEqual([[1, 1, 1, 1], [0, 1, 1, 1]]);
    // both half layers take the time of one mean layer
    expect(dedFrame(g, 1).tNow).toBeCloseTo(g.tScan + g.tL, 9);
  });

  it('sheet lamination: the web moves one pitch per layer, the stack never rises into it, the path is closed', () => {
    const g = lomValues(vals('lom'));
    let web = 0;
    for (const p of steps) {
      const f = lomFrame(g, p);
      const now = f.layer * LOM.pitch + f.web;
      expect(now).toBeGreaterThanOrEqual(web - 1e-9);
      // the web may only move while the stack is down
      if (now > web + 1e-9) expect(f.drop).toBeGreaterThan(LOM.L + 5);
      web = now;
    }
    expect(web).toBeCloseTo(2 * LOM.pitch, 9);
    const { cuts } = cutPath(g);
    expect(cutAt(cuts, 1).done.every((s) => s > 1 - 1e-9)).toBe(true);
    expect(cutAt(cuts, 0).done.every((s) => s === 0)).toBe(true);
  });

  it('the clock of every process ends with the real time of the layers shown', () => {
    for (const m of AM_MODES) {
      const g = solve(vals(m));
      const d = additiveDrawing(vals(m), 1);
      expect(d.stages?.at(-1)?.[1], m).toBeCloseTo(1, 9);
      if (['sla', 'dlp', 'mjet', 'sls', 'lpbf', 'ebm', 'lom'].includes(m)) expect(d.probe?.front ?? 0, m).toBeCloseTo(m === 'sls' || m === 'lpbf' || m === 'ebm' ? 16 : 2 * (g.tScan + g.tL), 6);
    }
  });

  it('extreme inputs: every drawing stays finite', () => {
    const bad: Record<string, Values[]> = {
      sla: [{ dzSla: 1 }, { hSla: 5 }, { hSla: 0.01 }, { PSla: 5000 }, { Vpart: 0.5 }],
      dlp: [{ CdT: 0.01 }, { CdT: 2 }, { Irr: 200 }, { dzDlp: 1 }],
      mjet: [{ dzJet: 0.5 }, { Vdrop: 0.5 }, { Vdrop: 500 }, { nNoz: 1 }],
      binder: [{ phiG: 20 }, { phiS: 100 }, { satB: 150 }],
      ded: [{ etaP: 5 }, { etaP: 100 }, { wDed: 20, Vpart: 5 }, { vDed: 200 }, { mdot: 500 }],
      lom: [{ pCube: 200 }, { pCube: 1 }, { Bsheet: 2000 }, { Vpart: 0.5 }],
    };
    for (const [m, list] of Object.entries(bad)) for (const v of list) for (const p of [0, 0.13, 0.31, 0.5, 0.77, 1]) {
      const s = JSON.stringify(additiveDrawing(vals(m, v), p).shapes);
      expect(s.includes('null'), `${m} ${JSON.stringify(v)} p = ${p}`).toBe(false);
    }
  });
});
