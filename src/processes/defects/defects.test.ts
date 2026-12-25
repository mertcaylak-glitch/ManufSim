import { describe, expect, it } from 'vitest';
import { linspace } from '../../core/numeric';
import type { Scene, Shape } from '../../core/shapes';
import { defaultValues } from '../../core/values';
import { getMaterial } from '../../materials/materials';
import { BULK_DEFECTS } from './bulk';
import { CAST_DEFECTS } from './cast';
import { bulkDefectsModule, castDefectsModule } from './index';
import { CRACK } from './parts';

const ALL: Record<string, (p: number) => Scene> = { ...CAST_DEFECTS, ...BULK_DEFECTS };
const flat = (s: Shape[]): Shape[] => s.flatMap((x) => (x.k === 'group' ? [x, ...flat(x.shapes)] : [x]));
/** Shapes with the red outline or dark red line of a defect in the left (0) or right (1) column. */
const marks = (sc: Scene, col: 0 | 1) => flat([sc.shapes[col]]).filter((s) => (s.k === 'poly' || s.k === 'circle' || s.k === 'line') && (s.stroke === 'force' || s.stroke === CRACK)).length;

describe('defect galleries', () => {
  it('has the 8 casting and 10 bulk forming defects', () => {
    expect(Object.keys(CAST_DEFECTS)).toHaveLength(8);
    expect(Object.keys(BULK_DEFECTS)).toHaveLength(10);
  });

  it.each(Object.keys(ALL))('%s animates and has only finite coordinates', (k) => {
    expect(JSON.stringify(ALL[k](0))).not.toBe(JSON.stringify(ALL[k](0.65)));
    for (const p of linspace(0, 1, 21)) {
      const sc = ALL[k](p);
      expect(sc.shapes.length).toBeGreaterThan(0);
      let bad = 0;
      JSON.stringify(sc, (_, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad++; return v; });
      expect(bad, `${k} @${p}`).toBe(0);
    }
  });

  // wavy edges are drawn by the shape of the strip, not by a red line
  it.each(Object.keys(ALL).filter((k) => k !== 'wavy_edges'))('%s: the defect is only in the left column', (k) => {
    expect(marks(ALL[k](1), 0)).toBeGreaterThan(0);
    for (const p of linspace(0, 1, 11)) expect(marks(ALL[k](p), 1), `@${p}`).toBe(0);
  });

  it.each([castDefectsModule, bulkDefectsModule])('$id explains every defect', (mod) => {
    const sel = mod.inputs[0];
    if (sel.kind !== 'select') throw new Error('select expected');
    for (const o of sel.options) {
      const r = mod.compute({ ...defaultValues(mod.inputs), op: o.value }, getMaterial(mod.defaultMaterial ?? 'al1100o'));
      expect(r.ok && r.steps.length).toBe(2);
      expect(r.ok && r.steps.every((s) => (s.note ?? '').length > 20), String(o.value)).toBe(true);
    }
  });
});
