import { describe, expect, it } from 'vitest';
import { getMaterial } from '../materials/materials';
import { PROCESS_MODULES } from '../processes/registry';
import { checkAnswer, inUnit, makeQuestion, plainLabel, POLYMER_META, practiceOps, random, ruleOf, type Question } from './practice';
import type { ProcessModule, Values } from './types';
import { isVisible } from './values';

const SEEDS = 50;
const ops = practiceOps(PROCESS_MODULES);
const cases = PROCESS_MODULES.filter((m) => ops.some((o) => o.mod === m)).map((m) => [m.id, m] as const);
const all = (mod: ProcessModule): Question[] =>
  ops.filter((o) => o.mod === mod).flatMap(({ op }) =>
    Array.from({ length: SEEDS }, (_, i) => {
      const q = makeQuestion(mod, op, i + 1);
      if (!q) throw new Error(`${mod.id}/${op}: no question for seed ${i + 1}`);
      return q;
    }));
const name = (q: Question) => `${q.modId}/${q.op} #${q.seed}`;
const solve = (mod: ProcessModule, q: Question, v: Values, m = getMaterial(q.state.materialId)) => {
  const r = mod.compute(v, m);
  const o = r.outputs.find((x) => x.key === q.find.key);
  return r.ok && o ? inUnit(o.value, o.unit, q.find.unit) : undefined;
};

describe('exercises', () => {
  it('exist for every operation with a formula, and only for those', () => {
    const off = PROCESS_MODULES.flatMap((m) => (m.inputs[0].kind === 'select' ? m.inputs[0].options : []).filter((o) => m.inputs.length > 1 && ruleOf(m, o.value) === false).map((o) => `${m.id}/${o.value}`));
    expect(off).toEqual(['rolling/shape', 'rolling/thread', 'rolling/piercing', 'abrasive/wheel_code', 'nontrad/usm', 'nontrad/lbm', 'nontrad/ebm', 'nontrad/awjm', 'nontrad/ajm']);
    expect(ops.length).toBe(104);
  });

  describe.each(cases)('%s', (_, mod) => {
    const questions = all(mod);
    it('uses values that the app accepts', () => {
      for (const q of questions) {
        for (const f of mod.inputs) {
          const x = q.state.values[f.key];
          if (f.kind === 'select') expect(f.options.some((o) => o.value === x), `${name(q)} ${f.key}`).toBe(true);
          else {
            expect(Number.isFinite(x), `${name(q)} ${f.key}`).toBe(true);
            if (f.min !== undefined) expect(x, `${name(q)} ${f.key}`).toBeGreaterThanOrEqual(f.min);
            if (f.max !== undefined) expect(x, `${name(q)} ${f.key}`).toBeLessThanOrEqual(f.max);
            if ((f.step ?? 0) >= 1) expect(Number.isInteger(x), `${name(q)} ${f.key}`).toBe(true);
            // short numbers, easy to type
            if (isVisible(f, q.state.values) && x !== f.default) expect(Number(Number(x).toPrecision(f.step && f.step >= 1 ? 12 : 2)), `${name(q)} ${f.key}`).toBe(x);
          }
        }
      }
    });
    it('asks for a result that follows from the given values', () => {
      for (const q of questions) {
        expect(solve(mod, q, q.state.values), name(q)).toBeCloseTo(q.find.value, 9);
        expect(q.find.value, name(q)).toBeGreaterThan(0);
        expect(q.given.length, name(q)).toBeGreaterThan(0);
        expect(new Set(q.given.map((g) => g.key)).size, name(q)).toBe(q.given.length);
        expect(q.given.some((g) => typeof g.value === 'number' && q.given.length === 1 && g.value === q.find.value), name(q)).toBe(false);
      }
    });
    it('gives every number that matters', () => {
      for (const q of questions) {
        const rule = ruleOf(mod, q.op) || {};
        // everything that is not given moves at once: the result must stay
        const v = { ...q.state.values };
        for (const f of mod.inputs) {
          if (f.kind !== 'number' || !isVisible(f, v) || q.given.some((g) => g.key === f.key) || rule.silent?.includes(f.key) || v[f.key] === 0) continue;
          const y = (f.step ?? 0) >= 1 ? Number(v[f.key]) + 1 : Number(v[f.key]) * 1.01;
          if (f.max === undefined || y <= f.max) v[f.key] = y;
        }
        const m = { ...getMaterial(q.state.materialId) };
        for (const k of ['K', 'n', 'Y', 'UTS', 'E', 'nu', 'density', 'Tm', 'ut'] as const) if (!q.given.some((g) => g.key === k)) m[k] *= 1.01;
        if (m.polymer) {
          m.polymer = { ...m.polymer };
          for (const k of Object.keys(POLYMER_META) as (keyof typeof POLYMER_META)[]) if (!q.given.some((g) => g.key === `polymer.${k}`)) m.polymer[k] *= 1.01;
        }
        const x = solve(mod, q, v, m);
        if (x !== undefined) expect(x / q.find.value, name(q)).toBeCloseTo(1, 9);
      }
    });
    it('the second question has the answer of a new calculation', () => {
      for (const q of questions) {
        const c = q.change;
        expect(c.to / c.from, name(q)).toBeCloseTo(1 + c.percent / 100, 6);
        const m = getMaterial(q.state.materialId);
        const isInput = mod.inputs.some((f) => f.key === c.key);
        const poly = c.key.startsWith('polymer.') && m.polymer ? { polymer: { ...m.polymer, [c.key.slice(8)]: c.to } } : undefined;
        const x = solve(mod, q, isInput ? { ...q.state.values, [c.key]: c.to } : q.state.values, isInput ? m : { ...m, ...(poly ?? { [c.key]: c.to }) });
        expect(x, name(q)).toBeCloseTo(c.value, 9);
        const rel = x! / q.find.value - 1;
        expect(c.trend, name(q)).toBe(Math.abs(rel) < 1e-6 ? 'same' : rel > 0 ? 'up' : 'down');
        expect(c.trend === 'same', name(q)).toBe(!q.given.some((g) => g.key === c.key));
      }
    });
    it('varies', () => {
      for (const { op } of ops.filter((o) => o.mod === mod)) {
        const own = questions.filter((q) => q.op === op);
        expect(new Set(own.map((q) => JSON.stringify([q.find.key, q.given]))).size, op).toBeGreaterThan(SEEDS / 5);
      }
    });
  });

  it('is the same for the same seed', () => {
    const mod = PROCESS_MODULES.find((m) => m.id === 'forging')!;
    expect(makeQuestion(mod, 'open_cyl', 7)).toEqual(makeQuestion(mod, 'open_cyl', 7));
    expect(makeQuestion(mod, 'open_cyl', 7)).not.toEqual(makeQuestion(mod, 'open_cyl', 8));
    const xs = Array.from({ length: 2000 }, (_, i) => random(i)());
    expect(xs.reduce((a, b) => a + b) / xs.length).toBeCloseTo(0.5, 1);
  });

  it('checks an answer', () => {
    expect([100, 101.9, 98.1, 104, 96, 106, -100].map((x) => checkAnswer(x, 100))).toEqual(['right', 'right', 'right', 'near', 'near', 'wrong', 'wrong']);
    // π = 3 lies 4.5 % away: close, not wrong
    expect(checkAnswer(3, Math.PI)).toBe('near');
  });

  it('reads labels and units', () => {
    expect(plainLabel('Hole (core) diameter (0 = solid)')).toEqual({ text: 'Hole (core) diameter', zero: 'solid' });
    expect(plainLabel('Önceki soğuk işlem (gerçek gerinim, 0 = tavlanmış)')).toEqual({ text: 'Önceki soğuk işlem (gerçek gerinim)', zero: 'tavlanmış' });
    expect(plainLabel('Sheet thickness (ironing: wall before)').text).toBe('Sheet thickness');
    expect(plainLabel('Blow-up ratio (D_bubble / D_d)')).toEqual({ text: 'Blow-up ratio (D_bubble / D_d)', zero: undefined });
    expect(inUnit(1.2, 'MN', 'kN')).toBeCloseTo(1200);
    expect(inUnit(3, 'mm', 'mm')).toBe(3);
    expect(inUnit(3, 'mm', 'kN')).toBeUndefined();
  });
});
