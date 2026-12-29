/** 3D scenes of the machining gallery: the frames of the drawings with their depth, in drawing units. */
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { MACHX_SCENES, type MachXMode } from './scene';
import { boringMillBody, gearShapingBody, hobbingBody, rackGearBody } from './solidGear';
import { holeVariantsBody, reamingBody, tappingBody } from './solidHoles';
import { faceGroovingBody, formToolBody, knurlingBody, profilingBody } from './solidLathe';
import { arborBody, endMillBody, formMillingBody, sawingBody } from './solidMill';

const BODIES: Record<MachXMode, (p: number, o: SolidOptions) => Body> = {
  profiling: profilingBody,
  form_tool: formToolBody,
  face_grooving: faceGroovingBody,
  knurling: knurlingBody,
  hole_variants: holeVariantsBody,
  reaming: reamingBody,
  tapping: tappingBody,
  end_milling: endMillBody,
  form_milling: formMillingBody,
  straddle: arborBody('straddle'),
  slitting_saw: arborBody('slit'),
  sawing: sawingBody,
  gear_shaping: gearShapingBody,
  hobbing: hobbingBody,
  rack_gear: rackGearBody,
  boring_mill: boringMillBody,
};

export function machxSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const op = str(v, 'op');
  const mode = op in BODIES ? (op as MachXMode) : 'profiling';
  return galleryScene(MACHX_SCENES[mode](p), BODIES[mode](p, o), o);
}
