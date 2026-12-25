import type { AboutModule } from '../types';
import { bulkdefects, bulkx, drawing, extrusion, forging, rolling } from './bulk';
import { castdefects, casting, castingx } from './casting';
import { abrasive, abrasivex, nontrad } from './finishing';
import { machining, machx } from './machining';
import { tensile } from './materials';
import { additive, plastics, plasticsx } from './polymer';
import { sheet, sheetx } from './sheet';

/** The explanations of ../index.ts in Turkish, in the same order. */
export const ABOUT_TR: Record<string, AboutModule> = {
  tensile, casting, castingx, castdefects, extrusion, drawing, forging, rolling, bulkx, bulkdefects, sheet, sheetx,
  machining, machx, abrasive, abrasivex, nontrad, plastics, plasticsx, additive,
};
