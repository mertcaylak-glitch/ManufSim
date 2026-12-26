/**
 * Test helper: walks through a module (all variants, several moments, off-default inputs) and returns every text it can
 * show, as the keys of the dictionary. Not part of the app.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProcessModule, Values } from '../core/types';
import { defaultValues } from '../core/values';
import { POLYMER_META, ruleOf } from '../core/practice';
import { getMaterial, MATERIALS, MATERIAL_PROP_META } from '../materials/materials';
import { selectCombos } from '../processes/testUtils';
import { keyOf } from './key';

export type Found = Map<string, string>;
const words = /[A-Za-zÀ-ž]{2,}/;

const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function adder(found: Found) {
  return (kind: string, s: string | undefined) => {
    if (!s || !words.test(s)) return;
    const k = keyOf(s);
    if (!found.has(k)) found.set(k, kind);
  };
}

export const texWords = (tex: string): string[] => [...tex.matchAll(/\\(?:text|mathrm|textbf|textit)\{([^{}]*)\}/g)].map((m) => m[1]);

export function collectShared(): Found {
  const found: Found = new Map();
  const add = adder(found);
  for (const m of MATERIALS) { add('material', m.name); add('materialGroup', m.group); }
  for (const p of Object.values(MATERIAL_PROP_META)) { add('prop', p.label); add('unit', p.unit); }
  return found;
}

/** Inputs moved away from their defaults, one at a time: this is where most warnings appear. */
function* extremes(mod: ProcessModule, base: Values): Generator<Values> {
  for (const f of mod.inputs) {
    if (f.kind !== 'number' || (f.showIf && !f.showIf(base))) continue;
    const d = f.default;
    for (const x of new Set([f.min, f.max, 0, d * 0.3, d * 0.6, d * 1.6, d * 3, 1, 10, 100, 1000])) {
      if (x === undefined || (f.min !== undefined && x < f.min) || (f.max !== undefined && x > f.max)) continue;
      yield { ...base, [f.key]: (f.step ?? 0) >= 1 ? Math.round(x) : x };
    }
  }
}

/** Same sequence for the same seed. */
const randomFrom = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Several inputs, choices and the material changed at once. */
function* mixes(mod: ProcessModule, count: number, rnd: () => number): Generator<[Values, typeof MATERIALS[number]]> {
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const mats = MATERIALS.filter((m) => !mod.allowedMaterialGroups || mod.allowedMaterialGroups.includes(m.group));
  const [op, ...rest] = mod.inputs;
  for (let n = 0; n < count; n++) {
    const v = { ...defaultValues(mod.inputs) };
    if (op.kind === 'select') v[op.key] = op.options[n % op.options.length].value;
    for (const f of rest) {
      if (f.kind === 'select') { if (rnd() < 0.4) v[f.key] = pick(f.options).value; }
      else if (rnd() < 0.3) {
        const x = f.default === 0 ? pick([0, 0.1, 1, 10, 100, 500]) : f.default * pick([0.3, 0.6, 0.85, 1.2, 1.7, 3]);
        const y = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, x));
        v[f.key] = (f.step ?? 0) >= 1 ? Math.round(y) : y;
      }
    }
    yield [v, rnd() < 0.5 ? getMaterial(mod.defaultMaterial ?? 'al1100o') : pick(mats)];
  }
}

export function collectModule(mod: ProcessModule, count = 60, seed = 7, moments = [0, 0.04, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.97, 1]): Found {
  const found: Found = new Map();
  const add = adder(found);
  add('name', mod.name); add('chapter', mod.chapter); add('summary', mod.summary);
  for (const f of mod.inputs) {
    add('input', f.label); add('group', f.group); add('help', f.help);
    if (f.kind === 'number') add('unit', f.unit);
    else for (const o of f.options) add('option', o.label);
  }
  // what the exercises name besides the inputs
  if (mod.inputs[0].kind === 'select') {
    for (const o of mod.inputs[0].options) {
      const rule = ruleOf(mod, o.value);
      for (const x of (rule && rule.facts) || []) { add('fact', x.label); add('fact', String(x.value)); add('unit', x.unit); }
    }
  }
  if (mod.id === 'plastics') for (const x of Object.values(POLYMER_META)) { add('prop', x.label); add('unit', x.unit); }
  const m = getMaterial(mod.defaultMaterial ?? 'al1100o');
  const numbers = (v: Values, mat = m) => {
    let r;
    try { r = mod.compute(v, mat); } catch (e) { return undefined; }
    for (const o of r.outputs) { add('output', o.label); add('unit', o.unit); }
    for (const s of r.steps) { add('step', s.title); add('note', s.note); for (const t of texWords(s.tex)) add('tex', t); }
    for (const w of r.warnings) add('warning', w.message);
    if (r.ok) for (const c of mod.charts?.(v, mat, r) ?? []) {
      add('chart', c.title); add('chart', c.xLabel); add('chart', c.yLabel);
      for (const s of c.series) add('chart', s.label);
    }
    return r;
  };
  const draw = (v: Values, ps: number[], mat = m, cuts = [true]) => {
    const r = numbers(v, mat);
    if (!r?.ok) return;
    for (const p of ps) {
      const html = renderToStaticMarkup(<mod.View values={v} material={mat} progress={p} result={r} />);
      for (const t of html.matchAll(/>([^<>]+)</g)) add('view', unescape(t[1]));
      if (mod.solid && (mod.hasSolid?.(v) ?? true)) {
        for (const cutaway of cuts) {
          const s = mod.solid(v, mat, p, { strain: false, cutaway });
          add('solid', s.view); add('solid', s.scale); add('solid', s.strainNote);
          for (const l of s.labels ?? []) add('solid', l.text);
          for (const l of s.vectors ?? []) add('solid', l.label);
          for (const [a] of s.stages ?? []) add('stage', a);
          for (const [a, b] of s.hud) { add('hud', a); add('hud', b); }
        }
      }
    }
  };
  const sel = mod.inputs.find((f) => f.kind === 'select');
  const variants: Values[] = sel?.kind === 'select' ? sel.options.map((o) => ({ ...defaultValues(mod.inputs), [sel.key]: o.value })) : [defaultValues(mod.inputs)];
  for (const v of variants) draw(v, moments);
  for (const v of selectCombos(mod, 300)) { numbers(v); }
  for (const v of selectCombos(mod, 60)) draw(v, [0.45]);
  for (const v of variants) draw(v, [0.45], m, [false]);
  const rnd = randomFrom(seed);
  for (const [v, mat] of mixes(mod, count, rnd)) draw(v, [rnd()], mat, [rnd() < 0.5]);
  for (const v of variants) for (const x of extremes(mod, v)) numbers(x);
  for (const mat of MATERIALS) if (!mod.allowedMaterialGroups || mod.allowedMaterialGroups.includes(mat.group)) for (const v of variants) numbers(v, mat);
  return found;
}
