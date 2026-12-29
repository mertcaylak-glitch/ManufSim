/**
 * Exercises from the calculations of the app: random numbers for the inputs, one result to find, then "what happens if one
 * of them grows by 20 %?". Pure and seeded: the same seed gives the same question.
 */
import { keyOf } from '../i18n/key';
import { MATERIAL_PROP_META, MATERIALS, METAL_GROUPS, getMaterial, type Material, type MaterialPropKey, type PolymerData } from '../materials/materials';
import type { ModuleState } from './persist';
import type { ComputeResult, PracticeRule, ProcessModule, SelectField, Values } from './types';
import { isOptionalCheck, isVisible, materialGroups, num, startMaterial, startValues, str } from './values';

export interface Given {
  key: string;
  label: string;
  symbol?: string;
  /** A number with its unit, or the text of a choice. */
  value: number | string;
  unit?: string;
}

export type Trend = 'up' | 'down' | 'same';

export interface Question {
  modId: string;
  op: string;
  seed: number;
  /** Inputs that open the same case in the simulator. */
  state: ModuleState;
  /** Choices, inputs and material constants that the result depends on. */
  given: Given[];
  /** Named only when one of its constants is among the givens. */
  material?: string;
  find: { key: string; label: string; symbol?: string; unit: string; value: number; digits?: number };
  /** The second question: one value changes, the others stay. `value` is the new result, in the unit of `find`. */
  change: { key: string; label: string; symbol?: string; unit?: string; percent: number; from: number; to: number; trend: Trend; value: number };
}

/** Same sequence for the same seed; neighbouring seeds are far apart. */
export function random(seed: number): () => number {
  let a = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Constants of the polymers have no input of their own: they are named only here. */
export const POLYMER_META: Record<Exclude<keyof PolymerData, 'kind'>, { label: string; symbol: string; unit: string }> = {
  Tg: { label: 'Glass-transition temperature', symbol: 'T_g', unit: '°C' },
  alphaTh: { label: 'Thermal diffusivity', symbol: '\\alpha', unit: 'mm²/s' },
  etaRef: { label: 'Viscosity at 1000 1/s', symbol: '\\eta_{\\text{ref}}', unit: 'Pa·s' },
  powerIndex: { label: 'Power-law index', symbol: 'n', unit: '' },
  Tproc: { label: 'Melt temperature', symbol: 'T_m', unit: '°C' },
  Teject: { label: 'Ejection temperature', symbol: 'T_e', unit: '°C' },
  cte: { label: 'Thermal expansion', symbol: '\\alpha_L', unit: '10⁻⁶ /°C' },
};

export const ruleOf = (mod: ProcessModule, op: string): PracticeRule | false => (mod.inputs.length < 2 ? false : (mod.practice?.(op) ?? {}));

/** Operations with exercises. */
export const practiceOps = (mods: readonly ProcessModule[]): { mod: ProcessModule; op: string }[] =>
  mods.flatMap((mod) => (mod.inputs[0] as SelectField).options.filter((o) => ruleOf(mod, o.value) !== false).map((o) => ({ mod, op: o.value })));

const PREFIX: Record<string, number> = { '': 1, k: 1e3, M: 1e6 };
/** Forces, powers and energies come as N, kN or MN: the number in another of these units, or undefined. */
export function inUnit(value: number, from = '', to = ''): number | undefined {
  if (from === to) return value;
  const a = /^([kM]?)(N·m|N|W|J|Pa)$/.exec(from), b = /^([kM]?)(N·m|N|W|J|Pa)$/.exec(to);
  return a && b && a[2] === b[2] ? (value * PREFIX[a[1]]) / PREFIX[b[1]] : undefined;
}

const round = (x: number, digits: number) => Number(x.toPrecision(digits));
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const inside = (f: { min?: number; max?: number }, x: number) => (f.min === undefined || x >= f.min) && (f.max === undefined || x <= f.max);

function run(mod: ProcessModule, v: Values, m: Material): ComputeResult | undefined {
  try {
    const r = mod.compute(v, m);
    return r.ok ? r : undefined;
  } catch {
    return undefined;
  }
}

/** The asked result, in its own unit, for other values; undefined when it cannot be calculated. */
function asked(mod: ProcessModule, find: { key: string; unit: string }, v: Values, m: Material): number | undefined {
  const o = run(mod, v, m)?.outputs.find((x) => x.key === find.key);
  const x = o && inUnit(o.value, o.unit, find.unit);
  return x !== undefined && Number.isFinite(x) ? x : undefined;
}

const messages = (r: ComputeResult) => new Set(r.warnings.map((w) => keyOf(w.message)));

type Shift = (factor: number) => { v: Values; m: Material; to: number } | undefined;
interface Quantity { key: string; label: string; symbol?: string; unit?: string; value: number; shift: Shift; whole: boolean }

/** Every number that the result can depend on: visible inputs, constants of the material. */
function quantities(mod: ProcessModule, v: Values, m: Material): Quantity[] {
  const out: Quantity[] = [];
  for (const f of mod.inputs) {
    if (f.kind !== 'number' || !isVisible(f, v)) continue;
    const x = num(v, f.key), whole = (f.step ?? 0) >= 1;
    out.push({
      key: f.key, label: f.label, symbol: f.symbol, unit: f.unit, value: x, whole,
      shift: (k) => {
        // away from zero by a part of the range; whole numbers by at least one
        let to = x === 0 ? (k - 1) * (f.max !== undefined ? Math.min(f.max, 100) / 2 : 1) : round(x * k, 6);
        if (whole) to = Math.round(to) === x ? x + Math.sign(k - 1) : Math.round(to);
        return inside(f, to) ? { v: { ...v, [f.key]: to }, m, to } : undefined;
      },
    });
  }
  for (const [key, meta] of Object.entries(MATERIAL_PROP_META) as [MaterialPropKey, (typeof MATERIAL_PROP_META)[MaterialPropKey]][]) {
    out.push({
      key, label: meta.label, symbol: meta.symbol, unit: meta.unit, value: m[key], whole: false,
      shift: (k) => {
        const to = round(m[key] * k, 6);
        return inside(meta, to) ? { v, m: { ...m, [key]: to }, to } : undefined;
      },
    });
  }
  const poly = m.polymer;
  if (poly) {
    for (const [key, meta] of Object.entries(POLYMER_META) as [keyof typeof POLYMER_META, (typeof POLYMER_META)[keyof typeof POLYMER_META]][]) {
      out.push({
        key: `polymer.${key}`, label: meta.label, symbol: meta.symbol, unit: meta.unit, value: poly[key], whole: false,
        shift: (k) => ({ v, m: { ...m, polymer: { ...poly, [key]: round(poly[key] * k, 6) } }, to: round(poly[key] * k, 6) }),
      });
    }
  }
  return out;
}

/** Results that move when the quantity is shifted. Small steps, because a large one can be impossible, and large ones, so that a limit does not hide it. */
function moves(mod: ProcessModule, r: ComputeResult, q: Quantity): Set<string> {
  const out = new Set<string>();
  for (const k of [1.01, 0.99, 1.1, 0.9, 1.4, 0.7]) {
    const s = q.shift(k);
    const other = s && run(mod, s.v, s.m);
    if (!other) continue;
    for (const o of r.outputs) {
      const x = other.outputs.find((y) => y.key === o.key);
      const y = x && inUnit(x.value, x.unit, o.unit);
      if (y === undefined || !near(y, o.value)) out.add(o.key);
    }
  }
  return out;
}

/** Another choice would give another result (or needs other inputs). */
function choiceMatters(mod: ProcessModule, find: { key: string; unit: string; value: number }, f: SelectField, v: Values, m: Material): boolean {
  return f.options.some((o) => {
    if (o.value === str(v, f.key)) return false;
    const x = asked(mod, find, { ...v, [f.key]: o.value }, m);
    return x === undefined || !near(x, find.value);
  });
}

function materialsFor(mod: ProcessModule, op: string, own: string): string[] {
  const groups = materialGroups(mod, op);
  const group = getMaterial(own).group;
  const metal = METAL_GROUPS.includes(group);
  // metals: any wrought metal; plastics: the family of the material the operation opens with
  return MATERIALS.filter((m) => groups.includes(m.group) && (metal ? METAL_GROUPS.includes(m.group) && m.group !== 'Cast Iron & Custom' : m.group === group)).map((m) => m.id);
}

export function makeQuestion(mod: ProcessModule, op: string, seed: number): Question | undefined {
  const rule = ruleOf(mod, op);
  if (!rule) return undefined;
  const rnd = random(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const shuffled = <T,>(xs: readonly T[]): T[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const opField = mod.inputs[0] as SelectField;
  const base: Values = { ...startValues(mod, op), ...rule.base };
  const ownMaterial = startMaterial(mod, op);
  const mats = materialsFor(mod, op, ownMaterial);
  const kept = new Set([...(rule.keep ?? []), ...Object.keys(rule.base ?? {})]);
  const named = (list: string[] | undefined, f: { key: string }, value: number | string) => Boolean(list?.includes(f.key) || list?.includes(`${f.key}:${value}`));

  for (let attempt = 0; attempt < 120; attempt++) {
    // when nothing fits, stay closer to the start values
    const wide = attempt < 60;
    const values: Values = { ...base };
    if (wide) {
      for (const f of mod.inputs) {
        if (f.kind === 'select' && f !== opField && !kept.has(f.key) && isVisible(f, values) && rnd() < 0.4) values[f.key] = pick(f.options.filter((o) => !named(rule.skip, f, o.value))).value;
      }
    }
    const materialId = rnd() < 0.5 ? ownMaterial : pick(mats);
    const material = getMaterial(materialId);
    // warnings that already belong to the start of the operation are part of the method
    const usual = run(mod, values, getMaterial(ownMaterial));
    if (!usual) continue;
    // numbers of one unit grow together, so that a part keeps its proportions: 0.7 … 1.4 times the start value in all
    const size = new Map<string, number>();
    for (const f of mod.inputs) {
      if (f.kind !== 'number' || kept.has(f.key) || !isVisible(f, values) || base[f.key] === 0 || isOptionalCheck(f)) continue;
      const unit = f.unit || f.key;
      if (!size.has(unit)) size.set(unit, wide ? 0.76 + 0.54 * rnd() : 0.93 + 0.14 * rnd());
      const x = round(num(base, f.key) * size.get(unit)! * (rule.together?.includes(f.key) ? 1 : 0.92 + 0.16 * rnd()), 2);
      const y = (f.step ?? 0) >= 1 ? Math.round(x) : x;
      if (inside(f, y)) values[f.key] = y;
    }
    const r = run(mod, values, material);
    const allowed = messages(usual);
    const calm = (x: ComputeResult | undefined) => x !== undefined && [...messages(x)].every((k) => allowed.has(k));
    if (!r || !calm(r)) continue;

    const all = quantities(mod, values, material).map((q) => ({ q, moves: moves(mod, r, q) }));
    const main = r.outputs.filter((o) => (rule.ask ? rule.ask.includes(o.key) : o.primary));
    for (const o of shuffled(main.length || rule.ask ? main : r.outputs.slice(0, 4))) {
      if (!Number.isFinite(o.value) || o.value < 1e-5 || o.value >= 1e7) continue;
      const find = { key: o.key, label: o.label, symbol: o.symbol, unit: o.unit ?? '', value: o.value, digits: o.digits };
      const used = all.filter((x) => x.moves.has(o.key)).map((x) => x.q);
      // a result that only repeats an input is no question, and neither is a chain of ten steps
      if (used.length === 0 || (used.length === 1 && near(inUnit(used[0].value, used[0].unit, find.unit) ?? used[0].value, o.value)) || (wide && used.length > 9)) continue;

      // the second question: one of the givens, sometimes a quantity that only plays a part in the other results
      const idle = all.filter((x) => x.moves.size > 0 && !x.moves.has(o.key) && !x.q.key.startsWith('polymer.') && !named(rule.silent, x.q, x.q.value)).map((x) => x.q);
      const order = idle.length > 0 && rnd() < 0.25 ? [...shuffled(idle), ...shuffled(used)] : [...shuffled(used), ...shuffled(idle)];
      let change: Question['change'] | undefined;
      for (const q of order) {
        if (q.value === 0 || kept.has(q.key) || rule.still?.includes(q.key)) continue;
        for (const percent of rnd() < 0.6 ? [20, -20] : [-20, 20]) {
          const s = q.shift(1 + percent / 100);
          if (!s || !near(s.to, q.value * (1 + percent / 100))) continue; // 5 pieces cannot become 5.5
          if (!calm(run(mod, s.v, s.m))) continue;
          const value = asked(mod, find, s.v, s.m);
          if (value === undefined || value < 0) continue;
          const rel = value / o.value - 1;
          // an effect too small to talk about, or a result that collapses, is no good question
          if (used.includes(q) ? Math.abs(rel) < 0.005 || rel < -0.8 || rel > 4 : !near(value, o.value)) continue;
          change = { key: q.key, label: q.label, symbol: q.symbol, unit: q.unit, percent, from: q.value, to: s.to, trend: used.includes(q) ? (rel > 0 ? 'up' : 'down') : 'same', value };
          break;
        }
        if (change) break;
      }
      if (!change) continue;

      const given: Given[] = [];
      const constants = used.filter((q) => !mod.inputs.some((f) => f.key === q.key));
      for (const f of mod.inputs) {
        if (f === opField || !isVisible(f, values) || named(rule.silent, f, values[f.key])) continue;
        const q = used.find((x) => x.key === f.key);
        if (f.kind === 'select') {
          if (choiceMatters(mod, find, f, values, material)) given.push({ key: f.key, label: f.label, value: f.options.find((x) => x.value === values[f.key])!.label });
        } else if (q) given.push({ key: q.key, label: q.label, symbol: q.symbol, value: q.value, unit: q.unit });
      }
      for (const q of constants) given.push({ key: q.key, label: q.label, symbol: q.symbol, value: q.value, unit: q.unit });
      for (const c of rule.facts ?? []) if (!c.for || c.for.includes(o.key)) given.push({ key: `fact:${c.label}`, label: c.label, symbol: c.symbol, value: c.value, unit: c.unit });
      return { modId: mod.id, op, seed, state: { values, materialId, overrides: {} }, given, material: constants.length ? material.name : undefined, find, change };
    }
  }
  return undefined;
}

/** "Hole diameter (0 = solid)" names a special case: the label without it, and the words for a zero. Works in both languages. */
export function plainLabel(label: string): { text: string; zero?: string } {
  const zero = /\((?:[^()]*, )?0 = ([^()]*)\)/.exec(label)?.[1];
  const text = label
    .replace(/\s*\((?:([^()]*), )?0 = [^()]*\)/, (_, kept: string | undefined) => (kept ? ` (${kept})` : ''))
    // explanations for other operations: "Sheet thickness (ironing: wall before)"
    .replace(/\s*\([^()]*: [^()]*\)/, '');
  return { text, zero };
}

/** Two per cent for rounding, five for a rounded chain of steps or π = 3. */
export function checkAnswer(answer: number, value: number): 'right' | 'near' | 'wrong' {
  const off = Math.abs(answer - value) / Math.abs(value);
  return off <= 0.02 ? 'right' : off <= 0.05 ? 'near' : 'wrong';
}
