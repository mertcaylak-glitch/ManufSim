import type { InputField, Values } from './types';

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

export function isVisible(f: InputField, v: Values): boolean {
  return f.showIf ? f.showIf(v) : true;
}

/** Inputs that only switch on a check or replace an estimate ("0 = not checked"): folded away unless set. */
export const isOptionalCheck = (f: InputField): boolean => f.kind === 'number' && /\(0 = (not checked|no limit|estimate|not given|off|none)\)/.test(f.label);
