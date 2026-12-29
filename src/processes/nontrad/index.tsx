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
import { num, str, usesMaterial } from '../../core/values';
import type { Material } from '../../materials/materials';
import { Hud, Sheet, StageStrip } from '../../components/svg/SceneView';
import { W, nontradDrawing } from './draw';
import { ntProbe, ntValues, type NonTradQualMode } from './scene';
import { nontradSolid } from './solid';
import { tr } from '../../i18n';

/**
 * Non-Traditional / Advanced Machining Processes.
 */

type NonTradMode = 'edm' | 'wire_edm' | 'ecm' | 'ecg' | 'cm' | 'wjm' | NonTradQualMode;

const isElec = (v: Values) => ['edm', 'ecm', 'ecg'].includes(str(v, 'mode'));
const isEcmLike = (v: Values) => ['ecm', 'ecg'].includes(str(v, 'mode'));
const isWire = (v: Values) => str(v, 'mode') === 'wire_edm';
const isCm = (v: Values) => str(v, 'mode') === 'cm';
const isWjm = (v: Values) => str(v, 'mode') === 'wjm';

const QUAL_INFO: Record<NonTradQualMode, { title: string; stages: [string, string][]; fact: string }> = {
  usm: {
    title: 'Ultrasonic Machining (USM)',
    stages: [
      ['Vibrate', 'Transducer & horn vibrate tool axially at ~20 kHz (15–50 μm amplitude).'],
      ['Erode', 'Abrasive slurry (B₄C, SiC, Al₂O₃ in water) microchips hard/brittle workpieces without thermal damage.'],
    ],
    fact: 'Ideal for brittle ceramics, glass, carbides and semiconductors.',
  },
  lbm: {
    title: 'Laser-Beam Machining (LBM)',
    stages: [
      ['Focus', 'High-power CO₂ or fiber laser focuses onto a tiny spot on thin sheet or plate.'],
      ['Cut & blow', 'Melts/vaporizes material along contour (0.50–7.5 m/min); assist gas clears kerf.'],
    ],
    fact: 'Does not require a vacuum; leaves a narrow heat-affected zone (HAZ).',
  },
  ebm: {
    title: 'Electron-Beam Machining (EBM)',
    stages: [
      ['Evacuate', 'Workpiece is placed inside a vacuum chamber to prevent electron scattering.'],
      ['Beam drill', 'Electromagnetic lenses focus high-speed electrons to drill micro-holes/slots (1–2 mm³/min).'],
    ],
    fact: 'Requires vacuum (chamber limits part size); tiny kerf & thin HAZ.',
  },
  awjm: {
    title: 'Abrasive Water-Jet Machining (AWJM)',
    stages: [
      ['Mix', 'High-pressure water jet entrains garnet abrasive particles inside a mixing tube.'],
      ['Cut', 'Cuts metals, composites and stone up to 7.5 m/min with zero heat-affected zone.'],
    ],
    fact: 'Single or multilayer contour cutting of metallic and non-metallic plates.',
  },
  ajm: {
    title: 'Abrasive-Jet Machining (AJM)',
    stages: [
      ['Accelerate', 'Dry air or CO₂ gas accelerates fine Al₂O₃/SiC powder through a sapphire/WC nozzle.'],
      ['Etch / deburr', 'Erodes shallow slots, cleans, etches and deburrs hard brittle surfaces.'],
    ],
    fact: 'Tends to round off sharp edges; dust collection required.',
  },
};

const inputs: InputField[] = [
  {
    key: 'mode',
    label: 'Non-traditional process',
    group: 'Process Selection',
    kind: 'select',
    default: 'edm',
    options: [
      { value: 'edm', label: 'Die-Sinking EDM (Electrical-Discharge Machining)' },
      { value: 'wire_edm', label: 'Traveling-Wire EDM (Contour Cutting)' },
      { value: 'ecm', label: 'Electrochemical Machining (ECM — Faraday dissolution)' },
      { value: 'ecg', label: 'Electrochemical Grinding (ECG)' },
      { value: 'cm', label: 'Chemical Machining (Milling & Blanking — etch rate & undercut)' },
      { value: 'wjm', label: 'Water-Jet Machining (WJM — jet velocity & cut time)' },
      { value: 'usm', label: 'Ultrasonic Machining (USM — animation & specs)' },
      { value: 'lbm', label: 'Laser-Beam Machining (LBM — animation & specs)' },
      { value: 'ebm', label: 'Electron-Beam Machining (EBM — animation & specs)' },
      { value: 'awjm', label: 'Abrasive Water-Jet Machining (AWJM — animation & specs)' },
      { value: 'ajm', label: 'Abrasive-Jet Machining (AJM — animation & specs)' },
    ],
  },
  { key: 'Icur', label: 'Discharge / cell current', symbol: 'I', unit: 'A', group: 'Electrical / Thermal Parameters', kind: 'number', min: 1, max: 10000, default: 25, showIf: isElec },
  {
    key: 'C_ecm',
    label: 'Electrochemical removal constant',
    symbol: 'C_{\\text{ECM}}',
    unit: 'mm³/(A·min)',
    group: 'Electrical / Thermal Parameters',
    kind: 'number',
    min: 0.2,
    max: 10,
    default: 2.1,
    help: 'Typical ECM ≈ 2.0–2.2 mm³/(A·min); ECG ≈ 1.5 mm³/(A·min) (1500 mm³/min per 1000 A).',
    showIf: isEcmLike,
  },
  { key: 'Vcavity', label: 'Volume to remove', symbol: 'V', unit: 'mm³', group: 'Electrical / Thermal Parameters', kind: 'number', min: 10, max: 1e6, default: 5000, showIf: isElec },
  { key: 'vWire', label: 'Feed rate of the wire into the work', symbol: 'V_f', unit: 'mm/min', group: 'Wire-EDM Parameters', kind: 'number', min: 0.05, max: 30, default: 3, help: 'Falls with the thickness of the work: about 100–300 mm² of cut surface per minute in steel.', showIf: isWire },
  { key: 'hWire', label: 'Workpiece thickness', symbol: 'h', unit: 'mm', group: 'Wire-EDM Parameters', kind: 'number', min: 0.5, max: 500, default: 50, showIf: isWire },
  { key: 'dWire', label: 'Wire diameter', symbol: 'd_w', unit: 'mm', group: 'Wire-EDM Parameters', kind: 'number', min: 0.02, max: 0.5, default: 0.25, showIf: isWire },
  { key: 'sWire', label: 'Spark gap on each side', symbol: 's', unit: 'mm', group: 'Wire-EDM Parameters', kind: 'number', min: 0.005, max: 0.1, default: 0.025, showIf: isWire },
  { key: 'LWire', label: 'Length of the contour', symbol: 'L', unit: 'mm', group: 'Wire-EDM Parameters', kind: 'number', min: 1, max: 20000, default: 300, showIf: isWire },
  { key: 'dEtch', label: 'Depth of chemical cut', symbol: 'd', unit: 'mm', group: 'Chemical Machining Parameters', kind: 'number', min: 0.05, max: 12, default: 2.5, help: 'Shallow removal up to 12 mm.', showIf: isCm },
  { key: 'rEtch', label: 'Etch (penetration) rate', symbol: 'r_e', unit: 'mm/min', group: 'Chemical Machining Parameters', kind: 'number', min: 0.005, max: 0.5, default: 0.05, help: 'Typical: 0.025–0.1 mm/min.', showIf: isCm },
  { key: 'etchFactor', label: 'Undercut / etch factor (u / d)', symbol: 'E_f', group: 'Chemical Machining Parameters', kind: 'number', min: 0.2, max: 2, default: 1, help: 'Undercut = E_f · d beneath maskant edges (typically ≈ 1).', showIf: isCm },
  { key: 'pJet', label: 'Water pump pressure', symbol: 'p', unit: 'MPa', group: 'Water-Jet Parameters', kind: 'number', min: 50, max: 600, default: 350, showIf: isWjm },
  { key: 'cvJet', label: 'Nozzle velocity coefficient', symbol: 'c_v', group: 'Water-Jet Parameters', kind: 'number', min: 0.5, max: 1, default: 0.95, showIf: isWjm },
  { key: 'LcutWjm', label: 'Contour cut length', symbol: 'L', unit: 'mm', group: 'Water-Jet Parameters', kind: 'number', min: 1, max: 20000, default: 400, showIf: isWjm },
  { key: 'vFeedWjm', label: 'Traverse cutting speed', symbol: 'v', unit: 'm/min', group: 'Water-Jet Parameters', kind: 'number', min: 0.05, max: 20, default: 1.5, showIf: isWjm },
];

function compute(v: Values, m: Material): ComputeResult {
  const mode = str(v, 'mode') as NonTradMode;
  const steps: Step[] = [];

  if (mode === 'wire_edm') {
    const { Vf, h, dw, s, b, L, MRR, t } = ntValues(v, m);
    steps.push({
      title: '1. Width of the kerf',
      tex: `b = d_w + 2s = ${texNum(dw)} + 2(${texNum(s)}) = ${texQ(b, 'mm')}`,
      note: 'The sparks cut the kerf a little wider than the wire.',
    });
    steps.push({
      title: '2. Material removal rate',
      tex: `\\text{MRR} = V_f\\,h\\,b = ${texNum(Vf)}\\times ${texNum(h)}\\times ${texNum(b)} = ${texQ(MRR, 'mm^3/min')}`,
      note: 'The feed rate depends on the power of the sparks, the work material and its thickness. Here it is an input.',
    });
    steps.push({
      title: '3. Cutting time',
      tex: `t = \\frac{L}{V_f} = \\frac{${texNum(L)}}{${texNum(Vf)}} = ${texQ(t, 'min')}`,
    });
    return {
      ok: true,
      outputs: [
        { key: 'b', label: 'Kerf width', symbol: 'b', value: b, unit: 'mm', primary: true },
        { key: 'mrr', label: 'EDM removal rate', symbol: '\\text{MRR}', value: MRR, unit: 'mm³/min', primary: true },
        { key: 't', label: 'Cutting time', symbol: 't', value: t, unit: 'min', primary: true },
        { key: 'area', label: 'Cut surface per minute', symbol: 'V_f h', value: Vf * h, unit: 'mm²/min' },
      ],
      steps,
      warnings: [{ level: 'info', message: 'The wire does not touch the workpiece: sparks jump across the gap.' }],
    };
  }

  if (mode === 'edm') {
    const I = num(v, 'Icur');
    const Tm = m.Tm;
    const Vcav = num(v, 'Vcavity');
    const MRR = 4e4 * I * Math.pow(Tm, -1.23);
    const tMin = Vcav / MRR;
    steps.push({
      title: '1. Thermal spark-erosion removal rate',
      tex: `\\text{MRR}_{\\text{EDM}} = 4\\times 10^4\\,I\\,T_m^{-1.23} = 4\\times 10^4(${texNum(I)})(${texNum(Tm)})^{-1.23} = ${texQ(MRR, 'mm^3/min')}`,
    });
    steps.push({
      title: '2. Cutting time',
      tex: `t = \\frac{V}{\\text{MRR}_{\\text{EDM}}} = \\frac{${texNum(Vcav)}}{${texNum(MRR)}} = ${texQ(tMin, 'min')}`,
    });
    return {
      ok: true,
      outputs: [
        { key: 'mrr', label: 'EDM removal rate', symbol: '\\text{MRR}', value: MRR, unit: 'mm³/min', primary: true },
        { key: 't', label: 'Cutting time', symbol: 't', value: tMin, unit: 'min', primary: true },
      ],
      steps,
      warnings: [{ level: 'info', message: 'Empirical EDM relation (Groover / Kalpakjian); the electrode does not touch the workpiece.' }],
    };
  }

  if (mode === 'ecm' || mode === 'ecg') {
    const I = num(v, 'Icur');
    const Cecm = num(v, 'C_ecm');
    const Vcav = num(v, 'Vcavity');
    const MRR = Cecm * I;
    const tMin = Vcav / MRR;
    steps.push({
      title: mode === 'ecg' ? '1. Electrochemical grinding removal rate (~90% anodic dissolution)' : '1. ECM Faraday anodic dissolution rate',
      tex: `\\text{MRR} = C\\,I = ${texNum(Cecm)}\\times ${texNum(I)} = ${texQ(MRR, 'mm^3/min')}`,
      note: mode === 'ecg' ? 'ECG typically removes ~1500 mm³/min per 1000 A (1.5 mm³/(A·min)).' : 'Zero tool wear, no thermal damage.',
    });
    steps.push({
      title: '2. Machining time',
      tex: `t = \\frac{V}{\\text{MRR}} = \\frac{${texNum(Vcav)}}{${texNum(MRR)}} = ${texQ(tMin, 'min')}`,
    });
    return {
      ok: true,
      outputs: [
        { key: 'mrr', label: 'Removal rate', symbol: '\\text{MRR}', value: MRR, unit: 'mm³/min', primary: true },
        { key: 't', label: 'Machining time', symbol: 't', value: tMin, unit: 'min', primary: true },
      ],
      steps,
      warnings: [],
    };
  }

  if (mode === 'cm') {
    const d = num(v, 'dEtch');
    const re = num(v, 'rEtch');
    const ef = num(v, 'etchFactor');
    const tMin = d / re;
    const u = ef * d;
    steps.push({
      title: '1. Etching time & maskant undercut',
      tex: `t = \\frac{d}{r_e} = \\frac{${texNum(d)}}{${texNum(re)}} = ${texQ(tMin, 'min')}, \\qquad u = E_f\\,d = ${texNum(ef)}\\times ${texNum(d)} = ${texQ(u, 'mm')}`,
      note: 'Zero cutting forces; maskant must be offset inward by undercut u.',
    });
    return {
      ok: true,
      outputs: [
        { key: 't', label: 'Etching time', symbol: 't', value: tMin, unit: 'min', primary: true },
        { key: 'u', label: 'Lateral undercut', symbol: 'u', value: u, unit: 'mm', primary: true },
      ],
      steps,
      warnings: [],
    };
  }

  if (mode === 'wjm') {
    const pMPa = num(v, 'pJet');
    const cv = num(v, 'cvJet');
    const L = num(v, 'LcutWjm');
    const vFeed = num(v, 'vFeedWjm');
    const vj = cv * Math.sqrt((2 * pMPa * 1e6) / 1000);
    const tMin = L / (vFeed * 1000);
    steps.push({
      title: '1. Bernoulli water-jet velocity & cutting time',
      tex:
        `v_j = c_v\\sqrt{\\frac{2p}{\\rho_w}} = ${texNum(cv)}\\sqrt{\\frac{2\\times ${texNum(pMPa)}\\times 10^6}{1000}} = ${texQ(vj, 'm/s')}\\\\` +
        `t = \\frac{L}{v} = \\frac{${texNum(L)}}{${texNum(vFeed * 1000)}} = ${texQ(tMin, 'min')}`,
      note: 'Cuts non-metallic materials ≥25 mm thick without thermal damage.',
    });
    return {
      ok: true,
      outputs: [
        { key: 'vj', label: 'Jet velocity', symbol: 'v_j', value: vj, unit: 'm/s', primary: true },
        { key: 't', label: 'Cutting time', symbol: 't', value: tMin, unit: 'min', primary: true },
      ],
      steps,
      warnings: [],
    };
  }

  const info = QUAL_INFO[mode];
  return {
    ok: true,
    outputs: [],
    steps: info.stages.map(([title, note], i) => ({ title: `${i + 1}. ${title}`, tex: '', note })),
    warnings: [
      { level: 'info', message: info.fact },
      { level: 'info', message: 'Animation + typical process data; nothing is calculated for this process.' },
    ],
  };
}

function charts(v: Values, m: Material): ChartSpec[] {
  const mode = str(v, 'mode') as NonTradMode;
  if (isElec(v)) {
    const I = num(v, 'Icur');
    const perAmpere = mode === 'edm' ? 4e4 * Math.pow(m.Tm, -1.23) : num(v, 'C_ecm');
    return [
      {
        id: 'nontrad-mrr',
        title: 'Material Removal Rate vs. Current I',
        xLabel: 'Current I (A)',
        yLabel: 'MRR (mm³/min)',
        series: [{ label: 'MRR(I)', points: linspace(0, Math.max(100, I * 2), 45).map((i) => [i, perAmpere * i]) }],
        marker: [I, perAmpere * I],
      },
    ];
  }
  if (mode === 'wire_edm') {
    const { Vf, h, b, MRR } = ntValues(v, m);
    return [
      {
        id: 'nontrad-wire',
        title: 'Material Removal Rate vs. Feed Rate of the Wire',
        xLabel: 'Feed rate V_f (mm/min)',
        yLabel: 'MRR (mm³/min)',
        series: [{ label: 'MRR = V_f h b', points: linspace(0, Math.max(5, Vf * 1.6), 45).map((q) => [q, q * h * b]) }],
        marker: [Vf, MRR],
      },
    ];
  }
  return [];
}

/** Technical drawing of the selected process; every number comes from compute() (ntValues). */
function NonTradView({ values, material, progress, result }: ViewProps) {
  if (!result.ok) return <div className="view-empty">{tr('Adjust inputs to a physically valid configuration to preview the simulation.')}</div>;
  const g = ntValues(values, material);
  const d = nontradDrawing(g, progress);
  return (
    <div className="proc-view">
      <Sheet W={W} H={d.H} view={d.view} scale={d.scale} pal={material.palette} shapes={d.shapes} label={`${g.mode.replace(/_/g, ' ')}${usesMaterial(nontradModule, values) ? ` of ${material.name}` : ''}`} />
      {d.stages && <StageStrip stages={d.stages} progress={progress} />}
      <Hud items={d.hud} />
    </div>
  );
}

export const nontradModule: ProcessModule = {
  id: 'nontrad',
  name: 'Non-Traditional Machining (EDM, ECM, ECG, CM, USM, Laser, EBM, Jet)',
  category: 'nontraditional',
  chapter: 'Advanced Machining',
  summary:
    'All 11 advanced machining processes: die-sinking & wire EDM, ECM, ECG, chemical milling/blanking, ' +
    'water-jet (WJM), plus animated ultrasonic (USM), laser-beam (LBM), electron-beam (EBM), abrasive water-jet (AWJM) and abrasive-jet (AJM).',
  inputs,
  materialProps: (v) => (str(v, 'mode') === 'edm' ? ['Tm'] : []),
  defaultMaterial: 'steel4135',
  starts: {
    ecm: { values: { Icur: 500 } },
    ecg: { values: { Icur: 200, C_ecm: 1.5 } },
  },
  compute,
  duration: () => 8,
  charts,
  frame: (v, m, progress) => ntProbe(v, m, progress),
  solid: (v, m, progress, o) => nontradSolid(ntValues(v, m), progress, o),
  practice: (op) => {
    if (['usm', 'lbm', 'ebm', 'awjm', 'ajm'].includes(op)) return false;
    if (op === 'wjm') return { facts: [{ label: 'Density of water', symbol: '\\rho_w', value: 1000, unit: 'kg/m³', for: ['vj'] }] };
    return {};
  },
  View: NonTradView,
};
