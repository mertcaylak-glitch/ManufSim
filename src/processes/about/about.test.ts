import { describe, expect, it } from 'vitest';
import { ABOUT } from '.';
import { operationField } from '../menuLabels';
import { PROCESS_MODULES } from '../registry';

describe('About this process', () => {
  it.each(PROCESS_MODULES.map((m) => [m.id, m] as const))('%s: explains every operation, and only these', (id, mod) => {
    expect(Object.keys(ABOUT[id]).sort()).toEqual(operationField(mod).options.map((o) => o.value).sort());
    for (const [op, texts] of Object.entries(ABOUT[id])) {
      expect(texts).toHaveLength(4);
      for (const t of texts) {
        expect(t.length, `${op}: ${t}`).toBeGreaterThan(30);
        expect(t.length, `${op}: ${t}`).toBeLessThan(420);
        expect(t, op).toMatch(/^[A-Z].*\.$/);
      }
    }
  });

  it('no text is used twice', () => {
    const all = Object.values(ABOUT).flatMap((m) => Object.values(m).flat());
    expect(new Set(all).size).toBe(all.length);
  });
});
