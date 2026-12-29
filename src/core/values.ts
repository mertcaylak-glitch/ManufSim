import { METAL_GROUPS, type MaterialGroup } from '../materials/materials';
import type { InputField, ProcessModule, Values } from './types';

export const num = (v: Values, key: string): number => {
  const x = v[key];
  return typeof x === 'number' ? x : Number(x);
};

export const str = (v: Values, key: string): string => String(v[key] ?? '');

export function defaultValues(fields: InputField[]): Values {
  const out: Values = {};
  for (const f of fields) out[f.key] = f.default;
  return out;
}

/** The inputs an operation opens with. */
export const startValues = (mod: ProcessModule, op: string): Values => ({ ...defaultValues(mod.inputs), ...mod.starts?.[op]?.values, [mod.inputs[0].key]: op });

/** The material an operation opens with. */
export const startMaterial = (mod: ProcessModule, op: string): string => mod.starts?.[op]?.material ?? mod.defaultMaterial ?? 'al1100o';

/** Does the operation calculate with the chosen material? If not, there is none to choose, and the drawing names none. */
export const usesMaterial = (mod: ProcessModule, v: Values): boolean => mod.usesMaterial?.(v) ?? (typeof mod.materialProps === 'function' ? mod.materialProps(v) : mod.materialProps).length > 0;

/** Groups of the material library to choose from; without an operation, those for the choice that several operations share. */
export const materialGroups = (mod: ProcessModule, op = ''): MaterialGroup[] => {
  const groups = mod.allowedMaterialGroups ?? METAL_GROUPS;
  return typeof groups === 'function' ? groups(op) : groups;
};

export function isVisible(f: InputField, v: Values): boolean {
  return f.showIf ? f.showIf(v) : true;
}

/** Inputs that only switch on a check or replace an estimate ("0 = not checked"): folded away unless set. */
export const isOptionalCheck = (f: InputField): boolean => f.kind === 'number' && /\(0 = (not checked|no limit|estimate|not given|off|none)\)/.test(f.label);
