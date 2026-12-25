import { describe, expect, it } from 'vitest';
import { PROCESS_MODULES } from '../processes/registry';
import { extrusionModule } from '../processes/extrusion';
import { defaultValues } from './values';
import { buildShareHash, parseShareHash } from './shareUrl';

describe('shareUrl deep-linking & sanitization', () => {
  it('encodes only non-default values and round-trips cleanly', () => {
    const defaults = defaultValues(extrusionModule.inputs);
    const minimal = buildShareHash(extrusionModule, {
      values: defaults,
      materialId: extrusionModule.defaultMaterial ?? 'al1100o',
      overrides: {},
    });
    expect(minimal).toBe('#m=extrusion');

    const customHash = buildShareHash(extrusionModule, {
      values: { ...defaults, type: 'tube', D0: 90, Df: 30, Dm: 16 },
      materialId: 'cu',
      overrides: { K: 340 },
    });
    expect(customHash).toContain('m=extrusion');
    expect(customHash).toContain('mat=cu');
    expect(customHash).toContain('v.type=tube');
    expect(customHash).toContain('v.D0=90');
    expect(customHash).toContain('o.K=340');
    expect(customHash).not.toContain('v.L0='); // default omitted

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
    const defs = defaultValues(extrusionModule.inputs);
    expect(dirty?.state.materialId).toBe('al1100o');
    expect(dirty?.state.values.D0).toBe(defs.D0);
    expect(dirty?.state.values.type).toBe(defs.type);
    expect(dirty?.state.overrides).toEqual({});
  });
});
