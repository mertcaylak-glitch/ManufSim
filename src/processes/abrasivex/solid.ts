/** 3D scenes of the finishing gallery: the frames of the drawings with their depth, in drawing units. */
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { ABRASIVEX_SCENES, type AbrasiveXMode } from './scene';
import { cmpBody, electroBody, lappingBody, magneticBody } from './solidLap';
import { beltBody, dressingBody, honingBody, superfinishingBody, threadBody } from './solidWheel';

const BODIES: Record<AbrasiveXMode, (p: number, o: SolidOptions) => Body> = {
  dressing: dressingBody,
  thread_grinding: threadBody,
  coated_abrasive: beltBody,
  honing: honingBody,
  superfinishing: superfinishingBody,
  lapping: lappingBody,
  cmp: cmpBody,
  magnetic_polishing: magneticBody,
  electropolishing: electroBody,
};

export function abrasivexSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const op = str(v, 'op');
  const mode = op in BODIES ? (op as AbrasiveXMode) : 'honing';
  return galleryScene(ABRASIVEX_SCENES[mode](p), BODIES[mode](p, o), o);
}
