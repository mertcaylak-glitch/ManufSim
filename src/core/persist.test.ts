import { beforeEach, describe, expect, it } from 'vitest';
import { getMaterial } from '../materials/materials';
import { PROCESS_MODULES } from '../processes/registry';
import type { ProcessModule, SelectField } from './types';
import { allows, caseOf, forgetChanges, loadChanges, saveChanges, type ModuleChanges, withCase } from './persist';
import { materialGroups, startMaterial, startValues, usesMaterial } from './values';

const box = new Map<string, string>();
beforeEach(() => {
  box.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) },
  });
});

const mod = (id: string): ProcessModule => PROCESS_MODULES.find((m) => m.id === id)!;
const ops = (m: ProcessModule) => (m.inputs[0] as SelectField).options.map((o) => o.value);
const none = (m: ProcessModule): ModuleChanges => ({ op: String(m.inputs[0].default), values: {}, materials: {} });
const enter = (m: ProcessModule, op: string, old: ModuleChanges, values: Record<string, number | string>, materialId?: string) => {
  const s = caseOf(m, op, old);
  return withCase(m, op, old, { ...s, values: { ...s.values, ...values }, materialId: materialId ?? s.materialId });
};

describe('what the user changed', () => {
  it('without changes every operation opens with its own start', () => {
    for (const m of PROCESS_MODULES) for (const op of ops(m)) expect(caseOf(m, op, none(m))).toEqual({ values: startValues(m, op), materialId: startMaterial(m, op), overrides: {} });
  });

  it('the start values fit the inputs, and the start material can be chosen', () => {
    for (const m of PROCESS_MODULES) {
      for (const [op, s] of Object.entries(m.starts ?? {})) {
        expect(ops(m), m.id).toContain(op);
        for (const [key, x] of Object.entries(s.values ?? {})) {
          const f = m.inputs.find((q) => q.key === key)!;
          expect(f, `${m.id}/${op}: ${key}`).toBeDefined();
          if (f.kind === 'select') expect(f.options.map((o) => o.value)).toContain(x);
          else expect(Number(x) >= (f.min ?? -Infinity) && Number(x) <= (f.max ?? Infinity), `${m.id}/${op}: ${key} = ${x}`).toBe(true);
          // a value that no choice of this operation shows would only surprise
          const at = startValues(m, op);
          const near = [at, ...m.inputs.slice(1).flatMap((q) => (q.kind === 'select' ? q.options.map((o) => ({ ...at, [q.key]: o.value })) : []))];
          expect(!f.showIf || near.some((v) => f.showIf!(v)), `${m.id}/${op}: ${key} is never shown`).toBe(true);
        }
      }
      for (const op of ops(m)) if (usesMaterial(m, startValues(m, op))) expect(allows(m, op, startMaterial(m, op)), `${m.id}/${op}`).toBe(true);
    }
  });

  it('operations that share the choice of the material can use the same ones', () => {
    for (const m of PROCESS_MODULES) for (const op of ops(m)) if (m.starts?.[op]?.material === undefined && usesMaterial(m, startValues(m, op))) expect(materialGroups(m, op), `${m.id}/${op}`).toEqual(materialGroups(m));
  });

  it('a change counts for all operations, except where one opens with a value of its own', () => {
    const m = mod('abrasive');
    const a = enter(m, 'surface_traverse', none(m), { Dwheel: 250, uGrind: 55 });
    expect(caseOf(m, 'surface_plunge', a).values).toMatchObject({ Dwheel: 250, uGrind: 55 });
    // the wheel for a bore stays small
    expect(caseOf(m, 'cyl_internal', a).values).toMatchObject({ Dwheel: 40, uGrind: 55 });
    const b = enter(m, 'cyl_internal', a, { Dwheel: 30 });
    expect(caseOf(m, 'cyl_internal', b).values.Dwheel).toBe(30);
    expect(caseOf(m, 'surface_traverse', b).values.Dwheel).toBe(250);
  });

  it('going back to the start removes the change', () => {
    const m = mod('plastics');
    const a = enter(m, 'blow_molding', enter(m, 'injection', none(m), { sWall: 3 }, 'pc'), { pBlow: 0.8 }, 'ldpe');
    expect(caseOf(m, 'injection', a).materialId).toBe('pc');
    expect(caseOf(m, 'thermoforming', a).materialId).toBe('pc');
    expect(caseOf(m, 'blow_molding', a).materialId).toBe('ldpe');
    expect(caseOf(m, 'compression_molding', a).materialId).toBe('phenolic');
    const reset = (old: ModuleChanges, op: string) => withCase(m, op, old, { values: startValues(m, op), materialId: startMaterial(m, op), overrides: {} });
    const c = reset(reset(a, 'blow_molding'), 'injection');
    expect(c.values).toEqual({});
    expect(c.materials).toEqual({});
  });

  it('is saved and read again', () => {
    const m = mod('plastics');
    const a = enter(m, 'compression_molding', enter(m, 'injection', none(m), { sWall: 3 }, 'pc'), { tCure: 90 }, 'rubber');
    saveChanges(m, a);
    expect(loadChanges(m)).toEqual(a);
  });

  it('takes over the inputs saved by version 3.17', () => {
    const m = mod('forging');
    const all = { ...Object.fromEntries(m.inputs.map((f) => [f.key, f.default])), [m.inputs[0].key]: ops(m)[1], D0: 77 };
    box.set('manufsim:v2:module:forging', JSON.stringify({ values: all, materialId: 'cu', overrides: { K: 400 } }));
    const c = loadChanges(m);
    expect(c.op).toBe(ops(m)[1]);
    const s = caseOf(m, c.op, c);
    expect(s.values.D0).toBe(77);
    expect(s.materialId).toBe('cu');
    expect(s.overrides).toEqual({ K: 400 });
  });

  it('forgets the changes, also those of version 3.17', () => {
    const m = mod('forging');
    box.set('manufsim:v2:module:forging', JSON.stringify({ values: { D0: 77 }, materialId: 'cu', overrides: {} }));
    saveChanges(m, enter(m, ops(m)[1], none(m), { D0: 88 }));
    expect(loadChanges(m)).not.toEqual(none(m));
    forgetChanges(m);
    expect(loadChanges(m)).toEqual(none(m));
  });

  it('drops what does not fit: wrong types, values outside the range, materials of another kind, unknown keys', () => {
    const m = mod('plastics');
    for (const bad of ['{', '[]', '7', 'null', '{"op":5}', JSON.stringify({ op: 'gone', values: { sWall: 'x', pInj: -5, nothing: 3, 'injection/sWall': 4 }, materials: { '': { id: 'steel1045' }, blow_molding: { id: 'epoxy' }, gone: { id: 'pp' }, compression_molding: null } })]) {
      box.set('manufsim:v2:changes:plastics', bad);
      const c = loadChanges(m);
      expect(c, bad).toEqual(none(m));
      for (const op of ops(m)) expect(m.compute(caseOf(m, op, c).values, getMaterial(caseOf(m, op, c).materialId)), `${bad} ${op}`).toBeDefined();
    }
  });
});
