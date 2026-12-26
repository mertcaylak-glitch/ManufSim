import type {
  ChartSpec,
  ComputeResult,
  InputField,
  ProcessModule,
  Step,
  Values,
  ViewProps,
  Warning,
} from '../../core/types';
import { scaleForce, scalePower, texNum, texQ, texScaled } from '../../core/format';
import { clamp, linspace } from '../../core/numeric';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { num, str } from '../../core/values';
import { W, abrasiveDrawing, type WheelCode } from './draw';
import { grindProbe, grindValues } from './scene';
import { tr } from '../../i18n';

/**
 * Abrasive Grinding & Wheel Marking System (Kalpakjian Ch. 9).
 */

type GrindMode =
  | 'surface_traverse'
  | 'surface_plunge'
  | 'blanchard'
  | 'cyl_external'
  | 'cyl_internal'
  | 'centerless'
  | 'creep_feed'
  | 'wheel_code';

const isWheelCode = (v: Values) => str(v, 'mode') === 'wheel_code';
const isGrind = (v: Values) => !isWheelCode(v);
const hasWorkD = (v: Values) => ['cyl_external', 'cyl_internal', 'centerless'].includes(str(v, 'mode'));

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Grinding operation / tool',
    group: 'Process Selection',
    kind: 'select',
    default: 'surface_traverse',
    options: [
      { value: 'surface_traverse', label: 'Surface Grinding — horizontal spindle, traverse' },
      { value: 'surface_plunge', label: 'Surface Grinding — horizontal spindle, plunge groove' },
      { value: 'blanchard', label: 'Vertical-Spindle Rotary-Table Grinding (Blanchard)' },
      { value: 'cyl_external', label: 'External Cylindrical Grinding (between centers)' },
      { value: 'cyl_internal', label: 'Internal Cylindrical Grinding (bore grinding)' },
      { value: 'centerless', label: 'Centerless Grinding (grinding + regulating wheel)' },
      { value: 'creep_feed', label: 'Creep-Feed Grinding (deep single-pass slot)' },
      { value: 'wheel_code', label: 'Grinding Wheel Marking System Decoder' },
    ],
  },
  { key: 'Dwheel', label: 'Grinding wheel diameter', symbol: 'D', unit: 'mm', group: 'Grinding Parameters', kind: 'number', min: 10, max: 1000, default: 200, showIf: isGrind },
  { key: 'Dwork', label: 'Workpiece diameter', symbol: 'D_w', unit: 'mm', group: 'Grinding Parameters', kind: 'number', min: 5, max: 1000, default: 80, showIf: (v) => hasWorkD(v) && str(v, 'mode') !== 'cyl_internal' },
  { key: 'Dbore', label: 'Bore diameter', symbol: 'D_w', unit: 'mm', group: 'Grinding Parameters', kind: 'number', min: 5, max: 1000, default: 280, help: 'The wheel must fit into the bore: D ≈ 0.6–0.8 D_w.', showIf: (v) => str(v, 'mode') === 'cyl_internal' },
  { key: 'dGrind', label: 'Wheel depth of cut', symbol: 'd', unit: 'mm', group: 'Grinding Parameters', kind: 'number', min: 0.002, max: 15, default: 0.03, help: 'Conventional grinding ≈ 0.01–0.05 mm; creep-feed ≈ 1–10 mm.', showIf: isGrind },
  { key: 'wGrind', label: 'Grinding width', symbol: 'w', unit: 'mm', group: 'Grinding Parameters', kind: 'number', min: 1, max: 500, default: 25, showIf: isGrind },
  { key: 'vWork', label: 'Work / table speed', symbol: 'v', unit: 'm/min', group: 'Grinding Parameters', kind: 'number', min: 0.05, max: 100, default: 15, help: 'Creep-feed uses very slow table speeds (≈ 0.05–1 m/min).', showIf: isGrind },
  { key: 'Nwheel', label: 'Wheel rotational speed', symbol: 'N', unit: 'rpm', group: 'Grinding Parameters', kind: 'number', min: 100, max: 30000, default: 3000, showIf: isGrind },
  { key: 'Cgrain', label: 'Active abrasive grains per unit area', symbol: 'C', unit: 'mm⁻²', group: 'Grinding Parameters', kind: 'number', min: 0.1, max: 50, default: 3, showIf: isGrind },
  { key: 'rChip', label: 'Chip width-to-thickness ratio', symbol: 'r', group: 'Grinding Parameters', kind: 'number', min: 5, max: 30, default: 15, showIf: isGrind },
  { key: 'uGrind', label: 'Specific grinding energy', symbol: 'u', unit: 'W·s/mm³', group: 'Grinding Parameters', kind: 'number', min: 5, max: 150, default: 40, showIf: isGrind },
  // Wheel marking decoder inputs
  {
    key: 'wheelClass',
    label: 'Wheel abrasive class',
    group: 'Wheel Marking Code',
    kind: 'select',
    default: 'conv',
    showIf: isWheelCode,
    options: [
      { value: 'conv', label: 'Conventional (Al₂O₃ / SiC)' },
      { value: 'super', label: 'Superabrasive (Diamond / cBN)' },
    ],
  },
  {
    key: 'abrasive',
    label: 'Abrasive grain type',
    group: 'Wheel Marking Code',
    kind: 'select',
    default: 'A',
    showIf: isWheelCode,
    options: [
      { value: 'A', label: 'A — Aluminum Oxide (Al₂O₃, ~2100 HK — steels)' },
      { value: 'C', label: 'C — Silicon Carbide (SiC, ~2500 HK — cast iron, ceramics)' },
      { value: 'D', label: 'D — Diamond (~7000–8000 HK — carbides, glass, ceramics)' },
      { value: 'B', label: 'B — Cubic Boron Nitride (cBN, ~4500 HK — hardened steels)' },
    ],
  },
  { key: 'grit', label: 'Grain (grit) size number', symbol: 'G', group: 'Wheel Marking Code', kind: 'number', min: 8, max: 1200, step: 1, default: 46, help: 'Coarse: 8–24 · Medium: 30–60 · Fine: 70–180 · Very fine: 220–600.', showIf: isWheelCode },
  {
    key: 'grade',
    label: 'Wheel grade (bond strength)',
    group: 'Wheel Marking Code',
    kind: 'select',
    default: 'J',
    showIf: isWheelCode,
    options: [
      { value: 'E', label: 'E — Very soft (hard workpieces, self-sharpening)' },
      { value: 'J', label: 'J — Medium (general-purpose grinding)' },
      { value: 'N', label: 'N — Medium-hard' },
      { value: 'T', label: 'T — Hard (soft workpieces, long wheel life)' },
    ],
  },
  { key: 'structure', label: 'Structure number (grain spacing)', symbol: 'S', group: 'Wheel Marking Code', kind: 'number', min: 1, max: 16, step: 1, default: 8, help: '1 (dense) → 16 (open/porous for cooler cutting & chip clearance).', showIf: isWheelCode },
  {
    key: 'bond',
    label: 'Bonding material',
    group: 'Wheel Marking Code',
    kind: 'select',
    default: 'V',
    showIf: isWheelCode,
    options: [
      { value: 'V', label: 'V — Vitrified (rigid, porous, high speed, water/oil safe)' },
      { value: 'B', label: 'B — Resinoid (organic resin, shock resistant, cut-off)' },
      { value: 'R', label: 'R — Rubber (flexible, regulating & cut-off wheels)' },
      { value: 'M', label: 'M — Metal (high thermal conductivity, superabrasive wheels)' },
      { value: 'E', label: 'E — Shellac (fine finish on rolls & camshafts)' },
    ],
  },
];

function compute(v: Values): ComputeResult {
  const mode = str(v, 'mode') as GrindMode;
  const steps: Step[] = [];
  const warnings: Warning[] = [];

  if (mode === 'wheel_code') {
    const abr = str(v, 'abrasive');
    const grit = Math.round(num(v, 'grit'));
    const grade = str(v, 'grade');
    const struct = Math.round(num(v, 'structure'));
    const bond = str(v, 'bond');
    const isSuper = abr === 'D' || abr === 'B' || str(v, 'wheelClass') === 'super';
    const conc = clamp(25 + struct * 6, 25, 125);
    const code = isSuper ? `${abr}${grit}-${grade}${conc}${bond}` : `${abr}${grit}-${grade}${struct}${bond}`;
    const knoop = abr === 'D' ? 7500 : abr === 'B' ? 4500 : abr === 'C' ? 2500 : 2100;
    const gritClass = grit <= 24 ? 'Coarse (high MRR)' : grit <= 60 ? 'Medium (general)' : grit <= 180 ? 'Fine (finish)' : 'Very fine (mirror)';
    const porosityPct = clamp(10 + struct * 3.2, 12, 62);

    steps.push({
      title: `1. Standard Wheel Designation: ${code}`,
      tex: `\\text{Code: } \\text{${code}} \\quad \\bigl(\\text{Abrasive } ${abr}, \\; \\text{Grit } ${grit}, \\; \\text{Grade } ${grade}, \\; \\text{${isSuper ? 'Conc. ' + conc : 'Struct. ' + struct}}, \\; \\text{Bond } ${bond}\\bigr)`,
      note: isSuper ? 'Superabrasive marking: concentration 100 ≈ 25% abrasive by volume.' : 'Conventional marking: Al₂O₃ / SiC.',
    });
    steps.push({
      title: '2. Selection rules (workpiece hardness vs. wheel grade)',
      tex: `\\text{Knoop hardness } \\approx ${texNum(knoop)}\\,\\text{HK}, \\qquad \\text{Grit class: } \\text{${gritClass}}, \\qquad \\text{Porosity } \\approx ${texQ(porosityPct, '\\%')}`,
      note: 'Hard workpiece → softer wheel grade (grains dull fast and must fracture/release to expose sharp edges). Soft workpiece → harder grade.',
    });

    return {
      ok: true,
      outputs: [
        { key: 'hk', label: 'Abrasive Knoop hardness', symbol: '\\text{HK}', value: knoop, unit: 'HK', primary: true },
        { key: 'grit', label: 'Grit mesh number', symbol: 'G', value: grit, unit: '', primary: true },
        { key: 'por', label: 'Estimated open porosity', symbol: '\\phi', value: porosityPct, unit: '%', primary: true },
      ],
      steps,
      warnings: [{ level: 'info', message: `Wheel designation ${code} decoded.` }],
    };
  }

  const D = num(v, 'Dwheel');
  const Dw = num(v, mode === 'cyl_internal' ? 'Dbore' : 'Dwork');
  const d = num(v, 'dGrind');
  const w = num(v, 'wGrind');
  const vw_mmin = num(v, 'vWork');
  const N = num(v, 'Nwheel');
  const C = num(v, 'Cgrain');
  const r = num(v, 'rChip');
  const u = num(v, 'uGrind');

  if (mode === 'cyl_internal' && !(Dw > D)) {
    return {
      ok: false,
      outputs: [],
      steps: [],
      warnings: [{ level: 'error', message: `Internal grinding: the wheel (D = ${num(v, 'Dwheel')} mm) must be smaller than the bore (D_w = ${Dw} mm). Bore-grinding wheels are typically 0.6–0.8 D_w.` }],
    };
  }

  const De =
    mode === 'cyl_external' || mode === 'centerless'
      ? (D * Dw) / (D + Dw)
      : mode === 'cyl_internal'
        ? (D * Dw) / (Dw - D)
        : D;

  const V_ms = (Math.PI * (D / 1000) * N) / 60;
  const V_mmmin = Math.PI * D * N;
  const vw_mmmin = vw_mmin * 1000;
  const lContact = Math.sqrt(De * d);
  const tChip = Math.sqrt(((4 * vw_mmmin) / (V_mmmin * C * r)) * Math.sqrt(d / De));
  const MRR_mm3s = (d * w * vw_mmmin) / 60;
  const P = u * MRR_mm3s;
  const Fc = P / V_ms;
  const Pscaled = scalePower(P);
  const Fscaled = scaleForce(Fc);

  const deNote =
    mode === 'cyl_external' || mode === 'centerless'
      ? `D_e = \\frac{D D_w}{D + D_w} = ${texQ(De, 'mm')}`
      : mode === 'cyl_internal'
        ? `D_e = \\frac{D D_w}{D_w - D} = ${texQ(De, 'mm')}`
        : `D_e = D = ${texQ(De, 'mm')}`;

  steps.push({
    title: '1. Wheel speed, equivalent diameter, contact length & chip thickness',
    tex:
      `V = \\frac{\\pi D N}{60} = ${texQ(V_ms, 'm/s')}, \\qquad ${deNote}, \\qquad l = \\sqrt{D_e d} = ${texQ(lContact, 'mm')}\\\\` +
      `t = \\sqrt{\\frac{4 v}{V C r}\\sqrt{\\frac{d}{D_e}}} = ${texQ(tChip * 1000, '\\mu m')}`,
  });
  steps.push({
    title: '2. Material removal rate, grinding power & tangential force',
    tex:
      `\\text{MRR} = d w v = ${texQ(MRR_mm3s, 'mm^3/s')}, \\qquad ` +
      `P = u\\,\\text{MRR} = ${texScaled(Pscaled)}, \\qquad F_c = \\frac{P}{V} = ${texScaled(Fscaled)}`,
  });

  if (mode === 'creep_feed' && vw_mmin > 2) {
    warnings.push({ level: 'warn', message: 'Creep-feed grinding typically runs at slow table speeds (0.05–1 m/min) to avoid thermal burn with deep cuts.' });
  }

  return {
    ok: true,
    outputs: [
      { key: 'V', label: 'Wheel surface speed', symbol: 'V', value: V_ms, unit: 'm/s', primary: true },
      { key: 'lc', label: 'Contact arc length', symbol: 'l_c', value: lContact, unit: 'mm' },
      { key: 't', label: 'Undeformed chip thickness', symbol: 't', value: tChip * 1000, unit: 'μm', primary: true },
      { key: 'MRR', label: 'Grinding MRR', symbol: '\\text{MRR}', value: MRR_mm3s, unit: 'mm³/s', primary: true },
      { key: 'P', label: 'Grinding power', symbol: 'P', value: Pscaled.value, unit: Pscaled.unit, primary: true },
      { key: 'Fc', label: 'Tangential grinding force', symbol: 'F_c', value: Fscaled.value, unit: Fscaled.unit },
    ],
    steps,
    warnings,
  };
}

function charts(v: Values): ChartSpec[] {
  const mode = str(v, 'mode') as GrindMode;
  if (mode === 'wheel_code') return [];
  const ds = linspace(0.005, mode === 'creep_feed' ? 5 : 0.1, 45);
  const w = num(v, 'wGrind');
  const vw = num(v, 'vWork') * 1000;
  const u = num(v, 'uGrind');
  return [
    {
      id: 'grind-power',
      title: 'Grinding Power P vs. Wheel Depth of Cut d',
      xLabel: 'Depth of cut d (mm)',
      yLabel: 'Grinding power P (kW)',
      series: [{ label: 'P(d)', points: ds.map((d) => [d, (u * (d * w * vw)) / 60 / 1000]) }],
      marker: [num(v, 'dGrind'), (u * (num(v, 'dGrind') * w * vw)) / 60 / 1000],
    },
  ];
}

/** Grinding views drawn from the solved values; the wheel-marking view explains the code field by field. */
function AbrasiveView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) {
    return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  }
  const g = grindValues(values);
  const struct = Math.round(num(values, 'structure'));
  const abr = str(values, 'abrasive');
  const code: WheelCode = {
    abr,
    grit: Math.round(num(values, 'grit')),
    grade: str(values, 'grade'),
    struct,
    bond: str(values, 'bond'),
    sup: abr === 'D' || abr === 'B' || str(values, 'wheelClass') === 'super',
    conc: clamp(25 + struct * 6, 25, 125),
    por: clamp(10 + struct * 3.2, 12, 62),
  };
  const d = abrasiveDrawing(g, code, progress);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={material.palette} shapes={d.shapes} label={`${g.mode.replace(/_/g, ' ')} of ${material.name}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      {d.hud.length > 0 && <Hud items={[['Material', material.name], ...d.hud]} />}
    </div>
  );
}

export const abrasiveModule: ProcessModule = {
  id: 'abrasive',
  name: 'Grinding & Wheel Designation (Surface, Cylindrical, Centerless, Creep-Feed)',
  category: 'abrasive',
  chapter: 'Abrasive Processes',
  summary:
    'Surface traverse/plunge, Blanchard rotary-table, external/internal cylindrical (equivalent diameter D_e), ' +
    'centerless and creep-feed grinding (chip thickness, MRR, specific grinding energy, power), plus the conventional & superabrasive wheel marking decoder.',
  inputs,
  materialProps: [],
  defaultMaterial: 'steel4135',
  compute,
  duration: () => 8,
  charts,
  frame: (v, _m, progress) => grindProbe(v, progress),
  practice: (op) => (op === 'wheel_code' ? false : {}),
  View: AbrasiveView,
};
