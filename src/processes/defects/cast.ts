/** Casting defects: how they form, beside the sound casting. */
import type { Scene } from '../../core/shapes';
import { coldShot, coldShut, misrun } from './castFlow';
import { pinHoles, sandBlow } from './castGas';
import { moldShift, penetration } from './castSand';
import { shrinkage } from './castShrink';

export type CastDefect = 'sand_blow' | 'pin_holes' | 'shrinkage' | 'cold_shut' | 'cold_shot' | 'misrun' | 'penetration' | 'mold_shift';

export const CAST_DEFECTS: Record<CastDefect, (p: number) => Scene> = {
  sand_blow: sandBlow,
  pin_holes: pinHoles,
  shrinkage,
  cold_shut: coldShut,
  cold_shot: coldShot,
  misrun,
  penetration,
  mold_shift: moldShift,
};
