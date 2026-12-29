import type { ComputeResult, InputField, ProcessModule, Values, ViewProps } from '../../core/types';
import { str } from '../../core/values';
import { SceneView } from '../../components/svg/SceneView';
import { BULKX_SCENES, VH, VW, type BulkXMode } from './scene';
import { bulkxSolid } from './solid';

interface Info {
  label: string;
  stages: [string, string][];
  facts: string[];
}

const INFO: Record<BulkXMode, Info> = {
  swaging: {
    label: 'Rotary swaging (free sinking & on mandrel)',
    stages: [
      ['Feed', 'Rod or tube feeds axially between rapidly rotating, radially hammering dies.'],
      ['Form', 'Reduces outer diameter, points bar ends for drawing, or profiles internal bores on a mandrel.'],
    ],
    facts: ['Even rifle barrel rifling can be produced by swaging over a shaped mandrel.'],
  },
  roll_forging: {
    label: 'Roll forging (cross-rolling)',
    stages: [
      ['Insert bar', 'Heated bar is placed between two shaped, partially grooved sector rolls.'],
      ['Roll out', 'Rolls turn and squeeze the stock toward the operator into tapered axles or leaf springs.'],
    ],
    facts: ['Also used as a preforming step before closed-die forging.'],
  },
  skew_rolling: {
    label: 'Skew rolling (steel ball bearing blanks)',
    stages: [
      ['Feed bar', 'Hot round bar feeds continuously between two skewed rolls with helical grooves.'],
      ['Sever balls', 'Helical ridges pinch off and roll spherical ball blanks continuously.'],
    ],
    facts: ['Followed by flashing removal, heat treatment, grinding and lapping.'],
  },
  coining: {
    label: 'Coining (closed-die precision minting)',
    stages: [
      ['Trap blank', 'Blank sits completely confined inside closed collar and upper/lower engraved dies.'],
      ['Stamp relief', 'High compressive pressure (5–6 Y_f, zero lubricant) forces metal into fine surface details.'],
    ],
    facts: ['Produces coins, medallions, jewelry and sharp embossed markings without flash.'],
  },
  cogging: {
    label: 'Cogging / incremental open-die forging',
    stages: [
      ['Bite', 'Flat or contoured dies compress a small portion of a large billet or ingot.'],
      ['Step & repeat', 'Workpiece advances and rotates incrementally until the full cross-section is broken down.'],
    ],
    facts: ['Allows shaping large shafts and billets using modest-capacity presses.'],
  },
  three_high: {
    label: 'Three-high rolling mill',
    stages: [
      ['Upper pass', 'Roll directions stay constant while strip passes left-to-right between top and middle rolls.'],
      ['Return pass', 'Elevator table lowers strip to pass right-to-left between middle and bottom rolls.'],
    ],
    facts: ['Avoids reversing heavy mill motors between passes.'],
  },
  planetary: {
    label: 'Planetary rolling mill',
    stages: [
      ['Feed slab', 'Heated thick slab is pushed continuously into the planetary roll bite.'],
      ['Orbit & reduce', 'Multiple small work rolls orbiting large backup rolls take rapid incremental bites in one pass.'],
    ],
    facts: ['Achieves > 90% thickness reduction in a single stand.'],
  },
  tube_rolling: {
    label: 'Tube rolling & leveling rolls',
    stages: [
      ['Insert mandrel', 'Pierced hollow shell is threaded over a cylindrical mandrel bar.'],
      ['Size & thin', 'Grooved rolls reduce wall thickness and outside diameter uniformly.'],
    ],
    facts: ['Leveling rolls similarly flatten rolled sheet by alternating bending.'],
  },
  porthole_extrusion: {
    label: 'Porthole / spider / bridge die hollow extrusion',
    stages: [
      ['Split', 'Solid billet divides into separate streams around the mandrel support legs (ports).'],
      ['Weld & exit', 'Streams rejoin in a welding chamber under high hydrostatic pressure and exit as a seamless-looking tube.'],
    ],
    facts: ['Primary industrial method for hollow aluminum window frames and heat-sink profiles.'],
  },
  bundle_drawing: {
    label: 'Bundle drawing (multi-filament fine wire)',
    stages: [
      ['Bundle', 'Hundreds of wires are packed in a dissimilar metallic sheath/matrix and drawn together.'],
      ['Leach', 'Matrix metal is chemically dissolved after drawing, freeing ultra-fine fibers.'],
    ],
    facts: ['Used for conductive plastics, heat-resistant textiles and metallic filters.'],
  },
};

const MODES = Object.keys(INFO) as BulkXMode[];
const readMode = (v: Values): BulkXMode => {
  const m = str(v, 'op');
  return (MODES as string[]).includes(m) ? (m as BulkXMode) : 'swaging';
};

const inputs: InputField[] = [
  {
    key: 'op',
    label: 'Bulk process',
    group: 'Process',
    kind: 'select',
    default: 'swaging',
    options: MODES.map((m) => ({ value: m, label: INFO[m].label })),
  },
];

function compute(v: Values): ComputeResult {
  const info = INFO[readMode(v)];
  return {
    ok: true,
    outputs: [],
    steps: info.stages.map(([title, note], i) => ({ title: `${i + 1}. ${title}`, tex: '', note })),
    warnings: [
      ...info.facts.map((message) => ({ level: 'info' as const, message })),
      { level: 'info', message: 'Animation only: this bulk-deformation operation is shown without a calculation.' },
    ],
  };
}

function BulkXView({ values, material, progress }: ViewProps) {
  const mode = readMode(values);
  return <SceneView scene={BULKX_SCENES[mode](progress)} W={VW} H={VH} pal={material.palette} label={INFO[mode].label} progress={progress} />;
}

export const bulkxModule: ProcessModule = {
  id: 'bulkx',
  name: 'Bulk Forming — More Processes (animation)',
  category: 'bulk',
  chapter: 'Bulk Deformation',
  summary:
    'Animated bulk-deformation processes: rotary swaging, roll forging, skew ball rolling, coining, cogging, three-high and planetary ' +
    'mills, tube rolling, porthole/bridge-die hollow extrusion and bundle wire drawing.',
  inputs,
  materialProps: [],
  defaultMaterial: 'steel1045',
  compute,
  frame: (v, _m, progress) => BULKX_SCENES[readMode(v)](progress).probe ?? {},
  View: BulkXView,
  solid: bulkxSolid,
};
