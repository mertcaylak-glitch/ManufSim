import type { ProcessModule, SelectField, Values } from '../core/types';
import { isVisible, startMaterial, startValues, str } from '../core/values';
import { getMaterial, type Material } from '../materials/materials';

/**
 * Combinations that must always be tested: with many select fields `selectCombos` only varies one of them at a time from the
 * start values, which would leave some pairs of choices untested.
 */
const ALWAYS: Record<string, Values[]> = {
  machining: [
    ...['passes', 'taper', 'boring', 'facing', 'grooving', 'threading', 'drilling', 'milling', 'end_milling', 'face_milling'].map((mode) => ({ mode, speedBasis: 'V' })),
    ...['milling', 'end_milling', 'face_milling'].map((mode) => ({ mode, feedBasis: 'table' })),
    { mode: 'passes', nFin: 0 },
    { mode: 'passes', D: 66, DfPass: 40, dRough: 1.5, nFin: 2, Lcut: 800 },
    { mode: 'passes', D: 60, DfPass: 30, dRough: 0.5, nFin: 3 },
    { mode: 'passes', D: 60, DfPass: 59, dRough: 2, nFin: 1 },
    { mode: 'drilling', drillPath: 'clearance' },
    { mode: 'drilling', drillPath: 'both', nHoles: 4, fRapid: 0.5, moveLen: 176 },
    { mode: 'end_milling', wMill: 8 },
    { mode: 'end_milling', wMill: 8, millDir: 'climb' },
    { mode: 'end_milling', wMill: 60 },
    { mode: 'end_milling', millDir: 'climb' },
    { mode: 'passes', taylorFrom: 'tests', TWant: 60 },
  ],
  sheet: [{ mode: 'deep_drawing', blankFrom: 'height' }, { mode: 'deep_drawing', blankFrom: 'height', hCup: 120, ldrSource: 'given' }],
  tensile: [{ testType: 'point', Pr: 0 }, { testType: 'point', lr: 0 }, { testType: 'point', lr: 0, Pr: 10 }, { testType: 'point', Pr: 45, lr: 110, nInc: 7 }, { testType: 'fit_ls', fe3: 0 }],
  casting: [
    ...['sand', 'shell_investment', 'permanent_mold', 'die_casting', 'hot_chamber', 'squeeze', 'vacuum', 'slush', 'centrifugal', 'continuous'].flatMap((castType) =>
      ['cylinder', 'cube', 'sphere', 'plate', 'custom'].flatMap((shape): Values[] => [{ castType, shape }, { castType, shape, holeD: 60, holeL: 12 }]),
    ),
    ...['sand', 'shell_investment', 'permanent_mold', 'continuous'].flatMap((castType) => ['diameter', 'reynolds', 'poured'].map((gateMode) => ({ castType, gateMode, riserType: 'top' }))),
    ...['cylinder', 'block', 'sphere'].flatMap((Cfrom) => ['sand', 'die_casting', 'vacuum'].map((castType) => ({ Cfrom, castType }))),
  ],
  rolling: [{ rollType: 'tandem', nStands: 5, h0: 2.25, hs1: 1.45, hs2: 0.9, hs3: 0.56, hs4: 0.34, hf: 0.26 }, { rollType: 'tandem', nStands: 5, hs2: 22 }, { rollType: 'tandem', temp: 'hot', nStands: 8 }, { rollType: 'tandem', hs1: 30 }],
  drawing: ['tube_sinking', 'tube_moving_mandrel', 'wire_tandem'].map((drawType) => ({ drawType, model: 'efficiency' })),
};

const opOf = (mod: ProcessModule): SelectField => mod.inputs[0] as SelectField;

/** Every operation with the values it opens with. */
export const starts = (mod: ProcessModule): Values[] => opOf(mod).options.map((o) => startValues(mod, o.value));

/** The material that goes with these values when the user has not chosen one. */
export const materialOf = (mod: ProcessModule, v: Values): Material => getMaterial(startMaterial(mod, str(v, opOf(mod).key)));

/** Every operation with every combination of its choices; with too many of them, one choice at a time. */
export function selectCombos(mod: ProcessModule, cap = 600): Values[] {
  const selects = mod.inputs.slice(1).filter((f): f is SelectField => f.kind === 'select');
  const first = starts(mod);
  const all = selects.reduce((combos, f) => (combos.length > cap ? combos : combos.flatMap((c) => f.options.map((o) => ({ ...c, [f.key]: o.value })))), first);
  const combos = all.length <= cap ? all : first.flatMap((v) => [v, ...selects.filter((f) => isVisible(f, v)).flatMap((f) => f.options.filter((o) => o.value !== v[f.key]).map((o) => ({ ...v, [f.key]: o.value })))]);
  return [...combos, ...(ALWAYS[mod.id] ?? []).map((v) => ({ ...startValues(mod, str(v, opOf(mod).key) || opOf(mod).default), ...v }))];
}
