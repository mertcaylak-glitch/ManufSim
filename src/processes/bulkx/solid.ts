/** 3D scenes of the bulk-forming gallery: the frames of the drawings with their depth, in drawing units. */
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { BULKX_SCENES, type BulkXMode } from './scene';
import { bundleDrawingBody, coggingBody, coiningBody, portholeBody, swagingBody } from './solidPress';
import { planetaryBody, rollForgingBody, skewRollingBody, threeHighBody, tubeRollingBody } from './solidRoll';

const BODIES: Record<BulkXMode, (p: number, o: SolidOptions) => Body> = {
  swaging: swagingBody,
  roll_forging: rollForgingBody,
  skew_rolling: skewRollingBody,
  coining: coiningBody,
  cogging: coggingBody,
  three_high: threeHighBody,
  planetary: planetaryBody,
  tube_rolling: tubeRollingBody,
  porthole_extrusion: portholeBody,
  bundle_drawing: bundleDrawingBody,
};

export function bulkxSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const op = str(v, 'op');
  const mode = op in BODIES ? (op as BulkXMode) : 'swaging';
  return galleryScene(BULKX_SCENES[mode](p), BODIES[mode](p, o), o);
}
