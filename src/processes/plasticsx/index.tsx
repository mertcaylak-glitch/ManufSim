import type { ComputeResult, InputField, ProcessModule, Values, ViewProps } from '../../core/types';
import { str } from '../../core/values';
import { POLYMER_GROUPS } from '../../materials/materials';
import { SceneView } from '../../components/svg/SceneView';
import { PLASTICX_SCENES, VH, VW, type PlasticXMode } from './scene';
import { plasticsxSolid } from './solid';

interface Info {
  label: string;
  stages: [string, string][];
  facts: string[];
}

const INFO: Record<PlasticXMode, Info> = {
  plunger_injection: {
    label: 'Plunger injection & mold types (2-plate, 3-plate, hot-runner)',
    stages: [
      ['Plasticize', 'Pellets are pushed past a heated torpedo spreader by a hydraulic plunger.'],
      ['Inject & open', 'Melt fills the 2-plate, 3-plate (auto-degating) or hot-runner cavity.'],
    ],
    facts: ['Hot-runner molds eliminate cold sprue/runner scrap for high-volume runs.'],
  },
  insert_molding: {
    label: 'Insert injection molding',
    stages: [
      ['Load insert', 'Pre-formed metal bushings, pins or fasteners are placed in the mold cavity.'],
      ['Overmold', 'Molten polymer flows around the insert and locks it permanently in place.'],
    ],
    facts: ['Combines metallic strength/threads with polymer electrical insulation and shape complexity.'],
  },
  rim: {
    label: 'Reaction-injection molding (RIM)',
    stages: [
      ['Impinge mix', 'Two low-viscosity reactive monomers are mixed at high speed right before the gate.'],
      ['Polymerize', 'Chemical reaction cures the part inside the low-pressure mold (polyurethanes, automotive bumpers).'],
    ],
    facts: ['Very low clamping pressures allow large parts with inexpensive molds.'],
  },
  injection_blow: {
    label: 'Three-station injection-blow molding',
    stages: [
      ['Inject preform', 'Parison with finished neck threads is injection-molded on a core pin.'],
      ['Blow & eject', 'Core pin indexes to blow station (air inflates bottle) and then to eject station.'],
    ],
    facts: ['Produces scrap-free precision bottles (pharma vials, cosmetic jars). PET drink bottles are also stretched lengthwise while they are blown.'],
  },
  rotomolding: {
    label: 'Rotational molding (rotomolding / rotocasting)',
    stages: [
      ['Heat & tumble', 'Split mold containing polymer powder rotates biaxially inside an oven, coating the walls.'],
      ['Cool', 'Water/air spray cools the mold while rotating; hollow, stress-free part is demolded.'],
    ],
    facts: ['Low tooling cost for large hollow parts (tanks, buckets, kayaks, playground slides).'],
  },
  tube_coextrusion: {
    label: 'Plastic tube extrusion (spider die) & coextrusion',
    stages: [
      ['Extrude over mandrel', 'Polymer melt flows around spider legs and welds back into a seamless tube.'],
      ['Coextrude', 'Multiple extruders feed concentric barrier/structural layers through one die.'],
    ],
    facts: ['Internal air pressure prevents tube collapse during sizing and cooling.'],
  },
  transfer_molding: {
    label: 'Transfer molding (thermosets)',
    stages: [
      ['Load pot', 'Preheated thermoset charge is placed in a transfer chamber above the closed mold.'],
      ['Transfer & cure', 'Plunger forces resin through sprues/runners into intricate cavities to cross-link.'],
    ],
    facts: ['Better dimensional accuracy and delicate insert protection than compression molding.'],
  },
  calendering: {
    label: 'Calendering (thermoplastic sheet & film)',
    stages: [
      ['Roll nip', 'Heated dough-like polymer passes through a series of counter-rotating heated rolls.'],
      ['Gauge & cool', 'Final nip sets sheet thickness before cooling and winding onto rolls.'],
    ],
    facts: ['High-rate continuous sheet production (PVC film, shower curtains, flooring).'],
  },
  potting: {
    label: 'Polymer casting, potting & encapsulation',
    stages: [
      ['Pour resin', 'Liquid thermoset resin (e.g. epoxy/silicone) fills mold or housing around components.'],
      ['Cure', 'Cross-linking seals parts against moisture, vibration and electrical breakdown.'],
    ],
    facts: ['Simple, zero-pressure process for electrical coils, sensors and lenses.'],
  },
  fiber_spinning: {
    label: 'Fiber melt spinning',
    stages: [
      ['Spinneret', 'Molten polymer is pumped through fine holes in a spinneret plate.'],
      ['Quench & draw', 'Filaments solidify in air/gas stream and are stretched to align polymer chains.'],
    ],
    facts: ['Produces nylon, polyester and precursor fibers for composites and textiles.'],
  },
  prepreg_smc: {
    label: 'Prepreg tape & sheet-molding compound (SMC)',
    stages: [
      ['Impregnate', 'Continuous or chopped fibers are wet with controlled thermoset/thermoplastic resin.'],
      ['Compact & store', 'Compaction rolls ensure uniform fiber-to-resin ratio between release films.'],
    ],
    facts: ['Prepregs are stored cold and later laid up and autoclave-cured.'],
  },
  hand_layup: {
    label: 'Open-mold hand lay-up & spray-up',
    stages: [
      ['Lay / spray', 'Fiber mats are laid (or chopped fibers + resin sprayed) onto a single-sided mold.'],
      ['Roll out', 'Hand rollers consolidate plies and squeeze out trapped air bubbles before room-temperature cure.'],
    ],
    facts: ['Very low tooling cost; used for boat hulls, wind-turbine blades and prototypes.'],
  },
  vacuum_bag: {
    label: 'Vacuum-bag & pressure-bag composite forming',
    stages: [
      ['Seal bag', 'Flexible membrane seals the laid-up prepreg stack against the mold tool.'],
      ['Consolidate', 'Vacuum (plus optional autoclave pressure) compresses plies and bleeds excess resin during cure.'],
    ],
    facts: ['Yields aerospace-grade high fiber volume fraction with low void content.'],
  },
  filament_winding: {
    label: 'Filament winding (hollow composite structures)',
    stages: [
      ['Resin bath', 'Continuous fiber rovings pass through a resin impregnation bath.'],
      ['Helical wind', 'Carriage traverses along a rotating mandrel at controlled winding angle to build wall thickness.'],
    ],
    facts: ['Ideal for pressure vessels, CNG tanks, pipes and rocket motor casings.'],
  },
  pultrusion: {
    label: 'Pultrusion (continuous composite profiles)',
    stages: [
      ['Wet out', 'Continuous fiber rovings and mats are pulled from creels through a thermoset resin bath.'],
      ['Pull & cure', 'Heated shaping die cures the composite continuously as reciprocating pullers draw the profile out.'],
    ],
    facts: ['Produces constant-cross-section high-strength I-beams, channels, rods and ladder rails.'],
  },
};

const MODES = Object.keys(INFO) as PlasticXMode[];
const readMode = (v: Values): PlasticXMode => {
  const m = str(v, 'op');
  return (MODES as string[]).includes(m) ? (m as PlasticXMode) : 'rotomolding';
};

const inputs: InputField[] = [
  {
    key: 'op',
    label: 'Process',
    group: 'Process',
    kind: 'select',
    default: 'rotomolding',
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
      { level: 'info', message: 'Animation only: this polymer/composite process is shown without a calculation.' },
    ],
  };
}

function PlasticXView({ values, material, progress }: ViewProps) {
  const mode = readMode(values);
  return <SceneView scene={PLASTICX_SCENES[mode](progress)} W={VW} H={VH} pal={material.palette} label={INFO[mode].label} progress={progress} />;
}

export const plasticsxModule: ProcessModule = {
  id: 'plasticsx',
  name: 'Plastics & Composites — More Processes (animation)',
  category: 'polymer',
  chapter: 'Processes for Plastics',
  summary:
    'Animated polymer & reinforced-composite processes: plunger injection, insert molding, RIM, 3-station injection-blow, ' +
    'rotomolding, tube coextrusion, transfer molding, calendering, potting, fiber melt spinning, prepreg/SMC, hand lay-up, vacuum bagging, ' +
    'filament winding and pultrusion.',
  inputs,
  materialProps: [],
  allowedMaterialGroups: POLYMER_GROUPS,
  defaultMaterial: 'epoxy',
  compute,
  frame: (v, _m, progress) => PLASTICX_SCENES[readMode(v)](progress).probe ?? {},
  View: PlasticXView,
  solid: plasticsxSolid,
};
