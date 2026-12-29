/** 3D scenes of the casting gallery: the frames of the drawings with their depth, in drawing units. */
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { CASTX_SCENES, type CastXMode } from './scene';
import { ceramicMoldBody, lostFoamBody, plasterMoldBody, shellMoldingBody, verticalFlasklessBody } from './solidMould';
import { czochralskiBody, fluiditySpiralBody, meltSpinningBody, singleCrystalBody, stripCastingBody } from './solidPull';
import { centrifugingBody, lowPressureBody, semicentrifugalBody } from './solidSpin';

const BODIES: Record<CastXMode, (p: number, o: SolidOptions) => Body> = {
  shell_molding: shellMoldingBody,
  ceramic_mold: ceramicMoldBody,
  plaster_mold: plasterMoldBody,
  lost_foam: lostFoamBody,
  vertical_flaskless: verticalFlasklessBody,
  low_pressure: lowPressureBody,
  semicentrifugal: semicentrifugalBody,
  centrifuging: centrifugingBody,
  strip_casting: stripCastingBody,
  single_crystal: singleCrystalBody,
  czochralski: czochralskiBody,
  melt_spinning: meltSpinningBody,
  fluidity_spiral: fluiditySpiralBody,
};

export function castingxSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const op = str(v, 'op');
  const mode = op in BODIES ? (op as CastXMode) : 'shell_molding';
  return galleryScene(CASTX_SCENES[mode](p), BODIES[mode](p, o), o);
}
