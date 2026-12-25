/** Defects of bulk forming (forging, rolling and extrusion), beside the sound practice. */
import type { Scene } from '../../core/shapes';
import { chevron, pipeDefect, surfaceCracking } from './bulkExtrude';
import { internalCracks, laps, smallFillets } from './bulkForge';
import { alligatoring, edgeCracks, wavyEdges, zipperCracks } from './bulkRoll';

export type BulkDefect = 'laps' | 'internal_cracks' | 'small_fillets' | 'wavy_edges' | 'zipper_cracks' | 'edge_cracks' | 'alligatoring' | 'surface_cracking' | 'pipe' | 'chevron';

export const BULK_DEFECTS: Record<BulkDefect, (p: number) => Scene> = {
  laps,
  internal_cracks: internalCracks,
  small_fillets: smallFillets,
  wavy_edges: wavyEdges,
  zipper_cracks: zipperCracks,
  edge_cracks: edgeCracks,
  alligatoring,
  surface_cracking: surfaceCracking,
  pipe: pipeDefect,
  chevron,
};
