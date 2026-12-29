/** Defects of bulk forming in 3D. */
import type { Body } from '../../core/pieces3d';
import type { SolidOptions } from '../../core/solid3d';
import type { BulkDefect } from './bulk';
import { chevron3d, internalCracks3d, laps3d, pipe3d, smallFillets3d, surfaceCracking3d } from './solidForm';
import { alligatoring3d, edgeCracks3d, wavyEdges3d, zipperCracks3d } from './solidRoll';

export const BULK_BODIES: Record<BulkDefect, (p: number, o: SolidOptions) => Body> = {
  laps: laps3d, internal_cracks: internalCracks3d, small_fillets: smallFillets3d,
  wavy_edges: wavyEdges3d, zipper_cracks: zipperCracks3d, edge_cracks: edgeCracks3d, alligatoring: alligatoring3d,
  surface_cracking: surfaceCracking3d, pipe: pipe3d, chevron: chevron3d,
};
