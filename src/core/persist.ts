import type { InputField, Values } from './types';
import { defaultValues } from './values';
import { MATERIALS, MATERIAL_PROP_META, type Material, type MaterialPropKey } from '../materials/materials';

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

export interface ModuleState {
  values: Values;
  materialId: string;
  overrides: Partial<Material>;
}

export function sanitizeValues(fields: InputField[], saved: unknown): Values {
  const out = defaultValues(fields);
  if (!saved || typeof saved !== 'object') return out;
  const src = saved as Record<string, unknown>;
  for (const f of fields) {
    const v = src[f.key];
    if (f.kind === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      if (f.min !== undefined && v < f.min) continue;
      if (f.max !== undefined && v > f.max) continue;
      if (f.step !== undefined && f.step >= 1 && !Number.isInteger(v)) continue;
      out[f.key] = v;
    } else if (typeof v === 'string' && f.options.some((o) => o.value === v)) {
      out[f.key] = v;
    }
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

export function loadModuleState(id: string, fields: InputField[], defaultMaterial: string): ModuleState {
  const saved = loadJSON<Partial<ModuleState>>(`module:${id}`);
  const materialId =
    typeof saved?.materialId === 'string' && MATERIALS.some((m) => m.id === saved.materialId)
      ? saved.materialId
      : defaultMaterial;
  return {
    values: sanitizeValues(fields, saved?.values),
    materialId,
    overrides: materialId === saved?.materialId ? sanitizeOverrides(saved?.overrides) : {},
  };
}
