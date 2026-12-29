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
import { linspace } from '../../core/numeric';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { num, str } from '../../core/values';
import { W, abrasiveDrawing, codeText, type WheelCode } from './draw';
import { grindProbe, grindValues } from './scene';
import { abrasiveSolid } from './solid';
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
/** The periphery of the wheel cuts along an arc; a cup wheel stands flat on the work. */
const hasArc = (v: Values) => isGrind(v) && str(v, 'mode') !== 'blanchard';
/** Diamond and cBN: the marking gives the concentration in place of the structure. */
const isSuper = (v: Values) => ['D', 'B'].includes(str(v, 'abrasive'));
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
  { key: 'Cgrain', label: 'Active abrasive grains per unit area', symbol: 'C', unit: 'mm⁻²', group: 'Grinding Parameters', kind: 'number', min: 0.1, max: 50, default: 3, showIf: hasArc },
  { key: 'rChip', label: 'Chip width-to-thickness ratio', symbol: 'r', group: 'Grinding Parameters', kind: 'number', min: 5, max: 30, default: 15, showIf: hasArc },
  { key: 'uGrind', label: 'Specific grinding energy', symbol: 'u', unit: 'W·s/mm³', group: 'Grinding Parameters', kind: 'number', min: 5, max: 150, default: 40, showIf: isGrind },
  // Wheel marking decoder inputs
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
  { key: 'structure', label: 'Structure number (grain spacing)', symbol: 'S', group: 'Wheel Marking Code', kind: 'number', min: 1, max: 16, step: 1, default: 8, help: '1 (dense) → 16 (open/porous for cooler cutting & chip clearance).', showIf: (v) => isWheelCode(v) && !isSuper(v) },
  { key: 'conc', label: 'Concentration', symbol: 'c', group: 'Wheel Marking Code', kind: 'number', min: 25, max: 200, step: 25, default: 100, help: '100 = 25 % diamond or cBN by volume.', showIf: (v) => isWheelCode(v) && isSuper(v) },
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

const ABRASIVE_NAME: Record<string, string> = { A: 'aluminum oxide', C: 'silicon carbide', D: 'diamond', B: 'cubic boron nitride' };
const GRADE_NAME: Record<string, string> = { E: 'very soft', J: 'medium', N: 'medium-hard', T: 'hard' };
const BOND_NAME: Record<string, string> = { V: 'vitrified bond', B: 'resinoid bond', R: 'rubber bond', M: 'metal bond', E: 'shellac bond' };

/** The fields of the marking and what follows from them: mean grain size (mm) and share of the grains (% by volume). */
function wheelCode(v: Values): WheelCode {
  const grit = Math.round(num(v, 'grit')), struct = Math.round(num(v, 'structure')), conc = Math.round(num(v, 'conc')), sup = isSuper(v);
  return { abr: str(v, 'abrasive'), grit, grade: str(v, 'grade'), struct, conc, sup, bond: str(v, 'bond'), dg: 15.2 / grit, Vg: sup ? conc / 4 : 2 * (32 - struct) };
}

function compute(v: Values): ComputeResult {
  const mode = str(v, 'mode') as GrindMode;
  const steps: Step[] = [];
  const warnings: Warning[] = [];

  if (mode === 'wheel_code') {
    const abr = str(v, 'abrasive');
    const w = wheelCode(v);
    const { grit, grade, bond } = w;
    const code = codeText(w);
    const knoop = abr === 'D' ? 7500 : abr === 'B' ? 4500 : abr === 'C' ? 2500 : 2100;
    const gritClass = grit <= 24 ? 'Coarse (high MRR)' : grit <= 60 ? 'Medium (general)' : grit <= 180 ? 'Fine (finish)' : 'Very fine (mirror)';
    const field = (mark: string | number, meaning: string) => `\\textbf{${mark}} \\quad \\text{${meaning}}`;

    steps.push({
      title: `1. Standard Wheel Designation: ${code}`,
      tex: [
        field(abr, ABRASIVE_NAME[abr]),
        field(grit, 'grain size (mesh number)'),
        field(grade, `grade: ${GRADE_NAME[grade]}`),
        w.sup ? field(w.conc, 'concentration') : field(w.struct, 'structure'),
        field(bond, BOND_NAME[bond]),
      ].join(' \\qquad '),
      note: 'Read from left to right.',
    });
    steps.push({
      title: '2. Size and share of the grains',
      tex:
        `d_g \\approx \\frac{15.2}{G} = \\frac{15.2}{${grit}} = ${texQ(w.dg, 'mm')}\\\\` +
        (w.sup ? `V_g = \\frac{c}{4} = \\frac{${w.conc}}{4} = ${texQ(w.Vg, '\\%')}` : `V_g \\approx 2(32 - S) = 2(32 - ${w.struct}) = ${texQ(w.Vg, '\\%')}`),
      note: w.sup
        ? 'Concentration 100 stands for 25 % abrasive by volume. The rest is bond and pores.'
        : 'One step of the structure number is 2 % of the volume; the tables of the makers differ by about 2 %. The rest is bond and pores.',
    });
    steps.push({
      title: '3. Selection rules (workpiece hardness vs. wheel grade)',
      tex: `\\text{Knoop hardness } \\approx ${texNum(knoop)}\\,\\text{HK} \\qquad \\text{Grit class: } \\text{${gritClass}}`,
      note: 'Hard workpiece → softer wheel grade (grains dull fast and must fracture/release to expose sharp edges). Soft workpiece → harder grade.',
    });
    if (w.sup && ['R', 'E'].includes(bond)) warnings.push({ level: 'warn', message: 'Diamond and cBN wheels are made with a resinoid, vitrified or metal bond.' });
    if (!w.sup && bond === 'M') warnings.push({ level: 'warn', message: 'A metal bond is used for diamond and cBN wheels.' });

    return {
      ok: true,
      outputs: [
        { key: 'hk', label: 'Abrasive Knoop hardness', symbol: '\\text{HK}', value: knoop, unit: 'HK', primary: true },
        { key: 'grit', label: 'Grit mesh number', symbol: 'G', value: grit, unit: '', primary: true },
        { key: 'dg', label: 'Mean grain size', symbol: 'd_g', value: w.dg, unit: 'mm', primary: true },
        { key: 'Vg', label: 'Grains by volume', symbol: 'V_g', value: w.Vg, unit: '%', primary: true },
      ],
      steps,
      warnings,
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

  const removal = {
    title: '2. Material removal rate, grinding power & tangential force',
    tex:
      `\\text{MRR} = d w v = ${texQ(MRR_mm3s, 'mm^3/s')}, \\qquad ` +
      `P = u\\,\\text{MRR} = ${texScaled(Pscaled)}, \\qquad F_c = \\frac{P}{V} = ${texScaled(Fscaled)}`,
  };
  const speed: ComputeResult['outputs'][number] = { key: 'V', label: 'Wheel surface speed', symbol: 'V', value: V_ms, unit: 'm/s', primary: true };
  const loads: ComputeResult['outputs'] = [
    { key: 'MRR', label: 'Grinding MRR', symbol: '\\text{MRR}', value: MRR_mm3s, unit: 'mm³/s', primary: true },
    { key: 'P', label: 'Grinding power', symbol: 'P', value: Pscaled.value, unit: Pscaled.unit, primary: true },
    { key: 'Fc', label: 'Tangential grinding force', symbol: 'F_c', value: Fscaled.value, unit: Fscaled.unit },
  ];

  if (mode === 'blanchard') {
    steps.push({
      title: '1. Wheel surface speed',
      tex: `V = \\frac{\\pi D N}{60} = ${texQ(V_ms, 'm/s')}`,
      note: 'The rim of the cup wheel stands flat on the parts. There is no contact arc, so the equivalent diameter, the contact length and the chip thickness of the other operations do not apply.',
    });
    return { ok: true, outputs: [speed, ...loads], steps: [...steps, removal], warnings };
  }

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
  steps.push(removal);

  if (mode === 'creep_feed' && vw_mmin > 2) {
    warnings.push({ level: 'warn', message: 'Creep-feed grinding typically runs at slow table speeds (0.05–1 m/min) to avoid thermal burn with deep cuts.' });
  }

  return {
    ok: true,
    outputs: [
      speed,
      { key: 'lc', label: 'Contact arc length', symbol: 'l_c', value: lContact, unit: 'mm' },
      { key: 't', label: 'Undeformed chip thickness', symbol: 't', value: tChip * 1000, unit: 'μm', primary: true },
      ...loads,
    ],
    steps,
    warnings,
  };
}

function charts(v: Values): ChartSpec[] {
  const mode = str(v, 'mode') as GrindMode;
  if (mode === 'wheel_code') return [];
  const ds = linspace(0.005, Math.max(mode === 'creep_feed' ? 5 : 0.1, 1.2 * num(v, 'dGrind')), 45);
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
  const d = abrasiveDrawing(g, wheelCode(values), progress);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={material.palette} shapes={d.shapes} label={g.mode.replace(/_/g, ' ')} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      {d.hud.length > 0 && <Hud items={d.hud} />}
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
  starts: {
    blanchard: { values: { Dwheel: 400, Nwheel: 1000, wGrind: 100, vWork: 20, dGrind: 0.02 } },
    cyl_internal: { values: { Dwheel: 40, Dbore: 60, Nwheel: 15000, dGrind: 0.01 } },
    creep_feed: { values: { dGrind: 2, vWork: 0.2 } },
  },
  compute,
  duration: () => 8,
  charts,
  frame: (v, _m, progress) => grindProbe(v, progress),
  solid: (v, _m, progress, opts) => abrasiveSolid(grindValues(v), wheelCode(v), progress, opts),
  hasSolid: (v) => str(v, 'mode') !== 'wheel_code',
  practice: (op) => (op === 'wheel_code' ? false : {}),
  View: AbrasiveView,
};
