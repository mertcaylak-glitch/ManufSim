import type { ComputeResult, InputField, ProcessModule, Values, ViewProps } from '../../core/types';
import { str } from '../../core/values';
import { SceneView } from '../../components/svg/SceneView';
import { ABRASIVEX_SCENES, VH, VW, type AbrasiveXMode } from './scene';
import { abrasivexSolid } from './solid';

interface Info {
  label: string;
  stages: [string, string, string?][];
  facts: string[];
}

const INFO: Record<AbrasiveXMode, Info> = {
  dressing: {
    label: 'Wheel dressing & truing (single-point diamond)',
    stages: [
      ['True', 'Restores concentricity and intended wheel profile.'],
      ['Dress', 'Fractures or removes dulled grains and clogged chips so sharp cutting edges emerge.'],
    ],
    facts: ['Diamond dressing tool is positioned normal to the wheel surface at the point of contact.'],
  },
  thread_grinding: {
    label: 'Thread grinding (traverse / plunge)',
    stages: [
      ['Profile wheel', 'Wheel face is dressed to the thread V-profile.'],
      ['Grind', 'Work rotates while wheel traverses one pitch per revolution (or plunges with a multi-rib wheel).'],
    ],
    facts: ['Produces high-precision hardened threads (leadscrews, taps, gages).'],
  },
  coated_abrasive: {
    label: 'Coated abrasives (belt grinding / sandpaper)',
    stages: [
      ['Structure', 'Abrasive grains bonded onto flexible backing by make coat and size coat.'],
      ['Finish', 'Belt moves across the workpiece for rapid flat or contoured stock removal / polishing.'],
    ],
    facts: ['Aluminum oxide, silicon carbide, or zirconia alumina grains electrostatically oriented for sharpness.'],
  },
  honing: {
    label: 'Honing (bore finishing with expanding stones)',
    stages: [
      ['Expand', 'Bonded abrasive sticks press radially outward against the bore wall.'],
      ['Crosshatch', 'Simultaneous rotation and axial reciprocation leaves a characteristic oil-retaining crosshatch pattern.'],
    ],
    facts: ['Improves bore geometry (roundness, straightness) and surface finish (engine cylinders).'],
  },
  superfinishing: {
    label: 'Superfinishing (cylindrical / centerless microhoning)',
    stages: [
      ['Oscillate', 'Fine abrasive stone oscillates rapidly at low contact pressure as the part rotates.'],
      ['Self-stop', 'Once surface peaks are removed, a hydrodynamic lubricant film separates stone and part.'],
    ],
    facts: ['Achieves mirror-grade finishes (R_a < 0.05 μm) and compressive surface stresses.'],
  },
  lapping: {
    label: 'Lapping (loose abrasive slurry on cast-iron lap)',
    stages: [
      ['Charge', 'Fine abrasive slurry (Al₂O₃, SiC, diamond) sits between a soft lap plate and the workpiece.'],
      ['Lap', 'Relative motion rolls/slides grains to remove microscopic peaks for extreme flatness & seal surfaces.'],
    ],
    facts: ['Produces ultra-flat, parallel optical and valve-sealing surfaces.'],
  },
  cmp: {
    label: 'Chemical-mechanical polishing / planarization (CMP)',
    stages: [
      ['React', 'Chemical slurry softens a nanometer-scale surface film on the silicon wafer.'],
      ['Planarize', 'Rotating polishing pad mechanically wipes high spots flush for global wafer flatness.'],
    ],
    facts: ['Essential in semiconductor IC fabrication to flatten copper/oxide layers between lithography steps.'],
  },
  magnetic_polishing: {
    label: 'Magnetic-field-assisted polishing (balls & rollers)',
    stages: [
      ['Float', 'Magnetic field levitates abrasive particles in a ferrofluid around ceramic balls or rollers.'],
      ['Polish', 'Gentle, uniform polishing contact eliminates surface defects without subsurface microcracks.'],
    ],
    facts: ['Used for precision silicon-nitride ceramic bearing balls and rollers.'],
  },
  electropolishing: {
    label: 'Electropolishing (anodic smoothing, stent finishing)',
    stages: [
      ['Immerse', 'Workpiece is connected as the anode (+) in an acidic electrolyte bath.'],
      ['Smooth', 'High current density at microscopic peaks dissolves burrs and rough asperities first.'],
    ],
    facts: ['Removes laser-cut dross and produces a bright, corrosion-resistant finish.'],
  },
};

const MODES = Object.keys(INFO) as AbrasiveXMode[];
const readMode = (v: Values): AbrasiveXMode => {
  const m = str(v, 'op');
  return (MODES as string[]).includes(m) ? (m as AbrasiveXMode) : 'honing';
};

const inputs: InputField[] = [
  {
    key: 'op',
    label: 'Finishing operation',
    group: 'Operation',
    kind: 'select',
    default: 'honing',
    options: MODES.map((m) => ({ value: m, label: INFO[m].label })),
  },
];

function compute(v: Values): ComputeResult {
  const info = INFO[readMode(v)];
  return {
    ok: true,
    outputs: [],
    steps: info.stages.map(([title, note, tex], i) => ({ title: `${i + 1}. ${title}`, tex: tex ?? '', note })),
    warnings: [
      ...info.facts.map((message) => ({ level: 'info' as const, message })),
      { level: 'info', message: 'Animation only: this finishing process is shown without a calculation.' },
    ],
  };
}

function AbrasiveXView({ values, material, progress }: ViewProps) {
  const mode = readMode(values);
  return <SceneView scene={ABRASIVEX_SCENES[mode](progress)} W={VW} H={VH} pal={material.palette} label={INFO[mode].label} progress={progress} />;
}

export const abrasivexModule: ProcessModule = {
  id: 'abrasivex',
  name: 'Abrasive Finishing & Polishing (animation)',
  category: 'abrasive',
  chapter: 'Abrasive Processes',
  summary:
    'Finishing & surface-conditioning operations: diamond wheel dressing, thread grinding, coated abrasives, honing, ' +
    'superfinishing, lapping, CMP wafer planarization, magnetic-field polishing and electropolishing.',
  inputs,
  materialProps: [],
  defaultMaterial: 'steel4135',
  compute,
  frame: (v, _m, progress) => ABRASIVEX_SCENES[readMode(v)](progress).probe ?? {},
  View: AbrasiveXView,
  solid: abrasivexSolid,
};
