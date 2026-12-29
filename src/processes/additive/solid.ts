/** 3D scenes of the additive processes: the frames of the drawings with their depth. */
import { clamp } from '../../core/numeric';
import type { SolidOptions, SolidScene } from '../../core/solid3d';
import type { Values } from '../../core/types';
import type { Material } from '../../materials/materials';
import { additiveDrawing } from './draw';
import { solve, type DedValues, type DlpValues, type JetValues, type LomValues, type SlaValues } from './model';
import { bedBody } from './solidBed';
import { dedBody, fffBody, jetBody } from './solidHead';
import { lomBody } from './solidLom';
import type { Body } from './solidParts';
import { dlpBody, slaBody } from './solidVat';
import { stockOf } from './stock';

export function additiveSolid(v: Values, _m: Material, progress: number, o: SolidOptions): SolidScene {
  const p = clamp(progress, 0, 1);
  const g = solve(v);
  const flat = additiveDrawing(v, p);
  const { name, ...body } = ((): Body => {
    switch (g.mode) {
      case 'sla': return slaBody(g as SlaValues, p, o);
      case 'dlp': return dlpBody(g as DlpValues, p, o);
      case 'mjet': return jetBody(g as JetValues, p, o);
      case 'ded': return dedBody(g as DedValues, p, o);
      case 'lom': return lomBody(g as LomValues, p, o);
      case 'fff': return fffBody(g, p, o);
      default: return bedBody(g, p, o);
    }
  })();
  return { ...body, stock: stockOf(g.mode), hud: flat.hud ?? [], stages: flat.stages, view: `${o.cutaway && !body.uncut ? '3D cutaway' : '3D view'}, ${name}`, scale: body.scale ?? flat.scale };
}
