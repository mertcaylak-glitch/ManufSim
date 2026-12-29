import { ALL_MATERIAL_GROUPS } from '../../materials/materials';
import type { ProcessModule, ViewProps } from '../../core/types';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { tr } from '../../i18n';
import { W, additiveDrawing } from './draw';
import { charts, compute, inputs, modeOf } from './model';
import { additiveSolid } from './solid';
import { STOCK } from './stock';

/** Two layers at mid-height of the build, drawn from the solved values. */
function AdditiveView({ values, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  const mode = modeOf(values);
  const stock = STOCK[mode];
  const d = additiveDrawing(values, progress);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={stock.pal} shapes={d.shapes} label={`${mode.toUpperCase()} build of ${stock.name}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={[['Material', stock.name], ...d.hud]} />
    </div>
  );
}

export const additiveModule: ProcessModule = {
  id: 'additive',
  name: 'Additive Manufacturing',
  category: 'additive',
  chapter: 'Additive Manufacturing',
  summary:
    'Layer-by-layer manufacturing: number of layers, build rate and build time of ten processes for the same part, with the ' +
    'cure depth of photopolymers, the energy density of powder beds, the shrinkage of binder-jetted parts and the mass balance of blown powder.',
  inputs,
  materialProps: [],
  allowedMaterialGroups: ALL_MATERIAL_GROUPS,
  defaultMaterial: 'pp',
  compute,
  duration: () => 8,
  charts,
  frame: (v, _m, progress) => additiveDrawing(v, progress).probe ?? {},
  practice: (op) => (op === 'lom' ? { ask: ['use', 'N'] } : op === 'ded' ? { keep: ['rhoP'] } : {}),
  View: AdditiveView,
  solid: additiveSolid,
};
