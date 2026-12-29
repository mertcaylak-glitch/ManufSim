import { describe, expect, it } from 'vitest';
import { isVisible, materialGroups, startMaterial, startValues } from '../core/values';
import type { ProcessModule, Values } from '../core/types';
import { getMaterial, MATERIALS, type Material } from '../materials/materials';
import { PROCESS_MODULES } from './registry';
import { equations, unitFactor, type Part } from './texValue';

/** Repeatable random numbers from 0 to 1. */
const random = (seed: number) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

/** The values an operation opens with, then random changes of choices and numbers. */
function* cases(mod: ProcessModule, op: string, count: number): Generator<[Values, Material]> {
  const rnd = random(4711);
  const first = startValues(mod, op);
  yield [first, getMaterial(startMaterial(mod, op))];
  const mats = MATERIALS.filter((m) => materialGroups(mod, op).includes(m.group));
  for (let i = 1; i < count; i++) {
    const v = { ...first };
    for (const f of mod.inputs.slice(1)) {
      if (f.kind === 'select') {
        if (rnd() < 0.7) v[f.key] = f.options[Math.floor(rnd() * f.options.length)].value;
      } else if (rnd() < 0.6) {
        const x = (first[f.key] as number) * (0.5 + 1.2 * rnd());
        v[f.key] = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, (f.step ?? 0) >= 1 ? Math.round(x) : Number(x.toPrecision(3))));
      }
    }
    yield [v, mats[Math.floor(rnd() * mats.length)]];
  }
}

const factor = (unit: string) => (unit === 'SI' ? 1 : unitFactor(unit));

/** Do both sides of an equals sign agree within the digits shown? */
function agree(a: Part, b: Part): boolean {
  const x = a.value as number;
  const y = b.value as number;
  const fa = factor(a.unit);
  const fb = factor(b.unit);
  const near = (p: number, q: number, tol: number) => Math.abs(p - q) <= 1.05 * tol + 1e-9 * Math.abs(q);
  if (!a.unit && !b.unit) return near(x, y, a.tol + b.tol);
  if (fa !== null && fb !== null) return near(x * fa, y * fb, a.tol * fa + b.tol * fb);
  if ((a.unit && fa === null) || (b.unit && fb === null)) return true; // a unit without a conversion, such as HB
  // a unit on one side only: the numbers may differ by a power of ten and by the seconds of a minute or an hour
  return [1, 60, 1 / 60, 3600, 1 / 3600].some((f) => {
    const g = f * Math.pow(10, Math.round(Math.log10(Math.abs(x / f / y))));
    return near(x / g, y, a.tol / g + b.tol);
  });
}

describe('Worked solutions', () => {
  it('the reader of the equations finds a wrong sum', () => {
    const [eq] = equations('F = 2\\times 3\\,\\text{kN} = 7\\,\\text{kN}');
    expect(eq.map((p) => p.value)).toEqual([null, 6, 7]);
    expect(agree(eq[1], eq[2])).toBe(false);
    const [ok] = equations('A = \\frac{\\pi(60)^2}{4} = 2827\\,\\text{mm}^2');
    expect(agree(ok[1], ok[2])).toBe(true);
  });

  for (const mod of PROCESS_MODULES) {
    const calculated = (op: string) => mod.compute(startValues(mod, op), getMaterial(startMaterial(mod, op))).steps.some((s) => equations(s.tex).some((eq) => eq.some((p) => p.value !== null)));
    const ops = mod.inputs[0].kind === 'select' ? mod.inputs[0].options.map((o) => o.value).filter(calculated) : [];
    if (!ops.length) continue; // only described, not calculated
    it(`${mod.id}: every equation adds up`, () => {
      const wrong = new Set<string>();
      let compared = 0;
      for (const op of ops) {
        for (const [v, m] of cases(mod, op, 400)) {
          for (const s of mod.compute(v, m).steps) {
            expect(`${s.title} ${s.tex} ${s.note ?? ''}`).not.toMatch(/NaN|Infinity|undefined|null|\[object/);
            for (const eq of equations(s.tex)) {
              const nums = eq.filter((p) => p.value !== null);
              for (let i = 1; i < nums.length; i++) {
                compared++;
                if (agree(nums[i - 1], nums[i])) continue;
                if (wrong.size < 5) wrong.add(`${op}, ${s.title}: ${nums[i - 1].tex} = ${nums[i].tex}  ${JSON.stringify({ mat: m.id, ...Object.fromEntries(mod.inputs.filter((f) => isVisible(f, v)).map((f) => [f.key, v[f.key]])) })}`);
              }
            }
          }
        }
      }
      expect([...wrong]).toEqual([]);
      expect(compared).toBeGreaterThan(ops.length);
    });
  }
});
