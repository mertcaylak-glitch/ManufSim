import { bulkdefects, bulkx, drawing, extrusion, forging, rolling } from './bulk';
import { castdefects, casting, castingx } from './casting';
import { abrasive, abrasivex, nontrad } from './finishing';
import { machining, machx } from './machining';
import { tensile } from './materials';
import { additive, plastics, plasticsx } from './polymer';
import { sheet, sheetx } from './sheet';
import type { AboutModule } from './types';

/** Explanations for "About this process": module → operation → four short texts. */
export const ABOUT: Record<string, AboutModule> = {
  tensile, casting, castingx, castdefects, extrusion, drawing, forging, rolling, bulkx, bulkdefects, sheet, sheetx,
  machining, machx, abrasive, abrasivex, nontrad, plastics, plasticsx, additive,
};

const PROCESS = ['What it is', 'How it works', 'Where it is used', 'Limits'];
const DEFECT = ['What it is', 'How it forms', 'How to avoid it', 'Why it matters'];

export const aboutHeadings = (moduleId: string): string[] => (moduleId.endsWith('defects') ? DEFECT : PROCESS);
