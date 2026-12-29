import { describe, expect, it } from 'vitest';
import { PROCESS_MODULES } from '../processes/registry';
import { extrusionModule } from '../processes/extrusion';
import { startMaterial, startValues, str } from './values';
import { buildShareHash, parseShareHash } from './shareUrl';

describe('shareUrl deep-linking & sanitization', () => {
  it('encodes only what differs from the start of the operation and round-trips cleanly', () => {
    const defaults = startValues(extrusionModule, 'direct');
    const minimal = buildShareHash(extrusionModule, {
      values: defaults,
      materialId: extrusionModule.defaultMaterial ?? 'al1100o',
      overrides: {},
    });
    expect(minimal).toBe('#m=extrusion');

    const customHash = buildShareHash(extrusionModule, {
      values: { ...startValues(extrusionModule, 'tube'), D0: 90, Df: 28, Dm: 16 },
      materialId: 'cu',
      overrides: { K: 340 },
    });
    expect(customHash).toContain('m=extrusion');
    expect(customHash).toContain('mat=cu');
    expect(customHash).toContain('v.type=tube');
    expect(customHash).toContain('v.D0=90');
    expect(customHash).toContain('o.K=340');
    expect(customHash).not.toContain('v.L0='); // as at the start of the operation

    const parsed = parseShareHash(customHash, PROCESS_MODULES);
    expect(parsed).toBeDefined();
    expect(parsed?.moduleId).toBe('extrusion');
    expect(parsed?.state.materialId).toBe('cu');
    expect(parsed?.state.values.type).toBe('tube');
    expect(parsed?.state.values.D0).toBe(90);
    expect(parsed?.state.values.L0).toBe(defaults.L0);
    expect(parsed?.state.overrides.K).toBe(340);
  });

  it('rejects out-of-range numbers, disallowed materials and unknown modules safely', () => {
    expect(parseShareHash('', PROCESS_MODULES)).toBeUndefined();
    expect(parseShareHash('#m=nonexistent', PROCESS_MODULES)).toBeUndefined();

    // hdpe is a polymer (disallowed in metal extrusion); D0=-50 is below min; type=bogus is invalid
    const dirty = parseShareHash(
      '#m=extrusion&mat=hdpe&v.D0=-50&v.type=bogus&o.K=9999999&o.fake=12',
      PROCESS_MODULES,
    );
    expect(dirty).toBeDefined();
    const defs = startValues(extrusionModule, 'direct');
    expect(dirty?.state.materialId).toBe('al1100o');
    expect(dirty?.state.values.D0).toBe(defs.D0);
    expect(dirty?.state.values.type).toBe(defs.type);
    expect(dirty?.state.overrides).toEqual({});
  });

  it('every operation opens again from its link, as it starts and with changed inputs', () => {
    for (const mod of PROCESS_MODULES) {
      const op = mod.inputs[0];
      for (const { value } of op.kind === 'select' ? op.options : []) {
        const state = { values: startValues(mod, value), materialId: startMaterial(mod, value), overrides: {} };
        const back = parseShareHash(buildShareHash(mod, state), PROCESS_MODULES);
        expect(back, `${mod.id}/${value}`).toEqual({ moduleId: mod.id, state, view: '2d' });
        // every number a little larger, every choice the next one
        const values = { ...state.values };
        for (const f of mod.inputs.slice(1)) {
          if (f.kind === 'number') {
            const x = (f.step ?? 0) >= 1 ? Number(values[f.key]) + 1 : Number((Number(values[f.key]) * 1.07).toPrecision(4));
            if (f.max === undefined || x <= f.max) values[f.key] = x;
          } else values[f.key] = f.options[(f.options.findIndex((o) => o.value === str(values, f.key)) + 1) % f.options.length].value;
        }
        expect(parseShareHash(buildShareHash(mod, { ...state, values }), PROCESS_MODULES)?.state.values, `${mod.id}/${value} changed`).toEqual(values);
      }
    }
  });
});
