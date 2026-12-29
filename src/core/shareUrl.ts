import type { ProcessModule, Values } from './types';
import { startMaterial, startValues, str } from './values';
import { allows, sanitizeOverrides, sanitizeValues, type ModuleState } from './persist';
import type { Material } from '../materials/materials';

export type SharedView = '2d' | '3d' | 'film';

export interface SharedSimulation {
  moduleId: string;
  state: ModuleState;
  view?: SharedView;
}

const LEGACY_ALIASES: Record<string, string> = {
  advanced: 'abrasive',
};

/**
 * Encodes a module's state into a compact URL hash (`#m=extrusion&...`), recording only
 * inputs, material selection and property overrides that differ from the start of the operation.
 */
export function buildShareHash(
  mod: ProcessModule,
  state: ModuleState,
  view: SharedView = '2d',
): string {
  const params = new URLSearchParams();
  params.set('m', mod.id);
  const opField = mod.inputs[0];
  const op = str(state.values, opField.key);
  if (state.materialId && state.materialId !== startMaterial(mod, op)) {
    params.set('mat', state.materialId);
  }
  if ((view === '3d' && mod.solid) || (view === 'film' && mod.film)) {
    params.set('view', view);
  }
  const defs = { ...startValues(mod, op), [opField.key]: opField.default };
  for (const f of mod.inputs) {
    const val = state.values[f.key];
    if (val === undefined || val === defs[f.key]) continue;
    if (typeof val === 'number' && Number.isFinite(val)) {
      params.set(`v.${f.key}`, String(val));
    } else if (typeof val === 'string') {
      params.set(`v.${f.key}`, val);
    }
  }
  for (const [k, v] of Object.entries(state.overrides)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      params.set(`o.${k}`, String(v));
    }
  }
  return `#${params.toString()}`;
}

/** The address still names the link that was opened or copied: once something else is shown, a reload must not bring it back. */
export function dropHash(): void {
  if (typeof window === 'undefined' || !window.location.hash) return;
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    /* the address stays as it is */
  }
}

/** Builds a full shareable URL from the current browser location (or falls back to the hash). */
export function buildShareUrl(
  mod: ProcessModule,
  state: ModuleState,
  view: SharedView = '2d',
): string {
  const hash = buildShareHash(mod, state, view);
  if (typeof window === 'undefined') return hash;
  const { protocol, origin, pathname, search } = window.location;
  if (protocol === 'http:' || protocol === 'https:') {
    return `${origin}${pathname}${search}${hash}`;
  }
  return hash;
}

/**
 * Parses and validates a `#m=...` URL hash against the registered modules and field ranges.
 * Out-of-range or unknown fields safely fall back to the start of the operation.
 */
export function parseShareHash(
  hash: string,
  modules: readonly ProcessModule[],
): SharedSimulation | undefined {
  const clean = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!clean) return undefined;
  const params = new URLSearchParams(clean);
  const rawId = params.get('m');
  if (!rawId) return undefined;
  const resolvedId = LEGACY_ALIASES[rawId] ?? rawId;
  const mod = modules.find((x) => x.id === resolvedId);
  if (!mod) return undefined;

  const rawValues: Record<string, unknown> = {};
  for (const f of mod.inputs) {
    const raw = params.get(`v.${f.key}`);
    if (raw === null) continue;
    rawValues[f.key] = f.kind === 'number' ? Number(raw) : raw;
  }
  const op = str(sanitizeValues(mod.inputs, rawValues), mod.inputs[0].key);
  const values: Values = sanitizeValues(mod.inputs, rawValues, startValues(mod, op));
  const mat = params.get('mat');

  const rawOverrides: Record<string, unknown> = {};
  for (const [k, raw] of params.entries()) {
    if (k.startsWith('o.')) {
      rawOverrides[k.slice(2)] = Number(raw);
    }
  }
  const overrides: Partial<Material> = sanitizeOverrides(rawOverrides);
  const asked = params.get('view');
  const view: SharedView = asked === '3d' || (asked === 'film' && mod.film) ? asked : '2d';

  return {
    moduleId: mod.id,
    state: { values, materialId: allows(mod, op, mat) ? mat : startMaterial(mod, op), overrides },
    view,
  };
}
