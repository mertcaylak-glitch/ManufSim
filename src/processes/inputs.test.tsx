import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { isVisible, materialGroups, str, usesMaterial } from '../core/values';
import type { NumberField, ProcessModule, Values } from '../core/types';
import { MATERIALS, type Material } from '../materials/materials';
import { PROCESS_MODULES } from './registry';
import { materialOf, starts } from './testUtils';

const opOf = (mod: ProcessModule, v: Values) => `${mod.id}/${str(v, mod.inputs[0].key)}`;

/** Everything that the calculation shows. */
const results = (mod: ProcessModule, v: Values, m: Material): string => {
  const r = mod.compute(v, m);
  return JSON.stringify([r.ok, r.outputs, r.steps, r.warnings, r.ok && mod.duration?.(v, m)]);
};

/** Everything that is drawn, without the colours. */
const drawing = (mod: ProcessModule, v: Values, m: Material): string => {
  const r = mod.compute(v, m);
  if (!r.ok) return 'invalid';
  const html = [0.3, 0.7, 1].map((progress) => renderToStaticMarkup(<mod.View values={v} material={m} progress={progress} result={r} />)).join('');
  return html.replace(/<defs>.*?<\/defs>/gs, '').replace(/ (fill|stroke|stop-color|style|class|id|opacity)="[^"]*"/g, '') + JSON.stringify(mod.charts?.(v, m, r) ?? []);
};

/** Other values for a number field, near the one it has. */
function others(f: NumberField, x: number): number[] {
  const whole = (f.step ?? 0) >= 1;
  const list = whole && x < 10 ? [x + 1, x + 2, x - 1] : x === 0 ? [60, 1, (f.max ?? 150) / 3] : [x * 1.2, x * 0.8];
  return list.map((y) => Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, whole ? Math.round(y) : y))).filter((y) => y !== x);
}

describe('An operation opens ready to use', () => {
  /** The melt in an ordinary sprue is always turbulent: this remark belongs to the topic. */
  const KNOWN = /^Turbulent flow/;
  for (const mod of PROCESS_MODULES) {
    it(`${mod.id}: without an error or a warning, with a material that can be chosen`, () => {
      for (const v of starts(mod)) {
        const m = materialOf(mod, v);
        const r = mod.compute(v, m);
        expect(r.ok, opOf(mod, v)).toBe(true);
        expect(r.warnings.filter((w) => w.level !== 'info' && !KNOWN.test(w.message)).map((w) => `${opOf(mod, v)}: ${w.message}`)).toEqual([]);
        if (usesMaterial(mod, v)) expect(materialGroups(mod, str(v, mod.inputs[0].key)), opOf(mod, v)).toContain(m.group);
      }
    });
  }
});

describe('Every input has an effect', () => {
  for (const mod of PROCESS_MODULES) {
    it(`${mod.id}: numbers`, () => {
      const idle: string[] = [];
      for (const v of starts(mod)) {
        const m = materialOf(mod, v);
        const before = results(mod, v, m);
        let drawn: string | undefined;
        for (const f of mod.inputs) {
          if (f.kind !== 'number' || !isVisible(f, v)) continue;
          const tries = others(f, v[f.key] as number).map((y): Values => ({ ...v, [f.key]: y }));
          if (tries.some((w) => results(mod, w, m) !== before)) continue;
          drawn ??= drawing(mod, v, m);
          if (!tries.some((w) => drawing(mod, w, m) !== drawn)) idle.push(`${opOf(mod, v)}: ${f.label}`);
        }
      }
      expect(idle).toEqual([]);
    }, 60_000);

    it(`${mod.id}: material`, () => {
      const wrong: string[] = [];
      for (const v of starts(mod)) {
        const m = materialOf(mod, v);
        const before = results(mod, v, m);
        const props = typeof mod.materialProps === 'function' ? mod.materialProps(v) : mod.materialProps;
        // a property on display is used
        for (const p of props) if (results(mod, v, { ...m, [p]: m[p] * 1.15 }) === before && drawing(mod, v, { ...m, [p]: m[p] * 1.15 }) === drawing(mod, v, m)) wrong.push(`${opOf(mod, v)}: ${p} has no effect`);
        // where no material can be chosen, nothing depends on it
        if (!usesMaterial(mod, v)) for (const q of MATERIALS.filter((_, i) => i % 5 === 0)) if (results(mod, v, q) !== before) wrong.push(`${opOf(mod, v)}: depends on ${q.id}`);
      }
      expect(wrong).toEqual([]);
    }, 60_000);
  }
});
