/** Two galleries: the defects of casting and of bulk forming, each beside the sound practice. */
import { SceneView } from '../../components/svg/SceneView';
import { clamp } from '../../core/numeric';
import { galleryScene, type Body } from '../../core/pieces3d';
import type { Scene } from '../../core/shapes';
import type { SolidOptions } from '../../core/solid3d';
import type { ProcessModule, Values } from '../../core/types';
import { str } from '../../core/values';
import { BULK_DEFECTS, type BulkDefect } from './bulk';
import { CAST_DEFECTS, type CastDefect } from './cast';
import { CH, VH, VW } from './parts';
import { BULK_BODIES } from './solidBulk';
import { CAST_BODIES } from './solidCast';

interface Info {
  label: string;
  /** What happens, and what prevents it. */
  forms: string;
  avoid: string;
  /** Where the app says more about it. */
  ref?: string;
}

const CAST: Record<CastDefect, Info> = {
  sand_blow: { label: 'Sand blow (large gas cavity)', forms: 'Mould gases that cannot leave through the sand are released into the melt during pouring and form a balloon-shaped cavity, usually at or below the top surface.', avoid: 'Permeable sand, vent holes, less moisture and binder in the sand and core.' },
  pin_holes: { label: 'Pin holes (many small gas pores)', forms: 'Gas dissolved in the melt comes out of solution while the metal freezes: many small cavities at or slightly below the surface.', avoid: 'Degassing and fluxing, no overheating of the melt, dry moulds.' },
  shrinkage: { label: 'Shrinkage cavity', forms: 'The metal shrinks while it freezes. The region that freezes last has no liquid left to feed it: a depression in the surface or an internal void.', avoid: 'A riser that freezes after the casting (larger V/A), chills at thick sections, directional solidification.', ref: 'Riser design: see the Metal Casting module.' },
  cold_shut: { label: 'Cold shut (fronts do not fuse)', forms: 'Two portions of metal flow together, but their surfaces are already frozen, so they do not fuse.', avoid: 'Higher pouring temperature and fluidity, faster filling, gates that shorten the flow paths.' },
  cold_shot: { label: 'Cold shots (entrapped globules)', forms: 'The metal splatters during pouring. The drops freeze as globules and are entrapped in the casting.', avoid: 'Pouring procedure and gating without splatter: tapered sprue, sprue well, low gate velocity.' },
  misrun: { label: 'Misrun (cavity not filled)', forms: 'The metal solidifies before it has completely filled the cavity, mostly in thin sections.', avoid: 'More superheat, faster pouring, higher fluidity, thicker sections.' },
  penetration: { label: 'Penetration (metal in the sand)', forms: 'Very fluid metal penetrates into the sand mould or core: the surface becomes a mixture of sand grains and metal.', avoid: 'Harder packing, finer sand, a mould wash, less superheat.' },
  mold_shift: { label: 'Mould shift (step at the parting line)', forms: 'Cope and drag are displaced sidewise relative to each other: the casting has a step at the parting line.', avoid: 'Guide pins on the flasks, clamps or weights on the cope.' },
};

const BULK: Record<BulkDefect, Info> = {
  laps: { label: 'Forging: laps by web buckling', forms: 'There is not enough material in the web of the blocked forging. The web buckles while the dies close and its waves are pressed into laps.', avoid: 'More volume (a thicker web) in the blocked forging.' },
  internal_cracks: { label: 'Forging: internal cracks (web too thick)', forms: 'The web is too thick: the ribs are full early and the excess metal flows past them into the flash. Cracks develop in the ribs and run through them.', avoid: 'A thinner web in the blocked forging and larger fillets.' },
  small_fillets: { label: 'Forging: effect of the fillet radius', forms: 'The metal does not follow a small radius. It leaves a void behind the corner, folds back on itself and forms a cold shut.', avoid: 'Large fillet radii: the metal follows the smooth curve and fills the cavity.' },
  wavy_edges: { label: 'Rolling: wavy edges', forms: 'The roll force bends the rolls. The edges are rolled thinner than the centre and elongate more; the centre holds them back, so the edges buckle.', avoid: 'Cambered rolls, backup rolls, a smaller roll force.' },
  zipper_cracks: { label: 'Rolling: zipper cracks in the centre', forms: 'With bent rolls the longer edges pull the centre. If the material has poor ductility at the rolling temperature, it cracks along the centre line.', avoid: 'Roll camber and enough ductility: higher rolling temperature or annealing between the passes.' },
  edge_cracks: { label: 'Rolling: edge cracks', forms: 'The edges are in tension and the material has poor ductility at the rolling temperature: they tear.', avoid: 'Correct camber, edge rolls or trimming, higher ductility.' },
  alligatoring: { label: 'Rolling: alligatoring (split end)', forms: 'The deformation is not uniform through the thickness and the centre of the slab is weak: the end splits along the middle plane.', avoid: 'Sound ingots and a larger reduction per pass, so that the deformation reaches the centre.' },
  surface_cracking: { label: 'Extrusion: surface cracking', forms: 'High surface temperatures cause cracking and tearing. The cracks run along the grain boundaries (hot shortness).', avoid: 'Lower billet temperature and lower extrusion speed.' },
  pipe: { label: 'Extrusion: pipe (tailpipe, fishtailing)', forms: 'The metal-flow pattern draws surface oxides and impurities toward the centre of the billet, into the last part of the product.', avoid: 'A more uniform flow pattern: less friction, uniform temperature. The last part of the billet is not extruded.' },
  chevron: { label: 'Extrusion: chevron cracking (centre burst)', forms: 'With a large die angle and a small reduction only the outer layers yield. The rigid centre is in tension and breaks into arrowhead cracks.', avoid: 'A smaller die angle, a larger reduction and clean material.', ref: 'The Extrusion module warns about the risk.' },
};

function gallery<K extends string>(o: { id: string; name: string; category: ProcessModule['category']; chapter: string; summary: string; label: string; material: string; info: Record<K, Info>; scenes: Record<K, (p: number) => Scene>; bodies: Record<K, (p: number, o: SolidOptions) => Body>; extra?: string; height?: number }): ProcessModule {
  const modes = Object.keys(o.info) as K[];
  const read = (v: Values): K => {
    const m = str(v, 'op') as K;
    return modes.includes(m) ? m : modes[0];
  };
  return {
    id: o.id,
    name: o.name,
    category: o.category,
    chapter: o.chapter,
    summary: o.summary,
    inputs: [{ key: 'op', label: o.label, group: 'Defect', kind: 'select', default: modes[0], options: modes.map((m) => ({ value: m, label: o.info[m].label })) }],
    materialProps: [],
    defaultMaterial: o.material,
    compute: (v) => {
      const i = o.info[read(v)];
      return {
        ok: true,
        outputs: [],
        steps: [{ title: '1. How it forms', tex: '', note: i.forms }, { title: '2. How it is avoided', tex: '', note: i.avoid }],
        warnings: [...(i.ref ? [{ level: 'info' as const, message: i.ref }] : []), ...(o.extra ? [{ level: 'info' as const, message: o.extra }] : []), { level: 'info', message: 'Animation only: left with the defect, right the same process without it. The defects are enlarged.' }],
      };
    },
    solid: (v, _m, progress, q) => { const p = clamp(progress, 0, 1); return galleryScene(o.scenes[read(v)](p), o.bodies[read(v)](p, q), q); },
    frame: (v, _m, progress) => o.scenes[read(v)](progress).probe ?? {},
    warm: (v, _m, progress) => void o.scenes[read(v)](progress),
    View: ({ values, material, progress }) => <SceneView scene={o.scenes[read(values)](progress)} W={VW} H={o.height ?? VH} pal={material.palette} label={o.info[read(values)].label} progress={progress} />,
  };
}

export const castDefectsModule = gallery({
  id: 'castdefects',
  name: 'Casting Defects (animation)',
  category: 'casting',
  chapter: 'Casting & Solidification',
  summary: 'Sand blow, pin holes, shrinkage cavity, cold shut, cold shots, misrun, penetration and mould shift, each beside a sound casting: how the defect forms and how it is avoided.',
  label: 'Defect',
  material: 'al6061o',
  info: CAST,
  scenes: CAST_DEFECTS,
  bodies: CAST_BODIES,
  height: CH,
  extra: 'Classes of casting defects: metallic projections, cavities, discontinuities, defective surfaces, incomplete castings, incorrect dimensions, inclusions.',
});

export const bulkDefectsModule = gallery({
  id: 'bulkdefects',
  name: 'Forging, Rolling & Extrusion Defects (animation)',
  category: 'bulk',
  chapter: 'Bulk Deformation',
  summary: 'Laps, internal cracks and small fillets in forging; wavy edges, zipper and edge cracks and alligatoring in rolling; surface cracking, pipe and chevron cracking in extrusion.',
  label: 'Defect',
  material: 'steel1045',
  info: BULK,
  scenes: BULK_DEFECTS,
  bodies: BULK_BODIES,
  height: CH,
});
