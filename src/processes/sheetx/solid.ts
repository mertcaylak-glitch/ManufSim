/** 3D scenes of the sheet-forming gallery: the state of the drawings with their depth, in drawing units. */
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import { str } from '../../core/values';
import type { Material } from '../../materials/materials';
import { SHEETX_SCENES, type SheetXMode } from './scene';
import { embossingBody, flangingBody, fourSlideBody, hemmingBody, laserFormingBody, peenFormingBody, rollFormingBody, tailorBody, tubeBendingBody } from './solidBend';
import { compoundDieBody, fineBlankingBody, progressiveBody, shavingBody, slittingBody, transferDieBody } from './solidDies';
import { corrugationBody, explosiveBody, honeycombBody, magneticPulseBody, spfDbBody, superplasticBody, tubeHydroBody } from './solidPressure';
import { convSpinningBody, dimplingBody, flaringBody, incrementalBody, redrawingBody, segmentedBody, tubeSpinningBody } from './solidRound';

const BODIES: Record<SheetXMode, (p: number, o: SolidOptions) => Body> = {
  progressive: progressiveBody,
  compound_die: compoundDieBody,
  transfer_die: transferDieBody,
  fine_blanking: fineBlankingBody,
  shaving: shavingBody,
  slitting: slittingBody,
  four_slide: fourSlideBody,
  flanging: flangingBody,
  roll_forming: rollFormingBody,
  tube_bending: tubeBendingBody,
  hemming: hemmingBody,
  peen_forming: peenFormingBody,
  laser_forming: laserFormingBody,
  embossing: embossingBody,
  tailor_welded: tailorBody,
  dimpling: dimplingBody,
  flaring: flaringBody,
  redrawing: redrawingBody,
  segmented: segmentedBody,
  conv_spinning: convSpinningBody,
  tube_spinning: tubeSpinningBody,
  incremental: incrementalBody,
  tube_hydroforming: tubeHydroBody,
  superplastic: superplasticBody,
  spf_db: spfDbBody,
  explosive: explosiveBody(false),
  electrohydraulic: explosiveBody(true),
  magnetic_pulse: magneticPulseBody,
  honeycomb: honeycombBody,
  honeycomb_corrugation: corrugationBody,
};

export function sheetxSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const op = str(v, 'op');
  const mode = op in BODIES ? (op as SheetXMode) : 'progressive';
  return galleryScene(SHEETX_SCENES[mode](p), BODIES[mode](p, o), o);
}
