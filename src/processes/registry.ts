import type { ProcessModule } from '../core/types';
import { tensileModule } from './tensile';
import { castingModule } from './casting';
import { castingxModule } from './castingx';
import { bulkDefectsModule, castDefectsModule } from './defects';
import { extrusionModule } from './extrusion';
import { drawingModule } from './drawing';
import { forgingModule } from './forging';
import { rollingModule } from './rolling';
import { bulkxModule } from './bulkx';
import { sheetModule } from './sheet';
import { sheetxModule } from './sheetx';
import { machiningModule } from './machining';
import { machxModule } from './machx';
import { abrasiveModule } from './abrasive';
import { abrasivexModule } from './abrasivex';
import { nontradModule } from './nontrad';
import { plasticsModule } from './plastics';
import { plasticsxModule } from './plasticsx';
import { additiveModule } from './additive';

export const PROCESS_MODULES: ProcessModule[] = [
  tensileModule,
  castingModule,
  castingxModule,
  castDefectsModule,
  extrusionModule,
  drawingModule,
  forgingModule,
  rollingModule,
  bulkxModule,
  bulkDefectsModule,
  sheetModule,
  sheetxModule,
  machiningModule,
  machxModule,
  abrasiveModule,
  abrasivexModule,
  nontradModule,
  plasticsModule,
  plasticsxModule,
  additiveModule,
];

export const SHORT_LABELS: Record<string, string> = {
  tensile: 'Mechanical Tests & Flow Curve',
  casting: 'Metal Casting',
  castingx: 'More Casting (animated)',
  castdefects: 'Casting Defects (animated)',
  extrusion: 'Extrusion',
  drawing: 'Wire & Rod Drawing',
  forging: 'Forging',
  rolling: 'Flat & Tandem Rolling',
  bulkx: 'More Bulk Forming (animated)',
  bulkdefects: 'Bulk Forming Defects (animated)',
  sheet: 'Sheet Metal Forming',
  sheetx: 'More Sheet Forming (animated)',
  machining: 'Machining',
  machx: 'More Machining (animated)',
  abrasive: 'Abrasive & Grinding',
  abrasivex: 'Finishing & Polishing (animated)',
  nontrad: 'Non-Traditional (EDM · ECM · WJM)',
  plastics: 'Plastics & Composites',
  plasticsx: 'More Plastics & Composites (animated)',
  additive: 'Additive Manufacturing',
};

/** Entries of the side menu: within a category the animated gallery is simply "More processes". */
export const NAV_LABELS: Record<string, string> = {
  tensile: 'Mechanical tests',
  casting: 'Metal casting',
  castingx: 'More processes',
  castdefects: 'Defects',
  extrusion: 'Extrusion',
  drawing: 'Wire & rod drawing',
  forging: 'Forging',
  rolling: 'Rolling',
  bulkx: 'More processes',
  bulkdefects: 'Defects',
  sheet: 'Sheet forming',
  sheetx: 'More processes',
  machining: 'Machining',
  machx: 'More processes',
  abrasive: 'Grinding',
  abrasivex: 'Finishing & polishing',
  nontrad: 'EDM · ECM · beams · jets',
  plastics: 'Plastics & composites',
  plasticsx: 'More processes',
  additive: 'Additive manufacturing',
};
