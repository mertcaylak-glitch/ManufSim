import type {
  ChartSpec,
  ComputeResult,
  InputField,
  ProcessModule,
  Step,
  Values,
  ViewProps,
} from '../../core/types';
import { texNum, texQ } from '../../core/format';
import { linspace } from '../../core/numeric';
import { num} from '../../core/values';
import { ALL_MATERIAL_GROUPS} from '../../materials/materials';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { W, additiveDrawing } from './draw';
import { amProbe, amValues } from './scene';
import { tr } from '../../i18n';

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Additive process',
    group: 'Process Selection',
    kind: 'select',
    default: 'fff',
    options: [
      { value: 'fff', label: 'Fused Filament Fabrication — FFF / FDM (polymer extrusion gantry)' },
      { value: 'lpbf', label: 'Laser Powder Bed Fusion — LPBF (SLM / SLS)' },
    ],
  },
  { key: 'Vpart', label: 'Part solid volume', symbol: 'V_{\\text{part}}', unit: 'cm³', group: 'Build Parameters', kind: 'number', min: 0.5, max: 50000, default: 45 },
  { key: 'Hpart', label: 'Part build height (Z)', symbol: 'H', unit: 'mm', group: 'Build Parameters', kind: 'number', min: 1, max: 1000, default: 60 },
  { key: 'dz', label: 'Layer slice thickness', symbol: '\\Delta z', unit: 'mm', group: 'Build Parameters', kind: 'number', min: 0.01, max: 2, default: 0.2 },
  { key: 'hHatch', label: 'Hatch spacing / road width', symbol: 'h', unit: 'mm', group: 'Build Parameters', kind: 'number', min: 0.02, max: 5, default: 0.4 },
  {
    key: 'tLayer',
    label: 'Time per layer change / recoat',
    symbol: 't_{\\text{layer}}',
    unit: 's',
    group: 'Build Parameters',
    kind: 'number',
    min: 0,
    max: 120,
    default: 2,
    help: 'FFF ≈ 0.5–2 s (Z move), powder bed ≈ 5–15 s (recoating).',
  },
  { key: 'vScan', label: 'Printhead / laser scan speed', symbol: 'v_s', unit: 'mm/s', group: 'Build Parameters', kind: 'number', min: 1, max: 5000, default: 80 },
];

function compute(v: Values): ComputeResult {
  const V_mm3 = num(v, 'Vpart') * 1000;
  const H = num(v, 'Hpart');
  const dz = num(v, 'dz');
  const h = num(v, 'hHatch');
  const vs = num(v, 'vScan');
  const tLayer = num(v, 'tLayer');

  const nLayers = Math.ceil(H / dz);
  const buildRate_mm3s = vs * h * dz;
  const tScan_s = V_mm3 / buildRate_mm3s;
  const tRecoat_s = nLayers * tLayer;
  const tTotal_min = (tScan_s + tRecoat_s) / 60;

  const steps: Step[] = [
    {
      title: '1. Layer slicing & volumetric deposition / scan rate',
      tex:
        `N_{\\text{layers}} = \\left\\lceil\\frac{H}{\\Delta z}\\right\\rceil = \\left\\lceil\\frac{${texNum(H)}}{${texNum(dz)}}\\right\\rceil = ${texNum(nLayers)}\\\\` +
        `\\dot{V} = v_s h \\Delta z = ${texNum(vs)}\\times ${texNum(h)}\\times ${texNum(dz)} = ${texQ(buildRate_mm3s, 'mm^3/s')} = ${texQ(buildRate_mm3s * 3.6, 'cm^3/h')}`,
    },
    {
      title: '2. Total build time (scanning/deposition + interlayer recoating)',
      tex: `t_{\\text{build}} = \\frac{V_{\\text{part}}}{\\dot{V}} + N_{\\text{layers}}\\,t_{\\text{layer}} = \\frac{${texNum(V_mm3)}}{${texNum(buildRate_mm3s)}} + ${texNum(nLayers)}\\times ${texNum(tLayer)} = ${texQ(tTotal_min, 'min')}`,
    },
  ];

  return {
    ok: true,
    outputs: [
      { key: 'N', label: 'Number of layers', symbol: 'N_L', value: nLayers, unit: '', primary: true },
      { key: 'Vdot', label: 'Volumetric build rate', symbol: '\\dot{V}', value: buildRate_mm3s * 3.6, unit: 'cm³/h', primary: true },
      { key: 't', label: 'Estimated total print time', symbol: 't_{\\text{build}}', value: tTotal_min, unit: 'min', primary: true },
    ],
    steps,
    warnings: [{ level: 'info', message: 'Textbook layer-slicing build-time estimate (Groover / Kalpakjian Ch. 13).' }],
  };
}

function charts(v: Values): ChartSpec[] {
  const V_mm3 = num(v, 'Vpart') * 1000;
  const H = num(v, 'Hpart');
  const h = num(v, 'hHatch');
  const vs = num(v, 'vScan');
  const tLayer = num(v, 'tLayer');
  const dzs = linspace(0.05, 0.5, 45);
  return [
    {
      id: 'am-time',
      title: 'Additive Build Time vs. Layer Thickness Δz',
      xLabel: 'Layer thickness Δz (mm)',
      yLabel: 'Build time (min)',
      series: [{ label: 't_build(Δz)', points: dzs.map((dz) => [dz, (V_mm3 / (vs * h * dz) + Math.ceil(H / dz) * tLayer) / 60]) }],
    },
  ];
}

/** Hot end / build chamber drawn from the slicing inputs; two layers at mid-height in real time proportions. */
function AdditiveView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  const g = amValues(values);
  const d = additiveDrawing(g, !material.polymer && !/Composites|Thermoplastics|Thermosets/.test(material.group), progress);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={material.palette} shapes={d.shapes} label={`${g.mode.toUpperCase()} build of ${material.name}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={[['Material', material.name], ...d.hud]} />
    </div>
  );
}

export const additiveModule: ProcessModule = {
  id: 'additive',
  name: 'Additive Manufacturing (FFF / FDM & LPBF)',
  category: 'additive',
  chapter: 'Additive Manufacturing',
  summary:
    'Layer-by-layer manufacturing: Fused Filament Fabrication (FFF/FDM) and Laser Powder Bed Fusion (LPBF / SLM / SLS) with ' +
    'layer slicing, volumetric build rate, recoating / Z-step overhead and build-time estimation.',
  inputs,
  materialProps: [],
  allowedMaterialGroups: ALL_MATERIAL_GROUPS,
  defaultMaterial: 'pp',
  compute,
  duration: () => 8,
  charts,
  frame: (v, _m, progress) => amProbe(v, progress),
  View: AdditiveView,
};
