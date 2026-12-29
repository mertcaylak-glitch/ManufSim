import type { ComputeResult, InputField, ProcessModule, Values, ViewProps } from '../../core/types';
import { str } from '../../core/values';
import { SceneView } from '../../components/svg/SceneView';
import { MACHX_SCENES, VH, VW, type MachXMode } from './scene';
import { machxSolid } from './solid';

/** Machining operations without a calculation: animation + key points. */
interface Info {
  label: string;
  stages: [string, string, string?][];
  facts: string[];
}

const INFO: Record<MachXMode, Info> = {
  profiling: {
    label: 'Profiling (contour turning)',
    stages: [['Contour', 'The tool moves along and across the axis at the same time and copies the part profile.']],
    facts: ['A lathe operation, usually done on CNC lathes, which also allow complex shapes in one set-up.'],
  },
  form_tool: {
    label: 'Cutting with a form tool',
    stages: [['Plunge', 'A tool ground to the part shape is fed radially; the whole profile is produced at once.']],
    facts: ['Fast for short profiles, but the cutting force is high because the whole edge cuts at the same time.'],
  },
  face_grooving: {
    label: 'Face grooving',
    stages: [['Feed axially', 'The grooving tool moves along the axis into the end face, leaving an annular groove.']],
    facts: ['Lathe operation: turning and external grooving cut on the diameter, face grooving on the end face.'],
  },
  knurling: {
    label: 'Knurling',
    stages: [
      ['Press', 'Hardened knurl wheels with a diamond pattern are pressed against the rotating bar.'],
      ['Traverse', 'The wheels roll along the bar and form (do not cut) the pattern.'],
    ],
    facts: ['Gives a gripping surface (handles, knobs); the wheels roll on the bar without slipping.'],
  },
  hole_variants: {
    label: 'Drilling variants (counterbore, countersink, step, center & gun)',
    stages: [
      ['Counterbore & countersink', 'Enlarge the top of an existing hole for a cylindrical socket cap or tapered flat-head screw.'],
      ['Step, center & gun drilling', 'Multi-diameter stepped holes, conical lathe centers, or high-L/D deep gun-drilled bores with internal coolant.'],
    ],
    facts: ['Often follows twist drilling to seat fasteners flush or hold straightness in deep bores.'],
  },
  reaming: {
    label: 'Reaming',
    stages: [['Ream', 'A multi-flute reamer enlarges a drilled hole by a small amount, giving accurate size and a smooth finish.']],
    facts: ['Reamers follow the drilled hole; they improve size, roundness and surface finish, not position.'],
  },
  tapping: {
    label: 'Tapping (internal threads)',
    stages: [
      ['Tap in', 'The tap rotates and advances one pitch per revolution, cutting the thread.', '\\text{depth} = \\text{turns} \\times p'],
      ['Reverse', 'The spindle reverses and the tap backs out along the same thread.'],
    ],
    facts: ['Steel nuts are tapped in high production; the hole is first drilled to the tap-drill (minor) diameter.'],
  },
  end_milling: {
    label: 'End milling / slotting',
    stages: [['Slot', 'The end mill cuts with its side and end teeth while the work (or spindle) feeds.']],
    facts: ['End mills make slots, pockets and profiles on milling machines and machining centres.'],
  },
  form_milling: {
    label: 'Form milling (contoured profile cutter)',
    stages: [['Mill contour', 'A special-profile arbor cutter machines concave, convex, or rounded grooves matching its own tooth shape.']],
    facts: ['Unlike simple slab milling, the cutter tooth profile duplicates directly onto the workpiece surface.'],
  },
  straddle: {
    label: 'Straddle milling (arbor cutters)',
    stages: [['Mill both sides', 'Two side-milling cutters on one arbor machine two parallel faces at once.']],
    facts: ['Arbor cutters are used for straddle milling, form milling, slotting and slitting.'],
  },
  slitting_saw: {
    label: 'Slitting / slotting saw',
    stages: [['Slot', 'A thin cutter on the arbor cuts a narrow slot or parts the stock.']],
    facts: ['Same horizontal-spindle set-up as slab milling, with a narrow cutter.'],
  },
  sawing: {
    label: 'Band sawing',
    stages: [['Saw', 'A continuous toothed band runs across the work while it feeds through the bar.']],
    facts: ['Saw teeth are set (staggered) to give clearance and prevent binding; HSS teeth welded to a steel blade or carbide inserts brazed on.'],
  },
  gear_shaping: {
    label: 'Gear shaping (generating with a pinion cutter)',
    stages: [
      ['Infeed', 'The pinion-shaped cutter is fed in to the full tooth depth.'],
      ['Generate', 'Cutter and blank rotate in mesh while the cutter reciprocates; the teeth are generated.', '\\frac{\\omega_c}{\\omega_b} = \\frac{N_b}{N_c}'],
    ],
    facts: ['Gears can also be generated with a rack-shaped cutter or by hobbing.'],
  },
  hobbing: {
    label: 'Gear hobbing',
    stages: [['Hob', 'The hob and blank rotate together; the hob feeds across the face width.']],
    facts: ['Hobbing is a continuous generating process and the most common way to cut spur and helical gears.'],
  },
  rack_gear: {
    label: 'Rack & gear form milling (indexing)',
    stages: [
      ['Plunge pass', 'A form cutter shaped to the involute space cuts one tooth slot across the blank.'],
      ['Index', 'The table shifts by one circular pitch (or the dividing head rotates) for the next tooth.'],
    ],
    facts: ['Used for linear racks and small-lot spur gears where continuous hobbing is unavailable.'],
  },
  boring_mill: {
    label: 'Vertical boring mill',
    stages: [['Bore', 'The large part rotates on the table; the tool on a vertical ram bores the inside.']],
    facts: ['Used for large, heavy workpieces.'],
  },
};

const MODES = Object.keys(INFO) as MachXMode[];

const readMode = (v: Values): MachXMode => {
  const m = str(v, 'op');
  return (MODES as string[]).includes(m) ? (m as MachXMode) : 'profiling';
};

const inputs: InputField[] = [
  {
    key: 'op',
    label: 'Operation',
    group: 'Operation',
    kind: 'select',
    default: 'profiling',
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
      { level: 'info', message: 'Animation only: this operation is shown without a calculation. Speeds, feeds, MRR and power follow the Machining module.' },
    ],
  };
}

function MachXView({ values, material, progress }: ViewProps) {
  const mode = readMode(values);
  return <SceneView scene={MACHX_SCENES[mode](progress)} W={VW} H={VH} pal={material.palette} label={INFO[mode].label} progress={progress} />;
}

export const machxModule: ProcessModule = {
  id: 'machx',
  name: 'Machining — More Operations (animation)',
  category: 'machining',
  chapter: 'Machining',
  summary:
    'More machining operations, animated: profiling (contour turning), form tool, face grooving, knurling, reaming, tapping, end ' +
    'milling, straddle milling, slitting saw, band sawing, gear shaping, gear hobbing and the vertical boring mill. The step tab lists the stages ' +
    'and the results panel the key points.',
  inputs,
  materialProps: [],
  defaultMaterial: 'steel1045',
  compute,
  frame: (v, _m, progress) => MACHX_SCENES[readMode(v)](progress).probe ?? {},
  View: MachXView,
  solid: machxSolid,
};
