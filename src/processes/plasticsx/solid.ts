/** 3D scenes of the polymer and composite gallery: the frames of the drawings with their depth, in drawing units. */
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { PLASTICX_SCENES, type PlasticXMode } from './scene';
import { bagBody, layupBody, windingBody } from './solidLayup';
import { calenderBody, pultrusionBody, smcBody, spinningBody, tubeBody } from './solidLine';
import { injBlowBody, insertBody, plungerBody, pottingBody, rimBody, rotoBody, transferBody } from './solidMould';

const BODIES: Record<PlasticXMode, (p: number, o: SolidOptions) => Body> = {
  plunger_injection: plungerBody,
  insert_molding: insertBody,
  rim: rimBody,
  injection_blow: injBlowBody,
  rotomolding: rotoBody,
  tube_coextrusion: tubeBody,
  transfer_molding: transferBody,
  calendering: calenderBody,
  potting: pottingBody,
  fiber_spinning: spinningBody,
  prepreg_smc: smcBody,
  hand_layup: layupBody,
  vacuum_bag: bagBody,
  filament_winding: windingBody,
  pultrusion: pultrusionBody,
};

export function plasticsxSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const op = str(v, 'op');
  const mode = op in BODIES ? (op as PlasticXMode) : 'rotomolding';
  return galleryScene(PLASTICX_SCENES[mode](p), BODIES[mode](p, o), o);
}
