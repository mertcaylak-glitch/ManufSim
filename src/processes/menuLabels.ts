import type { ProcessModule, SelectField } from '../core/types';

/** The operation of a module (turning, milling …): always its first input. It is chosen in the side menu, not among the inputs. */
export function operationField(mod: ProcessModule): SelectField {
  const f = mod.inputs[0];
  if (f?.kind !== 'select') throw new Error(`${mod.id}: the first input must be the choice of the operation`);
  return f;
}

/** Without explanations: "Reaming (finishing a hole)" → "Reaming". */
const plain = (label: string) => label.replace(/\s*\([^)]*\)/g, '').split(/ — |: | – /)[0].trim();

// where the rule gives a name that is too long for the menu or not clear
const SHORT: Record<string, Record<string, string>> = {
  tensile: {
    tensile: 'Tension test',
    point: 'Single reading',
    fit2: 'K and n from two readings',
    fit_ls: 'K and n from true σ–ε',
    raw: 'Raw test record',
    compression: 'Compression test',
    torsion: 'Torsion test',
    hardness: 'Brinell hardness',
    vickers_rockwell: 'Vickers & Rockwell C',
    fatigue: 'Fatigue (S–N curve)',
    creep: 'Creep',
    rate: 'Strain-rate sensitivity',
  },
  casting: {
    permanent_mold: 'Permanent-mold casting',
    die_casting: 'Die casting, cold chamber',
    hot_chamber: 'Die casting, hot chamber',
    vacuum: 'Vacuum casting',
    centrifugal: 'True centrifugal casting',
  },
  castingx: {
    lost_foam: 'Lost-foam casting',
    vertical_flaskless: 'Flaskless molding',
    low_pressure: 'Low-pressure casting',
    strip_casting: 'Strip casting',
    single_crystal: 'Single-crystal blade',
    fluidity_spiral: 'Fluidity test',
  },
  extrusion: {
    tube: 'Tube extrusion',
  },
  drawing: {
    wire_single: 'Wire & rod, single die',
    wire_tandem: 'Tandem wire drawing',
    tube_fixed_plug: 'Tube on a fixed plug',
    tube_floating_plug: 'Tube on a floating plug',
    tube_moving_mandrel: 'Tube on a moving mandrel',
  },
  forging: {
    open_cyl: 'Upsetting a cylinder',
    open_rect: 'Upsetting a block',
    closed: 'Impression-die forging',
    flashless: 'Flashless forging',
    piercing: 'Piercing & hubbing',
  },
  rolling: {
    flat_2high: 'Two-high mill',
    flat_4high: 'Four-high mill',
    cluster: 'Cluster mill',
    thread: 'Thread rolling',
    piercing: 'Tube piercing',
  },
  bulkx: {
    cogging: 'Cogging',
    three_high: 'Three-high mill',
    planetary: 'Planetary mill',
    tube_rolling: 'Tube rolling & leveling',
    porthole_extrusion: 'Porthole-die extrusion',
  },
  bulkdefects: {
    laps: 'Forging: laps',
    internal_cracks: 'Forging: internal cracks',
    small_fillets: 'Forging: fillet radius',
    wavy_edges: 'Rolling: wavy edges',
    zipper_cracks: 'Rolling: zipper cracks',
    edge_cracks: 'Rolling: edge cracks',
    alligatoring: 'Rolling: alligatoring',
    surface_cracking: 'Extrusion: surface cracks',
    pipe: 'Extrusion: pipe',
    chevron: 'Extrusion: chevron cracks',
  },
  sheet: {
    deep_drawing: 'Deep drawing',
    ironing: 'Ironing',
    shearing: 'Blanking & punching',
    guillotine: 'Guillotine shearing',
    nesting: 'Blank layout',
    bending: 'V-die bending',
    u_bending: 'U-die bending',
    wipe_bending: 'Edge bending',
    roll_bending: 'Three-roll bending',
    beading: 'Bead forming',
    stretch_forming: 'Stretch forming',
    hydroforming: 'Sheet hydroforming',
    spinning: 'Shear spinning',
    fld: 'Formability (FLD)',
  },
  sheetx: {
    slitting: 'Slitting',
    flaring: 'Flaring',
    redrawing: 'Redrawing',
    honeycomb: 'Honeycomb, expansion',
    honeycomb_corrugation: 'Honeycomb, corrugation',
    shaving: 'Shaving',
    spf_db: 'SPF / diffusion bonding',
  },
  machining: {
    passes: 'Roughing & finishing',
    grooving: 'Grooving & cutting off',
    milling: 'Slab milling',
    economics: 'Economics & finish',
  },
  machx: {
    form_tool: 'Form tool',
    end_milling: 'Slot milling',
    slitting_saw: 'Slitting saw',
    rack_gear: 'Gear form milling',
  },
  abrasive: {
    surface_traverse: 'Surface, traverse',
    surface_plunge: 'Surface, plunge',
    blanchard: 'Rotary table (Blanchard)',
    cyl_external: 'External cylindrical',
    cyl_internal: 'Internal cylindrical',
    centerless: 'Centerless',
    creep_feed: 'Creep feed',
    wheel_code: 'Wheel marking code',
  },
  abrasivex: {
    dressing: 'Dressing & truing',
    cmp: 'CMP',
    magnetic_polishing: 'Magnetic-field polishing',
  },
  nontrad: {
    edm: 'Die-sinking EDM',
    wire_edm: 'Wire EDM',
    ecm: 'ECM',
    ecg: 'Electrochemical grinding',
    cm: 'Chemical machining',
    wjm: 'Water jet',
    usm: 'Ultrasonic machining',
    lbm: 'Laser beam',
    ebm: 'Electron beam',
    awjm: 'Abrasive water jet',
    ajm: 'Abrasive jet',
  },
  plastics: {
    injection: 'Injection molding',
    blow_molding: 'Blow molding',
    thermoforming: 'Thermoforming',
    extrusion_poly: 'Screw extruder',
    blown_film: 'Blown film',
    compression_molding: 'Compression molding',
    viscosity: 'Melt viscosity',
    composite_rom: 'Composite mechanics',
  },
  plasticsx: {
    plunger_injection: 'Plunger injection',
    insert_molding: 'Insert molding',
    rim: 'Reaction injection (RIM)',
    injection_blow: 'Injection-blow molding',
    tube_coextrusion: 'Tube & coextrusion',
    potting: 'Casting & potting',
    prepreg_smc: 'Prepreg & SMC',
    hand_layup: 'Hand & spray lay-up',
    vacuum_bag: 'Vacuum & pressure bag',
  },
  additive: {
    fff: 'FFF / FDM',
    sla: 'Stereolithography (SLA)',
    dlp: 'Mask projection (DLP)',
    mjet: 'Material jetting',
    sls: 'Laser sintering (SLS)',
    lpbf: 'Laser powder bed (LPBF)',
    ebm: 'Electron-beam melting (EBM)',
    binder: 'Binder jetting',
    ded: 'Energy deposition (DED)',
    lom: 'Sheet lamination (LOM)',
  },
};

/** Name of an operation in the side menu. */
export const menuLabel = (mod: ProcessModule, value: string): string =>
  SHORT[mod.id]?.[value] ?? plain(operationField(mod).options.find((o) => o.value === value)?.label ?? value);
