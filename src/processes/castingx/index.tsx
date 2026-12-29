import type { ComputeResult, InputField, ProcessModule, Values, ViewProps } from '../../core/types';
import { str } from '../../core/values';
import { SceneView } from '../../components/svg/SceneView';
import { CASTX_SCENES, VH, VW, type CastXMode } from './scene';
import { castingxSolid } from './solid';

interface Info {
  label: string;
  stages: [string, string][];
  facts: string[];
}

const INFO: Record<CastXMode, Info> = {
  shell_molding: {
    label: 'Shell molding (dump-box technique)',
    stages: [
      ['Dump', 'Heated metal pattern is clamped over a box of thermosetting resin-coated sand and inverted.'],
      ['Cure & assemble', 'Thin bonded sand shell cures, is stripped, and two shell halves are clamped for pouring.'],
    ],
    facts: ['Good dimensional accuracy and surface finish; high production rate.'],
  },
  ceramic_mold: {
    label: 'Ceramic-mold casting',
    stages: [
      ['Pour slurry', 'Fine refractory ceramic slurry is poured over a precision pattern and allowed to gel.'],
      ['Fire & cast', 'Mold is stripped, fired at high temperature, and poured with high-melting-point alloys.'],
    ],
    facts: ['Intricate shapes, close tolerances, suitable for steels & superalloys.'],
  },
  plaster_mold: {
    label: 'Plaster-mold casting',
    stages: [
      ['Set plaster', 'Gypsum plaster slurry is poured around pattern, set, and baked to drive off moisture.'],
      ['Pour nonferrous', 'Low-melting nonferrous alloys (Al, Mg, Zn, Cu) fill the insulating mold.'],
    ],
    facts: ['Fine surface finish & low porosity, limited to nonferrous metals (< 1200 °C).'],
  },
  lost_foam: {
    label: 'Evaporative-pattern (lost-foam) casting',
    stages: [
      ['Embed foam', 'Polystyrene foam pattern (with sprue) is coated and packed in dry unbonded sand.'],
      ['Vaporize & fill', 'Molten metal vaporizes the foam ahead of the metal front and fills the exact cavity.'],
    ],
    facts: ['No cores or parting lines needed (e.g. 3-cylinder marine engine blocks).'],
  },
  vertical_flaskless: {
    label: 'Vertical flaskless molding (Disamatic)',
    stages: [
      ['Squeeze', 'Green sand is blown and squeezed between two vertical pattern plates.'],
      ['Index & pour', 'Vertical mold cakes are pushed into a continuous line for automated pouring.'],
    ],
    facts: ['Eliminates heavy flasks and achieves very high sand-molding throughput.'],
  },
  low_pressure: {
    label: 'Low-pressure graphite-mold casting',
    stages: [
      ['Pressurize', 'Dry gas pressure (~0.1 MPa) pushes clean melt up a refractory stalk into a graphite mold.'],
      ['Solidify', 'Directional freezing from top downward minimizes porosity (e.g. steel railroad wheels).'],
    ],
    facts: ['Eliminates turbulence and risers, high yield.'],
  },
  semicentrifugal: {
    label: 'Semicentrifugal casting',
    stages: [
      ['Spin & pour', 'Mold rotates around vertical axis as molten metal enters central sprue.'],
      ['Feed rim', 'Centrifugal pressure forces dense metal outward into spoked wheels and gear blanks.'],
    ],
    facts: ['Less-dense impurities collect near center bore and are machined out.'],
  },
  centrifuging: {
    label: 'Centrifuging (peripheral mold cavities)',
    stages: [
      ['Mount cavities', 'Multiple non-axisymmetric mold cavities are arranged on the periphery of a rotating table.'],
      ['Centrifuge', 'Rotation drives molten metal radially through runners into small intricate cavities.'],
    ],
    facts: ['Common for jewelry, dental crowns and small precision brackets.'],
  },
  strip_casting: {
    label: 'Continuous strip casting (twin-belt / Hazelett)',
    stages: [
      ['Feed melt', 'Molten nonferrous metal feeds directly between water-cooled moving belts or rolls.'],
      ['Roll directly', 'Solidified thin strip exits directly toward rolling stands, skipping ingot breakdown.'],
    ],
    facts: ['High energy efficiency for aluminum and copper sheet.'],
  },
  single_crystal: {
    label: 'Directional solidification & single-crystal turbine blade',
    stages: [
      ['Chill base', 'Heat is extracted strictly through a water-cooled copper chill plate at the bottom.'],
      ['Select grain', 'A helical constriction blocks all grains except one, yielding a single-crystal superalloy blade.'],
    ],
    facts: ['Eliminates grain boundaries so jet-engine blades resist high-temp creep.'],
  },
  czochralski: {
    label: 'Crystal growing (Czochralski pulling)',
    stages: [
      ['Dip seed', 'A single-crystal seed touches the surface of molten ultra-pure silicon.'],
      ['Pull & rotate', 'Seed is slowly withdrawn while counter-rotating to grow a cylindrical single-crystal boule.'],
    ],
    facts: ['Foundation of semiconductor wafer manufacturing.'],
  },
  melt_spinning: {
    label: 'Melt spinning (amorphous metallic glass)',
    stages: [
      ['Impinge jet', 'Thin stream of molten alloy impinges on a rapidly spinning cold copper wheel.'],
      ['Quench', 'Cooling rate > 10⁶ K/s bypasses crystallization to produce amorphous metal ribbon.'],
    ],
    facts: ['Ribbons used in high-efficiency transformer cores.'],
  },
  fluidity_spiral: {
    label: 'Fluidity spiral test',
    stages: [
      ['Pour', 'Molten metal at controlled superheat enters a standardized spiral sand channel.'],
      ['Measure', 'Distance traveled before freezing quantifies melt fluidity.'],
    ],
    facts: ['Fluidity increases with superheat and decreases with viscosity & freezing range.'],
  },
};

const MODES = Object.keys(INFO) as CastXMode[];
const readMode = (v: Values): CastXMode => {
  const m = str(v, 'op');
  return (MODES as string[]).includes(m) ? (m as CastXMode) : 'shell_molding';
};

const inputs: InputField[] = [
  {
    key: 'op',
    label: 'Casting process',
    group: 'Process',
    kind: 'select',
    default: 'shell_molding',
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
      { level: 'info', message: 'Animation only: this casting process is shown without a calculation.' },
    ],
  };
}

function CastXView({ values, material, progress }: ViewProps) {
  const mode = readMode(values);
  return <SceneView scene={CASTX_SCENES[mode](progress)} W={VW} H={VH} pal={material.palette} label={INFO[mode].label} progress={progress} />;
}

export const castingxModule: ProcessModule = {
  id: 'castingx',
  name: 'Casting — More Processes (animation)',
  category: 'casting',
  chapter: 'Casting & Solidification',
  summary:
    'Animated casting & solidification processes: shell molding, ceramic & plaster mold, lost-foam, vertical flaskless, ' +
    'low-pressure graphite wheel casting, semicentrifugal, centrifuging, strip casting, single-crystal turbine blades, Czochralski crystal pulling, ' +
    'melt spinning and fluidity spiral testing.',
  inputs,
  materialProps: [],
  defaultMaterial: 'al6061o',
  compute,
  frame: (v, _m, progress) => CASTX_SCENES[readMode(v)](progress).probe ?? {},
  warm: (v, _m, progress) => void CASTX_SCENES[readMode(v)](progress),
  View: CastXView,
  solid: castingxSolid,
};
