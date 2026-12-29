import type { ComputeResult, InputField, ProcessModule, Values, ViewProps } from '../../core/types';
import { str } from '../../core/values';
import { SceneView } from '../../components/svg/SceneView';
import { SHEETX_SCENES, VH, VW, type SheetXMode } from './scene';
import { sheetxSolid } from './solid';

/**
 * Sheet-forming processes without a calculation: animation + key points.
 * Each entry: select label, stages (title, explanation, optional TeX relation) and key facts.
 */
interface Info {
  label: string;
  stages: [string, string, string?][];
  facts: string[];
}

const INFO: Record<SheetXMode, Info> = {
  progressive: {
    label: 'Progressive die — perforating, notching, lancing, parting',
    stages: [
      ['Feed', 'The strip advances one pitch per press stroke.'],
      ['Perforating (piercing)', 'Punching holes in the sheet; the slug is scrap.'],
      ['Notching', 'Removing pieces from the edges of the strip.'],
      ['Lancing', 'Cutting on three sides to leave a bent tab — no material is removed.'],
      ['Parting', 'Shearing the strip into pieces: a finished part leaves the die every stroke.'],
    ],
    facts: ['Progressive dies give high production rates; compound dies do several operations in one stroke but are limited to simple shapes; transfer dies move the sheet between stations.'],
  },
  fine_blanking: {
    label: 'Fine blanking (V-ring, counter-punch)',
    stages: [
      ['Clamp', 'The blank holder with a V-shaped ring (stinger) presses into the sheet around the contour and locks it.'],
      ['Support', 'A counter-punch presses the blank from below, so the material is sheared under compression.'],
      ['Blank', 'Punch and counter-punch move down together; the clearance is about 1 % of the thickness.'],
      ['Eject', 'The blank is pushed out and the strip is stripped off the punch.'],
    ],
    facts: ['Very smooth and square edges over the full thickness; small clearances and tight dimensional tolerances. Rough sheared edges can also be finished by shaving.'],
  },
  slitting: {
    label: 'Slitting with rotary knives',
    stages: [
      ['Feed', 'The coil runs between pairs of circular blades.'],
      ['Slit', 'Each knife pair shears the sheet along a straight line (or a circular / curved path).'],
    ],
    facts: ['Slitting cuts wide coils into narrower strips; the knives are driven at strip speed.'],
  },
  four_slide: {
    label: 'Four-slide bending',
    stages: [
      ['Feed', 'A straight strip is fed in front of the centre post.'],
      ['Front slide', 'Wipes both legs around the post.'],
      ['Left & right slides', 'Fold the ends over the back of the post to close the part.'],
      ['Retract', 'The slides move back and the formed part is removed.'],
    ],
    facts: ['Lateral movements of the slides are synchronised with the vertical die movement to form the part into the desired shape.'],
  },
  flanging: {
    label: 'Flanging — stretch & shrink flanges',
    stages: [
      ['Raise the flange', 'The edge of the sheet is bent up along a curved line.'],
      ['Shrink flange (convex edge)', 'The edge circumference must get shorter: compressive hoop stress, the periphery wrinkles.', '\\text{edge strain} = \\frac{R + h\\cos\\varphi}{R + h} - 1 < 0'],
      ['Stretch flange (concave edge)', 'The edge circumference must get longer: tensile hoop stress, the edge may crack.', '\\text{edge strain} = \\frac{R - h\\cos\\varphi}{R - h} - 1 > 0'],
    ],
    facts: ['In shrink flanging the flange is subjected to compressive hoop stresses which cause the periphery to wrinkle.'],
  },
  roll_forming: {
    label: 'Roll forming (contour / cold-roll forming)',
    stages: [
      ['Thread', 'The strip enters the first roll stand.'],
      ['Progressive forming', 'Each stand bends the profile a little more until the final channel shape.'],
      ['Continuous', 'Long lengths are formed continuously and cut to length.'],
    ],
    facts: ['Used for continuous lengths and large production runs; dimensional tolerances, springback, tearing and buckling of the strip have to be considered.'],
  },
  tube_bending: {
    label: 'Tube bending (rotary draw, with mandrel)',
    stages: [
      ['Clamp', 'The tube end is clamped to the bend die.'],
      ['Draw around the die', 'The bend die rotates and draws the tube around it; the pressure die holds the tube against it.'],
      ['Mandrel support', 'A mandrel at the tangent point keeps the tube from flattening or buckling.'],
    ],
    facts: ['Oldest method: pack the tube with loose particles and bend it in a fixture. Thick tubes can be bent to large radii without fillers or plugs.'],
  },
  dimpling: {
    label: 'Dimpling (hole flanging)',
    stages: [
      ['Pierce', 'A hole is punched first.'],
      ['Expand', 'A punch pushes through the hole and bends its edge down into a flange.'],
    ],
    facts: ['The hole edge is stretched in the hoop direction, so its condition (burrs, cold work) decides when it cracks.'],
  },
  flaring: {
    label: 'Flaring of a tube end',
    stages: [
      ['Insert the cone', 'A conical punch enters the tube end.'],
      ['Flare', 'The end is spread out along the cone; with a bend angle below 90° this is called flaring.'],
    ],
    facts: ['Flanges on tube ends can also be produced by piercing with a shaped punch.'],
  },
  hemming: {
    label: 'Hemming & seaming',
    stages: [
      ['Flange', 'The edge of the outer panel is bent up 90°.'],
      ['Pre-hem', 'An angled steel folds the flange to about 135°.'],
      ['Final hem', 'A flat steel presses the flange flat (180°) over the inner panel.'],
    ],
    facts: ['Hemming increases the stiffness and improves the appearance of the edge; seaming joins two edges of sheet metal by hemming.'],
  },
  segmented: {
    label: 'Segmented die (radial expansion)',
    stages: [
      ['Insert', 'Individual die segments sit inside the ring or tube.'],
      ['Expand', 'A tapered wedge drives the segments out radially, stretching the part to shape.'],
    ],
    facts: ['Segmented dies are relatively inexpensive and used for large production runs.'],
  },
  conv_spinning: {
    label: 'Conventional spinning',
    stages: [
      ['Clamp', 'A circular blank is held against the end of a rotating mandrel.'],
      ['Passes', 'A rigid tool presses the blank onto the mandrel in several passes.'],
      ['Result', 'The blank diameter decreases while the thickness stays about the same.'],
    ],
    facts: ['Suitable for conical and curvilinear axisymmetric shapes (compare shear spinning, where the blank diameter stays the same and t_f = t₀ sin α).'],
  },
  tube_spinning: {
    label: 'Tube spinning',
    stages: [
      ['Mount', 'A hollow cylindrical blank sits on a solid round mandrel.'],
      ['Spin', 'Rollers reduce the wall thickness; the tube gets longer.', 'A_0 L_0 = A_f L_f \\;(\\text{volume constant})'],
    ],
    facts: ['Tube spinning can be done externally or internally; various external and internal profiles can be produced.'],
  },
  incremental: {
    label: 'Incremental (CNC single-point) forming',
    stages: [
      ['Clamp', 'The blank is clamped in a frame; there is no die.'],
      ['Contours', 'A rod with a smooth hemispherical tip follows contours at increasing depths.'],
      ['Shape', 'The part is built up contour by contour; the sloped wall becomes thinner.'],
    ],
    facts: ['Advantages: low tooling cost and high flexibility in product shapes. The simplest version is incremental stretch expanding of a rotating blank.'],
  },
  tube_hydroforming: {
    label: 'Tube hydroforming',
    stages: [
      ['Fill', 'The tube is placed in a closed die and filled with water.'],
      ['Pressurise + feed', 'Internal pressure pushes the wall into the die cavity while axial punches feed material in from the ends.'],
    ],
    facts: ['Rubber forming and hydroforming: complex shapes, flexibility and ease of operation, low tooling cost (e.g. an automotive radiator closure: cut, bend, hydroform).'],
  },
  superplastic: {
    label: 'Superplastic forming (gas pressure)',
    stages: [
      ['Heat', 'The superplastic sheet and die are heated to the superplastic range.'],
      ['Blow form', 'Gas pressure slowly blows the sheet into the die; very large uniform strains.'],
    ],
    facts: [
      'Advantages: complex shapes, weight and material savings, little residual stress, lower tooling cost. Limitations: parts can change shape (low strength) and strain rates must be low.',
      'SPF/DB: combined with diffusion bonding to make complex aerospace structures.',
    ],
  },
  explosive: {
    label: 'Explosive forming',
    stages: [
      ['Set up', 'The die and blank are lowered into a water tank; the die cavity is evacuated; a charge hangs above the blank.'],
      ['Detonate', 'The shock wave travels through the water.'],
      ['Form', 'The blank is driven into the die at very high speed.'],
    ],
    facts: ['Mechanical properties similar to conventional forming; dies of aluminium, steel, ductile iron or zinc alloys.'],
  },
  electrohydraulic: {
    label: 'Electrohydraulic (underwater spark) forming',
    stages: [
      ['Set up', 'Electrodes connected by a short thin wire sit under water above the blank.'],
      ['Discharge', 'The spark between the electrodes creates the shock wave.'],
      ['Form', 'The blank is driven into the die as in explosive forming.'],
    ],
    facts: ['Also called underwater spark or electric-discharge forming.'],
  },
  magnetic_pulse: {
    label: 'Electromagnetic (magnetic-pulse) forming',
    stages: [
      ['Charge', 'Energy is stored in a capacitor bank.'],
      ['Discharge', 'It is discharged rapidly through a coil around the tube; the field induces eddy currents in the tube.'],
      ['Form', 'The magnetic pressure collapses the tube onto the inner part (crimping / joining).'],
    ],
    facts: ['The higher the electrical conductivity of the workpiece, the higher the magnetic forces; better dimensional accuracy, less springback and wrinkling.'],
  },
  peen_forming: {
    label: 'Peen forming',
    stages: [
      ['Peen', 'Shot is blasted on one surface of the sheet.'],
      ['Curve', 'The peened surface is put into compression and the sheet curves (peened side convex).'],
    ],
    facts: ['Produces curvatures on thin sheets (e.g. wing skins) and leaves compressive residual stresses that improve fatigue strength.'],
  },
  laser_forming: {
    label: 'Laser forming',
    stages: [
      ['Scan', 'A laser beam heats a narrow line on the sheet.'],
      ['Bend', 'Thermal stresses cause local plastic deformation; each scan bends the sheet a little.'],
    ],
    facts: ['In laser-assisted forming the laser locally lowers the strength of the sheet, improving formability and process flexibility.'],
  },
  embossing: {
    label: 'Embossing',
    stages: [
      ['Close the dies', 'Matched male and female dies press a raised pattern into the sheet.'],
    ],
    facts: ['Embossing is used for the stiffening of flat sheet-metal panels.'],
  },
  redrawing: {
    label: 'Redrawing of a cup',
    stages: [
      ['Hold', 'The first-draw cup sits on the die with a holding sleeve inside.'],
      ['Redraw', 'The punch draws it to a smaller diameter; the cup becomes longer.', '\\frac{\\pi D_1^2}{4} + \\pi D_1 H_1 = \\frac{\\pi D_2^2}{4} + \\pi D_2 H_2'],
    ],
    facts: ['Containers that are difficult to draw in one step are redrawn; the volume (surface area) of the metal stays constant.'],
  },
  honeycomb: {
    label: 'Honeycomb core — expansion process',
    stages: [
      ['Bond', 'Foils are glued together in staggered strips into a block.'],
      ['Expand', 'The block is pulled apart and the cells open into hexagons.'],
    ],
    facts: ['A honeycomb core bonded between two thin skins gives a high stiffness-to-weight ratio (aircraft, packaging). The other method is the corrugation process.'],
  },
  honeycomb_corrugation: {
    label: 'Honeycomb core — corrugation process',
    stages: [
      ['Corrugate', 'Flat sheet strips pass between geared corrugating rolls.'],
      ['Stack & bond', 'Corrugated layers are stacked and adhesive-bonded at nodes before attaching skins.'],
    ],
    facts: ['Corrugation handles heavier-gage foils & tougher alloys that cannot easily expand.'],
  },
  compound_die: {
    label: 'Compound die (simultaneous blanking & piercing)',
    stages: [
      ['Position strip', 'Sheet strip sits over a single combined die station.'],
      ['Single press stroke', 'Outer blanking punch cuts the perimeter while an opposing central punch pierces the ID simultaneously.'],
    ],
    facts: ['Delivers tight concentricity between outer blank contour and internal holes in one stroke (washers, laminations).'],
  },
  transfer_die: {
    label: 'Transfer die (multi-station blank transfer)',
    stages: [
      ['Blank & load', 'Pre-cut blanks enter station 1 instead of staying attached to a continuous carrier strip.'],
      ['Finger transfer', 'Mechanical transfer rails move each blank between draw, redraw, trim, and pierce dies.'],
    ],
    facts: ['Used for large automotive panels and deep shells too bulky or tall to carry on a progressive strip.'],
  },
  shaving: {
    label: 'Shaving of a sheared edge',
    stages: [
      ['Locate blank', 'A blanked/punched part with a rough fracture zone sits in the shaving die.'],
      ['Light trim', 'A sharp punch removes a narrow allowance to leave a smooth, square, dimensional edge.'],
    ],
    facts: ['Eliminates the die-rollover and rough torn burr left by conventional blanking without grinding.'],
  },
  spf_db: {
    label: 'Superplastic forming / diffusion bonding (SPF/DB)',
    stages: [
      ['Selective diffusion bond', 'Stop-off pattern prevents bonding except along intended truss joints.'],
      ['Superplastic inflation', 'Inert gas blows unbonded outer skins into the heated die while internal webs stretch into a hollow truss.'],
    ],
    facts: ['Produces monolithic multi-sheet titanium aerospace panels with huge weight and fastener savings.'],
  },
  tailor_welded: {
    label: 'Tailor-welded blanks (laser butt welding)',
    stages: [
      ['Butt the blanks', 'Sheets of different thickness or grade are placed edge to edge.'],
      ['Laser weld', 'A laser beam butt-welds them into one blank, which is then stamped.'],
    ],
    facts: ['Results: less scrap, no subsequent spot welding, better dimensional control and higher productivity (e.g. car body side panels).'],
  },
};

const MODES = Object.keys(INFO) as SheetXMode[];

const readMode = (v: Values): SheetXMode => {
  const m = str(v, 'op');
  return (MODES as string[]).includes(m) ? (m as SheetXMode) : 'progressive';
};

const inputs: InputField[] = [
  {
    key: 'op',
    label: 'Process',
    group: 'Process',
    kind: 'select',
    default: 'progressive',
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
      { level: 'info', message: 'Animation only: this process is shown without a calculation.' },
    ],
  };
}

function SheetXView({ values, material, progress }: ViewProps) {
  const mode = readMode(values);
  return <SceneView scene={SHEETX_SCENES[mode](progress)} W={VW} H={VH} pal={material.palette} label={INFO[mode].label} progress={progress} />;
}

export const sheetxModule: ProcessModule = {
  id: 'sheetx',
  name: 'Sheet Forming — More Processes (animation)',
  category: 'sheet',
  chapter: 'Sheet Metal Forming',
  summary:
    'More sheet-forming processes, animated: progressive die (perforating, notching, lancing, parting), fine blanking, slitting, four-slide ' +
    'bending, stretch/shrink flanging, roll forming, tube bending, dimpling, flaring, hemming & seaming, segmented dies, conventional and tube spinning, ' +
    'incremental forming, tube hydroforming, superplastic forming, explosive, electrohydraulic and electromagnetic forming, peen and laser forming, ' +
    'embossing, redrawing, honeycomb expansion and tailor-welded blanks. The step tab lists the stages and the results panel the key points.',
  inputs,
  materialProps: [],
  defaultMaterial: 'al5052o',
  compute,
  frame: (v, _m, progress) => SHEETX_SCENES[readMode(v)](progress).probe ?? {},
  View: SheetXView,
  solid: sheetxSolid,
};
