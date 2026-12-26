import type { MetalPalette } from '../../materials/materials';
import { ALL_MATERIAL_GROUPS, getMaterial } from '../../materials/materials';
import type { ProcessModule, ViewProps } from '../../core/types';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { tr } from '../../i18n';
import { W, additiveDrawing } from './draw';
import { charts, compute, inputs, modeOf, type AmMode } from './model';

const PAPER: MetalPalette = { base: '#e6d3b1', highlight: '#f6ead2', shadow: '#8d7447', machined: '#efe0c4', chip: '#cdb486' };
const CURED: MetalPalette = { base: '#d9b25f', highlight: '#f2dca6', shadow: '#7d5c1f', machined: '#e6c57d', chip: '#c99a3d' };

/** Usual material of each process (the calculation does not need its strength, so there is nothing to choose). */
const STOCK: Record<Exclude<AmMode, 'fff'>, { name: string; pal: MetalPalette }> = {
  sla: { name: 'Photopolymer resin', pal: CURED },
  dlp: { name: 'Photopolymer resin', pal: CURED },
  mjet: { name: 'Photopolymer, wax-like support', pal: CURED },
  sls: { name: 'Polyamide powder', pal: getMaterial('pa66').palette },
  lpbf: { name: 'Ti-6Al-4V powder', pal: getMaterial('ti6al4v').palette },
  ebm: { name: 'Ti-6Al-4V powder', pal: getMaterial('ti6al4v').palette },
  binder: { name: 'Stainless steel powder', pal: getMaterial('ss304').palette },
  ded: { name: 'Ti-6Al-4V powder', pal: getMaterial('ti6al4v').palette },
  lom: { name: 'Paper with adhesive', pal: PAPER },
};

/** Two layers at mid-height of the build, drawn from the solved values. */
function AdditiveView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  const mode = modeOf(values);
  const stock = mode === 'fff' ? { name: material.name, pal: material.palette } : STOCK[mode];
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
};
