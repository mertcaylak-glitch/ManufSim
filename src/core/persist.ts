import type { InputField, ProcessModule, Values } from './types';
import { defaultValues, materialGroups, startMaterial, startValues, str } from './values';
import { getMaterial, MATERIALS, MATERIAL_PROP_META, type Material, type MaterialPropKey } from '../materials/materials';

/**
 * Small, failure-tolerant persistence layer (localStorage may be unavailable or full).
 * Saved values are validated against the current input definitions, so renamed / removed
 * fields or out-of-range numbers from an older version silently fall back to defaults.
 */
const PREFIX = 'manufsim:v2:';

export function loadJSON<T>(key: string): T | undefined {
  try {
    const s = localStorage.getItem(PREFIX + key);
    return s ? (JSON.parse(s) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable: keep working without persistence */
  }
}

export function removeJSON(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

/** One case: everything a calculation needs. */
export interface ModuleState {
  values: Values;
  materialId: string;
  overrides: Partial<Material>;
}

/**
 * What the user changed in a module; the rest comes from the operation on the screen. A change counts for all operations of
 * the module, except where an operation opens with a value of its own: that one is kept for it alone, as "operation/input".
 */
export interface ModuleChanges {
  /** The operation shown last. */
  op: string;
  values: Values;
  /** Chosen materials and their edited constants; the key is "" or the operation. */
  materials: Record<string, { id: string; overrides: Partial<Material> }>;
}

const slot = (mod: ProcessModule, op: string, key: string): string => (mod.starts?.[op]?.values?.[key] === undefined ? key : `${op}/${key}`);
const materialSlot = (mod: ProcessModule, op: string): string => (mod.starts?.[op]?.material === undefined ? '' : op);

/** The start of the operation with the changes of the user. */
export function caseOf(mod: ProcessModule, op: string, changes: ModuleChanges): ModuleState {
  const values = startValues(mod, op);
  for (const f of mod.inputs.slice(1)) values[f.key] = changes.values[slot(mod, op, f.key)] ?? values[f.key];
  const picked = changes.materials[materialSlot(mod, op)];
  return { values, materialId: picked?.id ?? startMaterial(mod, op), overrides: picked?.overrides ?? {} };
}

/** The changes after an operation was brought into a state: by an input, a link or a reset. */
export function withCase(mod: ProcessModule, op: string, changes: ModuleChanges, state: ModuleState): ModuleChanges {
  const start = startValues(mod, op);
  const values = { ...changes.values };
  const materials = { ...changes.materials };
  for (const f of mod.inputs.slice(1)) {
    const at = slot(mod, op, f.key), x = state.values[f.key];
    if (x === start[f.key]) delete values[at];
    else values[at] = x;
  }
  const { materialId: id, overrides } = state;
  if (id === startMaterial(mod, op) && Object.keys(overrides).length === 0) delete materials[materialSlot(mod, op)];
  else materials[materialSlot(mod, op)] = { id, overrides };
  return { op, values, materials };
}

function valid(f: InputField, v: unknown): v is number | string {
  if (f.kind === 'select') return typeof v === 'string' && f.options.some((o) => o.value === v);
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  return !((f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max) || (f.step !== undefined && f.step >= 1 && !Number.isInteger(v)));
}

/** The saved values that still fit the inputs; `start` for all others. */
export function sanitizeValues(fields: InputField[], saved: unknown, start = defaultValues(fields)): Values {
  const out = { ...start };
  if (!saved || typeof saved !== 'object') return out;
  for (const f of fields) {
    const v = (saved as Record<string, unknown>)[f.key];
    if (valid(f, v)) out[f.key] = v;
  }
  return out;
}

export function sanitizeOverrides(saved: unknown): Partial<Material> {
  const out: Partial<Record<MaterialPropKey, number>> = {};
  if (!saved || typeof saved !== 'object') return out;
  for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
    const meta = MATERIAL_PROP_META[k as MaterialPropKey];
    if (!meta || typeof v !== 'number' || !Number.isFinite(v) || v < meta.min || v > meta.max) continue;
    out[k as MaterialPropKey] = v;
  }
  return out as Partial<Material>;
}

/** Can the material be chosen for this operation? */
export const allows = (mod: ProcessModule, op: string, id: unknown): id is string =>
  typeof id === 'string' && MATERIALS.some((m) => m.id === id) && materialGroups(mod, op).includes(getMaterial(id).group);

export function loadChanges(mod: ProcessModule): ModuleChanges {
  const opField = mod.inputs[0];
  const none: ModuleChanges = { op: String(opField.default), values: {}, materials: {} };
  const saved = loadJSON<Partial<ModuleChanges>>(`changes:${mod.id}`);
  if (!saved) {
    // up to version 3.17 all inputs were saved, and every operation began with the same ones
    const old = loadJSON<Partial<ModuleState>>(`module:${mod.id}`);
    if (!old) return none;
    const all = sanitizeValues(mod.inputs, old.values), op = str(all, opField.key);
    const values = startValues(mod, op);
    for (const f of mod.inputs) if (all[f.key] !== f.default) values[f.key] = all[f.key];
    const overrides = sanitizeOverrides(old.overrides), id = old.materialId;
    const chosen = allows(mod, op, id) && (id !== (mod.defaultMaterial ?? 'al1100o') || Object.keys(overrides).length > 0);
    return withCase(mod, op, none, chosen ? { values, materialId: id, overrides } : { values, materialId: startMaterial(mod, op), overrides: {} });
  }
  const out = { ...none };
  if (valid(opField, saved.op)) out.op = saved.op;
  for (const [at, x] of Object.entries(saved.values ?? {})) {
    const [op, key] = at.includes('/') ? at.split('/') : ['', at];
    const f = mod.inputs.find((y) => y.key === key);
    if (f && f !== opField && valid(f, x) && (!op || slot(mod, op, key) === at)) out.values[at] = x;
  }
  for (const [op, m] of Object.entries(saved.materials ?? {})) {
    if (allows(mod, op, m?.id) && (!op || materialSlot(mod, op) === op)) out.materials[op] = { id: m.id, overrides: sanitizeOverrides(m.overrides) };
  }
  return out;
}

export const saveChanges = (mod: ProcessModule, changes: ModuleChanges): void => saveJSON(`changes:${mod.id}`, changes);

/** Forgets what was changed in a module, also what versions up to 3.17 saved. */
export function forgetChanges(mod: ProcessModule): void {
  removeJSON(`changes:${mod.id}`);
  removeJSON(`module:${mod.id}`);
}
